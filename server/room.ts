import { liveMapOverrides } from './maps.js';
import type { MapFile } from '../shared/mapSchema.js';
import crypto from 'node:crypto';
import { accountIdFor, publicId } from './publicIds.js';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { CombatEngine, type CombatCarry, type DungeonEngineConfig, type DungeonRunResult } from './combatEngine.js';
import type { PartyOnlinePlayer } from './party.js';
import { MAX_HUMANS_PER_ROOM, normalizeChatText, sanitizeChatText } from './moderation.js';
import { RoomMinigameController } from './minigames.js';
import { logEvent, recordTick } from './observability.js';
import { SlidingWindowLimiter } from './rateLimit.js';
import { normalizeUsername, usernameError } from '../shared/names.js';
import type { StoredLoft } from './db.js';
import {
  loftOwnerFromRoomId,
  loftRoomId,
  validateLoftLayout,
  type LoftDoor,
  type LoftLayoutItem,
  type LoftState,
  type OpenLoftEntry,
} from '../shared/lofts.js';
import {
  DUNGEON_DEFS,
  applyCombatBuild,
  validateCombatBuild,
  type CombatLoadout,
  type CombatProgressionState,
  type DifficultyId,
  type DungeonId,
  type StanceId,
} from '../shared/combat.js';
import { sanitizeAvatarCustom } from '../shared/avatars.js';
import { COMBAT_TUNING, applyTuningOverrides, getTuningOverrides, resetTuning } from '../shared/combatTuning.js';
import type { ClubBadge, ClubGridItem, ClubLoungeState } from '../shared/clubs.js';
import { ARCADE_GAMES, type ArcadeGameId } from '../shared/minigames.js';
import {
  BREW_DURATION_MS,
  BREW_HELPER_STIR_REDUCTION_MS,
  BREW_HOST_STIR_REDUCTION_MS,
  BREW_STIR_COOLDOWN_MS,
  type BrewRecipeId,
  type BrewStationState,
} from '../shared/activities.js';
import {
  FOUNTAIN_CELEBRATION_MS,
  type PlayerEconomyState,
  type PocketItemId,
  type TreatKind,
} from '../shared/economy.js';
import {
  ClientMessageSchema,
  type ArcadeScoreEntry,
  type AuthUser,
  type ChatMessage,
  type ChatScope,
  type ClientMessage,
  type Direction,
  type EmoteId,
  type JukeboxTrackId,
  type MarketStallState,
  type PartyDungeonPromptState,
  type PartyState,
  type PlayerMoveDelta,
  type PlayerState,
  type RoomCelebrationState,
  type RoomSummary,
  type ServerMessage,
  type TreatGiftEvent,
  type WorldPing,
} from '../shared/protocol.js';
import {
  getDungeonExitSpawn,
  getPropSeats,
  isSeatTaken,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  PROXIMITY_CHAT_RADIUS,
  ROOM_IDS,
  HUB_ROOM_ID,
  baselineRoom,
  type DungeonArenaId,
  clearInstanceDecor,
  getRoomDefinition,
  type NpcPost,
  type WorldPoint,
  findPath,
  getRoomSize,
  getSpawnPoint,
  isValidRoomId,
  resolveCollisions,
  resolveRoomTemplateId,
  clearDungeonArena,
  type InteractiveProp,
  setInstanceDecor,
  type RoomId,
} from '../shared/world.js';

export type SendFn = (payload: ServerMessage) => void;

/** Static room shown for instanced rooms (presence, minigame scope) */
function displayRoomId(roomKey: string): RoomId {
  if (isValidRoomId(roomKey)) return roomKey;
  return roomKey.startsWith('dungeon:') ? 'lantern-grove' : 'sunbeam-plaza';
}

/** Loft room keys carry the owner's account id; clients see the public id instead (#103). */
function publicRoomKey(roomKey: string): string {
  const owner = loftOwnerFromRoomId(roomKey);
  return owner ? loftRoomId(publicId(owner)) : roomKey;
}

/** Stalls go out with the owner's public id (#103). */
function publicStalls(stalls: MarketStallState[]): MarketStallState[] {
  return stalls.map((s) => ({ ...s, ownerUserId: publicId(s.ownerUserId) }));
}

const LOFT_EXIT_SPAWN = { x: 600, y: 545 };
const OPEN_LOFTS_MAX = 30;

/** Loft persistence (ProfileStore implements it) */
export interface LoftStore {
  getLoft(ownerId: string): StoredLoft | null;
  saveLoftLayout(ownerId: string, layout: LoftLayoutItem[]): void;
  saveLoftDoor(ownerId: string, door: LoftDoor): void;
  listOpenLofts(limit: number): Array<{ ownerId: string; ownerName: string; items: number }>;
  isFriend(userId: string, friendId: string): boolean;
}

export type PlayerActionEvent =
  | { kind: 'visit_room'; roomId: RoomId }
  | { kind: 'emote' }
  | { kind: 'jukebox' }
  | { kind: 'arcade_score'; score: number }
  // Analytics only (#65)
  | { kind: 'move' }
  | { kind: 'npc_talk' }
  | { kind: 'build_change'; weapons: readonly string[] }
  | { kind: 'dungeon_enter'; dungeonId: DungeonId; difficulty: DifficultyId };

export interface BrewCompleteInfo {
  hostUserId: string;
  hostConnectionId: string;
  helperUserIds: string[];
  recipeId: BrewRecipeId;
  propId: string;
}

interface ActiveBrew {
  state: BrewStationState;
  hostUserId: string;
  helperUserIds: Map<string, string>;
  lastStirByConn: Map<string, number>;
  timer: ReturnType<typeof setTimeout> | null;
}

interface ConnectedClient {
  connectionId: string;
  user: AuthUser;
  player: PlayerState;
  send: SendFn;
  chatTimestamps: number[];
  jamTimestamps: number[];
  combatTimestamps: number[];
  lastMoveAt: number;
  lastPingAt: number;
  /** Pixels the player may still move; refills with time (#81) */
  moveBudget: number;
  /** Enemy push (#223): moves are dropped until the client acks pushSeq, or the deadline passes */
  pushSeq: number;
  pushAckDeadline: number;
  movedInRoom: boolean;
  /** Server-side start of the current arcade round; a score needs one (#82) */
  arcadeRun: { gameId: ArcadeGameId; startedAt: number } | null;
}

type RateState = Pick<ConnectedClient, 'chatTimestamps' | 'jamTimestamps' | 'combatTimestamps'>;

interface SeededNpc {
  player: PlayerState;
  /** Patrol (#361), from the map post: 2+ waypoints walk the route */
  waypoints: NpcPost['waypoints'];
  waypointIndex: number;
  idleFacings: readonly Direction[];
  patrol: NonNullable<NpcPost['patrol']>;
  /** Map value; absent reads tuning.world.npcPatrolPauseMs at each step, so bench edits apply live */
  pauseMs: number | undefined;
  dir: 1 | -1;
  /** When the NPC last reached a node; the next step waits that node's waitMs or pauseMs (#362) */
  lastMoveAt: number;
  /** Remaining A* path to the current node; empty while standing */
  path: WorldPoint[];
  selectCount: number;
  talkingClients: Set<string>;
  lines: readonly string[];
  emotes: readonly EmoteId[];
}

const NPC_TALK_RELEASE_DIST = 140;
const NPC_CHATTER_EVERY_TICKS = 20; // ~2m40s at 8s NPC tick cadence (#188)

function facingBetween(fromX: number, fromY: number, toX: number, toY: number, fallback: Direction): Direction {
  const dx = toX - fromX;
  const dy = toY - fromY;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return fallback;
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx >= 0 ? 'right' : 'left';
  }
  return dy >= 0 ? 'down' : 'up';
}

const MAX_CHAT_HISTORY = 50;
const CHAT_RATE_WINDOW_MS = 4000;
const CHAT_RATE_MAX = 5;
const JAM_RATE_WINDOW_MS = 1000;
const JAM_RATE_MAX = 10;
const COMBAT_RATE_WINDOW_MS = 1000;
const COMBAT_RATE_MAX = 30; // ~5x legit input rate; each accepted input forces a room broadcast
const ROOM_TICK_MS = 66; // ~15Hz authoritative delta flush
const COMBAT_ROOM_TICK_MS = 33; // ~30Hz responsive combat & delta flush
const CLUB_VIBE_PULSE_COOLDOWN_MS = 15_000;
const PING_COOLDOWN_MS = 900;
const PING_DURATION_MS = 4000;
// Keyed by user id and shared by all rooms, so switching rooms does not reset them.
const profileLimiter = new SlidingWindowLimiter({ windowMs: 10_000, max: 10 });
const wsRenameLimiter = new SlidingWindowLimiter({ windowMs: 10 * 60_000, max: 1 });

function formatClubRoomName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'Club Lounge';
  return /lounge$/i.test(trimmed) ? trimmed : `${trimmed} Lounge`;
}

function inferChatEmote(text: string): EmoteId | null {
  const lower = text.toLowerCase();
  if (lower.includes('<3') || lower.includes('❤️')) return 'heart';
  if (/(^|\s)(o\/|\\o|hi|hey|hello)(\s|!|$)/i.test(lower)) return 'wave';
  if (/(^|\s)(haha|lmao|lol|:\)|:d)(\s|!|$)/i.test(lower)) return 'laugh';
  if (lower.includes('✨') || /(^|\s)(gg|yay|woohoo)(\s|!|$)/i.test(lower)) return 'sparkle';
  return null;
}

function parseClientMessage(rawText: string, send: SendFn): ClientMessage | null {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    send({ type: 'error', message: 'Malformed message' });
    return null;
  }

  const result = ClientMessageSchema.safeParse(parsedJson);
  if (!result.success) {
    send({ type: 'error', message: 'Invalid action payload' });
    return null;
  }
  return result.data;
}

/**
 * NPC post and patrol route from the room map (#267). Map lint refuses a publish that drops one; a live map that still
 * lacks it falls back to the repo map's post, so a bad version never stops boot. Missing from the repo map: a map bug.
 */
function npcPost(tpl: string, id: string): NpcPost {
  const post = getRoomDefinition(tpl).npcs?.find((n) => n.id === id) ?? baselineRoom(tpl)?.npcs?.find((n) => n.id === id);
  if (!post) throw new Error(`map ${tpl}: missing npc ${id}`);
  return post;
}
const npcPos = (tpl: string, id: string) => {
  const p = npcPost(tpl, id);
  return { x: p.x, y: p.y, facing: p.facing };
};
function patrolOf(post: NpcPost, now: number) {
  return {
    waypoints: post.waypoints,
    waypointIndex: 0,
    idleFacings: post.idleFacings ?? [],
    patrol: post.patrol ?? 'loop',
    pauseMs: post.pauseMs,
    dir: 1 as const,
    lastMoveAt: now,
    path: [] as WorldPoint[],
  };
}
const npcPatrol = (tpl: string, id: string) => patrolOf(npcPost(tpl, id), Date.now());

/** Next route index for a patrol mode (#361); null once a one-way route has ended. */
export function nextRouteStep(index: number, count: number, mode: SeededNpc['patrol'], dir: 1 | -1): { index: number; dir: 1 | -1 } | null {
  if (count < 2) return null;
  if (mode === 'loop') return { index: (index + 1) % count, dir };
  if (mode === 'once') return index + 1 < count ? { index: index + 1, dir } : null;
  const turned = index + dir < 0 || index + dir >= count ? (-dir as 1 | -1) : dir;
  return { index: index + turned, dir: turned };
}

function createSeededNpcs(roomId: string): SeededNpc[] {
  const tpl = resolveRoomTemplateId(roomId);
  if (
    tpl === 'sunken-crypt' ||
    tpl === 'eclipse-sanctum' ||
    tpl === 'club-lounge' ||
    tpl === 'home-loft'
  ) {
    return [];
  }
  if (tpl === 'rooftop-lounge') {
    return [
      {
        player: {
          id: 'npc-lyra',
          username: 'Lyra',
          provider: 'npc',
          avatarId: 'pixel',
          statusText: 'Spinning lo-fi beats',...npcPos(tpl, 'npc-lyra'),
          lastMessage: null,
          lastEmote: null,
        },
        ...npcPatrol(tpl, 'npc-lyra'),
        selectCount: 0,
        talkingClients: new Set(),
        lines: [
          'The skyline view up here hits different at twilight.',
          'Spinning chill synth waves all night!',
          'Head south anytime to drop back into Sunbeam Plaza.',
        ],
        emotes: ['sparkle', 'party', 'wave'],
      },
      {
        player: {
          id: 'npc-orion',
          username: 'Orion',
          provider: 'npc',
          avatarId: 'breeze',
          statusText: 'Spotting constellations',...npcPos(tpl, 'npc-orion'),
          lastMessage: null,
          lastEmote: null,
        },
        ...npcPatrol(tpl, 'npc-orion'),
        selectCount: 0,
        talkingClients: new Set(),
        lines: [
          'Clear skies over the Telescope Deck tonight!',
          'You can also quick-jump rooms from the top-left pill.',
        ],
        emotes: ['sparkle', 'heart'],
      },
    ];
  }

  if (roomId === 'cozy-library') {
    return [
      {
        player: {
          id: 'npc-bram',
          username: 'Bram',
          provider: 'npc',
          avatarId: 'cinder',
          statusText: 'Head Librarian',...npcPos(tpl, 'npc-bram'),
          lastMessage: null,
          lastEmote: null,
        },
        ...npcPatrol(tpl, 'npc-bram'),
        selectCount: 0,
        talkingClients: new Set(),
        lines: [
          'Welcome to the Cozy Library! Pull up a chair by the hearth.',
          'Quiet vibes, warm fire, and fresh herbal tea in the corner.',
          'Step through the west archway to head back to the plaza.',
        ],
        emotes: ['wave', 'heart', 'sparkle'],
      },
      {
        player: {
          id: 'npc-clover',
          username: 'Clover',
          provider: 'npc',
          avatarId: 'sprout',
          statusText: 'Steeping chamomile',...npcPos(tpl, 'npc-clover'),
          lastMessage: null,
          lastEmote: null,
        },
        ...npcPatrol(tpl, 'npc-clover'),
        selectCount: 0,
        talkingClients: new Set(),
        lines: [
          'Hot tea is always ready at the Tea Corner!',
          'Best spot in PixelPlaza for a calm chat.',
        ],
        emotes: ['heart', 'wave'],
      },
    ];
  }

  if (roomId === 'harbor-boardwalk') {
    return [
      {
        player: {
          id: 'npc-reed',
          username: 'Capt. Reed',
          provider: 'npc',
          avatarId: 'breeze',
          statusText: 'Watching the tide',...npcPos(tpl, 'npc-reed'),
          lastMessage: null,
          lastEmote: null,
        },
        ...npcPatrol(tpl, 'npc-reed'),
        selectCount: 0,
        talkingClients: new Set(),
        lines: [
          'Salt breeze feels crisp on the Sunset Pier today!',
          'Press M anytime to open the Illustrated District Atlas.',
          'Silverfish love gathering near the Tide Bell.',
        ],
        emotes: ['wave', 'sparkle'],
      },
    ];
  }

  if (roomId === 'lantern-market') {
    return [
      {
        player: {
          id: 'npc-sora',
          username: 'Sora',
          provider: 'npc',
          avatarId: 'cinder',
          statusText: 'Market Curator',...npcPos(tpl, 'npc-sora'),
          lastMessage: null,
          lastEmote: null,
        },
        ...npcPatrol(tpl, 'npc-sora'),
        selectCount: 0,
        talkingClients: new Set(),
        lines: [
          'Welcome to Lantern Market! Check the Pop-Up Mats on the east side.',
          'Claim an eastern mat to open a pop-up stall!',
        ],
        emotes: ['sparkle', 'heart'],
      },
    ];
  }

  if (roomId === 'whispering-meadow') {
    return [
      {
        player: {
          id: 'npc-fern',
          username: 'Fern',
          provider: 'npc',
          avatarId: 'sprout',
          statusText: 'Pressing wildflowers',...npcPos(tpl, 'npc-fern'),
          lastMessage: null,
          lastEmote: null,
        },
        ...npcPatrol(tpl, 'npc-fern'),
        selectCount: 0,
        talkingClients: new Set(),
        lines: [
          'Pull up a corner of the Picnic Blanket!',
          'Inspect the Ancient Willow if you want a peek at what lies south.',
        ],
        emotes: ['heart', 'wave'],
      },
    ];
  }

  if (roomId === 'lantern-grove') {
    return [
      {
        player: {
          id: 'npc-rowan',
          username: 'Rowan',
          provider: 'npc',
          avatarId: 'cinder',
          statusText: 'Grove Guide',...npcPos(tpl, 'npc-rowan'),
          lastMessage: null,
          lastEmote: null,
        },
        ...npcPatrol(tpl, 'npc-rowan'),
        selectCount: 0,
        talkingClients: new Set(),
        lines: [
          'Welcome to Lantern Grove! Watch the painted ground telegraphs before they flash.',
          'Everyone who lands a hit shares full Sunbeams when a spirit falls.',
          'Parry at the right moment or cheer beside a dizzy friend to lend a hand!',
        ],
        emotes: ['wave', 'sparkle'],
      },
    ];
  }

  // Default: sunbeam-plaza
  // Rooms made in the editor (#251) have no NPC code; only the hub gets the default trio
  if (tpl !== HUB_ROOM_ID) return [];
  return [
    {
      player: {
        id: 'npc-milo',
        username: 'Milo',
        provider: 'npc',
        avatarId: 'mochi',
        statusText: 'Café Barista',...npcPos(tpl, 'npc-milo'),
        lastMessage: null,
        lastEmote: null,
      },
      ...npcPatrol(tpl, 'npc-milo'),
      selectCount: 0,
      talkingClients: new Set(),
      lines: [
        'Fresh oat lattes at the Café Terrace!',
        'Head east to the Library. The Rooftop Lounge is upstairs!',
        'Love the vibe in Sunbeam Plaza today.',
      ],
      emotes: ['wave', 'heart', 'sparkle'],
    },
    {
      player: {
        id: 'npc-pip',
        username: 'Pip',
        provider: 'npc',
        avatarId: 'sprout',
        statusText: 'Sakura watcher',...npcPos(tpl, 'npc-pip'),
        lastMessage: null,
        lastEmote: null,
      },
      ...npcPatrol(tpl, 'npc-pip'),
      selectCount: 0,
      talkingClients: new Set(),
      lines: [
        'The sakura petals are drifting nicely today.',
        'Switch avatars or set a status from the top-right chip!',
        'No quests, no combat—just good company.',
      ],
      emotes: ['sparkle', 'wave', 'laugh'],
    },
    {
      player: {
        id: 'npc-nova',
        username: 'Nova',
        provider: 'npc',
        avatarId: 'cosmo',
        statusText: 'Campfire regular',...npcPos(tpl, 'npc-nova'),
        lastMessage: null,
        lastEmote: null,
      },
      ...npcPatrol(tpl, 'npc-nova'),
      selectCount: 0,
      talkingClients: new Set(),
      lines: [
        'Pull up a spot by the campfire!',
        'Press 1–5 to pop a quick emote.',
        'Open a second tab if you want to test multiplayer!',
      ],
      emotes: ['party', 'heart', 'sparkle'],
    },
  ];
}

