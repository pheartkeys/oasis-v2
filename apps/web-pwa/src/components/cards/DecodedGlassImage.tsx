import React, { useEffect, useState } from 'react';

interface DecodedGlassImageProps {
  src: string;
  alt: string;
  fallbackGradient: string;
  className?: string;
}

/**
 * Off-thread `img.decode()` image loader with dark-glass shimmer and zero-error fallback
 * onto each item's obsidian gradient so panning/zooming never causes frame drops or console noise.
 */
export const DecodedGlassImage = React.memo(function DecodedGlassImage({
  src,
  alt,
  fallbackGradient,
  className = '',
}: DecodedGlassImageProps) {
  const [decodedSrc, setDecodedSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    if (typeof Image === 'undefined' || !src) {
      setLoading(false);
      return;
    }

    const img = new Image();
    img.decoding = 'async';
    img.src = src;

    const finish = (ok: boolean) => {
      if (cancelled) return;
      setLoading(false);
      if (ok) setDecodedSrc(src);
    };

    if (typeof img.decode === 'function') {
      img
        .decode()
        .then(() => finish(true))
        .catch(() => finish(false));
    } else {
      img.onload = () => finish(true);
      img.onerror = () => finish(false);
    }

    return () => {
      cancelled = true;
    };
  }, [src]);

  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      style={{ background: fallbackGradient }}
    >
      {loading && <div className="absolute inset-0 oasis-shimmer opacity-70" />}
      {decodedSrc && (
        <img
          src={decodedSrc}
          alt={alt}
          draggable={false}
          className="h-full w-full object-cover transition-opacity duration-300 opacity-90"
        />
      )}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(9,10,15,0.62) 0%, rgba(9,10,15,0.22) 38%, rgba(9,10,15,0.92) 100%)',
        }}
      />
    </div>
  );
});
