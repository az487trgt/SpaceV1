-- SPACE — PostgreSQL Row Level Security (RLS) Policies
-- Guarantees:
--   1. Only members of a Parent Space can read or write its content.
--   2. Users can only modify their own personal Catch-up/Done and Saved records.
--   3. Users cannot escalate their own role to admin or owner.
--   4. Space owner/admin permissions are enforced in SQL, not only in UI.

-- Membership helper functions
create or replace function public.is_space_member(p_space_id uuid)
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
  );
$$;

create or replace function public.is_space_admin(p_space_id uuid)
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
      and sm.role in ('owner', 'admin')
  );
$$;

create or replace function public.is_space_owner(p_space_id uuid)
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
      and sm.role = 'owner'
  );
$$;

-- Enable RLS across all tables
alter table public.profiles enable row level security;
alter table public.spaces enable row level security;
alter table public.space_members enable row level security;
alter table public.space_permissions enable row level security;
alter table public.activity_spaces enable row level security;
alter table public.activity_space_memberships enable row level security;
alter table public.activity_cards enable row level security;
alter table public.ideas enable row level security;
alter table public.messages enable row level security;
alter table public.member_activity_status enable row level security;
alter table public.saved_items enable row level security;
alter table public.attachments enable row level security;
alter table public.activity_comments enable row level security;
alter table public.reactions enable row level security;

-- PROFILES
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1
      from public.space_members me
      join public.space_members other on other.space_id = me.space_id
      where me.user_id = auth.uid() and other.user_id = profiles.id
    )
  );

create policy "profiles_update_self"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- SPACES
create policy "spaces_select_members"
  on public.spaces for select
  to authenticated
  using (public.is_space_member(id));

create policy "spaces_insert_authenticated"
  on public.spaces for insert
  to authenticated
  with check (created_by = auth.uid());

create policy "spaces_update_admins"
  on public.spaces for update
  to authenticated
  using (public.is_space_admin(id))
  with check (public.is_space_admin(id));

create policy "spaces_delete_owner"
  on public.spaces for delete
  to authenticated
  using (public.is_space_owner(id));

-- SPACE MEMBERS (prevent self-escalation!)
create policy "space_members_select_members"
  on public.space_members for select
  to authenticated
  using (public.is_space_member(space_id));

create policy "space_members_insert_admins_only"
  on public.space_members for insert
  to authenticated
  with check (
    public.is_space_admin(space_id)
    and role in ('admin', 'member')
  );

create policy "space_members_update_owner_or_admin"
  on public.space_members for update
  to authenticated
  using (
    public.is_space_admin(space_id)
    and user_id <> auth.uid()
  )
  with check (
    public.is_space_admin(space_id)
    and user_id <> auth.uid()
    and (
      role <> 'owner' or public.is_space_owner(space_id)
    )
  );

create policy "space_members_delete_admin_or_self_leave"
  on public.space_members for delete
  to authenticated
  using (
    (user_id = auth.uid() and role <> 'owner')
    or (public.is_space_admin(space_id) and role <> 'owner')
  );

-- SPACE PERMISSIONS
create policy "space_permissions_select_members"
  on public.space_permissions for select
  to authenticated
  using (public.is_space_member(space_id));

create policy "space_permissions_update_admins"
  on public.space_permissions for update
  to authenticated
  using (public.is_space_admin(space_id))
  with check (public.is_space_admin(space_id));

-- ACTIVITY SPACES
create policy "activity_spaces_select_members"
  on public.activity_spaces for select
  to authenticated
  using (public.is_space_member(space_id));

create policy "activity_spaces_insert_allowed"
  on public.activity_spaces for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and created_by = auth.uid()
    and (
      public.is_space_admin(space_id)
      or exists (
        select 1 from public.space_permissions sp
        where sp.space_id = activity_spaces.space_id
          and sp.create_activity_spaces = true
      )
    )
  );

