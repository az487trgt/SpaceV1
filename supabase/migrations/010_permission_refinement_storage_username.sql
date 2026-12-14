-- ============================================================
-- SPACE — Migration 010: Permission Refinement, Column-Level
-- Enforcement, Storage Authorization, Username Uniqueness,
-- Invite Resolution RPCs
-- ============================================================

-- ── 1. Refined Special Member permission keys ────────────────
-- Old bundled keys are mapped to their replacements so existing
-- grants keep working:
--   manage_activity_spaces → create/edit/delete_activity_spaces
--                          + change_activity_space_media
--   change_space_media     → change_space_thumbnail
--                          + change_space_cover
-- New keys:
--   edit_space_details
--   change_space_thumbnail
--   change_space_cover
--   create_activity_spaces
--   edit_activity_spaces
--   delete_activity_spaces
--   change_activity_space_media
--   moderate_content
--   invite_members
--   review_join_requests
--   remove_members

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
        or (
          sm.role = 'admin'
          and (
            sm.permissions ->> p_perm = 'true'
            or (
              p_perm in (
                'create_activity_spaces',
                'edit_activity_spaces',
                'delete_activity_spaces',
                'change_activity_space_media'
              )
              and sm.permissions ->> 'manage_activity_spaces' = 'true'
            )
            or (
              p_perm in ('change_space_thumbnail', 'change_space_cover')
              and sm.permissions ->> 'change_space_media' = 'true'
            )
          )
        )
      )
  );
$$;

-- Backfill: expand legacy bundled grants into the new keys so
-- existing Special Members keep their effective permissions.
update public.space_members sm
set permissions = sm.permissions
  || case
       when sm.permissions ->> 'manage_activity_spaces' = 'true' then
         '{"create_activity_spaces":true,"edit_activity_spaces":true,"delete_activity_spaces":true,"change_activity_space_media":true}'::jsonb
       else '{}'::jsonb
     end
  || case
       when sm.permissions ->> 'change_space_media' = 'true' then
         '{"change_space_thumbnail":true,"change_space_cover":true}'::jsonb
       else '{}'::jsonb
     end
where sm.role = 'admin'
  and (
    sm.permissions ->> 'manage_activity_spaces' = 'true'
    or sm.permissions ->> 'change_space_media' = 'true'
  );

-- ── 2. Column-level enforcement on spaces ────────────────────
-- RLS policies cannot restrict which columns change, so a
-- BEFORE UPDATE trigger validates permission per column group.
-- Owner bypasses; members with no relevant grant cannot touch
-- the protected columns at all.

create or replace function public.enforce_space_update_permissions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  select role into v_role
  from public.space_members
  where space_id = old.id and user_id = auth.uid();

  if v_role is null or v_role = 'owner' then
    return new;
  end if;

  -- name / description → edit_space_details
  if (new.name is distinct from old.name
      or new.description is distinct from old.description)
     and not public.member_has_permission(old.id, 'edit_space_details') then
    raise exception 'Not permitted to edit Space details';
  end if;

  -- thumbnail_url → change_space_thumbnail
  if new.thumbnail_url is distinct from old.thumbnail_url
     and not public.member_has_permission(old.id, 'change_space_thumbnail') then
    raise exception 'Not permitted to change Space thumbnail';
  end if;

  -- cover_url → change_space_cover
  if new.cover_url is distinct from old.cover_url
     and not public.member_has_permission(old.id, 'change_space_cover') then
    raise exception 'Not permitted to change Space cover';
  end if;

  -- visibility → Owner only
  if new.visibility is distinct from old.visibility and v_role <> 'owner' then
    raise exception 'Only the Owner can change Space visibility';
  end if;

  return new;
end;
$$;

drop trigger if exists spaces_update_permission_guard on public.spaces;
create trigger spaces_update_permission_guard
  before update on public.spaces
  for each row execute function public.enforce_space_update_permissions();

-- ── 3. Column-level enforcement on activity_spaces ───────────
create or replace function public.enforce_activity_space_update_permissions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  select role into v_role
  from public.space_members
  where space_id = old.space_id and user_id = auth.uid();

  if v_role is null or v_role = 'owner' then
    return new;
  end if;

  if (new.name is distinct from old.name
      or new.description is distinct from old.description
      or new.permissions is distinct from old.permissions)
     and not (
       public.member_has_permission(old.space_id, 'edit_activity_spaces')
       or public.member_has_permission(old.space_id, 'manage_activity_spaces')
     ) then
    raise exception 'Not permitted to edit Activity Space details';
  end if;

  if (new.thumbnail_url is distinct from old.thumbnail_url
      or new.cover_url is distinct from old.cover_url)
     and not (
       public.member_has_permission(old.space_id, 'change_activity_space_media')
       or public.member_has_permission(old.space_id, 'manage_activity_spaces')
     ) then
    raise exception 'Not permitted to change Activity Space media';
  end if;

  return new;
end;
$$;

drop trigger if exists activity_spaces_update_permission_guard on public.activity_spaces;
create trigger activity_spaces_update_permission_guard
  before update on public.activity_spaces
  for each row execute function public.enforce_activity_space_update_permissions();

