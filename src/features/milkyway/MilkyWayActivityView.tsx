import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Flag,
  Paperclip,
  Pencil,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { MilkyWayActivity, MilkyWayComment, MilkyWayMediaItem } from '../../types/milkyWay';
import { MemberTone } from '../../types/domain';
import { Avatar } from '../../components/Avatar';
import { formatIsoTimestamp, formatSmartTimestamp } from '../../utils/time';
import { openExternal } from '../../utils/external';
import {
  addMilkyWayComment,
  deleteMilkyWayComment,
  deleteMilkyWayMedia,
  fetchMilkyWayActivity,
  fetchMilkyWayComments,
  fetchMilkyWayMedia,
  milkyWayMediaUrl,
  reportMilkyWayContent,
  toggleMilkyWayCatchup,
  toggleMilkyWayHeart,
  toggleMilkyWaySaved,
  updateMilkyWayComment,
} from '../../services/repositories/milkyWayRepository';
import { getSupabaseClient } from '../../services/supabase/client';

interface MilkyWayActivityViewProps {
  activityId: string;
  currentUserId: string;
  isSupabase: boolean;
  onBack: () => void;
  onEdit: (activity: MilkyWayActivity) => void;
  onDelete: (activityId: string) => void;
  onToast: (msg: string) => void;
}

