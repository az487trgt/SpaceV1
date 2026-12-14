-- ============================================================
-- 023 — Activity Space subscriptions are personal preferences
--
-- Members manage ONLY their own subscription record. Owners and
-- Special Members get no special access to other members'
-- subscriptions — admin paths removed entirely.
-- ============================================================

drop policy if exists "asm_insert_self_or_owner" on public.activity_space_memberships;
create policy "asm_insert_own_only"
  on public.activity_space_memberships for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and user_id = auth.uid()
    and can_manage = false
  );

drop policy if exists "asm_update_self_or_owner" on public.activity_space_memberships;
create policy "asm_update_own_only"
  on public.activity_space_memberships for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and can_manage = false);

drop policy if exists "asm_delete_self_or_owner" on public.activity_space_memberships;
create policy "asm_delete_own_only"
  on public.activity_space_memberships for delete
  to authenticated
  using (user_id = auth.uid());
