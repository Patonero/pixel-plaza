import { drawCedarPlanterBox } from '../canvasUtils';
import type { DecorDraw } from './types';

const BLOSSOMS = {
  sakura: ['#f9a8d4', '#fbcfe8', '#f472b6', '#fda4af', '#fbcfe8'],
  meadow: ['#fef08a', '#c084fc', '#7dd3fc', '#fb7185', '#fde047'],
} as const;

/** Raised cedar planter (54x28) with blossoms. */
export const cedarPlanter: DecorDraw<'cedar-planter'> = {
  kind: 'cedar-planter',
  label: 'Cedar planter',
  bounds: () => ({ x: -28, y: -16, width: 56, height: 34 }),
  draw(ctx, x, y, p) {
    drawCedarPlanterBox(ctx, x, y, BLOSSOMS[p.blossoms]);
  },
};
