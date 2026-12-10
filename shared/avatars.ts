export const AVATAR_IDS = [
  'sprout',
  'cosmo',
  'mochi',
  'cinder',
  'breeze',
  'pixel',
] as const;

export type AvatarId = (typeof AVATAR_IDS)[number];

export type AvatarAccessory =
  | 'none'
  | 'sprout-leaf'
  | 'star-visor'
  | 'cat-beanie'
  | 'goggles'
  | 'glasses'
  | 'headphones';

export const ACCESSORY_OPTIONS = [
  { id: 'none', label: 'None' },
  { id: 'sprout-leaf', label: 'Sprout' },
  { id: 'star-visor', label: 'Visor' },
  { id: 'cat-beanie', label: 'Beanie' },
  { id: 'goggles', label: 'Goggles' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'headphones', label: 'Audio' },
] as const;

export const ACCESSORY_IDS = ACCESSORY_OPTIONS.map((a) => a.id) as [
  AvatarAccessory,
  ...AvatarAccessory[],
];

export const OUTFIT_COLORS = [
  { id: 'emerald', label: 'Sage', hex: '#4ade80' },
  { id: 'indigo', label: 'Indigo', hex: '#6366f1' },
  { id: 'rose', label: 'Rose', hex: '#fb7185' },
  { id: 'amber', label: 'Amber', hex: '#f59e0b' },
  { id: 'sky', label: 'Sky', hex: '#38bdf8' },
  { id: 'violet', label: 'Violet', hex: '#a855f7' },
  { id: 'teal', label: 'Teal', hex: '#14b8a6' },
  { id: 'slate', label: 'Ink', hex: '#475569' },
] as const;

export type OutfitColorId = (typeof OUTFIT_COLORS)[number]['id'];
export const OUTFIT_COLOR_IDS = OUTFIT_COLORS.map((c) => c.id) as [
  OutfitColorId,
  ...OutfitColorId[],
];

export const HAIR_COLORS = [
  { id: 'chestnut', label: 'Chestnut', hex: '#5c4033' },
  { id: 'midnight', label: 'Midnight', hex: '#1e1b4b' },
  { id: 'auburn', label: 'Auburn', hex: '#7c2d12' },
  { id: 'espresso', label: 'Espresso', hex: '#451a03' },
  { id: 'blonde', label: 'Honey', hex: '#d97706' },
  { id: 'silver', label: 'Frost', hex: '#cbd5e1' },
] as const;

export type HairColorId = (typeof HAIR_COLORS)[number]['id'];
export const HAIR_COLOR_IDS = HAIR_COLORS.map((c) => c.id) as [
  HairColorId,
  ...HairColorId[],
];

export interface AvatarCustomization {
  outfitColor?: OutfitColorId;
  hairColor?: HairColorId;
  accessory?: AvatarAccessory;
}

export interface AvatarPreset {
  id: AvatarId;
  name: string;
  vibe: string;
  bodyColor: string;
  accentColor: string;
  skinColor: string;
  hairColor: string;
  shoeColor: string;
  accessory: AvatarAccessory;
}

export const AVATAR_PRESETS: readonly AvatarPreset[] = [
  {
    id: 'sprout',
    name: 'Sprout',
    vibe: 'Cozy gardener',
    bodyColor: '#4ade80',
    accentColor: '#fef08a',
    skinColor: '#fde6c4',
    hairColor: '#5c4033',
    shoeColor: '#3f6212',
    accessory: 'sprout-leaf',
  },
  {
    id: 'cosmo',
    name: 'Cosmo',
    vibe: 'Star hopper',
    bodyColor: '#6366f1',
    accentColor: '#38bdf8',
    skinColor: '#f1d2b6',
    hairColor: '#1e1b4b',
    shoeColor: '#0ea5e9',
    accessory: 'star-visor',
  },
  {
    id: 'mochi',
    name: 'Mochi',
    vibe: 'Café regular',
    bodyColor: '#fb7185',
    accentColor: '#fff1f2',
    skinColor: '#ffedd5',
    hairColor: '#7c2d12',
    shoeColor: '#9f1239',
    accessory: 'cat-beanie',
  },
  {
    id: 'cinder',
    name: 'Cinder',
    vibe: 'Campfire scout',
    bodyColor: '#f59e0b',
    accentColor: '#fef3c7',
    skinColor: '#e5b887',
    hairColor: '#451a03',
    shoeColor: '#78350f',
    accessory: 'goggles',
  },
  {
    id: 'breeze',
    name: 'Breeze',
    vibe: 'Bookish chill',
    bodyColor: '#38bdf8',
    accentColor: '#a7f3d0',
    skinColor: '#d9a477',
    hairColor: '#1e293b',
    shoeColor: '#0369a1',
    accessory: 'glasses',
  },
  {
    id: 'pixel',
    name: 'Pixel',
    vibe: 'Arcade night owl',
    bodyColor: '#a855f7',
    accentColor: '#22d3ee',
    skinColor: '#f5d0b5',
    hairColor: '#312e81',
    shoeColor: '#ec4899',
    accessory: 'headphones',
  },
] as const;

