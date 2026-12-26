-- Kaizen v2 Wave D security migration (additive on top of 202612270001 / 202612270002)
-- Addresses Sentinel Wave D security findings:
--   1. shared_chats recipient read path via service_role RPC (revoked_at IS NULL + chat_id exists, RLS owner-only)
--   2. rate_limits RPCs bound strictly to auth.uid() from verified JWT (no p_user_id argument)
--   3. Complete RLS + anon-revocation coverage across all v0.1 & v2 tables

-- ---------------------------------------------------------------------------
-- 1. Enforce RLS and revoke direct anon access across all public tables
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.chats enable row level security;
alter table public.messages enable row level security;
alter table public.rate_limits enable row level security;
alter table public.projects enable row level security;
alter table public.message_feedback enable row level security;
alter table public.memories enable row level security;
alter table public.saved_prompts enable row level security;
alter table public.shared_chats enable row level security;

revoke all on
  public.profiles,
  public.settings,
  public.chats,
  public.messages,
  public.rate_limits,
  public.projects,
  public.message_feedback,
  public.memories,
  public.saved_prompts,
  public.shared_chats
from anon;

revoke all on public.rate_limits from authenticated;

-- ---------------------------------------------------------------------------
-- 2. shared_chats recipient read path (service_role only, owner-only RLS kept)
-- ---------------------------------------------------------------------------
create index if not exists idx_shared_chats_active_token
  on public.shared_chats (token)
  where revoked_at is null;

create or replace function public.resolve_shared_chat(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := btrim(coalesce(p_token, ''));
  v_chat record;
  v_messages jsonb := '[]'::jsonb;
begin
  if char_length(v_token) < 16 or char_length(v_token) > 128 then
    return jsonb_build_object('found', false);
  end if;

  select
    sc.chat_id,
    c.id,
    c.title,
    c.created_at,
    c.updated_at
  into v_chat
  from public.shared_chats sc
  inner join public.chats c on c.id = sc.chat_id
  where sc.token = v_token
    and sc.revoked_at is null
    and sc.chat_id is not null
    and c.deleted_at is null
  limit 1;

  if not found or v_chat.chat_id is null then
    return jsonb_build_object('found', false);
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'role', m.role,
        'content', m.content,
        'think_longer', m.think_longer,
        'status', m.status,
        'created_at', m.created_at
      )
      order by m.created_at asc
    ),
    '[]'::jsonb
  )
  into v_messages
  from public.messages m
  where m.chat_id = v_chat.chat_id
    and m.status in ('complete', 'stopped');

  return jsonb_build_object(
    'found', true,
    'chat', jsonb_build_object(
      'id', v_chat.id,
      'title', v_chat.title,
      'created_at', v_chat.created_at,
      'updated_at', v_chat.updated_at
    ),
    'messages', v_messages
  );
end;
$$;

revoke all on function public.resolve_shared_chat(text) from public, anon, authenticated;
grant execute on function public.resolve_shared_chat(text) to service_role;

-- ---------------------------------------------------------------------------
-- 3. JWT-bound rate limit RPCs (derive user_id strictly from auth.uid())
-- ---------------------------------------------------------------------------
drop function if exists public.consume_chat_rate_limit(uuid, integer, integer);

