import { z } from 'zod';
import type { InteractiveProp, Obstacle, RoomDefinition } from './world.js';

export const LOFT_TILE = 48;
export const LOFT_GRID_COLS = 25;
export const LOFT_GRID_ROWS = 16;
export const LOFT_MAX_ITEMS = 40;
/** Door sits in the bottom edge ring; the tile above it must stay clear */
// Left wall, mid-height: the bottom-centre HUD (chat bar) would hide a front door
export const LOFT_DOOR_TILE = { gx: 0, gy: 7 } as const;
export const LOFT_SHARE_PREFIX = 'PPL1.';
export const LOFT_SHARE_MAX_LENGTH = 4096;
export const LOFT_ROOM_PREFIX = 'home:';

export const LOFT_DOORS = ['open', 'unlisted', 'locked'] as const;
export type LoftDoor = (typeof LOFT_DOORS)[number];

export type LoftTab = 'seating' | 'decor' | 'vibes';
type Facing = 'up' | 'down' | 'left' | 'right';

export interface LoftItemDef {
  id: string;
  name: string;
  tab: LoftTab;
  /** Footprint in tiles at rot 0 */
  w: number;
  h: number;
  blocks: boolean;
  /** Seat at the footprint center, facing at rot 0 */
  seat?: Facing;
  /** Extra seats: offsets from the center across the facing axis */
  seatOffsets?: readonly number[];
  color: string;
  accent: string;
}

export const LOFT_ITEMS = [
  { id: 'sofa', name: 'Sofa', tab: 'seating', w: 2, h: 1, blocks: true, seat: 'down', color: '#b45309', accent: '#fcd34d' },
  { id: 'armchair', name: 'Armchair', tab: 'seating', w: 1, h: 1, blocks: true, seat: 'down', color: '#9f1239', accent: '#fda4af' },
  { id: 'stool', name: 'Stool', tab: 'seating', w: 1, h: 1, blocks: false, seat: 'down', color: '#78350f', accent: '#d6a76c' },
  { id: 'bench', name: 'Bench', tab: 'seating', w: 2, h: 1, blocks: true, seat: 'down', seatOffsets: [-24, 24], color: '#713f12', accent: '#ca8a04' },
  { id: 'bookshelf', name: 'Bookshelf', tab: 'decor', w: 2, h: 1, blocks: true, color: '#5b3a1e', accent: '#60a5fa' },
  { id: 'plant', name: 'Plant', tab: 'decor', w: 1, h: 1, blocks: true, color: '#15803d', accent: '#a16207' },
  { id: 'table', name: 'Table', tab: 'decor', w: 2, h: 2, blocks: true, color: '#92400e', accent: '#fde68a' },
  { id: 'lamp', name: 'Lamp', tab: 'decor', w: 1, h: 1, blocks: true, color: '#fef3c7', accent: '#f59e0b' },
  { id: 'rug', name: 'Rug', tab: 'decor', w: 3, h: 2, blocks: false, color: '#7c3aed', accent: '#f0abfc' },
  { id: 'bed', name: 'Bed', tab: 'decor', w: 2, h: 3, blocks: true, color: '#e0e7ff', accent: '#6366f1' },
  { id: 'lantern-string', name: 'Lantern String', tab: 'vibes', w: 3, h: 1, blocks: false, color: '#fbbf24', accent: '#fb7185' },
  { id: 'fireplace', name: 'Fireplace', tab: 'vibes', w: 2, h: 1, blocks: true, color: '#57534e', accent: '#f97316' },
  { id: 'aquarium', name: 'Aquarium', tab: 'vibes', w: 2, h: 1, blocks: true, color: '#0e7490', accent: '#67e8f9' },
  { id: 'record-player', name: 'Record Player', tab: 'vibes', w: 1, h: 1, blocks: true, color: '#292524', accent: '#e879f9' },
] as const satisfies readonly LoftItemDef[];

export type LoftItemId = (typeof LOFT_ITEMS)[number]['id'];
export const LOFT_ITEM_IDS = LOFT_ITEMS.map((i) => i.id) as [LoftItemId, ...LoftItemId[]];
const ITEMS_BY_ID = new Map<string, LoftItemDef>(LOFT_ITEMS.map((i) => [i.id, i]));

export function getLoftItemDef(id: string): LoftItemDef | undefined {
  return ITEMS_BY_ID.get(id);
}

export const LoftLayoutItemSchema = z
  .object({
    itemId: z.enum(LOFT_ITEM_IDS),
    gx: z.number().int().min(0).max(LOFT_GRID_COLS - 1),
    gy: z.number().int().min(0).max(LOFT_GRID_ROWS - 1),
    rot: z.number().int().min(0).max(3),
  })
  .strict();
export const LoftLayoutSchema = z.array(LoftLayoutItemSchema).max(LOFT_MAX_ITEMS);
export type LoftLayoutItem = z.infer<typeof LoftLayoutItemSchema>;

