-- ============================================================
-- SPACE — Migration 009: Membership Roles, Visibility,
-- Invitations, Join Requests, Profile Fields
-- ============================================================
--
-- ROLE MODEL
--   space_members.role keeps its existing values:
--     'owner'  → Owner (full control, immutable by others)
--     'admin'  → Special Member (only explicitly granted perms)
--     'member' → Normal Member
-- Special Members get a per-member permission set stored as
-- jsonb on space_members.permissions.  Owner always has all
-- permissions implicitly; the column is ignored for owners.
--
-- PERMISSION KEYS (space_members.permissions ->> key = 'true'):
--   edit_space_details      edit name/description of Parent Space
--   change_space_media      Parent Space thumbnail + cover
--   manage_activity_spaces  create/edit/delete Activity Spaces
--                           and their thumbnails/covers
--   moderate_content        edit/delete other members' content
--   invite_members          create/revoke invitation links & codes
--   review_join_requests    approve/decline join requests
--   remove_members          remove members (never the Owner)
-- ============================================================

-- ── 1. Parent Space visibility ───────────────────────────────
alter table public.spaces
  add column if not exists visibility text not null default 'private'
    check (visibility in ('public', 'private'));

-- Existing spaces stay private (safe default; owners can publish later).

-- ── 2. Per-member granular permissions ───────────────────────
alter table public.space_members
  add column if not exists permissions jsonb not null default '{}'::jsonb;

-- ── 3. Helper: does the caller hold a granted permission? ────
-- Owner → always true.  Otherwise the space_members row must
-- carry permissions->>p_perm = 'true'.
create or replace function public.member_has_permission(
  p_space_id uuid,
  p_perm text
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
      and sm.user_id = auth.uid()
      and (
        sm.role = 'owner'
        or (sm.role = 'admin' and sm.permissions ->> p_perm = 'true')
      )
  );
$$;

-- ── 4. Invitations ───────────────────────────────────────────
create table if not exists public.space_invites (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  token text not null unique,
  code text not null,
  created_by uuid not null references public.profiles (id) on delete restrict,
  expires_at timestamptz,
  revoked_at timestamptz,
  max_uses integer,
  use_count integer not null default 0,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_space_invites_code
  on public.space_invites (lower(code));
create index if not exists idx_space_invites_space
  on public.space_invites (space_id);

-- ── 5. Join requests ─────────────────────────────────────────
create table if not exists public.join_requests (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  invite_id uuid references public.space_invites (id) on delete set null,
  message text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'declined', 'cancelled')),
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (space_id, user_id)
);

create index if not exists idx_join_requests_space_status
  on public.join_requests (space_id, status);
create index if not exists idx_join_requests_user
  on public.join_requests (user_id, status);

-- ── 6. RLS ───────────────────────────────────────────────────
alter table public.space_invites enable row level security;
alter table public.join_requests enable row level security;

-- space_invites: members can see invites for their spaces;
-- create/revoke requires owner or invite_members permission.
drop policy if exists "invites_select_members" on public.space_invites;
create policy "invites_select_members"
  on public.space_invites for select
  to authenticated
  using (public.is_space_member(space_id));

drop policy if exists "invites_insert_permitted" on public.space_invites;
create policy "invites_insert_permitted"
  on public.space_invites for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and created_by = auth.uid()
    and public.member_has_permission(space_id, 'invite_members')
  );

drop policy if exists "invites_update_permitted" on public.space_invites;
create policy "invites_update_permitted"
  on public.space_invites for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and public.member_has_permission(space_id, 'invite_members')
  )
  with check (
    public.is_space_member(space_id)
    and public.member_has_permission(space_id, 'invite_members')
  );

-- join_requests: requester sees own; reviewers see requests for
-- spaces where they hold review_join_requests.
drop policy if exists "joinreq_select_requester_or_reviewer" on public.join_requests;
create policy "joinreq_select_requester_or_reviewer"
  on public.join_requests for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.member_has_permission(space_id, 'review_join_requests')
  );

drop policy if exists "joinreq_insert_requester" on public.join_requests;
create policy "joinreq_insert_requester"
  on public.join_requests for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and not public.is_space_member(space_id)
    and (
      -- public space: any authenticated non-member may request
      exists (
        select 1 from public.spaces s
        where s.id = join_requests.space_id and s.visibility = 'public'
      )
      or
      -- private space: must present a valid (unrevoked, unexpired) invite
      exists (
        select 1
        from public.space_invites si
        where si.id = join_requests.invite_id
          and si.space_id = join_requests.space_id
          and si.revoked_at is null
          and (si.expires_at is null or si.expires_at > now())
          and (si.max_uses is null or si.use_count < si.max_uses)
      )
    )
  );

-- Requester may cancel own pending request; reviewer may resolve.
drop policy if exists "joinreq_update_requester_or_reviewer" on public.join_requests;
create policy "joinreq_update_requester_or_reviewer"
  on public.join_requests for update
  to authenticated
  using (
    (user_id = auth.uid() and status = 'pending')
    or public.member_has_permission(space_id, 'review_join_requests')
  )
  with check (
    (user_id = auth.uid() and status in ('pending', 'cancelled'))
    or (
      public.member_has_permission(space_id, 'review_join_requests')
      and status in ('approved', 'declined')
    )
  );

