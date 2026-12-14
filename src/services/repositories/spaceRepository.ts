import {
  ActivityCard,
  ActivitySpace,
  ActivitySpacePermissions,
  ConvoEntry,
  CreateSpaceInput,
  JoinRequest,
  MemberActivityStatus,
  MemberPermissionKey,
  MessageRead,
  ParentSpace,
  Profile,
  ReadCursor,
  ReadScope,
  SavedRecord,
  SpaceInvite,
  SpacePermissions,
  SpaceRole,
  SpaceVisibility,
} from '../../types/domain';
import { formatIsoTimestamp, formatSmartTimestamp } from '../../utils/time';
import { pickToneForName } from '../../utils/thumbnail';
import { getSupabaseClient } from '../supabase/client';
import { assertAuthenticatedSession, toSpaceOperationError } from '../supabase/errors';
import { deleteSpaceMediaObjects, isStorageMediaPath, MEDIA_BUCKET } from '../storageService';

const SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

/**
 * Signs every stored `space-media` path in `values` and returns a
 * path → signed-URL map.  Absolute URLs (legacy signed URLs, external
 * links) and data URLs are ignored.  Failures degrade to an empty map so
 * a signing problem never blocks the whole workspace snapshot.
 */
async function signMediaPaths(
  client: NonNullable<ReturnType<typeof getSupabaseClient>>,
  values: Array<string | null | undefined>
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const paths = Array.from(
    new Set(values.filter((v): v is string => isStorageMediaPath(v)))
  );
  if (paths.length === 0) return map;
  try {
    const { data } = await client.storage
      .from(MEDIA_BUCKET)
      .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
    (data ?? []).forEach((item, index) => {
      const p = (item as { path?: string }).path ?? paths[index];
      const url = (item as { signedUrl?: string; signedURL?: string }).signedUrl ??
        (item as { signedURL?: string }).signedURL;
      if (p && url) map.set(p, url);
    });
  } catch {
    // Signing is best-effort; unresolved paths fall back to raw values.
  }
  return map;
}

export interface SpaceSnapshot {
  profiles: Profile[];
  parentSpaces: ParentSpace[];
  activitySpaces: ActivitySpace[];
  activities: ActivityCard[];
  convoEntries: ConvoEntry[];
  memberStatuses: MemberActivityStatus[];
  savedRecords: SavedRecord[];
  spaceInvites: SpaceInvite[];
  joinRequests: JoinRequest[];
  readCursors: ReadCursor[];
  messageReads: MessageRead[];
}

const SPACE_PERMISSION_COLUMN_MAP: Record<keyof SpacePermissions, string> = {
  sendMessages: 'send_messages',
  shareImages: 'share_images',
  uploadFiles: 'upload_files',
  shareLinks: 'share_links',
  createActivitySpaces: 'create_activity_spaces',
  inviteMembers: 'invite_members',
  publishActivityCards: 'publish_activity_cards',
  publishFollowableCards: 'publish_followable_cards',
};

const ACTIVITY_PERMISSION_COLUMN_MAP: Record<keyof ActivitySpacePermissions, string> = {
  membersCanPost: 'members_can_post',
  membersCanPublishActivities: 'members_can_publish_activities',
  membersCanUpload: 'members_can_upload',
  requireApprovalForFollowable: 'require_approval_for_followable',
};

