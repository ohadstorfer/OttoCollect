import React, { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { DynamicFilterState } from "@/types/filter";
import { CountryHeader } from "@/components/country/CountryHeader";
import { CountryFilterSection } from "@/components/country/CountryFilterSection";
import { useCountryData } from "@/hooks/use-country-data";
import { useCollectionItemsFetching } from "@/hooks/use-collection-items-fetching";
import { useBanknoteSorting } from "@/hooks/use-banknote-sorting";
import { useBanknoteGroups } from "@/hooks/use-banknote-groups";
import { getSultanOrderMap } from "@/services/sultanOrderService";
import { matchesPickSearch } from "@/utils/pickSearch";
import { useAuth } from "@/context/AuthContext";
import { CollectionItemsDisplay } from "@/components/country/CollectionItemsDisplay";
import CountryDetailMissingItems from "@/pages/CountryDetailMissingItems";
import { FilterOption } from "@/components/filter/BaseBanknoteFilterProfile";
import { useCountryCategoryDefs } from "@/hooks/useCountryCategoryDefs";
import { useCountryTypeDefs } from "@/hooks/useCountryTypeDefs";
import { BanknoteFilterCollection } from '@/components/filter/BanknoteFilterCollection';
import { useCollectionData } from '@/hooks/use-collection-data';
import { useCountryFilters } from '@/hooks/useCountryFilters';
import { cn } from "@/lib/utils";
import { statisticsService } from "@/services/statisticsService";
import { CollectionItem } from "@/types";
import { useScrollRestoration } from '@/hooks/use-scroll-restoration';
import { Button } from "@/components/ui/button";
import { useCachedPage } from '@/context/CachedPageContext';
import { WishlistProvider } from '@/context/WishlistContext';
import { getCollectionVersion, drainCollectionPatches } from '@/lib/collectionRefresh';

const DEFAULT_SORT_FIELDS = ['extPick'];

// Sorting and grouping work on banknotes; swap each one back for its collection item.
function mapGroupsToCollectionItems(groups: any[], items: CollectionItem[]) {
  const itemsById = new Map(items.map(item => [item.id, item]));
  const toCollectionItems = (banknotes: any[]) =>
    banknotes.map(banknote => itemsById.get(banknote.collectionItemId)).filter(Boolean) as any[];

  return groups.map(group => ({
    category: group.category,
    category_ar: group.category_ar,
    category_tr: group.category_tr,
    items: toCollectionItems(group.items),
    sultanGroups: group.sultanGroups?.map((sultanGroup: any) => ({
      sultan: sultanGroup.sultan,
      sultan_ar: sultanGroup.sultan_ar,
      sultan_tr: sultanGroup.sultan_tr,
      items: toCollectionItems(sultanGroup.items)
    }))
  }));
}

interface CountryDetailCollectionProps {
  userId?: string;  // Optional user ID prop for viewing other users' collections
  countryName?: string; // Optional country name prop when not using URL params
  profileView?: boolean; // New prop to indicate if we're in profile view
  onBackToCountries?: () => void; // Make this optional
  profileData?: {
    id: string;
    username: string;
    avatarUrl?: string;
    rank?: string;
  };
}

const CountryDetailCollection: React.FC<CountryDetailCollectionProps> = ({ 
  userId, 
  countryName,
  profileView = false,
  onBackToCountries,
  profileData
}) => {
  const { country } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [sultanOrderMap, setSultanOrderMap] = useState<Map<string, number>>(new Map());
  const [isFullyLoaded, setIsFullyLoaded] = useState(false);
  const [showLoadingIndicator, setShowLoadingIndicator] = useState(false);
  // Collection search is ephemeral and local: `search` in the shared store is
  // catalog-only by design, so the collection must not read/write it (otherwise
  // a search typed in the catalog would leak into the collection and vice versa).
  const [search, setSearch] = useState('');
  
  // Define effectiveCountryName first
  const effectiveCountryName = countryName || (country ? decodeURIComponent(country) : "");
  
  // Determine if current user is owner of the collection
  const isOwner = !userId || (user && userId === user.id);
  const effectiveUserId = userId || user?.id;

  const {
    countryId,
    countryData,
    categoryOrder,
    sultans,
    currencies,
    loading: countryLoading
  } = useCountryData({
    countryName: effectiveCountryName,
    navigate
  });

  // Shared filter store is the single source of truth for collection filters,
  // view mode, group mode and search. The hook owns hydration + persistence.
  // The same store is keyed by countryId, so catalog <-> collection stay in sync.
  const { state: cf, setViewMode: cfSetViewMode, setGroupMode: cfSetGroupMode, patch: cfPatch } =
    useCountryFilters(countryId, countryData?.name ?? '');

  const filters: DynamicFilterState = useMemo(() => ({
    search,
    categories: cf.categories,
    types: cf.types,
    sort: cf.sort,
  }), [search, cf.categories, cf.types, cf.sort]);
  const viewMode = cf.viewMode;
  const groupMode = cf.groupMode;
  const preferencesLoaded = cf.hydrated;

  // Enhanced scroll restoration for collections
  const containerRef = useScrollRestoration(countryId || '', countryLoading, false);
  
  // Debug state for scroll restoration
  const [showDebugPanel, setShowDebugPanel] = useState(false);
  const [debugLogs, setDebugLogs] = useState<string[]>([]);

  // Function to collect debug logs from scroll restoration
  const collectDebugLogs = useCallback(() => {
    if (containerRef.current) {
      const scrollLogs = (containerRef.current as any).getScrollRestorationLogs?.() || [];
      const lazyLogs = (containerRef.current as any).getLazyCollectionDebugLogs?.() || [];
      setDebugLogs([...scrollLogs, ...lazyLogs]);
    }
  }, [containerRef]);

  // Toggle debug panel
  const toggleDebugPanel = useCallback(() => {
    setShowDebugPanel(prev => !prev);
    if (!showDebugPanel) {
      collectDebugLogs();
    }
  }, [showDebugPanel, collectDebugLogs]);

  // Refresh debug logs
  const refreshDebugLogs = useCallback(() => {
    collectDebugLogs();
  }, [collectDebugLogs]);
  
  // Then use countryId in handleProfileNavigation after it's defined
  const handleProfileNavigation = useCallback(() => {
    if (effectiveCountryName && countryId) {
      // Store both country name and ID
      const countryData = {
        id: countryId,
        name: effectiveCountryName
      };
      sessionStorage.setItem('lastViewedCountry', JSON.stringify(countryData));
    }
    
    // Navigate to profile with country in URL if we're in profile view
    if (profileView && userId) {
      const encodedCountryName = encodeURIComponent(effectiveCountryName);
      navigate(`/profile/${userId}/${encodedCountryName}`);
    } else {
    navigate(`/profile/${userId || user?.id}`);
    }
  }, [effectiveCountryName, countryId, userId, user?.id, navigate, profileView]);

  // Fetch sultan order map when country changes
  useEffect(() => {
    if (countryId) {
      getSultanOrderMap(countryId).then(setSultanOrderMap).catch(() => setSultanOrderMap(new Map()));
    }
  }, [countryId]);
  
  const [activeTab, setActiveTab] = useState<'collection' | 'wishlist' | 'missing' | 'sale'>('collection');
  // Use the new optimized collection data hook
  const {
    collectionItems,
    allBanknotes,
    wishlistItems,
    missingBanknotes,
    loading: collectionDataLoading,
    error: collectionDataError,
    refresh,
    applyPatches
  } = useCollectionData({
    countryId: countryId || '',
    userId: effectiveUserId || '',
    countryName: effectiveCountryName,
    filters,
    skipInitialFetch: false // Changed from !preferencesLoaded to false to prevent flash
  });
  
  // Show loading indicator after a short delay to prevent flashing
  useEffect(() => {
    const isLoading = countryLoading || collectionDataLoading;
    if (isLoading && !showLoadingIndicator) {
      const timer = setTimeout(() => {
        setShowLoadingIndicator(true);
      }, 300); // Show loading indicator after 300ms of loading
      
      return () => clearTimeout(timer);
    } else if (!isLoading) {
      setShowLoadingIndicator(false);
    }
  }, [countryLoading, collectionDataLoading, showLoadingIndicator]);
  
  // Determine when the component is fully loaded
  useEffect(() => {
    const isLoaded = !countryLoading && !collectionDataLoading && countryId && effectiveCountryName;
    if (isLoaded && !isFullyLoaded) {
      // Small delay to ensure all content is rendered
      const timer = setTimeout(() => {
        setIsFullyLoaded(true);
      }, 100);
      
      return () => clearTimeout(timer);
    }
  }, [countryLoading, collectionDataLoading, countryId, effectiveCountryName, isFullyLoaded]);

  // Track collection view when page is loaded (skip when the viewer is the owner)
  useEffect(() => {
    if (countryId && effectiveUserId && isFullyLoaded && !isOwner) {
      statisticsService.trackCollectionView(effectiveUserId, countryId, user?.id);
    }
  }, [countryId, effectiveUserId, user?.id, isFullyLoaded, isOwner]);

  // Apply pending mutations from a detail page (edit/delete) when this
  // kept-alive page becomes active again. Patches are applied synchronously
  // so the change is visible instantly — no fetch, no flicker. The silent
  // refresh after that is a safety net for anything the patches couldn't
  // capture (e.g. shape mismatches). `silent: true` skips the global loading
  // spinner so cards update in place.
  const { active } = useCachedPage();
  const lastVersionRef = useRef<number>(getCollectionVersion(effectiveUserId || ''));
  const silentRefresh = useCallback(async () => {
    await refresh({ silent: true });
    if (effectiveUserId) lastVersionRef.current = getCollectionVersion(effectiveUserId);
  }, [refresh, effectiveUserId]);
  useEffect(() => {
    if (!active || !effectiveUserId) return;
    const current = getCollectionVersion(effectiveUserId);
    if (current === lastVersionRef.current) return;
    const patches = drainCollectionPatches(effectiveUserId);
    if (patches.length) applyPatches(patches);
    void silentRefresh();
  }, [active, effectiveUserId, silentRefresh, applyPatches]);
  


  // Add hooks for categories and types
  const { categories: categoryDefs, loading: categoriesLoading } = useCountryCategoryDefs(effectiveCountryName);
  const { types: typeDefs, loading: typesLoading } = useCountryTypeDefs(effectiveCountryName);
  
  // Use the collection items from the optimized hook
  const finalCollectionItems = collectionItems;

  // Filter collection items before sorting/grouping
  const filteredCollectionItems = useMemo(() => {


    // Create a map of category names to IDs
    const categoryNameToId = (categoryDefs || []).reduce((acc, cat) => {
      acc[cat.name] = cat.id;
      return acc;
    }, {} as Record<string, string>);

    // Create a map of type names to IDs
    const typeNameToId = (typeDefs || []).reduce((acc, type) => {
      acc[type.name] = type.id;
      return acc;
    }, {} as Record<string, string>);



    const filtered = finalCollectionItems.filter(item => {
      if (!item.banknote) return false;

      // Search filter
      if (filters.search) {
        const searchLower = filters.search.toLowerCase();
        const matches =
          (item.banknote.denomination && item.banknote.denomination.toLowerCase().includes(searchLower)) ||
          (item.banknote.sultanName && item.banknote.sultanName.toLowerCase().includes(searchLower)) ||
          matchesPickSearch(item.banknote.extendedPickNumber, searchLower) ||
          matchesPickSearch(item.banknote.newExtendedPickNumber, searchLower) ||
          (item.banknote.category && item.banknote.category.toLowerCase().includes(searchLower)) ||
          (item.banknote.type && item.banknote.type.toLowerCase().includes(searchLower));
        
        if (!matches) {
          
          return false;
        }
      }

      // Categories filter - only apply if categories are selected and we have category mappings
      if (filters.categories && filters.categories.length > 0 && Object.keys(categoryNameToId).length > 0) {
        // Get the category ID for this item's category name
        const itemCategoryId = categoryNameToId[item.banknote.category];
        
        // If we have a category ID for this item, check if it matches the selected categories
        if (itemCategoryId) {
          const categoryMatch = filters.categories.includes(itemCategoryId);
          
          if (!categoryMatch) {
            
            return false;
          }
        }
        // If no category ID is found for this item, don't filter it out - show all items
        // This ensures that items with missing or unmapped categories are still displayed
      }



      // IMPORTANT NOTE- WHEN WE WILL TRY TO "BRING BACK" THE TYPES FILTER, BRING BACK THE CODE BELOW:

      // Types filter - only apply if types are selected and we have type mappings
      // if (filters.types && filters.types.length > 0 && Object.keys(typeNameToId).length > 0) {
      //   // Get the type ID for this item's type name
      //   const itemTypeId = typeNameToId[item.banknote.type];
        
      //   // If we have a type ID for this item, check if it matches the selected types
      //   if (itemTypeId) {
      //     const typeMatch = filters.types.includes(itemTypeId);
          
      //     if (!typeMatch) {
      //       console.log("[CollectionItems] Type mismatch:", {
      //         itemId: item.id,
      //         itemType: item.banknote.type,
      //         itemTypeId,
      //         selectedTypes: filters.types
      //       });
      //       return false;
      //     }
      //   }
      //   // If no type ID is found for this item, don't filter it out - show all items
      //   // This ensures that items with missing or unmapped types are still displayed
      // }

      return true;
    });

    

    return filtered;
  }, [finalCollectionItems, filters, categoryDefs, typeDefs]);

  // Separate sale items from regular collection items
  const filteredCollectionItemsForSale = useMemo(() => {
    return filteredCollectionItems.filter(item => item.isForSale === true);
  }, [filteredCollectionItems]);

  const filteredCollectionItemsRegular = useMemo(() => {
    return filteredCollectionItems.filter(item => item.isForSale !== true);
  }, [filteredCollectionItems]);


  // Map collection items to a format compatible with the sorting hook
  const collectionItemsForSorting = useMemo(() => filteredCollectionItemsRegular.map(item => ({
    ...item.banknote,
    collectionData: {
      id: item.id,
      condition: item.condition,
      purchaseDate: item.purchaseDate,
      isForSale: item.isForSale,
      salePrice: item.salePrice
    },
    // Add a reference to the original collection item ID
    collectionItemId: item.id
  })), [filteredCollectionItemsRegular]);

  // Apply default 'extPick' sort for collection items when no sort is selected
  const collectionSortFields = filters.sort.length > 0 ? filters.sort : DEFAULT_SORT_FIELDS;
  const sortedCollectionItems = useBanknoteSorting({
    banknotes: collectionItemsForSorting,
    currencies,
    sortFields: collectionSortFields
  });

  // Transform the sorted detailed banknotes back to collection items using the stored collectionItemId
  const sortedCollectionItemsWithData = useMemo(() => sortedCollectionItems.map(sortedBanknote => {
    // Use the direct reference to the collection item ID
    const originalItem = filteredCollectionItemsRegular.find(item => item.id === (sortedBanknote as any).collectionItemId);
    if (!originalItem) {
      console.error("Could not find original collection item for ID:", (sortedBanknote as any).collectionItemId);
      return null;
    }
    
    // Create a new item that preserves the sorted banknote's extendedPickNumber
    return {
      ...originalItem,
      banknote: {
        ...originalItem.banknote,
        // Preserve the extendedPickNumber from the sorted banknote
        extendedPickNumber: (sortedBanknote as any).extendedPickNumber || originalItem.banknote?.extendedPickNumber
      }
    };
  }).filter(Boolean) as any[], [sortedCollectionItems, filteredCollectionItemsRegular]); // Filter out any null values

  

  const groupedItems = useBanknoteGroups(
    sortedCollectionItems, 
    collectionSortFields, 
    categoryOrder,
    sultans,
    countryId,
    sultanOrderMap
  );

  

  // Convert grouped banknotes to grouped collection items
  const groupedCollectionItems = useMemo(
    () => mapGroupsToCollectionItems(groupedItems, filteredCollectionItemsRegular),
    [groupedItems, filteredCollectionItemsRegular]
  );

  // Sort and group sale items
  const saleItemsForSorting = useMemo(() => filteredCollectionItemsForSale.map(item => ({
    ...item.banknote,
    collectionData: {
      id: item.id,
      condition: item.condition,
      purchaseDate: item.purchaseDate,
      isForSale: item.isForSale,
      salePrice: item.salePrice
    },
    collectionItemId: item.id
  })), [filteredCollectionItemsForSale]);

  // Apply default 'extPick' sort for sale items when no sort is selected
  const saleSortFields = filters.sort.length > 0 ? filters.sort : DEFAULT_SORT_FIELDS;
  const sortedSaleItems = useBanknoteSorting({
    banknotes: saleItemsForSorting,
    currencies,
    sortFields: saleSortFields
  });

  const sortedSaleItemsWithData = useMemo(() => sortedSaleItems.map(sortedBanknote => {
    const originalItem = filteredCollectionItemsForSale.find(item => item.id === (sortedBanknote as any).collectionItemId);
    if (!originalItem) {
      console.error("Could not find original sale item for ID:", (sortedBanknote as any).collectionItemId);
      return null;
    }
    
    // Create a new item that preserves the sorted banknote's extendedPickNumber
    return {
      ...originalItem,
      banknote: {
        ...originalItem.banknote,
        // Preserve the extendedPickNumber from the sorted banknote
        extendedPickNumber: (sortedBanknote as any).extendedPickNumber || originalItem.banknote?.extendedPickNumber
      }
    };
  }).filter(Boolean) as any[], [sortedSaleItems, filteredCollectionItemsForSale]);

  const groupedSaleItems = useBanknoteGroups(
    sortedSaleItems,
    saleSortFields,
    categoryOrder,
    sultans,
    countryId,
    sultanOrderMap
  );

  const groupedSaleCollectionItems = useMemo(
    () => mapGroupsToCollectionItems(groupedSaleItems, filteredCollectionItemsForSale),
    [groupedSaleItems, filteredCollectionItemsForSale]
  );

  const handleFilterChange = useCallback((newFilters: Partial<DynamicFilterState>) => {
    const { search: newSearch, categories, types, sort } = newFilters;
    // Search stays local (collection-only); only categories/types/sort go to the
    // shared store so they stay in sync with the catalog.
    if (newSearch !== undefined) setSearch(newSearch);
    const partial: Record<string, unknown> = {};
    if (categories !== undefined) partial.categories = categories;
    if (types !== undefined) partial.types = types;
    if (sort !== undefined) partial.sort = sort;
    cfPatch(partial);
  }, [cfPatch]);

  const handleViewModeChange = useCallback((mode: 'grid' | 'list') => {
    cfSetViewMode(mode);
  }, [cfSetViewMode]);

  const handleGroupModeChange = useCallback((mode: boolean) => {
    cfSetGroupMode(mode);
  }, [cfSetGroupMode]);

  // While auth is still resolving there is no user id yet, so no fetch has run;
  // keep the spinner instead of flashing the "Go to Filter" empty state.
  const waitingForUser = !effectiveUserId && authLoading;
  const isLoading = countryLoading || collectionDataLoading || waitingForUser;



  // Determine the return path - if we're in profile view, it should return to profile
  const returnPath = userId ? `/profile/${user?.username}` : '/collection';

  // Remove the old useEffect hooks that were fetching data individually
  // The useCollectionData hook now handles all data fetching in parallel

  // Use the missing banknotes from the optimized hook
  const finalMissingBanknotes = missingBanknotes;

  
  // 1. Map missing banknotes to CollectionItem structure
  const missingCollectionItems = useMemo(() => finalMissingBanknotes.map(banknote => {
    // Get image URLs from the banknote
    const obverseImage = banknote.imageUrls?.[0] || '';
    const reverseImage = banknote.imageUrls?.[1] || '';

    const mappedItem = {
      ...banknote, // spread all fields to top level for grouping/sorting
      id: banknote.id,
      userId: '',
      banknoteId: banknote.id,
      banknote, // keep the full object for the card
      isForSale: false,
      is_unlisted_banknote: false,
      isMissing: true,
      // Ensure correct field names for sorting (map from database fields to expected fields)
      sultanName: banknote.sultanName || (banknote as any).sultan_name || '',
      denomination: banknote.denomination || (banknote as any).face_value || '',
      extendedPickNumber: banknote.extendedPickNumber || (banknote as any).extended_pick_number || '',
      // Add image fields with correct mapping
      obverseImage,
      reverseImage,
      obverse_image_watermarked: null,
      reverse_image_watermarked: null,
      obverse_image_thumbnail: obverseImage,
      reverse_image_thumbnail: reverseImage,
      hide_images: false,
      // Add other fields that might be needed
      condition: null,
      grade: null,
      grade_by: null,
      grade_condition_description: null,
      publicNote: null,
      privateNote: null,
      purchasePrice: null,
      purchaseDate: null,
      location: null,
      orderIndex: null,
      createdAt: banknote.createdAt,
      updatedAt: banknote.updatedAt
    };

    return mappedItem;
  }), [finalMissingBanknotes]);

  
  const missingBanknoteIds = useMemo(() => finalMissingBanknotes.map(b => b.id), [finalMissingBanknotes]);

  // Filter missingCollectionItems before sorting/grouping
  const filteredMissingCollectionItems = useMemo(() => {
    // Create a map of category names to IDs
    const categoryNameToId = (categoryDefs || []).reduce((acc, cat) => {
      acc[cat.name] = cat.id;
      return acc;
    }, {} as Record<string, string>);

    // Create a map of type names to IDs
    const typeNameToId = (typeDefs || []).reduce((acc, type) => {
      acc[type.name] = type.id;
      return acc;
    }, {} as Record<string, string>);
    

    const filtered = missingCollectionItems.filter(item => {
      // Search filter
      if (filters.search) {
        const searchLower = filters.search.toLowerCase();
        const matches =
          (item.denomination && item.denomination.toLowerCase().includes(searchLower)) ||
          (item.sultanName && item.sultanName.toLowerCase().includes(searchLower)) ||
          matchesPickSearch(item.extendedPickNumber, searchLower) ||
          matchesPickSearch(item.newExtendedPickNumber, searchLower) ||
          (item.category && item.category.toLowerCase().includes(searchLower)) ||
          (item.type && item.type.toLowerCase().includes(searchLower));
        
        if (!matches) return false;
      }

      // Categories filter - only apply if categories are selected and we have category mappings
      if (filters.categories && filters.categories.length > 0 && Object.keys(categoryNameToId).length > 0) {
        // Get the category ID for this item's category name
        const itemCategoryId = categoryNameToId[item.category];
        
        if (!itemCategoryId) return false;

        const categoryMatch = filters.categories.includes(itemCategoryId);
        
        if (!categoryMatch) return false;
      }

      // Types filter - only apply if types are selected and we have type mappings
      if (filters.types && filters.types.length > 0 && Object.keys(typeNameToId).length > 0) {
        // Get the type ID for this item's type name
        let itemTypeId = typeNameToId[item.type];
        
        // Handle singular/plural mismatch for "Issued note" vs "Issued notes"
        if (!itemTypeId && item.type === 'Issued note') {
          itemTypeId = typeNameToId['Issued notes'];
        }
        if (!itemTypeId && item.type === 'Issued notes') {
          itemTypeId = typeNameToId['Issued note'];
        }
        
        // If we have a type ID for this item, check if it matches the selected types
        if (itemTypeId) {
          const typeMatch = filters.types.includes(itemTypeId);
          
          if (!typeMatch) {
            return false;
          }
        }
        // If no type ID is found for this item, don't filter it out - show all items
        // This ensures that items with missing or unmapped types are still displayed
      }

      return true;
    });

    
    return filtered;
  }, [missingCollectionItems, filters, categoryDefs, typeDefs]);

  // 2. Use the same sorting and grouping hooks for missing items - ensure default sort is applied
  const missingSortFields = filters.sort.length > 0 ? filters.sort : DEFAULT_SORT_FIELDS;
  
  const sortedMissingItems = useBanknoteSorting({
    banknotes: filteredMissingCollectionItems,
    currencies,
    sortFields: missingSortFields
  });
  
  
  const groupedMissingItems = useBanknoteGroups(
    sortedMissingItems,
    missingSortFields,
    categoryOrder,
    sultans,
    countryId,
    sultanOrderMap
  );
  
  
  // Map wishlist items to collection-like structure (similar to missing items)
  const wishlistCollectionItems = useMemo(() => {
    return wishlistItems.map(item => {
      const banknote = item.enhanced_banknotes_with_translations;
      
      if (!banknote) {
        console.error("[WishlistItems] No banknote data found for item:", item);
        return null;
      }
      
      // Get image URLs from banknote data
      const obverseImage = banknote.imageUrls && banknote.imageUrls.length > 0 
        ? banknote.imageUrls[0] 
        : "/placeholder.svg";
      const reverseImage = banknote.imageUrls && banknote.imageUrls.length > 1 
        ? banknote.imageUrls[1] 
        : "/placeholder.svg";

      const mappedItem = {
        ...banknote, // spread all fields to top level for grouping/sorting
        id: item.id, // wishlist item id
        userId: '',
        banknoteId: banknote.id,
        banknote, // keep the full object for the card
        wishlistItemId: item.id,
        isForSale: false,
        is_unlisted_banknote: false,
        isWishlist: true,
        // Ensure correct field names for sorting (map from database fields to expected fields)
        sultanName: banknote.sultanName || (banknote as any).sultan_name || '',
        denomination: banknote.denomination || (banknote as any).face_value || '',
        extendedPickNumber: banknote.extendedPickNumber || (banknote as any).extended_pick_number || '',
        // Add image fields with correct mapping
        obverseImage,
        reverseImage,
        obverse_image_watermarked: null,
        reverse_image_watermarked: null,
        obverse_image_thumbnail: obverseImage,
        reverse_image_thumbnail: reverseImage,
        hide_images: false,
        // Add other fields that might be needed
        condition: null,
        grade: null,
        grade_by: null,
        grade_condition_description: null,
        publicNote: null,
        privateNote: null,
        purchasePrice: null,
        purchaseDate: null,
        location: null,
        orderIndex: null,
        createdAt: banknote.createdAt,
        updatedAt: banknote.updatedAt
      };
      
      return mappedItem;
    }).filter(Boolean);
  }, [wishlistItems]);

  // Filtering logic (same as missing items)
  const filteredWishlistCollectionItems = useMemo(() => {

    // Create a map of category names to IDs
    const categoryNameToId = (categoryDefs || []).reduce((acc, cat) => {
      acc[cat.name] = cat.id;
      return acc;
    }, {} as Record<string, string>);

    // Create a map of type names to IDs
    const typeNameToId = (typeDefs || []).reduce((acc, type) => {
      acc[type.name] = type.id;
      return acc;
    }, {} as Record<string, string>);

    const filtered = wishlistCollectionItems.filter(item => {

      // Search filter
      if (filters.search) {
        const searchLower = filters.search.toLowerCase();
        const matches =
          (item.denomination && item.denomination.toLowerCase().includes(searchLower)) ||
          (item.sultanName && item.sultanName.toLowerCase().includes(searchLower)) ||
          matchesPickSearch(item.extendedPickNumber, searchLower) ||
          matchesPickSearch(item.newExtendedPickNumber, searchLower) ||
          (item.category && item.category.toLowerCase().includes(searchLower)) ||
          (item.type && item.type.toLowerCase().includes(searchLower));
        if (!matches) return false;
      }
      
      // Categories filter
      if (filters.categories && filters.categories.length > 0 && Object.keys(categoryNameToId).length > 0) {
        const itemCategoryId = categoryNameToId[item.category];
        if (!itemCategoryId) return false;
        if (!filters.categories.includes(itemCategoryId)) return false;
      }

      // Types filter
      if (filters.types && filters.types.length > 0 && Object.keys(typeNameToId).length > 0) {
        const itemTypeId = typeNameToId[item.type];
        if (!itemTypeId) return false;
        if (!filters.types.includes(itemTypeId)) return false;
      }

      return true;
    });

    return filtered;
  }, [wishlistCollectionItems, filters, categoryDefs, typeDefs]);

  // Sorting and grouping - ensure default sort is applied
  const wishlistSortFields = filters.sort.length > 0 ? filters.sort : DEFAULT_SORT_FIELDS;
  
  const sortedWishlistItems = useBanknoteSorting({
    banknotes: filteredWishlistCollectionItems,
    currencies,
    sortFields: wishlistSortFields
  });
  
  const groupedWishlistItems = useBanknoteGroups(
    sortedWishlistItems,
    wishlistSortFields,
    categoryOrder,
    sultans,
    countryId,
    sultanOrderMap
  );

  // Function to get items in the exact order they appear on the page
  const getRenderedItemsForExport = useCallback((activeTab: string) => {
    switch (activeTab) {
      case 'collection': {
        const flattenedItems: CollectionItem[] = [];
        
        // Process each group in order
        groupedCollectionItems.forEach(group => {
          if (group.sultanGroups && group.sultanGroups.length > 0) {
            // If there are sultan groups, add items from each sultan group in order
            group.sultanGroups.forEach(sultanGroup => {
              flattenedItems.push(...sultanGroup.items);
            });
          } else {
            // If no sultan groups, add items directly from the group
            flattenedItems.push(...group.items);
          }
        });
        
        return flattenedItems;
      }
        
      case 'sale': {
        const flattenedItems: CollectionItem[] = [];
        
        groupedSaleCollectionItems.forEach(group => {
          if (group.sultanGroups && group.sultanGroups.length > 0) {
            group.sultanGroups.forEach(sultanGroup => {
              flattenedItems.push(...sultanGroup.items);
            });
          } else {
            flattenedItems.push(...group.items);
          }
        });
        
        return flattenedItems;
      }
        
      case 'missing': {
        
        const flattenedItems: CollectionItem[] = [];
        
        groupedMissingItems.forEach((group, groupIndex) => {
          if (group.sultanGroups && group.sultanGroups.length > 0) {
            group.sultanGroups.forEach(sultanGroup => {
              flattenedItems.push(...sultanGroup.items);
            });
          } else {
            flattenedItems.push(...group.items);
          }
        });
        
        
        return flattenedItems;
      }
        
      case 'wishlist': {
        const flattenedItems: CollectionItem[] = [];
        
        groupedWishlistItems.forEach(group => {
          if (group.sultanGroups && group.sultanGroups.length > 0) {
            group.sultanGroups.forEach(sultanGroup => {
              flattenedItems.push(...sultanGroup.items);
            });
          } else {
            flattenedItems.push(...group.items);
          }
        });
        
        return flattenedItems;
      }
        
      default:
        return [];
    }
  }, [groupedCollectionItems, groupedSaleCollectionItems, groupedMissingItems, groupedWishlistItems]);

  // On mount, restore tab from sessionStorage if available
  useEffect(() => {
    const savedTab = sessionStorage.getItem('countryDetailActiveTab');
    if (savedTab === 'collection' || savedTab === 'missing' || savedTab === 'wishlist' || savedTab === 'sale') {
      setActiveTab(savedTab);
    }
  }, []);

  // Handler to change tab and persist it
  const handleTabChange = (tab: 'collection' | 'missing' | 'wishlist' | 'sale') => {
    if (tab === 'missing') {
    }
    setActiveTab(tab);
    sessionStorage.setItem('countryDetailActiveTab', tab);
  };

  return (
    <div ref={containerRef} className={cn(
      "bg-card border rounded-lg p-1 sm:p-6 -mb-11 ",
       "w-[96%] sm:w-[92%] mx-auto"
    )}>
      
      <BanknoteFilterCollection
        countryId={countryId}
        countryName={effectiveCountryName}
        countryNameAr={countryData?.name_ar}
        countryNameTr={countryData?.name_tr}
        onFilterChange={handleFilterChange}
        currentFilters={filters}
        isLoading={isLoading}
        viewMode={viewMode}
        onViewModeChange={handleViewModeChange}
        groupMode={groupMode}
        onGroupModeChange={handleGroupModeChange}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        isOwner={isOwner}
        profileUser={profileData}
        onBackToCountries={onBackToCountries}
        collectionItems={collectionItems}
        sortedCollectionItems={sortedCollectionItemsWithData}
        sortedSaleItems={sortedSaleItemsWithData}
        preferencesLoaded={preferencesLoaded}
        sortedMissingItems={sortedMissingItems}
        sortedWishlistItems={sortedWishlistItems}
        getFlattenedItemsForExport={getRenderedItemsForExport}
      />

      {/* Conditionally render content based on activeTab */}
      {activeTab === 'collection' && (
        <CollectionItemsDisplay
          groups={groupedCollectionItems}
          showSultanGroups={filters.sort.includes('sultan')}
          viewMode={viewMode}
          countryId={countryId}
          isLoading={isLoading}
          groupMode={groupMode}
          isOwner={isOwner}
          activeTab={activeTab}
          countryName={effectiveCountryName}
          filters={filters}
          onRefresh={silentRefresh}
        />
      )}
      {activeTab === 'missing' && (
        (() => {
          
          return (
            <WishlistProvider banknoteIds={missingBanknoteIds}>
              <CollectionItemsDisplay
                groups={groupedMissingItems}
                showSultanGroups={missingSortFields.includes('sultan')}
                viewMode={viewMode}
                countryId={countryId}
                isLoading={isLoading}
                groupMode={groupMode}
                isOwner={isOwner}
                activeTab={activeTab}
                countryName={effectiveCountryName}
                filters={filters}
                onRefresh={silentRefresh}
              />
            </WishlistProvider>
          );
        })()
      )}
      {activeTab === 'wishlist' && (
        <CollectionItemsDisplay
          groups={groupedWishlistItems}
          showSultanGroups={wishlistSortFields.includes('sultan')}
          viewMode={viewMode}
          countryId={countryId}
          isLoading={collectionDataLoading || waitingForUser}
          groupMode={groupMode}
          isOwner={isOwner}
          activeTab={activeTab}
          countryName={effectiveCountryName}
          filters={filters}
          hasAnyItems={wishlistItems && wishlistItems.length > 0}
          onRefresh={silentRefresh}
        />
      )}
      {activeTab === 'sale' && (
        <CollectionItemsDisplay
          groups={groupedSaleCollectionItems}
          showSultanGroups={filters.sort.includes('sultan')}
          viewMode={viewMode}
          countryId={countryId}
          isLoading={isLoading}
          groupMode={groupMode}
          isOwner={isOwner}
          activeTab={activeTab}
          countryName={effectiveCountryName}
          filters={filters}
          hasAnyItems={collectionItems && collectionItems.some(item => item.isForSale)}
          onRefresh={silentRefresh}
        />
      )}

    </div>
  );
};


export default CountryDetailCollection;
