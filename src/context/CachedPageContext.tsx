import { createContext, useContext } from 'react';

export type CachedPage = {
  /** True while this cached page is the visible one. */
  active: boolean;
  /** Empty outside <KeepAlive>. */
  cacheKey: string;
};

export const CachedPageContext = createContext<CachedPage>({ active: false, cacheKey: '' });

/**
 * Use this instead of keepalive-for-react's useKeepAliveContext: the library's
 * context value changes for every cached page on every navigation, which
 * re-renders each consumer even while hidden. This one only changes when the
 * page is shown or hidden.
 */
export const useCachedPage = () => useContext(CachedPageContext);