function createInitialSeedChat(roomId: string): ChatMessage | null {
  const tpl = resolveRoomTemplateId(roomId);
  if (tpl === 'club-lounge' || tpl === 'home-loft') {
    return null;
  }
  if (tpl === 'sunken-crypt') {
    return {
      id: 'welcome-sunken-crypt',
      playerId: 'npc-rowan',
      username: 'Rowan',
      provider: 'npc',
      avatarId: 'cinder',
      text: 'Sunken Lantern Crypt — six rooms down to the Warden. Stay together!',
      timestamp: Date.now(),
    };
  }
  if (tpl === 'eclipse-sanctum') {
    return {
      id: 'welcome-eclipse-sanctum',
      playerId: 'npc-rowan',
      username: 'Rowan',
      provider: 'npc',
      avatarId: 'cinder',
      text: 'Eclipse Sanctum — brace for Starlit Hard Mode!',
      timestamp: Date.now(),
    };
  }
  if (tpl === 'rooftop-lounge') {
    return {
      id: 'welcome-rooftop',
      playerId: 'npc-lyra',
      username: 'Lyra',
      provider: 'npc',
      avatarId: 'pixel',
      text: 'Welcome to the Rooftop Lounge! Enjoy the skyline.',
      timestamp: Date.now(),
    };
  }
  if (roomId === 'cozy-library') {
    return {
      id: 'welcome-library',
      playerId: 'npc-bram',
      username: 'Bram',
      provider: 'npc',
      avatarId: 'cinder',
      text: 'Welcome to the Cozy Library. Make yourself comfortable!',
      timestamp: Date.now(),
    };
  }
  if (roomId === 'harbor-boardwalk') {
    return {
      id: 'welcome-harbor',
      playerId: 'npc-reed',
      username: 'Capt. Reed',
      provider: 'npc',
      avatarId: 'breeze',
      text: 'Ahoy! Welcome to Harbor Boardwalk.',
      timestamp: Date.now(),
    };
  }
  if (roomId === 'lantern-market') {
    return {
      id: 'welcome-market',
      playerId: 'npc-sora',
      username: 'Sora',
      provider: 'npc',
      avatarId: 'cinder',
      text: 'Welcome to Lantern Market! Browse the stalls or check the Town Board.',
      timestamp: Date.now(),
    };
  }
  if (roomId === 'whispering-meadow') {
    return {
      id: 'welcome-meadow',
      playerId: 'npc-fern',
      username: 'Fern',
      provider: 'npc',
      avatarId: 'sprout',
      text: 'Welcome to Whispering Meadow — wildflowers as far as you can walk.',
      timestamp: Date.now(),
    };
  }
  if (roomId === 'lantern-grove') {
    return {
      id: 'welcome-grove',
      playerId: 'npc-rowan',
      username: 'Rowan',
      provider: 'npc',
      avatarId: 'cinder',
      text: 'Welcome to Lantern Grove! Step south when you are ready to spar with the spirits.',
      timestamp: Date.now(),
    };
  }
  return {
    id: 'welcome-seed',
    playerId: 'npc-milo',
    username: 'Milo',
    provider: 'npc',
    avatarId: 'mochi',
    text: 'Welcome to Sunbeam Plaza! Walk around or explore the portals.',
    timestamp: Date.now(),
  };
}

export interface PlazaRoomOptions {
  /** Last brew start per user; RoomManager shares one map across rooms */
  lastBrewStartByUser?: Map<string, number>;
  roomId?: string;
  roomName?: string;
  getLoftState?: (viewerUserId: string) => LoftState | null;
  dungeonConfig?: DungeonEngineConfig;
  getPartyMemberIds?: () => ReadonlySet<string> | null;
  clubConfig?: { clubId: string; initialName: string };
  enableNpcLoop?: boolean;
  initialArcadeScores?: ArcadeScoreEntry[];
  initialArcadeScoresByGame?: Record<ArcadeGameId, ArcadeScoreEntry[]>;
  onRecordArcadeScore?: (
    userId: string,
    username: string,
    score: number,
    gameId?: ArcadeGameId
  ) => ArcadeScoreEntry[];
  getInitialHeldItem?: (userId: string) => PocketItemId | null;
  getInitialClubBadge?: (userId: string) => ClubBadge | null;
  getClubLoungeSnapshot?: (
    clubId: string,
    viewerUserId: string
  ) => { allowed: boolean; error?: string; lounge?: ClubLoungeState };
  onClubVibePulse?: (clubId: string, delta: number) => { ok: boolean; vibePoints: number };
  onClubVibeUpdated?: (clubId: string) => void;
  onPlayerAction?: (userId: string, action: PlayerActionEvent) => void;
  getInitialStalls?: () => MarketStallState[];
  onPlayerMove?: (connectionId: string, x: number, y: number) => void;
  onBrewComplete?: (info: BrewCompleteInfo) => void;
  onMinigameReward?: (userId: string, baseSunbeams: number, toast: string) => void;
  onCombatReward?: (
    userId: string,
    sunbeams: number,
    enemyName: string,
    masteryXp: number,
    stance: StanceId
  ) => void;
  getInitialCombatProgress?: (userId: string) => CombatProgressionState;
  onCombatLoadoutChanged?: (userId: string, loadout: CombatLoadout) => void;
  onCombatSelectTitle?: (userId: string, title: string | null) => void;
  onDungeonCleared?: (
    userIds: string[],
    dungeonId: DungeonId,
    difficulty: DifficultyId
  ) => void;
  onDungeonWiped?: (userIds: string[], dungeonId: DungeonId, difficulty: DifficultyId, roomsCleared: number) => void;
  onDungeonRunEnded?: (result: DungeonRunResult) => void;
  isUsernameTaken?: (username: string, excludeUserId: string) => boolean;
}


export class PlazaRoom {
  readonly roomId: string;
  roomName: string;
  readonly tagline: string;
  private clubConfig?: { clubId: string; initialName: string };
  private getLoftState?: (viewerUserId: string) => LoftState | null;
  private clients = new Map<string, ConnectedClient>();
  private npcs: SeededNpc[];
  private chatHistory: ChatMessage[] = [];
  private jukeboxTrack: JukeboxTrackId = 'off';
  private arcadeHighScores: ArcadeScoreEntry[] = [];
  private arcadeScoresByGame: Record<ArcadeGameId, ArcadeScoreEntry[]>;
  private celebration: RoomCelebrationState | null = null;
  private onRecordArcadeScore?: (
    userId: string,
    username: string,
    score: number,
    gameId?: ArcadeGameId
  ) => ArcadeScoreEntry[];
  private getInitialHeldItem?: (userId: string) => PocketItemId | null;
  private getInitialClubBadge?: (userId: string) => ClubBadge | null;
  private getClubLoungeSnapshot?: (
    clubId: string,
    viewerUserId: string
  ) => { allowed: boolean; error?: string; lounge?: ClubLoungeState };
  private onClubVibePulse?: (clubId: string, delta: number) => { ok: boolean; vibePoints: number };
  private onClubVibeUpdated?: (clubId: string) => void;
  private vibePulseTimestamps = new Map<string, number>();
  private lastBrewStartByUser: Map<string, number>;
  private onPlayerAction?: (userId: string, action: PlayerActionEvent) => void;
  private getInitialStalls?: () => MarketStallState[];
  private onPlayerMove?: (connectionId: string, x: number, y: number) => void;
  private onBrewComplete?: (info: BrewCompleteInfo) => void;
  private getInitialCombatProgress?: (userId: string) => CombatProgressionState;
  private onCombatSelectTitle?: (userId: string, title: string | null) => void;
  private onCombatLoadoutChanged?: (userId: string, loadout: CombatLoadout) => void;
  private isUsernameTaken?: (username: string, excludeUserId: string) => boolean;
  readonly minigames: RoomMinigameController;
  readonly combat: CombatEngine | null;
  private activeBrews = new Map<string, ActiveBrew>();
  private dirtyMoves = new Map<string, { delta: PlayerMoveDelta; forceSelf: boolean }>();
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private lastTickAt = Date.now();
  private npcTimer: ReturnType<typeof setInterval> | null = null;
  private npcTickCount = 0;

  constructor(options?: PlazaRoomOptions) {
    this.roomId = options?.roomId ?? 'sunbeam-plaza';
    this.clubConfig = options?.clubConfig;
    this.lastBrewStartByUser = options?.lastBrewStartByUser ?? new Map();
    const def = getRoomDefinition(this.roomId);
    this.getLoftState = options?.getLoftState;
    this.roomName =
      options?.roomName ??
      (options?.clubConfig ? formatClubRoomName(options.clubConfig.initialName) : def.name);
    this.tagline = def.tagline;
    this.npcs = createSeededNpcs(this.roomId);
    const starCatchScores =
      options?.initialArcadeScoresByGame?.['star-catch'] ?? options?.initialArcadeScores ?? [];
    this.arcadeScoresByGame = {
      'star-catch': [...starCatchScores],
      'meteor-dodge': [...(options?.initialArcadeScoresByGame?.['meteor-dodge'] ?? [])],
      'synth-tap': [...(options?.initialArcadeScoresByGame?.['synth-tap'] ?? [])],
    };
    this.arcadeHighScores = this.arcadeScoresByGame['star-catch'];
    this.onRecordArcadeScore = options?.onRecordArcadeScore;
    this.getInitialHeldItem = options?.getInitialHeldItem;
    this.getInitialClubBadge = options?.getInitialClubBadge;
    this.getClubLoungeSnapshot = options?.getClubLoungeSnapshot;
    this.onClubVibePulse = options?.onClubVibePulse;
    this.onClubVibeUpdated = options?.onClubVibeUpdated;
    this.onPlayerAction = options?.onPlayerAction;
    this.getInitialStalls = options?.getInitialStalls;
    this.onPlayerMove = options?.onPlayerMove;
    this.onBrewComplete = options?.onBrewComplete;
    this.getInitialCombatProgress = options?.getInitialCombatProgress;
    this.onCombatSelectTitle = options?.onCombatSelectTitle;
    this.onCombatLoadoutChanged = options?.onCombatLoadoutChanged;
    this.isUsernameTaken = options?.isUsernameTaken;
    this.minigames = new RoomMinigameController({
      roomId: displayRoomId(this.roomId),
      getProp: (propId) => getRoomDefinition(this.roomId).props.find((p) => p.id === propId),
      sendToClient: (connId, payload) => {
        this.clients.get(connId)?.send(payload);
      },
      broadcast: (payload) => this.broadcast(payload),
      onRewardUser: (userId, baseSunbeams, toast) => {
        options?.onMinigameReward?.(userId, baseSunbeams, toast);
      },
    });
    this.combat = def.combatEnabled
      ? new CombatEngine({
          roomId: this.roomId,
          dungeonConfig: options?.dungeonConfig,
          getPartyMemberIds: options?.getPartyMemberIds,
          getHumanPositions: () =>
            Array.from(this.clients.values(), (c) => ({
              connectionId: c.connectionId,
              userId: c.user.id,
              username: c.player.username,
              x: c.player.x,
              y: c.player.y,
              facing: c.player.facing,
            })),
          moveHuman: (connId, x, y, facing) => this.forceMove(connId, x, y, facing),
          pushHuman: (connId, x, y, durMs) => {
            const c = this.clients.get(connId);
            if (!c) return;
            const now = Date.now();
            c.player.x = x;
            c.player.y = y;
            c.player.seated = false;
            c.lastMoveAt = now;
            c.pushSeq++;
            // Fallback for a client that never acks: moves resume after the slide plus one second
            c.pushAckDeadline = now + durMs + 1000;
            c.send({ type: 'player_pushed', x, y, durMs, seq: c.pushSeq });
            // Others see the slide through normal interpolation
            this.dirtyMoves.set(connId, { delta: { id: connId, x, y, facing: c.player.facing, seated: false }, forceSelf: false });
            this.onPlayerMove?.(connId, x, y);
          },
          broadcast: (payload) => this.broadcast(payload),
          onEnemyDefeatedReward: (userId, sunbeams, enemyName, masteryXp, stance) => {
            options?.onCombatReward?.(userId, sunbeams, enemyName, masteryXp, stance);
          },
          getInitialCombatLoadout: options?.getInitialCombatProgress
            ? (userId) => {
                const progress = options.getInitialCombatProgress!(userId);
                return {
                  loadout: progress.loadout,
                  unlockedGearIds: progress.unlockedGearIds,
                };
              }
            : undefined,
          onLoadoutChanged: options?.onCombatLoadoutChanged,
          onDungeonCleared: options?.onDungeonCleared,
          onDungeonWiped: options?.onDungeonWiped,
          onDungeonRunEnded: options?.onDungeonRunEnded,
        })
      : null;
    const seedChat = createInitialSeedChat(this.roomId);
    if (seedChat) {
      this.chatHistory.push(seedChat);
    }

    if (options?.enableNpcLoop !== false) {
      if (this.npcs.length > 0) {
        this.startNpcLoop();
      }
      this.startTickLoop();
    }
  }

  setClubRoomName(name: string): void {
    this.roomName = formatClubRoomName(name);
  }

  isDungeonBossPulled(): boolean {
    return this.combat?.isBossPulled() ?? false;
  }

  isDungeonCleared(): boolean {
    return this.combat?.isDungeonCleared() ?? false;
  }

  getConnectedClientSnapshots(): Array<{ connectionId: string; userId: string; send: SendFn }> {
    return Array.from(this.clients.values(), (c) => ({
      connectionId: c.connectionId,
      userId: c.user.id,
      send: c.send,
    }));
  }

  private tryPulseClubVibe(client: ConnectedClient, now: number): void {
    if (!this.clubConfig || !this.onClubVibePulse) return;
    const { clubId } = this.clubConfig;
    if (client.player.clubBadge?.clubId !== clubId) return;
    const lastPulse = this.vibePulseTimestamps.get(client.user.id) ?? 0;
    if (now - lastPulse < CLUB_VIBE_PULSE_COOLDOWN_MS) return;
    this.vibePulseTimestamps.set(client.user.id, now);
    const res = this.onClubVibePulse(clubId, 1);
    if (res.ok) {
      this.onClubVibeUpdated?.(clubId);
    }
  }

