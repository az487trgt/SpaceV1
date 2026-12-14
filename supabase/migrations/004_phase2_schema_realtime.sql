-- SPACE — Phase 2 Migration
-- Adds per-Activity-Space permission columns, profile self-insert fallback,
-- co-member storage read rule, and full Realtime publication coverage.

-- 1. Persist per-Activity-Space permissions on activity_spaces
alter table public.activity_spaces
  add column if not exists members_can_post boolean not null default true,
  add column if not exists members_can_publish_activities boolean not null default true,
  add column if not exists members_can_upload boolean not null default true,
  add column if not exists require_approval_for_followable boolean not null default false;

-- 2. Safety-net self-insert policy on profiles (in addition to auth trigger)
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_insert_self'
  ) then
    create policy "profiles_insert_self"
      on public.profiles for insert
      to authenticated
      with check (id = auth.uid());
  end if;
end $$;

-- 3. Enforce per-Activity-Space posting permission on activity_cards insert
drop policy if exists "activity_cards_insert_members" on public.activity_cards;
create policy "activity_cards_insert_members"
  on public.activity_cards for insert
  to authenticated
  with check (
    public.is_space_member(space_id)
    and author_id = auth.uid()
    and (
      public.is_space_admin(space_id)
      or exists (
        select 1
        from public.activity_spaces act
        where act.id = activity_cards.activity_space_id
          and (
            (activity_cards.kind = 'message' and act.members_can_post = true)
            or (activity_cards.kind = 'activity' and act.members_can_publish_activities = true)
          )
      )
    )
  );

-- 4. Allow co-members in the same Parent Space to read creator-scoped thumbnails
drop policy if exists "space_media_select_authorized" on storage.objects;
create policy "space_media_select_authorized"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'space-media'
    and (
      (storage.foldername(name))[2] = auth.uid()::text
      or exists (
        select 1
        from public.space_members sm
        where sm.user_id = auth.uid()
          and sm.space_id::text = (storage.foldername(name))[2]
      )
      or exists (
        select 1
        from public.space_members me
        join public.space_members owner_m on owner_m.space_id = me.space_id
        where me.user_id = auth.uid()
          and owner_m.user_id::text = (storage.foldername(name))[2]
      )
    )
  );

-- 5. Expand Realtime publication to comments, reactions, saved items, and permissions
do $$
declare
  tbl text;
begin
  foreach tbl in array array['activity_comments', 'reactions', 'saved_items', 'space_permissions', 'space_members']
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;
