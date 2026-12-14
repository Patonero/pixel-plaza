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

/**
 * 10 safe Pin-and-Swap decor slots arranged around the perimeter walls, corners,
 * hearth tables, and center rug of the Club Lounge — zero collision overlap with
 * walkable paths so collision griefing is impossible.
 */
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

export const CLUB_DECOR_SLOT_IDS = CLUB_DECOR_SLOTS.map((s) => s.id) as [string, ...string[]];

export const CLUB_DECOR_ITEMS = [
  { id: 'none', label: 'Empty', emoji: '✕', categories: ['wall', 'corner', 'center', 'table'] as readonly DecorSlotCategory[] },
  { id: 'banner-crest', label: 'Club Banner', emoji: '🚩', categories: ['wall'] as readonly DecorSlotCategory[] },
  { id: 'hearth-wreath', label: 'Hearth Wreath', emoji: '🌿', categories: ['wall'] as readonly DecorSlotCategory[] },
  { id: 'neon-vibe', label: 'Cozy Neon', emoji: '✨', categories: ['wall'] as readonly DecorSlotCategory[] },
  { id: 'star-garland', label: 'Star Garland', emoji: '🌟', categories: ['wall'] as readonly DecorSlotCategory[] },
  { id: 'potted-sakura', label: 'Potted Sakura', emoji: '🌸', categories: ['corner'] as readonly DecorSlotCategory[] },
  { id: 'lantern-tree', label: 'Lantern Tree', emoji: '🏮', categories: ['corner'] as readonly DecorSlotCategory[] },
  { id: 'cat-tower', label: 'Cat Tower', emoji: '🐾', categories: ['corner'] as readonly DecorSlotCategory[] },
  { id: 'vinyl-rack', label: 'Vinyl Shelf', emoji: '💿', categories: ['corner'] as readonly DecorSlotCategory[] },
  { id: 'tea-service', label: 'Tea Service', emoji: '🍵', categories: ['table'] as readonly DecorSlotCategory[] },
  { id: 'mini-bonsai', label: 'Bonsai', emoji: '🪴', categories: ['table'] as readonly DecorSlotCategory[] },
  { id: 'trophy-pedestal', label: 'Trophy Stand', emoji: '🏆', categories: ['table'] as readonly DecorSlotCategory[] },
  { id: 'snack-platter', label: 'Pastry Tray', emoji: '🥐', categories: ['table'] as readonly DecorSlotCategory[] },
  { id: 'rug-sunbeam', label: 'Sunbeam Rug', emoji: '🟠', categories: ['center'] as readonly DecorSlotCategory[] },
  { id: 'rug-starlit', label: 'Starlit Rug', emoji: '🟣', categories: ['center'] as readonly DecorSlotCategory[] },
  { id: 'rug-meadow', label: 'Meadow Rug', emoji: '🟢', categories: ['center'] as readonly DecorSlotCategory[] },
] as const;

export type ClubDecorItemId = (typeof CLUB_DECOR_ITEMS)[number]['id'];

export const CLUB_DECOR_ITEM_IDS = CLUB_DECOR_ITEMS.map((i) => i.id) as [
  ClubDecorItemId,
  ...ClubDecorItemId[],
];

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

export function getClubDecorItemsForSlot(slotId: string) {
  const slot = getClubDecorSlotDef(slotId);
  if (!slot) return [];
  return CLUB_DECOR_ITEMS.filter((item) => item.categories.includes(slot.category));
}

export function isValidDecorForSlot(slotId: string, itemId: ClubDecorItemId): boolean {
  const slot = getClubDecorSlotDef(slotId);
  if (!slot) return false;
  const item = CLUB_DECOR_ITEMS.find((i) => i.id === itemId);
  if (!item) return false;
  return item.categories.includes(slot.category);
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
  decor: Record<string, ClubDecorItemId>;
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
  decor: Record<string, ClubDecorItemId>;
  vibePoints: number;
  vibeTier: HearthVibeTier;
}
