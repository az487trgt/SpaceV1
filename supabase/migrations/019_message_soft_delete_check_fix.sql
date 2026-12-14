-- Fix: soft-deleting a message sets body = null, which violates
-- messages_type_payload_chk for message_type = 'message'.
-- The is_deleted column (added in migration 006/007) exists precisely so
-- deleted rows can have their content wiped; the CHECK was never updated
-- to permit that. Relax ONLY the 'message' branch for is_deleted rows.

alter table public.messages
  drop constraint messages_type_payload_chk;

alter table public.messages
  add constraint messages_type_payload_chk check (
    (message_type = 'message' and (body is not null or is_deleted = true)) or
    (message_type = 'activity' and activity_card_id is not null) or
    (message_type = 'idea' and idea_id is not null)
  );
