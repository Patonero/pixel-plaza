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

/** Leading word boundary only, so inflections ("fucking") match but "Scunthorpe" does not.
 *  Letters may be split by spaces or punctuation ("f u c k", "s.h.i.t"). */
export function termsRegex(terms: readonly string[]): RegExp {
  return new RegExp(`\\b(${terms.map((t) => t.split('').join('[\\s._*-]*')).join('|')})[a-z]*`, 'gi');
}

export function maskTerms(text: string, regex: RegExp): string {
  return text.replace(regex, (match) => '*'.repeat(match.length));
}

const BLOCKED_REGEX = termsRegex(BLOCKED_TERMS);
/** Masks every blocked term; chat runs through this client-side while Language Filter is on (#194). */
export function maskProfanity(text: string): string {
  return maskTerms(text, BLOCKED_REGEX);
}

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

/** Trim outer whitespace; internal spaces are rejected by usernameError. */
export function normalizeUsername(raw: string): string {
  return raw.trim();
}

/** Convert an external/legacy name into a valid charset seed (spaces -> _, strip disallowed, cap length). */
export function sanitizeUsernameSeed(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9_\-\s]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, USERNAME_MAX);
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
  if (!/^[A-Za-z0-9_-]+$/.test(name)) return 'Letters, numbers, - _';
  const squashed = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!squashed) return 'Letters, numbers, - _';
  if (hasBlockedTerm(name)) return 'Not allowed';
  if (RESERVED_NAMES.includes(squashed)) return 'Name reserved';
  return null;
}
