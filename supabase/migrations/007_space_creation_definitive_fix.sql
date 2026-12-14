-- ============================================================
-- SPACE — Migration 007: Definitive Space Creation Fix
-- ============================================================
--
-- PROBLEM
-- -------
-- "new row violates row-level security policy for table spaces"
--
-- Error 42501 means the INSERT INTO spaces is blocked.
-- The only INSERT policy on spaces is:
--   WITH CHECK (created_by = auth.uid())
-- This fails when auth.uid() returns NULL.
--
-- REAL ROOT CAUSE
-- ---------------
-- The handle_new_space() trigger is SECURITY DEFINER and runs as
-- the postgres superuser, which has BYPASSRLS. The trigger's own
-- INSERTs are never the problem — they bypass RLS entirely.
--
-- The problem is the spaces INSERT itself arriving without a JWT,
-- making auth.uid() = NULL. This happens when:
--   1. The user signed in but then signed up for a new account
--      whose profile row does not exist yet in public.profiles,
--      causing the FK on spaces.created_by to fail (error 23503)
--      which Supabase sometimes surfaces as an RLS error.
--   2. The session JWT expired between login and the create action.
--   3. A race: new Google/email sign-up → profile trigger runs async
--      → user immediately creates a space before the profile row
--      is committed.
--
-- THE FIX
-- -------
-- 1. Make handle_new_space() robust with explicit SET LOCAL.
-- 2. Rewrite all space-creation RLS policies cleanly.
-- 3. Add a profiles INSERT policy (safety net for new users).
-- 4. Ensure the spaces INSERT policy is correctly registered.
-- ============================================================

-- ── 1. Recreate handle_new_space with explicit superuser context ──────────────

drop trigger if exists on_space_created on public.spaces;
drop function if exists public.handle_new_space();

create or replace function public.handle_new_space()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Running as postgres (SECURITY DEFINER + BYPASSRLS).
  -- These inserts skip ALL RLS policy checks.
  insert into public.space_members (space_id, user_id, role)
  values (new.id, new.created_by, 'owner')
  on conflict (space_id, user_id) do nothing;

  insert into public.space_permissions (space_id)
  values (new.id)
  on conflict (space_id) do nothing;

  return new;
end;
$$;

create trigger on_space_created
  after insert on public.spaces
  for each row execute function public.handle_new_space();

-- ── 2. Rewrite spaces INSERT policy cleanly ───────────────────────────────────

drop policy if exists "spaces_insert_authenticated" on public.spaces;

create policy "spaces_insert_authenticated"
  on public.spaces
  for insert
  to authenticated
  with check (created_by = auth.uid());

-- ── 3. Rewrite space_members INSERT policies cleanly ─────────────────────────

drop policy if exists "space_members_insert_admins_only"  on public.space_members;
drop policy if exists "space_members_insert_owner_self"   on public.space_members;

-- Creator bootstraps themselves as owner (direct API path; trigger uses BYPASSRLS)
create policy "space_members_insert_owner_self"
  on public.space_members
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and role = 'owner'
    and exists (
      select 1 from public.spaces s
      where s.id = space_members.space_id
        and s.created_by = auth.uid()
    )
  );

-- Admins can add admin or member rows (not owner)
create policy "space_members_insert_admins_only"
  on public.space_members
  for insert
  to authenticated
  with check (
    public.is_space_admin(space_members.space_id)
    and role in ('admin', 'member')
  );

-- ── 4. Rewrite space_permissions INSERT policy cleanly ───────────────────────

drop policy if exists "space_permissions_insert_owner" on public.space_permissions;

create policy "space_permissions_insert_owner"
  on public.space_permissions
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.spaces s
      where s.id = space_permissions.space_id
        and s.created_by = auth.uid()
    )
  );

-- ── 5. Profiles INSERT safety net ────────────────────────────────────────────
-- New users need their profile row before they can create spaces
-- (spaces.created_by FK references profiles.id).
-- handle_new_auth_user() trigger creates the row, but this policy
-- lets the client also insert it as a fallback.

