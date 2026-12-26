-- Kaizen v2 additive-only migration on top of v0.1 (f424b11)
-- Matches docs/contract.md Section 5.2
-- Policy: zero destructive drops/alters; all new columns nullable or defaulted;
-- RLS enabled on every table using (select auth.uid()) = user_id.

-- ---------------------------------------------------------------------------
-- 1. public.projects (created before public.chats.project_id FK)
-- ---------------------------------------------------------------------------
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  instructions text not null default '' check (char_length(instructions) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_projects_user_updated
  on public.projects (user_id, updated_at desc);

alter table public.projects enable row level security;

drop trigger if exists projects_set_updated_at on public.projects;
create trigger projects_set_updated_at
  before update on public.projects
  for each row
  execute function public.set_updated_at();

drop policy if exists "projects_select_own" on public.projects;
create policy "projects_select_own"
  on public.projects
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "projects_insert_own" on public.projects;
create policy "projects_insert_own"
  on public.projects
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "projects_update_own" on public.projects;
create policy "projects_update_own"
  on public.projects
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "projects_delete_own" on public.projects;
create policy "projects_delete_own"
  on public.projects
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 2. Additive columns & indexes on public.chats
-- ---------------------------------------------------------------------------
alter table public.chats
  add column if not exists pinned boolean not null default false,
  add column if not exists archived boolean not null default false,
  add column if not exists deleted_at timestamptz null,
  add column if not exists project_id uuid null references public.projects (id) on delete set null,
  add column if not exists tags text[] not null default '{}';

create index if not exists idx_chats_user_pinned_updated
  on public.chats (user_id, pinned desc, updated_at desc);

create index if not exists idx_chats_project_id
  on public.chats (project_id)
  where project_id is not null;

-- Prevent cross-user project_id linking while preserving v0.1 behavior (project_id is null).
drop policy if exists "chats_insert_own" on public.chats;
create policy "chats_insert_own"
  on public.chats
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      project_id is null
      or exists (
        select 1
        from public.projects p
        where p.id = project_id
          and p.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "chats_update_own" on public.chats;
create policy "chats_update_own"
  on public.chats
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      project_id is null
      or exists (
        select 1
        from public.projects p
        where p.id = project_id
          and p.user_id = (select auth.uid())
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 3. public.message_feedback
-- ---------------------------------------------------------------------------
create table if not exists public.message_feedback (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  rating text not null check (rating in ('like', 'dislike')),
  reason text null check (reason is null or char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (message_id, user_id)
);

create index if not exists idx_message_feedback_user_created
  on public.message_feedback (user_id, created_at desc);

alter table public.message_feedback enable row level security;

drop trigger if exists message_feedback_set_updated_at on public.message_feedback;
create trigger message_feedback_set_updated_at
  before update on public.message_feedback
  for each row
  execute function public.set_updated_at();

drop policy if exists "message_feedback_select_own" on public.message_feedback;
create policy "message_feedback_select_own"
  on public.message_feedback
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "message_feedback_insert_own" on public.message_feedback;
create policy "message_feedback_insert_own"
  on public.message_feedback
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.messages m
      where m.id = message_id
        and m.user_id = (select auth.uid())
    )
  );

drop policy if exists "message_feedback_update_own" on public.message_feedback;
create policy "message_feedback_update_own"
  on public.message_feedback
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.messages m
      where m.id = message_id
        and m.user_id = (select auth.uid())
    )
  );

drop policy if exists "message_feedback_delete_own" on public.message_feedback;
create policy "message_feedback_delete_own"
  on public.message_feedback
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 4. public.memories (Wave C)
-- ---------------------------------------------------------------------------
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  content text not null check (char_length(btrim(content)) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_memories_user_updated
  on public.memories (user_id, updated_at desc);

alter table public.memories enable row level security;

drop trigger if exists memories_set_updated_at on public.memories;
create trigger memories_set_updated_at
  before update on public.memories
  for each row
  execute function public.set_updated_at();

drop policy if exists "memories_select_own" on public.memories;
create policy "memories_select_own"
  on public.memories
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "memories_insert_own" on public.memories;
create policy "memories_insert_own"
  on public.memories
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "memories_update_own" on public.memories;
create policy "memories_update_own"
  on public.memories
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "memories_delete_own" on public.memories;
create policy "memories_delete_own"
  on public.memories
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 5. public.saved_prompts (Wave A/C)
-- ---------------------------------------------------------------------------
create table if not exists public.saved_prompts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  body text not null check (char_length(btrim(body)) between 1 and 8000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_saved_prompts_user_updated
  on public.saved_prompts (user_id, updated_at desc);

alter table public.saved_prompts enable row level security;

drop trigger if exists saved_prompts_set_updated_at on public.saved_prompts;
create trigger saved_prompts_set_updated_at
  before update on public.saved_prompts
  for each row
  execute function public.set_updated_at();

drop policy if exists "saved_prompts_select_own" on public.saved_prompts;
create policy "saved_prompts_select_own"
  on public.saved_prompts
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "saved_prompts_insert_own" on public.saved_prompts;
create policy "saved_prompts_insert_own"
  on public.saved_prompts
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "saved_prompts_update_own" on public.saved_prompts;
create policy "saved_prompts_update_own"
  on public.saved_prompts
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "saved_prompts_delete_own" on public.saved_prompts;
create policy "saved_prompts_delete_own"
  on public.saved_prompts
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 6. public.shared_chats (Wave D)
-- ---------------------------------------------------------------------------
create table if not exists public.shared_chats (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  token text not null unique check (char_length(token) between 16 and 128),
  revoked_at timestamptz null,
  created_at timestamptz not null default now()
);

create index if not exists idx_shared_chats_user_created
  on public.shared_chats (user_id, created_at desc);

create index if not exists idx_shared_chats_chat_id
  on public.shared_chats (chat_id);

alter table public.shared_chats enable row level security;

drop policy if exists "shared_chats_select_own" on public.shared_chats;
create policy "shared_chats_select_own"
  on public.shared_chats
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "shared_chats_insert_own" on public.shared_chats;
create policy "shared_chats_insert_own"
  on public.shared_chats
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

drop policy if exists "shared_chats_update_own" on public.shared_chats;
create policy "shared_chats_update_own"
  on public.shared_chats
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

drop policy if exists "shared_chats_delete_own" on public.shared_chats;
create policy "shared_chats_delete_own"
  on public.shared_chats
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);
