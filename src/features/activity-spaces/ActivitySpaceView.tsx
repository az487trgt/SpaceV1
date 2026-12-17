import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Heart,
  ImagePlus,
  Inbox,
  LayoutGrid,
  Library,
  Link as LinkIcon,
  Loader2,
  MessageCircle,
  MessagesSquare,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Send,
  SlidersHorizontal,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ActivityCard,
  ActivitySpace,
  ActivityViewMode,
  MemberActivityStatus,
  ParentSpace,
  Profile,
} from '../../types/domain';
import { useSmartChatScroll } from '../../hooks/useSmartChatScroll';
import { Avatar } from '../../components/Avatar';
import { SpaceThumbnail } from '../../components/SpaceThumbnail';
import { SpaceMediaModal, SpaceMediaPatch } from '../../components/SpaceMediaModal';
import { hasMemberPermission } from '../../utils/spacePermissions';
import { fetchSupabaseActivitySpaceMemberships } from '../../services/repositories/spaceRepository';
import { getBackendMode } from '../../services/supabase/client';
import { TypingIndicator } from '../../components/TypingIndicator';
import { EmojiReactionBar } from '../../components/EmojiReactionBar';
import { FloatingMenu } from '../../components/FloatingMenu';

export interface PublishActivityPayload {
  title: string;
  description: string;
  link?: string;
  attachmentName?: string;
  followable: boolean;
  imageFile?: File | null;
  files?: File[];
}

type StatusFilter = 'all' | 'catchup' | 'done' | 'unfollowed';
type DateFilter = 'all' | 'today' | 'week';

interface ActivitySpaceViewProps {
  parentSpace: ParentSpace;
  activitySpace: ActivitySpace;
  activities: ActivityCard[];
  personalStatuses: MemberActivityStatus[];
  profiles: Profile[];
  currentUserId: string;
  viewMode: ActivityViewMode;
  typingNames: string[];
  reducedMotion: boolean;
  onBack: () => void;
  onChangeViewMode: (mode: ActivityViewMode) => void;
  onToggleSubscribe: () => void;
  onOpenDetail: (activityId: string) => void;
  onSendMessage: (text: string) => void;
  onPublishActivityCard: (payload: PublishActivityPayload) => void | Promise<void>;
  onFollowActivity: (activity: ActivityCard) => void;
  onCompleteRecord: (recordId: string) => void;
  onReopenRecord: (recordId: string) => void;
  onUpdateSpaceMedia?: (patch: SpaceMediaPatch) => void | Promise<void>;
  onTyping?: () => void;
  /** Owner-only: show the Delete Activity Space control. */
  canDeleteSpace?: boolean;
  onDeleteSpace?: () => void | Promise<void>;
  onToggleMessageReaction?: (activityId: string) => void;
  onToggleFeedEmojiReaction?: (cardId: string, emoji: string, alreadyReacted: boolean) => void;
  onEditFeedMessage?: (cardId: string, text: string) => void;
  onDeleteFeedMessage?: (cardId: string) => void;
  canModerateFeedMessages?: boolean;
}

