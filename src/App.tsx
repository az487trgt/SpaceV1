import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search, UserCheck, WifiOff, X } from 'lucide-react';
import {
  ActivityCard,
  ActivitySpace,
  ActivitySpacePermissions,
  ActivityViewMode,
  AttachmentItem,
  ConvoEntry,
  CreateSpaceInput,
  GlobalNavTab,
  MemberActivityStatus,
  MemberPermissionKey,
  MessageRead,
  ParentSpace,
  Profile,
  ReadCursor,
  ReadScope,
  SavedRecord,
  JoinRequest,
  SpaceInvite,
  ShelfSubTab,
  SpacePermissions,
  SpaceSubTab,
} from './types/domain';
import {
  demoProfiles,
  initialActivities,
  initialActivitySpaces,
  initialConvoEntries,
  initialMemberStatuses,
  initialParentSpaces,
  initialSavedRecords,
} from './data/demoData';
import { getBackendMode, isSupabaseConfigured } from './services/supabase/client';
import { getCurrentSession, subscribeToAuthChanges } from './services/authService';
import {
  addSupabaseActivityAttachments,
  addSupabaseActivityComment,
  createAndShareSupabaseActivityInConvo,
  createSupabaseActivitySpace,
  createSupabaseParentSpace,
  deleteSupabaseActivityCard,
  deleteSupabaseActivitySpace,
  deleteSupabaseAttachment,
  deleteSupabaseIdea,
  editSupabaseMessage,
  fetchSupabaseWorkspaceSnapshot,
  postSupabaseActivitySpaceItem,
  postSupabaseConvoActivity,
  postSupabaseConvoIdea,
  postSupabaseConvoMessage,
  softDeleteSupabaseMessage,
  softDeleteActivitySpaceMessage,
  toggleSupabaseActivitySpaceSubscribe,
  toggleSupabaseReaction,
  toggleSupabaseSaveActivity,
  updateSupabaseActivityCard,
  updateSupabaseActivityCardImage,
  updateSupabaseActivitySpaceMedia,
  updateSupabaseActivitySpacePermission,
  updateSupabaseMemberGrant,
  leaveSupabaseSpace,
  updateSupabaseParentSpaceMedia,
  updateSupabaseProfile,
  updateSupabaseSpaceDetails,
  updateSupabaseSpacePermission,
  upsertSupabaseMemberStatus,
  createSupabaseInvite,
  respondToSupabaseInvite,
  revokeSupabaseInvite,
  removeSupabaseMember,
  markSupabaseConvoRead,
  markSupabaseReadCursor,
  submitSupabaseJoinRequest,
  cancelSupabaseJoinRequest,
  resolveSupabaseJoinRequest,
  deleteSupabaseMemberStatus,
  deleteSupabaseParentSpace,
  isSupabaseUsernameAvailable,
  fetchPublicSpaceDirectory,
  getSupabaseInviteInfo,
  getSupabaseInviteByCode,
  InviteInfo,
  fetchSupabaseNotificationPrefs,
  NotificationPreferences,
} from './services/repositories/spaceRepository';
import { PublicSpaceEntry } from './features/spaces/DiscoverySection';
import { uploadSpaceFile, uploadSpaceImage, UploadFileResult } from './services/storageService';
import { SpaceMediaPatch } from './components/SpaceMediaModal';
import {
  createTypingBroadcaster,
  subscribeToSpaceRealtime,
} from './services/realtimeService';
import { useReducedMotion } from './hooks/useReducedMotion';
import { formatCurrentClockTime } from './utils/time';
import { pickToneForName } from './utils/thumbnail';
import { hasMemberPermission, isSpaceOwner } from './utils/spacePermissions';
import { openExternal } from './utils/external';
import { AuthPanel, AuthScreenMode } from './components/AuthPanel';
import { Avatar } from './components/Avatar';
import { DotEmblem } from './components/DotEmblem';
import { BottomNav } from './components/BottomNav';
import { ShareNewActivityPayload } from './components/ConvoComposer';
import { CreateSpaceModal } from './components/CreateSpaceModal';
import { OpeningPrologue } from './components/OpeningPrologue';
import { SkeletonLoader } from './components/SkeletonLoader';
import { Toast } from './components/Toast';
import { ParentSpacesView } from './features/spaces/ParentSpacesView';
import { ParentSpaceShell } from './features/spaces/ParentSpaceShell';
import {
  ActivitySpaceView,
  PublishActivityPayload,
} from './features/activity-spaces/ActivitySpaceView';
import { ActivityDetailView } from './features/activity-spaces/ActivityDetailView';
import { ShelfView } from './features/shelf/ShelfView';
import { MilkyWayView } from './features/milkyway/MilkyWayView';
import { MilkyWayActivityView } from './features/milkyway/MilkyWayActivityView';
import { MilkyWayListsView } from './features/milkyway/MilkyWayListsView';
import { MilkyWayComposeModal } from './features/milkyway/MilkyWayComposeModal';
import { MilkyWayActivity } from './types/milkyWay';
import { deleteMilkyWayActivity } from './services/repositories/milkyWayRepository';
import { ProfileView } from './features/profile/ProfileView';
import { SettingsView } from './features/settings/SettingsView';

type AppRoute =
  | { kind: 'spaces' }
  | { kind: 'parent-space'; parentSpaceId: string; tab: SpaceSubTab }
  | {
      kind: 'activity-space';
      parentSpaceId: string;
      activitySpaceId: string;
      mode: ActivityViewMode;
    }
  | { kind: 'activity-detail'; activityId: string; returnTo: AppRoute }
  | { kind: 'milkyway' }
  | { kind: 'milkyway-activity'; activityId: string; returnTo: AppRoute }
  | { kind: 'milkyway-saved' }
  | { kind: 'milkyway-created' }
  | { kind: 'milkyway-hidden' }
  | { kind: 'shelf'; tab: ShelfSubTab }
  | { kind: 'profile' }
  | { kind: 'settings' };

const ROUTE_STORAGE_KEY = 'space.route.v1';
const PROLOGUE_SEEN_KEY = 'space.prologue.seen.v1';
const SESSION_FLAG_KEY = 'space.session.v1';

function isAppRoute(value: unknown): value is AppRoute {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  switch (r.kind) {
    case 'spaces':
    case 'milkyway':
    case 'milkyway-saved':
    case 'milkyway-created':
    case 'milkyway-hidden':
    case 'profile':
    case 'settings':
      return true;
    case 'shelf':
      return r.tab === 'saved' || r.tab === 'catchup' || r.tab === 'done' || r.tab === 'requests';
    case 'parent-space':
      return typeof r.parentSpaceId === 'string' &&
        (r.tab === 'activities' || r.tab === 'convo' || r.tab === 'settings');
    case 'activity-space':
      return typeof r.parentSpaceId === 'string' && typeof r.activitySpaceId === 'string' &&
        (r.mode === 'feed' || r.mode === 'activities' || r.mode === 'shelf');
    case 'activity-detail':
      return typeof r.activityId === 'string' && isAppRoute(r.returnTo);
    case 'milkyway-activity':
      return typeof r.activityId === 'string' && isAppRoute(r.returnTo);
    default:
      return false;
  }
}

function restoreStoredRoute(): AppRoute {
  try {
    // sessionStorage survives refreshes but NOT app/browser restarts —
    // it acts as the "same session" discriminator:
    //   • flag absent  → cold start → always begin at Spaces home
    //   • flag present → refresh within a session → restore last route
    const isNewSession = !sessionStorage.getItem(SESSION_FLAG_KEY);
    sessionStorage.setItem(SESSION_FLAG_KEY, '1');
    if (isNewSession) {
      localStorage.removeItem(ROUTE_STORAGE_KEY);
      sessionStorage.removeItem(ROUTE_STORAGE_KEY);
      return { kind: 'spaces' };
    }
    const raw =
      localStorage.getItem(ROUTE_STORAGE_KEY) ??
      sessionStorage.getItem(ROUTE_STORAGE_KEY);
    if (!raw) return { kind: 'spaces' };
    const parsed: unknown = JSON.parse(raw);
    return isAppRoute(parsed) ? parsed : { kind: 'spaces' };
  } catch {
    return { kind: 'spaces' };
  }
}