create or replace function public.consume_chat_rate_limit(
  p_minute_limit integer default 10,
  p_day_limit integer default 200
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_minute_limit integer := least(greatest(coalesce(p_minute_limit, 10), 1), 10);
  v_day_limit integer := least(greatest(coalesce(p_day_limit, 200), 1), 200);
  v_now timestamptz := now();
  v_minute_start timestamptz := date_trunc('minute', v_now);
  v_day_start timestamptz := date_trunc('day', v_now, 'UTC');
  v_minute_count integer := 0;
  v_day_count integer := 0;
  v_retry_after integer := 0;
begin
  if v_user_id is null then
    raise exception 'Unauthorized: verified JWT required' using errcode = '42501';
  end if;

  -- Serialize concurrent checks for the same verified user within this transaction.
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  -- Opportunistic cleanup of stale buckets (> 2 days old) for this user.
  delete from public.rate_limits
  where user_id = v_user_id
    and window_start < (v_now - interval '2 days');

  select coalesce(
    (
      select request_count
      from public.rate_limits
      where user_id = v_user_id
        and window_kind = 'minute'
        and window_start = v_minute_start
    ),
    0
  ) into v_minute_count;

  select coalesce(
    (
      select request_count
      from public.rate_limits
      where user_id = v_user_id
        and window_kind = 'day'
        and window_start = v_day_start
    ),
    0
  ) into v_day_count;

  if v_minute_count >= v_minute_limit then
    v_retry_after := greatest(
      1,
      ceil(extract(epoch from ((v_minute_start + interval '1 minute') - v_now)))::integer
    );
    return jsonb_build_object(
      'allowed', false,
      'scope', 'minute',
      'limit', v_minute_limit,
      'remaining_minute', 0,
      'remaining_day', greatest(0, v_day_limit - v_day_count),
      'retry_after_seconds', v_retry_after
    );
  end if;

  if v_day_count >= v_day_limit then
    v_retry_after := greatest(
      1,
      ceil(extract(epoch from ((v_day_start + interval '1 day') - v_now)))::integer
    );
    return jsonb_build_object(
      'allowed', false,
      'scope', 'day',
      'limit', v_day_limit,
      'remaining_minute', greatest(0, v_minute_limit - v_minute_count),
      'remaining_day', 0,
      'retry_after_seconds', v_retry_after
    );
  end if;

  insert into public.rate_limits (user_id, window_kind, window_start, request_count)
  values (v_user_id, 'minute', v_minute_start, 1)
  on conflict (user_id, window_kind, window_start)
  do update set request_count = public.rate_limits.request_count + 1
  returning request_count into v_minute_count;

  insert into public.rate_limits (user_id, window_kind, window_start, request_count)
  values (v_user_id, 'day', v_day_start, 1)
  on conflict (user_id, window_kind, window_start)
  do update set request_count = public.rate_limits.request_count + 1
  returning request_count into v_day_count;

  return jsonb_build_object(
    'allowed', true,
    'scope', null,
    'limit', v_minute_limit,
    'remaining_minute', greatest(0, v_minute_limit - v_minute_count),
    'remaining_day', greatest(0, v_day_limit - v_day_count),
    'retry_after_seconds', 0
  );
end;
$$;

revoke all on function public.consume_chat_rate_limit(integer, integer) from public, anon, service_role;
grant execute on function public.consume_chat_rate_limit(integer, integer) to authenticated;

drop function if exists public.consume_delete_account_rate_limit(uuid, integer);

create or replace function public.consume_delete_account_rate_limit(
  p_minute_limit integer default 3
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_minute_limit integer := least(greatest(coalesce(p_minute_limit, 3), 1), 3);
  v_now timestamptz := now();
  v_minute_start timestamptz := date_trunc('minute', v_now);
  v_count integer := 0;
  v_retry_after integer := 0;
begin
  if v_user_id is null then
    raise exception 'Unauthorized: verified JWT required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text || ':delete_account', 0));

  delete from public.rate_limits
  where user_id = v_user_id
    and window_start < (v_now - interval '2 days');

  select coalesce(
    (
      select request_count
      from public.rate_limits
      where user_id = v_user_id
        and window_kind = 'delete_account_minute'
        and window_start = v_minute_start
    ),
    0
  ) into v_count;

  if v_count >= v_minute_limit then
    v_retry_after := greatest(
      1,
      ceil(extract(epoch from ((v_minute_start + interval '1 minute') - v_now)))::integer
    );
    return jsonb_build_object(
      'allowed', false,
      'scope', 'minute',
      'limit', v_minute_limit,
      'remaining_minute', 0,
      'retry_after_seconds', v_retry_after
    );
  end if;

  insert into public.rate_limits (user_id, window_kind, window_start, request_count)
  values (v_user_id, 'delete_account_minute', v_minute_start, 1)
  on conflict (user_id, window_kind, window_start)
  do update set request_count = public.rate_limits.request_count + 1
  returning request_count into v_count;

  return jsonb_build_object(
    'allowed', true,
    'scope', null,
    'limit', v_minute_limit,
    'remaining_minute', greatest(0, v_minute_limit - v_count),
    'retry_after_seconds', 0
  );
end;
$$;

revoke all on function public.consume_delete_account_rate_limit(integer) from public, anon, service_role;
grant execute on function public.consume_delete_account_rate_limit(integer) to authenticated;
