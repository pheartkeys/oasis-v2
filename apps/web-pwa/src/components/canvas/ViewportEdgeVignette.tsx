import React from 'react';

/**
 * Soft fade into the page colour at the corners, so cards ease out under the controls.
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
        background: 'radial-gradient(ellipse 90% 88% at 50% 50%, rgba(228,234,240,0) 78%, rgba(228,234,240,0.55) 100%)',
      }}
    />
  );
});
