import React, { useMemo } from 'react';
import { CollectionItem } from '@/types';
import { useLazyLoading, useLoadForScrollRestoration, useLoadMoreSentinel } from '@/hooks/use-lazy-loading';
import { CollectionItemsGroups } from '@/components/collection/CollectionItemsGroups';
import { Spinner } from '@/components/ui/spinner';
import { useScrollRestoration } from '@/hooks/use-scroll-restoration';

interface LazyCollectionDisplayProps {
  groups: {
    category: string;
    items: CollectionItem[];
    sultanGroups?: { 
      sultan: string; 
      sultan_ar?: string; 
      sultan_tr?: string; 
      items: CollectionItem[] 
    }[];
  }[];
  showSultanGroups: boolean;
  viewMode: 'grid' | 'list';
  isLoading: boolean;
  groupMode: boolean;
  countryId: string; // Add countryId prop for scroll restoration
  onUpdate?: () => Promise<void>;
  isOwner?: boolean;
}

const LazyCollectionDisplay: React.FC<LazyCollectionDisplayProps> = ({
  groups,
  showSultanGroups,
  viewMode,
  isLoading,
  groupMode,
  countryId,
  onUpdate,
  isOwner = false
}) => {
  // Enhanced scroll restoration for collections
  const containerRef = useScrollRestoration(countryId, isLoading, showSultanGroups);


  // Flatten groups for lazy loading
  const flattenedItems = useMemo(() => {
    return groups.map((group, groupIndex) => ({
      group,
      groupIndex,
      type: 'group' as const
    }));
  }, [groups]);

  const { visibleItems, hasMore, loadMore } = useLazyLoading({
    items: flattenedItems,
    initialLoadCount: 8, // Increased for faster initial loading
    loadIncrement: 4, // Increased for faster loading
    resetKey: countryId,
  });

  useLoadForScrollRestoration(countryId, isLoading, hasMore, visibleItems.length, loadMore, containerRef);

  const sentinelRef = useLoadMoreSentinel(loadMore, hasMore && !isLoading, visibleItems.length);



  if (isLoading && visibleItems.length === 0) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner size="lg" />
        <span className="ml-2 text-muted-foreground">Loading collection...</span>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="space-y-6">
      <CollectionItemsGroups
        groups={visibleItems.map(({ group }) => group)}
        showSultanGroups={showSultanGroups}
        viewMode={viewMode}
        countryId={countryId}
        isLoading={isLoading}
        groupMode={groupMode}
        onUpdate={onUpdate || (() => Promise.resolve())}
        isOwner={isOwner}
      />
      <div ref={sentinelRef} aria-hidden="true" />

     

    </div>
  );
};

export default LazyCollectionDisplay;