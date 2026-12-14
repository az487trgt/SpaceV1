-- ============================================================
-- 026 — Personal notification preferences
-- ============================================================
-- One row per user. global_enabled=false mutes everything.
-- space_mutes is a jsonb array of Parent Space ids the user
-- does not want notifications from. Event toggles control
-- which activity types notify. All preferences are personal.

create table if not exists public.notification_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  global_enabled boolean not null default true,
  convo_messages boolean not null default true,
  new_activities boolean not null default true,
  activity_comments boolean not null default true,
  announcements boolean not null default true,
  space_mutes jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;

create policy "notif_prefs_own"
  on public.notification_preferences for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
