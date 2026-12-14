import React, { useState } from 'react';
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Layers,
  LogOut,
  MessagesSquare,
  MoreHorizontal,
  Plus,
  Settings2,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  ActivityCard,
  ActivitySpace,
  ActivitySpacePermissions,
  BackendMode,
  ConvoEntry,
  JoinRequest,
  MemberActivityStatus,
  MemberPermissionKey,
  ParentSpace,
  Profile,
  SpaceInvite,
  SpacePermissions,
  SpaceSubTab,
} from '../../types/domain';
import { Avatar } from '../../components/Avatar';
import { ConvoComposer, ShareNewActivityPayload } from '../../components/ConvoComposer';
import { ConvoTimeline } from '../../components/ConvoTimeline';
import { SpaceAdminPanel } from '../../components/SpaceAdminPanel';
import { SpaceThumbnail } from '../../components/SpaceThumbnail';
import { SpaceMediaPatch } from '../../components/SpaceMediaModal';
import { hasMemberPermission, isSpaceOwner } from '../../utils/spacePermissions';

interface ParentSpaceShellProps {
  parentSpace: ParentSpace;
  activitySpaces: ActivitySpace[];
  activitySpaceUnreads?: Record<string, { feed: number; comments: number; activities: number }>;
  convoUnreadCount?: number;
  convoReaders?: Record<string, Profile[]>;
  activities: ActivityCard[];
  convoEntries: ConvoEntry[];
  personalStatuses: MemberActivityStatus[];
  profiles: Profile[];
  currentUserId: string;
  activeTab: SpaceSubTab;
  searchQuery: string;
  backendMode: BackendMode;
  typingNames: string[];
  reducedMotion: boolean;
  onBackToSpaces: () => void;
  onChangeTab: (tab: SpaceSubTab) => void;
  onOpenActivitySpace: (activitySpaceId: string) => void;
  onOpenCreateActivitySpace: () => void;
  onToggleReverseOrder: () => void;
  onOpenActivityDetail: (activityId: string) => void;
  onSendConvoMessage: (text: string) => void;
  onShareExistingActivityInConvo: (activityId: string) => void;
  onCreateAndShareActivityInConvo: (payload: ShareNewActivityPayload) => void;
  onShareIdeaInConvo: (title: string, description: string) => void;
  onToggleConvoReaction: (entryId: string) => void;
  onToggleConvoEmojiReaction?: (entryId: string, emoji: string, alreadyReacted: boolean) => void;
  onSimulateIncomingConvo: () => void;
  onConvoTyping: () => void;
  onDeleteConvoEntry?: (entryId: string) => void;
  onEditConvoEntry?: (entryId: string, newText: string) => void;
  onDeleteIdea?: (ideaId: string) => void;
  onUpdateSpacePermission: (key: keyof SpacePermissions, value: boolean) => void;
  onUpdateActivitySpacePermission: (
    activitySpaceId: string,
    key: keyof ActivitySpacePermissions,
    value: boolean
  ) => void;
  spaceInvites?: SpaceInvite[];
  joinRequests?: JoinRequest[];
  onUpdateSpaceDetails?: (patch: { name?: string; description?: string; visibility?: 'public' | 'private' }) => void;
  onUpdateParentSpaceMedia?: (patch: SpaceMediaPatch) => void;
  onCreateInvite?: () => void;
  onInviteUser?: (inviteeId: string) => void;
  onRevokeInvite?: (inviteId: string) => void;
  onUpdateMemberGrant?: (memberId: string, role: 'admin' | 'member', perms: MemberPermissionKey[]) => void;
  onRemoveMember?: (memberId: string) => void;
  onResolveJoinRequest?: (requestId: string, approve: boolean) => void;
  onDeleteSpace?: () => void;
  onLeaveSpace?: () => void;
}