-- Align row-level UPDATE policy with refined keys.
drop policy if exists "activity_spaces_update_permitted" on public.activity_spaces;
create policy "activity_spaces_update_permitted"
  on public.activity_spaces for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and (
      public.is_space_admin(space_id)
      or public.member_has_permission(space_id, 'edit_activity_spaces')
      or public.member_has_permission(space_id, 'change_activity_space_media')
      or public.member_has_permission(space_id, 'manage_activity_spaces')
    )
  )
  with check (
    public.is_space_member(space_id)
    and (
      public.is_space_admin(space_id)
      or public.member_has_permission(space_id, 'edit_activity_spaces')
      or public.member_has_permission(space_id, 'change_activity_space_media')
      or public.member_has_permission(space_id, 'manage_activity_spaces')
    )
  );

drop policy if exists "activity_spaces_delete_permitted" on public.activity_spaces;
create policy "activity_spaces_delete_permitted"
  on public.activity_spaces for delete
  to authenticated
  using (
    public.is_space_member(space_id)
    and (
      public.is_space_owner(space_id)
      or public.member_has_permission(space_id, 'delete_activity_spaces')
      or public.member_has_permission(space_id, 'manage_activity_spaces')
    )
  );

-- ── 4. Storage authorization fix ─────────────────────────────
-- Folder-aware insert policy:
--   <uid>/…                       → own folder (avatars etc.)
--   space-thumbnails/<spaceId>   → change_space_thumbnail or
--                                  change_space_cover permission
--   activity-thumbnails/<spaceId>→ member of the space (needed at
--                                  creation time by normal members;
--                                  row-level trigger guards edits)
--   attachments/<spaceId>        → member of the space
-- Everything else is denied.

drop policy if exists "space_media_insert_authorized" on storage.objects;
create policy "space_media_insert_authorized"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'space-media'
    and (
      (storage.foldername(name))[2] = auth.uid()::text
      or (
        (storage.foldername(name))[1] = 'space-thumbnails'
        and exists (
          select 1 from public.space_members sm
          where sm.space_id::text = (storage.foldername(name))[2]
            and sm.user_id = auth.uid()
            and (
              sm.role = 'owner'
              or sm.permissions ->> 'change_space_thumbnail' = 'true'
              or sm.permissions ->> 'change_space_cover' = 'true'
              or sm.permissions ->> 'change_space_media' = 'true'
            )
        )
      )
      or (
        (storage.foldername(name))[1] in ('activity-thumbnails', 'attachments')
        and exists (
          select 1 from public.space_members sm
          where sm.space_id::text = (storage.foldername(name))[2]
            and sm.user_id = auth.uid()
        )
      )
    )
  );

-- ── 5. Username uniqueness (case-insensitive) ────────────────
-- profiles.handle is already UNIQUE but case-sensitive and stores
-- the '@' prefix.  Add a case-insensitive unique index so
-- '@Az' and '@az' cannot coexist.
create unique index if not exists idx_profiles_handle_lower
  on public.profiles (lower(handle))
  where handle is not null;

-- ── 6. Invite resolution RPCs (for non-members) ──────────────
-- Returns only safe preview fields; never grants membership.

create or replace function public.get_invite_info(p_token text)
returns table (
  invite_id uuid,
  space_id uuid,
  space_name text,
  space_description text,
  thumbnail_url text,
  cover_url text,
  tone text,
  valid boolean,
  reason text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.space_invites%rowtype;
  v_space public.spaces%rowtype;
  v_reason text;
begin
  select * into v_inv from public.space_invites where token = p_token;
  if not found then
    return query select null::uuid, null::uuid, null::text, null::text, null::text,
      null::text, null::text, false, 'not_found'::text;
    return;
  end if;
  select * into v_space from public.spaces where id = v_inv.space_id;

  v_reason := null;
  if v_inv.revoked_at is not null then v_reason := 'revoked';
  elsif v_inv.expires_at is not null and v_inv.expires_at <= now() then v_reason := 'expired';
  elsif v_inv.max_uses is not null and v_inv.use_count >= v_inv.max_uses then v_reason := 'exhausted';
  elsif v_space.visibility <> 'private' then v_reason := 'not_private';
  end if;

  return query select v_inv.id, v_inv.space_id, v_space.name, v_space.description,
    v_space.thumbnail_url, v_space.cover_url, v_space.tone,
    v_reason is null, v_reason;
end;
$$;

create or replace function public.get_invite_by_code(p_code text)
returns table (
  invite_id uuid,
  space_id uuid,
  space_name text,
  space_description text,
  thumbnail_url text,
  cover_url text,
  tone text,
  valid boolean,
  reason text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.space_invites%rowtype;
begin
  select * into v_inv from public.space_invites
  where lower(code) = lower(trim(p_code))
  order by created_at desc
  limit 1;
  if not found then
    return query select null::uuid, null::uuid, null::text, null::text, null::text,
      null::text, null::text, false, 'not_found'::text;
    return;
  end if;
  return query select * from public.get_invite_info(v_inv.token);
end;
$$;

grant execute on function public.get_invite_info(text) to authenticated;
grant execute on function public.get_invite_by_code(text) to authenticated;
grant execute on function public.approve_join_request(uuid) to authenticated;
grant execute on function public.decline_join_request(uuid) to authenticated;
