import { describe, expect, it } from 'vitest';
import { LOFT_GRID_COLS, LOFT_GRID_ROWS, LOFT_TILE, validateLoftLayout, type LoftLayoutItem } from '../shared/lofts.js';
import { buildLoftCandidate, findLoftItemAt, snapLoftCell } from '../client/world/loftEdit.js';

describe('loft edit helpers', () => {
  it('centers the footprint on the cursor and clamps to the grid', () => {
    // 2x1 sofa centered on the corner between tiles 5/6 → starts at 5
    expect(snapLoftCell(6 * LOFT_TILE, 4.5 * LOFT_TILE, 'sofa', 0)).toEqual({ gx: 5, gy: 4 });
    // Rotated sofa is 1x2
    expect(snapLoftCell(6.5 * LOFT_TILE, 5 * LOFT_TILE, 'sofa', 1)).toEqual({ gx: 6, gy: 4 });
    expect(snapLoftCell(-500, 99999, 'bed', 0)).toEqual({ gx: 0, gy: LOFT_GRID_ROWS - 3 });
    expect(snapLoftCell(99999, -10, 'rug', 1)).toEqual({ gx: LOFT_GRID_COLS - 2, gy: 0 });
  });

  it('finds the topmost item, preferring blocking furniture over rugs', () => {
    const layout: LoftLayoutItem[] = [
      { itemId: 'table', gx: 4, gy: 4, rot: 0 },
      { itemId: 'rug', gx: 3, gy: 4, rot: 0 },
    ];
    expect(findLoftItemAt(layout, 4, 5)).toBe(0);
    expect(findLoftItemAt(layout, 3, 4)).toBe(1);
    expect(findLoftItemAt(layout, 10, 10)).toBe(-1);
  });

  it('moves an item out of its old slot and validates the result', () => {
    const layout: LoftLayoutItem[] = [
      { itemId: 'sofa', gx: 2, gy: 2, rot: 0 },
      { itemId: 'plant', gx: 6, gy: 2, rot: 0 },
    ];
    const moved = buildLoftCandidate(layout, { itemId: 'sofa', rot: 1, fromIndex: 0 }, 3, 2);
    expect(moved).toEqual([
      { itemId: 'plant', gx: 6, gy: 2, rot: 0 },
      { itemId: 'sofa', gx: 3, gy: 2, rot: 1 },
    ]);
    expect(validateLoftLayout(moved).ok).toBe(true);
    const clash = buildLoftCandidate(layout, { itemId: 'stool', rot: 0, fromIndex: null }, 6, 2);
    expect(clash).toHaveLength(3);
    // Stools do not block, so they may share a tile with a plant
    expect(validateLoftLayout(clash).ok).toBe(true);
    const overlap = buildLoftCandidate(layout, { itemId: 'lamp', rot: 0, fromIndex: null }, 6, 2);
    expect(validateLoftLayout(overlap).ok).toBe(false);
  });
});
