import { supabase } from '@/integrations/supabase/client';

export interface UserStats {
  date: string;
  totalRegisteredUsers: number;
  weeklyGuestVisits: number;
  weeklyActiveUsers: number;
}

export interface CatalogStats {
  date: string;
  countryId: string;
  countryName: string;
  totalViews: number;
  totalCollections: number;
  totalItems: number;
  itemsMissingPhotos: number;
  itemsWithPhotos: number;
}

export interface MarketplaceItemStats {
  marketplaceItemId: string;
  referenceCode: string | null;
  sellerUsername: string | null;
  itemName: string | null;
  country: string | null;
  listingType: 'sale' | 'auction';
  status: string | null;
  isArchived: boolean;
  totalViews: number;
  sourceClicks: number;
  chatMessages: number;
}

export interface ChatDigestConsentStats {
  totalMembers: number;
  consentedMembers: number;
}

export interface BlogStats {
  date: string;
  totalBlogPosts: number;
}

export interface ForumStats {
  date: string;
  totalForumPosts: number;
}

export interface CollectionViewStats {
  userId: string;
  username: string;
  countryId: string;
  countryName: string;
  totalViews: number;
}

export interface BlogPostViewStats {
  postId: string;
  postTitle: string;
  totalViews: number;
}

export const statisticsService = {
  // Generate daily statistics
  async generateDailyStats(date?: string) {
    const { error } = await supabase.rpc('generate_daily_statistics', {
      target_date: date || new Date().toISOString().split('T')[0]
    });
    
    if (error) throw error;
  },

  // User Statistics
  async getUserStats(daysBack: number = 30): Promise<UserStats[]> {
    const { data, error } = await supabase
      .from('daily_user_stats')
      .select('*')
      .order('date', { ascending: false })
      .limit(daysBack);
    
    if (error) throw error;
    
    return data.map(item => ({
      date: item.date,
      totalRegisteredUsers: item.total_registered_users,
      weeklyGuestVisits: item.weekly_guest_visits,
      weeklyActiveUsers: item.weekly_active_users
    }));
  },

  // Current user totals
  async getCurrentUserTotals() {
    const [registeredResult, weeklyGuestsResult, weeklyActiveResult] = await Promise.all([
      supabase.from('profiles').select('id', { count: 'exact', head: true }),
      supabase.rpc('get_weekly_guest_visits'),
      supabase.rpc('get_weekly_active_users')
    ]);

    return {
      totalRegistered: registeredResult.count || 0,
      weeklyGuests: weeklyGuestsResult.data || 0,
      weeklyActive: weeklyActiveResult.data || 0
    };
  },

  // Catalog Statistics
  async getCatalogStats(daysBack: number = 30): Promise<CatalogStats[]> {
    const { data, error } = await supabase
      .from('daily_catalog_stats')
      .select('*')
      .order('date', { ascending: false })
      .limit(daysBack * 10); // More records since we have multiple countries per day
    
    if (error) throw error;
    
    return data.map(item => ({
      date: item.date,
      countryId: item.country_id,
      countryName: item.country_name,
      totalViews: item.total_views,
      totalCollections: item.total_collections,
      totalItems: item.total_items,
      itemsMissingPhotos: item.items_missing_photos,
      itemsWithPhotos: item.items_with_photos
    }));
  },

  // Current catalog totals
  async getCurrentCatalogTotals() {
    const { data, error } = await supabase
      .from('daily_catalog_stats')
      .select('*')
      .order('date', { ascending: false })
      .limit(50);
    
    if (error) throw error;
    
    // Get latest stats per country
    const latestByCountry = data.reduce((acc, item) => {
      if (!acc[item.country_id] || acc[item.country_id].date < item.date) {
        acc[item.country_id] = item;
      }
      return acc;
    }, {} as Record<string, any>);
    
    return Object.values(latestByCountry).map(item => ({
      countryId: item.country_id,
      countryName: item.country_name,
      totalViews: item.total_views,
      totalCollections: item.total_collections,
      totalItems: item.total_items,
      itemsMissingPhotos: item.items_missing_photos,
      itemsWithPhotos: item.items_with_photos
    }));
  },

  // Blog Statistics
  async getBlogStats(daysBack: number = 30): Promise<BlogStats[]> {
    const { data, error } = await supabase
      .from('daily_blog_stats')
      .select('*')
      .order('date', { ascending: false })
      .limit(daysBack);
    
    if (error) throw error;
    
    return data.map(item => ({
      date: item.date,
      totalBlogPosts: item.total_blog_posts
    }));
  },

  // Current blog totals
  async getCurrentBlogTotals() {
    const { count, error } = await supabase
      .from('blog_posts')
      .select('id', { count: 'exact', head: true });
    
    if (error) throw error;
    return count || 0;
  },

  // Forum Statistics
  async getForumStats(daysBack: number = 30): Promise<ForumStats[]> {
    const { data, error } = await supabase
      .from('daily_forum_stats')
      .select('*')
      .order('date', { ascending: false })
      .limit(daysBack);
    
    if (error) throw error;
    
    return data.map(item => ({
      date: item.date,
      totalForumPosts: item.total_forum_posts
    }));
  },

  // Current forum totals
  async getCurrentForumTotals() {
    const { count, error } = await supabase
      .from('forum_posts')
      .select('id', { count: 'exact', head: true });
    
    if (error) throw error;
    return count || 0;
  },

  // Collection View Statistics
  async getCollectionViewStats(): Promise<CollectionViewStats[]> {
    const { data, error } = await supabase
      .from('user_collection_views')
      .select(`
        user_id,
        country_id,
        profiles!user_collection_views_user_id_fkey(username),
        countries!user_collection_views_country_id_fkey(name)
      `)
      .order('view_date', { ascending: false });
    
    if (error) throw error;
    
    // Group by user + country and count views
    const viewCounts = data.reduce((acc, view) => {
      const key = `${view.user_id}_${view.country_id}`;
      if (!acc[key]) {
        acc[key] = {
          userId: view.user_id,
          username: (view.profiles as any).username,
          countryId: view.country_id,
          countryName: (view.countries as any).name,
          totalViews: 0
        };
      }
      acc[key].totalViews++;
      return acc;
    }, {} as Record<string, CollectionViewStats>);
    
    return Object.values(viewCounts).sort((a, b) => b.totalViews - a.totalViews);
  },

  // Blog Post View Statistics
  async getBlogPostViewStats(): Promise<BlogPostViewStats[]> {
    const { data, error } = await supabase
      .from('blog_post_views')
      .select(`
        blog_post_id,
        blog_posts!blog_post_views_blog_post_id_fkey(title)
      `)
      .order('view_date', { ascending: false });
    
    if (error) throw error;
    
    // Group by post and count views
    const viewCounts = data.reduce((acc, view) => {
      const postId = view.blog_post_id;
      if (!acc[postId]) {
        acc[postId] = {
          postId,
          postTitle: (view.blog_posts as any).title,
          totalViews: 0
        };
      }
      acc[postId].totalViews++;
      return acc;
    }, {} as Record<string, BlogPostViewStats>);
    
    return Object.values(viewCounts).sort((a, b) => b.totalViews - a.totalViews);
  },

  // Track user login
  async trackUserLogin(userId: string) {
    const { error } = await supabase.rpc('track_user_login', {
      user_id_param: userId
    });
    
    if (error) console.error('Error tracking user login:', error);
  },

  // Track collection view
  async trackCollectionView(collectionUserId: string, countryId: string, viewerId?: string) {
    const { error } = await supabase.rpc('track_collection_view', {
      collection_user_id: collectionUserId,
      country_id_param: countryId,
      viewer_id_param: viewerId || null
    });

    if (error) console.error('Error tracking collection view:', error);
  },

  // Read the authorized view count. Returns null when the caller is not
  // authorized (DB enforces owner / super admin / country admin of that country),
  // so the UI can simply hide the badge when null comes back.
  async getCollectionViewCount(
    userId: string,
    countryId: string
  ): Promise<number | null> {
    const { data, error } = await (supabase.rpc as any)('get_collection_view_count', {
      target_user_id: userId,
      target_country_id: countryId,
    });
    if (error) {
      console.error('Error fetching collection view count:', error);
      return null;
    }
    return (data as number | null);
  },

  // Track a marketplace item page visit or a "View Source" click
  async trackMarketplaceItemEvent(itemId: string, eventType: 'view' | 'source_click') {
    const { error } = await (supabase.rpc as any)('track_marketplace_item_event', {
      item_id_param: itemId,
      event_type_param: eventType
    });

    if (error) console.error('Error tracking marketplace item event:', error);
  },

  // Marketplace Statistics (super admins only, enforced by the DB)
  async getMarketplaceItemStats(): Promise<MarketplaceItemStats[]> {
    const { data, error } = await (supabase.rpc as any)('get_marketplace_item_stats');

    if (error) throw error;

    return (data ?? []).map((item: any) => ({
      marketplaceItemId: item.marketplace_item_id,
      referenceCode: item.reference_code,
      sellerUsername: item.seller_username,
      itemName: item.item_name ?? null,
      country: item.country ?? null,
      listingType: item.listing_type === 'auction' ? 'auction' : 'sale',
      status: item.status ?? null,
      isArchived: Boolean(item.is_archived),
      totalViews: Number(item.total_views),
      sourceClicks: Number(item.source_clicks),
      chatMessages: Number(item.chat_messages)
    }));
  },

  // Super-admin listing controls (client 8.2 §2); the DB enforces the role.
  async adminRemoveMarketplaceItem(itemId: string): Promise<boolean> {
    const { data, error } = await (supabase.rpc as any)('admin_remove_marketplace_item', { p_item_id: itemId });
    if (error) console.error('Error removing marketplace item:', error);
    return !error && data === true;
  },

  async adminArchiveMarketplaceItem(itemId: string): Promise<boolean> {
    const { data, error } = await (supabase.rpc as any)('admin_archive_marketplace_item', { p_item_id: itemId });
    if (error) console.error('Error archiving marketplace item:', error);
    return !error && data === true;
  },

  async getChatDigestConsentStats(): Promise<ChatDigestConsentStats | null> {
    const { data, error } = await (supabase.rpc as any)('get_chat_digest_consent_stats');

    if (error) throw error;

    const row = data?.[0];
    return row
      ? { totalMembers: Number(row.total_members), consentedMembers: Number(row.consented_members) }
      : null;
  },

  // Track blog post view
  async trackBlogPostView(postId: string, viewerId?: string) {
    const { error } = await supabase.rpc('track_blog_post_view', {
      post_id: postId,
      viewer_id_param: viewerId || null
    });
    
    if (error) console.error('Error tracking blog post view:', error);
  },

  // Track guest session with activity threshold
  async trackGuestSession() {
    // Only track if user has been browsing for a meaningful amount of time
    // and has shown genuine engagement (page views, interactions)
    const sessionStartTime = sessionStorage.getItem('session_start_time');
    const pageViewCount = parseInt(sessionStorage.getItem('page_view_count') || '0');
    const currentTime = Date.now();
    
    // Set session start time if not exists
    if (!sessionStartTime) {
      sessionStorage.setItem('session_start_time', currentTime.toString());
      sessionStorage.setItem('page_view_count', '1');
      return; // Don't track on first page load
    }
    
    // Increment page view count
    sessionStorage.setItem('page_view_count', (pageViewCount + 1).toString());
    
    // Only track as genuine guest after meaningful engagement:
    // - At least 30 seconds of browsing time
    // - At least 2 page views or interactions
    const browsingTime = currentTime - parseInt(sessionStartTime);
    const minBrowsingTime = 30 * 1000; // 30 seconds
    const minPageViews = 2;
    
    if (browsingTime < minBrowsingTime || pageViewCount < minPageViews) {
      return; // Not enough engagement yet
    }
    
    // Generate a unique session ID for this browser session
    let sessionId = sessionStorage.getItem('guest_session_id');
    if (!sessionId) {
      sessionId = 'guest_' + Date.now() + '_' + Math.random().toString(36).substring(2);
      sessionStorage.setItem('guest_session_id', sessionId);
    }
    
    const { error } = await supabase
      .from('guest_sessions')
      .upsert({ 
        session_id: sessionId,
        last_activity: new Date().toISOString()
      }, {
        onConflict: 'session_id'
      });
    
    if (error) console.error('Error tracking guest session:', error);
  }
};