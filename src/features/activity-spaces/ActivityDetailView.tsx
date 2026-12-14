import React, { useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronLeft,
  FileText,
  Heart,
  ImagePlus,
  Inbox,
  Link as LinkIcon,
  Loader2,
  MessageCircle,
  Paperclip,
  Pencil,
  Send,
  Share2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ActivityCard,
  ActivitySpace,
  MemberActivityStatus,
  ParentSpace,
  Profile,
} from '../../types/domain';
import { Avatar } from '../../components/Avatar';
import { SpaceThumbnail } from '../../components/SpaceThumbnail';
import { ImageLightbox } from '../../components/ImageLightbox';
import { AttachmentItem } from '../../types/domain';

interface ActivityDetailViewProps {
  activity: ActivityCard;
  parentSpace: ParentSpace;
  activitySpace: ActivitySpace;
  profiles: Profile[];
  currentUserId: string;
  isSaved: boolean;
  personalStatus?: MemberActivityStatus;
  onBack: () => void;
  onOpenActivitySpace: (activitySpaceId: string) => void;
  onToggleSave: () => void;
  onToggleReaction: () => void;
  onAddComment: (text: string) => void;
  onFollowActivity: () => void;
  onCompleteRecord: (recordId: string) => void;
  onReopenRecord: (recordId: string) => void;
  onShareLink: () => void;
  onOpenResource: (label: string, url?: string) => void;
  canEditMedia?: boolean;
  canContribute?: boolean;
  isSpaceAdmin?: boolean;
  onUpdateCover?: (file: File | null) => void | Promise<void>;
  onAddAttachments?: (files: File[]) => void | Promise<void>;
  onDeleteAttachment?: (attachment: AttachmentItem) => void;
  canEditDetails?: boolean;
  canDelete?: boolean;
  onSaveDetails?: (title: string, description: string) => void | Promise<void>;
  onDeleteActivity?: () => void;
}

