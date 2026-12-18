import type { RoomId } from './world.js';

export type CodexCategory = 'fish' | 'forage';
export type SpeciesRarity = 'common' | 'uncommon' | 'rare' | 'mythic';
export type FishSizeTier = 'small' | 'normal' | 'big' | 'trophy';

export type FishingRodId = 'bamboo-rod' | 'cedar-rod' | 'starlight-rod' | 'sunbeam-rod';

export interface FishingRodDef {
  id: FishingRodId;
  name: string;
  emoji: string;
  tier: number;
  shopPrice: number; // 0 for free starter bamboo rod
  catcherWidthMult: number; // wider catcher bar
  reelSpeedMult: number; // faster catch progress fill
  drainScale: number; // lower = slower progress loss when fish escapes
  luckBonus: number; // extra rarity & trophy chance (0..0.25)
  sunbeamBonusMult: number; // reward multiplier (1.0 .. 1.2)
  perkLabel: string; // concise 2-4 word shop label
}

export const FISHING_RODS: readonly FishingRodDef[] = [
  {
    id: 'bamboo-rod',
    name: 'Bamboo Rod',
    emoji: '🎣',
    tier: 1,
    shopPrice: 0,
    catcherWidthMult: 1.0,
    reelSpeedMult: 1.0,
    drainScale: 1.0,
    luckBonus: 0,
    sunbeamBonusMult: 1.0,
    perkLabel: 'Starter rod',
  },
  {
    id: 'cedar-rod',
    name: 'Cedar Rod',
    emoji: '🎣',
    tier: 2,
    shopPrice: 45,
    catcherWidthMult: 1.18,
    reelSpeedMult: 1.18,
    drainScale: 0.88,
    luckBonus: 0.06,
    sunbeamBonusMult: 1.05,
    perkLabel: 'Wider bar · +18% reel',
  },
  {
    id: 'starlight-rod',
    name: 'Starlight Rod',
    emoji: '✨',
    tier: 3,
    shopPrice: 95,
    catcherWidthMult: 1.32,
    reelSpeedMult: 1.32,
    drainScale: 0.74,
    luckBonus: 0.14,
    sunbeamBonusMult: 1.12,
    perkLabel: 'Steady line · +14% luck',
  },
  {
    id: 'sunbeam-rod',
    name: 'Sunbeam Rod',
    emoji: '☀️',
    tier: 4,
    shopPrice: 165,
    catcherWidthMult: 1.46,
    reelSpeedMult: 1.48,
    drainScale: 0.62,
    luckBonus: 0.22,
    sunbeamBonusMult: 1.25,
    perkLabel: 'Master rod · +25% ☀',
  },
] as const;

export const FISHING_ROD_IDS = FISHING_RODS.map((r) => r.id) as [
  FishingRodId,
  ...FishingRodId[],
];

const ROD_MAP = new Map<string, FishingRodDef>(FISHING_RODS.map((r) => [r.id, r]));

export function isValidFishingRodId(value: string): value is FishingRodId {
  return ROD_MAP.has(value);
}

export function getFishingRodDef(id: FishingRodId): FishingRodDef {
  return ROD_MAP.get(id) ?? FISHING_RODS[0]!;
}

export function getBestOwnedRod(ownedItemIds: readonly string[]): FishingRodDef {
  let best = FISHING_RODS[0]!;
  const owned = new Set(ownedItemIds);
  for (const rod of FISHING_RODS) {
    if (rod.shopPrice > 0 && owned.has(rod.id) && rod.tier > best.tier) {
      best = rod;
    }
  }
  return best;
}

export interface SpeciesDef {
  id: string;
  name: string;
  emoji: string;
  category: CodexCategory;
  rarity: SpeciesRarity;
  habitats: readonly RoomId[];
  rewardSunbeams: number;
  sizeRangeCm?: readonly [number, number];
  /** Calm tug-of-war struggle tuning (fish only) */
  fishSpeed: number; // base track units/sec (0.14 calm .. 0.42 mythic)
  fishPauseMs: number; // average pause between darts (higher = calmer)
  baseCatcherWidth: number; // fraction of track (0.24 .. 0.34)
  baseFillRate: number; // progress/sec while overlapping (0..1 scale)
  baseDrainRate: number; // progress/sec while fish is outside catcher
}

