// Milky Way — anonymous Activity discovery types.
// Creator identity is never exposed by the backend; is_mine is the
// only ownership signal clients receive.

export interface MilkyWayActivity {
  id: string;
  title: string;
  description: string;
  coverStoragePath: string | null;
  isMine: boolean;
  heartsCount: number | null; // null for own activities (DB-enforced)
  catchupsCount: number | null;
  commentsCount: number;
  viewerHearted: boolean;
  viewerCatching: boolean;
  viewerSaved: boolean;
  createdAtIso: string;
  updatedAtIso: string;
  editedAtIso?: string;
}

export interface MilkyWayMediaRef {
  kind: 'image' | 'file';
  storagePath: string;
  name: string;
}

export interface MilkyWayFeedItem extends MilkyWayActivity {
  feedScore: number;
  media: MilkyWayMediaRef[];
}

export interface MilkyWayComment {
  id: string;
  activityId: string;
  authorId: string;
  authorName: string;
  authorHandle?: string;
  authorAvatarUrl?: string | null;
  authorInitials: string;
  authorTone: string;
  body: string;
  editedAtIso?: string;
  createdAtIso: string;
}

export interface MilkyWayMediaItem {
  id: string;
  activityId: string;
  kind: 'image' | 'file';
  storagePath: string;
  name: string;
  sortOrder: number;
}