export const ActivityDetailView: React.FC<ActivityDetailViewProps> = ({
  activity,
  parentSpace,
  activitySpace,
  profiles,
  currentUserId,
  isSaved,
  personalStatus,
  onBack,
  onOpenActivitySpace,
  onToggleSave,
  onToggleReaction,
  onAddComment,
  onFollowActivity,
  onCompleteRecord,
  onReopenRecord,
  onShareLink,
  onOpenResource,
  canEditMedia = false,
  canContribute = false,
  isSpaceAdmin = false,
  onUpdateCover,
  onAddAttachments,
  onDeleteAttachment,
  canEditDetails = false,
  canDelete = false,
  onSaveDetails,
  onDeleteActivity,
}) => {
  const [replyText, setReplyText] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState(activity.title);
  const [editDesc, setEditDesc] = useState(activity.description);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savingDetails, setSavingDetails] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [attaching, setAttaching] = useState(false);
  const coverInputRef = React.useRef<HTMLInputElement | null>(null);
  const attachInputRef = React.useRef<HTMLInputElement | null>(null);
  const liked = activity.reactionUserIds.includes(currentUserId);

  const galleryImages = activity.attachments.filter(
    (a) => a.kind === 'image' && a.url
  );
  const fileAttachments = activity.attachments.filter(
    (a) => a.kind !== 'image' || !a.url
  );

  const handleSubmitReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    onAddComment(replyText.trim());
    setReplyText('');
  };

  const getProfile = (id: string, name: string): Profile =>
    profiles.find((p) => p.id === id) ?? {
      id,
      name,
      handle: `@${name.toLowerCase()}`,
      initials: name.slice(0, 2).toUpperCase(),
      tone: 'slate',
    };

  return (
    <section className="page detail-page">
      <div className="detail-toolbar">
        <button
          type="button"
          className="back-btn"
          onClick={onBack}
          aria-label="Go back"
          title="Back"
        >
          <ChevronLeft size={18} strokeWidth={1.85} />
        </button>
        <span>{activitySpace.name}</span>
        <div className="spacer" />
        {canEditDetails && onSaveDetails && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              setEditTitle(activity.title);
              setEditDesc(activity.description);
              setEditOpen(true);
            }}
            aria-label="Edit activity"
            title="Edit activity"
          >
            <Pencil size={17} strokeWidth={1.8} />
          </button>
        )}
        {canDelete && onDeleteActivity && (
          <button
            type="button"
            className={`icon-btn ${confirmDelete ? 'is-active' : ''}`}
            onClick={() => setConfirmDelete((v) => !v)}
            aria-label="Delete activity"
            title="Delete activity"
          >
            <Trash2 size={17} strokeWidth={1.8} />
          </button>
        )}
        <button
          type="button"
          className={`icon-btn ${isSaved ? 'is-active' : ''}`}
          onClick={onToggleSave}
          aria-label={isSaved ? 'Remove from My Shelf' : 'Save to My Shelf'}
          title={isSaved ? 'Saved to Shelf' : 'Save to Shelf'}
        >
          <Bookmark
            size={17}
            strokeWidth={1.85}
            fill={isSaved ? 'currentColor' : 'none'}
          />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onShareLink}
          aria-label="Share activity"
          title="Share"
        >
          <Share2 size={17} strokeWidth={1.8} />
        </button>
      </div>

      {confirmDelete && onDeleteActivity && (
        <div className="delete-confirm" style={{ margin: '0 0 16px' }}>
          <p className="muted" style={{ lineHeight: 1.55 }}>
            Delete <strong>{activity.title}</strong>? This removes the activity,
            its attachments and its discussion. This cannot be undone.
          </p>
          <div className="delete-confirm-actions">
            <button
              type="button"
              className="secondary-btn small"
              onClick={() => setConfirmDelete(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="danger-btn small"
              onClick={() => {
                setConfirmDelete(false);
                onDeleteActivity();
              }}
            >
              <Trash2 size={13} strokeWidth={1.8} /> Delete activity
            </button>
          </div>
        </div>
      )}

      <div className="detail-content">
        <div className="detail-main">
          <div className="detail-author">
            <SpaceThumbnail
              name={activitySpace.name}
              imageUrl={activitySpace.thumbnailUrl}
              tone={activitySpace.tone}
              size="lg"
            />
            <div>
              <h1>{activity.title}</h1>
              <p>
                {activity.authorName} · {activity.timestamp}
              </p>
            </div>
          </div>

          <p className="detail-description">{activity.description}</p>

          {activity.imageUrl ? (
            <div className="detail-cover">
              <img src={activity.imageUrl} alt={`${activity.title} cover`} />
              {canEditMedia && onUpdateCover && (
                <button
                  type="button"
                  className="detail-cover-edit secondary-btn small"
                  onClick={() => coverInputRef.current?.click()}
                >
                  <ImagePlus size={13} strokeWidth={1.8} />
                  <span>Change cover</span>
                </button>
              )}
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) await onUpdateCover?.(file);
                }}
              />
            </div>
          ) : activity.imagePreset ? (
            <div className={`detail-image ${activity.imagePreset}`} />
          ) : null}
          {!activity.imageUrl && canEditMedia && onUpdateCover && activity.kind === 'activity' && (
            <button
              type="button"
              className="secondary-btn small detail-cover-add"
              onClick={() => coverInputRef.current?.click()}
              style={{ marginBottom: 20 }}
            >
              <ImagePlus size={13} strokeWidth={1.8} />
              <span>Add cover image</span>
            </button>
          )}
          {!activity.imageUrl && canEditMedia && onUpdateCover && activity.kind === 'activity' && (
            <input
              ref={coverInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) await onUpdateCover?.(file);
              }}
            />
          )}

          {galleryImages.length > 0 && (
            <div className="detail-gallery">
              <h3>Photos</h3>
              <div className="detail-gallery-grid">
                {galleryImages.map((img, i) => (
                  <button
                    type="button"
                    className="gallery-thumb"
                    key={img.id}
                    onClick={() => setLightboxIndex(i)}
                    aria-label={`View ${img.name}`}
                  >
                    <img src={img.url} alt={img.name} loading="lazy" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {(activity.attachments.length > 0 || activity.links.length > 0 || (canContribute && onAddAttachments)) && (
            <div className="detail-attachments">
              <div className="detail-attachments-head">
                <h3>Resources</h3>
                {canContribute && onAddAttachments && (
                  <button
                    type="button"
                    className="secondary-btn small"
                    disabled={attaching}
                    onClick={() => attachInputRef.current?.click()}
                  >
                    {attaching
                      ? <Loader2 size={12} strokeWidth={2} className="spin" />
                      : <Paperclip size={12} strokeWidth={1.8} />}
                    <span>{attaching ? 'Uploading…' : 'Add files'}</span>
                  </button>
                )}
              </div>
              {fileAttachments.map((att) => {
                const canDeleteAtt =
                  onDeleteAttachment &&
                  (att.uploaderId === currentUserId || isSpaceAdmin);
                return (
                  <div className="attachment-row-wrap" key={att.id}>
                    <button
                      type="button"
                      className="attachment-row"
                      onClick={() => onOpenResource(att.name, att.url)}
                    >
                      <div className="file-icon">
                        {att.kind === 'image' ? (
                          <ImagePlus size={15} strokeWidth={1.75} />
                        ) : (
                          <FileText size={15} strokeWidth={1.75} />
                        )}
                      </div>
                      <span>
                        <b>{att.name}</b>
                        <small>
                          {[att.mimeType, att.sizeLabel].filter(Boolean).join(' · ') || att.kind}
                        </small>
                      </span>
                      <ArrowUpRight size={15} strokeWidth={1.75} />
                    </button>
                    {canDeleteAtt && (
                      <button
                        type="button"
                        className="icon-btn small-icon attachment-delete"
                        onClick={() => onDeleteAttachment?.(att)}
                        aria-label={`Delete ${att.name}`}
                        title="Delete attachment"
                      >
                        <Trash2 size={13} strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                );
              })}
              {activity.links.map((lnk) => (
                <button
                  type="button"
                  className="attachment-row"
                  key={lnk.id}
                  onClick={() => onOpenResource(lnk.name, lnk.url)}
                >
                  <div className="file-icon">
                    <LinkIcon size={15} strokeWidth={1.75} />
                  </div>
                  <span>
                    <b>{lnk.name}</b>
                    {lnk.url && <small>{lnk.url}</small>}
                  </span>
                  <ArrowUpRight size={15} strokeWidth={1.75} />
                </button>
              ))}
            </div>
          )}

          <div className="reactions">
            <button
              type="button"
              className={`reaction-pill ${liked ? 'active-reaction' : ''}`}
              onClick={onToggleReaction}
              aria-label="React"
            >
              <Heart
                size={15}
                strokeWidth={1.85}
                fill={liked ? 'currentColor' : 'none'}
              />
              <span>{activity.reactionUserIds.length}</span>
            </button>
            <span className="reaction-stat">
              <MessageCircle size={15} strokeWidth={1.75} />
              <span>{activity.comments.length}</span>
            </span>
          </div>

          <div className="discussion">
            <h3>
              Discussion <span>({activity.comments.length})</span>
            </h3>
            <div className="comment-list detail-discussion-scroll">
              {activity.comments.length === 0 ? (
                <p className="muted tiny">No replies yet.</p>
              ) : (
                activity.comments.map((cm) => {
                  const p = getProfile(cm.authorId, cm.authorName);
                  return (
                    <div className="comment msg-enter" key={cm.id}>
                      <Avatar initials={p.initials} tone={p.tone} avatarUrl={p.avatarUrl} size="sm" />
                      <div>
                        <div className="message-meta">
                          {cm.authorId === currentUserId ? 'You' : cm.authorName} ·{' '}
                          {cm.timestamp}
                        </div>
                        <p>{cm.text}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <form className="reply-box" onSubmit={handleSubmitReply}>
              <input
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write a reply…"
              />
              <button
                type="submit"
                className="send-btn"
                disabled={!replyText.trim()}
                aria-label="Send reply"
              >
                <Send size={15} strokeWidth={1.9} />
              </button>
            </form>
          </div>
        </div>

        <aside className="detail-side">
          <div className="side-panel">
            <span className="eyebrow">PERSONAL STATUS</span>
            {personalStatus ? (
              <>
                <div className="detail-personal-state">
                  {personalStatus.status === 'done' ? (
                    <span className="status-chip done">
                      <CheckCircle2 size={13} strokeWidth={2} /> Done
                    </span>
                  ) : (
                    <span className="status-chip pending">
                      <Inbox size={13} strokeWidth={2} /> Catch-up
                    </span>
                  )}
                </div>
                {personalStatus.status === 'pending' ? (
                  <button
                    type="button"
                    className="primary-btn full"
                    onClick={() => onCompleteRecord(personalStatus.id)}
                  >
                    <Check size={15} strokeWidth={2} />
                    <span>Mark Done</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="secondary-btn full"
                    onClick={() => onReopenRecord(personalStatus.id)}
                  >
                    <span>Move back to Catch-up</span>
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                className="primary-btn full"
                style={{ marginTop: 10 }}
                onClick={onFollowActivity}
              >
                <BookOpen size={15} strokeWidth={1.85} />
                <span>Catch up</span>
              </button>
            )}
          </div>

          <div className="side-panel">
            <span className="eyebrow">SPACE</span>
            <h3>{activitySpace.name}</h3>
            <p>{parentSpace.name}</p>
            <button
              type="button"
              className="secondary-btn full"
              onClick={() => onOpenActivitySpace(activitySpace.id)}
            >
              <span>Open</span>
              <ArrowUpRight size={14} strokeWidth={1.85} />
            </button>
            <div className="info-line">
              <Users size={14} strokeWidth={1.75} />
              <span>{parentSpace.memberIds.length} members</span>
            </div>
          </div>
        </aside>
      </div>

      {canContribute && onAddAttachments && (
        <input
          ref={attachInputRef}
          type="file"
          multiple
          hidden
          onChange={async (e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (files.length === 0) return;
            setAttaching(true);
            try {
              await onAddAttachments(files);
            } finally {
              setAttaching(false);
            }
          }}
        />
      )}

      {editOpen && onSaveDetails && (
        <div className="modal-backdrop" onClick={() => setEditOpen(false)} role="presentation">
          <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-head">
              <h3>Edit Activity</h3>
              <button type="button" className="icon-btn" onClick={() => setEditOpen(false)} aria-label="Close"><X size={17} strokeWidth={1.8} /></button>
            </div>
            <form
              className="modal-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!editTitle.trim() || savingDetails) return;
                setSavingDetails(true);
                try {
                  await onSaveDetails(editTitle.trim(), editDesc.trim());
                  setEditOpen(false);
                } finally {
                  setSavingDetails(false);
                }
              }}
            >
              <label className="modal-label">Title
                <input className="modal-input" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} required />
              </label>
              <label className="modal-label">Description
                <textarea className="modal-input" value={editDesc} onChange={(e) => setEditDesc(e.target.value)} rows={4} />
              </label>
              <div className="modal-actions">
                <button type="button" className="secondary-btn" onClick={() => setEditOpen(false)}>Cancel</button>
                <button type="submit" className="primary-btn" disabled={!editTitle.trim() || savingDetails}>
                  {savingDetails ? <Loader2 size={13} className="spin" /> : null}
                  <span>Save</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {lightboxIndex !== null && galleryImages[lightboxIndex] && (
        <ImageLightbox
          images={galleryImages.map((g) => ({ id: g.id, url: g.url as string, name: g.name }))}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onNavigate={setLightboxIndex}
        />
      )}
    </section>
  );
};