export const CODEX_SPECIES = [
  {
    id: 'sunbeam-minnow',
    name: 'Sunbeam Minnow',
    emoji: '🐟',
    category: 'fish',
    rarity: 'common',
    habitats: ['sunbeam-plaza', 'whispering-meadow'],
    rewardSunbeams: 8,
    sizeRangeCm: [10, 26],
    fishSpeed: 0.16,
    fishPauseMs: 1350,
    baseCatcherWidth: 0.32,
    baseFillRate: 0.24,
    baseDrainRate: 0.11,
  },
  {
    id: 'harbor-sardine',
    name: 'Harbor Sardine',
    emoji: '🐟',
    category: 'fish',
    rarity: 'common',
    habitats: ['harbor-boardwalk'],
    rewardSunbeams: 8,
    sizeRangeCm: [14, 32],
    fishSpeed: 0.17,
    fishPauseMs: 1300,
    baseCatcherWidth: 0.32,
    baseFillRate: 0.24,
    baseDrainRate: 0.11,
  },
  {
    id: 'lantern-koi',
    name: 'Lantern Koi',
    emoji: '🐠',
    category: 'fish',
    rarity: 'uncommon',
    habitats: ['sunbeam-plaza', 'whispering-meadow'],
    rewardSunbeams: 14,
    sizeRangeCm: [28, 68],
    fishSpeed: 0.23,
    fishPauseMs: 1050,
    baseCatcherWidth: 0.28,
    baseFillRate: 0.2,
    baseDrainRate: 0.13,
  },
  {
    id: 'tide-silverfish',
    name: 'Tide Silverfish',
    emoji: '🐟',
    category: 'fish',
    rarity: 'uncommon',
    habitats: ['harbor-boardwalk'],
    rewardSunbeams: 16,
    sizeRangeCm: [24, 58],
    fishSpeed: 0.25,
    fishPauseMs: 1000,
    baseCatcherWidth: 0.28,
    baseFillRate: 0.2,
    baseDrainRate: 0.13,
  },
  {
    id: 'sakura-goldfish',
    name: 'Sakura Goldfish',
    emoji: '🐡',
    category: 'fish',
    rarity: 'rare',
    habitats: ['sunbeam-plaza'],
    rewardSunbeams: 24,
    sizeRangeCm: [20, 46],
    fishSpeed: 0.31,
    fishPauseMs: 820,
    baseCatcherWidth: 0.25,
    baseFillRate: 0.17,
    baseDrainRate: 0.15,
  },
  {
    id: 'moonlight-squid',
    name: 'Moonlight Squid',
    emoji: '🦑',
    category: 'fish',
    rarity: 'rare',
    habitats: ['harbor-boardwalk'],
    rewardSunbeams: 26,
    sizeRangeCm: [42, 110],
    fishSpeed: 0.33,
    fishPauseMs: 780,
    baseCatcherWidth: 0.25,
    baseFillRate: 0.16,
    baseDrainRate: 0.16,
  },
  {
    id: 'meadow-axolotl',
    name: 'Meadow Axolotl',
    emoji: '🦎',
    category: 'fish',
    rarity: 'rare',
    habitats: ['whispering-meadow'],
    rewardSunbeams: 26,
    sizeRangeCm: [22, 48],
    fishSpeed: 0.3,
    fishPauseMs: 840,
    baseCatcherWidth: 0.25,
    baseFillRate: 0.17,
    baseDrainRate: 0.15,
  },
  {
    id: 'starlight-oarfish',
    name: 'Starlight Oarfish',
    emoji: '🐉',
    category: 'fish',
    rarity: 'mythic',
    habitats: ['harbor-boardwalk'],
    rewardSunbeams: 42,
    sizeRangeCm: [140, 290],
    fishSpeed: 0.4,
    fishPauseMs: 620,
    baseCatcherWidth: 0.22,
    baseFillRate: 0.14,
    baseDrainRate: 0.18,
  },
  {
    id: 'dewy-blossom',
    name: 'Dewy Blossom',
    emoji: '🌸',
    category: 'forage',
    rarity: 'common',
    habitats: ['sunbeam-plaza'],
    rewardSunbeams: 8,
    fishSpeed: 0,
    fishPauseMs: 0,
    baseCatcherWidth: 0.3,
    baseFillRate: 0.25,
    baseDrainRate: 0.1,
  },
  {
    id: 'meadow-firefly',
    name: 'Meadow Firefly',
    emoji: '🪲',
    category: 'forage',
    rarity: 'uncommon',
    habitats: ['whispering-meadow'],
    rewardSunbeams: 12,
    fishSpeed: 0,
    fishPauseMs: 0,
    baseCatcherWidth: 0.3,
    baseFillRate: 0.25,
    baseDrainRate: 0.1,
  },
  {
    id: 'dewdrop-shroom',
    name: 'Dewdrop Shroom',
    emoji: '🍄',
    category: 'forage',
    rarity: 'uncommon',
    habitats: ['whispering-meadow'],
    rewardSunbeams: 14,
    fishSpeed: 0,
    fishPauseMs: 0,
    baseCatcherWidth: 0.3,
    baseFillRate: 0.25,
    baseDrainRate: 0.1,
  },
  {
    id: 'golden-beetle',
    name: 'Golden Beetle',
    emoji: '🪲',
    category: 'forage',
    rarity: 'rare',
    habitats: ['sunbeam-plaza', 'whispering-meadow'],
    rewardSunbeams: 22,
    fishSpeed: 0,
    fishPauseMs: 0,
    baseCatcherWidth: 0.3,
    baseFillRate: 0.25,
    baseDrainRate: 0.1,
  },
] as const satisfies readonly SpeciesDef[];

