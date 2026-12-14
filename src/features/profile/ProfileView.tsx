import React, { useRef, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Inbox,
  Layers,
  Loader2,
  LogOut,
  Pencil,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import {
  BackendMode,
  MemberActivityStatus,
  ParentSpace,
  Profile,
  SavedRecord,
} from '../../types/domain';
import { Avatar } from '../../components/Avatar';
import { AuthPanel, AuthScreenMode } from '../../components/AuthPanel';
import { signOut } from '../../services/authService';
import { uploadSpaceImage } from '../../services/storageService';

interface ProfileViewProps {
  currentUser: Profile;
  allProfiles: Profile[];
  parentSpaces: ParentSpace[];
  personalStatuses: MemberActivityStatus[];
  savedRecords: SavedRecord[];
  backendMode: BackendMode;
  isAuthenticated: boolean;
  sessionExpired: boolean;
  authModeOverride: AuthScreenMode | null;
  onSwitchDemoUser: (userId: string) => void;
  onRecoveryComplete: () => void;
  onToast: (msg: string) => void;
  onUpdateProfile?: (patch: { displayName?: string; handle?: string; avatarUrl?: string | null; bio?: string }) => void;
  onCheckUsername?: (handle: string) => Promise<boolean>;
  canEditProfile?: boolean;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  currentUser,
  allProfiles,
  parentSpaces,
  personalStatuses,
  savedRecords,
  backendMode,
  isAuthenticated,
  sessionExpired,
  authModeOverride,
  onSwitchDemoUser,
  onRecoveryComplete,
  onToast,
  onUpdateProfile,
  onCheckUsername,
  canEditProfile = false,
}) => {
  const memberSpaces = parentSpaces.filter((s) =>
    s.memberIds.includes(currentUser.id)
  );
  const pendingCount = personalStatuses.filter((s) => s.status === 'pending').length;
  const doneCount = personalStatuses.filter((s) => s.status === 'done').length;

  const handleSignOut = async () => {
    try {
      await signOut();
      onToast('Signed out');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Sign out failed');
    }
  };

  // ── Profile editing state ──────────────────────────────────────────────
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(currentUser.name);
  const [editHandle, setEditHandle] = useState(currentUser.handle.replace(/^@/, ''));
  const [editBio, setEditBio] = useState(currentUser.bio ?? '');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [handleStatus, setHandleStatus] = useState<'idle' | 'checking' | 'ok' | 'taken' | 'invalid'>('idle');
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const handleAvatarPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    setAvatarFile(file);
    setAvatarPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  const validateHandle = (value: string) => {
    setEditHandle(value);
    const clean = value.trim().toLowerCase();
    if (!clean) { setHandleStatus('idle'); return; }
    if (!/^[a-z0-9_]{3,20}$/.test(clean)) { setHandleStatus('invalid'); return; }
    if (onCheckUsername) {
      setHandleStatus('checking');
      void onCheckUsername(clean).then((ok) => setHandleStatus(ok ? 'ok' : 'taken'));
    }
  };

  const saveProfile = async () => {
    if (!onUpdateProfile || savingProfile) return;
    const cleanHandle = editHandle.trim().toLowerCase();
    if (cleanHandle && !/^[a-z0-9_]{3,20}$/.test(cleanHandle)) {
      onToast('Username must be 3–20 chars: letters, numbers, underscore');
      return;
    }
    if (cleanHandle && handleStatus === 'taken') {
      onToast('That username is taken');
      return;
    }
    setSavingProfile(true);
    try {
      let avatarUrl: string | null | undefined;
      if (avatarFile) {
        const result = await uploadSpaceImage(avatarFile, 'avatars', currentUser.id);
        avatarUrl = result.storagePath ?? result.url;
      }
      await Promise.resolve(
        onUpdateProfile({
          displayName: editName.trim() || undefined,
          handle: cleanHandle ? `@${cleanHandle}` : undefined,
          bio: editBio.trim(),
          ...(avatarUrl !== undefined ? { avatarUrl } : {}),
        })
      );
      setEditing(false);
      setAvatarFile(null);
      setAvatarPreview(null);
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <section className="page profile-page">
      <div className="section-head minimal-head">
        <h1>Profile</h1>
      </div>

      <div className="profile-layout">
        <div className="settings-card profile-hero-card">
          <div className="profile-hero-row">
            <Avatar
              initials={currentUser.initials}
              tone={currentUser.tone}
              avatarUrl={currentUser.avatarUrl}
              size="lg"
              online={currentUser.online}
            />
            <div className="profile-hero-info">
              <h2>{currentUser.name}</h2>
              <span className="muted">{currentUser.handle}</span>
            </div>
            <span className="status">
              {backendMode === 'supabase' && isAuthenticated ? 'Signed in' : 'Demo'}
            </span>
          </div>

          {canEditProfile && !editing && (
            <button
              type="button"
              className="secondary-btn small"
              onClick={() => {
                setEditName(currentUser.name);
                setEditHandle(currentUser.handle.replace(/^@/, ''));
                setEditBio(currentUser.bio ?? '');
                setEditing(true);
              }}
            >
              <Pencil size={13} strokeWidth={1.8} /> Edit profile
            </button>
          )}

          {canEditProfile && editing && (
            <div className="profile-edit-form">
              <div className="profile-edit-avatar">
                <Avatar
                  initials={currentUser.initials}
                  tone={currentUser.tone}
                  avatarUrl={avatarPreview ?? currentUser.avatarUrl}
                  size="lg"
                />
                <div className="profile-edit-avatar-actions">
                  <button type="button" className="secondary-btn small" onClick={() => avatarInputRef.current?.click()}>
                    <Upload size={12} strokeWidth={1.8} /> {avatarPreview || currentUser.avatarUrl ? 'Change' : 'Upload'}
                  </button>
                  {(avatarPreview || currentUser.avatarUrl) && (
                    <button
                      type="button" className="icon-btn small-icon"
                      onClick={() => {
                        setAvatarFile(null);
                        setAvatarPreview(null);
                        if (currentUser.avatarUrl) {
                          void onUpdateProfile?.({ avatarUrl: null });
                        }
                      }}
                      aria-label="Remove photo"
                    >
                      <Trash2 size={13} strokeWidth={1.8} />
                    </button>
                  )}
                  <input ref={avatarInputRef} type="file" accept="image/*" hidden onChange={handleAvatarPick} />
                </div>
              </div>
              <label className="modal-label">Display name
                <input className="modal-input" value={editName} onChange={(e) => setEditName(e.target.value)} />
              </label>
              <label className="modal-label">Username
                <div className="handle-input-wrap">
                  <span className="handle-prefix">@</span>
                  <input
                    className="modal-input with-icon"
                    value={editHandle}
                    onChange={(e) => validateHandle(e.target.value)}
                    placeholder="username"
                  />
                  {handleStatus === 'checking' && <Loader2 size={13} className="spin handle-status" />}
                  {handleStatus === 'ok' && <span className="handle-status ok">available</span>}
                  {handleStatus === 'taken' && <span className="handle-status bad">taken</span>}
                  {handleStatus === 'invalid' && <span className="handle-status bad">3–20 chars</span>}
                </div>
              </label>
              <label className="modal-label">Bio
                <input className="modal-input" value={editBio} onChange={(e) => setEditBio(e.target.value)} placeholder="A short intro" />
              </label>
              <div className="profile-edit-actions">
                <button type="button" className="secondary-btn small" onClick={() => setEditing(false)} disabled={savingProfile}>Cancel</button>
                <button type="button" className="primary-btn small" onClick={() => void saveProfile()} disabled={savingProfile || handleStatus === 'taken' || handleStatus === 'invalid'}>
                  {savingProfile ? <Loader2 size={13} className="spin" /> : <CheckCircle2 size={13} strokeWidth={2} />}
                  <span>{savingProfile ? 'Saving…' : 'Save'}</span>
                </button>
              </div>
            </div>
          )}

          <div className="profile-stats-grid">
            <div className="stat-tile">
              <Layers size={15} strokeWidth={1.75} />
              <strong>{memberSpaces.length}</strong>
              <span>Spaces</span>
            </div>
            <div className="stat-tile">
              <Bookmark size={15} strokeWidth={1.75} />
              <strong>{savedRecords.length}</strong>
              <span>Saved</span>
            </div>
            <div className="stat-tile">
              <Inbox size={15} strokeWidth={1.75} />
              <strong>{pendingCount}</strong>
              <span>Catch-up</span>
            </div>
            <div className="stat-tile">
              <CheckCircle2 size={15} strokeWidth={1.75} />
              <strong>{doneCount}</strong>
              <span>Done</span>
            </div>
          </div>
        </div>

        {backendMode === 'demo' ? (
          <div className="settings-card">
            <div className="settings-card-head">
              <h3>Demo member</h3>
              <span className="tag">Offline</span>
            </div>
            <p className="muted tiny" style={{ marginBottom: 12 }}>
              Switch local member perspective to test isolated Catch-up and Done records.
            </p>
            <div className="demo-member-list">
              {allProfiles.map((member) => {
                const isCurrent = member.id === currentUser.id;
                return (
                  <button
                    key={member.id}
                    type="button"
                    className={`demo-member-btn ${isCurrent ? 'active' : ''}`}
                    onClick={() => onSwitchDemoUser(member.id)}
                  >
                    <Avatar
                      initials={member.initials}
                      tone={member.tone}
                      size="sm"
                      online={member.online}
                    />
                    <span>
                      <strong>{member.name}</strong>
                      <small>{member.handle}</small>
                    </span>
                    {isCurrent && (
                      <span className="status">
                        <UserCheck size={12} strokeWidth={2} /> Active
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="settings-card">
            <div className="settings-card-head">
              <h3>Account</h3>
              <span className="status">
                <ShieldCheck size={12} strokeWidth={2} /> Supabase Auth
              </span>
            </div>
            {isAuthenticated && authModeOverride !== 'recovery' ? (
              <div className="auth-signed-in">
                <p className="muted">
                  Signed in as <strong>{currentUser.name}</strong>.
                </p>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={handleSignOut}
                >
                  <LogOut size={15} strokeWidth={1.8} />
                  <span>Sign out</span>
                </button>
              </div>
            ) : (
              <AuthPanel
                compact
                modeOverride={authModeOverride}
                sessionExpired={sessionExpired}
                onSuccessMessage={onToast}
                onRecoveryComplete={onRecoveryComplete}
              />
            )}
          </div>
        )}
      </div>
    </section>
  );
};
