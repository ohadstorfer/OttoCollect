import { useState, useEffect, useRef, useCallback } from 'react';
import type { RefObject } from 'react';

interface UseLazyLoadingProps<T> {
  items: T[];
  initialLoadCount?: number;
  loadIncrement?: number;
  /** Pagination restarts when this changes (e.g. a different country). */
  resetKey?: string;
}

interface UseLazyLoadingReturn<T> {
  visibleItems: T[];
  hasMore: boolean;
  loadMore: () => void;
}

export function useLazyLoading<T>({
  items,
  initialLoadCount = 20,
  loadIncrement = 20,
  resetKey
}: UseLazyLoadingProps<T>): UseLazyLoadingReturn<T> {
  const [loadedCount, setLoadedCount] = useState(initialLoadCount);

  const visibleItems = items.slice(0, loadedCount);
  const hasMore = loadedCount < items.length;

  const loadMore = useCallback(() => {
    setLoadedCount(prev => prev + loadIncrement);
  }, [loadIncrement]);

  // Only a new resetKey restarts pagination. `items` gets a new identity on every
  // refresh, and resetting then would collapse the list under the user's scroll.
  const lastResetKey = useRef(resetKey);
  useEffect(() => {
    if (lastResetKey.current === resetKey) return;
    lastResetKey.current = resetKey;
    setLoadedCount(initialLoadCount);
  }, [resetKey, initialLoadCount]);

  return { visibleItems, hasMore, loadMore };
}

/**
 * Loads more before the user reaches the end of the list. Observes a sentinel
 * rather than the window scroll, so a kept-alive page that is hidden (its
 * sentinel has no box) does no work. The observer is rebuilt per `loadedCount`
 * because it only reports changes: a sentinel still inside the margin after a
 * load would otherwise never fire again.
 */
export function useLoadMoreSentinel(
  loadMore: () => void,
  hasMore: boolean,
  loadedCount: number
): RefObject<HTMLDivElement> {
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) loadMore();
      },
      { rootMargin: '0px 0px 1500px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadMore, hasMore, loadedCount]);

  return sentinelRef;
}

const SCROLL_RESTORE_MAX_AGE_MS = 10 * 60 * 1000;

/**
 * After a reload (or a keep-alive eviction) the saved scroll position may sit
 * below what is loaded so far: keep loading until the page is tall enough for
 * useScrollRestoration to reach it. Each load re-runs this through loadedCount.
 */
export function useLoadForScrollRestoration(
  countryId: string,
  isLoading: boolean,
  hasMore: boolean,
  loadedCount: number,
  loadMore: () => void,
  containerRef: RefObject<HTMLElement>
) {
  useEffect(() => {
    if (isLoading || !hasMore) return;
    if (!containerRef.current || containerRef.current.getClientRects().length === 0) return;

    const saved = sessionStorage.getItem(`scroll-${countryId}`);
    if (!saved) return;

    try {
      const { scrollY, timestamp } = JSON.parse(saved);
      if (Date.now() - timestamp > SCROLL_RESTORE_MAX_AGE_MS) return;
      if (document.documentElement.scrollHeight < scrollY + window.innerHeight * 1.2) loadMore();
    } catch (error) {
      console.error('Error checking scroll restoration content:', error);
    }
  }, [countryId, isLoading, hasMore, loadedCount, loadMore, containerRef]);
}