  startTickLoop(intervalMs = this.combat ? COMBAT_ROOM_TICK_MS : ROOM_TICK_MS): void {
    if (this.tickTimer) return;
    this.lastTickAt = Date.now();
    this.tickTimer = setInterval(() => this.flushMovementTick(), intervalMs);
  }

  startNpcLoop(intervalMs = 8000): void {
    if (this.npcTimer) return;
    this.npcTimer = setInterval(() => this.tickNpc(), intervalMs);
  }

  stopNpcLoop(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.npcTimer) {
      clearInterval(this.npcTimer);
      this.npcTimer = null;
    }
    for (const brew of this.activeBrews.values()) {
      if (brew.timer) {
        clearTimeout(brew.timer);
        brew.timer = null;
      }
    }
    this.activeBrews.clear();
    this.minigames.stopAllTimers();
  }

  getActiveBrews(): BrewStationState[] {
    return Array.from(this.activeBrews.values(), ({ state }) => ({
      ...state,
      helperIds: [...state.helperIds],
      helperNames: [...state.helperNames],
    }));
  }

  private isNearProp(client: ConnectedClient, match: (p: InteractiveProp) => boolean): boolean {
    const { x, y } = client.player;
    return getRoomDefinition(this.roomId).props.some(
      (p) => match(p) && Math.hypot(p.x - x, p.y - y) <= p.radius + COMBAT_TUNING.world.propReachPx
    );
  }

  private completeBrew(propId: string): void {
    const brew = this.activeBrews.get(propId);
    if (!brew) return;
    if (brew.timer) {
      clearTimeout(brew.timer);
      brew.timer = null;
    }
    this.activeBrews.delete(propId);

    this.broadcast({ type: 'room_brews', brews: this.getActiveBrews() });
    this.broadcast({
      type: 'brew_completed',
      event: {
        propId,
        recipeId: brew.state.recipeId,
        hostName: brew.state.hostName,
        helperNames: [...brew.state.helperNames],
        timestamp: Date.now(),
      },
    });

    this.onBrewComplete?.({
      hostUserId: brew.hostUserId,
      hostConnectionId: brew.state.hostConnectionId,
      helperUserIds: Array.from(brew.helperUserIds.values()),
      recipeId: brew.state.recipeId,
      propId,
    });
  }

  private flushDirtyMoves(): void {
    if (this.dirtyMoves.size === 0 || this.clients.size === 0) {
      this.dirtyMoves.clear();
      return;
    }
    const entries = Array.from(this.dirtyMoves.values());
    this.dirtyMoves.clear();

    for (const client of this.clients.values()) {
      const batch: PlayerMoveDelta[] = [];
      for (const entry of entries) {
        if (entry.delta.id !== client.connectionId || entry.forceSelf) {
          batch.push(entry.delta);
        }
      }
      if (batch.length > 0) {
        client.send({ type: 'player_moves', moves: batch });
      }
    }
  }

  flushMovementTick(): void {
    const startedAt = performance.now();
    const now = Date.now();
    const dtMs = Math.min(100, Math.max(8, now - this.lastTickAt));
    this.lastTickAt = now;
    if (this.clients.size > 0) this.advanceNpcs(dtMs, now);
    this.flushDirtyMoves();
    if (this.clients.size > 0 && this.combat) {
      this.combat.tick(dtMs, now);
      this.flushDirtyMoves();
    }
    if (this.clients.size > 0) {
      if (this.combat) recordTick('combat', performance.now() - startedAt, COMBAT_ROOM_TICK_MS);
      else recordTick('social', performance.now() - startedAt, ROOM_TICK_MS);
    }
  }

  tickCombat(dtMs = ROOM_TICK_MS, now = Date.now()): void {
    if (!this.combat) return;
    this.combat.tick(dtMs, now);
    this.flushDirtyMoves();
  }

  getAllPlayers(): PlayerState[] {
    const npcStates = this.npcs.map((n) => n.player);
    const humanStates = Array.from(this.clients.values()).map((c) => c.player);
    return [...npcStates, ...humanStates];
  }

  getChatHistory(): ChatMessage[] {
    return [...this.chatHistory];
  }

  getClient(connectionId: string): ConnectedClient | undefined {
    return this.clients.get(connectionId);
  }

  getHumanClients(): PlayerState[] {
    return Array.from(this.clients.values()).map((c) => c.player);
  }

  getHumanCount(): number {
    return this.clients.size;
  }

  getSummary(): RoomSummary {
    return {
      id: this.roomId as RoomId,
      name: this.roomName,
      tagline: this.tagline,
      onlineCount: this.getHumanCount(),
    };
  }

  addPlayer(
    user: AuthUser,
    send: SendFn,
    options?: {
      connectionId?: string;
      spawn?: { x: number; y: number };
      rooms?: RoomSummary[];
      rates?: RateState;
      combatCarry?: CombatCarry;
    }
  ): string {
    const base = publicId(user.id);
    const connectionId =
      options?.connectionId ??
      (this.clients.has(base) ? `${base}#${crypto.randomUUID().slice(0, 4)}` : base);

    const spawn = options?.spawn
      ? resolveCollisions(options.spawn.x, options.spawn.y, PLAYER_RADIUS, this.roomId)
      : getSpawnPoint(undefined, this.roomId);

    const player: PlayerState = {
      id: connectionId,
      username: user.username,
      provider: user.provider,
      discordAvatarUrl: null, // the URL carries the Discord user id (#103)
      avatarId: user.avatarId,
      avatarCustom: user.avatarCustom ?? null,
      statusText: user.statusText ?? null,
      nameColor: user.nameColor ?? 'default',
      heldItemId: this.getInitialHeldItem?.(user.id) ?? null,
      clubBadge: this.getInitialClubBadge?.(user.id) ?? null,
      x: spawn.x,
      y: spawn.y,
      facing: 'down',
      lastMessage: null,
      lastEmote: null,
    };

    const client: ConnectedClient = {
      connectionId,
      user: { ...user },
      player,
      send,
      chatTimestamps: options?.rates?.chatTimestamps ?? [],
      jamTimestamps: options?.rates?.jamTimestamps ?? [],
      combatTimestamps: options?.rates?.combatTimestamps ?? [],
      lastMoveAt: Date.now(),
      lastPingAt: 0,
      moveBudget: this.combat ? COMBAT_TUNING.world.combatMoveBurstPx : COMBAT_TUNING.world.moveBurstPx,
      pushSeq: 0,
      pushAckDeadline: 0,
      movedInRoom: false,
      arcadeRun: null,
    };
    this.clients.set(connectionId, client);
    this.combat?.addPlayer(connectionId, user.id, options?.combatCarry);

    const clubLounge = this.clubConfig
      ? (this.getClubLoungeSnapshot?.(this.clubConfig.clubId, user.id)?.lounge ?? null)
      : null;

    send({
      type: 'welcome',
      roomId: publicRoomKey(this.roomId),
      roomName: this.roomName,
      selfId: connectionId,
      players: this.getAllPlayers(),
      chatHistory: this.getChatHistory(),
      rooms: options?.rooms ?? [this.getSummary()],
      jukeboxTrack: this.jukeboxTrack,
      arcadeHighScores: this.arcadeHighScores,
      arcadeScoresByGame: this.arcadeScoresByGame,
      celebration:
        this.celebration && this.celebration.endsAt > Date.now() ? this.celebration : null,
      stalls: publicStalls(this.getInitialStalls?.() ?? []),
      brews: this.getActiveBrews(),
      tabletops: this.minigames.getTabletops(),
      sketch: this.minigames.getSketch(),
      tileFlip: this.minigames.getTileFlip(),
      combat: this.combat?.getSnapshot() ?? null,
      dungeon: this.combat?.getDungeonState() ?? null,
      combatProgress: this.getInitialCombatProgress?.(user.id) ?? null,
      clubLounge,
      loft: this.getLoftState?.(user.id) ?? null,
      mapOverrides: liveMapOverrides(),
    });

    this.broadcastExcept(connectionId, {
      type: 'player_join',
      player,
    });
    if (this.combat) {
      this.broadcastExcept(connectionId, {
        type: 'combat_state',
        state: this.combat.getSnapshot(),
      });
    }

    return connectionId;
  }

  removePlayer(
    connectionId: string
  ): (ConnectedClient & { combatCarry: CombatCarry | null }) | null {
    const existing = this.clients.get(connectionId);
    if (!existing) return null;
    this.clients.delete(connectionId);
    this.dirtyMoves.delete(connectionId);
    this.clearTalkingClient(connectionId);
    this.minigames.handleDisconnect(connectionId);
    const combatCarry = this.combat?.removePlayer(connectionId) ?? null;
    this.broadcast({
      type: 'player_leave',
      id: connectionId,
    });
    if (this.combat && this.clients.size > 0) {
      this.broadcast({
        type: 'combat_state',
        state: this.combat.getSnapshot(),
      });
    }
    return { ...existing, combatCarry };
  }

  private clearTalkingClient(connectionId: string): void {
    for (const npc of this.npcs) {
      npc.talkingClients.delete(connectionId);
    }
  }

  broadcastRoomsUpdate(rooms: RoomSummary[], openLofts?: OpenLoftEntry[]): void {
    this.broadcast(openLofts ? { type: 'rooms_update', rooms, openLofts } : { type: 'rooms_update', rooms });
  }

  /** After an obstacle change: push anyone standing inside one to the nearest free spot */
  nudgeBlockedPlayers(): void {
    const props = getRoomDefinition(this.roomId).props;
    for (const c of this.clients.values()) {
      const { x, y } = c.player;
      if (c.player.seated && props.some((p) => getPropSeats(p).some((s) => s.x === x && s.y === y))) continue;
      const free = resolveCollisions(x, y, PLAYER_RADIUS, this.roomId);
      if (free.x === x && free.y === y && !c.player.seated) continue;
      c.player.x = free.x;
      c.player.y = free.y;
      c.player.seated = false;
      this.dirtyMoves.set(c.connectionId, {
        delta: { id: c.connectionId, x: free.x, y: free.y, facing: c.player.facing, seated: false },
        forceSelf: true,
      });
    }
    this.flushDirtyMoves();
  }

  hasNearbyHumanForUser(userId: string, radius: number): boolean {
    const rSq = radius * radius;
    const userClients: ConnectedClient[] = [];
    for (const client of this.clients.values()) {
      if (client.user.id === userId) {
        userClients.push(client);
      }
    }
    if (userClients.length === 0) return false;
    for (const other of this.clients.values()) {
      if (other.user.id === userId) continue;
      for (const self of userClients) {
        const dx = other.player.x - self.player.x;
        const dy = other.player.y - self.player.y;
        if (dx * dx + dy * dy <= rSq) return true;
      }
    }
    return false;
  }

  getConnectionIdsForUser(userId: string): string[] {
    const ids: string[] = [];
    for (const client of this.clients.values()) {
      if (client.user.id === userId) ids.push(client.connectionId);
    }
    return ids;
  }

  setPlayerHeldItem(connectionId: string, heldItemId: PocketItemId | null): void {
    const client = this.clients.get(connectionId);
    if (!client) return;
    client.player.heldItemId = heldItemId;
    this.broadcast({
      type: 'player_held_item',
      id: connectionId,
      heldItemId,
    });
  }

  setPlayerClubBadge(connectionId: string, clubBadge: ClubBadge | null): void {
    const client = this.clients.get(connectionId);
    if (!client) return;
    client.player.clubBadge = clubBadge;
    this.broadcast({
      type: 'player_club_badge',
      id: connectionId,
      clubBadge,
    });
  }

  triggerPlayerEmote(connectionId: string, emote: EmoteId): void {
    const client = this.clients.get(connectionId);
    if (!client) return;
    const timestamp = Date.now();
    client.player.lastEmote = { emote, timestamp };
    this.broadcast({
      type: 'emote',
      id: connectionId,
      emote,
      timestamp,
    });
  }

  isCelebrating(): boolean {
    return Boolean(this.celebration && this.celebration.endsAt > Date.now());
  }

  findPlayerById(targetId: string): PlayerState | null {
    const direct = this.clients.get(targetId);
    if (direct) return direct.player;
    const base = targetId.split('#')[0] ?? targetId;
    for (const client of this.clients.values()) {
      if (client.connectionId.split('#')[0] === base) return client.player;
    }
    const npc = this.npcs.find((n) => n.player.id === targetId);
    return npc ? npc.player : null;
  }

  triggerCelebration(wishedBy: string): RoomCelebrationState {
    this.celebration = {
      wishedBy,
      endsAt: Date.now() + FOUNTAIN_CELEBRATION_MS,
    };
    this.broadcast({
      type: 'room_celebration',
      celebration: this.celebration,
    });
    return this.celebration;
  }

  broadcastTreatGift(event: TreatGiftEvent): void {
    this.broadcast({
      type: 'treat_gifted',
      event,
    });
  }

  seatPlayer(connectionId: string, x: number, y: number, facing: Direction): void {
    const client = this.clients.get(connectionId);
    if (!client) return;
    client.player.x = x;
    client.player.y = y;
    client.player.facing = facing;
    client.player.seated = true;
    this.dirtyMoves.set(connectionId, {
      delta: {
        id: connectionId,
        x,
        y,
        facing,
        seated: true,
      },
      forceSelf: true,
    });
    this.flushDirtyMoves();
  }

  broadcastStalls(stalls: MarketStallState[]): void {
    this.broadcast({
      type: 'room_stalls',
      stalls: publicStalls(stalls),
    });
  }

  sendToUser(userId: string, payload: ServerMessage): void {
    for (const client of this.clients.values()) {
      if (client.user.id === userId) {
        client.send(payload);
      }
    }
  }

  handleClientRawMessage(connectionId: string, rawText: string): void {
    const client = this.clients.get(connectionId);
    if (!client) return;

    const msg = parseClientMessage(rawText, client.send);
    if (msg) {
      this.handleParsedMessage(connectionId, msg);
    }
  }

  /** Room chat and whispers share one rate bucket */
  allowChat(client: ConnectedClient, now: number): boolean {
    client.chatTimestamps = client.chatTimestamps.filter((ts) => now - ts < CHAT_RATE_WINDOW_MS);
    if (client.chatTimestamps.length >= CHAT_RATE_MAX) {
      client.send({ type: 'error', message: 'Slow down a tiny bit!' });
      return false;
    }
    client.chatTimestamps.push(now);
    return true;
  }

  handleParsedMessage(connectionId: string, msg: ClientMessage): void {
    const client = this.clients.get(connectionId);
    if (!client) return;

    // All rooms: combat_set_build and combat_select_title write to the DB
    if (msg.type.startsWith('combat_')) {
      const now = Date.now();
      client.combatTimestamps = client.combatTimestamps.filter(
        (ts) => now - ts < COMBAT_RATE_WINDOW_MS
      );
      if (client.combatTimestamps.length >= COMBAT_RATE_MAX) return;
      client.combatTimestamps.push(now);
    }

    switch (msg.type) {
      case 'move': {
        // Downed in a run: immobile until revived (#129)
        if (this.combat?.isDowned(connectionId)) break;
        const now = Date.now();
        // Sent before the client saw its push: it would drag the player back (#223)
        if ((msg.pushAck ?? 0) < client.pushSeq && now < client.pushAckDeadline) break;
        if (!client.movedInRoom) {
          client.movedInRoom = true;
          this.onPlayerAction?.(client.user.id, { kind: 'move' });
        }
        // Budget starts at the burst, refills at a tolerant speed and caps at one second of travel plus the burst,
        // so lag bursts pass but message spam cannot add distance (#81)
        const w = COMBAT_TUNING.world;
        const moveRate = PLAYER_SPEED * (this.combat ? w.combatMoveRateMult : w.moveRateMult);
        const elapsedSec = Math.min(1.0, Math.max(0, now - client.lastMoveAt) / 1000);
        client.moveBudget = Math.min(
          moveRate + (this.combat ? w.combatMoveBurstPx : w.moveBurstPx),
          client.moveBudget + moveRate * elapsedSec
        );
        client.lastMoveAt = now;

        let targetX = msg.x;
        let targetY = msg.y;
        let clampedBySpeed = false;

        const prevX = client.player.x;
        const prevY = client.player.y;
        // Seated moves skip the speed and wall checks, so they must land on a real, free seat near the player (#81, #190)
        const seated =
          !this.combat &&
          Boolean(msg.seated) &&
          getRoomDefinition(this.roomId).props.some((p) =>
            getPropSeats(p).some(
              (s) =>
                Math.abs(s.x - msg.x) <= 2 &&
                Math.abs(s.y - msg.y) <= 2 &&
                Math.hypot(s.x - prevX, s.y - prevY) <= p.radius + COMBAT_TUNING.world.propReachPx
            )
          ) &&
          !isSeatTaken(
            msg.x,
            msg.y,
            [...this.clients.values()].filter((c) => c !== client).map((c) => c.player)
          );
        const dx = targetX - prevX;
        const dy = targetY - prevY;
        const dist = Math.hypot(dx, dy);
        const maxDist = client.moveBudget;
        if (!seated) client.moveBudget -= Math.min(dist, maxDist);

        if (!seated && dist > maxDist) {
          const ratio = maxDist / dist;
          targetX = prevX + dx * ratio;
          targetY = prevY + dy * ratio;
          clampedBySpeed = true;
        }

        const resolved = seated
          ? { x: Math.round(targetX * 10) / 10, y: Math.round(targetY * 10) / 10 }
          : resolveCollisions(targetX, targetY, PLAYER_RADIUS, this.roomId);

        client.player.x = resolved.x;
        client.player.y = resolved.y;
        client.player.facing = msg.facing;
        client.player.seated = seated;

        if (
          client.player.fishing &&
          !seated &&
          Math.hypot(resolved.x - prevX, resolved.y - prevY) > 2
        ) {
          client.player.fishing = null;
          this.broadcast({
            type: 'player_fishing',
            id: connectionId,
            fishing: null,
          });
        }

        const prevDirty = this.dirtyMoves.get(connectionId);
        this.dirtyMoves.set(connectionId, {
          delta: {
            id: connectionId,
            x: resolved.x,
            y: resolved.y,
            facing: msg.facing,
            seated,
          },
          forceSelf:
            clampedBySpeed || (Boolean(msg.seated) && !seated) || Boolean(prevDirty?.forceSelf),
        });
        // Auto-release any NPC conversation if the player walked well out of talk range
        for (const npc of this.npcs) {
          if (
            npc.talkingClients.has(connectionId) &&
            Math.hypot(resolved.x - npc.player.x, resolved.y - npc.player.y) > NPC_TALK_RELEASE_DIST
          ) {
            npc.talkingClients.delete(connectionId);
          }
        }

        this.onPlayerMove?.(connectionId, resolved.x, resolved.y);
        this.minigames.handlePlayerStep(
          connectionId,
          client.user.id,
          client.player.username,
          resolved.x,
          resolved.y
        );
        break;
      }
      case 'chat': {
        const now = Date.now();
        if (!this.allowChat(client, now)) return;

        const scope: ChatScope = msg.scope ?? 'room';
        const cleanText = normalizeChatText(msg.text);
        if (!cleanText) return;
        const chatMessage: ChatMessage = {
          id: crypto.randomUUID(),
          playerId: connectionId,
          username: client.player.username,
          provider: client.player.provider,
          avatarId: client.player.avatarId,
          text: cleanText,
          scope,
          timestamp: now,
        };

        client.player.lastMessage = { text: cleanText, timestamp: now, scope };
        if (scope === 'nearby') {
          this.broadcastWithinRadius(
            client.player.x,
            client.player.y,
            PROXIMITY_CHAT_RADIUS,
            connectionId,
            { type: 'chat', message: chatMessage }
          );
        } else {
          this.pushChat(chatMessage);
          this.broadcast({ type: 'chat', message: chatMessage });
          this.minigames.handleChatGuess(
            connectionId,
            client.user.id,
            client.player.username,
            cleanText
          );
        }

        // Chat-triggered expressive emote (WEBFISHING / FFXIV charm with zero extra commands)
        const autoEmote = inferChatEmote(cleanText);
        if (autoEmote) {
          client.player.lastEmote = { emote: autoEmote, timestamp: now };
          this.broadcast({
            type: 'emote',
            id: connectionId,
            emote: autoEmote,
            timestamp: now,
          });
        }
        this.tryPulseClubVibe(client, now);
        break;
      }
      case 'emote': {
        const now = Date.now();
        client.player.lastEmote = { emote: msg.emote, timestamp: now };
        this.broadcast({
          type: 'emote',
          id: connectionId,
          emote: msg.emote,
          timestamp: now,
        });
        this.onPlayerAction?.(client.user.id, { kind: 'emote' });
        this.tryPulseClubVibe(client, now);
        break;
      }
      case 'ping': {
        const now = Date.now();
        if (now - client.lastPingAt < PING_COOLDOWN_MS) break;
        client.lastPingAt = now;
        const { width, height } = getRoomSize(this.roomId);
        const x = Math.max(0, Math.min(width, msg.x));
        const y = Math.max(0, Math.min(height, msg.y));
        const ping: WorldPing = {
          id: crypto.randomUUID(),
          fromId: connectionId,
          fromName: client.player.username,
          x,
          y,
          kind: msg.kind ?? 'alert',
          ...(msg.targetId !== undefined ? { targetId: msg.targetId } : {}),
          createdAt: now,
          expiresAt: now + PING_DURATION_MS,
        };
        this.broadcast({ type: 'ping', ping });
        break;
      }
      case 'avatar': {
        client.player.avatarId = msg.avatarId;
        client.player.avatarCustom = null;
        client.user.avatarId = msg.avatarId;
        client.user.avatarCustom = null;
        this.broadcast({
          type: 'player_avatar',
          id: connectionId,
          avatarId: msg.avatarId,
        });
        break;
      }
      case 'profile': {
        const resyncSelfProfile = () => {
          client.send({
            type: 'player_profile',
            id: connectionId,
            statusText: client.player.statusText ?? null,
            nameColor: client.player.nameColor ?? 'default',
            avatarCustom: client.player.avatarCustom ?? null,
            username: client.player.username,
          });
        };
        if (!profileLimiter.allow(client.user.id).ok) {
          resyncSelfProfile();
          client.send({ type: 'error', message: 'Slow down a tiny bit!' });
          return;
        }
        if (msg.username !== undefined) {
          const next = normalizeUsername(msg.username);
          if (next !== client.player.username) {
            const error = usernameError(next);
            if (error) {
              resyncSelfProfile();
              client.send({ type: 'error', message: error });
              return;
            }
            const lowerNext = next.toLowerCase();
            let taken = Boolean(this.isUsernameTaken?.(next, client.user.id));
            if (!taken) {
              for (const other of this.clients.values()) {
                if (
                  other.user.id !== client.user.id &&
                  other.player.username.toLowerCase() === lowerNext
                ) {
                  taken = true;
                  break;
                }
              }
            }
            if (taken) {
              resyncSelfProfile();
              client.send({ type: 'error', message: 'Name taken' });
              return;
            }
            if (!wsRenameLimiter.allow(client.user.id).ok) {
              resyncSelfProfile();
              client.send({ type: 'error', message: 'Try later' });
              return;
            }
            client.player.username = next;
            client.user.username = next;
          }
        }
        if (msg.statusText !== undefined) {
          const clean = msg.statusText.length > 0 ? sanitizeChatText(msg.statusText) || null : null;
          client.player.statusText = clean;
          client.user.statusText = clean;
        }
        if (msg.nameColor !== undefined) {
          client.player.nameColor = msg.nameColor;
          client.user.nameColor = msg.nameColor;
        }
        if (msg.avatarCustom !== undefined) {
          const custom = sanitizeAvatarCustom(msg.avatarCustom);
          client.player.avatarCustom = custom;
          client.user.avatarCustom = custom;
        }
        this.broadcast({
          type: 'player_profile',
          id: connectionId,
          statusText: client.player.statusText ?? null,
          nameColor: client.player.nameColor ?? 'default',
          avatarCustom: client.player.avatarCustom ?? null,
          username: client.player.username,
        });
        break;
      }
      case 'jukebox': {
        this.jukeboxTrack = msg.track;
        this.broadcast({
          type: 'room_jukebox',
          track: msg.track,
          changedBy: client.player.username,
        });
        if (msg.track !== 'off') {
          this.onPlayerAction?.(client.user.id, { kind: 'jukebox' });
        }
        break;
      }
      case 'arcade_start': {
        if (!this.isNearProp(client, (p) => p.kind === 'arcade')) break;
        client.arcadeRun = { gameId: msg.gameId, startedAt: Date.now() };
        break;
      }
      case 'arcade_score': {
        const gameId: ArcadeGameId = msg.gameId ?? 'star-catch';
        const run = client.arcadeRun;
        client.arcadeRun = null;
        const elapsedSec = run ? (Date.now() - run.startedAt) / 1000 : 0;
        const durationSec = ARCADE_GAMES.find((g) => g.id === gameId)!.durationSec;
        if (
          !run ||
          run.gameId !== gameId ||
          elapsedSec * 1000 > durationSec * 1000 + COMBAT_TUNING.economy.arcadeGraceMs ||
          msg.score >
            Math.ceil(elapsedSec * COMBAT_TUNING.economy.arcadeMaxScorePerSec) +
              COMBAT_TUNING.economy.arcadeScoreAllowance
        ) {
          break;
        }
        if (this.onRecordArcadeScore) {
          this.arcadeScoresByGame[gameId] = this.onRecordArcadeScore(
            client.user.id,
            client.player.username,
            msg.score,
            gameId
          );
        } else {
          const list = this.arcadeScoresByGame[gameId];
          const existing = list.find((e) => e.username === client.player.username);
          if (!existing) {
            list.push({
              gameId,
              username: client.player.username,
              score: msg.score,
              updatedAt: Date.now(),
            });
          } else if (msg.score > existing.score) {
            existing.score = msg.score;
            existing.updatedAt = Date.now();
          }
          this.arcadeScoresByGame[gameId] = [...list]
            .sort((a, b) => b.score - a.score)
            .slice(0, 5);
        }
        this.arcadeHighScores = this.arcadeScoresByGame['star-catch'];
        this.broadcast({
          type: 'arcade_leaderboard',
          gameId,
          scores: this.arcadeScoresByGame[gameId],
          scoresByGame: this.arcadeScoresByGame,
        });
        this.onPlayerAction?.(client.user.id, { kind: 'arcade_score', score: msg.score });
        break;
      }
      case 'fishing_state': {
        if (msg.fishing === null) {
          client.player.fishing = null;
          this.broadcast({ type: 'player_fishing', id: connectionId, fishing: null });
          break;
        }
        const spot = getRoomDefinition(this.roomId).props.find(
          (p) => p.id === msg.fishing!.spotId && p.kind === 'fishing_spot'
        );
        if (!spot) break;
        const clamped = {
          spotId: spot.id,
          bobberX: Math.max(0, Math.min(getRoomSize(this.roomId).width, Math.round(msg.fishing.bobberX))),
          bobberY: Math.max(0, Math.min(getRoomSize(this.roomId).height, Math.round(msg.fishing.bobberY))),
          biting: Boolean(msg.fishing.biting),
          ...(msg.fishing.rodId ? { rodId: msg.fishing.rodId } : {}),
        };
        client.player.fishing = clamped;
        this.broadcast({
          type: 'player_fishing',
          id: connectionId,
          fishing: clamped,
        });
        break;
      }
      case 'npc_interact': {
        this.clearTalkingClient(connectionId);
        if (!msg.npcId) break;
        const npc = this.npcs.find((n) => n.player.id === msg.npcId);
        if (!npc) break;
        npc.talkingClients.add(connectionId);
        this.onPlayerAction?.(client.user.id, { kind: 'npc_talk' });
        const faceTowardPlayer = facingBetween(
          npc.player.x,
          npc.player.y,
          client.player.x,
          client.player.y,
          npc.player.facing
        );
        if (faceTowardPlayer !== npc.player.facing) {
          npc.player.facing = faceTowardPlayer;
          this.dirtyMoves.set(npc.player.id, {
            delta: {
              id: npc.player.id,
              x: npc.player.x,
              y: npc.player.y,
              facing: faceTowardPlayer,
            },
            forceSelf: true,
          });
          this.flushDirtyMoves();
        }
        break;
      }
      case 'brew_start': {
        const prop = getRoomDefinition(this.roomId).props.find(
          (p) => p.id === msg.propId && p.kind === 'brew_station'
        );
        if (!prop || this.activeBrews.has(msg.propId)) break;
        if (!this.isNearProp(client, (p) => p.id === msg.propId)) break;

        const now = Date.now();
        if (now - (this.lastBrewStartByUser.get(client.user.id) ?? -Infinity) < COMBAT_TUNING.economy.brewStartCooldownMs) {
          client.send({ type: 'error', message: 'Brew again soon' });
          break;
        }
        this.lastBrewStartByUser.set(client.user.id, now);
        const state: BrewStationState = {
          propId: msg.propId,
          recipeId: msg.recipeId,
          hostConnectionId: connectionId,
          hostName: client.player.username,
          helperIds: [],
          helperNames: [],
          startedAt: now,
          readyAt: now + BREW_DURATION_MS,
          durationMs: BREW_DURATION_MS,
          stirCount: 0,
        };
        const timer = setTimeout(() => this.completeBrew(msg.propId), BREW_DURATION_MS);
        this.activeBrews.set(msg.propId, {
          state,
          hostUserId: client.user.id,
          helperUserIds: new Map(),
          lastStirByConn: new Map(),
          timer,
        });
        this.broadcast({ type: 'room_brews', brews: this.getActiveBrews() });
        break;
      }
      case 'brew_stir': {
        const brew = this.activeBrews.get(msg.propId);
        if (!brew || !this.isNearProp(client, (p) => p.id === msg.propId)) break;

        const now = Date.now();
        const lastStir = brew.lastStirByConn.get(connectionId) ?? 0;
        if (now - lastStir < BREW_STIR_COOLDOWN_MS) break;

        brew.lastStirByConn.set(connectionId, now);
        brew.state.stirCount += 1;

        if (connectionId !== brew.state.hostConnectionId) {
          if (!brew.state.helperIds.includes(connectionId)) {
            brew.state.helperIds.push(connectionId);
            brew.state.helperNames.push(client.player.username);
            brew.helperUserIds.set(connectionId, client.user.id);
          }
          brew.state.readyAt -= BREW_HELPER_STIR_REDUCTION_MS;
        } else {
          brew.state.readyAt -= BREW_HOST_STIR_REDUCTION_MS;
        }

        this.triggerPlayerEmote(connectionId, 'sparkle');

        if (brew.state.readyAt <= now) {
          this.completeBrew(msg.propId);
        } else {
          if (brew.timer) {
            clearTimeout(brew.timer);
          }
          brew.timer = setTimeout(
            () => this.completeBrew(msg.propId),
            Math.max(10, brew.state.readyAt - now)
          );
          this.broadcast({ type: 'room_brews', brews: this.getActiveBrews() });
        }
        break;
      }
      case 'jam_note': {
        const prop = getRoomDefinition(this.roomId).props.find(
          (p) => p.id === msg.propId && p.kind === 'jam_circle'
        );
        if (!prop) break;

        const now = Date.now();
        client.jamTimestamps = client.jamTimestamps.filter(
          (ts) => now - ts < JAM_RATE_WINDOW_MS
        );
        if (client.jamTimestamps.length >= JAM_RATE_MAX) break;
        client.jamTimestamps.push(now);

        this.broadcast({
          type: 'jam_note',
          note: {
            id: crypto.randomUUID(),
            playerId: connectionId,
            username: client.player.username,
            propId: msg.propId,
            instrument: msg.instrument,
            noteIndex: msg.noteIndex,
            timestamp: now,
          },
        });
        break;
      }
      case 'tabletop_join': {
        this.minigames.joinTabletop(
          connectionId,
          client.user.id,
          client.player.username,
          msg.propId
        );
        break;
      }
      case 'tabletop_leave': {
        this.minigames.leaveTabletop(connectionId, msg.propId);
        break;
      }
      case 'tabletop_add_bot': {
        this.minigames.addBot(connectionId, msg.propId);
        break;
      }
      case 'tabletop_move': {
        this.minigames.handleMove(connectionId, msg.propId, {
          col: msg.col,
          element: msg.element,
        });
        break;
      }
      case 'sketch_join': {
        this.minigames.joinSketch(
          connectionId,
          client.user.id,
          client.player.username,
          msg.propId
        );
        break;
      }
      case 'sketch_leave': {
        this.minigames.leaveSketch(connectionId, msg.propId);
        break;
      }
      case 'sketch_start': {
        this.minigames.startSketchRound(
          connectionId,
          client.user.id,
          client.player.username,
          msg.propId
        );
        break;
      }
      case 'sketch_stroke': {
        this.minigames.addStroke(connectionId, msg.propId, {
          x1: msg.x1,
          y1: msg.y1,
          x2: msg.x2,
          y2: msg.y2,
          color: msg.color,
          size: msg.size,
        });
        break;
      }
      case 'sketch_clear': {
        this.minigames.clearSketch(connectionId, msg.propId);
        break;
      }
      case 'sketch_guess': {
        if (!this.allowChat(client, Date.now())) return;
        const cleanText = sanitizeChatText(msg.text);
        if (!cleanText) return;
        this.minigames.handleSketchGuess(
          connectionId,
          client.user.id,
          client.player.username,
          msg.propId,
          cleanText
        );
        break;
      }
      case 'tile_flip_start': {
        this.minigames.startTileFlip(msg.propId);
        break;
      }
      case 'combat_attack': {
        this.combat?.attackPrimary(connectionId, msg.aimX, msg.aimY, Date.now(), msg.castNonce);
        break;
      }
      case 'combat_charge_start': {
        this.combat?.startCharge(connectionId, msg.aimX, msg.aimY, Date.now());
        break;
      }
      case 'combat_charge_release': {
        this.combat?.releaseCharge(connectionId, msg.aimX, msg.aimY, Date.now(), msg.castNonce);
        break;
      }
      case 'combat_charge_cancel': {
        this.combat?.cancelCharge(connectionId, Date.now());
        break;
      }
      case 'combat_shield': {
        this.combat?.setShield(connectionId, msg.active, msg.aimX, msg.aimY, Date.now());
        break;
      }
      case 'combat_dodge': {
        this.combat?.dodgeRoll(connectionId, msg.dirX, msg.dirY);
        break;
      }
      case 'combat_cheer_revive': {
        // A cheer is a revive channel now, like in runs (#189)
        this.combat?.setReviveChannel(connectionId, msg.targetId);
        break;
      }
      case 'combat_ability': {
        this.combat?.castWeaponAbility(connectionId, msg.slot, msg.aimX, msg.aimY, Date.now(), msg.castNonce);
        break;
      }
      case 'combat_set_build': {
        // In combat rooms the build only changes at an Armory, never mid-fight
        if (
          this.combat &&
          !getRoomDefinition(this.roomId).props.some(
            (p) =>
              p.kind === 'armory' &&
              Math.hypot(client.player.x - p.x, client.player.y - p.y) <= p.radius + 48
          )
        ) {
          client.send({ type: 'error', message: 'Build is locked in combat' });
          break;
        }
        const progress = this.getInitialCombatProgress?.(client.user.id);
        if (!progress || !this.onCombatLoadoutChanged) break;
        const build = { weapons: msg.weapons, abilities: msg.abilities };
        const error = validateCombatBuild(build, progress.masteryXp);
        if (error) {
          client.send({ type: 'error', message: error });
          break;
        }
        const nextLoadout = applyCombatBuild(progress.loadout, build);
        if (this.combat && !this.combat.setBuild(connectionId, nextLoadout)) {
          client.send({ type: 'error', message: 'Build is locked in combat' });
          break;
        }
        this.onCombatLoadoutChanged(client.user.id, nextLoadout);
        this.onPlayerAction?.(client.user.id, { kind: 'build_change', weapons: msg.weapons });
        break;
      }
      case 'combat_stance': {
        this.combat?.switchStance(connectionId, msg.stance);
        break;
      }
      case 'combat_equip': {
        this.combat?.equipGear(connectionId, msg.slot, msg.gearId);
        break;
      }
      case 'combat_select_title': {
        this.onCombatSelectTitle?.(client.user.id, msg.title);
        break;
      }
      case 'dungeon_skip_intro': {
        this.combat?.skipIntro(connectionId);
        break;
      }
      case 'dungeon_revive_channel': {
        this.combat?.setReviveChannel(connectionId, msg.targetId);
        break;
      }
      case 'dungeon_buy_buff': {
        this.combat?.buyRunBuff(connectionId, msg.buffId);
        break;
      }
      case 'dungeon_shrine_take': {
        this.combat?.takeShrineBuff(connectionId, msg.buffId);
        break;
      }
      case 'dungeon_campfire_rest': {
        this.combat?.restAtCampfire(connectionId);
        break;
      }
      case 'dungeon_enter':
      case 'dungeon_leave':
      case 'dungeon_post_action':
      case 'dungeon_admin_cmd':
      case 'club_enter_lounge':
      case 'club_leave_lounge':
      case 'club_set_layout':
      case 'switch_room':
      case 'stall_open':
      case 'stall_close':
      case 'stall_buy':
      case 'trade_request':
      case 'trade_respond':
      case 'trade_update':
      case 'trade_lock':
      case 'trade_confirm':
      case 'trade_cancel':
      case 'party_invite':
      case 'party_respond':
      case 'party_leave':
      case 'party_kick':
      case 'party_promote':
      case 'whisper':
        // Handled by RoomManager / TradingManager / PartyManager
        break;
    }
  }

  tickNpc(now: number = Date.now()): void {
    if (this.clients.size === 0 || this.npcs.length === 0) return;
    // Patrol is per NPC and timed (#361); idle turns and chatter stay on the round-robin pick below
    const moved = new Set<SeededNpc>();
    for (const n of this.npcs) if (this.stepNpcRoute(n, now)) moved.add(n);

    this.npcTickCount += 1;
    const npc = this.npcs[this.npcTickCount % this.npcs.length];
    if (!npc) return;

    // Never walk off or turn away while a player is actively talking to this NPC
    if (npc.talkingClients.size > 0) return;

    npc.selectCount += 1;

    if (!moved.has(npc) && npc.idleFacings.length > 1 && npc.selectCount % 2 === 0) {
      const nextFacing =
        npc.idleFacings[Math.floor(npc.selectCount / 2) % npc.idleFacings.length] ??
        npc.player.facing;
      if (nextFacing !== npc.player.facing) {
        npc.player.facing = nextFacing;
        this.dirtyMoves.set(npc.player.id, {
          delta: {
            id: npc.player.id,
            x: npc.player.x,
            y: npc.player.y,
            facing: nextFacing,
          },
          forceSelf: true,
        });
      }
    }

    if (this.npcTickCount % NPC_CHATTER_EVERY_TICKS === 0) {
      const line = npc.lines[Math.floor(Math.random() * npc.lines.length)];
      if (line) {
        const now = Date.now();
        const chatMessage: ChatMessage = {
          id: crypto.randomUUID(),
          playerId: npc.player.id,
          username: npc.player.username,
          provider: 'npc',
          avatarId: npc.player.avatarId,
          text: line,
          timestamp: now,
        };
        npc.player.lastMessage = { text: line, timestamp: now };
        this.pushChat(chatMessage);
        this.broadcast({ type: 'chat', message: chatMessage });
      }
    } else if (this.npcTickCount % 3 === 0) {
      const emote = npc.emotes[Math.floor(Math.random() * npc.emotes.length)] ?? 'wave';
      const now = Date.now();
      npc.player.lastEmote = { emote, timestamp: now };
      this.broadcast({
        type: 'emote',
        id: npc.player.id,
        emote,
        timestamp: now,
      });
    }
  }

  private pushChat(message: ChatMessage): void {
    this.chatHistory.push(message);
    if (this.chatHistory.length > MAX_CHAT_HISTORY) {
      this.chatHistory.splice(0, this.chatHistory.length - MAX_CHAT_HISTORY);
    }
  }

  /** Server-side move the client must take (combat placement, map publish). */
  private forceMove(connId: string, x: number, y: number, facing: Direction): void {
    const c = this.clients.get(connId);
    if (!c) return;
    c.player.x = x;
    c.player.y = y;
    c.player.facing = facing;
    c.player.seated = false;
    c.lastMoveAt = Date.now();
    this.dirtyMoves.set(connId, {
      delta: { id: connId, x, y, facing, seated: false },
      forceSelf: true,
    });
    this.flushDirtyMoves();
    this.onPlayerMove?.(connId, x, y);
  }

  /** After a live map publish (#247/#267): NPCs take their new posts and routes; mobs their new posts. */
  /** Starts the walk to the next node once its pause has passed (#361, #362); false while talking, walking, waiting or done. */
  private stepNpcRoute(npc: SeededNpc, now: number): boolean {
    if (npc.talkingClients.size > 0 || npc.path.length > 0) return false;
    const wait = npc.waypoints[npc.waypointIndex]?.waitMs ?? npc.pauseMs ?? COMBAT_TUNING.world.npcPatrolPauseMs;
    if (now - npc.lastMoveAt < wait) return false;
    const step = nextRouteStep(npc.waypointIndex, npc.waypoints.length, npc.patrol, npc.dir);
    const target = step && npc.waypoints[step.index];
    if (!step || !target) return false;
    npc.waypointIndex = step.index;
    npc.dir = step.dir;
    npc.path = findPath(this.roomId, npc.player, target);
    return true;
  }

  /** Walks NPCs along their paths at tuning.world.npcWalkSpeedPx; paused while a player talks to them (#362). */
  private advanceNpcs(dtMs: number, now: number): void {
    for (const npc of this.npcs) {
      if (npc.path.length === 0 || npc.talkingClients.size > 0) continue;
      let budget = (COMBAT_TUNING.world.npcWalkSpeedPx * dtMs) / 1000;
      let next = npc.path[0];
      while (next && budget > 0) {
        const dx = next.x - npc.player.x;
        const dy = next.y - npc.player.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0) npc.player.facing = facingBetween(npc.player.x, npc.player.y, next.x, next.y, npc.player.facing);
        if (dist <= budget) {
          npc.player.x = next.x;
          npc.player.y = next.y;
          budget -= dist;
          npc.path.shift();
          next = npc.path[0];
        } else {
          npc.player.x += (dx / dist) * budget;
          npc.player.y += (dy / dist) * budget;
          budget = 0;
        }
      }
      if (npc.path.length === 0) npc.lastMoveAt = now;
      const p = npc.player;
      this.dirtyMoves.set(p.id, { delta: { id: p.id, x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, facing: p.facing }, forceSelf: true });
    }
  }

  applyMapPosts(): void {
    const tpl = resolveRoomTemplateId(this.roomId);
    const posts = getRoomDefinition(tpl).npcs ?? [];
    for (const npc of this.npcs) {
      const post = posts.find((p) => p.id === npc.player.id);
      if (!post) continue;
      npc.player.x = post.x;
      npc.player.y = post.y;
      npc.player.facing = post.facing;
      Object.assign(npc, patrolOf(post, Date.now()));
      this.dirtyMoves.set(npc.player.id, { delta: { id: npc.player.id, x: post.x, y: post.y, facing: post.facing }, forceSelf: true });
    }
    this.flushDirtyMoves();
    this.combat?.applyMobSpawns();
  }

  /** After a live map publish (#247): players now inside a collider or past the edge move to the nearest open spot. */
  relocateBlocked(): void {
    for (const [connId, c] of this.clients) {
      const p = resolveCollisions(c.player.x, c.player.y, PLAYER_RADIUS, this.roomId);
      if (p.x !== c.player.x || p.y !== c.player.y) this.forceMove(connId, p.x, p.y, c.player.facing);
    }
  }

  broadcast(payload: ServerMessage): void {
    for (const client of this.clients.values()) {
      client.send(payload);
    }
  }

  private broadcastExcept(excludedId: string, payload: ServerMessage): void {
    for (const client of this.clients.values()) {
      if (client.connectionId !== excludedId) {
        client.send(payload);
      }
    }
  }

  private broadcastWithinRadius(
    originX: number,
    originY: number,
    radius: number,
    senderId: string,
    payload: ServerMessage
  ): void {
    const rSq = radius * radius;
    for (const client of this.clients.values()) {
      if (client.connectionId === senderId) {
        client.send(payload);
        continue;
      }
      const dx = client.player.x - originX;
      const dy = client.player.y - originY;
      if (dx * dx + dy * dy <= rSq) {
        client.send(payload);
      }
    }
  }
}

