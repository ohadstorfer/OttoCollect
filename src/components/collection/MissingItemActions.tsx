import React, { useState } from 'react';
import { Heart, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useWishlist } from '@/context/WishlistContext';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { addToCollection } from '@/services/collectionService';
import { addToWishlist, deleteWishlistItem, fetchWishlistItem } from '@/services/wishlistService';

interface MissingItemActionsProps {
  banknoteId: string;
  onUpdate: () => Promise<void>;
}

/** Add to collection / wishlist right from the Missing tab (client remark 8.1 §8). */
export const MissingItemActions: React.FC<MissingItemActionsProps> = ({ banknoteId, onUpdate }) => {
  const { t } = useTranslation(['collection', 'catalog']);
  const { user } = useAuth();
  const { toast } = useToast();
  const { isWishlistItem, getWishlistItemId, addToWishlistMap, removeFromWishlistMap } = useWishlist();
  const [isSaving, setIsSaving] = useState(false);
  const isInWishlist = isWishlistItem(banknoteId);

  const tWithFallback = (key: string, fallback: string) => {
    const translation = t(key);
    return translation === key ? fallback : translation;
  };

  const showError = () => {
    toast({
      title: tWithFallback('error', 'Error'),
      description: tWithFallback('failedToUpdateCollection', 'Could not save the change. Please try again.'),
      variant: 'destructive',
    });
  };

  const run = async (action: () => Promise<void>) => {
    if (!user || isSaving) return;
    setIsSaving(true);
    try {
      await action();
    } catch (error) {
      console.error('Error updating missing item:', error);
      showError();
    } finally {
      setIsSaving(false);
    }
  };

  const handleAdd = () => run(async () => {
    const added = await addToCollection({ userId: user!.id, banknoteId });
    if (!added) throw new Error('Unable to add banknote to collection');
    toast({
      title: tWithFallback('addedToYourCollection', 'Added to your collection!'),
      duration: 3000,
    });
    // The refresh drops the item out of the Missing tab.
    await onUpdate();
  });

  const handleWishlist = () => run(async () => {
    const wishlistItemId = getWishlistItemId(banknoteId);
    if (wishlistItemId) {
      if (!(await deleteWishlistItem(wishlistItemId))) throw new Error('Unable to remove from wishlist');
      removeFromWishlistMap(banknoteId);
    } else {
      if (!(await addToWishlist(user!.id, banknoteId))) throw new Error('Unable to add to wishlist');
      const newItem = await fetchWishlistItem(user!.id, banknoteId);
      if (newItem) addToWishlistMap(banknoteId, newItem);
    }
    await onUpdate();
  });

  return (
    <div className="flex gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
      <Button
        variant="outline"
        size="icon"
        className="h-7 w-7 active:scale-[0.97]"
        disabled={isSaving}
        onClick={handleWishlist}
        aria-pressed={isInWishlist}
        title={tWithFallback('addToWishlist', 'Add to wishlist')}
      >
        <Heart className={cn('h-3.5 w-3.5', isInWishlist && 'fill-current')} />
      </Button>
      <Button
        variant="outline"
        size="icon"
        className="h-7 w-7 active:scale-[0.97]"
        disabled={isSaving}
        onClick={handleAdd}
        title={tWithFallback('addToCollection', 'Add to collection')}
      >
        <Plus className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
};
