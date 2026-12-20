export const AVATAR_IDS = [
  'sprout',
  'cosmo',
  'mochi',
  'cinder',
  'breeze',
  'pixel',
] as const;

export type AvatarId = (typeof AVATAR_IDS)[number];

export const HEAD_ACCESSORY_OPTIONS = [
  { id: 'none', label: 'None' },
  { id: 'sprout-leaf', label: 'Sprout' },
  { id: 'cat-beanie', label: 'Beanie' },
  { id: 'headphones', label: 'Audio' },
  { id: 'wizard-hat', label: 'Wizard' },
  { id: 'cowboy-hat', label: 'Cowboy' },
  { id: 'tricorne', label: 'Pirate' },
  { id: 'viking-helmet', label: 'Viking' },
  { id: 'royal-crown', label: 'Crown' },
  { id: 'propeller-beanie', label: 'Propeller' },
  { id: 'knight-helmet', label: 'Knight' },
  { id: 'miner-helmet', label: 'Miner' },
  { id: 'chef-toque', label: 'Chef' },
  { id: 'straw-hat', label: 'Straw' },
  { id: 'ninja-bandana', label: 'Ninja' },
  { id: 'top-hat', label: 'Top Hat' },
  { id: 'detective-cap', label: 'Detective' },
  { id: 'astronaut-helmet', label: 'Astronaut' },
  { id: 'santa-hat', label: 'Santa' },
  { id: 'police-cap', label: 'Police' },
] as const;
export type HeadAccessory = (typeof HEAD_ACCESSORY_OPTIONS)[number]['id'];
export const HEAD_ACCESSORY_IDS = HEAD_ACCESSORY_OPTIONS.map((a) => a.id) as [
  HeadAccessory,
  ...HeadAccessory[],
];

export const FACE_ACCESSORY_OPTIONS = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'goggles', label: 'Goggles' },
  { id: 'star-visor', label: 'Visor' },
  { id: 'shades', label: 'Shades' },
  { id: 'pixel-shades', label: 'Pixel' },
  { id: 'star-shades', label: 'Stars' },
  { id: 'monocle', label: 'Monocle' },
  { id: 'eye-patch', label: 'Eye Patch' },
  { id: 'cyber-visor', label: 'Cyber' },
  { id: 'heart-shades', label: 'Hearts' },
  { id: 'aviators', label: 'Aviators' },
  { id: 'mustache', label: 'Mustache' },
  { id: 'nose-bandaid', label: 'Band-Aid' },
  { id: '3d-glasses', label: '3D' },
  { id: 'hero-mask', label: 'Hero Mask' },
  { id: 'swim-goggles', label: 'Swim' },
  { id: 'clown-nose', label: 'Clown Nose' },
  { id: 'rosy-blush', label: 'Blush' },
  { id: 'bushy-beard', label: 'Beard' },
] as const;
export type FaceAccessory = (typeof FACE_ACCESSORY_OPTIONS)[number]['id'];
export const FACE_ACCESSORY_IDS = FACE_ACCESSORY_OPTIONS.map((a) => a.id) as [
  FaceAccessory,
  ...FaceAccessory[],
];

/** Pre-P4.2 single accessory slot; accepted on input and migrated by sanitizeAvatarCustom. */
export const LEGACY_ACCESSORY_IDS = [
  'none',
  'sprout-leaf',
  'star-visor',
  'cat-beanie',
  'goggles',
  'glasses',
  'headphones',
] as const;

export const TOP_STYLE_OPTIONS = [
  { id: 'tee', label: 'Tee' },
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'overalls', label: 'Overalls' },
  { id: 'vest', label: 'Vest' },
  { id: 'adventurer-vest', label: 'Adventurer' },
  { id: 'hawaiian-shirt', label: 'Hawaiian' },
  { id: 'royal-cape', label: 'Royal' },
  { id: 'space-suit', label: 'Space' },
  { id: 'pirate-vest', label: 'Pirate' },
  { id: 'hazmat-suit', label: 'Hazmat' },
  { id: 'superhero-suit', label: 'Superhero' },
  { id: 'wizard-robe', label: 'Robe' },
  { id: 'leather-jacket', label: 'Leather' },
  { id: 'suspenders', label: 'Suspenders' },
  { id: 'chef-coat', label: 'Chef' },
  { id: 'ninja-gi', label: 'Ninja' },
  { id: 'football-jersey', label: 'Jersey' },
  { id: 'camo-fatigues', label: 'Camo' },
] as const;
export type TopStyle = (typeof TOP_STYLE_OPTIONS)[number]['id'];
export const TOP_STYLE_IDS = TOP_STYLE_OPTIONS.map((a) => a.id) as [TopStyle, ...TopStyle[]];

