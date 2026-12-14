-- ============================================================
-- SPACE — Migration 013: Avatar Read Access + Invite Helpers
-- ============================================================
--
-- ROOT CAUSE of missing cross-account avatars:
--   Avatar objects live at avatars/<user_id>/<file> in the
--   private space-media bucket.  The select policy only allows
--   reading objects whose second path segment is the caller's
--   own uid OR a space the caller belongs to.  Another user's
--   avatar folder matches neither, so createSignedUrl fails
--   and their picture never renders for anyone else.
--
--   Avatars are identity metadata shown throughout the app
--   (chat, member lists, search) — they must be readable by
--   any authenticated user, exactly like profiles are visible
--   to co-members.  Objects remain private to anonymous users.
-- ============================================================

drop policy if exists "space_media_select_avatars" on storage.objects;
create policy "space_media_select_avatars"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'space-media'
    and (storage.foldername(name))[1] = 'avatars'
  );