create policy "activity_spaces_update_admins"
  on public.activity_spaces for update
  to authenticated
  using (public.is_space_admin(space_id))
  with check (public.is_space_admin(space_id));

-- ACTIVITY SPACE MEMBERSHIPS
create policy "asm_select_members"
  on public.activity_space_memberships for select
  to authenticated
  using (public.is_space_member(space_id));

create policy "asm_insert_self_or_admin"
  on public.activity_space_memberships for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and (
      (user_id = auth.uid() and can_manage = false)
      or public.is_space_admin(space_id)
    )
  );

create policy "asm_update_self_subscription_or_admin"
  on public.activity_space_memberships for update
  to authenticated
  using (
    public.is_space_admin(space_id)
    or user_id = auth.uid()
  )
  with check (
    public.is_space_admin(space_id)
    or (user_id = auth.uid() and can_manage = false)
  );

-- ACTIVITY CARDS
create policy "activity_cards_select_members"
  on public.activity_cards for select
  to authenticated
  using (public.is_space_member(space_id));

create policy "activity_cards_insert_members"
  on public.activity_cards for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and author_id = auth.uid()
  );

create policy "activity_cards_update_author_or_admin"
  on public.activity_cards for update
  to authenticated
  using (author_id = auth.uid() or public.is_space_admin(space_id))
  with check (author_id = auth.uid() or public.is_space_admin(space_id));

-- IDEAS
create policy "ideas_select_members"
  on public.ideas for select
  to authenticated
  using (public.is_space_member(space_id));

create policy "ideas_insert_members"
  on public.ideas for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and publisher_id = auth.uid()
  );

-- MESSAGES (Convo & Activity Feed)
create policy "messages_select_members"
  on public.messages for select
  to authenticated
  using (public.is_space_member(space_id));

create policy "messages_insert_members"
  on public.messages for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and author_id = auth.uid()
  );

create policy "messages_delete_author_or_admin"
  on public.messages for delete
  to authenticated
  using (author_id = auth.uid() or public.is_space_admin(space_id));

-- MEMBER ACTIVITY STATUS (Strictly isolated per individual member!)
create policy "member_status_select_self"
  on public.member_activity_status for select
  to authenticated
  using (user_id = auth.uid() and public.is_space_member(space_id));

create policy "member_status_insert_self"
  on public.member_activity_status for insert
  to authenticated
  with check (user_id = auth.uid() and public.is_space_member(space_id));

create policy "member_status_update_self"
  on public.member_activity_status for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "member_status_delete_self"
  on public.member_activity_status for delete
  to authenticated
  using (user_id = auth.uid());

-- SAVED ITEMS (Strictly isolated per individual member!)
create policy "saved_items_select_self"
  on public.saved_items for select
  to authenticated
  using (user_id = auth.uid() and public.is_space_member(space_id));

create policy "saved_items_insert_self"
  on public.saved_items for insert
  to authenticated
  with check (user_id = auth.uid() and public.is_space_member(space_id));

create policy "saved_items_delete_self"
  on public.saved_items for delete
  to authenticated
  using (user_id = auth.uid());

-- ATTACHMENTS
create policy "attachments_select_members"
  on public.attachments for select
  to authenticated
  using (public.is_space_member(space_id));

create policy "attachments_insert_members"
  on public.attachments for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and uploader_id = auth.uid()
  );

-- COMMENTS
create policy "comments_select_members"
  on public.activity_comments for select
  to authenticated
  using (public.is_space_member(space_id));

create policy "comments_insert_members"
  on public.activity_comments for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and author_id = auth.uid()
  );

-- REACTIONS
create policy "reactions_select_members"
  on public.reactions for select
  to authenticated
  using (public.is_space_member(space_id));

create policy "reactions_insert_self"
  on public.reactions for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and user_id = auth.uid()
  );

create policy "reactions_delete_self"
  on public.reactions for delete
  to authenticated
  using (user_id = auth.uid());
