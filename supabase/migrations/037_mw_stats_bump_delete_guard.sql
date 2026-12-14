-- ============================================================
-- 037 — Fix Milky Way activity deletion FK violation
--
-- Root cause: deleting an mw_activities row cascades to
-- mw_hearts / mw_catchups / mw_comments. Their AFTER DELETE
-- triggers call mw_stats_bump(), which unconditionally does
--   insert into mw_activity_stats ... on conflict do nothing
-- By that point the activity (and its stats row) are already
-- cascade-deleted, so the INSERT violates
-- mw_activity_stats_activity_id_fk and the whole delete fails.
--
-- Fix: mw_stats_bump returns early when the parent activity no
-- longer exists. Stats are meaningless once the activity is gone.
-- ============================================================

create or replace function public.mw_stats_bump(p_activity_id uuid, p_col text, p_delta int)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  -- Parent activity already deleted (cascade in progress): skip.
  if not exists (select 1 from public.mw_activities where id = p_activity_id) then
    return;
  end if;

  insert into public.mw_activity_stats (activity_id, hearts_count, catchups_count, comments_count, updated_at)
  values (p_activity_id, 0, 0, 0, now())
  on conflict (activity_id) do nothing;
  if p_col = 'hearts_count' then
    update public.mw_activity_stats set hearts_count = greatest(0, hearts_count + p_delta), updated_at = now() where activity_id = p_activity_id;
  elsif p_col = 'catchups_count' then
    update public.mw_activity_stats set catchups_count = greatest(0, catchups_count + p_delta), updated_at = now() where activity_id = p_activity_id;
  elsif p_col = 'comments_count' then
    update public.mw_activity_stats set comments_count = greatest(0, comments_count + p_delta), updated_at = now() where activity_id = p_activity_id;
  end if;
end;
$$;
