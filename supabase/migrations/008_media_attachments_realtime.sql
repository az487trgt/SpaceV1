-- ============================================================
-- SPACE — Migration 008: Activity Media, Attachments & Realtime
-- ============================================================
--
-- PURPOSE
-- -------
-- 1. Allow Activity Cards to carry multiple image + file attachments.
--    The `attachments` table already exists (migration 001) with
--    RLS policies for select/insert/delete (migrations 002/006).
--    This migration only widens storage limits, adds an index,
--    and publishes the table to Realtime.
--
-- 2. Widen the `space-media` bucket so general documents are
--    allowed, not just images and PDFs.  The bucket stays private;
--    access is still gated by the storage.objects policies from
--    migrations 003/004, which require the caller to be a member
--    of the Parent Space that owns the folder's scope id.
--
-- Storage path convention (unchanged):
--   <folder>/<parent_space_id>/<timestamp>-<filename>
--   foldername(name))[2] = parent_space_id  →  member check applies.
--
-- ============================================================

-- ── 1. Storage bucket: larger files, any MIME type ───────────
-- 25 MB per object.  allowed_mime_types = NULL removes the MIME
-- allowlist; the bucket remains private and membership-gated, so
-- arbitrary document types are safe to accept.  The client still
-- validates type/size for UX and shows clear errors.

update storage.buckets
set
  file_size_limit = 26214400,          -- 25 MB
  allowed_mime_types = null            -- any MIME type
where id = 'space-media';

-- ── 2. Attachment lookup index ───────────────────────────────
create index if not exists idx_attachments_card
  on public.attachments (activity_card_id);

-- ── 3. Realtime: publish attachments ─────────────────────────
-- Follows the same guarded pattern as migrations 004/006/007.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'attachments'
  ) then
    alter publication supabase_realtime add table public.attachments;
  end if;
end $$;

-- ============================================================
-- NOTES — no schema changes required for the other features:
--
-- * "My Shelf" inside an Activity Space reads the existing
--   member_activity_status table, which is already per-user
--   (RLS: user_id = auth.uid()) and carries activity_space_id,
--   so filtering by the current Activity Space needs no new
--   columns or tables.
--
-- * Activity Space cover pictures reuse the existing
--   activity_spaces.thumbnail_url / cover_url columns.
--
-- * Activity thumbnails reuse activity_cards.image_url /
--   image_preset.  The application stores the storage *path*
--   (not an expiring signed URL) in these columns and signs
--   URLs at read time, so images persist across refreshes.
--
-- * Attachment metadata lives in public.attachments
--   (kind 'image' | 'file' | 'link', storage_path, mime_type,
--   size_label).  File bytes live only in the space-media bucket.
-- ============================================================
