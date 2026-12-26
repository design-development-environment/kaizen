-- Kaizen v2 Wave A backend services migration (MAU-55)
-- Additive-only on top of v0.1 + 202612270001 + 202612270002.
-- Provides:
--   1. Full-text search GIN indexes + RLS-enforced search_chats RPC
--   2. public.chat_files metadata table + strict owner RLS
--   3. RLS-enforced duplicate_chat RPC
--   4. Complete RLS & anon revocation + trigger security hardening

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

-- Trigger functions only run via Postgres triggers, never direct RPC calls.
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.touch_chat_updated_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Full-text search indexes & search_chats RPC (Wave A search)
-- ---------------------------------------------------------------------------
create index if not exists idx_chats_user_active_updated
  on public.chats (user_id, archived, updated_at desc)
  where deleted_at is null;

create index if not exists idx_chats_title_fts
  on public.chats using gin (to_tsvector('english', coalesce(title, '')));

create index if not exists idx_messages_content_fts
  on public.messages using gin (to_tsvector('english', coalesce(content, '')));

create or replace function public.search_chats(
  p_query text,
  p_include_archived boolean default false,
  p_limit integer default 30
)
returns table (
  chat_id uuid,
  title text,
  pinned boolean,
  archived boolean,
  project_id uuid,
  matched_in text,
  snippet text,
  rank real,
  updated_at timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_query text := left(btrim(coalesce(p_query, '')), 200);
  v_like text;
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 50);
  v_tsq tsquery;
begin
  if v_user_id is null or v_query = '' then
    return;
  end if;

  v_like := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_tsq := websearch_to_tsquery('english', v_query);

  return query
  with title_hits as (
    select
      c.id as chat_id,
      c.title,
      c.pinned,
      c.archived,
      c.project_id,
      'title'::text as matched_in,
      left(c.title, 180) as snippet,
      greatest(
        coalesce(ts_rank(to_tsvector('english', coalesce(c.title, '')), v_tsq), 0.0),
        case when c.title ilike v_like escape '\' then 0.5 else 0.0 end
      )::real as rank,
      c.updated_at
    from public.chats c
    where c.user_id = v_user_id
      and c.deleted_at is null
      and (p_include_archived or c.archived = false)
      and (
        (v_tsq <> ''::tsquery and to_tsvector('english', coalesce(c.title, '')) @@ v_tsq)
        or c.title ilike v_like escape '\'
      )
  ),
  message_hits as (
    select distinct on (c.id)
      c.id as chat_id,
      c.title,
      c.pinned,
      c.archived,
      c.project_id,
      'message'::text as matched_in,
      left(regexp_replace(m.content, '\s+', ' ', 'g'), 180) as snippet,
      greatest(
        coalesce(ts_rank(to_tsvector('english', coalesce(m.content, '')), v_tsq), 0.0),
        case when m.content ilike v_like escape '\' then 0.25 else 0.0 end
      )::real as rank,
      c.updated_at
    from public.messages m
    inner join public.chats c on c.id = m.chat_id
    where m.user_id = v_user_id
      and c.user_id = v_user_id
      and c.deleted_at is null
      and (p_include_archived or c.archived = false)
      and m.status in ('complete', 'stopped')
      and (
        (v_tsq <> ''::tsquery and to_tsvector('english', coalesce(m.content, '')) @@ v_tsq)
        or m.content ilike v_like escape '\'
      )
    order by c.id, m.created_at desc
  ),
  combined as (
    select * from title_hits
    union all
    select * from message_hits
  )
  select distinct on (combined.chat_id)
    combined.chat_id,
    combined.title,
    combined.pinned,
    combined.archived,
    combined.project_id,
    combined.matched_in,
    combined.snippet,
    combined.rank,
    combined.updated_at
  from combined
  order by combined.chat_id, combined.rank desc, combined.updated_at desc
  limit v_limit;
end;
$$;

