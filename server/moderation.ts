import { BLOCKED_TERMS } from '../shared/names.js';

export const MAX_HUMANS_PER_ROOM = 40;

// Leading word boundary only, so inflections ("fucking") match but "Scunthorpe" does not.
// Letters may be split by spaces or punctuation ("f u c k", "s.h.i.t").
const PROFANITY_REGEX = new RegExp(
  `\\b(${BLOCKED_TERMS.map((t) => t.split('').join('[\\s._*-]*')).join('|')})[a-z]*`,
  'gi'
);
const ZERO_WIDTH = /[\u00AD\u200B-\u200F\u2060-\u2064\uFEFF]/g;

export function sanitizeChatText(input: string): string {
  const collapsed = input.normalize('NFKC').replace(ZERO_WIDTH, '').replace(/\s+/g, ' ').trim();
  return collapsed.replace(PROFANITY_REGEX, (match) => '*'.repeat(match.length));
}
