import {
  LOFT_GRID,
  snapGridCell,
  type DecorGrid,
  type GridLayoutItem,
  type LoftItemId,
} from '@shared/lofts';

/** Item held by the cursor; fromIndex is set when moving an existing item */
export interface LoftPlacing {
  itemId: LoftItemId | (string & {});
  rot: number;
  fromIndex: number | null;
}

/** Top-left cell that centers the footprint on the point, clamped to the grid */
export function snapLoftCell(
  x: number,
  y: number,
  itemId: string,
  rot: number,
  grid: DecorGrid = LOFT_GRID
): { gx: number; gy: number } {
  return snapGridCell(x, y, grid.getDef(itemId), rot, grid);
}

function covers(item: GridLayoutItem, gx: number, gy: number, grid: DecorGrid): boolean {
  const def = grid.getDef(item.itemId);
  if (!def) return false;
  // Inline footprint (odd rot swaps w/h): hover hit-tests run per frame
  const w = item.rot % 2 ? def.h : def.w;
  const h = item.rot % 2 ? def.w : def.h;
  return gx >= item.gx && gx < item.gx + w && gy >= item.gy && gy < item.gy + h;
}

/** Topmost item on a cell: solid items win over rugs and strings; -1 when empty */
export function findLoftItemAt(
  layout: readonly GridLayoutItem[],
  gx: number,
  gy: number,
  grid: DecorGrid = LOFT_GRID
): number {
  let fallback = -1;
  for (let i = layout.length - 1; i >= 0; i--) {
    const item = layout[i]!;
    if (!covers(item, gx, gy, grid)) continue;
    if (grid.getDef(item.itemId)?.blocks) return i;
    if (fallback < 0) fallback = i;
  }
  return fallback;
}

/** Layout with the held item dropped at (gx, gy); a moved item leaves its old slot */
export function buildLoftCandidate<T extends GridLayoutItem>(
  layout: readonly T[],
  placing: LoftPlacing,
  gx: number,
  gy: number
): T[] {
  const next = layout.filter((_, i) => i !== placing.fromIndex);
  next.push({ itemId: placing.itemId, gx, gy, rot: placing.rot } as T);
  return next;
}
