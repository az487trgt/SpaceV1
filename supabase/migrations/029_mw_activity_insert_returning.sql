-- ============================================================
-- 029 — Milky Way: fix insert-returning + media policy lookups
--
-- 028 revoked all base-table privileges, but:
--   1) createMilkyWayActivity uses INSERT ... RETURNING id,
--      which requires SELECT on the table.
--   2) mw_activity_media policies used exists() against
--      mw_activities, which requires SELECT for the caller.
-- Fix: column-scoped SELECT(id) + own-row policy, and a
-- security-definer ownership helper for media policies.
-- creator_id remains unexposed (only `id` is selectable, and
-- only on the caller's own rows).
-- ============================================================

-- 1. Allow SELECT on the id column only, own rows only.
grant select (id) on public.mw_activities to authenticated;

create policy "mwa_select_own_id" on public.mw_activities for select to authenticated
  using (creator_id = auth.uid());

-- 2. Security-definer ownership check for media policies.
create or replace function public.mw_owns_activity(p_activity_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.mw_activities
    where id = p_activity_id and creator_id = auth.uid()
  );
$$;

grant execute on function public.mw_owns_activity(uuid) to authenticated;

-- 3. Recreate media policies using the definer helper.
drop policy if exists "mwm_insert_own_activity" on public.mw_activity_media;
create policy "mwm_insert_own_activity" on public.mw_activity_media for insert to authenticated
  with check (public.mw_owns_activity(activity_id));

drop policy if exists "mwm_delete_own_activity" on public.mw_activity_media;
create policy "mwm_delete_own_activity" on public.mw_activity_media for delete to authenticated
  using (public.mw_owns_activity(activity_id));
