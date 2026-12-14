import { MemberPermissionKey, ParentSpace } from '../types/domain';

const LEGACY_ACTIVITY_KEYS = new Set<MemberPermissionKey>([
  'create_activity_spaces',
  'edit_activity_spaces',
  'delete_activity_spaces',
  'change_activity_space_media',
]);
const LEGACY_SPACE_MEDIA_KEYS = new Set<MemberPermissionKey>([
  'change_space_thumbnail',
  'change_space_cover',
]);

/**
 * Client-side mirror of the backend `member_has_permission` logic.
 * Used only for UI gating — the database/RLS remains authoritative.
 * Legacy bundled keys are honoured as aliases.
 */
export function hasMemberPermission(
  space: ParentSpace | undefined,
  userId: string,
  key: MemberPermissionKey
): boolean {
  if (!space) return false;
  const role = space.roles[userId];
  if (role === 'owner') return true;
  if (role !== 'admin') return false;
  const perms = (space.memberPermissions?.[userId] ?? []) as string[];
  if (perms.includes(key)) return true;
  if (perms.includes('manage_activity_spaces') && LEGACY_ACTIVITY_KEYS.has(key)) return true;
  if (perms.includes('change_space_media') && LEGACY_SPACE_MEDIA_KEYS.has(key)) return true;
  return false;
}

export function isSpaceOwner(space: ParentSpace | undefined, userId: string): boolean {
  return space?.roles[userId] === 'owner';
}
