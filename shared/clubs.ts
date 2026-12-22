import { z } from 'zod';
import {
  LOFT_GRID_COLS,
  LOFT_GRID_ROWS,
  LOFT_TILE,
  snapGridCell,
  validateGridLayout,
  type DecorGrid,
  type GridItemDef,
} from './lofts.js';
import { getRoomDefinition, type RoomDefinition } from './world.js';

export const CLUB_EMBLEMS = [
  { id: 'sun', label: 'Sunburst', primary: '#fbbf24', secondary: '#fef08a', bg: '#78350f' },
  { id: 'moon', label: 'Crescent', primary: '#a5b4fc', secondary: '#e0e7ff', bg: '#312e81' },
  { id: 'leaf', label: 'Sprout', primary: '#34d399', secondary: '#a7f3d0', bg: '#064e3b' },
  { id: 'paw', label: 'Cozy Paw', primary: '#fb7185', secondary: '#fecdd3', bg: '#881337' },
  { id: 'cup', label: 'Café Cup', primary: '#f59e0b', secondary: '#fde68a', bg: '#451a03' },
  { id: 'star', label: 'Starlight', primary: '#38bdf8', secondary: '#bae6fd', bg: '#0c4a6e' },
  { id: 'lantern', label: 'Lantern', primary: '#f97316', secondary: '#fed7aa', bg: '#7c2d12' },
  { id: 'music', label: 'Melody', primary: '#e879f9', secondary: '#f5d0fe', bg: '#581c87' },
  { id: 'fish', label: 'Silverfish', primary: '#2dd4bf', secondary: '#ccfbf1', bg: '#134e4a' },
  { id: 'book', label: 'Tome', primary: '#c084fc', secondary: '#ede9fe', bg: '#3b0764' },
  { id: 'sword', label: 'Blades', primary: '#22d3ee', secondary: '#cffafe', bg: '#164e63' },
  { id: 'crown', label: 'Crown', primary: '#facc15', secondary: '#fef9c3', bg: '#713f12' },
] as const;

export type ClubEmblemId = (typeof CLUB_EMBLEMS)[number]['id'];

export const CLUB_EMBLEM_IDS = CLUB_EMBLEMS.map((e) => e.id) as [
  ClubEmblemId,
  ...ClubEmblemId[],
];

export type ClubRole = 'host' | 'member';

export interface ClubBadge {
  clubId: string;
  tag: string;
  emblemId: ClubEmblemId;
}

export const CLUB_TAG_REGEX = /^[A-Z0-9]{2,4}$/;
export const CLUB_NAME_MIN = 2;
export const CLUB_NAME_MAX = 28;
export const CLUB_MAX_MEMBERS = 40;

export function getClubEmblemDef(id: ClubEmblemId) {
  return CLUB_EMBLEMS.find((e) => e.id === id) ?? CLUB_EMBLEMS[0];
}

