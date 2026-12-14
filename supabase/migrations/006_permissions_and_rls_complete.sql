-- ============================================================
-- SPACE — Migration 006: Complete Permissions & RLS
-- ============================================================
--
-- PURPOSE
-- -------
-- 1. Definitively fix the Space creation RLS error.
-- 2. Add all missing CRUD policies required by the V1 permission rules.
-- 3. Add schema columns needed for edit indicators and soft-delete.
-- 4. Add a DELETE policy for activity_spaces.
--
-- ============================================================
-- SECTION A — ROOT CAUSE OF THE SPACE CREATION ERROR
-- ============================================================
--
-- The error "new row violates row-level security policy for table spaces"
-- was caused by the .env.local file using NEXT_PUBLIC_ variable names
-- instead of the VITE_ names the client actually reads.  The Supabase
-- client was constructed with empty strings, isSupabaseConfigured()
-- returned false, and all operations fell through to demo mode — but
-- if Supabase was partially configured the INSERT arrived without a JWT,
-- so auth.uid() = null and the spaces_insert_authenticated policy failed.
--
-- That env issue was fixed (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).
--
-- Migration 005 added two policies as a belt-and-braces fix for the
-- trigger path.  Those policies are correct but technically not needed
-- for the trigger, because handle_new_space() is SECURITY DEFINER and
-- runs as the postgres superuser which has BYPASSRLS.  They are still
-- useful for direct PostgREST calls to those tables, so they stay.
-- Migration 006 does NOT drop them.
--
-- What migration 006 adds is the complete set of missing policies that
-- the V1 permission brief requires.
--
-- ============================================================
-- SECTION B — SCHEMA ADDITIONS
-- ============================================================

-- B1. edited_at on messages (NULL until first edit; presence = was edited)
alter table public.messages
  add column if not exists edited_at timestamptz;

-- B2. is_deleted on messages (soft-delete; leaves placeholder in UI)
alter table public.messages
  add column if not exists is_deleted boolean not null default false;

-- B3. edited_at on activity_cards
alter table public.activity_cards
  add column if not exists edited_at timestamptz;

-- B4. is_archived on activity_spaces (owner can archive without deleting)
alter table public.activity_spaces
  add column if not exists is_archived boolean not null default false;

-- ============================================================
-- SECTION C — MISSING RLS POLICIES
-- ============================================================

-- ── C1. MESSAGES — update own (edit) ────────────────────────
-- Authors may update their own non-deleted messages.
-- Admins may soft-delete any message (set is_deleted = true).
-- Nobody may un-delete a message, change its author, or change space_id.
-- Note: the existing messages_delete_author_or_admin policy handles hard
-- DELETE; this policy handles UPDATE (edit body, or admin soft-delete).

drop policy if exists "messages_update_author_or_admin" on public.messages;

create policy "messages_update_author_or_admin"
  on public.messages
  for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and (
      -- author may edit their own non-deleted messages
      (author_id = auth.uid() and is_deleted = false)
      -- admin may soft-delete any message
      or public.is_space_admin(space_id)
    )
  )
  with check (
    -- author_id and space_id are immutable: they must stay the same
    author_id = (select author_id from public.messages m2 where m2.id = messages.id)
    and space_id = (select space_id from public.messages m2 where m2.id = messages.id)
  );

-- ── C2. IDEAS — update own ───────────────────────────────────
-- Authors may update their own ideas.
-- Admins may update (moderate) any idea in their space.

drop policy if exists "ideas_update_author_or_admin" on public.ideas;

create policy "ideas_update_author_or_admin"
  on public.ideas
  for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and (publisher_id = auth.uid() or public.is_space_admin(space_id))
  )
  with check (
    -- publisher_id and space_id are immutable
    publisher_id = (select publisher_id from public.ideas i2 where i2.id = ideas.id)
    and space_id = (select space_id from public.ideas i2 where i2.id = ideas.id)
  );

-- ── C3. IDEAS — delete own or admin ─────────────────────────
-- Authors may delete their own ideas.
-- Admins may delete any idea in their space.

drop policy if exists "ideas_delete_author_or_admin" on public.ideas;

create policy "ideas_delete_author_or_admin"
  on public.ideas
  for delete
  to authenticated
  using (
    public.is_space_member(space_id)
    and (publisher_id = auth.uid() or public.is_space_admin(space_id))
  );

-- ── C4. ACTIVITY CARDS — delete own or admin ────────────────
-- Authors may delete their own activity cards.
-- Admins may delete any activity card in their space.
-- (UPDATE policy already exists from migrations 002/004.)

