-- ============================================================
-- 033 — approve_join_request: block guard + race hardening
--
-- Supersedes 027 (same function body + guard) and closes the
-- remaining race: a block INSERT could commit between the
-- approval's exists() check and the space_members insert.
--
-- Fix: both paths take the same transaction-scoped advisory
-- lock keyed on (space_id, user_id):
--   • BEFORE INSERT trigger on space_member_blocks
--   • approve_join_request, before the block check
-- Whichever transaction commits first wins; the loser sees the
-- committed state. No deadlock: the trigger only takes the
-- advisory lock, never row locks the approval path holds.
-- ============================================================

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
  -- Serialize against concurrent block inserts for this user+space.
  perform pg_advisory_xact_lock(
    hashtextextended(v_req.space_id::text || ':' || v_req.user_id::text, 0)
  );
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

-- Advisory lock on the block-insert path so it serializes with approvals.
create or replace function public.space_member_block_lock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(
    hashtextextended(NEW.space_id::text || ':' || NEW.user_id::text, 0)
  );
  return NEW;
end;
$$;

drop trigger if exists trg_space_member_block_lock on public.space_member_blocks;
create trigger trg_space_member_block_lock
  before insert on public.space_member_blocks
  for each row execute function public.space_member_block_lock();