export const ActivitySpaceView: React.FC<ActivitySpaceViewProps> = ({
  parentSpace,
  activitySpace,
  activities,
  personalStatuses,
  profiles,
  currentUserId,
  viewMode,
  typingNames,
  reducedMotion,
  onBack,
  onChangeViewMode,
  onToggleSubscribe,
  onOpenDetail,
  onSendMessage,
  onPublishActivityCard,
  onFollowActivity,
  onCompleteRecord,
  onReopenRecord,
  onUpdateSpaceMedia,
  onTyping,
  canDeleteSpace = false,
  onDeleteSpace,
  onToggleMessageReaction,
  onToggleFeedEmojiReaction,
  onEditFeedMessage,
  onDeleteFeedMessage,
  canModerateFeedMessages = false,
}) => {
  const [messageText, setMessageText] = useState('');
  const [editingFeedId, setEditingFeedId] = useState<string | null>(null);
  const [feedMenuId, setFeedMenuId] = useState<string | null>(null);  const [editFeedText, setEditFeedText] = useState('');
  const [composerCardOpen, setComposerCardOpen] = useState(false);
  const [cardTitle, setCardTitle] = useState('');
  const [cardDesc, setCardDesc] = useState('');
  const [cardLink, setCardLink] = useState('');
  const [cardFollowable, setCardFollowable] = useState(true);
  const [cardCoverFile, setCardCoverFile] = useState<File | null>(null);
  const [cardCoverPreview, setCardCoverPreview] = useState<string | null>(null);
  const [cardFiles, setCardFiles] = useState<File[]>([]);
  const [submittingCard, setSubmittingCard] = useState(false);
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [shelfTab, setShelfTab] = useState<'catchup' | 'done'>('catchup');
  const cardCoverInputRef = React.useRef<HTMLInputElement | null>(null);
  const cardFilesInputRef = React.useRef<HTMLInputElement | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [feedSearch, setFeedSearch] = useState('');
  const [dismissedInvites, setDismissedInvites] = useState<string[]>([]);

  // Compact filters for Activities view (hidden by default)
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [creatorFilter, setCreatorFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');

  const filteredFeed = useMemo(
    () =>
      activities.filter((a) => {
        if (!feedSearch.trim()) return true;
        const q = feedSearch.toLowerCase();
        return (
          a.title.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q) ||
          a.authorName.toLowerCase().includes(q)
        );
      }),
    [activities, feedSearch]
  );

  // Activities view shows ONLY structured Activity Cards (no text messages)
  const structuredActivities = useMemo(
    () => filteredFeed.filter((a) => a.kind === 'activity'),
    [filteredFeed]
  );

  const creators = useMemo(() => {
    const map = new Map<string, string>();
    activities
      .filter((a) => a.kind === 'activity')
      .forEach((a) => map.set(a.authorId, a.authorName));
    return Array.from(map.entries());
  }, [activities]);

  const filteredLibraryActivities = useMemo(() => {
    const now = Date.now();
    const oneDayMs = 24 * 60 * 60 * 1000;
    const sevenDaysMs = 7 * oneDayMs;

    return structuredActivities.filter((act) => {
      const myStatus = personalStatuses.find((s) => s.activityId === act.id);

      if (statusFilter === 'catchup' && myStatus?.status !== 'pending') return false;
      if (statusFilter === 'done' && myStatus?.status !== 'done') return false;
      if (statusFilter === 'unfollowed' && myStatus) return false;

      if (creatorFilter !== 'all' && act.authorId !== creatorFilter) return false;

      if (dateFilter !== 'all') {
        const createdMs = Date.parse(act.createdAtIso);
        if (!Number.isNaN(createdMs)) {
          const diff = Math.abs(now - createdMs);
          if (dateFilter === 'today' && diff > oneDayMs) return false;
          if (dateFilter === 'week' && diff > sevenDaysMs) return false;
        }
      }

      return true;
    });
  }, [structuredActivities, personalStatuses, statusFilter, creatorFilter, dateFilter]);

  const hasActiveFilters =
    statusFilter !== 'all' || creatorFilter !== 'all' || dateFilter !== 'all';

  // My Shelf — personal Catch-up / Done scoped to this Activity Space.
  // `personalStatuses` is already filtered to this activitySpaceId by App.
  const shelfPending = useMemo(
    () => personalStatuses.filter((s) => s.status === 'pending'),
    [personalStatuses]
  );
  const shelfDone = useMemo(
    () => personalStatuses.filter((s) => s.status === 'done'),
    [personalStatuses]
  );
  const shelfRecords = shelfTab === 'catchup' ? shelfPending : shelfDone;

  const canEditSpaceMedia = hasMemberPermission(
    parentSpace,
    currentUserId,
    'change_activity_space_media'
  ) || hasMemberPermission(parentSpace, currentUserId, 'edit_activity_spaces');

  // Subscription records are personal preferences — every member
  // manages only their own (via the star toggle). The Members
  // modal is a read-only subscriber list for everyone.
  const [membersOpen, setMembersOpen] = useState(false);
  const [asmRows, setAsmRows] = useState<Array<{ user_id: string; subscribed: boolean }>>([]);
  const [membersBusy, setMembersBusy] = useState(false);
  const [confirmDeleteSpace, setConfirmDeleteSpace] = useState(false);
  const [deletingSpace, setDeletingSpace] = useState(false);
  const isSupabase = getBackendMode() === 'supabase';

  const openMembers = async () => {
    setMembersOpen(true);
    if (!isSupabase) {
      setAsmRows([]);
      return;
    }
    setMembersBusy(true);
    try {
      const rows = await fetchSupabaseActivitySpaceMemberships(activitySpace.id);
      setAsmRows(
        rows.map((r) => ({
          user_id: r.user_id as string,
          subscribed: Boolean(r.subscribed),
        }))
      );
    } catch {
      setAsmRows([]);
    } finally {
      setMembersBusy(false);
    }
  };

  const resetFilters = () => {
    setStatusFilter('all');
    setCreatorFilter('all');
    setDateFilter('all');
  };

  const {
    scrollRef,
    isNearBottom,
    newMessageCount,
    handleScroll,
    scrollToBottom,
  } = useSmartChatScroll({
    items: filteredFeed.map((a) => ({ id: a.id, authorId: a.authorId })),
    currentUserId,
    scopeKey: `activity-${activitySpace.id}-${viewMode}`,
    nearBottomThreshold: 96,
    reducedMotion,
  });

  const prevEditingFeedIdRef = useRef<string | null>(null);
  const nearBottomFeedRef = useRef(isNearBottom);
  nearBottomFeedRef.current = isNearBottom;

  // Keep the viewport stable when the edit box collapses on save/cancel —
  // the textarea is taller than the bubble, which otherwise scroll-jumps up.
  useLayoutEffect(() => {
    const prev = prevEditingFeedIdRef.current;
    prevEditingFeedIdRef.current = editingFeedId;
    if (!prev || editingFeedId) return;
    const el = scrollRef.current;
    if (!el) return;
    if (nearBottomFeedRef.current) {
      scrollToBottom(reducedMotion ? 'auto' : 'smooth');
      return;
    }
    const row = el.querySelector(`[data-feed-id="${prev}"]`);
    row?.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [editingFeedId, reducedMotion, scrollRef, scrollToBottom]);

  const getProfile = (id: string, name: string): Profile =>
    profiles.find((p) => p.id === id) ?? {
      id,
      name,
      handle: `@${name.toLowerCase()}`,
      initials: name.slice(0, 2).toUpperCase(),
      tone: 'slate',
    };

  const handleSendText = () => {
    if (!messageText.trim()) return;
    onSendMessage(messageText.trim());
    setMessageText('');
  };

  const handleCreateActivityCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardTitle.trim() || !cardDesc.trim() || submittingCard) return;
    setSubmittingCard(true);
    try {
      await onPublishActivityCard({
        title: cardTitle.trim(),
        description: cardDesc.trim(),
        link: cardLink.trim() || undefined,
        followable: cardFollowable,
        imageFile: cardCoverFile,
        files: cardFiles.length > 0 ? cardFiles : undefined,
      });
      setCardTitle('');
      setCardDesc('');
      setCardLink('');
      setCardCoverFile(null);
      setCardCoverPreview(null);
      setCardFiles([]);
      setComposerCardOpen(false);
    } finally {
      setSubmittingCard(false);
    }
  };

  const handleCoverPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return;
    setCardCoverFile(file);
    setCardCoverPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  const handleFilesPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (picked.length === 0) return;
    setCardFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}:${f.size}`));
      return [...prev, ...picked.filter((f) => !seen.has(`${f.name}:${f.size}`))];
    });
  };

  return (
    <section className="page feed-page">
      <div className="feed-heading">
        <button
          type="button"
          className="back-btn"
          onClick={onBack}
          aria-label={`Back to ${parentSpace.name}`}
          title={`Back to ${parentSpace.name}`}
        >
          <ChevronLeft size={18} strokeWidth={1.85} />
        </button>

        <SpaceThumbnail
          name={activitySpace.name}
          imageUrl={activitySpace.thumbnailUrl}
          tone={activitySpace.tone}
          size="md"
        />

        <div className="feed-title">
          <h1>{activitySpace.name}</h1>
          <p>{parentSpace.name}</p>
        </div>

        <div className="view-mode-switch" role="group" aria-label="Activity space view">
          <button
            type="button"
            className={viewMode === 'feed' ? 'active' : ''}
            onClick={() => onChangeViewMode('feed')}
            aria-label="Feed view"
            title="Feed"
            aria-pressed={viewMode === 'feed'}
          >
            <MessagesSquare size={16} strokeWidth={viewMode === 'feed' ? 2.1 : 1.75} />
          </button>
          <button
            type="button"
            className={viewMode === 'activities' ? 'active' : ''}
            onClick={() => onChangeViewMode('activities')}
            aria-label="Activities view"
            title="Activities"
            aria-pressed={viewMode === 'activities'}
          >
            <LayoutGrid size={16} strokeWidth={viewMode === 'activities' ? 2.1 : 1.75} />
          </button>
          <button
            type="button"
            className={viewMode === 'shelf' ? 'active' : ''}
            onClick={() => onChangeViewMode('shelf')}
            aria-label="My Shelf view"
            title="My Shelf"
            aria-pressed={viewMode === 'shelf'}
          >
            <Library size={16} strokeWidth={viewMode === 'shelf' ? 2.1 : 1.75} />
          </button>
        </div>

        {canEditSpaceMedia && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => setMediaModalOpen(true)}
            aria-label="Edit cover and thumbnail"
            title="Cover & thumbnail"
          >
            <ImagePlus size={17} strokeWidth={1.8} />
          </button>
        )}

        <button
          type="button"
          className="icon-btn"
          onClick={() => void openMembers()}
          aria-label="View subscribers"
          title="Subscribers"
        >
          <Users size={17} strokeWidth={1.8} />
        </button>

        {canDeleteSpace && onDeleteSpace && (
          <button
            type="button"
            className={`icon-btn ${confirmDeleteSpace ? 'is-active' : ''}`}
            onClick={() => setConfirmDeleteSpace((v) => !v)}
            aria-label="Delete Activity Space"
            title="Delete Activity Space"
          >
            <Trash2 size={17} strokeWidth={1.8} />
          </button>
        )}

        {viewMode === 'activities' && (
          <button
            type="button"
            className={`icon-btn ${filtersOpen || hasActiveFilters ? 'is-active' : ''}`}
            onClick={() => setFiltersOpen((v) => !v)}
            aria-label="Filter activities"
            title="Filter activities"
          >
            <SlidersHorizontal size={17} strokeWidth={1.8} />
          </button>
        )}

        <button
          type="button"
          className={`icon-btn ${searchOpen ? 'is-active' : ''}`}
          onClick={() => {
            setSearchOpen((v) => !v);
            if (searchOpen) setFeedSearch('');
          }}
          aria-label="Search"
          title="Search"
        >
          <Search size={17} strokeWidth={1.8} />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={onToggleSubscribe}
          aria-label={activitySpace.subscribed ? 'Unstar' : 'Star'}
          title={activitySpace.subscribed ? 'Starred' : 'Star'}
        >
          <Star
            size={17}
            strokeWidth={1.8}
            fill={activitySpace.subscribed ? 'currentColor' : 'none'}
          />
        </button>
      </div>

      {activitySpace.coverUrl && (
        <div className="feed-cover">
          <img src={activitySpace.coverUrl} alt={`${activitySpace.name} cover`} />
        </div>
      )}

      {searchOpen && (
        <div className="inline-search-bar">
          <Search size={14} strokeWidth={1.75} />
          <input
            value={feedSearch}
            onChange={(e) => setFeedSearch(e.target.value)}
            placeholder={`Search ${activitySpace.name}…`}
            autoFocus
          />
          {feedSearch && (
            <button
              type="button"
              className="icon-btn small-icon"
              onClick={() => setFeedSearch('')}
              aria-label="Clear search"
            >
              <X size={14} strokeWidth={1.8} />
            </button>
          )}
        </div>
      )}

      {viewMode === 'activities' && filtersOpen && (
        <div className="compact-filter-bar" aria-label="Activity filters">
          <div className="filter-group">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            >
              <option value="all">All statuses</option>
              <option value="catchup">Catch-up</option>
              <option value="done">Done</option>
              <option value="unfollowed">Unfollowed</option>
            </select>

            <select
              aria-label="Filter by creator"
              value={creatorFilter}
              onChange={(e) => setCreatorFilter(e.target.value)}
            >
              <option value="all">All creators</option>
              {creators.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as DateFilter)}
            >
              <option value="all">Any time</option>
              <option value="today">Today</option>
              <option value="week">This week</option>
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              className="filter-reset-btn"
              onClick={resetFilters}
            >
              Reset
            </button>
          )}
        </div>
      )}

      {confirmDeleteSpace && onDeleteSpace && (
        <div className="delete-confirm" style={{ margin: '0 16px 12px' }}>
          <p className="muted" style={{ lineHeight: 1.55 }}>
            Delete <strong>{activitySpace.name}</strong>? This permanently removes
            the Activity Space and all its Activities, feed messages, discussions,
            attachments and member subscription records. Members keep their access
            to {parentSpace.name}. This cannot be undone.
          </p>
          <div className="delete-confirm-actions">
            <button
              type="button"
              className="secondary-btn small"
              onClick={() => setConfirmDeleteSpace(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="danger-btn small"
              disabled={deletingSpace}
              onClick={async () => {
                setDeletingSpace(true);
                try {
                  await onDeleteSpace();
                } finally {
                  setDeletingSpace(false);
                  setConfirmDeleteSpace(false);
                }
              }}
            >
              <Trash2 size={13} strokeWidth={1.8} /> Delete permanently
            </button>
          </div>
        </div>
      )}

      <div className="feed-scroll-stage">
        <div
          ref={scrollRef}
          className="feed-scroll no-scrollbar"
          onScroll={handleScroll}
          tabIndex={0}
        >
          {viewMode === 'shelf' ? (
            <div className="my-shelf">
              <div className="shelf-tabs" role="tablist" aria-label="My Shelf sections">
                <button
                  type="button"
                  role="tab"
                  aria-selected={shelfTab === 'catchup'}
                  className={shelfTab === 'catchup' ? 'on' : ''}
                  onClick={() => setShelfTab('catchup')}
                >
                  <Inbox size={15} strokeWidth={1.8} />
                  <span>Catch-up</span>
                  <span>{shelfPending.length}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={shelfTab === 'done'}
                  className={shelfTab === 'done' ? 'on' : ''}
                  onClick={() => setShelfTab('done')}
                >
                  <CheckCircle2 size={15} strokeWidth={1.8} />
                  <span>Done</span>
                  <span>{shelfDone.length}</span>
                </button>
              </div>

              <p className="my-shelf-note muted tiny">
                Your personal items in {activitySpace.name}. Status stays in sync with My Shelf.
              </p>

              <div className="record-list">
                {shelfRecords.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-icon">
                      {shelfTab === 'catchup' ? (
                        <Inbox size={20} strokeWidth={1.7} />
                      ) : (
                        <CheckCircle2 size={20} strokeWidth={1.7} />
                      )}
                    </div>
                    <h3>
                      {shelfTab === 'catchup' ? 'Nothing to catch up on' : 'Nothing done yet'}
                    </h3>
                    <p>
                      {shelfTab === 'catchup'
                        ? 'Activities you follow in this space appear here.'
                        : 'Completed activities appear here.'}
                    </p>
                  </div>
                ) : (
                  shelfRecords.map((record) => {
                    const act = activities.find((a) => a.id === record.activityId);
                    return (
                      <div className="record-card" key={record.id}>
                        <div className="record-icon">
                          {shelfTab === 'done' ? (
                            <CheckCircle2 size={16} strokeWidth={1.75} />
                          ) : (
                            <BookOpen size={16} strokeWidth={1.75} />
                          )}
                        </div>
                        <div className="record-info">
                          <b>{act?.title ?? 'Activity'}</b>
                          <p>{act?.authorName ?? ''} · {record.updatedAtIso.slice(0, 10)}</p>
                        </div>
                        {shelfTab === 'catchup' ? (
                          <button
                            type="button"
                            className="primary-btn small"
                            onClick={() => onCompleteRecord(record.id)}
                            title="Mark Done"
                          >
                            <Check size={13} strokeWidth={2} />
                            <span>Done</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="secondary-btn small"
                            onClick={() => onReopenRecord(record.id)}
                            title="Move back to Catch-up"
                          >
                            <span>Move back</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => onOpenDetail(record.activityId)}
                          aria-label="Open details"
                          title="Open"
                        >
                          <ChevronRight size={16} strokeWidth={1.75} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : viewMode === 'feed' ? (
            <div className="timeline">
              {filteredFeed.map((a) => {
                const isMine = a.authorId === currentUserId;
                const author = getProfile(a.authorId, a.authorName);

                if (a.kind === 'message') {
                  return (
                    <div
                      className={`message-row msg-enter ${isMine ? 'mine' : ''}`}
                      data-feed-id={a.id}
                      key={a.id}
                    >
                      {!isMine && (
                        <Avatar
                          initials={author.initials}
                          tone={author.tone}
                          avatarUrl={author.avatarUrl}
                          size="sm"
                        />
                      )}
                      <div className="message-wrap">
                        <div className="message-meta">
                          {isMine ? 'You' : author.name} · {a.timestamp}
                        </div>
                        {a.isDeleted ? (
                          <div className="bubble bubble--deleted">This message was deleted.</div>
                        ) : editingFeedId === a.id ? (
                          <div className="bubble-edit">
                            <textarea
                              className="bubble-edit-input"
                              value={editFeedText}
                              onChange={(e) => setEditFeedText(e.target.value)}
                              autoFocus
                              rows={2}
                            />
                            <div className="bubble-edit-actions">
                              <button type="button" className="ghost-action-btn" onClick={() => setEditingFeedId(null)}>
                                <X size={12} strokeWidth={2} /> Cancel
                              </button>
                              <button
                                type="button"
                                className="ghost-action-btn"
                                onClick={() => {
                                  const t = editFeedText.trim();
                                  if (t) onEditFeedMessage?.(a.id, t);
                                  setEditingFeedId(null);
                                }}
                              >
                                <Check size={12} strokeWidth={2} /> Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="bubble">{a.description}</div>
                        )}
                        {(!a.isDeleted && !editingFeedId && (onToggleFeedEmojiReaction || (isMine || (canModerateFeedMessages && a.authorId !== parentSpace.createdBy)))) && (
                          <div className="message-social-row">
                            {!a.isDeleted && !editingFeedId && onToggleFeedEmojiReaction && (
                              <EmojiReactionBar
                                reactions={a.emojiReactions}
                                currentUserId={currentUserId}
                                onToggle={(emoji, already) =>
                                  onToggleFeedEmojiReaction(a.id, emoji, already)
                                }
                              />
                            )}
                            {!a.isDeleted && !editingFeedId && (isMine || (canModerateFeedMessages && a.authorId !== parentSpace.createdBy)) && (
                              <FloatingMenu
                                open={feedMenuId === a.id}
                                onToggle={(o) => setFeedMenuId(o ? a.id : null)}
                                ariaLabel="Message options"
                              >
                                {isMine && onEditFeedMessage && (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setFeedMenuId(null);
                                      setEditingFeedId(a.id);
                                      setEditFeedText(a.description ?? '');
                                    }}
                                  >
                                    <Pencil size={13} strokeWidth={1.8} /> Edit
                                  </button>
                                )}
                                {onDeleteFeedMessage && (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="danger"
                                    onClick={() => {
                                      setFeedMenuId(null);
                                      onDeleteFeedMessage(a.id);
                                    }}
                                  >
                                    <Trash2 size={13} strokeWidth={1.8} /> Delete
                                  </button>
                                )}
                              </FloatingMenu>
                            )}
                          </div>
                        )}
                      </div>
                      {isMine && (
                        <Avatar
                          initials={author.initials}
                          tone={author.tone}
                          avatarUrl={author.avatarUrl}
                          size="sm"
                        />
                      )}
                    </div>
                  );
                }

                const myStatus = personalStatuses.find((s) => s.activityId === a.id);
                const inviteDismissed = dismissedInvites.includes(a.id);

                return (
                  <div className="activity-row msg-enter" key={a.id}>
                    <Avatar initials={author.initials} tone={author.tone} avatarUrl={author.avatarUrl} size="sm" />
                    <div className="activity-wrap">
                      <div className="message-meta">
                        {isMine ? 'You' : author.name} · {a.timestamp}
                      </div>
                      <button
                        type="button"
                        className="activity-card compact-card"
                        onClick={() => onOpenDetail(a.id)}
                      >
                        <div className="activity-card-head">
                          <span className="activity-icon">
                            <BookOpen size={16} strokeWidth={1.75} />
                          </span>
                          <div>
                            <b>{a.title}</b>
                          </div>
                          <ChevronRight size={16} strokeWidth={1.75} />
                        </div>

                        <div className="activity-card-foot">
                          {myStatus && (
                            <span className={`status-chip ${myStatus.status}`}>
                              {myStatus.status === 'done' ? (
                                <>
                                  <CheckCircle2 size={11} strokeWidth={2} /> Done
                                </>
                              ) : (
                                <>
                                  <Inbox size={11} strokeWidth={2} /> Catch-up
                                </>
                              )}
                            </span>
                          )}
                          {(a.attachments.length > 0 || a.links.length > 0) && (
                            <span aria-label="Resources attached">
                              {a.links.length > 0 ? (
                                <LinkIcon size={12} strokeWidth={1.75} />
                              ) : (
                                <Paperclip size={12} strokeWidth={1.75} />
                              )}
                              {a.attachments.length + a.links.length}
                            </span>
                          )}
                          <span>
                            <Heart size={12} strokeWidth={1.75} />
                            {a.reactionUserIds.length}
                          </span>
                          <span>
                            <MessageCircle size={12} strokeWidth={1.75} />
                            {a.comments.length}
                          </span>
                        </div>
                      </button>

                      {a.followable && !myStatus && !inviteDismissed && (
                        <div className="follow-prompt">
                          <span>Catch up?</span>
                          <button type="button" onClick={() => onFollowActivity(a)}>
                            <Check size={13} strokeWidth={2} />
                            <span>Catch up</span>
                          </button>
                          <button
                            type="button"
                            className="quiet"
                            onClick={() =>
                              setDismissedInvites((prev) => [...prev, a.id])
                            }
                            aria-label="Dismiss"
                          >
                            <X size={13} strokeWidth={1.9} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              <TypingIndicator names={typingNames} />
            </div>
          ) : (
            <div className="activities-library">
              <div className="activities-library-head">
                <span className="muted tiny">
                  {filteredLibraryActivities.length}{' '}
                  {filteredLibraryActivities.length === 1 ? 'activity' : 'activities'}
                </span>
                <button
                  type="button"
                  className="secondary-btn small"
                  onClick={() => setComposerCardOpen((v) => !v)}
                >
                  <Plus size={14} strokeWidth={2} />
                  <span>New Activity</span>
                </button>
              </div>

              {filteredLibraryActivities.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">
                    <LayoutGrid size={20} strokeWidth={1.75} />
                  </div>
                  <h3>No matching activities</h3>
                  <p>
                    {hasActiveFilters
                      ? 'Adjust or reset your filters to view activities.'
                      : 'Published Activity Cards will appear here.'}
                  </p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      className="secondary-btn small"
                      style={{ marginTop: 14 }}
                      onClick={resetFilters}
                    >
                      Reset filters
                    </button>
                  )}
                </div>
              ) : (
                <div className="activities-grid">
                  {filteredLibraryActivities.map((act) => {
                    const author = getProfile(act.authorId, act.authorName);
                    const myStatus = personalStatuses.find((s) => s.activityId === act.id);

                    return (
                      <div className="library-card" key={act.id}>
                        <button
                          type="button"
                          className="library-card-main"
                          onClick={() => onOpenDetail(act.id)}
                        >
                          <div className="library-card-top">
                            <Avatar
                              initials={author.initials}
                              tone={author.tone}
                              avatarUrl={author.avatarUrl}
                              size="xs"
                            />
                            <span className="library-card-author">
                              {act.authorId === currentUserId ? 'You' : act.authorName} ·{' '}
                              {act.timestamp}
                            </span>
                            <ChevronRight size={15} strokeWidth={1.75} />
                          </div>

                          <h3>{act.title}</h3>

                          <div className="library-card-meta">
                            {(act.attachments.length > 0 || act.links.length > 0) && (
                              <span>
                                <Paperclip size={12} strokeWidth={1.75} />
                                {act.attachments.length + act.links.length}
                              </span>
                            )}
                            <span>
                              <Heart size={12} strokeWidth={1.75} />
                              {act.reactionUserIds.length}
                            </span>
                            <span>
                              <MessageCircle size={12} strokeWidth={1.75} />
                              {act.comments.length}
                            </span>
                          </div>
                        </button>

                        <div className="library-card-foot">
                          {myStatus ? (
                            myStatus.status === 'done' ? (
                              <>
                                <span className="status-chip done">
                                  <CheckCircle2 size={11} strokeWidth={2} /> Done
                                </span>
                                <button
                                  type="button"
                                  className="ghost-action-btn"
                                  onClick={() => onReopenRecord(myStatus.id)}
                                >
                                  Move back
                                </button>
                              </>
                            ) : (
                              <>
                                <span className="status-chip pending">
                                  <Inbox size={11} strokeWidth={2} /> Catch-up
                                </span>
                                <button
                                  type="button"
                                  className="ghost-action-btn"
                                  onClick={() => onCompleteRecord(myStatus.id)}
                                >
                                  <Check size={12} strokeWidth={2} /> Mark Done
                                </button>
                              </>
                            )
                          ) : (
                            <button
                              type="button"
                              className="ghost-action-btn"
                              onClick={() => onFollowActivity(act)}
                            >
                              <Inbox size={12} strokeWidth={1.85} /> Catch up
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {viewMode === 'feed' && (!isNearBottom || newMessageCount > 0) && (
          <button
            type="button"
            className={`scroll-latest-btn ${newMessageCount > 0 ? 'has-unread' : ''}`}
            onClick={() => scrollToBottom()}
            aria-label="Scroll to latest"
          >
            <ArrowDown size={15} strokeWidth={2.1} />
            {newMessageCount > 0 && (
              <span className="scroll-latest-count">{newMessageCount} new</span>
            )}
          </button>
        )}
      </div>

      {(viewMode === 'feed' || (viewMode === 'activities' && composerCardOpen)) && (
        <div className="activity-composer-area">
          {composerCardOpen && (
            <form
              className="composer-panel composer-panel--activity"
              onSubmit={handleCreateActivityCard}
            >
              <div className="composer-panel-head">
                <span className="composer-panel-badge activity">
                  <BookOpen size={14} strokeWidth={1.85} />
                  <span>New Activity</span>
                </span>
                <button
                  type="button"
                  className="icon-btn small-icon"
                  onClick={() => setComposerCardOpen(false)}
                  aria-label="Close"
                >
                  <X size={15} strokeWidth={1.8} />
                </button>
              </div>
              <input
                className="composer-field"
                value={cardTitle}
                onChange={(e) => setCardTitle(e.target.value)}
                placeholder="Title"
                autoFocus
              />
              <textarea
                className="composer-textarea"
                rows={2}
                value={cardDesc}
                onChange={(e) => setCardDesc(e.target.value)}
                placeholder="Notes or details…"
              />
              <div className="composer-media-row">
                <button
                  type="button"
                  className={`composer-media-btn ${cardCoverFile ? 'has-file' : ''}`}
                  onClick={() => cardCoverInputRef.current?.click()}
                  title={cardCoverFile ? cardCoverFile.name : 'Add cover image'}
                >
                  <ImagePlus size={14} strokeWidth={1.8} />
                  <span>{cardCoverFile ? 'Cover ✓' : 'Cover'}</span>
                </button>
                <button
                  type="button"
                  className={`composer-media-btn ${cardFiles.length > 0 ? 'has-file' : ''}`}
                  onClick={() => cardFilesInputRef.current?.click()}
                  title="Attach files or photos"
                >
                  <Paperclip size={14} strokeWidth={1.8} />
                  <span>{cardFiles.length > 0 ? `${cardFiles.length} file${cardFiles.length > 1 ? 's' : ''}` : 'Attach'}</span>
                </button>
                <input
                  ref={cardCoverInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={handleCoverPick}
                />
                <input
                  ref={cardFilesInputRef}
                  type="file"
                  multiple
                  hidden
                  onChange={handleFilesPick}
                />
              </div>
              {cardCoverPreview && (
                <div className="composer-cover-preview">
                  <img src={cardCoverPreview} alt="Activity cover preview" />
                  <button
                    type="button"
                    className="icon-btn small-icon"
                    onClick={() => {
                      setCardCoverFile(null);
                      setCardCoverPreview((prev) => {
                        if (prev) URL.revokeObjectURL(prev);
                        return null;
                      });
                    }}
                    aria-label="Remove cover"
                  >
                    <X size={13} strokeWidth={1.8} />
                  </button>
                </div>
              )}
              {cardFiles.length > 0 && (
                <div className="composer-file-list">
                  {cardFiles.map((f, i) => (
                    <span className="composer-file-chip" key={`${f.name}-${f.size}-${i}`}>
                      <Paperclip size={11} strokeWidth={1.8} />
                      <span className="chip-name">{f.name}</span>
                      <button
                        type="button"
                        className="chip-remove"
                        onClick={() => setCardFiles((prev) => prev.filter((_, idx) => idx !== i))}
                        aria-label={`Remove ${f.name}`}
                      >
                        <X size={11} strokeWidth={2} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="composer-row">
                <input
                  className="composer-field"
                  value={cardLink}
                  onChange={(e) => setCardLink(e.target.value)}
                  placeholder="Link (optional)"
                />
                <label className="composer-check">
                  <input
                    type="checkbox"
                    checked={cardFollowable}
                    onChange={(e) => setCardFollowable(e.target.checked)}
                  />
                  <span>Followable</span>
                </label>
              </div>
              <div className="composer-panel-actions">
                <span />
                <button
                  type="submit"
                  className="primary-btn small"
                  disabled={!cardTitle.trim() || !cardDesc.trim() || submittingCard}
                >
                  {submittingCard
                    ? <Loader2 size={14} strokeWidth={2} className="spin" />
                    : <Plus size={14} strokeWidth={2} />}
                  <span>{submittingCard ? 'Publishing…' : 'Publish'}</span>
                </button>
              </div>
            </form>
          )}

          {viewMode === 'feed' && (
            <div className="composer">
              <button
                type="button"
                className={`composer-plus-btn ${composerCardOpen ? 'open' : ''}`}
                onClick={() => setComposerCardOpen((v) => !v)}
                aria-label="New Activity Card"
                title="New Activity Card"
              >
                <Plus size={17} strokeWidth={2} />
              </button>
              <input
                value={messageText}
                onChange={(e) => {
                  setMessageText(e.target.value);
                  if (e.target.value.trim()) onTyping?.();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendText();
                  }
                }}
                placeholder={`Message ${activitySpace.name}…`}
              />
              <button
                type="button"
                className="send-btn"
                onClick={handleSendText}
                disabled={!messageText.trim()}
                aria-label="Send message"
                title="Send"
              >
                <Send size={15} strokeWidth={1.9} />
              </button>
            </div>
          )}
        </div>
      )}

      {mediaModalOpen && (
        <SpaceMediaModal
          title={activitySpace.name}
          tone={activitySpace.tone}
          initialThumbnailUrl={activitySpace.thumbnailUrl}
          initialCoverUrl={activitySpace.coverUrl}
          scopeId={parentSpace.id}
          onSave={async (patch) => {
            await onUpdateSpaceMedia?.(patch);
          }}
          onClose={() => setMediaModalOpen(false)}
        />
      )}

      {membersOpen && (
        <div className="modal-backdrop" onClick={() => setMembersOpen(false)} role="presentation">
          <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-head">
              <h3>{activitySpace.name} — Members</h3>
              <button type="button" className="icon-btn" onClick={() => setMembersOpen(false)} aria-label="Close">
                <X size={17} strokeWidth={1.8} />
              </button>
            </div>
            <div className="modal-form">
              <p className="muted tiny" style={{ marginTop: 0 }}>
                Everyone in {parentSpace.name} can access this Activity Space.
                Removing a record below only clears their subscription/capability
                entry here — it does not remove them from {parentSpace.name}.
              </p>
              {membersBusy && asmRows.length === 0 ? (
                <p className="muted tiny"><Loader2 size={12} className="spin" /> Loading…</p>
              ) : (
                parentSpace.memberIds.map((uid) => {
                  const p = profiles.find((pr) => pr.id === uid);
                  const row = asmRows.find((r) => r.user_id === uid);
                  const isSelf = uid === currentUserId;
                  return (
                    <div className="member-line" key={uid}>
                      <Avatar
                        initials={p?.initials ?? '??'}
                        tone={p?.tone ?? 'slate'}
                        avatarUrl={p?.avatarUrl}
                        size="sm"
                      />
                      <div>
                        <b>{p?.name ?? 'Member'}{isSelf ? ' (You)' : ''}</b>
                        <small>
                          {row?.subscribed ? 'Subscribed' : 'Not subscribed'}
                        </small>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
