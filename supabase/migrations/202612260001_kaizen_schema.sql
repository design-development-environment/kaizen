-- Kaizen v0.1 initial schema, RLS policies, triggers, and rate-limit RPC
-- Matches docs/contract.md (MAU-35)

-- ---------------------------------------------------------------------------
-- 1. Shared updated_at trigger helper
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. public.profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null default '' check (char_length(display_name) <= 80),
  avatar_url text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create or replace function public.prevent_profile_email_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Clients (authenticated / anon) cannot spoof email; service_role / postgres may sync it.
  if current_user in ('authenticated', 'anon') then
    new.email := old.email;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

drop trigger if exists profiles_prevent_email_change on public.profiles;
create trigger profiles_prevent_email_change
  before update on public.profiles
  for each row
  execute function public.prevent_profile_email_change();

revoke update on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- ---------------------------------------------------------------------------
-- 3. public.settings
-- ---------------------------------------------------------------------------
create table if not exists public.settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  custom_instructions text not null default '' check (char_length(custom_instructions) <= 4000),
  think_longer_default boolean not null default false,
  sidebar_collapsed boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.settings enable row level security;

drop trigger if exists settings_set_updated_at on public.settings;
create trigger settings_set_updated_at
  before update on public.settings
  for each row
  execute function public.set_updated_at();

drop policy if exists "settings_select_own" on public.settings;
create policy "settings_select_own"
  on public.settings
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "settings_insert_own" on public.settings;
create policy "settings_insert_own"
  on public.settings
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "settings_update_own" on public.settings;
create policy "settings_update_own"
  on public.settings
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 4. public.chats
-- ---------------------------------------------------------------------------
create table if not exists public.chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'New chat' check (char_length(title) <= 120),
  title_is_auto boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_chats_user_updated
  on public.chats (user_id, updated_at desc);

alter table public.chats enable row level security;

drop trigger if exists chats_set_updated_at on public.chats;
create trigger chats_set_updated_at
  before update on public.chats
  for each row
  execute function public.set_updated_at();

drop policy if exists "chats_select_own" on public.chats;
create policy "chats_select_own"
  on public.chats
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "chats_insert_own" on public.chats;
create policy "chats_insert_own"
  on public.chats
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "chats_update_own" on public.chats;
create policy "chats_update_own"
  on public.chats
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "chats_delete_own" on public.chats;
create policy "chats_delete_own"
  on public.chats
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 5. public.messages
-- ---------------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '' check (char_length(content) <= 100000),
  think_longer boolean not null default false,
  status text not null default 'complete' check (status in ('streaming', 'complete', 'stopped', 'error')),
  error_code text null,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_chat_created
  on public.messages (chat_id, created_at asc);

create index if not exists idx_messages_user_created
  on public.messages (user_id, created_at desc);

alter table public.messages enable row level security;

create or replace function public.touch_chat_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.chats
  set updated_at = now()
  where id = new.chat_id;
  return new;
end;
$$;

drop trigger if exists messages_touch_chat on public.messages;
create trigger messages_touch_chat
  after insert on public.messages
  for each row
  execute function public.touch_chat_updated_at();

drop policy if exists "messages_select_own" on public.messages;
create policy "messages_select_own"
  on public.messages
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "messages_insert_own" on public.messages;
create policy "messages_insert_own"
  on public.messages
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.chats c
      where c.id = chat_id
        and c.user_id = (select auth.uid())
    )
  );

drop policy if exists "messages_update_own" on public.messages;
create policy "messages_update_own"
  on public.messages
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.chats c
      where c.id = chat_id
        and c.user_id = (select auth.uid())
    )
  );

drop policy if exists "messages_delete_own" on public.messages;
create policy "messages_delete_own"
  on public.messages
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 6. public.rate_limits (server-only, zero client policies)
-- ---------------------------------------------------------------------------
create table if not exists public.rate_limits (
  user_id uuid not null references auth.users (id) on delete cascade,
  window_kind text not null check (window_kind in ('minute', 'day')),
  window_start timestamptz not null,
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, window_kind, window_start)
);

