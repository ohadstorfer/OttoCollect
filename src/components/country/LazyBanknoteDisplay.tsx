import React, { useMemo } from 'react';
import { DetailedBanknote, CollectionItem } from '@/types';
import { useLazyLoading, useLoadForScrollRestoration, useLoadMoreSentinel } from '@/hooks/use-lazy-loading';
import { BanknoteGroups } from '@/components/banknotes/BanknoteGroups';
import { Spinner } from '@/components/ui/spinner';
import { useScrollRestoration } from '@/hooks/use-scroll-restoration';

interface LazyBanknoteDisplayProps {
  groups: {
    category: string;
    items: DetailedBanknote[];
    sultanGroups?: { 
      sultan: string; 
      sultan_ar?: string; 
      sultan_tr?: string; 
      items: DetailedBanknote[] 
    }[];
  }[];
  showSultanGroups: boolean;
  viewMode: 'grid' | 'list';
  countryId: string;
  isLoading: boolean;
  groupMode: boolean;
  userCollection?: CollectionItem[];
}

const LazyBanknoteDisplay: React.FC<LazyBanknoteDisplayProps> = ({
  groups,
  showSultanGroups,
  viewMode,
  countryId,
  isLoading,
  groupMode,
  userCollection = []
}) => {
  // Add scroll restoration for this country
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
    initialLoadCount: 8, // Increased from 5 to 8 groups initially for better scroll restoration
    loadIncrement: 4, // Increased from 3 to 4 groups at a time
    resetKey: countryId,
  });

  useLoadForScrollRestoration(countryId, isLoading, hasMore, visibleItems.length, loadMore, containerRef);

  const sentinelRef = useLoadMoreSentinel(loadMore, hasMore && !isLoading, visibleItems.length);

  if (isLoading && visibleItems.length === 0) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner size="lg" />
        <span className="ml-2 text-muted-foreground">Loading banknotes...</span>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="space-y-6">
      <BanknoteGroups
        groups={visibleItems.map(({ group }) => group)}
        showSultanGroups={showSultanGroups}
        viewMode={viewMode}
        countryId={countryId}
        isLoading={isLoading}
        groupMode={groupMode}
        userCollection={userCollection}
      />
      <div ref={sentinelRef} aria-hidden="true" />

      {/* Empty state */}
      {!isLoading && visibleItems.length === 0 && (
        <div className="text-center py-12">
          <p className="text-muted-foreground">No banknotes found</p>
        </div>
      )}
    </div>
  );
};

export default LazyBanknoteDisplay;