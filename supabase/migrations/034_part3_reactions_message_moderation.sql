-- ============================================================
-- 034 — Part 3: emoji reactions + message moderation hardening
--
-- 1. reactions.emoji — multiple emoji reactions per user per target
-- 2. messages moderation — moderate_content may REMOVE others'
--    messages but never edit them, and never touch the Owner's
-- 3. reaction target validation (message must exist, same space)
-- ============================================================

-- ── 1. Emoji reactions ──────────────────────────────────────
alter table public.reactions
  add column if not exists emoji text not null default '❤️';

alter table public.reactions
  drop constraint if exists reactions_target_type_target_id_user_id_key;

alter table public.reactions
  add constraint reactions_unique_user_emoji
  unique (target_type, target_id, user_id, emoji);

-- Validate message targets: must exist, not deleted, same space.
create or replace function public.reactions_validate_target()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_msg public.messages%rowtype;
begin
  if NEW.target_type = 'message' then
    select * into v_msg from public.messages where id = NEW.target_id;
    if not found then
      raise exception 'Reaction target does not exist';
    end if;
    if v_msg.is_deleted then
      raise exception 'Cannot react to a deleted message';
    end if;
    if v_msg.space_id <> NEW.space_id then
      raise exception 'Reaction space does not match message space';
    end if;
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_reactions_validate_target on public.reactions;
create trigger trg_reactions_validate_target
  before insert on public.reactions
  for each row execute function public.reactions_validate_target();

-- ── 2. Message moderation ───────────────────────────────────
-- Helper: is this message authored by the space Owner?
create or replace function public.message_authored_by_space_owner(p_message_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.messages m
    join public.space_members sm
      on sm.space_id = m.space_id and sm.user_id = m.author_id and sm.role = 'owner'
    where m.id = p_message_id
  );
$$;

-- DELETE: author, Owner, or moderate_content holder (non-owner authors only)
drop policy if exists "messages_delete_author_or_admin" on public.messages;
create policy "messages_delete_author_or_admin"
  on public.messages for delete
  to authenticated
  using (
    author_id = auth.uid()
    or public.is_space_owner(space_id)
    or (
      public.member_has_permission(space_id, 'moderate_content')
      and not public.message_authored_by_space_owner(id)
    )
  );

-- UPDATE: author (edit own), Owner (full), or moderate_content holder
-- (soft-delete only — enforced by trigger below)
drop policy if exists "messages_update_author_or_admin" on public.messages;
create policy "messages_update_author_or_admin"
  on public.messages
  for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and (
      (author_id = auth.uid() and is_deleted = false)
      or public.is_space_owner(space_id)
      or (
        public.member_has_permission(space_id, 'moderate_content')
        and not public.message_authored_by_space_owner(id)
      )
    )
  )
  with check (
    author_id = (select author_id from public.messages m2 where m2.id = messages.id)
    and space_id = (select space_id from public.messages m2 where m2.id = messages.id)
  );

-- Moderators (non-author, non-owner) may ONLY soft-delete:
-- body/edited_at must stay untouched and is_deleted must become true.
create or replace function public.messages_moderation_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is distinct from OLD.author_id
     and not public.is_space_owner(OLD.space_id) then
    if NEW.body is distinct from OLD.body
       or NEW.edited_at is distinct from OLD.edited_at
       or NEW.is_deleted is distinct from true then
      raise exception 'Moderators can only remove messages';
    end if;
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_messages_moderation_guard on public.messages;
create trigger trg_messages_moderation_guard
  before update on public.messages
  for each row execute function public.messages_moderation_guard();
