import {
  MilkyWayActivity,
  MilkyWayComment,
  MilkyWayFeedItem,
  MilkyWayMediaItem,
  MilkyWayMediaRef,
} from '../../types/milkyWay';
import { getSupabaseClient } from '../supabase/client';

const MW_BUCKET = 'milkyway-media';
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;

export function milkyWayMediaUrl(storagePath: string | null | undefined): string | null {
  if (!storagePath) return null;
  if (/^https?:\/\//.test(storagePath) || storagePath.startsWith('data:')) return storagePath;
  return `${SUPABASE_URL}/storage/v1/object/public/${MW_BUCKET}/${storagePath}`;
}

function mapActivity(row: Record<string, unknown>): MilkyWayActivity {
  return {
    id: row.id as string,
    title: row.title as string,
    description: (row.description as string) ?? '',
    coverStoragePath: (row.cover_storage_path as string) ?? null,
    isMine: Boolean(row.is_mine),
    heartsCount: row.hearts_count == null ? null : Number(row.hearts_count),
    catchupsCount: row.catchups_count == null ? null : Number(row.catchups_count),
    commentsCount: Number(row.comments_count ?? 0),
    viewerHearted: Boolean(row.viewer_hearted),
    viewerCatching: Boolean(row.viewer_catching),
    viewerSaved: Boolean(row.viewer_saved),
    createdAtIso: row.created_at as string,
    updatedAtIso: row.updated_at as string,
    editedAtIso: (row.edited_at as string) ?? undefined,
  };
}

function mapFeedItem(row: Record<string, unknown>): MilkyWayFeedItem {
  return { ...mapActivity(row), feedScore: Number(row.feed_score ?? 0), media: [] };
}
void mapFeedItem;
function mapComment(row: Record<string, unknown>): MilkyWayComment {
  return {
    id: row.id as string,
    activityId: row.activity_id as string,
    authorId: row.author_id as string,
    authorName: (row.author_name as string) ?? 'Member',
    authorHandle: (row.author_handle as string) ?? undefined,
    authorAvatarUrl: (row.author_avatar as string) ?? null,
    authorInitials: (row.author_initials as string) ?? 'M',
    authorTone: (row.author_tone as string) ?? 'slate',
    body: (row.body as string) ?? '',
    editedAtIso: (row.edited_at as string) ?? undefined,
    createdAtIso: row.created_at as string,
  };
}

function mapMedia(row: Record<string, unknown>): MilkyWayMediaItem {
  return {
    id: row.id as string,
    activityId: row.activity_id as string,
    kind: row.kind as 'image' | 'file',
    storagePath: row.storage_path as string,
    name: (row.name as string) ?? '',
    sortOrder: Number(row.sort_order ?? 0),
  };
}

// ── Feed ─────────────────────────────────────────────────────

export interface MilkyWayFeedCursor {
  score: number;
  id: string;
}

export async function fetchMilkyWayFeed(
  cursor: MilkyWayFeedCursor | null,
  limit = 10,
  column = 0
): Promise<MilkyWayFeedItem[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client.rpc('mw_feed_page', {
    p_cursor_score: cursor?.score ?? null,
    p_cursor_id: cursor?.id ?? null,
    p_limit: limit,
    p_column: column,
  });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: Record<string, unknown>) => ({
    ...mapActivity(r),
    feedScore: Number(r.feed_score ?? 0),
    media: Array.isArray(r.media)
      ? (r.media as Array<Record<string, unknown>>).map((m) => ({
          kind: m.kind === 'image' ? ('image' as const) : ('file' as const),
          storagePath: (m.storage_path as string) ?? '',
          name: (m.name as string) ?? '',
        }))
      : [],
  }));
}

export async function fetchMilkyWayActivity(id: string): Promise<MilkyWayActivity | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client
    .from('mw_activities_public')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapActivity(data as Record<string, unknown>) : null;
}

export async function fetchMilkyWayMedia(activityId: string): Promise<MilkyWayMediaItem[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('mw_media_public')
    .select('*')
    .eq('activity_id', activityId)
    .order('sort_order', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: Record<string, unknown>) => mapMedia(r));
}

// ── CRUD (creator only, enforced by RLS) ─────────────────────