export async function fetchSupabaseWorkspaceSnapshot(userId: string): Promise<SpaceSnapshot> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase client is not configured.');
  }

  const [
    profilesRes,
    spacesRes,
    membersRes,
    permsRes,
    activitySpacesRes,
    asmRes,
    cardsRes,
    ideasRes,
    messagesRes,
    statusesRes,
    savedRes,
    attachmentsRes,
    commentsRes,
    reactionsRes,
    invitesRes,
    joinReqRes,
    cursorsRes,
    msgReadsRes,
  ] = await Promise.all([
    client.from('profiles').select('*'),
    client.from('spaces').select('*').order('created_at', { ascending: true }),
    client.from('space_members').select('*'),
    client.from('space_permissions').select('*'),
    client.from('activity_spaces').select('*').order('created_at', { ascending: true }),
    client.from('activity_space_memberships').select('*').eq('user_id', userId),
    client.from('activity_cards').select('*').order('created_at', { ascending: true }),
    client.from('ideas').select('*').order('created_at', { ascending: true }),
    client.from('messages').select('*').order('created_at', { ascending: true }),
    client.from('member_activity_status').select('*').eq('user_id', userId),
    client.from('saved_items').select('*').eq('user_id', userId),
    client.from('attachments').select('*'),
    client.from('activity_comments').select('*').order('created_at', { ascending: true }),
    client.from('reactions').select('*'),
    client.from('space_invites').select('*').order('created_at', { ascending: false }),
    client.from('join_requests').select('*').order('created_at', { ascending: false }),
    // read_cursors may not exist until migration 017 is applied —
    // tolerate failure and treat as empty.
    client.from('read_cursors').select('*').eq('user_id', userId),
    // Tolerate absence until migration 018 is applied.
    client.from('message_reads').select('*'),
  ]);

  if (spacesRes.error) throw new Error(spacesRes.error.message);

  // Resolve stored media paths (thumbnails, covers, card images,
  // attachment objects) into fresh signed URLs for this session.
  const signedMedia = await signMediaPaths(client, [
    ...(spacesRes.data ?? []).flatMap((s) => [s.thumbnail_url, s.cover_url]),
    ...(activitySpacesRes.data ?? []).flatMap((a) => [a.thumbnail_url, a.cover_url]),
    ...(cardsRes.data ?? []).map((c) => c.image_url),
    ...(attachmentsRes.data ?? []).map((att) => att.storage_path),
    ...(profilesRes.data ?? []).map((p) => p.avatar_url),
  ]);
  const mediaUrl = (v: string | null | undefined): string | null | undefined =>
    v ? signedMedia.get(v) ?? v : v;

  const profileMap = new Map<string, Profile>();
  const profiles: Profile[] = (profilesRes.data ?? []).map((p) => {
    const profile: Profile = {
      id: p.id,
      name: p.display_name || 'Member',
      handle: p.handle || `@${(p.display_name || 'member').toLowerCase().replace(/\s+/g, '')}`,
      initials: p.initials || (p.display_name || 'M').slice(0, 2).toUpperCase(),
      tone: p.tone || 'slate',
      avatarUrl: mediaUrl(p.avatar_url),
      bio: p.bio ?? '',
      online: true,
      uiScale: typeof p.ui_scale === 'number' ? p.ui_scale : 1,
    };
    profileMap.set(profile.id, profile);
    return profile;
  });

  const parentSpaces: ParentSpace[] = (spacesRes.data ?? []).map((s) => {
    const spaceMembers = (membersRes.data ?? []).filter((m) => m.space_id === s.id);
    const roles: Record<string, SpaceRole> = {};
    spaceMembers.forEach((m) => {
      roles[m.user_id] = m.role;
    });
    const perm = (permsRes.data ?? []).find((p) => p.space_id === s.id);
    const memberPerms: Record<string, MemberPermissionKey[]> = {};
    spaceMembers.forEach((m) => {
      const perms = (m.permissions ?? {}) as Record<string, unknown>;
      memberPerms[m.user_id] = Object.keys(perms).filter(
        (k) => perms[k] === true
      ) as MemberPermissionKey[];
    });
    return {
      id: s.id,
      name: s.name,
      description: s.description ?? '',
      thumbnailUrl: mediaUrl(s.thumbnail_url),
      coverUrl: mediaUrl(s.cover_url),
      tone: s.tone ?? pickToneForName(s.name),
      visibility: (s.visibility === 'public' ? 'public' : 'private') as SpaceVisibility,
      createdBy: s.created_by,
      createdAt: s.created_at,
      memberIds: spaceMembers.map((m) => m.user_id),
      roles,
      memberPermissions: memberPerms,
      permissions: {
        sendMessages: perm?.send_messages ?? true,
        shareImages: perm?.share_images ?? true,
        uploadFiles: perm?.upload_files ?? true,
        shareLinks: perm?.share_links ?? true,
        createActivitySpaces: perm?.create_activity_spaces ?? true,
        inviteMembers: perm?.invite_members ?? true,
        publishActivityCards: perm?.publish_activity_cards ?? true,
        publishFollowableCards: perm?.publish_followable_cards ?? true,
      },
    };
  });

  const allReactions = reactionsRes.data ?? [];

  const activitySpaces: ActivitySpace[] = (activitySpacesRes.data ?? []).map((a) => {
    const space = parentSpaces.find((p) => p.id === a.space_id);
    const membership = (asmRes.data ?? []).find((m) => m.activity_space_id === a.id);
    return {
      id: a.id,
      parentSpaceId: a.space_id,
      name: a.name,
      description: a.description ?? '',
      icon: a.icon || '◈',
      tone: a.tone || 'slate',
      thumbnailUrl: mediaUrl(a.thumbnail_url),
      coverUrl: mediaUrl(a.cover_url),
      coverPreset: a.cover_preset || 'abstract',
      preview: a.description || 'Activity Space',
      lastBy: profileMap.get(a.created_by)?.name ?? 'Member',
      lastTime: formatIsoTimestamp(a.updated_at || a.created_at),
      memberCount: space?.memberIds.length ?? 1,
      subscribed: membership?.subscribed ?? false,
      isArchived: a.is_archived ?? false,
      permissions: {
        membersCanPost: a.members_can_post ?? true,
        membersCanPublishActivities: a.members_can_publish_activities ?? true,
        membersCanUpload: a.members_can_upload ?? true,
        requireApprovalForFollowable: a.require_approval_for_followable ?? false,
      },
    };
  });

  const activities: ActivityCard[] = (cardsRes.data ?? []).map((c) => {
    const author = profileMap.get(c.author_id);
    const cardAttachments = (attachmentsRes.data ?? []).filter(
      (att) => att.activity_card_id === c.id && att.kind !== 'link'
    );
    const cardLinks = (attachmentsRes.data ?? []).filter(
      (att) => att.activity_card_id === c.id && att.kind === 'link'
    );
    const cardComments = (commentsRes.data ?? [])
      .filter((cm) => cm.activity_card_id === c.id)
      .map((cm) => ({
        id: cm.id,
        activityId: c.id,
        authorId: cm.author_id,
        authorName: profileMap.get(cm.author_id)?.name ?? 'Member',
        text: cm.body,
        timestamp: formatIsoTimestamp(cm.created_at),
        createdAtIso: cm.created_at,
      }));
    const cardReactions = allReactions
      .filter((r) => r.target_type === 'activity_card' && r.target_id === c.id)
      .map((r) => r.user_id as string);

    return {
      id: c.id,
      parentSpaceId: c.space_id,
      activitySpaceId: c.activity_space_id,
      title: c.title,
      description: c.description ?? '',
      authorId: c.author_id,
      authorName: author?.name ?? 'Member',
      timestamp: formatSmartTimestamp(c.created_at),
      createdAtIso: c.created_at,
      editedAtIso: c.edited_at ?? null,
      isDeleted: c.is_deleted ?? false,
      deletedAtIso: c.deleted_at ?? null,
      kind: c.kind === 'message' ? 'message' : 'activity',
      imagePreset: c.image_preset,
      imageUrl: mediaUrl(c.image_url) ?? null,
      attachments: cardAttachments.map((att) => ({
        id: att.id,
        name: att.name,
        kind: att.kind,
        url:
          att.external_url ??
          (att.storage_path ? signedMedia.get(att.storage_path) : undefined) ??
          undefined,
        sizeLabel: att.size_label,
        mimeType: att.mime_type ?? undefined,
        uploaderId: att.uploader_id,
        storagePath: att.storage_path ?? undefined,
      })),
      links: cardLinks.map((lnk) => ({
        id: lnk.id,
        name: lnk.name,
        kind: 'link',
        url: lnk.external_url,
      })),
      followable: Boolean(c.followable),
      reactionUserIds: cardReactions,
      emojiReactions: groupEmojiReactions(allReactions, 'activity_card', c.id),
      comments: cardComments,
    };
  });

  const ideaMap = new Map(
    (ideasRes.data ?? []).map((idea) => {
      const ideaReactions = allReactions
        .filter((r) => r.target_type === 'idea' && r.target_id === idea.id)
        .map((r) => r.user_id as string);
      return [
        idea.id,
        {
          id: idea.id,
          parentSpaceId: idea.space_id,
          title: idea.title,
          description: idea.description ?? '',
          publisherId: idea.publisher_id,
          publisherName: profileMap.get(idea.publisher_id)?.name ?? 'Member',
          timestamp: formatIsoTimestamp(idea.created_at),
          createdAtIso: idea.created_at,
          reactionUserIds: ideaReactions,
        },
      ];
    })
  );

  const convoEntries: ConvoEntry[] = (messagesRes.data ?? [])
    .filter((m) => m.activity_space_id === null)
    .map((m) => {
      const linkedIdea = m.idea_id ? ideaMap.get(m.idea_id) : undefined;
      const entryReactions = linkedIdea
        ? linkedIdea.reactionUserIds
        : allReactions
            .filter((r) => r.target_type === 'message' && r.target_id === m.id)
            .map((r) => r.user_id as string);

      return {
        id: m.id,
        parentSpaceId: m.space_id,
        type: m.message_type,
        authorId: m.author_id,
        authorName: profileMap.get(m.author_id)?.name ?? 'Member',
        timestamp: formatIsoTimestamp(m.created_at),
        createdAtIso: m.created_at,
        editedAtIso: m.edited_at ?? null,
        isDeleted: m.is_deleted ?? false,
        text: m.body ?? undefined,
        activityId: m.activity_card_id ?? undefined,
        idea: linkedIdea,
        reactionUserIds: entryReactions,
        emojiReactions: linkedIdea
          ? []
          : groupEmojiReactions(allReactions, 'message', m.id),
      };
    });

  const memberStatuses: MemberActivityStatus[] = (statusesRes.data ?? []).map((st) => ({
    id: st.id,
    userId: st.user_id,
    parentSpaceId: st.space_id,
    activitySpaceId: st.activity_space_id,
    activityId: st.activity_card_id,
    status: st.status,
    updatedAtIso: st.updated_at,
  }));

  const savedRecords: SavedRecord[] = (savedRes.data ?? []).map((sv) => ({
    id: sv.id,
    userId: sv.user_id,
    parentSpaceId: sv.space_id,
    activityId: sv.activity_card_id ?? undefined,
    ideaId: sv.idea_id ?? undefined,
    savedAtIso: sv.created_at,
  }));

  const spaceInvites: SpaceInvite[] = (invitesRes.data ?? []).map((iv) => ({
    id: iv.id,
    spaceId: iv.space_id,
    token: iv.token,
    code: iv.code,
    createdBy: iv.created_by,
    inviteeId: iv.invitee_id ?? null,
    response: iv.response ?? null,
    respondedAt: iv.responded_at ?? null,
    expiresAt: iv.expires_at,
    revokedAt: iv.revoked_at,
    maxUses: iv.max_uses,
    useCount: iv.use_count,
    createdAt: iv.created_at,
  }));

  const joinRequests: JoinRequest[] = (joinReqRes.data ?? []).map((jr) => ({
    id: jr.id,
    spaceId: jr.space_id,
    userId: jr.user_id,
    message: jr.message ?? '',
    status: jr.status,
    createdAt: jr.created_at,
  }));

  const readCursors: ReadCursor[] = (cursorsRes.data ?? []).map((c) => ({
    userId: c.user_id,
    scope: c.scope as ReadScope,
    refId: c.ref_id,
    lastReadAt: c.last_read_at,
  }));

  const messageReads: MessageRead[] = (msgReadsRes.data ?? []).map((r) => ({
    messageId: r.message_id,
    userId: r.user_id,
    spaceId: r.space_id,
    readAt: r.read_at,
  }));

  return {
    profiles,
    parentSpaces,
    activitySpaces,
    activities,
    convoEntries,
    memberStatuses,
    savedRecords,
    spaceInvites,
    joinRequests,
    readCursors,
    messageReads,
  };
}

