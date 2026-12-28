/** Emotes; a leaf module so mapSchema can use the ids without an import cycle (#364). */
export const EMOTES = [
  { id: 'wave', emoji: '👋', label: 'Wave', shortcut: '1' },
  { id: 'heart', emoji: '❤️', label: 'Heart', shortcut: '2' },
  { id: 'laugh', emoji: '😂', label: 'Haha', shortcut: '3' },
  { id: 'sparkle', emoji: '✨', label: 'Vibe', shortcut: '4' },
  { id: 'party', emoji: '🎉', label: 'Party', shortcut: '5' },
] as const;

export type EmoteId = (typeof EMOTES)[number]['id'];

export const EMOTE_IDS = EMOTES.map((e) => e.id) as [EmoteId, ...EmoteId[]];