export interface LoftState {
  ownerId: string;
  ownerName: string;
  door: LoftDoor;
  layout: LoftLayoutItem[];
  canEdit: boolean;
}

export interface OpenLoftEntry {
  ownerId: string;
  ownerName: string;
  online: number;
  items: number;
}

export function loftRoomId(ownerId: string): string {
  return `${LOFT_ROOM_PREFIX}${ownerId}`;
}

export function loftOwnerFromRoomId(roomId: string): string | null {
  return roomId.startsWith(LOFT_ROOM_PREFIX) ? roomId.slice(LOFT_ROOM_PREFIX.length) : null;
}

/** Footprint in tiles after rotation (odd rot swaps w/h) */
export function getLoftFootprint(def: GridItemDef, rot: number): { w: number; h: number } {
  return rot % 2 === 1 ? { w: def.h, h: def.w } : { w: def.w, h: def.h };
}

const FACING_CW: readonly Facing[] = ['down', 'left', 'up', 'right'];

/** Footprint + overlap rule: the grid rules need only these fields of an item */
export interface GridItemDef {
  w: number;
  h: number;
  /** Solid items may not overlap each other or keep-clear cells */
  blocks: boolean;
}

export interface GridLayoutItem {
  itemId: string;
  gx: number;
  gy: number;
  rot: number;
}

/** Placement rules for one tile grid (Personal Lofts, Club Lounges) */
export interface DecorGrid {
  cols: number;
  rows: number;
  maxItems: number;
  getDef(id: string): GridItemDef | undefined;
  /** 1 = no item may cover the cell */
  blocked: Uint8Array;
  /** 1 = no solid item may cover the cell */
  keepClear: Uint8Array;
  keepClearError: string;
}

const loftBlocked = new Uint8Array(LOFT_GRID_COLS * LOFT_GRID_ROWS);
for (let gy = 0; gy < LOFT_GRID_ROWS; gy++) {
  for (let gx = 0; gx < LOFT_GRID_COLS; gx++) {
    // Edge ring (walls + door) stays clear
    if (gx === 0 || gy === 0 || gx === LOFT_GRID_COLS - 1 || gy === LOFT_GRID_ROWS - 1) {
      loftBlocked[gy * LOFT_GRID_COLS + gx] = 1;
    }
  }
}
const loftKeepClear = new Uint8Array(LOFT_GRID_COLS * LOFT_GRID_ROWS);
loftKeepClear[LOFT_DOOR_TILE.gy * LOFT_GRID_COLS + LOFT_DOOR_TILE.gx + 1] = 1;

export const LOFT_GRID: DecorGrid = {
  cols: LOFT_GRID_COLS,
  rows: LOFT_GRID_ROWS,
  maxItems: LOFT_MAX_ITEMS,
  getDef: getLoftItemDef,
  blocked: loftBlocked,
  keepClear: loftKeepClear,
  keepClearError: 'Door blocked',
};

/**
 * `stored`: the saved layout. An unchanged item from it skips the blocked and
 * keep-clear checks: it was valid when placed, and a later map edit must not
 * stop the owner from saving (removing or moving it).
 */
export function validateGridLayout(
  layout: readonly GridLayoutItem[],
  grid: DecorGrid,
  stored: readonly GridLayoutItem[] = []
): { ok: true } | { ok: false; error: string } {
  if (layout.length > grid.maxItems) return { ok: false, error: 'Too many items' };
  const occupied = new Uint8Array(grid.cols * grid.rows);
  const unchanged = new Map<string, number>();
  for (const s of stored) {
    const key = `${s.itemId},${s.gx},${s.gy},${s.rot}`;
    unchanged.set(key, (unchanged.get(key) ?? 0) + 1);
  }
  for (const item of layout) {
    const key = `${item.itemId},${item.gx},${item.gy},${item.rot}`;
    const left = unchanged.get(key) ?? 0;
    if (left > 0) unchanged.set(key, left - 1);
    const exempt = left > 0;
    const def = grid.getDef(item.itemId);
    if (!def) return { ok: false, error: 'Unknown item' };
    if (!Number.isInteger(item.rot) || item.rot < 0 || item.rot > 3) {
      return { ok: false, error: 'Bad rotation' };
    }
    const { w, h } = getLoftFootprint(def, item.rot);
    if (
      !Number.isInteger(item.gx) ||
      !Number.isInteger(item.gy) ||
      item.gx < 0 ||
      item.gy < 0 ||
      item.gx + w > grid.cols ||
      item.gy + h > grid.rows
    ) {
      return { ok: false, error: 'Out of bounds' };
    }
    for (let y = item.gy; y < item.gy + h; y++) {
      for (let x = item.gx; x < item.gx + w; x++) {
        const idx = y * grid.cols + x;
        if (grid.blocked[idx] && !exempt) return { ok: false, error: 'Spot blocked' };
        if (!def.blocks) continue;
        if (grid.keepClear[idx] && !exempt) return { ok: false, error: grid.keepClearError };
        if (occupied[idx]) return { ok: false, error: 'Items overlap' };
        occupied[idx] = 1;
      }
    }
  }
  return { ok: true };
}

