-- ============================================================
-- 025 — Block join-request applicants per Parent Space
-- ============================================================

create table if not exists public.space_member_blocks (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  blocked_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (space_id, user_id)
);

alter table public.space_member_blocks enable row level security;

create policy "blocks_select_members"
  on public.space_member_blocks for select
  to authenticated
  using (public.is_space_member(space_id));

create policy "blocks_insert_permitted"
  on public.space_member_blocks for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and blocked_by = auth.uid()
    and (
      public.is_space_owner(space_id)
      or public.member_has_permission(space_id, 'review_join_requests')
    )
  );

create policy "blocks_delete_permitted"
  on public.space_member_blocks for delete
  to authenticated
  using (
    public.is_space_member(space_id)
    and (
      public.is_space_owner(space_id)
      or public.member_has_permission(space_id, 'review_join_requests')
    )
  );

-- request_to_join: reject blocked applicants (same body as 015 + guard)
create or replace function public.request_to_join(
  p_space_id uuid,
  p_invite_id uuid,
  p_message text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_inv public.space_invites%rowtype;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if public.is_space_member(p_space_id, auth.uid()) then
    raise exception 'You are already a member of this Space';
  end if;
  if exists (
    select 1 from public.space_member_blocks b
    where b.space_id = p_space_id and b.user_id = auth.uid()
  ) then
    raise exception 'You are blocked from requesting to join this Space';
  end if;

  if not public.space_is_public(p_space_id) then
    if p_invite_id is null then
      raise exception 'No invitation was provided for this private Space';
    end if;
    select * into v_inv from public.space_invites where id = p_invite_id;
    if not found then
      raise exception 'Invitation not found';
    end if;
    if v_inv.space_id <> p_space_id then
      raise exception 'This invitation belongs to a different Space';
    end if;
    if v_inv.revoked_at is not null then
      raise exception 'This invitation was revoked';
    end if;
    if v_inv.expires_at is not null and v_inv.expires_at <= now() then
      raise exception 'This invitation has expired';
    end if;
    if v_inv.max_uses is not null and v_inv.use_count >= v_inv.max_uses then
      raise exception 'This invitation has reached its use limit';
    end if;
    if v_inv.invitee_id is not null and v_inv.invitee_id <> auth.uid() then
      raise exception 'This invitation was issued to a different account';
    end if;
  end if;

  insert into public.join_requests (space_id, user_id, invite_id, message, status)
  values (p_space_id, auth.uid(), p_invite_id, coalesce(p_message, ''), 'pending')
  on conflict (space_id, user_id) do update
    set status = 'pending',
        invite_id = excluded.invite_id,
        message = excluded.message,
        resolved_by = null,
        resolved_at = null,
        updated_at = now()
  returning id into v_id;

  return v_id;
end;
$$;

grant execute on function public.request_to_join(uuid, uuid, text) to authenticated;
