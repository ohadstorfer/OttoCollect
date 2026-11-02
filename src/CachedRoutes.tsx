import { useContext, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { UNSAFE_LocationContext, useLocation, useRoutes, type RouteObject } from "react-router-dom";
import { KeepAlive, useKeepAliveContext, useLayoutEffectOnCreate } from "keepalive-for-react";
import { KEEP_ALIVE_PATTERNS, isKeepAlivePath, resolveCacheKey } from "@/config/keepAlive";
import { CachedPageContext } from "@/context/CachedPageContext";

/**
 * Scrolls the window to top once, when this cached node is first created.
 *
 * The hook is provided by keepalive-for-react and fires inside the library's
 * mount layout effect — i.e. AFTER the lib has attached the new cache div to
 * the DOM but BEFORE the browser paints. We can't do this scroll in
 * CachedRoutes' own useLayoutEffect because the lib defers its cache-list
 * update with `startTransition`, which lets a paint happen in between — that
 * is what caused the brief flash of the previous page's top.
 */
function FirstMountScrollTop({ children }: { children: ReactNode }) {
  useLayoutEffectOnCreate(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  });
  return <>{children}</>;
}

/**
 * Isolates a cached page from navigation while it is hidden.
 *
 * It hands the page the location it last had while visible. Without this every
 * hidden page re-renders on every route change: useNavigate subscribes to the
 * location and returns a new function when the pathname changes, which re-ran
 * each hidden catalog's data load and sort/group work. The cost grew with each
 * page in the cache until clicks stopped responding on slower machines.
 *
 * It also provides CachedPageContext, because the library's own context changes
 * for every cached page on every navigation (see useCachedPage).
 */
function CachedPageBoundary({ children }: { children: ReactNode }) {
  const { active, _cacheKey: cacheKey } = useKeepAliveContext();
  const location = useContext(UNSAFE_LocationContext);
  const lastVisible = useRef(location);
  if (active) lastVisible.current = location;
  const cachedPage = useMemo(() => ({ active, cacheKey }), [active, cacheKey]);
  return (
    <CachedPageContext.Provider value={cachedPage}>
      <UNSAFE_LocationContext.Provider value={lastVisible.current}>
        {children}
      </UNSAFE_LocationContext.Provider>
    </CachedPageContext.Provider>
  );
}

/**
 * Renders the app routes through a single <KeepAlive> boundary so that the
 * heavy list pages (catalog / collection — see KEEP_ALIVE_PATTERNS) stay
 * mounted in memory when the user opens a detail page and navigates back.
 * Returning is instant: no refetch, no re-render, DOM intact.
 *
 * Also owns window-scroll save/restore for cached pages, since the library
 * only preserves the DOM (it hides inactive nodes with `hidden`) and this app
 * scrolls the window, not an inner container.
 */
export function CachedRoutes({ routes }: { routes: RouteObject[] }) {
  const location = useLocation();
  const element = useRoutes(routes);

  // Cache key per page (see resolveCacheKey): each catalog/collection country
  // gets its own cached instance, while Profile shares one instance across its
  // overview and country-collection views to avoid a remount flicker.
  const activeCacheKey = resolveCacheKey(location.pathname);

  // In-memory scroll positions per cached path. In-memory (not sessionStorage)
  // because it mirrors the keep-alive cache lifetime: both reset on full reload.
  const scrollPositions = useRef<Map<string, number>>(new Map());
  const cached = isKeepAlivePath(location.pathname);

  // Save the current scroll position for the active cached page so we can
  // restore it on return.
  useLayoutEffect(() => {
    if (!cached) return;
    const path = location.pathname;
    const onScroll = () => scrollPositions.current.set(path, window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [cached, location.pathname]);

  // On entering a cached page, restore its saved scroll. The page is kept
  // alive so its DOM (full height) already exists — restoring synchronously in
  // a layout effect avoids a visible jump. useScrollToTop skips these paths.
  useLayoutEffect(() => {
    if (!cached) return;
    const saved = scrollPositions.current.get(location.pathname);
    // Only restore saved scroll here (subsequent visits). First-visit scroll
    // to top is handled by <FirstMountScrollTop> inside KeepAlive so it fires
    // AFTER the library's deferred swap and doesn't flash the previous page.
    // `behavior: 'instant'` overrides the global `scroll-behavior: smooth`
    // (index.css) so there is no scroll motion.
    if (saved != null) window.scrollTo({ top: saved, left: 0, behavior: "instant" });
  }, [cached, location.pathname]);

  return (
    <KeepAlive
      activeCacheKey={activeCacheKey}
      include={KEEP_ALIVE_PATTERNS}
      max={10}
    >
      <CachedPageBoundary>
        <FirstMountScrollTop>{element}</FirstMountScrollTop>
      </CachedPageBoundary>
    </KeepAlive>
  );
}
