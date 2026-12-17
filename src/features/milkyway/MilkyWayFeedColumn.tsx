import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  File,
  FileText,
  Film,
  EyeOff,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Music,
  Bookmark,
} from 'lucide-react';
import { MilkyWayFeedItem, MilkyWayMediaRef } from '../../types/milkyWay';
import { formatSmartTimestamp } from '../../utils/time';
import { openExternal } from '../../utils/external';
import {
  fetchMilkyWayFeed,
  MilkyWayFeedCursor,
  milkyWayMediaUrl,
  toggleMilkyWayCatchup,
  toggleMilkyWayHeart,
  hideMilkyWayActivity,
} from '../../services/repositories/milkyWayRepository';

// Module-level store survives route unmounts → position restore.
const columnStore: Array<{
  items: MilkyWayFeedItem[];
  cursor: MilkyWayFeedCursor | null;
  done: boolean;
  scrollTop: number;
  seen: Set<string>;
}> = [
  { items: [], cursor: null, done: false, scrollTop: 0, seen: new Set() },
  { items: [], cursor: null, done: false, scrollTop: 0, seen: new Set() },
];

interface Props {
  column: 0 | 1;
  currentUserId: string;
  isSupabase: boolean;
  onOpenActivity: (id: string) => void;
  onToast: (msg: string) => void;
}

function attIcon(m: MilkyWayMediaRef) {
  if (m.kind === 'image') return <ImageIcon size={14} strokeWidth={1.8} />;
  const ext = (m.name.split('.').pop() ?? '').toLowerCase();
  if (['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v'].includes(ext))
    return <Film size={14} strokeWidth={1.8} />;
  if (['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'].includes(ext))
    return <Music size={14} strokeWidth={1.8} />;
  if (['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv'].includes(ext))
    return <FileText size={14} strokeWidth={1.8} />;
  return <File size={14} strokeWidth={1.8} />;
}

function AttachmentRow({ m, onOpen }: { m: MilkyWayMediaRef; onOpen: () => void }) {
  return (
    <button
      type="button"
      className="mw-att-row"
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      title={m.name || 'Attachment'}
    >
      <span className="mw-att-icon">{attIcon(m)}</span>
      <span className="mw-att-name">{m.name || 'Attachment'}</span>
    </button>
  );
}

