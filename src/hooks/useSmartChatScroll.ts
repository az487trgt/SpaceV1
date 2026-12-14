import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface ScrollableMessageMeta {
  id: string;
  authorId: string;
}

interface UseSmartChatScrollOptions {
  items: ScrollableMessageMeta[];
  currentUserId: string;
  scopeKey: string;
  nearBottomThreshold?: number;
  reducedMotion?: boolean;
}

export function useSmartChatScroll({
  items,
  currentUserId,
  scopeKey,
  nearBottomThreshold = 96,
  reducedMotion = false,
}: UseSmartChatScrollOptions) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const wasNearBottomRef = useRef<boolean>(true);
  const prevScopeRef = useRef<string>(scopeKey);
  const prevItemIdsRef = useRef<string[]>(items.map((i) => i.id));

  const [isNearBottom, setIsNearBottom] = useState(true);
  const [newMessageCount, setNewMessageCount] = useState(0);

  const checkNearBottom = useCallback(
    (el: HTMLDivElement): boolean => {
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      return distanceFromBottom <= nearBottomThreshold;
    },
    [nearBottomThreshold]
  );

  const scrollToBottom = useCallback(
    (behavior: ScrollBehavior = reducedMotion ? 'auto' : 'smooth') => {
      const el = scrollRef.current;
      if (!el) return;
      el.scrollTo({
        top: el.scrollHeight,
        behavior,
      });
      wasNearBottomRef.current = true;
      setIsNearBottom(true);
      setNewMessageCount(0);
    },
    [reducedMotion]
  );

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const near = checkNearBottom(el);
    wasNearBottomRef.current = near;
    setIsNearBottom(near);
    if (near) {
      setNewMessageCount(0);
    }
  }, [checkNearBottom]);

  // Reset and snap to bottom when switching Parent Space / Activity Space
  useLayoutEffect(() => {
    if (prevScopeRef.current !== scopeKey) {
      prevScopeRef.current = scopeKey;
      prevItemIdsRef.current = items.map((i) => i.id);
      wasNearBottomRef.current = true;
      setIsNearBottom(true);
      setNewMessageCount(0);
      const el = scrollRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }
  }, [scopeKey, items]);

  // Snap to bottom on initial mount
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
      wasNearBottomRef.current = true;
      setIsNearBottom(true);
    }
  }, []);

  // Handle newly arrived messages
  useEffect(() => {
    const prevIds = prevItemIdsRef.current;
    const currentIds = items.map((i) => i.id);

    if (prevScopeRef.current !== scopeKey) {
      prevItemIdsRef.current = currentIds;
      return;
    }

    const prevSet = new Set(prevIds);
    const added = items.filter((item) => !prevSet.has(item.id));
    prevItemIdsRef.current = currentIds;

    if (added.length === 0) return;

    const latestAdded = added[added.length - 1];
    const isFromCurrentUser = latestAdded.authorId === currentUserId;

    if (isFromCurrentUser || wasNearBottomRef.current) {
      // Wait one frame for DOM layout so scrollHeight includes the new message
      requestAnimationFrame(() => {
        scrollToBottom(reducedMotion ? 'auto' : 'smooth');
      });
    } else {
      const incomingCount = added.filter((item) => item.authorId !== currentUserId).length;
      if (incomingCount > 0) {
        setNewMessageCount((count) => count + incomingCount);
      }
    }
  }, [items, currentUserId, scopeKey, reducedMotion, scrollToBottom]);

  return {
    scrollRef,
    isNearBottom,
    newMessageCount,
    handleScroll,
    scrollToBottom,
  };
}