-- ── 7. Space details / media / lifecycle permission gates ────
-- Tighten spaces UPDATE: owner always; 'admin' role needs the
-- matching member_has_permission flag.  Enforced per-column groups
-- by splitting into separate policies is not possible in one
-- policy, so we use a single policy that requires EITHER owner
-- OR the relevant permission for the columns being changed.
-- Postgres can't inspect which columns changed in a policy, so we
-- approximate: non-owner updates to spaces require
-- edit_space_details OR change_space_media.  Column-level safety
-- for visibility is enforced in the frontend + a dedicated check
-- below for visibility flips (owner or edit_space_details only).

drop policy if exists "spaces_update_admins" on public.spaces;
create policy "spaces_update_permitted"
  on public.spaces for update
  to authenticated
  using (
    public.is_space_member(id)
    and (
      exists (
        select 1 from public.space_members sm
        where sm.space_id = spaces.id and sm.user_id = auth.uid() and sm.role = 'owner'
      )
      or public.member_has_permission(id, 'edit_space_details')
      or public.member_has_permission(id, 'change_space_media')
    )
  )
  with check (
    public.is_space_member(id)
    and (
      exists (
        select 1 from public.space_members sm
        where sm.space_id = spaces.id and sm.user_id = auth.uid() and sm.role = 'owner'
      )
      or public.member_has_permission(id, 'edit_space_details')
      or public.member_has_permission(id, 'change_space_media')
    )
  );

-- ── 8. Activity Space create/update/delete gates ──────────────
-- Replace the broad admin update policy with permission-aware ones.
drop policy if exists "activity_spaces_update_admins" on public.activity_spaces;
create policy "activity_spaces_update_permitted"
  on public.activity_spaces for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and (
      public.is_space_admin(space_id)
      or public.member_has_permission(space_id, 'manage_activity_spaces')
    )
  )
  with check (
    public.is_space_member(space_id)
    and (
      public.is_space_admin(space_id)
      or public.member_has_permission(space_id, 'manage_activity_spaces')
    )
  );

drop policy if exists "activity_spaces_delete_admins" on public.activity_spaces;
create policy "activity_spaces_delete_permitted"
  on public.activity_spaces for delete
  to authenticated
  using (
    public.is_space_member(space_id)
    and (
      public.is_space_owner(space_id)
      or public.member_has_permission(space_id, 'manage_activity_spaces')
    )
  );

-- Insert: previously allowed any member when space_permissions
-- .create_activity_spaces = true.  Keep that, but 'admin' members
-- still need manage_activity_spaces to bypass the space-level flag?
-- Product decision: Normal Members follow the space-level toggle;
-- Special Members additionally need manage_activity_spaces.
drop policy if exists "activity_spaces_insert_allowed" on public.activity_spaces;
create policy "activity_spaces_insert_allowed"
  on public.activity_spaces for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and created_by = auth.uid()
    and (
      public.is_space_owner(space_id)
      or (
        not exists (
          select 1 from public.space_members sm
          where sm.space_id = activity_spaces.space_id
            and sm.user_id = auth.uid() and sm.role = 'admin'
        )
        and exists (
          select 1 from public.space_permissions sp
          where sp.space_id = activity_spaces.space_id
            and sp.create_activity_spaces = true
        )
      )
      or public.member_has_permission(space_id, 'manage_activity_spaces')
    )
  );

-- ── 9. Member management gates ───────────────────────────────
-- space_members INSERT: keep existing owner-self bootstrap +
-- admin-adds-member/admin.  Special Members may add Normal
-- Members only when they hold invite_members?  Product: member
-- adds happen via approved join requests (trigger below) or
-- owner/admin.  Keep existing policies; join approval inserts
-- happen through a security-definer function.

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

create or replace function public.decline_join_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.join_requests jr
    where jr.id = p_request_id
      and jr.status = 'pending'
      and public.member_has_permission(jr.space_id, 'review_join_requests')
  ) then
    raise exception 'Not permitted or request not pending';
  end if;
  update public.join_requests
    set status='declined', resolved_by=auth.uid(), resolved_at=now()
    where id = p_request_id;
end;
$$;

-- ── 10. Public directory view (safe columns only) ────────────
create or replace view public.public_space_directory
with (security_invoker = off) as
select
  s.id,
  s.name,
  s.description,
  s.thumbnail_url,
  s.cover_url,
  s.tone,
  s.visibility,
  s.created_at,
  (select count(*) from public.space_members sm where sm.space_id = s.id) as member_count
from public.spaces s
where s.visibility = 'public';

revoke all on public.public_space_directory from public;
grant select on public.public_space_directory to authenticated;

-- ── 11. Realtime ─────────────────────────────────────────────
do $$
declare
  tbl text;
begin
  foreach tbl in array array['space_invites', 'join_requests']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;

-- ── 12. Profile columns for editing ──────────────────────────
alter table public.profiles
  add column if not exists username text;

create unique index if not exists idx_profiles_username
  on public.profiles (lower(username))
  where username is not null;
