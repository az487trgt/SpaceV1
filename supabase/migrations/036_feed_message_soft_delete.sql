-- ============================================================
-- 036 — Soft-delete for Activity Space feed messages only
-- activity_cards.kind = 'message'. Other cards: unchanged
-- hard-delete lifecycle. Soft-delete is irreversible via UPDATE.
-- ============================================================

alter table public.activity_cards
  add column if not exists is_deleted boolean not null default false,
  add column if not exists deleted_at timestamptz;

-- Immutability + moderation guard (fires first, alphabetically).
create or replace function public.activity_cards_immutable_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Ownership/space/type/creation immutable for EVERYONE.
  if NEW.author_id is distinct from OLD.author_id
     or NEW.space_id is distinct from OLD.space_id
     or NEW.activity_space_id is distinct from OLD.activity_space_id
     or NEW.kind is distinct from OLD.kind
     or NEW.created_at is distinct from OLD.created_at then
    raise exception 'Card ownership and type are immutable';
  end if;

  -- Soft-delete is irreversible through UPDATE (all roles).
  if OLD.is_deleted is true and NEW.is_deleted is distinct from true then
    raise exception 'Deleted feed messages cannot be restored';
  end if;

  -- Non-author, non-owner on feed messages: pure soft-delete only.
  if OLD.kind = 'message'
     and auth.uid() is distinct from OLD.author_id
     and not public.is_space_owner(OLD.space_id) then
    if NEW.is_deleted is distinct from true
       or NEW.title is distinct from OLD.title
       or NEW.description is distinct from OLD.description
       or NEW.followable is distinct from OLD.followable
       or NEW.image_preset is distinct from OLD.image_preset
       or NEW.image_url is distinct from OLD.image_url
       or NEW.updated_at is distinct from OLD.updated_at
       or NEW.edited_at is distinct from OLD.edited_at then
      raise exception 'Moderators can only remove feed messages';
    end if;
  end if;
  return NEW;
end $$;

drop trigger if exists trg_activity_cards_immutable_guard on public.activity_cards;
create trigger trg_activity_cards_immutable_guard
  before update on public.activity_cards
  for each row execute function public.activity_cards_immutable_guard();

-- deleted_at stamping (fires second).
create or replace function public.activity_cards_stamp_delete()
returns trigger language plpgsql as $$
begin
  if OLD.kind = 'message' then
    if NEW.is_deleted is true and OLD.is_deleted is distinct from true then
      NEW.deleted_at := now();
    elsif NEW.is_deleted is not true then
      NEW.deleted_at := null;
    else
      NEW.deleted_at := OLD.deleted_at;
    end if;
  else
    NEW.is_deleted := OLD.is_deleted;
    NEW.deleted_at := OLD.deleted_at;
  end if;
  return NEW;
end $$;

drop trigger if exists trg_activity_cards_stamp_delete on public.activity_cards;
create trigger trg_activity_cards_stamp_delete
  before update on public.activity_cards
  for each row execute function public.activity_cards_stamp_delete();

-- UPDATE policy: author-own-non-deleted / owner / moderate_content
-- on message cards by non-owner authors.
drop policy if exists "activity_cards_update_author_or_owner" on public.activity_cards;
create policy "activity_cards_update_author_or_owner"
  on public.activity_cards for update
  to authenticated
  using (
    public.is_space_member(space_id)
    and (
      (author_id = auth.uid() and is_deleted = false)
      or public.is_space_owner(space_id)
      or (
        kind = 'message'
        and public.member_has_permission(space_id, 'moderate_content')
        and not exists (
          select 1 from public.space_members om
          where om.space_id = activity_cards.space_id
            and om.user_id = activity_cards.author_id
            and om.role = 'owner'
        )
      )
    )
  )
  with check (true);
