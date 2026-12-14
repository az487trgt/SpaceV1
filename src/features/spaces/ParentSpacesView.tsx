import React from 'react';
import { ArrowUpRight, Layers, MessagesSquare, Plus, Users } from 'lucide-react';
import { ActivitySpace, ConvoEntry, JoinRequest, ParentSpace, Profile } from '../../types/domain';
import { Avatar } from '../../components/Avatar';
import { SpaceThumbnail } from '../../components/SpaceThumbnail';
import { DiscoverySection, PublicSpaceEntry } from './DiscoverySection';
import { InviteInfo } from '../../services/repositories/spaceRepository';

interface ParentSpacesViewProps {
  parentSpaces: ParentSpace[];
  activitySpaces: ActivitySpace[];
  convoEntries: ConvoEntry[];
  profiles: Profile[];
  searchQuery: string;
  currentUserId: string;
  spaceUnreads?: Record<string, { convo: number; activities: number }>;
  activitySpaceUnreads?: Record<string, { feed: number; activities: number }>;
  publicSpaces?: PublicSpaceEntry[];
  joinRequests?: JoinRequest[];
  initialInviteValue?: string;
  onEnterSpace: (parentSpaceId: string) => void;
  onOpenCreateSpace: () => void;
  onRequestJoin?: (spaceId: string, message: string, inviteId: string | null) => void;
  onCancelRequest?: (requestId: string) => void;
  onResolveCode?: (code: string) => Promise<InviteInfo | null>;
}

export const ParentSpacesView: React.FC<ParentSpacesViewProps> = ({
  parentSpaces,
  activitySpaces,
  convoEntries,
  profiles,
  searchQuery,
  currentUserId,
  spaceUnreads = {},
  activitySpaceUnreads = {},
  publicSpaces = [],
  joinRequests = [],
  initialInviteValue,
  onEnterSpace,
  onOpenCreateSpace,
  onRequestJoin,
  onCancelRequest,
  onResolveCode,
}) => {
  const filtered = parentSpaces.filter((sp) =>
    sp.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <section className="page parent-spaces-page">
      <div className="section-head minimal-head">
        <h1>Spaces</h1>
        <button
          type="button"
          className="primary-btn"
          onClick={onOpenCreateSpace}
          aria-label="New Space"
          title="New Space"
        >
          <Plus size={16} strokeWidth={2} />
          <span>New</span>
        </button>
      </div>

      <div className="parent-space-grid">
        {filtered.map((space) => {
          const childActivities = activitySpaces.filter(
            (a) => a.parentSpaceId === space.id
          );
          const spaceConvo = convoEntries.filter((c) => c.parentSpaceId === space.id);
          const latestConvo = spaceConvo[spaceConvo.length - 1];
          const pendingJoins = joinRequests.filter(
            (r) => r.spaceId === space.id && r.status === 'pending'
          ).length;
          const members = space.memberIds
            .map((id) => profiles.find((p) => p.id === id))
            .filter((p): p is Profile => Boolean(p));

          return (
            <button
              key={space.id}
              type="button"
              className="parent-space-card"
              onClick={() => onEnterSpace(space.id)}
            >
              {space.coverUrl && (
                <div className="parent-space-cover">
                  <img src={space.coverUrl} alt="" />
                  <div className="cover-shade" />
                </div>
              )}

              <div className="parent-space-card-top">
                <SpaceThumbnail
                  name={space.name}
                  imageUrl={space.thumbnailUrl}
                  tone={space.tone}
                  size="lg"
                />
                <div className="parent-space-title-block">
                  <div className="parent-space-title-row">
                    <h2>{space.name}</h2>
                    {pendingJoins > 0 && (
                      <span className="join-badge" title={`${pendingJoins} pending join request${pendingJoins > 1 ? 's' : ''}`}>
                        {pendingJoins}
                      </span>
                    )}
                    {childActivities
                      .filter((as) => (activitySpaceUnreads[as.id]?.activities ?? 0) > 0)
                      .map((as) => {
                        const total = activitySpaceUnreads[as.id].activities;
                        return (
                          <span
                            key={as.id}
                            className="unread-chip as"
                            role="img"
                            aria-label={`${total} unread item${total > 1 ? 's' : ''} in ${as.name}`}
                            title={`Unread in ${as.name}`}
                          >
                            <SpaceThumbnail
                              name={as.name}
                              imageUrl={as.thumbnailUrl}
                              tone={as.tone}
                              size="sm"
                            />
                          </span>
                        );
                      })}
                    <span className="enter-arrow" aria-hidden="true">
                      <ArrowUpRight size={16} strokeWidth={1.8} />
                    </span>
                  </div>
                  <div className="parent-space-meta-strip">
                    <div className="member-stack">
                      {members.slice(0, 4).map((m) => (
                        <Avatar
                          key={m.id}
                          initials={m.initials}
                          tone={m.tone}
                          avatarUrl={m.avatarUrl}
                          size="xs"
                        />
                      ))}
                    </div>
                    <span className="meta-stat" title={`${space.memberIds.length} members`}>
                      <Users size={12} strokeWidth={1.75} />
                      <span>{space.memberIds.length}</span>
                    </span>
                    <span className="meta-stat" title={`${childActivities.length} Activity Spaces`}>
                      <Layers size={12} strokeWidth={1.75} />
                      <span>{childActivities.length}</span>
                    </span>
                  </div>
                </div>
              </div>

              {latestConvo && (
                <div className="parent-space-convo-preview">
                  <MessagesSquare size={13} strokeWidth={1.75} />
                  {spaceUnreads[space.id]?.convo ? (
                    <span
                      className="convo-count-badge"
                      role="img"
                      aria-label={`${spaceUnreads[space.id].convo} unread Convo message${spaceUnreads[space.id].convo > 1 ? 's' : ''}`}
                    >
                      +{spaceUnreads[space.id].convo > 99
                        ? '99'
                        : spaceUnreads[space.id].convo}
                    </span>
                  ) : null}
                  <span>
                    {latestConvo.type === 'idea' && latestConvo.idea
                      ? latestConvo.idea.title
                      : latestConvo.type === 'activity'
                      ? `${latestConvo.authorName} shared an activity`
                      : `${latestConvo.authorName}: ${latestConvo.text}`}
                  </span>
                  <time>{latestConvo.timestamp}</time>
                </div>
              )}
            </button>
          );
        })}

        <button
          type="button"
          className="create-card parent-create-card"
          onClick={onOpenCreateSpace}
          aria-label="Create a Space"
        >
          <div className="plus-ring">
            <Plus size={22} strokeWidth={1.75} />
          </div>
          <b>New Space</b>
        </button>
      </div>

      {onRequestJoin && onCancelRequest && onResolveCode && (
        <DiscoverySection
          publicSpaces={publicSpaces}
          memberSpaceIds={new Set(parentSpaces.map((s) => s.id))}
          joinRequests={joinRequests}
          currentUserId={currentUserId}
          initialInviteValue={initialInviteValue}
          onRequestJoin={onRequestJoin}
          onCancelRequest={onCancelRequest}
          onResolveCode={onResolveCode}
        />
      )}
    </section>
  );
};
