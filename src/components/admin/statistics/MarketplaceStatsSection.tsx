import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useTranslation } from 'react-i18next';
import { formatReferenceCode } from '@/lib/marketplaceListing';
import { ChatDigestConsentStats, MarketplaceItemStats, statisticsService } from '@/services/statisticsService';

export const MarketplaceStatsSection: React.FC = () => {
  const { t } = useTranslation(['admin']);
  const [items, setItems] = useState<MarketplaceItemStats[]>([]);
  const [consent, setConsent] = useState<ChatDigestConsentStats | null>(null);
  const [loading, setLoading] = useState(true);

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
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('statistics.marketplaceStats.reference')}</TableHead>
                <TableHead>{t('statistics.marketplaceStats.seller')}</TableHead>
                <TableHead className="text-right">{t('statistics.marketplaceStats.views')}</TableHead>
                <TableHead className="text-right">{t('statistics.marketplaceStats.sourceClicks')}</TableHead>
                <TableHead className="text-right">{t('statistics.marketplaceStats.chatMessages')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.marketplaceItemId}>
                  <TableCell className="font-medium">{formatReferenceCode(item.referenceCode) ?? '—'}</TableCell>
                  <TableCell className="text-muted-foreground">{item.sellerUsername ?? '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{item.totalViews.toLocaleString()}</TableCell>
                  <TableCell className="text-right tabular-nums">{item.sourceClicks.toLocaleString()}</TableCell>
                  <TableCell className="text-right tabular-nums">{item.chatMessages.toLocaleString()}</TableCell>
                </TableRow>
              ))}
              {items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    {t('statistics.marketplaceStats.noItems')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
};
