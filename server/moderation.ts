import { BLOCKED_TERMS, SEVERE_TERMS, maskTerms, termsRegex } from '../shared/names.js';

export const MAX_HUMANS_PER_ROOM = 40;

const BLOCKED_REGEX = termsRegex(BLOCKED_TERMS);
const SEVERE_REGEX = termsRegex(SEVERE_TERMS);
const ZERO_WIDTH = /[\u00AD\u200B-\u200F\u2060-\u2064\uFEFF]/g;

function normalizeText(input: string): string {
  return input.normalize('NFKC').replace(ZERO_WIDTH, '').replace(/\s+/g, ' ').trim();
}

/** Persistent/profile text (status, club names, notes, titles): masks every blocked term. */
export function sanitizeChatText(input: string): string {
  return maskTerms(normalizeText(input), BLOCKED_REGEX);
}

/** Chat and whispers: masks severe terms only; mild profanity is masked client-side (#194). */
export function sanitizeChatMessage(input: string): string {
  return maskTerms(normalizeText(input), SEVERE_REGEX);
}