export async function createMilkyWayActivity(input: {
  title: string;
  description: string;
  coverStoragePath?: string | null;
}): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new Error('Not authenticated');
  const { data, error } = await client
    .from('mw_activities')
    .insert({
      creator_id: user.id,
      title: input.title.trim(),
      description: input.description.trim(),
      cover_storage_path: input.coverStoragePath ?? null,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

export async function updateMilkyWayActivity(
  id: string,
  patch: { title?: string; description?: string; coverStoragePath?: string | null }
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.title !== undefined) update.title = patch.title.trim();
  if (patch.description !== undefined) update.description = patch.description.trim();
  if (patch.coverStoragePath !== undefined) update.cover_storage_path = patch.coverStoragePath;
  const { error } = await client.from('mw_activities').update(update).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteMilkyWayActivity(id: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client.from('mw_activities').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function addMilkyWayMedia(
  activityId: string,
  items: Array<{ storagePath: string; name: string; kind?: 'image' | 'file'; sortOrder?: number }>
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client.from('mw_activity_media').insert(
    items.map((it, i) => ({
      activity_id: activityId,
      storage_path: it.storagePath,
      name: it.name,
      kind: it.kind ?? 'image',
      sort_order: it.sortOrder ?? i,
    }))
  );
  if (error) throw new Error(error.message);
}

export async function deleteMilkyWayMedia(mediaId: string, storagePath: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client.from('mw_activity_media').delete().eq('id', mediaId);
  if (error) throw new Error(error.message);
  await client.storage.from(MW_BUCKET).remove([storagePath]).catch(() => {});
}

// ── Engagement (self only; own activities blocked by RLS) ────

export async function toggleMilkyWayHeart(
  userId: string,
  activityId: string,
  currentlyActive: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  if (currentlyActive) {
    const { error } = await client
      .from('mw_hearts')
      .delete()
      .eq('activity_id', activityId)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await client
      .from('mw_hearts')
      .insert({ activity_id: activityId, user_id: userId });
    if (error) throw new Error(error.message);
  }
}

export async function toggleMilkyWayCatchup(
  userId: string,
  activityId: string,
  currentlyActive: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  if (currentlyActive) {
    const { error } = await client
      .from('mw_catchups')
      .delete()
      .eq('activity_id', activityId)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await client
      .from('mw_catchups')
      .insert({ activity_id: activityId, user_id: userId });
    if (error) throw new Error(error.message);
  }
}

export async function toggleMilkyWaySaved(
  userId: string,
  activityId: string,
  currentlyActive: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  if (currentlyActive) {
    const { error } = await client
      .from('mw_saved')
      .delete()
      .eq('activity_id', activityId)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await client
      .from('mw_saved')
      .insert({ activity_id: activityId, user_id: userId });
    if (error) throw new Error(error.message);
  }
}

export async function hideMilkyWayActivity(
  userId: string,
  activityId: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('mw_hidden')
    .upsert({ activity_id: activityId, user_id: userId }, { onConflict: 'activity_id,user_id' });
  if (error) throw new Error(error.message);
}

export async function fetchMilkyWayHiddenIds(userId: string): Promise<string[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('mw_hidden')
    .select('activity_id')
    .eq('user_id', userId);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => r.activity_id as string);
}

export async function unhideMilkyWayActivity(
  userId: string,
  activityId: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('mw_hidden')
    .delete()
    .eq('activity_id', activityId)
    .eq('user_id', userId);
  if (error) throw new Error(error.message);
}

export async function fetchMilkyWaySavedIds(userId: string): Promise<string[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('mw_saved')
    .select('activity_id')
    .eq('user_id', userId);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => r.activity_id as string);
}

// ── Comments / discussion (real author profiles) ─────────────

export async function fetchMilkyWayComments(activityId: string): Promise<MilkyWayComment[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('mw_comments_public')
    .select('*')
    .eq('activity_id', activityId)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => mapComment(r as Record<string, unknown>));
}

export async function addMilkyWayComment(
  userId: string,
  activityId: string,
  body: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client.from('mw_comments').insert({
    activity_id: activityId,
    author_id: userId,
    body: body.trim(),
  });
  if (error) throw new Error(error.message);
}

export async function updateMilkyWayComment(commentId: string, body: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('mw_comments')
    .update({ body: body.trim(), edited_at: new Date().toISOString() })
    .eq('id', commentId);
  if (error) throw new Error(error.message);
}

export async function deleteMilkyWayComment(commentId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('mw_comments')
    .update({ is_deleted: true, body: null })
    .eq('id', commentId);
  if (error) throw new Error(error.message);
}

// ── Reports ──────────────────────────────────────────────────

export async function reportMilkyWayContent(input: {
  activityId?: string;
  commentId?: string;
  reason: string;
}): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new Error('Not authenticated');
  const { error } = await client.from('mw_reports').insert({
    activity_id: input.activityId ?? null,
    comment_id: input.commentId ?? null,
    reporter_id: user.id,
    reason: input.reason.trim(),
  });
  if (error) throw new Error(error.message);
}