/** Mark all Convo messages in a Space as read by the caller. */
export async function markSupabaseConvoRead(spaceId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.rpc('mark_convo_read', { p_space_id: spaceId });
  if (error) throw new Error(error.message);
}

/** Persist the caller's read cursor for a scope (upsert, own rows only). */
export async function markSupabaseReadCursor(
  userId: string,
  scope: ReadScope,
  refId: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('read_cursors').upsert(
    { user_id: userId, scope, ref_id: refId, last_read_at: new Date().toISOString() },
    { onConflict: 'user_id,scope,ref_id' }
  );
  if (error) throw new Error(error.message);
}

export async function createSupabaseParentSpace(
  userId: string,
  input: CreateSpaceInput
): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  await assertAuthenticatedSession(client, userId, 'Space creation');

  // The id is generated client-side and the INSERT does NOT use RETURNING (.select()).
  // RETURNING makes Postgres also check the spaces SELECT policy against the new row,
  // which requires membership — but the owner membership row is created by an AFTER
  // INSERT trigger that has not run yet, so RETURNING fails with
  // "new row violates row-level security policy". Without RETURNING only the
  // INSERT policy (created_by = auth.uid()) applies, and RLS stays unchanged.
  const id = crypto.randomUUID();
  const { error } = await client.from('spaces').insert({
    id,
    name: input.name.trim(),
    description: input.description?.trim() ?? '',
    thumbnail_url: input.thumbnailUrl ?? null,
    cover_url: input.coverUrl ?? null,
    tone: input.tone ?? pickToneForName(input.name),
    visibility: input.visibility === 'public' ? 'public' : 'private',
    created_by: userId,
  });

  if (error) throw toSpaceOperationError('Space creation', error);
  return id;
}

