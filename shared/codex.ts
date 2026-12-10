import type { RoomId } from './world.js';

export type CodexCategory = 'fish' | 'forage';
export type SpeciesRarity = 'common' | 'uncommon' | 'rare' | 'mythic';

export interface SpeciesDef {
  id: string;
  name: string;
  emoji: string;
  category: CodexCategory;
  rarity: SpeciesRarity;
  habitats: readonly RoomId[];
  rewardSunbeams: number;
  sellHintPrice: number;
  hitsNeeded: number;
  zoneWidth: number; // 0..1 fraction of bar
  barSpeed: number; // cycles per second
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
    sellHintPrice: 10,
    hitsNeeded: 2,
    zoneWidth: 0.3,
    barSpeed: 0.85,
  },
  {
    id: 'harbor-sardine',
    name: 'Harbor Sardine',
    emoji: '🐟',
    category: 'fish',
    rarity: 'common',
    habitats: ['harbor-boardwalk'],
    rewardSunbeams: 8,
    sellHintPrice: 10,
    hitsNeeded: 2,
    zoneWidth: 0.3,
    barSpeed: 0.85,
  },
  {
    id: 'lantern-koi',
    name: 'Lantern Koi',
    emoji: '🐠',
    category: 'fish',
    rarity: 'uncommon',
    habitats: ['sunbeam-plaza', 'whispering-meadow'],
    rewardSunbeams: 14,
    sellHintPrice: 18,
    hitsNeeded: 2,
    zoneWidth: 0.24,
    barSpeed: 1.05,
  },
  {
    id: 'tide-silverfish',
    name: 'Tide Silverfish',
    emoji: '🐟',
    category: 'fish',
    rarity: 'uncommon',
    habitats: ['harbor-boardwalk'],
    rewardSunbeams: 16,
    sellHintPrice: 20,
    hitsNeeded: 2,
    zoneWidth: 0.24,
    barSpeed: 1.08,
  },
  {
    id: 'sakura-goldfish',
    name: 'Sakura Goldfish',
    emoji: '🐡',
    category: 'fish',
    rarity: 'rare',
    habitats: ['sunbeam-plaza'],
    rewardSunbeams: 24,
    sellHintPrice: 30,
    hitsNeeded: 3,
    zoneWidth: 0.19,
    barSpeed: 1.22,
  },
  {
    id: 'moonlight-squid',
    name: 'Moonlight Squid',
    emoji: '🦑',
    category: 'fish',
    rarity: 'rare',
    habitats: ['harbor-boardwalk'],
    rewardSunbeams: 26,
    sellHintPrice: 32,
    hitsNeeded: 3,
    zoneWidth: 0.19,
    barSpeed: 1.25,
  },
  {
    id: 'meadow-axolotl',
    name: 'Meadow Axolotl',
    emoji: '🦎',
    category: 'fish',
    rarity: 'rare',
    habitats: ['whispering-meadow'],
    rewardSunbeams: 26,
    sellHintPrice: 32,
    hitsNeeded: 3,
    zoneWidth: 0.19,
    barSpeed: 1.22,
  },
  {
    id: 'starlight-oarfish',
    name: 'Starlight Oarfish',
    emoji: '🐉',
    category: 'fish',
    rarity: 'mythic',
    habitats: ['harbor-boardwalk'],
    rewardSunbeams: 40,
    sellHintPrice: 55,
    hitsNeeded: 3,
    zoneWidth: 0.15,
    barSpeed: 1.4,
  },
  {
    id: 'dewy-blossom',
    name: 'Dewy Blossom',
    emoji: '🌸',
    category: 'forage',
    rarity: 'common',
    habitats: ['sunbeam-plaza'],
    rewardSunbeams: 8,
    sellHintPrice: 10,
    hitsNeeded: 1,
    zoneWidth: 0.3,
    barSpeed: 0.8,
  },
  {
    id: 'meadow-firefly',
    name: 'Meadow Firefly',
    emoji: '🪲',
    category: 'forage',
    rarity: 'uncommon',
    habitats: ['whispering-meadow'],
    rewardSunbeams: 12,
    sellHintPrice: 16,
    hitsNeeded: 1,
    zoneWidth: 0.25,
    barSpeed: 0.9,
  },
  {
    id: 'dewdrop-shroom',
    name: 'Dewdrop Shroom',
    emoji: '🍄',
    category: 'forage',
    rarity: 'uncommon',
    habitats: ['whispering-meadow'],
    rewardSunbeams: 14,
    sellHintPrice: 18,
    hitsNeeded: 1,
    zoneWidth: 0.25,
    barSpeed: 0.9,
  },
  {
    id: 'golden-beetle',
    name: 'Golden Beetle',
    emoji: '🪲',
    category: 'forage',
    rarity: 'rare',
    habitats: ['sunbeam-plaza', 'whispering-meadow'],
    rewardSunbeams: 22,
    sellHintPrice: 28,
    hitsNeeded: 1,
    zoneWidth: 0.2,
    barSpeed: 1.0,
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

const BASE_RARITY_WEIGHTS: Record<SpeciesRarity, number> = {
  common: 52,
  uncommon: 30,
  rare: 15,
  mythic: 3,
};

const LUCK_RARITY_WEIGHTS: Record<SpeciesRarity, number> = {
  common: 36,
  uncommon: 34,
  rare: 23,
  mythic: 7,
};

export function rollSpeciesForHabitat(
  roomId: RoomId,
  category: CodexCategory,
  hasLuckBoost: boolean,
  rng: () => number = Math.random
): SpeciesDef {
  const candidates = CODEX_SPECIES.filter(
    (s) => s.category === category && (s.habitats as readonly RoomId[]).includes(roomId)
  );
  const pool =
    candidates.length > 0 ? candidates : CODEX_SPECIES.filter((s) => s.category === category);
  const weights = hasLuckBoost ? LUCK_RARITY_WEIGHTS : BASE_RARITY_WEIGHTS;
  const total = pool.reduce((sum, s) => sum + weights[s.rarity], 0);
  let roll = rng() * total;
  for (const species of pool) {
    roll -= weights[species.rarity];
    if (roll <= 0) return species;
  }
  return pool[0] ?? CODEX_SPECIES[0];
}

export interface UserCodexEntry {
  speciesId: SpeciesId;
  caughtCount: number;
  firstCaughtAt: number;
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
