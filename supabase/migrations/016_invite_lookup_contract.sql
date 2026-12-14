-- ============================================================
-- SPACE — Migration 016: enforce invite-lookup RPC contract
-- ============================================================
--
-- ROOT CAUSE of "No invitation was provided":
--   request_to_join correctly requires p_invite_id for private
--   Spaces, but the frontend received inviteId = null from the
--   lookup RPCs.  The live get_invite_info / get_invite_by_code
--   definitions can drift from migration 010 because
--   CREATE OR REPLACE cannot change a function's OUT columns —
--   an older variant without invite_id would survive re-runs.
--
-- FIX:
--   DROP and recreate both functions with the exact contract
--   the frontend depends on (invite_id first).  Idempotent and
--   safe to run even if the functions already match.
-- ============================================================

drop function if exists public.get_invite_by_code(text);
drop function if exists public.get_invite_info(text);

create function public.get_invite_info(p_token text)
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
  elsif v_inv.invitee_id is not null and v_inv.invitee_id <> auth.uid() then v_reason := 'wrong_recipient';
  end if;

  return query select v_inv.id, v_inv.space_id, v_space.name, v_space.description,
    v_space.thumbnail_url, v_space.cover_url, v_space.tone,
    v_reason is null, v_reason;
end;
$$;

create function public.get_invite_by_code(p_code text)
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
