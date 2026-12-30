import { z } from 'zod';
import {
  AVATAR_IDS,
  BACK_ITEM_IDS,
  FACE_ACCESSORY_IDS,
  HEAD_ACCESSORY_IDS,
  LEGACY_ACCESSORY_IDS,
  TOP_STYLE_IDS,
  HAIR_COLOR_IDS,
  HAIR_STYLE_IDS,
  NAME_COLOR_IDS,
  OUTFIT_COLOR_IDS,
  SKIN_TONE_IDS,
  type AvatarCustomization,
  type AvatarId,
  type NameColorId,
} from './avatars.js';
import { isValidRoomId, type RoomId } from './world.js';
import type { MapFile } from './mapSchema.js';
import { RUN_BUFF_IDS } from './dungeons.js';
import {
  LOFT_DOORS,
  LoftLayoutSchema,
  type LoftState,
  type OpenLoftEntry,
} from './lofts.js';
import { FISHING_ROD_IDS, type FishingRodId } from './codex.js';
import {
  BREW_RECIPE_IDS,
  JAM_INSTRUMENT_IDS,
  type BrewCompletedEvent,
  type BrewStationState,
  type JamNoteEvent,
} from './activities.js';
import {
  ARCADE_GAME_IDS,
  DUEL_ELEMENTS,
  type ArcadeGameId,
  type SketchSessionState,
  type SketchStrokeSegment,
  type TabletopSessionState,
  type TileFlipState,
} from './minigames.js';
import {
  DIFFICULTY_IDS,
  DUNGEON_IDS,
  GEAR_SLOTS,
  STANCE_IDS,
  type CombatProgressionState,
  type CombatSnapshotState,
  type CombatVfxEvent,
  type DifficultyId,
  type DungeonId,
  type DungeonRunState,
} from './combat.js';
import {
  ClubGridLayoutSchema,
  type ClubBadge,
  type ClubLoungeState,
} from './clubs.js';
import {
  POCKET_ITEM_IDS,
  STALL_MAX_LISTINGS,
  STALL_MAX_PRICE,
  STALL_MIN_PRICE,
  TRADE_MAX_ITEMS,
  TRADE_MAX_SUNBEAMS,
  type PlayerEconomyState,
  type PocketItemId,
  type PocketSlot,
  type TreatKind,
} from './economy.js';

/** WebSocket close code: the same account connected from another tab or device (#80). The client must not auto-reconnect. */
export const WS_CLOSE_REPLACED = 4001;
/** The session was revoked (logout elsewhere, kick); do not reconnect */
export const WS_CLOSE_SIGNED_OUT = 4002;

export const AvatarCustomSchema = z
  .object({
    skinTone: z.enum(SKIN_TONE_IDS).optional(),
    outfitColor: z.enum(OUTFIT_COLOR_IDS).optional(),
    hairColor: z.enum(HAIR_COLOR_IDS).optional(),
    hairStyle: z.enum(HAIR_STYLE_IDS).optional(),
    topStyle: z.enum(TOP_STYLE_IDS).optional(),
    backItem: z.enum(BACK_ITEM_IDS).optional(),
    headAccessory: z.enum(HEAD_ACCESSORY_IDS).optional(),
    faceAccessory: z.enum(FACE_ACCESSORY_IDS).optional(),
    /** Legacy pre-P4.2 slot from older clients; sanitizeAvatarCustom migrates it. */
    accessory: z.enum(LEGACY_ACCESSORY_IDS).optional(),
  })
  .nullable();

export type Direction = 'up' | 'down' | 'left' | 'right';
export type ChatScope = 'room' | 'nearby';

import { EMOTES, EMOTE_IDS, type EmoteId } from './emotes.js';
export { EMOTES, EMOTE_IDS, type EmoteId };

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
  gameId?: ArcadeGameId;
  username: string;
  score: number;
  updatedAt: number;
}

