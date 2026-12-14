import React from 'react';
import { Bookmark, EyeOff, PenSquare, Sparkles } from 'lucide-react';
import { MilkyWayFeedColumn } from './MilkyWayFeedColumn';

interface MilkyWayViewProps {
  currentUserId: string;
  isSupabase: boolean;
  onOpenActivity: (activityId: string) => void;
  onOpenSaved: () => void;
  onOpenCreated: () => void;
  onOpenHidden: () => void;
  onCompose: () => void;
  onToast: (msg: string) => void;
}

export const MilkyWayView: React.FC<MilkyWayViewProps> = ({
  currentUserId,
  isSupabase,
  onOpenActivity,
  onOpenSaved,
  onOpenCreated,
  onOpenHidden,
  onCompose,
  onToast,
}) => {
  return (
    <section className="page milkyway-page">
      <div className="milkyway-head">
        <div>
          <h1>
            <Sparkles size={20} strokeWidth={1.8} /> Milky Way
          </h1>
          <p className="muted">Anonymous activities from across SPACE.</p>
        </div>
        <div className="milkyway-head-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenSaved}
            aria-label="Saved activities"
            title="Saved"
          >
            <Bookmark size={17} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenCreated}
            aria-label="Created by me"
            title="Created by me"
          >
            <PenSquare size={17} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenHidden}
            aria-label="Hidden activities"
            title="Hidden"
          >
            <EyeOff size={17} strokeWidth={1.8} />
          </button>
          <button type="button" className="primary-btn small" onClick={onCompose}>
            Share
          </button>
        </div>
      </div>

      {!isSupabase ? (
        <div className="empty-state">
          <Sparkles size={28} strokeWidth={1.5} />
          <p>Milky Way requires Supabase.</p>
        </div>
      ) : (
        <div className="mw-columns">
          <MilkyWayFeedColumn
            column={0}
            currentUserId={currentUserId}
            isSupabase={isSupabase}
            onOpenActivity={onOpenActivity}
            onToast={onToast}
          />
          <MilkyWayFeedColumn
            column={1}
            currentUserId={currentUserId}
            isSupabase={isSupabase}
            onOpenActivity={onOpenActivity}
            onToast={onToast}
          />
        </div>
      )}
    </section>
  );
};
