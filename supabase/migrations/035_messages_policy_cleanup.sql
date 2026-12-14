-- ============================================================
-- 035 — Post-034 audit fixes
--   1. Drop orphaned messages_update_author_or_moderator (020)
--      — superseded by messages_update_author_or_admin (034)
--   2. messages_moderation_guard pins EVERY column for
--      non-author, non-owner updates — pure soft-delete only
-- ============================================================

drop policy if exists "messages_update_author_or_moderator" on public.messages;

create or replace function public.messages_moderation_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is distinct from OLD.author_id
     and not public.is_space_owner(OLD.space_id) then
    if NEW.author_id is distinct from OLD.author_id
       or NEW.space_id is distinct from OLD.space_id
       or NEW.body is distinct from OLD.body
       or NEW.edited_at is distinct from OLD.edited_at
       or NEW.is_deleted is distinct from true
       or NEW.message_type is distinct from OLD.message_type
       or NEW.idea_id is distinct from OLD.idea_id
       or NEW.activity_card_id is distinct from OLD.activity_card_id
       or NEW.created_at is distinct from OLD.created_at then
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