/** Main fabric of a top while the player has no outfit colour (#183). Older tops keep the preset colour. */
export const TOP_SIGNATURE_COLORS: Partial<Record<TopStyle, string>> = {
  'adventurer-vest': '#8a6d3b',
  'hawaiian-shirt': '#ef4444',
  'royal-cape': '#b91c1c',
  'space-suit': '#e2e8f0',
  'pirate-vest': '#6b3f22',
  'hazmat-suit': '#facc15',
  'superhero-suit': '#2563eb',
  'wizard-robe': '#6d28d9',
  'leather-jacket': '#1f2937',
  suspenders: '#f1f5f9',
  'chef-coat': '#f8fafc',
  'ninja-gi': '#1e293b',
  'football-jersey': '#15803d',
  'camo-fatigues': '#5b6b3a',
};

export const BACK_ITEM_OPTIONS = [
  { id: 'none', label: 'None' },
  { id: 'cape', label: 'Cape' },
  { id: 'wings', label: 'Wings' },
  { id: 'satchel', label: 'Satchel' },
  { id: 'backpack', label: 'Pack' },
] as const;
export type BackItem = (typeof BACK_ITEM_OPTIONS)[number]['id'];
export const BACK_ITEM_IDS = BACK_ITEM_OPTIONS.map((a) => a.id) as [BackItem, ...BackItem[]];

// Hue order. Saved looks store the ids, so never rename one.
export const OUTFIT_COLORS = [
  { id: 'blush', label: 'Blush', hex: '#fbcfe8' },
  { id: 'rose', label: 'Rose', hex: '#fb7185' },
  { id: 'fuchsia', label: 'Fuchsia', hex: '#ec4899' },
  { id: 'ruby', label: 'Ruby', hex: '#dc2626' },
  { id: 'maroon', label: 'Maroon', hex: '#7f1d1d' },
  { id: 'orange', label: 'Orange', hex: '#f97316' },
  { id: 'peach', label: 'Peach', hex: '#fdba74' },
  { id: 'amber', label: 'Amber', hex: '#f59e0b' },
  { id: 'sunny', label: 'Sunny', hex: '#facc15' },
  { id: 'cream', label: 'Cream', hex: '#fef3c7' },
  { id: 'khaki', label: 'Khaki', hex: '#c2a878' },
  { id: 'cocoa', label: 'Cocoa', hex: '#78350f' },
  { id: 'olive', label: 'Olive', hex: '#657a35' },
  { id: 'lime', label: 'Lime', hex: '#a3e635' },
  { id: 'emerald', label: 'Sage', hex: '#4ade80' },
  { id: 'forest', label: 'Forest', hex: '#15803d' },
  { id: 'mint', label: 'Mint', hex: '#99f6e4' },
  { id: 'teal', label: 'Teal', hex: '#14b8a6' },
  { id: 'sky', label: 'Sky', hex: '#38bdf8' },
  { id: 'cobalt', label: 'Cobalt', hex: '#2563eb' },
  { id: 'navy', label: 'Navy', hex: '#1e3a8a' },
  { id: 'indigo', label: 'Indigo', hex: '#6366f1' },
  { id: 'lavender', label: 'Lavender', hex: '#c4b5fd' },
  { id: 'violet', label: 'Violet', hex: '#a855f7' },
  { id: 'plum', label: 'Plum', hex: '#6b21a8' },
  { id: 'white', label: 'White', hex: '#f8fafc' },
  { id: 'silver', label: 'Silver', hex: '#cbd5e1' },
  { id: 'slate', label: 'Ink', hex: '#475569' },
  { id: 'black', label: 'Black', hex: '#1e293b' },
] as const;

export type OutfitColorId = (typeof OUTFIT_COLORS)[number]['id'];
export const OUTFIT_COLOR_IDS = OUTFIT_COLORS.map((c) => c.id) as [
  OutfitColorId,
  ...OutfitColorId[],
];

export const HAIR_STYLE_OPTIONS = [
  { id: 'classic', label: 'Classic' },
  { id: 'spiky', label: 'Spiky' },
  { id: 'afro', label: 'Afro' },
  { id: 'bob', label: 'Bob' },
  { id: 'mohawk', label: 'Mohawk' },
  { id: 'twin-buns', label: 'Twin Buns' },
  { id: 'pompadour', label: 'Pompadour' },
  { id: 'long-wavy', label: 'Long Wavy' },
  { id: 'ponytail', label: 'Ponytail' },
  { id: 'curly-top', label: 'Curly' },
  { id: 'pigtails', label: 'Pigtails' },
  { id: 'side-sweep', label: 'Side Sweep' },
  { id: 'bowl-cut', label: 'Bowl' },
  { id: 'braids', label: 'Braids' },
  { id: 'bedhead', label: 'Bedhead' },
  { id: 'buzz-cut', label: 'Buzz' },
  { id: 'top-knot', label: 'Top Knot' },
] as const;
export type HairStyle = (typeof HAIR_STYLE_OPTIONS)[number]['id'];
export const HAIR_STYLE_IDS = HAIR_STYLE_OPTIONS.map((a) => a.id) as [HairStyle, ...HairStyle[]];