export const ParentSpaceShell: React.FC<ParentSpaceShellProps> = ({
  parentSpace,
  activitySpaces,
  activitySpaceUnreads = {},
  convoUnreadCount = 0,
  convoReaders = {},
  activities,
  convoEntries,
  personalStatuses,
  profiles,
  currentUserId,
  activeTab,
  searchQuery,
  backendMode,
  typingNames,
  reducedMotion,
  onBackToSpaces,
  onChangeTab,
  onOpenActivitySpace,
  onOpenCreateActivitySpace,
  onToggleReverseOrder,
  onOpenActivityDetail,
  onSendConvoMessage,
  onShareExistingActivityInConvo,
  onCreateAndShareActivityInConvo,
  onShareIdeaInConvo,
  onToggleConvoReaction,
  onToggleConvoEmojiReaction,
  onSimulateIncomingConvo,
  onConvoTyping,
  onDeleteConvoEntry,
  onEditConvoEntry,
  onDeleteIdea,
  onUpdateSpacePermission,
  onUpdateActivitySpacePermission,
  spaceInvites = [],
  joinRequests = [],
  onUpdateSpaceDetails,
  onUpdateParentSpaceMedia,
  onCreateInvite,
  onInviteUser,
  onRevokeInvite,
  onUpdateMemberGrant,
  onRemoveMember,
  onResolveJoinRequest,
  onDeleteSpace,
  onLeaveSpace,
}) => {
  const [convoMenuOpen, setConvoMenuOpen] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  // Followed (subscribed) Activity Spaces float to the top; each
  // member's own subscription order is personal.
  const visibleActivitySpaces = activitySpaces
    .filter((sp) => sp.name.toLowerCase().includes(searchQuery.toLowerCase()))
    .slice()
    .sort((a, b) => Number(b.subscribed ?? false) - Number(a.subscribed ?? false));

  const members = parentSpace.memberIds
    .map((id) => profiles.find((p) => p.id === id))
    .filter((p): p is Profile => Boolean(p));

  const currentRole = parentSpace.roles[currentUserId] ?? 'member';
  const isOwner = isSpaceOwner(parentSpace, currentUserId);
  const canModerateContent =
    isOwner || hasMemberPermission(parentSpace, currentUserId, 'moderate_content');
  const canEditSpaceDetails =
    isOwner || hasMemberPermission(parentSpace, currentUserId, 'edit_space_details');
  const canEditActivitySpaces =
    isOwner || hasMemberPermission(parentSpace, currentUserId, 'edit_activity_spaces');
  const ownerId =
    Object.keys(parentSpace.roles).find((id) => parentSpace.roles[id] === 'owner') ??
    parentSpace.createdBy;
  const latestConvo = convoEntries[convoEntries.length - 1];

  return (
    <section className={`page parent-shell-page ${activeTab === 'convo' ? 'is-convo' : ''}`}>
      <div className="space-shell-header">
        <div className="space-shell-title-row">
          <button
            type="button"
            className="back-btn"
            onClick={onBackToSpaces}
            aria-label="Back to Spaces"
            title="Back to Spaces"
          >
            <ChevronLeft size={18} strokeWidth={1.85} />
          </button>

          <SpaceThumbnail
            name={parentSpace.name}
            imageUrl={parentSpace.thumbnailUrl}
            tone={parentSpace.tone}
            size="md"
          />

          <div className="space-shell-meta">
            <h1>{parentSpace.name}</h1>
          </div>

          <div className="space-shell-members" title={`${members.length} members`}>
            <div className="member-stack">
              {members.slice(0, 4).map((m) => (
                <Avatar key={m.id} initials={m.initials} tone={m.tone} avatarUrl={m.avatarUrl} size="xs" />
              ))}
            </div>
          </div>

          <div className="space-shell-tabs" role="tablist" aria-label="Space sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'activities'}
              className={activeTab === 'activities' ? 'active' : ''}
              onClick={() => onChangeTab('activities')}
              title="Activity Spaces"
              aria-label="Activity Spaces"
            >
              <Layers size={15} strokeWidth={1.8} />
              <span className="tab-text">Activities</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'convo'}
              className={activeTab === 'convo' ? 'active' : ''}
              onClick={() => onChangeTab('convo')}
              title="Convo"
              aria-label="Convo"
            >
              <MessagesSquare size={15} strokeWidth={1.8} />
              <span className="tab-text">Convo</span>
              {convoUnreadCount > 0 && activeTab !== 'convo' ? (
                <span
                  className="unread-dot convo"
                  role="img"
                  aria-label={`${convoUnreadCount} unread Convo messages`}
                />
              ) : null}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'settings'}
              className={activeTab === 'settings' ? 'active' : ''}
              onClick={() => onChangeTab('settings')}
              title="Space Settings"
              aria-label="Space Settings"
            >
              <Settings2 size={15} strokeWidth={1.8} />
            </button>
          </div>
        </div>
      </div>

      {activeTab === 'activities' && (
        <div className="space-activities-stage">
          <div className="section-head compact-head">
            <h2>Activity Spaces</h2>
            <div className="head-actions">
              <button
                type="button"
                className="icon-btn"
                onClick={onToggleReverseOrder}
                title="Reverse order"
                aria-label="Sort activity spaces"
              >
                <ArrowDownUp size={16} strokeWidth={1.8} />
              </button>
              <button
                type="button"
                className="primary-btn small"
                onClick={onOpenCreateActivitySpace}
                title="New Activity Space"
              >
                <Plus size={15} strokeWidth={2} />
                <span>New</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            className="convo-strip-banner"
            onClick={() => onChangeTab('convo')}
          >
            <span className="convo-strip-icon">
              <MessagesSquare size={15} strokeWidth={1.8} />
            </span>
            <span className="convo-strip-text">
              <strong>
                Convo
                {convoUnreadCount > 0 && (
                  <span
                    className="convo-count-badge"
                    role="img"
                    aria-label={`${convoUnreadCount} unread Convo messages`}
                  >
                    +{convoUnreadCount > 99 ? '99' : convoUnreadCount}
                  </span>
                )}
              </strong>
              <small>
                {latestConvo
                  ? latestConvo.type === 'idea' && latestConvo.idea
                    ? `Idea · ${latestConvo.idea.title}`
                    : latestConvo.type === 'activity'
                    ? `${latestConvo.authorName} shared an activity`
                    : `${latestConvo.authorName}: ${latestConvo.text}`
                  : 'Shared conversation'}
              </small>
            </span>
            <ChevronRight size={15} strokeWidth={1.8} className="convo-strip-arrow" />
          </button>

          <div className="space-grid">
            {visibleActivitySpaces.map((s) => (
              <button
                type="button"
                className="space-card"
                key={s.id}
                onClick={() => onOpenActivitySpace(s.id)}
              >
                <div className={`cover ${s.coverUrl ? 'has-custom-cover' : s.coverPreset}`}>
                  {s.coverUrl && <img src={s.coverUrl} alt="" className="cover-img" />}
                  <div className="cover-shade" />
                  <div className="cover-thumb-wrap">
                    <SpaceThumbnail
                      name={s.name}
                      imageUrl={s.thumbnailUrl}
                      tone={s.tone}
                      size="sm"
                    />
                  </div>
                  {s.unread ? <span className="unread">{s.unread}</span> : null}
                  {(() => {
                    const u = activitySpaceUnreads[s.id];
                    if (!u) return null;
                    return (
                      <span className="as-unread-dots">
                        {u.feed > 0 && (
                          <span
                            className="unread-dot feed"
                            role="img"
                            aria-label={`${u.feed} unread discussion item${u.feed > 1 ? 's' : ''}`}
                            title={`${u.feed} new in feed`}
                          >
                            {u.feed > 9 ? '9+' : u.feed}
                          </span>
                        )}
                        {u.comments > 0 && (
                          <span
                            className="unread-dot comments"
                            role="img"
                            aria-label={`${u.comments} unread comment${u.comments > 1 ? 's' : ''}`}
                            title={`${u.comments} new comment${u.comments > 1 ? 's' : ''}`}
                          >
                            {u.comments > 9 ? '9+' : u.comments}
                          </span>
                        )}
                        {u.activities > 0 && (
                          <span
                            className="unread-dot activities"
                            role="img"
                            aria-label={`${u.activities} unread activit${u.activities > 1 ? 'ies' : 'y'} update${u.activities > 1 ? 's' : ''}`}
                            title={`${u.activities} new ${u.activities === 1 ? 'activity' : 'activities'}`}
                          >
                            {u.activities > 9 ? '9+' : u.activities}
                          </span>
                        )}
                      </span>
                    );
                  })()}
                </div>
                <div className="space-card-body">
                  <div className="card-title-row">
                    <h3>{s.name}</h3>
                    <span className="members" title={`${s.memberCount} members`}>
                      <Users size={12} strokeWidth={1.75} />
                      {s.memberCount}
                    </span>
                  </div>
                  <p>{s.preview}</p>
                  <div className="card-meta">
                    <span>{s.lastBy}</span>
                    <span>{s.lastTime}</span>
                  </div>
                </div>
              </button>
            ))}

            <button
              type="button"
              className="create-card"
              onClick={onOpenCreateActivitySpace}
              aria-label="New Activity Space"
            >
              <div className="plus-ring">
                <Plus size={22} strokeWidth={1.75} />
              </div>
              <b>New Activity Space</b>
            </button>
          </div>
        </div>
      )}

      {activeTab === 'convo' && (
        <div className="convo-window">
          <div className="convo-head">
            <SpaceThumbnail
              name={parentSpace.name}
              imageUrl={parentSpace.thumbnailUrl}
              tone={parentSpace.tone}
              size="sm"
            />
            <div className="convo-head-info">
              <b>{parentSpace.name}</b>
              <small>Convo · {members.length} members</small>
            </div>
            <div className="convo-head-actions">
              <div className="member-stack">
                {members.slice(0, 3).map((m) => (
                  <Avatar key={m.id} initials={m.initials} tone={m.tone} avatarUrl={m.avatarUrl} size="xs" />
                ))}
              </div>
              {backendMode === 'demo' && (
                <div className="convo-menu-anchor">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setConvoMenuOpen((v) => !v)}
                    aria-label="Convo options"
                    title="Convo options"
                  >
                    <MoreHorizontal size={17} strokeWidth={1.8} />
                  </button>
                  {convoMenuOpen && (
                    <div className="popover-menu">
                      <button
                        type="button"
                        onClick={() => {
                          onSimulateIncomingConvo();
                          setConvoMenuOpen(false);
                        }}
                      >
                        <Sparkles size={14} strokeWidth={1.8} />
                        <span>Simulate incoming message</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <ConvoTimeline
            parentSpaceId={parentSpace.id}
            entries={convoEntries}
            convoReaders={convoReaders}
            profiles={profiles}
            currentUserId={currentUserId}
            currentUserRole={currentRole}
            canModerateContent={canModerateContent}
            ownerId={ownerId}
            activities={activities}
            activitySpaces={activitySpaces}
            personalStatuses={personalStatuses}
            typingNames={typingNames}
            reducedMotion={reducedMotion}
            onOpenActivity={onOpenActivityDetail}
            onToggleReaction={onToggleConvoReaction}
            onToggleEmojiReaction={onToggleConvoEmojiReaction}
            onDeleteEntry={onDeleteConvoEntry}
            onEditEntry={onEditConvoEntry}
            onDeleteIdea={onDeleteIdea}
          />

          <ConvoComposer
            activitySpaces={activitySpaces}
            existingActivities={activities}
            onSendMessage={onSendConvoMessage}
            onShareExistingActivity={onShareExistingActivityInConvo}
            onCreateAndShareActivity={onCreateAndShareActivityInConvo}
            onShareIdea={onShareIdeaInConvo}
            onTyping={onConvoTyping}
          />
        </div>
      )}

      {activeTab === 'settings' && (
        <div className="settings-layout">
          {onUpdateSpaceDetails && (
            <SpaceAdminPanel
              parentSpace={parentSpace}
              profiles={profiles}
              currentUserId={currentUserId}
              spaceInvites={spaceInvites}
              joinRequests={joinRequests}
              onUpdateDetails={onUpdateSpaceDetails}
              onUpdateMedia={(patch) => onUpdateParentSpaceMedia?.(patch)}
              onCreateInvite={() => onCreateInvite?.()}
              onInviteUser={onInviteUser ? (id) => onInviteUser(id) : undefined}
              onRevokeInvite={(id) => onRevokeInvite?.(id)}
              onUpdateMemberGrant={(memberId, role, perms) =>
                onUpdateMemberGrant?.(memberId, role, perms)
              }
              onRemoveMember={(memberId) => onRemoveMember?.(memberId)}
              onResolveJoinRequest={(requestId, approve) =>
                onResolveJoinRequest?.(requestId, approve)
              }
              onDeleteSpace={() => onDeleteSpace?.()}
            />
          )}
          {/* Leave Space — hidden for the Owner (ownership transfer is
              not supported yet, so leaving would orphan the Space). */}
          {!isOwner && onLeaveSpace && (
            <div className="settings-card">
              <div className="settings-card-head">
                <h3>Leave Space</h3>
              </div>
              {!confirmLeave ? (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => setConfirmLeave(true)}
                >
                  <LogOut size={14} strokeWidth={1.8} /> Leave {parentSpace.name}
                </button>
              ) : (
                <div className="delete-confirm">
                  <p className="muted" style={{ lineHeight: 1.55 }}>
                    You will lose access to <strong>{parentSpace.name}</strong> and
                    all its Activity Spaces. Your messages and activities stay in
                    the Space. You can rejoin later with a new invitation.
                  </p>
                  <div className="delete-confirm-actions">
                    <button
                      type="button"
                      className="secondary-btn small"
                      onClick={() => setConfirmLeave(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="danger-btn small"
                      onClick={() => {
                        setConfirmLeave(false);
                        onLeaveSpace();
                      }}
                    >
                      <LogOut size={13} strokeWidth={1.8} /> Leave permanently
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="settings-card">
            <div className="settings-card-head">
              <h3>Permissions</h3>
              <span className="tag">
                {backendMode === 'supabase' ? 'RLS' : 'Demo'}
              </span>
            </div>
            {(
              [
                ['sendMessages', 'Send text messages'],
                ['shareImages', 'Share images'],
                ['uploadFiles', 'Upload files'],
                ['shareLinks', 'Share links'],
                ['createActivitySpaces', 'Create Activity Spaces'],
                ['inviteMembers', 'Invite members'],
                ['publishActivityCards', 'Publish Activity Cards'],
                ['publishFollowableCards', 'Publish followable cards'],
              ] as Array<[keyof SpacePermissions, string]>
            ).map(([key, label]) => (
              <label className="permission" key={key}>
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={parentSpace.permissions[key]}
                  disabled={!canEditSpaceDetails}
                  onChange={(e) => onUpdateSpacePermission(key, e.target.checked)}
                />
              </label>
            ))}
          </div>

          <div className="settings-card">
            <div className="settings-card-head">
              <h3>Activity Space Permissions</h3>
            </div>
            {activitySpaces.map((actSpace) => (
              <div className="activity-perm-block" key={actSpace.id}>
                <div className="member-line">
                  <SpaceThumbnail
                    name={actSpace.name}
                    imageUrl={actSpace.thumbnailUrl}
                    tone={actSpace.tone}
                    size="sm"
                  />
                  <div>
                    <b>{actSpace.name}</b>
                  </div>
                </div>
                <div className="activity-perm-toggles">
                  <label className="permission compact">
                    <span>Members can post messages</span>
                    <input
                      type="checkbox"
                      checked={actSpace.permissions.membersCanPost}
                      disabled={!canEditActivitySpaces}
                      onChange={(e) =>
                        onUpdateActivitySpacePermission(
                          actSpace.id,
                          'membersCanPost',
                          e.target.checked
                        )
                      }
                    />
                  </label>
                  <label className="permission compact">
                    <span>Members can publish Activity Cards</span>
                    <input
                      type="checkbox"
                      checked={actSpace.permissions.membersCanPublishActivities}
                      disabled={!canEditActivitySpaces}
                      onChange={(e) =>
                        onUpdateActivitySpacePermission(
                          actSpace.id,
                          'membersCanPublishActivities',
                          e.target.checked
                        )
                      }
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