export const MilkyWayFeedColumn: React.FC<Props> = ({
  column,
  currentUserId,
  isSupabase,
  onOpenActivity,
  onToast,
}) => {
  const store = columnStore[column];
  const [items, setItems] = useState<MilkyWayFeedItem[]>(store.items);
  const [loading, setLoading] = useState(store.items.length === 0);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<MilkyWayFeedCursor | null>(store.cursor);
  const doneRef = useRef(store.done);
  const seenRef = useRef<Set<string>>(store.seen);
  const restoreTopRef = useRef(store.scrollTop);
  const otherSeen = columnStore[1 - column].seen;

  const persist = useCallback(
    (next: MilkyWayFeedItem[], cur: MilkyWayFeedCursor | null, dn: boolean) => {
      store.items = next;
      store.cursor = cur;
      store.done = dn;
    },
    [store]
  );

  const startedRef = useRef(false);

  const loadFirst = useCallback(async () => {
    if (startedRef.current) return;
    startedRef.current = true;
    if (!isSupabase) {
      setLoading(false);
      return;
    }
    if (store.items.length > 0) {
      setItems(store.items);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const page = await fetchMilkyWayFeed(null, 10, column);
      const fresh = page.filter((p) => !seenRef.current.has(p.id) && !otherSeen.has(p.id));
      fresh.forEach((p) => seenRef.current.add(p.id));
      setItems(fresh);
      const last = fresh[fresh.length - 1] ?? page[page.length - 1];
      cursorRef.current = last ? { score: last.feedScore, id: last.id } : null;
      // Done only when the RPC itself ran out — deduped pages must keep paging.
      doneRef.current = page.length < 10;
      persist(fresh, cursorRef.current, doneRef.current);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load feed');
    } finally {
      setLoading(false);
    }
  }, [isSupabase, column, store, persist, otherSeen]);

  useEffect(() => {
    void loadFirst();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadFirst]);

  // Restore scroll position after items render; otherwise center on
  // the middle copy of the infinite loop.
  const didCenterRef = useRef(false);
  useEffect(() => {
    const el = listRef.current;
    if (!el || didCenterRef.current) return;
    if (restoreTopRef.current > 0) {
      el.scrollTop = restoreTopRef.current;
      restoreTopRef.current = 0;
      didCenterRef.current = true;
    } else if (items.length > 0) {
      el.scrollTop = el.scrollHeight / 3;
      didCenterRef.current = true;
    }
  }, [items]);

  // Persist scroll on unmount
  useEffect(() => {
    return () => {
      store.scrollTop = listRef.current?.scrollTop ?? 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Infinite loop: items rendered 3x; recenter into the middle copy.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    let t = 0;
    const onScroll = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        const third = el.scrollHeight / 3;
        if (third <= 0) return;
        const set = Math.floor(el.scrollTop / third);
        if (set === 0) el.scrollTop += third;
        else if (set >= 2) el.scrollTop -= third;
      }, 120);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      window.clearTimeout(t);
    };
  }, [items.length]);

  const loadMore = useCallback(async () => {
    if (!isSupabase || doneRef.current || loadingMore || !cursorRef.current) return;
    setLoadingMore(true);
    try {
      const page = await fetchMilkyWayFeed(cursorRef.current, 10, column);
      const fresh = page.filter((p) => !seenRef.current.has(p.id) && !otherSeen.has(p.id));
      fresh.forEach((p) => seenRef.current.add(p.id));
      const last = page[page.length - 1];
      cursorRef.current = last ? { score: last.feedScore, id: last.id } : null;
      doneRef.current = page.length < 10;
      setItems((prev) => {
        const next = [...prev, ...fresh];
        persist(next, cursorRef.current, doneRef.current);
        return next;
      });
    } catch {
      // retry on next intersection
    } finally {
      setLoadingMore(false);
    }
  }, [isSupabase, loadingMore, column, persist, otherSeen]);

  useEffect(() => {
    const root = listRef.current;
    if (!root) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void loadMore();
      },
      { root, threshold: 0.1 }
    );
    root.querySelectorAll('.mw-sentinel').forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [loadMore, items.length]);

  const scrollByCard = useCallback(
    (dir: 1 | -1) => {
      const el = listRef.current;
      const n = items.length;
      if (!el || n === 0) return;
      const third = el.scrollHeight / 3;
      if (third <= 0) return;
      const cards = Array.from(el.querySelectorAll<HTMLElement>('[data-mw-id]'));
      const copyIdx = Math.min(2, Math.max(0, Math.floor(el.scrollTop / third)));
      const copy = cards.slice(copyIdx * n, copyIdx * n + n);
      const base = el.offsetTop;
      let cur = 0;
      copy.forEach((c, i) => {
        if (c.offsetTop - base <= el.scrollTop + 4) cur = i;
      });
      const target = (cur + dir + n) % n;
      const wrapped = (dir === 1 && cur === n - 1) || (dir === -1 && cur === 0);
      // On wrap, aim at the same card in the neighbouring copy — one
      // card-height away, so it slides smoothly; recentering then snaps
      // the viewport back into the middle copy invisibly.
      const elemCopy = wrapped ? (copyIdx + dir + 3) % 3 : copyIdx;
      const targetEl = cards[elemCopy * n + target] ?? copy[target];
      if (!targetEl) return;
      const top = targetEl.offsetTop - el.offsetTop;
      el.scrollTo({ top, behavior: 'smooth' });
    },
    [items.length]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollByCard(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollByCard(-1);
      }
    },
    [scrollByCard]
  );

  const handleHeart = async (item: MilkyWayFeedItem) => {
    if (item.isMine) return;
    const next = !item.viewerHearted;
    setItems((prev) =>
      prev.map((i) =>
        i.id === item.id
          ? {
              ...i,
              viewerHearted: next,
              heartsCount:
                i.heartsCount == null ? null : Math.max(0, i.heartsCount + (next ? 1 : -1)),
            }
          : i
      )
    );
    try {
      await toggleMilkyWayHeart(currentUserId, item.id, item.viewerHearted);
    } catch {
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, viewerHearted: !next } : i)));
      onToast('Could not update heart');
    }
  };

  const handleCatchup = async (item: MilkyWayFeedItem) => {
    if (item.isMine) return;
    const next = !item.viewerCatching;
    setItems((prev) =>
      prev.map((i) =>
        i.id === item.id
          ? {
              ...i,
              viewerCatching: next,
              catchupsCount:
                i.catchupsCount == null
                  ? null
                  : Math.max(0, i.catchupsCount + (next ? 1 : -1)),
            }
          : i
      )
    );
    try {
      await toggleMilkyWayCatchup(currentUserId, item.id, item.viewerCatching);
    } catch {
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, viewerCatching: !next } : i)));
      onToast('Could not update Catch-up');
    }
  };

  const handleHide = async (item: MilkyWayFeedItem) => {
    setItems((prev) => {
      const next = prev.filter((i) => i.id !== item.id);
      persist(next, cursorRef.current, doneRef.current);
      return next;
    });
    try {
      await hideMilkyWayActivity(currentUserId, item.id);
    } catch {
      onToast("Couldn't hide activity");
    }
  };

  const openAttachment = (m: MilkyWayMediaRef) => {
    const url = milkyWayMediaUrl(m.storagePath);
    if (url) void openExternal(url);
  };

  return (
    <div
      className="mw-col"
      ref={scrollRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label={`Milky Way column ${column + 1}`}
    >
      <div className="mw-col-nav">
        <button
          type="button"
          className="mw-col-arrow"
          onClick={() => scrollByCard(-1)}
          aria-label="Previous activity"
        >
          <ChevronUp size={16} strokeWidth={2} />
        </button>
        <button
          type="button"
          className="mw-col-arrow"
          onClick={() => scrollByCard(1)}
          aria-label="Next activity"
        >
          <ChevronDown size={16} strokeWidth={2} />
        </button>
      </div>
      <div className="mw-col-track" ref={listRef}>
        {loading ? (
          <div className="milkyway-loading">Reaching across the galaxy…</div>
        ) : error ? (
          <div className="empty-state">
            <p>Feed error: {error}</p>
          </div>
        ) : items.length === 0 ? (
          <div className="empty-state"><p>No activities yet.</p></div>
        ) : (
          [0, 1, 2].map((copy) => (
            <React.Fragment key={copy}>
              {items.map((item) => {
            const coverUrl = milkyWayMediaUrl(item.coverStoragePath);
            return (
              <article
                key={`${copy}-${item.id}`}
                className="mw-card"
                data-mw-id={item.id}
                onClick={() => onOpenActivity(item.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onOpenActivity(item.id);
                }}
              >
                <div className="mw-card-body">
                  <h2>{item.title}</h2>
                  {coverUrl && <img className="mw-card-cover" src={coverUrl} alt="" loading="lazy" />}
                  {item.description && <p className="mw-card-desc">{item.description}</p>}
                  {item.media.length > 0 && (
                    <div className="mw-card-attachments">
                      {item.media.slice(0, 5).map((m, i) => (
                        <AttachmentRow key={i} m={m} onOpen={() => openAttachment(m)} />
                      ))}
                      {item.media.length > 5 && (
                        <span className="mw-att-more">+{item.media.length - 5} more</span>
                      )}
                    </div>
                  )}
                  <div className="mw-card-meta">
                    <span>{formatSmartTimestamp(item.createdAtIso)}</span>
                    {item.isMine && <span className="mw-mine-tag">Yours</span>}
                  </div>
                  <div className="mw-card-actions" onClick={(e) => e.stopPropagation()}>
                    {!item.isMine && (
                      <>
                        <button
                          type="button"
                          className={`mw-action ${item.viewerHearted ? 'active' : ''}`}
                          onClick={() => void handleHeart(item)}
                          aria-label="Heart"
                        >
                          <Heart size={15} strokeWidth={1.8} fill={item.viewerHearted ? 'currentColor' : 'none'} />
                          {item.heartsCount != null && item.heartsCount > 0 && <span>{item.heartsCount}</span>}
                        </button>
                        <button
                          type="button"
                          className={`mw-action ${item.viewerCatching ? 'active' : ''}`}
                          onClick={() => void handleCatchup(item)}
                          aria-label="Catch up"
                        >
                          <Bookmark size={15} strokeWidth={1.8} fill={item.viewerCatching ? 'currentColor' : 'none'} />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="mw-action mw-hide"
                      onClick={() => void handleHide(item)}
                      aria-label="Don't show this activity"
                      title="Don't show"
                    >
                      <EyeOff size={14} strokeWidth={1.8} />
                    </button>
                    <span className="mw-comments-count">
                      <MessageCircle size={12} strokeWidth={1.8} />
                      {item.commentsCount} {item.commentsCount === 1 ? 'comment' : 'comments'}
                    </span>
                  </div>
                </div>
              </article>
            );
              })}
              <div className="mw-sentinel" />
            </React.Fragment>
          ))
        )}
        {loadingMore && <div className="milkyway-loading">Loading more…</div>}
      </div>
    </div>
  );
};
