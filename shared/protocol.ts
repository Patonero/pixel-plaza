import { z } from 'zod';
import {
  ACCESSORY_IDS,
  AVATAR_IDS,
  HAIR_COLOR_IDS,
  NAME_COLOR_IDS,
  OUTFIT_COLOR_IDS,
  type AvatarCustomization,
  type AvatarId,
  type NameColorId,
} from './avatars.js';
import { ROOM_IDS, type RoomId } from './world.js';
import type { PlayerEconomyState, PocketItemId, TreatKind } from './economy.js';

export const AvatarCustomSchema = z
  .object({
    outfitColor: z.enum(OUTFIT_COLOR_IDS).optional(),
    hairColor: z.enum(HAIR_COLOR_IDS).optional(),
    accessory: z.enum(ACCESSORY_IDS).optional(),
  })
  .nullable();

export type Direction = 'up' | 'down' | 'left' | 'right';
export type ChatScope = 'room' | 'nearby';

export const EMOTES = [
  { id: 'wave', emoji: '👋', label: 'Wave', shortcut: '1' },
  { id: 'heart', emoji: '❤️', label: 'Heart', shortcut: '2' },
  { id: 'laugh', emoji: '😂', label: 'Haha', shortcut: '3' },
  { id: 'sparkle', emoji: '✨', label: 'Vibe', shortcut: '4' },
  { id: 'party', emoji: '🎉', label: 'Party', shortcut: '5' },
] as const;

export type EmoteId = (typeof EMOTES)[number]['id'];

export const EMOTE_IDS = EMOTES.map((e) => e.id) as [EmoteId, ...EmoteId[]];

export const JUKEBOX_TRACKS = [
  { id: 'off', label: 'Off' },
  { id: 'cafe-breeze', label: 'Café Breeze' },
  { id: 'twilight-synth', label: 'Twilight Synth' },
  { id: 'rainy-study', label: 'Rainy Study' },
] as const;

export type JukeboxTrackId = (typeof JUKEBOX_TRACKS)[number]['id'];

export const JUKEBOX_TRACK_IDS = JUKEBOX_TRACKS.map((t) => t.id) as [
  JukeboxTrackId,
  ...JukeboxTrackId[],
];

export interface ArcadeScoreEntry {
  username: string;
  score: number;
  updatedAt: number;
}

export interface FriendEntry {
  friendId: string;
  username: string;
  avatarId: AvatarId;
  online: boolean;
  roomId?: RoomId;
  roomName?: string;
  x?: number;
  y?: number;
}

export interface GuestbookEntry {
  id: string;
  roomId: RoomId;
  username: string;
  avatarId: AvatarId;
  note: string;
  sticker: '☕' | '⭐' | '🌸';
  createdAt: number;
}

export function getEmoteEmoji(id: EmoteId): string {
  return EMOTES.find((e) => e.id === id)?.emoji ?? '👋';
}

export interface AuthUser {
  id: string;
  username: string;
  provider: 'discord' | 'guest';
  discordAvatarUrl?: string | null;
  avatarId: AvatarId;
  avatarCustom?: AvatarCustomization | null;
  statusText?: string | null;
  nameColor?: NameColorId;
}

/** Persistent accounts eligible for durable social graph features (Friends, Trades, Clubs). */
export function isPersistentProvider(provider: 'discord' | 'guest' | 'npc'): boolean {
  return provider === 'discord';
}

export function isPersistentAccountId(id: string): boolean {
  const base = id.split('#')[0] ?? id;
  return base.startsWith('discord-') && base.length > 'discord-'.length;
}

export interface RoomCelebrationState {
  wishedBy: string;
  endsAt: number;
}

export interface TreatGiftEvent {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  treat: TreatKind;
  timestamp: number;
}

