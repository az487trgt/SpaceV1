-- ============================================================
-- SPACE — Migration 014: is_space_member two-argument overload
-- ============================================================
--
-- ROOT CAUSE:
--   public.is_space_member was defined in migration 002 with a
--   single argument (p_space_id) and always checks auth.uid().
--   Two later code paths call it with TWO arguments:
--     - migration 009  approve_join_request():
--         is_space_member(v_req.space_id, v_req.user_id)
--     - migration 012  request_to_join():
--         is_space_member(p_space_id, auth.uid())
--   Postgres found no matching signature and raised
--   "function public.is_space_member(uuid, uuid) does not
--   exist" — surfacing to users as a failed join request.
--
-- FIX:
--   Add an overload that checks membership for an arbitrary
--   user id.  The original one-arg function is unchanged, so
--   every existing RLS policy keeps working identically.
--   Both are security definer and expose only a boolean.
-- ============================================================

create or replace function public.is_space_member(
  p_space_id uuid,
  p_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.space_members sm
    where sm.space_id = p_space_id
      and sm.user_id = p_user_id
  );
$$;

grant execute on function public.is_space_member(uuid, uuid) to authenticated;
