-- ============================================================
-- 020 — Permission model enforcement (Part 1)
--
-- is_space_admin() = role IN ('owner','admin'), so every policy
-- that used it treated Special Members as full administrators.
-- This migration re-scopes moderation/member-management to the
-- Owner plus explicitly granted MemberPermissionKeys, and adds
-- Activity Space membership (asm) delete support.
--
-- Role map: owner → Owner, admin → Special Member, member → Normal.
-- ============================================================

-- ── 1. Moderation helper ─────────────────────────────────────
-- Can the caller moderate content authored by p_author_id?
-- Owner: always. Special Member: only with 'moderate_content'
-- AND never on the Owner's own content. Normal Member: never.
create or replace function public.can_moderate_space_content(
  p_space_id uuid,
  p_author_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.is_space_owner(p_space_id) then true
    when exists (
      select 1 from public.space_members om
      where om.space_id = p_space_id
        and om.user_id = p_author_id
        and om.role = 'owner'
    ) then false
    else public.member_has_permission(p_space_id, 'moderate_content')
  end;
$$;

-- ── 2. space_members: grants are Owner-only ──────────────────
-- Previously ANY admin could rewrite role/permissions of other
-- members (privilege escalation). Now only the Owner.
drop policy if exists "space_members_update_owner_or_admin" on public.space_members;
create policy "space_members_update_owner_only"
  on public.space_members for update
  to authenticated
  using (public.is_space_owner(space_id))
  with check (public.is_space_owner(space_id));

-- ── 3. space_members: removal respects remove_members ────────
-- Self-leave preserved (non-owner only). Non-self removal needs
-- the Owner or a Special Member granted 'remove_members', and
-- the Owner's own row can never be deleted.
drop policy if exists "space_members_delete_admin_or_self_leave" on public.space_members;
create policy "space_members_delete_permitted"
  on public.space_members for delete
  to authenticated
  using (
    (user_id = auth.uid() and role <> 'owner')
    or (
      role <> 'owner'
      and public.member_has_permission(space_id, 'remove_members')
    )
  );

-- ── 4. space_members: inserts need invite_members / owner ────
-- Normal-member rows require 'invite_members'; 'admin' rows
-- (Special Member appointments) require the Owner.
drop policy if exists "space_members_insert_admins_only" on public.space_members;
create policy "space_members_insert_permitted"
  on public.space_members for insert
  to authenticated
  with check (
    role in ('admin', 'member')
    and (
      (role = 'member' and public.member_has_permission(space_id, 'invite_members'))
      or (role = 'admin' and public.is_space_owner(space_id))
    )
  );

-- ── 5. space_permissions flags: Owner or edit_space_details ──
drop policy if exists "space_permissions_update_admins" on public.space_permissions;
create policy "space_permissions_update_permitted"
  on public.space_permissions for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and public.member_has_permission(space_id, 'edit_space_details')
  )
  with check (
    public.is_space_member(space_id)
    and public.member_has_permission(space_id, 'edit_space_details')
  );

-- ── 6. Content moderation: messages / ideas / comments ───────
drop policy if exists "messages_update_author_or_admin" on public.messages;
create policy "messages_update_author_or_moderator"
  on public.messages for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and (
      (author_id = auth.uid() and is_deleted = false)
      or public.can_moderate_space_content(space_id, author_id)
    )
  )
  with check (
    author_id = (select m2.author_id from public.messages m2 where m2.id = messages.id)
    and space_id = (select m2.space_id from public.messages m2 where m2.id = messages.id)
  );

drop policy if exists "ideas_update_author_or_admin" on public.ideas;
create policy "ideas_update_author_or_moderator"
  on public.ideas for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and (publisher_id = auth.uid() or public.can_moderate_space_content(space_id, publisher_id))
  )
  with check (
    publisher_id = (select i2.publisher_id from public.ideas i2 where i2.id = ideas.id)
    and space_id = (select i2.space_id from public.ideas i2 where i2.id = ideas.id)
  );

drop policy if exists "ideas_delete_author_or_admin" on public.ideas;
create policy "ideas_delete_author_or_moderator"
  on public.ideas for delete
  to authenticated
  using (
    public.is_space_member(space_id)
    and (publisher_id = auth.uid() or public.can_moderate_space_content(space_id, publisher_id))
  );

drop policy if exists "comments_update_author_or_admin" on public.activity_comments;
create policy "comments_update_author_or_moderator"
  on public.activity_comments for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and (author_id = auth.uid() or public.can_moderate_space_content(space_id, author_id))
  )
  with check (
    author_id = (select c2.author_id from public.activity_comments c2 where c2.id = activity_comments.id)
    and space_id = (select c2.space_id from public.activity_comments c2 where c2.id = activity_comments.id)
  );

