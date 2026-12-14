-- ============================================================
-- SPACE — Migration 012: Join Request RLS Fix + request_to_join
-- ============================================================
--
-- ROOT CAUSE of the join failure:
--   The join_requests INSERT policy (migration 009) validated
--   access with EXISTS subqueries on public.spaces and
--   public.space_invites.  Both are RLS-protected and a
--   non-member cannot SELECT the space row or an untargeted
--   invite, so the EXISTS always evaluated false and WITH CHECK
--   rejected every legitimate request.  Fixed by routing the
--   checks through security-definer helpers.
--
--   The frontend also used upsert(onConflict) which needs
--   UPDATE rights on a previously declined/cancelled row —
--   impossible under the update policy.  Replaced by the
--   request_to_join RPC (safe upsert as security definer).
-- ============================================================

-- ── 1. Security-definer visibility helpers ───────────────────
create or replace function public.space_is_public(p_space_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.spaces s
    where s.id = p_space_id and s.visibility = 'public'
  );
$$;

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
  );
$$;

-- ── 2. Recreate join_requests INSERT policy ──────────────────
drop policy if exists "joinreq_insert_requester" on public.join_requests;
create policy "joinreq_insert_requester"
  on public.join_requests for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and not public.is_space_member(space_id)
    and (
      public.space_is_public(space_id)
      or public.invite_permits_join(invite_id, space_id)
    )
  );

-- ── 3. request_to_join RPC ───────────────────────────────────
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
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if public.is_space_member(p_space_id, auth.uid()) then
    raise exception 'You are already a member of this Space';
  end if;
  if not (
    public.space_is_public(p_space_id)
    or public.invite_permits_join(p_invite_id, p_space_id)
  ) then
    raise exception 'This Space is private — a valid invitation is required';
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
