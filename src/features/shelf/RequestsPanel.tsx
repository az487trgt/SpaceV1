import React, { useMemo, useState } from 'react';
import {
  Check, Clock, Inbox, Send, ThumbsDown, UserCheck, X,
} from 'lucide-react';
import {
  JoinRequest, MemberPermissionKey, ParentSpace, Profile, SpaceInvite,
} from '../../types/domain';
import { hasMemberPermission, isSpaceOwner } from '../../utils/spacePermissions';
import { Avatar } from '../../components/Avatar';

interface RequestsPanelProps {
  currentUserId: string;
  parentSpaces: ParentSpace[];
  profiles: Profile[];
  joinRequests: JoinRequest[];
  spaceInvites: SpaceInvite[];
  onResolveJoinRequest: (requestId: string, approve: boolean) => void;
  onCancelJoinRequest: (requestId: string) => void;
  onRespondInvite: (inviteId: string, accept: boolean) => void;
}

type Section = 'received' | 'sent';
type Kind = 'join' | 'invite';

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export const RequestsPanel: React.FC<RequestsPanelProps> = ({
  currentUserId,
  parentSpaces,
  profiles,
  joinRequests,
  spaceInvites,
  onResolveJoinRequest,
  onCancelJoinRequest,
  onRespondInvite,
}) => {
  const [section, setSection] = useState<Section>('received');
  const [kind, setKind] = useState<Kind>('join');

  const spaceName = (spaceId: string) =>
    parentSpaces.find((s) => s.id === spaceId)?.name ?? 'Private Space';
  const profileFor = (id: string) => profiles.find((p) => p.id === id);

  // Spaces the current user may review join requests for.
  const reviewableSpaceIds = useMemo(() => {
    const set = new Set<string>();
    parentSpaces.forEach((sp) => {
      if (
        isSpaceOwner(sp, currentUserId) ||
        hasMemberPermission(sp, currentUserId, 'review_join_requests')
      ) {
        set.add(sp.id);
      }
    });
    return set;
  }, [parentSpaces, currentUserId]);

  const receivedJoins = joinRequests.filter(
    (r) => r.status === 'pending' && reviewableSpaceIds.has(r.spaceId) && r.userId !== currentUserId
  );
  const sentJoins = joinRequests.filter((r) => r.userId === currentUserId);

  const receivedInvites = spaceInvites.filter(
    (i) => i.inviteeId === currentUserId && !i.response && !i.revokedAt &&
      (!i.expiresAt || new Date(i.expiresAt) > new Date())
  );
  const sentInvites = spaceInvites.filter(
    (i) => i.createdBy === currentUserId && i.inviteeId
  );

  const joinRows = section === 'received' ? receivedJoins : sentJoins;
  const inviteRows = section === 'received' ? receivedInvites : sentInvites;

  return (
    <div className="requests-panel">
      <div className="requests-subtabs" role="tablist">
        <button
          type="button" role="tab" aria-selected={kind === 'join'}
          className={kind === 'join' ? 'on' : ''}
          onClick={() => setKind('join')}
        >
          <Inbox size={14} strokeWidth={1.8} /> Join requests
        </button>
        <button
          type="button" role="tab" aria-selected={kind === 'invite'}
          className={kind === 'invite' ? 'on' : ''}
          onClick={() => setKind('invite')}
        >
          <UserCheck size={14} strokeWidth={1.8} /> Invitations
        </button>
      </div>

      <div className="requests-subtabs" role="tablist">
        <button
          type="button" role="tab" aria-selected={section === 'received'}
          className={section === 'received' ? 'on' : ''}
          onClick={() => setSection('received')}
        >
          Received
        </button>
        <button
          type="button" role="tab" aria-selected={section === 'sent'}
          className={section === 'sent' ? 'on' : ''}
          onClick={() => setSection('sent')}
        >
          Sent
        </button>
      </div>

      {kind === 'join' ? (
        joinRows.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon"><Inbox size={20} strokeWidth={1.7} /></div>
            <h3>{section === 'received' ? 'No pending requests' : 'No requests sent'}</h3>
            <p>
              {section === 'received'
                ? 'Join requests for Spaces you manage appear here.'
                : 'Your join requests appear here with their status.'}
            </p>
          </div>
        ) : (
          <div className="record-list">
            {joinRows.map((req) => {
              const requester = profileFor(req.userId);
              return (
                <div className="request-row" key={req.id}>
                  <Avatar
                    initials={requester?.initials ?? '??'}
                    tone={requester?.tone ?? 'slate'}
                    size="sm"
                    avatarUrl={requester?.avatarUrl}
                  />
                  <div className="request-info">
                    <b>
                      {section === 'received'
                        ? requester?.name ?? 'Member'
                        : spaceName(req.spaceId)}
                    </b>
                    <small>
                      {section === 'received'
                        ? `${requester?.handle ?? ''} · ${spaceName(req.spaceId)} · ${fmtDate(req.createdAt)}`
                        : `${fmtDate(req.createdAt)}`}
                    </small>
                    {req.message && <p className="request-message">{req.message}</p>}
                    {section === 'sent' && req.status !== 'pending' && (
                      <span className={`request-status ${req.status}`}>
                        {req.status === 'approved' ? 'Approved' : req.status === 'declined' ? 'Declined' : 'Cancelled'}
                      </span>
                    )}
                  </div>
                  {section === 'received' && req.status === 'pending' ? (
                    <div className="request-actions">
                      <button
                        type="button" className="primary-btn small"
                        onClick={() => onResolveJoinRequest(req.id, true)}
                      >
                        <Check size={12} strokeWidth={2} /> Approve
                      </button>
                      <button
                        type="button" className="secondary-btn small"
                        onClick={() => onResolveJoinRequest(req.id, false)}
                      >
                        <ThumbsDown size={12} strokeWidth={1.8} /> Decline
                      </button>
                    </div>
                  ) : section === 'sent' && req.status === 'pending' ? (
                    <button
                      type="button" className="secondary-btn small"
                      onClick={() => onCancelJoinRequest(req.id)}
                    >
                      <X size={12} strokeWidth={2} /> Cancel
                    </button>
                  ) : section === 'sent' ? (
                    <span className={`request-status ${req.status}`}>
                      {req.status === 'approved' ? 'Approved' : 'Declined'}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        )
      ) : inviteRows.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><UserCheck size={20} strokeWidth={1.7} /></div>
          <h3>{section === 'received' ? 'No invitations' : 'No invitations sent'}</h3>
          <p>
            {section === 'received'
              ? 'Space invitations addressed to you appear here.'
              : 'Username invitations you send appear here.'}
          </p>
        </div>
      ) : (
        <div className="record-list">
          {inviteRows.map((inv) => {
            const otherId = section === 'received' ? inv.createdBy : inv.inviteeId;
            const other = otherId ? profileFor(otherId) : undefined;
            const space = parentSpaces.find((s) => s.id === inv.spaceId);
            return (
              <div className="request-row" key={inv.id}>
                <Avatar
                  initials={other?.initials ?? '??'}
                  tone={other?.tone ?? 'slate'}
                  size="sm"
                  avatarUrl={other?.avatarUrl}
                />
                <div className="request-info">
                  <b>
                    {section === 'received'
                      ? `${space?.name ?? 'Private Space'}`
                      : other?.name ?? 'Member'}
                  </b>
                  <small>
                    {section === 'received'
                      ? `from ${other?.name ?? 'a member'} · ${fmtDate(inv.createdAt)}`
                      : `to ${other?.handle ?? 'user'} · ${fmtDate(inv.createdAt)}`}
                  </small>
                  {section === 'sent' && inv.response && (
                    <span className={`request-status ${inv.response}`}>
                      {inv.response === 'accepted' ? 'Accepted' : 'Declined'}
                    </span>
                  )}
                </div>
                {section === 'received' ? (
                  <div className="request-actions">
                    <button
                      type="button" className="primary-btn small"
                      onClick={() => onRespondInvite(inv.id, true)}
                    >
                      <Check size={12} strokeWidth={2} /> Accept
                    </button>
                    <button
                      type="button" className="secondary-btn small"
                      onClick={() => onRespondInvite(inv.id, false)}
                    >
                      <X size={12} strokeWidth={2} /> Decline
                    </button>
                  </div>
                ) : (
                  <span className="request-status pending"><Clock size={11} /> {inv.response ?? 'Pending'}</span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default RequestsPanel;