export const HAIR_COLORS = [
  { id: 'chestnut', label: 'Chestnut', hex: '#5c4033' },
  { id: 'midnight', label: 'Midnight', hex: '#1e1b4b' },
  { id: 'auburn', label: 'Auburn', hex: '#7c2d12' },
  { id: 'espresso', label: 'Espresso', hex: '#451a03' },
  { id: 'blonde', label: 'Honey', hex: '#d97706' },
  { id: 'silver', label: 'Frost', hex: '#cbd5e1' },
  { id: 'crimson', label: 'Crimson', hex: '#dc2626' },
  { id: 'ginger', label: 'Ginger', hex: '#ea580c' },
  { id: 'sakura', label: 'Sakura', hex: '#f472b6' },
  { id: 'platinum', label: 'Sunlit', hex: '#facc15' },
  { id: 'ice', label: 'Ice Blue', hex: '#bae6fd' },
  { id: 'sky', label: 'Sky', hex: '#38bdf8' },
  { id: 'cobalt', label: 'Cobalt', hex: '#2563eb' },
  { id: 'mint', label: 'Mint', hex: '#5eead4' },
  { id: 'matcha', label: 'Matcha', hex: '#4ade80' },
  { id: 'lavender', label: 'Lavender', hex: '#c4b5fd' },
  { id: 'amethyst', label: 'Amethyst', hex: '#9333ea' },
  { id: 'orchid', label: 'Orchid', hex: '#e879f9' },
  { id: 'peach', label: 'Peach', hex: '#fdba74' },
  { id: 'pearl', label: 'Pearl', hex: '#f8fafc' },
] as const;

export type HairColorId = (typeof HAIR_COLORS)[number]['id'];
export const HAIR_COLOR_IDS = HAIR_COLORS.map((c) => c.id) as [
  HairColorId,
  ...HairColorId[],
];

// Light to deep; the first six are the preset skins (#183)
export const SKIN_TONES = [
  { id: 'tone-01', label: '01', hex: '#ffedd5' },
  { id: 'tone-02', label: '02', hex: '#fde6c4' },
  { id: 'tone-03', label: '03', hex: '#f5d0b5' },
  { id: 'tone-04', label: '04', hex: '#f1d2b6' },
  { id: 'tone-05', label: '05', hex: '#e5b887' },
  { id: 'tone-06', label: '06', hex: '#d9a477' },
  { id: 'tone-07', label: '07', hex: '#c68a5e' },
  { id: 'tone-08', label: '08', hex: '#a86b42' },
  { id: 'tone-09', label: '09', hex: '#8a5230' },
  { id: 'tone-10', label: '10', hex: '#6b3e26' },
  { id: 'tone-11', label: '11', hex: '#4a2c1d' },
  { id: 'tone-12', label: '12', hex: '#352017' },
] as const;

export type SkinToneId = (typeof SKIN_TONES)[number]['id'];
export const SKIN_TONE_IDS = SKIN_TONES.map((c) => c.id) as [SkinToneId, ...SkinToneId[]];

export interface AvatarCustomization {
  skinTone?: SkinToneId;
  outfitColor?: OutfitColorId;
  hairColor?: HairColorId;
  hairStyle?: HairStyle;
  topStyle?: TopStyle;
  backItem?: BackItem;
  headAccessory?: HeadAccessory;
  faceAccessory?: FaceAccessory;
}

