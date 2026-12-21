import React from 'react';

/**
 * Subtle GPU-composited tinted vignette framing all four edges of the viewport.
 * Pure static CSS (zero JS per frame) layered above the spatial mosaic cards (z-0)
 * and below rulers (z-25), Spatial MiniMap (z-28), 4-Pod HUD / OmniComposer (z-30),
 * and LOD 3/4 overlays (z-40+). Center ~80% stays completely clear and crisp.
 */
export const ViewportEdgeVignette = React.memo(function ViewportEdgeVignette() {
  return (
    <div
      data-testid="viewport-edge-vignette"
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none select-none z-[15]"
      style={{
        background: [
          'linear-gradient(to bottom, rgba(9,10,15,0.68) 0%, rgba(16,19,30,0.22) 6.5%, rgba(9,10,15,0) 12%)',
          'linear-gradient(to top, rgba(9,10,15,0.72) 0%, rgba(16,19,30,0.24) 6.5%, rgba(9,10,15,0) 12.5%)',
          'linear-gradient(to right, rgba(9,10,15,0.62) 0%, rgba(18,22,36,0.18) 5.5%, rgba(9,10,15,0) 10.5%)',
          'linear-gradient(to left, rgba(9,10,15,0.62) 0%, rgba(18,22,36,0.18) 5.5%, rgba(9,10,15,0) 10.5%)',
          'radial-gradient(ellipse 84% 82% at 50% 50%, rgba(9,10,15,0) 74%, rgba(14,18,32,0.34) 93%, rgba(9,10,15,0.58) 100%)',
        ].join(', '),
      }}
    />
  );
});
