-- ============================================================
-- 027 — approve_join_request: enforce member blocks
-- ============================================================
-- Same body as migration 009 plus a block guard: a blocked
-- user can never be approved into the Space, even if a stale
-- pending request survives (e.g. request created before the
-- block, or approved via a path that skipped request_to_join).

create or replace function public.approve_join_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.join_requests%rowtype;
begin
  select * into v_req from public.join_requests where id = p_request_id for update;
  if not found then raise exception 'Request not found'; end if;
  if v_req.status <> 'pending' then raise exception 'Request already resolved'; end if;
  if not public.member_has_permission(v_req.space_id, 'review_join_requests') then
    raise exception 'Not permitted';
  end if;
  if exists (
    select 1 from public.space_member_blocks b
    where b.space_id = v_req.space_id and b.user_id = v_req.user_id
  ) then
    raise exception 'This user is blocked from joining this Space';
  end if;
  if public.is_space_member(v_req.space_id, v_req.user_id) then
    update public.join_requests set status='approved', resolved_by=auth.uid(), resolved_at=now() where id=p_request_id;
    return;
  end if;
  insert into public.space_members (space_id, user_id, role)
  values (v_req.space_id, v_req.user_id, 'member')
  on conflict (space_id, user_id) do nothing;
  if v_req.invite_id is not null then
    update public.space_invites
      set use_count = use_count + 1
      where id = v_req.invite_id;
  end if;
  update public.join_requests
    set status='approved', resolved_by=auth.uid(), resolved_at=now()
    where id=p_request_id;
end;
$$;

grant execute on function public.approve_join_request(uuid) to authenticated;
