-- Interface scaling preference (per user, synced across devices)
alter table public.profiles
  add column if not exists ui_scale real not null default 1.0
  check (ui_scale between 0.8 and 1.3);
