import React, { useState } from 'react';
import {
  ArrowDown,
  BookOpen,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Heart,
  Inbox,
  Lightbulb,
  MessageCircle,
  Paperclip,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import {
  ActivityCard,
  ActivitySpace,
  ConvoEntry,
  MemberActivityStatus,
  Profile,
} from '../types/domain';
import { useSmartChatScroll } from '../hooks/useSmartChatScroll';
import { formatDayLabel, isDifferentDay } from '../utils/time';
import { Avatar } from './Avatar';
import { EmojiReactionBar } from './EmojiReactionBar';
import { FloatingMenu } from './FloatingMenu';
import { TypingIndicator } from './TypingIndicator';

interface ConvoTimelineProps {
  parentSpaceId: string;
  entries: ConvoEntry[];
  profiles: Profile[];
  convoReaders?: Record<string, Profile[]>;
  currentUserId: string;
  currentUserRole: 'owner' | 'admin' | 'member';
  /** True when caller is Owner or holds 'moderate_content'. */
  canModerateContent?: boolean;
  /** userId of the Space Owner — their content is never moderated by others. */
  ownerId?: string;
  activities: ActivityCard[];
  activitySpaces: ActivitySpace[];
  personalStatuses: MemberActivityStatus[];
  typingNames: string[];
  reducedMotion: boolean;
  onOpenActivity: (activityId: string) => void;
  onToggleReaction: (entryId: string) => void;
  onToggleEmojiReaction?: (entryId: string, emoji: string, alreadyReacted: boolean) => void;
  onDeleteEntry?: (entryId: string) => void;
  onEditEntry?: (entryId: string, newText: string) => void;
  onDeleteIdea?: (ideaId: string) => void;
}

export const ConvoTimeline: React.FC<ConvoTimelineProps> = ({
  parentSpaceId,
  entries,
  profiles,
  convoReaders = {},
  currentUserId,
  canModerateContent = false,
  ownerId,
  activities,
  activitySpaces,
  personalStatuses,
  typingNames,
  reducedMotion,
  onOpenActivity,
  onToggleReaction,
  onToggleEmojiReaction,
  onDeleteEntry,
  onEditEntry,
  onDeleteIdea,
}) => {
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [seenById, setSeenById] = useState<string | null>(null);

  // WhatsApp-style receipts: single = sent, double grey = delivered
  // to the conversation's members, double accent = read by ≥1 member.
  // "Delivered" means the message is stored and visible to Space
  // members; "read" requires an actual message_reads row.
  const renderReceipt = (entry: ConvoEntry) => {
    const readers = convoReaders[entry.id] ?? [];
    const delivered = profiles.length > 1;
    const state = readers.length > 0 ? 'read' : delivered ? 'delivered' : 'sent';
    const label =
      state === 'read'
        ? `Read by ${readers.map((r) => r.name).join(', ')}`
        : state === 'delivered'
        ? 'Delivered'
        : 'Sent';
    return (
      <span className="msg-receipt-wrap">
        <button
          type="button"
          className={`msg-receipt ${state}`}
          onClick={(e) => {
            e.stopPropagation();
            setSeenById((cur) => (cur === entry.id ? null : entry.id));
          }}
          aria-label={label}
          title={label}
        >
          {state === 'sent' ? (
            <Check size={13} strokeWidth={2} />
          ) : (
            <CheckCheck size={13} strokeWidth={2} />
          )}
        </button>
        {seenById === entry.id && (
          <span className="seen-by" role="status">
            {readers.length === 0 ? (
              <em>{delivered ? 'Delivered — no reads yet' : 'Sent — no other members yet'}</em>
            ) : (
              readers.map((r) => (
                <span className="seen-by-row" key={r.id}>
                  <Avatar initials={r.initials} tone={r.tone} avatarUrl={r.avatarUrl} size="xs" />
                  <span>{r.name}</span>
                </span>
              ))
            )}
          </span>
        )}
      </span>
    );
  };

  // Moderation of others' content requires the moderate_content
  // grant (Owner always qualifies) and never applies to the Owner's
  // own entries — mirrors can_moderate_space_content() in the DB.
  const canModerate = (authorId: string) =>
    canModerateContent && authorId !== ownerId;

  const {
    scrollRef,
    isNearBottom,
    newMessageCount,
    handleScroll,
    scrollToBottom,
  } = useSmartChatScroll({
    items: entries.map((e) => ({ id: e.id, authorId: e.authorId })),
    currentUserId,
    scopeKey: `convo-${parentSpaceId}`,
    nearBottomThreshold: 96,
    reducedMotion,
  });

  const getProfile = (id: string, fallbackName: string): Profile =>
    profiles.find((p) => p.id === id) ?? {
      id,
      name: fallbackName,
      handle: `@${fallbackName.toLowerCase()}`,
      initials: fallbackName.slice(0, 2).toUpperCase(),
      tone: 'slate',
    };

  const startEdit = (entry: ConvoEntry) => {
    setEditingId(entry.id);
    setEditText(entry.text ?? '');
    setMenuOpenId(null);
  };

  const submitEdit = (entryId: string) => {
    if (editText.trim()) onEditEntry?.(entryId, editText.trim());
    setEditingId(null);
    setEditText('');
  };

  return (
    <div className="convo-scroll-stage">
      <div
        ref={scrollRef}
        className="convo-messages no-scrollbar"
        onScroll={handleScroll}
        tabIndex={0}
        aria-label="Shared Space conversation"
        onClick={() => setMenuOpenId(null)}
      >
        {entries.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              <MessageCircle size={20} strokeWidth={1.75} />
            </div>
            <h3>Start the conversation</h3>
            <p>Send a message, share an activity, or post an idea.</p>
          </div>
        ) : (
          entries.map((entry, entryIndex) => {
            const isMine = entry.authorId === currentUserId;
            const author = getProfile(entry.authorId, entry.authorName);
            const canModify = isMine || canModerate(entry.authorId);
            const prevEntry = entryIndex > 0 ? entries[entryIndex - 1] : undefined;
            const dayBreakEl =
              !prevEntry || isDifferentDay(entry.createdAtIso, prevEntry.createdAtIso) ? (
                <div className="date-separator" role="separator">
                  <span>{formatDayLabel(entry.createdAtIso)}</span>
                </div>
              ) : null;

            // ── Activity card ───────────────────────────────────────────────
            if (entry.type === 'activity') {
              const linkedActivity = activities.find((a) => a.id === entry.activityId);
              const linkedSpace = linkedActivity
                ? activitySpaces.find((s) => s.id === linkedActivity.activitySpaceId)
                : undefined;
              const myStatus = linkedActivity
                ? personalStatuses.find((s) => s.activityId === linkedActivity.id)
                : undefined;

              return (
                <React.Fragment key={entry.id}>
                {dayBreakEl}
                <div
                  className={`convo-structured-row msg-enter ${isMine ? 'mine' : ''}`}
                >
                  {!isMine && (
                    <Avatar initials={author.initials} tone={author.tone} avatarUrl={author.avatarUrl} size="sm" />
                  )}
                  <div className="convo-structured-wrap">
                    <div className="message-meta">
                      {isMine ? 'You' : author.name} · {entry.timestamp}
                      {isMine && renderReceipt(entry)}
                    </div>
                    {linkedActivity ? (
                      <button
                        type="button"
                        className="activity-card compact-card convo-activity-card"
                        onClick={() => onOpenActivity(linkedActivity.id)}
                      >
                        <div className="activity-card-head">
                          <span className="activity-icon">
                            <BookOpen size={16} strokeWidth={1.75} />
                          </span>
                          <div>
                            <span className="activity-space-tag">
                              {linkedSpace?.name ?? 'Activity'}
                            </span>
                            <b>{linkedActivity.title}</b>
                          </div>
                          <ChevronRight size={16} strokeWidth={1.75} />
                        </div>
                        <div className="activity-card-foot">
                          {myStatus && (
                            <span className={`status-chip ${myStatus.status}`}>
                              {myStatus.status === 'done' ? (
                                <><CheckCircle2 size={11} strokeWidth={2} /> Done</>
                              ) : (
                                <><Inbox size={11} strokeWidth={2} /> Catch-up</>
                              )}
                            </span>
                          )}
                          {linkedActivity.attachments.length > 0 && (
                            <span><Paperclip size={12} strokeWidth={1.75} />{linkedActivity.attachments.length}</span>
                          )}
                          <span><Heart size={12} strokeWidth={1.75} />{linkedActivity.reactionUserIds.length}</span>
                          <span><MessageCircle size={12} strokeWidth={1.75} />{linkedActivity.comments.length}</span>
                        </div>
                      </button>
                    ) : (
                      <div className="bubble">Activity unavailable</div>
                    )}
                  </div>
                  {isMine && (
                    <Avatar initials={author.initials} tone={author.tone} avatarUrl={author.avatarUrl} size="sm" />
                  )}
                </div>
                </React.Fragment>
              );
            }

            // ── Idea card ───────────────────────────────────────────────────
            if (entry.type === 'idea' && entry.idea) {
              const liked = entry.reactionUserIds.includes(currentUserId);
              const canDeleteIdea = isMine || canModerate(entry.idea.publisherId);
              return (
                <React.Fragment key={entry.id}>
                {dayBreakEl}
                <div
                  className={`convo-structured-row msg-enter ${isMine ? 'mine' : ''}`}
                >
                  {!isMine && (
                    <Avatar initials={author.initials} tone={author.tone} avatarUrl={author.avatarUrl} size="sm" />
                  )}
                  <div className="convo-structured-wrap">
                    <div className="message-meta">
                      {isMine ? 'You' : entry.idea.publisherName} · {entry.idea.timestamp}
                      {isMine && renderReceipt(entry)}
                    </div>
                    <article className="idea-card">
                      <div className="idea-card-head">
                        <span className="convo-pill idea">
                          <Lightbulb size={12} strokeWidth={1.9} />
                          <span>Idea</span>
                        </span>
                        <span className="idea-publisher">
                          {entry.idea.publisherName} · {entry.idea.timestamp}
                        </span>
                        {canDeleteIdea && onDeleteIdea && (
                          <button
                            type="button"
                            className="icon-btn small-icon"
                            onClick={(e) => { e.stopPropagation(); onDeleteIdea(entry.idea!.id); }}
                            aria-label="Delete idea"
                            title="Delete idea"
                            style={{ marginLeft: 'auto' }}
                          >
                            <Trash2 size={13} strokeWidth={1.75} />
                          </button>
                        )}
                      </div>
                      <h4 className="idea-title">{entry.idea.title}</h4>
                      <p className="idea-description">{entry.idea.description}</p>
                      <div className="idea-foot">
                        <button
                          type="button"
                          className={`idea-react-btn ${liked ? 'liked' : ''}`}
                          onClick={() => onToggleReaction(entry.id)}
                          aria-label="React to idea"
                        >
                          <Heart size={13} strokeWidth={1.85} fill={liked ? 'currentColor' : 'none'} />
                          <span>{entry.reactionUserIds.length}</span>
                        </button>
                      </div>
                    </article>
                  </div>
                  {isMine && (
                    <Avatar initials={author.initials} tone={author.tone} avatarUrl={author.avatarUrl} size="sm" />
                  )}
                </div>
                </React.Fragment>
              );
            }

            // ── Plain message ───────────────────────────────────────────────
            const isEditing = editingId === entry.id;
            return (
              <React.Fragment key={entry.id}>
              {dayBreakEl}
              <div
                className={`message-row msg-enter ${isMine ? 'mine' : ''}`}
              >
                {!isMine && (
                  <Avatar initials={author.initials} tone={author.tone} avatarUrl={author.avatarUrl} size="sm" />
                )}
                <div className="message-wrap">
                  <div className="message-meta">
                    {isMine ? 'You' : author.name} · {entry.timestamp}
                    {isMine && !entry.isDeleted && renderReceipt(entry)}
                  </div>
                  {entry.isDeleted ? (
                    <div className="bubble bubble--deleted">This message was deleted.</div>
                  ) : isEditing ? (
                    <div className="bubble-edit">
                      <input
                        className="bubble-edit-input"
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitEdit(entry.id); }
                          if (e.key === 'Escape') { setEditingId(null); }
                        }}
                        autoFocus
                        aria-label="Edit message"
                      />
                      <div className="bubble-edit-actions">
                        <button type="button" className="ghost-action-btn" onClick={() => setEditingId(null)}>
                          <X size={12} strokeWidth={2} /> Cancel
                        </button>
                        <button type="button" className="ghost-action-btn" onClick={() => submitEdit(entry.id)}>
                          <Check size={12} strokeWidth={2} /> Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="bubble-wrap">
                      <div className="bubble">
                        {entry.text}
                        {entry.editedAtIso && (
                          <span className="edited-indicator" title="Edited"> · edited</span>
                        )}
                      </div>
                    </div>
                  )}
                  {!entry.isDeleted && !isEditing && (onToggleEmojiReaction || canModify) && (
                    <div className="message-social-row">
                      {!entry.isDeleted && !isEditing && onToggleEmojiReaction && (
                        <EmojiReactionBar
                          reactions={entry.emojiReactions}
                          currentUserId={currentUserId}
                          onToggle={(emoji, already) => onToggleEmojiReaction(entry.id, emoji, already)}
                        />
                      )}
                      {canModify && (
                        <FloatingMenu
                          open={menuOpenId === entry.id}
                          onToggle={(o) => setMenuOpenId(o ? entry.id : null)}
                          ariaLabel="Message options"
                        >
                          {isMine && onEditEntry && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => { setMenuOpenId(null); startEdit(entry); }}
                            >
                              <Pencil size={13} strokeWidth={1.75} /> Edit
                            </button>
                          )}
                          {onDeleteEntry && (
                            <button
                              type="button"
                              role="menuitem"
                              className="danger"
                              onClick={() => { setMenuOpenId(null); onDeleteEntry(entry.id); }}
                            >
                              <Trash2 size={13} strokeWidth={1.75} /> Delete
                            </button>
                          )}
                        </FloatingMenu>
                      )}
                    </div>
                  )}
                </div>
                {isMine && (
                  <Avatar initials={author.initials} tone={author.tone} avatarUrl={author.avatarUrl} size="sm" />
                )}
              </div>
              </React.Fragment>
            );
          })
        )}

        <TypingIndicator names={typingNames} />
      </div>

      {(!isNearBottom || newMessageCount > 0) && (
        <button
          type="button"
          className={`scroll-latest-btn ${newMessageCount > 0 ? 'has-unread' : ''}`}
          onClick={() => scrollToBottom()}
          aria-label={newMessageCount > 0 ? `Jump to ${newMessageCount} new messages` : 'Scroll to latest'}
        >
          <ArrowDown size={15} strokeWidth={2.1} />
          {newMessageCount > 0 && (
            <span className="scroll-latest-count">
              {newMessageCount} {newMessageCount === 1 ? 'new' : 'new'}
            </span>
          )}
        </button>
      )}
    </div>
  );
};
