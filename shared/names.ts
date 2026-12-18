export const BLOCKED_TERMS = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'cunt',
  'dickhead',
  'slut',
  'whore',
] as const;

const RESERVED_NAMES = [
  'lyra',
  'orion',
  'bram',
  'clover',
  'captreed',
  'reed',
  'sora',
  'fern',
  'rowan',
  'milo',
  'pip',
  'nova',
  'admin',
  'administrator',
  'moderator',
  'mod',
  'pixelplaza',
  'system',
];

export const USERNAME_MIN = 2;
export const USERNAME_MAX = 20;

/** Trim and collapse whitespace. */
export function normalizeUsername(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

/** Substring match: names and tags have no word boundaries to hide behind ("xXfuckXx"). */
export function hasBlockedTerm(text: string): boolean {
  const squashed = text.toLowerCase().replace(/[^a-z0-9]/g, '');
  return BLOCKED_TERMS.some((t) => squashed.includes(t));
}

/** Error label for a player-chosen name, or null when the name is valid. Expects a normalized name. */
export function usernameError(name: string): string | null {
  if (name.length < USERNAME_MIN) return 'Too short';
  if (name.length > USERNAME_MAX) return 'Too long';
  if (!/^[A-Za-z0-9_\- ]+$/.test(name)) return 'Letters, numbers, - _';
  const squashed = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!squashed) return 'Letters, numbers, - _';
  if (hasBlockedTerm(name)) return 'Not allowed';
  if (RESERVED_NAMES.includes(squashed)) return 'Name reserved';
  return null;
}