export interface TradingHandler {
  getStallsForRoom(roomId: RoomId): MarketStallState[];
  handleMessage(connectionId: string, msg: ClientMessage): boolean;
  handlePlayerMoved(connectionId: string, x: number, y: number): void;
  isBusyConnection(connectionId: string): boolean;
  handlePlayerRoomChangeOrDisconnect(
    connectionId: string,
    reason: 'disconnected' | 'cancelled'
  ): void;
}

export interface PartyHandler {
  getPartyForUser(userId: string): PartyState | null;
  getPartyMemberIds(partyId: string): string[];
  handleMessage(connectionId: string, msg: ClientMessage, now?: number): boolean;
  handlePlayerConnected(connectionId: string, userId: string, now?: number): void;
  handlePlayerDisconnected(connectionId: string, userId: string, now?: number): void;
  handlePlayerRoomChanged(userId: string): void;
  stop(): void;
}

// Fixed dev save target; never derived from client input
/** Message types outside the shared budget: they have their own limits or a per-round cap. */
const UNBUDGETED_MESSAGES = new Set(['move', 'jam_note', 'sketch_stroke', 'dev_combat_tuning', 'dev_combat_tuning_save']);
type LimitKey = keyof typeof COMBAT_TUNING.limits;
const MESSAGE_COOLDOWNS: Partial<Record<ClientMessage['type'], LimitKey>> = {
  switch_room: 'roomSwitchCooldownMs',
  loft_enter: 'roomSwitchCooldownMs',
  club_enter_lounge: 'roomSwitchCooldownMs',
  club_leave_lounge: 'roomSwitchCooldownMs',
  dungeon_enter: 'roomSwitchCooldownMs',
  dungeon_join_party: 'roomSwitchCooldownMs',
  dungeon_leave: 'roomSwitchCooldownMs',
  dungeon_post_action: 'roomSwitchCooldownMs',
  emote: 'emoteCooldownMs',
  jukebox: 'jukeboxCooldownMs',
  profile: 'profileCooldownMs',
  avatar: 'profileCooldownMs',
  club_set_layout: 'clubDecorCooldownMs',
  trade_request: 'tradeRequestCooldownMs',
  party_invite: 'partyInviteCooldownMs',
  sketch_clear: 'sketchClearCooldownMs',
  dungeon_buy_buff: 'merchantBuyCooldownMs',
};

