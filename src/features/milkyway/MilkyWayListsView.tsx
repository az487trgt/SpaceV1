import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Bookmark, EyeOff, PenSquare } from 'lucide-react';
import { MilkyWayActivity } from '../../types/milkyWay';
import { formatSmartTimestamp } from '../../utils/time';
import {
  fetchMilkyWayActivity,
  fetchMilkyWayHiddenIds,
  fetchMilkyWaySavedIds,
  milkyWayMediaUrl,
  unhideMilkyWayActivity,
} from '../../services/repositories/milkyWayRepository';
import { getSupabaseClient } from '../../services/supabase/client';

interface MilkyWayListsViewProps {
  mode: 'saved' | 'created' | 'hidden';
  currentUserId: string;
  isSupabase: boolean;
  onBack: () => void;
  onOpenActivity: (activityId: string) => void;
}

export const MilkyWayListsView: React.FC<MilkyWayListsViewProps> = ({
  mode,
  currentUserId,
  isSupabase,
  onBack,
  onOpenActivity,
}) => {
  const [items, setItems] = useState<MilkyWayActivity[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!isSupabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      if (mode === 'saved' || mode === 'hidden') {
        const ids =
          mode === 'saved'
            ? await fetchMilkyWaySavedIds(currentUserId)
            : await fetchMilkyWayHiddenIds(currentUserId);
        const acts = await Promise.all(ids.map((id) => fetchMilkyWayActivity(id)));
        setItems(acts.filter((a): a is MilkyWayActivity => Boolean(a)));
      } else {
        const client = getSupabaseClient();
        if (!client) return;
        const { data, error } = await client
          .from('mw_activities_public')
          .select('*')
          .eq('is_mine', true)
          .order('created_at', { ascending: false });
        if (error) throw new Error(error.message);
        setItems(
          (data ?? []).map((r) => ({
            id: r.id as string,
            title: r.title as string,
            description: (r.description as string) ?? '',
            coverStoragePath: (r.cover_storage_path as string) ?? null,
            isMine: true,
            heartsCount: null,
            catchupsCount: null,
            commentsCount: Number(r.comments_count ?? 0),
            viewerHearted: false,
            viewerCatching: false,
            viewerSaved: Boolean(r.viewer_saved),
            createdAtIso: r.created_at as string,
            updatedAtIso: r.updated_at as string,
            editedAtIso: (r.edited_at as string) ?? undefined,
          }))
        );
      }
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [isSupabase, mode, currentUserId]);

  useEffect(() => {
    void load();
  }, [load]);

  const title =
    mode === 'saved' ? 'Saved' : mode === 'hidden' ? 'Hidden' : 'Created by me';
  const Icon = mode === 'saved' ? Bookmark : mode === 'hidden' ? EyeOff : PenSquare;

  const handleUnhide = async (activityId: string) => {
    try {
      await unhideMilkyWayActivity(currentUserId, activityId);
      setItems((prev) => prev.filter((a) => a.id !== activityId));
    } catch {
      // leave row; user can retry
    }
  };

  return (
    <section className="page">
      <div className="milkyway-head">
        <div>
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Back to Milky Way">
            <ArrowLeft size={17} strokeWidth={1.8} />
          </button>
          <h1>
            <Icon size={18} strokeWidth={1.8} /> {title}
          </h1>
        </div>
      </div>

      {loading ? (
        <div className="milkyway-loading">Loading…</div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <Icon size={28} strokeWidth={1.5} />
          <p>
            {mode === 'saved'
              ? 'Nothing saved yet.'
              : mode === 'hidden'
                ? 'No hidden activities.'
                : 'You have not shared any activities yet.'}
          </p>
        </div>
      ) : (
        <div className="mw-list">
          {items.map((a) => {
            const coverUrl = milkyWayMediaUrl(a.coverStoragePath);
            return (
              <button
                key={a.id}
                type="button"
                className="mw-list-row"
                onClick={() => onOpenActivity(a.id)}
              >
                {coverUrl && <img src={coverUrl} alt="" loading="lazy" />}
                <span className="mw-list-info">
                  <b>{a.title}</b>
                  <small>
                    {formatSmartTimestamp(a.createdAtIso)}
                    {mode === 'created' ? '' : ` · ${a.commentsCount} comments`}
                  </small>
                </span>
                {mode === 'hidden' && (
                  <span
                    role="button"
                    tabIndex={0}
                    className="mw-unhide"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleUnhide(a.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.stopPropagation();
                        void handleUnhide(a.id);
                      }
                    }}
                  >
                    Show again
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
