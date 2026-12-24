import { COMBAT_TUNING } from './combatTuning.js';
import type { RoomId } from './world.js';

export const STARTING_SUNBEAMS = 35;
export const FOUNTAIN_WISH_COST = 25;
export const FOUNTAIN_CELEBRATION_MS = 60_000;
export const TREAT_GIFT_COST = 10;
export const MAX_POCKET_SLOTS = 24;
export const STALL_MAX_LISTINGS = 6;
export const STALL_FEE_RATE = 0.05;
export const STALL_MIN_PRICE = 1;
export const STALL_MAX_PRICE = 9999;
export const TRADE_MAX_ITEMS = 6;
export const TRADE_MAX_SUNBEAMS = 9999;
export const TRADE_RANGE = 220;

export type ItemCategory = 'consumable' | 'toy' | 'keepsake' | 'gear';
export type HeldVisualId = 'cocoa' | 'pastry' | 'lantern' | 'sparkler' | 'flower' | 'book' | 'shell';
export type TreatKind = 'cocoa' | 'blossom';

/** Extra vision / light radius (px) from carried light items (#318). */
export function getHeldLightBonusPx(heldVisual?: HeldVisualId | null): number {
  if (heldVisual === 'lantern') return 65;
  if (heldVisual === 'sparkler') return 40;
  return 0;
}

export interface ItemDef {
  id: string;
  name: string;
  emoji: string;
  category: ItemCategory;
  description: string;
  tradable: boolean;
  bindOnPickup?: boolean;
  uniqueOwned?: boolean;
  shopPrice?: number;
  heldVisual?: HeldVisualId;
  useEmote?: 'wave' | 'heart' | 'laugh' | 'sparkle' | 'party';
  useToast?: string;
}

