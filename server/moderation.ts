import { maskProfanity } from '../shared/names.js';

export const MAX_HUMANS_PER_ROOM = 40;

const ZERO_WIDTH = /[\u00AD\u200B-\u200F\u2060-\u2064\uFEFF]/g;

/** Chat and whispers: normalized only; profanity is masked client-side by the Language Filter (#194). */
export function normalizeChatText(input: string): string {
  return input.normalize('NFKC').replace(ZERO_WIDTH, '').replace(/\s+/g, ' ').trim();
}

/** Persistent/profile text (status, club names, notes, titles): masks every blocked term. */
export function sanitizeChatText(input: string): string {
  return maskProfanity(normalizeChatText(input));
}