export function App() {
  const systemReducedMotion = useReducedMotion();
  const [reducedMotionOverride, setReducedMotionOverride] = useState<boolean | null>(null);
  const [uiScale, setUiScale] = useState(1);
  const [milkyWayCompose, setMilkyWayCompose] = useState<
    { mode: 'create' } | { mode: 'edit'; activity: MilkyWayActivity } | null
  >(null);
  const reducedMotion = reducedMotionOverride ?? systemReducedMotion;

  const backendMode = getBackendMode();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(() => isSupabaseConfigured());
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [authModeOverride, setAuthModeOverride] = useState<AuthScreenMode | null>(null);
  const hadSessionRef = useRef(false);

  const [showPrologue, setShowPrologue] = useState(() => {
    try {
      return !localStorage.getItem(PROLOGUE_SEEN_KEY);
    } catch {
      return true;
    }
  });
  const [route, setRoute] = useState<AppRoute>(restoreStoredRoute);

  // Persist the current view so reloads AND app restarts return
  // to the same section.
  useEffect(() => {
    try {
      localStorage.setItem(ROUTE_STORAGE_KEY, JSON.stringify(route));
      sessionStorage.removeItem(ROUTE_STORAGE_KEY);
    } catch {
      // storage unavailable — navigation still works in-memory
    }
  }, [route]);

  // Remember the deepest space-context route so the bottom-nav
  // "Spaces" tab can resume where the member actually was instead
  // of dumping them on the directory home.
  const lastSpaceRouteRef = useRef<AppRoute | null>(
    route.kind === 'spaces' ||
      route.kind === 'parent-space' ||
      route.kind === 'activity-space' ||
      route.kind === 'activity-detail'
      ? route
      : null
  );
  useEffect(() => {
    // Track the last route inside the Spaces section — the directory
    // home counts too, so Spaces tab returns to wherever the member
    // last was in this section (home OR inside a space).
    if (
      route.kind === 'spaces' ||
      route.kind === 'parent-space' ||
      route.kind === 'activity-space' ||
      route.kind === 'activity-detail'
    ) {
      lastSpaceRouteRef.current = route;
    }
  }, [route]);

  // Validation effect is declared after the workspace state below.

  const [profiles, setProfiles] = useState<Profile[]>(demoProfiles);
  const [currentUserId, setCurrentUserId] = useState<string>('az');

  const [parentSpaces, setParentSpaces] = useState<ParentSpace[]>(initialParentSpaces);
  const [activitySpaces, setActivitySpaces] = useState<ActivitySpace[]>(
    initialActivitySpaces
  );
  const [activities, setActivities] = useState<ActivityCard[]>(initialActivities);

  // Once workspace data loads, drop restored routes that point at
  // deleted or inaccessible Spaces/Activities.
  useEffect(() => {
    if (workspaceLoading || parentSpaces.length === 0) return;
    setRoute((prev) => {
      if (prev.kind === 'parent-space' &&
          !parentSpaces.some((p) => p.id === prev.parentSpaceId)) {
        return { kind: 'spaces' };
      }
      if (prev.kind === 'activity-space') {
        const ok =
          parentSpaces.some((p) => p.id === prev.parentSpaceId) &&
          activitySpaces.some(
            (a) => a.id === prev.activitySpaceId && a.parentSpaceId === prev.parentSpaceId
          );
        if (!ok) return { kind: 'spaces' };
      }
      if (prev.kind === 'activity-detail' &&
          !activities.some((a) => a.id === prev.activityId)) {
        return { kind: 'spaces' };
      }
      return prev;
    });
  }, [workspaceLoading, parentSpaces, activitySpaces, activities]);
  const [convoEntries, setConvoEntries] = useState<ConvoEntry[]>(initialConvoEntries);
  const [memberStatuses, setMemberStatuses] = useState<MemberActivityStatus[]>(
    initialMemberStatuses
  );
  const [savedRecords, setSavedRecords] = useState<SavedRecord[]>(initialSavedRecords);
  const [spaceInvites, setSpaceInvites] = useState<SpaceInvite[]>([]);
  const [readCursors, setReadCursors] = useState<ReadCursor[]>([]);
  const [messageReads, setMessageReads] = useState<MessageRead[]>([]);
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [publicSpaces, setPublicSpaces] = useState<PublicSpaceEntry[]>([]);
  const [initialInviteValue, setInitialInviteValue] = useState<string | undefined>(undefined);

  const [typingNames, setTypingNames] = useState<string[]>([]);
  const typingBroadcasterRef = useRef<{ notifyTyping: () => void; cleanup: () => void } | null>(
    null
  );

  const [createModal, setCreateModal] = useState<
    null | { mode: 'parent' } | { mode: 'activity'; parentSpaceId: string }
  >(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [toastMessage, setToastMessage] = useState('');

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((cur) => (cur === msg ? '' : cur));
    }, 2400);
  }, []);

  // ── Notification delivery (personal prefs from migration 026) ──
  const notifPrefsRef = useRef<NotificationPreferences | null>(null);
  const contentRef = useRef<{
    convo: ConvoEntry[];
    acts: ActivityCard[];
  } | null>(null);
  const lookupRef = useRef<{
    parentName: Map<string, string>;
    asParent: Map<string, string>;
    actTitle: Map<string, string>;
    profileName: Map<string, string>;
  }>({ parentName: new Map(), asParent: new Map(), actTitle: new Map(), profileName: new Map() });

  useEffect(() => {
    lookupRef.current = {
      parentName: new Map(parentSpaces.map((p) => [p.id, p.name])),
      asParent: new Map(activitySpaces.map((a) => [a.id, a.parentSpaceId])),
      actTitle: new Map(activities.map((a) => [a.id, a.title])),
      profileName: new Map(profiles.map((p) => [p.id, p.name])),
    };
  }, [parentSpaces, activitySpaces, activities, profiles]);

  useEffect(() => {
    if (backendMode !== 'supabase' || !isAuthenticated || !currentUserId) return;
    let alive = true;
    fetchSupabaseNotificationPrefs(currentUserId)
      .then((p) => {
        if (alive) notifPrefsRef.current = p;
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [backendMode, isAuthenticated, currentUserId]);

  type WorkspaceSnapshot = Awaited<ReturnType<typeof fetchSupabaseWorkspaceSnapshot>>;

  // Diff a fresh snapshot against the previous one and toast for
  // genuinely new content only. First load is silent (baseline).
  const notifyFromSnapshot = useCallback(
    (snap: WorkspaceSnapshot, uid: string) => {
      const slim = { convo: snap.convoEntries, acts: snap.activities };
      const prev = contentRef.current;
      contentRef.current = slim;
      const prefs = notifPrefsRef.current;
      if (!prev || !prefs?.globalEnabled) return;

      const lk = lookupRef.current;
      const muted = (parentSpaceId?: string) =>
        !!parentSpaceId && prefs.spaceMutes.includes(parentSpaceId);
      const authorName = (id: string) => lk.profileName.get(id) ?? 'Someone';
      const parentName = (pid?: string) => (pid ? lk.parentName.get(pid) ?? 'a Space' : 'a Space');

      // New Convo messages
      if (prefs.convoMessages) {
        const prevIds = new Set(prev.convo.map((e) => e.id));
        for (const e of snap.convoEntries) {
          if (prevIds.has(e.id) || e.authorId === uid || muted(e.parentSpaceId)) continue;
          showToast(`New message in ${parentName(e.parentSpaceId)}`);
        }
      }

      // New shared Activities + new comments
      const prevActsById = new Map(prev.acts.map((a) => [a.id, a]));
      for (const a of snap.activities) {
        const parentSpaceId = lk.asParent.get(a.activitySpaceId);
        if (a.authorId !== uid && !muted(parentSpaceId)) {
          if (prefs.newActivities && a.kind === 'activity' && !prevActsById.has(a.id)) {
            showToast(`New activity in ${parentName(parentSpaceId)}`);
          }
          if (prefs.activityComments) {
            const prevComments = new Set(
              (prevActsById.get(a.id)?.comments ?? []).map((c) => c.id)
            );
            const fresh = a.comments.filter(
              (c) => !prevComments.has(c.id) && c.authorId !== uid
            );
            if (fresh.length > 0) {
              showToast(
                `${authorName(fresh[0].authorId)} commented on "${lk.actTitle.get(a.id) ?? 'an activity'}"`
              );
            }
          }
        }
      }
    },
    [showToast]
  );

  const refreshSupabaseData = useCallback(
    async (uid: string, showLoader = false) => {
      if (showLoader) setWorkspaceLoading(true);
      try {
        const snapshot = await fetchSupabaseWorkspaceSnapshot(uid);
        notifyFromSnapshot(snapshot, uid);
        if (snapshot.profiles.length > 0) setProfiles(snapshot.profiles);
        setParentSpaces(snapshot.parentSpaces);
        setActivitySpaces(snapshot.activitySpaces);
        setActivities(snapshot.activities);
        setConvoEntries(snapshot.convoEntries);
        setMemberStatuses(snapshot.memberStatuses);
        setSavedRecords(snapshot.savedRecords);
        setSpaceInvites(snapshot.spaceInvites);
        setJoinRequests(snapshot.joinRequests);
        setReadCursors(snapshot.readCursors);
        setMessageReads(snapshot.messageReads);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to load workspace from Supabase';
        if (/jwt|expired|invalid|token/i.test(msg)) {
          setSessionExpired(true);
          setIsAuthenticated(false);
        }
        showToast(msg);
      } finally {
        if (showLoader) setWorkspaceLoading(false);
      }
    },
    [showToast, notifyFromSnapshot]
  );

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setAuthLoading(false);
      return;
    }

    void getCurrentSession()
      .then((session) => {
        if (session?.user) {
          hadSessionRef.current = true;
          setSessionExpired(false);
          setIsAuthenticated(true);
          setCurrentUserId(session.user.id);
          void refreshSupabaseData(session.user.id, true);
        }
      })
      .catch(() => {
        setSessionExpired(true);
      })
      .finally(() => {
        setAuthLoading(false);
      });

    const unsubscribe = subscribeToAuthChanges((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setAuthModeOverride('recovery');
      }
      if (session?.user) {
        hadSessionRef.current = true;
        setSessionExpired(false);
        setIsAuthenticated(true);
        setCurrentUserId(session.user.id);
        void refreshSupabaseData(session.user.id, true);
      } else {
        setIsAuthenticated(false);
        if (event === 'SIGNED_OUT' && hadSessionRef.current) {
          hadSessionRef.current = false;
        } else if (event === 'TOKEN_REFRESHED' && !session) {
          setSessionExpired(true);
        }
      }
    });

    return unsubscribe;
  }, [refreshSupabaseData]);

  const activeParentSpaceId = useMemo(() => {
    if (route.kind === 'parent-space' || route.kind === 'activity-space') {
      return route.parentSpaceId;
    }
    return parentSpaces[0]?.id ?? '';
  }, [route, parentSpaces]);

  useEffect(() => {
    if (!isSupabaseConfigured() || !isAuthenticated || !activeParentSpaceId) {
      return;
    }
    // Catch up on anything that changed while this Space was not
    // open — Realtime only delivers events after subscribing, so
    // entering a Space must trigger one silent refresh.  This is
    // what made messages appear only after the viewer sent one.
    void refreshSupabaseData(currentUserId, false);
    const unsubscribe = subscribeToSpaceRealtime(activeParentSpaceId, currentUserId, {
      onWorkspaceSync: () => void refreshSupabaseData(currentUserId, false),
    });
    // Polling fallback: guarantees eventual consistency even if the
    // Realtime channel fails silently or an event is missed.
    const poll = window.setInterval(() => {
      void refreshSupabaseData(currentUserId, false);
    }, 20000);
    return () => {
      window.clearInterval(poll);
      unsubscribe();
    };
  }, [isAuthenticated, activeParentSpaceId, currentUserId, refreshSupabaseData]);

  const currentUser = useMemo<Profile>(() => {
    return (
      profiles.find((p) => p.id === currentUserId) ?? {
        id: currentUserId,
        name: 'Member',
        handle: '@member',
        initials: 'M',
        tone: 'slate',
        online: true,
      }
    );
  }, [profiles, currentUserId]);

  // Interface scaling — applied via CSS zoom (works in WebView2,
  // browsers and Android WebView); persisted per user in profiles.
  useEffect(() => {
    const scale = currentUser.uiScale ?? 1;
    setUiScale(scale);
    document.documentElement.style.zoom = String(scale);
    return () => {
      document.documentElement.style.zoom = '';
    };
  }, [currentUser.uiScale]);

  const handleDeleteMilkyWayActivity = async (activityId: string, returnTo: AppRoute) => {
    try {
      await deleteMilkyWayActivity(activityId);
      showToast('Activity deleted');
      setRoute(returnTo);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete activity');
    }
  };

  const handleUiScaleChange = (scale: number) => {
    const clamped = Math.min(1.3, Math.max(0.8, scale));
    setUiScale(clamped);
    document.documentElement.style.zoom = String(clamped);
    if (backendMode === 'supabase' && isAuthenticated) {
      void updateSupabaseProfile(currentUserId, { uiScale: clamped }).catch(() => {});
    }
  };

  const typingScopeKey = useMemo(() => {
    if (route.kind === 'parent-space' && route.tab === 'convo') {
      return `convo-${route.parentSpaceId}`;
    }
    if (route.kind === 'activity-space' && route.mode === 'feed') {
      return `activity-${route.activitySpaceId}`;
    }
    return '';
  }, [route]);

  useEffect(() => {
    setTypingNames([]);
    if (!typingScopeKey || !isSupabaseConfigured() || !isAuthenticated) {
      typingBroadcasterRef.current = null;
      return;
    }

    const broadcaster = createTypingBroadcaster(
      typingScopeKey,
      currentUserId,
      currentUser.name,
      setTypingNames
    );
    typingBroadcasterRef.current = broadcaster;

    return () => {
      broadcaster.cleanup();
      typingBroadcasterRef.current = null;
    };
  }, [typingScopeKey, isAuthenticated, currentUserId, currentUser.name]);

  const myStatuses = useMemo(
    () => memberStatuses.filter((s) => s.userId === currentUserId),
    [memberStatuses, currentUserId]
  );

  const mySaved = useMemo(
    () => savedRecords.filter((s) => s.userId === currentUserId),
    [savedRecords, currentUserId]
  );

  // Shelf badge: actionable incoming items only — pending invitations
  // addressed to me + pending join requests I may review.
  const shelfBadgeCount = useMemo(() => {
    const now = Date.now();
    const invites = spaceInvites.filter(
      (i) =>
        i.inviteeId === currentUserId &&
        !i.response &&
        !i.revokedAt &&
        (!i.expiresAt || new Date(i.expiresAt).getTime() > now)
    ).length;
    const reviewable = new Set(
      parentSpaces
        .filter((sp) => {
          const role = sp.roles[currentUserId];
          if (role === 'owner') return true;
          if (role !== 'admin') return false;
          const perms = sp.memberPermissions?.[currentUserId] ?? [];
          return perms.includes('review_join_requests');
        })
        .map((sp) => sp.id)
    );
    const requests = joinRequests.filter(
      (r) => r.status === 'pending' && reviewable.has(r.spaceId) && r.userId !== currentUserId
    ).length;
    return invites + requests;
  }, [spaceInvites, joinRequests, parentSpaces, currentUserId]);

  // ── Unread activity indicators (per-member read cursors) ──────────
  const isSupabase = backendMode === 'supabase';

  const cursorFor = useCallback(
    (scope: ReadScope, refId: string): string =>
      readCursors.find((c) => c.scope === scope && c.refId === refId)?.lastReadAt ?? '',
    [readCursors]
  );

  const markRead = useCallback(
    (scope: ReadScope, refId: string) => {
      if (!isSupabase || !currentUserId) return;
      const iso = new Date().toISOString();
      setReadCursors((prev) => [
        ...prev.filter((c) => !(c.scope === scope && c.refId === refId)),
        { userId: currentUserId, scope, refId, lastReadAt: iso },
      ]);
      void markSupabaseReadCursor(currentUserId, scope, refId).catch(() => {});
    },
    [isSupabase, currentUserId]
  );

  // Viewing a Convo tab marks that Space's Convo read; viewing an
  // Activity Space feed/activities mode marks only that scope.
  // Opening a Parent Space or Activity Detail clears nothing.
  useEffect(() => {
    if (route.kind === 'parent-space' && route.tab === 'convo') {
      markRead('convo', route.parentSpaceId);
      // Read receipts: viewing the Convo marks every visible
      // message as read by this member (own messages excluded
      // inside the RPC).
      if (isSupabase) void markSupabaseConvoRead(route.parentSpaceId).catch(() => {});
    } else if (route.kind === 'activity-space') {
      // Entering an Activity Space marks BOTH scopes read for this
      // member only: shared activities AND feed discussion. New
      // content arriving after entry is still tracked normally.
      markRead('as_feed', route.activitySpaceId);
      markRead('as_activities', route.activitySpaceId);
    } else if (route.kind === 'activity-detail') {
      const act = activities.find((a) => a.id === route.activityId);
      if (act) {
        markRead('as_feed', act.activitySpaceId);
        markRead('as_activities', act.activitySpaceId);
      }
    }
  }, [route, markRead, isSupabase, activities]);

  // Convo read receipts: messageId → profiles of members who read it
  // (sender excluded — a member never "reads" their own message).
  const convoReaders = useMemo(() => {
    const map: Record<string, Profile[]> = {};
    if (!isSupabase) return map;
    const byMessage = new Map<string, MessageRead[]>();
    for (const r of messageReads) {
      const arr = byMessage.get(r.messageId) ?? [];
      arr.push(r);
      byMessage.set(r.messageId, arr);
    }
    for (const [msgId, reads] of byMessage) {
      const entry = convoEntries.find((e) => e.id === msgId);
      if (!entry) continue;
      const readers = reads
        .filter((r) => r.userId !== entry.authorId)
        .map((r) => profiles.find((p) => p.id === r.userId))
        .filter((p): p is Profile => Boolean(p));
      if (readers.length > 0) map[msgId] = readers;
    }
    return map;
  }, [isSupabase, messageReads, convoEntries, profiles]);

  const unreadByActivitySpace = useMemo(() => {
    const map: Record<string, { feed: number; comments: number; activities: number }> = {};
    if (!isSupabase) return map;
    for (const as of activitySpaces) {
      const feedCursor = cursorFor('as_feed', as.id);
      const actCursor = cursorFor('as_activities', as.id);
      const asCards = activities.filter((a) => a.activitySpaceId === as.id);
      // Convo/discussion = new feed posts (kind 'message').
      const feed = asCards.reduce(
        (n, a) =>
          n +
          (a.kind === 'message' &&
          a.authorId !== currentUserId &&
          (!feedCursor || a.createdAtIso > feedCursor)
            ? 1
            : 0),
        0
      );
      // Comments = new comments on any card in this space.
      const comments = asCards.reduce(
        (n, a) =>
          n +
          a.comments.filter(
            (cm) =>
              cm.authorId !== currentUserId &&
              (!feedCursor || (cm.createdAtIso ?? '') > feedCursor)
          ).length,
        0
      );
      // Shared activities = kind 'activity' cards only.
      const acts = asCards.filter(
        (a) =>
          a.kind === 'activity' &&
          a.authorId !== currentUserId &&
          (!actCursor || a.createdAtIso > actCursor)
      ).length;
      if (feed > 0 || comments > 0 || acts > 0)
        map[as.id] = { feed, comments, activities: acts };
    }
    return map;
  }, [isSupabase, activitySpaces, activities, cursorFor, currentUserId]);

  const convoUnreadBySpace = useMemo(() => {
    const map: Record<string, number> = {};
    if (!isSupabase) return map;
    for (const sp of parentSpaces) {
      const cursor = cursorFor('convo', sp.id);
      const n = convoEntries.filter(
        (e) =>
          e.parentSpaceId === sp.id &&
          e.authorId !== currentUserId &&
          (!cursor || e.createdAtIso > cursor)
      ).length;
      if (n > 0) map[sp.id] = n;
    }
    return map;
  }, [isSupabase, parentSpaces, convoEntries, cursorFor, currentUserId]);

  const spaceUnreads = useMemo(() => {
    const map: Record<string, { convo: number; activities: number }> = {};
    for (const sp of parentSpaces) {
      const convo = convoUnreadBySpace[sp.id] ?? 0;
      const activities = activitySpaces
        .filter((a) => a.parentSpaceId === sp.id)
        .reduce((n, a) => {
          const u = unreadByActivitySpace[a.id];
          return n + (u ? u.feed + u.activities : 0);
        }, 0);
      if (convo > 0 || activities > 0) map[sp.id] = { convo, activities };
    }
    return map;
  }, [parentSpaces, activitySpaces, convoUnreadBySpace, unreadByActivitySpace]);

  const activeGlobalTab: GlobalNavTab = useMemo(() => {
    if (route.kind === 'milkyway' || route.kind === 'milkyway-activity' ||
        route.kind === 'milkyway-saved' || route.kind === 'milkyway-created' ||
        route.kind === 'milkyway-hidden') return 'milkyway';
    if (route.kind === 'shelf') return 'shelf';
    if (route.kind === 'profile') return 'profile';
    if (route.kind === 'settings') return 'settings';
    return 'spaces';
  }, [route.kind]);

  const handleGlobalNavSelect = (tab: GlobalNavTab) => {
    setSearchOpen(false);
    setSearchQuery('');
    if (tab === 'spaces') {
      // Resume the last open Space/Activity Space when one exists;
      // the directory is still reachable via in-space navigation.
      setRoute(lastSpaceRouteRef.current ?? { kind: 'spaces' });
    } else if (tab === 'milkyway') {
      setRoute({ kind: 'milkyway' });
    } else if (tab === 'shelf') setRoute({ kind: 'shelf', tab: 'catchup' });
    else if (tab === 'profile') setRoute({ kind: 'profile' });
    else setRoute({ kind: 'settings' });
  };

  const handleCreateParentSpace = async (input: CreateSpaceInput) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      const createdId = await createSupabaseParentSpace(currentUserId, input);
      await refreshSupabaseData(currentUserId);
      setRoute({ kind: 'parent-space', parentSpaceId: createdId, tab: 'activities' });
      showToast('Space created');
      return;
    }

    const newId = `sp-${Date.now()}`;
    const newSpace: ParentSpace = {
      id: newId,
      name: input.name,
      description: input.description ?? '',
      thumbnailUrl: input.thumbnailUrl ?? null,
      coverUrl: input.coverUrl ?? null,
      tone: input.tone ?? pickToneForName(input.name),
      visibility: input.visibility ?? 'private',
      createdBy: currentUserId,
      createdAt: new Date().toISOString(),
      memberIds: [currentUserId, 'hazel'].filter((v, i, arr) => arr.indexOf(v) === i),
      roles: {
        [currentUserId]: 'owner',
        hazel: 'member',
      },
      permissions: {
        sendMessages: true,
        shareImages: true,
        uploadFiles: true,
        shareLinks: true,
        createActivitySpaces: true,
        inviteMembers: true,
        publishActivityCards: true,
        publishFollowableCards: true,
      },
    };
    setParentSpaces((prev) => [...prev, newSpace]);
    setRoute({ kind: 'parent-space', parentSpaceId: newId, tab: 'activities' });
    showToast('Space created locally');
  };

  const handleCreateActivitySpace = async (
    parentSpaceId: string,
    input: CreateSpaceInput
  ) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      const createdId = await createSupabaseActivitySpace(
        currentUserId,
        parentSpaceId,
        input
      );
      await refreshSupabaseData(currentUserId);
      setRoute({
        kind: 'activity-space',
        parentSpaceId,
        activitySpaceId: createdId,
        mode: 'feed',
      });
      showToast('Activity Space created');
      return;
    }

    const newId = `actsp-${Date.now()}`;
    const parent = parentSpaces.find((p) => p.id === parentSpaceId);
    const newActSpace: ActivitySpace = {
      id: newId,
      parentSpaceId,
      name: input.name,
      description: input.description || 'Activity Space',
      icon: '◈',
      tone: input.tone ?? pickToneForName(input.name),
      thumbnailUrl: input.thumbnailUrl ?? null,
      coverUrl: input.coverUrl ?? null,
      coverPreset: 'abstract',
      preview: input.description || 'New Activity Space',
      lastBy: currentUser.name,
      lastTime: 'Just now',
      memberCount: parent?.memberIds.length ?? 2,
      subscribed: false,
      permissions: {
        membersCanPost: true,
        membersCanPublishActivities: true,
        membersCanUpload: true,
        requireApprovalForFollowable: false,
      },
    };
    setActivitySpaces((prev) => [newActSpace, ...prev]);
    setRoute({
      kind: 'activity-space',
      parentSpaceId,
      activitySpaceId: newId,
      mode: 'feed',
    });
    showToast('Activity Space created locally');
  };

  const handleSendConvoMessage = async (parentSpaceId: string, text: string) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await postSupabaseConvoMessage(currentUserId, parentSpaceId, text);
        await refreshSupabaseData(currentUserId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to send message');
      }
      return;
    }

    const entry: ConvoEntry = {
      id: `cm-${Date.now()}`,
      parentSpaceId,
      type: 'message',
      authorId: currentUserId,
      authorName: currentUser.name,
      timestamp: formatCurrentClockTime(),
      createdAtIso: new Date().toISOString(),
      text,
      reactionUserIds: [],
    };
    setConvoEntries((prev) => [...prev, entry]);
  };

  const handleShareExistingActivityInConvo = async (
    parentSpaceId: string,
    activityId: string
  ) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await postSupabaseConvoActivity(currentUserId, parentSpaceId, activityId);
        await refreshSupabaseData(currentUserId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to share activity');
      }
      return;
    }

    const entry: ConvoEntry = {
      id: `cm-${Date.now()}`,
      parentSpaceId,
      type: 'activity',
      authorId: currentUserId,
      authorName: currentUser.name,
      timestamp: formatCurrentClockTime(),
      createdAtIso: new Date().toISOString(),
      activityId,
      reactionUserIds: [],
    };
    setConvoEntries((prev) => [...prev, entry]);
  };

  const handleCreateAndShareActivityInConvo = async (
    parentSpaceId: string,
    payload: ShareNewActivityPayload
  ) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await createAndShareSupabaseActivityInConvo(currentUserId, parentSpaceId, payload);
        await refreshSupabaseData(currentUserId);
        showToast('Activity shared in Convo');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to share activity');
      }
      return;
    }

    const newActivityId = `act-${Date.now()}`;
    const nowTime = formatCurrentClockTime();
    const nowIso = new Date().toISOString();

    const newCard: ActivityCard = {
      id: newActivityId,
      parentSpaceId,
      activitySpaceId: payload.activitySpaceId,
      title: payload.title,
      description: payload.description,
      authorId: currentUserId,
      authorName: currentUser.name,
      timestamp: nowTime,
      createdAtIso: nowIso,
      kind: 'activity',
      attachments: [],
      links: [],
      followable: payload.followable,
      reactionUserIds: [],
      comments: [],
    };

    const convoItem: ConvoEntry = {
      id: `cm-${Date.now() + 1}`,
      parentSpaceId,
      type: 'activity',
      authorId: currentUserId,
      authorName: currentUser.name,
      timestamp: nowTime,
      createdAtIso: nowIso,
      activityId: newActivityId,
      reactionUserIds: [],
    };

    setActivities((prev) => [...prev, newCard]);
    setActivitySpaces((prev) =>
      prev.map((sp) =>
        sp.id === payload.activitySpaceId
          ? {
              ...sp,
              preview: `${currentUser.name}: ${payload.title}`,
              lastBy: currentUser.name,
              lastTime: 'Just now',
            }
          : sp
      )
    );
    setConvoEntries((prev) => [...prev, convoItem]);
    showToast('Activity shared in Convo');
  };

  const handleShareIdeaInConvo = async (
    parentSpaceId: string,
    title: string,
    description: string
  ) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await postSupabaseConvoIdea(currentUserId, parentSpaceId, title, description);
        await refreshSupabaseData(currentUserId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to post idea');
      }
      return;
    }

    const nowTime = formatCurrentClockTime();
    const nowIso = new Date().toISOString();
    const ideaId = `idea-${Date.now()}`;
    const entry: ConvoEntry = {
      id: `cm-${Date.now()}`,
      parentSpaceId,
      type: 'idea',
      authorId: currentUserId,
      authorName: currentUser.name,
      timestamp: nowTime,
      createdAtIso: nowIso,
      idea: {
        id: ideaId,
        parentSpaceId,
        title,
        description,
        publisherId: currentUserId,
        publisherName: currentUser.name,
        timestamp: nowTime,
        createdAtIso: nowIso,
        reactionUserIds: [],
      },
      reactionUserIds: [],
    };
    setConvoEntries((prev) => [...prev, entry]);
  };

  const handleToggleConvoEmojiReaction = async (
    entryId: string,
    emoji: string,
    alreadyReacted: boolean
  ) => {
    const target = convoEntries.find((e) => e.id === entryId);
    if (!target || target.type !== 'message') return;
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await toggleSupabaseReaction(
          currentUserId,
          target.parentSpaceId,
          'message',
          target.id,
          alreadyReacted,
          emoji
        );
        await refreshSupabaseData(currentUserId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update reaction');
      }
      return;
    }
    showToast('Reactions require Supabase backend');
  };

  const handleToggleFeedEmojiReaction = async (
    cardId: string,
    parentSpaceId: string,
    emoji: string,
    alreadyReacted: boolean
  ) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await toggleSupabaseReaction(
          currentUserId,
          parentSpaceId,
          'activity_card',
          cardId,
          alreadyReacted,
          emoji
        );
        await refreshSupabaseData(currentUserId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update reaction');
      }
      return;
    }
    showToast('Reactions require Supabase backend');
  };

  const handleEditFeedMessage = async (cardId: string, text: string) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await updateSupabaseActivityCard(cardId, { description: text });
        await refreshSupabaseData(currentUserId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not edit message');
      }
      return;
    }
    showToast('Editing requires Supabase backend');
  };

  const handleDeleteFeedMessage = async (cardId: string) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        const card = activities.find((c) => c.id === cardId);
        if (card?.kind === 'message') {
          await softDeleteActivitySpaceMessage(cardId);
        } else {
          await deleteSupabaseActivityCard(cardId);
        }
        await refreshSupabaseData(currentUserId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not delete message');
      }
      return;
    }
    showToast('Deleting requires Supabase backend');
  };

  const handleToggleConvoReaction = async (entryId: string) => {
    const target = convoEntries.find((e) => e.id === entryId);
    if (!target) return;
    const currentlyLiked = target.reactionUserIds.includes(currentUserId);

    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        const targetType = target.type === 'idea' && target.idea ? 'idea' : 'message';
        const targetId = target.type === 'idea' && target.idea ? target.idea.id : target.id;
        await toggleSupabaseReaction(
          currentUserId,
          target.parentSpaceId,
          targetType,
          targetId,
          currentlyLiked
        );
        await refreshSupabaseData(currentUserId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update reaction');
      }
      return;
    }

    setConvoEntries((prev) =>
      prev.map((entry) => {
        if (entry.id !== entryId) return entry;
        const nextIds = currentlyLiked
          ? entry.reactionUserIds.filter((id) => id !== currentUserId)
          : [...entry.reactionUserIds, currentUserId];
        return {
          ...entry,
          reactionUserIds: nextIds,
          idea: entry.idea ? { ...entry.idea, reactionUserIds: nextIds } : undefined,
        };
      })
    );
  };

  const handleSimulateIncomingConvo = (parentSpaceId: string) => {
    const parent = parentSpaces.find((p) => p.id === parentSpaceId);
    const otherId =
      parent?.memberIds.find((id) => id !== currentUserId) ??
      (currentUserId === 'az' ? 'hazel' : 'az');
    const otherProfile = profiles.find((p) => p.id === otherId) ?? demoProfiles[1];

    const sampleTexts = [
      'Just checked the notes — makes a lot more sense now.',
      'Are we planning to review the next section later tonight?',
      'Added a quick reflection while reading.',
      'Let me know when you want to go through the open questions.',
    ];
    const text = sampleTexts[Math.floor(Math.random() * sampleTexts.length)];

    setTypingNames([otherProfile.name]);
    window.setTimeout(() => {
      setTypingNames([]);
      const incoming: ConvoEntry = {
        id: `cm-sim-${Date.now()}`,
        parentSpaceId,
        type: 'message',
        authorId: otherProfile.id,
        authorName: otherProfile.name,
        timestamp: formatCurrentClockTime(),
        createdAtIso: new Date().toISOString(),
        text,
        reactionUserIds: [],
      };
      setConvoEntries((prev) => [...prev, incoming]);
    }, reducedMotion ? 120 : 520);
  };

  const handleSendActivitySpaceMessage = async (
    parentSpaceId: string,
    activitySpaceId: string,
    text: string
  ) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await postSupabaseActivitySpaceItem(currentUserId, parentSpaceId, activitySpaceId, {
          kind: 'message',
          title: text,
          description: text,
          followable: false,
        });
        await refreshSupabaseData(currentUserId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to send message');
      }
      return;
    }

    const msg: ActivityCard = {
      id: `m-${Date.now()}`,
      parentSpaceId,
      activitySpaceId,
      title: text,
      description: text,
      authorId: currentUserId,
      authorName: currentUser.name,
      timestamp: formatCurrentClockTime(),
      createdAtIso: new Date().toISOString(),
      kind: 'message',
      attachments: [],
      links: [],
      followable: false,
      reactionUserIds: [],
      comments: [],
    };
    setActivities((prev) => [...prev, msg]);
    setActivitySpaces((prev) =>
      prev.map((sp) =>
        sp.id === activitySpaceId
          ? {
              ...sp,
              preview: `${currentUser.name}: ${text}`,
              lastBy: currentUser.name,
              lastTime: 'Just now',
            }
          : sp
      )
    );
  };

  const handlePublishActivityCard = async (
    parentSpaceId: string,
    activitySpaceId: string,
    payload: PublishActivityPayload
  ) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        // Upload cover image + attachments first; store durable storage paths.
        let imageStored: string | null = null;
        if (payload.imageFile) {
          const cover = await uploadSpaceImage(
            payload.imageFile,
            'activity-thumbnails',
            parentSpaceId
          );
          imageStored = cover.storagePath ?? cover.url;
        }
        const uploaded: UploadFileResult[] = [];
        for (const file of payload.files ?? []) {
          uploaded.push(await uploadSpaceFile(file, parentSpaceId));
        }
        await postSupabaseActivitySpaceItem(currentUserId, parentSpaceId, activitySpaceId, {
          kind: 'activity',
          title: payload.title,
          description: payload.description,
          followable: payload.followable,
          link: payload.link,
          imageUrl: imageStored,
          attachments: uploaded.map((u) => ({
            name: u.fileName,
            kind: u.kind,
            storagePath: u.storagePath,
            mimeType: u.mimeType,
            sizeLabel: u.sizeLabel,
          })),
        });
        await refreshSupabaseData(currentUserId);
        showToast('Activity published');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to publish activity');
      }
      return;
    }

    // Demo mode: keep previews local via data URLs.
    const nowTime = formatCurrentClockTime();
    const nowIso = new Date().toISOString();
    let demoImageUrl: string | null = null;
    const demoAttachments: AttachmentItem[] = [];
    const readAsDataUrl = (file: File) =>
      new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
    if (payload.imageFile) {
      try { demoImageUrl = await readAsDataUrl(payload.imageFile); } catch { /* ignore */ }
    }
    for (const file of payload.files ?? []) {
      const isImg = file.type.startsWith('image/');
      let url: string | undefined;
      if (isImg) {
        try { url = await readAsDataUrl(file); } catch { /* ignore */ }
      }
      demoAttachments.push({
        id: `att-${Date.now()}-${demoAttachments.length}`,
        name: file.name,
        kind: isImg ? 'image' : 'file',
        url,
        sizeLabel: file.size < 1024 * 1024
          ? `${Math.max(1, Math.round(file.size / 1024))} KB`
          : `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
        mimeType: file.type || undefined,
        uploaderId: currentUserId,
      });
    }

    const card: ActivityCard = {
      id: `act-${Date.now()}`,
      parentSpaceId,
      activitySpaceId,
      title: payload.title,
      description: payload.description,
      authorId: currentUserId,
      authorName: currentUser.name,
      timestamp: nowTime,
      createdAtIso: nowIso,
      kind: 'activity',
      imageUrl: demoImageUrl,
      attachments: demoAttachments,
      links: payload.link
        ? [
            {
              id: `lnk-${Date.now()}`,
              name: payload.link.replace(/^https?:\/\//, ''),
              kind: 'link',
              url: payload.link,
            },
          ]
        : [],
      followable: payload.followable,
      reactionUserIds: [],
      comments: [],
    };
    setActivities((prev) => [...prev, card]);
    setActivitySpaces((prev) =>
      prev.map((sp) =>
        sp.id === activitySpaceId
          ? {
              ...sp,
              preview: `${currentUser.name} shared ${payload.title}`,
              lastBy: currentUser.name,
              lastTime: 'Just now',
            }
          : sp
      )
    );
    showToast('Activity published');
  };

  const handleFollowActivity = async (activity: ActivityCard) => {
    const existing = memberStatuses.find(
      (s) => s.userId === currentUserId && s.activityId === activity.id
    );
    if (existing) {
      showToast(
        existing.status === 'done'
          ? 'Already completed'
          : 'Already in Catch-up'
      );
      return;
    }

    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await upsertSupabaseMemberStatus(
          currentUserId,
          activity.parentSpaceId,
          activity.activitySpaceId,
          activity.id,
          'pending'
        );
        await refreshSupabaseData(currentUserId);
        showToast('Added to Catch-up');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update status');
      }
      return;
    }

    const record: MemberActivityStatus = {
      id: `st-${currentUserId}-${Date.now()}`,
      userId: currentUserId,
      parentSpaceId: activity.parentSpaceId,
      activitySpaceId: activity.activitySpaceId,
      activityId: activity.id,
      status: 'pending',
      updatedAtIso: new Date().toISOString(),
    };
    setMemberStatuses((prev) => [...prev, record]);
    showToast('Added to Catch-up');
  };

  const handleUpdateRecordStatus = async (
    recordId: string,
    nextStatus: 'pending' | 'done'
  ) => {
    const target = memberStatuses.find(
      (r) => r.id === recordId && r.userId === currentUserId
    );
    if (!target) return;

    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await upsertSupabaseMemberStatus(
          currentUserId,
          target.parentSpaceId,
          target.activitySpaceId,
          target.activityId,
          nextStatus
        );
        await refreshSupabaseData(currentUserId);
        showToast(nextStatus === 'done' ? 'Marked Done' : 'Moved to Catch-up');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update status');
      }
      return;
    }

    setMemberStatuses((prev) =>
      prev.map((r) =>
        r.id === recordId && r.userId === currentUserId
          ? { ...r, status: nextStatus, updatedAtIso: new Date().toISOString() }
          : r
      )
    );
    showToast(nextStatus === 'done' ? 'Marked Done' : 'Moved to Catch-up');
  };

  const handleRemoveShelfRecord = async (recordId: string) => {
    const target = memberStatuses.find(
      (r) => r.id === recordId && r.userId === currentUserId
    );
    if (!target) return;

    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await deleteSupabaseMemberStatus(recordId);
        await refreshSupabaseData(currentUserId);
        showToast('Removed from your Shelf');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not remove entry');
      }
      return;
    }

    setMemberStatuses((prev) => prev.filter((r) => r.id !== recordId));
    showToast('Removed from your Shelf');
  };

  const handleUpdateActivitySpaceMedia = async (
    activitySpaceId: string,
    patch: SpaceMediaPatch
  ) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await updateSupabaseActivitySpaceMedia(activitySpaceId, patch);
        await refreshSupabaseData(currentUserId);
        showToast('Media updated');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update media');
      }
      return;
    }
    setActivitySpaces((prev) =>
      prev.map((sp) =>
        sp.id === activitySpaceId
          ? {
              ...sp,
              thumbnailUrl:
                'thumbnailUrl' in patch ? patch.thumbnailUrl ?? null : sp.thumbnailUrl,
              coverUrl: 'coverUrl' in patch ? patch.coverUrl ?? null : sp.coverUrl,
            }
          : sp
      )
    );
    showToast('Media updated');
  };

  const handleUpdateActivityCover = async (activity: ActivityCard, file: File | null) => {
    if (!file) return;
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        const result = await uploadSpaceImage(file, 'activity-thumbnails', activity.parentSpaceId);
        await updateSupabaseActivityCardImage(activity.id, result.storagePath ?? result.url);
        await refreshSupabaseData(currentUserId);
        showToast('Cover updated');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update cover');
      }
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      setActivities((prev) =>
        prev.map((a) => (a.id === activity.id ? { ...a, imageUrl: dataUrl } : a))
      );
      showToast('Cover updated');
    } catch {
      showToast('Could not read image');
    }
  };

  const handleAddActivityAttachments = async (activity: ActivityCard, files: File[]) => {
    if (files.length === 0) return;
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        const uploaded: UploadFileResult[] = [];
        for (const file of files) {
          uploaded.push(await uploadSpaceFile(file, activity.parentSpaceId));
        }
        await addSupabaseActivityAttachments(
          currentUserId,
          activity.parentSpaceId,
          activity.activitySpaceId,
          activity.id,
          uploaded.map((u) => ({
            name: u.fileName,
            kind: u.kind,
            storagePath: u.storagePath,
            mimeType: u.mimeType,
            sizeLabel: u.sizeLabel,
          }))
        );
        await refreshSupabaseData(currentUserId);
        showToast(`${uploaded.length} attachment${uploaded.length > 1 ? 's' : ''} added`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Upload failed');
      }
      return;
    }
    const reader = (file: File) =>
      new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(r.error);
        r.readAsDataURL(file);
      });
    const additions: AttachmentItem[] = [];
    for (const file of files) {
      const isImg = file.type.startsWith('image/');
      let url: string | undefined;
      if (isImg) {
        try { url = await reader(file); } catch { /* ignore */ }
      }
      additions.push({
        id: `att-${Date.now()}-${additions.length}`,
        name: file.name,
        kind: isImg ? 'image' : 'file',
        url,
        sizeLabel: file.size < 1024 * 1024
          ? `${Math.max(1, Math.round(file.size / 1024))} KB`
          : `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
        mimeType: file.type || undefined,
        uploaderId: currentUserId,
      });
    }
    setActivities((prev) =>
      prev.map((a) =>
        a.id === activity.id ? { ...a, attachments: [...a.attachments, ...additions] } : a
      )
    );
    showToast(`${additions.length} attachment${additions.length > 1 ? 's' : ''} added`);
  };

  const handleDeleteAttachment = async (activity: ActivityCard, attachment: AttachmentItem) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await deleteSupabaseAttachment(attachment.id);
        await refreshSupabaseData(currentUserId);
        showToast('Attachment deleted');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not delete attachment');
      }
      return;
    }
    setActivities((prev) =>
      prev.map((a) =>
        a.id === activity.id
          ? { ...a, attachments: a.attachments.filter((x) => x.id !== attachment.id) }
          : a
      )
    );
    showToast('Attachment deleted');
  };

  const handleToggleSaveActivity = async (activity: ActivityCard) => {
    const existing = mySaved.find((s) => s.activityId === activity.id);
    const currentlySaved = Boolean(existing);

    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await toggleSupabaseSaveActivity(
          currentUserId,
          activity.parentSpaceId,
          activity.id,
          currentlySaved
        );
        await refreshSupabaseData(currentUserId);
        showToast(currentlySaved ? 'Removed from Shelf' : 'Saved to Shelf');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update Shelf');
      }
      return;
    }

    if (existing) {
      setSavedRecords((prev) => prev.filter((s) => s.id !== existing.id));
      showToast('Removed from Shelf');
    } else {
      setSavedRecords((prev) => [
        ...prev,
        {
          id: `sav-${currentUserId}-${Date.now()}`,
          userId: currentUserId,
          parentSpaceId: activity.parentSpaceId,
          activityId: activity.id,
          savedAtIso: new Date().toISOString(),
        },
      ]);
      showToast('Saved to Shelf');
    }
  };

  const handleToggleActivityReaction = async (activityId: string) => {
    const act = activities.find((a) => a.id === activityId);
    if (!act) return;
    const currentlyLiked = act.reactionUserIds.includes(currentUserId);

    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await toggleSupabaseReaction(
          currentUserId,
          act.parentSpaceId,
          'activity_card',
          act.id,
          currentlyLiked
        );
        await refreshSupabaseData(currentUserId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update reaction');
      }
      return;
    }

    setActivities((prev) =>
      prev.map((item) => {
        if (item.id !== activityId) return item;
        return {
          ...item,
          reactionUserIds: currentlyLiked
            ? item.reactionUserIds.filter((id) => id !== currentUserId)
            : [...item.reactionUserIds, currentUserId],
        };
      })
    );
  };

  const handleAddActivityComment = async (activityId: string, text: string) => {
    const act = activities.find((a) => a.id === activityId);
    if (!act) return;

    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await addSupabaseActivityComment(currentUserId, act.parentSpaceId, act.id, text);
        await refreshSupabaseData(currentUserId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not post reply');
      }
      return;
    }

    setActivities((prev) =>
      prev.map((item) =>
        item.id === activityId
          ? {
              ...item,
              comments: [
                ...item.comments,
                {
                  id: `cmt-${Date.now()}`,
                  activityId,
                  authorId: currentUserId,
                  authorName: currentUser.name,
                  text,
                  timestamp: formatCurrentClockTime(),
                },
              ],
            }
          : item
      )
    );
  };

  const handleUpdateSpacePermission = async (
    parentSpaceId: string,
    key: keyof SpacePermissions,
    value: boolean
  ) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await updateSupabaseSpacePermission(parentSpaceId, key, value);
        await refreshSupabaseData(currentUserId);
        showToast('Permission updated');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Permission update failed');
      }
      return;
    }

    setParentSpaces((prev) =>
      prev.map((sp) =>
        sp.id === parentSpaceId
          ? { ...sp, permissions: { ...sp.permissions, [key]: value } }
          : sp
      )
    );
    showToast('Permission updated');
  };

  const handleLeaveSpace = async (spaceId: string) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await leaveSupabaseSpace(spaceId, currentUserId);
        await refreshSupabaseData(currentUserId);
        setRoute({ kind: 'spaces' });
        showToast('You left the Space');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not leave Space');
      }
      return;
    }

    setParentSpaces((prev) =>
      prev
        .map((sp) =>
          sp.id === spaceId
            ? {
                ...sp,
                memberIds: sp.memberIds.filter((id) => id !== currentUserId),
                roles: Object.fromEntries(
                  Object.entries(sp.roles).filter(([id]) => id !== currentUserId)
                ),
              }
            : sp
        )
        .filter((sp) => sp.memberIds.includes(currentUserId) || sp.roles[currentUserId])
    );
    setRoute({ kind: 'spaces' });
    showToast('You left the Space');
  };

  const handleDeleteActivitySpace = async (
    activitySpaceId: string,
    parentSpaceId: string
  ) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await deleteSupabaseActivitySpace(activitySpaceId);
        await refreshSupabaseData(currentUserId);
        setRoute({ kind: 'parent-space', parentSpaceId, tab: 'activities' });
        showToast('Activity Space deleted');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not delete Activity Space');
      }
      return;
    }

    setActivitySpaces((prev) => prev.filter((s) => s.id !== activitySpaceId));
    setActivities((prev) => prev.filter((a) => a.activitySpaceId !== activitySpaceId));
    setRoute({ kind: 'parent-space', parentSpaceId, tab: 'activities' });
    showToast('Activity Space deleted');
  };

  const handleUpdateActivityCardDetails = async (
    activityId: string,
    patch: { title?: string; description?: string }
  ) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await updateSupabaseActivityCard(activityId, patch);
        await refreshSupabaseData(currentUserId);
        showToast('Activity updated');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update activity');
      }
      return;
    }

    setActivities((prev) =>
      prev.map((a) =>
        a.id === activityId
          ? {
              ...a,
              title: patch.title ?? a.title,
              description: patch.description ?? a.description,
              editedAtIso: new Date().toISOString(),
            }
          : a
      )
    );
    showToast('Activity updated');
  };

  const handleUpdateActivitySpacePermission = async (
    activitySpaceId: string,
    key: keyof ActivitySpacePermissions,
    value: boolean
  ) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await updateSupabaseActivitySpacePermission(activitySpaceId, key, value);
        await refreshSupabaseData(currentUserId);
        showToast('Permission updated');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Permission update failed');
      }
      return;
    }

    setActivitySpaces((prev) =>
      prev.map((sp) =>
        sp.id === activitySpaceId
          ? { ...sp, permissions: { ...sp.permissions, [key]: value } }
          : sp
      )
    );
    showToast('Permission updated');
  };

  const handleToggleActivitySpaceSubscribe = async (actSpace: ActivitySpace) => {
    const next = !actSpace.subscribed;
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await toggleSupabaseActivitySpaceSubscribe(
          currentUserId,
          actSpace.parentSpaceId,
          actSpace.id,
          next
        );
        await refreshSupabaseData(currentUserId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update star');
      }
      return;
    }

    setActivitySpaces((prev) =>
      prev.map((sp) => (sp.id === actSpace.id ? { ...sp, subscribed: next } : sp))
    );
  };

  // ── Delete / edit handlers ──────────────────────────────────────────────────

  const handleDeleteConvoEntry = async (entryId: string) => {
    const target = convoEntries.find((e) => e.id === entryId);
    if (!target) return;

    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await softDeleteSupabaseMessage(entryId);
        await refreshSupabaseData(currentUserId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not delete message');
      }
      return;
    }

    setConvoEntries((prev) =>
      prev.map((e) =>
        e.id === entryId ? { ...e, isDeleted: true, text: undefined } : e
      )
    );
  };

  const handleEditConvoEntry = async (entryId: string, newText: string) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await editSupabaseMessage(entryId, newText);
        await refreshSupabaseData(currentUserId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not edit message');
      }
      return;
    }

    setConvoEntries((prev) =>
      prev.map((e) =>
        e.id === entryId
          ? { ...e, text: newText, editedAtIso: new Date().toISOString() }
          : e
      )
    );
  };

  const handleDeleteIdea = async (ideaId: string) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await deleteSupabaseIdea(ideaId);
        await refreshSupabaseData(currentUserId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not delete idea');
      }
      return;
    }

    setConvoEntries((prev) => prev.filter((e) => !(e.type === 'idea' && e.idea?.id === ideaId)));
  };

  const handleDeleteActivityCard = async (activityId: string) => {
    if (backendMode === 'supabase' && isAuthenticated) {
      try {
        await deleteSupabaseActivityCard(activityId);
        await refreshSupabaseData(currentUserId);
        showToast('Activity deleted');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not delete activity');
      }
      return;
    }

    setActivities((prev) => prev.filter((a) => a.id !== activityId));
    showToast('Activity deleted');
  };

  // ── Phase 3: space admin handlers ──────────────────────────────────────────
  const runAdmin = async (fn: () => Promise<void>, okMsg: string) => {
    try { await fn(); await refreshSupabaseData(currentUserId); showToast(okMsg); }
    catch (err) { showToast(err instanceof Error ? err.message : 'Action failed'); }
  };

  const handleUpdateSpaceDetails = (spaceId: string, patch: { name?: string; description?: string; visibility?: 'public' | 'private' }) =>
    void runAdmin(() => updateSupabaseSpaceDetails(spaceId, patch), 'Space updated');

  const handleUpdateParentSpaceMedia = (spaceId: string, patch: SpaceMediaPatch) =>
    void runAdmin(() => updateSupabaseParentSpaceMedia(spaceId, patch), 'Media updated');

  const handleCreateInvite = (spaceId: string) =>
    void runAdmin(() => createSupabaseInvite(currentUserId, spaceId).then(() => {}), 'Invite created');

  const handleRevokeInvite = (inviteId: string) =>
    void runAdmin(() => revokeSupabaseInvite(inviteId), 'Invite revoked');

  const handleUpdateMemberGrant = (spaceId: string, memberId: string, role: 'owner' | 'admin' | 'member', perms: MemberPermissionKey[]) =>
    void runAdmin(() => updateSupabaseMemberGrant(spaceId, memberId, role, perms), 'Member updated');

  const handleRemoveMember = (spaceId: string, memberId: string) =>
    void runAdmin(() => removeSupabaseMember(spaceId, memberId), 'Member removed');

  const handleResolveJoinRequest = (requestId: string, approve: boolean) =>
    void runAdmin(() => resolveSupabaseJoinRequest(requestId, approve), approve ? 'Request approved' : 'Request declined');

  const handleDeleteParentSpace = (spaceId: string) =>
    void runAdmin(async () => {
      await deleteSupabaseParentSpace(spaceId);
      setRoute({ kind: 'spaces' });
    }, 'Space deleted');

  // ── Discovery & join requests ────────────────────────────────────────────
  useEffect(() => {
    if (backendMode !== 'supabase' || !isAuthenticated) return;
    void fetchPublicSpaceDirectory().then(setPublicSpaces).catch(() => {});
  }, [backendMode, isAuthenticated, joinRequests]);

  // Invitation link landing: ?invite=<token>
  useEffect(() => {
    if (backendMode !== 'supabase' || !isAuthenticated) return;
    const params = new URLSearchParams(window.location.search);
    const invite = params.get('invite');
    if (!invite) return;
    setInitialInviteValue(invite);
    params.delete('invite');
    const qs = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : ''));
  }, [backendMode, isAuthenticated]);

  const handleRequestJoin = async (spaceId: string, message: string, inviteId: string | null) => {
    if (backendMode !== 'supabase' || !isAuthenticated) {
      showToast('Sign in to request joining a Space');
      return;
    }
    try {
      await submitSupabaseJoinRequest(currentUserId, spaceId, inviteId, message);
      await refreshSupabaseData(currentUserId);
      showToast('Join request sent — the Owner will review it');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send request');
    }
  };

  const handleCancelJoinRequest = async (requestId: string) => {
    try {
      await cancelSupabaseJoinRequest(requestId);
      await refreshSupabaseData(currentUserId);
      showToast('Request cancelled');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel request');
    }
  };

  const handleResolveCode = async (code: string): Promise<InviteInfo | null> => {
    if (code.startsWith('__token__')) {
      return getSupabaseInviteInfo(code.slice('__token__'.length));
    }
    return getSupabaseInviteByCode(code);
  };

  const handleRespondInvite = async (inviteId: string, accept: boolean) => {
    try {
      await respondToSupabaseInvite(inviteId, accept);
      await refreshSupabaseData(currentUserId);
      showToast(accept ? 'Invitation accepted — welcome aboard!' : 'Invitation declined');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not respond to invitation');
    }
  };

  const handleInviteUser = (spaceId: string, inviteeId: string) =>
    void runAdmin(
      () => createSupabaseInvite(currentUserId, spaceId, undefined, inviteeId).then(() => {}),
      'Invitation sent'
    );

  const handleUpdateProfile = (patch: { displayName?: string; handle?: string; avatarUrl?: string | null; bio?: string }) =>
    void runAdmin(() => updateSupabaseProfile(currentUserId, patch), 'Profile updated');

  const handleCheckUsername = (handle: string) => isSupabaseUsernameAvailable(handle, currentUserId);

  const breadcrumbLabel = useMemo(() => {
    if (route.kind === 'spaces') return 'Spaces';
    if (route.kind === 'parent-space') {
      const sp = parentSpaces.find((p) => p.id === route.parentSpaceId);
      return sp ? sp.name : 'Space';
    }
    if (route.kind === 'activity-space') {
      const actSp = activitySpaces.find((a) => a.id === route.activitySpaceId);
      return actSp ? actSp.name : 'Activities';
    }
    if (route.kind === 'activity-detail') return 'Activity';
    if (route.kind === 'shelf') return 'Shelf';
    if (route.kind === 'profile') return 'Profile';
    return 'Settings';
  }, [route, parentSpaces, activitySpaces]);

  const showSearchAction =
    (backendMode === 'demo' || isAuthenticated) &&
    (route.kind === 'spaces' ||
      (route.kind === 'parent-space' && route.tab === 'activities'));

  const showAuthGate =
    backendMode === 'supabase' &&
    !authLoading &&
    (!isAuthenticated || authModeOverride === 'recovery');

  return (
    <div className={`app-shell ${reducedMotion ? 'reduced-motion' : ''}`}>
      {showPrologue && (
        <OpeningPrologue
          reducedMotion={reducedMotion}
          onComplete={() => {
            setShowPrologue(false);
            try {
              localStorage.setItem(PROLOGUE_SEEN_KEY, '1');
            } catch {}
          }}
        />
      )}

      <main className="main">
        <header className="topbar">
          <button
            type="button"
            className="topbar-brand"
            onClick={() => setRoute({ kind: 'spaces' })}
            aria-label="SPACE home"
            title="Spaces"
          >
            <span className="brand-emblem" aria-hidden="true">
              <DotEmblem size={17} />
            </span>
            <span className="brand-wordmark">SPACE</span>
          </button>

          <span className="topbar-divider" aria-hidden="true">
            /
          </span>

          <div className="crumb">
            <span>{showAuthGate ? 'Account' : breadcrumbLabel}</span>
          </div>

          <div className="top-actions">
            <span
              className={`mode-indicator ${
                backendMode === 'supabase' && isAuthenticated ? 'is-live' : 'is-demo'
              }`}
              title={
                backendMode === 'supabase' && isAuthenticated
                  ? 'Connected to Supabase'
                  : backendMode === 'supabase'
                  ? 'Sign in required'
                  : 'Running locally in Demo Mode'
              }
            >
              {backendMode === 'supabase' && isAuthenticated ? (
                <>
                  <UserCheck size={11} strokeWidth={2} />
                  <span>Live</span>
                </>
              ) : (
                <>
                  <WifiOff size={11} strokeWidth={2} />
                  <span>{backendMode === 'supabase' ? 'Auth' : 'Demo'}</span>
                </>
              )}
            </span>

            {showSearchAction && (
              <div className="topbar-search-wrap">
                {searchOpen ? (
                  <div className="topbar-search-box">
                    <Search size={14} strokeWidth={1.8} />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter…"
                      autoFocus
                    />
                    <button
                      type="button"
                      className="icon-btn small-icon"
                      onClick={() => {
                        setSearchQuery('');
                        setSearchOpen(false);
                      }}
                      aria-label="Close search"
                    >
                      <X size={14} strokeWidth={1.8} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setSearchOpen(true)}
                    aria-label="Search"
                    title="Search"
                  >
                    <Search size={17} strokeWidth={1.8} />
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              className="topbar-avatar-btn"
              onClick={() => setRoute({ kind: 'profile' })}
              aria-label={`Profile (${currentUser.name})`}
              title={currentUser.name}
            >
              <Avatar
                initials={currentUser.initials}
                tone={currentUser.tone}
                avatarUrl={currentUser.avatarUrl}
                size="sm"
                online={currentUser.online}
              />
            </button>
          </div>
        </header>

        <div className="view-stage" key={showAuthGate ? 'auth' : route.kind}>
          {authLoading || workspaceLoading ? (
            <SkeletonLoader variant={route.kind === 'activity-space' ? 'feed' : 'spaces'} />
          ) : showAuthGate ? (
            <section className="auth-page">
              <AuthPanel
                modeOverride={authModeOverride}
                sessionExpired={sessionExpired}
                onSuccessMessage={showToast}
                onRecoveryComplete={() => {
                  setAuthModeOverride(null);
                  setRoute({ kind: 'spaces' });
                }}
              />
            </section>
          ) : (
            <>
              {route.kind === 'spaces' && (
                <ParentSpacesView
                  spaceUnreads={spaceUnreads}
                  activitySpaceUnreads={unreadByActivitySpace}
                  parentSpaces={parentSpaces}
                  activitySpaces={activitySpaces}
                  convoEntries={convoEntries}
                  profiles={profiles}
                  searchQuery={searchQuery}
                  currentUserId={currentUserId}
                  publicSpaces={publicSpaces}
                  joinRequests={joinRequests}
                  initialInviteValue={initialInviteValue}
                  onRequestJoin={(spaceId, message, inviteId) =>
                    void handleRequestJoin(spaceId, message, inviteId)
                  }
                  onCancelRequest={(id) => void handleCancelJoinRequest(id)}
                  onResolveCode={handleResolveCode}
                  onEnterSpace={(parentSpaceId) => {
                    setSearchQuery('');
                    setSearchOpen(false);
                    setRoute({
                      kind: 'parent-space',
                      parentSpaceId,
                      tab: 'activities',
                    });
                  }}
                  onOpenCreateSpace={() => setCreateModal({ mode: 'parent' })}
                />
              )}

              {route.kind === 'parent-space' &&
                (() => {
                  const parentSpace =
                    parentSpaces.find((p) => p.id === route.parentSpaceId) ??
                    parentSpaces[0];
                  if (!parentSpace) return null;
                  const childActivitySpaces = activitySpaces.filter(
                    (a) => a.parentSpaceId === parentSpace.id
                  );
                  const spaceActivities = activities.filter(
                    (a) => a.parentSpaceId === parentSpace.id && a.kind === 'activity'
                  );
                  const spaceConvo = convoEntries.filter(
                    (c) => c.parentSpaceId === parentSpace.id
                  );

                  return (
                    <ParentSpaceShell
                      parentSpace={parentSpace}
                      activitySpaces={childActivitySpaces}
                      activitySpaceUnreads={unreadByActivitySpace}
                      convoUnreadCount={convoUnreadBySpace[parentSpace.id] ?? 0}
                      convoReaders={convoReaders}
                      activities={spaceActivities}
                      convoEntries={spaceConvo}
                      personalStatuses={myStatuses}
                      profiles={profiles}
                      currentUserId={currentUserId}
                      activeTab={route.tab}
                      searchQuery={searchQuery}
                      backendMode={backendMode}
                      typingNames={typingNames}
                      reducedMotion={reducedMotion}
                      onBackToSpaces={() => {
                        setSearchQuery('');
                        setSearchOpen(false);
                        // Hierarchical back: Convo/Settings → the
                        // Space's Activities menu first; only the
                        // Activities tab exits to Spaces.
                        if (route.kind === 'parent-space' && route.tab !== 'activities') {
                          setRoute({
                            kind: 'parent-space',
                            parentSpaceId: parentSpace.id,
                            tab: 'activities',
                          });
                        } else {
                          setRoute({ kind: 'spaces' });
                        }
                      }}
                      onChangeTab={(tab) =>
                        setRoute({
                          kind: 'parent-space',
                          parentSpaceId: parentSpace.id,
                          tab,
                        })
                      }
                      onOpenActivitySpace={(activitySpaceId) => {
                        setSearchQuery('');
                        setSearchOpen(false);
                        setRoute({
                          kind: 'activity-space',
                          parentSpaceId: parentSpace.id,
                          activitySpaceId,
                          mode: 'feed',
                        });
                      }}
                      onOpenCreateActivitySpace={() =>
                        setCreateModal({ mode: 'activity', parentSpaceId: parentSpace.id })
                      }
                      onToggleReverseOrder={() =>
                        setActivitySpaces((prev) => [...prev].reverse())
                      }
                      onOpenActivityDetail={(activityId) =>
                        setRoute({
                          kind: 'activity-detail',
                          activityId,
                          returnTo: route,
                        })
                      }
                      onSendConvoMessage={(text) =>
                        void handleSendConvoMessage(parentSpace.id, text)
                      }
                      onShareExistingActivityInConvo={(activityId) =>
                        void handleShareExistingActivityInConvo(parentSpace.id, activityId)
                      }
                      onCreateAndShareActivityInConvo={(payload) =>
                        void handleCreateAndShareActivityInConvo(parentSpace.id, payload)
                      }
                      onShareIdeaInConvo={(title, description) =>
                        void handleShareIdeaInConvo(parentSpace.id, title, description)
                      }
                      onToggleConvoReaction={(id) => void handleToggleConvoReaction(id)}
                    onToggleConvoEmojiReaction={(id, emoji, already) =>
                      void handleToggleConvoEmojiReaction(id, emoji, already)
                    }
                      onSimulateIncomingConvo={() =>
                        handleSimulateIncomingConvo(parentSpace.id)
                      }
                      onConvoTyping={() => typingBroadcasterRef.current?.notifyTyping()}
                      onDeleteConvoEntry={(id) => void handleDeleteConvoEntry(id)}
                      onEditConvoEntry={(id, text) => void handleEditConvoEntry(id, text)}
                      onDeleteIdea={(id) => void handleDeleteIdea(id)}
                      onUpdateSpacePermission={(key, value) =>
                        void handleUpdateSpacePermission(parentSpace.id, key, value)
                      }
                      onUpdateActivitySpacePermission={(actId, key, value) =>
                        void handleUpdateActivitySpacePermission(actId, key, value)
                      }
                      spaceInvites={spaceInvites}
                      joinRequests={joinRequests}
                      onUpdateSpaceDetails={(patch) =>
                        void handleUpdateSpaceDetails(parentSpace.id, patch)
                      }
                      onUpdateParentSpaceMedia={(patch) =>
                        void handleUpdateParentSpaceMedia(parentSpace.id, patch)
                      }
                      onCreateInvite={() => void handleCreateInvite(parentSpace.id)}
                      onInviteUser={(inviteeId) =>
                        void handleInviteUser(parentSpace.id, inviteeId)
                      }
                      onRevokeInvite={(id) => void handleRevokeInvite(id)}
                      onUpdateMemberGrant={(memberId, mRole, perms) =>
                        void handleUpdateMemberGrant(parentSpace.id, memberId, mRole, perms)
                      }
                      onRemoveMember={(memberId) =>
                        void handleRemoveMember(parentSpace.id, memberId)
                      }
                      onResolveJoinRequest={(requestId, approve) =>
                        void handleResolveJoinRequest(requestId, approve)
                      }
                      onDeleteSpace={() => void handleDeleteParentSpace(parentSpace.id)}
                      onLeaveSpace={() => void handleLeaveSpace(parentSpace.id)}
                    />
                  );
                })()}

              {route.kind === 'activity-space' &&
                (() => {
                  const parentSpace =
                    parentSpaces.find((p) => p.id === route.parentSpaceId) ??
                    parentSpaces[0];
                  const actSpace =
                    activitySpaces.find((a) => a.id === route.activitySpaceId) ??
                    activitySpaces[0];
                  if (!parentSpace || !actSpace) return null;

                  const feedItems = activities.filter(
                    (a) => a.activitySpaceId === actSpace.id
                  );
                  const spaceStatuses = myStatuses.filter(
                    (s) => s.activitySpaceId === actSpace.id
                  );

                  return (
                    <ActivitySpaceView
                      parentSpace={parentSpace}
                      activitySpace={actSpace}
                      activities={feedItems}
                      personalStatuses={spaceStatuses}
                      profiles={profiles}
                      currentUserId={currentUserId}
                      viewMode={route.mode}
                      typingNames={typingNames}
                      reducedMotion={reducedMotion}
                      onBack={() =>
                        setRoute({
                          kind: 'parent-space',
                          parentSpaceId: parentSpace.id,
                          tab: 'activities',
                        })
                      }
                      onChangeViewMode={(mode) =>
                        setRoute({
                          kind: 'activity-space',
                          parentSpaceId: parentSpace.id,
                          activitySpaceId: actSpace.id,
                          mode,
                        })
                      }
                      onToggleSubscribe={() =>
                        void handleToggleActivitySpaceSubscribe(actSpace)
                      }
                      onOpenDetail={(activityId) =>
                        setRoute({
                          kind: 'activity-detail',
                          activityId,
                          returnTo: route,
                        })
                      }
                      onSendMessage={(text) =>
                        void handleSendActivitySpaceMessage(
                          parentSpace.id,
                          actSpace.id,
                          text
                        )
                      }
                      onPublishActivityCard={(payload) =>
                        void handlePublishActivityCard(
                          parentSpace.id,
                          actSpace.id,
                          payload
                        )
                      }
                      onFollowActivity={(act) => void handleFollowActivity(act)}
                      onCompleteRecord={(id) => void handleUpdateRecordStatus(id, 'done')}
                      onReopenRecord={(id) => void handleUpdateRecordStatus(id, 'pending')}
                      onUpdateSpaceMedia={(patch) =>
                        void handleUpdateActivitySpaceMedia(actSpace.id, patch)
                      }
                      onTyping={() => typingBroadcasterRef.current?.notifyTyping()}
                      canDeleteSpace={isSpaceOwner(parentSpace, currentUserId)}
                      onDeleteSpace={() =>
                        void handleDeleteActivitySpace(actSpace.id, parentSpace.id)
                      }
                      onToggleMessageReaction={(activityId) =>
                        void handleToggleActivityReaction(activityId)
                      }
                      onToggleFeedEmojiReaction={(cardId, emoji, already) =>
                        void handleToggleFeedEmojiReaction(
                          cardId,
                          parentSpace.id,
                          emoji,
                          already
                        )
                      }
                      onEditFeedMessage={(cardId, text) =>
                        void handleEditFeedMessage(cardId, text)
                      }
                      onDeleteFeedMessage={(cardId) =>
                        void handleDeleteFeedMessage(cardId)
                      }
                      canModerateFeedMessages={
                        isSpaceOwner(parentSpace, currentUserId) ||
                        hasMemberPermission(parentSpace, currentUserId, 'moderate_content')
                      }
                    />
                  );
                })()}

              {route.kind === 'activity-detail' &&
                (() => {
                  const act =
                    activities.find((a) => a.id === route.activityId) ?? activities[0];
                  if (!act) return null;
                  const parentSpace =
                    parentSpaces.find((p) => p.id === act.parentSpaceId) ??
                    parentSpaces[0];
                  const actSpace =
                    activitySpaces.find((a) => a.id === act.activitySpaceId) ??
                    activitySpaces[0];
                  if (!parentSpace || !actSpace) return null;

                  const isSaved = mySaved.some((s) => s.activityId === act.id);
                  const personalStatus = myStatuses.find((s) => s.activityId === act.id);
                  const detailRole = parentSpace.roles[currentUserId] ?? 'member';
                  // Activity ownership rules (migration 021): the
                  // author manages their own Activity; only the Owner
                  // moderates others'. 'moderate_content' does NOT
                  // apply to Activities.
                  const canManageActivity =
                    act.authorId === currentUserId || detailRole === 'owner';

                  return (
                    <ActivityDetailView
                      activity={act}
                      parentSpace={parentSpace}
                      activitySpace={actSpace}
                      profiles={profiles}
                      currentUserId={currentUserId}
                      isSaved={isSaved}
                      personalStatus={personalStatus}
                      onBack={() => setRoute(route.returnTo)}
                      onOpenActivitySpace={(activitySpaceId) =>
                        setRoute({
                          kind: 'activity-space',
                          parentSpaceId: parentSpace.id,
                          activitySpaceId,
                          mode: 'feed',
                        })
                      }
                      onToggleSave={() => void handleToggleSaveActivity(act)}
                      onToggleReaction={() => void handleToggleActivityReaction(act.id)}
                      onAddComment={(text) => void handleAddActivityComment(act.id, text)}
                      onFollowActivity={() => void handleFollowActivity(act)}
                      onCompleteRecord={(id) => void handleUpdateRecordStatus(id, 'done')}
                      onReopenRecord={(id) => void handleUpdateRecordStatus(id, 'pending')}
                      onShareLink={() => showToast('Link copied')}
                      onOpenResource={(label, url) => {
                        if (url && /^https?:\/\//i.test(url)) {
                          void openExternal(url);
                        } else {
                          showToast(`Previewing ${label}`);
                        }
                      }}
                      canEditMedia={canManageActivity && act.kind === 'activity'}
                      canContribute={parentSpace.permissions.uploadFiles}
                      isSpaceAdmin={detailRole === 'owner'}
                      canEditDetails={canManageActivity && act.kind === 'activity'}
                      canDelete={canManageActivity}
                      onSaveDetails={(title, description) =>
                        void handleUpdateActivityCardDetails(act.id, { title, description })
                      }
                      onDeleteActivity={() => {
                        void handleDeleteActivityCard(act.id);
                        setRoute(route.returnTo);
                      }}
                      onUpdateCover={(file) => void handleUpdateActivityCover(act, file)}
                      onAddAttachments={(files) =>
                        void handleAddActivityAttachments(act, files)
                      }
                      onDeleteAttachment={(att) =>
                        void handleDeleteAttachment(act, att)
                      }
                    />
                  );
                })()}

              {route.kind === 'shelf' && (
                <ShelfView
                  activeTab={route.tab}
                  currentUserId={currentUserId}
                  profiles={profiles}
                  joinRequests={joinRequests}
                  spaceInvites={spaceInvites}
                  onResolveJoinRequest={(requestId, approve) =>
                    void handleResolveJoinRequest(requestId, approve)
                  }
                  onCancelJoinRequest={(id) => void handleCancelJoinRequest(id)}
                  onRespondInvite={(inviteId, accept) =>
                    void handleRespondInvite(inviteId, accept)
                  }
                  onChangeTab={(tab) => setRoute({ kind: 'shelf', tab })}
                  savedRecords={mySaved}
                  personalStatuses={myStatuses}
                  activities={activities}
                  parentSpaces={parentSpaces}
                  activitySpaces={activitySpaces}
                  onOpenDetail={(activityId) =>
                    setRoute({
                      kind: 'activity-detail',
                      activityId,
                      returnTo: route,
                    })
                  }
                  onRemoveSaved={(activityId) => {
                    const target = activities.find((a) => a.id === activityId);
                    if (target) void handleToggleSaveActivity(target);
                  }}
                  onCompleteRecord={(id) => void handleUpdateRecordStatus(id, 'done')}
                  onReopenRecord={(id) => void handleUpdateRecordStatus(id, 'pending')}
                  onRemoveRecord={(id) => void handleRemoveShelfRecord(id)}
                />
              )}

              {route.kind === 'milkyway' && (
                <MilkyWayView
                  currentUserId={currentUserId}
                  isSupabase={isSupabase}
                  onOpenActivity={(activityId) =>
                    setRoute({ kind: 'milkyway-activity', activityId, returnTo: route })
                  }
                  onOpenSaved={() => setRoute({ kind: 'milkyway-saved' })}
                  onOpenCreated={() => setRoute({ kind: 'milkyway-created' })}
                  onOpenHidden={() => setRoute({ kind: 'milkyway-hidden' })}
                  onCompose={() => setMilkyWayCompose({ mode: 'create' })}
                  onToast={showToast}
                />
              )}

              {route.kind === 'milkyway-saved' && (
                <MilkyWayListsView
                  mode="saved"
                  currentUserId={currentUserId}
                  isSupabase={isSupabase}
                  onBack={() => setRoute({ kind: 'milkyway' })}
                  onOpenActivity={(activityId) =>
                    setRoute({ kind: 'milkyway-activity', activityId, returnTo: route })
                  }
                />
              )}

              {route.kind === 'milkyway-created' && (
                <MilkyWayListsView
                  mode="created"
                  currentUserId={currentUserId}
                  isSupabase={isSupabase}
                  onBack={() => setRoute({ kind: 'milkyway' })}
                  onOpenActivity={(activityId) =>
                    setRoute({ kind: 'milkyway-activity', activityId, returnTo: route })
                  }
                />
              )}

              {route.kind === 'milkyway-hidden' && (
                <MilkyWayListsView
                  mode="hidden"
                  currentUserId={currentUserId}
                  isSupabase={isSupabase}
                  onBack={() => setRoute({ kind: 'milkyway' })}
                  onOpenActivity={(activityId) =>
                    setRoute({ kind: 'milkyway-activity', activityId, returnTo: route })
                  }
                />
              )}

              {route.kind === 'milkyway-activity' && (
                <MilkyWayActivityView
                  activityId={route.activityId}
                  currentUserId={currentUserId}
                  isSupabase={isSupabase}
                  onBack={() => setRoute(route.returnTo)}
                  onEdit={(act) => setMilkyWayCompose({ mode: 'edit', activity: act })}
                  onDelete={(id) => void handleDeleteMilkyWayActivity(id, route.returnTo)}
                  onToast={showToast}
                />
              )}

              {route.kind === 'profile' && (
                <ProfileView
                  currentUser={currentUser}
                  allProfiles={profiles}
                  parentSpaces={parentSpaces}
                  personalStatuses={myStatuses}
                  savedRecords={mySaved}
                  backendMode={backendMode}
                  isAuthenticated={isAuthenticated}
                  sessionExpired={sessionExpired}
                  authModeOverride={authModeOverride}
                  onSwitchDemoUser={(userId) => {
                    setCurrentUserId(userId);
                    const switched = profiles.find((p) => p.id === userId);
                    showToast(`Switched to ${switched?.name ?? userId}`);
                  }}
                  onRecoveryComplete={() => setAuthModeOverride(null)}
                  onToast={showToast}
                  onUpdateProfile={handleUpdateProfile}
                  onCheckUsername={handleCheckUsername}
                  canEditProfile={backendMode === 'supabase' && isAuthenticated}
                />
              )}

              {route.kind === 'settings' && (
                <SettingsView
                  backendMode={backendMode}
                  isAuthenticated={isAuthenticated}
                  parentSpaces={parentSpaces}
                  activitySpaces={activitySpaces}
                  currentUserId={currentUserId}
                  reducedMotionOverride={reducedMotionOverride}
                  onToggleReducedMotion={() =>
                    setReducedMotionOverride((prev) => !(prev ?? systemReducedMotion))
                  }
                  onReplayPrologue={() => setShowPrologue(true)}
                  onOpenSpaceSettings={(parentSpaceId) =>
                    setRoute({
                      kind: 'parent-space',
                      parentSpaceId,
                      tab: 'settings',
                    })
                  }
                  onUpdateSpacePermission={(id, key, val) =>
                    void handleUpdateSpacePermission(id, key, val)
                  }
                  uiScale={uiScale}
                  onUiScaleChange={handleUiScaleChange}
                />
              )}
            </>
          )}
        </div>
      </main>

      {!showAuthGate && (
        <BottomNav
          activeTab={activeGlobalTab}
          shelfBadgeCount={shelfBadgeCount}
          onSelect={handleGlobalNavSelect}
        />
      )}

      {milkyWayCompose && backendMode === 'supabase' && isAuthenticated && (
        <MilkyWayComposeModal
          currentUserId={currentUserId}
          editing={milkyWayCompose.mode === 'edit' ? milkyWayCompose.activity : null}
          onClose={() => setMilkyWayCompose(null)}
          onSaved={(activityId) => {
            setMilkyWayCompose(null);
            setRoute({ kind: 'milkyway-activity', activityId, returnTo: { kind: 'milkyway' } });
          }}
          onToast={showToast}
        />
      )}

      {createModal && (
        <CreateSpaceModal
          mode={createModal.mode}
          scopeId={
            createModal.mode === 'parent' ? currentUserId : createModal.parentSpaceId
          }
          onClose={() => setCreateModal(null)}
          onCreate={(input) =>
            createModal.mode === 'parent'
              ? handleCreateParentSpace(input)
              : handleCreateActivitySpace(createModal.parentSpaceId, input)
          }
        />
      )}

      <Toast message={toastMessage} />
    </div>
  );
}

export default App;