export function normalizeClubTag(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

export type DecorSlotCategory = 'wall' | 'corner' | 'center' | 'table';

export interface ClubDecorSlotDef {
  id: string;
  label: string;
  x: number;
  y: number;
  category: DecorSlotCategory;
}

/** Legacy Pin-and-Swap slots: read only to migrate old decor_json onto the grid (#191) */
export const CLUB_DECOR_SLOTS: readonly ClubDecorSlotDef[] = [
  { id: 'wall-west', label: 'West Wall', x: 255, y: 112, category: 'wall' },
  { id: 'wall-east', label: 'East Wall', x: 945, y: 112, category: 'wall' },
  { id: 'corner-nw', label: 'NW Corner', x: 118, y: 162, category: 'corner' },
  { id: 'corner-ne', label: 'NE Corner', x: 1082, y: 162, category: 'corner' },
  { id: 'corner-sw', label: 'SW Corner', x: 118, y: 650, category: 'corner' },
  { id: 'corner-se', label: 'SE Corner', x: 1082, y: 650, category: 'corner' },
  { id: 'table-west', label: 'West Side Table', x: 290, y: 390, category: 'table' },
  { id: 'table-east', label: 'East Side Table', x: 910, y: 390, category: 'table' },
  { id: 'center-rug', label: 'Center Rug', x: 600, y: 425, category: 'center' },
  { id: 'hearth-mantel', label: 'Hearth Mantel', x: 600, y: 112, category: 'wall' },
] as const;

/**
 * Club grid catalog. Club items never collide (no lounge collision griefing);
 * `blocks` only marks upright pieces that may not overlap or crowd interactables.
 */
export const CLUB_DECOR_ITEMS = [
  { id: 'banner-crest', label: 'Club Banner', category: 'wall', w: 1, h: 1, blocks: false },
  { id: 'hearth-wreath', label: 'Hearth Wreath', category: 'wall', w: 1, h: 1, blocks: false },
  { id: 'neon-vibe', label: 'Cozy Neon', category: 'wall', w: 1, h: 1, blocks: false },
  { id: 'star-garland', label: 'Star Garland', category: 'wall', w: 1, h: 1, blocks: false },
  { id: 'potted-sakura', label: 'Potted Sakura', category: 'corner', w: 1, h: 1, blocks: true },
  { id: 'lantern-tree', label: 'Lantern Tree', category: 'corner', w: 1, h: 1, blocks: true },
  { id: 'cat-tower', label: 'Cat Tower', category: 'corner', w: 1, h: 1, blocks: true },
  { id: 'vinyl-rack', label: 'Vinyl Shelf', category: 'corner', w: 1, h: 1, blocks: true },
  { id: 'tea-service', label: 'Tea Service', category: 'table', w: 1, h: 1, blocks: false },
  { id: 'mini-bonsai', label: 'Bonsai', category: 'table', w: 1, h: 1, blocks: false },
  { id: 'trophy-pedestal', label: 'Trophy Stand', category: 'table', w: 1, h: 1, blocks: false },
  { id: 'snack-platter', label: 'Pastry Tray', category: 'table', w: 1, h: 1, blocks: false },
  { id: 'rug-sunbeam', label: 'Sunbeam Rug', category: 'center', w: 7, h: 4, blocks: false },
  { id: 'rug-starlit', label: 'Starlit Rug', category: 'center', w: 7, h: 4, blocks: false },
  { id: 'rug-meadow', label: 'Meadow Rug', category: 'center', w: 7, h: 4, blocks: false },
] as const satisfies readonly (GridItemDef & { id: string; label: string; category: DecorSlotCategory })[];

export type ClubDecorItemId = (typeof CLUB_DECOR_ITEMS)[number]['id'];

export const CLUB_DECOR_ITEM_IDS = CLUB_DECOR_ITEMS.map((i) => i.id) as [
  ClubDecorItemId,
  ...ClubDecorItemId[],
];

const CLUB_ITEMS_BY_ID = new Map<string, (typeof CLUB_DECOR_ITEMS)[number]>(
  CLUB_DECOR_ITEMS.map((i) => [i.id, i])
);

export function getClubDecorItemDef(id: string): (typeof CLUB_DECOR_ITEMS)[number] | undefined {
  return CLUB_ITEMS_BY_ID.get(id);
}

/** Starter slot decor for new clubs; converted to grid items like legacy rows */
export const DEFAULT_CLUB_DECOR: Record<string, ClubDecorItemId> = {
  'hearth-mantel': 'hearth-wreath',
  'corner-nw': 'potted-sakura',
  'corner-ne': 'lantern-tree',
  'table-west': 'tea-service',
  'center-rug': 'rug-sunbeam',
};

export function getClubDecorSlotDef(slotId: string): ClubDecorSlotDef | undefined {
  return CLUB_DECOR_SLOTS.find((s) => s.id === slotId);
}

export function isValidDecorForSlot(slotId: string, itemId: string): boolean {
  const slot = getClubDecorSlotDef(slotId);
  return Boolean(slot && getClubDecorItemDef(itemId)?.category === slot.category);
}

export const CLUB_GRID_MAX_ITEMS = 40;

export const ClubGridItemSchema = z
  .object({
    itemId: z.enum(CLUB_DECOR_ITEM_IDS),
    gx: z.number().int().min(0).max(LOFT_GRID_COLS - 1),
    gy: z.number().int().min(0).max(LOFT_GRID_ROWS - 1),
    rot: z.number().int().min(0).max(3),
  })
  .strict();
export const ClubGridLayoutSchema = z.array(ClubGridItemSchema).max(CLUB_GRID_MAX_ITEMS);
export type ClubGridItem = z.infer<typeof ClubGridItemSchema>;

let clubGridCache: { def: RoomDefinition; grid: DecorGrid } | null = null;

/**
 * Lounge grid rules, derived from the live lounge map: portals and interactable
 * centers take no items; fixed obstacles, interactable reach and the spawn take no solid items.
 */
export function getClubGrid(): DecorGrid {
  const def = getRoomDefinition('club-lounge');
  if (clubGridCache?.def === def) return clubGridCache.grid;
  const cols = LOFT_GRID_COLS;
  const rows = LOFT_GRID_ROWS;
  const blocked = new Uint8Array(cols * rows);
  const keepClear = new Uint8Array(cols * rows);
  const T = LOFT_TILE;
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const idx = gy * cols + gx;
      const x0 = gx * T;
      const y0 = gy * T;
      const cx = x0 + T / 2;
      const cy = y0 + T / 2;
      for (const p of def.portals) {
        const px = p.x - p.width / 2;
        const py = p.y - p.height / 2;
        if (x0 < px + p.width && x0 + T > px && y0 < py + p.height && y0 + T > py) blocked[idx] = 1;
      }
      for (const o of def.obstacles) {
        const hit =
          o.kind === 'rect'
            ? x0 < o.x + o.width && x0 + T > o.x && y0 < o.y + o.height && y0 + T > o.y
            : Math.hypot(Math.max(x0, Math.min(o.x, x0 + T)) - o.x, Math.max(y0, Math.min(o.y, y0 + T)) - o.y) < o.radius;
        if (hit) keepClear[idx] = 1;
      }
      for (const p of def.props) {
        // Legacy slot props may linger in live map overrides; the grid replaces them
        if (p.kind !== 'club_decor_slot' && Math.hypot(cx - p.x, cy - p.y) <= p.radius) keepClear[idx] = 1;
      }
    }
  }
  // No item, flat or not, may hide an interactable
  for (const p of def.props) {
    if (p.kind !== 'club_decor_slot') blocked[Math.floor(p.y / T) * cols + Math.floor(p.x / T)] = 1;
  }
  const spawn = def.defaultSpawn;
  keepClear[Math.floor(spawn.y / T) * cols + Math.floor(spawn.x / T)] = 1;
  const grid: DecorGrid = {
    cols,
    rows,
    maxItems: CLUB_GRID_MAX_ITEMS,
    getDef: getClubDecorItemDef,
    blocked,
    keepClear,
    keepClearError: 'Spot blocked',
  };
  clubGridCache = { def, grid };
  return grid;
}