export async function createSupabaseActivitySpace(
  userId: string,
  parentSpaceId: string,
  input: CreateSpaceInput
): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { data, error } = await client
    .from('activity_spaces')
    .insert({
      space_id: parentSpaceId,
      name: input.name.trim(),
      description: input.description?.trim() ?? '',
      thumbnail_url: input.thumbnailUrl ?? null,
      cover_url: input.coverUrl ?? null,
      tone: input.tone ?? pickToneForName(input.name),
      cover_preset: 'abstract',
      icon: '◈',
      created_by: userId,
    })
    .select('id')
    .single();

  if (error || !data) throw new Error(error?.message || 'Failed to create activity space.');
  return data.id;
}

export async function postSupabaseConvoMessage(
  userId: string,
  parentSpaceId: string,
  text: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client.from('messages').insert({
    space_id: parentSpaceId,
    activity_space_id: null,
    message_type: 'message',
    body: text,
    author_id: userId,
  });
  if (error) throw new Error(error.message);
}

export async function postSupabaseConvoIdea(
  userId: string,
  parentSpaceId: string,
  title: string,
  description: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { data: idea, error: ideaError } = await client
    .from('ideas')
    .insert({
      space_id: parentSpaceId,
      title,
      description,
      publisher_id: userId,
    })
    .select('id')
    .single();

  if (ideaError || !idea) throw new Error(ideaError?.message || 'Failed to create idea.');

  const { error: msgError } = await client.from('messages').insert({
    space_id: parentSpaceId,
    activity_space_id: null,
    message_type: 'idea',
    body: title,
    idea_id: idea.id,
    author_id: userId,
  });
  if (msgError) throw new Error(msgError.message);
}

export async function postSupabaseConvoActivity(
  userId: string,
  parentSpaceId: string,
  activityCardId: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client.from('messages').insert({
    space_id: parentSpaceId,
    activity_space_id: null,
    message_type: 'activity',
    activity_card_id: activityCardId,
    author_id: userId,
  });
  if (error) throw new Error(error.message);
}

export async function createAndShareSupabaseActivityInConvo(
  userId: string,
  parentSpaceId: string,
  payload: {
    activitySpaceId: string;
    title: string;
    description: string;
    followable: boolean;
  }
): Promise<void> {
  const cardId = await postSupabaseActivitySpaceItem(userId, parentSpaceId, payload.activitySpaceId, {
    kind: 'activity',
    title: payload.title,
    description: payload.description,
    followable: payload.followable,
  });
  await postSupabaseConvoActivity(userId, parentSpaceId, cardId);
}

export interface SupabaseAttachmentInsert {
  name: string;
  kind: 'file' | 'image' | 'link';
  storagePath?: string;
  externalUrl?: string;
  mimeType?: string;
  sizeLabel?: string;
}

export async function postSupabaseActivitySpaceItem(
  userId: string,
  parentSpaceId: string,
  activitySpaceId: string,
  input: {
    kind: 'activity' | 'message';
    title: string;
    description: string;
    followable: boolean;
    link?: string;
    imageUrl?: string | null;
    attachments?: SupabaseAttachmentInsert[];
  }
): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { data: card, error } = await client
    .from('activity_cards')
    .insert({
      space_id: parentSpaceId,
      activity_space_id: activitySpaceId,
      title: input.title,
      description: input.description,
      kind: input.kind,
      followable: input.followable,
      image_url: input.imageUrl ?? null,
      author_id: userId,
    })
    .select('id')
    .single();

  if (error || !card) throw new Error(error?.message || 'Failed to publish activity.');

  if (input.link) {
    const cleanName = input.link.replace(/^https?:\/\//i, '');
    const { error: attError } = await client.from('attachments').insert({
      space_id: parentSpaceId,
      activity_space_id: activitySpaceId,
      activity_card_id: card.id,
      uploader_id: userId,
      kind: 'link',
      name: cleanName,
      external_url: input.link,
    });
    if (attError) throw new Error(attError.message);
  }

  if (input.attachments && input.attachments.length > 0) {
    await addSupabaseActivityAttachments(
      userId,
      parentSpaceId,
      activitySpaceId,
      card.id,
      input.attachments
    );
  }

  return card.id;
}

/**
 * Adds file/image/link attachment rows to an existing Activity Card.
 * Storage objects must already have been uploaded via storageService.
 */
export async function addSupabaseActivityAttachments(
  userId: string,
  parentSpaceId: string,
  activitySpaceId: string,
  activityCardId: string,
  items: SupabaseAttachmentInsert[]
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  if (items.length === 0) return;

  const { error } = await client.from('attachments').insert(
    items.map((item) => ({
      space_id: parentSpaceId,
      activity_space_id: activitySpaceId,
      activity_card_id: activityCardId,
      uploader_id: userId,
      kind: item.kind,
      name: item.name,
      storage_path: item.storagePath ?? null,
      external_url: item.externalUrl ?? null,
      mime_type: item.mimeType ?? null,
      size_label: item.sizeLabel ?? null,
    }))
  );
  if (error) throw new Error(error.message);
}

/** Deletes one attachment row and its storage object (best-effort). */
export async function deleteSupabaseAttachment(attachmentId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { data: row, error: fetchError } = await client
    .from('attachments')
    .select('storage_path')
    .eq('id', attachmentId)
    .single();
  if (fetchError) throw new Error(fetchError.message);

  const { error } = await client.from('attachments').delete().eq('id', attachmentId);
  if (error) throw new Error(error.message);

  if (row?.storage_path) {
    await deleteSpaceMediaObjects([row.storage_path]);
  }
}

/** Updates an Activity Space's thumbnail and/or cover (stored media paths). */
export async function updateSupabaseActivitySpaceMedia(
  activitySpaceId: string,
  patch: { thumbnailUrl?: string | null; coverUrl?: string | null }
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const update: Record<string, string | null> = {};
  if ('thumbnailUrl' in patch) update.thumbnail_url = patch.thumbnailUrl ?? null;
  if ('coverUrl' in patch) update.cover_url = patch.coverUrl ?? null;
  const { error } = await client
    .from('activity_spaces')
    .update(update)
    .eq('id', activitySpaceId);
  if (error) throw new Error(error.message);
}

