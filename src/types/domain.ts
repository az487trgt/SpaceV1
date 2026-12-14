export type BackendMode = 'demo' | 'supabase';

export type SpaceRole = 'owner' | 'admin' | 'member';

export type MemberTone = 'blue' | 'slate' | 'teal' | 'amber' | 'rose' | 'indigo';

export interface Profile {
  id: string;
  name: string;
  handle: string;
  initials: string;
  tone: MemberTone;
  avatarUrl?: string | null;
  bio?: string;
  online?: boolean;
  uiScale?: number;
}

export type SpaceVisibility = 'public' | 'private';

/** Granular permissions grantable to Special Members (role 'admin'). */
export type MemberPermissionKey =
  | 'edit_space_details'
  | 'change_space_thumbnail'
  | 'change_space_cover'
  | 'create_activity_spaces'
  | 'edit_activity_spaces'
  | 'delete_activity_spaces'
  | 'change_activity_space_media'
  | 'moderate_content'
  | 'invite_members'
  | 'review_join_requests'
  | 'remove_members';

export const MEMBER_PERMISSION_KEYS: MemberPermissionKey[] = [
  'edit_space_details',
  'change_space_thumbnail',
  'change_space_cover',
  'create_activity_spaces',
  'edit_activity_spaces',
  'delete_activity_spaces',
  'change_activity_space_media',
  'moderate_content',
  'invite_members',
  'review_join_requests',
  'remove_members',
];

export interface SpaceInvite {
  id: string;
  spaceId: string;
  token: string;
  code: string;
  createdBy: string;
  inviteeId?: string | null;
  response?: 'accepted' | 'declined' | null;
  respondedAt?: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  maxUses: number | null;
  useCount: number;
  createdAt: string;
}

export type JoinRequestStatus = 'pending' | 'approved' | 'declined' | 'cancelled';

export interface JoinRequest {
  id: string;
  spaceId: string;
  userId: string;
  message: string;
  status: JoinRequestStatus;
  createdAt: string;
}

export interface ParentSpace {
  id: string;
  name: string;
  description: string;
  thumbnailUrl?: string | null;
  coverUrl?: string | null;
  tone: MemberTone;
  visibility?: SpaceVisibility;
  createdBy: string;
  createdAt: string;
  memberIds: string[];
  roles: Record<string, SpaceRole>;
  permissions: SpacePermissions;
  /** userId → granted MemberPermissionKey list (Special Members only) */
  memberPermissions?: Record<string, MemberPermissionKey[]>;
}

export interface SpacePermissions {
  sendMessages: boolean;
  shareImages: boolean;
  uploadFiles: boolean;
  shareLinks: boolean;
  createActivitySpaces: boolean;
  inviteMembers: boolean;
  publishActivityCards: boolean;
  publishFollowableCards: boolean;
}

export interface ActivitySpacePermissions {
  membersCanPost: boolean;
  membersCanPublishActivities: boolean;
  membersCanUpload: boolean;
  requireApprovalForFollowable: boolean;
}

export interface ActivitySpace {
  id: string;
  parentSpaceId: string;
  name: string;
  description: string;
  icon: string;
  tone: MemberTone;
  thumbnailUrl?: string | null;
  coverUrl?: string | null;
  coverPreset: 'book' | 'laptop' | 'bulb' | 'arabic' | 'abstract';
  preview: string;
  lastBy: string;
  lastTime: string;
  unread?: number;
  memberCount: number;
  subscribed?: boolean;
  isArchived?: boolean;
  permissions: ActivitySpacePermissions;
}

export interface AttachmentItem {
  id: string;
  name: string;
  kind: 'file' | 'image' | 'link';
  url?: string;
  sizeLabel?: string;
  mimeType?: string;
  uploaderId?: string;
  storagePath?: string;
}

export interface MessageRead {
  messageId: string;
  userId: string;
  spaceId: string;
  readAt: string;
}

export type ReadScope = 'convo' | 'as_feed' | 'as_activities';

export interface ReadCursor {
  userId: string;
  scope: ReadScope;
  refId: string;
  lastReadAt: string;
}

export interface ActivityComment {
  id: string;
  activityId: string;
  authorId: string;
  authorName: string;
  text: string;
  timestamp: string;
  createdAtIso?: string;
}

export interface ActivityCard {
  id: string;
  parentSpaceId: string;
  activitySpaceId: string;
  title: string;
  description: string;
  authorId: string;
  authorName: string;
  timestamp: string;
  createdAtIso: string;
  editedAtIso?: string | null;
  isDeleted?: boolean;
  deletedAtIso?: string | null;
  kind: 'activity' | 'message';
  imagePreset?: string;
  imageUrl?: string | null;
  attachments: AttachmentItem[];
  links: AttachmentItem[];
  followable: boolean;
  reactionUserIds: string[];
  emojiReactions?: { emoji: string; userIds: string[] }[];
  comments: ActivityComment[];
}

export interface IdeaItem {
  id: string;
  parentSpaceId: string;
  title: string;
  description: string;
  publisherId: string;
  publisherName: string;
  timestamp: string;
  createdAtIso: string;
  reactionUserIds: string[];
}

export type ConvoEntryType = 'message' | 'activity' | 'idea';

export interface ConvoEntry {
  id: string;
  parentSpaceId: string;
  type: ConvoEntryType;
  authorId: string;
  authorName: string;
  timestamp: string;
  createdAtIso: string;
  editedAtIso?: string | null;
  isDeleted?: boolean;
  text?: string;
  activityId?: string;
  idea?: IdeaItem;
  reactionUserIds: string[];
  emojiReactions?: { emoji: string; userIds: string[] }[];
}

export interface MemberActivityStatus {
  id: string;
  userId: string;
  parentSpaceId: string;
  activitySpaceId: string;
  activityId: string;
  status: 'pending' | 'done';
  updatedAtIso: string;
}

export interface SavedRecord {
  id: string;
  userId: string;
  parentSpaceId: string;
  activityId?: string;
  ideaId?: string;
  savedAtIso: string;
}

export interface CreateSpaceInput {
  name: string;
  description?: string;
  thumbnailUrl?: string | null;
  coverUrl?: string | null;
  tone?: MemberTone;
  visibility?: SpaceVisibility;
}

export type GlobalNavTab = 'spaces' | 'milkyway' | 'shelf' | 'profile' | 'settings';

export type SpaceSubTab = 'activities' | 'convo' | 'settings';

export type ActivityViewMode = 'feed' | 'activities' | 'shelf';

export type ShelfSubTab = 'saved' | 'catchup' | 'done' | 'requests';
