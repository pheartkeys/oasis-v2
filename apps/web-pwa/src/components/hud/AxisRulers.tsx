import React from 'react';
import { XAxisRuler } from './XAxisRuler';
import { YAxisRuler } from './YAxisRuler';

/**
 * Sticky Left-Edge Y-Axis and Bottom-Edge X-Axis Rulers matching V1 styling
 * and wired to the unified V1 + V2 axis registry and per-trip CommandBus.
 */
export const AxisRulers = React.memo(function AxisRulers() {
  return (
    <>
      <YAxisRuler />
      <XAxisRuler />
    </>
  );
});