export const POCKET_ITEMS = [
  {
    id: 'warm-cocoa',
    name: 'Warm Cocoa',
    emoji: '☕',
    category: 'consumable',
    description: 'Café mug',
    tradable: true,
    shopPrice: 12,
    useEmote: 'heart',
    useToast: '☕ Warm Cocoa',
  },
  {
    id: 'sakura-tea',
    name: 'Sakura Tea',
    emoji: '🍵',
    category: 'consumable',
    description: 'Blossom tea',
    tradable: true,
    shopPrice: 12,
    useEmote: 'sparkle',
    useToast: '🍵 Sakura Tea',
  },
  {
    id: 'confetti-popper',
    name: 'Confetti Popper',
    emoji: '🎉',
    category: 'consumable',
    description: 'Party burst',
    tradable: true,
    shopPrice: 15,
    useEmote: 'party',
    useToast: '🎉 Confetti!',
  },
  {
    id: 'honey-scone',
    name: 'Honey Scone',
    emoji: '🥐',
    category: 'consumable',
    description: 'Golden pastry',
    tradable: true,
    shopPrice: 10,
    useEmote: 'laugh',
    useToast: '🥐 Honey Scone',
  },
  // Crafted Co-op Café Buff Treats (tradable in Stalls & P2P, visible held-cup/pastry sprites)
  {
    id: 'sunbeam-latte',
    name: 'Sunbeam Latte',
    emoji: '☕',
    category: 'consumable',
    description: '+15% Focus',
    tradable: true,
    heldVisual: 'cocoa',
    useEmote: 'sparkle',
    useToast: '☕ +15% Focus',
  },
  {
    id: 'matcha-macaron',
    name: 'Matcha Macaron',
    emoji: '🧁',
    category: 'consumable',
    description: '+15% Vitality',
    tradable: true,
    heldVisual: 'pastry',
    useEmote: 'heart',
    useToast: '🧁 +15% Vitality',
  },
  {
    id: 'starlight-espresso',
    name: 'Starlight Espresso',
    emoji: '⚡',
    category: 'consumable',
    description: '+15% Haste',
    tradable: true,
    heldVisual: 'cocoa',
    useEmote: 'party',
    useToast: '⚡ +15% Haste',
  },
  {
    id: 'star-sparkler',
    name: 'Star Sparkler',
    emoji: '✨',
    category: 'toy',
    description: 'Held sparkler',
    tradable: true,
    shopPrice: 20,
    heldVisual: 'sparkler',
  },
  {
    id: 'paper-lantern',
    name: 'Paper Lantern',
    emoji: '🏮',
    category: 'toy',
    description: 'Held lantern',
    tradable: true,
    shopPrice: 25,
    heldVisual: 'lantern',
  },
  {
    id: 'cozy-mug',
    name: 'Keep-Cup Mug',
    emoji: '🫖',
    category: 'toy',
    description: 'Held mug',
    tradable: true,
    shopPrice: 18,
    heldVisual: 'cocoa',
  },
  {
    id: 'pocket-novel',
    name: 'Pocket Novel',
    emoji: '📖',
    category: 'toy',
    description: 'Held novel',
    tradable: true,
    heldVisual: 'book',
  },
  {
    id: 'meadow-bouquet',
    name: 'Meadow Bouquet',
    emoji: '🌼',
    category: 'keepsake',
    description: 'Meadow flowers',
    tradable: true,
    heldVisual: 'flower',
  },
  {
    id: 'tide-shell',
    name: 'Tide Shell',
    emoji: '🐚',
    category: 'keepsake',
    description: 'Harbor shell',
    tradable: true,
    heldVisual: 'shell',
  },
  {
    id: 'lucky-clover',
    name: 'Lucky Clover',
    emoji: '🍀',
    category: 'keepsake',
    description: 'Lucky charm',
    tradable: true,
    shopPrice: 20,
    heldVisual: 'flower',
  },
  {
    id: 'sunbeam-charm',
    name: 'Sunbeam Charm',
    emoji: '☀️',
    category: 'keepsake',
    description: 'Soulbound charm',
    tradable: false,
    bindOnPickup: true,
    heldVisual: 'sparkler',
  },
  {
    id: 'eclipse-trophy',
    name: 'Eclipse Trophy',
    emoji: '🏆',
    category: 'keepsake',
    description: 'Starlit Hard trophy',
    tradable: false,
    bindOnPickup: true,
    heldVisual: 'sparkler',
  },
  // Fishing Rod Gear Upgrades (non-tradable personal proficiency gear!)
  {
    id: 'cedar-rod',
    name: 'Cedar Rod',
    emoji: '🎣',
    category: 'gear',
    description: 'Wider bar · +18% reel',
    tradable: false,
    bindOnPickup: true,
    uniqueOwned: true,
    shopPrice: 45,
  },
  {
    id: 'starlight-rod',
    name: 'Starlight Rod',
    emoji: '✨',
    category: 'gear',
    description: 'Steady line · +14% luck',
    tradable: false,
    bindOnPickup: true,
    uniqueOwned: true,
    shopPrice: 95,
  },
  {
    id: 'sunbeam-rod',
    name: 'Sunbeam Rod',
    emoji: '☀️',
    category: 'gear',
    description: 'Master rod · +25% ☀',
    tradable: false,
    bindOnPickup: true,
    uniqueOwned: true,
    shopPrice: 165,
  },
  // Collectible Fish & Forage specimens (tradable in Stalls/P2P + donatable to Cozy Library Museum!)
  {
    id: 'sunbeam-minnow',
    name: 'Sunbeam Minnow',
    emoji: '🐟',
    category: 'keepsake',
    description: 'Plaza minnow',
    tradable: true,
    heldVisual: 'shell',
  },
  {
    id: 'harbor-sardine',
    name: 'Harbor Sardine',
    emoji: '🐟',
    category: 'keepsake',
    description: 'Pier sardine',
    tradable: true,
    heldVisual: 'shell',
  },
  {
    id: 'lantern-koi',
    name: 'Lantern Koi',
    emoji: '🐠',
    category: 'keepsake',
    description: 'Glowing koi',
    tradable: true,
    heldVisual: 'shell',
  },
  {
    id: 'tide-silverfish',
    name: 'Tide Silverfish',
    emoji: '🐟',
    category: 'keepsake',
    description: 'Silver pier fish',
    tradable: true,
    heldVisual: 'shell',
  },
  {
    id: 'sakura-goldfish',
    name: 'Sakura Goldfish',
    emoji: '🐡',
    category: 'keepsake',
    description: 'Rare pond fish',
    tradable: true,
    heldVisual: 'shell',
  },
  {
    id: 'moonlight-squid',
    name: 'Moonlight Squid',
    emoji: '🦑',
    category: 'keepsake',
    description: 'Luminous squid',
    tradable: true,
    heldVisual: 'shell',
  },
  {
    id: 'meadow-axolotl',
    name: 'Meadow Axolotl',
    emoji: '🦎',
    category: 'keepsake',
    description: 'Pond axolotl',
    tradable: true,
    heldVisual: 'shell',
  },
  {
    id: 'starlight-oarfish',
    name: 'Starlight Oarfish',
    emoji: '🐉',
    category: 'keepsake',
    description: 'Mythic sea ribbon',
    tradable: true,
    heldVisual: 'shell',
  },
  {
    id: 'dewy-blossom',
    name: 'Dewy Blossom',
    emoji: '🌸',
    category: 'keepsake',
    description: 'Sakura bloom',
    tradable: true,
    heldVisual: 'flower',
  },
  {
    id: 'meadow-firefly',
    name: 'Meadow Firefly',
    emoji: '🪲',
    category: 'keepsake',
    description: 'Glowing bug',
    tradable: true,
    heldVisual: 'lantern',
  },
  {
    id: 'dewdrop-shroom',
    name: 'Dewdrop Shroom',
    emoji: '🍄',
    category: 'keepsake',
    description: 'Wild mushroom',
    tradable: true,
    heldVisual: 'flower',
  },
  {
    id: 'golden-beetle',
    name: 'Golden Beetle',
    emoji: '🪲',
    category: 'keepsake',
    description: 'Rare golden bug',
    tradable: true,
    heldVisual: 'sparkler',
  },
] as const satisfies readonly ItemDef[];

