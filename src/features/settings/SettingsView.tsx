import React, { useEffect, useState } from 'react';
import { Database, Play, Sliders, WifiOff } from 'lucide-react';
import {
  fetchSupabaseNotificationPrefs,
  upsertSupabaseNotificationPrefs,
} from '../../services/repositories/spaceRepository';
import {
  ActivitySpace,
  BackendMode,
  ParentSpace,
  SpacePermissions,
} from '../../types/domain';
import { SpaceThumbnail } from '../../components/SpaceThumbnail';

interface SettingsViewProps {
  backendMode: BackendMode;
  isAuthenticated: boolean;
  parentSpaces: ParentSpace[];
  activitySpaces: ActivitySpace[];
  currentUserId: string;
  reducedMotionOverride: boolean | null;
  onToggleReducedMotion: () => void;
  onReplayPrologue: () => void;
  onOpenSpaceSettings: (parentSpaceId: string) => void;
  onUpdateSpacePermission: (
    parentSpaceId: string,
    key: keyof SpacePermissions,
    value: boolean
  ) => void;
  uiScale: number;
  onUiScaleChange: (scale: number) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  backendMode,
  isAuthenticated,
  parentSpaces,
  activitySpaces,
  currentUserId,
  reducedMotionOverride,
  onToggleReducedMotion,
  onReplayPrologue,
  onOpenSpaceSettings,
  uiScale,
  onUiScaleChange,
}) => {
  // ── Notification preferences (personal; Supabase only) ──
  const [notifPrefs, setNotifPrefs] = useState({
    globalEnabled: true,
    convoMessages: true,
    newActivities: true,
    activityComments: true,
    announcements: true,
    spaceMutes: [] as string[],
  });
  const notifEnabled = backendMode === 'supabase' && isAuthenticated;

  useEffect(() => {
    if (!notifEnabled) return;
    let alive = true;
    fetchSupabaseNotificationPrefs(currentUserId)
      .then((p) => { if (alive) setNotifPrefs(p); })
      .catch(() => {});
    return () => { alive = false; };
  }, [notifEnabled, currentUserId]);

  const saveNotifPrefs = (next: typeof notifPrefs) => {
    setNotifPrefs(next);
    void upsertSupabaseNotificationPrefs(currentUserId, next).catch(() => {});
  };

  const toggleSpaceMute = (spaceId: string) => {
    const muted = notifPrefs.spaceMutes.includes(spaceId);
    saveNotifPrefs({
      ...notifPrefs,
      spaceMutes: muted
        ? notifPrefs.spaceMutes.filter((id) => id !== spaceId)
        : [...notifPrefs.spaceMutes, spaceId],
    });
  };

  return (
    <section className="page settings-page">
      <div className="section-head minimal-head">
        <h1>Settings</h1>
      </div>

      <div className="settings-layout">
        <div className="settings-card">
          <div className="settings-card-head">
            <h3>Connection</h3>
            <span className="status">
              {backendMode === 'supabase' ? (
                <>
                  <Database size={12} strokeWidth={1.85} /> Supabase
                </>
              ) : (
                <>
                  <WifiOff size={12} strokeWidth={1.85} /> Demo Mode
                </>
              )}
            </span>
          </div>

          {backendMode === 'demo' ? (
            <p className="muted" style={{ lineHeight: 1.55 }}>
              Running in <strong>Local Demo Mode</strong> (no remote sync). Set{' '}
              <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in{' '}
              <code>.env</code> to enable Google &amp; Email Auth, RLS, Realtime, and Storage.
            </p>
          ) : (
            <p className="muted" style={{ lineHeight: 1.55 }}>
              {isAuthenticated
                ? 'Connected to Supabase with active session and Realtime sync.'
                : 'Supabase configured. Sign in via Profile to load your Spaces.'}
            </p>
          )}
        </div>

        <div className="settings-card">
          <div className="settings-card-head">
            <h3>Experience</h3>
            <Sliders size={15} strokeWidth={1.75} />
          </div>

          <label className="permission">
            <span>Reduce motion</span>
            <input
              type="checkbox"
              checked={Boolean(reducedMotionOverride)}
              onChange={onToggleReducedMotion}
            />
          </label>

          <div className="permission">
            <span>Interface scale</span>
            <span className="scale-control">
              <input
                type="range"
                min={0.8}
                max={1.3}
                step={0.05}
                value={uiScale}
                onChange={(e) => onUiScaleChange(Number(e.target.value))}
                aria-label="Interface scale"
              />
              <small>{Math.round(uiScale * 100)}%</small>
            </span>
          </div>

          <div className="permission">
            <span>Opening screen</span>
            <button
              type="button"
              className="secondary-btn small"
              onClick={onReplayPrologue}
            >
              <Play size={12} strokeWidth={1.9} />
              <span>Replay</span>
            </button>
          </div>
        </div>

        <div className="settings-card">
          <div className="settings-card-head">
            <h3>Spaces</h3>
          </div>
          {parentSpaces.map((sp) => {
            const count = activitySpaces.filter((a) => a.parentSpaceId === sp.id).length;
            const role = sp.roles[currentUserId] ?? 'member';
            return (
              <div className="member-line" key={sp.id}>
                <SpaceThumbnail
                  name={sp.name}
                  imageUrl={sp.thumbnailUrl}
                  tone={sp.tone}
                  size="sm"
                />
                <div>
                  <b>{sp.name}</b>
                  <small>
                    {count} activities · {role}
                  </small>
                </div>
                <button
                  type="button"
                  className="secondary-btn small"
                  onClick={() => onOpenSpaceSettings(sp.id)}
                >
                  Manage
                </button>
              </div>
            );
          })}
        </div>

        {notifEnabled && (
          <div className="settings-card">
            <div className="settings-card-head">
              <h3>Notifications</h3>
            </div>
            <label className="permission">
              <span>Enable notifications</span>
              <input
                type="checkbox"
                checked={notifPrefs.globalEnabled}
                onChange={(e) =>
                  saveNotifPrefs({ ...notifPrefs, globalEnabled: e.target.checked })
                }
              />
            </label>
            {(
              [
                ['convoMessages', 'Convo messages'],
                ['newActivities', 'New activities'],
                ['activityComments', 'Activity comments'],
                ['announcements', 'Announcements'],
              ] as const
            ).map(([key, label]) => (
              <label className="permission" key={key}>
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={notifPrefs[key]}
                  disabled={!notifPrefs.globalEnabled}
                  onChange={(e) =>
                    saveNotifPrefs({ ...notifPrefs, [key]: e.target.checked })
                  }
                />
              </label>
            ))}
            {parentSpaces.length > 0 && (
              <div className="permission" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <span>Muted spaces</span>
                {parentSpaces.map((sp) => {
                  const muted = notifPrefs.spaceMutes.includes(sp.id);
                  return (
                    <label key={sp.id} className="permission" style={{ paddingLeft: 12 }}>
                      <span>{sp.name}</span>
                      <input
                        type="checkbox"
                        checked={muted}
                        onChange={() => toggleSpaceMute(sp.id)}
                      />
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <p className="muted tiny" style={{ marginTop: -8 }}>
          Space-specific administration (members, roles, invitations, visibility,
          deletion) lives inside each Space's own Settings tab.
        </p>
      </div>
    </section>
  );
};
