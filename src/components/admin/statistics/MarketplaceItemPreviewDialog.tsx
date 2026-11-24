import React, { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { MarketplaceItem } from '@/types';
import { getMarketplaceItemById } from '@/services/marketplaceService';
import {
  formatAuctionDateTime, formatListingPrice, formatReferenceCode, getListingHostname,
} from '@/lib/marketplaceListing';

interface Props {
  /** marketplace_items.id to preview; null closes the dialog. */
  itemId: string | null;
  onOpenChange: (open: boolean) => void;
}

/** Admin dashboard: quick look at a listing without leaving the table. */
export const MarketplaceItemPreviewDialog: React.FC<Props> = ({ itemId, onOpenChange }) => {
  const { t } = useTranslation(['admin']);
  const k = (key: string) => t(`statistics.marketplaceStats.${key}`);
  const [item, setItem] = useState<MarketplaceItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!itemId) return;
    let cancelled = false;
    setItem(null);
    setFailed(false);
    setLoading(true);
    getMarketplaceItemById(itemId)
      .then((data) => {
        if (cancelled) return;
        if (data) setItem(data);
        else setFailed(true);
      })
      .catch(() => { if (!cancelled) setFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [itemId]);

  const ci = item?.collectionItem;
  const banknote = ci?.banknote;
  const isAuction = item?.listing_type === 'auction';
  const title = banknote
    ? [banknote.denomination, banknote.extendedPickNumber && `(${(banknote as { newExtendedPickNumber?: string }).newExtendedPickNumber || banknote.extendedPickNumber})`]
        .filter(Boolean).join(' ')
    : k('previewTitle');
  const subtitle = banknote ? [banknote.country, banknote.year].filter(Boolean).join(', ') : '';
  const grade = ci?.grade ? [ci.grade_by, ci.grade].filter(Boolean).join(' ') : ci?.condition;

  const rows: Array<[string, React.ReactNode]> = [];
  if (item) {
    rows.push([t('statistics.marketplaceStats.reference'), formatReferenceCode(item.reference_code) ?? '—']);
    rows.push([t('statistics.marketplaceStats.seller'), item.seller?.username ?? '—']);
    if (grade) rows.push([k('condition'), grade]);
    if (isAuction) {
      if (item.auction_at) rows.push([k('auctionDate'), formatAuctionDateTime(item.auction_at, item.auction_timezone ?? null) ?? '—']);
      if (item.lot_number) rows.push([k('lotNumber'), item.lot_number]);
      if (item.start_price != null) rows.push([k('startPrice'), formatListingPrice(item.start_price, item.currency)]);
      if (item.estimated_price) rows.push([k('estimate'), item.estimated_price]);
      if (item.realized_price != null) rows.push([k('realizedPrice'), formatListingPrice(item.realized_price, item.currency)]);
    } else if (ci?.salePrice != null) {
      rows.push([k('price'), formatListingPrice(ci.salePrice, item.currency)]);
    }
    if (item.external_listing_url) {
      rows.push([k('sourceLink'), (
        <a href={item.external_listing_url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 break-all">
          {getListingHostname(item.external_listing_url) ?? item.external_listing_url}
        </a>
      )]);
    }
    if (ci?.publicNote) rows.push([k('publicNote'), ci.publicNote]);
    if (item.public_remark) rows.push([k('publicRemark'), item.public_remark]);
  }

  const images: Array<[string, string | undefined]> = ci && !ci.hide_images
    ? [[k('obverse'), ci.obverseImage], [k('reverse'), ci.reverseImage]]
    : [];

  return (
    <Dialog open={itemId !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle><span>{title}</span></DialogTitle>
          <DialogDescription>{subtitle || ' '}</DialogDescription>
        </DialogHeader>

        {loading && (
          <div className="space-y-3" aria-label={k('previewLoading')}>
            <div className="grid grid-cols-2 gap-3">
              <Skeleton className="aspect-[4/3] w-full" />
              <Skeleton className="aspect-[4/3] w-full" />
            </div>
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        )}

        {!loading && failed && (
          <p className="py-6 text-center text-sm text-muted-foreground">{k('previewError')}</p>
        )}

        {!loading && item && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="outline" className="font-normal">
                {t(isAuction ? 'statistics.marketplaceStats.auction' : 'statistics.marketplaceStats.sale')}
              </Badge>
              {item.status && <Badge variant="outline" className="font-normal">{item.status}</Badge>}
              {item.is_sold && <Badge variant="destructive" className="font-normal">{k('sold')}</Badge>}
              {item.archived_at && <Badge variant="secondary" className="font-normal">{k('archived')}</Badge>}
            </div>

            {images.length > 0 && (
              <div className="grid grid-cols-2 gap-3">
                {images.map(([label, src]) => (
                  <figure key={label} className="space-y-1">
                    <div className="aspect-[4/3] overflow-hidden rounded-md border bg-muted/40">
                      {src ? (
                        <a href={src} target="_blank" rel="noopener noreferrer">
                          <img src={src} alt={label} className="h-full w-full object-contain" loading="lazy" />
                        </a>
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-muted-foreground">{k('noImage')}</div>
                      )}
                    </div>
                    <figcaption className="text-xs text-muted-foreground text-center">{label}</figcaption>
                  </figure>
                ))}
              </div>
            )}

            <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
              {rows.map(([label, value]) => (
                <React.Fragment key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 whitespace-pre-line">{value}</dd>
                </React.Fragment>
              ))}
            </dl>
          </div>
        )}

        <DialogFooter>
          {itemId && (
            <Button asChild variant="outline" className="gap-1.5 transition-transform duration-150 active:scale-[0.97]">
              <a href={`/marketplace-item/${itemId}`} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-4 w-4" />
                {k('openFullPage')}
              </a>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