export type PocketItemId = (typeof POCKET_ITEMS)[number]['id'];

export const POCKET_ITEM_IDS = POCKET_ITEMS.map((item) => item.id) as [
  PocketItemId,
  ...PocketItemId[],
];

const ITEM_MAP = new Map<string, ItemDef>(POCKET_ITEMS.map((item) => [item.id, item]));

export function isValidPocketItemId(value: string): value is PocketItemId {
  return ITEM_MAP.has(value);
}

export function getPocketItemDef(id: PocketItemId): ItemDef {
  return ITEM_MAP.get(id) ?? POCKET_ITEMS[0];
}

export function isItemTradable(id: PocketItemId): boolean {
  const def = ITEM_MAP.get(id);
  return Boolean(def && def.tradable && !def.bindOnPickup);
}

/** 5% Lantern Market stall fee (min 1 ☀ on sales >= 2 ☀). */
export function calculateStallFee(grossTotal: number): number {
  const clean = Math.max(0, Math.floor(grossTotal));
  if (clean < 2) return 0;
  return Math.max(1, Math.floor(clean * STALL_FEE_RATE));
}

export interface PocketSlot {
  itemId: PocketItemId;
  qty: number;
}

export const STARTER_POCKET_ITEMS: readonly PocketSlot[] = [
  { itemId: 'warm-cocoa', qty: 2 },
  { itemId: 'star-sparkler', qty: 1 },
];

