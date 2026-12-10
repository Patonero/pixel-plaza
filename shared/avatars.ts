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
  | 'sprout-leaf'
  | 'star-visor'
  | 'cat-beanie'
  | 'goggles'
  | 'glasses'
  | 'headphones';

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
