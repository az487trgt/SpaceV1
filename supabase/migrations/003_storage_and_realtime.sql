-- SPACE — Supabase Storage & Realtime Configuration

-- 1. Private storage bucket for Space thumbnails, covers, and attachments
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'space-media',
  'space-media',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'application/pdf']
)
on conflict (id) do nothing;

-- Path convention: <folder>/<space_id_or_user_id>/<timestamp>-<filename>
-- Members may read objects belonging to spaces they belong to, or their own user-scoped folder.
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
    )
  );

create policy "space_media_insert_authorized"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'space-media'
    and (
      (storage.foldername(name))[2] = auth.uid()::text
      or exists (
        select 1
        from public.space_members sm
        where sm.user_id = auth.uid()
          and sm.space_id::text = (storage.foldername(name))[2]
      )
    )
  );

create policy "space_media_delete_owner"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'space-media'
    and owner = auth.uid()
  );

-- 2. Enable Supabase Realtime publications for live updates
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.activity_cards;
alter publication supabase_realtime add table public.ideas;
alter publication supabase_realtime add table public.member_activity_status;
alter publication supabase_realtime add table public.activity_spaces;
