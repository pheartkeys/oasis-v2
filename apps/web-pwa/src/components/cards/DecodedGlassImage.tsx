import React, { useEffect, useRef, useState } from 'react';

interface DecodedGlassImageProps {
  src: string;
  alt: string;
  fallbackGradient: string;
  /** On-screen width, used to fetch a photo no larger than needed. */
  widthPx: number;
  /** Asked for before every other photo. */
  first?: boolean;
  className?: string;
}

const PHOTO_WIDTHS = [240, 400, 640, 900, 1600];

function pickPhotoWidth(widthPx: number): number {
  const needed = widthPx * Math.min(2, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
  return PHOTO_WIDTHS.find((w) => w >= needed) ?? 1600;
}

/**
 * Off-thread `img.decode()` photo. The previous photo stays up until the next one is ready, a sharper
 * size is only fetched when a card grows, and a failed load falls back to the item's own colours.
 */
export const DecodedGlassImage = React.memo(function DecodedGlassImage({
  src,
  alt,
  fallbackGradient,
  widthPx,
  first = false,
  className = '',
}: DecodedGlassImageProps) {
  const [shown, setShown] = useState<string | null>(null);
  const [failed, setFailed] = useState(!src);
  const bestRef = useRef<{ src: string; width: number }>({ src, width: 0 });

  const wanted = pickPhotoWidth(widthPx);
  if (bestRef.current.src !== src) bestRef.current = { src, width: wanted };
  else bestRef.current.width = Math.max(bestRef.current.width, wanted);
  const urlAt = (width: number) => src.replace(/([?&]w=)900\b/, `$1${width}`);
  const url = urlAt(bestRef.current.width);
  // A full-screen photo takes a moment, so the size the grid already loaded stands in for it.
  const preview = bestRef.current.width > 640 ? urlAt(400) : '';

  useEffect(() => {
    if (!url || typeof Image === 'undefined') {
      setFailed(true);
      return;
    }
    let cancelled = false;
    setFailed(false);
    const img = new Image();
    img.decoding = 'async';
    if (first) img.fetchPriority = 'high';
    img.src = url;
    img.decode().then(
      () => { if (!cancelled) setShown(url); },
      () => { if (!cancelled) setFailed(true); },
    );
    return () => {
      cancelled = true;
    };
  }, [url, first]);

  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      style={{ background: fallbackGradient }}
    >
      {shown ? (
        <img src={shown} alt={alt} draggable={false} className="h-full w-full object-cover" />
      ) : (
        !failed && (preview
          ? <img src={preview} alt="" fetchPriority={first ? 'high' : undefined} draggable={false} className="h-full w-full object-cover" />
          : <div className="absolute inset-0 oasis-shimmer opacity-70" />)
      )}
    </div>
  );
});