const COMBAT_TUNING_FILE = fileURLToPath(new URL('../shared/combat-tuning.json', import.meta.url));

export interface RoomManagerOptions {
  enableNpcLoop?: boolean;
  /** ADMIN_USER_IDS check for in-game admin commands (#132); absent = nobody is admin */
  isAdmin?: (userId: string) => boolean;
  /** Dev combat tuning messages are accepted only when this is explicitly false. */
  isProduction?: boolean;
  initialArcadeScores?: ArcadeScoreEntry[];
  initialArcadeScoresByGame?: Record<ArcadeGameId, ArcadeScoreEntry[]>;
  onRecordArcadeScore?: (
    userId: string,
    username: string,
    score: number,
    gameId?: ArcadeGameId
  ) => ArcadeScoreEntry[];
  getInitialHeldItem?: (userId: string) => PocketItemId | null;
  onPlayerAction?: (userId: string, action: PlayerActionEvent) => void;
  onBrewComplete?: (info: BrewCompleteInfo) => void;
  onMinigameReward?: (userId: string, baseSunbeams: number, toast: string) => void;
  onCombatReward?: (
    userId: string,
    sunbeams: number,
    enemyName: string,
    masteryXp: number,
    stance: StanceId
  ) => void;
  getInitialCombatProgress?: (userId: string) => CombatProgressionState;
  onCombatLoadoutChanged?: (userId: string, loadout: CombatLoadout) => void;
  onCombatSelectTitle?: (userId: string, title: string | null) => void;
  onDungeonCleared?: (
    userIds: string[],
    dungeonId: DungeonId,
    difficulty: DifficultyId
  ) => void;
  onDungeonWiped?: (userIds: string[], dungeonId: DungeonId, difficulty: DifficultyId, roomsCleared: number) => void;
  onDungeonRunEnded?: (result: DungeonRunResult) => void;
  getInitialClubBadge?: (userId: string) => ClubBadge | null;
  getClubLoungeSnapshot?: (
    clubId: string,
    viewerUserId: string
  ) => { allowed: boolean; error?: string; lounge?: ClubLoungeState };
  onClubSetLayout?: (
    userId: string,
    clubId: string,
    layout: ClubGridItem[]
  ) => { ok: true; layout: ClubGridItem[]; vibePoints: number } | { ok: false; error: string };
  onClubVibePulse?: (clubId: string, delta: number) => { ok: boolean; vibePoints: number };
  lofts?: LoftStore;
  isUsernameTaken?: (username: string, excludeUserId: string) => boolean;
}

