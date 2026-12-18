import type { PocketItemId } from './economy.js';

export const BREW_DURATION_MS = 12_000;
export const BREW_HOST_STIR_REDUCTION_MS = 2_000;
export const BREW_HELPER_STIR_REDUCTION_MS = 3_500;
export const BREW_STIR_COOLDOWN_MS = 2_000;
/** A host may start one brew per this window (#82) */
export const BREW_START_COOLDOWN_MS = 30_000;
export const BREW_HELPER_SUNBEAM_TIP = 6;
export const BREW_HOST_SUNBEAM_BONUS = 4;

export interface BrewRecipeDef {
  id: 'sunbeam-latte' | 'matcha-macaron' | 'starlight-espresso';
  itemId: PocketItemId;
  name: string;
  emoji: string;
  buffLabel: string;
  accentColor: string;
}

export const BREW_RECIPES = [
  {
    id: 'sunbeam-latte',
    itemId: 'sunbeam-latte',
    name: 'Sunbeam Latte',
    emoji: '☕',
    buffLabel: '+15% Focus',
    accentColor: '#fbbf24',
  },
  {
    id: 'matcha-macaron',
    itemId: 'matcha-macaron',
    name: 'Matcha Macaron',
    emoji: '🧁',
    buffLabel: '+15% Vitality',
    accentColor: '#34d399',
  },
  {
    id: 'starlight-espresso',
    itemId: 'starlight-espresso',
    name: 'Starlight Espresso',
    emoji: '⚡',
    buffLabel: '+15% Haste',
    accentColor: '#a78bfa',
  },
] as const satisfies readonly BrewRecipeDef[];

export type BrewRecipeId = (typeof BREW_RECIPES)[number]['id'];

export const BREW_RECIPE_IDS = BREW_RECIPES.map((r) => r.id) as [
  BrewRecipeId,
  ...BrewRecipeId[],
];

const BREW_RECIPE_MAP = new Map<string, BrewRecipeDef>(BREW_RECIPES.map((r) => [r.id, r]));

export function getBrewRecipeDef(id: BrewRecipeId): BrewRecipeDef {
  return BREW_RECIPE_MAP.get(id) ?? BREW_RECIPES[0];
}

export interface BrewStationState {
  propId: string;
  recipeId: BrewRecipeId;
  hostConnectionId: string;
  hostName: string;
  helperIds: string[];
  helperNames: string[];
  startedAt: number;
  readyAt: number;
  durationMs: number;
  stirCount: number;
}

export interface BrewCompletedEvent {
  propId: string;
  recipeId: BrewRecipeId;
  hostName: string;
  helperNames: string[];
  timestamp: number;
}

/** Pentatonic Jam Circle constants (C Major Pentatonic — impossible to play off-key!) */
export const JAM_STEP_MS = 272; // ~110 BPM eighth-note beat grid

export const JAM_INSTRUMENTS = [
  { id: 'kalimba', label: 'Kalimba', emoji: '🪕' },
  { id: 'marimba', label: 'Marimba', emoji: '🪘' },
  { id: 'synth', label: 'Lo-Fi Synth', emoji: '🎹' },
] as const;

export type JamInstrumentId = (typeof JAM_INSTRUMENTS)[number]['id'];

export const JAM_INSTRUMENT_IDS = JAM_INSTRUMENTS.map((i) => i.id) as [
  JamInstrumentId,
  ...JamInstrumentId[],
];

export interface JamNoteDef {
  index: number;
  label: string;
  key: string;
  freqHz: number;
  color: string;
}

export const PENTATONIC_NOTES: readonly JamNoteDef[] = [
  { index: 0, label: 'C4', key: 'A', freqHz: 261.63, color: '#fb7185' },
  { index: 1, label: 'D4', key: 'S', freqHz: 293.66, color: '#fb923c' },
  { index: 2, label: 'E4', key: 'D', freqHz: 329.63, color: '#facc15' },
  { index: 3, label: 'G4', key: 'F', freqHz: 392.0, color: '#4ade80' },
  { index: 4, label: 'A4', key: 'G', freqHz: 440.0, color: '#2dd4bf' },
  { index: 5, label: 'C5', key: 'H', freqHz: 523.25, color: '#38bdf8' },
  { index: 6, label: 'D5', key: 'J', freqHz: 587.33, color: '#818cf8' },
  { index: 7, label: 'E5', key: 'K', freqHz: 659.25, color: '#c084fc' },
] as const;

export interface JamNoteEvent {
  id: string;
  playerId: string;
  username: string;
  propId: string;
  instrument: JamInstrumentId;
  noteIndex: number;
  timestamp: number;
}
