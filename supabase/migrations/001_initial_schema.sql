-- SPACE — Initial Relational Schema
-- Supports: Parent Spaces, One Shared Convo per Parent Space, Activity Spaces,
-- Activity Cards, Ideas, Personal Catch-up/Done Records, Saved Items, Attachments, and Permissions.

create extension if not exists pgcrypto;

-- 1. Profiles (1-to-1 with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  handle text unique,
  initials text not null default 'M',
  tone text not null default 'blue' check (tone in ('blue', 'slate', 'teal', 'amber', 'rose', 'indigo')),
  avatar_url text,
  bio text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Parent Spaces (each has Activity Spaces and exactly one shared Convo)
create table if not exists public.spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  description text not null default '',
  thumbnail_url text,
  cover_url text,
  tone text not null default 'blue' check (tone in ('blue', 'slate', 'teal', 'amber', 'rose', 'indigo')),
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Space Members & Roles
create table if not exists public.space_members (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  joined_at timestamptz not null default now(),
  unique (space_id, user_id)
);

-- 4. Space-Level Permissions
create table if not exists public.space_permissions (
  space_id uuid primary key references public.spaces (id) on delete cascade,
  send_messages boolean not null default true,
  share_images boolean not null default true,
  upload_files boolean not null default true,
  share_links boolean not null default true,
  create_activity_spaces boolean not null default true,
  invite_members boolean not null default true,
  publish_activity_cards boolean not null default true,
  publish_followable_cards boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 5. Activity Spaces (focused environments inside a Parent Space)
create table if not exists public.activity_spaces (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  description text not null default '',
  icon text not null default '◈',
  tone text not null default 'blue' check (tone in ('blue', 'slate', 'teal', 'amber', 'rose', 'indigo')),
  thumbnail_url text,
  cover_url text,
  cover_preset text not null default 'abstract',
  is_private boolean not null default false,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Per-Activity-Space Memberships & Granular Permissions
create table if not exists public.activity_space_memberships (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  activity_space_id uuid not null references public.activity_spaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  subscribed boolean not null default false,
  can_post boolean not null default true,
  can_publish_activities boolean not null default true,
  can_upload boolean not null default true,
  can_manage boolean not null default false,
  created_at timestamptz not null default now(),
  unique (activity_space_id, user_id)
);

-- 7. Activity Cards (and Activity Space feed items)
create table if not exists public.activity_cards (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  activity_space_id uuid not null references public.activity_spaces (id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  description text not null default '',
  kind text not null default 'activity' check (kind in ('activity', 'message')),
  followable boolean not null default false,
  image_preset text,
  image_url text,
  author_id uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 8. Ideas (shared in Parent Space Convo with title, description, publisher, timestamp)
create table if not exists public.ideas (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  description text not null default '',
  publisher_id uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now()
);

-- 9. Messages
-- Architectural invariant:
--   * activity_space_id IS NULL  => belongs to the Parent Space's single shared Convo
--   * activity_space_id IS NOT NULL => belongs to that Activity Space's feed
-- Supports 3 Convo content types: 'message', 'activity', 'idea'.
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  activity_space_id uuid references public.activity_spaces (id) on delete cascade,
  message_type text not null default 'message' check (message_type in ('message', 'activity', 'idea')),
  body text,
  activity_card_id uuid references public.activity_cards (id) on delete set null,
  idea_id uuid references public.ideas (id) on delete set null,
  author_id uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint messages_type_payload_chk check (
    (message_type = 'message' and body is not null) or
    (message_type = 'activity' and activity_card_id is not null) or
    (message_type = 'idea' and idea_id is not null)
  )
);

-- 10. Personal Catch-up / Done Records (strictly per user + activity card)
create table if not exists public.member_activity_status (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  space_id uuid not null references public.spaces (id) on delete cascade,
  activity_space_id uuid not null references public.activity_spaces (id) on delete cascade,
  activity_card_id uuid not null references public.activity_cards (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'done')),
  updated_at timestamptz not null default now(),
  unique (activity_card_id, user_id)
);

-- 11. Saved Items (My Shelf -> Saved)
create table if not exists public.saved_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  space_id uuid not null references public.spaces (id) on delete cascade,
  activity_card_id uuid references public.activity_cards (id) on delete cascade,
  idea_id uuid references public.ideas (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint saved_items_target_chk check (
    (activity_card_id is not null and idea_id is null) or
    (activity_card_id is null and idea_id is not null)
  ),
  unique (user_id, activity_card_id),
  unique (user_id, idea_id)
);

-- 12. Attachments & Links
create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  activity_space_id uuid references public.activity_spaces (id) on delete cascade,
  activity_card_id uuid references public.activity_cards (id) on delete cascade,
  message_id uuid references public.messages (id) on delete cascade,
  uploader_id uuid not null references public.profiles (id) on delete restrict,
  kind text not null check (kind in ('file', 'image', 'link')),
  name text not null,
  storage_path text,
  external_url text,
  mime_type text,
  size_label text,
  created_at timestamptz not null default now()
);

-- 13. Activity Comments / Discussion
create table if not exists public.activity_comments (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  activity_card_id uuid not null references public.activity_cards (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete restrict,
  body text not null check (char_length(trim(body)) > 0),
  created_at timestamptz not null default now()
);

-- 14. Reactions
create table if not exists public.reactions (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  target_type text not null check (target_type in ('activity_card', 'message', 'idea')),
  target_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (target_type, target_id, user_id)
);

-- Helpful Indexes
create index if not exists idx_space_members_user on public.space_members (user_id);
create index if not exists idx_activity_spaces_space on public.activity_spaces (space_id);
create index if not exists idx_messages_convo on public.messages (space_id, created_at) where activity_space_id is null;
create index if not exists idx_messages_activity_feed on public.messages (activity_space_id, created_at) where activity_space_id is not null;
create index if not exists idx_member_status_user on public.member_activity_status (user_id, status);
create index if not exists idx_saved_items_user on public.saved_items (user_id);
create index if not exists idx_attachments_space on public.attachments (space_id);

-- Timestamp update helper
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_touch on public.profiles;
create trigger trg_profiles_touch before update on public.profiles
for each row execute function public.touch_updated_at();

drop trigger if exists trg_spaces_touch on public.spaces;
create trigger trg_spaces_touch before update on public.spaces
for each row execute function public.touch_updated_at();

drop trigger if exists trg_activity_spaces_touch on public.activity_spaces;
create trigger trg_activity_spaces_touch before update on public.activity_spaces
for each row execute function public.touch_updated_at();

drop trigger if exists trg_member_status_touch on public.member_activity_status;
create trigger trg_member_status_touch before update on public.member_activity_status
for each row execute function public.touch_updated_at();

-- Auto-create profile when a Supabase Auth user signs up
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    split_part(new.email, '@', 1),
    'Member'
  );
  insert into public.profiles (id, display_name, handle, initials)
  values (
    new.id,
    v_name,
    '@' || lower(regexp_replace(v_name, '[^a-zA-Z0-9]', '', 'g')) || '_' || substr(new.id::text, 1, 4),
    upper(left(v_name, 2))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

-- Auto-enroll Space creator as 'owner' and initialize default permissions
create or replace function public.handle_new_space()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.space_members (space_id, user_id, role)
  values (new.id, new.created_by, 'owner')
  on conflict (space_id, user_id) do nothing;

  insert into public.space_permissions (space_id)
  values (new.id)
  on conflict (space_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_space_created on public.spaces;
create trigger on_space_created
after insert on public.spaces
for each row execute function public.handle_new_space();