export interface AvatarPreset {
  id: AvatarId;
  name: string;
  vibe: string;
  bodyColor: string;
  accentColor: string;
  skinColor: string;
  hairColor: string;
  hairStyle: HairStyle;
  shoeColor: string;
  topStyle: TopStyle;
  backItem: BackItem;
  headAccessory: HeadAccessory;
  faceAccessory: FaceAccessory;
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
    hairStyle: 'classic',
    shoeColor: '#3f6212',
    topStyle: 'tee',
    backItem: 'none',
    headAccessory: 'sprout-leaf',
    faceAccessory: 'none',
  },
  {
    id: 'cosmo',
    name: 'Cosmo',
    vibe: 'Star hopper',
    bodyColor: '#6366f1',
    accentColor: '#38bdf8',
    skinColor: '#f1d2b6',
    hairColor: '#1e1b4b',
    hairStyle: 'classic',
    shoeColor: '#0ea5e9',
    topStyle: 'tee',
    backItem: 'none',
    headAccessory: 'none',
    faceAccessory: 'star-visor',
  },
  {
    id: 'mochi',
    name: 'Mochi',
    vibe: 'Café regular',
    bodyColor: '#fb7185',
    accentColor: '#fff1f2',
    skinColor: '#ffedd5',
    hairColor: '#7c2d12',
    hairStyle: 'classic',
    shoeColor: '#9f1239',
    topStyle: 'tee',
    backItem: 'none',
    headAccessory: 'cat-beanie',
    faceAccessory: 'none',
  },
  {
    id: 'cinder',
    name: 'Cinder',
    vibe: 'Campfire scout',
    bodyColor: '#f59e0b',
    accentColor: '#fef3c7',
    skinColor: '#e5b887',
    hairColor: '#451a03',
    hairStyle: 'classic',
    shoeColor: '#78350f',
    topStyle: 'tee',
    backItem: 'none',
    headAccessory: 'none',
    faceAccessory: 'goggles',
  },
  {
    id: 'breeze',
    name: 'Breeze',
    vibe: 'Bookish chill',
    bodyColor: '#38bdf8',
    accentColor: '#a7f3d0',
    skinColor: '#d9a477',
    hairColor: '#1e293b',
    hairStyle: 'classic',
    shoeColor: '#0369a1',
    topStyle: 'tee',
    backItem: 'none',
    headAccessory: 'none',
    faceAccessory: 'glasses',
  },
  {
    id: 'pixel',
    name: 'Pixel',
    vibe: 'Arcade night owl',
    bodyColor: '#a855f7',
    accentColor: '#22d3ee',
    skinColor: '#f5d0b5',
    hairColor: '#312e81',
    hairStyle: 'classic',
    shoeColor: '#ec4899',
    topStyle: 'tee',
    backItem: 'none',
    headAccessory: 'headphones',
    faceAccessory: 'none',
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
  const signatureHex = custom.topStyle ? TOP_SIGNATURE_COLORS[custom.topStyle] : undefined;
  const skinHex = custom.skinTone
    ? SKIN_TONES.find((c) => c.id === custom.skinTone)?.hex
    : undefined;
  return {
    ...base,
    skinColor: skinHex ?? base.skinColor,
    bodyColor: outfitHex ?? signatureHex ?? base.bodyColor,
    hairColor: hairHex ?? base.hairColor,
    hairStyle: custom.hairStyle ?? base.hairStyle,
    topStyle: custom.topStyle ?? base.topStyle,
    backItem: custom.backItem ?? base.backItem,
    headAccessory: custom.headAccessory ?? base.headAccessory,
    faceAccessory: custom.faceAccessory ?? base.faceAccessory,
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
  if (isOneOf(obj.skinTone, SKIN_TONE_IDS)) out.skinTone = obj.skinTone;
  if (isOneOf(obj.hairStyle, HAIR_STYLE_IDS)) out.hairStyle = obj.hairStyle;
  if (isOneOf(obj.topStyle, TOP_STYLE_IDS)) out.topStyle = obj.topStyle;
  if (isOneOf(obj.backItem, BACK_ITEM_IDS)) out.backItem = obj.backItem;
  if (isOneOf(obj.headAccessory, HEAD_ACCESSORY_IDS)) out.headAccessory = obj.headAccessory;
  if (isOneOf(obj.faceAccessory, FACE_ACCESSORY_IDS)) out.faceAccessory = obj.faceAccessory;
  // Legacy single slot: only pre-P4.2 ids migrate; 'none' cleared both slots.
  const legacy = obj.accessory;
  if (isOneOf(legacy, LEGACY_ACCESSORY_IDS)) {
    if (legacy === 'none') {
      out.headAccessory ??= 'none';
      out.faceAccessory ??= 'none';
    } else if (isOneOf(legacy, HEAD_ACCESSORY_IDS)) {
      out.headAccessory ??= legacy;
    } else if (isOneOf(legacy, FACE_ACCESSORY_IDS)) {
      out.faceAccessory ??= legacy;
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

function isOneOf<T extends string>(value: unknown, ids: readonly T[]): value is T {
  return typeof value === 'string' && (ids as readonly string[]).includes(value);
}

/** Randomizes every cosmetic slot except skin, which is kept; the base avatar id stays with the caller. */
export function randomAvatarCustom(
  rng: () => number = Math.random,
  skinTone?: SkinToneId
): AvatarCustomization {
  const pick = <T>(ids: readonly T[]): T => ids[Math.floor(rng() * ids.length) % ids.length]!;
  return {
    outfitColor: pick(OUTFIT_COLOR_IDS),
    hairColor: pick(HAIR_COLOR_IDS),
    hairStyle: pick(HAIR_STYLE_IDS),
    topStyle: pick(TOP_STYLE_IDS),
    backItem: pick(BACK_ITEM_IDS),
    headAccessory: pick(HEAD_ACCESSORY_IDS),
    faceAccessory: pick(FACE_ACCESSORY_IDS),
    ...(skinTone && { skinTone }),
  };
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