export function sanitizePocketSlots(raw: unknown): PocketSlot[] {
  if (!Array.isArray(raw)) return [];
  const merged = new Map<PocketItemId, number>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const itemId = (entry as Record<string, unknown>).itemId;
    const qty = (entry as Record<string, unknown>).qty;
    if (typeof itemId !== 'string' || !isValidPocketItemId(itemId)) continue;
    if (typeof qty !== 'number' || !Number.isFinite(qty) || qty < 1) continue;
    if (!merged.has(itemId) && merged.size >= MAX_POCKET_SLOTS) continue;
    const clamped = Math.min(99, Math.floor(qty));
    merged.set(itemId, Math.min(99, (merged.get(itemId) ?? 0) + clamped));
  }
  return Array.from(merged.entries()).map(([itemId, qty]) => ({ itemId, qty }));
}

export const TREAT_DEFS: Record<
  TreatKind,
  { id: TreatKind; label: string; emoji: string; verb: string }
> = {
  cocoa: { id: 'cocoa', label: 'Cozy Cocoa', emoji: '☕', verb: 'shared Cozy Cocoa with' },
  blossom: { id: 'blossom', label: 'Sakura Blossom', emoji: '🌸', verb: 'gifted a Sakura Blossom to' },
};

export type ErrandObjective =
  | { kind: 'visit_room'; targetRoomId: RoomId; targetCount: 1 }
  | { kind: 'emote_count'; targetCount: number }
  | { kind: 'use_jukebox'; targetCount: 1 }
  | { kind: 'sign_guestbook'; targetCount: 1 };

export interface ErrandDef {
  id: string;
  npcId: string;
  npcName: string;
  roomId: RoomId;
  title: string;
  chipLabel: string;
  promptLine: string;
  rewardSunbeams: number;
  rewardItemId: PocketItemId;
  objective: ErrandObjective;
}

export const COZY_ERRANDS: readonly ErrandDef[] = [
  {
    id: 'errand-milo-rooftop',
    npcId: 'npc-milo',
    npcName: 'Milo',
    roomId: 'sunbeam-plaza',
    title: 'Deliver Latte to Rooftop',
    chipLabel: 'Visit Rooftop Lounge',
    promptLine:
      'I brewed an extra oat latte for Lyra while she spins twilight tracks upstairs. Could you carry it up to the Rooftop Lounge for me? The skyline view is worth the stroll!',
    rewardSunbeams: 25,
    rewardItemId: 'warm-cocoa',
    objective: { kind: 'visit_room', targetRoomId: 'rooftop-lounge', targetCount: 1 },
  },
  {
    id: 'errand-pip-harbor',
    npcId: 'npc-pip',
    npcName: 'Pip',
    roomId: 'sunbeam-plaza',
    title: 'Catch the Harbor Breeze',
    chipLabel: 'Visit Harbor Boardwalk',
    promptLine:
      'The sea breeze has been carrying crisp salt air all the way into Sakura Park! Take a stroll west to Harbor Boardwalk and say hello to the tide for me.',
    rewardSunbeams: 25,
    rewardItemId: 'tide-shell',
    objective: { kind: 'visit_room', targetRoomId: 'harbor-boardwalk', targetCount: 1 },
  },
  {
    id: 'errand-nova-emote',
    npcId: 'npc-nova',
    npcName: 'Nova',
    roomId: 'sunbeam-plaza',
    title: 'Spread Campfire Cheer',
    chipLabel: 'Use 2 emotes',
    promptLine:
      'Nothing warms up the square faster than a friendly wave or a laugh around the fire. Pop a couple of quick emotes to brighten up the plaza!',
    rewardSunbeams: 20,
    rewardItemId: 'star-sparkler',
    objective: { kind: 'emote_count', targetCount: 2 },
  },
  {
    id: 'errand-lyra-jukebox',
    npcId: 'npc-lyra',
    npcName: 'Lyra',
    roomId: 'rooftop-lounge',
    title: 'Spin a Rooftop Track',
    chipLabel: 'Play a Jukebox track',
    promptLine:
      'Every great hangout needs a soundtrack! Step up to my Lo-Fi DJ Deck—or any jukebox around town—and put a cozy loop on for the room.',
    rewardSunbeams: 25,
    rewardItemId: 'confetti-popper',
    objective: { kind: 'use_jukebox', targetCount: 1 },
  },
  {
    id: 'errand-bram-guestbook',
    npcId: 'npc-bram',
    npcName: 'Bram',
    roomId: 'cozy-library',
    title: 'Sign a District Ledger',
    chipLabel: 'Sign any Guestbook',
    promptLine:
      'Every traveler leaves a little piece of their story behind in our halls. Walk over to the Library Ledger—or the Plaza Guestbook—and leave a warm note with a sticker!',
    rewardSunbeams: 30,
    rewardItemId: 'pocket-novel',
    objective: { kind: 'sign_guestbook', targetCount: 1 },
  },
  {
    id: 'errand-reed-market',
    npcId: 'npc-reed',
    npcName: 'Capt. Reed',
    roomId: 'harbor-boardwalk',
    title: 'Scout Lantern Market',
    chipLabel: 'Visit Lantern Market',
    promptLine:
      'Word on the pier is Sora has been preparing fresh lantern stalls south of the square. Swing by Lantern Market and see how the artisans are setting up!',
    rewardSunbeams: 25,
    rewardItemId: 'paper-lantern',
    objective: { kind: 'visit_room', targetRoomId: 'lantern-market', targetCount: 1 },
  },
  {
    id: 'errand-sora-meadow',
    npcId: 'npc-sora',
    npcName: 'Sora',
    roomId: 'lantern-market',
    title: 'Stroll Whispering Meadow',
    chipLabel: 'Visit Whispering Meadow',
    promptLine:
      'Wildflowers are blooming just past the Cozy Library’s eastern archway. Take a quiet walk out to Whispering Meadow and soak in the scenery!',
    rewardSunbeams: 30,
    rewardItemId: 'meadow-bouquet',
    objective: { kind: 'visit_room', targetRoomId: 'whispering-meadow', targetCount: 1 },
  },
] as const;