/** Updates an Activity Card's cover/thumbnail image (stored media path). */
export async function updateSupabaseActivityCardImage(
  activityCardId: string,
  imageUrl: string | null
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('activity_cards')
    .update({ image_url: imageUrl })
    .eq('id', activityCardId);
  if (error) throw new Error(error.message);
}

/** Removes only the caller's personal Catch-up/Done record — never the shared Activity. */
export async function deleteSupabaseMemberStatus(statusId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('member_activity_status')
    .delete()
    .eq('id', statusId);
  if (error) throw new Error(error.message);
}

export async function upsertSupabaseMemberStatus(
  userId: string,
  parentSpaceId: string,
  activitySpaceId: string,
  activityCardId: string,
  status: 'pending' | 'done'
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client.from('member_activity_status').upsert(
    {
      user_id: userId,
      space_id: parentSpaceId,
      activity_space_id: activitySpaceId,
      activity_card_id: activityCardId,
      status,
    },
    { onConflict: 'activity_card_id,user_id' }
  );
  if (error) throw new Error(error.message);
}

export async function toggleSupabaseSaveActivity(
  userId: string,
  parentSpaceId: string,
  activityCardId: string,
  currentlySaved: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  if (currentlySaved) {
    const { error } = await client
      .from('saved_items')
      .delete()
      .eq('user_id', userId)
      .eq('activity_card_id', activityCardId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await client.from('saved_items').insert({
      user_id: userId,
      space_id: parentSpaceId,
      activity_card_id: activityCardId,
    });
    if (error) throw new Error(error.message);
  }
}

export async function toggleSupabaseReaction(
  userId: string,
  parentSpaceId: string,
  targetType: 'activity_card' | 'message' | 'idea',
  targetId: string,
  currentlyLiked: boolean,
  emoji = '❤️'
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  if (currentlyLiked) {
    const { error } = await client
      .from('reactions')
      .delete()
      .eq('user_id', userId)
      .eq('target_type', targetType)
      .eq('target_id', targetId)
      .eq('emoji', emoji);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await client.from('reactions').insert({
      space_id: parentSpaceId,
      target_type: targetType,
      target_id: targetId,
      user_id: userId,
      emoji,
    });
    if (error) throw new Error(error.message);
  }
}

/** Group reaction rows into [{emoji, userIds}] for a single target. */
export function groupEmojiReactions(
  rows: Array<{ target_type: string; target_id: string; user_id: string; emoji?: string | null }>,
  targetType: string,
  targetId: string
): { emoji: string; userIds: string[] }[] {
  const map = new Map<string, string[]>();
  for (const r of rows) {
    if (r.target_type !== targetType || r.target_id !== targetId) continue;
    const e = r.emoji || '❤️';
    const arr = map.get(e) ?? [];
    arr.push(r.user_id as string);
    map.set(e, arr);
  }
  return [...map.entries()].map(([emoji, userIds]) => ({ emoji, userIds }));
}

export async function addSupabaseActivityComment(
  userId: string,
  parentSpaceId: string,
  activityCardId: string,
  body: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client.from('activity_comments').insert({
    space_id: parentSpaceId,
    activity_card_id: activityCardId,
    author_id: userId,
    body,
  });
  if (error) throw new Error(error.message);
}

export async function updateSupabaseSpacePermission(
  parentSpaceId: string,
  key: keyof SpacePermissions,
  value: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const column = SPACE_PERMISSION_COLUMN_MAP[key];
  const { error } = await client
    .from('space_permissions')
    .update({ [column]: value })
    .eq('space_id', parentSpaceId);
  if (error) throw new Error(error.message);
}

export async function updateSupabaseMemberRole(
  parentSpaceId: string,
  memberId: string,
  role: SpaceRole
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('space_members')
    .update({ role })
    .eq('space_id', parentSpaceId)
    .eq('user_id', memberId);
  if (error) throw new Error(error.message);
}

export async function updateSupabaseActivitySpacePermission(
  activitySpaceId: string,
  key: keyof ActivitySpacePermissions,
  value: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const column = ACTIVITY_PERMISSION_COLUMN_MAP[key];
  const { error } = await client
    .from('activity_spaces')
    .update({ [column]: value })
    .eq('id', activitySpaceId);
  if (error) throw new Error(error.message);
}

export async function toggleSupabaseActivitySpaceSubscribe(
  userId: string,
  parentSpaceId: string,
  activitySpaceId: string,
  subscribed: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client.from('activity_space_memberships').upsert(
    {
      user_id: userId,
      space_id: parentSpaceId,
      activity_space_id: activitySpaceId,
      subscribed,
    },
    { onConflict: 'activity_space_id,user_id' }
  );
  if (error) throw new Error(error.message);
}

export async function removeSupabaseActivitySpaceMember(
  activitySpaceId: string,
  memberId: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('activity_space_memberships')
    .delete()
    .eq('activity_space_id', activitySpaceId)
    .eq('user_id', memberId);
  if (error) throw new Error(error.message);
}

/** All activity_space_memberships rows for one Activity Space (members can read them via RLS). */
export async function fetchSupabaseActivitySpaceMemberships(
  activitySpaceId: string
): Promise<Array<Record<string, unknown>>> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('activity_space_memberships')
    .select('*')
    .eq('activity_space_id', activitySpaceId);
  if (error) throw new Error(error.message);
  return (data ?? []) as Array<Record<string, unknown>>;
}

/** Subscribe a parent-space member to an Activity Space (creates/updates their asm row). */
export async function subscribeSupabaseActivitySpaceMember(
  parentSpaceId: string,
  activitySpaceId: string,
  memberId: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client.from('activity_space_memberships').upsert(
    {
      user_id: memberId,
      space_id: parentSpaceId,
      activity_space_id: activitySpaceId,
      subscribed: true,
    },
    { onConflict: 'activity_space_id,user_id' }
  );
  if (error) throw new Error(error.message);
}

/** Unsubscribe keeps the asm row but clears the subscribed flag. */
export async function unsubscribeSupabaseActivitySpaceMember(
  activitySpaceId: string,
  memberId: string
): Promise<void> {
  await updateSupabaseActivitySpaceMember(activitySpaceId, memberId, { subscribed: false });
}