export function isValidAvatarId(value: string): value is AvatarId {
  return (AVATAR_IDS as readonly string[]).includes(value);
}

export function getAvatarPreset(id: AvatarId): AvatarPreset {
  return AVATAR_PRESETS.find((preset) => preset.id === id) ?? AVATAR_PRESETS[0];
}

export function resolveAvatarAppearance(
  id: AvatarId,
  custom?: AvatarCustomization | null
): AvatarPreset {
  const base = getAvatarPreset(id);
  if (!custom) return base;
  const outfitHex = custom.outfitColor
    ? OUTFIT_COLORS.find((c) => c.id === custom.outfitColor)?.hex
    : undefined;
  const hairHex = custom.hairColor
    ? HAIR_COLORS.find((c) => c.id === custom.hairColor)?.hex
    : undefined;
  return {
    ...base,
    bodyColor: outfitHex ?? base.bodyColor,
    hairColor: hairHex ?? base.hairColor,
    accessory: custom.accessory ?? base.accessory,
  };
}

export function sanitizeAvatarCustom(raw: unknown): AvatarCustomization | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const out: AvatarCustomization = {};
  if (
    typeof obj.outfitColor === 'string' &&
    (OUTFIT_COLOR_IDS as readonly string[]).includes(obj.outfitColor)
  ) {
    out.outfitColor = obj.outfitColor as OutfitColorId;
  }
  if (
    typeof obj.hairColor === 'string' &&
    (HAIR_COLOR_IDS as readonly string[]).includes(obj.hairColor)
  ) {
    out.hairColor = obj.hairColor as HairColorId;
  }
  if (
    typeof obj.accessory === 'string' &&
    (ACCESSORY_IDS as readonly string[]).includes(obj.accessory)
  ) {
    out.accessory = obj.accessory as AvatarAccessory;
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function pickRandomAvatarId(): AvatarId {
  const index = Math.floor(Math.random() * AVATAR_IDS.length);
  return AVATAR_IDS[index] ?? 'sprout';
}

export const NAME_COLORS = [
  { id: 'default', label: 'Classic', hex: '#f8fafc' },
  { id: 'amber', label: 'Gold', hex: '#fde68a' },
  { id: 'mint', label: 'Mint', hex: '#86efac' },
  { id: 'sky', label: 'Sky', hex: '#7dd3fc' },
  { id: 'rose', label: 'Rose', hex: '#fda4af' },
  { id: 'lavender', label: 'Lavender', hex: '#d8b4fe' },
] as const;

export type NameColorId = (typeof NAME_COLORS)[number]['id'];

export const NAME_COLOR_IDS = NAME_COLORS.map((c) => c.id) as [
  NameColorId,
  ...NameColorId[],
];

export function isValidNameColorId(value: string): value is NameColorId {
  return (NAME_COLOR_IDS as readonly string[]).includes(value);
}

export function getNameColorHex(
  id: NameColorId | undefined,
  provider?: 'discord' | 'guest' | 'npc'
): string {
  if (!id || id === 'default') {
    if (provider === 'discord') return '#c7d2fe';
    if (provider === 'npc') return '#fde68a';
    return '#f8fafc';
  }
  return NAME_COLORS.find((c) => c.id === id)?.hex ?? '#f8fafc';
}
