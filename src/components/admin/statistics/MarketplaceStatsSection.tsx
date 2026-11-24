import React, { useEffect, useMemo, useState } from 'react';
import { Archive, Eye, Search, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useTranslation } from 'react-i18next';
import { formatReferenceCode } from '@/lib/marketplaceListing';
import { MarketplaceItemPreviewDialog } from './MarketplaceItemPreviewDialog';
import { ChatDigestConsentStats, MarketplaceItemStats, statisticsService } from '@/services/statisticsService';

const ALL_SELLERS = '__all__';

export const MarketplaceStatsSection: React.FC = () => {
  const { t } = useTranslation(['admin']);
  const [items, setItems] = useState<MarketplaceItemStats[]>([]);
  const [consent, setConsent] = useState<ChatDigestConsentStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<{ action: 'remove' | 'archive'; item: MarketplaceItemStats } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  // Client 8.3 §1: sort by reference (newest first, default) / visits / seller,
  // and narrow the table to one seller.
  const [sortBy, setSortBy] = useState<'reference' | 'visits' | 'seller'>('reference');
  const [sellerFilter, setSellerFilter] = useState<string>(ALL_SELLERS);
  const { toast } = useToast();

  const sellers = useMemo(
    () => Array.from(new Set(items.map((i) => i.sellerUsername).filter((n): n is string => Boolean(n))))
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })),
    [items],
  );

  // Newest reference number on top (Dror): the code is prefix + YYYY MM + serial,
  // so the digits alone order it chronologically; items without one go last.
  const sortedItems = useMemo(() => {
    const digits = (code: string | null) => code?.replace(/\D/g, '') ?? '';
    const byReference = (a: MarketplaceItemStats, b: MarketplaceItemStats) => {
      const da = digits(a.referenceCode);
      const db = digits(b.referenceCode);
      if (da !== db) {
        if (!da) return 1;
        if (!db) return -1;
        return db.localeCompare(da, undefined, { numeric: true });
      }
      return (b.referenceCode ?? '').localeCompare(a.referenceCode ?? '');
    };
    return [...items].sort((a, b) => {
      if (sortBy === 'visits' && a.totalViews !== b.totalViews) return b.totalViews - a.totalViews;
      if (sortBy === 'seller') {
        const sa = a.sellerUsername ?? '';
        const sb = b.sellerUsername ?? '';
        if (sa !== sb) {
          if (!sa) return 1;
          if (!sb) return -1;
          const c = sa.localeCompare(sb, undefined, { sensitivity: 'base' });
          if (c !== 0) return c;
        }
      }
      return byReference(a, b);
    });
  }, [items, sortBy]);

  // Client 8.2 §1: search by item name or reference number (also matches the
  // seller, which is handy). Reference matching ignores the display spacing.
  const filteredItems = useMemo(() => {
    const bySeller = sellerFilter === ALL_SELLERS
      ? sortedItems
      : sortedItems.filter((item) => item.sellerUsername === sellerFilter);
    const q = query.trim().toLowerCase();
    if (!q) return bySeller;
    const qCompact = q.replace(/\s+/g, '');
    return bySeller.filter((item) => {
      const ref = (item.referenceCode ?? '').toLowerCase();
      return (
        (item.itemName ?? '').toLowerCase().includes(q) ||
        (item.sellerUsername ?? '').toLowerCase().includes(q) ||
        ref.includes(qCompact) ||
        (formatReferenceCode(item.referenceCode) ?? '').toLowerCase().includes(q)
      );
    });
  }, [sortedItems, query, sellerFilter]);

  // Client 8.2 §2: super-admin delete (back to the seller's collection) / archive.
  const runPending = async () => {
    if (!pending) return;
    const { action, item } = pending;
    setPending(null);
    setBusyId(item.marketplaceItemId);
    const ok = action === 'remove'
      ? await statisticsService.adminRemoveMarketplaceItem(item.marketplaceItemId)
      : await statisticsService.adminArchiveMarketplaceItem(item.marketplaceItemId);
    setBusyId(null);
    if (!ok) {
      toast({ title: t('statistics.marketplaceStats.actionError'), variant: 'destructive' });
      return;
    }
    setItems((prev) => action === 'remove'
      ? prev.filter((i) => i.marketplaceItemId !== item.marketplaceItemId)
      : prev.map((i) => i.marketplaceItemId === item.marketplaceItemId ? { ...i, isArchived: true } : i));
    toast({ title: t(action === 'remove' ? 'statistics.marketplaceStats.removedToast' : 'statistics.marketplaceStats.archivedToast') });
  };

  useEffect(() => {
    Promise.all([statisticsService.getMarketplaceItemStats(), statisticsService.getChatDigestConsentStats()])
      .then(([itemData, consentData]) => {
        setItems(itemData);
        setConsent(consentData);
      })
      .catch((error) => console.error('Error loading marketplace stats:', error))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div>{t('statistics.marketplaceStats.loading')}</div>;
  }

  const consentPercent = consent && consent.totalMembers > 0
    ? ((consent.consentedMembers / consent.totalMembers) * 100).toFixed(1)
    : '0.0';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle><span>{t('statistics.marketplaceStats.chatDigestTitle')}</span></CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-bold tabular-nums">
            {(consent?.consentedMembers ?? 0).toLocaleString()} / {(consent?.totalMembers ?? 0).toLocaleString()} ({consentPercent}%)
          </p>
          <p className="text-sm text-muted-foreground">{t('statistics.marketplaceStats.chatDigestDescription')}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle><span>{t('statistics.marketplaceStats.itemsTitle')}</span></CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="relative w-full sm:max-w-sm">
              <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('statistics.marketplaceStats.search')}
                className="ps-9"
              />
            </div>
            <Select value={sellerFilter} onValueChange={setSellerFilter}>
              <SelectTrigger className="w-full sm:w-48" aria-label={t('statistics.marketplaceStats.filterSeller')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_SELLERS}>{t('statistics.marketplaceStats.allSellers')}</SelectItem>
                {sellers.map((name) => (
                  <SelectItem key={name} value={name}>{name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
              <SelectTrigger className="w-full sm:w-52" aria-label={t('statistics.marketplaceStats.sortBy')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="reference">{t('statistics.marketplaceStats.sortReference')}</SelectItem>
                <SelectItem value="visits">{t('statistics.marketplaceStats.sortVisits')}</SelectItem>
                <SelectItem value="seller">{t('statistics.marketplaceStats.sortSeller')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('statistics.marketplaceStats.reference')}</TableHead>
                <TableHead>{t('statistics.marketplaceStats.item')}</TableHead>
                <TableHead>{t('statistics.marketplaceStats.seller')}</TableHead>
                <TableHead className="text-right">{t('statistics.marketplaceStats.views')}</TableHead>
                <TableHead className="text-right">{t('statistics.marketplaceStats.sourceClicks')}</TableHead>
                <TableHead className="text-right">{t('statistics.marketplaceStats.chatMessages')}</TableHead>
                <TableHead className="text-right">{t('statistics.marketplaceStats.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredItems.map((item) => (
                <TableRow key={item.marketplaceItemId}>
                  <TableCell className="font-medium whitespace-nowrap">{formatReferenceCode(item.referenceCode) ?? '—'}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{item.itemName ?? '—'}</span>
                      <Badge variant="outline" className="text-[10px] font-normal">
                        {t(item.listingType === 'auction' ? 'statistics.marketplaceStats.auction' : 'statistics.marketplaceStats.sale')}
                      </Badge>
                      {item.isArchived && (
                        <Badge variant="secondary" className="text-[10px] font-normal">{t('statistics.marketplaceStats.archived')}</Badge>
                      )}
                    </div>
                    {item.country && <div className="text-xs text-muted-foreground">{item.country}</div>}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{item.sellerUsername ?? '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{item.totalViews.toLocaleString()}</TableCell>
                  <TableCell className="text-right tabular-nums">{item.sourceClicks.toLocaleString()}</TableCell>
                  <TableCell className="text-right tabular-nums">{item.chatMessages.toLocaleString()}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setPreviewId(item.marketplaceItemId)}
                        className="h-8 gap-1 transition-transform duration-150 active:scale-[0.97]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{t('statistics.marketplaceStats.view')}</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={item.isArchived || busyId === item.marketplaceItemId}
                        onClick={() => setPending({ action: 'archive', item })}
                        className="h-8 gap-1 transition-transform duration-150 active:scale-[0.97]"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{t('statistics.marketplaceStats.archive')}</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === item.marketplaceItemId}
                        onClick={() => setPending({ action: 'remove', item })}
                        className="h-8 gap-1 text-destructive hover:text-destructive transition-transform duration-150 active:scale-[0.97]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{t('statistics.marketplaceStats.remove')}</span>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {filteredItems.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground">
                    {items.length === 0 ? t('statistics.marketplaceStats.noItems') : t('statistics.marketplaceStats.noMatches')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          </div>
        </CardContent>
      </Card>

      <MarketplaceItemPreviewDialog
        itemId={previewId}
        onOpenChange={(open) => { if (!open) setPreviewId(null); }}
      />

      <AlertDialog open={pending !== null} onOpenChange={(open) => { if (!open) setPending(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <span>{t(pending?.action === 'remove' ? 'statistics.marketplaceStats.confirmRemoveTitle' : 'statistics.marketplaceStats.confirmArchiveTitle')}</span>
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending && <span className="block font-medium text-foreground mb-1">{pending.item.itemName ?? formatReferenceCode(pending.item.referenceCode)} — {pending.item.sellerUsername}</span>}
              {t(pending?.action === 'remove' ? 'statistics.marketplaceStats.confirmRemoveBody' : 'statistics.marketplaceStats.confirmArchiveBody')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('statistics.marketplaceStats.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={runPending}
              className={pending?.action === 'remove' ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90' : undefined}
            >
              {t(pending?.action === 'remove' ? 'statistics.marketplaceStats.remove' : 'statistics.marketplaceStats.archive')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