export interface PlayerState {
  id: string;
  username: string;
  provider: 'discord' | 'guest' | 'npc';
  discordAvatarUrl?: string | null;
  avatarId: AvatarId;
  avatarCustom?: AvatarCustomization | null;
  statusText?: string | null;
  nameColor?: NameColorId;
  heldItemId?: PocketItemId | null;
  x: number;
  y: number;
  facing: Direction;
  seated?: boolean;
  lastMessage?: {
    text: string;
    timestamp: number;
    scope?: ChatScope;
  } | null;
  lastEmote?: {
    emote: EmoteId;
    timestamp: number;
  } | null;
}

export interface RoomSummary {
  id: RoomId;
  name: string;
  tagline: string;
  onlineCount: number;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  username: string;
  provider: 'discord' | 'guest' | 'npc';
  avatarId: AvatarId;
  text: string;
  scope?: ChatScope;
  timestamp: number;
}

export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('move'),
    x: z.number().finite(),
    y: z.number().finite(),
    facing: z.enum(['up', 'down', 'left', 'right']),
    seated: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('chat'),
    text: z.string().trim().min(1).max(160),
    scope: z.enum(['room', 'nearby']).optional(),
  }),
  z.object({
    type: z.literal('emote'),
    emote: z.enum(EMOTE_IDS),
  }),
  z.object({
    type: z.literal('avatar'),
    avatarId: z.enum(AVATAR_IDS),
  }),
  z.object({
    type: z.literal('profile'),
    statusText: z.string().trim().max(40).optional(),
    nameColor: z.enum(NAME_COLOR_IDS).optional(),
    avatarCustom: AvatarCustomSchema.optional(),
  }),
  z.object({
    type: z.literal('switch_room'),
    roomId: z.enum(ROOM_IDS),
    spawnX: z.number().finite().optional(),
    spawnY: z.number().finite().optional(),
  }),
  z.object({
    type: z.literal('jukebox'),
    track: z.enum(JUKEBOX_TRACK_IDS),
  }),
  z.object({
    type: z.literal('arcade_score'),
    score: z.number().int().min(0).max(999),
  }),
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export interface PlayerMoveDelta {
  id: string;
  x: number;
  y: number;
  facing: Direction;
  seated?: boolean;
}

export type ServerMessage =
  | {
    type: 'welcome';
    roomId: RoomId;
    roomName: string;
    selfId: string;
    players: PlayerState[];
    chatHistory: ChatMessage[];
    rooms: RoomSummary[];
    jukeboxTrack?: JukeboxTrackId;
    arcadeHighScores?: ArcadeScoreEntry[];
    celebration?: RoomCelebrationState | null;
  }
  | {
    type: 'rooms_update';
    rooms: RoomSummary[];
  }
  | {
    type: 'room_jukebox';
    track: JukeboxTrackId;
    changedBy: string;
  }
  | {
    type: 'arcade_leaderboard';
    scores: ArcadeScoreEntry[];
  }
  | {
    type: 'player_join';
    player: PlayerState;
  }
  | {
    type: 'player_leave';
    id: string;
  }
  | {
    type: 'player_move';
    id: string;
    x: number;
    y: number;
    facing: Direction;
    seated?: boolean;
  }
  | {
    type: 'player_moves';
    moves: PlayerMoveDelta[];
  }
  | {
    type: 'player_avatar';
    id: string;
    avatarId: AvatarId;
  }
  | {
    type: 'player_profile';
    id: string;
    statusText: string | null;
    nameColor: NameColorId;
    avatarCustom?: AvatarCustomization | null;
  }
  | {
    type: 'chat';
    message: ChatMessage;
  }
  | {
    type: 'emote';
    id: string;
    emote: EmoteId;
    timestamp: number;
  }
  | {
    type: 'player_held_item';
    id: string;
    heldItemId: PocketItemId | null;
  }
  | {
    type: 'economy_update';
    economy: PlayerEconomyState;
    toast?: string;
  }
  | {
    type: 'room_celebration';
    celebration: RoomCelebrationState;
  }
  | {
    type: 'treat_gifted';
    event: TreatGiftEvent;
  }
  | {
    type: 'error';
    message: string;
  };