drop policy if exists "comments_delete_author_or_admin" on public.activity_comments;
create policy "comments_delete_author_or_moderator"
  on public.activity_comments for delete
  to authenticated
  using (
    public.is_space_member(space_id)
    and (author_id = auth.uid() or public.can_moderate_space_content(space_id, author_id))
  );

-- ── 7. Activity cards: creator edits; owner moderates ────────
drop policy if exists "activity_cards_update_author_or_admin" on public.activity_cards;
create policy "activity_cards_update_author_or_moderator"
  on public.activity_cards for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and (author_id = auth.uid() or public.can_moderate_space_content(space_id, author_id))
  )
  with check (
    author_id = (select c2.author_id from public.activity_cards c2 where c2.id = activity_cards.id)
    and space_id = (select c2.space_id from public.activity_cards c2 where c2.id = activity_cards.id)
  );

drop policy if exists "activity_cards_delete_author_or_admin" on public.activity_cards;
create policy "activity_cards_delete_author_or_moderator"
  on public.activity_cards for delete
  to authenticated
  using (
    public.is_space_member(space_id)
    and (author_id = auth.uid() or public.can_moderate_space_content(space_id, author_id))
  );

drop policy if exists "attachments_delete_uploader_or_admin" on public.attachments;
create policy "attachments_delete_uploader_or_moderator"
  on public.attachments for delete
  to authenticated
  using (
    public.is_space_member(space_id)
    and (uploader_id = auth.uid() or public.can_moderate_space_content(space_id, uploader_id))
  );

-- ── 8. Activity Space create/update: drop blanket admin ──────
-- member_has_permission() already returns true for the Owner,
-- so is_space_admin() here only ever widened Special Members.
drop policy if exists "activity_spaces_update_permitted" on public.activity_spaces;
create policy "activity_spaces_update_permitted"
  on public.activity_spaces for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and (
      public.is_space_owner(space_id)
      or public.member_has_permission(space_id, 'edit_activity_spaces')
      or public.member_has_permission(space_id, 'change_activity_space_media')
      or public.member_has_permission(space_id, 'manage_activity_spaces')
    )
  )
  with check (
    public.is_space_member(space_id)
    and (
      public.is_space_owner(space_id)
      or public.member_has_permission(space_id, 'edit_activity_spaces')
      or public.member_has_permission(space_id, 'change_activity_space_media')
      or public.member_has_permission(space_id, 'manage_activity_spaces')
    )
  );

drop policy if exists "activity_spaces_insert_allowed" on public.activity_spaces;
create policy "activity_spaces_insert_allowed"
  on public.activity_spaces for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and created_by = auth.uid()
    and (
      public.is_space_owner(space_id)
      or public.member_has_permission(space_id, 'create_activity_spaces')
      or exists (
        select 1 from public.space_permissions sp
        where sp.space_id = activity_spaces.space_id
          and sp.create_activity_spaces = true
      )
    )
  );

-- ── 9. Activity Space memberships (asm) ──────────────────────
-- asm rows are subscription/per-member capability records, not
-- access gates (access = parent space membership). Management
-- requires Owner or 'edit_activity_spaces'.
drop policy if exists "asm_insert_self_or_admin" on public.activity_space_memberships;
create policy "asm_insert_self_or_permitted"
  on public.activity_space_memberships for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and (
      (user_id = auth.uid() and can_manage = false)
      or public.is_space_owner(space_id)
      or public.member_has_permission(space_id, 'edit_activity_spaces')
    )
  );

drop policy if exists "asm_update_self_subscription_or_admin" on public.activity_space_memberships;
create policy "asm_update_self_or_permitted"
  on public.activity_space_memberships for update
  to authenticated
  using (
    public.is_space_owner(space_id)
    or public.member_has_permission(space_id, 'edit_activity_spaces')
    or user_id = auth.uid()
  )
  with check (
    public.is_space_owner(space_id)
    or public.member_has_permission(space_id, 'edit_activity_spaces')
    or (user_id = auth.uid() and can_manage = false)
  );

-- New: members may remove their own asm row (leave/unsubscribe);
-- Owner or 'edit_activity_spaces' may remove anyone's.
drop policy if exists "asm_delete_self_or_permitted" on public.activity_space_memberships;
create policy "asm_delete_self_or_permitted"
  on public.activity_space_memberships for delete
  to authenticated
  using (
    user_id = auth.uid()
    or public.is_space_owner(space_id)
    or public.member_has_permission(space_id, 'edit_activity_spaces')
  );

-- ── 10. Grants ───────────────────────────────────────────────
grant execute on function public.can_moderate_space_content(uuid, uuid) to authenticated;
