-- ============================================================
-- SPACE — Migration 015: request_to_join invite validation
-- ============================================================
--
-- The private-space rejection in request_to_join collapsed
-- every failure (missing invite id, revoked, expired,
-- exhausted, wrong recipient, wrong space) into one generic
-- error, making the real cause invisible.  This version
-- validates each condition explicitly and raises a specific
-- error so failures are diagnosable.
--
-- SECURITY FIX included:
--   invite_permits_join now also requires the invite to be
--   untargeted OR addressed to the caller.  Previously a
--   username-targeted invite's token/code could be redeemed
--   by ANY user through the join-request path, bypassing the
--   invitee binding added in migration 011.
-- ============================================================

create or replace function public.invite_permits_join(
  p_invite_id uuid,
  p_space_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.space_invites si
    where si.id = p_invite_id
      and si.space_id = p_space_id
      and si.revoked_at is null
      and (si.expires_at is null or si.expires_at > now())
      and (si.max_uses is null or si.use_count < si.max_uses)
      and (si.invitee_id is null or si.invitee_id = auth.uid())
  );
$$;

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

  if not public.space_is_public(p_space_id) then
    -- Private space: a specific, valid invitation is required.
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
