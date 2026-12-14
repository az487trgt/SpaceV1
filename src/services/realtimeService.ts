import { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from './supabase/client';

export interface SpaceRealtimeCallbacks {
  onWorkspaceSync: () => void;
}

export interface TypingUser {
  userId: string;
  name: string;
  expiresAt: number;
}

/**
 * Creates a single deduplicated Realtime subscription per active parent Space and user.
 * Automatically cleans up channels when unmounting or switching Spaces.
 */
export function subscribeToSpaceRealtime(
  parentSpaceId: string,
  userId: string,
  callbacks: SpaceRealtimeCallbacks
): () => void {
  const client = getSupabaseClient();
  if (!client || !isSupabaseConfigured() || !parentSpaceId || !userId) {
    return () => {};
  }

  const channelName = `space-sync-${parentSpaceId}-${userId}`;
  const existing = client.getChannels().find((ch) => ch.topic === `realtime:${channelName}`);
  if (existing) {
    void client.removeChannel(existing);
  }

  const channel: RealtimeChannel = client
    .channel(channelName)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'messages', filter: `space_id=eq.${parentSpaceId}` },
      () => callbacks.onWorkspaceSync()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'activity_cards', filter: `space_id=eq.${parentSpaceId}` },
      () => callbacks.onWorkspaceSync()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'ideas', filter: `space_id=eq.${parentSpaceId}` },
      () => callbacks.onWorkspaceSync()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'activity_comments', filter: `space_id=eq.${parentSpaceId}` },
      () => callbacks.onWorkspaceSync()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'reactions', filter: `space_id=eq.${parentSpaceId}` },
      () => callbacks.onWorkspaceSync()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'attachments', filter: `space_id=eq.${parentSpaceId}` },
      () => callbacks.onWorkspaceSync()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'space_permissions', filter: `space_id=eq.${parentSpaceId}` },
      () => callbacks.onWorkspaceSync()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'space_members', filter: `space_id=eq.${parentSpaceId}` },
      () => callbacks.onWorkspaceSync()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'member_activity_status', filter: `user_id=eq.${userId}` },
      () => callbacks.onWorkspaceSync()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'saved_items', filter: `user_id=eq.${userId}` },
      () => callbacks.onWorkspaceSync()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'message_reads', filter: `space_id=eq.${parentSpaceId}` },
      () => callbacks.onWorkspaceSync()
    )
    .subscribe((status) => {
      // Surface subscription failures — a silently failed channel
      // is indistinguishable from "no new messages".
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        console.warn(`[realtime] space-sync channel ${status} for ${parentSpaceId}`);
      }
    });

  return () => {
    void client.removeChannel(channel);
  };
}

/**
 * Ephemeral Supabase Realtime Broadcast channel for typing indicators.
 * Never persists keystrokes to PostgreSQL.
 */
export function createTypingBroadcaster(
  scopeKey: string,
  currentUserId: string,
  currentUserName: string,
  onTypingNamesChange: (names: string[]) => void
): {
  notifyTyping: () => void;
  cleanup: () => void;
} {
  const client = getSupabaseClient();
  if (!client || !isSupabaseConfigured() || !scopeKey || !currentUserId) {
    return {
      notifyTyping: () => {},
      cleanup: () => {},
    };
  }

  const channelName = `typing-${scopeKey}`;
  const existing = client.getChannels().find((ch) => ch.topic === `realtime:${channelName}`);
  if (existing) {
    void client.removeChannel(existing);
  }

  const activeTypers = new Map<string, TypingUser>();
  let lastBroadcastAt = 0;

  const emitNames = () => {
    const now = Date.now();
    for (const [id, entry] of activeTypers.entries()) {
      if (entry.expiresAt <= now) activeTypers.delete(id);
    }
    onTypingNamesChange(Array.from(activeTypers.values()).map((t) => t.name));
  };

  const pruneInterval = window.setInterval(emitNames, 1000);

  const channel = client
    .channel(channelName)
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      if (!payload || payload.userId === currentUserId) return;
      activeTypers.set(payload.userId, {
        userId: payload.userId,
        name: payload.name || 'Member',
        expiresAt: Date.now() + 2600,
      });
      emitNames();
    })
    .subscribe();

  const notifyTyping = () => {
    const now = Date.now();
    if (now - lastBroadcastAt < 900) return;
    lastBroadcastAt = now;
    void channel.send({
      type: 'broadcast',
      event: 'typing',
      payload: { userId: currentUserId, name: currentUserName },
    });
  };

  const cleanup = () => {
    window.clearInterval(pruneInterval);
    void client.removeChannel(channel);
  };

  return { notifyTyping, cleanup };
}
