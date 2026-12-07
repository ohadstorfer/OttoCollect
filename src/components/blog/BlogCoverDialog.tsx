import React, { useEffect, useRef, useState } from 'react';
import { ReactCrop, centerCrop, makeAspectCrop, type PercentCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ArrowLeft, ArrowRight, Check, ImageOff, Loader2, RotateCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@/context/LanguageContext';
import { toast } from 'sonner';
import { uploadBlogImage } from '@/services/blogService';
import { CoverImage } from '@/components/blog/CoverImage';
import { cn } from '@/lib/utils';

// Same ratio as the blog card thumbnail (aspect-video).
const COVER_ASPECT = 16 / 9;
const MAX_OUTPUT_WIDTH = 1280;
// Supabase Storage can hang without ever firing `error`; give up after this
// and offer a retry instead of an endless spinner.
const IMAGE_STALL_MS = 20_000;

type ImageStatus = 'loading' | 'ready' | 'error';

interface BlogCoverDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Images of the article, in order. */
  images: string[];
  /**
   * Called with the URL of the uploaded, cropped cover, plus a local object
   * URL of the same crop so callers can show it instantly (the fresh upload
   * may take a while to come back from the storage CDN).
   */
  onSave: (coverUrl: string, localPreviewUrl: string) => Promise<void> | void;
}

/**
 * Two steps: pick one of the article's images, then frame the part shown on
 * the blog card. The crop is uploaded as its own file so the card can keep a
 * plain object-cover <img>.
 */
export function BlogCoverDialog({ open, onOpenChange, images, onSave }: BlogCoverDialogProps) {
  const { t } = useTranslation(['blog']);
  const { direction } = useLanguage();
  const [selected, setSelected] = useState<string | null>(null);
  const [crop, setCrop] = useState<PercentCrop>();
  const [imageStatus, setImageStatus] = useState<ImageStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (open) {
      // With a single image there is nothing to pick: go straight to framing.
      setSelected(images.length === 1 ? images[0] : null);
      setCrop(undefined);
    }
  }, [open, images]);

  // Every new image (or retry) starts from a clean loading state.
  useEffect(() => {
    setImageStatus('loading');
    setCrop(undefined);
  }, [selected, attempt]);

  useEffect(() => {
    if (!selected || imageStatus !== 'loading') return;
    const timer = setTimeout(() => setImageStatus('error'), IMAGE_STALL_MS);
    return () => clearTimeout(timer);
  }, [selected, imageStatus, attempt]);

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
    // Start as wide as possible, anchored to the top: for portraits and old
    // photos the important part (faces, headings) is almost always up there.
    const initial = centerCrop(makeAspectCrop({ unit: '%', width: 100 }, COVER_ASPECT, w, h), w, h);
    setCrop({ ...initial, y: 0 });
    setImageStatus('ready');
  };

  const handleSave = async () => {
    const img = imgRef.current;
    if (!img || !crop) return;
    setSaving(true);
    try {
      const sx = (crop.x / 100) * img.naturalWidth;
      const sy = (crop.y / 100) * img.naturalHeight;
      const sw = (crop.width / 100) * img.naturalWidth;
      const sh = (crop.height / 100) * img.naturalHeight;
      const outW = Math.round(Math.min(MAX_OUTPUT_WIDTH, sw));
      const outH = Math.round(outW / COVER_ASPECT);

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No 2d context');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/jpeg', 0.9)
      );
      const url = await uploadBlogImage(new File([blob], 'cover.jpg', { type: 'image/jpeg' }));
      await onSave(url, URL.createObjectURL(blob));
      onOpenChange(false);
    } catch (error) {
      console.error('Error saving blog cover:', error);
      toast.error(t('cover.saveFailed', 'Could not save the cover. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const BackIcon = direction === 'rtl' ? ArrowRight : ArrowLeft;
  // Retry token busts the browser's cache of a stalled request.
  const cropSrc = selected && attempt > 0
    ? `${selected}${selected.includes('?') ? '&' : '?'}retry=${attempt}`
    : selected ?? '';

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-w-[95vw] sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            <span>
              {selected
                ? t('cover.frameTitle', 'Choose what shows on the card')
                : t('cover.pickTitle', 'Choose a cover image')}
            </span>
          </DialogTitle>
          <DialogDescription>
            {selected
              ? t('cover.frameHint', 'Drag the frame to the part of the image you want to show.')
              : t('cover.pickHint', 'This image appears on the blog card. You can frame it in the next step.')}
          </DialogDescription>
        </DialogHeader>

        {!selected ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {images.map((src, i) => (
              <button
                key={src}
                type="button"
                onClick={() => setSelected(src)}
                className="relative rounded-md transition-transform duration-150 ease-out active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CoverImage src={src} className="aspect-square w-full rounded-md border" />
                <span className="absolute top-1.5 start-1.5 rounded bg-background/90 px-1.5 py-0.5 text-xs font-medium tabular-nums">
                  {i + 1}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="relative flex min-h-[40vh] items-center justify-center overflow-hidden rounded-md bg-muted p-2">
              {imageStatus === 'loading' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-muted-foreground motion-safe:animate-pulse">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>{t('cover.loadingImage', 'Loading image…')}</span>
                </div>
              )}

              {imageStatus === 'error' && (
                <div className="flex flex-col items-center gap-3 py-12 text-center text-sm text-muted-foreground">
                  <ImageOff className="h-6 w-6" />
                  <p>{t('cover.loadFailed', 'This image could not be loaded for editing.')}</p>
                  <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((a) => a + 1)}>
                    <RotateCw className="me-2 h-4 w-4" />
                    {t('cover.retry', 'Try again')}
                  </Button>
                </div>
              )}

              {imageStatus !== 'error' && (
                <ReactCrop
                  crop={crop}
                  onChange={(_, percent) => setCrop(percent)}
                  aspect={COVER_ASPECT}
                  keepSelection
                  ruleOfThirds
                  disabled={saving}
                  // react-image-crop sets `max-height: inherit` on the child
                  // image, so the height cap has to live on the wrapper.
                  className={cn(
                    'max-h-[55vh] transition-opacity duration-200 ease-out',
                    imageStatus === 'ready' ? 'opacity-100' : 'opacity-0'
                  )}
                >
                  <img
                    key={attempt}
                    ref={imgRef}
                    src={cropSrc}
                    alt=""
                    crossOrigin="anonymous"
                    onLoad={handleImageLoad}
                    onError={() => setImageStatus('error')}
                    className="w-auto"
                  />
                </ReactCrop>
              )}

              {/* Saving: freeze the frame and say what is happening. */}
              {saving && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/70 text-sm font-medium backdrop-blur-[2px]">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>{t('cover.saving', 'Saving cover…')}</span>
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              {images.length > 1 ? (
                <Button type="button" variant="ghost" onClick={() => setSelected(null)} disabled={saving}>
                  <BackIcon className="me-2 h-4 w-4" />
                  {t('cover.otherImage', 'Choose another image')}
                </Button>
              ) : (
                <span />
              )}
              <Button
                type="button"
                onClick={handleSave}
                disabled={saving || !crop || imageStatus !== 'ready'}
                className="transition-transform duration-150 ease-out active:scale-[0.97]"
              >
                {saving ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <Check className="me-2 h-4 w-4" />}
                {saving ? t('cover.savingShort', 'Saving…') : t('cover.save', 'Use as cover')}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
