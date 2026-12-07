import React, { useCallback, useState } from 'react';
import { ResilientImage } from '@/components/shared/ResilientImage';
import { cn } from '@/lib/utils';

interface CoverImageProps {
  src: string;
  alt?: string;
  /** Classes for the wrapper: size / aspect ratio / rounding live here. */
  className?: string;
  /** Extra classes for the <img> itself (e.g. hover scale). */
  imgClassName?: string;
  eager?: boolean;
}

/**
 * Blog cover / thumbnail: a muted skeleton that pulses until the image has
 * actually loaded, then a short fade-in. Built on ResilientImage so Supabase
 * Storage stalls are retried instead of leaving an empty box.
 */
export function CoverImage({ src, alt = '', className, imgClassName, eager }: CoverImageProps) {
  // Track which src finished loading, so a new src shows the skeleton again.
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const loaded = loadedSrc === src;
  const handleLoad = useCallback(() => setLoadedSrc(src), [src]);

  return (
    <div
      className={cn('relative overflow-hidden bg-muted', !loaded && 'motion-safe:animate-pulse', className)}
      aria-busy={!loaded}
    >
      <ResilientImage
        src={src}
        alt={alt}
        eager={eager}
        onLoad={handleLoad}
        className={cn(
          'h-full w-full object-cover transition-opacity duration-200 ease-out',
          loaded ? 'opacity-100' : 'opacity-0',
          imgClassName
        )}
      />
    </div>
  );
}
