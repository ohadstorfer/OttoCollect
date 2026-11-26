import React, { useState, useEffect, useLayoutEffect, useMemo } from "react";
import { useParams, useNavigate, useLocation, Link } from "react-router-dom";
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchBanknoteDetail, getBanknoteCollectors } from "@/services/banknoteService";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AspectRatio } from "@/components/ui/aspect-ratio";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { toast } from "sonner";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import {
  Calendar,
  BookOpen,
  Users,
  PenTool,
  Stamp,
  Hash,
  Shield,
  ArrowLeft,
  ArrowRight,
  Info,
  ImagePlus,
  FileText,
  Map,
  History,
  Building,
  CircleDollarSign,
  Star,
  Plus,
  Check,
  BookmarkPlus,
  Image,
  HeartPulse,
  HeartIcon,
  Heart,
  Layers,
  BookCopy,
  Eye
} from "lucide-react";
import { userHasBanknoteInCollection } from "@/utils/userBanknoteHelpers";
import { fetchUserCollection } from "@/services/collectionService";
import { addToWishlist, deleteWishlistItem, fetchWishlistItem } from "@/services/wishlistService";
import { useToast } from "@/hooks/use-toast";
import { BanknoteCatalogDetailMinimized } from "@/components/BanknoteCatalogDetailMinimized";
import { cn } from "@/lib/utils";
import { getInitials } from "@/lib/utils";
import UserProfileLink from "@/components/common/UserProfileLink";
import ImagePreview from "@/components/shared/ImagePreview";
import SEOHead from "@/components/seo/SEOHead";
import { supabase } from "@/integrations/supabase/client";
import { AuthRequiredDialog } from "@/components/auth/AuthRequiredDialog";

interface LabelValuePairProps {
  label: string;
  value?: string | null;
  icon?: React.ReactNode;
  iconClassNames?: string;
}

interface BanknoteCatalogDetailProps {
  id?: string; // Make id optional so it can be provided as a prop
}

interface BanknoteImageFrameProps {
  url: string;
  alt: string;
  metaName: string;
  metaDescription: string;
  metaCaption: string;
  orientation?: 'vertical' | 'horizontal';
  onClick?: () => void;
  errorLabel: string;
}

/**
 * Image frame with a reserved aspect ratio (so the layout never jumps as the
 * picture loads), a shimmering skeleton while it downloads, a smooth fade-in
 * on load, and a graceful fallback when the image is unavailable.
 */
const BanknoteImageFrame: React.FC<BanknoteImageFrameProps> = ({
  url,
  alt,
  metaName,
  metaDescription,
  metaCaption,
  orientation,
  onClick,
  errorLabel,
}) => {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);

  // Until the image loads, reserve space matching the detected orientation
  // (default: the typical horizontal banknote ratio). Once loaded, the image
  // sits at its natural size — no letterbox padding, square corners — the same
  // way the collection detail page shows it (client 8.2 §7).
  const aspectClass = orientation === 'vertical' ? 'aspect-[2/3]' : 'aspect-[3/2]';
  const settled = loaded && !error;

  return (
    <div
      className={cn(
        "relative w-full overflow-hidden border",
        !settled && cn(aspectClass, "bg-muted/40"),
        onClick && "cursor-pointer transition-opacity hover:opacity-90"
      )}
      onClick={onClick}
      itemProp="image"
      itemScope
      itemType="https://schema.org/ImageObject"
    >
      {!loaded && !error && (
        <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-muted via-muted/50 to-muted" />
      )}

      {error ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <Image className="h-8 w-8 opacity-50" />
          <span className="text-xs">{errorLabel}</span>
        </div>
      ) : (
        <img
          src={url}
          alt={alt}
          loading="eager"
          onLoad={() => setLoaded(true)}
          onError={() => setError(true)}
          className={cn(
            "transition-opacity duration-300",
            settled ? "block w-full h-auto opacity-100" : "absolute inset-0 h-full w-full object-contain opacity-0"
          )}
        />
      )}

      <meta itemProp="url" content={url} />
      <meta itemProp="name" content={metaName} />
      <meta itemProp="description" content={metaDescription} />
      <meta itemProp="caption" content={metaCaption} />
    </div>
  );
};

const LabelValuePair: React.FC<LabelValuePairProps> = ({ label, value, icon, iconClassNames }) => {
  if (!value) return null;

  return (
    <div className="grid grid-cols-[130px_1fr] gap-x-2 gap-y-1.5 py-1.5 border-b border-gray-100 last:border-0">
      <div className="text-right font-medium text-muted-foreground">{label}</div>
      <div className="flex items-center space-x-2">
        {icon && <div className={`text-primary ${iconClassNames}`}>{icon}</div>}
        <span>{value}</span>
      </div>
    </div>
  );
};