export type SpeciesId = (typeof CODEX_SPECIES)[number]['id'];

export const SPECIES_IDS = CODEX_SPECIES.map((s) => s.id) as [SpeciesId, ...SpeciesId[]];

const SPECIES_MAP = new Map<string, SpeciesDef>(CODEX_SPECIES.map((s) => [s.id, s]));

export function isValidSpeciesId(value: string): value is SpeciesId {
  return SPECIES_MAP.has(value);
}

export function getSpeciesDef(id: SpeciesId): SpeciesDef {
  return SPECIES_MAP.get(id) ?? CODEX_SPECIES[0];
}

export const MUSEUM_DONATION_REWARD = 30;
export const FORAGE_COOLDOWN_MS = 25_000;
export const FISHING_LUCK_RADIUS = 120;
/** Bobber wait before the bite; the server counts it in the minimum catch time */
export const FISHING_WAIT_MIN_MS = 1200;
/** Catch bar start; a perfect reel fills the rest at fillRate per second */
export const FISHING_INITIAL_PROGRESS = 0.28;

/** Fastest honest cast-to-catch time for a fill rate, with 15% slack for timer and network jitter (#82) */
export function getMinCatchMs(fillRate: number): number {
  return 0.85 * (FISHING_WAIT_MIN_MS + ((1 - FISHING_INITIAL_PROGRESS) / fillRate) * 1000);
}

export function rollSpeciesForHabitat(
  roomId: RoomId,
  category: CodexCategory,
  hasLuckBoost: boolean,
  rng: () => number = Math.random,
  extraLuckBonus = 0
): SpeciesDef {
  const candidates = CODEX_SPECIES.filter(
    (s) => s.category === category && (s.habitats as readonly RoomId[]).includes(roomId)
  );
  const pool =
    candidates.length > 0 ? candidates : CODEX_SPECIES.filter((s) => s.category === category);
  const luckFactor = Math.min(0.4, (hasLuckBoost ? 0.16 : 0) + Math.max(0, extraLuckBonus));
  const weights: Record<SpeciesRarity, number> = {
    common: Math.max(20, Math.round(54 - luckFactor * 70)),
    uncommon: Math.round(30 + luckFactor * 20),
    rare: Math.round(13 + luckFactor * 36),
    mythic: Math.round(3 + luckFactor * 18),
  };
  const total = pool.reduce((sum, s) => sum + weights[s.rarity], 0);
  let roll = rng() * total;
  for (const species of pool) {
    roll -= weights[species.rarity];
    if (roll <= 0) return species;
  }
  return pool[0] ?? CODEX_SPECIES[0];
}

