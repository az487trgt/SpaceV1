import React from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Bookmark,
  Check,
  CheckCircle2,
  Inbox,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  ActivityCard,
  ActivitySpace,
  JoinRequest,
  MemberActivityStatus,
  ParentSpace,
  Profile,
  SavedRecord,
  ShelfSubTab,
  SpaceInvite,
} from '../../types/domain';
import { RequestsPanel } from './RequestsPanel';
import { ClipboardList } from 'lucide-react';

interface ShelfViewProps {
  activeTab: ShelfSubTab;
  currentUserId: string;
  onChangeTab: (tab: ShelfSubTab) => void;
  savedRecords: SavedRecord[];
  personalStatuses: MemberActivityStatus[];
  activities: ActivityCard[];
  parentSpaces: ParentSpace[];
  activitySpaces: ActivitySpace[];
  profiles?: Profile[];
  joinRequests?: JoinRequest[];
  spaceInvites?: SpaceInvite[];
  onOpenDetail: (activityId: string) => void;
  onRemoveSaved: (activityId: string) => void;
  onCompleteRecord: (recordId: string) => void;
  onReopenRecord: (recordId: string) => void;
  onRemoveRecord?: (recordId: string) => void;
  onResolveJoinRequest?: (requestId: string, approve: boolean) => void;
  onCancelJoinRequest?: (requestId: string) => void;
  onRespondInvite?: (inviteId: string, accept: boolean) => void;
}

export const ShelfView: React.FC<ShelfViewProps> = ({
  activeTab,
  currentUserId,
  onChangeTab,
  savedRecords,
  personalStatuses,
  activities,
  parentSpaces,
  activitySpaces,
  profiles = [],
  joinRequests = [],
  spaceInvites = [],
  onOpenDetail,
  onRemoveSaved,
  onCompleteRecord,
  onReopenRecord,
  onRemoveRecord,
  onResolveJoinRequest,
  onCancelJoinRequest,
  onRespondInvite,
}) => {
  const pendingRecords = personalStatuses.filter((s) => s.status === 'pending');
  const doneRecords = personalStatuses.filter((s) => s.status === 'done');
  const activeRecords = activeTab === 'catchup' ? pendingRecords : doneRecords;

  return (
    <section className="page shelf-page">
      <div className="section-head minimal-head">
        <h1>My Shelf</h1>
      </div>

      <div className="shelf-tabs" role="tablist" aria-label="My Shelf sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'saved'}
          className={activeTab === 'saved' ? 'on' : ''}
          onClick={() => onChangeTab('saved')}
        >
          <Bookmark size={15} strokeWidth={1.8} />
          <span>Saved</span>
          <span>{savedRecords.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'catchup'}
          className={activeTab === 'catchup' ? 'on' : ''}
          onClick={() => onChangeTab('catchup')}
        >
          <Inbox size={15} strokeWidth={1.8} />
          <span>Catch-up</span>
          <span>{pendingRecords.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'done'}
          className={activeTab === 'done' ? 'on' : ''}
          onClick={() => onChangeTab('done')}
        >
          <CheckCircle2 size={15} strokeWidth={1.8} />
          <span>Done</span>
          <span>{doneRecords.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'requests'}
          className={activeTab === 'requests' ? 'on' : ''}
          onClick={() => onChangeTab('requests')}
        >
          <ClipboardList size={15} strokeWidth={1.8} />
          <span>Requests</span>
          <span>{joinRequests.filter((r) => r.status === 'pending').length + spaceInvites.filter((i) => i.inviteeId && !i.response && !i.revokedAt).length}</span>
        </button>
      </div>

      {activeTab === 'requests' ? (
        onResolveJoinRequest && onCancelJoinRequest && onRespondInvite ? (
          <RequestsPanel
            currentUserId={currentUserId}
            parentSpaces={parentSpaces}
            profiles={profiles}
            joinRequests={joinRequests}
            spaceInvites={spaceInvites}
            onResolveJoinRequest={onResolveJoinRequest}
            onCancelJoinRequest={onCancelJoinRequest}
            onRespondInvite={onRespondInvite}
          />
        ) : null
      ) : activeTab === 'saved' ? (
        <div className="record-list">
          {savedRecords.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">
                <Bookmark size={20} strokeWidth={1.7} />
              </div>
              <h3>Nothing saved</h3>
              <p>Saved activities appear here.</p>
            </div>
          ) : (
            savedRecords.map((rec) => {
              const act = activities.find((a) => a.id === rec.activityId);
              if (!act) return null;
              const pSpace = parentSpaces.find((p) => p.id === act.parentSpaceId);
              const aSpace = activitySpaces.find((a) => a.id === act.activitySpaceId);
              return (
                <div className="record-card" key={rec.id}>
                  <div className="record-icon">
                    <Bookmark size={16} strokeWidth={1.75} />
                  </div>
                  <div className="record-info">
                    <b>{act.title}</b>
                    <p>
                      {pSpace?.name ?? 'Space'} · {aSpace?.name ?? ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => onRemoveSaved(act.id)}
                    aria-label="Remove from Saved"
                    title="Remove"
                  >
                    <Trash2 size={15} strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => onOpenDetail(act.id)}
                    aria-label="Open details"
                    title="Open"
                  >
                    <ArrowUpRight size={16} strokeWidth={1.75} />
                  </button>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="record-list">
          {activeRecords.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">
                {activeTab === 'catchup' ? (
                  <Inbox size={20} strokeWidth={1.7} />
                ) : (
                  <CheckCircle2 size={20} strokeWidth={1.7} />
                )}
              </div>
              <h3>
                {activeTab === 'catchup' ? 'All caught up' : 'Nothing completed yet'}
              </h3>
              <p>
                {activeTab === 'catchup'
                  ? 'Followed activities appear here.'
                  : 'Completed activities appear here.'}
              </p>
            </div>
          ) : (
            activeRecords.map((record) => {
              const act = activities.find((a) => a.id === record.activityId);
              const pSpace = parentSpaces.find((p) => p.id === record.parentSpaceId);
              const aSpace = activitySpaces.find((a) => a.id === record.activitySpaceId);
              return (
                <div className="record-card" key={record.id}>
                  <div className="record-icon">
                    {activeTab === 'done' ? (
                      <CheckCircle2 size={16} strokeWidth={1.75} />
                    ) : (
                      <BookOpen size={16} strokeWidth={1.75} />
                    )}
                  </div>
                  <div className="record-info">
                    <b>{act?.title ?? 'Activity'}</b>
                    <p>
                      {pSpace?.name ?? 'Space'} · {aSpace?.name ?? ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={
                      activeTab === 'catchup'
                        ? 'primary-btn small'
                        : 'secondary-btn small'
                    }
                    onClick={() =>
                      activeTab === 'catchup'
                        ? onCompleteRecord(record.id)
                        : onReopenRecord(record.id)
                    }
                    title={
                      activeTab === 'catchup'
                        ? 'Mark Done'
                        : 'Move back to Catch-up'
                    }
                  >
                    {activeTab === 'catchup' ? (
                      <>
                        <Check size={13} strokeWidth={2} />
                        <span>Done</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw size={13} strokeWidth={1.8} />
                        <span>Move back</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => onOpenDetail(record.activityId)}
                    aria-label="Open details"
                    title="Open"
                  >
                    <ArrowUpRight size={16} strokeWidth={1.75} />
                  </button>
                  {onRemoveRecord && (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => onRemoveRecord(record.id)}
                      aria-label="Remove from Shelf"
                      title="Remove from Shelf"
                    >
                      <Trash2 size={15} strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
};