/** Shape check only: stored layouts stay readable even if the lounge map changes later */
export function parseClubGridLayout(value: unknown): ClubGridItem[] | null {
  const parsed = ClubGridLayoutSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Legacy slot decor -> grid items at the slot position, or the nearest valid cell.
 * Never drops an item while any valid cell remains.
 */
export function convertSlotDecorToGrid(decor: Record<string, string>, grid = getClubGrid()): ClubGridItem[] {
  const layout: ClubGridItem[] = [];
  for (const slot of CLUB_DECOR_SLOTS) {
    const itemId = decor[slot.id];
    if (!itemId || !isValidDecorForSlot(slot.id, itemId)) continue;
    const def = getClubDecorItemDef(itemId)!;
    const target = snapGridCell(slot.x, slot.y, def, 0, grid);
    let best: ClubGridItem | null = null;
    let bestDist = Infinity;
    for (let gy = 0; gy < grid.rows; gy++) {
      for (let gx = 0; gx < grid.cols; gx++) {
        const dist = (gx - target.gx) ** 2 + (gy - target.gy) ** 2;
        if (dist >= bestDist) continue;
        const item: ClubGridItem = { itemId: def.id, gx, gy, rot: 0 };
        if (validateGridLayout([...layout, item], grid).ok) {
          best = item;
          bestDist = dist;
        }
      }
    }
    if (best) layout.push(best);
  }
  return layout;
}

export type HearthVibeTierId = 'spark' | 'warm' | 'glowing' | 'radiant';

export interface HearthVibeTier {
  id: HearthVibeTierId;
  label: string;
  minPoints: number;
  nextThreshold: number | null;
  color: string;
}

export const HEARTH_VIBE_TIERS: readonly HearthVibeTier[] = [
  { id: 'spark', label: 'Spark', minPoints: 0, nextThreshold: 25, color: '#fbbf24' },
  { id: 'warm', label: 'Warm', minPoints: 25, nextThreshold: 75, color: '#fb923c' },
  { id: 'glowing', label: 'Glowing', minPoints: 75, nextThreshold: 150, color: '#f472b6' },
  { id: 'radiant', label: 'Radiant', minPoints: 150, nextThreshold: null, color: '#a78bfa' },
] as const;

export function getHearthVibeTier(points: number): HearthVibeTier {
  let active = HEARTH_VIBE_TIERS[0]!;
  for (const tier of HEARTH_VIBE_TIERS) {
    if (points >= tier.minPoints) active = tier;
  }
  return active;
}

/** ISO-week key (UTC Monday YYYY-MM-DD) for passive Weekly Hearth Vibe resets. */
export function getCurrentVibeWeekKey(date: Date = new Date()): string {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = utc.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  utc.setUTCDate(utc.getUTCDate() + diffToMonday);
  return utc.toISOString().slice(0, 10);
}

export interface ClubSummary {
  id: string;
  name: string;
  tag: string;
  emblemId: ClubEmblemId;
  memberCount: number;
  isPublicRoom: boolean;
  membersCanDecorate: boolean;
  onlineInLounge: number;
  vibePoints: number;
}

export interface ClubMemberEntry {
  userId: string;
  username: string;
  avatarId: string;
  role: ClubRole;
  joinedAt: number;
  online: boolean;
}

export interface ClubDetail {
  id: string;
  name: string;
  tag: string;
  emblemId: ClubEmblemId;
  hostUserId: string;
  isPublicRoom: boolean;
  membersCanDecorate: boolean;
  layout: ClubGridItem[];
  vibePoints: number;
  vibeWeekKey: string;
  members: ClubMemberEntry[];
  createdAt: number;
}

export interface ClubLoungeState {
  clubId: string;
  name: string;
  tag: string;
  emblemId: ClubEmblemId;
  isPublicRoom: boolean;
  membersCanDecorate: boolean;
  canDecorate: boolean;
  isHost: boolean;
  layout: ClubGridItem[];
  vibePoints: number;
  vibeTier: HearthVibeTier;
}