export interface RolledFishSize {
  sizeCm: number;
  sizeTier: FishSizeTier;
  difficultyMult: number;
  rewardMult: number;
}

export function rollFishSize(
  species: SpeciesDef,
  hasLuckBoost: boolean,
  rodLuckBonus = 0,
  rng: () => number = Math.random
): RolledFishSize {
  const [minCm, maxCm] = species.sizeRangeCm ?? [15, 40];
  // Skew upward slightly with social luck & better rods so proficient anglers land bigger trophies
  const bias = Math.min(0.28, (hasLuckBoost ? 0.08 : 0) + rodLuckBonus * 0.65);
  const u = Math.min(0.999, Math.pow(rng(), 1 - bias));
  const sizeCm = Math.max(minCm, Math.min(maxCm, Math.round(minCm + u * (maxCm - minCm))));

  if (u >= 0.88) {
    return { sizeCm, sizeTier: 'trophy', difficultyMult: 1.18, rewardMult: 1.45 };
  }
  if (u >= 0.65) {
    return { sizeCm, sizeTier: 'big', difficultyMult: 1.08, rewardMult: 1.2 };
  }
  if (u <= 0.18) {
    return { sizeCm, sizeTier: 'small', difficultyMult: 0.92, rewardMult: 0.95 };
  }
  return { sizeCm, sizeTier: 'normal', difficultyMult: 1.0, rewardMult: 1.0 };
}

export interface FishingStruggleParams {
  attemptId: string;
  rodId: FishingRodId;
  rodName: string;
  hasLuckBoost: boolean;
  catcherWidth: number; // 0.22..0.52 fraction of track
  fishSpeed: number; // track units/sec
  fishPauseMs: number; // average pause ms
  fillRate: number; // progress/sec while overlapping
  drainRate: number; // progress/sec while fish escapes
}

export function buildFishingStruggleParams(
  attemptId: string,
  species: SpeciesDef,
  size: RolledFishSize,
  rod: FishingRodDef,
  hasLuckBoost: boolean
): FishingStruggleParams {
  const luckWidthBonus = hasLuckBoost ? 0.04 : 0;
  const catcherWidth = Math.min(
    0.52,
    Math.max(0.2, species.baseCatcherWidth * rod.catcherWidthMult + luckWidthBonus)
  );
  const fishSpeed = Math.round(species.fishSpeed * size.difficultyMult * 1000) / 1000;
  const fishPauseMs = Math.max(480, Math.round(species.fishPauseMs / size.difficultyMult));
  const fillRate = Math.round(species.baseFillRate * rod.reelSpeedMult * 1000) / 1000;
  const drainRate =
    Math.round(species.baseDrainRate * size.difficultyMult * rod.drainScale * 1000) / 1000;

  return {
    attemptId,
    rodId: rod.id,
    rodName: rod.name,
    hasLuckBoost,
    catcherWidth,
    fishSpeed,
    fishPauseMs,
    fillRate,
    drainRate,
  };
}

export interface UserCodexEntry {
  speciesId: SpeciesId;
  caughtCount: number;
  firstCaughtAt: number;
  bestSizeCm?: number;
}

export interface MuseumDonationEntry {
  speciesId: SpeciesId;
  donorUserId: string;
  donorName: string;
  donatedAt: number;
}

export interface CodexOverviewState {
  discovered: UserCodexEntry[];
  museum: MuseumDonationEntry[];
}