export const MilkyWayActivityView: React.FC<MilkyWayActivityViewProps> = ({
  activityId,
  currentUserId,
  isSupabase,
  onBack,
  onEdit,
  onDelete,
  onToast,
}) => {
  const [activity, setActivity] = useState<MilkyWayActivity | null>(null);
  const [media, setMedia] = useState<MilkyWayMediaItem[]>([]);
  const [comments, setComments] = useState<MilkyWayComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [menuId, setMenuId] = useState<string | null>(null);
  const [showReport, setShowReport] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (!isSupabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [act, md, cm] = await Promise.all([
        fetchMilkyWayActivity(activityId),
        fetchMilkyWayMedia(activityId),
        fetchMilkyWayComments(activityId),
      ]);
      setActivity(act);
      setMedia(md);
      setComments(cm);
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Could not load activity');
    } finally {
      setLoading(false);
    }
  }, [isSupabase, activityId, onToast]);

  useEffect(() => {
    void load();
  }, [load]);

  // Realtime: refetch comments when mw_comments changes for this activity
  useEffect(() => {
    if (!isSupabase) return;
    const client = getSupabaseClient();
    if (!client) return;
    const channel = client
      .channel(`mw-comments-${activityId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'mw_comments',
          filter: `activity_id=eq.${activityId}`,
        },
        () => void fetchMilkyWayComments(activityId).then(setComments).catch(() => {})
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [isSupabase, activityId]);

  const patchActivity = (patch: Partial<MilkyWayActivity>) =>
    setActivity((prev) => (prev ? { ...prev, ...patch } : prev));

  const handleHeart = async () => {
    if (!activity || activity.isMine) return;
    const next = !activity.viewerHearted;
    patchActivity({
      viewerHearted: next,
      heartsCount:
        activity.heartsCount == null ? null : Math.max(0, activity.heartsCount + (next ? 1 : -1)),
    });
    try {
      await toggleMilkyWayHeart(currentUserId, activity.id, activity.viewerHearted);
    } catch {
      patchActivity({ viewerHearted: !next });
      onToast('Could not update heart');
    }
  };

  const handleCatchup = async () => {
    if (!activity || activity.isMine) return;
    const next = !activity.viewerCatching;
    patchActivity({
      viewerCatching: next,
      catchupsCount:
        activity.catchupsCount == null
          ? null
          : Math.max(0, activity.catchupsCount + (next ? 1 : -1)),
    });
    try {
      await toggleMilkyWayCatchup(currentUserId, activity.id, activity.viewerCatching);
    } catch {
      patchActivity({ viewerCatching: !next });
      onToast('Could not update Catch-up');
    }
  };

  const handleSave = async () => {
    if (!activity) return;
    const next = !activity.viewerSaved;
    patchActivity({ viewerSaved: next });
    try {
      await toggleMilkyWaySaved(currentUserId, activity.id, activity.viewerSaved);
      onToast(next ? 'Saved' : 'Removed from Saved');
    } catch {
      patchActivity({ viewerSaved: !next });
      onToast('Could not update Saved');
    }
  };

  const handleSend = async () => {
    const body = draft.trim();
    if (!body || !activity || sending) return;
    setSending(true);
    try {
      await addMilkyWayComment(currentUserId, activity.id, body);
      setDraft('');
      const cm = await fetchMilkyWayComments(activity.id);
      setComments(cm);
      setActivity((prev) =>
        prev ? { ...prev, commentsCount: cm.length } : prev
      );
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Could not post comment');
    } finally {
      setSending(false);
    }
  };

  const handleEditComment = async (id: string) => {
    const body = editText.trim();
    if (!body) return;
    try {
      await updateMilkyWayComment(id, body);
      setComments((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, body, editedAtIso: new Date().toISOString() } : c
        )
      );
      setEditingId(null);
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Could not edit comment');
    }
  };

  const handleDeleteComment = async (id: string) => {
    try {
      await deleteMilkyWayComment(id);
      setComments((prev) => prev.filter((c) => c.id !== id));
      setActivity((prev) =>
        prev ? { ...prev, commentsCount: Math.max(0, prev.commentsCount - 1) } : prev
      );
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Could not delete comment');
    }
  };

  const handleDeleteMedia = async (item: MilkyWayMediaItem) => {
    try {
      await deleteMilkyWayMedia(item.id, item.storagePath);
      setMedia((prev) => prev.filter((m) => m.id !== item.id));
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Could not remove media');
    }
  };

  const handleReport = async () => {
    if (!reportReason.trim() || !activity) return;
    try {
      await reportMilkyWayContent({ activityId: activity.id, reason: reportReason });
      setShowReport(false);
      setReportReason('');
      onToast('Report submitted');
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Could not submit report');
    }
  };

  if (loading) {
    return (
      <section className="page">
        <div className="milkyway-loading">Loading activity…</div>
      </section>
    );
  }

  if (!activity) {
    return (
      <section className="page">
        <button type="button" className="secondary-btn small" onClick={onBack}>
          <ArrowLeft size={14} strokeWidth={2} /> Back
        </button>
        <div className="empty-state"><p>This activity is no longer available.</p></div>
      </section>
    );
  }

  const coverUrl = milkyWayMediaUrl(activity.coverStoragePath);
  const gallery = media.filter((m) => m.kind === 'image');
  const files = media.filter((m) => m.kind !== 'image');

  return (
    <section className="page mw-detail-page">
      <div className="mw-detail-head">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
          <ArrowLeft size={17} strokeWidth={1.8} />
        </button>
        <span className="muted tiny">Milky Way</span>
        <div className="mw-detail-actions">
          <button
            type="button"
            className={`mw-action ${activity.viewerSaved ? 'active' : ''}`}
            onClick={() => void handleSave()}
            aria-label="Save"
            title="Save"
          >
            <Bookmark size={16} strokeWidth={1.8} fill={activity.viewerSaved ? 'currentColor' : 'none'} />
          </button>
          {!activity.isMine && (
            <button
              type="button"
              className={`mw-action ${activity.viewerHearted ? 'active' : ''}`}
              onClick={() => void handleHeart()}
              aria-label="Heart"
              title="Heart"
            >
              <Heart size={16} strokeWidth={1.8} fill={activity.viewerHearted ? 'currentColor' : 'none'} />
              {activity.heartsCount != null && activity.heartsCount > 0 && (
                <span>{activity.heartsCount}</span>
              )}
            </button>
          )}
          {!activity.isMine && (
            <button
              type="button"
              className={`mw-action ${activity.viewerCatching ? 'active' : ''}`}
              onClick={() => void handleCatchup()}
              aria-label="Catch up"
              title="Catch up"
            >
              <Bookmark size={16} strokeWidth={1.8} fill={activity.viewerCatching ? 'currentColor' : 'none'} />
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={() => setShowReport(true)}
            aria-label="Report"
            title="Report"
          >
            <Flag size={15} strokeWidth={1.8} />
          </button>
        </div>
      </div>

      <article className="mw-detail-card">
        {coverUrl && <img className="mw-detail-cover" src={coverUrl} alt="" />}
        {gallery.length > 0 && (
          <div className="mw-gallery">
            {gallery.map((m) => {
              const url = milkyWayMediaUrl(m.storagePath);
              return url ? (
                <div key={m.id} className="mw-gallery-item">
                  <img src={url} alt={m.name || 'attachment'} loading="lazy" />
                  {activity.isMine && (
                    <button
                      type="button"
                      className="mw-gallery-remove"
                      onClick={() => void handleDeleteMedia(m)}
                      aria-label="Remove image"
                    >
                      <X size={13} strokeWidth={2} />
                    </button>
                  )}
                </div>
              ) : null;
            })}
          </div>
        )}
        {files.length > 0 && (
          <div className="mw-files">
            {files.map((m) => {
              const url = milkyWayMediaUrl(m.storagePath);
              if (!url) return null;
              const ext = (m.name.split('.').pop() ?? '').toLowerCase();
              const isAudio = ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'].includes(ext);
              const isVideo = ['mp4', 'webm', 'mov', 'mkv'].includes(ext);
              return (
                <div key={m.id} className="mw-file-item">
                  {isAudio ? (
                    <audio controls src={url} className="mw-audio" />
                  ) : isVideo ? (
                    <video controls src={url} className="mw-video" />
                  ) : (
                    <a
                      href={url}
                      className="mw-file-link"
                      onClick={(e) => {
                        e.preventDefault();
                        void openExternal(url);
                      }}
                    >
                      <Paperclip size={14} strokeWidth={1.8} />
                      <span>{m.name || 'Attachment'}</span>
                    </a>
                  )}
                  {activity.isMine && (
                    <button
                      type="button"
                      className="icon-btn small-icon"
                      onClick={() => void handleDeleteMedia(m)}
                      aria-label="Remove attachment"
                    >
                      <X size={13} strokeWidth={2} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <h1>{activity.title}</h1>
        {activity.description && <p className="mw-detail-desc">{activity.description}</p>}
        <div className="mw-card-meta">
          <span>{formatSmartTimestamp(activity.createdAtIso)}</span>
          {activity.isMine && <span className="mw-mine-tag">Yours</span>}
          {activity.editedAtIso && <span className="muted tiny">· edited</span>}
        </div>
        {activity.isMine && (
          <div className="mw-owner-actions">
            <button type="button" className="secondary-btn small" onClick={() => onEdit(activity)}>
              <Pencil size={13} strokeWidth={1.8} /> Edit
            </button>
            <button
              type="button"
              className="secondary-btn small danger"
              onClick={() => onDelete(activity.id)}
            >
              <Trash2 size={13} strokeWidth={1.8} /> Delete
            </button>
          </div>
        )}
      </article>

      <div className="mw-discussion">
        <h3>
          <MessageCircle size={15} strokeWidth={1.8} /> Discussion ({comments.length})
        </h3>
        <div className="mw-comment-list" ref={listRef}>
          {comments.length === 0 && (
            <p className="muted tiny">No comments yet — start the conversation.</p>
          )}
          {comments.map((c) => {
            const isMine = c.authorId === currentUserId;
            const isEditing = editingId === c.id;
            return (
              <div className="mw-comment" key={c.id}>
                <Avatar
                  initials={c.authorInitials}
                  tone={(c.authorTone as MemberTone) ?? 'slate'}
                  avatarUrl={c.authorAvatarUrl}
                  size="sm"
                />
                <div className="mw-comment-body">
                  <div className="message-meta">
                    {c.authorName}
                    {c.authorHandle ? ` · ${c.authorHandle}` : ''} · {formatIsoTimestamp(c.createdAtIso)}
                    {c.editedAtIso && <span className="edited-indicator"> · edited</span>}
                  </div>
                  {isEditing ? (
                    <div className="bubble-edit">
                      <input
                        className="bubble-edit-input"
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleEditComment(c.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                      />
                      <div className="bubble-edit-actions">
                        <button type="button" className="ghost-action-btn" onClick={() => setEditingId(null)}>
                          <X size={12} strokeWidth={2} /> Cancel
                        </button>
                        <button type="button" className="ghost-action-btn" onClick={() => void handleEditComment(c.id)}>
                          <Send size={12} strokeWidth={2} /> Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="bubble">{c.body}</div>
                  )}
                </div>
                {isMine && !isEditing && (
                  <div className="msg-actions">
                    <button
                      type="button"
                      className="icon-btn small-icon msg-action-btn"
                      onClick={() => setMenuId(menuId === c.id ? null : c.id)}
                      aria-label="Comment options"
                    >
                      <MoreHorizontal size={14} strokeWidth={1.8} />
                    </button>
                    {menuId === c.id && (
                      <div className="msg-action-menu">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(c.id);
                            setEditText(c.body);
                            setMenuId(null);
                          }}
                        >
                          <Pencil size={13} strokeWidth={1.75} /> Edit
                        </button>
                        <button
                          type="button"
                          className="danger"
                          onClick={() => {
                            void handleDeleteComment(c.id);
                            setMenuId(null);
                          }}
                        >
                          <Trash2 size={13} strokeWidth={1.75} /> Delete
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <form
          className="reply-box"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Write a comment…"
            aria-label="Comment"
          />
          <button type="submit" className="primary-btn small" disabled={sending || !draft.trim()}>
            <Send size={13} strokeWidth={2} />
          </button>
        </form>
      </div>

      {showReport && (
        <div className="modal-backdrop" onClick={() => setShowReport(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3>Report activity</h3>
            <textarea
              className="modal-input"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Why are you reporting this?"
              rows={3}
            />
            <div className="modal-actions">
              <button type="button" className="secondary-btn small" onClick={() => setShowReport(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="primary-btn small"
                disabled={!reportReason.trim()}
                onClick={() => void handleReport()}
              >
                Submit report
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
