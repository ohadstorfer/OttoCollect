import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { BlogPost as BlogPostType, BlogComment } from "@/types/blog";
import { useAuth } from "@/context/AuthContext";
import { addBlogComment, fetchBlogPostById, deleteBlogPost, updateBlogComment, checkUserDailyBlogLimit, deleteBlogComment } from "@/services/blogService";
import { supabase } from '@/integrations/supabase/client';
import UserProfileLink from "@/components/common/UserProfileLink";
import ImageGallery from "@/components/forum/ImageGallery";
import { getInitials } from '@/lib/utils';
import { UserRank } from '@/types';
import { ArrowLeft, Trash2, Edit2, Ban, ArrowRight } from 'lucide-react';
import { statisticsService } from "@/services/statisticsService";
import { useTheme } from 'next-themes';
import { useTranslation } from 'react-i18next';
import { useDateLocale, DATE_FORMATS } from '@/lib/dateUtils';
import { useLanguage } from '@/context/LanguageContext';
import { BlogTranslationButton } from '@/components/blog/BlogTranslationButton';
import BlogCommentWithTranslation from '@/components/blog/BlogCommentWithTranslation';
import { RichTextContent } from '@/components/shared/RichTextContent';
import { getFirstImageSrc } from '@/lib/htmlContent';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

// Function to detect and make links clickable
const renderTextWithLinks = (text: string) => {
  if (!text) return text;
  
  // URL regex pattern
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const parts = text.split(urlRegex);
  
  return parts.map((part, index) => {
    if (urlRegex.test(part)) {
      return (
        <a
          key={index}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue-600 hover:text-blue-800 underline break-all"
        >
          {part}
        </a>
      );
    }
    return part;
  });
};

