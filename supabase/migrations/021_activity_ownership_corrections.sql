-- ============================================================
-- 021 — Part 1 corrections
--
-- 1) Activity Cards: strict ownership. Author edits/deletes own;
--    Owner moderates any. 'moderate_content' must NOT apply to
--    Activities (it still applies to messages/ideas/comments).
-- 2) Activity Space deletion: Owner only (drops the
--    delete_activity_spaces grant path per updated spec).
-- ============================================================

-- ── 1. Activity cards: author or Owner only ──────────────────
drop policy if exists "activity_cards_update_author_or_moderator" on public.activity_cards;
create policy "activity_cards_update_author_or_owner"
  on public.activity_cards for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and (author_id = auth.uid() or public.is_space_owner(space_id))
  )
  with check (
    author_id = (select c2.author_id from public.activity_cards c2 where c2.id = activity_cards.id)
    and space_id = (select c2.space_id from public.activity_cards c2 where c2.id = activity_cards.id)
  );

drop policy if exists "activity_cards_delete_author_or_moderator" on public.activity_cards;
create policy "activity_cards_delete_author_or_owner"
  on public.activity_cards for delete
  to authenticated
  using (
    public.is_space_member(space_id)
    and (author_id = auth.uid() or public.is_space_owner(space_id))
  );

-- ── 2. Activity Space delete: Owner only ─────────────────────
drop policy if exists "activity_spaces_delete_permitted" on public.activity_spaces;
create policy "activity_spaces_delete_owner_only"
  on public.activity_spaces for delete
  to authenticated
  using (
    public.is_space_member(space_id)
    and public.is_space_owner(space_id)
  );
