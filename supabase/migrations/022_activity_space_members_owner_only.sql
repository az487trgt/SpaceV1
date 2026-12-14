-- ============================================================
-- 022 — Activity Space subscription management: Owner only
--
-- 020 allowed Owner OR 'edit_activity_spaces' to manage others'
-- activity_space_memberships rows. Per corrected spec, Special
-- Members must not subscribe/unsubscribe/remove other members.
-- Self-service paths (own subscribe flag, own record removal)
-- are preserved.
-- ============================================================

drop policy if exists "asm_insert_self_or_permitted" on public.activity_space_memberships;
create policy "asm_insert_self_or_owner"
  on public.activity_space_memberships for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and (
      (user_id = auth.uid() and can_manage = false)
      or public.is_space_owner(space_id)
    )
  );

drop policy if exists "asm_update_self_or_permitted" on public.activity_space_memberships;
create policy "asm_update_self_or_owner"
  on public.activity_space_memberships for update
  to authenticated
  using (
    public.is_space_owner(space_id)
    or user_id = auth.uid()
  )
  with check (
    public.is_space_owner(space_id)
    or (user_id = auth.uid() and can_manage = false)
  );

drop policy if exists "asm_delete_self_or_permitted" on public.activity_space_memberships;
create policy "asm_delete_self_or_owner"
  on public.activity_space_memberships for delete
  to authenticated
  using (
    user_id = auth.uid()
    or public.is_space_owner(space_id)
  );