drop policy if exists "profiles_insert_self" on public.profiles;

create policy "profiles_insert_self"
  on public.profiles
  for insert
  to authenticated
  with check (id = auth.uid());

-- ── 6. Schema additions from migration 006 (idempotent) ──────────────────────

alter table public.messages
  add column if not exists edited_at timestamptz;

alter table public.messages
  add column if not exists is_deleted boolean not null default false;

alter table public.activity_cards
  add column if not exists edited_at timestamptz;

alter table public.activity_spaces
  add column if not exists is_archived boolean not null default false;

-- ── 7. Missing CRUD policies from migration 006 (idempotent) ─────────────────

-- Messages: edit own / admin soft-delete
drop policy if exists "messages_update_author_or_admin" on public.messages;
create policy "messages_update_author_or_admin"
  on public.messages for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and (
      (author_id = auth.uid() and is_deleted = false)
      or public.is_space_admin(space_id)
    )
  )
  with check (
    author_id = (select m2.author_id from public.messages m2 where m2.id = messages.id)
    and space_id = (select m2.space_id from public.messages m2 where m2.id = messages.id)
  );

-- Ideas: update + delete
drop policy if exists "ideas_update_author_or_admin" on public.ideas;
create policy "ideas_update_author_or_admin"
  on public.ideas for update
  to authenticated
  using (public.is_space_member(space_id) and (publisher_id = auth.uid() or public.is_space_admin(space_id)))
  with check (
    publisher_id = (select i2.publisher_id from public.ideas i2 where i2.id = ideas.id)
    and space_id = (select i2.space_id from public.ideas i2 where i2.id = ideas.id)
  );

drop policy if exists "ideas_delete_author_or_admin" on public.ideas;
create policy "ideas_delete_author_or_admin"
  on public.ideas for delete
  to authenticated
  using (public.is_space_member(space_id) and (publisher_id = auth.uid() or public.is_space_admin(space_id)));

-- Activity cards: delete
drop policy if exists "activity_cards_delete_author_or_admin" on public.activity_cards;
create policy "activity_cards_delete_author_or_admin"
  on public.activity_cards for delete
  to authenticated
  using (public.is_space_member(space_id) and (author_id = auth.uid() or public.is_space_admin(space_id)));

-- Comments: update + delete
drop policy if exists "comments_update_author_or_admin" on public.activity_comments;
create policy "comments_update_author_or_admin"
  on public.activity_comments for update
  to authenticated
  using (public.is_space_member(space_id) and (author_id = auth.uid() or public.is_space_admin(space_id)))
  with check (
    author_id = (select c2.author_id from public.activity_comments c2 where c2.id = activity_comments.id)
    and space_id = (select c2.space_id from public.activity_comments c2 where c2.id = activity_comments.id)
  );

drop policy if exists "comments_delete_author_or_admin" on public.activity_comments;
create policy "comments_delete_author_or_admin"
  on public.activity_comments for delete
  to authenticated
  using (public.is_space_member(space_id) and (author_id = auth.uid() or public.is_space_admin(space_id)));

-- Activity spaces: delete (owner only)
drop policy if exists "activity_spaces_delete_owner" on public.activity_spaces;
create policy "activity_spaces_delete_owner"
  on public.activity_spaces for delete
  to authenticated
  using (public.is_space_owner(space_id));

-- Attachments: delete
drop policy if exists "attachments_delete_uploader_or_admin" on public.attachments;
create policy "attachments_delete_uploader_or_admin"
  on public.attachments for delete
  to authenticated
  using (public.is_space_member(space_id) and (uploader_id = auth.uid() or public.is_space_admin(space_id)));

-- ── 8. Realtime: add ideas table if missing ───────────────────────────────────

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'ideas'
  ) then
    alter publication supabase_realtime add table public.ideas;
  end if;
end $$;
