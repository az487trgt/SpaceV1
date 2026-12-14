import React, { useMemo, useState } from 'react';
import {
  Compass, Globe, Link2, Loader2, Search, Send, Ticket, X,
} from 'lucide-react';
import { JoinRequest } from '../../types/domain';
import { InviteInfo } from '../../services/repositories/spaceRepository';
import { SpaceThumbnail } from '../../components/SpaceThumbnail';
import { MemberTone } from '../../types/domain';

export interface PublicSpaceEntry {
  id: string;
  name: string;
  description: string;
  thumbnailUrl: string | null;
  coverUrl: string | null;
  tone: string;
  memberCount: number;
  createdAt: string;
}

interface DiscoverySectionProps {
  publicSpaces: PublicSpaceEntry[];
  memberSpaceIds: Set<string>;
  joinRequests: JoinRequest[]; // current user's requests
  currentUserId: string;
  initialInviteValue?: string;
  onRequestJoin: (spaceId: string, message: string, inviteId: string | null) => void;
  onCancelRequest: (requestId: string) => void;
  onResolveCode: (code: string) => Promise<InviteInfo | null>;
}

const requestFor = (requests: JoinRequest[], spaceId: string) =>
  requests.find((r) => r.spaceId === spaceId && r.status === 'pending');

export const DiscoverySection: React.FC<DiscoverySectionProps> = ({
  publicSpaces,
  memberSpaceIds,
  joinRequests,
  currentUserId,
  initialInviteValue,
  onRequestJoin,
  onCancelRequest,
  onResolveCode,
}) => {
  const [query, setQuery] = useState('');
  const [inviteInput, setInviteInput] = useState(initialInviteValue ?? '');

  React.useEffect(() => {
    if (initialInviteValue) setInviteInput(initialInviteValue);
  }, [initialInviteValue]);
  const [inviteInfo, setInviteInfo] = useState<InviteInfo | null>(null);
  const [inviteError, setInviteError] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [joinMessage, setJoinMessage] = useState('');

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return publicSpaces.filter(
      (s) =>
        !memberSpaceIds.has(s.id) &&
        (!q || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q))
    );
  }, [publicSpaces, memberSpaceIds, query]);

  const myRequests = joinRequests.filter(
    (r) => r.userId === currentUserId && r.status === 'pending'
  );

  const handleLookup = async () => {
    const value = inviteInput.trim();
    if (!value) return;
    setInviteBusy(true);
    setInviteError('');
    setInviteInfo(null);
    try {
      const looksLikeToken = /^[a-f0-9]{16,}$/i.test(value);
      const info = looksLikeToken
        ? await onResolveCode(`__token__${value}`)
        : await onResolveCode(value);
      if (!info) {
        setInviteError('Invitation not found.');
      } else if (!info.valid) {
        setInviteError(
          info.reason === 'revoked' ? 'This invitation was revoked.'
          : info.reason === 'expired' ? 'This invitation has expired.'
          : info.reason === 'exhausted' ? 'This invitation has reached its use limit.'
          : info.reason === 'not_private' ? 'This Space is public — find it in Discover below.'
          : info.reason === 'wrong_recipient' ? 'This invitation was issued to a different account.'
          : 'This invitation is not valid.'
        );
      } else {
        setInviteInfo(info);
      }
    } finally {
      setInviteBusy(false);
    }
  };

  const invitePending = inviteInfo?.spaceId
    ? requestFor(joinRequests, inviteInfo.spaceId)
    : undefined;
  const inviteIsMember = inviteInfo?.spaceId ? memberSpaceIds.has(inviteInfo.spaceId) : false;

  return (
    <div className="discovery">
      <div className="discovery-head">
        <Compass size={16} strokeWidth={1.8} />
        <h2>Discover Spaces</h2>
      </div>

      {/* Invite / code entry */}
      <div className="invite-entry">
        <Ticket size={14} strokeWidth={1.8} />
        <input
          className="modal-input"
          placeholder="Invitation code (e.g. SPC-XXXXXX) or link token"
          value={inviteInput}
          onChange={(e) => setInviteInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void handleLookup(); }}
        />
        <button
          type="button"
          className="secondary-btn small"
          onClick={() => void handleLookup()}
          disabled={inviteBusy || !inviteInput.trim()}
        >
          {inviteBusy ? <Loader2 size={12} className="spin" /> : <Link2 size={12} strokeWidth={1.8} />}
          <span>Look up</span>
        </button>
      </div>
      {inviteError && <p className="invite-error">{inviteError}</p>}

      {inviteInfo?.valid && inviteInfo.spaceId && (
        <div className="invite-preview card">
          <SpaceThumbnail
            name={inviteInfo.spaceName ?? 'Space'}
            imageUrl={inviteInfo.thumbnailUrl}
            tone={(inviteInfo.tone as MemberTone) ?? 'slate'}
            size="md"
          />
          <div className="invite-preview-info">
            <b>{inviteInfo.spaceName}</b>
            <small>{inviteInfo.spaceDescription}</small>
            {inviteIsMember ? (
              <span className="tag">Already a member</span>
            ) : invitePending ? (
              <span className="tag">Request pending</span>
            ) : (
              <div className="invite-preview-actions">
                <input
                  className="modal-input"
                  placeholder="Message to the owner (optional)"
                  value={joinMessage}
                  onChange={(e) => setJoinMessage(e.target.value)}
                />
                <button
                  type="button"
                  className="primary-btn small"
                  onClick={() => {
                    onRequestJoin(inviteInfo.spaceId!, joinMessage.trim(), inviteInfo.inviteId);
                    setInviteInfo(null);
                    setInviteInput('');
                    setJoinMessage('');
                  }}
                >
                  <Send size={12} strokeWidth={2} /> Request to join
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* My pending requests */}
      {myRequests.length > 0 && (
        <div className="my-requests">
          <h3>My join requests</h3>
          {myRequests.map((req) => {
            const space = publicSpaces.find((s) => s.id === req.spaceId);
            return (
              <div className="my-request-row" key={req.id}>
                <Globe size={13} strokeWidth={1.8} />
                <span>
                  <b>{space?.name ?? 'Private Space'}</b>
                  <small>Pending review</small>
                </span>
                <button
                  type="button"
                  className="icon-btn small-icon"
                  onClick={() => onCancelRequest(req.id)}
                  aria-label="Cancel request"
                  title="Cancel request"
                >
                  <X size={13} strokeWidth={1.8} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Public directory */}
      <div className="discovery-toolbar">
        <div className="inline-search-bar" style={{ flex: 1 }}>
          <Search size={14} strokeWidth={1.8} />
          <input
            placeholder="Search public Spaces…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="muted tiny" style={{ padding: '8px 2px' }}>
          {query ? 'No public Spaces match your search.' : 'No public Spaces to discover yet.'}
        </p>
      ) : (
        <div className="discovery-grid">
          {visible.map((s) => (
            <DiscoverCard
              key={s.id}
              space={s}
              pending={requestFor(joinRequests, s.id)}
              onRequestJoin={onRequestJoin}
              onCancelRequest={onCancelRequest}
            />
          ))}
        </div>
      )}
    </div>
  );
};

const DiscoverCard: React.FC<{
  space: PublicSpaceEntry;
  pending: JoinRequest | undefined;
  onRequestJoin: (spaceId: string, message: string, inviteId: string | null) => void;
  onCancelRequest: (requestId: string) => void;
}> = ({ space: s, pending, onRequestJoin, onCancelRequest }) => {
  const [msgOpen, setMsgOpen] = useState(false);
  const [msg, setMsg] = useState('');

  return (
    <div className="discover-card">
      {s.coverUrl && (
        <div className="discover-cover"><img src={s.coverUrl} alt="" /></div>
      )}
      <div className="discover-body">
        <SpaceThumbnail name={s.name} imageUrl={s.thumbnailUrl} tone={(s.tone as MemberTone) ?? 'slate'} size="md" />
        <div className="discover-info">
          <b>{s.name}</b>
          <small>{s.memberCount} member{s.memberCount === 1 ? '' : 's'}</small>
          {s.description && <p>{s.description}</p>}
        </div>
      </div>
      {pending ? (
        <div className="discover-actions">
          <span className="tag">Request pending</span>
          <button type="button" className="secondary-btn small" onClick={() => onCancelRequest(pending.id)}>
            Cancel
          </button>
        </div>
      ) : msgOpen ? (
        <div className="discover-join-form">
          <input
            className="modal-input"
            placeholder="Message (optional)"
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="primary-btn small" onClick={() => { onRequestJoin(s.id, msg.trim(), null); setMsgOpen(false); setMsg(''); }}>
              Send request
            </button>
            <button type="button" className="secondary-btn small" onClick={() => setMsgOpen(false)}>Back</button>
          </div>
        </div>
      ) : (
        <button type="button" className="secondary-btn small discover-join" onClick={() => setMsgOpen(true)}>
          Request to join
        </button>
      )}
    </div>
  );
};

export default DiscoverySection;