export function validateLoftLayout(
  layout: readonly LoftLayoutItem[]
): { ok: true } | { ok: false; error: string } {
  return validateGridLayout(layout, LOFT_GRID);
}

/** Top-left cell that centers the footprint on the point, clamped to the grid */
export function snapGridCell(
  x: number,
  y: number,
  def: GridItemDef | undefined,
  rot: number,
  grid: DecorGrid
): { gx: number; gy: number } {
  const { w, h } = def ? getLoftFootprint(def, rot) : { w: 1, h: 1 };
  const gx = Math.round(x / LOFT_TILE - w / 2);
  const gy = Math.round(y / LOFT_TILE - h / 2);
  return {
    gx: Math.max(0, Math.min(grid.cols - w, gx)),
    gy: Math.max(0, Math.min(grid.rows - h, gy)),
  };
}

/** Shape + rules check for untrusted input (DB rows, share codes). Never throws. */
export function parseLoftLayout(value: unknown): LoftLayoutItem[] | null {
  const parsed = LoftLayoutSchema.safeParse(value);
  if (!parsed.success) return null;
  return validateLoftLayout(parsed.data).ok ? parsed.data : null;
}

export const HOME_LOFT_ROOM_DEFINITION: RoomDefinition = {
  id: 'home-loft',
  name: 'Loft',
  tagline: 'A cozy personal loft',
  backdropColor: '#3b2a22',
  accentColor: '#fbbf24',
  mapPos: { col: 1, row: 1 },
  instancedOnly: true,
  // Door approach tile; world clamp (WORLD_PADDING) acts as the walls
  defaultSpawn: { x: (LOFT_DOOR_TILE.gx + 2) * LOFT_TILE, y: LOFT_DOOR_TILE.gy * LOFT_TILE + LOFT_TILE / 2 },
  zones: [],
  obstacles: [],
  portals: [
    {
      id: 'loft-exit-plaza',
      label: 'Return to Sunbeam Plaza',
      targetRoomId: 'sunbeam-plaza',
      x: LOFT_DOOR_TILE.gx * LOFT_TILE + LOFT_TILE / 2,
      y: LOFT_DOOR_TILE.gy * LOFT_TILE + LOFT_TILE / 2,
      width: LOFT_TILE,
      height: LOFT_TILE * 2,
      spawnX: 600,
      spawnY: 545,
      accent: '#fbbf24',
      edge: 'left',
    },
  ],
  props: [],
};

/** Layout must already be validated */
export function compileLoftRoom(layout: readonly LoftLayoutItem[]): RoomDefinition {
  const obstacles: Obstacle[] = [];
  const props: InteractiveProp[] = [];
  layout.forEach((item, i) => {
    const def = getLoftItemDef(item.itemId);
    if (!def) return;
    const { w, h } = getLoftFootprint(def, item.rot);
    const x = item.gx * LOFT_TILE;
    const y = item.gy * LOFT_TILE;
    const width = w * LOFT_TILE;
    const height = h * LOFT_TILE;
    if (def.blocks) obstacles.push({ kind: 'rect', id: `loft-item-${i}`, x, y, width, height });
    if (def.seat) {
      const cx = x + width / 2;
      const cy = y + height / 2;
      props.push({
        id: `loft-seat-${i}`,
        kind: 'seat',
        label: def.name,
        x: cx,
        y: cy,
        radius: Math.max(width, height) / 2 + 28,
        seatX: cx,
        seatY: cy,
        seatFacing: FACING_CW[(FACING_CW.indexOf(def.seat) + item.rot) % 4],
        ...(def.seatOffsets ? { seatOffsets: def.seatOffsets } : {}),
      });
    }
  });
  return { ...HOME_LOFT_ROOM_DEFINITION, obstacles, props };
}

export function encodeLoftShareCode(layout: readonly LoftLayoutItem[]): string {
  const bytes = new TextEncoder().encode(JSON.stringify(layout));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${LOFT_SHARE_PREFIX}${b64}`;
}

/** Returns a valid layout or null; never throws */
export function decodeLoftShareCode(code: unknown): LoftLayoutItem[] | null {
  if (typeof code !== 'string') return null;
  const trimmed = code.trim();
  if (trimmed.length > LOFT_SHARE_MAX_LENGTH || !trimmed.startsWith(LOFT_SHARE_PREFIX)) {
    return null;
  }
  const body = trimmed.slice(LOFT_SHARE_PREFIX.length);
  if (!/^[A-Za-z0-9_-]+$/.test(body)) return null;
  try {
    const bin = atob(body.replace(/-/g, '+').replace(/_/g, '/'));
    const json = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    return parseLoftLayout(JSON.parse(json));
  } catch {
    return null;
  }
}
