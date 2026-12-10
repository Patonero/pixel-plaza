export const MAX_HUMANS_PER_ROOM = 40;

const BLOCKED_TERMS = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'cunt',
  'dickhead',
  'slut',
  'whore',
];

const PROFANITY_REGEX = new RegExp(`\\b(${BLOCKED_TERMS.join('|')})\\b`, 'gi');

export function sanitizeChatText(input: string): string {
  const collapsed = input.replace(/\s+/g, ' ').trim();
  return collapsed.replace(PROFANITY_REGEX, (match) => '*'.repeat(match.length));
}