/** friend: both added each other. outgoing/incoming: a request one way; no presence until accepted (#84). */
export interface FriendEntry {
  friendId: string;
  username: string;
  avatarId: AvatarId;
  status: 'friend' | 'outgoing' | 'incoming';
  online: boolean;
  roomId?: RoomId;
  roomName?: string;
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

export interface WorldPing {
  id: string;
  fromId: string;
  fromName: string;
  x: number;
  y: number;
  kind: 'alert' | 'enemy';
  targetId?: string;
  createdAt: number;
  expiresAt: number;
}

export interface StallListing {
  id: string;
  itemId: PocketItemId;
  qty: number;
  unitPrice: number;
}

export interface MarketStallState {
  matId: string;
  ownerConnectionId: string;
  ownerUserId: string;
  ownerName: string;
  title: string;
  x: number;
  y: number;
  listings: StallListing[];
  openedAt: number;
}

export interface TradeSideState {
  connectionId: string;
  userId: string;
  username: string;
  items: PocketSlot[];
  sunbeams: number;
  locked: boolean;
  confirmed: boolean;
}

export interface TradeSessionState {
  id: string;
  a: TradeSideState;
  b: TradeSideState;
  updatedAt: number;
}

export interface ClubInviteState {
  clubId: string;
  clubName: string;
  fromName: string;
  expiresAt: number;
}

export interface TradeInviteState {
  tradeId: string;
  fromId: string;
  fromName: string;
}

export interface PartyMemberState {
  userId: string;
  connectionId: string | null;
  username: string;
  avatarId: AvatarId;
  /** Discord account: can be added as a friend */
  persistent: boolean;
  isLeader: boolean;
  online: boolean;
  roomId: RoomId;
  inAdventureZone: boolean;
  hp?: number;
  maxHp?: number;
  fainted?: boolean;
}

export interface PartyState {
  id: string;
  leaderId: string;
  members: PartyMemberState[];
  pendingInvites: Array<{ targetId: string; targetName: string; expiresAt: number }>;
}

export interface PartyInviteState {
  partyId: string;
  fromId: string;
  fromName: string;
  expiresAt: number;
}

export const DUNGEON_ADMIN_CMDS = ['toggle_invuln', 'warp_room', 'clear_room', 'grant_buff', 'dump_state'] as const;
export type DungeonAdminCmd = (typeof DUNGEON_ADMIN_CMDS)[number];

export type SlashCommand =
  | { kind: 'invite'; targetName: string }
  | { kind: 'leave' }
  | { kind: 'admin'; cmd: DungeonAdminCmd; arg?: string }
  | { kind: 'whisper'; targetName: string; text: string }
  | { kind: 'reply'; text: string }
  | { kind: 'error'; message: string };

/** Parse chat slash commands (/inv, /leave, /w, /r, /admin). Returns null for normal chat. */
export function parseSlashCommand(raw: string): SlashCommand | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return null;
  const parts = trimmed.split(/\s+/);
  const cmd = (parts[0] ?? '').toLowerCase();
  if (cmd === '/inv' || cmd === '/invite') {
    if (parts.length === 2 && parts[1]) {
      return { kind: 'invite', targetName: parts[1] };
    }
    return { kind: 'error', message: 'Usage: /inv name' };
  }
  if (cmd === '/leave') {
    if (parts.length === 1) return { kind: 'leave' };
    return { kind: 'error', message: 'Usage: /leave' };
  }
  if (cmd === '/admin') {
    const sub = (parts[1] ?? '').toLowerCase();
    const adminCmd = DUNGEON_ADMIN_CMDS.find((c) => c === sub);
    if (adminCmd && parts.length <= 3) return { kind: 'admin', cmd: adminCmd, ...(parts[2] ? { arg: parts[2] } : {}) };
    return { kind: 'error', message: `Usage: /admin ${DUNGEON_ADMIN_CMDS.join('|')} [arg]` };
  }
  if (cmd === '/w' || cmd === '/whisper') {
    const text = parts.slice(2).join(' ');
    if (parts[1] && text) return { kind: 'whisper', targetName: parts[1], text };
    return { kind: 'error', message: 'Usage: /w name message' };
  }
  if (cmd === '/r') {
    const text = parts.slice(1).join(' ');
    if (text) return { kind: 'reply', text };
    return { kind: 'error', message: 'Usage: /r message' };
  }
  return { kind: 'error', message: 'Unknown command' };
}

export interface PartyDungeonPromptState {
  instanceId: string;
  dungeonId: DungeonId;
  dungeonName: string;
  difficulty: DifficultyId;
  leaderName: string;
}

export interface FishingVisualState {
  spotId: string;
  bobberX: number;
  bobberY: number;
  biting?: boolean;
  rodId?: FishingRodId;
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
  fishing?: FishingVisualState | null;
  clubBadge?: ClubBadge | null;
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
  scope?: ChatScope | 'whisper';
  /** Whisper recipient, so the sender's echo reads "To X" */
  toName?: string;
  timestamp: number;
}

const abilitySlotsSchema = z.tuple([
  z.string().max(32).nullable(),
  z.string().max(32).nullable(),
]);