const ERRAND_BY_ID = new Map<string, ErrandDef>(COZY_ERRANDS.map((e) => [e.id, e]));
const ERRAND_BY_NPC = new Map<string, ErrandDef>(COZY_ERRANDS.map((e) => [e.npcId, e]));

export function getErrandDef(id: string): ErrandDef | null {
  return ERRAND_BY_ID.get(id) ?? null;
}

export function getErrandForNpc(npcId: string): ErrandDef | null {
  return ERRAND_BY_NPC.get(npcId) ?? null;
}

export interface ActiveErrandState {
  errandId: string;
  progress: number;
  acceptedAt: number;
}

export interface PlayerEconomyState {
  sunbeams: number;
  dailyEarned: number;
  dailyCap: number;
  dailyDate: string;
  pocket: PocketSlot[];
  equippedItemId: PocketItemId | null;
  activeErrand: ActiveErrandState | null;
  completedErrandIds: string[];
}

export function getTodayUtcDate(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Soft daily Sunbeam bonus: full 100% reward up to ~120/day,
 * then a gentle 25% taper (min 1) so casual visits feel generous without AFK inflation,
 * and nothing at the hard cap. Numbers live in COMBAT_TUNING.economy.
 */
export function calculateSoftDailyReward(
  baseAmount: number,
  dailyEarned: number
): { granted: number; tapered: boolean } {
  const cleanBase = Math.max(0, Math.floor(baseAmount));
  if (cleanBase === 0) return { granted: 0, tapered: false };

  const { dailySoftCap, softCapTaper, dailyHardCap } = COMBAT_TUNING.economy;
  const remainingFull = Math.max(0, dailySoftCap - Math.max(0, dailyEarned));
  if (remainingFull >= cleanBase) {
    return { granted: cleanBase, tapered: false };
  }
  const overflow = cleanBase - remainingFull;
  const taperedPart = Math.max(1, Math.round(overflow * softCapTaper));
  const hardRoom = Math.max(0, dailyHardCap - Math.max(0, dailyEarned));
  return { granted: Math.min(hardRoom, remainingFull + taperedPart), tapered: true };
}
