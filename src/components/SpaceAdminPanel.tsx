import React, { useEffect, useState } from 'react';
import {
  Check, Globe, Link2, Loader2, Lock, Plus, Search, Trash2, UserMinus, UserPlus, X,
} from 'lucide-react';
import {
  JoinRequest, MemberPermissionKey, ParentSpace, Profile, SpaceInvite,
} from '../types/domain';
import { searchSupabaseProfilesByUsername, UsernameSearchResult, fetchSupabaseSpaceBlocks, blockSupabaseMember, unblockSupabaseMember, SpaceMemberBlock } from '../services/repositories/spaceRepository';
import { MEMBER_PERMISSION_KEYS } from '../types/domain';
import { Avatar } from './Avatar';
import { SpaceThumbnail } from './SpaceThumbnail';
import { SpaceMediaModal, SpaceMediaPatch } from './SpaceMediaModal';
import { hasMemberPermission, isSpaceOwner } from '../utils/spacePermissions';

const PERM_LABELS: Record<MemberPermissionKey, string> = {
  edit_space_details: 'Edit Space details',
  change_space_thumbnail: 'Change Space thumbnail',
  change_space_cover: 'Change Space cover',
  create_activity_spaces: 'Create Activity Spaces',
  edit_activity_spaces: 'Edit Activity Spaces',
  delete_activity_spaces: 'Delete Activity Spaces',
  change_activity_space_media: 'Change Activity Space media',
  moderate_content: 'Moderate others\u2019 content',
  invite_members: 'Invite members',
  review_join_requests: 'Approve join requests',
  remove_members: 'Remove members',
};

interface SpaceAdminPanelProps {
  parentSpace: ParentSpace;
  profiles: Profile[];
  currentUserId: string;
  spaceInvites: SpaceInvite[];
  joinRequests: JoinRequest[];
  onUpdateDetails: (patch: { name?: string; description?: string; visibility?: 'public' | 'private' }) => void;
  onUpdateMedia: (patch: SpaceMediaPatch) => void;
  onCreateInvite: () => void;
  onInviteUser?: (inviteeId: string) => void;
  onRevokeInvite: (inviteId: string) => void;
  onUpdateMemberGrant: (memberId: string, role: 'admin' | 'member', perms: MemberPermissionKey[]) => void;
  onRemoveMember: (memberId: string) => void;
  onResolveJoinRequest: (requestId: string, approve: boolean) => void;
  onDeleteSpace: () => void;
}

