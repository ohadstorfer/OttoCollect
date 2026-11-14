import { useEffect, useState } from 'react';

/**
 * Current time that re-renders the caller every `intervalMs` while `enabled`.
 * Used for time-gated UI (e.g. the Price Realized input that opens when an
 * auction starts) so it appears on its own — kept-alive pages like the
 * marketplace never remount, so a one-off `Date.now()` at render goes stale.
 */
export function useNow(intervalMs = 30_000, enabled = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs, enabled]);
  return now;
}