const BlogPostPage = () => {
  const { id: postId } = useParams();
  const { user } = useAuth();
  const { t } = useTranslation(['blog']);
  const { formatRelativeTime } = useDateLocale();
  const { currentLanguage } = useLanguage();
  const [post, setPost] = useState<BlogPostType | null>(null);
  const [comments, setComments] = useState<BlogComment[]>([]);
  const [commentContent, setCommentContent] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [editedContent, setEditedContent] = useState('');
  const [hasReachedDailyLimit, setHasReachedDailyLimit] = useState(false);
  const [dailyCount, setDailyCount] = useState(0);
  const navigate = useNavigate();
  const { theme } = useTheme();
  const [showProfileActionDialog, setShowProfileActionDialog] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [isBlockingUser, setIsBlockingUser] = useState(false);
  const [isUserBlocked, setIsUserBlocked] = useState(false);
  
  // Translation states
  const [displayedTitle, setDisplayedTitle] = useState<string>('');
  const [displayedContent, setDisplayedContent] = useState<string>('');
  const [originalTitle, setOriginalTitle] = useState<string>('');
  const [originalContent, setOriginalContent] = useState<string>('');
  const [isShowingTranslation, setIsShowingTranslation] = useState(false);

  // Check if user is in limited ranks
  const isLimitedRank = user ? ['Newbie Collector', 'Beginner Collector', 'Mid Collector'].includes(user.rank || '') : false;

  // Memoize the fallback function to prevent infinite re-renders
  const tWithFallback = useMemo(() => {
    return (key: string, fallback: string) => {
      const translation = t(key);
      return translation === key ? fallback : translation;
    };
  }, [t]);

  useEffect(() => {
    if (postId) {
      loadPost(postId);
    }
  }, [postId]);

  useEffect(() => {
    const checkUserBlockStatus = async () => {
      if (!user) return;
      
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('is_forum_blocked')
          .eq('id', user.id)
          .single();

        if (error) throw error;
        setIsUserBlocked(data?.is_forum_blocked || false);
      } catch (error) {
        console.error('Error checking user block status:', error);
      }
    };

    checkUserBlockStatus();
  }, [user]);

  useEffect(() => {
    const checkDailyLimit = async () => {
      if (!user || !isLimitedRank) return;
      
      try {
        const { hasReachedLimit, dailyCount: count } = await checkUserDailyBlogLimit(user.id);
        setHasReachedDailyLimit(hasReachedLimit);
        setDailyCount(count);
      } catch (error) {
        console.error('Error checking daily limit:', error);
      }
    };

    checkDailyLimit();
  }, [user, isLimitedRank]);

  const loadPost = async (postId: string) => {
    setIsLoading(true);
    try {
      const fetchedPost = await fetchBlogPostById(postId);
      if (fetchedPost) {
        setPost(fetchedPost);
        setComments(fetchedPost.comments || []);
        
        // Initialize translation state
        setOriginalTitle(fetchedPost.title);
        setOriginalContent(fetchedPost.content);
        setDisplayedTitle(fetchedPost.title);
        setDisplayedContent(fetchedPost.content);
        
        // Track blog post view
        statisticsService.trackBlogPostView(postId, user?.id);
      } else {
        toast.error("Failed to load post.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddComment = async () => {
    if (!user || !post || commentContent.trim() === '') return;

    // Check limit before submitting comment
    if (isLimitedRank) {
      const { hasReachedLimit } = await checkUserDailyBlogLimit(user.id);
      if (hasReachedLimit) {
        toast.error("You have reached your daily limit of 6 blog activities (posts + comments).");
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const newComment = await addBlogComment(post.id, commentContent);

      if (newComment) {
        onAddComment(newComment);
        setCommentContent('');
        toast.success("Your comment has been added successfully.");

        // Update daily count after successful comment
        if (isLimitedRank) {
          setDailyCount(prev => prev + 1);
          if (dailyCount + 1 >= 6) {
            setHasReachedDailyLimit(true);
          }
        }
      } else {
        toast.error("Failed to add comment. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const onUpdateComment = (commentId: string, content: string) => {
    setComments((prevComments) =>
      prevComments.map((comment) =>
        comment.id === commentId ? { ...comment, content, isEdited: true } : comment
      )
    );
  };

  const onDeleteComment = async (commentId: string) => {
    setDeletingCommentId(commentId);
    try {
      // First, delete from the database
      const success = await deleteBlogComment(commentId);
      
      if (!success) {
        toast.error(t('notifications.failedToDeleteComment') || "Failed to delete comment");
        return;
      }

      // Only remove from local state if database deletion was successful
      setComments((prevComments) =>
        prevComments.filter((comment) => comment.id !== commentId)
      );
      
      if (post) {
        setPost({ ...post, commentCount: (post.commentCount || 1) - 1 });
      }
      
      toast.success(t('notifications.commentDeleted') || "Comment deleted successfully");
    } catch (error) {
      console.error('Error deleting comment:', error);
      toast.error(t('notifications.failedToDeleteComment') || "Failed to delete comment");
    } finally {
      setDeletingCommentId(null);
    }
  };

  const canDeletePost = useMemo(() => {
    if (!user || !post) return false;
    const isSuperAdmin = user.role === 'Super Admin';
    const isAuthor = post.authorId === user.id;
    return isSuperAdmin || isAuthor;
  }, [user, post]);

  const handleDeletePost = async () => {
    if (!post || !user) return;

    setIsDeleting(true);
    try {
      const success = await deleteBlogPost(post.id);

      if (success) {
        toast.success("Post deleted successfully");
        navigate('/blog');
      } else {
        toast.error("Failed to delete post");
      }
    } catch (error) {
      console.error('Error deleting post:', error);
      toast.error("Failed to delete post");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleEditComment = async (commentId: string, newContent: string) => {
    if (!user) return;

    setIsSubmitting(true);
    try {
      const updatedComment = await updateBlogComment(commentId, newContent);

      if (updatedComment) {
        setComments(prevComments =>
          prevComments.map(comment =>
            comment.id === commentId
              ? { ...comment, content: newContent, isEdited: true }
              : comment
          )
        );
        setEditingCommentId(null);
        setEditedContent('');
        toast.success("Comment updated successfully");
      } else {
        toast.error("Failed to update comment");
      }
    } catch (error) {
      console.error('Error updating comment:', error);
      toast.error("Failed to update comment");
    } finally {
      setIsSubmitting(false);
    }
  };

  const startEditing = (comment: BlogComment) => {
    setEditingCommentId(comment.id);
    setEditedContent(comment.content);
  };

  const cancelEditing = () => {
    setEditingCommentId(null);
    setEditedContent('');
  };

  // Function to block user from forum
  const handleBlockUserFromForum = async (userId: string) => {
    if (!user?.role?.includes('Super Admin')) return;
    
    setIsBlockingUser(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ is_forum_blocked: true })
        .eq('id', userId);

      if (error) throw error;

      toast.success('User has been blocked from the forum');
      setShowProfileActionDialog(false);
    } catch (error) {
      console.error('Error blocking user:', error);
      toast.error('Failed to block user from forum');
    } finally {
      setIsBlockingUser(false);
    }
  };

  // Profile click handler
  const handleOnProfileClick = (userId: string | undefined) => {
    if (!userId) return;

    if (user?.role === 'Super Admin') {
      setSelectedUserId(userId);
      setShowProfileActionDialog(true);
    } else {
      navigate(`/profile/${userId}`);
    }
  };

  if (isLoading) {
    return (
      <div className="page-container">
        <div className="flex justify-center items-center py-20">
          <div className="animate-pulse flex flex-col items-center">
            <div className="h-8 bg-ottoman-200/20 rounded w-64 mb-6"></div>
            <div className="h-40 bg-ottoman-200/20 rounded w-full max-w-2xl"></div>
          </div>
        </div>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="page-container">
        <div className="text-center py-20">
          <h2 className="text-2xl font-semibold mb-2"><span>{tWithFallback('post.notFound', 'Post not found')}</span></h2>
          <p className="text-muted-foreground">{tWithFallback('post.notFoundDescription', 'The post you\'re looking for doesn\'t exist or has been removed.')}</p>
        </div>
      </div>
    );
  }

  const getRankAsUserRank = (rank: string): UserRank => {
    const validRanks: UserRank[] = [
      'Newbie Collector',
      'Beginner Collector',
      'Mid Collector',
      'Known Collector',
      'Advance Collector',
      'Master Collector',
      'Admin Newbie Collector',
      'Admin Beginner Collector',
      'Admin Mid Collector',
      'Admin Known Collector',
      'Admin Advance Collector',
      'Admin Master Collector',
      'Super Admin Newbie Collector',
      'Super Admin Beginner Collector',
      'Super Admin Mid Collector',
      'Super Admin Known Collector',
      'Super Admin Advance Collector',
      'Super Admin Master Collector'
    ];

    return validRanks.includes(rank as UserRank)
      ? (rank as UserRank)
      : 'Newbie Collector';
  };

  const authorRank = getRankAsUserRank(post.author?.rank || 'Newbie Collector');

  const formattedDate = formatRelativeTime(post.createdAt || post.created_at);

  const onAddComment = (comment: BlogComment) => {
    if (!post) return;
    setComments((prev) => [comment, ...prev]);
    setPost({
      ...post,
      commentCount: (post.commentCount || 0) + 1,
    });
  };

  const handleBack = () => {
    navigate(-1);
  };

  // Handle post translation
  const handlePostTranslated = (title: string, content: string) => {
    setDisplayedTitle(title);
    setDisplayedContent(content);
    setIsShowingTranslation(title !== originalTitle || content !== originalContent);
  };

  return (
    <div className="page-container px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-4">
      <Button
            variant="ghost"
            size="icon"
            onClick={handleBack}
            aria-label="Go back"
            className="flex-shrink-0"
          >
            {currentLanguage === 'ar' ? <ArrowRight className="h-5 w-5" /> : <ArrowLeft className="h-5 w-5" />}
          </Button> 

          {canDeletePost && (
           <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate(`/edit-blog-post/${post.id}`)}
              className="flex-shrink-0"
              aria-label={tWithFallback('post.editPost', 'Edit post')}
              title={tWithFallback('post.editPost', 'Edit post')}
            >
              <Edit2 className="h-4 w-4" />
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-red-600 hover:text-red-700 hover:bg-red-100/50 flex-shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{tWithFallback('post.deletePost', 'Delete Post')}</AlertDialogTitle>
                  <AlertDialogDescription>
                    {tWithFallback('post.confirmDelete', 'Are you sure you want to delete this blog post?')} {tWithFallback('post.deleteDescription', 'This action cannot be undone. This will permanently delete the blog post and all its comments.')}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{tWithFallback('actions.cancel', 'Cancel')}</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={handleDeletePost}
                    className="bg-red-600 hover:bg-red-700"
                  >
                    {tWithFallback('moderation.delete', 'Delete')}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
           </div>
          )}
        </div>

        <div className="glass-card p-4 sm:p-6 rounded-md shadow-md mb-6 animate-fade-in">
          <div className="flex flex-col sm:flex-row sm:items-start gap-4">
            <Avatar
              className="h-12 w-12 border cursor-pointer hover:opacity-80 active:scale-95 transition flex-shrink-0"
              onClick={() => handleOnProfileClick(post?.author?.id)}
            >
              <AvatarImage src={post.author?.avatarUrl} />
              <AvatarFallback className="bg-ottoman-700 text-parchment-100">
                {post.author?.username ? getInitials(post.author.username) : '??'}
              </AvatarFallback>
            </Avatar>

            <div className="flex-1 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 mb-2">
                <div
                  className="flex items-center gap-2 cursor-pointer"
                  onClick={() => handleOnProfileClick(post?.author?.id)}
                  tabIndex={0}
                  role="button"
                  aria-label="Go to author profile"
                >
                  <span className="font-semibold text-base text-ottoman-900 dark:text-parchment-200 truncate">
                    {post.author?.username || 'Anonymous'}
                  </span>
                </div>
                <span className="text-sm text-muted-foreground flex-shrink-0">{formattedDate}</span>
              </div>
              <h6 className={`font-semibold text-xl sm:text-2xl animate-fade-in break-words ${currentLanguage === 'ar' ? 'text-right' : ''}`}>
                <span> {renderTextWithLinks(displayedTitle)} </span>
              </h6>
              
              
              
              <RichTextContent
                content={displayedContent}
                className={`mb-4 overflow-wrap-anywhere ${currentLanguage === 'ar' ? 'text-right' : ''}`}
              />
              

              {/* Translation Button */}
              <div className={`mb-3 ${currentLanguage === 'ar' ? 'text-right' : ''}`}>
                <BlogTranslationButton
                  postId={post.id}
                  currentTitle={displayedTitle}
                  currentContent={displayedContent}
                  originalTitle={originalTitle}
                  originalContent={originalContent}
                  originalLanguage={post.original_language}
                  onTranslated={handlePostTranslated}
                  isShowingTranslation={isShowingTranslation}
                />
              </div>


              {/* Legacy posts: show the uploaded main image only when the content
                  has no embedded images (new posts render images inline). */}
              {post.main_image_url && !getFirstImageSrc(post.content) && (
               <div className="mb-3">
                  <ImageGallery images={[post.main_image_url]} />
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mb-6 animate-fade-in" style={{ animationDelay: '0.2s' }}>
          <h2 className="text-xl font-semibold mb-4"><span>{tWithFallback('post.comments', 'Comments')} • {post.commentCount || 0}</span></h2>

          {user ? (
            isUserBlocked ? (
              <div className="bg-red-50 dark:bg-red-900/10 p-4 rounded-md border border-red-200 dark:border-red-800 text-center mb-6">
                <p className="text-red-600 dark:text-red-400">
                  {tWithFallback('post.blockedFromCommenting', 'You have been blocked from commenting on blog posts')}
                </p>
              </div>
            ) : (
            <>
              {/* Daily activity warning for limited ranks */}
              {isLimitedRank && hasReachedDailyLimit && (
                <div className="mb-4">
                    <div className="bg-red-50 dark:bg-red-900/10 p-3 rounded-md border border-red-200 dark:border-red-800">
                      <p className="text-red-600 dark:text-red-400 text-sm">
                        {tWithFallback('limits.dailyLimitWarning', 'You have reached your daily limit of 3 blog activities (posts + comments).')}
                      </p>
                    </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3 mb-6 glass-card p-4 rounded-md border">
                <Avatar className="h-8 w-8 flex-shrink-0">
                  <AvatarImage src={user.avatarUrl} />
                  <AvatarFallback className="bg-ottoman-700 text-parchment-100">
                    {getInitials(user.username)}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 space-y-2 min-w-0">
                  <Textarea
                    value={commentContent}
                    onChange={(e) => setCommentContent(e.target.value)}
                    placeholder={tWithFallback('comments.addComment', 'Add your comment...')}
                    className="resize-none min-h-[100px]"
                    disabled={hasReachedDailyLimit}
                  />
                  <div className="flex justify-end">
                    <Button
                      onClick={handleAddComment}
                      disabled={isSubmitting || commentContent.trim() === '' || hasReachedDailyLimit}
                    >
                      {isSubmitting ? tWithFallback('status.posting', 'Posting...') : tWithFallback('actions.postComment', 'Post Comment')}
                    </Button>
                  </div>
                </div>
              </div>
            </>
            )
          ) : (
            <div className="bg-parchment-10/30 p-4 rounded-md border border-ottoman-100 text-center mb-6">
              <p className="text-muted-foreground">
                {tWithFallback('post.loginToComment', 'Please log in to add a comment.')}
              </p>
            </div>
          )}

          <div className="space-y-4 px-2 sm:px-4 glass-card p-4 rounded-md border">
            {comments.length > 0 ? (
              <div className="bg-parchment-10/20 rounded-md border p-4 sm:p-6">
                {comments.map((comment) => (
                  <div key={comment.id} className="group mb-3 last:mb-0 flex flex-col sm:flex-row sm:items-start gap-3">
                    <div
                      className="cursor-pointer flex-shrink-0"
                      onClick={() => handleOnProfileClick(comment.author?.id)}
                      tabIndex={0}
                      role="button"
                      aria-label="Go to comment author profile"
                      onKeyDown={e => { if (e.key === 'Enter') handleOnProfileClick(comment.author?.id); }}
                    >
                      <Avatar className="h-8 w-8">
                        <AvatarImage src={comment.author?.avatarUrl} />
                        <AvatarFallback className="bg-ottoman-700 text-parchment-100">
                          {getInitials(comment.author?.username || 'Anonymous')}
                        </AvatarFallback>
                      </Avatar>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <span
                          className="font-semibold text-sm text-ottoman-900 dark:text-parchment-200 cursor-pointer truncate"
                          onClick={() => handleOnProfileClick(comment.author?.id)}
                          tabIndex={0}
                          role="button"
                          aria-label="Go to comment author profile"
                          onKeyDown={e => { if (e.key === 'Enter') handleOnProfileClick(comment.author?.id); }}
                        >
                          {comment.author?.username || 'Anonymous'}
                        </span>
                        <span className="text-sm text-muted-foreground flex-shrink-0">{formattedDate}</span>
                        {comment.isEdited && <span className="text-xs italic text-muted-foreground flex-shrink-0">(edited)</span>}
                      </div>

                      {editingCommentId === comment.id ? (
                        <div className="mt-2 space-y-2">
                          <Textarea
                            value={editedContent}
                            onChange={(e) => setEditedContent(e.target.value)}
                            className="min-h-[100px]"
                            disabled={isSubmitting}
                          />
                          <div className="flex justify-end gap-2">
                                                          <Button
                                variant="outline"
                                size="sm"
                                onClick={cancelEditing}
                                disabled={isSubmitting}
                              >
                                {tWithFallback('actions.cancel', 'Cancel')}
                              </Button>
                              <Button
                                size="sm"
                                onClick={() => handleEditComment(comment.id, editedContent)}
                                disabled={isSubmitting || editedContent.trim() === ''}
                              >
                                {tWithFallback('actions.save', 'Save')}
                              </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="mb-2">
                            <BlogCommentWithTranslation
                              comment={comment}
                              currentLanguage={currentLanguage}
                              t={t}
                            />
                          </div>

                          {/* Comment Actions */}
                          {((user?.id === comment.authorId) || user?.role === 'Super Admin') && (
                            <div className="flex gap-2 justify-end">
                              {user?.id === comment.authorId && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => startEditing(comment)}
                                  className="text-ottoman-600 hover:text-ottoman-700 hover:bg-ottoman-100/50"
                                >
                                  <Edit2 className="h-4 w-4 mr-1" />
                                </Button>
                              )}
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="text-red-600 hover:text-red-700 hover:bg-red-100/50"
                                  >
                                    <Trash2 className="h-4 w-4 mr-1" />
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle><span>{tWithFallback('comments.deleteComment', 'Delete Comment')}</span></AlertDialogTitle>
                                    <AlertDialogDescription>
                                      {tWithFallback('comments.confirmDeleteComment', 'Are you sure you want to delete this comment? This action cannot be undone.')}
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>{tWithFallback('actions.cancel', 'Cancel')}</AlertDialogCancel>
                                    <AlertDialogAction
                                      onClick={async () => await onDeleteComment(comment.id)}
                                      disabled={deletingCommentId === comment.id}
                                      className="bg-red-600 hover:bg-red-700"
                                    >
                                      {deletingCommentId === comment.id ? t('status.deleting') || 'Deleting...' : tWithFallback('moderation.delete', 'Delete')}
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
              : (
                <div className="bg-parchment-10/20 p-8 rounded-md border border-ottoman-100/50 text-center">
                  <p className="text-muted-foreground">{tWithFallback('post.noComments', 'No comments yet. Be the first to comment!')}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Profile Action Dialog for Super Admin */}
      <AlertDialog open={showProfileActionDialog} onOpenChange={setShowProfileActionDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tWithFallback('profile.actions', 'User Profile Actions')}</AlertDialogTitle>

          </AlertDialogHeader>
          <div className="flex flex-col gap-2">
            <Button
              variant="outline"
              onClick={() => {
                navigate(`/profile/${selectedUserId}`);
                setShowProfileActionDialog(false);
              }}
            >
              {tWithFallback('profile.goToProfile', 'Go to Profile')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => selectedUserId && handleBlockUserFromForum(selectedUserId)}
              disabled={isBlockingUser}
            >
              <Ban className="h-4 w-4 mr-2" />
              {isBlockingUser ? tWithFallback('profile.blocking', 'Blocking...') : tWithFallback('profile.blockFromForum', 'Block from Forum')}
            </Button>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{tWithFallback('actions.cancel', 'Cancel')}</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default BlogPostPage;