export class RoomManager {
  private rooms = new Map<string, PlazaRoom>();

  /** Arena runs read their layout all through a room, so a publish waits until nobody is in that arena (#247). */
  isArenaInUse(templateId: string): boolean {
    for (const room of this.rooms.values()) {
      if (resolveRoomTemplateId(room.roomId) === templateId && room.getHumanClients().length > 0) return true;
    }
    return false;
  }

  /** Live map publish (#247): every client gets the new map; anyone in that room left inside a collider moves out. */
  applyMapUpdate(map: MapFile): void {
    // A room made in the editor (#251) gets its live room on first publish
    if (isValidRoomId(map.id) && !this.rooms.has(map.id)) this.rooms.set(map.id, this.createOverworldRoom(map.id));
    for (const room of this.rooms.values()) {
      room.broadcast({ type: 'map_update', map });
      if (resolveRoomTemplateId(room.roomId) === map.id) {
        room.relocateBlocked();
        room.applyMapPosts();
      }
    }
  }
  private loftEditLimiter = new SlidingWindowLimiter({ windowMs: 10_000, max: 10 });
  private lastRoomsUpdateAt = 0;
  private roomsUpdateTimer: ReturnType<typeof setTimeout> | null = null;
  /** Per-connection message budget and cooldown stamps (#85) */
  private msgRates = new Map<string, { tokens: number; at: number; perType: Map<string, { tokens: number; at: number }> }>();
  private playerRooms = new Map<string, string>();
  private options: RoomManagerOptions;
  private onPlayerAction?: (userId: string, action: PlayerActionEvent) => void;
  private tradingHandler?: TradingHandler;
  private partyHandler?: PartyHandler;
  private partyDungeons = new Map<string, string>();
  private dungeonPartyIds = new Map<string, string>();
  private combatCarry = new Map<string, { roomKey: string; at: number; carry: CombatCarry }>();
  /** Account id -> dungeon instance it is in; a reconnect routes straight back (#123). */
  private activeDungeonByAccount = new Map<string, string>();
  private graceSweepTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options?: RoomManagerOptions) {
    this.options = options ?? {};
    this.onPlayerAction = options?.onPlayerAction;
    if (options?.enableNpcLoop !== false) {
      this.graceSweepTimer = setInterval(() => this.sweepDungeonGrace(), 1_000);
      this.graceSweepTimer.unref?.();
    }
    for (const roomId of ROOM_IDS) this.rooms.set(roomId, this.createOverworldRoom(roomId));
  }

  /** Brew cooldown shared by every plaza room */
  private readonly lastBrewStartByUser = new Map<string, number>();

  /** A plaza room; also used when the editor publishes a new room (#251). */
  private createOverworldRoom(roomId: string): PlazaRoom {
    const options = this.options;
    const lastBrewStartByUser = this.lastBrewStartByUser;
    return new PlazaRoom({
      roomId,
      lastBrewStartByUser,
      enableNpcLoop: options?.enableNpcLoop,
      initialArcadeScores: options?.initialArcadeScores,
      initialArcadeScoresByGame: options?.initialArcadeScoresByGame,
      onRecordArcadeScore: options?.onRecordArcadeScore,
      getInitialHeldItem: options?.getInitialHeldItem,
      getInitialClubBadge: options?.getInitialClubBadge,
      onPlayerAction: options?.onPlayerAction,
      getInitialStalls: () => this.tradingHandler?.getStallsForRoom(roomId) ?? [],
      onPlayerMove: (connId, x, y) => this.tradingHandler?.handlePlayerMoved(connId, x, y),
      onBrewComplete: options?.onBrewComplete,
      onMinigameReward: options?.onMinigameReward,
      onCombatReward: options?.onCombatReward,
      getInitialCombatProgress: options?.getInitialCombatProgress,
      onCombatLoadoutChanged: options?.onCombatLoadoutChanged,
      onCombatSelectTitle: options?.onCombatSelectTitle,
      onDungeonCleared: options?.onDungeonCleared,
      onDungeonWiped: options?.onDungeonWiped,
      onDungeonRunEnded: options?.onDungeonRunEnded,
      isUsernameTaken: options?.isUsernameTaken,
    });
  }

  attachTradingHandler(handler: TradingHandler): void {
    this.tradingHandler = handler;
  }

  attachPartyHandler(handler: PartyHandler): void {
    this.partyHandler = handler;
  }

  getPartyClientInfo(connectionId: string): PartyOnlinePlayer | null {
    const roomKey = this.playerRooms.get(connectionId);
    if (!roomKey) return null;
    const room = this.getRoom(roomKey);
    const client = room.getClient(connectionId);
    if (!client) return null;
    return {
      connectionId,
      userId: client.user.id,
      username: client.player.username,
      avatarId: client.player.avatarId,
      provider: client.player.provider,
      roomId: displayRoomId(roomKey),
      inAdventureZone: room.combat !== null,
      vitals: room.combat?.getPlayerVitals(connectionId) ?? null,
      send: client.send,
    };
  }

  getPartyUserInfo(userId: string): PartyOnlinePlayer | null {
    const found = this.findUserRoom(userId);
    if (!found) return null;
    const connectionId = found.connectionIds[0];
    if (!connectionId) return null;
    return this.getPartyClientInfo(connectionId);
  }

  findOnlinePlayerByIdOrName(targetId?: string, targetName?: string): PartyOnlinePlayer | null {
    if (targetId) {
      const direct = this.getPartyClientInfo(targetId);
      if (direct) return direct;
      const resolved = accountIdFor(targetId);
      if (resolved) {
        const byAccount = this.getPartyUserInfo(resolved);
        if (byAccount) return byAccount;
      }
      const baseId = targetId.split('#')[0] ?? targetId;
      return this.getPartyUserInfo(baseId);
    }
    if (targetName) {
      const needle = targetName.trim().toLowerCase();
      if (!needle) return null;
      for (const room of this.rooms.values()) {
        for (const player of room.getHumanClients()) {
          if (player.username.toLowerCase() === needle) {
            return this.getPartyClientInfo(player.id);
          }
        }
      }
    }
    return null;
  }

  getClientInfo(connectionId: string): {
    connectionId: string;
    userId: string;
    username: string;
    roomId: RoomId;
    x: number;
    y: number;
    provider: 'discord' | 'guest' | 'npc';
    send: SendFn;
  } | null {
    const roomKey = this.playerRooms.get(connectionId);
    if (!roomKey) return null;
    const client = this.getRoom(roomKey).getClient(connectionId);
    if (!client) return null;
    return {
      connectionId,
      userId: client.user.id,
      username: client.player.username,
      roomId: roomKey as RoomId,
      x: client.player.x,
      y: client.player.y,
      provider: client.player.provider,
      send: client.send,
    };
  }

  seatClient(connectionId: string, x: number, y: number, facing: Direction): void {
    const roomKey = this.playerRooms.get(connectionId);
    if (!roomKey) return;
    this.getRoom(roomKey).seatPlayer(connectionId, x, y, facing);
  }

  broadcastStalls(roomId: RoomId, stalls: MarketStallState[]): void {
    this.getRoom(roomId).broadcastStalls(stalls);
  }

  getRoom(roomKey: string): PlazaRoom {
    return this.rooms.get(roomKey) ?? this.rooms.get('sunbeam-plaza')!;
  }

  hasRoom(roomKey: string): boolean {
    return this.rooms.has(roomKey);
  }

  getDefaultRoom(): PlazaRoom {
    return this.getRoom('sunbeam-plaza');
  }

  getRoomSummaries(): RoomSummary[] {
    return ROOM_IDS.map((id) => this.getRoom(id).getSummary());
  }

  getTotalOnline(): number {
    let total = 0;
    for (const room of this.rooms.values()) {
      total += room.getHumanCount();
    }
    return total;
  }

  getOnlinePresenceMap(): Map<
    string,
    { username: string; avatarId: AuthUser['avatarId']; roomId: RoomId; roomName: string; x: number; y: number }
  > {
    const map = new Map<
      string,
      { username: string; avatarId: AuthUser['avatarId']; roomId: RoomId; roomName: string; x: number; y: number }
    >();
    for (const [roomKey, room] of this.rooms.entries()) {
      const shownRoomId = displayRoomId(roomKey);
      for (const p of room.getHumanClients()) {
        const baseId = accountIdFor(p.id) ?? p.id;
        map.set(baseId, {
          username: p.username,
          avatarId: p.avatarId,
          roomId: shownRoomId,
          roomName: room.roomName,
          x: p.x,
          y: p.y,
        });
      }
    }
    return map;
  }

  addPlayer(
    user: AuthUser,
    send: SendFn,
    roomId: RoomId = 'sunbeam-plaza'
  ): string {
    const base = publicId(user.id);
    const connectionId = this.playerRooms.has(base) ? `${base}#${crypto.randomUUID().slice(0, 4)}` : base;

    // Reconnect mid-run: back into the same instance, not through joinPartyDungeon (boss-pull lock)
    const runKey = this.activeDungeonByAccount.get(user.id);
    const runRoom = runKey ? this.rooms.get(runKey) : undefined;
    const roomKey: string =
      runKey && runRoom && runRoom.getHumanCount() < this.getDungeonMaxPlayers() ? runKey : roomId;
    if (runKey && roomKey !== runKey) this.activeDungeonByAccount.delete(user.id);

    const room = this.getRoom(roomKey);
    this.playerRooms.set(connectionId, roomKey);
    room.addPlayer(user, send, {
      connectionId,
      rooms: this.getRoomSummaries(),
    });
    this.broadcastRoomsUpdate();
    send({ type: 'combat_tuning', overrides: getTuningOverrides() });
    this.partyHandler?.handlePlayerConnected(connectionId, user.id);
    if (!roomKey.startsWith('dungeon:')) this.offerPartyDungeonRejoin(user.id);
    return connectionId;
  }

  /** #260: a party member outside the party's live run gets the join prompt again (after a leave or a reconnect). */
  private offerPartyDungeonRejoin(accountId: string): void {
    const party = this.partyHandler?.getPartyForUser(accountId);
    const instanceId = party ? this.partyDungeons.get(party.id) : undefined;
    const room = instanceId ? this.rooms.get(instanceId) : undefined;
    const state = room?.combat?.getDungeonState();
    if (!party || !instanceId || !room || !state || state.lifecycle === 'SUMMARY' || room.isDungeonBossPulled()) return;
    if (room.getConnectionIdsForUser(accountId).length > 0) return;
    const leader = party.members.find((m) => m.userId === party.leaderId);
    this.sendToUser(accountId, {
      type: 'party_dungeon_prompt',
      prompt: {
        instanceId,
        dungeonId: state.dungeonId,
        dungeonName: DUNGEON_DEFS[state.dungeonId].name,
        difficulty: state.difficulty,
        leaderName: leader?.username ?? '',
      },
    });
  }

  private getDungeonMaxPlayers(): number {
    return Math.max(1, Math.floor(COMBAT_TUNING.party.maxSize));
  }

  getDungeonPartyId(instanceId: string): string | null {
    return this.dungeonPartyIds.get(instanceId) ?? null;
  }

  private broadcastPartyDungeonCleared(partyId: string, instanceId: string): void {
    const memberIds = this.partyHandler?.getPartyMemberIds(partyId) ?? [];
    for (const uid of memberIds) {
      this.sendToUser(uid, { type: 'party_dungeon_cleared', instanceId });
    }
  }

  onPartyMemberRemoved(
    userId: string,
    partyId: string,
    disbanded: boolean,
    remainingUserIds: string[] = []
  ): void {
    const instanceId = this.partyDungeons.get(partyId);
    if (!instanceId) return;

    this.sendToUser(userId, { type: 'party_dungeon_cleared', instanceId });

    const instance = this.rooms.get(instanceId);
    if (instance) {
      for (const connId of instance.getConnectionIdsForUser(userId)) {
        this.switchRoom(connId, 'lantern-grove', getDungeonExitSpawn());
      }
    }

    if (this.activeDungeonByAccount.get(userId) === instanceId) this.activeDungeonByAccount.delete(userId);

    if (disbanded) {
      this.partyDungeons.delete(partyId);
      this.dungeonPartyIds.delete(instanceId);
      for (const remainingId of remainingUserIds) {
        this.sendToUser(remainingId, { type: 'party_dungeon_cleared', instanceId });
      }
    }
  }

  /** Deletes an empty instance; a dungeon run in progress pauses for the grace window instead (#123). */
  private cleanupIfEmptyInstance(roomKey: string, force = false): void {
    const isLoft = roomKey.startsWith('home:');
    if (!roomKey.startsWith('dungeon:') && !roomKey.startsWith('club:') && !isLoft) return;
    const instance = this.rooms.get(roomKey);
    if (instance && instance.getHumanCount() === 0) {
      if (!force && instance.combat?.pauseRun()) return;
      for (const [accountId, key] of this.activeDungeonByAccount) {
        if (key === roomKey) this.activeDungeonByAccount.delete(accountId);
      }
      instance.combat?.abandonRun();
      instance.stopNpcLoop();
      this.rooms.delete(roomKey);
      if (isLoft || roomKey.startsWith('club:')) clearInstanceDecor(roomKey);
      else clearDungeonArena(roomKey);
      const partyId = this.dungeonPartyIds.get(roomKey);
      if (partyId) {
        this.dungeonPartyIds.delete(roomKey);
        if (this.partyDungeons.get(partyId) === roomKey) {
          this.partyDungeons.delete(partyId);
        }
        this.broadcastPartyDungeonCleared(partyId, roomKey);
      }
    }
  }

  /** Deletes dungeon instances that stayed empty for the whole grace window. */
  sweepDungeonGrace(now: number = Date.now()): void {
    const graceMs = COMBAT_TUNING.dungeonRun.emptyInstanceGraceMs;
    for (const [key, room] of this.rooms) {
      const run = room.combat?.dungeonRun;
      if (!run || run.lifecycle !== 'PAUSED_GRACE' || room.getHumanCount() > 0) continue;
      if (now - (run.emptySinceMs ?? now) >= graceMs) this.cleanupIfEmptyInstance(key, true);
    }
  }

  switchRoom(
    connectionId: string,
    targetRoomKey: string,
    spawn?: { x: number; y: number }
  ): boolean {
    const currentRoomKey = this.playerRooms.get(connectionId);
    if (!currentRoomKey || currentRoomKey === targetRoomKey) return false;

    const currentRoom = this.getRoom(currentRoomKey);
    const nextRoom = this.rooms.get(targetRoomKey);
    if (!nextRoom) return false;

    const maxCap = targetRoomKey.startsWith('dungeon:')
      ? this.getDungeonMaxPlayers()
      : MAX_HUMANS_PER_ROOM;
    if (nextRoom.getHumanCount() >= maxCap) {
      currentRoom.getClient(connectionId)?.send({
        type: 'error',
        message: `${nextRoom.roomName} is full right now!`,
      });
      return false;
    }

    this.tradingHandler?.handlePlayerRoomChangeOrDisconnect(connectionId, 'cancelled');
    const removed = currentRoom.removePlayer(connectionId);
    if (!removed) return false;
    // Walking out is a choice: only a disconnect (removePlayer) earns the grace window
    this.cleanupIfEmptyInstance(currentRoomKey, true);

    this.storeCombatCarry(removed.user.id, currentRoomKey, removed.combatCarry);
    if (targetRoomKey.startsWith('dungeon:')) this.activeDungeonByAccount.set(removed.user.id, targetRoomKey);
    else if (currentRoomKey.startsWith('dungeon:')) this.activeDungeonByAccount.delete(removed.user.id);

    this.playerRooms.set(connectionId, targetRoomKey);
    nextRoom.addPlayer(removed.user, removed.send, {
      connectionId,
      spawn,
      rooms: this.getRoomSummaries(),
      rates: removed,
      combatCarry: this.takeCombatCarry(removed.user.id, targetRoomKey),
    });
    this.broadcastRoomsUpdate();
    this.partyHandler?.handlePlayerRoomChanged(removed.user.id);
    if (currentRoomKey.startsWith('dungeon:') && !targetRoomKey.startsWith('dungeon:')) this.offerPartyDungeonRejoin(removed.user.id);
    if (isValidRoomId(targetRoomKey)) {
      this.onPlayerAction?.(removed.user.id, { kind: 'visit_room', roomId: targetRoomKey });
    }
    return true;
  }

  private storeCombatCarry(userId: string, roomKey: string, carry: CombatCarry | null): void {
    const now = Date.now();
    for (const [id, entry] of this.combatCarry) {
      if (now - entry.at > COMBAT_TUNING.world.combatCarryMs) this.combatCarry.delete(id);
    }
    if (carry) this.combatCarry.set(userId, { roomKey, at: now, carry });
  }

  private takeCombatCarry(userId: string, roomKey: string): CombatCarry | undefined {
    const entry = this.combatCarry.get(userId);
    if (!entry || entry.roomKey !== roomKey || Date.now() - entry.at > COMBAT_TUNING.world.combatCarryMs) {
      return undefined;
    }
    this.combatCarry.delete(userId);
    return entry.carry;
  }

  private createDungeonInstance(
    dungeonConfig: DungeonEngineConfig,
    getPartyMemberIds?: () => Set<string> | null
  ): PlazaRoom {
    const { instanceId } = dungeonConfig;
    return new PlazaRoom({
      roomId: instanceId,
      dungeonConfig,
      getPartyMemberIds,
      enableNpcLoop: this.options.enableNpcLoop,
      getInitialHeldItem: this.options.getInitialHeldItem,
      getInitialClubBadge: this.options.getInitialClubBadge,
      onPlayerAction: this.options.onPlayerAction,
      onPlayerMove: (connId, x, y) => this.tradingHandler?.handlePlayerMoved(connId, x, y),
      onCombatReward: this.options.onCombatReward,
      getInitialCombatProgress: this.options.getInitialCombatProgress,
      onCombatLoadoutChanged: this.options.onCombatLoadoutChanged,
      onCombatSelectTitle: this.options.onCombatSelectTitle,
      onDungeonCleared: (userIds, clearedDungeonId, clearedDifficulty) => {
        const boundPartyId = this.dungeonPartyIds.get(instanceId);
        if (boundPartyId) {
          this.broadcastPartyDungeonCleared(boundPartyId, instanceId);
        }
        this.options.onDungeonCleared?.(userIds, clearedDungeonId, clearedDifficulty);
      },
      onDungeonWiped: this.options.onDungeonWiped,
      onDungeonRunEnded: this.options.onDungeonRunEnded,
      isUsernameTaken: this.options.isUsernameTaken,
    });
  }

  /** Admin clone (#132): a private, unranked instance on a pinned spec; the admin's live connection moves in. Play room (#252) pins one arena. */
  startAdminDungeon(userId: string, spec: { dungeonId: DungeonId; difficulty: DifficultyId; seed: string; playTemplate?: DungeonArenaId }): string | null {
    const connectionId = this.findUserRoom(userId)?.connectionIds[0];
    if (!connectionId) return null;
    const instanceId = `dungeon:${spec.dungeonId}:admin-${crypto.randomUUID().slice(0, 8)}`;
    this.rooms.set(instanceId, this.createDungeonInstance({ instanceId, ...spec, unranked: true, adminClone: true }));
    if (!this.switchRoom(connectionId, instanceId)) {
      this.cleanupIfEmptyInstance(instanceId, true);
      return null;
    }
    return instanceId;
  }

  enterDungeon(
    connectionId: string,
    dungeonId: DungeonId,
    difficulty?: DifficultyId
  ): string | null {
    const def = DUNGEON_DEFS[dungeonId];
    if (!def) return null;

    const currentRoomKey = this.playerRooms.get(connectionId);
    if (!currentRoomKey) return null;
    const currentRoom = this.getRoom(currentRoomKey);
    const caller = currentRoom.getClient(connectionId);
    if (!caller) return null;

    // Entry and party pull need the gate prop in this room; party members must stand at it too (#81)
    const gate = getRoomDefinition(currentRoomKey).props.find((p) => p.kind === 'dungeon_gate');
    if (!gate) return null;
    const atGate = (x: number, y: number) =>
      Math.hypot(gate.x - x, gate.y - y) <= gate.radius + COMBAT_TUNING.world.propReachPx;
    if (!atGate(caller.player.x, caller.player.y)) return null;

    const party = this.partyHandler?.getPartyForUser(caller.user.id) ?? null;
    if (party) {
      const existingInstanceId = this.partyDungeons.get(party.id);
      if (existingInstanceId) {
        if (this.rooms.has(existingInstanceId)) {
          return this.joinPartyDungeon(connectionId, existingInstanceId) ? existingInstanceId : null;
        }
        this.partyDungeons.delete(party.id);
        this.dungeonPartyIds.delete(existingInstanceId);
      }

      if (party.leaderId !== publicId(caller.user.id)) {
        caller.send({ type: 'error', message: 'Only party leader can start' });
        return null;
      }
    }

    const resolvedDifficulty: DifficultyId = difficulty ?? def.defaultDifficulty;
    const instanceId = party
      ? `dungeon:${dungeonId}:${party.id}`
      : `dungeon:${dungeonId}:${crypto.randomUUID().slice(0, 8)}`;

    if (this.rooms.has(instanceId)) {
      this.cleanupIfEmptyInstance(instanceId, true);
      if (this.rooms.has(instanceId)) {
        caller.send({ type: 'error', message: 'Dungeon already active' });
        return null;
      }
    }

    const maxSize = this.getDungeonMaxPlayers();
    const memberConnIds: string[] = [connectionId];
    const promptUserIds: string[] = [];

    if (party) {
      for (const member of party.members) {
        const memberAccountId = accountIdFor(member.userId) ?? member.userId;
        if (memberAccountId === caller.user.id || !member.online) continue;
        const gateConnId = currentRoom
          .getConnectionIdsForUser(memberAccountId)
          .find((cid) => {
            const client = currentRoom.getClient(cid);
            return (
              Boolean(client) &&
              atGate(client!.player.x, client!.player.y) &&
              !this.tradingHandler?.isBusyConnection(cid)
            );
          });
        if (gateConnId && memberConnIds.length < maxSize) {
          memberConnIds.push(gateConnId);
        } else {
          promptUserIds.push(memberAccountId);
        }
      }
    }

    const instance = this.createDungeonInstance(
      { instanceId, dungeonId, difficulty: resolvedDifficulty },
      party
        ? () => {
            const boundPartyId = this.dungeonPartyIds.get(instanceId);
            if (!boundPartyId) return null;
            const ids = this.partyHandler?.getPartyMemberIds(boundPartyId);
            return ids && ids.length > 0 ? new Set(ids) : null;
          }
        : undefined
    );
    this.rooms.set(instanceId, instance);
    if (party) {
      this.partyDungeons.set(party.id, instanceId);
      this.dungeonPartyIds.set(instanceId, party.id);
    }

    for (const memberId of memberConnIds) {
      const userId = currentRoom.getClient(memberId)?.user.id;
      if (this.switchRoom(memberId, instanceId) && userId) {
        this.onPlayerAction?.(userId, {
          kind: 'dungeon_enter',
          dungeonId,
          difficulty: resolvedDifficulty,
        });
      }
    }

    if (instance.getHumanCount() === 0) {
      this.cleanupIfEmptyInstance(instanceId, true);
      return null;
    }

    if (party && promptUserIds.length > 0) {
      const prompt: PartyDungeonPromptState = {
        instanceId,
        dungeonId,
        dungeonName: def.name,
        difficulty: resolvedDifficulty,
        leaderName: caller.player.username,
      };
      for (const uid of promptUserIds) {
        this.sendToUser(uid, { type: 'party_dungeon_prompt', prompt });
      }
    }

    return instanceId;
  }

  joinPartyDungeon(connectionId: string, instanceId: string): boolean {
    const currentRoomKey = this.playerRooms.get(connectionId);
    if (!currentRoomKey) return false;
    const currentRoom = this.getRoom(currentRoomKey);
    const caller = currentRoom.getClient(connectionId);
    if (!caller) return false;

    if (currentRoomKey === instanceId) return true;

    const ownerPartyId = this.dungeonPartyIds.get(instanceId);
    const callerParty = this.partyHandler?.getPartyForUser(caller.user.id) ?? null;
    if (!ownerPartyId || !callerParty || callerParty.id !== ownerPartyId) {
      caller.send({ type: 'error', message: 'Party members only' });
      return false;
    }

    const targetRoom = this.rooms.get(instanceId);
    if (!targetRoom) {
      caller.send({ type: 'party_dungeon_cleared', instanceId });
      caller.send({ type: 'error', message: 'Dungeon is no longer active' });
      return false;
    }

    if (targetRoom.isDungeonBossPulled()) {
      caller.send({ type: 'party_dungeon_cleared', instanceId });
      caller.send({ type: 'error', message: 'Boss already pulled' });
      return false;
    }

    if (targetRoom.getHumanCount() >= this.getDungeonMaxPlayers()) {
      caller.send({ type: 'error', message: 'Dungeon is full' });
      return false;
    }

    const switched = this.switchRoom(connectionId, instanceId);
    if (!switched) return false;

    this.sendToUser(caller.user.id, { type: 'party_dungeon_cleared', instanceId });
    const dungeonState = targetRoom.combat?.getDungeonState();
    if (dungeonState) {
      this.onPlayerAction?.(caller.user.id, {
        kind: 'dungeon_enter',
        dungeonId: dungeonState.dungeonId,
        difficulty: dungeonState.difficulty,
      });
    }
    return true;
  }

  leaveDungeon(connectionId: string): boolean {
    return this.switchRoom(connectionId, 'lantern-grove', getDungeonExitSpawn());
  }

  getClubLoungeOnlineCount(clubId: string): number {
    return this.rooms.get(`club:${clubId}`)?.getHumanCount() ?? 0;
  }

  broadcastClubBadge(userId: string, clubBadge: ClubBadge | null): void {
    for (const room of this.rooms.values()) {
      for (const connectionId of room.getConnectionIdsForUser(userId)) {
        room.setPlayerClubBadge(connectionId, clubBadge);
      }
    }
  }

  syncClubLounge(clubId: string, deleted = false): void {
    const roomKey = `club:${clubId}`;
    const room = this.rooms.get(roomKey);
    if (!room) return;

    const clients = room.getConnectedClientSnapshots();
    if (deleted) {
      for (const c of clients) {
        this.switchRoom(c.connectionId, 'sunbeam-plaza', { x: 600, y: 545 });
        c.send({ type: 'error', message: 'This club has been disbanded.' });
      }
      this.cleanupIfEmptyInstance(roomKey);
      return;
    }

    if (!this.options.getClubLoungeSnapshot) {
      this.cleanupIfEmptyInstance(roomKey);
      return;
    }

    for (const c of clients) {
      const snap = this.options.getClubLoungeSnapshot(clubId, c.userId);
      if (!snap.allowed || !snap.lounge) {
        this.switchRoom(c.connectionId, 'sunbeam-plaza', { x: 600, y: 545 });
        c.send({ type: 'error', message: snap.error ?? 'Club lounge is now members-only' });
      } else {
        room.setClubRoomName(snap.lounge.name);
        c.send({ type: 'club_lounge_state', lounge: snap.lounge });
      }
    }

    this.cleanupIfEmptyInstance(roomKey);
  }

  enterClubLounge(connectionId: string, clubId: string): boolean {
    const currentRoomKey = this.playerRooms.get(connectionId);
    if (!currentRoomKey) return false;
    const currentRoom = this.getRoom(currentRoomKey);
    const caller = currentRoom.getClient(connectionId);
    if (!caller) return false;

    const snap = this.options.getClubLoungeSnapshot?.(clubId, caller.user.id);
    if (!snap || !snap.allowed || !snap.lounge) {
      caller.send({ type: 'error', message: snap?.error ?? 'Club not found' });
      return false;
    }

    const roomKey = `club:${clubId}`;
    if (currentRoomKey === roomKey) {
      caller.send({ type: 'club_lounge_state', lounge: snap.lounge });
      return true;
    }
    // Lounge furniture: colliders and seats compile onto the lounge template, like lofts
    setInstanceDecor(roomKey, snap.lounge.layout);

    if (!this.rooms.has(roomKey)) {
      const instance = new PlazaRoom({
        roomId: roomKey,
        clubConfig: { clubId, initialName: snap.lounge.name },
        enableNpcLoop: this.options.enableNpcLoop,
        getInitialHeldItem: this.options.getInitialHeldItem,
        getInitialClubBadge: this.options.getInitialClubBadge,
        getClubLoungeSnapshot: this.options.getClubLoungeSnapshot,
        onClubVibePulse: this.options.onClubVibePulse,
        onClubVibeUpdated: (id) => this.syncClubLounge(id),
        onPlayerAction: this.options.onPlayerAction,
        onPlayerMove: (connId, x, y) => this.tradingHandler?.handlePlayerMoved(connId, x, y),
        getInitialCombatProgress: this.options.getInitialCombatProgress,
        onCombatLoadoutChanged: this.options.onCombatLoadoutChanged,
        onCombatSelectTitle: this.options.onCombatSelectTitle,
        isUsernameTaken: this.options.isUsernameTaken,
      });
      this.rooms.set(roomKey, instance);
    } else {
      this.rooms.get(roomKey)?.setClubRoomName(snap.lounge.name);
    }

    const switched = this.switchRoom(connectionId, roomKey);
    if (!switched) {
      this.cleanupIfEmptyInstance(roomKey);
    }
    return switched;
  }

  leaveClubLounge(connectionId: string): boolean {
    return this.switchRoom(connectionId, 'sunbeam-plaza', { x: 600, y: 545 });
  }

  private canVisitLoft(loft: StoredLoft, userId: string): boolean {
    return (
      loft.door !== 'locked' ||
      userId === loft.ownerId ||
      Boolean(this.options.lofts?.isFriend(loft.ownerId, userId))
    );
  }

  private toLoftState(loft: StoredLoft, viewerUserId: string): LoftState {
    return {
      ownerId: publicId(loft.ownerId),
      ownerName: loft.ownerName,
      door: loft.door,
      layout: loft.layout,
      canEdit: viewerUserId === loft.ownerId,
    };
  }

  enterLoft(connectionId: string, ownerId: string): boolean {
    const currentRoomKey = this.playerRooms.get(connectionId);
    if (!currentRoomKey) return false;
    const caller = this.getRoom(currentRoomKey).getClient(connectionId);
    if (!caller) return false;

    const loft = this.options.lofts?.getLoft(ownerId);
    if (!loft) {
      caller.send({ type: 'error', message: 'Loft not found' });
      return false;
    }
    if (!this.canVisitLoft(loft, caller.user.id)) {
      caller.send({ type: 'error', message: 'This loft is locked' });
      return false;
    }

    const roomKey = loftRoomId(ownerId);
    if (currentRoomKey === roomKey) {
      caller.send({ type: 'loft_state', loft: this.toLoftState(loft, caller.user.id) });
      return true;
    }

    if (!this.rooms.has(roomKey)) {
      setInstanceDecor(roomKey, loft.layout);
      this.rooms.set(
        roomKey,
        new PlazaRoom({
          roomId: roomKey,
          roomName: `${loft.ownerName}'s Loft`,
          getLoftState: (viewerUserId) => {
            const current = this.options.lofts?.getLoft(ownerId);
            return current ? this.toLoftState(current, viewerUserId) : null;
          },
          enableNpcLoop: this.options.enableNpcLoop,
          getInitialHeldItem: this.options.getInitialHeldItem,
          getInitialClubBadge: this.options.getInitialClubBadge,
          onPlayerAction: this.options.onPlayerAction,
          onPlayerMove: (connId, x, y) => this.tradingHandler?.handlePlayerMoved(connId, x, y),
          getInitialCombatProgress: this.options.getInitialCombatProgress,
          onCombatLoadoutChanged: this.options.onCombatLoadoutChanged,
          onCombatSelectTitle: this.options.onCombatSelectTitle,
          isUsernameTaken: this.options.isUsernameTaken,
        })
      );
    }

    const switched = this.switchRoom(connectionId, roomKey);
    if (!switched) {
      this.cleanupIfEmptyInstance(roomKey);
    }
    return switched;
  }

  /** Re-check access for everyone inside and push fresh loft_state */
  syncLoft(ownerId: string): void {
    const roomKey = loftRoomId(ownerId);
    const room = this.rooms.get(roomKey);
    const loft = this.options.lofts?.getLoft(ownerId);
    if (room) {
      for (const c of room.getConnectedClientSnapshots()) {
        if (!loft || !this.canVisitLoft(loft, c.userId)) {
          this.switchRoom(c.connectionId, 'sunbeam-plaza', LOFT_EXIT_SPAWN);
          c.send({ type: 'error', message: 'This loft is locked' });
        } else {
          c.send({ type: 'loft_state', loft: this.toLoftState(loft, c.userId) });
        }
      }
      this.cleanupIfEmptyInstance(roomKey);
    }
    // Directory may change (door, item count)
    this.broadcastRoomsUpdate();
  }

  private handleLoftEdit(
    client: { user: AuthUser; send: SendFn },
    roomKey: string,
    msg: Extract<ClientMessage, { type: 'loft_set_layout' | 'loft_set_door' }>
  ): void {
    const store = this.options.lofts;
    const ownerId = client.user.id;
    if (!store) {
      client.send({ type: 'error', message: 'Lofts are unavailable' });
      return;
    }
    if (msg.type === 'loft_set_layout' && loftOwnerFromRoomId(roomKey) !== ownerId) {
      client.send({ type: 'error', message: 'Only the owner can edit' });
      return;
    }
    if (!this.loftEditLimiter.allow(ownerId).ok) {
      client.send({ type: 'error', message: 'Slow down' });
      return;
    }
    if (!store.getLoft(ownerId)) {
      client.send({ type: 'error', message: 'Loft not found' });
      return;
    }
    if (msg.type === 'loft_set_door') {
      store.saveLoftDoor(ownerId, msg.door);
    } else {
      const check = validateLoftLayout(msg.layout);
      if (!check.ok) {
        client.send({ type: 'error', message: check.error });
        return;
      }
      store.saveLoftLayout(ownerId, msg.layout);
      setInstanceDecor(roomKey, msg.layout);
      this.rooms.get(roomKey)?.nudgeBlockedPlayers();
    }
    this.syncLoft(ownerId);
  }

  getOpenLofts(): OpenLoftEntry[] {
    const rows = this.options.lofts?.listOpenLofts(100) ?? [];
    // Stable sort keeps the store's most-recent-first order within equal online counts
    return rows
      .map((r) => ({
        ...r,
        ownerId: publicId(r.ownerId),
        online: this.rooms.get(loftRoomId(r.ownerId))?.getHumanCount() ?? 0,
      }))
      .sort((a, b) => b.online - a.online)
      .slice(0, OPEN_LOFTS_MAX);
  }

  removePlayer(connectionId: string): void {
    const roomKey = this.playerRooms.get(connectionId);
    if (!roomKey) return;
    this.tradingHandler?.handlePlayerRoomChangeOrDisconnect(connectionId, 'disconnected');
    this.playerRooms.delete(connectionId);
    this.msgRates.delete(connectionId);
    const removed = this.getRoom(roomKey).removePlayer(connectionId);
    if (removed) {
      this.storeCombatCarry(removed.user.id, roomKey, removed.combatCarry);
      this.partyHandler?.handlePlayerDisconnected(connectionId, removed.user.id);
    }
    this.cleanupIfEmptyInstance(roomKey);
    this.broadcastRoomsUpdate();
  }

  /** Shared token bucket plus per-type cooldowns. Bucket overflow drops silently; a cooldown hit says so. */
  private allowMessage(
    connectionId: string,
    type: ClientMessage['type'],
    send: SendFn,
    skipCooldown = false
  ): 'ok' | 'drop' | 'cooldown' {
    const now = Date.now();
    const l = COMBAT_TUNING.limits;
    let rate = this.msgRates.get(connectionId);
    if (!rate) {
      rate = { tokens: l.msgBurst, at: now, perType: new Map() };
      this.msgRates.set(connectionId, rate);
    }
    if (!UNBUDGETED_MESSAGES.has(type) && !type.startsWith('combat_')) {
      rate.tokens = Math.min(l.msgBurst, rate.tokens + ((now - rate.at) / 1000) * l.msgPerSec);
      rate.at = now;
      if (rate.tokens < 1) return 'drop';
      rate.tokens -= 1;
    }
    // Per-type bucket: `cooldownBurst` quick actions, then one per cooldown
    const key = skipCooldown ? undefined : MESSAGE_COOLDOWNS[type];
    if (key && l[key] > 0) {
      const b = rate.perType.get(key) ?? { tokens: l.cooldownBurst, at: now };
      b.tokens = Math.min(l.cooldownBurst, b.tokens + (now - b.at) / l[key]);
      b.at = now;
      rate.perType.set(key, b);
      if (b.tokens < 1) {
        send({ type: 'error', message: 'Slow down' });
        return 'cooldown';
      }
      b.tokens -= 1;
    }
    return 'ok';
  }

  handleClientRawMessage(connectionId: string, rawText: string): void {
    const roomKey = this.playerRooms.get(connectionId);
    if (!roomKey) return;

    const room = this.getRoom(roomKey);
    const client = room.getClient(connectionId);
    if (!client) return;

    const msg = parseClientMessage(rawText, client.send);
    if (!msg) return;
    // Renames are already guarded by wsRenameLimiter (1 per 10 min); don't drop them on Wardrobe cooldown
    const skipCooldown = msg.type === 'profile' && msg.username !== undefined;
    const verdict = this.allowMessage(connectionId, msg.type, client.send, skipCooldown);
    if (verdict !== 'ok') {
      if (verdict === 'cooldown' && (msg.type === 'profile' || msg.type === 'avatar')) {
        if (msg.type === 'avatar') {
          client.send({
            type: 'player_avatar',
            id: connectionId,
            avatarId: client.player.avatarId,
          });
        }
        client.send({
          type: 'player_profile',
          id: connectionId,
          statusText: client.player.statusText ?? null,
          nameColor: client.player.nameColor ?? 'default',
          avatarCustom: client.player.avatarCustom ?? null,
          username: client.player.username,
        });
      }
      return;
    }

    if (msg.type === 'switch_room') {
      // Production ignores client coordinates and uses the server's door spawn (#81).
      // Dev and tests (isProduction false) may place players freely.
      const portal = getRoomDefinition(roomKey).portals.find((p) => p.targetRoomId === msg.roomId);
      const spawn =
        msg.spawnX === undefined || msg.spawnY === undefined
          ? undefined
          : this.options.isProduction === false
            ? { x: msg.spawnX, y: msg.spawnY }
            : portal && { x: portal.spawnX, y: portal.spawnY };
      this.switchRoom(connectionId, msg.roomId, spawn);
      return;
    }

    if (msg.type === 'dungeon_enter') {
      this.enterDungeon(connectionId, msg.dungeonId, msg.difficulty);
      return;
    }

    if (msg.type === 'dungeon_join_party') {
      this.joinPartyDungeon(connectionId, msg.instanceId);
      return;
    }

    if (msg.type === 'dungeon_leave') {
      this.leaveDungeon(connectionId);
      return;
    }

    if (msg.type === 'dungeon_admin_cmd') {
      // Trust boundary: the client slash parser is not a check
      if (!this.options.isAdmin?.(client.user.id)) {
        client.send({ type: 'error', message: 'Forbidden' });
        return;
      }
      const text = this.getRoom(roomKey).combat?.adminCommand(connectionId, msg.cmd, msg.arg) ?? 'Not in a dungeon';
      logEvent(this.options.isProduction === true, 'info', 'admin_dungeon_cmd', {
        adminId: client.user.id,
        roomKey,
        cmd: msg.cmd,
        arg: msg.arg ?? null,
      });
      client.send({ type: 'admin_result', text });
      return;
    }

    if (msg.type === 'dungeon_post_action') {
      // Same rule as entry: in a party only the leader restarts
      const partyId = this.dungeonPartyIds.get(roomKey);
      const party = partyId ? this.partyHandler?.getPartyForUser(client.user.id) : null;
      if (party && party.leaderId !== publicId(client.user.id)) {
        client.send({ type: 'error', message: 'Only party leader can restart' });
        return;
      }
      const room = this.getRoom(roomKey);
      const dungeon = room.combat?.restartRun(msg.action === 'replay') ? room.combat.getDungeonState() : null;
      // A restart is a new entry for the funnel (#204)
      if (dungeon) {
        for (const c of room.getConnectedClientSnapshots()) {
          this.onPlayerAction?.(c.userId, { kind: 'dungeon_enter', dungeonId: dungeon.dungeonId, difficulty: dungeon.difficulty });
        }
      }
      return;
    }

    if (msg.type === 'dev_combat_tuning' || msg.type === 'dev_combat_tuning_save' || msg.type === 'dev_dungeon_jump' || msg.type === 'dev_teleport') {
      if (this.options.isProduction !== false) {
        client.send({ type: 'error', message: 'Dev tuning disabled' });
        return;
      }
      if (msg.type === 'dev_dungeon_jump') {
        this.getRoom(roomKey).combat?.dungeonRun?.jumpToRoom(msg.roomIndex, Date.now());
        return;
      }
      if (msg.type === 'dev_teleport') {
        this.getRoom(roomKey).combat?.devTeleport(connectionId, msg.x, msg.y);
        return;
      }
      if (msg.type === 'dev_combat_tuning_save') {
        writeFileSync(COMBAT_TUNING_FILE, `${JSON.stringify(getTuningOverrides(), null, 2)}\n`);
        return;
      }
      if (msg.reset) resetTuning();
      applyTuningOverrides(msg.overrides);
      const payload: ServerMessage = { type: 'combat_tuning', overrides: getTuningOverrides() };
      for (const r of this.rooms.values()) r.broadcast(payload);
      return;
    }

    if (msg.type === 'whisper') {
      const now = Date.now();
      if (!room.allowChat(client, now)) return;
      const text = normalizeChatText(msg.text);
      if (!text) return;
      const target = this.findOnlinePlayerByIdOrName(undefined, msg.targetName);
      if (!target) {
        client.send({ type: 'error', message: 'Not online' });
        return;
      }
      if (target.userId === client.user.id) {
        client.send({ type: 'error', message: 'Cannot whisper yourself' });
        return;
      }
      // Direct delivery only: never broadcast, never kept in room chat history
      const payload: ServerMessage = {
        type: 'chat',
        message: {
          id: crypto.randomUUID(),
          playerId: connectionId,
          username: client.player.username,
          provider: client.player.provider,
          avatarId: client.player.avatarId,
          text,
          scope: 'whisper',
          toName: target.username,
          timestamp: now,
        },
      };
      this.sendToUser(target.userId, payload);
      client.send(payload);
      return;
    }

    if (msg.type === 'club_enter_lounge') {
      this.enterClubLounge(connectionId, msg.clubId);
      return;
    }

    if (msg.type === 'club_leave_lounge') {
      this.leaveClubLounge(connectionId);
      return;
    }

    if (msg.type === 'loft_enter') {
      this.enterLoft(connectionId, accountIdFor(msg.ownerId) ?? '');
      return;
    }

    if (msg.type === 'loft_set_layout' || msg.type === 'loft_set_door') {
      this.handleLoftEdit(client, roomKey, msg);
      return;
    }

    if (msg.type === 'club_set_layout') {
      if (!roomKey.startsWith('club:')) {
        client.send({ type: 'error', message: 'You must be inside a Club Lounge to decorate' });
        return;
      }
      const clubId = roomKey.slice('club:'.length);
      if (!this.options.onClubSetLayout) {
        client.send({ type: 'error', message: 'Club decorating is unavailable' });
        return;
      }
      const res = this.options.onClubSetLayout(client.user.id, clubId, msg.layout);
      if (!res.ok) {
        client.send({ type: 'error', message: res.error });
        return;
      }
      setInstanceDecor(roomKey, res.layout);
      this.syncClubLounge(clubId);
      return;
    }

    // Guests start with free Sunbeams; in production only Discord accounts may move value (#83)
    if (
      this.options.isProduction !== false &&
      (msg.type === 'trade_request' || msg.type === 'stall_open' || msg.type === 'stall_buy') &&
      (client.user.provider !== 'discord' ||
        (msg.type === 'trade_request' && this.getClientInfo(msg.targetId)?.provider === 'guest'))
    ) {
      client.send({ type: 'error', message: 'Discord sign-in needed' });
      return;
    }

    if (this.tradingHandler?.handleMessage(connectionId, msg)) {
      return;
    }

    if (this.partyHandler?.handleMessage(connectionId, msg)) {
      return;
    }

    room.handleParsedMessage(connectionId, msg);
    if (msg.type === 'profile' || msg.type === 'avatar') {
      this.partyHandler?.handlePlayerRoomChanged(client.user.id);
    }
  }

  stopAll(): void {
    if (this.graceSweepTimer) clearInterval(this.graceSweepTimer);
    this.graceSweepTimer = null;
    if (this.roomsUpdateTimer) clearTimeout(this.roomsUpdateTimer);
    this.roomsUpdateTimer = null;
    this.partyHandler?.stop();
    for (const room of this.rooms.values()) {
      room.stopNpcLoop();
    }
  }

  private findUserRoom(userId: string): { room: PlazaRoom; connectionIds: string[] } | null {
    for (const room of this.rooms.values()) {
      const connectionIds = room.getConnectionIdsForUser(userId);
      if (connectionIds.length > 0) {
        return { room, connectionIds };
      }
    }
    return null;
  }

  hasNearbyHuman(userId: string, radius: number): boolean {
    for (const room of this.rooms.values()) {
      if (room.hasNearbyHumanForUser(userId, radius)) {
        return true;
      }
    }
    return false;
  }

  getUserPosition(userId: string): { roomId: RoomId; x: number; y: number } | null {
    const found = this.findUserRoom(userId);
    const player = found && found.room.getClient(found.connectionIds[0]!)?.player;
    if (!found || !player) return null;
    return { roomId: displayRoomId(found.room.roomId), x: player.x, y: player.y };
  }

  getUserRoomId(userId: string): RoomId | null {
    const found = this.findUserRoom(userId);
    if (!found) return null;
    return displayRoomId(found.room.roomId);
  }

  setUserHeldItem(userId: string, heldItemId: PocketItemId | null): void {
    for (const room of this.rooms.values()) {
      for (const connectionId of room.getConnectionIdsForUser(userId)) {
        room.setPlayerHeldItem(connectionId, heldItemId);
      }
    }
  }

  triggerUserEmote(userId: string, emote: EmoteId): void {
    for (const room of this.rooms.values()) {
      for (const connectionId of room.getConnectionIdsForUser(userId)) {
        room.triggerPlayerEmote(connectionId, emote);
      }
    }
  }

  isUserRoomCelebrating(userId: string): boolean {
    const found = this.findUserRoom(userId);
    const targetRoom = found?.room ?? this.getDefaultRoom();
    return targetRoom.isCelebrating();
  }

  findTargetInUserRoom(userId: string, targetId: string): PlayerState | null {
    const found = this.findUserRoom(userId);
    const targetRoom = found?.room ?? this.getDefaultRoom();
    return targetRoom.findPlayerById(targetId);
  }

  triggerRoomCelebration(userId: string, wishedBy: string): RoomCelebrationState {
    const found = this.findUserRoom(userId);
    const targetRoom = found?.room ?? this.getDefaultRoom();
    return targetRoom.triggerCelebration(wishedBy);
  }

  broadcastTreatGift(
    fromUserId: string,
    fromName: string,
    toId: string,
    toName: string,
    treat: TreatKind
  ): TreatGiftEvent {
    const found = this.findUserRoom(fromUserId);
    const targetRoom = found?.room ?? this.getDefaultRoom();
    const event: TreatGiftEvent = {
      id: crypto.randomUUID(),
      fromId: found?.connectionIds[0] ?? fromUserId,
      fromName,
      toId,
      toName,
      treat,
      timestamp: Date.now(),
    };
    targetRoom.broadcastTreatGift(event);
    return event;
  }

  sendToUser(userId: string, payload: ServerMessage): void {
    for (const room of this.rooms.values()) room.sendToUser(userId, payload);
  }

  pushEconomyUpdate(userId: string, economy: PlayerEconomyState, toast?: string): void {
    const payload: ServerMessage = toast
      ? { type: 'economy_update', economy, toast }
      : { type: 'economy_update', economy };
    for (const room of this.rooms.values()) {
      room.sendToUser(userId, payload);
    }
  }

  pushCombatProgress(userId: string, progress: CombatProgressionState): void {
    const payload: ServerMessage = { type: 'combat_progress', progress };
    for (const room of this.rooms.values()) {
      room.combat?.syncPlayerUnlocks(userId, progress.unlockedGearIds);
      room.sendToUser(userId, payload);
    }
  }

  /** Leading edge now, then at most one trailing send per window (#85). */
  private broadcastRoomsUpdate(): void {
    if (this.roomsUpdateTimer) return;
    const wait = this.lastRoomsUpdateAt + COMBAT_TUNING.limits.roomsUpdateMs - Date.now();
    if (wait > 0) {
      this.roomsUpdateTimer = setTimeout(() => {
        this.roomsUpdateTimer = null;
        this.broadcastRoomsUpdate();
      }, wait);
      return;
    }
    this.lastRoomsUpdateAt = Date.now();
    const summaries = this.getRoomSummaries();
    const openLofts = this.options.lofts ? this.getOpenLofts() : undefined;
    for (const room of this.rooms.values()) {
      room.broadcastRoomsUpdate(summaries, openLofts);
    }
  }
}
