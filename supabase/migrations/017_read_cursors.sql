-- ============================================================
-- SPACE — Migration 017: per-member read cursors
-- ============================================================
-- Unread indicators are derived from existing content
-- (messages, activity cards, comments) compared against a
-- persistent per-member last-read timestamp.  No notification
-- rows are duplicated — the cursor IS the read state.
--
-- scope values:
--   'convo'          ref_id = parent space id   (Convo messages)
--   'as_feed'        ref_id = activity space id (feed/discussion)
--   'as_activities'  ref_id = activity space id (new activities)
-- ============================================================

create table if not exists public.read_cursors (
  user_id uuid not null references public.profiles (id) on delete cascade,
  scope text not null check (scope in ('convo', 'as_feed', 'as_activities')),
  ref_id uuid not null,
  last_read_at timestamptz not null default now(),
  primary key (user_id, scope, ref_id)
);

alter table public.read_cursors enable row level security;

drop policy if exists "read_cursors_own" on public.read_cursors;
create policy "read_cursors_own"
  on public.read_cursors for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