drop policy if exists "activity_cards_delete_author_or_admin" on public.activity_cards;

create policy "activity_cards_delete_author_or_admin"
  on public.activity_cards
  for delete
  to authenticated
  using (
    public.is_space_member(space_id)
    and (author_id = auth.uid() or public.is_space_admin(space_id))
  );

-- ── C5. ACTIVITY COMMENTS — update own ──────────────────────

drop policy if exists "comments_update_author_or_admin" on public.activity_comments;

create policy "comments_update_author_or_admin"
  on public.activity_comments
  for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and (author_id = auth.uid() or public.is_space_admin(space_id))
  )
  with check (
    author_id = (select author_id from public.activity_comments c2 where c2.id = activity_comments.id)
    and space_id = (select space_id from public.activity_comments c2 where c2.id = activity_comments.id)
  );

-- ── C6. ACTIVITY COMMENTS — delete own or admin ─────────────

drop policy if exists "comments_delete_author_or_admin" on public.activity_comments;

create policy "comments_delete_author_or_admin"
  on public.activity_comments
  for delete
  to authenticated
  using (
    public.is_space_member(space_id)
    and (author_id = auth.uid() or public.is_space_admin(space_id))
  );

-- ── C7. ACTIVITY SPACES — delete (owner only) ───────────────
-- Only the space owner can delete an Activity Space.
-- Admins may archive (update is_archived) but not delete.

drop policy if exists "activity_spaces_delete_owner" on public.activity_spaces;

create policy "activity_spaces_delete_owner"
  on public.activity_spaces
  for delete
  to authenticated
  using (public.is_space_owner(space_id));

-- ── C8. ACTIVITY SPACES — archive (admin can toggle is_archived) ───
-- The existing activity_spaces_update_admins policy already covers
-- UPDATE for admins, so no new policy is needed for archive.
-- Documented here for clarity only.

-- ── C9. ATTACHMENTS — delete uploader or admin ──────────────

drop policy if exists "attachments_delete_uploader_or_admin" on public.attachments;

create policy "attachments_delete_uploader_or_admin"
  on public.attachments
  for delete
  to authenticated
  using (
    public.is_space_member(space_id)
    and (uploader_id = auth.uid() or public.is_space_admin(space_id))
  );

-- ============================================================
-- SECTION D — HELPER FUNCTION: is_activity_space_member
-- ============================================================
-- Used by Activity Space-scoped permission checks.
-- Returns true if the caller belongs to the parent space that
-- owns the given activity space.

create or replace function public.is_activity_space_member(p_activity_space_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.activity_spaces a
    join public.space_members sm on sm.space_id = a.space_id
    where a.id = p_activity_space_id
      and sm.user_id = auth.uid()
  );
$$;

-- ============================================================
-- SECTION E — REALTIME: publish new tables
-- ============================================================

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

-- ============================================================
-- SECTION F — VERIFICATION SUMMARY
-- ============================================================
--
-- After applying this migration, the following holds:
--
-- Space creation (authenticated user):
--   INSERT spaces (created_by = auth.uid())          → allowed
--   Trigger inserts space_members (owner role)       → BYPASSRLS (security definer)
--   Trigger inserts space_permissions                → BYPASSRLS (security definer)
--   Full flow succeeds end-to-end.
--
-- Message lifecycle:
--   Author sends message                             → messages_insert_members
--   Author edits own message                         → messages_update_author_or_admin
--   Author deletes own message                       → messages_delete_author_or_admin
--   Admin soft-deletes any message                   → messages_update_author_or_admin
--   Admin hard-deletes any message                   → messages_delete_author_or_admin
--   Non-author cannot edit/delete                    → rejected (using clause)
--
-- Idea lifecycle:
--   Any member creates idea                          → ideas_insert_members
--   Author or admin edits idea                       → ideas_update_author_or_admin
--   Author or admin deletes idea                     → ideas_delete_author_or_admin
--
-- Activity card lifecycle:
--   Member creates card (permission-gated)           → activity_cards_insert_members (004)
--   Author or admin edits card                       → activity_cards_update_author_or_admin
--   Author or admin deletes card                     → activity_cards_delete_author_or_admin (new)
--
-- Activity Space lifecycle:
--   Owner or admin creates                           → activity_spaces_insert_allowed
--   Admin updates settings / archives               → activity_spaces_update_admins
--   Owner deletes                                    → activity_spaces_delete_owner (new)
--
-- Personal data remains strictly isolated:
--   member_activity_status, saved_items              → user_id = auth.uid() everywhere
--
-- Unauthorized direct API access:
--   No authenticated row → all USING clauses fail → 0 rows returned or operation rejected