create index if not exists idx_rate_limits_window_start
  on public.rate_limits (window_start);

alter table public.rate_limits enable row level security;

revoke all on public.rate_limits from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Signup trigger: create profile + default settings
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_raw_name text;
  v_display_name text;
  v_avatar_url text;
begin
  v_raw_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    ''
  );
  v_display_name := left(v_raw_name, 80);
  v_avatar_url := nullif(btrim(new.raw_user_meta_data ->> 'avatar_url'), '');

  insert into public.profiles (id, email, display_name, avatar_url)
  values (new.id, coalesce(new.email, ''), v_display_name, v_avatar_url)
  on conflict (id) do nothing;

  insert into public.settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 8. Atomic per-user rate limit RPC (10/min, 200/day UTC)
-- ---------------------------------------------------------------------------
create or replace function public.consume_chat_rate_limit(
  p_user_id uuid,
  p_minute_limit integer default 10,
  p_day_limit integer default 200
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_minute_start timestamptz := date_trunc('minute', v_now);
  v_day_start timestamptz := date_trunc('day', v_now, 'UTC');
  v_minute_count integer := 0;
  v_day_count integer := 0;
  v_retry_after integer := 0;
begin
  -- Serialize concurrent checks for the same user within this transaction.
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  -- Opportunistic cleanup of stale buckets (> 2 days old) for this user.
  delete from public.rate_limits
  where user_id = p_user_id
    and window_start < (v_now - interval '2 days');

  select coalesce(
    (
      select request_count
      from public.rate_limits
      where user_id = p_user_id
        and window_kind = 'minute'
        and window_start = v_minute_start
    ),
    0
  ) into v_minute_count;

  select coalesce(
    (
      select request_count
      from public.rate_limits
      where user_id = p_user_id
        and window_kind = 'day'
        and window_start = v_day_start
    ),
    0
  ) into v_day_count;

  if v_minute_count >= p_minute_limit then
    v_retry_after := greatest(
      1,
      ceil(extract(epoch from ((v_minute_start + interval '1 minute') - v_now)))::integer
    );
    return jsonb_build_object(
      'allowed', false,
      'scope', 'minute',
      'limit', p_minute_limit,
      'remaining_minute', 0,
      'remaining_day', greatest(0, p_day_limit - v_day_count),
      'retry_after_seconds', v_retry_after
    );
  end if;

  if v_day_count >= p_day_limit then
    v_retry_after := greatest(
      1,
      ceil(extract(epoch from ((v_day_start + interval '1 day') - v_now)))::integer
    );
    return jsonb_build_object(
      'allowed', false,
      'scope', 'day',
      'limit', p_day_limit,
      'remaining_minute', greatest(0, p_minute_limit - v_minute_count),
      'remaining_day', 0,
      'retry_after_seconds', v_retry_after
    );
  end if;

  insert into public.rate_limits (user_id, window_kind, window_start, request_count)
  values (p_user_id, 'minute', v_minute_start, 1)
  on conflict (user_id, window_kind, window_start)
  do update set request_count = public.rate_limits.request_count + 1
  returning request_count into v_minute_count;

  insert into public.rate_limits (user_id, window_kind, window_start, request_count)
  values (p_user_id, 'day', v_day_start, 1)
  on conflict (user_id, window_kind, window_start)
  do update set request_count = public.rate_limits.request_count + 1
  returning request_count into v_day_count;

  return jsonb_build_object(
    'allowed', true,
    'scope', null,
    'limit', p_minute_limit,
    'remaining_minute', greatest(0, p_minute_limit - v_minute_count),
    'remaining_day', greatest(0, p_day_limit - v_day_count),
    'retry_after_seconds', 0
  );
end;
$$;

revoke all on function public.consume_chat_rate_limit(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_chat_rate_limit(uuid, integer, integer) to service_role;