export async function updateSupabaseActivitySpaceMember(
  activitySpaceId: string,
  memberId: string,
  patch: { subscribed?: boolean; canManage?: boolean }
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const update: Record<string, boolean> = {};
  if (patch.subscribed !== undefined) update.subscribed = patch.subscribed;
  if (patch.canManage !== undefined) update.can_manage = patch.canManage;
  const { error } = await client
    .from('activity_space_memberships')
    .update(update)
    .eq('activity_space_id', activitySpaceId)
    .eq('user_id', memberId);
  if (error) throw new Error(error.message);
}

export async function leaveSupabaseActivitySpace(
  activitySpaceId: string,
  userId: string
): Promise<void> {
  await removeSupabaseActivitySpaceMember(activitySpaceId, userId);
}

// ── Message edit & soft-delete ──────────────────────────────────────────────

export async function editSupabaseMessage(
  messageId: string,
  newBody: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('messages')
    .update({ body: newBody, edited_at: new Date().toISOString() })
    .eq('id', messageId);
  if (error) throw new Error(error.message);
}

export async function softDeleteSupabaseMessage(messageId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('messages')
    .update({ is_deleted: true, body: null })
    .eq('id', messageId);
  if (error) throw new Error(error.message);
}

export async function hardDeleteSupabaseMessage(messageId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('messages')
    .delete()
    .eq('id', messageId);
  if (error) throw new Error(error.message);
}

// ── Idea edit & delete ───────────────────────────────────────────────────────

export async function editSupabaseIdea(
  ideaId: string,
  title: string,
  description: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('ideas')
    .update({ title, description })
    .eq('id', ideaId);
  if (error) throw new Error(error.message);
}

export async function deleteSupabaseIdea(ideaId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client.from('ideas').delete().eq('id', ideaId);
  if (error) throw new Error(error.message);
}

// ── Activity card edit ───────────────────────────────────────────────────────

export async function updateSupabaseActivityCard(
  activityCardId: string,
  patch: { title?: string; description?: string }
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const update: Record<string, string> = { edited_at: new Date().toISOString() };
  if (patch.title !== undefined) update.title = patch.title;
  if (patch.description !== undefined) update.description = patch.description;
  const { error } = await client
    .from('activity_cards')
    .update(update)
    .eq('id', activityCardId);
  if (error) throw new Error(error.message);
}

// ── Activity card delete ─────────────────────────────────────────────────────

export async function deleteSupabaseActivityCard(activityCardId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  // Collect storage paths before the row delete cascades the attachment rows.
  const { data: atts } = await client
    .from('attachments')
    .select('storage_path')
    .eq('activity_card_id', activityCardId);

  const { error } = await client
    .from('activity_cards')
    .delete()
    .eq('id', activityCardId);
  if (error) throw new Error(error.message);

  await deleteSpaceMediaObjects(
    (atts ?? []).map((a) => a.storage_path).filter((p): p is string => Boolean(p))
  );
}

// ── Feed message soft delete (kind='message' cards only) ─────────────────────

export async function softDeleteActivitySpaceMessage(activityCardId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('activity_cards')
    .update({ is_deleted: true })
    .eq('id', activityCardId);
  if (error) throw new Error(error.message);
}

// ── Activity space archive / delete ─────────────────────────────────────────

export async function archiveSupabaseActivitySpace(
  activitySpaceId: string,
  archived: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('activity_spaces')
    .update({ is_archived: archived })
    .eq('id', activitySpaceId);
  if (error) throw new Error(error.message);
}

export async function deleteSupabaseActivitySpace(
  activitySpaceId: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  // Best-effort storage cleanup: the row delete cascades cards,
  // messages, attachments, statuses and memberships via FK.
  const { data: spaceRow } = await client
    .from('activity_spaces')
    .select('space_id, thumbnail_url, cover_url')
    .eq('id', activitySpaceId)
    .single();

  const [cardsRes, attsRes] = await Promise.all([
    client.from('activity_cards').select('image_url').eq('activity_space_id', activitySpaceId),
    client.from('attachments').select('storage_path').eq('activity_space_id', activitySpaceId),
  ]);

  const paths = [
    ...(cardsRes.data ?? []).map((c) => c.image_url),
    ...(attsRes.data ?? []).map((a) => a.storage_path),
    spaceRow?.thumbnail_url,
    spaceRow?.cover_url,
  ].filter((p): p is string => Boolean(p));

  const { error } = await client
    .from('activity_spaces')
    .delete()
    .eq('id', activitySpaceId);
  if (error) throw new Error(error.message);

  await deleteSpaceMediaObjects(paths);
}

// ── Phase 3: space admin, invites, join requests, profile ───────────────────

export async function updateSupabaseSpaceDetails(
  spaceId: string,
  patch: { name?: string; description?: string; visibility?: SpaceVisibility }
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const update: Record<string, string> = {};
  if (patch.name !== undefined) update.name = patch.name;
  if (patch.description !== undefined) update.description = patch.description;
  if (patch.visibility !== undefined) update.visibility = patch.visibility;
  const { error } = await client.from('spaces').update(update).eq('id', spaceId);
  if (error) throw new Error(error.message);
}

export async function updateSupabaseParentSpaceMedia(
  spaceId: string,
  patch: { thumbnailUrl?: string | null; coverUrl?: string | null }
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const update: Record<string, string | null> = {};
  if ('thumbnailUrl' in patch) update.thumbnail_url = patch.thumbnailUrl ?? null;
  if ('coverUrl' in patch) update.cover_url = patch.coverUrl ?? null;
  const { error } = await client.from('spaces').update(update).eq('id', spaceId);
  if (error) throw new Error(error.message);
}

function makeInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'SPC-';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  bytes.forEach((b) => { code += alphabet[b % alphabet.length]; });
  return code;
}