revoke all on function public.search_chats(text, boolean, integer) from public, anon;
grant execute on function public.search_chats(text, boolean, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. public.chat_files metadata table (Wave A files service)
-- ---------------------------------------------------------------------------
create table if not exists public.chat_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  chat_id uuid null references public.chats (id) on delete set null,
  message_id uuid null references public.messages (id) on delete set null,
  bucket_id text not null default 'chat-attachments' check (bucket_id = 'chat-attachments'),
  storage_path text not null unique check (
    char_length(storage_path) between 10 and 320
    and storage_path not like '%..%'
    and storage_path not like '/%'
  ),
  file_name text not null check (char_length(btrim(file_name)) between 1 and 120),
  mime_type text not null check (
    mime_type in (
      'image/png',
      'image/jpeg',
      'image/webp',
      'application/pdf',
      'text/plain',
      'text/markdown',
      'text/csv',
      'application/json'
    )
  ),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_files_user_created
  on public.chat_files (user_id, created_at desc);

create index if not exists idx_chat_files_chat_id
  on public.chat_files (chat_id)
  where chat_id is not null;

alter table public.chat_files enable row level security;

revoke all on public.chat_files from anon;

drop policy if exists "chat_files_select_own" on public.chat_files;
create policy "chat_files_select_own"
  on public.chat_files
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "chat_files_insert_own" on public.chat_files;
create policy "chat_files_insert_own"
  on public.chat_files
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and storage_path like ((select auth.uid())::text || '/%')
    and (
      chat_id is null
      or exists (
        select 1
        from public.chats c
        where c.id = chat_id
          and c.user_id = (select auth.uid())
      )
    )
    and (
      message_id is null
      or exists (
        select 1
        from public.messages m
        where m.id = message_id
          and m.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "chat_files_update_own" on public.chat_files;
create policy "chat_files_update_own"
  on public.chat_files
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and storage_path like ((select auth.uid())::text || '/%')
    and (
      chat_id is null
      or exists (
        select 1
        from public.chats c
        where c.id = chat_id
          and c.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "chat_files_delete_own" on public.chat_files;
create policy "chat_files_delete_own"
  on public.chat_files
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 4. Duplicate chat RPC (Wave A sidebar action)
-- ---------------------------------------------------------------------------
create or replace function public.duplicate_chat(p_chat_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_src record;
  v_new_chat_id uuid;
  v_new_title text;
  v_copied integer := 0;
begin
  if v_user_id is null or p_chat_id is null then
    raise exception 'Unauthorized' using errcode = '42501';
  end if;

  select c.id, c.title, c.project_id, c.tags
  into v_src
  from public.chats c
  where c.id = p_chat_id
    and c.user_id = v_user_id
    and c.deleted_at is null
  limit 1;

  if not found then
    return jsonb_build_object('found', false);
  end if;

  v_new_title := left(coalesce(nullif(btrim(v_src.title), ''), 'Chat') || ' (copy)', 120);

  insert into public.chats (user_id, title, title_is_auto, project_id, tags)
  values (v_user_id, v_new_title, false, v_src.project_id, coalesce(v_src.tags, '{}'))
  returning id into v_new_chat_id;

  insert into public.messages (chat_id, user_id, role, content, attachments, think_longer, status, created_at)
  select
    v_new_chat_id,
    v_user_id,
    m.role,
    m.content,
    coalesce(m.attachments, '[]'::jsonb),
    m.think_longer,
    m.status,
    m.created_at
  from public.messages m
  where m.chat_id = v_src.id
    and m.user_id = v_user_id
    and m.status in ('complete', 'stopped')
  order by m.created_at asc;

  get diagnostics v_copied = row_count;

  return jsonb_build_object(
    'found', true,
    'chat_id', v_new_chat_id,
    'title', v_new_title,
    'copied_messages', v_copied
  );
end;
$$;

revoke all on function public.duplicate_chat(uuid) from public, anon;
grant execute on function public.duplicate_chat(uuid) to authenticated;