/** Shape of a CombatBuild; rules (ranks, ownership) live in validateCombatBuild */
export const CombatBuildSchema = z
  .object({
    weapons: z.tuple([z.enum(STANCE_IDS), z.enum(STANCE_IDS)]),
    abilities: z
      .object({
        'lantern-blade': abilitySlotsSchema,
        starbow: abilitySlotsSchema,
        'hearth-mender': abilitySlotsSchema,
        // Saves from before these weapons existed have no entry
        'frost-staff': abilitySlotsSchema.default([null, null]),
        'ember-axe': abilitySlotsSchema.default([null, null]),
        'raven-glaive': abilitySlotsSchema.default([null, null]),
        cindermaw: abilitySlotsSchema.default([null, null]),
      })
      .strict(),
  })
  .strict();

export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('move'),
    x: z.number().finite(),
    y: z.number().finite(),
    facing: z.enum(['up', 'down', 'left', 'right']),
    seated: z.boolean().optional(),
    /** Last enemy push (#223) the client has played out */
    pushAck: z.number().int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal('chat'),
    text: z.string().trim().min(1).max(160),
    scope: z.enum(['room', 'nearby']).optional(),
  }),
  z.object({
    type: z.literal('whisper'),
    targetName: z.string().trim().min(1).max(32),
    text: z.string().trim().min(1).max(160),
  }),
  z.object({
    type: z.literal('emote'),
    emote: z.enum(EMOTE_IDS),
  }),
  z.object({
    type: z.literal('ping'),
    x: z.number().finite(),
    y: z.number().finite(),
    kind: z.enum(['alert', 'enemy']).optional(),
    targetId: z.string().max(64).optional(),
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
    username: z.string().max(64).optional(),
  }),
  z.object({
    type: z.literal('switch_room'),
    roomId: z.string().max(64).refine(isValidRoomId),
    spawnX: z.number().finite().optional(),
    spawnY: z.number().finite().optional(),
  }),
  z.object({
    type: z.literal('jukebox'),
    track: z.enum(JUKEBOX_TRACK_IDS),
  }),
  z.object({
    type: z.literal('arcade_start'),
    gameId: z.enum(ARCADE_GAME_IDS),
  }),
  z.object({
    type: z.literal('arcade_score'),
    gameId: z.enum(ARCADE_GAME_IDS).optional(),
    score: z.number().int().min(0).max(999),
  }),
  z.object({
    type: z.literal('stall_open'),
    matId: z.string().trim().min(1).max(32),
    title: z.string().trim().min(1).max(32),
    listings: z
      .array(
        z.object({
          itemId: z.enum(POCKET_ITEM_IDS),
          qty: z.number().int().min(1).max(99),
          unitPrice: z.number().int().min(STALL_MIN_PRICE).max(STALL_MAX_PRICE),
        })
      )
      .min(1)
      .max(STALL_MAX_LISTINGS),
  }),
  z.object({
    type: z.literal('stall_close'),
  }),
  z.object({
    type: z.literal('stall_buy'),
    matId: z.string().trim().min(1).max(32),
    listingId: z.string().trim().min(1).max(64),
    qty: z.number().int().min(1).max(99).optional(),
  }),
  z.object({
    type: z.literal('trade_request'),
    targetId: z.string().trim().min(1).max(64),
  }),
  z.object({
    type: z.literal('trade_respond'),
    tradeId: z.string().trim().min(1).max(64),
    accept: z.boolean(),
  }),
  z.object({
    type: z.literal('trade_update'),
    tradeId: z.string().trim().min(1).max(64),
    items: z
      .array(
        z.object({
          itemId: z.enum(POCKET_ITEM_IDS),
          qty: z.number().int().min(1).max(99),
        })
      )
      .max(TRADE_MAX_ITEMS),
    sunbeams: z.number().int().min(0).max(TRADE_MAX_SUNBEAMS),
  }),
  z.object({
    type: z.literal('trade_lock'),
    tradeId: z.string().trim().min(1).max(64),
  }),
  z.object({
    type: z.literal('trade_confirm'),
    tradeId: z.string().trim().min(1).max(64),
  }),
  z.object({
    type: z.literal('trade_cancel'),
    tradeId: z.string().trim().min(1).max(64),
  }),
  z
    .object({
      type: z.literal('party_invite'),
      targetId: z.string().trim().min(1).max(64).optional(),
      targetName: z.string().trim().min(1).max(32).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('party_respond'),
      partyId: z.string().trim().min(1).max(64),
      accept: z.boolean(),
    })
    .strict(),
  z
    .object({
      type: z.literal('party_leave'),
    })
    .strict(),
  z
    .object({
      type: z.literal('party_kick'),
      targetId: z.string().trim().min(1).max(64),
    })
    .strict(),
  z
    .object({
      type: z.literal('party_promote'),
      targetId: z.string().trim().min(1).max(64),
    })
    .strict(),
  z.object({
    type: z.literal('fishing_state'),
    fishing: z
      .object({
        spotId: z.string().trim().min(1).max(40),
        bobberX: z.number().finite(),
        bobberY: z.number().finite(),
        biting: z.boolean().optional(),
        rodId: z.enum(FISHING_ROD_IDS).optional(),
      })
      .nullable(),
  }),
  z.object({
    type: z.literal('npc_interact'),
    npcId: z.string().trim().min(1).max(64).nullable(),
  }),
  z.object({
    type: z.literal('brew_start'),
    propId: z.string().trim().min(1).max(40),
    recipeId: z.enum(BREW_RECIPE_IDS),
  }),
  z.object({
    type: z.literal('brew_stir'),
    propId: z.string().trim().min(1).max(40),
  }),
  z.object({
    type: z.literal('jam_note'),
    propId: z.string().trim().min(1).max(40),
    instrument: z.enum(JAM_INSTRUMENT_IDS),
    noteIndex: z.number().int().min(0).max(7),
  }),
  z.object({
    type: z.literal('tabletop_join'),
    propId: z.string().trim().min(1).max(40),
  }),
  z.object({
    type: z.literal('tabletop_leave'),
    propId: z.string().trim().min(1).max(40),
  }),
  z.object({
    type: z.literal('tabletop_add_bot'),
    propId: z.string().trim().min(1).max(40),
  }),
  z.object({
    type: z.literal('tabletop_move'),
    propId: z.string().trim().min(1).max(40),
    col: z.number().int().min(0).max(6).optional(),
    element: z.enum(DUEL_ELEMENTS).optional(),
  }),
  z.object({
    type: z.literal('sketch_join'),
    propId: z.string().trim().min(1).max(40),
  }),
  z.object({
    type: z.literal('sketch_leave'),
    propId: z.string().trim().min(1).max(40),
  }),
  z.object({
    type: z.literal('sketch_start'),
    propId: z.string().trim().min(1).max(40),
  }),
  z.object({
    type: z.literal('sketch_stroke'),
    propId: z.string().trim().min(1).max(40),
    x1: z.number().min(0).max(1),
    y1: z.number().min(0).max(1),
    x2: z.number().min(0).max(1),
    y2: z.number().min(0).max(1),
    color: z.string().trim().min(3).max(20),
    size: z.number().min(1).max(16),
  }),
  z.object({
    type: z.literal('sketch_clear'),
    propId: z.string().trim().min(1).max(40),
  }),
  z.object({
    type: z.literal('sketch_guess'),
    propId: z.string().trim().min(1).max(40),
    text: z.string().trim().min(1).max(40),
  }),
  z.object({
    type: z.literal('tile_flip_start'),
    propId: z.string().trim().min(1).max(40),
  }),
  z.object({
    type: z.literal('combat_attack'),
    aimX: z.number().finite(),
    aimY: z.number().finite(),
    castNonce: z.string().trim().max(24).optional(),
  }),
  z.object({
    type: z.literal('combat_charge_start'),
    aimX: z.number().finite(),
    aimY: z.number().finite(),
  }),
  z.object({
    type: z.literal('combat_charge_release'),
    aimX: z.number().finite(),
    aimY: z.number().finite(),
    castNonce: z.string().trim().max(24).optional(),
  }),
  z.object({
    type: z.literal('combat_charge_cancel'),
  }),
  z.object({
    type: z.literal('combat_shield'),
    active: z.boolean(),
    aimX: z.number().finite().optional(),
    aimY: z.number().finite().optional(),
  }),
  z.object({
    type: z.literal('combat_dodge'),
    dirX: z.number().finite(),
    dirY: z.number().finite(),
  }),
  z.object({
    type: z.literal('combat_cheer_revive'),
    targetId: z.string().trim().min(1).max(64),
  }),
  z
    .object({
      type: z.literal('combat_ability'),
      slot: z.union([z.literal(0), z.literal(1)]),
      aimX: z.number().finite(),
      aimY: z.number().finite(),
      castNonce: z.string().trim().max(24).optional(),
    })
    .strict(),
  CombatBuildSchema.extend({ type: z.literal('combat_set_build') }).strict(),
  z.object({
    type: z.literal('combat_stance'),
    stance: z.enum(STANCE_IDS),
  }),
  z.object({
    type: z.literal('combat_equip'),
    slot: z.enum(GEAR_SLOTS),
    gearId: z.string().trim().min(1).max(48),
  }),
  z.object({
    type: z.literal('combat_select_title'),
    title: z.string().trim().max(40).nullable(),
  }),
  z.object({
    type: z.literal('dungeon_enter'),
    dungeonId: z.enum(DUNGEON_IDS),
    difficulty: z.enum(DIFFICULTY_IDS).optional(),
  }),
  // Deepways (#382): three keyword ids in slot order; `dev` skips the gate reach (server rejects it in production)
  z.object({ type: z.literal('deepways_open') }).strict(),
  z
    .object({
      type: z.literal('deepways_enter'),
      keywords: z.array(z.string().max(32)).length(3),
      dev: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('dungeon_join_party'),
      instanceId: z.string().trim().min(1).max(80),
    })
    .strict(),
  z.object({
    type: z.literal('dungeon_leave'),
  }),
  z.object({
    type: z.literal('dungeon_skip_intro'),
  }),
  // Admin god-mode tools (#132); the server checks the admin allowlist, never the client
  z
    .object({
      type: z.literal('dungeon_admin_cmd'),
      cmd: z.enum(DUNGEON_ADMIN_CMDS),
      arg: z.string().trim().max(32).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('dungeon_buy_buff'),
      buffId: z.enum(RUN_BUFF_IDS),
    })
    .strict(),
  z
    .object({
      type: z.literal('dungeon_shrine_take'),
      buffId: z.enum(RUN_BUFF_IDS),
    })
    .strict(),
  z.object({
    type: z.literal('dungeon_post_action'),
    /** From the summary: again = fresh seed, replay = same seed, unranked. Return uses dungeon_leave. */
    action: z.enum(['again', 'replay']),
  }),
  z.object({
    type: z.literal('dungeon_revive_channel'),
    /** Downed ally to revive; null stops the channel. */
    targetId: z.string().trim().min(1).max(64).nullable(),
  }),
  z.object({
    type: z.literal('dungeon_campfire_rest'),
  }),
  z.object({
    type: z.literal('club_enter_lounge'),
    clubId: z.string().trim().min(1).max(64),
  }),
  z.object({
    type: z.literal('club_leave_lounge'),
  }),
  z
    .object({
      type: z.literal('loft_enter'),
      ownerId: z.string().trim().min(1).max(64),
    })
    .strict(),
  z
    .object({
      type: z.literal('loft_set_layout'),
      layout: LoftLayoutSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal('loft_set_door'),
      door: z.enum(LOFT_DOORS),
    })
    .strict(),
  z
    .object({
      type: z.literal('club_set_layout'),
      layout: ClubGridLayoutSchema,
    })
    .strict(),
  // Dev-only combat tuning (server rejects in production)
  z.object({
    type: z.literal('dev_combat_tuning'),
    overrides: z
      .record(z.string().max(80), z.number().finite())
      .refine((o) => Object.keys(o).length <= 64, 'Too many overrides'),
    reset: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('dev_combat_tuning_save'),
  }),
  // Dev-only: jump the caller's run to a room (e2e reaches the summary; server rejects in production)
  z.object({
    type: z.literal('dev_dungeon_jump'),
    roomIndex: z.number().int().min(0).max(15),
  }),
  // Dev-only: put the caller at a point in a combat room (e2e reaches doors without walking blind, #167)
  z.object({
    type: z.literal('dev_teleport'),
    x: z.number().finite().min(0).max(10_000),
    y: z.number().finite().min(0).max(10_000),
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
    roomId: string;
    roomName: string;
    selfId: string;
    players: PlayerState[];
    chatHistory: ChatMessage[];
    rooms: RoomSummary[];
    jukeboxTrack?: JukeboxTrackId;
    arcadeHighScores?: ArcadeScoreEntry[];
    arcadeScoresByGame?: Record<ArcadeGameId, ArcadeScoreEntry[]>;
    celebration?: RoomCelebrationState | null;
    stalls?: MarketStallState[];
    brews?: BrewStationState[];
    tabletops?: TabletopSessionState[];
    sketch?: SketchSessionState | null;
    tileFlip?: TileFlipState | null;
    combat?: CombatSnapshotState | null;
    dungeon?: DungeonRunState | null;
    combatProgress?: CombatProgressionState | null;
    clubLounge?: ClubLoungeState | null;
    loft?: LoftState | null;
    /** Published room maps that differ from the bundled ones (#247), and the run-time room now playing (#382) */
    mapOverrides?: MapFile[];
    /** Deepways flag (#382): this player may enter a Deepway */
    deepways?: boolean;
  }
  | {
    /** A room map was published live (#247) */
    type: 'map_update';
    map: MapFile;
  }
  | {
    type: 'rooms_update';
    rooms: RoomSummary[];
    /** Open lofts: online desc, then most recently updated; max 30 */
    openLofts?: OpenLoftEntry[];
  }
  | {
    type: 'room_jukebox';
    track: JukeboxTrackId;
    changedBy: string;
  }
  | {
    type: 'arcade_leaderboard';
    gameId?: ArcadeGameId;
    scores: ArcadeScoreEntry[];
    scoresByGame?: Record<ArcadeGameId, ArcadeScoreEntry[]>;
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
  /** To the pushed player only (#223): slide to (x, y) over durMs, then echo seq as pushAck */
  | { type: 'player_pushed'; x: number; y: number; durMs: number; seq: number }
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
    username?: string;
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
    type: 'ping';
    ping: WorldPing;
  }
  | {
    type: 'player_held_item';
    id: string;
    heldItemId: PocketItemId | null;
  }
  | {
    type: 'player_fishing';
    id: string;
    fishing: FishingVisualState | null;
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
    type: 'room_stalls';
    stalls: MarketStallState[];
  }
  | {
    type: 'room_brews';
    brews: BrewStationState[];
  }
  | {
    type: 'brew_completed';
    event: BrewCompletedEvent;
  }
  | {
    type: 'jam_note';
    note: JamNoteEvent;
  }
  | {
    type: 'room_tabletops';
    tabletops: TabletopSessionState[];
  }
  | {
    type: 'sketch_state';
    sketch: SketchSessionState;
  }
  | {
    /** One new stroke; the full list only goes out in sketch_state (#85) */
    type: 'sketch_stroke';
    propId: string;
    stroke: SketchStrokeSegment;
  }
  | {
    /** Your friend list or requests changed; refetch /api/social/friends */
    type: 'friends_changed';
  }
  | {
    /** A club host invited you; answer with POST /api/clubs/:clubId/join or /decline */
    type: 'club_invite';
    invite: ClubInviteState;
  }
  | {
    type: 'sketch_guess';
    propId: string;
    playerId: string;
    username: string;
    text: string;
  }
  | {
    type: 'sketch_secret';
    propId: string;
    word: string;
  }
  | {
    type: 'tile_flip_state';
    tileFlip: TileFlipState;
  }
  | {
    type: 'combat_state';
    state: CombatSnapshotState;
  }
  | {
    type: 'combat_vfx';
    events: CombatVfxEvent[];
  }
  | {
    type: 'dungeon_state';
    dungeon: DungeonRunState;
  }
  | {
    type: 'combat_progress';
    progress: CombatProgressionState;
  }
  | {
    type: 'club_lounge_state';
    lounge: ClubLoungeState;
  }
  | {
    type: 'loft_state';
    loft: LoftState;
  }
  | {
    type: 'player_club_badge';
    id: string;
    clubBadge: ClubBadge | null;
  }
  | {
    type: 'trade_invite';
    invite: TradeInviteState;
  }
  | {
    type: 'trade_state';
    trade: TradeSessionState;
  }
  | {
    type: 'trade_closed';
    tradeId: string;
    reason: 'completed' | 'cancelled' | 'declined' | 'disconnected';
    message: string;
  }
  | {
    type: 'party_state';
    party: PartyState | null;
  }
  | {
    type: 'party_invite';
    invite: PartyInviteState;
  }
  | {
    type: 'party_invite_cleared';
    partyId: string;
  }
  | {
    type: 'party_dungeon_prompt';
    prompt: PartyDungeonPromptState;
  }
  | {
    type: 'party_dungeon_cleared';
    instanceId: string;
  }
  | {
    type: 'combat_tuning';
    overrides: Record<string, number>;
  }
  | {
    type: 'error';
    message: string;
  }
  | {
    /** Reply to dungeon_admin_cmd (#132) */
    type: 'admin_result';
    text: string;
  };