export async function createSupabaseInvite(
  userId: string,
  spaceId: string,
  expiresInDays?: number,
  inviteeId?: string | null
): Promise<SpaceInvite> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { data, error } = await client
    .from('space_invites')
    .insert({
      space_id: spaceId,
      token: crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, ''),
      code: makeInviteCode(),
      created_by: userId,
      invitee_id: inviteeId ?? null,
      expires_at: expiresInDays
        ? new Date(Date.now() + expiresInDays * 86400000).toISOString()
        : null,
    })
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message || 'Could not create invite.');
  return {
    id: data.id, spaceId: data.space_id, token: data.token, code: data.code,
    createdBy: data.created_by, inviteeId: data.invitee_id ?? null,
    response: data.response ?? null, respondedAt: data.responded_at ?? null,
    expiresAt: data.expires_at, revokedAt: data.revoked_at,
    maxUses: data.max_uses, useCount: data.use_count, createdAt: data.created_at,
  };
}

/** Accept or decline an invitation addressed to the current user. */
export async function respondToSupabaseInvite(
  inviteId: string,
  accept: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client.rpc('respond_to_space_invite', {
    p_invite_id: inviteId,
    p_accept: accept,
  });
  if (error) throw new Error(error.message);
}

export interface UsernameSearchResult {
  id: string;
  displayName: string;
  handle: string;
  avatarUrl: string | null;
  tone: string | null;
}

/** Secure username lookup — returns minimal public profile fields. */
export async function searchSupabaseProfilesByUsername(
  query: string
): Promise<UsernameSearchResult[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client.rpc('search_profiles_by_username', {
    p_query: query,
  });
  if (error) {
    // Fallback: direct profiles query — only matches users who share a
    // Space with the caller (profiles SELECT RLS), but better than
    // showing nothing if the RPC is unavailable.
    const { data: fallback } = await client
      .from('profiles')
      .select('id, display_name, handle, avatar_url, tone')
      .ilike('handle', `%${query.replace(/^@/, '')}%`)
      .limit(8);
    return (fallback ?? []).map((d) => ({
      id: d.id as string,
      displayName: (d.display_name as string) ?? '',
      handle: (d.handle as string) ?? '',
      avatarUrl: (d.avatar_url as string) ?? null,
      tone: (d.tone as string) ?? null,
    }));
  }
  if (!data) return [];
  return (data as Array<Record<string, unknown>>).map((d) => ({
    id: d.id as string,
    displayName: (d.display_name as string) ?? '',
    handle: (d.handle as string) ?? '',
    avatarUrl: (d.avatar_url as string) ?? null,
    tone: (d.tone as string) ?? null,
  }));
}

export async function revokeSupabaseInvite(inviteId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('space_invites')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', inviteId);
  if (error) throw new Error(error.message);
}

export async function updateSupabaseMemberGrant(
  spaceId: string,
  memberId: string,
  role: SpaceRole,
  permissions: MemberPermissionKey[]
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const permsObj: Record<string, boolean> = {};
  permissions.forEach((p) => { permsObj[p] = true; });
  const { error } = await client
    .from('space_members')
    .update({ role, permissions: permsObj })
    .eq('space_id', spaceId)
    .eq('user_id', memberId);
  if (error) throw new Error(error.message);
}

export async function removeSupabaseMember(spaceId: string, memberId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('space_members')
    .delete()
    .eq('space_id', spaceId)
    .eq('user_id', memberId);
  if (error) throw new Error(error.message);
}

/**
 * Voluntary leave: removes the caller's own space_members row plus
 * their activity_space_memberships rows for the space. The Owner
 * cannot leave (RLS rejects role='owner' self-delete).
 */
export async function leaveSupabaseSpace(spaceId: string, userId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error: asmError } = await client
    .from('activity_space_memberships')
    .delete()
    .eq('space_id', spaceId)
    .eq('user_id', userId);
  if (asmError) throw new Error(asmError.message);
  const { error } = await client
    .from('space_members')
    .delete()
    .eq('space_id', spaceId)
    .eq('user_id', userId);
  if (error) throw new Error(error.message);
}

export async function submitSupabaseJoinRequest(
  userId: string,
  spaceId: string,
  inviteId: string | null,
  message: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  // Uses the security-definer RPC: validates membership, visibility
  // and invite server-side, and safely re-requests after a decline.
  const { error } = await client.rpc('request_to_join', {
    p_space_id: spaceId,
    p_invite_id: inviteId,
    p_message: message,
  });
  if (error) throw new Error(error.message);
}

export async function cancelSupabaseJoinRequest(requestId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('join_requests')
    .update({ status: 'cancelled' })
    .eq('id', requestId)
    .eq('status', 'pending');
  if (error) throw new Error(error.message);
}

// ── Member blocks ────────────────────────────────────────────────────────────

export interface SpaceMemberBlock {
  id: string;
  spaceId: string;
  userId: string;
  blockedBy: string;
  createdAt: string;
}

export async function fetchSupabaseSpaceBlocks(spaceId: string): Promise<SpaceMemberBlock[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('space_member_blocks')
    .select('*')
    .eq('space_id', spaceId);
  if (error) throw new Error(error.message);
  return (data ?? []).map((b) => ({
    id: b.id as string,
    spaceId: b.space_id as string,
    userId: b.user_id as string,
    blockedBy: b.blocked_by as string,
    createdAt: b.created_at as string,
  }));
}

export async function blockSupabaseMember(spaceId: string, userId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new Error('Not authenticated');
  const { error } = await client.from('space_member_blocks').upsert(
    { space_id: spaceId, user_id: userId, blocked_by: user.id },
    { onConflict: 'space_id,user_id' }
  );
  if (error) throw new Error(error.message);
}

export async function unblockSupabaseMember(spaceId: string, userId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client
    .from('space_member_blocks')
    .delete()
    .eq('space_id', spaceId)
    .eq('user_id', userId);
  if (error) throw new Error(error.message);
}

// ── Notification preferences (personal, per user) ────────────────────────────

export interface NotificationPreferences {
  globalEnabled: boolean;
  convoMessages: boolean;
  newActivities: boolean;
  activityComments: boolean;
  announcements: boolean;
  spaceMutes: string[];
}

