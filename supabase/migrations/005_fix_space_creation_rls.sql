-- SPACE — Migration 005: Fix Space Creation RLS
-- 
-- ROOT CAUSE
-- ----------
-- Creating a Parent Space fails with:
--   "new row violates row-level security policy for table spaces"
-- 
-- The error actually originates one step later, inside the AFTER INSERT trigger
-- `on_space_created` which calls `handle_new_space()`.  That trigger tries to
-- INSERT two rows immediately after the space row is committed:
--
--   1.  INSERT INTO space_members (space_id, user_id, role)
--       VALUES (new.id, new.created_by, 'owner')
--
--   2.  INSERT INTO space_permissions (space_id) VALUES (new.id)
--
-- Both are blocked by existing RLS policies:
--
-- BUG 1 — space_members_insert_admins_only
--   WITH CHECK (
--     public.is_space_admin(space_id)   -- FALSE: user has no membership yet
--     and role in ('admin', 'member')   -- also blocks 'owner' explicitly
--   )
--   At trigger time the user is not yet a member, so is_space_admin() = false.
--   The role 'owner' is also excluded from the allowed set.
--
-- BUG 2 — space_permissions has NO insert policy at all
--   The table has RLS enabled (migration 002) and an UPDATE policy, but zero
--   INSERT policies.  Any INSERT — including the trigger's — is denied by default.
--
-- FIX STRATEGY
-- ------------
-- Add two narrowly targeted policies:
--
-- A. Allow a user to insert themselves as 'owner' into space_members for a
--    space they created (created_by = auth.uid()).  This covers the trigger
--    path without opening any broader hole.
--
-- B. Allow a space owner/admin to insert a permissions row for their space.
--    The trigger inserts this immediately after creating the space, so we use
--    the same `created_by = auth.uid()` guard on the spaces table.
--
-- Both policies are strictly scoped — they do not loosen access for any other
-- operation, do not use WITH CHECK (true), and do not disable RLS.

-- ── A. Self-owner bootstrap insert on space_members ─────────────────────────
-- Permits: the space creator to insert exactly themselves as 'owner' the moment
-- the space is created.  is_space_admin() would deadlock here because the row
-- doesn't exist yet, so we cross-check against the spaces.created_by column
-- instead, which is already committed when the AFTER INSERT trigger fires.

drop policy if exists "space_members_insert_owner_self" on public.space_members;

create policy "space_members_insert_owner_self"
  on public.space_members
  for insert
  to authenticated
  with check (
    -- The user being inserted is the caller
    user_id = auth.uid()
    -- The role being claimed is 'owner'
    and role = 'owner'
    -- The space was created by the same caller (guards against forged owner claims)
    and exists (
      select 1
      from public.spaces s
      where s.id = space_id
        and s.created_by = auth.uid()
    )
  );

-- ── B. Space-permissions bootstrap insert ───────────────────────────────────
-- Permits: a space owner/admin to initialise the permissions row.
-- The trigger runs as the authenticated user, so we verify via the spaces row.
-- After the row exists, only the UPDATE policy applies (already in migration 002).

drop policy if exists "space_permissions_insert_owner" on public.space_permissions;

create policy "space_permissions_insert_owner"
  on public.space_permissions
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.spaces s
      where s.id = space_id
        and s.created_by = auth.uid()
    )
  );

-- ── Verification notes ───────────────────────────────────────────────────────
-- After applying this migration:
--
-- 1. An authenticated user creating a space (INSERT into spaces with
--    created_by = auth.uid()) now succeeds end-to-end because:
--      • spaces_insert_authenticated  → passes (created_by = auth.uid())
--      • handle_new_space trigger inserts space_members (owner) → passes via
--        the new space_members_insert_owner_self policy
--      • handle_new_space trigger inserts space_permissions → passes via
--        the new space_permissions_insert_owner policy
--
-- 2. Users cannot claim 'owner' on a space they did not create because the
--    WITH CHECK on space_members_insert_owner_self cross-references spaces.created_by.
--
-- 3. Users cannot insert a permissions row for a space they do not own because
--    space_permissions_insert_owner cross-references spaces.created_by.
--
-- 4. All other existing policies are untouched — membership, admin, and
--    unauthorised-access boundaries remain exactly as defined in migration 002.
