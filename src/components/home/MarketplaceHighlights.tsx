import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import MarketplaceItem from '@/components/marketplace/MarketplaceItem';
import { MarketplaceItem as MarketplaceItemType } from '@/types';

interface MarketplaceHighlightsProps {
  items: MarketplaceItemType[];
  loading?: boolean;
}

const MarketplaceHighlights = ({ items, loading = false }: MarketplaceHighlightsProps) => {
  const navigate = useNavigate();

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

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      {items.map((item) => (
        <MarketplaceItem key={item.id} item={item} compact className="cursor-pointer" />
      ))}
    </div>
  );
};

export default MarketplaceHighlights;