export const SpaceAdminPanel: React.FC<SpaceAdminPanelProps> = ({
  parentSpace, profiles, currentUserId, spaceInvites, joinRequests,
  onUpdateDetails, onUpdateMedia, onCreateInvite, onInviteUser, onRevokeInvite,
  onUpdateMemberGrant, onRemoveMember, onResolveJoinRequest, onDeleteSpace,
}) => {
  const role = parentSpace.roles[currentUserId] ?? 'member';
  const isOwner = isSpaceOwner(parentSpace, currentUserId);
  const can = (p: MemberPermissionKey) => hasMemberPermission(parentSpace, currentUserId, p);

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState(parentSpace.name);
  const [editDesc, setEditDesc] = useState(parentSpace.description);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [grantTarget, setGrantTarget] = useState<string | null>(null);
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState('');

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      window.prompt('Copy this value:', text);
      return false;
    }
  };

  const copyInviteLink = async (invite: SpaceInvite) => {
    if (await copyText(inviteUrl(invite.token))) {
      setCopiedInviteId(invite.id);
      setTimeout(() => setCopiedInviteId((cur) => (cur === invite.id ? null : cur)), 2000);
    }
  };

  const copyInviteCode = async (invite: SpaceInvite) => {
    if (await copyText(invite.code)) {
      setCopiedCodeId(invite.id);
      setTimeout(() => setCopiedCodeId((cur) => (cur === invite.id ? null : cur)), 2000);
    }
  };

  // ── Invite by username ──
  const [usernameQuery, setUsernameQuery] = useState('');
  const [usernameResults, setUsernameResults] = useState<UsernameSearchResult[]>([]);
  const [usernameBusy, setUsernameBusy] = useState(false);
  const [usernameSearched, setUsernameSearched] = useState(false);
  const [inviteTarget, setInviteTarget] = useState<UsernameSearchResult | null>(null);

  const runUsernameSearch = async () => {
    const q = usernameQuery.trim().replace(/^@/, '');
    if (q.length < 2) return;
    setUsernameBusy(true);
    setUsernameSearched(true);
    try {
      setUsernameResults(await searchSupabaseProfilesByUsername(q));
    } finally {
      setUsernameBusy(false);
    }
  };

  const pendingRequests = joinRequests.filter(
    (r) => r.spaceId === parentSpace.id && r.status === 'pending'
  );

  // ── Blocked applicants (per-Space, stable user IDs) ──
  const [spaceBlocks, setSpaceBlocks] = useState<SpaceMemberBlock[]>([]);
  const canReview = isOwner || can('review_join_requests');
  useEffect(() => {
    let alive = true;
    fetchSupabaseSpaceBlocks(parentSpace.id)
      .then((rows) => { if (alive) setSpaceBlocks(rows); })
      .catch(() => {});
    return () => { alive = false; };
  }, [parentSpace.id]);

  const handleBlock = async (userId: string, requestId?: string) => {
    try {
      await blockSupabaseMember(parentSpace.id, userId);
      setSpaceBlocks((prev) =>
        prev.some((b) => b.userId === userId)
          ? prev
          : [...prev, { id: '', spaceId: parentSpace.id, userId, blockedBy: currentUserId, createdAt: new Date().toISOString() }]
      );
      if (requestId) onResolveJoinRequest(requestId, false);
    } catch {
      // surfaced via realtime refresh / toast-less failure is acceptable here
    }
  };

  const handleUnblock = async (userId: string) => {
    try {
      await unblockSupabaseMember(parentSpace.id, userId);
      setSpaceBlocks((prev) => prev.filter((b) => b.userId !== userId));
    } catch {}
  };
  const spaceInvitesActive = spaceInvites.filter(
    (i) => i.spaceId === parentSpace.id && !i.revokedAt &&
      (!i.expiresAt || new Date(i.expiresAt) > new Date())
  );

  const memberList = parentSpace.memberIds
    .map((id) => profiles.find((p) => p.id === id))
    .filter((p): p is Profile => Boolean(p));

  // Prefer the configured app URL (production/preview) over the
  // current origin so links shared from localhost dev builds do
  // not break for recipients.
  const appBaseUrl =
    (import.meta.env.VITE_APP_URL as string | undefined)?.trim() ||
    window.location.origin;
  const inviteUrl = (token: string) => `${appBaseUrl}/?invite=${token}`;

  return (
    <div className="space-admin">
      {/* ── Space details ── */}
      {(isOwner || can('edit_space_details') || can('change_space_thumbnail') || can('change_space_cover')) && (
        <div className="settings-card">
          <div className="settings-card-head">
            <h3>Space details</h3>
            {(isOwner || can('change_space_thumbnail') || can('change_space_cover')) && (
              <button type="button" className="secondary-btn small" onClick={() => setMediaOpen(true)}>
                Media
              </button>
            )}
          </div>
          <div className="member-line">
            <SpaceThumbnail name={parentSpace.name} imageUrl={parentSpace.thumbnailUrl} tone={parentSpace.tone} size="md" />
            <div>
              <b>{parentSpace.name}</b>
              <small>{parentSpace.description || 'No description'}</small>
            </div>
            {(isOwner || can('edit_space_details')) && (
              <button type="button" className="secondary-btn small" onClick={() => setEditOpen(true)}>
                Edit
              </button>
            )}
          </div>
          <label className="permission">
            <span>
              <Globe size={13} style={{ verticalAlign: '-2px', marginRight: 6 }} />
              Public visibility
            </span>
            <input
              type="checkbox"
              checked={parentSpace.visibility === 'public'}
              disabled={!isOwner}
              onChange={(e) =>
                onUpdateDetails({ visibility: e.target.checked ? 'public' : 'private' })
              }
            />
          </label>
          {!isOwner && (
            <p className="muted tiny">Only the Owner can change visibility.</p>
          )}
        </div>
      )}

      {/* ── Members & Special Member grants ── */}
      <div className="settings-card">
        <div className="settings-card-head">
          <h3>Members</h3>
          <span className="status">{role}</span>
        </div>
        {memberList.map((member) => {
          const mRole = parentSpace.roles[member.id] ?? 'member';
          const isSelf = member.id === currentUserId;
          const isOwnerRow = mRole === 'owner';
          const grants = parentSpace.memberPermissions?.[member.id] ?? [];
          const expanded = grantTarget === member.id;
          return (
            <div className="member-admin-block" key={member.id}>
              <div className="member-line">
                <Avatar initials={member.initials} tone={member.tone} avatarUrl={member.avatarUrl} size="sm" online={member.online} />
                <div>
                  <b>{member.name}{isSelf ? ' (You)' : ''}</b>
                  <small>{mRole === 'admin' ? 'Special Member' : mRole}</small>
                </div>
                {(isOwner || can('remove_members')) && !isOwnerRow && !isSelf && (
                  <div className="member-admin-actions">
                    {isOwner &&
                      (mRole === 'member' ? (
                        <button type="button" className="secondary-btn small" onClick={() => onUpdateMemberGrant(member.id, 'admin', [])}>
                          <UserPlus size={12} strokeWidth={1.8} /> Make Special
                        </button>
                      ) : (
                        <>
                          <button type="button" className="secondary-btn small" onClick={() => setGrantTarget(expanded ? null : member.id)}>
                            Permissions
                          </button>
                          <button type="button" className="secondary-btn small" onClick={() => onUpdateMemberGrant(member.id, 'member', [])}>
                            Demote
                          </button>
                        </>
                      ))}
                    {can('remove_members') && (
                      <button type="button" className="icon-btn small-icon" onClick={() => onRemoveMember(member.id)} aria-label={`Remove ${member.name}`} title="Remove member">
                        <UserMinus size={14} strokeWidth={1.8} />
                      </button>
                    )}
                  </div>
                )}
              </div>
              {expanded && isOwner && (
                <div className="perm-grant-grid">
                  {MEMBER_PERMISSION_KEYS.map((key) => {
                    const on = grants.includes(key);
                    return (
                      <label className="permission compact" key={key}>
                        <span>{PERM_LABELS[key]}</span>
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...grants, key]
                              : grants.filter((g) => g !== key);
                            onUpdateMemberGrant(member.id, 'admin', next);
                          }}
                        />
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Invitations ── */}
      {(isOwner || can('invite_members')) && (
        <div className="settings-card">
          <div className="settings-card-head">
            <h3>Invitations</h3>
            <button type="button" className="secondary-btn small" onClick={onCreateInvite}>
              <Plus size={13} strokeWidth={2} /> New link
            </button>
          </div>

          {/* Invite by username */}
          {onInviteUser && (
            <div className="username-invite">
              <div className="username-invite-search">
                <Search size={13} strokeWidth={1.8} />
                <input
                  className="modal-input"
                  placeholder="Invite by username (@optional)"
                  value={usernameQuery}
                  onChange={(e) => setUsernameQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') void runUsernameSearch(); }}
                />
                <button
                  type="button"
                  className="secondary-btn small"
                  onClick={() => void runUsernameSearch()}
                  disabled={usernameBusy || usernameQuery.trim().length < 2}
                >
                  {usernameBusy ? <Loader2 size={12} className="spin" /> : <span>Search</span>}
                </button>
              </div>
              {usernameSearched && usernameResults.length === 0 && !usernameBusy && (
                <p className="muted tiny">No accounts found.</p>
              )}
              {usernameResults.map((u) => {
                const alreadyMember = parentSpace.memberIds.includes(u.id);
                const pendingInvite = spaceInvitesActive.some(
                  (i) => i.inviteeId === u.id && !i.response
                );
                return (
                  <div className="username-result-row" key={u.id}>
                    <Avatar initials={(u.displayName || u.handle).slice(0, 2).toUpperCase()} tone={(u.tone as never) ?? 'slate'} size="sm" avatarUrl={u.avatarUrl} />
                    <div className="username-result-info">
                      <b>{u.displayName}</b>
                      <small>{u.handle}</small>
                    </div>
                    {alreadyMember ? (
                      <span className="tag">Member</span>
                    ) : pendingInvite ? (
                      <span className="tag">Invited</span>
                    ) : inviteTarget?.id === u.id ? (
                      <span className="username-confirm">
                        <button
                          type="button"
                          className="primary-btn small"
                          onClick={() => {
                            onInviteUser(u.id);
                            setInviteTarget(null);
                            setUsernameResults([]);
                            setUsernameQuery('');
                            setUsernameSearched(false);
                          }}
                        >
                          <Check size={12} strokeWidth={2} /> Confirm
                        </button>
                        <button type="button" className="secondary-btn small" onClick={() => setInviteTarget(null)}>Cancel</button>
                      </span>
                    ) : (
                      <button type="button" className="secondary-btn small" onClick={() => setInviteTarget(u)}>
                        Invite
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {spaceInvitesActive.length === 0 ? (
            <p className="muted tiny">No active invitations.</p>
          ) : (
            spaceInvitesActive.map((inv) => (
              <div className="invite-row" key={inv.id}>
                <div className="invite-info">
                  <b>{inv.code}</b>
                  <small>
                    {inv.expiresAt ? `expires ${new Date(inv.expiresAt).toLocaleDateString()}` : 'no expiry'}
                    {inv.maxUses ? ` · ${inv.useCount}/${inv.maxUses} used` : ''}
                  </small>
                </div>
                <button
                  type="button" className="secondary-btn small"
                  onClick={() => void copyInviteCode(inv)}
                  title="Copy invitation code"
                >
                  {copiedCodeId === inv.id ? (
                    <><Check size={12} strokeWidth={2} /> Copied!</>
                  ) : (
                    <><Link2 size={12} strokeWidth={1.8} /> Code</>
                  )}
                </button>
                <button
                  type="button" className="secondary-btn small"
                  onClick={() => void copyInviteLink(inv)}
                  title="Copy invitation link"
                >
                  {copiedInviteId === inv.id ? (
                    <><Check size={12} strokeWidth={2} /> Copied!</>
                  ) : (
                    <><Link2 size={12} strokeWidth={1.8} /> Link</>
                  )}
                </button>
                <button type="button" className="icon-btn small-icon" onClick={() => onRevokeInvite(inv.id)} aria-label="Revoke invite" title="Revoke">
                  <X size={13} strokeWidth={1.8} />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* ── Join requests ── */}
      {(isOwner || can('review_join_requests')) && pendingRequests.length > 0 && (
        <div className="settings-card">
          <div className="settings-card-head">
            <h3>Join requests</h3>
            <span className="tag">{pendingRequests.length}</span>
          </div>
          {pendingRequests.map((req) => {
            const requester = profiles.find((p) => p.id === req.userId);
            const requesterBlocked = spaceBlocks.some((b) => b.userId === req.userId);
            return (
              <div className="joinreq-row" key={req.id}>
                <Avatar initials={requester?.initials ?? '??'} tone={requester?.tone ?? 'slate'} avatarUrl={requester?.avatarUrl} size="sm" />
                <div className="joinreq-info">
                  <b>{requester?.name ?? 'Member'}</b>
                  <small>{requester?.handle ?? ''} · {new Date(req.createdAt).toLocaleDateString()}</small>
                  {req.message && <p className="joinreq-msg">{req.message}</p>}
                </div>
                {requesterBlocked ? (
                  <span className="tag">Blocked</span>
                ) : (
                  <button type="button" className="primary-btn small" onClick={() => onResolveJoinRequest(req.id, true)}>
                    <Check size={12} strokeWidth={2} /> Approve
                  </button>
                )}
                <button type="button" className="secondary-btn small" onClick={() => onResolveJoinRequest(req.id, false)}>
                  Decline
                </button>
                {canReview && !requesterBlocked && (
                  <button
                    type="button"
                    className="secondary-btn small"
                    onClick={() => void handleBlock(req.userId, req.id)}
                    title="Block this user from requesting again"
                  >
                    Block
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ── Blocked applicants ── */}
      {canReview && spaceBlocks.length > 0 && (
        <div className="settings-card">
          <div className="settings-card-head">
            <h3>Blocked</h3>
            <span className="tag">{spaceBlocks.length}</span>
          </div>
          {spaceBlocks.map((b) => {
            const blockedUser = profiles.find((p) => p.id === b.userId);
            return (
              <div className="member-line" key={b.id || b.userId}>
                <Avatar
                  initials={blockedUser?.initials ?? '??'}
                  tone={blockedUser?.tone ?? 'slate'}
                  avatarUrl={blockedUser?.avatarUrl}
                  size="sm"
                />
                <div>
                  <b>{blockedUser?.name ?? 'User'}</b>
                  <small>{blockedUser?.handle ?? ''} · cannot request to join</small>
                </div>
                <button
                  type="button"
                  className="secondary-btn small"
                  onClick={() => void handleUnblock(b.userId)}
                >
                  Unblock
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Danger zone ── */}
      {isOwner && (
        <div className="settings-card danger-zone">
          <div className="settings-card-head">
            <h3>Danger zone</h3>
          </div>
          {!confirmDelete ? (
            <button type="button" className="secondary-btn" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={14} strokeWidth={1.8} /> Delete this Space
            </button>
          ) : (
            <div className="delete-confirm">
              <p className="muted" style={{ lineHeight: 1.55 }}>
                This permanently deletes <strong>{parentSpace.name}</strong>, all its
                Activity Spaces, activities, conversations, attachments and membership
                records. Your personal Shelf items in other Spaces are not affected.
                This cannot be undone.
              </p>
              <div className="delete-confirm-actions">
                <button type="button" className="secondary-btn small" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </button>
                <button type="button" className="danger-btn small" onClick={onDeleteSpace}>
                  <Trash2 size={13} strokeWidth={1.8} /> Delete permanently
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Modals ── */}
      {editOpen && (
        <div className="modal-backdrop" onClick={() => setEditOpen(false)} role="presentation">
          <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-head">
              <h3>Edit Space</h3>
              <button type="button" className="icon-btn" onClick={() => setEditOpen(false)} aria-label="Close"><X size={17} strokeWidth={1.8} /></button>
            </div>
            <form className="modal-form" onSubmit={(e) => {
              e.preventDefault();
              onUpdateDetails({ name: editName.trim(), description: editDesc.trim() });
              setEditOpen(false);
            }}>
              <label className="modal-label">Name
                <input className="modal-input" value={editName} onChange={(e) => setEditName(e.target.value)} required />
              </label>
              <label className="modal-label">Description
                <input className="modal-input" value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
              </label>
              <div className="modal-actions">
                <button type="button" className="secondary-btn" onClick={() => setEditOpen(false)}>Cancel</button>
                <button type="submit" className="primary-btn" disabled={!editName.trim()}>
                  <Check size={14} strokeWidth={2} /> Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {mediaOpen && (
        <SpaceMediaModal
          title={parentSpace.name}
          tone={parentSpace.tone}
          initialThumbnailUrl={parentSpace.thumbnailUrl}
          initialCoverUrl={parentSpace.coverUrl}
          scopeId={parentSpace.id}
          variant="parent"
          onSave={async (patch) => { onUpdateMedia(patch); }}
          onClose={() => setMediaOpen(false)}
        />
      )}
    </div>
  );
};

export default SpaceAdminPanel;