export default function BanknoteCatalogDetail({ id: propsId }: BanknoteCatalogDetailProps = {}) {
  // All hooks first!
  const [imageOrientations, setImageOrientations] = useState<Record<number, 'vertical' | 'horizontal'>>({});
  const { id: paramsId } = useParams<{ id: string }>();
  const id = propsId || paramsId;
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { t } = useTranslation(['catalog']);
  const { direction, currentLanguage } = useLanguage();
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [showCollectorsDialog, setShowCollectorsDialog] = useState(false);
  const [showAuthDialog, setShowAuthDialog] = useState(false);

  // Safe translator with fallback to avoid i18n missing key warnings
  const tWithFallback = useMemo(() => {
    return (key: string, fallback: string) => {
      // Provide defaultValue to avoid i18next missingKey warnings across locales
      return t(key, { defaultValue: fallback }) as string;
    };
  }, [t]);

  // State for ownership toast for Check button
  const [showOwnershipToast, setShowOwnershipToast] = useState(false);

  // Add: State to force re-evaluate after adding another copy
  const [ownershipIncrement, setOwnershipIncrement] = useState(0);

  // Track "just added" status to help with instant UI feedback and flicker prevention
  const [hasJustBeenAdded, setHasJustBeenAdded] = useState(false);

  // Add: State to force immediate UI update after wishlisting
  const [hasJustBeenWishlisted, setHasJustBeenWishlisted] = useState(false);

  // Query client for refreshing on add to collection
  const queryClient = useQueryClient();

  // Fetch the banknote details
  const { data: banknote, isLoading: banknoteLoading, isError: banknoteError } = useQuery({
    queryKey: ["banknoteDetail", id],
    queryFn: () => fetchBanknoteDetail(id || ""),
    enabled: !!id,
  });

  // How many approved varieties share this banknote's base Pick number. With 2+
  // we link to the Pick family page (/catalog/:country/pick/:pick).
  const { data: familySize = 0 } = useQuery({
    queryKey: ["banknoteFamilySize", banknote?.country, banknote?.pickNumber],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("detailed_banknotes")
        .select("id", { count: "exact", head: true })
        .eq("country", banknote!.country)
        .eq("pick_number", banknote!.pickNumber!)
        .eq("is_approved", true);
      if (error) throw error;
      return count ?? 0;
    },
    enabled: Boolean(banknote?.country && banknote?.pickNumber),
    staleTime: 10 * 60 * 1000,
  });

  // Fetch collectors data
  const { data: collectorsData, isLoading: collectorsLoading } = useQuery({
    queryKey: ["banknoteCollectors", id],
    queryFn: () => getBanknoteCollectors(id || ""),
    enabled: !!id,
  });

  // Fetch user's collection to check ownership
  const { data: userCollection } = useQuery({
    queryKey: ["userCollection", user?.id, ownershipIncrement],
    queryFn: () => fetchUserCollection(user?.id || ""),
    enabled: !!user?.id,
  });

  // Fetch wishlist item
  const { data: wishlistItem } = useQuery({
    queryKey: ["wishlistItem", id, user?.id, hasJustBeenWishlisted],
    queryFn: () => fetchWishlistItem(id || "", user?.id || ""),
    enabled: !!id && !!user?.id,
  });

  // Replace imageUrls array with watermarked images. Memoized: the orientation
  // effect below depends on it and sets state, so a new array on every render
  // re-ran it forever (also while this page sat hidden in the keep-alive cache).
  const frontUrl = banknote?.frontPictureWatermarked || banknote?.frontPictureThumbnail;
  const backUrl = banknote?.backPictureWatermarked || banknote?.backPictureThumbnail;
  const imageUrls = useMemo(() => [frontUrl, backUrl].filter(Boolean), [frontUrl, backUrl]);

  // Define getImageOrientation function before using it in useEffect
  const getImageOrientation = (imageUrl: string): Promise<'vertical' | 'horizontal'> => {
    return new Promise((resolve) => {
      const img = document.createElement('img');
      img.onload = () => {
        resolve(img.height > img.width ? 'vertical' : 'horizontal');
      };
      img.onerror = () => {
        resolve('horizontal'); // Default to horizontal if image fails to load
      };
      img.src = imageUrl;
    });
  };

  // Determine image orientations when imageUrls change
  React.useEffect(() => {
    const determineOrientations = async () => {
      const orientations: Record<number, 'vertical' | 'horizontal'> = {};
      
      for (let i = 0; i < imageUrls.length; i++) {
        orientations[i] = await getImageOrientation(imageUrls[i]);
      }
      
      setImageOrientations(orientations);
    };

    if (imageUrls.length > 0) {
      determineOrientations();
    }
  }, [imageUrls]);

  // Jump to the top synchronously, before the first paint, so the page never
  // flashes at the previous (deep) scroll position and then animates upward.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  // Styling class for Check button
  const checkButtonClass =
    "h-8 w-8 shrink-0 rounded-full border border-green-900 bg-gradient-to-br from-green-900 via-green-800 to-green-950 text-green-200 hover:bg-green-900 hover:shadow-lg transition-all duration-200 shadow-lg";

  // Handler for pressing the Check button (shows custom toast/dialog)
  const handleOwnershipCheckButton = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setShowOwnershipToast(true);
  };

  // YES and Cancel handlers for ownership toast
  const handleOwnershipToastYes = async (e: React.MouseEvent) => {
    setShowOwnershipToast(false);
    await handleAddToCollection();
    // Increment ownership key to re-query and re-render after adding
    setOwnershipIncrement((k) => k + 1);
    setHasJustBeenAdded(true);
    // Show the notification toast as requested
    toast({
      title: t('details.addedToCollection'),
      description: t('details.addedToCollectionDescription'),
      className: "justify-center items-center w-full",
      duration: 3000,
    });
  };
  const handleOwnershipToastCancel = () => setShowOwnershipToast(false);

  // Custom renderOwnershipToast (identical to BanknoteDetailCard.tsx)
  const renderOwnershipToast = () => {
    if (!showOwnershipToast) return null;
    return (
      <div
        className="fixed top-8 left-1/2 z-[200] flex flex-col items-center fade-in-center-top"
        style={{
          transform: "translate(-50%, 0)",
          minWidth: 330,
          maxWidth: "95vw",
          width: 380,
        }}
      >
        <div className="bg-background border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg px-6 py-4 flex flex-col items-center">
          <div className="font-semibold text-center text-base mb-1">{t('details.alreadyInCollection')}</div>
          <div className="text-muted-foreground text-center text-sm mb-3">
            {t('details.alreadyHaveCopy')}<br />
            {t('details.addAnotherCopy')}
          </div>
          <div className="flex gap-4 justify-center w-full mt-2">
            <button
              type="button"
              className="bg-green-700 hover:bg-green-800 text-white font-medium py-2 px-6 rounded transition-colors focus:outline-none shadow"
              onClick={handleOwnershipToastYes}
              autoFocus
            >
              {t('details.yes')}
            </button>
            <button
              type="button"
              className="bg-muted text-muted-foreground border border-gray-300 hover:bg-gray-200 rounded py-2 px-6 font-medium transition-colors focus:outline-none"
              onClick={handleOwnershipToastCancel}
            >
              {t('details.cancel')}
            </button>
          </div>
        </div>
      </div>
    );
  };

  // Functionality for add to collection; triggers refetch for the buttons
  const [adding, setAdding] = useState(false);
  // refactored handleAddToCollection to NOT show the toast here, but only after confirmed add from toast or Add button
  const handleAddToCollection = async () => {
    if (!banknote) return;
    if (!user) {
      setShowAuthDialog(true);
      return;
    }
    try {
      setAdding(true);
      const { addToCollection } = await import("@/services/collectionService");
      await addToCollection({
        userId: user.id,
        banknoteId: banknote.id
      });
      // Notification toast now shown in handleOwnershipToastYes and Add button only, to avoid double firing
      queryClient.invalidateQueries({ queryKey: ["userCollection", user.id] });
    } catch (err) {
      toast({
        title: t('details.error'),
        description: t('details.couldNotAddToCollection'),
        variant: "destructive"
      });
    } finally {
      setAdding(false);
    }
  };

  // Insert here: handleAddToWishList function
  const { toast } = useToast();
  const handleAddToWishList = async () => {
    if (!user || !user.id || !banknote?.id) return;
    try {
      const result = await addToWishlist(user.id, banknote.id);
      if (result) {
        setHasJustBeenWishlisted(true); // User feedback: instantly hide button
        toast({
          title: t('details.addedToWishlist'),
          description: t('details.addedToWishlistDescription'),
          className: "justify-center items-center w-full",
          duration: 3000,
        });
      } else {
        toast({
          title: t('details.alreadyInWishlist'),
          description: t('details.alreadyInWishlistDescription'),
          className: "justify-center items-center w-full",
          duration: 3000,
        });
      }
    } catch (err) {
      toast({
        title: t('details.error'),
        description: t('details.failedToAddToWishlist'),
        variant: "destructive",
        duration: 3500,
      });
    }
  };

  // Add wishlist button styles
  const wishlistButtonClass = cn(
    "h-8 w-8 shrink-0",
    (wishlistItem || hasJustBeenWishlisted)
      ? "bg-red-100 text-red-600 hover:bg-red-200 border-red-300"
      : "bg-background hover:bg-muted",
    "transition-all duration-200"
  );

  // Handle wishlist button click
  const handleWishlistClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user) {
      setShowAuthDialog(true);
      return;
    }

    try {
      if (wishlistItem?.id) {
        // Remove from wishlist
        const success = await deleteWishlistItem(wishlistItem.id);
        if (success) {
          queryClient.invalidateQueries({ queryKey: ["wishlistStatus", user.id, banknote?.id] });
          toast({
            title: t('details.removedFromWishlist'),
            description: t('details.removedFromWishlistDescription'),
            duration: 2000,
          });
        }
      } else {
        // Add to wishlist
        if (!user.id || !banknote?.id) return;
        const success = await addToWishlist(user.id, banknote.id);
        if (success) {
          setHasJustBeenWishlisted(true);
          queryClient.invalidateQueries({ queryKey: ["wishlistStatus", user.id, banknote?.id] });
          toast({
            title: t('details.addedToWishlistShort'),
            description: t('details.addedToWishlistShortDescription'),
            duration: 2000,
          });
        }
      }
    } catch (error) {
      console.error('Error updating wishlist:', error);
      toast({
        title: t('details.error'),
        description: t('details.failedToUpdateWishlist'),
        variant: "destructive",
      });
    }
  };

  // --- Button Visibility and Ownership ---
  // Only calculate ownsThisBanknote if not loading collection and have userCollection array
  // (add hasJustBeenAdded for immediate UI feedback after add)
  const ownsThisBanknote =
    user && banknote && Array.isArray(userCollection) && !collectorsLoading
      ? userHasBanknoteInCollection(banknote, userCollection)
      : false;
  const shouldShowCheckButton = (ownsThisBanknote || hasJustBeenAdded);

  if (banknoteLoading) {
    return (
      <div className="page-container max-w-5xl mx-auto py-10">
        <div className="flex justify-center py-12">
          <div className="animate-pulse flex flex-col items-center">
            <div className="rounded-full bg-gray-200 h-16 w-16 mb-4"></div>
            <div className="h-4 bg-gray-200 rounded w-40 mb-2"></div>
            <div className="h-3 bg-gray-200 rounded w-32"></div>
          </div>
        </div>
      </div>
    );
  }

  if (banknoteError || !banknote) {
    return (
      <div className="page-container max-w-5xl mx-auto py-10">
        <div className="ottoman-card p-8 text-center">
          <h2 className="text-2xl font-serif mb-4"><span>{t('details.errorLoadingBanknote')}</span></h2>
          <p className="mb-6 text-muted-foreground">
            {t('details.couldNotLoadDetails')}
          </p>
          {!propsId && ( // Only show the back button when not in dialog mode
            <Button onClick={() => {
              if (location.key === "default") {
                navigate('/catalog');
              } else {
                navigate(-1);
              }
            }}>{t('details.goBack')}</Button>
          )}
        </div>
      </div>
    );
  }

  if (user?.role !== 'Super Admin' && user?.role !== 'Admin' && banknote?.isPending) {
    return (
      <div className="page-container max-w-5xl mx-auto py-10">
        <h1 className="page-title"> <span> {t('details.banknoteDetails')} </span> </h1>
        <div className="max-w-2xl mx-auto text-center">
          <div className="ottoman-card p-8 flex flex-col items-center">
            <h2 className="text-2xl font-serif mb-4"><span>{t('details.pendingApproval')}</span></h2>
            <p className="mb-6 text-muted-foreground">
              {t('details.pendingApprovalDescription')}
            </p>
          </div>
        </div>
      </div>
    );
  }


  // if (!user) {
  //   return (
  //     <div className="page-container">
  //       <h1 className="page-title"> <span> {t('details.banknoteDetails')} </span> </h1>

  //       <div className="max-w-2xl mx-auto text-center">
  //         <div className="ottoman-card p-8 flex flex-col items-center">
  //           <h2 className="text-2xl font-serif mb-4"><span>{t('details.joinCommunity')}</span></h2>
  //           <p className="mb-6 text-muted-foreground">
  //             {t('details.signInToView')}
  //           </p>
  //           <Button onClick={() => navigate('/auth')}>
  //             <LogIn className="mr-2 h-4 w-4" />
  //             {t('details.signIn')}
  //           </Button>
  //         </div>
  //       </div>
  //     </div>
  //   );
  // }


  const openImageViewer = (imageUrl: string) => {
    setSelectedImage(imageUrl);
  };

  if (user?.role !== 'Super Admin' && user?.role !== 'Admin' && banknote?.isPending) {
    return (
      <div className="page-container max-w-5xl mx-auto py-10">
        <h1 className="page-title"> <span> {t('details.banknoteDetails')} </span> </h1>
        <div className="max-w-2xl mx-auto text-center">
          <div className="ottoman-card p-8 flex flex-col items-center">
            <h2 className="text-2xl font-serif mb-4"><span>Pending Approval</span></h2>
            <p className="mb-6 text-muted-foreground">
              This banknote is pending administrator approval.
            </p>
          </div>
        </div>
      </div>
    );
  }


  const getLocalizedTurkCatalogLabel = (): string => {
    const banknoteAny = banknote as any;
    if (currentLanguage === 'ar' && banknoteAny?.turkCatalogLabel_ar) return banknoteAny.turkCatalogLabel_ar;
    if (currentLanguage === 'tr' && banknoteAny?.turkCatalogLabel_tr) return banknoteAny.turkCatalogLabel_tr;
    return banknoteAny?.turkCatalogLabel || t('details.turkCatalogNumber');
  };

  const detailGroups = [
    {
      title: t('details.basicInformation'),
      icon: <Info className="h-5 w-5" />,
      fields: [
        { label: t('details.extendedPickNumber'), value: banknote?.newExtendedPickNumber || banknote?.extendedPickNumber, icon: <Hash className="h-4 w-4" /> },
        { label: t('details.pickNumber'), value: banknote?.pickNumber, icon: <Hash className="h-4 w-4" /> },
        { label: getLocalizedTurkCatalogLabel(), value: banknote?.turkCatalogNumber, icon: <Hash className="h-4 w-4" /> },
        { label: t('details.faceValue'), value: banknote?.denomination, icon: <CircleDollarSign className="h-4 w-4" /> },
        { label: t('details.country'), value: banknote?.country, icon: <Map className="h-4 w-4" /> },
        { label: t('details.islamicYear'), value: banknote?.islamicYear, icon: <Calendar className="h-4 w-4" /> },
        { label: t('details.gregorianYear'), value: banknote?.gregorianYear, icon: <Calendar className="h-4 w-4" /> },
        { label: t('details.category'), value: banknote?.category, icon: <Hash className="h-4 w-4" /> },
        { label: t('details.type'), value: banknote?.type, icon: <FileText className="h-4 w-4" /> },
        { label: t('details.sultanName'), value: banknote?.sultanName, icon: <Users className="h-4 w-4" /> },
        { label: t('details.rarity'), value: banknote?.rarity, icon: <Star className="h-4 w-4" /> }
      ]
    },
    {
      title: t('details.productionDetails'),
      icon: <Building className="h-5 w-5" />,
      fields: [
        { label: t('details.printer'), value: banknote.printer, icon: <PenTool className="h-4 w-4" /> },
        { label: t('details.colors'), value: banknote.colors, icon: <PenTool className="h-4 w-4" /> },
        { label: t('details.serialNumbering'), value: banknote.serialNumbering, icon: <Hash className="h-4 w-4" /> }
      ]
    },
    {
      title: t('details.securityFeatures'),
      icon: <Shield className="h-5 w-5" />,
      fields: [
        { label: t('details.securityElement'), value: banknote.securityElement, icon: <Shield className="h-4 w-4" /> },
        { label: t('details.sealNames'), value: banknote.sealNames, icon: <Stamp className="h-4 w-4" /> },
        { label: t('details.frontSignatures'), value: banknote.signaturesFront, icon: <Hash className="h-4 w-4" /> },
        { label: t('details.backSignatures'), value: banknote.signaturesBack, icon: <Hash className="h-4 w-4" /> }
      ]
    },
    {
      title: t('details.descriptions'),
      icon: <FileText className="h-5 w-5" />,
      fields: [
        { label: t('details.banknoteDescription'), value: banknote.banknoteDescription, icon: <FileText className="h-4 w-4" /> },
        { label: t('details.historicalDescription'), value: banknote.historicalDescription, icon: <History className="h-4 w-4" /> }
      ]
    }
  ];

  return (
    <div className="page-container ">
      {renderOwnershipToast()}
      <SEOHead
        title={`${banknote?.denomination} ${banknote?.country} ${banknote?.gregorianYear || banknote?.year} | OttoCollect`}
        description={`Authentic ${banknote?.denomination} ${banknote?.country} banknote from ${banknote?.gregorianYear || banknote?.year}. Pick number: ${banknote?.extendedPickNumber}. ${banknote?.authorityName ? `Issued by ${banknote?.authorityName}.` : ''} ${banknote?.description ? `${banknote?.description.substring(0, 100)}...` : ''} Rare historical currency for serious collectors and numismatists.`}
        keywords={[
          `${banknote?.denomination} ${banknote?.country}`,
          `${banknote?.gregorianYear || banknote?.year} ${banknote?.country} banknote`,
          `Pick ${banknote?.extendedPickNumber}`,
          'Ottoman Empire banknote',
          'historical currency',
          'rare banknote',
          'collector banknote',
          'numismatics',
          banknote?.authorityName || '',
          banknote?.series || '',
          banknote?.category || '',
          banknote?.type || '',
          banknote?.printer || '',
          banknote?.watermark || ''
        ].filter(Boolean)}
        canonical={`https://ottocollect.com/catalog-banknote/${banknote?.id}`}
        image={banknote?.frontPictureWatermarked || banknote?.frontPictureThumbnail || banknote?.imageUrls?.[0] || '/OttoCollectIcon.PNG'}
        type="product"
        banknoteData={{
          id: banknote?.id,
          country: banknote?.country,
          denomination: banknote?.denomination,
          year: banknote?.gregorianYear || banknote?.year,
          extendedPickNumber: banknote?.extendedPickNumber,
          ...(banknote?.authorityName && { authorityName: banknote.authorityName }),
          ...(banknote?.series && { series: banknote.series }),
          ...(banknote?.category && { category: banknote.category }),
          ...(banknote?.type && { type: banknote.type }),
          ...(banknote?.printer && { printer: banknote.printer }),
          ...(banknote?.watermark && { watermark: banknote.watermark }),
          ...(banknote?.description && { description: banknote.description })
        } as any}
        structuredData={{
          "@context": "https://schema.org",
          "@type": "Product",
          "name": `${banknote?.denomination} ${banknote?.country} Banknote ${banknote?.gregorianYear || banknote?.year}`,
          "description": banknote?.description || `Authentic ${banknote?.denomination} ${banknote?.country} banknote from ${banknote?.gregorianYear || banknote?.year}`,
          "image": banknote?.imageUrls?.map((url, index) => ({
            "@type": "ImageObject",
            "url": url,
            "name": `${banknote?.denomination} ${banknote?.country} ${index === 0 ? 'Front' : 'Back'}`,
            "description": `${banknote?.denomination} ${banknote?.country} banknote ${index === 0 ? 'front side' : 'back side'} from ${banknote?.gregorianYear || banknote?.year}`,
            "caption": `${banknote?.denomination} ${banknote?.country} banknote ${index === 0 ? 'obverse' : 'reverse'} design`
          })) || [],
          "url": `https://ottocollect.com/catalog-banknote/${banknote?.id}`,
          "brand": {
            "@type": "Brand",
            "name": banknote?.country
          },
          "category": "Collectible Currency",
          "additionalProperty": [
            {
              "@type": "PropertyValue",
              "name": "Year",
              "value": banknote?.gregorianYear || banknote?.year?.toString()
            },
            {
              "@type": "PropertyValue",
              "name": "Pick Number",
              "value": banknote?.extendedPickNumber
            },
            {
              "@type": "PropertyValue",
              "name": "Country",
              "value": banknote?.country
            },
            {
              "@type": "PropertyValue",
              "name": "Series",
              "value": banknote?.series || "N/A"
            },
            {
              "@type": "PropertyValue",
              "name": "Category",
              "value": banknote?.category || "N/A"
            },
            {
              "@type": "PropertyValue",
              "name": "Type",
              "value": banknote?.type || "N/A"
            },
            {
              "@type": "PropertyValue",
              "name": "Printer",
              "value": banknote?.printer || "N/A"
            },
            {
              "@type": "PropertyValue",
              "name": "Watermark",
              "value": banknote?.watermark || "N/A"
            }
          ],
          "isPartOf": {
            "@type": "Collection",
            "name": `${banknote?.country} Banknote Catalog`,
            "url": `https://ottocollect.com/catalog/${encodeURIComponent(banknote?.country || '')}`
          }
        }}
        url={`https://ottocollect.com/catalog-banknote/${banknote?.id}`}
      />
      <div className="flex flex-col space-y-6" itemScope itemType="https://schema.org/Product">
        <div className="space-y-1 page-container max-w-5xl">
          <div className="flex justify-between items-center">
            <div className="flex items-baseline  gap-2">
              <Button
                onClick={() => {
                  if (location.key === "default") {
                    navigate(`/catalog/${encodeURIComponent(banknote?.country || '')}`);
                  } else {
                    navigate(-1);
                  }
                }}
                variant="ghost"
                size="icon"
                className="h-10 w-10"
              >
                {direction === 'rtl' ? (
                  <ArrowRight className="h-5 w-5" />
                ) : (
                  <ArrowLeft className="h-5 w-5" />
                )} {/* match h1 size */}
              </Button>


              <div className="flex flex-col">
                <div className="flex items-center gap-2">
            <h1 className="text-3xl font-bold flex items-center gap-2" itemProp="name">
              <span> {banknote.denomination} </span>
            </h1>
                  <Star className="h-5 w-5 fill-gold-400 text-gold-400" />
            {banknote.extendedPickNumber && (
              <p className="text-xl leading-tight" itemProp="additionalProperty" itemScope itemType="https://schema.org/PropertyValue">
                <meta itemProp="name" content="Pick Number" />
                <span itemProp="value">{banknote.extendedPickNumber}</span>
              </p>
            )}
          </div>


              
          <p
  className={`text-xl text-muted-foreground ${
    direction === "rtl" ? "text-right" : ""
  }`}
  itemProp="description"
>
  {direction === "rtl" ? (
    <>
      <span itemProp="brand" itemScope itemType="https://schema.org/Brand">
        <span itemProp="name">{banknote?.country}</span>
      </span>
      {banknote?.country && banknote?.year && ", "}
      <span itemProp="additionalProperty" itemScope itemType="https://schema.org/PropertyValue">
        <meta itemProp="name" content="Year" />
        <span itemProp="value">{banknote?.year}</span>
      </span>
    </>
  ) : (
    <>
      <span itemProp="brand" itemScope itemType="https://schema.org/Brand">
        <span itemProp="name">{banknote?.country}</span>
      </span>
      {banknote?.country && banknote?.year && ", "}
      <span itemProp="additionalProperty" itemScope itemType="https://schema.org/PropertyValue">
        <meta itemProp="name" content="Year" />
        <span itemProp="value">{banknote?.year}</span>
      </span>
    </>
  )}
</p>
              {familySize > 1 && banknote?.pickNumber && (
                <Link
                  to={`/catalog/${encodeURIComponent(banknote.country)}/pick/${encodeURIComponent(banknote.pickNumber)}`}
                  className="mt-1 text-sm font-medium text-ottoman-700 dark:text-ottoman-300 hover:underline"
                >
                  {t('family.seeFamily', { count: familySize, pick: banknote.pickNumber })}
                </Link>
              )}

              </div>
            </div>

          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
          <div className="lg:col-span-3 space-y-4">
            <Card itemScope itemType="https://schema.org/ImageGallery">
              <CardHeader className="pb-2">
                <CardTitle className="text-lg flex items-center">
                  <Image className="h-5 w-5 mr-2" />
                  <span> {t('details.banknoteImages')} </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="px-2 pt-2 pb-2">
                <div className="flex flex-col space-y-3">
                  {imageUrls.length > 0 ? (
                      imageUrls.length === 2 ? (
                        // For exactly 2 images (obverse/reverse), check orientations
                        (() => {
                          const firstOrientation = imageOrientations[0];
                          const secondOrientation = imageOrientations[1];
                          
                          // If both images are vertical, display side by side
                          const bothVertical = firstOrientation === 'vertical' && secondOrientation === 'vertical';

                          return (
                            <div className={bothVertical ? "grid grid-cols-2 gap-3" : "flex flex-col space-y-3"}>
                              {imageUrls.map((url, index) => (
                                <BanknoteImageFrame
                                  key={index}
                                  url={url}
                                  orientation={imageOrientations[index]}
                                  onClick={() => openImageViewer(url)}
                                  errorLabel={tWithFallback('details.imageUnavailable', 'Image unavailable')}
                                  alt={`${banknote?.denomination} ${banknote?.country} banknote ${index === 0 ? 'front side' : 'back side'} from ${banknote?.gregorianYear || banknote?.year} - Pick ${banknote?.extendedPickNumber} - ${banknote?.authorityName ? `Issued by ${banknote?.authorityName}` : 'Ottoman Empire currency'}`}
                                  metaName={`${banknote?.denomination} ${banknote?.country} Banknote ${index === 0 ? 'Front' : 'Back'}`}
                                  metaDescription={`${banknote?.denomination} ${banknote?.country} banknote ${index === 0 ? 'front side' : 'back side'} from ${banknote?.gregorianYear || banknote?.year} - Pick ${banknote?.extendedPickNumber}`}
                                  metaCaption={`${banknote?.denomination} ${banknote?.country} banknote ${index === 0 ? 'obverse' : 'reverse'} design`}
                                />
                              ))}
                            </div>
                          );
                        })()
                      ) : (
                        // For more than 2 images, stack them vertically
                    imageUrls.slice(0, 4).map((url, index) => (
                      <BanknoteImageFrame
                        key={index}
                        url={url}
                        orientation={imageOrientations[index]}
                        onClick={() => openImageViewer(url)}
                        errorLabel={tWithFallback('details.imageUnavailable', 'Image unavailable')}
                        alt={`${banknote?.denomination} ${banknote?.country} banknote ${index === 0 ? 'front side' : 'back side'} from ${banknote?.gregorianYear || banknote?.year} - Pick ${banknote?.extendedPickNumber} - ${banknote?.authorityName ? `Issued by ${banknote?.authorityName}` : 'Ottoman Empire currency'}`}
                        metaName={`${banknote?.denomination} ${banknote?.country} Banknote ${index === 0 ? 'Front' : 'Back'}`}
                        metaDescription={`${banknote?.denomination} ${banknote?.country} banknote ${index === 0 ? 'front side' : 'back side'} from ${banknote?.gregorianYear || banknote?.year} - Pick ${banknote?.extendedPickNumber}`}
                        metaCaption={`${banknote?.denomination} ${banknote?.country} banknote ${index === 0 ? 'obverse' : 'reverse'} design`}
                      />
                    ))
                      )
                  ) : (
                    <div className="col-span-2 p-6 text-center bg-muted rounded-md">
                      <p className="text-muted-foreground">{t('details.noImagesAvailable')}</p>
                    </div>
                  )}

                  {imageUrls.length > 4 && (
                    <Sheet>
                      <SheetTrigger asChild>
                        <div className="relative aspect-[3/2] cursor-pointer bg-muted rounded-md flex items-center justify-center hover:bg-muted/80 transition-colors">
                          <span className="text-lg font-medium">{t('details.moreImages', { count: imageUrls.length - 4 })}</span>
                        </div>
                      </SheetTrigger>
                      <SheetContent className="w-[90%] sm:max-w-lg">
                        <SheetHeader>
                          <SheetTitle>{t('details.allBanknoteImages')}</SheetTitle>
                          <SheetDescription>
                            {banknote.country}, {banknote.denomination}, {banknote.year}
                          </SheetDescription>
                        </SheetHeader>
                        <div className="grid grid-cols-2 gap-4 mt-8">
                          {imageUrls.map((url, index) => (
                            <div
                              key={index}
                              className="relative aspect-[3/2] cursor-pointer hover:opacity-90 transition-opacity"
                              onClick={() => openImageViewer(url)}
                              itemProp="image" itemScope itemType="https://schema.org/ImageObject"
                            >
                              <div className="absolute inset-0 overflow-hidden border">
                                <img
                                  src={url}
                                  alt={`${banknote?.denomination} ${banknote?.country} banknote ${index === 0 ? 'front side' : 'back side'} from ${banknote?.gregorianYear || banknote?.year} - Pick ${banknote?.extendedPickNumber} - ${banknote?.authorityName ? `Issued by ${banknote?.authorityName}` : 'Ottoman Empire currency'}`}
                                  className="w-full h-full object-cover"
                                />
                                <meta itemProp="url" content={url} />
                                <meta itemProp="name" content={`${banknote?.denomination} ${banknote?.country} Banknote ${index === 0 ? 'Front' : 'Back'}`} />
                                <meta itemProp="description" content={`${banknote?.denomination} ${banknote?.country} banknote ${index === 0 ? 'front side' : 'back side'} from ${banknote?.gregorianYear || banknote?.year} - Pick ${banknote?.extendedPickNumber}`} />
                                <meta itemProp="caption" content={`${banknote?.denomination} ${banknote?.country} banknote ${index === 0 ? 'obverse' : 'reverse'} design`} />
                              </div>
                            </div>
                          ))}
                        </div>
                      </SheetContent>
                    </Sheet>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-2">
            <Card className="border-t-4 border-t-primary shadow-md">
              <CardHeader className="border-b bg-muted/20">
                <div className="flex justify-between items-center">
                  <CardTitle className="text-xl m-0">
                    <span> {t('details.banknoteDetails')} </span>
                  </CardTitle>
                    <div className="flex gap-0">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 flex items-center gap-0"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowCollectorsDialog(true);
                        }}
                        title={t('card.buttonTitles.onCollections', { count: collectorsData?.total_count || 0 })}
                      >
                        <span className="text-xs font-medium flex items-center gap-0.5">{collectorsData?.total_count || 0}<BookCopy className="h-3.5 w-3.5" /></span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className={wishlistButtonClass}
                        onClick={handleWishlistClick}
                        title={wishlistItem ? t('card.buttonTitles.removeFromWishlist') : t('card.buttonTitles.addToWishlist')}
                      >
                        <Heart className={cn("h-4 w-4", (wishlistItem || hasJustBeenWishlisted) ? "fill-current" : "")} />
                      </Button>
                      {shouldShowCheckButton ? (
                        <Button
                          title={t('card.buttonTitles.alreadyOwned')}
                          variant="ghost"
                          size="icon"
                          className={checkButtonClass}
                          onClick={handleOwnershipCheckButton}
                          tabIndex={0}
                        >
                          <Check className="h-4 w-4" />
                        </Button>
                      ) : (
                        <Button
                          title={t('card.buttonTitles.addToYourCollection')}
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 shrink-0"
                          onClick={handleAddToCollection}
                          disabled={adding}
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                </div>
                <CardDescription
  className={direction === "rtl" ? "text-right" : "text-left"}
>
  {t("details.detailedInformation")}
</CardDescription>
              </CardHeader>
              <CardContent className="p-6">
                <BanknoteCatalogDetailMinimized 
                  banknote={banknote} 
                  onImageClick={openImageViewer} 
                />
              </CardContent>
            </Card>

            <ImagePreview 
        src={selectedImage}
        onClose={() => setSelectedImage(null)}
      />
          </div>
        </div>
      </div>

        {/* Add Collectors Dialog */}
      <AuthRequiredDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        title={tWithFallback('details.joinCommunity', 'Join Our Community')}
        description={tWithFallback('details.signInToView', 'Get full access to our extensive Ottoman banknote catalog and collection features.')}
        features={[
          {
            icon: <Eye className="h-5 w-5 text-ottoman-600 dark:text-ottoman-300" />,
            title: tWithFallback('details.viewDetailedInformation', 'View Detailed Information'),
            description: tWithFallback('details.accessCompleteDetails', 'Access complete banknote details, high-resolution images, and historical data')
          },
          {
            icon: <Plus className="h-5 w-5 text-ottoman-600 dark:text-ottoman-300" />,
            title: tWithFallback('details.buildYourCollection', 'Build Your Collection'),
            description: tWithFallback('details.createAndManageCollection', 'Create and manage your personal banknote collection')
          }
        ]}
      />
        <Dialog open={showCollectorsDialog} onOpenChange={setShowCollectorsDialog}>
          <DialogContent className="max-w-md max-h-[600px] overflow-hidden flex flex-col">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 mt-2">
                <Layers className="h-5 w-5" />
                <span>{t('details.collectorsCount', { count: collectorsData?.total_count || 0 })}</span>
              </DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto px-1">
              <div className="space-y-3">
                {collectorsLoading ? (
                  <div className="flex justify-center py-8">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                  </div>
                ) : collectorsData?.collectors.length === 0 ? (
                  <p className="text-center text-muted-foreground py-8">{t('details.noCollectorsYet')}</p>
                ) : (
                  collectorsData?.collectors.map((collector) => (
                    <div key={collector.id} className="flex items-center justify-between" onClickCapture={() => setShowCollectorsDialog(false)}>
                      <UserProfileLink
                        userId={collector.id}
                        username={collector.username || 'Unknown'}
                      >
                        <div className="flex items-center gap-3 hover:opacity-80 transition-opacity">
                          <Avatar className="h-10 w-10">
                            <AvatarImage src={collector.avatar_url} />
                            <AvatarFallback>
                              {getInitials(collector.username || 'U')}
                            </AvatarFallback>
                          </Avatar>
                          <div>
                            <div className="font-medium">{collector.username || 'Unknown'}</div>
                            {collector.rank && (
                              <Badge variant="user" rank={collector.rank} role={collector.role} showIcon />
                            )}
                          </div>
                        </div>
                      </UserProfileLink>
                    </div>
                  ))
                )}
              </div>
            </div>
          </DialogContent>
        </Dialog>
    </div>
  );
}
