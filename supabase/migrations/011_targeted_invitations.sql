-- ============================================================
-- SPACE — Migration 011: User-Targeted Invitations,
-- Accept/Decline RPCs, Username Search
-- ============================================================
--
-- Extends space_invites (created in 009) rather than adding a
-- parallel system:
--   invitee_id   → when set, the invitation is addressed to one
--                  account; others cannot accept it
--   responded_at → set when the invitee accepts/declines
--   response     → 'accepted' | 'declined' | null (pending)
-- Untargeted invites (invitee_id null) keep working via links
-- and join requests as before.
-- ============================================================

alter table public.space_invites
  add column if not exists invitee_id uuid references public.profiles (id) on delete cascade,
  add column if not exists responded_at timestamptz,
  add column if not exists response text
    check (response in ('accepted', 'declined'));

create index if not exists idx_space_invites_invitee
  on public.space_invites (invitee_id)
  where invitee_id is not null;

-- Invitees can see invitations addressed to them.
drop policy if exists "invites_select_invitee" on public.space_invites;
create policy "invites_select_invitee"
  on public.space_invites for select
  to authenticated
  using (invitee_id = auth.uid());

-- Inviter may also see invites they created.
drop policy if exists "invites_select_creator" on public.space_invites;
create policy "invites_select_creator"
  on public.space_invites for select
  to authenticated
  using (created_by = auth.uid());

-- ── Username search (secure, normalized) ─────────────────────
-- Returns only safe public-profile fields.  The '@' prefix is
-- optional in the query; matching is case-insensitive.
create or replace function public.search_profiles_by_username(p_query text)
returns table (
  id uuid,
  display_name text,
  handle text,
  avatar_url text,
  tone text
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.display_name, p.handle, p.avatar_url, p.tone
  from public.profiles p
  where auth.uid() is not null
    and p.id <> auth.uid()
    and p.handle is not null
    and lower(p.handle) like lower('%' || ltrim(trim(p_query), '@') || '%')
  order by
    case when lower(p.handle) = lower('@' || ltrim(trim(p_query), '@')) then 0 else 1 end,
    p.display_name
  limit 8;
$$;

grant execute on function public.search_profiles_by_username(text) to authenticated;

-- ── Accept / decline a targeted invitation ───────────────────
-- Security definer so the invitee does not need UPDATE rights on
-- space_invites or INSERT rights on space_members.  All checks are
-- performed here; the frontend cannot bypass them.

create or replace function public.respond_to_space_invite(
  p_invite_id uuid,
  p_accept boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.space_invites%rowtype;
  v_space public.spaces%rowtype;
begin
  select * into v_inv from public.space_invites where id = p_invite_id for update;
  if not found then raise exception 'Invitation not found'; end if;

  -- Only the addressed invitee (or anyone for untargeted link invites
  -- who arrived via a valid join flow) may respond.  Untargeted
  -- invites are accepted implicitly through join-request approval,
  -- so this function requires a targeted invite OR the caller to be
  -- the invitee.
  if v_inv.invitee_id is null or v_inv.invitee_id <> auth.uid() then
    raise exception 'This invitation is not addressed to you';
  end if;
  if v_inv.response is not null then
    raise exception 'Invitation already answered';
  end if;
  if v_inv.revoked_at is not null then raise exception 'Invitation was revoked'; end if;
  if v_inv.expires_at is not null and v_inv.expires_at <= now() then
    raise exception 'Invitation has expired';
  end if;
  if v_inv.max_uses is not null and v_inv.use_count >= v_inv.max_uses then
    raise exception 'Invitation has reached its use limit';
  end if;

  select * into v_space from public.spaces where id = v_inv.space_id;
  if not found then raise exception 'Space not found'; end if;

  if not p_accept then
    update public.space_invites
      set response = 'declined', responded_at = now()
      where id = p_invite_id;
    return;
  end if;

  -- Accept: must not already be a member.
  if exists (
    select 1 from public.space_members sm
    where sm.space_id = v_inv.space_id and sm.user_id = auth.uid()
  ) then
    raise exception 'You are already a member of this Space';
  end if;

  insert into public.space_members (space_id, user_id, role)
  values (v_inv.space_id, auth.uid(), 'member')
  on conflict (space_id, user_id) do nothing;

  update public.space_invites
    set response = 'accepted',
        responded_at = now(),
        use_count = use_count + 1
    where id = p_invite_id;
end;
$$;

grant execute on function public.respond_to_space_invite(uuid, boolean) to authenticated;

-- ── Prevent invitee spoofing on insert ────────────────────────
-- Members with invite_members may create targeted invites, but
-- cannot address one to themselves meaningfully; more importantly
-- created_by is already pinned to auth.uid() by the INSERT policy.
-- No extra policy needed — invitee_id is just a column.
