import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useCachedPage } from '@/context/CachedPageContext';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from "@/components/ui/button";
import MarketplaceItem from '@/components/marketplace/MarketplaceItem';
import { MarketplaceItem as MarketplaceItemType } from '@/types';
import { cn } from '@/lib/utils';

interface MarketplaceHighlightsProps {
  items: MarketplaceItemType[];
  loading?: boolean;
}

/**
 * Cards per page: 4 on wide desktop, 3 on small laptops / iPad landscape
 * (client 8.3 §2 — four were cramped there), 2 on tablets, 1 on phones.
 */
const perPageFor = (width: number) => (width >= 1280 ? 4 : width >= 1024 ? 3 : width >= 768 ? 2 : 1);

function usePerPage() {
  const [perPage, setPerPage] = useState(() =>
    typeof window === 'undefined' ? 4 : perPageFor(window.innerWidth)
  );
  useEffect(() => {
    const onResize = () => setPerPage(perPageFor(window.innerWidth));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return perPage;
}

/**
 * Homepage highlights slider. `items` arrive already paged by the listing rule
 * (next 3 auctions + next buy-now per group of four), so each desktop page is
 * one such group. A native scroll-snap track: swipe on touch, arrows/dots
 * elsewhere, no JS-driven animation to fight.
 */
const MarketplaceHighlights = ({ items, loading = false }: MarketplaceHighlightsProps) => {
  const navigate = useNavigate();
  const trackRef = useRef<HTMLDivElement>(null);
  const perPage = usePerPage();
  const [page, setPage] = useState(0);
  // The homepage is kept alive while a listing is open. Hiding it (display:none)
  // drops the track's horizontal scroll, so remember it and put it back when the
  // page is shown again — Back lands on the same card.
  const { active } = useCachedPage();
  const savedScrollLeft = useRef(0);
  const pageCount = Math.max(1, Math.ceil((items?.length ?? 0) / perPage));

  const isRtl = () => trackRef.current ? getComputedStyle(trackRef.current).direction === 'rtl' : false;

  const goTo = useCallback((target: number) => {
    const el = trackRef.current;
    if (!el) return;
    const next = Math.min(Math.max(target, 0), pageCount - 1);
    el.scrollTo({ left: (isRtl() ? -1 : 1) * next * el.clientWidth, behavior: 'smooth' });
  }, [pageCount]);

  // Keep the dots in step with swipes / snap.
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!el.clientWidth) return;
        savedScrollLeft.current = el.scrollLeft;
        setPage(Math.round(Math.abs(el.scrollLeft) / el.clientWidth));
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => { el.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
    // The track only exists once loading is done and there are items.
  }, [loading, items?.length]);

  useEffect(() => {
    if (!active || !savedScrollLeft.current) return;
    // `active` flips before the library un-hides the page, and a hidden track
    // can't scroll — wait until it has a width again.
    let frame = 0;
    let tries = 0;
    const restore = () => {
      const el = trackRef.current;
      if (!el) return;
      if (!el.clientWidth && tries++ < 30) {
        frame = requestAnimationFrame(restore);
        return;
      }
      el.scrollTo({ left: savedScrollLeft.current, behavior: 'instant' as ScrollBehavior });
    };
    restore();
    return () => cancelAnimationFrame(frame);
  }, [active]);

  // A breakpoint change re-flows the pages; snap back to the start.
  useEffect(() => {
    setPage(0);
    savedScrollLeft.current = 0;
    trackRef.current?.scrollTo({ left: 0 });
  }, [perPage]);

  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-ottoman-500"></div>
      </div>
    );
  }

  if (!items || items.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-ottoman-300">No marketplace items available.</p>
        <Button
          onClick={() => navigate('/marketplace')}
          className="mt-4"
        >
          List an item for sale
        </Button>
      </div>
    );
  }

  const prevDisabled = page <= 0;
  const nextDisabled = page >= pageCount - 1;
  const navBtn = "h-9 w-9 rounded-full bg-card shadow-sm border transition-[transform,opacity] duration-150 ease-out active:scale-[0.94] disabled:opacity-40";

  return (
    <div>
      <div
        ref={trackRef}
        className="-mx-2 flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item) => (
          <div
            key={item.id}
            className="shrink-0 basis-full md:basis-1/2 lg:basis-1/3 xl:basis-1/4 snap-start px-2 pb-2 flex"
          >
            <MarketplaceItem item={item} compact className="cursor-pointer w-full" />
          </div>
        ))}
      </div>

      {pageCount > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3" dir="ltr">
          <Button
            variant="outline"
            size="icon"
            className={navBtn}
            onClick={() => goTo(isRtl() ? page + 1 : page - 1)}
            disabled={isRtl() ? nextDisabled : prevDisabled}
            aria-label="Previous"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="flex items-center gap-1.5">
            {Array.from({ length: pageCount }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => goTo(i)}
                aria-label={`Page ${i + 1}`}
                aria-current={i === page}
                className={cn(
                  "h-2 rounded-full transition-[width,background-color] duration-200 ease-out",
                  i === page ? "w-5 bg-ottoman-600" : "w-2 bg-ottoman-400/50 hover:bg-ottoman-500/70"
                )}
              />
            ))}
          </div>
          <Button
            variant="outline"
            size="icon"
            className={navBtn}
            onClick={() => goTo(isRtl() ? page - 1 : page + 1)}
            disabled={isRtl() ? prevDisabled : nextDisabled}
            aria-label="Next"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
};

export default MarketplaceHighlights;
