import {
  LOFT_GRID_COLS,
  LOFT_GRID_ROWS,
  LOFT_TILE,
  getLoftFootprint,
  getLoftItemDef,
  type LoftItemId,
  type LoftLayoutItem,
} from '@shared/lofts';

/** Item held by the cursor; fromIndex is set when moving an existing item */
export interface LoftPlacing {
  itemId: LoftItemId;
  rot: number;
  fromIndex: number | null;
}

/** Top-left cell that centers the footprint on the point, clamped to the grid */
export function snapLoftCell(
  x: number,
  y: number,
  itemId: string,
  rot: number
): { gx: number; gy: number } {
  const def = getLoftItemDef(itemId);
  const { w, h } = def ? getLoftFootprint(def, rot) : { w: 1, h: 1 };
  const gx = Math.round(x / LOFT_TILE - w / 2);
  const gy = Math.round(y / LOFT_TILE - h / 2);
  return {
    gx: Math.max(0, Math.min(LOFT_GRID_COLS - w, gx)),
    gy: Math.max(0, Math.min(LOFT_GRID_ROWS - h, gy)),
  };
}

function covers(item: LoftLayoutItem, gx: number, gy: number): boolean {
  const def = getLoftItemDef(item.itemId);
  if (!def) return false;
  // Inline footprint (odd rot swaps w/h): hover hit-tests run per frame
  const w = item.rot % 2 ? def.h : def.w;
  const h = item.rot % 2 ? def.w : def.h;
  return gx >= item.gx && gx < item.gx + w && gy >= item.gy && gy < item.gy + h;
}

/** Topmost item on a cell: blocking furniture wins over rugs and strings; -1 when empty */
export function findLoftItemAt(layout: readonly LoftLayoutItem[], gx: number, gy: number): number {
  let fallback = -1;
  for (let i = layout.length - 1; i >= 0; i--) {
    const item = layout[i]!;
    if (!covers(item, gx, gy)) continue;
    if (getLoftItemDef(item.itemId)?.blocks) return i;
    if (fallback < 0) fallback = i;
  }
  return fallback;
}

/** Layout with the held item dropped at (gx, gy); a moved item leaves its old slot */
export function buildLoftCandidate(
  layout: readonly LoftLayoutItem[],
  placing: LoftPlacing,
  gx: number,
  gy: number
): LoftLayoutItem[] {
  const next = layout.filter((_, i) => i !== placing.fromIndex);
  next.push({ itemId: placing.itemId, gx, gy, rot: placing.rot });
  return next;
}