const NOTIF_PREFS_DEFAULT: NotificationPreferences = {
  globalEnabled: true,
  convoMessages: true,
  newActivities: true,
  activityComments: true,
  announcements: true,
  spaceMutes: [],
};

export async function fetchSupabaseNotificationPrefs(
  userId: string
): Promise<NotificationPreferences> {
  const client = getSupabaseClient();
  if (!client) return NOTIF_PREFS_DEFAULT;
  const { data, error } = await client
    .from('notification_preferences')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return NOTIF_PREFS_DEFAULT;
  return {
    globalEnabled: Boolean(data.global_enabled),
    convoMessages: Boolean(data.convo_messages),
    newActivities: Boolean(data.new_activities),
    activityComments: Boolean(data.activity_comments),
    announcements: Boolean(data.announcements),
    spaceMutes: Array.isArray(data.space_mutes) ? (data.space_mutes as string[]) : [],
  };
}

export async function upsertSupabaseNotificationPrefs(
  userId: string,
  prefs: NotificationPreferences
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client.from('notification_preferences').upsert({
    user_id: userId,
    global_enabled: prefs.globalEnabled,
    convo_messages: prefs.convoMessages,
    new_activities: prefs.newActivities,
    activity_comments: prefs.activityComments,
    announcements: prefs.announcements,
    space_mutes: prefs.spaceMutes,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

export async function resolveSupabaseJoinRequest(
  requestId: string,
  approve: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client.rpc(approve ? 'approve_join_request' : 'decline_join_request', {
    p_request_id: requestId,
  });
  if (error) throw new Error(error.message);
}

export async function deleteSupabaseParentSpace(spaceId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  // Best-effort storage cleanup: gather all media paths first.
  const [cardsRes, attsRes, actsRes] = await Promise.all([
    client.from('activity_cards').select('image_url').eq('space_id', spaceId),
    client.from('attachments').select('storage_path').eq('space_id', spaceId),
    client.from('activity_spaces').select('thumbnail_url, cover_url').eq('space_id', spaceId),
  ]);
  const { data: spaceRow } = await client
    .from('spaces').select('thumbnail_url, cover_url').eq('id', spaceId).single();

  const paths = [
    ...(cardsRes.data ?? []).map((c) => c.image_url),
    ...(attsRes.data ?? []).map((a) => a.storage_path),
    ...(actsRes.data ?? []).flatMap((a) => [a.thumbnail_url, a.cover_url]),
    spaceRow?.thumbnail_url,
    spaceRow?.cover_url,
  ].filter((p): p is string => Boolean(p));

  const { error } = await client.from('spaces').delete().eq('id', spaceId);
  if (error) throw new Error(error.message);

  await deleteSpaceMediaObjects(paths);
}

export async function updateSupabaseProfile(
  userId: string,
  patch: {
    displayName?: string;
    handle?: string;
    avatarUrl?: string | null;
    bio?: string;
    uiScale?: number;
  }
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const update: Record<string, string | number | null> = {};
  if (patch.displayName !== undefined) {
    update.display_name = patch.displayName;
    update.initials = patch.displayName.slice(0, 2).toUpperCase();
  }
  if (patch.handle !== undefined) update.handle = patch.handle;
  if (patch.avatarUrl !== undefined) update.avatar_url = patch.avatarUrl;
  if (patch.bio !== undefined) update.bio = patch.bio;
  if (patch.uiScale !== undefined) update.ui_scale = patch.uiScale;
  const { error } = await client.from('profiles').update(update).eq('id', userId);
  if (error) throw new Error(error.message);
}

export async function isSupabaseUsernameAvailable(
  handle: string,
  excludeUserId?: string
): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return true;
  const normalized = handle.startsWith('@') ? handle : `@${handle}`;
  let q = client
    .from('profiles')
    .select('id')
    .ilike('handle', normalized)
    .limit(1);
  if (excludeUserId) q = q.neq('id', excludeUserId);
  const { data, error } = await q;
  if (error) return false;
  return (data ?? []).length === 0;
}

export interface InviteInfo {
  inviteId: string | null;
  spaceId: string | null;
  spaceName: string | null;
  spaceDescription: string | null;
  thumbnailUrl: string | null;
  coverUrl: string | null;
  tone: string | null;
  valid: boolean;
  reason: string | null;
}

function mapInviteInfoRow(d: Record<string, unknown>): InviteInfo {
  return {
    inviteId: ((d.invite_id ?? d.inviteId ?? d.id) as string | null) ?? null,
    spaceId: (d.space_id as string) ?? null,
    spaceName: (d.space_name as string) ?? null,
    spaceDescription: (d.space_description as string) ?? null,
    thumbnailUrl: (d.thumbnail_url as string) ?? null,
    coverUrl: (d.cover_url as string) ?? null,
    tone: (d.tone as string) ?? null,
    valid: Boolean(d.valid),
    reason: (d.reason as string) ?? null,
  };
}

/** Resolves an invitation token to a safe space preview (non-members allowed). */
export async function getSupabaseInviteInfo(token: string): Promise<InviteInfo | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.rpc('get_invite_info', { p_token: token });
  if (error || !data || data.length === 0) return null;
  return mapInviteInfoRow(data[0] as Record<string, unknown>);
}

/** Resolves a human-readable invitation code (e.g. SPC-XXXXXX). */
export async function getSupabaseInviteByCode(code: string): Promise<InviteInfo | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.rpc('get_invite_by_code', { p_code: code });
  if (error || !data || data.length === 0) return null;
  return mapInviteInfoRow(data[0] as Record<string, unknown>);
}

export async function fetchPublicSpaceDirectory(): Promise<
  Array<{
    id: string; name: string; description: string;
    thumbnailUrl: string | null; coverUrl: string | null;
    tone: string; memberCount: number; createdAt: string;
  }>
> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from('public_space_directory')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) return [];
  return (data ?? []).map((d) => ({
    id: d.id, name: d.name, description: d.description,
    thumbnailUrl: d.thumbnail_url, coverUrl: d.cover_url,
    tone: d.tone, memberCount: d.member_count, createdAt: d.created_at,
  }));
}
