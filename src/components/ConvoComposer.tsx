import React, { useState } from 'react';
import {
  BookOpen,
  Check,
  Lightbulb,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { ActivityCard, ActivitySpace, ConvoEntryType } from '../types/domain';

export interface ShareNewActivityPayload {
  activitySpaceId: string;
  title: string;
  description: string;
  followable: boolean;
}

interface ConvoComposerProps {
  activitySpaces: ActivitySpace[];
  existingActivities: ActivityCard[];
  onSendMessage: (text: string) => void;
  onShareExistingActivity: (activityId: string) => void;
  onCreateAndShareActivity: (payload: ShareNewActivityPayload) => void;
  onShareIdea: (title: string, description: string) => void;
  onTyping?: () => void;
}

export const ConvoComposer: React.FC<ConvoComposerProps> = ({
  activitySpaces,
  existingActivities,
  onSendMessage,
  onShareExistingActivity,
  onCreateAndShareActivity,
  onShareIdea,
  onTyping,
}) => {
  const [mode, setMode] = useState<ConvoEntryType>('message');
  const [menuOpen, setMenuOpen] = useState(false);

  // Message state
  const [text, setText] = useState('');

  // Idea state
  const [ideaTitle, setIdeaTitle] = useState('');
  const [ideaDesc, setIdeaDesc] = useState('');

  // Activity state
  const [activitySubMode, setActivitySubMode] = useState<'existing' | 'new'>('existing');
  const [selectedActivityId, setSelectedActivityId] = useState<string>(
    existingActivities[0]?.id ?? ''
  );
  const [targetActivitySpaceId, setTargetActivitySpaceId] = useState<string>(
    activitySpaces[0]?.id ?? ''
  );
  const [actTitle, setActTitle] = useState('');
  const [actDesc, setActDesc] = useState('');
  const [actFollowable, setActFollowable] = useState(true);

  const selectMode = (nextMode: ConvoEntryType) => {
    setMode(nextMode);
    setMenuOpen(false);
    if (nextMode === 'activity') {
      if (!selectedActivityId && existingActivities[0]) {
        setSelectedActivityId(existingActivities[0].id);
      }
      if (!targetActivitySpaceId && activitySpaces[0]) {
        setTargetActivitySpaceId(activitySpaces[0].id);
      }
    }
  };

  const handleSendMessage = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setText('');
  };

  const handleSendIdea = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ideaTitle.trim() || !ideaDesc.trim()) return;
    onShareIdea(ideaTitle.trim(), ideaDesc.trim());
    setIdeaTitle('');
    setIdeaDesc('');
    setMode('message');
  };

  const handleSendActivity = (e: React.FormEvent) => {
    e.preventDefault();
    if (activitySubMode === 'existing') {
      const id = selectedActivityId || existingActivities[0]?.id;
      if (!id) return;
      onShareExistingActivity(id);
      setMode('message');
    } else {
      const spaceId = targetActivitySpaceId || activitySpaces[0]?.id;
      if (!spaceId || !actTitle.trim() || !actDesc.trim()) return;
      onCreateAndShareActivity({
        activitySpaceId: spaceId,
        title: actTitle.trim(),
        description: actDesc.trim(),
        followable: actFollowable,
      });
      setActTitle('');
      setActDesc('');
      setMode('message');
    }
  };

  return (
    <div className="convo-composer-wrap">
      {mode === 'idea' && (
        <form className="composer-panel composer-panel--idea" onSubmit={handleSendIdea}>
          <div className="composer-panel-head">
            <span className="composer-panel-badge idea">
              <Lightbulb size={14} strokeWidth={1.9} />
              <span>Share an Idea</span>
            </span>
            <button
              type="button"
              className="icon-btn small-icon"
              onClick={() => setMode('message')}
              aria-label="Cancel idea"
            >
              <X size={15} strokeWidth={1.8} />
            </button>
          </div>
          <input
            className="composer-field"
            value={ideaTitle}
            onChange={(e) => setIdeaTitle(e.target.value)}
            placeholder="Idea title — e.g. Weekly reflection prompts"
            autoFocus
          />
          <textarea
            className="composer-textarea"
            rows={2}
            value={ideaDesc}
            onChange={(e) => setIdeaDesc(e.target.value)}
            placeholder="Describe the idea clearly for everyone in this Space..."
          />
          <div className="composer-panel-actions">
            <span className="muted tiny">Published with your name &amp; timestamp</span>
            <button
              type="submit"
              className="primary-btn small"
              disabled={!ideaTitle.trim() || !ideaDesc.trim()}
            >
              <Sparkles size={14} strokeWidth={1.9} />
              <span>Post Idea</span>
            </button>
          </div>
        </form>
      )}

      {mode === 'activity' && (
        <form className="composer-panel composer-panel--activity" onSubmit={handleSendActivity}>
          <div className="composer-panel-head">
            <span className="composer-panel-badge activity">
              <BookOpen size={14} strokeWidth={1.9} />
              <span>Share an Activity</span>
            </span>
            <div className="composer-subtoggle">
              <button
                type="button"
                className={activitySubMode === 'existing' ? 'active' : ''}
                onClick={() => setActivitySubMode('existing')}
              >
                Existing
              </button>
              <button
                type="button"
                className={activitySubMode === 'new' ? 'active' : ''}
                onClick={() => setActivitySubMode('new')}
              >
                Create new
              </button>
            </div>
            <button
              type="button"
              className="icon-btn small-icon"
              onClick={() => setMode('message')}
              aria-label="Cancel activity share"
            >
              <X size={15} strokeWidth={1.8} />
            </button>
          </div>

          {activitySubMode === 'existing' ? (
            existingActivities.length > 0 ? (
              <div className="composer-select-list">
                {existingActivities.slice(0, 6).map((act) => {
                  const actSpace = activitySpaces.find((s) => s.id === act.activitySpaceId);
                  const isSelected = (selectedActivityId || existingActivities[0]?.id) === act.id;
                  return (
                    <button
                      key={act.id}
                      type="button"
                      className={`composer-activity-option ${isSelected ? 'selected' : ''}`}
                      onClick={() => setSelectedActivityId(act.id)}
                    >
                      <span className="composer-activity-option-info">
                        <strong>{act.title}</strong>
                        <small>
                          {actSpace?.name ?? 'Activity Space'} · by {act.authorName}
                        </small>
                      </span>
                      {isSelected && <Check size={15} strokeWidth={2.2} />}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="muted tiny">
                No existing Activity Cards yet. Switch to &ldquo;Create new&rdquo; to share one.
              </p>
            )
          ) : (
            <div className="composer-new-activity">
              <div className="composer-row">
                <select
                  className="composer-field"
                  value={targetActivitySpaceId || activitySpaces[0]?.id || ''}
                  onChange={(e) => setTargetActivitySpaceId(e.target.value)}
                  aria-label="Select Activity Space"
                >
                  {activitySpaces.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <label className="composer-check">
                  <input
                    type="checkbox"
                    checked={actFollowable}
                    onChange={(e) => setActFollowable(e.target.checked)}
                  />
                  <span>Followable</span>
                </label>
              </div>
              <input
                className="composer-field"
                value={actTitle}
                onChange={(e) => setActTitle(e.target.value)}
                placeholder="Activity title"
                autoFocus
              />
              <textarea
                className="composer-textarea"
                rows={2}
                value={actDesc}
                onChange={(e) => setActDesc(e.target.value)}
                placeholder="Activity details or reading notes..."
              />
            </div>
          )}

          <div className="composer-panel-actions">
            <span className="muted tiny">Appears as an interactive Activity Card in Convo</span>
            <button
              type="submit"
              className="primary-btn small"
              disabled={
                activitySubMode === 'existing'
                  ? existingActivities.length === 0
                  : !actTitle.trim() || !actDesc.trim() || activitySpaces.length === 0
              }
            >
              <BookOpen size={14} strokeWidth={1.9} />
              <span>Share Activity</span>
            </button>
          </div>
        </form>
      )}

      {menuOpen && (
        <div className="composer-mode-menu" role="menu" aria-label="Choose content type">
          <button
            type="button"
            className={`mode-menu-item ${mode === 'message' ? 'active' : ''}`}
            onClick={() => selectMode('message')}
          >
            <span className="mode-menu-icon message">
              <MessageSquare size={15} strokeWidth={1.8} />
            </span>
            <span>
              <strong>Message</strong>
              <small>Send a casual note or reply</small>
            </span>
          </button>
          <button
            type="button"
            className={`mode-menu-item ${mode === 'activity' ? 'active' : ''}`}
            onClick={() => selectMode('activity')}
          >
            <span className="mode-menu-icon activity">
              <BookOpen size={15} strokeWidth={1.8} />
            </span>
            <span>
              <strong>Activity</strong>
              <small>Share an Activity Card in Convo</small>
            </span>
          </button>
          <button
            type="button"
            className={`mode-menu-item ${mode === 'idea' ? 'active' : ''}`}
            onClick={() => selectMode('idea')}
          >
            <span className="mode-menu-icon idea">
              <Lightbulb size={15} strokeWidth={1.8} />
            </span>
            <span>
              <strong>Idea</strong>
              <small>Share a titled idea with members</small>
            </span>
          </button>
        </div>
      )}

      <div className="composer">
        <button
          type="button"
          className={`composer-plus-btn ${menuOpen ? 'open' : ''}`}
          onClick={() => setMenuOpen((v) => !v)}
          aria-expanded={menuOpen}
          aria-label="Choose content type"
          title="Message, Activity, or Idea"
        >
          <Plus size={18} strokeWidth={2} />
        </button>

        <div className="composer-type-pills" role="tablist" aria-label="Content type">
          <button
            type="button"
            className={mode === 'message' ? 'active' : ''}
            onClick={() => selectMode('message')}
          >
            Message
          </button>
          <button
            type="button"
            className={mode === 'activity' ? 'active' : ''}
            onClick={() => selectMode('activity')}
          >
            Activity
          </button>
          <button
            type="button"
            className={mode === 'idea' ? 'active' : ''}
            onClick={() => selectMode('idea')}
          >
            Idea
          </button>
        </div>

        {mode === 'message' ? (
          <>
            <input
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (e.target.value.trim()) onTyping?.();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendMessage();
                }
              }}
              placeholder="Message Convo…"
              aria-label="Convo message"
            />
            <button
              type="button"
              className="send-btn"
              onClick={handleSendMessage}
              disabled={!text.trim()}
              aria-label="Send message"
            >
              <Send size={16} strokeWidth={1.9} />
            </button>
          </>
        ) : (
          <div className="composer-mode-hint">
            <span>
              {mode === 'activity'
                ? 'Sharing structured Activity Card above'
                : 'Composing structured Idea above'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
