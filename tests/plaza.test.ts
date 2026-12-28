import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { nodeOfKind } from './runHelpers.js';
import { farFrom, mapCircle, mapMob, mapPortal, mapProp, mapRect } from './mapRefs.js';

import { describe, expect, it, afterEach, beforeEach, vi } from 'vitest';
import {
  getDungeonExitSpawn,
  CLUB_LOUNGE_ROOM_DEFINITION,
  ROOM_IDS,
  findFreeSeat,
  findNearestProp,
  findPath,
  getPropSeats,
  findTriggeredPortal,
  getActiveSeason,
  getRoomDefinition,
  hasWalkLine,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  resolveCollisions,
  WORLD_HEIGHT,
  WORLD_PADDING,
  WORLD_WIDTH,
} from '../shared/world.js';
import {
  CLUB_EMBLEMS,
  type ClubDetail,
  type ClubLoungeState,
  type ClubSummary,
} from '../shared/clubs.js';
import {
  AVATAR_PRESETS,
  NAME_COLORS,
  getNameColorHex,
  isValidAvatarId,
  isValidNameColorId,
  resolveAvatarAppearance,
  type AvatarCustomization,
} from '../shared/avatars.js';
import { signSession, verifySession, SESSION_COOKIE_NAME } from '../server/session.js';
import { publicId } from '../server/publicIds.js';
import { ProfileStore } from '../server/db.js';
import { sanitizeChatText } from '../server/moderation.js';
import { normalizeUsername, sanitizeUsernameSeed, usernameError } from '../shared/names.js';
import { PlazaRoom, RoomManager, nextRouteStep } from '../server/room.js';
import { CombatEngine } from '../server/combatEngine.js';
import { rankPayoutMult } from '../server/dungeonScoring.js';
import type { RoomKind } from '../shared/dungeons.js';

// Grove mobs by map id (#267): combat tests stand next to them wherever the map puts them
const WISP = mapMob('lantern-grove', 'grove-wisp-west');
// An enemy that notices you pauses this long before it acts (#332)
const alertMsOf = (enemyId: string) => COMBAT_TUNING.enemy.alertMs[ENEMY_DEFS[enemyId]!.archetype];
const STAG = mapMob('lantern-grove', 'grove-stag-boss');
const BRAMBLE = mapMob('lantern-grove', 'grove-bramble-east');

const COMBAT_ROOM: RoomKind = 'combat';
const BOSS_ROOM: RoomKind = 'boss';

/** Enters the first map node of a kind and spawns its first wave; returns the spawn time. */
function jumpRun(combat: CombatEngine, kind: RoomKind, now: number = Date.now()): number {
  const run = combat.dungeonRun!;
  run.jumpToNode(nodeOfKind(run.generated, kind).id, now);
  const delay = COMBAT_TUNING.dungeonRun.waveDelayMs;
  if (vi.isFakeTimers()) vi.advanceTimersByTime(delay);
  combat.tick(0, now + delay);
  return now + delay;
}
import { PartyManager } from '../server/party.js';
import { createPlazaServer, type PlazaServerInstance } from '../server/app.js';
import { WebSocket } from 'ws';
import {
  FOUNTAIN_CELEBRATION_MS,
  FOUNTAIN_WISH_COST,
  STARTING_SUNBEAMS,
  TREAT_GIFT_COST,
  calculateSoftDailyReward,
  calculateStallFee,
  getPocketItemDef,
  isItemTradable,
  type PlayerEconomyState,
} from '../shared/economy.js';
import {
  BREW_DURATION_MS,
  BREW_HELPER_STIR_REDUCTION_MS,
  BREW_HELPER_SUNBEAM_TIP,
  BREW_HOST_SUNBEAM_BONUS,
  BREW_RECIPES,
  BREW_STIR_COOLDOWN_MS,
  getBrewRecipeDef,
} from '../shared/activities.js';
import {
  FISHING_RODS,
  MUSEUM_DONATION_REWARD,
  buildFishingStruggleParams,
  getBestOwnedRod,
  getFishingRodDef,
  getSpeciesDef,
  rollFishSize,
  rollSpeciesForHabitat,
  type CodexOverviewState,
  type FishingStruggleParams,
  type FishSizeTier,
  type SpeciesDef,
  type SpeciesId,
  getMinCatchMs,
} from '../shared/codex.js';
import {
  CONNECT4_COLS,
  CONNECT4_ROWS,
  SKETCH_DRAW_REWARD,
  SKETCH_GUESS_REWARD,
  TABLETOP_PARTICIPATION_REWARD,
  TABLETOP_TURN_MS,
  TABLETOP_WIN_REWARD,
  TILE_FLIP_DURATION_MS,
  TILE_FLIP_PARTICIPANT_REWARD,
  TILE_FLIP_WIN_REWARD,
  checkConnect4Winner,
  createConnect4Board,
  dropConnect4Disc,
  maskSketchWord,
  matchesSketchGuess,
  pickConnect4BotMove,
  resolveElementDuel,
  ARCADE_GAMES,
  type ArcadeGameId,
} from '../shared/minigames.js';
import {
  AXE_COMBO_STEPS,
  BLASTER_CONFIG,
  BOMB_CONFIG,
  COMBAT_ABILITIES,
  COMBAT_STANCES,
  DEFAULT_COMBAT_LOADOUT,
  DIFFICULTY_MODIFIERS,
  DUNGEON_DEFS,
  ENEMY_DEFS,
  GLAIVE_COMBO_STEPS,
  HAMMER_COMBO_STEPS,
  SHIELD_CONFIG,
  STAFF_CONFIG,
  STANCE_IDS,
  SWORD_COMBO_STEPS,
  WEAPON_ABILITIES,
  applyCombatBuild,
  computeCombatStats,
  createDefaultCombatBuild,
  getDefaultWeaponForStance,
  getShieldMaxHp,
  getWeaponAbilityOptions,
  hasFreeAbility,
  isAbilityUnlocked,
  isPointInAbilityShape,
  validateCombatBuild,
  type CombatBuild,
  type CombatLoadout,
  type CombatProgressionState,
  type CombatSnapshotState,
  type CombatVfxEvent,
  type DungeonRunState,
  minWindupMs,
} from '../shared/combat.js';
import {
  COMBAT_TUNING,
  TUNING_KNOBS,
  applyTuningOverrides,
  computeEnemyTtk,
  getBombPlaceCooldownMs,
  getChargeRecoveryMs,
  getPoiseMax,
  getStaggerMs,
  getHasteFactor,
  getParryStunMs,
  getReloadMs,
  getShotCooldownMs,
  getSwordStepRecoveryMs,
  getTuningOverrides,
  getTuningValue,
  getWeaponAbilityTimings,
  getWeaponChargeTimeMs,
  getAxeStepRecoveryMs,
  getGlaiveStepRecoveryMs,
  getGlaiveDashAttackWindowMs,
  getGlaiveDashRecoveryMs,
  getHammerDashAttackWindowMs,
  getHammerRamRecoveryMs,
  getHammerStepRecoveryMs,
  getStepWindupMs,
  getStaffShotCooldownMs,
  resetTuning,
  scalePlayerDamage,
} from '../shared/combatTuning.js';
import { CombatBuildSchema, WS_CLOSE_REPLACED, parseSlashCommand, type AuthUser, type ServerMessage } from '../shared/protocol.js';
import { assertProductionConfig, DEFAULT_DEV_SESSION_SECRET, type AppConfig } from '../server/config.js';
import { SlidingWindowLimiter } from '../server/rateLimit.js';
import { DatabaseSync } from 'node:sqlite';
import {
  LOFT_ITEMS,
  LOFT_MAX_ITEMS,
  LOFT_SHARE_MAX_LENGTH,
  compileLoftRoom,
  decodeLoftShareCode,
  encodeLoftShareCode,
  validateLoftLayout,
  type LoftLayoutItem,
} from '../shared/lofts.js';
import { clearInstanceDecor, getRoomDefinition, setInstanceDecor } from '../shared/world.js';

const TEST_SECRET = 'test-secret-for-pixel-plaza-unit-tests';

const TEST_USER: AuthUser = {
  id: 'discord-123456',
  username: 'Vonn',
  provider: 'discord',
  discordAvatarUrl: null,
  avatarId: 'cosmo',
  avatarCustom: null,
  statusText: 'Exploring the plaza',
  nameColor: 'amber',
};

/** Stands at the cabinets, starts a server-side arcade round and lets it run its full time (#82). */
function playArcadeRound(
  handle: (raw: string) => void,
  player: { x: number; y: number },
  gameId: ArcadeGameId = 'star-catch'
): void {
  if (!vi.isFakeTimers()) vi.useFakeTimers();
  const cabinet = getRoomDefinition('sunbeam-plaza').props.find((p) => p.kind === 'arcade' && p.arcadeGameId === gameId)!;
  Object.assign(player, { x: cabinet.x, y: cabinet.y + 90 });
  handle(JSON.stringify({ type: 'arcade_start', gameId }));
  vi.advanceTimersByTime(ARCADE_GAMES.find((g) => g.id === gameId)!.durationSec * 1000);
}

/** Marks every enemy but the boss dead, so a scripted boss fight is not held up by phase adds (#160). */
function clearPhaseAdds(combat: CombatEngine, bossId: string): void {
  for (const e of (combat as unknown as { enemies: Map<string, { enemyId: string; alive: boolean }> }).enemies.values()) {
    if (e.enemyId !== bossId) e.alive = false;
  }
}

describe('shared world & avatars', () => {
  it('seeds 6 distinct starter avatars and 6 curated name colors', () => {
    expect(AVATAR_PRESETS).toHaveLength(6);
    expect(NAME_COLORS).toHaveLength(6);
    expect(isValidAvatarId('sprout')).toBe(true);
    expect(isValidAvatarId('unknown')).toBe(false);
    expect(isValidNameColorId('mint')).toBe(true);
    expect(isValidNameColorId('neon-invalid')).toBe(false);
  });

  it('unifies human player nameplate color to #f8fafc while keeping NPCs warm amber', () => {
    expect(getNameColorHex('default', 'guest')).toBe('#f8fafc');
    expect(getNameColorHex('default', 'discord')).toBe('#f8fafc');
    expect(getNameColorHex('mint', 'guest')).toBe('#f8fafc');
    expect(getNameColorHex('amber', 'discord')).toBe('#f8fafc');
    expect(getNameColorHex(undefined, 'discord')).toBe('#f8fafc');
    expect(getNameColorHex('default', 'npc')).toBe('#fde68a');
    expect(getNameColorHex('mint', 'npc')).toBe('#fde68a');
  });

  it('clamps out-of-bounds positions inside the plaza', () => {
    const pos = resolveCollisions(-100, 9999);
    expect(pos.x).toBeGreaterThanOrEqual(WORLD_PADDING);
    expect(pos.x).toBeLessThanOrEqual(WORLD_WIDTH - WORLD_PADDING);
    expect(pos.y).toBeGreaterThanOrEqual(WORLD_PADDING);
    expect(pos.y).toBeLessThanOrEqual(WORLD_HEIGHT - WORLD_PADDING);
  });

  it('pushes avatars out of the central fountain obstacle', () => {
    const f = mapCircle('sunbeam-plaza', 'fountain-basin');
    const pos = resolveCollisions(f.x + 5, f.y);
    const dist = Math.hypot(pos.x - f.x, pos.y - f.y);
    expect(dist).toBeGreaterThanOrEqual(f.radius + PLAYER_RADIUS - 1);
  });

  it('uses direct fast-path when clear and A* around obstacles when blocked', () => {
    // Open line-of-sight returns single exact destination
    const f = mapCircle('sunbeam-plaza', 'fountain-basin');
    const direct = findPath('sunbeam-plaza', { x: f.x - 180, y: f.y }, { x: f.x - 140, y: f.y + 60 });
    expect(direct).toHaveLength(1);
    expect(direct[0]).toEqual({ x: f.x - 140, y: f.y + 60 });

    // Straight across the central fountain must route around it
    const start = { x: f.x - 140, y: f.y };
    const goal = { x: f.x + 140, y: f.y };
    const around = findPath('sunbeam-plaza', start, goal);
    expect(around.length).toBeGreaterThan(1);
    expect(around[around.length - 1]).toEqual(goal);

    // Every segment of the smoothed path stays clear of obstacles
    let prev = start;
    for (const wp of around) {
      expect(hasWalkLine('sunbeam-plaza', prev, wp)).toBe(true);
      prev = wp;
    }

    // Navigating around a bookshelf in Cozy Library: straight across it is blocked
    const s1 = mapRect('cozy-library', 'bookshelf-1');
    const libGoal = { x: s1.x + s1.width + 45, y: s1.y + s1.height / 2 };
    const libPath = findPath('cozy-library', { x: s1.x - 45, y: libGoal.y }, libGoal);
    expect(libPath.length).toBeGreaterThan(1);
    expect(libPath[libPath.length - 1]).toEqual(libGoal);
  });

  it('places the Armory prop on open, reachable ground in Sunbeam Plaza', () => {
    const plaza = getRoomDefinition('sunbeam-plaza');
    const armory = plaza.props.find((p) => p.kind === 'armory');
    expect(armory?.id).toBe('plaza-armory');
    const at = { x: armory!.x, y: armory!.y };
    expect(resolveCollisions(at.x, at.y, undefined, 'sunbeam-plaza')).toEqual(at);
    const route = findPath('sunbeam-plaza', plaza.defaultSpawn, at);
    expect(route[route.length - 1]).toEqual(at);
  });
});

describe('HMAC session cookies', () => {
  it('signs and verifies a valid user session including profile fields', () => {
    const token = signSession(TEST_USER, TEST_SECRET);
    const verified = verifySession(token, TEST_SECRET);
    expect(verified).toEqual(TEST_USER);
  });

  it('rejects tampered tokens or wrong secrets', () => {
    const token = signSession(TEST_USER, TEST_SECRET);
    expect(verifySession(`${token}tampered`, TEST_SECRET)).toBeNull();
    expect(verifySession(token, 'wrong-secret')).toBeNull();
  });
});

describe('SQLite ProfileStore', () => {
  it('persists avatar, status, and name color across database reopen', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-db-'));
    const dbFile = path.join(tmpDir, 'profiles.sqlite');

    try {
      const storeA = new ProfileStore(dbFile);
      storeA.upsertProfile({
        userId: 'discord-42',
        provider: 'discord',
        username: 'Ken',
        avatarId: 'pixel',
        // Pre-P4.2 row shape: single `accessory` slot is migrated on load
        avatarCustom: {
          outfitColor: 'teal',
          hairColor: 'silver',
          accessory: 'cat-beanie',
        } as AvatarCustomization,
        statusText: 'Testing SQLite!',
        nameColor: 'mint',
      });
      storeA.close();

      const storeB = new ProfileStore(dbFile);
      const loaded = storeB.getProfile('discord-42');
      expect(loaded).not.toBeNull();
      expect(loaded?.avatarId).toBe('pixel');
      expect(loaded?.avatarCustom).toEqual({
        outfitColor: 'teal',
        hairColor: 'silver',
        headAccessory: 'cat-beanie',
      });
      const resolved = resolveAvatarAppearance('pixel', loaded?.avatarCustom);
      expect(resolved.headAccessory).toBe('cat-beanie');
      expect(resolved.faceAccessory).toBe('none');
      expect(loaded?.statusText).toBe('Testing SQLite!');
      expect(loaded?.nameColor).toBe('mint');
      storeB.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('PlazaRoom realtime logic', () => {
  it('welcomes players with seeded NPCs and broadcasts movement, chat, emotes, avatars, and profile updates', () => {
    const room = new PlazaRoom({ enableNpcLoop: false });
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const idA = room.addPlayer(TEST_USER, (m) => inboxA.push(m));
    const idB = room.addPlayer(
      { ...TEST_USER, id: 'guest-999', username: 'SunnyFox', provider: 'guest', avatarId: 'sprout' },
      (m) => inboxB.push(m)
    );

    expect(inboxA[0]?.type).toBe('welcome');
    if (inboxA[0]?.type === 'welcome') {
      expect(inboxA[0].players.length).toBe(4);
    }

    room.handleClientRawMessage(
      idA,
      JSON.stringify({ type: 'move', x: 450, y: 380, facing: 'right' })
    );
    room.flushMovementTick();
    expect(
      inboxB.some(
        (m) =>
          m.type === 'player_moves' &&
          m.moves.some((mv) => mv.id === idA && mv.facing === 'right')
      )
    ).toBe(true);

    room.handleClientRawMessage(idA, JSON.stringify({ type: 'chat', text: 'Hey plaza!' }));
    expect(inboxB.some((m) => m.type === 'chat' && m.message.text === 'Hey plaza!')).toBe(true);

    room.handleClientRawMessage(idA, JSON.stringify({ type: 'emote', emote: 'wave' }));
    expect(inboxB.some((m) => m.type === 'emote' && m.id === idA && m.emote === 'wave')).toBe(
      true
    );

    room.handleClientRawMessage(idA, JSON.stringify({ type: 'avatar', avatarId: 'pixel' }));
    expect(inboxB.some((m) => m.type === 'player_avatar' && m.avatarId === 'pixel')).toBe(true);

    room.handleClientRawMessage(
      idA,
      JSON.stringify({ type: 'profile', statusText: 'Grabbing coffee', nameColor: 'rose' })
    );
    expect(
      inboxB.some(
        (m) =>
          m.type === 'player_profile' &&
          m.id === idA &&
          m.statusText === 'Grabbing coffee' &&
          m.nameColor === 'rose'
      )
    ).toBe(true);

    room.removePlayer(idB);
    expect(inboxA.some((m) => m.type === 'player_leave' && m.id === idB)).toBe(true);
  });

  it('excludes seeded NPCs from room summaries and RoomManager.getTotalOnline()', () => {
    const manager = new RoomManager({ enableNpcLoop: false });
    // Even with 10 seeded NPCs across 6 districts, empty world reports 0 online humans
    expect(manager.getTotalOnline()).toBe(0);
    expect(manager.getRoomSummaries().every((s) => s.onlineCount === 0)).toBe(true);

    const connA = manager.addPlayer(TEST_USER, () => {});
    expect(manager.getTotalOnline()).toBe(1);
    expect(manager.getRoom('sunbeam-plaza').getSummary().onlineCount).toBe(1);
    expect(manager.getRoom('harbor-boardwalk').getSummary().onlineCount).toBe(0);

    manager.removePlayer(connA);
    expect(manager.getTotalOnline()).toBe(0);
    expect(manager.getRoom('sunbeam-plaza').getSummary().onlineCount).toBe(0);
  });

  it('keeps stationary NPCs grounded, patrols gently, and pauses/turns NPCs while a player talks to them', () => {
    // 1. Stationary post NPCs (Milo, Nova) stay anchored at their posts in Sunbeam Plaza
    const plaza = new PlazaRoom({ roomId: 'sunbeam-plaza', enableNpcLoop: false });
    plaza.addPlayer(TEST_USER, () => {});
    const miloBefore = plaza.findPlayerById('npc-milo')!;
    const novaBefore = plaza.findPlayerById('npc-nova')!;
    const miloHome = { x: miloBefore.x, y: miloBefore.y };
    const novaHome = { x: novaBefore.x, y: novaBefore.y };

    for (let i = 0; i < 15; i += 1) {
      plaza.tickNpc();
    }
    expect(plaza.findPlayerById('npc-milo')?.x).toBe(miloHome.x);
    expect(plaza.findPlayerById('npc-milo')?.y).toBe(miloHome.y);
    expect(plaza.findPlayerById('npc-nova')?.x).toBe(novaHome.x);
    expect(plaza.findPlayerById('npc-nova')?.y).toBe(novaHome.y);

    // 2. Patrolling NPC (Capt. Reed) moves after its map pause (#361), and pauses + turns when spoken to
    const born = Date.now();
    const harbor = new PlazaRoom({ roomId: 'harbor-boardwalk', enableNpcLoop: false });
    const reedPause = getRoomDefinition('harbor-boardwalk').npcs!.find((n) => n.id === 'npc-reed')!.pauseMs!;
    const inbox: ServerMessage[] = [];
    // Spawn player to the left of Capt. Reed (340, 520) -> talking turns Reed to face 'left'
    const connA = harbor.addPlayer(TEST_USER, (m) => inbox.push(m), {
      spawn: { x: 280, y: 520 },
    });
    const reed = harbor.findPlayerById('npc-reed')!;
    const reedStart = { x: reed.x, y: reed.y };

    // Start talking to Capt. Reed -> turns left toward player immediately
    inbox.length = 0;
    harbor.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'npc_interact', npcId: 'npc-reed' })
    );
    expect(harbor.findPlayerById('npc-reed')?.facing).toBe('left');
    expect(
      inbox.some(
        (m) =>
          m.type === 'player_moves' &&
          m.moves.some((mv) => mv.id === 'npc-reed' && mv.facing === 'left')
      )
    ).toBe(true);

    // While talking, Capt. Reed stays completely paused across many ticks
    for (let i = 0; i < 10; i += 1) {
      harbor.tickNpc(born + reedPause * (i + 2));
    }
    expect(harbor.findPlayerById('npc-reed')?.x).toBe(reedStart.x);
    expect(harbor.findPlayerById('npc-reed')?.y).toBe(reedStart.y);
    expect(harbor.findPlayerById('npc-reed')?.facing).toBe('left');

    // End conversation -> patrol resumes once the pause has passed
    harbor.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'npc_interact', npcId: null })
    );
    harbor.tickNpc(born + reedPause - 1);
    expect(harbor.findPlayerById('npc-reed')?.x).toBe(reedStart.x);
    harbor.tickNpc(Date.now() + reedPause);
    harbor.flushMovementTick();
    expect(harbor.findPlayerById('npc-reed')?.x).not.toBe(reedStart.x);
  });

  it('patrol modes: loop, pingpong and once (#361)', () => {
    const walk = (mode: 'loop' | 'pingpong' | 'once', steps: number) => {
      const seen: number[] = [];
      let at: { index: number; dir: 1 | -1 } | null = { index: 0, dir: 1 };
      for (let i = 0; i < steps && at; i += 1) {
        at = nextRouteStep(at.index, 3, mode, at.dir);
        if (at) seen.push(at.index);
      }
      return seen;
    };
    expect(walk('loop', 5)).toEqual([1, 2, 0, 1, 2]);
    expect(walk('pingpong', 6)).toEqual([1, 2, 1, 0, 1, 2]);
    expect(walk('once', 5)).toEqual([1, 2]);
    expect(nextRouteStep(0, 1, 'loop', 1)).toBeNull();
  });

  it('an NPC with no pauseMs patrols on the tuning default (#361)', () => {
    const born = Date.now();
    const meadow = new PlazaRoom({ roomId: 'whispering-meadow', enableNpcLoop: false });
    meadow.addPlayer(TEST_USER, () => {});
    const fern = (meadow as unknown as { npcs: Array<{ player: { id: string; x: number }; pauseMs: number | undefined }> }).npcs.find((n) => n.player.id === 'npc-fern')!;
    fern.pauseMs = undefined;
    const startX = fern.player.x;
    meadow.tickNpc(born + COMBAT_TUNING.world.npcPatrolPauseMs - 1);
    expect(fern.player.x).toBe(startX);
    meadow.tickNpc(Date.now() + COMBAT_TUNING.world.npcPatrolPauseMs);
    meadow.flushMovementTick();
    expect(fern.player.x).not.toBe(startX);
  });

  type WalkNpc = { player: { id: string; x: number; y: number }; waypoints: Array<{ x: number; y: number; waitMs?: number }>; waypointIndex: number; path: unknown[]; lastMoveAt: number };
  const walker = (roomId: string, npcId: string) => {
    const room = new PlazaRoom({ roomId, enableNpcLoop: false });
    room.addPlayer(TEST_USER, () => {});
    const internals = room as unknown as { npcs: WalkNpc[]; advanceNpcs(dtMs: number, now: number): void };
    return { room, internals, npc: internals.npcs.find((n) => n.player.id === npcId)! };
  };

  it('an NPC walks around a collider to its next node instead of jumping (#362)', () => {
    const { room, internals, npc } = walker('cozy-library', 'npc-bram');
    // Straight down would cross the tea counter: the walk must go around it
    const counter = getRoomDefinition('cozy-library').obstacles.find((o) => o.id === 'tea-counter')!;
    if (counter.kind !== 'rect') throw new Error('rect');
    const cx = counter.x + counter.width / 2;
    const a = { x: cx, y: counter.y - 40 };
    const b = { x: cx, y: counter.y + counter.height + 40 };
    Object.assign(npc.player, a);
    npc.waypoints = [a, b];
    npc.waypointIndex = 0;
    room.tickNpc(Date.now() + 10 * COMBAT_TUNING.world.npcPatrolPauseMs);
    expect(npc.path.length).toBeGreaterThan(0);
    expect(npc.player.x).toBe(a.x);
    const stepMs = 50;
    let t = Date.now();
    for (let i = 0; i < 2000 && npc.path.length > 0; i += 1) {
      internals.advanceNpcs(stepMs, (t += stepMs));
      const free = resolveCollisions(npc.player.x, npc.player.y, PLAYER_RADIUS, 'cozy-library');
      expect(Math.hypot(free.x - npc.player.x, free.y - npc.player.y)).toBeLessThan(1);
    }
    expect(Math.hypot(npc.player.x - b.x, npc.player.y - b.y)).toBeLessThan(1);
    expect(npc.lastMoveAt).toBe(t);
  });

  it('every repo NPC is in game with its map identity, and the map welcome line opens the chat (#364)', () => {
    let count = 0;
    for (const roomId of ROOM_IDS) {
      const posts = getRoomDefinition(roomId).npcs ?? [];
      const room = new PlazaRoom({ roomId, enableNpcLoop: false });
      const inbox: ServerMessage[] = [];
      room.addPlayer(TEST_USER, (m) => inbox.push(m));
      const npcs = room.getAllPlayers().filter((p) => p.provider === 'npc');
      expect(npcs.map((p) => p.id)).toEqual(posts.map((n) => n.id));
      for (const n of posts) {
        expect(npcs.find((p) => p.id === n.id)).toMatchObject({ username: n.name, avatarId: n.avatarId, statusText: n.statusText, x: n.x, y: n.y });
        count += 1;
      }
      const host = posts.find((n) => n.welcomeLine);
      const welcome = inbox.find((m) => m.type === 'welcome');
      if (welcome?.type !== 'welcome') throw new Error('welcome');
      const first = welcome.chatHistory[0];
      if (host) expect(first).toMatchObject({ playerId: host.id, username: host.name, text: host.welcomeLine });
      else expect(first?.provider === 'npc').toBe(false);
    }
    expect(count).toBe(11);
    // Migration guard: the map values are today's in-game ones
    const milo = getRoomDefinition('sunbeam-plaza').npcs!.find((n) => n.id === 'npc-milo')!;
    expect(milo).toMatchObject({ name: 'Milo', avatarId: 'mochi', statusText: 'Café Barista' });
  });

  it('errands come from the NPC posts of the room maps (#365)', async () => {
    const { listErrands, getErrandForNpc } = await import('../shared/economy.js');
    const errands = listErrands();
    // The database holds these ids (map lint keeps them)
    expect(errands.map((e) => e.id).sort()).toEqual(
      ['errand-bram-guestbook', 'errand-lyra-jukebox', 'errand-milo-rooftop', 'errand-nova-emote', 'errand-pip-harbor', 'errand-reed-market', 'errand-sora-meadow'],
    );
    for (const e of errands) {
      const post = getRoomDefinition(e.roomId).npcs!.find((n) => n.id === e.npcId)!;
      expect(e).toMatchObject({ npcName: post.name, ...post.errand });
      expect(getErrandForNpc(e.npcId)?.id).toBe(e.id);
    }
  });

  it('chatter rotates through every NPC of a room, also when their count divides the cadence (#364)', () => {
    const room = new PlazaRoom({ roomId: 'cozy-library', enableNpcLoop: false });
    const inbox: ServerMessage[] = [];
    room.addPlayer(TEST_USER, (m) => inbox.push(m));
    for (let i = 0; i < 80; i += 1) room.tickNpc(0);
    const speakers = new Set(inbox.flatMap((m) => (m.type === 'chat' && m.message.provider === 'npc' ? [m.message.playerId] : [])));
    expect(speakers).toEqual(new Set(['npc-bram', 'npc-clover']));
  });

  it("a node's waitMs holds the NPC there before the next walk (#362)", () => {
    const { room, internals, npc } = walker('cozy-library', 'npc-bram');
    const home = { x: npc.player.x, y: npc.player.y };
    const near = { x: home.x + 30, y: home.y, waitMs: 5 * COMBAT_TUNING.world.npcPatrolPauseMs };
    npc.waypoints = [home, near];
    npc.waypointIndex = 0;
    room.tickNpc(Date.now() + COMBAT_TUNING.world.npcPatrolPauseMs);
    let t = Date.now();
    while (npc.path.length > 0) internals.advanceNpcs(100, (t += 100));
    const arrived = npc.lastMoveAt;
    room.tickNpc(arrived + near.waitMs - 1);
    expect(npc.path).toHaveLength(0);
    room.tickNpc(arrived + near.waitMs);
    expect(npc.path.length).toBeGreaterThan(0);
  });

  it('paces ambient NPC room chatter to every 20 ticks instead of every 6 ticks (#188)', () => {
    const plaza = new PlazaRoom({ roomId: 'sunbeam-plaza', enableNpcLoop: false });
    const inbox: ServerMessage[] = [];
    plaza.addPlayer(TEST_USER, (m) => inbox.push(m));
    inbox.length = 0;

    for (let i = 0; i < 19; i += 1) {
      plaza.tickNpc();
    }
    expect(inbox.filter((m) => m.type === 'chat')).toHaveLength(0);

    plaza.tickNpc();
    const npcChats = inbox.filter((m) => m.type === 'chat');
    expect(npcChats).toHaveLength(1);
    expect(npcChats[0]?.type === 'chat' && npcChats[0].message.provider).toBe('npc');
  });

  it('detects walkable portals and switches rooms cleanly via RoomManager', () => {
    // Each portal triggers at its own spot; the plaza fountain is not a portal
    const fountain = mapCircle('sunbeam-plaza', 'fountain-basin');
    expect(findTriggeredPortal('sunbeam-plaza', fountain.x, fountain.y)).toBeFalsy();
    for (const [roomId, portalId] of [
      ['cozy-library', 'library-to-rooftop'],
      ['rooftop-lounge', 'rooftop-to-library'],
      ['sunbeam-plaza', 'plaza-to-library'],
      ['sunbeam-plaza', 'plaza-to-harbor'],
      ['sunbeam-plaza', 'plaza-to-market'],
    ] as const) {
      const portal = mapPortal(roomId, portalId);
      expect(findTriggeredPortal(roomId, portal.x, portal.y)?.id, portalId).toBe(portalId);
    }

    expect(ROOM_IDS).toHaveLength(7);
    expect(ROOM_IDS).toContain('lantern-grove');
    expect(getActiveSeason(new Date('2026-12-10'))).toBe('winter');
    expect(getActiveSeason(new Date('2026-04-15'))).toBe('spring');
    const bell = mapProp('harbor-boardwalk', 'harbor-tide-bell');
    expect(findNearestProp('harbor-boardwalk', bell.x, bell.y)?.id).toBe(bell.id);

    const manager = new RoomManager({ enableNpcLoop: false });
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const idA = manager.addPlayer(TEST_USER, (m) => inboxA.push(m));
    manager.addPlayer(
      { ...TEST_USER, id: 'guest-stay', username: 'StayInPlaza', provider: 'guest' },
      (m) => inboxB.push(m)
    );

    // Switch player A to Rooftop Lounge via WS message
    manager.handleClientRawMessage(
      idA,
      JSON.stringify({ type: 'switch_room', roomId: 'rooftop-lounge', spawnX: 600, spawnY: 685 })
    );

    // Player B in Sunbeam Plaza sees A leave & receives updated human-only room counts (excluding NPCs)
    expect(inboxB.some((m) => m.type === 'player_leave' && m.id === idA)).toBe(true);
    expect(
      inboxB.some(
        (m) =>
          m.type === 'rooms_update' &&
          m.rooms.find((r) => r.id === 'rooftop-lounge')?.onlineCount === 1 &&
          m.rooms.find((r) => r.id === 'sunbeam-plaza')?.onlineCount === 1 &&
          m.rooms.find((r) => r.id === 'cozy-library')?.onlineCount === 0
      )
    ).toBe(true);
    expect(manager.getTotalOnline()).toBe(2);

    // Player A receives a fresh welcome in Rooftop Lounge with Lyra & Orion NPCs
    const rooftopWelcome = [...inboxA]
      .reverse()
      .find((m) => m.type === 'welcome' && m.roomId === 'rooftop-lounge');
    expect(rooftopWelcome).toBeDefined();
    if (rooftopWelcome?.type === 'welcome') {
      expect(rooftopWelcome.roomName).toBe('Rooftop Lounge');
      expect(rooftopWelcome.players.some((p) => p.username === 'Lyra')).toBe(true);
    }
  });

  it('delivers Nearby proximity chat only to avatars within 260px', () => {
    const room = new PlazaRoom({ enableNpcLoop: false });
    const inboxSender: ServerMessage[] = [];
    const inboxNear: ServerMessage[] = [];
    const inboxFar: ServerMessage[] = [];

    const idSender = room.addPlayer(TEST_USER, (m) => inboxSender.push(m), {
      spawn: { x: 400, y: 400 },
    });
    room.addPlayer(
      { ...TEST_USER, id: 'guest-near', username: 'NearFriend', provider: 'guest' },
      (m) => inboxNear.push(m),
      { spawn: { x: 520, y: 420 } } // ~122px away (inside 260px)
    );
    room.addPlayer(
      { ...TEST_USER, id: 'guest-far', username: 'FarFriend', provider: 'guest' },
      (m) => inboxFar.push(m),
      { spawn: { x: 1050, y: 700 } } // ~715px away (outside 260px)
    );

    room.handleClientRawMessage(
      idSender,
      JSON.stringify({ type: 'chat', text: 'Quiet whisper!', scope: 'nearby' })
    );

    expect(
      inboxSender.some((m) => m.type === 'chat' && m.message.text === 'Quiet whisper!' && m.message.scope === 'nearby')
    ).toBe(true);
    expect(
      inboxNear.some((m) => m.type === 'chat' && m.message.text === 'Quiet whisper!' && m.message.scope === 'nearby')
    ).toBe(true);
    expect(
      inboxFar.some((m) => m.type === 'chat' && m.message.text === 'Quiet whisper!')
    ).toBe(false);
  });

  it('supports interactive props: jukebox sync, seated state, and arcade high scores', () => {
    for (const propId of ['sakura-bench', 'cafe-jukebox', 'arcade-meteor']) {
      const p = mapProp('sunbeam-plaza', propId);
      expect(findNearestProp('sunbeam-plaza', p.x, p.y)?.id).toBe(propId);
    }

    const room = new PlazaRoom({ enableNpcLoop: false });
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const idA = room.addPlayer(TEST_USER, (m) => inboxA.push(m));
    room.addPlayer(
      { ...TEST_USER, id: 'guest-listener', username: 'Listener', provider: 'guest' },
      (m) => inboxB.push(m)
    );

    room.handleClientRawMessage(
      idA,
      JSON.stringify({ type: 'jukebox', track: 'cafe-breeze' })
    );
    expect(
      inboxB.some((m) => m.type === 'room_jukebox' && m.track === 'cafe-breeze')
    ).toBe(true);

    // Seats only accept a sit from nearby (#81)
    const bench = mapProp('sunbeam-plaza', 'sakura-bench');
    const [seat] = getPropSeats(bench);
    room.getClient(idA)!.player.x = bench.seatX!;
    room.getClient(idA)!.player.y = bench.seatY! + 62;
    room.handleClientRawMessage(
      idA,
      JSON.stringify({ type: 'move', x: seat!.x, y: seat!.y, facing: 'down', seated: true })
    );
    room.flushMovementTick();
    expect(
      inboxB.some(
        (m) =>
          m.type === 'player_moves' &&
          m.moves.some((mv) => mv.id === idA && mv.seated === true)
      )
    ).toBe(true);

    playArcadeRound((raw) => room.handleClientRawMessage(idA, raw), room.getClient(idA)!.player);
    room.handleClientRawMessage(
      idA,
      JSON.stringify({ type: 'arcade_score', score: 27 })
    );
    expect(
      inboxB.some(
        (m) =>
          m.type === 'arcade_leaderboard' &&
          m.scores[0]?.username === 'Vonn' &&
          m.scores[0]?.score === 27
      )
    ).toBe(true);
  });

  it('sanitizes profanity cleanly while leaving normal words intact', () => {
    expect(sanitizeChatText('Hello classic plaza!')).toBe('Hello classic plaza!');
    expect(sanitizeChatText('Oh shit that was wild')).toBe('Oh **** that was wild');
    // #86: inflections, split letters, zero-width and full-width tricks
    expect(sanitizeChatText('fucking hell')).toBe('******* hell');
    expect(sanitizeChatText('f u c k off')).toBe('******* off');
    expect(sanitizeChatText('s.h.i.t')).toBe('*******');
    expect(sanitizeChatText('sh\u200Bit')).toBe('****');
    expect(sanitizeChatText('\uFF53\uFF48\uFF49\uFF54')).toBe('****');
    expect(sanitizeChatText('Scunthorpe classic')).toBe('Scunthorpe classic');
  });

  it('clamps blatant teleport hacks and sends reconciliation back to sender on tick', () => {
    const room = new PlazaRoom({ enableNpcLoop: false });
    const inboxA: ServerMessage[] = [];
    const idA = room.addPlayer(TEST_USER, (m) => inboxA.push(m), {
      spawn: { x: 400, y: 400 },
    });

    // Attempt instant 700px teleport across the plaza
    room.handleClientRawMessage(
      idA,
      JSON.stringify({ type: 'move', x: 1100, y: 400, facing: 'right' })
    );
    room.flushMovementTick();

    const reconcile = inboxA.find(
      (m) => m.type === 'player_moves' && m.moves.some((mv) => mv.id === idA)
    );
    expect(reconcile).toBeDefined();
    if (reconcile?.type === 'player_moves') {
      const selfMove = reconcile.moves.find((mv) => mv.id === idA)!;
      expect(selfMove.x).toBeLessThan(550);
    }
  });

  it('triggers matching emotes automatically from cozy chat keywords', () => {
    const room = new PlazaRoom({ enableNpcLoop: false });
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const idA = room.addPlayer(TEST_USER, (m) => inboxA.push(m));
    room.addPlayer(
      { ...TEST_USER, id: 'guest-watcher', username: 'Watcher', provider: 'guest' },
      (m) => inboxB.push(m)
    );

    room.handleClientRawMessage(idA, JSON.stringify({ type: 'chat', text: 'Hey everyone <3' }));
    expect(inboxB.some((m) => m.type === 'chat' && m.message.text === 'Hey everyone <3')).toBe(
      true
    );
    expect(inboxB.some((m) => m.type === 'emote' && m.id === idA && m.emote === 'heart')).toBe(
      true
    );

    room.handleClientRawMessage(idA, JSON.stringify({ type: 'chat', text: 'haha nice!' }));
    expect(inboxB.some((m) => m.type === 'emote' && m.id === idA && m.emote === 'laugh')).toBe(
      true
    );
  });
});

describe('HTTP Auth, Social & Persistent Profile API routes', () => {
  let server: PlazaServerInstance | null = null;

  afterEach(async () => {
    if (server) {
      await server.close();
      server = null;
    }
  });

  it('persists profile edits across server restarts via SQLite and handles Discord redirect', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-srv-'));
    const dbFile = path.join(tmpDir, 'server.sqlite');

    const config: AppConfig = {
      port: 0,
      clientOrigin: 'http://localhost:5173',
      sessionSecret: TEST_SECRET,
      databasePath: dbFile,
      discordClientId: 'demo-client-id',
      discordClientSecret: 'demo-client-secret',
      discordRedirectUri: 'http://localhost:3001/api/auth/discord/callback',
      isDiscordConfigured: true,
      isProduction: false,
    };

    try {
      server = createPlazaServer(config, {
        enableNpcLoop: false,
        staticDir: '/nonexistent',
        databasePath: dbFile,
      });

      // 1. Health check
      const healthRes = await server.app.request('/api/health');
      expect(healthRes.status).toBe(200);

      // 2. Guest login issues a signed session cookie
      const guestRes = await server.app.request('/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'DemoTester', avatarId: 'mochi' }),
      });
      expect(guestRes.status).toBe(200);
      const setCookie = guestRes.headers.get('set-cookie') ?? '';
      expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
      const originalCookiePair = setCookie.split(';')[0] ?? '';

      // 3. PATCH /api/auth/profile updates avatar, status, and name color in SQLite
      const profileRes = await server.app.request('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: originalCookiePair },
        body: JSON.stringify({
          avatarId: 'pixel',
          statusText: 'AFK getting tea',
          nameColor: 'lavender',
        }),
      });
      expect(profileRes.status).toBe(200);
      const profileJson = (await profileRes.json()) as { user: AuthUser };
      expect(profileJson.user.avatarId).toBe('pixel');
      expect(profileJson.user.statusText).toBe('AFK getting tea');
      expect(profileJson.user.nameColor).toBe('lavender');

      // 4. Restart server using same SQLite DB; even with original stale cookie, /api/auth/me hydrates saved DB profile!
      await server.close();
      server = createPlazaServer(config, {
        enableNpcLoop: false,
        staticDir: '/nonexistent',
        databasePath: dbFile,
      });

      const meRes = await server.app.request('/api/auth/me', {
        headers: { Cookie: originalCookiePair },
      });
      const meJson = (await meRes.json()) as { user: AuthUser | null };
      expect(meJson.user?.avatarId).toBe('pixel');
      expect(meJson.user?.statusText).toBe('AFK getting tea');
      expect(meJson.user?.nameColor).toBe('lavender');

      // 5. Discord OAuth redirect still includes CSRF state & identify scope
      const discordRes = await server.app.request('/api/auth/discord');
      expect(discordRes.status).toBe(302);
      const location = discordRes.headers.get('location') ?? '';
      expect(location).toContain('https://discord.com/api/oauth2/authorize');
      expect(location).toContain('scope=identify');

      // 6. Social Friends API: persistent-account-only guardrails + live room presence
      const guestFriendAttempt = await server.app.request('/api/social/friends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: originalCookiePair },
        body: JSON.stringify({
          friendId: 'discord-buddy-77',
          username: 'MochiPal',
          avatarId: 'mochi',
        }),
      });
      expect(guestFriendAttempt.status).toBe(403);

      const discordCookie = `${SESSION_COOKIE_NAME}=${signSession(TEST_USER, TEST_SECRET)}`;

      // Discord user cannot add an ephemeral guest as a friend
      const addGuestAttempt = await server.app.request('/api/social/friends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: discordCookie },
        body: JSON.stringify({
          friendId: 'guest-ephemeral-1',
          username: 'TempGuest',
          avatarId: 'sprout',
        }),
      });
      expect(addGuestAttempt.status).toBe(400);

      server.roomManager.addPlayer(
        {
          ...TEST_USER,
          id: 'discord-buddy-77',
          username: 'MochiPal',
          avatarId: 'mochi',
        },
        () => {},
        'harbor-boardwalk'
      );

      const addFriendRes = await server.app.request('/api/social/friends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: discordCookie },
        body: JSON.stringify({
          friendId: `${publicId('discord-buddy-77')}#1`,
          username: 'MochiPal',
          avatarId: 'mochi',
        }),
      });
      expect(addFriendRes.status).toBe(200);

      const listFriendsRes = await server.app.request('/api/social/friends', {
        headers: { Cookie: discordCookie },
      });
      expect(listFriendsRes.status).toBe(200);
      const listFriendsJson = (await listFriendsRes.json()) as {
        friends: Array<{
          friendId: string;
          username: string;
          online: boolean;
          roomId?: string;
          x?: number;
          y?: number;
        }>;
      };
      // #84: a one-way add is a pending request with no presence
      expect(listFriendsJson.friends).toHaveLength(1);
      expect(listFriendsJson.friends[0]).toMatchObject({
        friendId: publicId('discord-buddy-77'),
        status: 'outgoing',
        online: false,
      });
      expect(listFriendsJson.friends[0]?.roomId).toBeUndefined();

      // The buddy sees an incoming request; adding back makes it mutual
      const buddyCookie = `${SESSION_COOKIE_NAME}=${signSession(
        { ...TEST_USER, id: 'discord-buddy-77', username: 'MochiPal', avatarId: 'mochi' },
        TEST_SECRET
      )}`;
      const buddyList = (await (
        await server.app.request('/api/social/friends', { headers: { Cookie: buddyCookie } })
      ).json()) as { friends: Array<{ friendId: string; status: string }> };
      expect(buddyList.friends).toEqual([expect.objectContaining({ friendId: publicId(TEST_USER.id), status: 'incoming' })]);
      server.profiles.addFriend('discord-buddy-77', TEST_USER.id, TEST_USER.username, TEST_USER.avatarId);

      const mutual = (await (
        await server.app.request('/api/social/friends', { headers: { Cookie: discordCookie } })
      ).json()) as typeof listFriendsJson;
      expect(mutual.friends[0]).toMatchObject({
        friendId: publicId('discord-buddy-77'),
        username: 'MochiPal',
        status: 'friend',
        online: true,
        roomId: 'harbor-boardwalk',
      });
      expect(mutual.friends[0]?.x).toBeUndefined();

      const delFriendRes = await server.app.request(`/api/social/friends/${publicId('discord-buddy-77')}`, {
        method: 'DELETE',
        headers: { Cookie: discordCookie },
      });
      expect(delFriendRes.status).toBe(200);
      const afterDelJson = (await (
        await server.app.request('/api/social/friends', {
          headers: { Cookie: discordCookie },
        })
      ).json()) as { friends: unknown[] };
      expect(afterDelJson.friends).toHaveLength(0);
      // Removing drops both directions
      expect(server.profiles.listFriends('discord-buddy-77')).toHaveLength(0);

      // 7. Room Guestbook API: sanitizes profanity, persists & caps latest 20 entries
      const gbPostRes = await server.app.request('/api/social/guestbook/sunbeam-plaza', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: originalCookiePair },
        body: JSON.stringify({ note: 'Cozy spot, no shit!', sticker: '🌸' }),
      });
      expect(gbPostRes.status).toBe(200);
      const gbGetRes = await server.app.request('/api/social/guestbook/sunbeam-plaza');
      expect(gbGetRes.status).toBe(200);
      const gbJson = (await gbGetRes.json()) as {
        entries: Array<{ username: string; note: string; sticker: string }>;
      };
      expect(gbJson.entries[0]).toMatchObject({
        username: 'DemoTester',
        note: 'Cozy spot, no ****!',
        sticker: '🌸',
      });
    } finally {
      if (server) {
        await server.close();
        server = null;
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('economy soft daily reward math', () => {
  it('grants 100% up to 120 Sunbeams/day, smoothly tapers to 25% (min 1) above cap, and handles zero', () => {
    // Zero and negative base rewards grant nothing without tapering
    expect(calculateSoftDailyReward(0, 0)).toEqual({ granted: 0, tapered: false });
    expect(calculateSoftDailyReward(-10, 0)).toEqual({ granted: 0, tapered: false });
    expect(calculateSoftDailyReward(0, 200)).toEqual({ granted: 0, tapered: false });

    // Full 100% reward up to COMBAT_TUNING.economy.dailySoftCap (120)
    expect(calculateSoftDailyReward(25, 0)).toEqual({ granted: 25, tapered: false });
    expect(calculateSoftDailyReward(20, 100)).toEqual({ granted: 20, tapered: false });

    // Reward crossing the 120 cap splits into full portion + 25% tapered overflow
    expect(calculateSoftDailyReward(20, 110)).toEqual({ granted: 13, tapered: true });

    // Reward fully above the cap tapers to 25%
    expect(calculateSoftDailyReward(20, COMBAT_TUNING.economy.dailySoftCap)).toEqual({
      granted: 5,
      tapered: true,
    });

    // Small rewards above the cap always grant at least 1 Sunbeam
    expect(calculateSoftDailyReward(1, 140)).toEqual({ granted: 1, tapered: true });
    expect(calculateSoftDailyReward(2, 200)).toEqual({ granted: 1, tapered: true });
  });
});

describe('ProfileStore economy persistence & UTC daily rollover', () => {
  it('seeds starter Sunbeams and Pocket items, handles consumable use, equip toggle, and shop purchases', () => {
    const store = new ProfileStore(':memory:');
    try {
      const userId = 'discord-econ-1';
      const seeded = store.getEconomy(userId, new Date('2026-12-10T12:00:00Z'));

      expect(seeded.sunbeams).toBe(STARTING_SUNBEAMS);
      expect(seeded.dailyEarned).toBe(0);
      expect(seeded.dailyCap).toBe(COMBAT_TUNING.economy.dailySoftCap);
      expect(seeded.equippedItemId).toBeNull();
      expect(seeded.pocket).toEqual([
        { itemId: 'warm-cocoa', qty: 2 },
        { itemId: 'star-sparkler', qty: 1 },
      ]);

      // Consumable use decrements qty and removes slot once depleted
      const sip1 = store.useOrEquipPocketItem(userId, 'warm-cocoa');
      expect(sip1.ok).toBe(true);
      if (sip1.ok) {
        expect(sip1.action).toBe('used');
        expect(sip1.economy.pocket.find((s) => s.itemId === 'warm-cocoa')?.qty).toBe(1);
      }

      const sip2 = store.useOrEquipPocketItem(userId, 'warm-cocoa');
      expect(sip2.ok).toBe(true);
      if (sip2.ok) {
        expect(sip2.action).toBe('used');
        expect(sip2.economy.pocket.find((s) => s.itemId === 'warm-cocoa')).toBeUndefined();
      }

      const sipEmpty = store.useOrEquipPocketItem(userId, 'warm-cocoa');
      expect(sipEmpty.ok).toBe(false);

      // Toy/keepsake toggles equippedItemId without consuming the item
      const equip1 = store.useOrEquipPocketItem(userId, 'star-sparkler');
      expect(equip1.ok).toBe(true);
      if (equip1.ok) {
        expect(equip1.action).toBe('equipped');
        expect(equip1.economy.equippedItemId).toBe('star-sparkler');
        expect(equip1.economy.pocket.find((s) => s.itemId === 'star-sparkler')?.qty).toBe(1);
      }

      const unequip = store.useOrEquipPocketItem(userId, 'star-sparkler');
      expect(unequip.ok).toBe(true);
      if (unequip.ok) {
        expect(unequip.action).toBe('unequipped');
        expect(unequip.economy.equippedItemId).toBeNull();
      }

      // Shop purchases deduct Sunbeams and reject when unaffordable
      const buyLantern = store.buyShopItem(userId, 'paper-lantern'); // 25 ☀
      expect(buyLantern.ok).toBe(true);
      if (buyLantern.ok) {
        expect(buyLantern.economy.sunbeams).toBe(10);
        expect(buyLantern.economy.pocket.find((s) => s.itemId === 'paper-lantern')?.qty).toBe(1);
      }

      const buyScone = store.buyShopItem(userId, 'honey-scone'); // 10 ☀
      expect(buyScone.ok).toBe(true);
      if (buyScone.ok) {
        expect(buyScone.economy.sunbeams).toBe(0);
        expect(buyScone.economy.pocket.find((s) => s.itemId === 'honey-scone')?.qty).toBe(1);
      }

      const cantAfford = store.buyShopItem(userId, 'warm-cocoa'); // 12 ☀
      expect(cantAfford).toEqual({ ok: false, error: 'Not enough Sunbeams!' });
    } finally {
      store.close();
    }
  });

  it('persists economy across DB reopen and resets daily counters on UTC rollover', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-econ-db-'));
    const dbFile = path.join(tmpDir, 'economy.sqlite');
    const userId = 'discord-econ-rollover';
    const day1 = new Date('2026-12-10T18:00:00Z');
    const day1Later = new Date('2026-12-10T23:55:00Z');
    const day2 = new Date('2026-12-11T00:05:00Z');

    try {
      const storeA = new ProfileStore(dbFile);
      storeA.getEconomy(userId, day1);
      expect(storeA.useOrEquipPocketItem(userId, 'star-sparkler', day1).ok).toBe(true);
      expect(storeA.buyShopItem(userId, 'honey-scone', day1).ok).toBe(true); // 35 -> 25 ☀
      expect(storeA.acceptErrand(userId, 'errand-milo-rooftop', day1).ok).toBe(true);
      const completed = storeA.advanceErrand(
        userId,
        { kind: 'visit_room', roomId: 'rooftop-lounge' },
        day1
      );
      expect(completed.completed?.granted).toBe(25); // 25 -> 50 ☀, dailyEarned = 25
      storeA.close();

      // Reopen on same UTC date: everything persists intact
      const storeB = new ProfileStore(dbFile);
      const sameDay = storeB.getEconomy(userId, day1Later);
      expect(sameDay.sunbeams).toBe(50);
      expect(sameDay.dailyEarned).toBe(25);
      expect(sameDay.dailyDate).toBe('2026-12-10');
      expect(sameDay.equippedItemId).toBe('star-sparkler');
      expect(sameDay.completedErrandIds).toEqual(['errand-milo-rooftop']);
      expect(sameDay.pocket).toEqual([
        { itemId: 'warm-cocoa', qty: 3 },
        { itemId: 'star-sparkler', qty: 1 },
        { itemId: 'honey-scone', qty: 1 },
      ]);

      // Next UTC date: dailyEarned & completedErrandIds reset while sunbeams, pocket, equippedItemId persist
      const nextDay = storeB.getEconomy(userId, day2);
      expect(nextDay.dailyDate).toBe('2026-12-11');
      expect(nextDay.dailyEarned).toBe(0);
      expect(nextDay.completedErrandIds).toEqual([]);
      expect(nextDay.sunbeams).toBe(50);
      expect(nextDay.equippedItemId).toBe('star-sparkler');
      expect(nextDay.pocket).toEqual([
        { itemId: 'warm-cocoa', qty: 3 },
        { itemId: 'star-sparkler', qty: 1 },
        { itemId: 'honey-scone', qty: 1 },
      ]);
      storeB.close();

      // Reopen again after rollover to verify rolled-over state was persisted
      const storeC = new ProfileStore(dbFile);
      const persistedNextDay = storeC.getEconomy(userId, new Date('2026-12-11T01:00:00Z'));
      expect(persistedNextDay.dailyDate).toBe('2026-12-11');
      expect(persistedNextDay.dailyEarned).toBe(0);
      expect(persistedNextDay.completedErrandIds).toEqual([]);
      expect(persistedNextDay.sunbeams).toBe(50);
      expect(persistedNextDay.equippedItemId).toBe('star-sparkler');
      storeC.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('HTTP /api/economy & realtime WS broadcasts', () => {
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  const cookieFor = (user: AuthUser) =>
    `${SESSION_COOKIE_NAME}=${signSession(user, TEST_SECRET)}`;

  function bootServer(): PlazaServerInstance {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-econ-srv-'));
    const dbFile = path.join(tmpDir, 'economy.sqlite');
    const config: AppConfig = {
      port: 0,
      clientOrigin: 'http://localhost:5173',
      sessionSecret: TEST_SECRET,
      databasePath: dbFile,
      discordClientId: 'demo-client-id',
      discordClientSecret: 'demo-client-secret',
      discordRedirectUri: 'http://localhost:3001/api/auth/discord/callback',
      isDiscordConfigured: false,
      isProduction: false,
    };
    server = createPlazaServer(config, {
      enableNpcLoop: false,
      staticDir: '/nonexistent',
      databasePath: dbFile,
    });
    return server;
  }

  afterEach(async () => {
    if (server) {
      await server.close();
      server = null;
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it('requires auth for GET /api/economy and returns starter state when signed in', async () => {
    const srv = bootServer();

    const unauthRes = await srv.app.request('/api/economy');
    expect(unauthRes.status).toBe(401);

    const authRes = await srv.app.request('/api/economy', {
      headers: { Cookie: cookieFor(TEST_USER) },
    });
    expect(authRes.status).toBe(200);
    const body = (await authRes.json()) as { economy: PlayerEconomyState };
    expect(body.economy).toMatchObject({
      sunbeams: STARTING_SUNBEAMS,
      dailyEarned: 0,
      dailyCap: COMBAT_TUNING.economy.dailySoftCap,
      equippedItemId: null,
      activeErrand: null,
      completedErrandIds: [],
      pocket: [
        { itemId: 'warm-cocoa', qty: 2 },
        { itemId: 'star-sparkler', qty: 1 },
      ],
    });
  });

  it('broadcasts player_held_item on equip, emote on consumable sip, and deducts Sunbeams on shop buy', async () => {
    const srv = bootServer();
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];
    const connA = srv.roomManager.addPlayer(TEST_USER, (m) => inboxA.push(m));
    srv.roomManager.addPlayer(
      { ...TEST_USER, id: 'discord-bystander-1', username: 'MochiPal', avatarId: 'mochi' },
      (m) => inboxB.push(m)
    );

    const cookie = cookieFor(TEST_USER);

    // Equip toy -> broadcasts player_held_item
    const equipRes = await srv.app.request('/api/economy/pocket/use', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ itemId: 'star-sparkler' }),
    });
    expect(equipRes.status).toBe(200);
    const equipJson = (await equipRes.json()) as {
      ok: boolean;
      action: string;
      economy: PlayerEconomyState;
    };
    expect(equipJson.action).toBe('equipped');
    expect(equipJson.economy.equippedItemId).toBe('star-sparkler');
    expect(
      inboxB.some(
        (m) =>
          m.type === 'player_held_item' &&
          m.id === connA &&
          m.heldItemId === 'star-sparkler'
      )
    ).toBe(true);

    // Sip consumable -> decrements qty & broadcasts matching emote
    const sipRes = await srv.app.request('/api/economy/pocket/use', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ itemId: 'warm-cocoa' }),
    });
    expect(sipRes.status).toBe(200);
    const sipJson = (await sipRes.json()) as {
      ok: boolean;
      action: string;
      economy: PlayerEconomyState;
    };
    expect(sipJson.action).toBe('used');
    expect(sipJson.economy.pocket.find((s) => s.itemId === 'warm-cocoa')?.qty).toBe(1);
    expect(
      inboxB.some((m) => m.type === 'emote' && m.id === connA && m.emote === 'heart')
    ).toBe(true);

    // Shop purchase -> deducts Sunbeams & adds item
    const buyRes = await srv.app.request('/api/economy/shop/buy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ itemId: 'paper-lantern' }),
    });
    expect(buyRes.status).toBe(200);
    const buyJson = (await buyRes.json()) as { ok: boolean; economy: PlayerEconomyState };
    expect(buyJson.economy.sunbeams).toBe(STARTING_SUNBEAMS - 25);
    expect(buyJson.economy.pocket.find((s) => s.itemId === 'paper-lantern')?.qty).toBe(1);

    // Unaffordable follow-up purchase returns 400
    const unaffordableRes = await srv.app.request('/api/economy/shop/buy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ itemId: 'paper-lantern' }),
    });
    expect(unaffordableRes.status).toBe(400);
  });

  it('auto-completes cozy errands on room switch, emotes, jukebox, and guestbook and rejects duplicate same-day accept', async () => {
    const srv = bootServer();
    const inboxA: ServerMessage[] = [];
    const connA = srv.roomManager.addPlayer(TEST_USER, (m) => inboxA.push(m));
    const cookie = cookieFor(TEST_USER);

    const acceptErrand = (errandId: string) =>
      srv.app.request('/api/economy/errands/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ errandId }),
      });

    // 1. visit_room via switch_room
    const accVisit = await acceptErrand('errand-milo-rooftop');
    expect(accVisit.status).toBe(200);
    inboxA.length = 0;

    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'switch_room', roomId: 'rooftop-lounge' })
    );
    const visitUpdate = inboxA.find((m) => m.type === 'economy_update');
    expect(visitUpdate).toBeDefined();
    if (visitUpdate?.type === 'economy_update') {
      expect(visitUpdate.economy.sunbeams).toBe(STARTING_SUNBEAMS + 25); // 60
      expect(visitUpdate.economy.activeErrand).toBeNull();
      expect(visitUpdate.economy.completedErrandIds).toContain('errand-milo-rooftop');
      expect(visitUpdate.economy.pocket.find((s) => s.itemId === 'warm-cocoa')?.qty).toBe(3);
      expect(visitUpdate.toast).toContain('+25 ☀');
    }

    // Duplicate same-day accept is rejected
    const dupRes = await acceptErrand('errand-milo-rooftop');
    expect(dupRes.status).toBe(400);

    // 2. emote_count (2 emotes) via WS emote
    const accEmote = await acceptErrand('errand-nova-emote');
    expect(accEmote.status).toBe(200);
    inboxA.length = 0;

    srv.roomManager.handleClientRawMessage(connA, JSON.stringify({ type: 'emote', emote: 'wave' }));
    const emoteProgress = inboxA.find((m) => m.type === 'economy_update');
    expect(emoteProgress?.type === 'economy_update' && emoteProgress.economy.activeErrand?.progress).toBe(1);

    inboxA.length = 0;
    srv.roomManager.handleClientRawMessage(connA, JSON.stringify({ type: 'emote', emote: 'heart' }));
    const emoteComplete = inboxA.find((m) => m.type === 'economy_update');
    expect(emoteComplete).toBeDefined();
    if (emoteComplete?.type === 'economy_update') {
      expect(emoteComplete.economy.sunbeams).toBe(80); // 60 + 20
      expect(emoteComplete.economy.activeErrand).toBeNull();
      expect(emoteComplete.economy.completedErrandIds).toContain('errand-nova-emote');
      expect(emoteComplete.economy.pocket.find((s) => s.itemId === 'star-sparkler')?.qty).toBe(2);
    }

    // 3. use_jukebox via WS jukebox
    const accJukebox = await acceptErrand('errand-lyra-jukebox');
    expect(accJukebox.status).toBe(200);
    inboxA.length = 0;

    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'jukebox', track: 'cafe-breeze' })
    );
    const jukeboxComplete = inboxA.find((m) => m.type === 'economy_update');
    expect(jukeboxComplete).toBeDefined();
    if (jukeboxComplete?.type === 'economy_update') {
      expect(jukeboxComplete.economy.sunbeams).toBe(105); // 80 + 25
      expect(jukeboxComplete.economy.completedErrandIds).toContain('errand-lyra-jukebox');
      expect(jukeboxComplete.economy.pocket.find((s) => s.itemId === 'confetti-popper')?.qty).toBe(1);
    }

    // 4. sign_guestbook via POST /api/social/guestbook/:roomId
    const accGuestbook = await acceptErrand('errand-bram-guestbook');
    expect(accGuestbook.status).toBe(200);
    inboxA.length = 0;

    const gbRes = await srv.app.request('/api/social/guestbook/cozy-library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ note: 'Peaceful reading nook!', sticker: '⭐' }),
    });
    expect(gbRes.status).toBe(200);

    const gbComplete = inboxA.find((m) => m.type === 'economy_update');
    expect(gbComplete).toBeDefined();
    if (gbComplete?.type === 'economy_update') {
      expect(gbComplete.economy.sunbeams).toBe(135); // 105 + 30
      expect(gbComplete.economy.completedErrandIds).toContain('errand-bram-guestbook');
      expect(gbComplete.economy.pocket.find((s) => s.itemId === 'pocket-novel')?.qty).toBe(1);
    }
  });

  it('deducts 25 Sunbeams on fountain wish, broadcasts 60s room_celebration, and returns 400 when < 25', async () => {
    const srv = bootServer();
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];
    srv.roomManager.addPlayer(TEST_USER, (m) => inboxA.push(m));
    srv.roomManager.addPlayer(
      { ...TEST_USER, id: 'discord-wisher-pal', username: 'StarPal', avatarId: 'sprout' },
      (m) => inboxB.push(m)
    );
    const cookie = cookieFor(TEST_USER);

    const before = Date.now();
    const wishRes = await srv.app.request('/api/economy/wish', {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    const after = Date.now();

    expect(wishRes.status).toBe(200);
    const wishJson = (await wishRes.json()) as {
      ok: boolean;
      economy: PlayerEconomyState;
      celebration: { wishedBy: string; endsAt: number };
    };
    expect(wishJson.economy.sunbeams).toBe(STARTING_SUNBEAMS - FOUNTAIN_WISH_COST); // 10
    expect(wishJson.celebration.wishedBy).toBe('Vonn');
    expect(wishJson.celebration.endsAt).toBeGreaterThanOrEqual(before + FOUNTAIN_CELEBRATION_MS);
    expect(wishJson.celebration.endsAt).toBeLessThanOrEqual(after + FOUNTAIN_CELEBRATION_MS);

    const broadcast = inboxB.find((m) => m.type === 'room_celebration');
    expect(broadcast).toBeDefined();
    if (broadcast?.type === 'room_celebration') {
      expect(broadcast.celebration.wishedBy).toBe('Vonn');
      expect(broadcast.celebration.endsAt).toBe(wishJson.celebration.endsAt);
    }

    // Second wish with 10 < 25 Sunbeams fails with 400
    const brokeWishRes = await srv.app.request('/api/economy/wish', {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    expect(brokeWishRes.status).toBe(400);
  });

  it('deducts 10 Sunbeams on treat gift, broadcasts treat_gifted, and rejects gifting to self', async () => {
    const srv = bootServer();
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];
    srv.roomManager.addPlayer(TEST_USER, (m) => inboxA.push(m));
    srv.roomManager.addPlayer(
      { ...TEST_USER, id: 'discord-gift-pal', username: 'MochiPal', avatarId: 'mochi' },
      (m) => inboxB.push(m)
    );
    const cookie = cookieFor(TEST_USER);

    // Gifting to self (exact or suffixed connection ID) returns 400
    const selfGiftRes = await srv.app.request('/api/economy/gift', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        targetId: publicId(TEST_USER.id),
        targetName: TEST_USER.username,
        treat: 'cocoa',
      }),
    });
    expect(selfGiftRes.status).toBe(400);

    const selfSuffixRes = await srv.app.request('/api/economy/gift', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        targetId: `${publicId(TEST_USER.id)}#ab12`,
        targetName: TEST_USER.username,
        treat: 'cocoa',
      }),
    });
    expect(selfSuffixRes.status).toBe(400);

    // Gifting to a player not in the room fails with 400 before charging Sunbeams
    const missingTargetRes = await srv.app.request('/api/economy/gift', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        targetId: 'discord-ghost-999',
        targetName: 'SpoofedName',
        treat: 'cocoa',
      }),
    });
    expect(missingTargetRes.status).toBe(400);

    // Gifting to another player uses authoritative room username, deducts 10 ☀, and broadcasts treat_gifted
    const giftRes = await srv.app.request('/api/economy/gift', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        targetId: publicId('discord-gift-pal'),
        targetName: 'ClientSpoofAttempt',
        treat: 'blossom',
      }),
    });
    expect(giftRes.status).toBe(200);
    const giftJson = (await giftRes.json()) as {
      ok: boolean;
      economy: PlayerEconomyState;
    };
    expect(giftJson.economy.sunbeams).toBe(STARTING_SUNBEAMS - TREAT_GIFT_COST); // 25

    const treatMsg = inboxB.find((m) => m.type === 'treat_gifted');
    expect(treatMsg).toBeDefined();
    if (treatMsg?.type === 'treat_gifted') {
      expect(treatMsg.event).toMatchObject({
        fromName: 'Vonn',
        toId: publicId('discord-gift-pal'),
        toName: 'MochiPal',
        treat: 'blossom',
      });
    }
  });

  it('awards a Sunbeam bonus via economy_update for arcade scores >= 5', async () => {
    const srv = bootServer();
    const inboxA: ServerMessage[] = [];
    const connA = srv.roomManager.addPlayer(TEST_USER, (m) => inboxA.push(m));

    const handle = (raw: string) => srv.roomManager.handleClientRawMessage(connA, raw);
    const player = srv.roomManager.getRoom('sunbeam-plaza').getClient(connA)!.player;

    // Score below 5 grants no Sunbeam bonus
    inboxA.length = 0;
    playArcadeRound(handle, player);
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'arcade_score', score: 4 })
    );
    expect(inboxA.some((m) => m.type === 'economy_update')).toBe(false);

    // Score >= 5 grants +5 ☀ via economy_update
    inboxA.length = 0;
    playArcadeRound(handle, player);
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'arcade_score', score: 12 })
    );
    const rewardMsg = inboxA.find((m) => m.type === 'economy_update');
    expect(rewardMsg).toBeDefined();
    if (rewardMsg?.type === 'economy_update') {
      expect(rewardMsg.economy.sunbeams).toBe(STARTING_SUNBEAMS + 5);
      expect(rewardMsg.economy.dailyEarned).toBe(5);
      expect(rewardMsg.toast).toContain('+5 ☀');
    }

    // A replay without a new round is ignored
    inboxA.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'arcade_score', score: 99 })
    );
    expect(inboxA.some((m) => m.type === 'economy_update')).toBe(false);
  });
});

describe('Trading & Lantern Market economy helpers', () => {
  it('distinguishes tradable items from Bind-on-Pickup keepsakes', () => {
    expect(isItemTradable('warm-cocoa')).toBe(true);
    expect(isItemTradable('paper-lantern')).toBe(true);
    expect(isItemTradable('sunbeam-charm')).toBe(false);
  });

  it('calculates 5% Lantern Market stall fees with minimum 1 ☀ on sales >= 2 ☀', () => {
    expect(calculateStallFee(0)).toBe(0);
    expect(calculateStallFee(1)).toBe(0);
    expect(calculateStallFee(2)).toBe(1);
    expect(calculateStallFee(10)).toBe(1);
    expect(calculateStallFee(20)).toBe(1);
    expect(calculateStallFee(100)).toBe(5);
    expect(calculateStallFee(1000)).toBe(50);
  });
});

describe('ProfileStore atomic trading transactions', () => {
  it('rejects Bind-on-Pickup items in both stall purchases and P2P trades', () => {
    const store = new ProfileStore(':memory:');
    try {
      const sellerId = 'discord-bop-seller';
      const buyerId = 'discord-bop-buyer';
      store.awardSunbeams(sellerId, 10, { bonusItemId: 'sunbeam-charm' });
      const sellerBefore = store.getEconomy(sellerId);
      const buyerBefore = store.getEconomy(buyerId);

      const stallRes = store.executeStallPurchase(buyerId, sellerId, 'sunbeam-charm', 1, 10);
      expect(stallRes).toEqual({ ok: false, error: 'Bound items cannot be traded.' });

      const p2pRes = store.executeP2PTrade(
        sellerId,
        { items: [{ itemId: 'sunbeam-charm', qty: 1 }], sunbeams: 0 },
        buyerId,
        { items: [], sunbeams: 5 }
      );
      expect(p2pRes).toEqual({ ok: false, error: 'Bound items cannot be traded.' });

      expect(store.getEconomy(sellerId)).toEqual(sellerBefore);
      expect(store.getEconomy(buyerId)).toEqual(buyerBefore);
    } finally {
      store.close();
    }
  });

  it('executes stall purchases atomically, applies 5% fee without incrementing dailyEarned, and clears equippedItemId on last copy', () => {
    const store = new ProfileStore(':memory:');
    try {
      const sellerId = 'discord-stall-seller';
      const buyerId = 'discord-stall-buyer';
      const now = new Date('2026-12-10T15:00:00Z');

      store.getEconomy(buyerId, now);
      const equipRes = store.useOrEquipPocketItem(sellerId, 'star-sparkler', now);
      expect(equipRes.ok).toBe(true);
      expect(store.getEconomy(sellerId, now).equippedItemId).toBe('star-sparkler');

      // Gross = 20, fee = 1 (5%), sellerNet = 19
      const res = store.executeStallPurchase(buyerId, sellerId, 'star-sparkler', 1, 20, now);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.total).toBe(20);
        expect(res.fee).toBe(1);
        expect(res.sellerNet).toBe(19);

        expect(res.buyerEconomy.sunbeams).toBe(STARTING_SUNBEAMS - 20);
        expect(res.buyerEconomy.pocket.find((s) => s.itemId === 'star-sparkler')?.qty).toBe(2);

        expect(res.sellerEconomy.sunbeams).toBe(STARTING_SUNBEAMS + 19);
        expect(res.sellerEconomy.dailyEarned).toBe(0);
        expect(res.sellerEconomy.pocket.find((s) => s.itemId === 'star-sparkler')).toBeUndefined();
        expect(res.sellerEconomy.equippedItemId).toBeNull();
      }

      // Confirm committed state persisted
      const persistedBuyer = store.getEconomy(buyerId, now);
      const persistedSeller = store.getEconomy(sellerId, now);
      expect(persistedBuyer.sunbeams).toBe(STARTING_SUNBEAMS - 20);
      expect(persistedBuyer.pocket.find((s) => s.itemId === 'star-sparkler')?.qty).toBe(2);
      expect(persistedSeller.sunbeams).toBe(STARTING_SUNBEAMS + 19);
      expect(persistedSeller.dailyEarned).toBe(0);
      expect(persistedSeller.equippedItemId).toBeNull();
    } finally {
      store.close();
    }
  });

  it('rolls back stall purchase atomically when buyer has insufficient Sunbeams', () => {
    const store = new ProfileStore(':memory:');
    try {
      const sellerId = 'discord-rollback-seller';
      const buyerId = 'discord-rollback-buyer';
      const now = new Date('2026-12-10T15:00:00Z');

      store.useOrEquipPocketItem(sellerId, 'star-sparkler', now);
      const sellerBefore = store.getEconomy(sellerId, now);
      const buyerBefore = store.getEconomy(buyerId, now);

      const res = store.executeStallPurchase(buyerId, sellerId, 'star-sparkler', 1, 50, now);
      expect(res).toEqual({ ok: false, error: 'Not enough Sunbeams!' });

      expect(store.getEconomy(buyerId, now)).toEqual(buyerBefore);
      expect(store.getEconomy(sellerId, now)).toEqual(sellerBefore);
    } finally {
      store.close();
    }
  });

  it('executes P2P trades atomically, swaps items and Sunbeams, and clears equippedItemId when traded away', () => {
    const store = new ProfileStore(':memory:');
    try {
      const userA = 'discord-p2p-a';
      const userB = 'discord-p2p-b';
      const now = new Date('2026-12-10T15:00:00Z');

      // A equips star-sparkler (1 copy); B buys paper-lantern (25 ☀, leaving 10 ☀) and equips it
      expect(store.useOrEquipPocketItem(userA, 'star-sparkler', now).ok).toBe(true);
      expect(store.buyShopItem(userB, 'paper-lantern', now).ok).toBe(true);
      expect(store.useOrEquipPocketItem(userB, 'paper-lantern', now).ok).toBe(true);

      const res = store.executeP2PTrade(
        userA,
        { items: [{ itemId: 'star-sparkler', qty: 1 }], sunbeams: 12 },
        userB,
        { items: [{ itemId: 'paper-lantern', qty: 1 }], sunbeams: 5 },
        now
      );
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.economyA.sunbeams).toBe(STARTING_SUNBEAMS - 12 + 5); // 28
        expect(res.economyA.dailyEarned).toBe(0);
        expect(res.economyA.equippedItemId).toBeNull();
        expect(res.economyA.pocket.find((s) => s.itemId === 'star-sparkler')).toBeUndefined();
        expect(res.economyA.pocket.find((s) => s.itemId === 'paper-lantern')?.qty).toBe(1);

        expect(res.economyB.sunbeams).toBe(10 - 5 + 12); // 17
        expect(res.economyB.dailyEarned).toBe(0);
        expect(res.economyB.equippedItemId).toBeNull();
        expect(res.economyB.pocket.find((s) => s.itemId === 'paper-lantern')).toBeUndefined();
        expect(res.economyB.pocket.find((s) => s.itemId === 'star-sparkler')?.qty).toBe(2);
      }

      // Insufficient Sunbeams on either side rolls back cleanly
      const snapA = store.getEconomy(userA, now);
      const snapB = store.getEconomy(userB, now);
      const failRes = store.executeP2PTrade(
        userA,
        { items: [{ itemId: 'paper-lantern', qty: 1 }], sunbeams: 999 },
        userB,
        { items: [{ itemId: 'star-sparkler', qty: 1 }], sunbeams: 5 },
        now
      );
      expect(failRes).toEqual({ ok: false, error: 'Not enough Sunbeams for this trade.' });
      expect(store.getEconomy(userA, now)).toEqual(snapA);
      expect(store.getEconomy(userB, now)).toEqual(snapB);
    } finally {
      store.close();
    }
  });
});

describe('Realtime TradingManager + RoomManager flows', () => {
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  function bootServer(): PlazaServerInstance {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-trade-srv-'));
    const dbFile = path.join(tmpDir, 'trade.sqlite');
    const config: AppConfig = {
      port: 0,
      clientOrigin: 'http://localhost:5173',
      sessionSecret: TEST_SECRET,
      databasePath: dbFile,
      discordClientId: 'demo-client-id',
      discordClientSecret: 'demo-client-secret',
      discordRedirectUri: 'http://localhost:3001/api/auth/discord/callback',
      isDiscordConfigured: false,
      isProduction: false,
    };
    server = createPlazaServer(config, {
      enableNpcLoop: false,
      staticDir: '/nonexistent',
      databasePath: dbFile,
    });
    return server;
  }

  afterEach(async () => {
    if (server) {
      await server.close();
      server = null;
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it('handles Lantern Market pop-up stalls: validation, seating, purchases with 5% fee, sold-out cleanup, and walk-away auto-close', () => {
    const srv = bootServer();
    const vendor: AuthUser = { ...TEST_USER, id: 'discord-stall-vendor', username: 'SoraFan' };
    const buyer: AuthUser = {
      ...TEST_USER,
      id: 'discord-stall-shopper',
      username: 'MochiBuyer',
      avatarId: 'mochi',
    };
    const inboxV: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const connV = srv.roomManager.addPlayer(vendor, (m) => inboxV.push(m));
    const connB = srv.roomManager.addPlayer(buyer, (m) => inboxB.push(m));

    // Rejects opening stall outside 'lantern-market'
    inboxV.length = 0;
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({
        type: 'stall_open',
        matId: 'market-mat-1',
        title: 'Plaza Popup',
        listings: [{ itemId: 'warm-cocoa', qty: 1, unitPrice: 20 }],
      })
    );
    expect(inboxV.some((m) => m.type === 'error' && m.message.includes('Lantern Market'))).toBe(
      true
    );

    // Move both players into 'lantern-market'
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-market' })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-market' })
    );

    // Rejects listing BoP item (sunbeam-charm)
    srv.profiles.awardSunbeams(vendor.id, 10, { bonusItemId: 'sunbeam-charm' }); // 45 ☀, dailyEarned = 10
    inboxV.length = 0;
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({
        type: 'stall_open',
        matId: 'market-mat-1',
        title: 'Bound Goods',
        listings: [{ itemId: 'sunbeam-charm', qty: 1, unitPrice: 20 }],
      })
    );
    expect(inboxV.some((m) => m.type === 'error' && m.message.includes('Bound'))).toBe(true);

    // Opening stall on 'market-mat-1' seats seller and broadcasts room_stalls
    inboxV.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({
        type: 'stall_open',
        matId: 'market-mat-1',
        title: 'Warm Cocoa Stand',
        listings: [{ itemId: 'warm-cocoa', qty: 1, unitPrice: 20 }],
      })
    );

    const vendorState = srv.roomManager.getRoom('lantern-market').getClient(connV)?.player;
    const mat = mapProp('lantern-market', 'market-mat-1');
    expect(vendorState).toMatchObject({ x: mat.seatX, y: mat.seatY, facing: 'down', seated: true });

    const openBroadcastB = inboxB.find((m) => m.type === 'room_stalls');
    expect(openBroadcastB).toBeDefined();
    let listingId = '';
    if (openBroadcastB?.type === 'room_stalls') {
      expect(openBroadcastB.stalls).toHaveLength(1);
      expect(openBroadcastB.stalls[0]).toMatchObject({
        matId: 'market-mat-1',
        ownerConnectionId: connV,
        ownerUserId: publicId(vendor.id),
        title: 'Warm Cocoa Stand',
      });
      expect(openBroadcastB.stalls[0].listings).toHaveLength(1);
      listingId = openBroadcastB.stalls[0].listings[0].id;
    }
    expect(listingId.length).toBeGreaterThan(0);

    // Rejects opening on an occupied mat
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({
        type: 'stall_open',
        matId: 'market-mat-1',
        title: 'Rival Stall',
        listings: [{ itemId: 'warm-cocoa', qty: 1, unitPrice: 15 }],
      })
    );
    expect(inboxB.some((m) => m.type === 'error' && m.message.includes('occupied'))).toBe(true);

    // Another player buys via stall_buy: deducts gross (20), credits net (19 after 5% fee),
    // pushes economy_update to both, and removes stall cleanly once sold out
    inboxV.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({
        type: 'stall_buy',
        matId: 'market-mat-1',
        listingId,
        qty: 1,
      })
    );

    const buyerEconMsg = inboxB.find((m) => m.type === 'economy_update');
    expect(buyerEconMsg).toBeDefined();
    if (buyerEconMsg?.type === 'economy_update') {
      expect(buyerEconMsg.economy.sunbeams).toBe(STARTING_SUNBEAMS - 20); // 15
      expect(buyerEconMsg.economy.pocket.find((s) => s.itemId === 'warm-cocoa')?.qty).toBe(3);
      expect(buyerEconMsg.toast).toContain('-20 ☀');
    }

    const sellerEconMsg = inboxV.find((m) => m.type === 'economy_update');
    expect(sellerEconMsg).toBeDefined();
    if (sellerEconMsg?.type === 'economy_update') {
      expect(sellerEconMsg.economy.sunbeams).toBe(45 + 19); // 64 (1 ☀ fee sunk)
      expect(sellerEconMsg.economy.dailyEarned).toBe(10); // Unchanged by market sale
      expect(sellerEconMsg.economy.pocket.find((s) => s.itemId === 'warm-cocoa')?.qty).toBe(1);
      expect(sellerEconMsg.toast).toContain('+19 ☀');
    }

    const soldOutStalls = inboxB.find((m) => m.type === 'room_stalls');
    expect(soldOutStalls).toEqual({ type: 'room_stalls', stalls: [] });

    // Reopen stall and verify walking > 52px away auto-closes stall and broadcasts updated room_stalls
    inboxV.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({
        type: 'stall_open',
        matId: 'market-mat-1',
        title: 'Sparkler Mat',
        listings: [{ itemId: 'star-sparkler', qty: 1, unitPrice: 15 }],
      })
    );
    expect(inboxB.some((m) => m.type === 'room_stalls' && m.stalls.length === 1)).toBe(true);

    // Step 1: 36px below the mat center -> stays open. Time passes between steps for the move budget.
    vi.useFakeTimers();
    inboxV.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({ type: 'move', x: mat.x, y: mat.y + 36, facing: 'down' })
    );
    expect(inboxB.some((m) => m.type === 'room_stalls')).toBe(false);
    vi.advanceTimersByTime(500);

    // Step 2: 76px from mat center (boundary) -> stays open; Step 3: 94px (> 76px) -> auto-closes stall
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({ type: 'move', x: mat.x, y: mat.y + 76, facing: 'down' })
    );
    vi.advanceTimersByTime(500);
    srv.roomManager.handleClientRawMessage(
      connV,
      JSON.stringify({ type: 'move', x: mat.x, y: mat.y + 94, facing: 'down' })
    );
    expect(inboxV.some((m) => m.type === 'room_stalls' && m.stalls.length === 0)).toBe(true);
    expect(inboxB.some((m) => m.type === 'room_stalls' && m.stalls.length === 0)).toBe(true);
  });

  it('enforces safe 2-step Lock -> Confirm face-to-face P2P trade rules and completes atomic swap', () => {
    const srv = bootServer();
    const userA: AuthUser = { ...TEST_USER, id: 'discord-trade-a', username: 'VonnA' };
    const userB: AuthUser = {
      ...TEST_USER,
      id: 'discord-trade-b',
      username: 'MochiB',
      avatarId: 'mochi',
    };
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const connA = srv.roomManager.addPlayer(userA, (m) => inboxA.push(m));
    const connB = srv.roomManager.addPlayer(userB, (m) => inboxB.push(m));

    // Rejects trading with NPC
    inboxA.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_request', targetId: 'npc-milo' })
    );
    expect(inboxA.some((m) => m.type === 'error')).toBe(true);

    // Rejects trading with self
    inboxA.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_request', targetId: connA })
    );
    expect(inboxA.some((m) => m.type === 'error' && m.message.includes('yourself'))).toBe(true);

    // Rejects trading with out-of-range player (> 220px)
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-market', spawnX: 350, spawnY: 350 })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-market', spawnX: 750, spawnY: 350 })
    );
    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_request', targetId: connB })
    );
    expect(inboxA.some((m) => m.type === 'error' && m.message.includes('closer'))).toBe(true);
    expect(inboxB.some((m) => m.type === 'trade_invite')).toBe(false);

    // Place both players within trade range (60px <= 220px)
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'switch_room', roomId: 'cozy-library', spawnX: 400, spawnY: 400 })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'cozy-library', spawnX: 460, spawnY: 400 })
    );
    // Equip star-sparkler on A so we also verify held item clears after trading it away
    expect(srv.profiles.useOrEquipPocketItem(userA.id, 'star-sparkler').ok).toBe(true);
    srv.roomManager.setUserHeldItem(userA.id, 'star-sparkler');

    // trade_request -> trade_invite -> trade_respond(accept: true) -> trade_state
    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_request', targetId: connB })
    );
    const inviteMsg = inboxB.find((m) => m.type === 'trade_invite');
    expect(inviteMsg).toBeDefined();
    let tradeId = '';
    if (inviteMsg?.type === 'trade_invite') {
      expect(inviteMsg.invite.fromId).toBe(connA);
      expect(inviteMsg.invite.fromName).toBe('VonnA');
      tradeId = inviteMsg.invite.tradeId;
    }

    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'trade_respond', tradeId, accept: true })
    );
    const initStateA = inboxA.find((m) => m.type === 'trade_state');
    const initStateB = inboxB.find((m) => m.type === 'trade_state');
    expect(initStateA).toBeDefined();
    expect(initStateB).toBeDefined();
    if (initStateA?.type === 'trade_state') {
      expect(initStateA.trade.id).toBe(tradeId);
      expect(initStateA.trade.a.locked).toBe(false);
      expect(initStateA.trade.b.locked).toBe(false);
    }

    // Populate offers on both sides
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({
        type: 'trade_update',
        tradeId,
        items: [{ itemId: 'star-sparkler', qty: 1 }],
        sunbeams: 10,
      })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({
        type: 'trade_update',
        tradeId,
        items: [{ itemId: 'warm-cocoa', qty: 1 }],
        sunbeams: 5,
      })
    );

    // Only A locks -> trade_confirm before both locked returns error
    srv.roomManager.handleClientRawMessage(connA, JSON.stringify({ type: 'trade_lock', tradeId }));
    inboxA.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_confirm', tradeId })
    );
    expect(inboxA.some((m) => m.type === 'error' && m.message.includes('lock first'))).toBe(true);

    // B locks too (both locked) and A confirms -> then B sends trade_update -> BOTH sides immediately unlock & unconfirm!
    srv.roomManager.handleClientRawMessage(connB, JSON.stringify({ type: 'trade_lock', tradeId }));
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_confirm', tradeId })
    );

    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({
        type: 'trade_update',
        tradeId,
        items: [{ itemId: 'warm-cocoa', qty: 1 }],
        sunbeams: 4,
      })
    );
    const resetStateA = inboxA.find((m) => m.type === 'trade_state');
    const resetStateB = inboxB.find((m) => m.type === 'trade_state');
    expect(resetStateA).toBeDefined();
    expect(resetStateB).toBeDefined();
    if (resetStateA?.type === 'trade_state') {
      expect(resetStateA.trade.a.locked).toBe(false);
      expect(resetStateA.trade.a.confirmed).toBe(false);
      expect(resetStateA.trade.b.locked).toBe(false);
      expect(resetStateA.trade.b.confirmed).toBe(false);
      expect(resetStateA.trade.b.sunbeams).toBe(4);
    }

    // Both lock + both confirm -> atomic swap succeeds, pushes economy_update + trade_closed('completed')
    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(connA, JSON.stringify({ type: 'trade_lock', tradeId }));
    srv.roomManager.handleClientRawMessage(connB, JSON.stringify({ type: 'trade_lock', tradeId }));
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_confirm', tradeId })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'trade_confirm', tradeId })
    );

    const econA = inboxA.find((m) => m.type === 'economy_update');
    const econB = inboxB.find((m) => m.type === 'economy_update');
    expect(econA).toBeDefined();
    expect(econB).toBeDefined();
    if (econA?.type === 'economy_update') {
      expect(econA.economy.sunbeams).toBe(STARTING_SUNBEAMS - 10 + 4); // 29
      expect(econA.economy.pocket.find((s) => s.itemId === 'warm-cocoa')?.qty).toBe(3);
      expect(econA.economy.pocket.find((s) => s.itemId === 'star-sparkler')).toBeUndefined();
      expect(econA.economy.equippedItemId).toBeNull();
    }
    if (econB?.type === 'economy_update') {
      expect(econB.economy.sunbeams).toBe(STARTING_SUNBEAMS - 4 + 10); // 41
      expect(econB.economy.pocket.find((s) => s.itemId === 'warm-cocoa')?.qty).toBe(1);
      expect(econB.economy.pocket.find((s) => s.itemId === 'star-sparkler')?.qty).toBe(2);
    }

    expect(
      inboxB.some((m) => m.type === 'player_held_item' && m.id === connA && m.heldItemId === null)
    ).toBe(true);
    expect(
      inboxA.some(
        (m) => m.type === 'trade_closed' && m.tradeId === tradeId && m.reason === 'completed'
      )
    ).toBe(true);
    expect(
      inboxB.some(
        (m) => m.type === 'trade_closed' && m.tradeId === tradeId && m.reason === 'completed'
      )
    ).toBe(true);
  });

  it('cancels an active P2P trade and notifies partner with trade_closed(disconnected) on disconnect', () => {
    const srv = bootServer();
    const userA: AuthUser = { ...TEST_USER, id: 'discord-dc-a', username: 'StayA' };
    const userB: AuthUser = {
      ...TEST_USER,
      id: 'discord-dc-b',
      username: 'DropB',
      avatarId: 'mochi',
    };
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const connA = srv.roomManager.addPlayer(userA, (m) => inboxA.push(m));
    const connB = srv.roomManager.addPlayer(userB, (m) => inboxB.push(m));
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'switch_room', roomId: 'cozy-library', spawnX: 400, spawnY: 400 })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'cozy-library', spawnX: 460, spawnY: 400 })
    );

    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'trade_request', targetId: connB })
    );
    const inviteMsg = inboxB.find((m) => m.type === 'trade_invite');
    expect(inviteMsg?.type).toBe('trade_invite');
    const tradeId = inviteMsg?.type === 'trade_invite' ? inviteMsg.invite.tradeId : '';

    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'trade_respond', tradeId, accept: true })
    );
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({
        type: 'trade_update',
        tradeId,
        items: [{ itemId: 'warm-cocoa', qty: 1 }],
        sunbeams: 10,
      })
    );

    inboxA.length = 0;
    srv.roomManager.removePlayer(connB);

    expect(
      inboxA.some(
        (m) => m.type === 'trade_closed' && m.tradeId === tradeId && m.reason === 'disconnected'
      )
    ).toBe(true);
    expect(srv.profiles.getEconomy(userA.id).sunbeams).toBe(STARTING_SUNBEAMS);
    expect(srv.profiles.getEconomy(userB.id).sunbeams).toBe(STARTING_SUNBEAMS);
  });
});

describe('Codex species & habitat rolls', () => {
  it('rollSpeciesForHabitat returns habitat-valid fish and forage species across Harbor Boardwalk, Sunbeam Plaza, and Whispering Meadow', () => {
    const rolls = [0, 0.15, 0.45, 0.72, 0.9, 0.99];

    const checks: Array<{
      roomId: 'harbor-boardwalk' | 'sunbeam-plaza' | 'whispering-meadow';
      category: 'fish' | 'forage';
      expectHabitatMatch: boolean;
    }> = [
      { roomId: 'harbor-boardwalk', category: 'fish', expectHabitatMatch: true },
      { roomId: 'sunbeam-plaza', category: 'fish', expectHabitatMatch: true },
      { roomId: 'sunbeam-plaza', category: 'forage', expectHabitatMatch: true },
      { roomId: 'whispering-meadow', category: 'fish', expectHabitatMatch: true },
      { roomId: 'whispering-meadow', category: 'forage', expectHabitatMatch: true },
    ];

    for (const { roomId, category, expectHabitatMatch } of checks) {
      for (const hasLuckBoost of [false, true]) {
        for (const r of rolls) {
          const rolled = rollSpeciesForHabitat(roomId, category, hasLuckBoost, () => r);
          expect(rolled.category).toBe(category);
          if (expectHabitatMatch) {
            expect(rolled.habitats).toContain(roomId);
          }
        }
      }
    }

    // Deterministically verify luck boost shifts rare/mythic odds upward in Harbor Boardwalk
    let baseRareOrMythic = 0;
    let boostedRareOrMythic = 0;
    for (let i = 0; i < 100; i++) {
      const r = (i + 0.5) / 100;
      const base = rollSpeciesForHabitat('harbor-boardwalk', 'fish', false, () => r);
      const boosted = rollSpeciesForHabitat('harbor-boardwalk', 'fish', true, () => r);
      if (base.rarity === 'rare' || base.rarity === 'mythic') baseRareOrMythic++;
      if (boosted.rarity === 'rare' || boosted.rarity === 'mythic') boostedRareOrMythic++;
    }
    expect(boostedRareOrMythic).toBeGreaterThan(baseRareOrMythic);
  });

  it('scales fish sizes, fishing rod progression, and tug-of-war struggle parameters with gear & size', () => {
    // Rod progression resolves highest owned tier
    expect(getBestOwnedRod([]).id).toBe('bamboo-rod');
    expect(getBestOwnedRod(['warm-cocoa', 'cedar-rod']).id).toBe('cedar-rod');
    expect(getBestOwnedRod(['cedar-rod', 'sunbeam-rod', 'starlight-rod']).id).toBe('sunbeam-rod');
    expect(FISHING_RODS).toHaveLength(4);

    // Size tiers span small -> normal -> big -> trophy within species bounds
    const oarfish = getSpeciesDef('starlight-oarfish');
    const sardine = getSpeciesDef('harbor-sardine');
    const smallSize = rollFishSize(sardine, false, 0, () => 0.05);
    const trophySize = rollFishSize(oarfish, true, 0.22, () => 0.96);
    expect(smallSize.sizeTier).toBe('small');
    expect(smallSize.sizeCm).toBeGreaterThanOrEqual(14);
    expect(smallSize.sizeCm).toBeLessThanOrEqual(32);
    expect(trophySize.sizeTier).toBe('trophy');
    expect(trophySize.sizeCm).toBeGreaterThanOrEqual(140);
    expect(trophySize.sizeCm).toBeLessThanOrEqual(290);
    expect(trophySize.rewardMult).toBeGreaterThan(smallSize.rewardMult);

    // Better fishing rod makes struggle easier (wider catcher, faster fill, slower drain)
    const bamboo = getFishingRodDef('bamboo-rod');
    const sunbeam = getFishingRodDef('sunbeam-rod');
    const bambooStruggle = buildFishingStruggleParams('a1', oarfish, trophySize, bamboo, false);
    const sunbeamStruggle = buildFishingStruggleParams('a2', oarfish, trophySize, sunbeam, false);
    expect(sunbeamStruggle.catcherWidth).toBeGreaterThan(bambooStruggle.catcherWidth);
    expect(sunbeamStruggle.fillRate).toBeGreaterThan(bambooStruggle.fillRate);
    expect(sunbeamStruggle.drainRate).toBeLessThan(bambooStruggle.drainRate);

    // Trophy mythic moves faster & drains faster than a small common fish on the same rod
    const calmStruggle = buildFishingStruggleParams('a3', sardine, smallSize, bamboo, false);
    expect(bambooStruggle.fishSpeed).toBeGreaterThan(calmStruggle.fishSpeed);
    expect(bambooStruggle.fishPauseMs).toBeLessThan(calmStruggle.fishPauseMs);
    expect(bambooStruggle.drainRate).toBeGreaterThan(calmStruggle.drainRate);
  });
});

describe('ProfileStore Codex & Museum persistence', () => {
  it('records discoveries, enforces soft-capped Sunbeams, manages first-donor Museum rules & 3rd-donation charm, and persists across SQLite reopen', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-codex-db-'));
    const dbFile = path.join(tmpDir, 'codex.sqlite');
    const donorA = 'discord-codex-donor-a';
    const donorB = 'discord-codex-donor-b';
    const t1 = new Date('2026-12-10T12:00:00Z');
    const t2 = new Date('2026-12-10T12:05:00Z');
    const t3 = new Date('2026-12-10T12:10:00Z');
    const t4 = new Date('2026-12-10T12:15:00Z');
    const t5 = new Date('2026-12-10T12:20:00Z');

    let storeA: ProfileStore | null = null;
    let storeB: ProfileStore | null = null;
    try {
      storeA = new ProfileStore(dbFile);

      // 1. First discovery adds specimen to Pocket, inserts user_codex with bestSizeCm, awards Sunbeams
      const firstCatch = storeA.recordDiscovery(donorA, 'harbor-sardine', 8, t1, 20);
      expect(firstCatch.isNewDiscovery).toBe(true);
      expect(firstCatch.isNewRecord).toBe(true);
      expect(firstCatch.granted).toBe(8);
      expect(firstCatch.economy.sunbeams).toBe(STARTING_SUNBEAMS + 8);
      expect(firstCatch.economy.dailyEarned).toBe(8);
      expect(firstCatch.economy.pocket.find((s) => s.itemId === 'harbor-sardine')?.qty).toBe(1);
      expect(firstCatch.codex.discovered).toEqual([
        { speciesId: 'harbor-sardine', caughtCount: 1, firstCaughtAt: t1.getTime(), bestSizeCm: 20 },
      ]);

      // Repeat discovery with larger size updates bestSizeCm & sets isNewRecord without changing firstCaughtAt
      const secondCatch = storeA.recordDiscovery(donorA, 'harbor-sardine', 8, t2, 29);
      expect(secondCatch.isNewDiscovery).toBe(false);
      expect(secondCatch.isNewRecord).toBe(true);
      expect(secondCatch.granted).toBe(8);
      expect(secondCatch.economy.pocket.find((s) => s.itemId === 'harbor-sardine')?.qty).toBe(2);
      expect(secondCatch.codex.discovered).toEqual([
        { speciesId: 'harbor-sardine', caughtCount: 2, firstCaughtAt: t1.getTime(), bestSizeCm: 29 },
      ]);

      // Reject donating a specimen the player does not own
      expect(storeA.donateToMuseum(donorA, 'Vonn', 'moonlight-squid', t2)).toEqual({
        ok: false,
        error: 'Catch one first to donate.',
      });

      // 2. Donate 1st unique specimen -> deducts 1 from Pocket, records first donor, awards MUSEUM_DONATION_REWARD
      const sunbeamsBeforeDonate1 = secondCatch.economy.sunbeams;
      const donate1 = storeA.donateToMuseum(donorA, 'Vonn', 'harbor-sardine', t2);
      expect(donate1.ok).toBe(true);
      if (donate1.ok) {
        expect(donate1.isFirstDonor).toBe(true);
        expect(donate1.granted).toBe(MUSEUM_DONATION_REWARD);
        expect(donate1.unlockedCharm).toBe(false);
        expect(donate1.economy.sunbeams).toBe(sunbeamsBeforeDonate1 + MUSEUM_DONATION_REWARD);
        expect(donate1.economy.pocket.find((s) => s.itemId === 'harbor-sardine')?.qty).toBe(1);
        expect(donate1.economy.pocket.find((s) => s.itemId === 'sunbeam-charm')).toBeUndefined();
        expect(donate1.codex.museum).toEqual([
          {
            speciesId: 'harbor-sardine',
            donorName: 'Vonn',
            donatedAt: t2.getTime(),
          },
        ]);
      }

      // Duplicate donation by another player is rejected and leaves their Pocket & Sunbeams untouched
      const bCatch = storeA.recordDiscovery(donorB, 'harbor-sardine', 8, t2);
      const bBefore = storeA.getEconomy(donorB, t2);
      expect(bCatch.economy.pocket.find((s) => s.itemId === 'harbor-sardine')?.qty).toBe(1);
      const dupDonate = storeA.donateToMuseum(donorB, 'MochiPal', 'harbor-sardine', t2);
      expect(dupDonate).toEqual({
        ok: false,
        error: 'Already on display in the Museum!',
      });
      expect(storeA.getEconomy(donorB, t2)).toEqual(bBefore);

      // 2nd & 3rd unique donations by donorA unlock soulbound sunbeam-charm on the 3rd
      storeA.recordDiscovery(donorA, 'dewy-blossom', 8, t3);
      const donate2 = storeA.donateToMuseum(donorA, 'Vonn', 'dewy-blossom', t3);
      expect(donate2.ok).toBe(true);
      if (donate2.ok) {
        expect(donate2.unlockedCharm).toBe(false);
        expect(donate2.economy.pocket.find((s) => s.itemId === 'dewy-blossom')).toBeUndefined();
        expect(donate2.economy.pocket.find((s) => s.itemId === 'sunbeam-charm')).toBeUndefined();
      }

      storeA.recordDiscovery(donorA, 'meadow-firefly', 12, t4);
      const donate3 = storeA.donateToMuseum(donorA, 'Vonn', 'meadow-firefly', t4);
      expect(donate3.ok).toBe(true);
      if (donate3.ok) {
        expect(donate3.unlockedCharm).toBe(true);
        expect(donate3.economy.pocket.find((s) => s.itemId === 'meadow-firefly')).toBeUndefined();
        expect(donate3.economy.pocket.find((s) => s.itemId === 'sunbeam-charm')?.qty).toBe(1);
        expect(isItemTradable('sunbeam-charm')).toBe(false);
      }

      // Soft-cap tapering applies to recordDiscovery once dailyEarned >= COMBAT_TUNING.economy.dailySoftCap
      storeA.awardSunbeams(donorA, COMBAT_TUNING.economy.dailySoftCap, { now: t5 });
      const beforeTapered = storeA.getEconomy(donorA, t5);
      expect(beforeTapered.dailyEarned).toBeGreaterThanOrEqual(COMBAT_TUNING.economy.dailySoftCap);
      const expectedTapered = calculateSoftDailyReward(20, beforeTapered.dailyEarned);
      const taperedCatch = storeA.recordDiscovery(donorA, 'golden-beetle', 20, t5);
      expect(taperedCatch.granted).toBe(expectedTapered.granted);
      expect(taperedCatch.granted).toBeLessThan(20);
      expect(taperedCatch.economy.sunbeams).toBe(beforeTapered.sunbeams + expectedTapered.granted);

      const expectedOverviewA = storeA.getCodexOverview(donorA);
      const expectedEconomyA = storeA.getEconomy(donorA, t5);
      storeA.close();
      storeA = null;

      // Reopen SQLite database and verify user_codex, museum_donations, and pocket persist intact
      storeB = new ProfileStore(dbFile);
      const reopenedOverviewA = storeB.getCodexOverview(donorA);
      expect(reopenedOverviewA).toEqual(expectedOverviewA);
      expect(reopenedOverviewA.discovered.map((d) => [d.speciesId, d.caughtCount])).toEqual([
        ['harbor-sardine', 2],
        ['dewy-blossom', 1],
        ['meadow-firefly', 1],
        ['golden-beetle', 1],
      ]);
      expect(reopenedOverviewA.museum.map((m) => [m.speciesId, m.donorName])).toEqual([
        ['harbor-sardine', 'Vonn'],
        ['dewy-blossom', 'Vonn'],
        ['meadow-firefly', 'Vonn'],
      ]);
      expect(storeB.getEconomy(donorA, t5)).toEqual(expectedEconomyA);
      expect(
        storeB.getEconomy(donorA, t5).pocket.find((s) => s.itemId === 'sunbeam-charm')?.qty
      ).toBe(1);

      // Museum uniqueness constraint remains enforced after reopen
      expect(storeB.donateToMuseum(donorB, 'MochiPal', 'harbor-sardine', t5)).toEqual({
        ok: false,
        error: 'Already on display in the Museum!',
      });
      storeB.close();
      storeB = null;
    } finally {
      storeA?.close();
      storeB?.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('HTTP /api/codex & WS fishing_state integration', () => {
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  const cookieFor = (user: AuthUser) =>
    `${SESSION_COOKIE_NAME}=${signSession(user, TEST_SECRET)}`;

  function bootServer(): PlazaServerInstance {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-codex-srv-'));
    const dbFile = path.join(tmpDir, 'codex-srv.sqlite');
    const config: AppConfig = {
      port: 0,
      clientOrigin: 'http://localhost:5173',
      sessionSecret: TEST_SECRET,
      databasePath: dbFile,
      discordClientId: 'demo-client-id',
      discordClientSecret: 'demo-client-secret',
      discordRedirectUri: 'http://localhost:3001/api/auth/discord/callback',
      isDiscordConfigured: false,
      isProduction: false,
    };
    server = createPlazaServer(config, {
      enableNpcLoop: false,
      staticDir: '/nonexistent',
      databasePath: dbFile,
    });
    return server;
  }

  afterEach(async () => {
    if (server) {
      await server.close();
      server = null;
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it('requires auth for GET /api/codex and returns empty overview when signed in', async () => {
    const srv = bootServer();

    const unauthRes = await srv.app.request('/api/codex');
    expect(unauthRes.status).toBe(401);

    const authRes = await srv.app.request('/api/codex', {
      headers: { Cookie: cookieFor(TEST_USER) },
    });
    expect(authRes.status).toBe(200);
    const body = (await authRes.json()) as { codex: CodexOverviewState };
    expect(body.codex).toEqual({ discovered: [], museum: [] });
  });

  it('validates fishing spots, detects proximity luck boost in Harbor Boardwalk, and enforces single-use attempt redemption', async () => {
    vi.useFakeTimers();
    const srv = bootServer();
    const fisherA: AuthUser = { ...TEST_USER, id: 'discord-fisher-a', username: 'AnglerA' };
    const fisherB: AuthUser = {
      ...TEST_USER,
      id: 'discord-fisher-b',
      username: 'AnglerB',
      avatarId: 'breeze',
    };
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const connA = srv.roomManager.addPlayer(fisherA, (m) => inboxA.push(m));
    const pier = mapProp('harbor-boardwalk', 'harbor-pier-fish-west');
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'switch_room', roomId: 'harbor-boardwalk', spawnX: pier.x, spawnY: pier.y - 30 })
    );
    const cookieA = cookieFor(fisherA);

    // Invalid prop returns 400
    const badPropRes = await srv.app.request('/api/codex/fish/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ spotId: 'sakura-forage' }),
    });
    expect(badPropRes.status).toBe(400);

    const missingPropRes = await srv.app.request('/api/codex/fish/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ spotId: 'not-a-spot' }),
    });
    expect(missingPropRes.status).toBe(400);

    // Alone in Harbor Boardwalk -> hasLuckBoost: false, starter bamboo-rod tug-of-war params
    const soloStartRes = await srv.app.request('/api/codex/fish/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ spotId: 'harbor-pier-fish-west' }),
    });
    expect(soloStartRes.status).toBe(200);
    const soloStart = (await soloStartRes.json()) as FishingStruggleParams;
    expect(soloStart.attemptId).toBeTruthy();
    expect(soloStart.hasLuckBoost).toBe(false);
    expect(soloStart.rodId).toBe('bamboo-rod');
    expect(soloStart.rodName).toBe('Bamboo Rod');
    expect(soloStart.catcherWidth).toBeGreaterThanOrEqual(0.2);
    expect(soloStart.fishSpeed).toBeGreaterThan(0);
    expect(soloStart.fillRate).toBeGreaterThan(0);
    expect(soloStart.drainRate).toBeGreaterThan(0);

    // Second human joins Harbor Boardwalk within 120px (65px away) -> hasLuckBoost: true
    const connB = srv.roomManager.addPlayer(fisherB, (m) => inboxB.push(m));
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'harbor-boardwalk', spawnX: pier.x + 65, spawnY: pier.y - 30 })
    );

    // Casting again right away is too fast
    const tooFastRes = await srv.app.request('/api/codex/fish/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ spotId: 'harbor-pier-fish-west' }),
    });
    expect(tooFastRes.status).toBe(429);
    vi.advanceTimersByTime(4_000);

    const buddyStartRes = await srv.app.request('/api/codex/fish/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ spotId: 'harbor-pier-fish-west' }),
    });
    expect(buddyStartRes.status).toBe(200);
    const buddyStart = (await buddyStartRes.json()) as FishingStruggleParams;
    expect(buddyStart.attemptId).toBeTruthy();
    expect(buddyStart.hasLuckBoost).toBe(true);
    expect(buddyStart.rodId).toBe('bamboo-rod');

    // Completing before the fastest honest catch time fails
    const earlyRes = await srv.app.request('/api/codex/fish/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ attemptId: buddyStart.attemptId }),
    });
    expect(earlyRes.status).toBe(400);
    vi.advanceTimersByTime(4_000);
    const retryStartRes = await srv.app.request('/api/codex/fish/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ spotId: 'harbor-pier-fish-west' }),
    });
    const retryStart = (await retryStartRes.json()) as FishingStruggleParams;
    expect('sizeTier' in retryStart).toBe(false);
    // Fake timers floor fractional ms; round up so the wait never ends early
    vi.advanceTimersByTime(Math.ceil(getMinCatchMs(retryStart.fillRate)));

    // Complete fishing attempt once -> unlocks codex with sizeCm, adds to Pocket, awards Sunbeams
    const completeRes = await srv.app.request('/api/codex/fish/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ attemptId: retryStart.attemptId, perfect: true }),
    });
    expect(completeRes.status).toBe(200);
    const completeBody = (await completeRes.json()) as {
      ok: boolean;
      species: SpeciesDef;
      sizeCm: number;
      sizeTier: FishSizeTier;
      rodName: string;
      isNewDiscovery: boolean;
      isNewRecord: boolean;
      granted: number;
      economy: PlayerEconomyState;
      codex: CodexOverviewState;
    };
    expect(completeBody.ok).toBe(true);
    expect(completeBody.isNewDiscovery).toBe(true);
    expect(completeBody.isNewRecord).toBe(true);
    expect(completeBody.rodName).toBe('Bamboo Rod');
    expect(completeBody.sizeCm).toBeGreaterThan(0);
    expect(completeBody.species.category).toBe('fish');
    expect(completeBody.species.habitats).toContain('harbor-boardwalk');
    expect(completeBody.granted).toBeGreaterThanOrEqual(
      Math.round(completeBody.species.rewardSunbeams * 0.95)
    );
    expect(completeBody.economy.sunbeams).toBe(STARTING_SUNBEAMS + completeBody.granted);
    expect(
      completeBody.economy.pocket.find((s) => s.itemId === completeBody.species.id)?.qty
    ).toBe(1);
    expect(completeBody.codex.discovered).toHaveLength(1);
    expect(completeBody.codex.discovered[0].speciesId).toBe(completeBody.species.id);
    expect(completeBody.codex.discovered[0].bestSizeCm).toBe(completeBody.sizeCm);

    // Replaying the same attemptId fails with 400 and does not grant duplicate rewards
    const replayRes = await srv.app.request('/api/codex/fish/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ attemptId: retryStart.attemptId, perfect: true }),
    });
    expect(replayRes.status).toBe(400);
    expect(srv.profiles.getEconomy(fisherA.id).sunbeams).toBe(completeBody.economy.sunbeams);

    // Purchasing a uniqueOwned Cedar Rod upgrades active fishing gear and blocks duplicate purchase
    srv.profiles.awardSunbeams(fisherA.id, 60);
    const buyRodRes = await srv.app.request('/api/economy/shop/buy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ itemId: 'cedar-rod' }),
    });
    expect(buyRodRes.status).toBe(200);
    const dupRodRes = await srv.app.request('/api/economy/shop/buy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ itemId: 'cedar-rod' }),
    });
    expect(dupRodRes.status).toBe(400);
    expect(((await dupRodRes.json()) as { error: string }).error).toBe('Already owned.');

    vi.advanceTimersByTime(4_000);
    const cedarStartRes = await srv.app.request('/api/codex/fish/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ spotId: 'harbor-pier-fish-west' }),
    });
    expect(cedarStartRes.status).toBe(200);
    const cedarStart = (await cedarStartRes.json()) as FishingStruggleParams;
    expect(cedarStart.rodId).toBe('cedar-rod');
    expect(cedarStart.rodName).toBe('Cedar Rod');
  });

  it('enforces per-player forage cooldown while letting another player forage the same sakura-forage node immediately', async () => {
    const srv = bootServer();
    const foragerA: AuthUser = { ...TEST_USER, id: 'discord-forage-a', username: 'ForagerA' };
    const foragerB: AuthUser = {
      ...TEST_USER,
      id: 'discord-forage-b',
      username: 'ForagerB',
      avatarId: 'sprout',
    };
    const plaza = srv.roomManager.getRoom('sunbeam-plaza');
    const forageReq = (u: AuthUser) =>
      srv.app.request('/api/codex/forage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookieFor(u) },
        body: JSON.stringify({ propId: 'sakura-forage' }),
      });
    // Offline or far from the node -> 400
    expect((await forageReq(foragerA)).status).toBe(400);
    const connA = srv.roomManager.addPlayer(foragerA, () => {});
    const connB = srv.roomManager.addPlayer(foragerB, () => {});
    const petals = mapProp('sunbeam-plaza', 'sakura-forage');
    Object.assign(plaza.getClient(connA)!.player, farFrom('sunbeam-plaza', petals));
    expect((await forageReq(foragerA)).status).toBe(400);
    Object.assign(plaza.getClient(connA)!.player, { x: petals.x, y: petals.y + 78 });
    Object.assign(plaza.getClient(connB)!.player, { x: petals.x + 42, y: petals.y + 78 });

    // Player A forages sakura-forage -> 200
    const resA1 = await srv.app.request('/api/codex/forage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieFor(foragerA) },
      body: JSON.stringify({ propId: 'sakura-forage' }),
    });
    expect(resA1.status).toBe(200);
    const bodyA1 = (await resA1.json()) as {
      ok: boolean;
      species: SpeciesDef;
      isNewDiscovery: boolean;
      economy: PlayerEconomyState;
      codex: CodexOverviewState;
    };
    expect(bodyA1.ok).toBe(true);
    expect(bodyA1.isNewDiscovery).toBe(true);
    expect(bodyA1.species.category).toBe('forage');
    expect(bodyA1.species.habitats).toContain('sunbeam-plaza');
    expect(bodyA1.economy.pocket.find((s) => s.itemId === bodyA1.species.id)?.qty).toBe(1);

    // Immediate repeat by Player A -> 429 cooldown
    const resA2 = await srv.app.request('/api/codex/forage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieFor(foragerA) },
      body: JSON.stringify({ propId: 'sakura-forage' }),
    });
    expect(resA2.status).toBe(429);
    const cooldownBody = (await resA2.json()) as { error: string; retryAfterMs: number };
    expect(cooldownBody.retryAfterMs).toBeGreaterThan(0);

    // Player B immediately forages the EXACT same sakura-forage node -> 200 (shared positive-sum node!)
    const resB1 = await srv.app.request('/api/codex/forage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieFor(foragerB) },
      body: JSON.stringify({ propId: 'sakura-forage' }),
    });
    expect(resB1.status).toBe(200);
    const bodyB1 = (await resB1.json()) as {
      ok: boolean;
      species: SpeciesDef;
      isNewDiscovery: boolean;
    };
    expect(bodyB1.ok).toBe(true);
    expect(bodyB1.isNewDiscovery).toBe(true);
    expect(bodyB1.species.category).toBe('forage');
    expect(bodyB1.species.habitats).toContain('sunbeam-plaza');
  });

  it('handles POST /api/codex/museum/donate first-donor registration and rejects duplicate donation', async () => {
    const srv = bootServer();
    const donorA: AuthUser = { ...TEST_USER, id: 'discord-museum-a', username: 'CuratorA' };
    const donorB: AuthUser = {
      ...TEST_USER,
      id: 'discord-museum-b',
      username: 'CuratorB',
      avatarId: 'mochi',
    };
    const inboxB: ServerMessage[] = [];
    const connA = srv.roomManager.addPlayer(donorA, () => {});
    srv.roomManager.addPlayer(donorB, (m) => inboxB.push(m));

    const specimen: SpeciesId = 'sakura-goldfish';
    srv.profiles.recordDiscovery(donorA.id, specimen, 0);
    srv.profiles.recordDiscovery(donorB.id, specimen, 0);

    // Player A donates first -> 200, deducts specimen, records first donor, awards reward, triggers party emote
    inboxB.length = 0;
    const donateA = await srv.app.request('/api/codex/museum/donate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieFor(donorA) },
      body: JSON.stringify({ speciesId: specimen }),
    });
    expect(donateA.status).toBe(200);
    const donateABody = (await donateA.json()) as {
      ok: boolean;
      isFirstDonor: boolean;
      granted: number;
      economy: PlayerEconomyState;
      codex: CodexOverviewState;
    };
    expect(donateABody.ok).toBe(true);
    expect(donateABody.isFirstDonor).toBe(true);
    expect(donateABody.granted).toBe(MUSEUM_DONATION_REWARD);
    expect(donateABody.economy.pocket.find((s) => s.itemId === specimen)).toBeUndefined();
    expect(donateABody.codex.museum).toEqual([
      expect.objectContaining({
        speciesId: specimen,
        donorName: 'CuratorA',
      }),
    ]);
    expect(
      inboxB.some((m) => m.type === 'emote' && m.id === connA && m.emote === 'party')
    ).toBe(true);

    // Player B attempts duplicate donation of same species -> 400 and keeps their specimen
    const donateB = await srv.app.request('/api/codex/museum/donate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieFor(donorB) },
      body: JSON.stringify({ speciesId: specimen }),
    });
    expect(donateB.status).toBe(400);
    expect(
      srv.profiles.getEconomy(donorB.id).pocket.find((s) => s.itemId === specimen)?.qty
    ).toBe(1);
  });

  it('broadcasts WS fishing_state as player_fishing to room peers and auto-clears to null on move', () => {
    const srv = bootServer();
    const fisherA: AuthUser = { ...TEST_USER, id: 'discord-ws-fish-a', username: 'PierA' };
    const peerB: AuthUser = {
      ...TEST_USER,
      id: 'discord-ws-fish-b',
      username: 'PierB',
      avatarId: 'breeze',
    };
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const connA = srv.roomManager.addPlayer(fisherA, (m) => inboxA.push(m));
    const connB = srv.roomManager.addPlayer(peerB, (m) => inboxB.push(m));
    const pier = mapProp('harbor-boardwalk', 'harbor-pier-fish-west');
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'switch_room', roomId: 'harbor-boardwalk', spawnX: pier.x, spawnY: pier.y - 30 })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'harbor-boardwalk', spawnX: pier.x + 65, spawnY: pier.y - 30 })
    );

    // Cast line -> broadcasts player_fishing with bobber coordinates to room peers
    inboxA.length = 0;
    inboxB.length = 0;
    const fishingPayload = {
      spotId: 'harbor-pier-fish-west',
      bobberX: 245,
      bobberY: 705,
      biting: true,
      rodId: 'cedar-rod' as const,
    };
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'fishing_state', fishing: fishingPayload })
    );
    expect(inboxB).toContainEqual({
      type: 'player_fishing',
      id: connA,
      fishing: fishingPayload,
    });
    expect(srv.roomManager.getRoom('harbor-boardwalk').getClient(connA)?.player.fishing).toEqual(
      fishingPayload
    );

    // Moving away automatically clears fishing state and broadcasts player_fishing: null
    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'move', x: pier.x + 20, y: pier.y - 30, facing: 'right' })
    );
    expect(inboxB).toContainEqual({
      type: 'player_fishing',
      id: connA,
      fishing: null,
    });
    expect(srv.roomManager.getRoom('harbor-boardwalk').getClient(connA)?.player.fishing).toBeNull();
  });
});

describe('P2.4 Co-op Café Buff Brewing & Pentatonic Jam Circles', () => {
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  function bootServer(): PlazaServerInstance {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-p24-srv-'));
    const dbFile = path.join(tmpDir, 'p24-srv.sqlite');
    const config: AppConfig = {
      port: 0,
      clientOrigin: 'http://localhost:5173',
      sessionSecret: TEST_SECRET,
      databasePath: dbFile,
      discordClientId: 'demo-client-id',
      discordClientSecret: 'demo-client-secret',
      discordRedirectUri: 'http://localhost:3001/api/auth/discord/callback',
      isDiscordConfigured: false,
      isProduction: false,
    };
    server = createPlazaServer(config, {
      enableNpcLoop: false,
      staticDir: '/nonexistent',
      databasePath: dbFile,
    });
    return server;
  }

  afterEach(async () => {
    vi.useRealTimers();
    if (server) {
      await server.close();
      server = null;
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it('marks crafted café buff treats as tradable and maps them to valid BREW_RECIPES', () => {
    const treatIds = ['sunbeam-latte', 'matcha-macaron', 'starlight-espresso'] as const;
    expect(BREW_RECIPES.map((r) => r.id)).toEqual(treatIds);

    for (const id of treatIds) {
      expect(isItemTradable(id)).toBe(true);
      const recipe = getBrewRecipeDef(id);
      expect(recipe.id).toBe(id);
      expect(recipe.itemId).toBe(id);

      const itemDef = getPocketItemDef(recipe.itemId);
      expect(itemDef.id).toBe(id);
      expect(itemDef.tradable).toBe(true);
      expect(itemDef.heldVisual).toBeTruthy();
    }
  });

  it('runs co-op Café Buff Brewing end-to-end with helper stir, cooldown, late-join sync, and completion rewards', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));

    try {
      const srv = bootServer();
      const hostUser: AuthUser = { ...TEST_USER, id: 'discord-brew-host', username: 'BaristaA' };
      const helperUser: AuthUser = {
        ...TEST_USER,
        id: 'discord-brew-helper',
        username: 'HelperB',
        avatarId: 'mochi',
      };
      const lateJoiner: AuthUser = {
        ...TEST_USER,
        id: 'discord-brew-late',
        username: 'LateJoinC',
        avatarId: 'sprout',
      };

      const inboxA: ServerMessage[] = [];
      const inboxB: ServerMessage[] = [];
      const inboxC: ServerMessage[] = [];

      const connA = srv.roomManager.addPlayer(hostUser, (m) => inboxA.push(m));
      const connB = srv.roomManager.addPlayer(helperUser, (m) => inboxB.push(m));
      // Both stand at the Café Brew Bar
      const bar = mapProp('sunbeam-plaza', 'cafe-brew-station');
      Object.assign(srv.room.getClient(connA)!.player, { x: bar.x, y: bar.y + 92 });
      Object.assign(srv.room.getClient(connB)!.player, { x: bar.x + 42, y: bar.y + 92 });

      // Invalid prop for brew_start is ignored cleanly
      inboxA.length = 0;
      inboxB.length = 0;
      srv.roomManager.handleClientRawMessage(
        connA,
        JSON.stringify({
          type: 'brew_start',
          propId: 'campfire-jam-circle',
          recipeId: 'sunbeam-latte',
        })
      );
      expect(inboxA.filter((m) => m.type === 'room_brews')).toHaveLength(0);
      expect(inboxB.filter((m) => m.type === 'room_brews')).toHaveLength(0);
      expect(srv.room.getActiveBrews()).toHaveLength(0);

      // Host starts sunbeam-latte on cafe-brew-station
      const startTime = Date.now();
      srv.roomManager.handleClientRawMessage(
        connA,
        JSON.stringify({
          type: 'brew_start',
          propId: 'cafe-brew-station',
          recipeId: 'sunbeam-latte',
        })
      );

      const peerStartBrewMsg = inboxB.find((m) => m.type === 'room_brews');
      expect(peerStartBrewMsg).toBeDefined();
      if (!peerStartBrewMsg || peerStartBrewMsg.type !== 'room_brews') {
        throw new Error('Expected room_brews message for peer');
      }
      expect(peerStartBrewMsg.brews).toHaveLength(1);
      expect(peerStartBrewMsg.brews[0]).toMatchObject({
        propId: 'cafe-brew-station',
        recipeId: 'sunbeam-latte',
        hostConnectionId: connA,
        hostName: 'BaristaA',
        helperIds: [],
        helperNames: [],
        startedAt: startTime,
        readyAt: startTime + BREW_DURATION_MS,
        durationMs: BREW_DURATION_MS,
        stirCount: 0,
      });

      // Newly joining player receives welcome.brews containing the active brew
      srv.roomManager.addPlayer(lateJoiner, (m) => inboxC.push(m));
      const welcomeC = inboxC.find((m) => m.type === 'welcome');
      expect(welcomeC).toBeDefined();
      if (!welcomeC || welcomeC.type !== 'welcome') {
        throw new Error('Expected welcome message for late joiner');
      }
      expect(welcomeC.brews).toHaveLength(1);
      expect(welcomeC.brews[0]).toMatchObject({
        propId: 'cafe-brew-station',
        recipeId: 'sunbeam-latte',
        hostConnectionId: connA,
      });

      // Helper stirs -> registers helper, accelerates readyAt, broadcasts sparkle emote + updated room_brews
      inboxA.length = 0;
      inboxB.length = 0;
      const expectedReadyAfterStir = startTime + BREW_DURATION_MS - BREW_HELPER_STIR_REDUCTION_MS;
      srv.roomManager.handleClientRawMessage(
        connB,
        JSON.stringify({ type: 'brew_stir', propId: 'cafe-brew-station' })
      );

      expect(
        inboxA.some((m) => m.type === 'emote' && m.id === connB && m.emote === 'sparkle')
      ).toBe(true);
      const stirredMsg = inboxA.find((m) => m.type === 'room_brews');
      expect(stirredMsg).toBeDefined();
      if (!stirredMsg || stirredMsg.type !== 'room_brews') {
        throw new Error('Expected updated room_brews after helper stir');
      }
      expect(stirredMsg.brews).toHaveLength(1);
      expect(stirredMsg.brews[0]).toMatchObject({
        propId: 'cafe-brew-station',
        helperIds: [connB],
        helperNames: ['HelperB'],
        readyAt: expectedReadyAfterStir,
        stirCount: 1,
      });

      // Immediate duplicate brew_stir from helper inside BREW_STIR_COOLDOWN_MS is ignored
      inboxA.length = 0;
      inboxB.length = 0;
      vi.advanceTimersByTime(Math.floor(BREW_STIR_COOLDOWN_MS / 2));
      srv.roomManager.handleClientRawMessage(
        connB,
        JSON.stringify({ type: 'brew_stir', propId: 'cafe-brew-station' })
      );
      expect(inboxA.filter((m) => m.type === 'room_brews')).toHaveLength(0);
      expect(inboxA.filter((m) => m.type === 'emote')).toHaveLength(0);
      expect(srv.room.getActiveBrews()[0]?.readyAt).toBe(expectedReadyAfterStir);
      expect(srv.room.getActiveBrews()[0]?.stirCount).toBe(1);

      // Advance time to complete the brew -> broadcasts brew_completed, empty room_brews, rewards & held item
      inboxA.length = 0;
      inboxB.length = 0;
      vi.advanceTimersByTime(BREW_DURATION_MS);

      expect(srv.room.getActiveBrews()).toHaveLength(0);
      expect(inboxA).toContainEqual({ type: 'room_brews', brews: [] });
      expect(inboxB).toContainEqual({ type: 'room_brews', brews: [] });

      const completedA = inboxA.find((m) => m.type === 'brew_completed');
      expect(completedA).toBeDefined();
      if (!completedA || completedA.type !== 'brew_completed') {
        throw new Error('Expected brew_completed event');
      }
      expect(completedA.event).toMatchObject({
        propId: 'cafe-brew-station',
        recipeId: 'sunbeam-latte',
        hostName: 'BaristaA',
        helperNames: ['HelperB'],
      });

      // Host rewards: sunbeam-latte in Pocket, host bonus Sunbeams, held item broadcast
      const hostEconUpdate = inboxA.find((m) => m.type === 'economy_update');
      expect(hostEconUpdate).toBeDefined();
      if (!hostEconUpdate || hostEconUpdate.type !== 'economy_update') {
        throw new Error('Expected economy_update for brew host');
      }
      expect(hostEconUpdate.economy.sunbeams).toBe(STARTING_SUNBEAMS + BREW_HOST_SUNBEAM_BONUS);
      expect(
        hostEconUpdate.economy.pocket.find((s) => s.itemId === 'sunbeam-latte')?.qty
      ).toBe(1);
      expect(hostEconUpdate.toast).toContain('Sunbeam Latte');

      expect(inboxA).toContainEqual({
        type: 'player_held_item',
        id: connA,
        heldItemId: 'sunbeam-latte',
      });
      expect(inboxB).toContainEqual({
        type: 'player_held_item',
        id: connA,
        heldItemId: 'sunbeam-latte',
      });

      // Helper rewards: sunbeam-latte in Pocket, helper tip Sunbeams, economy_update toast
      const helperEconUpdate = inboxB.find((m) => m.type === 'economy_update');
      expect(helperEconUpdate).toBeDefined();
      if (!helperEconUpdate || helperEconUpdate.type !== 'economy_update') {
        throw new Error('Expected economy_update for brew helper');
      }
      expect(helperEconUpdate.economy.sunbeams).toBe(STARTING_SUNBEAMS + BREW_HELPER_SUNBEAM_TIP);
      expect(
        helperEconUpdate.economy.pocket.find((s) => s.itemId === 'sunbeam-latte')?.qty
      ).toBe(1);
      expect(helperEconUpdate.toast).toContain(`+${BREW_HELPER_SUNBEAM_TIP} ☀`);
    } finally {
      vi.useRealTimers();
    }
  });

  it('broadcasts Pentatonic Jam Circle notes, rejects invalid props, and rate-limits spam > 10 notes/sec', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));

    try {
      const srv = bootServer();
      const playerA: AuthUser = { ...TEST_USER, id: 'discord-jam-a', username: 'JammerA' };
      const playerB: AuthUser = {
        ...TEST_USER,
        id: 'discord-jam-b',
        username: 'ListenerB',
        avatarId: 'breeze',
      };

      const inboxA: ServerMessage[] = [];
      const inboxB: ServerMessage[] = [];
      const connA = srv.roomManager.addPlayer(playerA, (m) => inboxA.push(m));
      srv.roomManager.addPlayer(playerB, (m) => inboxB.push(m));

      // Valid jam_note on campfire-jam-circle broadcasts to all room peers
      inboxA.length = 0;
      inboxB.length = 0;
      srv.roomManager.handleClientRawMessage(
        connA,
        JSON.stringify({
          type: 'jam_note',
          propId: 'campfire-jam-circle',
          instrument: 'kalimba',
          noteIndex: 3,
        })
      );

      for (const inbox of [inboxA, inboxB]) {
        const jamMsg = inbox.find((m) => m.type === 'jam_note');
        expect(jamMsg).toBeDefined();
        if (!jamMsg || jamMsg.type !== 'jam_note') {
          throw new Error('Expected jam_note broadcast');
        }
        expect(jamMsg.note).toMatchObject({
          playerId: connA,
          username: 'JammerA',
          propId: 'campfire-jam-circle',
          instrument: 'kalimba',
          noteIndex: 3,
        });
      }

      // Invalid prop (cafe-brew-station) is ignored cleanly
      inboxA.length = 0;
      inboxB.length = 0;
      srv.roomManager.handleClientRawMessage(
        connA,
        JSON.stringify({
          type: 'jam_note',
          propId: 'cafe-brew-station',
          instrument: 'kalimba',
          noteIndex: 3,
        })
      );
      expect(inboxA.filter((m) => m.type === 'jam_note')).toHaveLength(0);
      expect(inboxB.filter((m) => m.type === 'jam_note')).toHaveLength(0);

      // Rapid spam > 10 notes within 1000ms is rate-limited cleanly
      vi.advanceTimersByTime(1000);
      inboxB.length = 0;
      for (let i = 0; i < 14; i++) {
        srv.roomManager.handleClientRawMessage(
          connA,
          JSON.stringify({
            type: 'jam_note',
            propId: 'campfire-jam-circle',
            instrument: 'marimba',
            noteIndex: i % 8,
          })
        );
      }
      expect(inboxB.filter((m) => m.type === 'jam_note')).toHaveLength(10);

      // Once the 1000ms rate window elapses, notes resume normally
      vi.advanceTimersByTime(1000);
      inboxB.length = 0;
      srv.roomManager.handleClientRawMessage(
        connA,
        JSON.stringify({
          type: 'jam_note',
          propId: 'campfire-jam-circle',
          instrument: 'synth',
          noteIndex: 5,
        })
      );
      expect(inboxB.filter((m) => m.type === 'jam_note')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('P2.5 Drop-in Minigame Suite', () => {
  let server: PlazaServerInstance | null = null;
  let tmpDirs: string[] = [];

  function makeTmpDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tmpDirs.push(dir);
    return dir;
  }

  function bootServer(): PlazaServerInstance {
    const dir = makeTmpDir('pixel-plaza-p25-srv-');
    const dbFile = path.join(dir, 'p25-srv.sqlite');
    const config: AppConfig = {
      port: 0,
      clientOrigin: 'http://localhost:5173',
      sessionSecret: TEST_SECRET,
      databasePath: dbFile,
      discordClientId: 'demo-client-id',
      discordClientSecret: 'demo-client-secret',
      discordRedirectUri: 'http://localhost:3001/api/auth/discord/callback',
      isDiscordConfigured: false,
      isProduction: false,
    };
    server = createPlazaServer(config, {
      enableNpcLoop: false,
      staticDir: '/nonexistent',
      databasePath: dbFile,
    });
    return server;
  }

  afterEach(async () => {
    vi.useRealTimers();
    if (server) {
      await server.close();
      server = null;
    }
    for (const dir of tmpDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tmpDirs = [];
  });

  it('evaluates Connect 4 drops, win/draw detection, and smart Café Bot moves', () => {
    // Drop stacking & bounds validation
    const board = createConnect4Board();
    expect(board).toHaveLength(CONNECT4_COLS * CONNECT4_ROWS);
    expect(dropConnect4Disc(board, -1, 1)).toBe(-1);
    expect(dropConnect4Disc(board, CONNECT4_COLS, 1)).toBe(-1);
    expect(dropConnect4Disc(board, 3, 1)).toBe(5);
    expect(dropConnect4Disc(board, 3, 2)).toBe(4);
    expect(checkConnect4Winner(board)).toBe(0);

    // Fill column 0 completely and verify overflow returns -1
    for (let r = CONNECT4_ROWS - 1; r >= 0; r -= 1) {
      expect(dropConnect4Disc(board, 0, 1)).toBe(r);
    }
    expect(dropConnect4Disc(board, 0, 2)).toBe(-1);

    // Horizontal win
    const horiz = createConnect4Board();
    for (const col of [1, 2, 3, 4]) {
      dropConnect4Disc(horiz, col, 1);
    }
    expect(checkConnect4Winner(horiz)).toBe(1);

    // Vertical win
    const vert = createConnect4Board();
    for (let i = 0; i < 4; i += 1) {
      dropConnect4Disc(vert, 5, 2);
    }
    expect(checkConnect4Winner(vert)).toBe(2);

    // Ascending diagonal win (bottom-left to top-right)
    const diagUp = createConnect4Board();
    dropConnect4Disc(diagUp, 0, 1);
    dropConnect4Disc(diagUp, 1, 2);
    dropConnect4Disc(diagUp, 1, 1);
    dropConnect4Disc(diagUp, 2, 2);
    dropConnect4Disc(diagUp, 2, 2);
    dropConnect4Disc(diagUp, 2, 1);
    dropConnect4Disc(diagUp, 3, 2);
    dropConnect4Disc(diagUp, 3, 2);
    dropConnect4Disc(diagUp, 3, 2);
    dropConnect4Disc(diagUp, 3, 1);
    expect(checkConnect4Winner(diagUp)).toBe(1);

    // Descending diagonal win (top-left to bottom-right)
    const diagDown = createConnect4Board();
    dropConnect4Disc(diagDown, 0, 1);
    dropConnect4Disc(diagDown, 0, 1);
    dropConnect4Disc(diagDown, 0, 1);
    dropConnect4Disc(diagDown, 0, 2);
    dropConnect4Disc(diagDown, 1, 1);
    dropConnect4Disc(diagDown, 1, 1);
    dropConnect4Disc(diagDown, 1, 2);
    dropConnect4Disc(diagDown, 2, 1);
    dropConnect4Disc(diagDown, 2, 2);
    dropConnect4Disc(diagDown, 3, 2);
    expect(checkConnect4Winner(diagDown)).toBe(2);

    // Full-board draw with no 4-in-a-row
    const drawBoard = [
      1, 2, 1, 2, 1, 2, 1,
      1, 2, 1, 2, 1, 2, 1,
      2, 1, 2, 1, 2, 1, 2,
      2, 1, 2, 1, 2, 1, 2,
      1, 2, 1, 2, 1, 2, 1,
      2, 1, 2, 1, 2, 1, 2,
    ];
    expect(checkConnect4Winner(drawBoard)).toBe(-1);

    // Bot blocks opponent 3-in-a-row
    const blockBoard = createConnect4Board();
    dropConnect4Disc(blockBoard, 0, 1);
    dropConnect4Disc(blockBoard, 1, 1);
    dropConnect4Disc(blockBoard, 2, 1);
    expect(pickConnect4BotMove(blockBoard, 2)).toBe(3);

    // Bot takes winning 4th disc over blocking
    const winBoard = createConnect4Board();
    dropConnect4Disc(winBoard, 0, 1);
    dropConnect4Disc(winBoard, 1, 1);
    dropConnect4Disc(winBoard, 2, 1);
    dropConnect4Disc(winBoard, 6, 2);
    dropConnect4Disc(winBoard, 6, 2);
    dropConnect4Disc(winBoard, 6, 2);
    expect(pickConnect4BotMove(winBoard, 2)).toBe(6);
  });

  it('resolves Element Duel triangle (sun > frost > ember > sun) and Sketch word masking/matching', () => {
    expect(resolveElementDuel('sun', 'frost')).toBe(1);
    expect(resolveElementDuel('frost', 'ember')).toBe(1);
    expect(resolveElementDuel('ember', 'sun')).toBe(1);
    expect(resolveElementDuel('frost', 'sun')).toBe(2);
    expect(resolveElementDuel('ember', 'frost')).toBe(2);
    expect(resolveElementDuel('sun', 'ember')).toBe(2);
    expect(resolveElementDuel('sun', 'sun')).toBe(0);
    expect(resolveElementDuel('frost', 'frost')).toBe(0);
    expect(resolveElementDuel('ember', 'ember')).toBe(0);

    expect(maskSketchWord('cat')).toBe('_ _ _');
    expect(maskSketchWord('sun')).toBe('_ _ _');
    expect(maskSketchWord('hot tea')).toBe('_ _ _   _ _ _');

    expect(matchesSketchGuess('cat', 'cat')).toBe(true);
    expect(matchesSketchGuess('I think it is CAT!', 'cat')).toBe(true);
    expect(matchesSketchGuess('maybe a coffee?', 'coffee')).toBe(true);
    expect(matchesSketchGuess('caterpillar', 'cat')).toBe(false);
    expect(matchesSketchGuess('sunbeam', 'sun')).toBe(false);
    expect(matchesSketchGuess('starlight', 'star')).toBe(false);
  });

  it('persists parameterized arcade_game_scores per cabinet in SQLite and broadcasts arcade_leaderboard', () => {
    const dir = makeTmpDir('pixel-plaza-p25-arcade-db-');
    const dbFile = path.join(dir, 'arcade.sqlite');

    const store1 = new ProfileStore(dbFile);
    store1.recordArcadeScore('u-alice', 'Alice', 42, 'star-catch');
    store1.recordArcadeScore('u-bob', 'Bob', 30, 'star-catch');
    store1.recordArcadeScore('u-alice', 'Alice', 12, 'star-catch'); // lower score should not overwrite 42
    store1.recordArcadeScore('u-cara', 'Cara', 25, 'meteor-dodge');
    store1.recordArcadeScore('u-dan', 'Dan', 55, 'synth-tap');
    store1.close();

    const store2 = new ProfileStore(dbFile);
    try {
      const all = store2.getAllArcadeHighScores();
      expect(all['star-catch'].map((e) => [e.username, e.score])).toEqual([
        ['Alice', 42],
        ['Bob', 30],
      ]);
      expect(all['meteor-dodge'].map((e) => [e.username, e.score])).toEqual([['Cara', 25]]);
      expect(all['synth-tap'].map((e) => [e.username, e.score])).toEqual([['Dan', 55]]);
    } finally {
      store2.close();
    }

    // Live server arcade_score broadcast
    const srv = bootServer();
    const p1: AuthUser = { ...TEST_USER, id: 'discord-arc-1', username: 'MeteorAce' };
    const p2: AuthUser = { ...TEST_USER, id: 'discord-arc-2', username: 'Spectator' };
    const inbox1: ServerMessage[] = [];
    const inbox2: ServerMessage[] = [];
    const conn1 = srv.roomManager.addPlayer(p1, (m) => inbox1.push(m));
    srv.roomManager.addPlayer(p2, (m) => inbox2.push(m));

    playArcadeRound(
      (raw) => srv.roomManager.handleClientRawMessage(conn1, raw),
      srv.roomManager.getRoom('sunbeam-plaza').getClient(conn1)!.player,
      'meteor-dodge'
    );
    inbox1.length = 0;
    inbox2.length = 0;
    srv.roomManager.handleClientRawMessage(
      conn1,
      JSON.stringify({ type: 'arcade_score', gameId: 'meteor-dodge', score: 18 })
    );

    const lbMsg = inbox2.find((m) => m.type === 'arcade_leaderboard');
    expect(lbMsg).toBeDefined();
    if (!lbMsg || lbMsg.type !== 'arcade_leaderboard') {
      throw new Error('Expected arcade_leaderboard broadcast');
    }
    expect(lbMsg.gameId).toBe('meteor-dodge');
    expect(lbMsg.scores).toEqual([
      expect.objectContaining({ gameId: 'meteor-dodge', username: 'MeteorAce', score: 18 }),
    ]);
    expect(lbMsg.scoresByGame?.['meteor-dodge']).toEqual([
      expect.objectContaining({ gameId: 'meteor-dodge', username: 'MeteorAce', score: 18 }),
    ]);
    expect(lbMsg.scoresByGame?.['star-catch']).toEqual([]);
    expect(lbMsg.scoresByGame?.['synth-tap']).toEqual([]);
  });

  it('runs Café Tabletops (Connect 4 vs Café Bot, 2P Card Duel rewards, and 20s turn timeout)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));

    try {
      const srv = bootServer();
      const p1: AuthUser = { ...TEST_USER, id: 'discord-tbl-1', username: 'PlayerOne' };
      const p2: AuthUser = {
        ...TEST_USER,
        id: 'discord-tbl-2',
        username: 'PlayerTwo',
        avatarId: 'mochi',
      };
      const inbox1: ServerMessage[] = [];
      const inbox2: ServerMessage[] = [];
      const conn1 = srv.roomManager.addPlayer(p1, (m) => inbox1.push(m));
      const conn2 = srv.roomManager.addPlayer(p2, (m) => inbox2.push(m));

      const latestTabletop = (inbox: ServerMessage[], propId: string) => {
        for (let i = inbox.length - 1; i >= 0; i -= 1) {
          const msg = inbox[i];
          if (msg?.type === 'room_tabletops') {
            return msg.tabletops.find((t) => t.propId === propId);
          }
        }
        return undefined;
      };

      // 1. Connect 4 vs Café Bot
      inbox1.length = 0;
      srv.roomManager.handleClientRawMessage(
        conn1,
        JSON.stringify({ type: 'tabletop_join', propId: 'cafe-table-connect4' })
      );
      expect(latestTabletop(inbox1, 'cafe-table-connect4')).toMatchObject({
        propId: 'cafe-table-connect4',
        gameId: 'connect4',
        status: 'waiting',
      });

      inbox1.length = 0;
      srv.roomManager.handleClientRawMessage(
        conn1,
        JSON.stringify({ type: 'tabletop_add_bot', propId: 'cafe-table-connect4' })
      );
      const startedC4 = latestTabletop(inbox1, 'cafe-table-connect4');
      expect(startedC4?.status).toBe('playing');
      expect(startedC4?.seats[1]?.isBot).toBe(true);

      inbox1.length = 0;
      srv.roomManager.handleClientRawMessage(
        conn1,
        JSON.stringify({ type: 'tabletop_move', propId: 'cafe-table-connect4', col: 3 })
      );
      const afterP1Move = latestTabletop(inbox1, 'cafe-table-connect4');
      expect(afterP1Move?.board?.[5 * CONNECT4_COLS + 3]).toBe(1);
      expect(afterP1Move?.turnIndex).toBe(1);

      // Advance 500ms -> Café Bot replies automatically and returns turn to P1
      inbox1.length = 0;
      vi.advanceTimersByTime(500);
      const afterBotMove = latestTabletop(inbox1, 'cafe-table-connect4');
      expect(afterBotMove?.board?.filter((v) => v === 2)).toHaveLength(1);
      expect(afterBotMove?.turnIndex).toBe(0);

      // 2. Turn timeout auto-resolves stalled Connect 4 turn so match never hangs
      const discsBeforeTimeout = afterBotMove?.board?.filter((v) => v !== 0).length ?? 0;
      inbox1.length = 0;
      vi.advanceTimersByTime(TABLETOP_TURN_MS + 50);
      const afterTimeout = latestTabletop(inbox1, 'cafe-table-connect4');
      expect((afterTimeout?.board?.filter((v) => v !== 0).length ?? 0)).toBeGreaterThan(
        discsBeforeTimeout
      );

      // Leave Connect 4 before starting 2P Card Duel
      srv.roomManager.handleClientRawMessage(
        conn1,
        JSON.stringify({ type: 'tabletop_leave', propId: 'cafe-table-connect4' })
      );

      // 3. 2P Card Duel: P1 beats P2 in 2 rounds (sun vs frost) and both receive Sunbeam rewards
      inbox1.length = 0;
      inbox2.length = 0;
      srv.roomManager.handleClientRawMessage(
        conn1,
        JSON.stringify({ type: 'tabletop_join', propId: 'cafe-table-duel' })
      );
      srv.roomManager.handleClientRawMessage(
        conn2,
        JSON.stringify({ type: 'tabletop_join', propId: 'cafe-table-duel' })
      );
      expect(latestTabletop(inbox1, 'cafe-table-duel')).toMatchObject({
        propId: 'cafe-table-duel',
        gameId: 'card-duel',
        status: 'playing',
        duelRound: 1,
        duelScores: [0, 0],
      });

      // Round 1: sun > frost
      srv.roomManager.handleClientRawMessage(
        conn1,
        JSON.stringify({ type: 'tabletop_move', propId: 'cafe-table-duel', element: 'sun' })
      );
      srv.roomManager.handleClientRawMessage(
        conn2,
        JSON.stringify({ type: 'tabletop_move', propId: 'cafe-table-duel', element: 'frost' })
      );
      expect(latestTabletop(inbox1, 'cafe-table-duel')).toMatchObject({
        status: 'playing',
        duelRound: 2,
        duelScores: [1, 0],
      });

      // Round 2: sun > frost -> P1 wins 2-0
      inbox1.length = 0;
      inbox2.length = 0;
      srv.roomManager.handleClientRawMessage(
        conn1,
        JSON.stringify({ type: 'tabletop_move', propId: 'cafe-table-duel', element: 'sun' })
      );
      srv.roomManager.handleClientRawMessage(
        conn2,
        JSON.stringify({ type: 'tabletop_move', propId: 'cafe-table-duel', element: 'frost' })
      );

      expect(latestTabletop(inbox1, 'cafe-table-duel')).toMatchObject({
        status: 'finished',
        winnerIndex: 0,
        duelScores: [2, 0],
      });

      const econ1 = inbox1.find((m) => m.type === 'economy_update');
      const econ2 = inbox2.find((m) => m.type === 'economy_update');
      expect(econ1).toBeDefined();
      expect(econ2).toBeDefined();
      if (!econ1 || econ1.type !== 'economy_update' || !econ2 || econ2.type !== 'economy_update') {
        throw new Error('Expected economy_update for both duel players');
      }
      expect(econ1.economy.sunbeams).toBe(STARTING_SUNBEAMS + TABLETOP_WIN_REWARD);
      expect(econ1.toast).toContain(`+${TABLETOP_WIN_REWARD} ☀`);
      expect(econ2.economy.sunbeams).toBe(STARTING_SUNBEAMS + TABLETOP_PARTICIPATION_REWARD);
      expect(econ2.toast).toContain(`+${TABLETOP_PARTICIPATION_REWARD} ☀`);
    } finally {
      vi.useRealTimers();
    }
  });

  it('runs Quick-Sketch Easel with private secret, stroke sync, and Plaza Chat guessing rewards', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));

    try {
      const srv = bootServer();
      const drawer: AuthUser = { ...TEST_USER, id: 'discord-sketch-1', username: 'ArtistA' };
      const guesser: AuthUser = {
        ...TEST_USER,
        id: 'discord-sketch-2',
        username: 'GuesserB',
        avatarId: 'breeze',
      };
      const inbox1: ServerMessage[] = [];
      const inbox2: ServerMessage[] = [];
      const conn1 = srv.roomManager.addPlayer(drawer, (m) => inbox1.push(m));
      const conn2 = srv.roomManager.addPlayer(guesser, (m) => inbox2.push(m));

      srv.roomManager.handleClientRawMessage(
        conn1,
        JSON.stringify({ type: 'sketch_join', propId: 'plaza-sketch-easel' })
      );
      srv.roomManager.handleClientRawMessage(
        conn2,
        JSON.stringify({ type: 'sketch_join', propId: 'plaza-sketch-easel' })
      );

      inbox1.length = 0;
      inbox2.length = 0;
      srv.roomManager.handleClientRawMessage(
        conn1,
        JSON.stringify({ type: 'sketch_start', propId: 'plaza-sketch-easel' })
      );

      const secretMsg = inbox1.find((m) => m.type === 'sketch_secret');
      expect(secretMsg).toBeDefined();
      if (!secretMsg || secretMsg.type !== 'sketch_secret') {
        throw new Error('Expected private sketch_secret for drawer');
      }
      expect(inbox2.some((m) => m.type === 'sketch_secret')).toBe(false);

      const secretWord = secretMsg.word;
      const guesserState = inbox2.find((m) => m.type === 'sketch_state');
      expect(guesserState).toBeDefined();
      if (!guesserState || guesserState.type !== 'sketch_state') {
        throw new Error('Expected sketch_state broadcast');
      }
      expect(guesserState.sketch.status).toBe('drawing');
      expect(guesserState.sketch.wordHint).toBe(maskSketchWord(secretWord));

      // Drawer sends a stroke -> only the new stroke is broadcast (#85)
      inbox2.length = 0;
      const stroke = {
        x1: 0.1,
        y1: 0.2,
        x2: 0.6,
        y2: 0.7,
        color: '#f59e0b',
        size: 4,
      };
      srv.roomManager.handleClientRawMessage(
        conn1,
        JSON.stringify({ type: 'sketch_stroke', propId: 'plaza-sketch-easel', ...stroke })
      );
      expect(inbox2.some((m) => m.type === 'sketch_state')).toBe(false);
      expect(inbox2.find((m) => m.type === 'sketch_stroke')).toEqual({
        type: 'sketch_stroke',
        propId: 'plaza-sketch-easel',
        stroke,
      });

      // Guesser solves the word via regular room chat -> completes round & grants Sunbeams
      inbox1.length = 0;
      inbox2.length = 0;
      srv.roomManager.handleClientRawMessage(
        conn2,
        JSON.stringify({ type: 'chat', text: `I think it is ${secretWord}!`, scope: 'room' })
      );

      const endState = inbox2.find((m) => m.type === 'sketch_state');
      expect(endState).toBeDefined();
      if (!endState || endState.type !== 'sketch_state') {
        throw new Error('Expected sketch_state on round end');
      }
      expect(endState.sketch.status).toBe('round_end');
      expect(endState.sketch.lastWinnerName).toBe('GuesserB');
      expect(endState.sketch.wordHint).toBe(secretWord);

      const guesserEcon = inbox2.find((m) => m.type === 'economy_update');
      const drawerEcon = inbox1.find((m) => m.type === 'economy_update');
      expect(guesserEcon).toBeDefined();
      expect(drawerEcon).toBeDefined();
      if (
        !guesserEcon ||
        guesserEcon.type !== 'economy_update' ||
        !drawerEcon ||
        drawerEcon.type !== 'economy_update'
      ) {
        throw new Error('Expected economy_update for guesser and drawer');
      }
      expect(guesserEcon.economy.sunbeams).toBe(STARTING_SUNBEAMS + SKETCH_GUESS_REWARD);
      expect(guesserEcon.toast).toContain(`+${SKETCH_GUESS_REWARD} ☀`);
      expect(drawerEcon.economy.sunbeams).toBe(STARTING_SUNBEAMS + SKETCH_DRAW_REWARD);
      expect(drawerEcon.toast).toContain(`+${SKETCH_DRAW_REWARD} ☀`);
    } finally {
      vi.useRealTimers();
    }
  });

  it('runs 30s Fountain Tile-Flip Mini-GATE with live step scoring and completion rewards', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));

    try {
      const srv = bootServer();
      const runner1: AuthUser = { ...TEST_USER, id: 'discord-flip-1', username: 'DasherA' };
      const runner2: AuthUser = {
        ...TEST_USER,
        id: 'discord-flip-2',
        username: 'DasherB',
        avatarId: 'pixel',
      };
      const inbox1: ServerMessage[] = [];
      const inbox2: ServerMessage[] = [];
      const conn1 = srv.roomManager.addPlayer(runner1, (m) => inbox1.push(m));
      const conn2 = srv.roomManager.addPlayer(runner2, (m) => inbox2.push(m));

      const latestTileFlip = (inbox: ServerMessage[]) => {
        for (let i = inbox.length - 1; i >= 0; i -= 1) {
          const msg = inbox[i];
          if (msg?.type === 'tile_flip_state') {
            return msg.tileFlip;
          }
        }
        return undefined;
      };

      const stepOnto = (connId: string, targetX: number, targetY: number) => {
        for (let i = 0; i < 4; i += 1) {
          vi.advanceTimersByTime(1000);
          srv.roomManager.handleClientRawMessage(
            connId,
            JSON.stringify({ type: 'move', x: targetX, y: targetY, facing: 'down' })
          );
          const pos = srv.room.getClient(connId)?.player;
          if (pos && Math.hypot(pos.x - targetX, pos.y - targetY) < 20) {
            break;
          }
        }
      };

      inbox1.length = 0;
      srv.roomManager.handleClientRawMessage(
        conn1,
        JSON.stringify({ type: 'tile_flip_start', propId: 'plaza-tile-flip' })
      );

      const started = latestTileFlip(inbox1);
      expect(started).toBeDefined();
      expect(started?.active).toBe(true);
      expect(started?.tiles).toHaveLength(8);
      for (const pad of started?.tiles ?? []) {
        expect(Math.hypot(pad.x - 600, pad.y - 400)).toBeCloseTo(98, 0);
      }
      const litTiles = (started?.tiles ?? []).filter((t) => t.state !== 'idle');
      expect(litTiles).toHaveLength(3);

      const starTile = litTiles.find((t) => t.state === 'star');
      const goldTile = litTiles.find((t) => t.state === 'gold');
      expect(starTile).toBeDefined();
      expect(goldTile).toBeDefined();

      // DasherA steps onto the star tile (+2)
      inbox1.length = 0;
      stepOnto(conn1, starTile!.x, starTile!.y);
      const afterStar = latestTileFlip(inbox1);
      expect(afterStar?.scores.find((s) => s.connectionId === conn1)?.score).toBe(2);

      // DasherB steps onto the gold tile (+1)
      inbox2.length = 0;
      stepOnto(conn2, goldTile!.x, goldTile!.y);
      const afterGold = latestTileFlip(inbox2);
      expect(afterGold?.scores.find((s) => s.connectionId === conn2)?.score).toBe(1);

      // Advance past 30s duration -> finishes Mini-GATE and awards Sunbeams
      inbox1.length = 0;
      inbox2.length = 0;
      vi.advanceTimersByTime(TILE_FLIP_DURATION_MS);

      const finished = latestTileFlip(inbox1);
      expect(finished).toBeDefined();
      expect(finished?.active).toBe(false);
      expect(finished?.winnerName).toBe('DasherA');

      const winnerEcon = inbox1.find((m) => m.type === 'economy_update');
      const runnerUpEcon = inbox2.find((m) => m.type === 'economy_update');
      expect(winnerEcon).toBeDefined();
      expect(runnerUpEcon).toBeDefined();
      if (
        !winnerEcon ||
        winnerEcon.type !== 'economy_update' ||
        !runnerUpEcon ||
        runnerUpEcon.type !== 'economy_update'
      ) {
        throw new Error('Expected economy_update for Tile-Flip participants');
      }
      expect(winnerEcon.economy.sunbeams).toBe(STARTING_SUNBEAMS + TILE_FLIP_WIN_REWARD);
      expect(winnerEcon.toast).toContain(`+${TILE_FLIP_WIN_REWARD} ☀`);
      expect(runnerUpEcon.economy.sunbeams).toBe(
        STARTING_SUNBEAMS + TILE_FLIP_PARTICIPANT_REWARD
      );
      expect(runnerUpEcon.toast).toContain(`+${TILE_FLIP_PARTICIPANT_REWARD} ☀`);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Launch.1–3: Production config, observability /metrics, rate limits & beta feedback', () => {
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  const cookieFor = (user: AuthUser) =>
    `${SESSION_COOKIE_NAME}=${signSession(user, TEST_SECRET)}`;

  function bootLaunchServer(overrides?: Partial<AppConfig>): PlazaServerInstance {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-launch-'));
    const dbFile = path.join(tmpDir, 'launch.sqlite');
    const config: AppConfig = {
      port: 0,
      host: '127.0.0.1',
      clientOrigin: 'https://pixel-plaza.fly.dev',
      sessionSecret: TEST_SECRET,
      databasePath: dbFile,
      discordClientId: '',
      discordClientSecret: '',
      discordRedirectUri: 'https://pixel-plaza.fly.dev/api/auth/discord/callback',
      isDiscordConfigured: false,
      isProduction: false,
      metricsToken: 'secret-metrics-token-123',
      ...overrides,
    };
    server = createPlazaServer(config, {
      enableNpcLoop: false,
      staticDir: '/nonexistent',
      databasePath: dbFile,
    });
    return server;
  }

  afterEach(async () => {
    if (server) {
      await server.close();
      server = null;
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it('rejects default or short SESSION_SECRET in production and accepts strong secrets', () => {
    const base: AppConfig = {
      port: 8080,
      clientOrigin: 'https://pixel-plaza.fly.dev',
      sessionSecret: DEFAULT_DEV_SESSION_SECRET,
      databasePath: '/data/pixel-plaza.sqlite',
      discordClientId: '',
      discordClientSecret: '',
      discordRedirectUri: 'https://pixel-plaza.fly.dev/api/auth/discord/callback',
      isDiscordConfigured: false,
      isProduction: true,
    };
    expect(() => assertProductionConfig(base)).toThrow(/SESSION_SECRET/i);
    expect(() => assertProductionConfig({ ...base, sessionSecret: 'short' })).toThrow(
      /SESSION_SECRET/i
    );
    expect(() =>
      assertProductionConfig({ ...base, sessionSecret: 'a-very-strong-random-production-secret' })
    ).not.toThrow();
    expect(() =>
      assertProductionConfig({ ...base, isProduction: false, host: '127.0.0.1' })
    ).not.toThrow();
    expect(() => assertProductionConfig({ ...base, isProduction: false, host: '0.0.0.0' })).toThrow(
      /SESSION_SECRET/
    );
  });

  it('enforces SlidingWindowLimiter bounds and recovers cleanly after window elapses', () => {
    const limiter = new SlidingWindowLimiter({ windowMs: 1000, max: 2 });
    expect(limiter.allow('ip-1', 100).ok).toBe(true);
    expect(limiter.allow('ip-1', 200).ok).toBe(true);
    const blocked = limiter.allow('ip-1', 300);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);
    expect(limiter.allow('ip-2', 300).ok).toBe(true);
    expect(limiter.allow('ip-1', 1150).ok).toBe(true);
  });

  it('exposes upgraded /api/health, security headers, Prometheus /metrics, and production /metrics access guard', async () => {
    const srv = bootLaunchServer({ isProduction: true });
    srv.roomManager.addPlayer(TEST_USER, () => {});

    const healthRes = await srv.app.request('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(healthRes.headers.get('x-frame-options')).toBe('DENY');
    const health = (await healthRes.json()) as {
      ok: boolean;
      dbOk: boolean;
      uptimeSec: number;
      memoryMb: number;
      online: number;
    };
    expect(health.ok).toBe(true);
    expect(health.dbOk).toBe(true);
    expect(health.online).toBe(1);
    expect(health.memoryMb).toBeGreaterThan(0);

    // Public proxied request (with fly-client-ip) to /metrics without token -> 403
    const publicBlocked = await srv.app.request('/metrics', {
      headers: { 'fly-client-ip': '203.0.113.5' },
    });
    expect(publicBlocked.status).toBe(403);

    // Valid Bearer token -> 200 Prometheus text exposition format
    const authMetrics = await srv.app.request('/metrics', {
      headers: {
        'fly-client-ip': '203.0.113.5',
        Authorization: 'Bearer secret-metrics-token-123',
      },
    });
    expect(authMetrics.status).toBe(200);
    const body = await authMetrics.text();
    expect(body).toContain('pixelplaza_online_humans 1');
    expect(body).toContain('pixelplaza_room_online_humans{room_id="sunbeam-plaza"} 1');
    expect(body).toContain('pixelplaza_http_requests_total');
    expect(body).toContain('pixelplaza_sqlite_size_bytes');
  });

  it('persists signed-in POST /api/feedback reports in SQLite and increments feedback metrics', async () => {
    const srv = bootLaunchServer();

    // Unauthenticated rejected with 401
    const unauth = await srv.app.request('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: 'bug', message: 'Cannot submit logged out' }),
    });
    expect(unauth.status).toBe(401);

    // Authenticated feedback saved to beta_feedback
    const okRes = await srv.app.request('/api/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieFor(TEST_USER),
      },
      body: JSON.stringify({
        category: 'idea',
        message: 'Add evening fireflies around the fountain!',
        roomId: 'sunbeam-plaza',
        viewport: '1280x800',
      }),
    });
    expect(okRes.status).toBe(200);
    const json = (await okRes.json()) as { ok: boolean; id: string };
    expect(json.ok).toBe(true);
    expect(json.id).toBeTruthy();

    const rows = srv.profiles.getRecentFeedback(10);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: TEST_USER.id,
      username: TEST_USER.username,
      roomId: 'sunbeam-plaza',
      category: 'idea',
      message: 'Add evening fireflies around the fountain!',
      viewport: '1280x800',
    });

    const metricsRes = await srv.app.request('/metrics');
    const metricsText = await metricsRes.text();
    expect(metricsText).toContain('pixelplaza_activity_events_total{activity="feedback"} 1');
  });
});

const SWORD_BOMB_BUILD: CombatBuild = {
  ...createDefaultCombatBuild(),
  weapons: ['lantern-blade', 'hearth-mender'],
};


/** Melee windups set to 0 for tests that check hits right after input (tests/setup.ts resets tuning before each test) */
function zeroWindupsPerTest(): void {
  beforeEach(() => {
    const paths = TUNING_KNOBS.filter((k) => k.path.endsWith('.windupMs')).map((k) => k.path);
    applyTuningOverrides(Object.fromEntries(paths.map((p) => [p, 0])));
  });
}

describe('P3.1 Reusable Data-Driven Combat Engine', () => {
  zeroWindupsPerTest();
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  function bootCombatServer(): PlazaServerInstance {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-combat-'));
    const dbFile = path.join(tmpDir, 'combat.sqlite');
    const config: AppConfig = {
      port: 0,
      host: '127.0.0.1',
      clientOrigin: 'http://localhost:5173',
      sessionSecret: TEST_SECRET,
      databasePath: dbFile,
      discordClientId: '',
      discordClientSecret: '',
      discordRedirectUri: 'http://localhost:3000/api/auth/discord/callback',
      isDiscordConfigured: false,
      isProduction: false,
    };
    server = createPlazaServer(config, {
      enableNpcLoop: false,
      staticDir: '/nonexistent',
      databasePath: dbFile,
    });
    return server;
  }

  function latestCombatState(inbox: ServerMessage[]): CombatSnapshotState | undefined {
    for (let i = inbox.length - 1; i >= 0; i -= 1) {
      const m = inbox[i];
      if (m?.type === 'combat_state') return m.state;
      if (m?.type === 'welcome' && m.combat) return m.combat;
    }
    return undefined;
  }

  function collectVfx(inbox: ServerMessage[]): CombatVfxEvent[] {
    const out: CombatVfxEvent[] = [];
    for (const m of inbox) {
      if (m.type === 'combat_vfx') out.push(...m.events);
    }
    return out;
  }

  afterEach(async () => {
    vi.useRealTimers();
    if (server) {
      await server.close();
      server = null;
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it('evaluates unified isPointInAbilityShape geometry accurately across all 6 shapes', () => {
    // 1. ring: hits targets inside [innerRadius, radius] and misses targets in donut center or outside
    const ring = COMBAT_ABILITIES['stag-lantern-ring']!; // radius 175, innerRadius 72
    expect(isPointInAbilityShape(ring, 500, 500, 0, 620, 500, 0)).toBe(true); // dist 120 in [72, 175]
    expect(isPointInAbilityShape(ring, 500, 500, 0, 500, 500, 0)).toBe(false); // exact center safe
    expect(isPointInAbilityShape(ring, 500, 500, 0, 530, 500, 0)).toBe(false); // dist 30 < 72 safe
    expect(isPointInAbilityShape(ring, 500, 500, 0, 700, 500, 0)).toBe(false); // dist 200 > 175

    // 2. arc: hits targets in front along aimAngleRad and misses targets behind or out of range
    const arc = COMBAT_ABILITIES['blade-slash']!; // radius 86, width 68 deg
    expect(isPointInAbilityShape(arc, 300, 300, 0, 360, 300, 0)).toBe(true); // straight ahead
    expect(isPointInAbilityShape(arc, 300, 300, 0, 340, 335, 0)).toBe(true); // ~41 deg within 68 deg
    expect(isPointInAbilityShape(arc, 300, 300, 0, 240, 300, 0)).toBe(false); // directly behind
    expect(isPointInAbilityShape(arc, 300, 300, 0, 410, 300, 0)).toBe(false); // beyond radius 86

    // 3. cone: hits targets in front along aimAngleRad and misses targets behind or outside cone angle
    const cone = COMBAT_ABILITIES['stag-antler-cone']!; // radius 150, width 48 deg
    expect(isPointInAbilityShape(cone, 400, 400, Math.PI / 2, 400, 510, 0)).toBe(true); // straight down
    expect(isPointInAbilityShape(cone, 400, 400, Math.PI / 2, 400, 290, 0)).toBe(false); // behind (up)
    expect(isPointInAbilityShape(cone, 400, 400, Math.PI / 2, 510, 400, 0)).toBe(false); // 90 deg off-axis

    // 4. line: hits targets along beam and misses targets outside width, beyond radius, or behind
    const line = COMBAT_ABILITIES['starlight-bolt']!; // radius 270, width 24
    expect(isPointInAbilityShape(line, 200, 200, 0, 350, 212, 0)).toBe(true); // proj 150, perp 12 <= 24
    expect(isPointInAbilityShape(line, 200, 200, 0, 350, 245, 0)).toBe(false); // perp 45 > 24
    expect(isPointInAbilityShape(line, 200, 200, 0, 500, 200, 0)).toBe(false); // proj 300 > 270
    expect(isPointInAbilityShape(line, 200, 200, 0, 160, 200, 0)).toBe(false); // behind origin

    // 5. circle: both self-centered and ranged offset circles
    const selfCircle = COMBAT_ABILITIES['whirlwind-cleave']!; // range 0, radius 102
    expect(isPointInAbilityShape(selfCircle, 300, 300, 0, 380, 300, 0)).toBe(true);
    expect(isPointInAbilityShape(selfCircle, 300, 300, 0, 430, 300, 0)).toBe(false);

    const rangedCircle = COMBAT_ABILITIES['briar-snare']!; // range 170, radius 82
    expect(isPointInAbilityShape(rangedCircle, 200, 200, 0, 370, 200, 0)).toBe(true); // at offset center
    expect(isPointInAbilityShape(rangedCircle, 200, 200, 0, 200, 200, 0)).toBe(false); // caster origin outside

    // 6. self: hits caster origin and misses distant targets
    const selfShape = COMBAT_ABILITIES['parry-ward']!; // radius 40
    expect(isPointInAbilityShape(selfShape, 300, 300, 0, 300, 300, 0)).toBe(true);
    expect(isPointInAbilityShape(selfShape, 300, 300, 0, 390, 300, 0)).toBe(false);
  });

  it('resolves all 3 stances to 4 valid abilities each and updates computeCombatStats across gear slots', () => {
    expect(STANCE_IDS).toEqual([
      'lantern-blade',
      'starbow',
      'hearth-mender',
      'frost-staff',
      'ember-axe',
      'raven-glaive',
      'cindermaw',
    ]);
    for (const stanceId of ['lantern-blade', 'starbow', 'hearth-mender'] as const) {
      const stance = COMBAT_STANCES[stanceId];
      expect(stance.abilityIds).toHaveLength(4);
      for (const abilityId of stance.abilityIds) {
        const def = COMBAT_ABILITIES[abilityId];
        expect(def, `Missing AbilityDef for ${abilityId}`).toBeDefined();
        expect(def!.effects.length).toBeGreaterThan(0);
      }
    }

    const baseStats = computeCombatStats(DEFAULT_COMBAT_LOADOUT);
    expect(baseStats).toEqual({
      power: 17,
      haste: 11,
      spirit: 13,
      maxHp: 116,
    });

    const withTwilightCloak = computeCombatStats({
      ...DEFAULT_COMBAT_LOADOUT,
      cloakId: 'twilight-cloak',
    });
    expect(withTwilightCloak).toEqual({
      power: 18,
      haste: 12,
      spirit: 15,
      maxHp: 120,
    });

    const withBreezeAndTwilight = computeCombatStats({
      weaponId: 'lantern-blade-starter',
      charmId: 'breeze-talisman',
      cloakId: 'twilight-cloak',
    });
    expect(withBreezeAndTwilight).toEqual({
      power: 17,
      haste: 15,
      spirit: 14,
      maxHp: 118,
    });

    // Live combat_equip updates player maxHp & loadout in lantern-grove
    const srv = bootCombatServer();
    const inbox: ServerMessage[] = [];
    const conn = srv.roomManager.addPlayer(TEST_USER, (m) => inbox.push(m));
    srv.roomManager.handleClientRawMessage(
      conn,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 600, spawnY: 155 })
    );
    srv.roomManager.handleClientRawMessage(
      conn,
      JSON.stringify({ type: 'combat_equip', slot: 'cloak', gearId: 'twilight-cloak' })
    );
    srv.roomManager.handleClientRawMessage(
      conn,
      JSON.stringify({ type: 'combat_equip', slot: 'charm', gearId: 'breeze-talisman' })
    );
    const snap = latestCombatState(inbox);
    const pState = snap?.players.find((p) => p.connectionId === conn);
    expect(pState?.loadout.cloakId).toBe('twilight-cloak');
    expect(pState?.loadout.charmId).toBe('breeze-talisman');
    expect(pState?.maxHp).toBe(withBreezeAndTwilight.maxHp);
  });

  it('keeps peaceful rooms combat-free and initializes CombatEngine with the grove mob spawns', () => {
    const srv = bootCombatServer();
    const inbox: ServerMessage[] = [];
    const conn = srv.roomManager.addPlayer(TEST_USER, (m) => inbox.push(m));

    expect(srv.roomManager.getRoom('sunbeam-plaza').combat).toBeNull();
    const plazaWelcome = inbox.find((m) => m.type === 'welcome');
    expect(plazaWelcome?.type).toBe('welcome');
    if (plazaWelcome?.type === 'welcome') {
      expect(plazaWelcome.combat).toBeNull();
    }

    inbox.length = 0;
    srv.roomManager.handleClientRawMessage(
      conn,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 600, spawnY: 155 })
    );

    const groveWelcome = inbox.find((m) => m.type === 'welcome');
    expect(groveWelcome?.type).toBe('welcome');
    if (!groveWelcome || groveWelcome.type !== 'welcome') {
      throw new Error('Expected welcome on switching to lantern-grove');
    }
    expect(groveWelcome.roomId).toBe('lantern-grove');
    expect(groveWelcome.combat).not.toBeNull();
    // One enemy per mob spawn in the grove map, in map order
    expect(groveWelcome.combat?.enemies.map((e) => e.enemyId)).toEqual(
      (getRoomDefinition('lantern-grove').mobSpawns ?? []).map((m) => m.enemyId)
    );
    expect(groveWelcome.combat?.enemies.length).toBeGreaterThan(0);
    expect(groveWelcome.combat?.enemies.every((e) => e.alive)).toBe(true);

    const playerSnap = groveWelcome.combat?.players.find((p) => p.connectionId === conn);
    expect(playerSnap).toBeDefined();
    expect(playerSnap?.hp).toBe(playerSnap?.maxHp);
    expect(playerSnap?.stance).toBe('lantern-blade');
    expect(playerSnap?.fainted).toBe(false);
  });

  it('awards 100% shared one-hit-tag Sunbeam credit to both players across stance switches and enforces cooldowns', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T02:00:00Z'));

    const srv = bootCombatServer();
    const userA: AuthUser = { ...TEST_USER, id: 'combat-hero-a', username: 'BladeA' };
    const userB: AuthUser = { ...TEST_USER, id: 'combat-hero-b', username: 'ArcherB' };
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const connA = srv.roomManager.addPlayer(userA, (m) => inboxA.push(m));
    const connB = srv.roomManager.addPlayer(userB, (m) => inboxB.push(m));

    // Place both heroes near grove-wisp
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: WISP.x - 55, spawnY: WISP.y })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: WISP.x - 95, spawnY: WISP.y + 30 })
    );

    inboxA.length = 0;
    inboxB.length = 0;

    // connA tags grove-wisp with a sword slash
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'combat_attack', aimX: WISP.x, aimY: WISP.y })
    );
    const afterTag = latestCombatState(inboxA)!;
    const wispAfterTag = afterTag.enemies.find((e) => e.enemyId === 'grove-wisp')!;
    const hpAfterFirstHit = wispAfterTag.hp;
    expect(hpAfterFirstHit).toBeLessThan(ENEMY_DEFS['grove-wisp']!.maxHp);
    expect(wispAfterTag.taggedCount).toBe(1);
    const playerAState = afterTag.players.find((p) => p.connectionId === connA)!;
    expect(playerAState.actionLockUntil).toBeGreaterThan(Date.now());

    // Attacking immediately again is blocked by swing recovery
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'combat_attack', aimX: WISP.x, aimY: WISP.y })
    );
    expect(
      latestCombatState(inboxA)!.enemies.find((e) => e.enemyId === 'grove-wisp')!.hp
    ).toBe(hpAfterFirstHit);

    // connB switches to starbow (blaster) and finishes grove-wisp with bolts
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'combat_stance', stance: 'starbow' })
    );
    expect(
      latestCombatState(inboxB)!.players.find((p) => p.connectionId === connB)!.stance
    ).toBe('starbow');

    const groveRoom = srv.roomManager.getRoom('lantern-grove');
    for (let i = 0; i < 80; i += 1) {
      const wisp = latestCombatState(inboxB)!.enemies.find((e) => e.enemyId === 'grove-wisp')!;
      if (!wisp.alive) break;
      srv.roomManager.handleClientRawMessage(
        connB,
        JSON.stringify({ type: 'combat_attack', aimX: wisp.x, aimY: wisp.y })
      );
      vi.advanceTimersByTime(300);
      groveRoom.tickCombat(100, Date.now());
    }

    const finalState = latestCombatState(inboxB)!;
    const defeatedWisp = finalState.enemies.find((e) => e.enemyId === 'grove-wisp')!;
    expect(defeatedWisp.alive).toBe(false);
    expect(defeatedWisp.hp).toBe(0);

    // Both connA (who only tagged once) AND connB receive 100% reward (+6 ☀ each)
    const reward = ENEMY_DEFS['grove-wisp']!.rewardSunbeams;
    expect(reward).toBe(6);

    const econA = inboxA.find((m) => m.type === 'economy_update');
    const econB = inboxB.find((m) => m.type === 'economy_update');
    expect(econA).toBeDefined();
    expect(econB).toBeDefined();
    if (
      !econA ||
      econA.type !== 'economy_update' ||
      !econB ||
      econB.type !== 'economy_update'
    ) {
      throw new Error('Expected economy_update for both tagged players');
    }
    expect(econA.economy.sunbeams).toBe(STARTING_SUNBEAMS + 6);
    expect(econA.toast).toContain('+6 ☀');
    expect(econB.economy.sunbeams).toBe(STARTING_SUNBEAMS + 6);
    expect(econB.toast).toContain('+6 ☀');
  });

  it('telegraphs enemy attacks, counter-stuns on timed perfect guard, and negates damage via dodge-roll i-frames', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T02:10:00Z'));

    const srv = bootCombatServer();
    const inbox: ServerMessage[] = [];
    const conn = srv.roomManager.addPlayer(TEST_USER, (m) => inbox.push(m));

    // Enter lantern-grove inside grove-wisp aggro range, outside shield-bump range
    srv.roomManager.handleClientRawMessage(
      conn,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: WISP.x - 105, spawnY: WISP.y })
    );
    const grove = srv.roomManager.getRoom('lantern-grove');
    const startMaxHp = latestCombatState(inbox)!.players.find((p) => p.connectionId === conn)!.maxHp;

    // Tick until grove-wisp spawns a telegraphed wisp-bolt (it first pauses, alerted: #332)
    grove.tickCombat(100, Date.now());
    vi.advanceTimersByTime(alertMsOf('grove-wisp'));
    inbox.length = 0;
    grove.tickCombat(100, Date.now());
    const afterTelegraph = latestCombatState(inbox)!;
    const wispTelegraph = afterTelegraph.telegraphs.find((t) => t.abilityId === 'wisp-bolt');
    expect(wispTelegraph).toBeDefined();

    // Advance close to telegraph resolution, then raise the shield (perfect guard window)
    const timeUntilResolve = wispTelegraph!.resolvesAt - Date.now();
    vi.advanceTimersByTime(Math.max(0, timeUntilResolve - 100));
    inbox.length = 0;
    srv.roomManager.handleClientRawMessage(
      conn,
      JSON.stringify({ type: 'combat_shield', active: true, aimX: WISP.x, aimY: WISP.y })
    );

    // Advance past telegraph resolution (inside the guard window) -> parry negates damage & stuns grove-wisp
    vi.advanceTimersByTime(150);
    const resolveNow = Date.now();
    grove.tickCombat(100, resolveNow);

    const afterParry = latestCombatState(inbox)!;
    const playerAfterParry = afterParry.players.find((p) => p.connectionId === conn)!;
    const wispAfterParry = afterParry.enemies.find((e) => e.enemyId === 'grove-wisp')!;
    expect(playerAfterParry.hp).toBe(startMaxHp);
    expect(wispAfterParry.stunUntil).toBeGreaterThan(resolveNow);
    expect(wispAfterParry.stunUntil).toBeGreaterThanOrEqual(resolveNow + getParryStunMs('critter') - 100);
    expect(collectVfx(inbox).some((v) => v.kind === 'parry')).toBe(true);

    // Advance past stun + wisp cooldown + parry window so grove-wisp telegraphs again
    vi.advanceTimersByTime(3600);
    inbox.length = 0;
    grove.tickCombat(100, Date.now());
    const secondTelegraph = latestCombatState(inbox)!.telegraphs.find(
      (t) => t.abilityId === 'wisp-bolt'
    );
    expect(secondTelegraph).toBeDefined();

    // Cast combat_dodge right before resolution, rolling west along the beam so player stays inside the hitbox during i-frames
    const waitToDodge = secondTelegraph!.resolvesAt - Date.now() - 180;
    vi.advanceTimersByTime(Math.max(0, waitToDodge));
    inbox.length = 0;
    const dodgeAt = Date.now();
    srv.roomManager.handleClientRawMessage(
      conn,
      JSON.stringify({ type: 'combat_dodge', dirX: -1, dirY: 0 })
    );

    const afterDodgeCast = latestCombatState(inbox)!;
    const playerDodging = afterDodgeCast.players.find((p) => p.connectionId === conn)!;
    expect(playerDodging.dodgeIframeUntil).toBeGreaterThan(dodgeAt);

    // Resolve telegraph while dodgeIframeUntil > now -> 0 damage taken & 'dodge' VFX emitted
    inbox.length = 0;
    vi.advanceTimersByTime(220);
    grove.tickCombat(100, Date.now());

    const afterDodgeResolve = latestCombatState(inbox)!;
    const playerAfterDodge = afterDodgeResolve.players.find((p) => p.connectionId === conn)!;
    expect(playerAfterDodge.hp).toBe(startMaxHp);
    expect(collectVfx(inbox).some((v) => v.kind === 'dodge' && v.label === 'DODGE!')).toBe(true);
  });

  it('handles Dizzy Faint + Cheer-Revive, bomb ally heal, and charged-bomb revive', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T02:20:00Z'));

    const srv = bootCombatServer();
    const userA: AuthUser = { ...TEST_USER, id: 'faint-hero-a', username: 'TankA' };
    const userB: AuthUser = { ...TEST_USER, id: 'mender-hero-b', username: 'MenderB' };
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const connA = srv.roomManager.addPlayer(userA, (m) => inboxA.push(m));
    const connB = srv.roomManager.addPlayer(userB, (m) => inboxB.push(m));
    srv.roomManager.handleClientRawMessage(connB, JSON.stringify({ type: 'combat_set_build', ...SWORD_BOMB_BUILD }));

    // connA enters lantern-grove next to lantern-stag (600, 530); connB waits in sunbeam-plaza
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 560, spawnY: 530 })
    );
    const grove = srv.roomManager.getRoom('lantern-grove');

    // Advance combat ticks until enemy telegraphs knock connA to 0 HP (Dizzy Faint)
    for (let step = 0; step < 120; step += 1) {
      const pA = latestCombatState(inboxA)?.players.find((p) => p.connectionId === connA);
      if (pA?.fainted) break;
      vi.advanceTimersByTime(250);
      grove.tickCombat(250, Date.now());
    }

    const faintedA = latestCombatState(inboxA)!.players.find((p) => p.connectionId === connA)!;
    expect(faintedA.fainted).toBe(true);
    expect(faintedA.hp).toBe(0);

    // connB enters within the revive radius and cheers connA back up: a channel of reviveChannelMs (#189)
    const posA = grove.getClient(connA)!.player;
    const cheerSpawnY = posA.y - Math.min(50, COMBAT_TUNING.dungeonRun.reviveRadiusPx - 10);
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({
        type: 'switch_room',
        roomId: 'lantern-grove',
        spawnX: posA.x,
        spawnY: cheerSpawnY,
      })
    );

    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'combat_cheer_revive', targetId: connA })
    );
    vi.advanceTimersByTime(COMBAT_TUNING.dungeonRun.reviveChannelMs);
    grove.tickCombat(16, Date.now());

    const revivedA = latestCombatState(inboxA)!.players.find((p) => p.connectionId === connA)!;
    expect(revivedA.fainted).toBe(false);
    expect(revivedA.hp).toBeGreaterThan(0);
    expect(revivedA.hp).toBeLessThan(revivedA.maxHp);
    expect(collectVfx(inboxA).some((v) => v.kind === 'revive')).toBe(true);

    // connB swaps to hearth-mender (bomb) and plants a bomb on connA -> heals ally on detonation
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'combat_stance', stance: 'hearth-mender' })
    );
    inboxA.length = 0;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'combat_attack', aimX: posA.x, aimY: posA.y })
    );
    vi.advanceTimersByTime(BOMB_CONFIG.fuseMs + 50);
    grove.tickCombat(50, Date.now());
    expect(
      collectVfx(inboxA).some((v) => v.kind === 'heal' && v.targetId === connA)
    ).toBe(true);

    // Move connB safely out while connA faints again, then revive connA with a charged bomb
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'sunbeam-plaza', spawnX: 600, spawnY: 500 })
    );
    for (let step = 0; step < 160; step += 1) {
      const pA = latestCombatState(inboxA)?.players.find((p) => p.connectionId === connA);
      if (pA?.fainted) break;
      vi.advanceTimersByTime(250);
      grove.tickCombat(250, Date.now());
    }
    expect(
      latestCombatState(inboxA)!.players.find((p) => p.connectionId === connA)!.fainted
    ).toBe(true);

    const posA2 = grove.getClient(connA)!.player;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({
        type: 'switch_room',
        roomId: 'lantern-grove',
        spawnX: posA2.x,
        spawnY: posA2.y - 60,
      })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'combat_charge_start', aimX: posA2.x, aimY: posA2.y })
    );
    vi.advanceTimersByTime(BOMB_CONFIG.chargeTimeMs + 50);
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'combat_charge_release', aimX: posA2.x, aimY: posA2.y })
    );
    inboxA.length = 0;
    vi.advanceTimersByTime(BOMB_CONFIG.chargeFuseMs + 50);
    grove.tickCombat(50, Date.now());

    const bombRevivedA = latestCombatState(inboxA)!.players.find((p) => p.connectionId === connA)!;
    expect(bombRevivedA.fainted).toBe(false);
    expect(bombRevivedA.hp).toBeGreaterThan(0);
    expect(collectVfx(inboxA).some((v) => v.kind === 'revive')).toBe(true);
  });
  it('gates action-combat inputs: combo chain, cancel floors, perfect-guard rearm, swap cooldown, rate limit', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T02:30:00Z'));

    const srv = bootCombatServer();
    const inbox: ServerMessage[] = [];
    const conn = srv.roomManager.addPlayer(TEST_USER, (m) => inbox.push(m));
    const send = (msg: object) => srv.roomManager.handleClientRawMessage(conn, JSON.stringify(msg));
    const self = () => latestCombatState(inbox)!.players.find((p) => p.connectionId === conn)!;
    const waitForLock = () => vi.advanceTimersByTime(Math.max(0, self().actionLockUntil - Date.now()));
    const aim = { aimX: 600, aimY: 200 };

    // Spawn away from every enemy so nothing interferes
    send({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 600, spawnY: 155 });

    // Sword combo chains 1 -> 2 -> 3 inside the combo window
    for (const step of [1, 2, 3]) {
      waitForLock();
      send({ type: 'combat_attack', ...aim });
      expect(self().comboStep).toBe(step);
    }

    // Shield-cancel cuts finisher recovery down to the floor, never to zero
    const finisherLock = self().actionLockUntil;
    send({ type: 'combat_shield', active: true, ...aim });
    const raisedAt = Date.now();
    expect(self().actionLockUntil).toBe(Math.min(finisherLock, raisedAt + COMBAT_TUNING.cancel.lockFloorMs));
    expect(self().actionLockUntil).toBeGreaterThan(raisedAt);
    send({ type: 'combat_shield', active: false });
    send({ type: 'combat_attack', ...aim });
    expect(self().comboStep).toBe(0);
    vi.advanceTimersByTime(Math.max(COMBAT_TUNING.cancel.lockFloorMs, COMBAT_TUNING.shield.lowerLagMs));
    send({ type: 'combat_attack', ...aim });
    expect(self().comboStep).toBe(1);

    // Perfect guard arms after a rest, but not on an instant re-raise
    vi.advanceTimersByTime(COMBAT_TUNING.shield.perfectGuardRearmMs);
    send({ type: 'combat_shield', active: true, ...aim });
    expect(self().parryUntil).toBeGreaterThan(Date.now());
    send({ type: 'combat_shield', active: false });
    vi.advanceTimersByTime(SHIELD_CONFIG.perfectGuardWindowMs + 10);
    send({ type: 'combat_shield', active: true, ...aim });
    expect(self().shieldActive).toBe(true);
    expect(self().parryUntil).toBeLessThanOrEqual(Date.now());
    send({ type: 'combat_shield', active: false });

    // Weapon swap has a cooldown and does not skip the blaster reload
    vi.advanceTimersByTime(1000);
    send({ type: 'combat_stance', stance: 'starbow' });
    expect(self().stance).toBe('starbow');
    send({ type: 'combat_stance', stance: 'lantern-blade' });
    expect(self().stance).toBe('starbow');
    for (let i = 0; i < BLASTER_CONFIG.clipSize; i += 1) {
      waitForLock();
      send({ type: 'combat_attack', ...aim });
    }
    expect(self().ammo).toBe(0);
    const reloadEnds = self().reloadingUntil;
    expect(reloadEnds).toBeGreaterThan(Date.now());
    vi.advanceTimersByTime(COMBAT_TUNING.cancel.swapCooldownMs);
    send({ type: 'combat_stance', stance: 'lantern-blade' });
    expect(self().stance).toBe('lantern-blade');
    vi.advanceTimersByTime(COMBAT_TUNING.cancel.swapCooldownMs);
    send({ type: 'combat_stance', stance: 'starbow' });
    expect(self().ammo).toBe(0);
    expect(self().reloadingUntil).toBe(reloadEnds);

    // Combat input spam is capped per client per second
    vi.advanceTimersByTime(2000);
    inbox.length = 0;
    for (let i = 0; i < 80; i += 1) {
      send({ type: 'combat_shield', active: i % 2 === 0, ...aim });
    }
    const forcedStates = inbox.filter((m) => m.type === 'combat_state').length;
    expect(forcedStates).toBeGreaterThan(0);
    expect(forcedStates).toBeLessThanOrEqual(30);
  });

  it('shield rules: lower lag, bump cost/break, bump stagger, raised shield pauses regen', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T02:40:00Z'));

    const srv = bootCombatServer();
    const inbox: ServerMessage[] = [];
    const conn = srv.roomManager.addPlayer(TEST_USER, (m) => inbox.push(m));
    const send = (msg: object) => srv.roomManager.handleClientRawMessage(conn, JSON.stringify(msg));
    const self = () => latestCombatState(inbox)!.players.find((p) => p.connectionId === conn)!;
    const grove = srv.roomManager.getRoom('lantern-grove');
    const runtime = () =>
      (grove.combat as unknown as { players: Map<string, { shieldHp: number }> }).players.get(conn)!;
    const shieldMax = getShieldMaxHp(computeCombatStats(DEFAULT_COMBAT_LOADOUT).spirit);
    const enemyRt = (id: string) =>
      (
        grove.combat as unknown as {
          enemies: Map<string, { poise: number; lastHitAt: number; stunUntil: number; vx: number; vy: number }>;
        }
      ).enemies.get(id)!;

    // Lower lag: away from enemies, lowering the shield blocks attack and charge for lowerLagMs
    send({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 600, spawnY: 155 });
    const aim = { aimX: 600, aimY: 200 };
    send({ type: 'combat_shield', active: true, ...aim });
    send({ type: 'combat_shield', active: false });
    expect(self().actionLockUntil).toBe(Date.now() + COMBAT_TUNING.shield.lowerLagMs);
    send({ type: 'combat_attack', ...aim });
    send({ type: 'combat_charge_start', ...aim });
    expect(self().comboStep).toBe(0);
    expect(self().chargingSince).toBeNull();
    vi.advanceTimersByTime(COMBAT_TUNING.shield.lowerLagMs);
    send({ type: 'combat_attack', ...aim });
    expect(self().comboStep).toBe(1);

    // Raised shield pauses regen; lowered shield regens after the delay
    runtime().shieldHp = shieldMax / 2;
    vi.advanceTimersByTime(1000);
    send({ type: 'combat_shield', active: true, ...aim });
    vi.advanceTimersByTime(SHIELD_CONFIG.regenDelayMs + 500);
    grove.tickCombat(500, Date.now());
    expect(runtime().shieldHp).toBe(shieldMax / 2);
    send({ type: 'combat_shield', active: false });
    grove.tickCombat(500, Date.now());
    expect(runtime().shieldHp).toBeGreaterThan(shieldMax / 2);

    // Critter bump near poise cap: costs shield HP and knocks back, but never breaks poise or clears telegraph
    send({ type: 'switch_room', roomId: 'sunbeam-plaza', spawnX: 600, spawnY: 500 });
    send({ type: 'switch_room', roomId: 'lantern-grove', spawnX: WISP.x - 55, spawnY: WISP.y });
    vi.advanceTimersByTime(SHIELD_CONFIG.bumpCooldownMs + COMBAT_TUNING.shield.perfectGuardRearmMs);
    grove.tickCombat(100, Date.now());
    vi.advanceTimersByTime(alertMsOf('grove-wisp'));
    grove.tickCombat(100, Date.now());
    const wispTell = () =>
      latestCombatState(inbox)!.telegraphs.find((t) => t.casterId === 'grove-wisp-west');
    expect(wispTell()).toBeDefined();
    const hpBefore = self().shieldHp;
    const wisp = enemyRt('grove-wisp-west');
    Object.assign(wisp, {
      poise: COMBAT_TUNING.enemy.poiseCritter - 1,
      lastHitAt: Date.now(),
      stunUntil: 0,
      vx: 0,
      vy: 0,
    });
    send({ type: 'combat_shield', active: true, aimX: WISP.x, aimY: WISP.y });
    expect(collectVfx(inbox).some((v) => v.kind === 'shield_bump')).toBe(true);
    expect(collectVfx(inbox).some((v) => v.kind === 'stagger' && v.targetId === 'grove-wisp-west')).toBe(false);
    expect(wisp.stunUntil).toBe(0);
    expect(wisp.poise).toBe(COMBAT_TUNING.enemy.poiseCritter - 1);
    expect(Math.hypot(wisp.vx, wisp.vy)).toBeGreaterThan(0);
    expect(wispTell()).toBeDefined();
    expect(self().shieldHp).toBeCloseTo(hpBefore - shieldMax * COMBAT_TUNING.shield.bumpShieldCostPct, 0); // snapshot rounds
    send({ type: 'combat_shield', active: false });

    // Miniboss bump: adds no poise break, telegraph survives; full-cost bump breaks the shield
    applyTuningOverrides({ 'tuning.shield.bumpShieldCostPct': 1 });
    try {
      send({ type: 'switch_room', roomId: 'sunbeam-plaza', spawnX: 600, spawnY: 500 });
      send({ type: 'switch_room', roomId: 'lantern-grove', spawnX: STAG.x - 40, spawnY: STAG.y });
      vi.advanceTimersByTime(SHIELD_CONFIG.bumpCooldownMs);
      grove.tickCombat(100, Date.now());
      vi.advanceTimersByTime(alertMsOf('lantern-stag'));
      grove.tickCombat(100, Date.now());
      const stagTell = () =>
        latestCombatState(inbox)!.telegraphs.find((t) => t.casterId === 'grove-stag-boss');
      expect(stagTell()).toBeDefined();
      inbox.length = 0;
      send({ type: 'combat_shield', active: true, aimX: STAG.x, aimY: STAG.y });
      expect(collectVfx(inbox).some((v) => v.kind === 'shield_bump')).toBe(true);
      expect(stagTell()).toBeDefined();
      const stag = latestCombatState(inbox)!.enemies.find((e) => e.id === 'grove-stag-boss')!;
      expect(stag.poise).toBeCloseTo(COMBAT_TUNING.shield.bumpStagger / COMBAT_TUNING.enemy.poiseMiniboss, 2);
      expect(collectVfx(inbox).some((v) => v.kind === 'stagger')).toBe(false);
      expect(collectVfx(inbox).some((v) => v.kind === 'shield_break')).toBe(true);
      expect(self().shieldActive).toBe(false);
      expect(self().shieldBrokenUntil).toBe(Date.now() + SHIELD_CONFIG.brokenDurationMs);
      expect(self().parryUntil).toBe(0);
    } finally {
      resetTuning();
    }
  });

  it('shield bump never triggers enemy poise break even when bumpStagger is tuned non-zero (#185)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T02:45:00Z'));

    expect(COMBAT_TUNING.shield.bumpStagger).toBe(0);

    const srv = bootCombatServer();
    const inbox: ServerMessage[] = [];
    const conn = srv.roomManager.addPlayer(TEST_USER, (m) => inbox.push(m));
    const send = (msg: object) => srv.roomManager.handleClientRawMessage(conn, JSON.stringify(msg));
    const grove = srv.roomManager.getRoom('lantern-grove');
    const enemyRt = (id: string) =>
      (
        grove.combat as unknown as {
          enemies: Map<string, { poise: number; lastHitAt: number; stunUntil: number; vx: number; vy: number }>;
        }
      ).enemies.get(id)!;

    send({ type: 'switch_room', roomId: 'lantern-grove', spawnX: WISP.x - 55, spawnY: WISP.y });
    vi.advanceTimersByTime(SHIELD_CONFIG.bumpCooldownMs + COMBAT_TUNING.shield.perfectGuardRearmMs);
    grove.tickCombat(100, Date.now());

    applyTuningOverrides({ 'tuning.shield.bumpStagger': 50 });
    try {
      const wisp = enemyRt('grove-wisp-west');
      Object.assign(wisp, {
        poise: COMBAT_TUNING.enemy.poiseCritter - 1,
        lastHitAt: Date.now(),
        stunUntil: 0,
        vx: 0,
        vy: 0,
      });
      inbox.length = 0;
      send({ type: 'combat_shield', active: true, aimX: WISP.x, aimY: WISP.y });
      expect(collectVfx(inbox).some((v) => v.kind === 'shield_bump')).toBe(true);
      expect(collectVfx(inbox).some((v) => v.kind === 'stagger' && v.targetId === 'grove-wisp-west')).toBe(false);
      expect(wisp.stunUntil).toBe(0);
      expect(wisp.poise).toBeLessThan(COMBAT_TUNING.enemy.poiseCritter);
      expect(Math.hypot(wisp.vx, wisp.vy)).toBeGreaterThan(0);
    } finally {
      resetTuning();
    }
  });

  it('parry stun, poise and stagger time scale by enemy kind', () => {
    expect(getParryStunMs('critter')).toBeGreaterThan(getParryStunMs('miniboss'));
    expect(getParryStunMs('miniboss')).toBeGreaterThan(getParryStunMs('boss'));
    expect(getParryStunMs('boss')).toBe(COMBAT_TUNING.enemy.parryStunBossMs);
    expect(getPoiseMax('critter')).toBeLessThan(getPoiseMax('miniboss'));
    expect(getPoiseMax('miniboss')).toBeLessThan(getPoiseMax('boss'));
    expect(getStaggerMs('critter')).toBeGreaterThan(getStaggerMs('miniboss'));
    expect(getStaggerMs('miniboss')).toBeGreaterThan(getStaggerMs('boss'));
  });

  it('poise: accumulates, breaks at per-kind max, stuns and clears telegraphs, immunity, decay', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T02:50:00Z'));
    const srv = bootCombatServer();
    const inbox: ServerMessage[] = [];
    const conn = srv.roomManager.addPlayer(TEST_USER, (m) => inbox.push(m));
    srv.roomManager.handleClientRawMessage(
      conn,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 600, spawnY: 155 })
    );
    const grove = srv.roomManager.getRoom('lantern-grove');
    type Engine = {
      enemies: Map<string, { id: string; x: number; y: number; def: { kind: 'critter' | 'miniboss' | 'boss' } }>;
      telegraphs: { casterId: string; casterIsEnemy: boolean }[];
      applyEnemyHit: (...args: unknown[]) => void;
      getSnapshot: (now: number) => CombatSnapshotState;
    };
    const engine = grove.combat as unknown as Engine;
    const stag = engine.enemies.get('grove-stag-boss')!;
    expect(stag.def.kind).toBe('miniboss');
    const max = COMBAT_TUNING.enemy.poiseMiniboss;
    const hit = (stagger: number) =>
      engine.applyEnemyHit(stag, TEST_USER.id, conn, 'lantern-blade', 1, stag.x - 10, stag.y, 0, 0, stagger, false, Date.now());
    const snap = () => engine.getSnapshot(Date.now()).enemies.find((e) => e.id === stag.id)!;
    const fakeTell = () =>
      engine.telegraphs.push({ casterId: stag.id, casterIsEnemy: true } as Engine['telegraphs'][number]);

    // Accumulates below max: no stun, telegraph survives
    fakeTell();
    hit(max - 1);
    expect(snap().poise).toBeCloseTo((max - 1) / max, 2);
    expect(snap().stunUntil).toBeLessThanOrEqual(Date.now());
    expect(engine.telegraphs.some((t) => t.casterId === stag.id)).toBe(true);

    // Reaching max breaks: stun, telegraph cleared, poise reset, immunity set
    inbox.length = 0;
    hit(1);
    const now = Date.now();
    const staggerMs = COMBAT_TUNING.enemy.staggerMsMiniboss;
    expect(snap().stunUntil).toBe(now + staggerMs);
    expect(snap().staggerImmuneUntil).toBe(now + staggerMs + COMBAT_TUNING.enemy.staggerImmuneMs);
    expect(snap().poise).toBe(0);
    expect(engine.telegraphs.some((t) => t.casterId === stag.id)).toBe(false);
    grove.tickCombat(0, Date.now());
    expect(collectVfx(inbox).some((v) => v.kind === 'stagger' && v.targetId === stag.id)).toBe(true);

    // Immunity window: hits add no stagger
    hit(max * 5);
    expect(snap().poise).toBe(0);
    expect(snap().stunUntil).toBe(now + staggerMs);

    // After immunity, poise accumulates again, then decays only after the regen delay
    vi.setSystemTime(snap().staggerImmuneUntil);
    hit(50);
    expect(snap().poise).toBeCloseTo(50 / max, 2);
    vi.advanceTimersByTime(COMBAT_TUNING.enemy.poiseRegenDelayMs);
    expect(snap().poise).toBeCloseTo(50 / max, 2);
    vi.advanceTimersByTime(1000);
    expect(snap().poise).toBeCloseTo((50 - COMBAT_TUNING.enemy.poiseRegenPerSec) / max, 2);
    vi.advanceTimersByTime(10_000);
    expect(snap().poise).toBe(0);
  });

  it('bomb heals allies but not its owner; one active bomb', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T03:00:00Z'));
    const srv = bootCombatServer();
    const userA: AuthUser = { ...TEST_USER, id: 'bomb-owner-a', username: 'OwnerA' };
    const userB: AuthUser = { ...TEST_USER, id: 'bomb-ally-b', username: 'AllyB' };
    const inboxA: ServerMessage[] = [];
    const connA = srv.roomManager.addPlayer(userA, (m) => inboxA.push(m));
    const connB = srv.roomManager.addPlayer(userB, () => {});
    const sendA = (msg: object) => srv.roomManager.handleClientRawMessage(connA, JSON.stringify(msg));
    sendA({ type: 'combat_set_build', ...SWORD_BOMB_BUILD });
    sendA({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 600, spawnY: 155 });
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 640, spawnY: 155 })
    );
    const grove = srv.roomManager.getRoom('lantern-grove');
    const rt = (id: string) =>
      (grove.combat as unknown as { players: Map<string, { hp: number; maxHp: number }> }).players.get(id)!;
    rt(connA).hp = 50;
    rt(connB).hp = 50; // below max so a heal shows its full value
    sendA({ type: 'combat_stance', stance: 'hearth-mender' });
    sendA({ type: 'combat_attack', aimX: 640, aimY: 155 });
    expect(latestCombatState(inboxA)!.bombs.filter((b) => b.ownerId === connA)).toHaveLength(1);
    vi.advanceTimersByTime(BOMB_CONFIG.placeCooldownMs + 10);
    sendA({ type: 'combat_attack', aimX: 640, aimY: 155 });
    expect(latestCombatState(inboxA)!.bombs.filter((b) => b.ownerId === connA)).toHaveLength(1);

    inboxA.length = 0;
    vi.advanceTimersByTime(BOMB_CONFIG.fuseMs);
    grove.tickCombat(50, Date.now());
    const heals = collectVfx(inboxA).filter((v) => v.kind === 'heal');
    expect(heals.some((v) => v.targetId === connB)).toBe(true);
    expect(heals.some((v) => v.targetId === connA)).toBe(false);
    expect(heals.find((v) => v.targetId === connB)!.value).toBeGreaterThanOrEqual(BOMB_CONFIG.allyHeal);
  });

  it('hits-to-kill readout lands on the difficulty targets at defaults', () => {
    const rows = new Map(computeEnemyTtk().map((r) => [r.id, r]));
    for (const [id, def] of Object.entries(ENEMY_DEFS)) {
      const hits = rows.get(id)!.hits;
      const [lo, hi] = def.kind === 'critter' ? [5, 7] : def.kind === 'miniboss' ? [18, 22] : [35, 45];
      expect(hits, id).toBeGreaterThanOrEqual(lo);
      expect(hits, id).toBeLessThanOrEqual(hi);
    }
    for (const [id, def] of Object.entries(ENEMY_DEFS)) {
      const row = rows.get(id)!;
      const poise = getPoiseMax(def.kind);
      let acc = 0;
      for (let i = 0; i < row.swordHitsToStagger; i += 1) acc += SWORD_COMBO_STEPS[i % 3]!.stagger;
      expect(acc, id).toBeGreaterThanOrEqual(poise);
      expect(acc - SWORD_COMBO_STEPS[(row.swordHitsToStagger - 1) % 3]!.stagger, id).toBeLessThan(poise);
      expect(row.bombsToStagger, id).toBe(Math.ceil(poise / COMBAT_TUNING.bomb.stagger));
    }
    const wisp = rows.get('grove-wisp')!;
    expect([wisp.swordHitsToStagger, wisp.bombsToStagger]).toEqual([3, 3]);
    const starterHp = computeCombatStats(DEFAULT_COMBAT_LOADOUT).maxHp;
    expect(wisp.abilities).toEqual([
      { name: 'Wisp Bolt', pct: Math.round((16 / starterHp) * 100) },
    ]);
  });
  // --- P3.4 Two-weapon builds & weapon abilities ---

  type AbilityPlayerRt = {
    hp: number;
    maxHp: number;
    ammo: number;
    reloadingUntil: number;
    actionLockUntil: number;
    shieldActive: boolean;
    parryUntil: number;
    lastPerfectGuardAt: number;
    loadout: CombatLoadout;
  };
  type AbilityEnemyRt = {
    id: string;
    x: number;
    y: number;
    vx: number;
    vy: number;
    hp: number;
    maxHp: number;
    poise: number;
    lastHitAt: number;
    stunUntil: number;
    staggerImmuneUntil: number;
    markedUntil: number;
    alive: boolean;
  };
  type AbilityEngine = {
    players: Map<string, AbilityPlayerRt>;
    enemies: Map<string, AbilityEnemyRt>;
    castWeaponAbility: (conn: string, slot: 0 | 1, aimX: number, aimY: number, now?: number, nonce?: string) => boolean;
    applyEnemyHit: (...args: unknown[]) => void;
    applyDamageToPlayer: (...args: unknown[]) => boolean;
    setShield: (conn: string, active: boolean, aimX?: number, aimY?: number, now?: number) => boolean;
    getSnapshot: (now: number) => CombatSnapshotState;
  };

  const BOMB_STAFF_BUILD = (abilities: [string | null, string | null]): CombatBuild => ({
    weapons: ['starbow', 'hearth-mender'],
    abilities: { ...createDefaultCombatBuild().abilities, 'hearth-mender': abilities },
  });

  it('build model: default build, ability table, validation, unlocks, knobs, old saves', () => {
    const def = createDefaultCombatBuild();
    expect(def.weapons).toEqual(['lantern-blade', 'starbow']);
    expect(DEFAULT_COMBAT_LOADOUT.build).toEqual(def);
    for (const stance of STANCE_IDS) {
      const options = getWeaponAbilityOptions(stance);
      expect(options.map((o) => o.unlockRank)).toEqual([0, 2, 4]);
      expect(def.abilities[stance]).toEqual([options[0]!.id, null]);
      for (const o of options) {
        expect(o.weapon).toBe(stance);
        expect(o.visual).toBe(o.id);
        expect(TUNING_KNOBS.some((k) => k.path === `weaponAbility.${o.id}.cooldownMs`)).toBe(true);
      }
    }
    expect(Object.keys(WEAPON_ABILITIES)).toHaveLength(STANCE_IDS.length * 3);
    // #203: an empty slot shows + only when an unlocked ability is not slotted yet
    const [first, second] = getWeaponAbilityOptions('lantern-blade');
    expect(hasFreeAbility('lantern-blade', [first!.id, null], {})).toBe(false);
    expect(hasFreeAbility('lantern-blade', [null, null], {})).toBe(true);
    expect(hasFreeAbility('lantern-blade', [first!.id, null], { 'lantern-blade': 1e9 })).toBe(true);
    expect(hasFreeAbility('lantern-blade', [first!.id, second!.id], { 'lantern-blade': 1e9 })).toBe(true);
    expect(TUNING_KNOBS.some((k) => k.path === 'weaponAbility.hunters-mark.markBonus')).toBe(true);

    const noXp = { 'lantern-blade': 0, starbow: 0, 'hearth-mender': 0 };
    const withSword = (slots: [string | null, string | null]): CombatBuild => ({
      ...def,
      abilities: { ...def.abilities, 'lantern-blade': slots },
    });
    expect(validateCombatBuild(def, noXp)).toBeNull();
    expect(validateCombatBuild({ ...def, weapons: ['starbow', 'starbow'] }, noXp)).toBe('Pick 2 different weapons');
    expect(validateCombatBuild(withSword(['roll-reload', null]), noXp)).toBe('Ability belongs to another weapon');
    expect(validateCombatBuild(withSword(['lunge-strike', 'guard-breaker']), noXp)).toBe('Ability locked');
    expect(validateCombatBuild(withSword(['lunge-strike', 'guard-breaker']), { ...noXp, 'lantern-blade': 100 })).toBeNull();
    expect(validateCombatBuild(withSword(['lunge-strike', 'lunge-strike']), noXp)).toBe('Ability already equipped');
    expect(validateCombatBuild(withSword(['nope', null]), noXp)).toBe('Unknown ability');
    expect(validateCombatBuild(withSword([null, null]), noXp)).toBeNull();
    const riposte = WEAPON_ABILITIES['riposte-spin']!;
    expect(isAbilityUnlocked(riposte, { 'lantern-blade': 299 })).toBe(false);
    expect(isAbilityUnlocked(riposte, { 'lantern-blade': 300 })).toBe(true);

    // applyCombatBuild keeps the active weapon inside the build
    expect(applyCombatBuild({ ...DEFAULT_COMBAT_LOADOUT, weaponId: 'starlit-blade' }, def).weaponId).toBe('starlit-blade');
    expect(applyCombatBuild(DEFAULT_COMBAT_LOADOUT, BOMB_STAFF_BUILD(['healing-mist', null])).weaponId).toBe(
      'starbow-starter'
    );

    // A pre-P3.4 save without `build` parses to the default build, active weapon forced into it
    const store = new ProfileStore(':memory:');
    try {
      store.saveCombatLoadout('old-save', DEFAULT_COMBAT_LOADOUT);
      (store as unknown as { db: { prepare: (sql: string) => { run: (...a: unknown[]) => void } } }).db
        .prepare('UPDATE player_combat_progress SET loadout_json = ? WHERE user_id = ?')
        .run(
          JSON.stringify({ weaponId: 'hearth-staff-starter', charmId: 'breeze-talisman', cloakId: 'twilight-cloak' }),
          'old-save'
        );
      const loaded = store.getCombatProgress('old-save').loadout;
      expect(loaded.build).toEqual(def);
      expect(loaded.weaponId).toBe('lantern-blade-starter');
      expect(loaded.charmId).toBe('breeze-talisman');
    } finally {
      store.close();
    }
  });

  it('combat_set_build: validated, rejected in combat rooms, persisted; swaps stay inside the build', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T01:00:00Z'));
    const srv = bootCombatServer();
    const dbFile = path.join(tmpDir!, 'combat.sqlite');
    const inbox: ServerMessage[] = [];
    const conn = srv.roomManager.addPlayer(TEST_USER, (m) => inbox.push(m));
    const send = (msg: object) => srv.roomManager.handleClientRawMessage(conn, JSON.stringify(msg));
    const lastProgress = () =>
      [...inbox].reverse().find((m) => m.type === 'combat_progress') as
        | { type: 'combat_progress'; progress: CombatProgressionState }
        | undefined;
    const lastError = () =>
      ([...inbox].reverse().find((m) => m.type === 'error') as { message: string } | undefined)?.message;

    // Locked option is refused
    send({ type: 'combat_set_build', ...BOMB_STAFF_BUILD(['healing-mist', 'gravity-well']) });
    expect(lastError()).toBe('Ability locked');
    expect(lastProgress()).toBeUndefined();

    // Rank 4 unlocks it; the active sword is outside the new build, so the active weapon moves to the blaster
    srv.profiles.awardCombatMastery(TEST_USER.id, 'hearth-mender', 300);
    const build = BOMB_STAFF_BUILD(['gravity-well', 'sticky-bomb']);
    send({ type: 'combat_set_build', ...build });
    expect(lastProgress()!.progress.loadout.build).toEqual(build);
    expect(lastProgress()!.progress.loadout.weaponId).toBe('starbow-starter');

    // Strict payload: unknown keys are dropped as malformed
    inbox.length = 0;
    send({ type: 'combat_set_build', ...build, extra: 1 });
    expect(lastProgress()).toBeUndefined();

    // Inside a combat room the build is fixed
    const armory = mapProp('lantern-grove', 'grove-armory');
    send({ type: 'switch_room', roomId: 'lantern-grove', spawnX: armory.x - 120, spawnY: armory.y + 5 });
    inbox.length = 0;
    send({ type: 'combat_set_build', ...createDefaultCombatBuild() });
    expect(lastError()).toBe('Build is locked in combat');
    expect(lastProgress()).toBeUndefined();

    // ...except at the grove Armory: the live combat player gets the new build too
    vi.advanceTimersByTime(1000);
    send({ type: 'move', x: armory.x - 20, y: armory.y + 5, facing: 'right' });
    inbox.length = 0;
    send({ type: 'combat_set_build', ...createDefaultCombatBuild() });
    expect(lastError()).toBeUndefined();
    expect(lastProgress()!.progress.loadout.build).toEqual(createDefaultCombatBuild());
    vi.advanceTimersByTime(500);
    send({ type: 'combat_stance', stance: 'lantern-blade' }); // only in the new build
    vi.advanceTimersByTime(100);
    expect(latestCombatState(inbox)!.players.find((p) => p.connectionId === conn)!.stance).toBe('lantern-blade');
    vi.advanceTimersByTime(500);
    send({ type: 'combat_set_build', ...build });
    expect(lastProgress()!.progress.loadout.build).toEqual(build);

    // Swap only between the 2 build weapons
    const self = () => latestCombatState(inbox)!.players.find((p) => p.connectionId === conn)!;
    vi.advanceTimersByTime(1000);
    send({ type: 'combat_stance', stance: 'hearth-mender' });
    expect(self().stance).toBe('hearth-mender');
    vi.advanceTimersByTime(1000);
    send({ type: 'combat_stance', stance: 'lantern-blade' });
    expect(self().stance).toBe('hearth-mender');
    send({ type: 'combat_equip', slot: 'weapon', gearId: 'lantern-blade-starter' });
    expect(self().stance).toBe('hearth-mender');

    await srv.close();
    server = null;
    const reopened = new ProfileStore(dbFile);
    try {
      const persisted = reopened.getCombatProgress(TEST_USER.id).loadout;
      expect(persisted.build).toEqual(build);
      expect(persisted.weaponId).toBe('hearth-staff-starter');
    } finally {
      reopened.close();
    }
  });

  it('castWeaponAbility: action lock, shield, empty slot, per-weapon cooldown that survives a swap, cast VFX', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T01:10:00Z'));
    const srv = bootCombatServer();
    const inbox: ServerMessage[] = [];
    const conn = srv.roomManager.addPlayer(TEST_USER, (m) => inbox.push(m));
    const send = (msg: object) => srv.roomManager.handleClientRawMessage(conn, JSON.stringify(msg));
    send({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 600, spawnY: 155 });
    const grove = srv.roomManager.getRoom('lantern-grove');
    const engine = grove.combat as unknown as AbilityEngine;
    const self = () => latestCombatState(inbox)!.players.find((p) => p.connectionId === conn)!;
    const aim = { aimX: 600, aimY: 300 };

    // Empty E slot
    expect(engine.castWeaponAbility(conn, 1, aim.aimX, aim.aimY, Date.now())).toBe(false);

    // Locked by a sword swing
    send({ type: 'combat_attack', ...aim });
    expect(engine.castWeaponAbility(conn, 0, aim.aimX, aim.aimY, Date.now())).toBe(false);
    vi.advanceTimersByTime(Math.max(0, self().actionLockUntil - Date.now()));

    // Shield raised blocks casting
    vi.advanceTimersByTime(1000);
    send({ type: 'combat_shield', active: true, ...aim });
    expect(engine.castWeaponAbility(conn, 0, aim.aimX, aim.aimY, Date.now())).toBe(false);
    send({ type: 'combat_shield', active: false });
    vi.advanceTimersByTime(COMBAT_TUNING.shield.lowerLagMs);

    // Cast through the socket: lock + cooldown + cast VFX with nonce
    inbox.length = 0;
    const castAt = Date.now();
    send({ type: 'combat_ability', slot: 0, ...aim, castNonce: 'q1' });
    const lunge = WEAPON_ABILITIES['lunge-strike']!;
    const hf = getHasteFactor(computeCombatStats(DEFAULT_COMBAT_LOADOUT).haste, false);
    const timings = getWeaponAbilityTimings(lunge, hf);
    expect(self().actionLockUntil).toBe(castAt + timings.lockMs);
    expect(self().abilityCooldownEndsAt).toEqual([castAt + timings.cooldownMs, 0]);
    expect(
      collectVfx(inbox).some(
        (v) => v.kind === 'cast' && v.visual === 'lunge-strike' && v.castNonce === 'q1' && v.casterId === conn
      )
    ).toBe(true);

    // Own cooldown blocks a recast after the lock ends
    vi.advanceTimersByTime(timings.lockMs);
    expect(engine.castWeaponAbility(conn, 0, aim.aimX, aim.aimY, Date.now())).toBe(false);

    // Swap to the blaster: its own Q is ready; swap back: the sword cooldown kept running
    send({ type: 'combat_stance', stance: 'starbow' });
    expect(self().abilityCooldownEndsAt).toEqual([0, 0]);
    vi.advanceTimersByTime(COMBAT_TUNING.cancel.lockFloorMs);
    expect(engine.castWeaponAbility(conn, 0, aim.aimX, aim.aimY, Date.now())).toBe(true);
    vi.advanceTimersByTime(1000);
    send({ type: 'combat_stance', stance: 'lantern-blade' });
    expect(self().abilityCooldownEndsAt[0]).toBe(castAt + timings.cooldownMs);
    vi.advanceTimersByTime(COMBAT_TUNING.cancel.lockFloorMs);
    expect(engine.castWeaponAbility(conn, 0, aim.aimX, aim.aimY, Date.now())).toBe(false);
    vi.setSystemTime(castAt + timings.cooldownMs);
    expect(engine.castWeaponAbility(conn, 0, aim.aimX, aim.aimY, Date.now())).toBe(true);
  });

  it('each of the 9 weapon abilities does its job', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T01:20:00Z'));
    const srv = bootCombatServer();
    const allyUser: AuthUser = { ...TEST_USER, id: 'ability-ally', username: 'Ally' };
    const inbox: ServerMessage[] = [];
    const conn = srv.roomManager.addPlayer(TEST_USER, (m) => inbox.push(m));
    const ally = srv.roomManager.addPlayer(allyUser, () => {});
    srv.roomManager.handleClientRawMessage(
      conn,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 255, spawnY: 310 })
    );
    const grove = srv.roomManager.getRoom('lantern-grove');
    const engine = grove.combat as unknown as AbilityEngine;
    const rt = () => engine.players.get(conn)!;
    const pos = () => grove.getClient(conn)!.player;
    const wisp = engine.enemies.get('grove-wisp-west')!;
    const place = (x: number, y: number) => Object.assign(pos(), { x, y });
    const freshWisp = () =>
      Object.assign(wisp, {
        x: 310, y: 310, vx: 0, vy: 0, hp: wisp.maxHp, poise: 0, lastHitAt: 0,
        stunUntil: 0, staggerImmuneUntil: 0, markedUntil: 0, alive: true,
      });
    const equip = (id: string) => {
      const a = WEAPON_ABILITIES[id]!;
      const other = a.weapon === 'lantern-blade' ? 'starbow' : 'lantern-blade';
      const base = createDefaultCombatBuild();
      rt().loadout = applyCombatBuild(
        { ...rt().loadout, weaponId: getDefaultWeaponForStance(a.weapon).id },
        { weapons: [a.weapon, other], abilities: { ...base.abilities, [a.weapon]: [id, null] } }
      );
    };
    const cast = (id: string, aimX: number, aimY: number) => {
      vi.advanceTimersByTime(20_000); // clears every cooldown, lock and poise decay
      equip(id);
      freshWisp();
      return engine.castWeaponAbility(conn, 0, aimX, aimY, Date.now());
    };
    const dealt = () => wisp.maxHp - wisp.hp;

    // Lunge Strike: dashes and hits along the path
    place(200, 310);
    expect(cast('lunge-strike', 310, 310)).toBe(true);
    expect(pos().x).toBeGreaterThan(300);
    expect(dealt()).toBeGreaterThan(0);
    expect(wisp.poise).toBe(WEAPON_ABILITIES['lunge-strike']!.stagger);

    // Guard Breaker: low damage, enough stagger to break a critter
    place(255, 310);
    expect(cast('guard-breaker', 310, 310)).toBe(true);
    expect(dealt()).toBeGreaterThan(0);
    expect(wisp.stunUntil).toBeGreaterThan(Date.now());

    // Scatter Shot: cone damage, stagger and knockback away from the caster
    expect(cast('scatter-shot', 310, 310)).toBe(true);
    expect(dealt()).toBeGreaterThan(0);
    expect(wisp.poise).toBe(WEAPON_ABILITIES['scatter-shot']!.stagger);
    expect(wisp.vx).toBeGreaterThan(0);

    // Empties the clip with real bolts; abilities then cast during the auto-reload (#89)
    const emptyClip = () => {
      for (let i = 0; i < BLASTER_CONFIG.clipSize; i++) {
        vi.advanceTimersByTime(1000);
        expect(engine.attackPrimary(conn, 900, 900, Date.now())).toBe(true);
      }
      expect(rt().ammo).toBe(0);
      expect(rt().reloadingUntil).toBeGreaterThan(Date.now());
      vi.advanceTimersByTime(getShotCooldownMs(1));
    };

    // Scatter Shot right after the last bolt: casts, hits, goes on cooldown
    place(255, 310);
    vi.advanceTimersByTime(20_000);
    equip('scatter-shot');
    emptyClip();
    freshWisp();
    expect(engine.castWeaponAbility(conn, 0, 310, 310, Date.now())).toBe(true);
    expect(dealt()).toBeGreaterThan(0);

    // Roll Reload: moves, refills the clip mid-reload, and the next bolt fires after the roll lock
    place(600, 155);
    vi.advanceTimersByTime(20_000);
    equip('roll-reload');
    emptyClip();
    expect(engine.castWeaponAbility(conn, 0, 900, 155, Date.now())).toBe(true);
    expect(rt().ammo).toBe(BLASTER_CONFIG.clipSize);
    expect(rt().reloadingUntil).toBe(0);
    expect(pos().x).toBeGreaterThan(660);
    vi.setSystemTime(rt().actionLockUntil);
    expect(engine.attackPrimary(conn, 900, 155, Date.now())).toBe(true);

    // Hunter's Mark: needs a target; a cursor near (not on the line to) the enemy snaps to it (#89)
    place(100, 310);
    expect(cast('hunters-mark', 100, 0)).toBe(false);
    const snapAim = { x: 310, y: 310 + COMBAT_TUNING.global.targetSnapRadius * 0.8 };
    const offLine = !isPointInAbilityShape(
      WEAPON_ABILITIES['hunters-mark']!, 100, 310, Math.atan2(snapAim.y - 310, snapAim.x - 100), 310, 310, wisp.def.radius
    );
    expect(offLine).toBe(true);
    expect(engine.castWeaponAbility(conn, 0, snapAim.x, snapAim.y, Date.now())).toBe(true);
    expect(wisp.markedUntil).toBe(Date.now() + WEAPON_ABILITIES['hunters-mark']!.durationMs!);
    const hit = () => engine.applyEnemyHit(wisp, 'x', 'x', 'starbow', 40, 300, 310, 0, 0, 0, false, Date.now());
    hit();
    const marked = dealt();
    freshWisp();
    hit();
    const plain = dealt();
    expect(marked).toBe(Math.max(1, Math.round(plain * (1 + WEAPON_ABILITIES['hunters-mark']!.markBonus!))));

    // Riposte Spin: double damage only within the window after a Perfect Guard
    place(255, 310);
    expect(cast('riposte-spin', 310, 310)).toBe(true);
    const normalSpin = dealt();
    vi.advanceTimersByTime(20_000);
    freshWisp();
    const guardAt = Date.now();
    Object.assign(rt(), { shieldActive: true, parryUntil: guardAt + 200 });
    expect(engine.applyDamageToPlayer(rt(), pos(), 10, undefined, guardAt)).toBe(true);
    expect(rt().lastPerfectGuardAt).toBe(guardAt);
    engine.setShield(conn, false, undefined, undefined, guardAt);
    vi.advanceTimersByTime(COMBAT_TUNING.shield.lowerLagMs + 50);
    expect(engine.castWeaponAbility(conn, 0, 310, 310, Date.now())).toBe(true);
    expect(Math.abs(dealt() - normalSpin * WEAPON_ABILITIES['riposte-spin']!.riposteMult!)).toBeLessThanOrEqual(1);
    rt().lastPerfectGuardAt = Date.now() - WEAPON_ABILITIES['riposte-spin']!.riposteWindowMs! - 100;
    expect(cast('riposte-spin', 310, 310)).toBe(true);
    expect(dealt()).toBe(normalSpin);

    // Sticky Bomb: sticks to the enemy, follows it, detonates with high stagger
    expect(cast('sticky-bomb', 310, 310)).toBe(true);
    const bomb = () => engine.getSnapshot(Date.now()).bombs.find((b) => b.attachedTo === wisp.id);
    expect(bomb()).toBeDefined();
    wisp.stunUntil = Date.now() + 60_000; // hold the wisp still for the check
    wisp.x = 340;
    grove.tickCombat(10, Date.now());
    expect(bomb()!.x).toBe(340);
    vi.advanceTimersByTime(WEAPON_ABILITIES['sticky-bomb']!.fuseMs!);
    wisp.stunUntil = 0;
    grove.tickCombat(10, Date.now());
    expect(bomb()).toBeUndefined();
    expect(dealt()).toBeGreaterThan(0);
    expect(wisp.stunUntil).toBeGreaterThan(Date.now()); // poise broken

    // Gravity Well: pulls toward the zone, no damage
    expect(cast('gravity-well', 400, 310)).toBe(true);
    wisp.stunUntil = Date.now() + 60_000;
    expect(engine.getSnapshot(Date.now()).zones.map((z) => z.abilityId)).toEqual(['gravity-well']);
    grove.tickCombat(200, Date.now());
    expect(wisp.x).toBeGreaterThan(310);
    expect(dealt()).toBe(0);

    // Healing Mist: heals allies in the zone over time, never the caster
    vi.advanceTimersByTime(20_000);
    grove.tickCombat(10, Date.now());
    srv.roomManager.handleClientRawMessage(
      ally,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 660, spawnY: 155 })
    );
    place(600, 155);
    equip('healing-mist');
    rt().hp = 50;
    engine.players.get(ally)!.hp = 50;
    expect(engine.castWeaponAbility(conn, 0, 660, 155, Date.now())).toBe(true);
    for (let i = 0; i < 4; i += 1) {
      vi.advanceTimersByTime(500);
      grove.tickCombat(500, Date.now());
    }
    expect(engine.players.get(ally)!.hp).toBeGreaterThan(50);
    expect(rt().hp).toBe(50);
  });

  // --- P3.4 phase 3: Frost Staff, Ember Axe, Chill ---

  type FrostEnemyRt = AbilityEnemyRt & {
    def: (typeof ENEMY_DEFS)[string];
    chill: number;
    frozenUntil: number;
    freezeImmuneUntil: number;
    snareUntil: number;
    snareAmount: number;
    tauntedBy: string | null;
    tauntUntil: number;
    nextCastAt: number;
  };
  type FrostPlayerRt = AbilityPlayerRt & { comboStep: number; bloodthirstHits: number; warCryUntil: number };
  type FrostEngine = Omit<AbilityEngine, 'players' | 'enemies'> & {
    players: Map<string, FrostPlayerRt>;
    enemies: Map<string, FrostEnemyRt>;
    telegraphs: { casterIsEnemy: boolean; casterId: string }[];
    pendingVfx: CombatVfxEvent[];
    addChill: (enemy: FrostEnemyRt, amount: number, now: number) => void;
    attackPrimary: (conn: string, aimX: number, aimY: number, now?: number) => boolean;
    startCharge: (conn: string, aimX: number, aimY: number, now?: number) => boolean;
    releaseCharge: (conn: string, aimX: number, aimY: number, now?: number) => boolean;
  };

  function bootFrostGrove() {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T02:00:00Z'));
    const srv = bootCombatServer();
    const conn = srv.roomManager.addPlayer(TEST_USER, () => {});
    srv.roomManager.handleClientRawMessage(
      conn,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 255, spawnY: 310 })
    );
    const grove = srv.roomManager.getRoom('lantern-grove');
    const engine = grove.combat as unknown as FrostEngine;
    const rt = () => engine.players.get(conn)!;
    const pos = () => grove.getClient(conn)!.player;
    const wisp = engine.enemies.get('grove-wisp-west')!;
    const place = (x: number, y: number) => Object.assign(pos(), { x, y });
    const freshWisp = (x = 310, y = 310) =>
      Object.assign(wisp, {
        x, y, vx: 0, vy: 0, hp: wisp.maxHp, poise: 0, lastHitAt: 0, stunUntil: 0, staggerImmuneUntil: 0,
        markedUntil: 0, alive: true, chill: 0, frozenUntil: 0, freezeImmuneUntil: 0, snareUntil: 0,
        snareAmount: 0, tauntedBy: null, tauntUntil: 0, nextCastAt: Date.now() + 60_000,
      });
    const equip = (stance: 'frost-staff' | 'ember-axe' | 'raven-glaive' | 'cindermaw', ability: string | null = null) => {
      const base = createDefaultCombatBuild();
      rt().loadout = applyCombatBuild(
        { ...rt().loadout, weaponId: getDefaultWeaponForStance(stance).id },
        { weapons: [stance, 'lantern-blade'], abilities: { ...base.abilities, [stance]: [ability, null] } }
      );
    };
    const ready = () => vi.advanceTimersByTime(20_000);
    const hf = () => getHasteFactor(computeCombatStats(rt().loadout).haste, false);
    return { srv, conn, grove, engine, rt, pos, wisp, place, freshWisp, equip, ready, hf };
  }

  it('Chill: builds, decays after the delay, freezes critters, slows bosses, then freeze immunity', () => {
    const { engine, wisp, freshWisp } = bootFrostGrove();
    const e = COMBAT_TUNING.enemy;
    const snapChill = () => engine.getSnapshot(Date.now()).enemies.find((x) => x.id === wisp.id)!.chill;

    freshWisp();
    engine.addChill(wisp, 40, Date.now());
    expect(snapChill()).toBe(0.4);
    vi.advanceTimersByTime(e.chillDecayDelayMs);
    expect(snapChill()).toBe(0.4);
    vi.advanceTimersByTime(1000);
    expect(snapChill()).toBeCloseTo(0.4 - e.chillDecayPerSec / 100, 5);

    // 100 Chill freezes a critter: stun, telegraphs cleared, freeze VFX
    freshWisp();
    engine.telegraphs.push({ casterIsEnemy: true, casterId: wisp.id });
    engine.pendingVfx.length = 0;
    const t0 = Date.now();
    engine.addChill(wisp, 60, t0);
    engine.addChill(wisp, 40, t0);
    expect(wisp.frozenUntil).toBe(t0 + e.freezeMs);
    expect(wisp.stunUntil).toBe(t0 + e.freezeMs);
    expect(wisp.chill).toBe(0);
    expect(engine.telegraphs.some((t) => t.casterId === wisp.id)).toBe(false);
    expect(engine.pendingVfx.some((v) => v.kind === 'freeze' && v.label === 'FROZEN!' && v.targetId === wisp.id)).toBe(true);
    expect(engine.getSnapshot(t0).enemies.find((x) => x.id === wisp.id)!.freezeImmuneUntil).toBe(
      t0 + e.freezeMs + e.freezeImmuneMs
    );

    // Immune: Chill does not build until the immunity ends
    engine.addChill(wisp, 50, t0 + e.freezeMs + 100);
    expect(wisp.chill).toBe(0);
    vi.setSystemTime(t0 + e.freezeMs + e.freezeImmuneMs);
    engine.addChill(wisp, 50, Date.now());
    expect(wisp.chill).toBe(50);

    // Boss: slowed, never frozen
    const critterDef = wisp.def;
    try {
      freshWisp();
      wisp.def = { ...critterDef, kind: 'boss' };
      const t1 = Date.now();
      engine.addChill(wisp, 100, t1);
      expect(wisp.frozenUntil).toBe(0);
      expect(wisp.stunUntil).toBe(0);
      expect(wisp.snareUntil).toBe(t1 + e.freezeMs);
      expect(wisp.snareAmount).toBe(e.bossChillSlow);
      expect(wisp.freezeImmuneUntil).toBe(t1 + e.freezeMs + e.freezeImmuneMs);
    } finally {
      wisp.def = critterDef;
    }
  });

  it('Frost Staff: bolt chills without a clip, orb chills, Nova chills, Glacial Path slows, Shatter hits frozen harder', () => {
    const { engine, grove, conn, rt, wisp, place, freshWisp, equip, ready, hf } = bootFrostGrove();
    const tickFor = (ms: number) => {
      for (let t = 0; t < ms; t += 50) {
        vi.advanceTimersByTime(50);
        grove.tickCombat(50, Date.now());
      }
    };
    place(230, 310);
    equip('frost-staff');
    ready();
    freshWisp();
    const shotAt = Date.now();
    const ammo = rt().ammo;
    expect(engine.attackPrimary(conn, 310, 310, shotAt)).toBe(true);
    expect(rt().actionLockUntil).toBe(shotAt + getStaffShotCooldownMs(hf()));
    expect(rt().ammo).toBe(ammo);
    expect(engine.getSnapshot(shotAt).projectiles[0]!.visual).toBe('frost-bolt');
    wisp.nextCastAt = Date.now() + 60_000;
    tickFor(200);
    expect(wisp.chill).toBe(COMBAT_TUNING.staff.boltChill);
    expect(wisp.poise).toBe(COMBAT_TUNING.staff.boltStagger);

    // Blizzard Orb: charge, release, pierce + burst both chill
    ready();
    freshWisp();
    expect(engine.startCharge(conn, 310, 310, Date.now())).toBe(true);
    vi.advanceTimersByTime(getWeaponChargeTimeMs('frost-staff', computeCombatStats(rt().loadout).haste));
    expect(engine.releaseCharge(conn, 310, 310, Date.now())).toBe(true);
    expect(rt().actionLockUntil).toBe(Date.now() + getChargeRecoveryMs('staff', hf()));
    tickFor(STAFF_CONFIG.orbLifetimeMs + 100);
    expect(wisp.chill).toBe(COMBAT_TUNING.staff.orbChill); // pierced on contact; burst landed past it
    expect(wisp.hp).toBeLessThan(wisp.maxHp);

    // Frost Nova adds its Chill
    ready();
    equip('frost-staff', 'frost-nova');
    freshWisp(280, 310);
    expect(engine.castWeaponAbility(conn, 0, 310, 310, Date.now())).toBe(true);
    expect(wisp.chill).toBe(WEAPON_ABILITIES['frost-nova']!.chill);

    // Glacial Path: zone slows enemies inside
    ready();
    grove.tickCombat(10, Date.now());
    equip('frost-staff', 'glacial-path');
    freshWisp();
    wisp.stunUntil = Date.now() + 60_000;
    expect(engine.castWeaponAbility(conn, 0, 310, 310, Date.now())).toBe(true);
    expect(engine.getSnapshot(Date.now()).zones.map((z) => z.abilityId)).toEqual(['glacial-path']);
    grove.tickCombat(50, Date.now());
    expect(wisp.snareUntil).toBeGreaterThan(Date.now());
    expect(wisp.snareAmount).toBe(WEAPON_ABILITIES['glacial-path']!.slowAmount);

    // Shatter: 2.5x only on Frozen enemies
    ready();
    grove.tickCombat(10, Date.now());
    equip('frost-staff', 'shatter');
    freshWisp(280, 310);
    wisp.hp = 10_000;
    expect(engine.castWeaponAbility(conn, 0, 310, 310, Date.now())).toBe(true);
    const plain = 10_000 - wisp.hp;
    ready();
    freshWisp(280, 310);
    wisp.hp = 10_000;
    Object.assign(wisp, { frozenUntil: Date.now() + 1000, stunUntil: Date.now() + 1000 });
    expect(engine.castWeaponAbility(conn, 0, 310, 310, Date.now())).toBe(true);
    expect(Math.abs(10_000 - wisp.hp - plain * WEAPON_ABILITIES.shatter!.shatterMult!)).toBeLessThanOrEqual(1);
  });

  it('Ember Axe: 2-step cleave, Steadfast only during the swing, Earthsplitter line hit', () => {
    const { engine, conn, rt, pos, wisp, place, freshWisp, equip, ready, hf } = bootFrostGrove();
    place(255, 310);
    equip('ember-axe');
    ready();
    freshWisp();
    wisp.hp = 10_000;
    const t0 = Date.now();
    expect(engine.attackPrimary(conn, 310, 310, t0)).toBe(true);
    expect(rt().comboStep).toBe(1);
    expect(rt().actionLockUntil).toBe(t0 + getAxeStepRecoveryMs(1, hf()));
    expect(10_000 - wisp.hp).toBe(scalePlayerDamage(AXE_COMBO_STEPS[0].damage, computeCombatStats(rt().loadout).power));

    // Steadfast: -40% damage taken while the swing is locked; full damage after
    rt().hp = 100;
    expect(engine.applyDamageToPlayer(rt(), pos(), 20, undefined, t0 + 10)).toBe(false);
    const mult = COMBAT_TUNING.global.enemyDamageMult;
    expect(rt().hp).toBe(100 - Math.round(20 * mult * (1 - COMBAT_TUNING.axe.steadfastReduction)));
    expect(engine.getSnapshot(t0).players[0]!.steadfastUntil).toBe(rt().actionLockUntil);

    vi.setSystemTime(rt().actionLockUntil);
    expect(engine.attackPrimary(conn, 310, 310, Date.now())).toBe(true);
    expect(rt().comboStep).toBe(2);
    vi.setSystemTime(rt().actionLockUntil);
    rt().hp = 100;
    engine.applyDamageToPlayer(rt(), pos(), 20, undefined, Date.now());
    expect(rt().hp).toBe(100 - Math.round(20 * mult));
    expect(engine.attackPrimary(conn, 310, 310, Date.now())).toBe(true);
    expect(rt().comboStep).toBe(1); // 2-step combo wraps

    // Earthsplitter: line hit in front, miss off the line
    ready();
    place(130, 310);
    freshWisp();
    expect(engine.startCharge(conn, 310, 310, Date.now())).toBe(true);
    vi.advanceTimersByTime(getWeaponChargeTimeMs('ember-axe', computeCombatStats(rt().loadout).haste));
    expect(engine.releaseCharge(conn, 310, 310, Date.now())).toBe(true);
    expect(wisp.hp).toBeLessThan(wisp.maxHp);
    expect(wisp.stunUntil).toBeGreaterThan(Date.now()); // high stagger breaks a critter
    ready();
    freshWisp(310, 420);
    engine.startCharge(conn, 310, 310, Date.now());
    vi.advanceTimersByTime(getWeaponChargeTimeMs('ember-axe', computeCombatStats(rt().loadout).haste));
    expect(engine.releaseCharge(conn, 310, 310, Date.now())).toBe(true);
    expect(wisp.hp).toBe(wisp.maxHp);
  });

  it('Ember Axe abilities: Leap Slam moves and hits, War Cry taunts, Bloodthirst heals 3 hits', () => {
    const { srv, engine, grove, conn, rt, pos, wisp, place, freshWisp, equip, ready } = bootFrostGrove();

    // Leap Slam: capped leap to the aim point, AoE on landing
    place(200, 310);
    equip('ember-axe', 'leap-slam');
    ready();
    freshWisp(340, 310);
    expect(engine.castWeaponAbility(conn, 0, 330, 310, Date.now())).toBe(true);
    expect(pos().x).toBeCloseTo(330, 0);
    expect(wisp.hp).toBeLessThan(wisp.maxHp);
    place(200, 310);
    ready();
    engine.castWeaponAbility(conn, 0, 900, 310, Date.now());
    expect(pos().x).toBeLessThanOrEqual(200 + WEAPON_ABILITIES['leap-slam']!.dashDistance! + 0.5);

    // War Cry: the wisp chases the caster, not the closer ally; caster takes less damage
    const allyUser: AuthUser = { ...TEST_USER, id: 'axe-ally', username: 'Ally' };
    const ally = srv.roomManager.addPlayer(allyUser, () => {});
    srv.roomManager.handleClientRawMessage(
      ally,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 310, spawnY: 380 })
    );
    Object.assign(grove.getClient(ally)!.player, { x: 310, y: 380 });
    place(310, 170);
    ready();
    equip('ember-axe', 'war-cry');
    freshWisp();
    expect(engine.castWeaponAbility(conn, 0, 310, 310, Date.now())).toBe(true);
    expect(wisp.tauntedBy).toBe(conn);
    expect(wisp.tauntUntil).toBe(Date.now() + WEAPON_ABILITIES['war-cry']!.durationMs!);
    grove.tickCombat(200, Date.now());
    expect(wisp.y).toBeLessThan(310);
    rt().hp = 100;
    vi.setSystemTime(rt().actionLockUntil);
    engine.applyDamageToPlayer(rt(), pos(), 20, undefined, Date.now());
    expect(rt().hp).toBe(
      100 - Math.round(20 * COMBAT_TUNING.global.enemyDamageMult * (1 - WEAPON_ABILITIES['war-cry']!.damageReduction!))
    );

    // Bloodthirst: the next 3 axe hits heal 25% of damage dealt, the 4th does not
    place(255, 310);
    ready();
    equip('ember-axe', 'bloodthirst');
    freshWisp();
    expect(engine.castWeaponAbility(conn, 0, 310, 310, Date.now())).toBe(true);
    expect(rt().bloodthirstHits).toBe(3);
    // a shield bump while holding the axe does not spend a charge
    vi.setSystemTime(Math.max(Date.now(), rt().actionLockUntil));
    freshWisp();
    engine.setShield(conn, true, 310, 310, Date.now());
    expect(wisp.hp).toBeLessThan(wisp.def.maxHp);
    expect(rt().bloodthirstHits).toBe(3);
    engine.setShield(conn, false, undefined, undefined, Date.now());
    const heals: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      vi.setSystemTime(Math.max(Date.now(), rt().actionLockUntil));
      freshWisp();
      wisp.hp = 10_000;
      rt().hp = 20;
      engine.attackPrimary(conn, 310, 310, Date.now());
      const dealt = 10_000 - wisp.hp;
      heals.push(rt().hp - 20);
      if (i < 3) expect(rt().hp - 20).toBe(Math.round(dealt * WEAPON_ABILITIES.bloodthirst!.healPct!));
    }
    expect(heals[3]).toBe(0);
    expect(rt().bloodthirstHits).toBe(0);
  });

  it('Frost Staff and Ember Axe builds: rank-gated abilities, old builds and mastery rows load', () => {
    const noXp = { 'lantern-blade': 0, starbow: 0, 'hearth-mender': 0 };
    const base = createDefaultCombatBuild();
    expect(base.weapons).toEqual(['lantern-blade', 'starbow']);
    const build = (staff: [string | null, string | null], axe: [string | null, string | null]): CombatBuild => ({
      weapons: ['frost-staff', 'ember-axe'],
      abilities: { ...base.abilities, 'frost-staff': staff, 'ember-axe': axe },
    });
    expect(validateCombatBuild(build(['frost-nova', null], ['leap-slam', null]), noXp)).toBeNull();
    expect(validateCombatBuild(build(['frost-nova', 'glacial-path'], ['leap-slam', null]), noXp)).toBe('Ability locked');
    expect(
      validateCombatBuild(build(['frost-nova', 'glacial-path'], ['leap-slam', null]), { ...noXp, 'frost-staff': 100 })
    ).toBeNull();
    expect(validateCombatBuild(build(['shatter', null], ['bloodthirst', null]), { 'frost-staff': 300 })).toBe(
      'Ability locked'
    );
    expect(
      validateCombatBuild(build(['shatter', null], ['bloodthirst', 'war-cry']), { 'frost-staff': 300, 'ember-axe': 300 })
    ).toBeNull();
    expect(validateCombatBuild(build(['leap-slam', null], [null, null]), noXp)).toBe('Ability belongs to another weapon');
    expect(getDefaultWeaponForStance('frost-staff').id).toBe('frost-staff-starter');
    expect(getDefaultWeaponForStance('ember-axe').id).toBe('ember-axe-starter');
    expect(getChargeRecoveryMs('staff', 1)).toBe(COMBAT_TUNING.staff.chargeRecoveryMs);
    expect(getChargeRecoveryMs('axe', 1)).toBe(COMBAT_TUNING.axe.chargeRecoveryMs);
    expect(getWeaponChargeTimeMs('ember-axe', 0)).toBe(COMBAT_TUNING.axe.chargeTimeMs);

    // A pre-staff/axe build (no entries for them) still parses
    const { 'frost-staff': _f, 'ember-axe': _a, 'raven-glaive': _g, ...oldAbilities } = base.abilities;
    const oldBuild = { weapons: ['lantern-blade', 'hearth-mender'], abilities: oldAbilities };
    const parsed = CombatBuildSchema.parse(oldBuild);
    expect(parsed.abilities['frost-staff']).toEqual([null, null]);

    const store = new ProfileStore(':memory:');
    try {
      store.saveCombatLoadout('old-row', DEFAULT_COMBAT_LOADOUT);
      (store as unknown as { db: { prepare: (sql: string) => { run: (...a: unknown[]) => void } } }).db
        .prepare('UPDATE player_combat_progress SET loadout_json = ?, mastery_json = ? WHERE user_id = ?')
        .run(
          JSON.stringify({ ...DEFAULT_COMBAT_LOADOUT, build: oldBuild }),
          JSON.stringify({ 'lantern-blade': 150, starbow: 20 }),
          'old-row'
        );
      const progress = store.getCombatProgress('old-row');
      expect(progress.masteryXp).toEqual({
        'lantern-blade': 150,
        starbow: 20,
        'hearth-mender': 0,
        'frost-staff': 0,
        'ember-axe': 0,
        'raven-glaive': 0,
        cindermaw: 0,
      });
      expect(progress.loadout.build.weapons).toEqual(['lantern-blade', 'hearth-mender']);
      expect(progress.loadout.build.abilities['ember-axe']).toEqual([null, null]);
      expect(progress.loadout.build.abilities['raven-glaive']).toEqual([null, null]);
    } finally {
      store.close();
    }
  });

  type GlaiveExtras = {
    random: () => number;
    broadcast: (m: ServerMessage) => void;
  };
  type GlaivePlayerRt = { dodgeIframeUntil: number; fortuneHits: number; fortuneFace: number };

  function bootGlaiveGrove() {
    const b = bootFrostGrove();
    const ext = b.engine as unknown as GlaiveExtras;
    const vfx: CombatVfxEvent[] = [];
    const orig = ext.broadcast;
    ext.broadcast = (m) => {
      if (m.type === 'combat_vfx') vfx.push(...m.events);
      orig(m);
    };
    const grt = () => b.rt() as unknown as GlaivePlayerRt;
    const power = () => computeCombatStats(b.rt().loadout).power;
    const dmgOf = (base: number, mult = 1) =>
      Math.max(1, Math.round(scalePlayerDamage(base, power()) * mult * COMBAT_TUNING.global.playerDamageMult));
    const next = () => vi.setSystemTime(Math.max(Date.now(), b.rt().actionLockUntil));
    return { ...b, ext, vfx, grt, dmgOf, next };
  }

  it('Raven Glaive: Sweep / Reverse Sweep / Snap Thrust, blade vs haft zones, overlap is blade, thrust always blade', () => {
    const { engine, conn, rt, wisp, place, freshWisp, equip, ready, hf, vfx, dmgOf, next } = bootGlaiveGrove();
    const g = COMBAT_TUNING.glaive;
    const [sweep, reverse, thrust] = GLAIVE_COMBO_STEPS;
    expect(GLAIVE_COMBO_STEPS.map((s) => [s.name, s.sweepDir])).toEqual([
      ['Sweep', 1],
      ['Reverse Sweep', -1],
      ['Snap Thrust', undefined],
    ]);
    expect(sweep.halfAngleDeg * 2).toBe(140);
    expect(thrust.radius).toBeCloseTo(sweep.radius * 1.2, 0);
    expect(sweep.radius).toBeGreaterThan(SWORD_COMBO_STEPS[2].radius);
    place(130, 310);
    equip('raven-glaive');
    ready();
    const r = wisp.def.radius;
    const lastDamage = () => vfx.filter((v) => v.kind === 'damage' && v.targetId === wisp.id).at(-1)!;
    const originX = (step: (typeof GLAIVE_COMBO_STEPS)[number]) => 130 + step.lungeDistance * 0.65;
    const hit = (x: number, y = 310) => {
      next();
      freshWisp(x, y);
      wisp.hp = 10_000;
      expect(engine.attackPrimary(conn, 600, 310, Date.now())).toBe(true);
      return 10_000 - wisp.hp;
    };

    // Sweep, blade band: full damage, step knockback along the hit line
    const t0 = Date.now();
    expect(hit(originX(sweep) + sweep.radius * 0.85)).toBe(dmgOf(sweep.damage));
    expect(rt().comboStep).toBe(1);
    expect(rt().actionLockUntil).toBe(t0 + getGlaiveStepRecoveryMs(1, hf()));
    expect(lastDamage().zone).toBe('blade');
    expect(wisp.poise).toBeCloseTo(sweep.stagger, 5);
    const bladeSpeed = Math.hypot(wisp.vx, wisp.vy);
    expect(bladeSpeed).toBeGreaterThan(0);

    // Reverse Sweep, haft band off-axis: weak hit, stronger push radially outward from the player
    const a = (50 * Math.PI) / 180;
    const hx = 130 + Math.cos(a) * 40;
    const hy = 310 + Math.sin(a) * 40;
    expect(hit(hx, hy)).toBe(dmgOf(reverse.damage, g.haftDamageMult));
    expect(rt().comboStep).toBe(2);
    expect(lastDamage().zone).toBe('haft');
    expect(wisp.poise).toBeCloseTo(reverse.stagger * g.haftStaggerMult, 5);
    expect(lastDamage().dx).toBeCloseTo(Math.cos(a), 1);
    expect(lastDamage().dy).toBeCloseTo(Math.sin(a), 1);
    expect(Math.atan2(wisp.vy, wisp.vx)).toBeCloseTo(a, 5);
    expect(Math.hypot(wisp.vx, wisp.vy)).toBeGreaterThan(bladeSpeed);

    // Snap Thrust past the sweep reach: blade
    expect(hit(originX(thrust) + sweep.radius + r + 10)).toBe(dmgOf(thrust.damage));
    expect(rt().comboStep).toBe(3);
    expect(lastDamage().zone).toBe('blade');

    // Wraps to Sweep; a circle that straddles the inner edge resolves as blade
    const innerEdge = (1 - g.bladeFrac) * sweep.radius;
    expect(hit(originX(sweep) + innerEdge - r / 2)).toBe(dmgOf(sweep.damage));
    expect(rt().comboStep).toBe(1);
    expect(lastDamage().zone).toBe('blade');
    // Just inside the inner edge: haft
    hit(originX(reverse) + innerEdge - r - 2);
    expect(lastDamage().zone).toBe('haft');

    // Snap Thrust point-blank: still blade
    expect(hit(originX(thrust) + 20)).toBe(dmgOf(thrust.damage));
    expect(lastDamage().zone).toBe('blade');
  });

  it('Raven Glaive: Sliding-Grip Lunge fires inside the dodge window only, moves the player and resets the combo', () => {
    const { engine, conn, rt, pos, wisp, place, freshWisp, equip, ready, hf, vfx, dmgOf } = bootGlaiveGrove();
    const g = COMBAT_TUNING.glaive;
    const dodge = (engine as unknown as { dodgeRoll: (c: string, x: number, y: number, now?: number) => boolean }).dodgeRoll;
    place(130, 310);
    equip('raven-glaive');
    ready();
    expect(dodge.call(engine, conn, 1, 0, Date.now())).toBe(true);
    const afterDodge = pos().x;
    vi.advanceTimersByTime(getGlaiveDashAttackWindowMs());
    freshWisp(afterDodge + g.dashLungeDistance + 100, 310);
    const t0 = Date.now();
    expect(engine.attackPrimary(conn, 900, 310, t0)).toBe(true);
    expect(pos().x).toBeCloseTo(afterDodge + g.dashLungeDistance, 0);
    expect(vfx.some((v) => v.visual === 'glaive-dash')).toBe(true);
    expect(wisp.maxHp - wisp.hp).toBe(dmgOf(g.dashDamage));
    expect(vfx.filter((v) => v.kind === 'damage').at(-1)!.zone).toBe('blade');
    expect(rt().comboStep).toBe(0);
    expect(rt().actionLockUntil).toBe(t0 + getGlaiveDashRecoveryMs(hf()));

    // One lunge per dodge; after the window the attack is a plain Sweep with no move
    ready();
    place(130, 310);
    expect(dodge.call(engine, conn, 1, 0, Date.now())).toBe(true);
    const x0 = pos().x;
    vi.advanceTimersByTime(getGlaiveDashAttackWindowMs() + 1);
    expect(engine.attackPrimary(conn, 900, 310, Date.now())).toBe(true);
    expect(pos().x).toBe(x0);
    expect(rt().comboStep).toBe(1);
  });

  it('Raven Glaive: Butt-End Shove has a short charge, pushes, stuns and interrupts (bosses: stun only)', () => {
    const { engine, conn, rt, wisp, place, freshWisp, equip, ready, hf, vfx, dmgOf } = bootGlaiveGrove();
    const g = COMBAT_TUNING.glaive;
    expect(getWeaponChargeTimeMs('raven-glaive', 0)).toBe(g.chargeTimeMs);
    expect(getWeaponChargeTimeMs('raven-glaive', 0)).toBeLessThan(420);
    expect(getWeaponChargeTimeMs('lantern-blade', 1000)).toBe(420); // other weapons keep the 420ms floor
    place(300, 310);
    equip('raven-glaive');
    const release = () => {
      ready();
      expect(engine.startCharge(conn, 400, 310, Date.now())).toBe(true);
      vi.advanceTimersByTime(getWeaponChargeTimeMs('raven-glaive', computeCombatStats(rt().loadout).haste));
      expect(engine.releaseCharge(conn, 400, 310, Date.now())).toBe(true);
    };
    freshWisp(360, 310);
    engine.telegraphs.push({ casterIsEnemy: true, casterId: wisp.id });
    release();
    const t = Date.now();
    expect(rt().actionLockUntil).toBe(t + getChargeRecoveryMs('glaive', hf()));
    expect(vfx.some((v) => v.visual === 'glaive-shove')).toBe(true);
    expect(wisp.maxHp - wisp.hp).toBe(dmgOf(g.chargeDamage));
    expect(wisp.vx).toBeGreaterThan(0);
    expect(wisp.stunUntil).toBe(t + Math.round(getParryStunMs('critter') * g.shoveStunMult));
    expect(engine.telegraphs.some((x) => x.casterId === wisp.id)).toBe(false);

    // Out of the short radius: untouched
    freshWisp(300 + g.chargeRadius + wisp.def.radius + 10, 310);
    release();
    expect(wisp.hp).toBe(wisp.maxHp);

    const critterDef = wisp.def;
    try {
      freshWisp(360, 310);
      wisp.def = { ...critterDef, kind: 'boss' };
      engine.telegraphs.push({ casterIsEnemy: true, casterId: wisp.id });
      release();
      expect(wisp.stunUntil).toBe(Date.now() + Math.round(getParryStunMs('boss') * g.shoveStunMult));
      expect(engine.telegraphs.some((x) => x.casterId === wisp.id)).toBe(true);
    } finally {
      wisp.def = critterDef;
      engine.telegraphs.length = 0;
    }
  });

  it('Raven Glaive abilities: Pole Vault moves, caps and grants i-frames; Raven Call ticks and marks', () => {
    const { engine, grove, conn, rt, pos, wisp, place, freshWisp, equip, ready, grt, dmgOf } = bootGlaiveGrove();
    const vault = WEAPON_ABILITIES['pole-vault']!;
    place(200, 310);
    equip('raven-glaive', 'pole-vault');
    ready();
    freshWisp(900, 900);
    const t0 = Date.now();
    expect(engine.castWeaponAbility(conn, 0, 300, 310, t0)).toBe(true);
    expect(pos().x).toBeCloseTo(300, 0);
    expect(grt().dodgeIframeUntil).toBe(t0 + vault.durationMs!);
    rt().hp = 100;
    expect(engine.applyDamageToPlayer(rt(), pos(), 20, undefined, t0 + 10)).toBe(true);
    expect(rt().hp).toBe(100);
    expect(engine.applyDamageToPlayer(rt(), pos(), 20, undefined, t0 + vault.durationMs!)).toBe(false);
    expect(rt().hp).toBeLessThan(100);
    place(200, 310);
    ready();
    expect(engine.castWeaponAbility(conn, 0, 900, 310, Date.now())).toBe(true);
    expect(pos().x).toBeLessThanOrEqual(200 + vault.dashDistance! + 0.5);

    // Raven Call: zone ticks damage and marks enemies inside
    const raven = WEAPON_ABILITIES['raven-call']!;
    place(230, 310);
    ready();
    grove.tickCombat(10, Date.now());
    equip('raven-glaive', 'raven-call');
    freshWisp();
    wisp.stunUntil = Date.now() + 60_000;
    expect(engine.castWeaponAbility(conn, 0, 310, 310, Date.now())).toBe(true);
    expect(engine.getSnapshot(Date.now()).zones.map((z) => z.abilityId)).toEqual(['raven-call']);
    grove.tickCombat(50, Date.now());
    expect(wisp.maxHp - wisp.hp).toBe(dmgOf(raven.effects[0]!.amount));
    expect(wisp.markedUntil).toBe(Date.now() + raven.markMs!);
    const afterFirst = wisp.hp;
    vi.advanceTimersByTime(raven.tickMs!);
    grove.tickCombat(50, Date.now());
    expect(afterFirst - wisp.hp).toBe(
      dmgOf(raven.effects[0]!.amount, 1 + WEAPON_ABILITIES['hunters-mark']!.markBonus!)
    );
    vi.advanceTimersByTime(raven.durationMs!);
    grove.tickCombat(50, Date.now());
    expect(engine.getSnapshot(Date.now()).zones).toEqual([]);
  });

  it("Raven Glaive: Fortune's Roll multiplies exactly the next 3 glaive hits by the rolled face", () => {
    const { engine, ext, conn, rt, wisp, place, freshWisp, equip, ready, grt, vfx, dmgOf, next } = bootGlaiveGrove();
    place(255, 310);
    equip('raven-glaive', 'fortunes-roll');
    ready();
    freshWisp(900, 900);
    ext.random = () => 0.99;
    expect(engine.castWeaponAbility(conn, 0, 310, 310, Date.now())).toBe(true);
    expect(grt().fortuneHits).toBe(3);
    const snap = engine.getSnapshot(Date.now()).players[0]!;
    expect([snap.fortuneHits, snap.fortuneFace]).toEqual([3, 6]);
    expect(vfx.find((v) => v.visual === 'fortunes-roll')!.value).toBe(6);
    const mult = COMBAT_TUNING.glaive.fortuneMults[5]!;
    for (let i = 0; i < 4; i += 1) {
      next();
      freshWisp(375, 310); // blade band for all 3 steps
      wisp.hp = 10_000;
      engine.attackPrimary(conn, 400, 310, Date.now());
      expect(10_000 - wisp.hp).toBe(dmgOf(GLAIVE_COMBO_STEPS[i % 3]!.damage, i < 3 ? mult : 1));
    }
    expect(grt().fortuneHits).toBe(0);

    ready();
    ext.random = () => 0;
    expect(engine.castWeaponAbility(conn, 0, 310, 310, Date.now())).toBe(true);
    expect(grt().fortuneFace).toBe(1);
  });

  it("Raven Glaive: Fortune's Roll never lowers damage and spends one charge per swing, however many it hits (#202)", () => {
    const { engine, ext, conn, wisp, place, equip, ready, grt } = bootGlaiveGrove();
    expect(Math.min(...COMBAT_TUNING.glaive.fortuneMults)).toBeGreaterThanOrEqual(1);
    place(255, 310);
    equip('raven-glaive', 'fortunes-roll');
    ready();
    ext.random = () => 0.99;
    expect(engine.castWeaponAbility(conn, 0, 310, 310, Date.now())).toBe(true);
    const charges = grt().fortuneHits;
    const priv = engine as unknown as {
      players: Map<string, { userId: string }>;
      applyEnemyHit(e: unknown, u: string, c: string, s: string, d: number, x: number, y: number, a: number, k: number, st: number, cr: boolean, now: number): void;
    };
    const hit = (now: number) => {
      wisp.hp = 10_000;
      priv.applyEnemyHit(wisp, priv.players.get(conn)!.userId, conn, 'raven-glaive', 100, wisp.x, wisp.y, 0, 0, 0, false, now);
      return 10_000 - wisp.hp;
    };
    const now = Date.now();
    const boosted = hit(now);
    // A second target of the same swing: same boost, no extra charge
    expect(hit(now)).toBe(boosted);
    expect(grt().fortuneHits).toBe(charges - 1);
    hit(now + 400);
    expect(grt().fortuneHits).toBe(charges - 2);
  });

  type HammerRt = { heat: number; heatUntil: number; braceUntil: number };

  it('Cindermaw: Drag Cleave -> Overhead Slam core + ring, Heat builds, full Heat breathes fire and resets', () => {
    const { engine, conn, rt, wisp, place, freshWisp, equip, ready, hf, vfx, dmgOf, next } = bootGlaiveGrove();
    const h = COMBAT_TUNING.hammer;
    const hrt = () => rt() as unknown as HammerRt;
    const [cleave, slam] = HAMMER_COMBO_STEPS;
    place(130, 310);
    equip('cindermaw');
    ready();
    const heat = () => engine.getSnapshot(Date.now()).players.find((p) => p.connectionId === conn)!.heat;
    const swing = (x: number, y = 310) => {
      next();
      freshWisp(x, y);
      wisp.hp = 10_000;
      expect(engine.attackPrimary(conn, 600, 310, Date.now())).toBe(true);
      return 10_000 - wisp.hp;
    };
    const slamX = 130 + slam.lungeDistance * 0.65 + slam.radius - h.slamCoreRadius;

    // Cleave: wide arc, +1 Heat
    const t0 = Date.now();
    expect(swing(200)).toBe(dmgOf(cleave.damage));
    expect(rt().actionLockUntil).toBe(t0 + getHammerStepRecoveryMs(1, hf()));
    expect(heat()).toBe(1);
    // Slam core: full damage and poise, +1 Heat
    expect(swing(slamX)).toBe(dmgOf(slam.damage));
    expect(slam.stagger).toBeGreaterThanOrEqual(getPoiseMax('critter'));
    expect(wisp.stunUntil).toBeGreaterThan(Date.now()); // one slam staggers a critter
    expect(rt().comboStep).toBe(2);
    expect(heat()).toBe(2);
    // Combo wraps to Cleave; a miss adds no Heat
    expect(swing(900, 900)).toBe(0);
    expect(rt().comboStep).toBe(1);
    expect(heat()).toBe(2);
    // Slam ring (outside the core): ring damage, pushed outward from the impact, no Heat
    expect(swing(slamX, 310 + h.slamCoreRadius + wisp.def.radius + 8)).toBe(dmgOf(h.ringDamage));
    expect(wisp.vy).toBeGreaterThan(0);
    expect(heat()).toBe(2);

    // Third landed swing -> full Heat; the next Slam spends it on a breath cone
    expect(swing(200)).toBe(dmgOf(cleave.damage));
    expect(heat()).toBe(h.heatMax);
    vfx.length = 0;
    const far = slamX + h.slamRingRadius + wisp.def.radius + 20;
    expect(swing(far)).toBe(dmgOf(h.breathDamage));
    expect(vfx.some((v) => v.visual === 'cindermaw-breath')).toBe(true);
    expect(heat()).toBe(0);

    // Heat cools after heatDecayMs
    swing(200);
    expect(heat()).toBe(1);
    vi.advanceTimersByTime(h.heatDecayMs);
    expect(heat()).toBe(0);
    expect(hrt().heat).toBe(1); // stored value is stale, the snapshot reads it as cooled
  });

  it('melee windup: the hit lands after windupMs on the tick; the lock covers windup + recovery; shield and dodge drop the raised swing', () => {
    const { engine, conn, rt, wisp, place, freshWisp, equip, ready, hf, vfx, dmgOf, next } = bootGlaiveGrove();
    applyTuningOverrides({ 'config.HAMMER_COMBO_STEPS.0.windupMs': 150, 'config.HAMMER_COMBO_STEPS.1.windupMs': 280 });
    const [cleave] = HAMMER_COMBO_STEPS;
    place(130, 310);
    equip('cindermaw');
    ready();
    const raise = () => {
      next();
      freshWisp(200, 310);
      wisp.hp = 10_000;
      vfx.length = 0;
      expect(engine.attackPrimary(conn, 600, 310, Date.now())).toBe(true);
      return Date.now();
    };
    const windup = getStepWindupMs(cleave, hf());
    expect(windup).toBeGreaterThan(0);

    const t0 = raise();
    expect(wisp.hp).toBe(10_000);
    expect(vfx.some((v) => v.visual === 'hammer-c1')).toBe(false);
    expect(rt().actionLockUntil).toBe(t0 + windup + getHammerStepRecoveryMs(1, hf()));
    engine.tick(16, t0 + windup - 1);
    expect(wisp.hp).toBe(10_000);
    vi.setSystemTime(t0 + windup);
    engine.tick(16, t0 + windup);
    expect(10_000 - wisp.hp).toBe(dmgOf(cleave.damage));
    expect(vfx.find((v) => v.visual === 'hammer-c1')?.timestamp).toBe(t0 + windup);

    // Shield-cancel during the raise: no hit
    const t1 = raise();
    engine.setShield(conn, true, 600, 310, t1 + 10);
    engine.setShield(conn, false, 600, 310, t1 + 20);
    engine.tick(16, t1 + 1000);
    expect(vfx.some((v) => v.visual === 'hammer-c1' || v.visual === 'hammer-c2')).toBe(false);

    // Dodge during the raise: no hit
    vi.setSystemTime(t1 + 3000);
    const t2 = raise();
    engine.dodgeRoll(conn, 0, 1, t2 + 10);
    engine.tick(16, t2 + 1000);
    expect(vfx.some((v) => v.visual === 'hammer-c1' || v.visual === 'hammer-c2')).toBe(false);
  });

  it('Cindermaw: Siege Ram after a dodge plows forward; Fissure snares, or erupts wider with burning pits on full Heat', () => {
    const { engine, grove, conn, rt, pos, wisp, place, freshWisp, equip, ready, hf, vfx, dmgOf } = bootGlaiveGrove();
    const h = COMBAT_TUNING.hammer;
    const hrt = () => rt() as unknown as HammerRt;
    const dodge = (engine as unknown as { dodgeRoll: (c: string, x: number, y: number, now?: number) => boolean }).dodgeRoll;
    place(130, 310);
    equip('cindermaw');
    ready();
    expect(dodge.call(engine, conn, 1, 0, Date.now())).toBe(true);
    const x0 = pos().x;
    vi.advanceTimersByTime(getHammerDashAttackWindowMs());
    freshWisp(x0 + 60, 310);
    const t0 = Date.now();
    expect(engine.attackPrimary(conn, 900, 310, t0)).toBe(true);
    expect(pos().x).toBeCloseTo(x0 + h.ramDistance, 0);
    expect(vfx.some((v) => v.visual === 'hammer-ram')).toBe(true);
    expect(wisp.maxHp - wisp.hp).toBe(dmgOf(h.ramDamage));
    expect(Math.atan2(wisp.vy, wisp.vx)).toBeCloseTo(0, 5); // pushed along the ram
    expect(rt().comboStep).toBe(0);
    expect(rt().actionLockUntil).toBe(t0 + getHammerRamRecoveryMs(hf()));
    expect(hrt().heat).toBe(1);

    // Fissure without full Heat: line hit + snare, no zones
    expect(getWeaponChargeTimeMs('cindermaw', 0)).toBe(h.chargeTimeMs);
    const release = () => {
      ready();
      expect(engine.startCharge(conn, 900, 310, Date.now())).toBe(true);
      vi.advanceTimersByTime(getWeaponChargeTimeMs('cindermaw', computeCombatStats(rt().loadout).haste));
      expect(engine.releaseCharge(conn, 900, 310, Date.now())).toBe(true);
    };
    place(130, 310);
    freshWisp(130 + h.chargeRange - 10, 310);
    release();
    expect(wisp.maxHp - wisp.hp).toBe(dmgOf(h.chargeDamage));
    expect(wisp.snareAmount).toBe(h.fissureSnare);
    expect(wisp.snareUntil).toBe(Date.now() + h.fissureSnareMs);
    expect(engine.getSnapshot(Date.now()).zones).toEqual([]);
    // Off to the side: outside the normal width, inside the heated width
    const side = 310 + h.chargeWidth + wisp.def.radius + 6;
    expect(side - 310).toBeLessThan(h.chargeWidth * h.heatedWidthMult + wisp.def.radius);
    place(130, 310);
    freshWisp(230, side);
    release();
    expect(wisp.hp).toBe(wisp.maxHp);

    // Full Heat: wider eruption, no snare, 3 burning pits that tick damage
    Object.assign(hrt(), { heat: h.heatMax, heatUntil: Date.now() + 60_000 });
    place(130, 310);
    freshWisp(230, side);
    wisp.stunUntil = Date.now() + 60_000;
    release();
    expect(wisp.maxHp - wisp.hp).toBe(dmgOf(h.chargeDamage));
    expect(vfx.some((v) => v.visual === 'hammer-charge-heated')).toBe(true);
    expect(hrt().heat).toBe(0);
    const zones = engine.getSnapshot(Date.now()).zones;
    expect(zones.map((z) => z.abilityId)).toEqual(['crater-of-doom', 'crater-of-doom', 'crater-of-doom']);
    expect(zones[0]!.endsAt - Date.now()).toBe(h.burnPitMs);
  });

  it('Cindermaw abilities: Battering Charge pins to walls, Stoke maxes Heat and braces, Crater burns and slows', () => {
    const { engine, grove, conn, rt, pos, wisp, place, freshWisp, equip, ready, dmgOf } = bootGlaiveGrove();
    const h = COMBAT_TUNING.hammer;
    const hrt = () => rt() as unknown as HammerRt;

    // Battering Charge: open ground vs pinned against the world edge
    const charge = WEAPON_ABILITIES['battering-charge']!;
    equip('cindermaw', 'battering-charge');
    place(200, 310);
    ready();
    freshWisp(300, 310);
    expect(engine.castWeaponAbility(conn, 0, 900, 310, Date.now())).toBe(true);
    expect(pos().x).toBeCloseTo(200 + charge.dashDistance!, 0);
    expect(wisp.maxHp - wisp.hp).toBe(dmgOf(charge.effects[0]!.amount));
    // Poise is read on a boss so neither hit breaks it
    const critterDef = wisp.def;
    try {
      wisp.def = { ...critterDef, kind: 'boss' };
      place(200, 310);
      ready();
      freshWisp(300, 310);
      expect(engine.castWeaponAbility(conn, 0, 900, 310, Date.now())).toBe(true);
      expect(wisp.poise).toBeCloseTo(charge.stagger, 5);
      place(wisp.def.radius + charge.dashDistance!, 310);
      ready();
      freshWisp(wisp.def.radius + 2, 310);
      expect(engine.castWeaponAbility(conn, 0, 0, 310, Date.now())).toBe(true);
      expect(wisp.poise).toBeCloseTo(charge.stagger * charge.wallStaggerMult!, 5);
    } finally {
      wisp.def = critterDef;
    }

    // Stoke the Furnace: full Heat, brace halves damage taken for durationMs
    const stoke = WEAPON_ABILITIES['stoke-the-furnace']!;
    equip('cindermaw', 'stoke-the-furnace');
    ready();
    const t0 = Date.now();
    expect(engine.castWeaponAbility(conn, 0, 900, 310, t0)).toBe(true);
    expect(hrt().heat).toBe(h.heatMax);
    expect(hrt().braceUntil).toBe(t0 + stoke.durationMs!);
    const taken = (at: number) => {
      rt().hp = 100;
      rt().shieldActive = false;
      engine.applyDamageToPlayer(rt(), pos(), 40, undefined, at);
      return 100 - rt().hp;
    };
    const full = taken(t0 + stoke.durationMs!);
    expect(full).toBe(Math.round(40 * COMBAT_TUNING.global.enemyDamageMult));
    expect(taken(t0 + 10)).toBe(Math.round(40 * COMBAT_TUNING.global.enemyDamageMult * (1 - h.braceReduction)));

    // Late charge is braced too, early charge is not
    ready();
    const c0 = Date.now();
    expect(engine.startCharge(conn, 900, 310, c0)).toBe(true);
    const chargeMs = getWeaponChargeTimeMs('cindermaw', computeCombatStats(rt().loadout).haste);
    expect(taken(c0 + 1)).toBe(full);
    expect(taken(c0 + chargeMs)).toBeLessThan(full);
    engine.cancelCharge(conn, c0 + chargeMs);

    // Crater of Doom: leap, impact, then a pit that burns and slows
    const crater = WEAPON_ABILITIES['crater-of-doom']!;
    equip('cindermaw', 'crater-of-doom');
    place(200, 310);
    ready();
    grove.tickCombat(10, Date.now());
    freshWisp(320, 310);
    wisp.stunUntil = Date.now() + 60_000;
    expect(engine.castWeaponAbility(conn, 0, 320, 310, Date.now())).toBe(true);
    expect(pos().x).toBeCloseTo(320, 0);
    expect(wisp.maxHp - wisp.hp).toBe(dmgOf(crater.effects[0]!.amount));
    const afterImpact = wisp.hp;
    grove.tickCombat(50, Date.now());
    expect(afterImpact - wisp.hp).toBe(dmgOf(crater.burnDamage!));
    expect(wisp.snareAmount).toBe(crater.slowAmount);
    vi.advanceTimersByTime(crater.durationMs!);
    grove.tickCombat(50, Date.now());
    expect(engine.getSnapshot(Date.now()).zones).toEqual([]);
  });

  it('Raven Glaive builds: rank-gated abilities, old builds and stats', () => {
    const base = createDefaultCombatBuild();
    expect(base.weapons).toEqual(['lantern-blade', 'starbow']);
    const build = (slots: [string | null, string | null]): CombatBuild => ({
      weapons: ['raven-glaive', 'lantern-blade'],
      abilities: { ...base.abilities, 'raven-glaive': slots },
    });
    expect(validateCombatBuild(build(['pole-vault', null]), {})).toBeNull();
    expect(validateCombatBuild(build(['pole-vault', 'raven-call']), {})).toBe('Ability locked');
    expect(validateCombatBuild(build(['pole-vault', 'raven-call']), { 'raven-glaive': 100 })).toBeNull();
    expect(validateCombatBuild(build(['fortunes-roll', null]), { 'raven-glaive': 100 })).toBe('Ability locked');
    expect(validateCombatBuild(build(['fortunes-roll', 'raven-call']), { 'raven-glaive': 300 })).toBeNull();
    expect(getWeaponAbilityOptions('raven-glaive').map((a) => a.id)).toEqual(['pole-vault', 'raven-call', 'fortunes-roll']);
    expect(getDefaultWeaponForStance('raven-glaive').id).toBe('raven-glaive-starter');
    expect(getChargeRecoveryMs('glaive', 1)).toBe(COMBAT_TUNING.glaive.chargeRecoveryMs);
    expect(getWeaponChargeTimeMs('raven-glaive', 0)).toBe(COMBAT_TUNING.glaive.chargeTimeMs);
    const { 'raven-glaive': _g, ...oldAbilities } = base.abilities;
    expect(CombatBuildSchema.parse({ weapons: base.weapons, abilities: oldAbilities }).abilities['raven-glaive']).toEqual([
      null,
      null,
    ]);
  });

});

describe('P3.2 Tiered Adventure Content (Lantern Grove, Sunken Crypt, Eclipse Sanctum)', () => {
  zeroWindupsPerTest();
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  function bootAdventureServer(): { srv: PlazaServerInstance; dbFile: string } {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-adventure-'));
    const dbFile = path.join(tmpDir, 'adventure.sqlite');
    const config: AppConfig = {
      port: 0,
      host: '127.0.0.1',
      publicBaseUrl: 'http://localhost:3000',
      sessionSecret: DEFAULT_DEV_SESSION_SECRET,
      databasePath: dbFile,
      discordClientId: '',
      discordClientSecret: '',
      discordRedirectUri: 'http://localhost:3000/api/auth/discord/callback',
      isDiscordConfigured: false,
      isProduction: false,
    };
    server = createPlazaServer(config, {
      enableNpcLoop: false,
      staticDir: '/nonexistent',
      databasePath: dbFile,
    });
    return { srv: server, dbFile };
  }

  function latestWelcome(
    inbox: ServerMessage[]
  ): Extract<ServerMessage, { type: 'welcome' }> | undefined {
    for (let i = inbox.length - 1; i >= 0; i -= 1) {
      const m = inbox[i];
      if (m?.type === 'welcome') return m;
    }
    return undefined;
  }

  function latestCombatState(inbox: ServerMessage[]): CombatSnapshotState | undefined {
    for (let i = inbox.length - 1; i >= 0; i -= 1) {
      const m = inbox[i];
      if (m?.type === 'combat_state') return m.state;
      if (m?.type === 'welcome' && m.combat) return m.combat;
    }
    return undefined;
  }

  function latestDungeonState(inbox: ServerMessage[]): DungeonRunState | undefined {
    for (let i = inbox.length - 1; i >= 0; i -= 1) {
      const m = inbox[i];
      if (m?.type === 'dungeon_state') return m.dungeon;
      if (m?.type === 'welcome' && m.dungeon) return m.dungeon;
    }
    return undefined;
  }

  function latestCombatProgress(inbox: ServerMessage[]): CombatProgressionState | undefined {
    for (let i = inbox.length - 1; i >= 0; i -= 1) {
      const m = inbox[i];
      if (m?.type === 'combat_progress') return m.progress;
      if (m?.type === 'welcome' && m.combatProgress) return m.combatProgress;
    }
    return undefined;
  }

  function collectVfx(inbox: ServerMessage[]): CombatVfxEvent[] {
    const out: CombatVfxEvent[] = [];
    for (const m of inbox) {
      if (m.type === 'combat_vfx') out.push(...m.events);
    }
    return out;
  }

  function walkPlayerTo(
    srv: PlazaServerInstance,
    connId: string,
    targetX: number,
    targetY: number
  ): void {
    for (let step = 0; step < 6; step += 1) {
      vi.advanceTimersByTime(1000);
      srv.roomManager.handleClientRawMessage(
        connId,
        JSON.stringify({ type: 'move', x: targetX, y: targetY, facing: 'down' })
      );
      const info = srv.roomManager.getClientInfo(connId);
      if (info && Math.hypot(info.x - targetX, info.y - targetY) <= 12) break;
    }
  }

  afterEach(async () => {
    vi.useRealTimers();
    if (server) {
      await server.close();
      server = null;
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it('scales Tier 1 Lantern Grove mini-boss lantern-stag HP with human player count while idle', () => {
    const { srv } = bootAdventureServer();
    const userA: AuthUser = { ...TEST_USER, id: 'grove-scale-a', username: 'RangerA' };
    const userB: AuthUser = { ...TEST_USER, id: 'grove-scale-b', username: 'RangerB' };
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const connA = srv.roomManager.addPlayer(userA, (m) => inboxA.push(m));
    const connB = srv.roomManager.addPlayer(userB, (m) => inboxB.push(m));

    // 1st human enters lantern-grove -> lantern-stag spawns at base HP
    const stagHp = ENEMY_DEFS['lantern-stag']!.maxHp;
    inboxA.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 600, spawnY: 155 })
    );

    const soloSnap = latestCombatState(inboxA)!;
    const soloStag = soloSnap.enemies.find((e) => e.enemyId === 'lantern-stag')!;
    const soloWisp = soloSnap.enemies.find((e) => e.enemyId === 'grove-wisp')!;
    expect(soloStag.maxHp).toBe(stagHp);
    expect(soloStag.hp).toBe(stagHp);
    expect(soloWisp.maxHp).toBe(ENEMY_DEFS['grove-wisp']!.maxHp);

    // 2nd human joins lantern-grove -> idle lantern-stag scales upward by the overworld party knob
    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 650, spawnY: 155 })
    );

    const expectedTwoPlayerHp = Math.round(stagHp * (1 + COMBAT_TUNING.scaling.partyHpOverworld));
    expect(expectedTwoPlayerHp).toBeGreaterThan(stagHp);

    const duoStagA = latestCombatState(inboxA)!.enemies.find((e) => e.enemyId === 'lantern-stag')!;
    const duoStagB = latestCombatState(inboxB)!.enemies.find((e) => e.enemyId === 'lantern-stag')!;
    const duoWispB = latestCombatState(inboxB)!.enemies.find((e) => e.enemyId === 'grove-wisp')!;
    expect(duoStagA.maxHp).toBe(expectedTwoPlayerHp);
    expect(duoStagA.hp).toBe(expectedTwoPlayerHp);
    expect(duoStagB.maxHp).toBe(expectedTwoPlayerHp);
    expect(duoStagB.hp).toBe(expectedTwoPlayerHp);
    // Critters do not scale with player count
    expect(duoWispB.maxHp).toBe(ENEMY_DEFS['grove-wisp']!.maxHp);

    // When 2nd human departs while idle, lantern-stag rescales back down to base
    inboxA.length = 0;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'sunbeam-plaza', spawnX: 600, spawnY: 500 })
    );
    const rescaledStag = latestCombatState(inboxA)!.enemies.find(
      (e) => e.enemyId === 'lantern-stag'
    )!;
    expect(rescaledStag.maxHp).toBe(stagHp);
    expect(rescaledStag.hp).toBe(stagHp);
  });

  it('runs Tier 2 Sunken Lantern Crypt 3-stage instanced flow, persists BoP prestige unlocks across SQLite reopen, and evicts empty instances', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T03:00:00Z'));

    const { srv, dbFile } = bootAdventureServer();
    const userA: AuthUser = { ...TEST_USER, id: 'crypt-delver-a', username: 'DelverA' };
    const userB: AuthUser = { ...TEST_USER, id: 'crypt-delver-b', username: 'DelverB' };
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const connA = srv.roomManager.addPlayer(userA, (m) => inboxA.push(m));
    const connB = srv.roomManager.addPlayer(userB, (m) => inboxB.push(m));

    // Place both friends at the Crypt Gate in lantern-grove
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: getDungeonExitSpawn().x, spawnY: getDungeonExitSpawn().y })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: getDungeonExitSpawn().x, spawnY: getDungeonExitSpawn().y })
    );

    // Locked BoP crypt-cloak is rejected before clearing Sunken Crypt
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'combat_equip', slot: 'cloak', gearId: 'crypt-cloak' })
    );
    expect(
      latestCombatState(inboxA)!.players.find((p) => p.connectionId === connA)!.loadout.cloakId
    ).toBe(DEFAULT_COMBAT_LOADOUT.cloakId);
    expect(srv.profiles.getCombatProgress(userA.id).unlockedGearIds).not.toContain('crypt-cloak');

    // Form a party (DelverA leader, DelverB member) and enter Sunken Lantern Crypt together
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'party_invite', targetId: connB })
    );
    const partyInv = [...inboxB].reverse().find((m) => m.type === 'party_invite');
    expect(partyInv && partyInv.type === 'party_invite').toBe(true);
    const partyId = partyInv && partyInv.type === 'party_invite' ? partyInv.invite.partyId : '';
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'party_respond', partyId, accept: true })
    );

    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({
        type: 'dungeon_enter',
        dungeonId: 'sunken-crypt',
        difficulty: 'normal',
      })
    );

    const welcomeA = latestWelcome(inboxA)!;
    const welcomeB = latestWelcome(inboxB)!;
    expect(welcomeA).toBeDefined();
    expect(welcomeB).toBeDefined();
    expect(welcomeA.roomId).toBe(`dungeon:sunken-crypt:${partyId}`);
    expect(welcomeB.roomId).toBe(welcomeA.roomId);

    const instanceId = welcomeA.roomId;
    expect(srv.roomManager.hasRoom(instanceId)).toBe(true);

    // The run opens in its intro; jump to the boss room for the clear rewards
    const introDungeon = latestDungeonState(inboxA)!;
    expect(introDungeon.dungeonId).toBe('sunken-crypt');
    expect(introDungeon.difficulty).toBe('normal');
    expect(introDungeon.lifecycle).toBe('INTRO');
    const crypt = srv.roomManager.getRoom(instanceId);
    jumpRun(crypt.combat!, BOSS_ROOM);
    expect(latestDungeonState(inboxA)!.roomKind).toBe('boss');

    const wardenSpawned = crypt.combat!.getSnapshot().enemies.find(
      (e) => e.enemyId === 'crypt-warden' && e.alive
    );
    expect(wardenSpawned).toBeDefined();
    expect(ENEMY_DEFS['crypt-warden']!.phases).toHaveLength(3);

    // Stage 3: defeat 3-phase crypt-warden (observing phase transitions 0 -> 1 -> 2)
    walkPlayerTo(srv, connA, wardenSpawned!.x, wardenSpawned!.y - 45);
    const observedPhases = new Set<number>([wardenSpawned!.phaseIndex]);
    inboxA.length = 0;
    inboxB.length = 0;

    // A standing attacker cannot dodge Surge (#220, covered in surge.test); keep its hits to 1 HP here
    applyTuningOverrides({ 'tuning.dungeonRun.surge.hitMaxHpPct': 0 });
    for (let i = 0; i < 600; i += 1) {
      const warden = latestCombatState(inboxA)?.enemies.find((e) => e.enemyId === 'crypt-warden');
      if (warden) {
        observedPhases.add(warden.phaseIndex);
        if (!warden.alive) break;
        // Phase adds shield the boss (#160, covered in dungeonBossPhases.test); clear them here
        if (warden.shielded) clearPhaseAdds(crypt.combat!, 'crypt-warden');
        // Surge (#220) runs on combat ticks, which this test does not drive otherwise
        if (warden.surge) crypt.tickCombat(350, Date.now());
      }
      const aimX = warden?.x ?? wardenSpawned!.x;
      const aimY = warden?.y ?? wardenSpawned!.y;
      srv.roomManager.handleClientRawMessage(
        connA,
        JSON.stringify({ type: 'combat_attack', aimX, aimY })
      );
      vi.advanceTimersByTime(350);
    }
    resetTuning();

    expect(observedPhases.has(0)).toBe(true);
    expect(observedPhases.has(1)).toBe(true);
    expect(observedPhases.has(2)).toBe(true);

    // The run sees the empty boss room on its next tick and finishes
    crypt.tickCombat(50, Date.now());
    // Verify cleared run, +45 ☀ Sunbeam clear reward, BoP crypt-cloak & 'Crypt Delver' title
    const clearedDungeon = latestDungeonState(inboxA)!;
    expect(clearedDungeon.lifecycle).toBe('SUMMARY');
    expect(clearedDungeon.clearedAt).not.toBeNull();

    const clearEconA = inboxA.find(
      (m) => m.type === 'economy_update' && m.toast?.includes('Sunken Lantern Crypt Cleared!')
    );
    const clearEconB = inboxB.find(
      (m) => m.type === 'economy_update' && m.toast?.includes('Sunken Lantern Crypt Cleared!')
    );
    expect(clearEconA).toBeDefined();
    expect(clearEconB).toBeDefined();
    if (
      !clearEconA ||
      clearEconA.type !== 'economy_update' ||
      !clearEconB ||
      clearEconB.type !== 'economy_update'
    ) {
      throw new Error('Expected dungeon clear economy_update for both party members');
    }
    // #130: clear base x difficulty x rank bonus
    const clearPay = Math.round(
      DUNGEON_DEFS['sunken-crypt'].clearSunbeams *
        DIFFICULTY_MODIFIERS.normal.rewardSunbeamsMult *
        rankPayoutMult(clearedDungeon.summary!.rank)
    );
    expect(clearEconA.toast).toContain(`+${clearPay} ☀`);
    expect(clearEconB.toast).toContain(`+${clearPay} ☀`);
    expect(clearEconB.economy.sunbeams).toBe(STARTING_SUNBEAMS + clearPay);
    // #130: the ranked victory is on the leaderboard (run + player rows)
    expect(srv.profiles.getDungeonLeaderboard('sunken-crypt', 'normal')).toHaveLength(1);

    const progressA = latestCombatProgress(inboxA)!;
    const progressB = latestCombatProgress(inboxB)!;
    expect(progressA.unlockedGearIds).toContain('crypt-cloak');
    expect(progressA.titles).toContain('Crypt Delver');
    expect(progressA.clears['sunken-crypt:normal']).toBe(1);
    expect(progressB.unlockedGearIds).toContain('crypt-cloak');
    expect(progressB.titles).toContain('Crypt Delver');

    // Now equipping BoP crypt-cloak and selecting 'Crypt Delver' title both succeed
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'combat_equip', slot: 'cloak', gearId: 'crypt-cloak' })
    );
    expect(
      latestCombatState(inboxA)!.players.find((p) => p.connectionId === connA)!.loadout.cloakId
    ).toBe('crypt-cloak');

    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'combat_select_title', title: 'Crypt Delver' })
    );
    expect(latestCombatProgress(inboxA)!.activeTitle).toBe('Crypt Delver');

    // Both players leave -> both return to lantern-grove and empty instance is evicted
    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(connA, JSON.stringify({ type: 'dungeon_leave' }));
    expect(latestWelcome(inboxA)?.roomId).toBe('lantern-grove');
    // Still occupied by connB -> instance remains active
    expect(srv.roomManager.hasRoom(instanceId)).toBe(true);

    srv.roomManager.handleClientRawMessage(connB, JSON.stringify({ type: 'dungeon_leave' }));
    expect(latestWelcome(inboxB)?.roomId).toBe('lantern-grove');
    expect(srv.roomManager.hasRoom(instanceId)).toBe(false);

    // Close server and reopen SQLite ProfileStore to confirm persistence
    await srv.close();
    server = null;

    const reopened = new ProfileStore(dbFile);
    try {
      const persistedA = reopened.getCombatProgress(userA.id);
      expect(persistedA.unlockedGearIds).toContain('crypt-cloak');
      expect(persistedA.titles).toContain('Crypt Delver');
      expect(persistedA.activeTitle).toBe('Crypt Delver');
      expect(persistedA.loadout.cloakId).toBe('crypt-cloak');
      expect(persistedA.clears['sunken-crypt:normal']).toBe(1);

      const persistedB = reopened.getCombatProgress(userB.id);
      expect(persistedB.unlockedGearIds).toContain('crypt-cloak');
      expect(persistedB.titles).toContain('Crypt Delver');
    } finally {
      reopened.close();
    }
  });

  it('applies Tier 3 Eclipse Sanctum Starlit Hard Mode modifiers, keeps the Campfire cold mid-fight, and grants BoP prestige rewards', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T03:30:00Z'));

    const { srv } = bootAdventureServer();
    const hero: AuthUser = { ...TEST_USER, id: 'eclipse-victor-a', username: 'StarKnight' };
    const inbox: ServerMessage[] = [];
    const conn = srv.roomManager.addPlayer(hero, (m) => inbox.push(m));

    srv.roomManager.handleClientRawMessage(
      conn,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: getDungeonExitSpawn().x, spawnY: getDungeonExitSpawn().y })
    );

    // Enter Eclipse Sanctum in Starlit Hard Mode, then jump the run to its boss room
    inbox.length = 0;
    srv.roomManager.handleClientRawMessage(
      conn,
      JSON.stringify({
        type: 'dungeon_enter',
        dungeonId: 'eclipse-sanctum',
        difficulty: 'starlit-hard',
      })
    );

    const welcome = latestWelcome(inbox)!;
    expect(welcome.roomId.startsWith('dungeon:eclipse-sanctum:')).toBe(true);
    const sanctumRoom = srv.roomManager.getRoom(welcome.roomId);

    const startDungeon = latestDungeonState(inbox)!;
    expect(startDungeon.dungeonId).toBe('eclipse-sanctum');
    expect(startDungeon.difficulty).toBe('starlit-hard');
    jumpRun(sanctumRoom.combat!, BOSS_ROOM);

    const hardMod = DIFFICULTY_MODIFIERS['starlit-hard'];
    expect(hardMod.hpScale).toBe(1.45);
    expect(hardMod.telegraphSpeedScale).toBe(0.8);

    const expectedArchonHp = Math.round(ENEMY_DEFS['eclipse-archon']!.maxHp * hardMod.hpScale);

    const archon = sanctumRoom.combat!.getSnapshot().enemies.find((e) => e.enemyId === 'eclipse-archon')!;
    expect(archon).toBeDefined();
    expect(archon.maxHp).toBe(expectedArchonHp);
    expect(archon.hp).toBe(expectedArchonHp);

    // Past the first cast delay, tick combat so eclipse-archon telegraphs its phase opener with faster Starlit Hard timing (0.8x)
    const openerId = ENEMY_DEFS['eclipse-archon']!.phases[0]!.pattern[0]!;
    inbox.length = 0;
    vi.advanceTimersByTime(900);
    sanctumRoom.tickCombat(100, Date.now());
    const telegraph = latestCombatState(inbox)!.telegraphs.find((t) => t.abilityId === openerId);
    expect(telegraph).toBeDefined();
    const beam = COMBAT_ABILITIES[openerId]!;
    const expectedTelegraphMs = Math.max(
      minWindupMs(beam, COMBAT_TUNING.enemy.minTelegraphMs),
      Math.round(beam.telegraphMs * COMBAT_TUNING.global.telegraphTimeMult * hardMod.telegraphSpeedScale)
    );
    expect(telegraph!.resolvesAt - telegraph!.startedAt).toBe(expectedTelegraphMs);

    // Let the beam resolve so player takes damage, and the campfire refuses to heal mid-fight
    const startMaxHp = latestCombatState(inbox)!.players.find(
      (p) => p.connectionId === conn
    )!.maxHp;
    vi.advanceTimersByTime(expectedTelegraphMs + 50);
    sanctumRoom.tickCombat(100, Date.now());
    const damagedPlayer = latestCombatState(inbox)!.players.find((p) => p.connectionId === conn)!;
    expect(damagedPlayer.hp).toBeLessThan(startMaxHp);

    inbox.length = 0;
    srv.roomManager.handleClientRawMessage(
      conn,
      JSON.stringify({ type: 'dungeon_campfire_rest' })
    );
    expect(collectVfx(inbox).some((v) => v.label === 'CAMPFIRE')).toBe(false);
    const combatPlayers = (sanctumRoom.combat as unknown as { players: Map<string, { hp: number }> }).players;
    expect(combatPlayers.get(conn)!.hp).toBeLessThan(startMaxHp);
    combatPlayers.get(conn)!.hp = startMaxHp;

    // Defeat eclipse-archon and verify Starlit Hard prestige rewards
    walkPlayerTo(srv, conn, archon.x, archon.y - 45);
    inbox.length = 0;

    // A standing attacker cannot dodge Surge (#220, covered in surge.test); keep its hits to 1 HP here
    applyTuningOverrides({ 'tuning.dungeonRun.surge.hitMaxHpPct': 0 });
    for (let i = 0; i < 800; i += 1) {
      const boss = latestCombatState(inbox)?.enemies.find((e) => e.enemyId === 'eclipse-archon');
      if (boss && !boss.alive) break;
      if (boss?.shielded) clearPhaseAdds(sanctumRoom.combat!, 'eclipse-archon');
      if (boss?.surge) sanctumRoom.tickCombat(350, Date.now());
      const aimX = boss?.x ?? archon.x;
      const aimY = boss?.y ?? archon.y;
      srv.roomManager.handleClientRawMessage(
        conn,
        JSON.stringify({ type: 'combat_attack', aimX, aimY })
      );
      vi.advanceTimersByTime(350);
    }
    resetTuning();

    sanctumRoom.tickCombat(50, Date.now());
    expect(latestDungeonState(inbox)!.lifecycle).toBe('SUMMARY');

    const progress = latestCombatProgress(inbox)!;
    expect(progress.unlockedGearIds).toContain('eclipse-cloak');
    expect(progress.unlockedGearIds).toContain('starlit-blade');
    expect(progress.titles).toContain('Eclipse Victor');
    expect(progress.clears['eclipse-sanctum:starlit-hard']).toBe(1);

    const economy = srv.profiles.getEconomy(hero.id);
    const trophySlot = economy.pocket.find((slot) => slot.itemId === 'eclipse-trophy');
    expect(trophySlot).toBeDefined();
    expect(trophySlot!.qty).toBeGreaterThanOrEqual(1);
    expect(isItemTradable('eclipse-trophy')).toBe(false);

    // Newly unlocked Starlit Hard BoP weapon & cloak can be equipped
    srv.roomManager.handleClientRawMessage(
      conn,
      JSON.stringify({ type: 'combat_equip', slot: 'cloak', gearId: 'eclipse-cloak' })
    );
    srv.roomManager.handleClientRawMessage(
      conn,
      JSON.stringify({ type: 'combat_equip', slot: 'weapon', gearId: 'starlit-blade' })
    );
    const equippedPlayer = latestCombatState(inbox)!.players.find((p) => p.connectionId === conn)!;
    expect(equippedPlayer.loadout.cloakId).toBe('eclipse-cloak');
    expect(equippedPlayer.loadout.weaponId).toBe('starlit-blade');

    // Leaving Eclipse Sanctum evicts the empty instance cleanly
    srv.roomManager.handleClientRawMessage(conn, JSON.stringify({ type: 'dungeon_leave' }));
    expect(srv.roomManager.hasRoom(welcome.roomId)).toBe(false);
  });
});

describe('P3.3 Cozy Clubs & Instanced Club Lounges', () => {
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  const cookieFor = (user: AuthUser) =>
    `${SESSION_COOKIE_NAME}=${signSession(user, TEST_SECRET)}`;

  function bootClubServer(): { srv: PlazaServerInstance; dbFile: string } {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-clubs-'));
    const dbFile = path.join(tmpDir, 'clubs.sqlite');
    const config: AppConfig = {
      port: 0,
      clientOrigin: 'http://localhost:5173',
      sessionSecret: TEST_SECRET,
      databasePath: dbFile,
      discordClientId: 'demo-client-id',
      discordClientSecret: 'demo-client-secret',
      discordRedirectUri: 'http://localhost:3001/api/auth/discord/callback',
      isDiscordConfigured: false,
      isProduction: false,
    };
    server = createPlazaServer(config, {
      enableNpcLoop: false,
      staticDir: '/nonexistent',
      databasePath: dbFile,
    });
    return { srv: server, dbFile };
  }

  function latestWelcome(
    inbox: ServerMessage[]
  ): Extract<ServerMessage, { type: 'welcome' }> | undefined {
    for (let i = inbox.length - 1; i >= 0; i -= 1) {
      const msg = inbox[i];
      if (msg?.type === 'welcome') return msg;
    }
    return undefined;
  }

  function latestClubLounge(inbox: ServerMessage[]): ClubLoungeState | undefined {
    for (let i = inbox.length - 1; i >= 0; i -= 1) {
      const msg = inbox[i];
      if (msg?.type === 'club_lounge_state') return msg.lounge;
    }
    return undefined;
  }

  afterEach(async () => {
    if (server) {
      await server.close();
      server = null;
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it('club invites: host only, accept joins a private club, decline/expiry/forged refused (#104)', async () => {
    const { srv } = bootClubServer();
    const mk = (id: string, username: string): AuthUser => ({ ...TEST_USER, id, provider: 'guest', username });
    const host = mk('guest-inv-host', 'InvHost');
    const pal = mk('guest-inv-pal', 'InvPal');
    const other = mk('guest-inv-other', 'InvOther');
    const inboxPal: ServerMessage[] = [];
    for (const u of [host, other]) srv.roomManager.addPlayer(u, () => {});
    srv.roomManager.addPlayer(pal, (m) => inboxPal.push(m));
    const post = (u: AuthUser, url: string, body: unknown = {}) =>
      srv.app.request(url, {
        method: 'POST',
        headers: { cookie: cookieFor(u), 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

    const created = await post(host, '/api/clubs', { name: 'Hidden Grove', tag: 'hide', isPublicRoom: false });
    const { club } = (await created.json()) as { club: ClubDetail };

    expect((await post(pal, `/api/clubs/${club.id}/join`)).status).toBe(400); // no invite
    expect((await post(other, '/api/clubs/invite', { targetId: publicId(pal.id) })).status).toBe(403); // not a host
    expect((await post(host, '/api/clubs/invite', { targetId: 'guest-offline' })).status).toBe(400);

    // Decline clears the invite
    expect((await post(host, '/api/clubs/invite', { targetId: publicId(pal.id) })).status).toBe(200);
    const invite = inboxPal.find((m) => m.type === 'club_invite');
    expect(invite).toMatchObject({ invite: { clubId: club.id, clubName: 'Hidden Grove', fromName: 'InvHost' } });
    expect((await post(pal, `/api/clubs/${club.id}/decline`)).status).toBe(200);
    expect((await post(pal, `/api/clubs/${club.id}/join`)).status).toBe(400);

    // Expired invites are refused
    COMBAT_TUNING.limits.clubInviteMs = 0;
    expect((await post(host, '/api/clubs/invite', { targetId: publicId(pal.id) })).status).toBe(200);
    expect((await post(pal, `/api/clubs/${club.id}/join`)).status).toBe(400);
    COMBAT_TUNING.limits.clubInviteMs = 60_000;

    // An invite for one player does not let another join
    expect((await post(host, '/api/clubs/invite', { targetId: publicId(pal.id) })).status).toBe(200);
    expect((await post(other, `/api/clubs/${club.id}/join`)).status).toBe(400);

    const joined = await post(pal, `/api/clubs/${club.id}/join`);
    expect(joined.status).toBe(200);
    expect(((await joined.json()) as { club: ClubDetail }).club.members.map((m) => m.userId)).toContain(publicId(pal.id));
    expect((await post(host, '/api/clubs/invite', { targetId: publicId(pal.id) })).status).toBe(400); // already in a club
  });

  it('handles Club CRUD, [TAG] validation, 12 emblems & live nameplate badge broadcast', async () => {
    expect(CLUB_EMBLEMS).toHaveLength(12);
    expect(new Set(CLUB_EMBLEMS.map((e) => e.id)).size).toBe(12);

    const { srv } = bootClubServer();
    const guestA: AuthUser = {
      ...TEST_USER,
      id: 'guest-club-a',
      provider: 'guest',
      username: 'LanternHost',
    };
    const inboxA: ServerMessage[] = [];
    const connA = srv.roomManager.addPlayer(guestA, (m) => inboxA.push(m));

    // Rejects invalid 1-char tag
    const badTagRes = await srv.app.request('/api/clubs', {
      method: 'POST',
      headers: {
        cookie: cookieFor(guestA),
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Tiny Tag Club',
        tag: 'x',
        emblemId: 'lantern',
        isPublicRoom: true,
        membersCanDecorate: true,
      }),
    });
    expect(badTagRes.status).toBe(400);
    const rudeTag = await srv.app.request('/api/clubs', {
      method: 'POST',
      headers: { cookie: cookieFor(guestA), 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Rude Club', tag: 'shit', emblemId: 'lantern', isPublicRoom: true, membersCanDecorate: true }),
    });
    expect(rudeTag.status).toBe(400);

    // Creates club with lowercase tag -> normalizes to 'LNTN' and broadcasts player_club_badge
    inboxA.length = 0;
    const createRes = await srv.app.request('/api/clubs', {
      method: 'POST',
      headers: {
        cookie: cookieFor(guestA),
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Lantern Guild',
        tag: 'lntn',
        emblemId: 'lantern',
        isPublicRoom: true,
        membersCanDecorate: true,
      }),
    });
    expect(createRes.status).toBe(200);
    const created = (await createRes.json()) as { club: ClubDetail };
    expect(created.club.name).toBe('Lantern Guild');
    expect(created.club.tag).toBe('LNTN');
    expect(created.club.emblemId).toBe('lantern');
    expect(created.club.hostUserId).toBe(publicId(guestA.id));

    const badgeMsg = inboxA.find(
      (m): m is Extract<ServerMessage, { type: 'player_club_badge' }> =>
        m.type === 'player_club_badge' && m.id === connA
    );
    expect(badgeMsg).toBeDefined();
    expect(badgeMsg?.clubBadge).toEqual({
      clubId: created.club.id,
      tag: 'LNTN',
      emblemId: 'lantern',
    });

    // GET /api/clubs returns myClub with Guest A as role 'host'
    const getRes = await srv.app.request('/api/clubs', {
      headers: { cookie: cookieFor(guestA) },
    });
    expect(getRes.status).toBe(200);
    const clubList = (await getRes.json()) as {
      myClub: ClubDetail | null;
      publicClubs: ClubSummary[];
    };
    expect(clubList.myClub).not.toBeNull();
    expect(clubList.myClub?.id).toBe(created.club.id);
    expect(clubList.myClub?.tag).toBe('LNTN');
    expect(clubList.myClub?.members.find((m) => m.userId === publicId(guestA.id))?.role).toBe('host');

    // Rejects creating a second club while already a member
    const dupCreateRes = await srv.app.request('/api/clubs', {
      method: 'POST',
      headers: {
        cookie: cookieFor(guestA),
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Second Guild',
        tag: 'TWO',
        emblemId: 'sun',
        isPublicRoom: true,
        membersCanDecorate: true,
      }),
    });
    expect(dupCreateRes.status).toBe(400);
  });

  it('never shows another player their account id (#103)', async () => {
    const { srv } = bootClubServer();
    const mk = (id: string, username: string): AuthUser => ({ ...TEST_USER, id, provider: 'discord', username });
    const alice = mk('discord-111111111111111111', 'Alice');
    const bob = mk('discord-222222222222222222', 'Bob');
    for (const u of [alice, bob]) {
      srv.profiles.upsertProfile({
        userId: u.id, provider: 'discord', username: u.username, avatarId: 'cosmo',
        avatarCustom: null, statusText: null, nameColor: 'default',
      });
    }
    const seenByBob: unknown[] = [];
    const connA = srv.roomManager.addPlayer({ ...alice, discordAvatarUrl: 'https://cdn.discordapp.com/avatars/111111111111111111/x.png' }, () => {});
    const connB = srv.roomManager.addPlayer(bob, (m) => seenByBob.push(m));
    const api = async (u: AuthUser, url: string, method = 'GET', body?: unknown) => {
      const res = await srv.app.request(url, {
        method,
        headers: { cookie: cookieFor(u), 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const json = await res.json();
      if (u === bob) seenByBob.push(json);
      return json as Record<string, unknown>;
    };
    const aliceId = publicId(alice.id);
    expect(connA).toBe(aliceId);

    srv.roomManager.handleClientRawMessage(connA, JSON.stringify({ type: 'chat', text: 'hi bob' }));
    // Friends both ways, by public id
    await api(alice, '/api/social/friends', 'POST', { friendId: publicId(bob.id), username: 'Bob', avatarId: 'cosmo' });
    await api(bob, '/api/social/friends', 'POST', { friendId: aliceId, username: 'Alice', avatarId: 'cosmo' });
    const friends = (await api(bob, '/api/social/friends')).friends as Array<{ friendId: string; status: string }>;
    expect(friends).toEqual([expect.objectContaining({ friendId: aliceId, status: 'friend' })]);
    // Club hosted by Alice
    const { club } = (await api(alice, '/api/clubs', 'POST', { name: 'Leak Check', tag: 'leak' })) as { club: ClubDetail };
    await api(bob, `/api/clubs/${club.id}/join`, 'POST');
    await api(bob, '/api/clubs');
    // Alice's open loft, visited by public id
    srv.roomManager.handleClientRawMessage(connA, JSON.stringify({ type: 'loft_set_door', door: 'open' }));
    srv.roomManager.handleClientRawMessage(connB, JSON.stringify({ type: 'loft_enter', ownerId: aliceId }));
    const welcome = [...seenByBob].reverse().find((m) => (m as ServerMessage).type === 'welcome') as
      | Extract<ServerMessage, { type: 'welcome' }>
      | undefined;
    expect(welcome?.roomId).toBe(`home:${aliceId}`);

    const dump = JSON.stringify(seenByBob);
    expect(dump).toContain(aliceId);
    expect(dump).not.toContain('111111111111111111');
  });

  it('supports lazy club:<clubId> instantiation, grid decor permissions, passive Hearth Vibe, SQLite persistence & zero collision griefing', async () => {
    const { srv, dbFile } = bootClubServer();
    const guestA: AuthUser = {
      ...TEST_USER,
      id: 'guest-lounge-a',
      provider: 'guest',
      username: 'HearthHost',
    };
    const guestB: AuthUser = {
      ...TEST_USER,
      id: 'guest-lounge-b',
      provider: 'guest',
      username: 'DecorPal',
      avatarId: 'mochi',
    };

    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];
    const connA = srv.roomManager.addPlayer(guestA, (m) => inboxA.push(m));
    const connB = srv.roomManager.addPlayer(guestB, (m) => inboxB.push(m));

    const createRes = await srv.app.request('/api/clubs', {
      method: 'POST',
      headers: { cookie: cookieFor(guestA), 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Lantern Guild',
        tag: 'lntn',
        emblemId: 'lantern',
        isPublicRoom: true,
        membersCanDecorate: true,
      }),
    });
    expect(createRes.status).toBe(200);
    const { club } = (await createRes.json()) as { club: ClubDetail };
    const clubRoomKey = `club:${club.id}`;

    // Guest B joins as 'member'
    const joinRes = await srv.app.request(`/api/clubs/${club.id}/join`, {
      method: 'POST',
      headers: { cookie: cookieFor(guestB) },
    });
    expect(joinRes.status).toBe(200);
    const joined = (await joinRes.json()) as { club: ClubDetail };
    expect(joined.club.members.find((m) => m.userId === publicId(guestB.id))?.role).toBe('member');

    // Lazy instantiation: lounge room does not exist until someone enters
    expect(srv.roomManager.hasRoom(clubRoomKey)).toBe(false);

    // Snapshot obstacles before any decor swaps
    const obstaclesBefore = CLUB_LOUNGE_ROOM_DEFINITION.obstacles.map((o) => ({ ...o }));

    // Both enter the club lounge via WS
    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'club_enter_lounge', clubId: club.id })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'club_enter_lounge', clubId: club.id })
    );

    expect(srv.roomManager.hasRoom(clubRoomKey)).toBe(true);
    const welcomeA = latestWelcome(inboxA);
    const welcomeB = latestWelcome(inboxB);
    expect(welcomeA?.roomId).toBe(clubRoomKey);
    expect(welcomeB?.roomId).toBe(clubRoomKey);
    expect(welcomeA?.clubLounge?.canDecorate).toBe(true);
    expect(welcomeA?.clubLounge?.isHost).toBe(true);
    expect(welcomeB?.clubLounge?.canDecorate).toBe(true);
    expect(welcomeB?.clubLounge?.isHost).toBe(false);

    // New clubs start with the starter decor converted onto the grid (#191)
    const starter = welcomeA!.clubLounge!.layout;
    expect(starter.map((i) => i.itemId).sort()).toEqual(
      ['hearth-wreath', 'lantern-tree', 'potted-sakura', 'rug-sunbeam', 'tea-service'].sort()
    );

    // Guest B adds a Starlit Rug; both receive club_lounge_state & vibePoints >= 2
    const starlit = { itemId: 'rug-starlit', gx: 9, gy: 7, rot: 1 } as const;
    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'club_set_layout', layout: [...starter, starlit] })
    );

    const stateAfterDecorA = latestClubLounge(inboxA);
    const stateAfterDecorB = latestClubLounge(inboxB);
    expect(stateAfterDecorA?.layout).toContainEqual(starlit);
    // Server compiles solid decor into this lounge's colliders (starter Potted Sakura + Lantern Tree)
    expect(getRoomDefinition(clubRoomKey).obstacles).toHaveLength(CLUB_LOUNGE_ROOM_DEFINITION.obstacles.length + 2);
    expect(stateAfterDecorB?.layout).toContainEqual(starlit);
    expect(stateAfterDecorA?.vibePoints).toBeGreaterThanOrEqual(2);
    expect(stateAfterDecorB?.vibePoints).toBe(stateAfterDecorA?.vibePoints);
    // #85: moving or rotating an item pays no vibe
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'club_set_layout', layout: [...starter, { ...starlit, rot: 0 }] })
    );
    expect(srv.profiles.getClubById(club.id)?.vibePoints).toBe(stateAfterDecorA?.vibePoints);
    // Server rejects placements on portals and solid items on interactables (store level: no WS rate limit)
    const moved = [...starter, { ...starlit, rot: 0 }];
    expect(srv.profiles.setClubLayout(guestB.id, club.id, [...moved, { itemId: 'tea-service', gx: 12, gy: 15, rot: 0 }])).toEqual({ ok: false, error: 'Spot blocked' });
    expect(srv.profiles.setClubLayout(guestB.id, club.id, [...moved, { itemId: 'cat-tower', gx: 12, gy: 3, rot: 0 }])).toEqual({ ok: false, error: 'Spot blocked' });
    expect(srv.profiles.setClubLayout('guest-outsider', club.id, moved)).toEqual({ ok: false, error: 'Only club members can decorate' });
    expect(srv.profiles.getClubById(club.id)?.layout).toEqual(moved);

    // Host flips membersCanDecorate: false -> Guest B gets updated state and next decor edit errors
    inboxB.length = 0;
    const settingsRes = await srv.app.request(`/api/clubs/${club.id}/settings`, {
      method: 'PATCH',
      headers: { cookie: cookieFor(guestA), 'content-type': 'application/json' },
      body: JSON.stringify({ membersCanDecorate: false }),
    });
    expect(settingsRes.status).toBe(200);
    expect(latestClubLounge(inboxB)?.canDecorate).toBe(false);

    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'club_set_layout', layout: [] })
    );
    expect(inboxB.some((m) => m.type === 'error')).toBe(true);
    expect(srv.profiles.getClubById(club.id)?.layout).toEqual(moved);

    // Passive Weekly Hearth Vibe increments on member chat inside the lounge
    const vibeBeforeChat = srv.profiles.getClubById(club.id)!.vibePoints;
    inboxA.length = 0;
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'chat', text: 'Warm cocoa by the club hearth!' })
    );
    const stateAfterChatA = latestClubLounge(inboxA);
    const stateAfterChatB = latestClubLounge(inboxB);
    expect(stateAfterChatA?.vibePoints).toBe(vibeBeforeChat + 1);
    expect(stateAfterChatB?.vibePoints).toBe(vibeBeforeChat + 1);
    const expectedVibe = stateAfterChatA!.vibePoints;

    // Zero collision griefing: club decor never adds obstacles, so every interactable stays reachable
    expect(CLUB_LOUNGE_ROOM_DEFINITION.obstacles).toEqual(obstaclesBefore);
    for (const prop of CLUB_LOUNGE_ROOM_DEFINITION.props) {
      const target = resolveCollisions(prop.x, prop.y, undefined, clubRoomKey);
      const pathPts = findPath(clubRoomKey, CLUB_LOUNGE_ROOM_DEFINITION.defaultSpawn, target);
      expect(pathPts.length).toBeGreaterThan(0);
      const endPt = pathPts[pathPts.length - 1]!;
      expect(Math.hypot(endPt.x - prop.x, endPt.y - prop.y)).toBeLessThanOrEqual(prop.radius);
    }

    // Close server and reopen a fresh ProfileStore on the same SQLite file to verify persistence
    await srv.close();
    server = null;

    const reopened = new ProfileStore(dbFile);
    try {
      const persisted = reopened.getClubById(club.id);
      expect(persisted).not.toBeNull();
      expect(persisted?.name).toBe('Lantern Guild');
      expect(persisted?.tag).toBe('LNTN');
      expect(persisted?.emblemId).toBe('lantern');
      expect(persisted?.membersCanDecorate).toBe(false);
      expect(persisted?.layout).toEqual(moved);
      expect(persisted?.vibePoints).toBe(expectedVibe);
      expect(persisted?.members.map((m) => [m.userId, m.role])).toEqual([
        [guestA.id, 'host'],
        [guestB.id, 'member'],
      ]);
    } finally {
      reopened.close();
    }
  });

  it('evicts non-members on privacy switch, transfers host on leave, evicts empty lounge, and deletes club on last member leave', async () => {
    const { srv } = bootClubServer();
    const guestA: AuthUser = {
      ...TEST_USER,
      id: 'guest-priv-a',
      provider: 'guest',
      username: 'FounderA',
    };
    const guestB: AuthUser = {
      ...TEST_USER,
      id: 'guest-priv-b',
      provider: 'guest',
      username: 'MemberB',
      avatarId: 'mochi',
    };
    const guestC: AuthUser = {
      ...TEST_USER,
      id: 'guest-priv-c',
      provider: 'guest',
      username: 'VisitorC',
      avatarId: 'sprout',
    };

    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];
    const inboxC: ServerMessage[] = [];
    const connA = srv.roomManager.addPlayer(guestA, (m) => inboxA.push(m));
    const connB = srv.roomManager.addPlayer(guestB, (m) => inboxB.push(m));
    const connC = srv.roomManager.addPlayer(guestC, (m) => inboxC.push(m));

    // Guest A creates public club; Guest B joins
    const createRes = await srv.app.request('/api/clubs', {
      method: 'POST',
      headers: { cookie: cookieFor(guestA), 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Starlit Hearth',
        tag: 'star',
        emblemId: 'star',
        isPublicRoom: true,
        membersCanDecorate: true,
      }),
    });
    expect(createRes.status).toBe(200);
    const { club } = (await createRes.json()) as { club: ClubDetail };
    const clubRoomKey = `club:${club.id}`;

    const joinRes = await srv.app.request(`/api/clubs/${club.id}/join`, {
      method: 'POST',
      headers: { cookie: cookieFor(guestB) },
    });
    expect(joinRes.status).toBe(200);

    // Guest A, Guest B, and non-member Guest C all enter the public lounge
    inboxC.length = 0;
    srv.roomManager.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'club_enter_lounge', clubId: club.id })
    );
    srv.roomManager.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'club_enter_lounge', clubId: club.id })
    );
    srv.roomManager.handleClientRawMessage(
      connC,
      JSON.stringify({ type: 'club_enter_lounge', clubId: club.id })
    );
    expect(srv.roomManager.hasRoom(clubRoomKey)).toBe(true);
    expect(latestWelcome(inboxC)?.roomId).toBe(clubRoomKey);
    expect(latestWelcome(inboxC)?.clubLounge?.canDecorate).toBe(false);

    // Host flips isPublicRoom: false -> non-member Guest C is automatically evicted to sunbeam-plaza
    inboxA.length = 0;
    inboxB.length = 0;
    inboxC.length = 0;
    const lockRes = await srv.app.request(`/api/clubs/${club.id}/settings`, {
      method: 'PATCH',
      headers: { cookie: cookieFor(guestA), 'content-type': 'application/json' },
      body: JSON.stringify({ isPublicRoom: false }),
    });
    expect(lockRes.status).toBe(200);
    expect(latestWelcome(inboxC)?.roomId).toBe('sunbeam-plaza');
    expect(inboxC.some((m) => m.type === 'error')).toBe(true);
    expect(latestClubLounge(inboxA)?.isPublicRoom).toBe(false);
    expect(latestClubLounge(inboxB)?.isPublicRoom).toBe(false);

    // Host (Guest A) leaves club -> Guest B is promoted to 'host', Guest A is evicted from private lounge
    inboxA.length = 0;
    inboxB.length = 0;
    const hostLeaveRes = await srv.app.request('/api/clubs/leave', {
      method: 'POST',
      headers: { cookie: cookieFor(guestA) },
    });
    expect(hostLeaveRes.status).toBe(200);
    expect(latestWelcome(inboxA)?.roomId).toBe('sunbeam-plaza');
    expect(
      inboxA.some(
        (m) => m.type === 'player_club_badge' && m.id === connA && m.clubBadge === null
      )
    ).toBe(true);

    const afterTransfer = srv.profiles.getClubById(club.id);
    expect(afterTransfer?.hostUserId).toBe(guestB.id);
    expect(afterTransfer?.members.find((m) => m.userId === guestB.id)?.role).toBe('host');
    expect(latestClubLounge(inboxB)?.isHost).toBe(true);

    // Still occupied by Guest B -> lounge instance stays alive until Guest B leaves
    expect(srv.roomManager.hasRoom(clubRoomKey)).toBe(true);
    inboxB.length = 0;
    srv.roomManager.handleClientRawMessage(connB, JSON.stringify({ type: 'club_leave_lounge' }));
    expect(latestWelcome(inboxB)?.roomId).toBe('sunbeam-plaza');
    expect(srv.roomManager.hasRoom(clubRoomKey)).toBe(false);

    // Guest B (last member) leaves -> club is deleted cleanly
    const lastLeaveRes = await srv.app.request('/api/clubs/leave', {
      method: 'POST',
      headers: { cookie: cookieFor(guestB) },
    });
    expect(lastLeaveRes.status).toBe(200);
    expect(srv.profiles.getClubById(club.id)).toBeNull();

    const checkRes = await srv.app.request('/api/clubs', {
      headers: { cookie: cookieFor(guestB) },
    });
    expect(checkRes.status).toBe(200);
    const checkData = (await checkRes.json()) as {
      myClub: ClubDetail | null;
      publicClubs: ClubSummary[];
    };
    expect(checkData.myClub).toBeNull();
    expect(checkData.publicClubs.some((c) => c.id === club.id)).toBe(false);
  });
});

describe('Combat tuning', () => {
  let manager: RoomManager | null = null;
  // tests/setup.ts turns rate limits off; these tests check exact defaults
  beforeEach(() => resetTuning());

  afterEach(() => {
    vi.useRealTimers();
    manager?.stopAll();
    manager = null;
    resetTuning();
  });

  function boot(isProduction: boolean) {
    manager = new RoomManager({ enableNpcLoop: false, isProduction });
    const inbox: ServerMessage[] = [];
    const conn = manager.addPlayer(TEST_USER, (m) => inbox.push(m));
    const send = (msg: object) => manager!.handleClientRawMessage(conn, JSON.stringify(msg));
    return { inbox, conn, send };
  }

  function latestEnemies(inbox: ServerMessage[]) {
    for (let i = inbox.length - 1; i >= 0; i -= 1) {
      const m = inbox[i];
      if (m?.type === 'combat_state') return m.state.enemies;
      if (m?.type === 'welcome' && m.combat) return m.combat.enemies;
    }
    return [];
  }

  it('clamps to knob range, ignores unknown paths, and round-trips overrides', () => {
    const knob = TUNING_KNOBS.find((k) => k.path === 'tuning.dodge.cooldownMs')!;
    const defaultCooldown = COMBAT_TUNING.dodge.cooldownMs;
    applyTuningOverrides({
      'tuning.dodge.cooldownMs': knob.max + 99_999,
      'config.SHIELD_CONFIG.regenPerSec': -5,
      'tuning.nope.value': 3,
    });
    expect(COMBAT_TUNING.dodge.cooldownMs).toBe(knob.max);
    expect(SHIELD_CONFIG.regenPerSec).toBe(0);
    expect(getTuningValue('tuning.nope.value')).toBeUndefined();

    const saved = getTuningOverrides();
    expect(saved).toEqual({
      'config.SHIELD_CONFIG.regenPerSec': 0,
      'tuning.dodge.cooldownMs': knob.max,
    });
    resetTuning();
    expect(getTuningOverrides()).toEqual({});
    expect(COMBAT_TUNING.dodge.cooldownMs).toBe(defaultCooldown);
    applyTuningOverrides(saved);
    expect(getTuningOverrides()).toEqual(saved);
  });

  it('generates per-enemy and enemy-ability knobs only', () => {
    const paths = new Set(TUNING_KNOBS.map((k) => k.path));
    for (const id of Object.keys(ENEMY_DEFS)) {
      expect(paths.has(`enemy.${id}.maxHp`)).toBe(true);
      expect(paths.has(`enemy.${id}.moveSpeed`)).toBe(true);
    }
    expect(paths.has('ability.wisp-bolt.telegraphMs')).toBe(true);
    expect(paths.has('ability.wisp-bolt.effects.0.amount')).toBe(true);
    expect(paths.has('ability.eclipse-nova-ring.cooldownMs')).toBe(true);
    expect(paths.has('ability.blade-slash.cooldownMs')).toBe(false);
    for (const k of TUNING_KNOBS) {
      const v = getTuningValue(k.path)!;
      expect(v, k.path).toBeGreaterThanOrEqual(k.min);
      expect(v, k.path).toBeLessThanOrEqual(k.max);
    }
  });

  it('haste-scaled timers: base at haste 1, never slower with more haste, never under the floor', () => {
    const t = COMBAT_TUNING;
    const s = t.scaling;
    expect(getHasteFactor(10, false)).toBeCloseTo(1 + 10 * s.hastePerPoint, 10);
    expect(getHasteFactor(10, true)).toBeCloseTo(1 + 10 * s.hastePerPoint + s.hasteBuff, 10);

    const timers: [string, (h: number) => number, number, number][] = [
      ['sword C1', (h) => getSwordStepRecoveryMs(1, h), SWORD_COMBO_STEPS[0].recoveryMs, t.sword.recoveryFloorMs],
      ['sword C3', (h) => getSwordStepRecoveryMs(3, h), SWORD_COMBO_STEPS[2].recoveryMs, t.sword.recoveryFloorMs],
      ['shot', getShotCooldownMs, BLASTER_CONFIG.shotCooldownMs, t.blaster.shotFloorMs],
      ['reload', getReloadMs, BLASTER_CONFIG.reloadMs, t.blaster.reloadFloorMs],
      ['bomb place', getBombPlaceCooldownMs, BOMB_CONFIG.placeCooldownMs, t.bomb.placeFloorMs],
      ['blaster charge', (h) => getChargeRecoveryMs('blaster', h), t.blaster.chargeRecoveryMs, t.blaster.chargeRecoveryFloorMs],
      ['bomb charge', (h) => getChargeRecoveryMs('bomb', h), BOMB_CONFIG.placeCooldownMs, t.bomb.chargeRecoveryFloorMs],
    ];
    for (const [name, fn, base, floor] of timers) {
      expect(fn(1), name).toBe(Math.max(floor, base));
      let prev = fn(1);
      for (const h of [1.2, 1.5, 2, 4, 100]) {
        const v = fn(h);
        expect(v, `${name} @${h}`).toBeLessThanOrEqual(prev);
        expect(v, `${name} @${h}`).toBeGreaterThanOrEqual(floor);
        prev = v;
      }
      expect(fn(100), name).toBe(floor);
    }
  });

  it('playerDamageMult scales sword hits and enemyHpMult scales enemy max HP', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T02:30:00Z'));
    applyTuningOverrides({
      'tuning.global.playerDamageMult': 0.5,
      'tuning.global.enemyHpMult': 2,
      'config.SWORD_COMBO_STEPS.0.windupMs': 0,
    });
    const { inbox, send } = boot(false);
    send({ type: 'switch_room', roomId: 'lantern-grove', spawnX: WISP.x - 55, spawnY: WISP.y });
    const wispBefore = latestEnemies(inbox).find((e) => e.enemyId === 'grove-wisp')!;
    expect(wispBefore.maxHp).toBe(ENEMY_DEFS['grove-wisp']!.maxHp * 2);

    send({ type: 'combat_attack', aimX: WISP.x, aimY: WISP.y });
    const wispAfter = latestEnemies(inbox).find((e) => e.enemyId === 'grove-wisp')!;
    const fullHit = scalePlayerDamage(20, computeCombatStats(DEFAULT_COMBAT_LOADOUT).power);
    expect(wispBefore.hp - wispAfter.hp).toBe(Math.round(fullHit * 0.5));
  });

  it('applies and broadcasts dev tuning only outside production', () => {
    const defaultDistance = COMBAT_TUNING.dodge.distance;
    const prod = boot(true);
    prod.send({ type: 'dev_combat_tuning', overrides: { 'tuning.dodge.distance': 10 } });
    expect(COMBAT_TUNING.dodge.distance).toBe(defaultDistance);
    expect(prod.inbox.some((m) => m.type === 'error')).toBe(true);
    manager?.stopAll();

    const dev = boot(false);
    const otherInbox: ServerMessage[] = [];
    const other = manager!.addPlayer({ ...TEST_USER, id: 'guest-other', username: 'Other' }, (m) =>
      otherInbox.push(m)
    );
    manager!.handleClientRawMessage(
      other,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: 600, spawnY: 155 })
    );
    dev.send({ type: 'dev_combat_tuning', overrides: { 'tuning.dodge.distance': 10 } });
    expect(COMBAT_TUNING.dodge.distance).toBe(10);
    const last = otherInbox.filter((m) => m.type === 'combat_tuning').at(-1);
    expect(last).toEqual({ type: 'combat_tuning', overrides: { 'tuning.dodge.distance': 10 } });

    dev.send({ type: 'dev_combat_tuning', overrides: {}, reset: true });
    expect(COMBAT_TUNING.dodge.distance).toBe(defaultDistance);
  });
});

describe('P4.1 Personal Lofts', () => {
  const sofa = (gx: number, gy: number, rot = 0): LoftLayoutItem => ({ itemId: 'sofa', gx, gy, rot });
  // Bookshelf wall across row 7 with a 2-tile gap on one side
  const wallWithGap = (gap: 'left' | 'right'): LoftLayoutItem[] => {
    const start = gap === 'left' ? 3 : 1;
    const items: LoftLayoutItem[] = [];
    for (let gx = start; gx + 2 <= start + 20; gx += 2) {
      items.push({ itemId: 'bookshelf', gx, gy: 7, rot: 0 });
    }
    items.push({ itemId: 'plant', gx: 23, gy: 7, rot: 0 });
    return items;
  };

  it('validates bounds, overlap, rotation, door, cap, and catalog ids', () => {
    expect(LOFT_ITEMS).toHaveLength(14);
    expect(validateLoftLayout([])).toEqual({ ok: true });
    expect(validateLoftLayout([sofa(1, 1)]).ok).toBe(true);
    // Edge ring stays clear
    expect(validateLoftLayout([sofa(0, 1)]).ok).toBe(false);
    expect(validateLoftLayout([sofa(23, 1)]).ok).toBe(false);
    expect(validateLoftLayout([sofa(22, 1)]).ok).toBe(true);
    // rot 1 swaps 2x1 -> 1x2: fits at gx 23, but not at gy 14
    expect(validateLoftLayout([sofa(23, 1, 1)]).ok).toBe(true);
    expect(validateLoftLayout([sofa(5, 14, 1)]).ok).toBe(false);
    expect(validateLoftLayout([sofa(5, 13, 1)]).ok).toBe(true);
    expect(validateLoftLayout([sofa(5, 5), sofa(6, 5)])).toEqual({ ok: false, error: 'Items overlap' });
    // Non-blocking rug may sit under blocking items
    expect(validateLoftLayout([{ itemId: 'rug', gx: 5, gy: 5, rot: 0 }, sofa(5, 5)]).ok).toBe(true);
    // Door approach tile (12, 14)
    expect(validateLoftLayout([sofa(1, 7)])).toEqual({ ok: false, error: 'Door blocked' });
    expect(validateLoftLayout([{ itemId: 'rug', gx: 11, gy: 13, rot: 0 }]).ok).toBe(true);
    const tooMany = Array.from({ length: LOFT_MAX_ITEMS + 1 }, () => ({ itemId: 'rug', gx: 2, gy: 2, rot: 0 }) as LoftLayoutItem);
    expect(validateLoftLayout(tooMany).ok).toBe(false);
    expect(validateLoftLayout([{ itemId: 'throne', gx: 2, gy: 2, rot: 0 } as unknown as LoftLayoutItem]).ok).toBe(false);
    expect(validateLoftLayout([{ ...sofa(2, 2), rot: 4 }]).ok).toBe(false);
  });

  it('compiles blocking items to rects and seats to seat props', () => {
    const def = compileLoftRoom([sofa(2, 3, 1), { itemId: 'rug', gx: 8, gy: 8, rot: 0 }, { itemId: 'stool', gx: 10, gy: 2, rot: 2 }]);
    expect(def.id).toBe('home-loft');
    expect(def.obstacles).toEqual([{ kind: 'rect', id: 'loft-item-0', x: 96, y: 144, width: 48, height: 96 }]);
    expect(def.props).toHaveLength(2);
    expect(def.props[0]).toMatchObject({ kind: 'seat', seatX: 120, seatY: 192, seatFacing: 'left' });
    expect(def.props[1]).toMatchObject({ kind: 'seat', seatX: 504, seatY: 120, seatFacing: 'up' });
    expect(def.portals[0]?.targetRoomId).toBe('sunbeam-plaza');
  });

  it('round-trips share codes and rejects garbage', () => {
    const layout = [sofa(2, 2), { itemId: 'aquarium', gx: 10, gy: 4, rot: 3 } as LoftLayoutItem];
    const code = encodeLoftShareCode(layout);
    expect(code.startsWith('PPL1.')).toBe(true);
    expect(decodeLoftShareCode(code)).toEqual(layout);
    expect(decodeLoftShareCode(`  ${code}\n`)).toEqual(layout);
    expect(decodeLoftShareCode('PPL1.')).toBeNull();
    expect(decodeLoftShareCode('PPL1.!!!')).toBeNull();
    expect(decodeLoftShareCode('PPL1.e30')).toBeNull(); // {}
    expect(decodeLoftShareCode('XYZ9.' + code.slice(5))).toBeNull();
    expect(decodeLoftShareCode(`PPL1.${'A'.repeat(LOFT_SHARE_MAX_LENGTH)}`)).toBeNull();
    expect(decodeLoftShareCode(42)).toBeNull();
    // Valid shape, invalid rules (overlap)
    expect(decodeLoftShareCode(encodeLoftShareCode([sofa(5, 5), sofa(5, 5)]))).toBeNull();
  });

  it('keeps a walk grid per loft and rebuilds it on layout change', () => {
    const roomA = 'home:grid-a';
    const roomB = 'home:grid-b';
    const crossesAt = (roomId: string) =>
      findPath(roomId, { x: 600, y: 200 }, { x: 600, y: 560 }).some((p) => p.x < 200)
        ? 'left'
        : 'right';
    try {
      setInstanceDecor(roomA, wallWithGap('right'));
      setInstanceDecor(roomB, wallWithGap('left'));
      expect(crossesAt(roomA)).toBe('right');
      expect(crossesAt(roomB)).toBe('left');
      setInstanceDecor(roomA, wallWithGap('left'));
      expect(crossesAt(roomA)).toBe('left');
    } finally {
      clearInstanceDecor(roomA);
      clearInstanceDecor(roomB);
    }
    expect(getRoomDefinition(roomA).obstacles).toHaveLength(0);
  });

  function bootLofts() {
    const store = new ProfileStore(':memory:');
    const manager = new RoomManager({ enableNpcLoop: false, lofts: store });
    const join = (id: string, username: string) => {
      store.upsertProfile({
        userId: id,
        provider: 'discord',
        username,
        avatarId: 'cosmo',
        avatarCustom: null,
        statusText: null,
        nameColor: 'default',
      });
      const inbox: ServerMessage[] = [];
      const user: AuthUser = { ...TEST_USER, id, username };
      const conn = manager.addPlayer(user, (m) => inbox.push(m));
      const send = (msg: unknown) => manager.handleClientRawMessage(conn, JSON.stringify(msg));
      return { id, conn, inbox, send };
    };
    const roomOf = (conn: string) => manager.getClientInfo(conn)?.roomId as string | undefined;
    const last = <T extends ServerMessage['type']>(inbox: ServerMessage[], type: T) =>
      [...inbox].reverse().find((m) => m.type === type) as Extract<ServerMessage, { type: T }> | undefined;
    return { store, manager, join, roomOf, last };
  }

  it('enforces door access per state, including friends', () => {
    const { store, manager, join, roomOf, last } = bootLofts();
    const owner = join('discord-owner', 'Ollie');
    const friend = join('discord-friend', 'Fern');
    const stranger = join('discord-stranger', 'Sam');
    store.addFriend(owner.id, friend.id, 'Fern', 'cosmo');

    stranger.send({ type: 'loft_enter', ownerId: 'discord-nobody' });
    expect(last(stranger.inbox, 'error')?.message).toBe('Loft not found');

    // Default door is unlisted: anyone with the id may enter
    stranger.send({ type: 'loft_enter', ownerId: publicId(owner.id) });
    expect(roomOf(stranger.conn)).toBe('home:discord-owner');
    const welcome = last(stranger.inbox, 'welcome');
    expect(welcome?.loft).toMatchObject({ ownerId: publicId(owner.id), ownerName: 'Ollie', door: 'unlisted', canEdit: false });
    expect(welcome?.roomName).toBe("Ollie's Loft");
    stranger.send({ type: 'switch_room', roomId: 'sunbeam-plaza' });
    expect(manager.hasRoom('home:discord-owner')).toBe(false);

    owner.send({ type: 'loft_set_door', door: 'locked' });
    stranger.send({ type: 'loft_enter', ownerId: publicId(owner.id) });
    expect(roomOf(stranger.conn)).toBe('sunbeam-plaza');
    expect(last(stranger.inbox, 'error')?.message).toBe('This loft is locked');
    friend.send({ type: 'loft_enter', ownerId: publicId(owner.id) });
    expect(roomOf(friend.conn)).toBe('home:discord-owner');
    owner.send({ type: 'loft_enter', ownerId: publicId(owner.id) });
    expect(last(owner.inbox, 'welcome')?.loft?.canEdit).toBe(true);
  });

  it('lets only the owner edit, persists, nudges, and broadcasts loft_state', () => {
    const { store, join, last } = bootLofts();
    const owner = join('discord-owner', 'Ollie');
    const guest = join('discord-guest', 'Gus');
    owner.send({ type: 'loft_enter', ownerId: publicId(owner.id) });
    guest.send({ type: 'loft_enter', ownerId: publicId(owner.id) });

    // Guest stands where a table will go
    guest.send({ type: 'move', x: 620, y: 660, facing: 'up' });
    guest.send({ type: 'loft_set_layout', layout: [sofa(2, 2)] });
    expect(last(guest.inbox, 'error')?.message).toBe('Only the owner can edit');

    owner.send({ type: 'loft_set_layout', layout: [sofa(1, 7)] });
    expect(last(owner.inbox, 'error')?.message).toBe('Door blocked');
    // Client footprints never reach the server: unknown fields are rejected by the schema
    owner.send({ type: 'loft_set_layout', layout: [{ ...sofa(2, 2), w: 1 }] });
    expect(last(owner.inbox, 'error')?.message).toBe('Invalid action payload');

    const layout: LoftLayoutItem[] = [{ itemId: 'table', gx: 12, gy: 12, rot: 0 }, sofa(2, 2)];
    guest.inbox.length = 0;
    owner.send({ type: 'loft_set_layout', layout });
    expect(store.getLoft(owner.id)?.layout).toEqual(layout);
    expect(last(guest.inbox, 'loft_state')?.loft).toMatchObject({ layout, canEdit: false });
    expect(last(owner.inbox, 'loft_state')?.loft.canEdit).toBe(true);
    // Guest was nudged out of the table rect (x 576-672, y 576-672)
    const moved = guest.inbox
      .flatMap((m) => (m.type === 'player_moves' ? m.moves : []))
      .filter((d) => d.id === guest.conn)
      .at(-1);
    expect(moved).toBeDefined();
    const inside = moved!.x > 576 - 16 && moved!.x < 672 + 16 && moved!.y > 576 - 16 && moved!.y < 672 + 16;
    expect(inside).toBe(false);
    expect(getRoomDefinition('home:discord-owner').obstacles).toHaveLength(2);

    // Outside the loft the owner cannot edit layout
    owner.send({ type: 'switch_room', roomId: 'sunbeam-plaza' });
    owner.send({ type: 'loft_set_layout', layout: [] });
    expect(last(owner.inbox, 'error')?.message).toBe('Only the owner can edit');
  });

  it('kicks disallowed visitors when the door locks', () => {
    const { join, roomOf, last } = bootLofts();
    const owner = join('discord-owner', 'Ollie');
    const visitor = join('discord-visitor', 'Vi');
    owner.send({ type: 'loft_enter', ownerId: publicId(owner.id) });
    visitor.send({ type: 'loft_enter', ownerId: publicId(owner.id) });
    expect(roomOf(visitor.conn)).toBe('home:discord-owner');
    owner.send({ type: 'loft_set_door', door: 'locked' });
    expect(roomOf(visitor.conn)).toBe('sunbeam-plaza');
    expect(roomOf(owner.conn)).toBe('home:discord-owner');
    expect(last(owner.inbox, 'loft_state')?.loft.door).toBe('locked');
  });

  it('lists only open lofts in rooms_update, online first', () => {
    const { join, last } = bootLofts();
    const a = join('discord-a', 'Ada');
    const b = join('discord-b', 'Bo');
    const c = join('discord-c', 'Cy');
    a.send({ type: 'loft_set_door', door: 'open' });
    b.send({ type: 'loft_set_door', door: 'open' });
    c.send({ type: 'loft_set_door', door: 'locked' });
    a.send({ type: 'loft_enter', ownerId: publicId(a.id) });
    a.send({ type: 'loft_set_layout', layout: [sofa(2, 2)] });
    const lofts = last(c.inbox, 'rooms_update')?.openLofts;
    expect(lofts).toEqual([
      { ownerId: publicId('discord-a'), ownerName: 'Ada', online: 1, items: 1 },
      { ownerId: publicId('discord-b'), ownerName: 'Bo', online: 0, items: 0 },
    ]);
  });

  it('reads bad stored layout JSON as an empty layout', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-lofts-'));
    const dbFile = path.join(tmpDir, 'lofts.sqlite');
    try {
      const store = new ProfileStore(dbFile);
      store.upsertProfile({
        userId: 'discord-x',
        provider: 'discord',
        username: 'Xan',
        avatarId: 'cosmo',
        avatarCustom: null,
        statusText: null,
        nameColor: 'default',
      });
      expect(store.getLoft('discord-x')).toEqual({ ownerId: 'discord-x', ownerName: 'Xan', door: 'unlisted', layout: [] });
      store.saveLoftLayout('discord-x', [sofa(2, 2)]);
      store.close();

      const raw = new DatabaseSync(dbFile);
      raw.prepare("UPDATE player_rooms SET layout_json = '{not json', door = 'ajar'").run();
      raw.close();

      const reopened = new ProfileStore(dbFile);
      expect(reopened.getLoft('discord-x')).toMatchObject({ layout: [], door: 'unlisted' });
      expect(reopened.getLoft('discord-missing')).toBeNull();
      reopened.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('character rename (#72)', () => {
  const makeConfig = (dbFile: string): AppConfig => ({
    port: 0,
    clientOrigin: 'http://localhost:5173',
    sessionSecret: TEST_SECRET,
    databasePath: dbFile,
    discordClientId: 'demo-client-id',
    discordClientSecret: 'demo-client-secret',
    discordRedirectUri: 'http://localhost:3001/api/auth/discord/callback',
    isDiscordConfigured: true,
    isProduction: false,
  });

  it('validates names: length, charset, profanity, reserved', () => {
    expect(usernameError('Moss')).toBeNull();
    expect(usernameError('sky-runner_2')).toBeNull();
    expect(usernameError('A')).toBe('Too short');
    expect(usernameError('x'.repeat(21))).toBe('Too long');
    expect(usernameError('Café')).toBe('Letters, numbers, - _');
    expect(usernameError('Big Moss')).toBe('Letters, numbers, - _');
    expect(usernameError('xXfuckXx')).toBe('Not allowed');
    expect(usernameError('milo')).toBe('Name reserved');
    expect(usernameError('Pixel_Plaza')).toBe('Name reserved');
    expect(usernameError('Milos')).toBeNull();
    expect(normalizeUsername('  Big   Moss ')).toBe('Big   Moss');
    expect(sanitizeUsernameSeed('  Big   Moss! ')).toBe('Big_Moss');
  });

  it('renames over PATCH /profile; a stale cookie and a restart keep the new name', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-rename-'));
    const dbFile = path.join(tmpDir, 'server.sqlite');
    let srv: PlazaServerInstance | null = null;
    try {
      srv = createPlazaServer(makeConfig(dbFile), {
        enableNpcLoop: false,
        staticDir: '/nonexistent',
        databasePath: dbFile,
      });
      const guestRes = await srv.app.request('/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'OldName' }),
      });
      const staleCookie = (guestRes.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
      const patch = (body: object) =>
        srv!.app.request('/api/auth/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: staleCookie },
          body: JSON.stringify(body),
        });

      expect((await patch({ username: 'Milo' })).status).toBe(400);
      expect((await patch({ username: 'x' })).status).toBe(400);
      expect((await patch({ username: 'New Name' })).status).toBe(400);

      const ok = await patch({ username: '  New_Name ' });
      expect(ok.status).toBe(200);
      expect(((await ok.json()) as { user: AuthUser }).user.username).toBe('New_Name');
      expect(ok.headers.get('set-cookie') ?? '').toContain(`${SESSION_COOKIE_NAME}=`);

      expect((await patch({ username: 'Third_Name' })).status).toBe(429);
      // Same name is a no-op, not a rate-limited rename.
      expect((await patch({ username: 'New_Name' })).status).toBe(200);

      // A later edit with the stale cookie must not write the old name back.
      const rude = await patch({ statusText: 'shit day' });
      expect(((await rude.json()) as { user: AuthUser }).user.statusText).toBe('**** day');
      expect((await patch({ statusText: 'hi' })).status).toBe(200);

      await srv.close();
      srv = createPlazaServer(makeConfig(dbFile), {
        enableNpcLoop: false,
        staticDir: '/nonexistent',
        databasePath: dbFile,
      });
      const me = (await (
        await srv.app.request('/api/auth/me', { headers: { Cookie: staleCookie } })
      ).json()) as { user: AuthUser | null };
      expect(me.user?.username).toBe('New_Name');
      expect(me.user?.statusText).toBe('hi');
    } finally {
      await srv?.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('Discord re-login keeps a saved rename', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-rename-dc-'));
    const dbFile = path.join(tmpDir, 'server.sqlite');
    const srv = createPlazaServer(makeConfig(dbFile), {
      enableNpcLoop: false,
      staticDir: '/nonexistent',
      databasePath: dbFile,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('/oauth2/token')
          ? new Response(JSON.stringify({ access_token: 'tok' }))
          : new Response(JSON.stringify({ id: '424242', username: 'dcname', global_name: 'Discord Name' }))
      )
    );
    try {
      const login = () =>
        srv.app.request('/api/auth/discord/callback?code=c&state=s', {
          headers: { Cookie: 'pp_oauth_state=s' },
        });
      expect((await login()).status).toBe(302);
      expect(srv.profiles.getProfile('discord-424242')?.username).toBe('Discord_Name');

      // #86: Discord names go through the player-name rules
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) =>
          url.includes('/oauth2/token')
            ? new Response(JSON.stringify({ access_token: 'tok' }))
            : new Response(JSON.stringify({ id: '777', username: 'admin', global_name: 'Admin ✨' }))
        )
      );
      expect((await login()).status).toBe(302);
      expect(srv.profiles.getProfile('discord-777')?.username).not.toMatch(/admin/i);

      // #97: Discord name collision adds numeric suffix
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) =>
          url.includes('/oauth2/token')
            ? new Response(JSON.stringify({ access_token: 'tok' }))
            : new Response(JSON.stringify({ id: '888', username: 'dc2', global_name: 'discord name' }))
        )
      );
      expect((await login()).status).toBe(302);
      expect(srv.profiles.getProfile('discord-888')?.username).toBe('discord_name2');

      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) =>
          url.includes('/oauth2/token')
            ? new Response(JSON.stringify({ access_token: 'tok' }))
            : new Response(JSON.stringify({ id: '424242', username: 'dcname', global_name: 'Discord Name' }))
        )
      );

      srv.profiles.updatePreferences('discord-424242', TEST_USER, { username: 'Renamed' });
      expect((await login()).status).toBe(302);
      expect(srv.profiles.getProfile('discord-424242')?.username).toBe('Renamed');
    } finally {
      vi.unstubAllGlobals();
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('arcade scores and friend names follow the player, not the name', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-rename-db-'));
    const dbFile = path.join(tmpDir, 'store.sqlite');
    // A pre-migration row keyed only by name survives the migration.
    const legacy = new DatabaseSync(dbFile);
    legacy.exec(`CREATE TABLE arcade_game_scores (game_id TEXT NOT NULL, username TEXT NOT NULL,
      score INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (game_id, username));
      INSERT INTO arcade_game_scores VALUES ('star-catch', 'OldTimer', 77, 1);`);
    legacy.close();

    const store = new ProfileStore(dbFile);
    try {
      const base = { provider: 'discord' as const, avatarId: 'sprout' as const, avatarCustom: null, statusText: null, nameColor: 'default' as const };
      store.upsertProfile({ ...base, userId: 'discord-a', username: 'Alice' });
      store.recordArcadeScore('discord-a', 'Alice', 40, 'star-catch');
      store.updatePreferences('discord-a', { ...TEST_USER, username: 'Alice' }, { username: 'Alicia' });
      // A new player who takes the old name starts from zero.
      store.upsertProfile({ ...base, userId: 'discord-b', username: 'Alice' });
      store.recordArcadeScore('discord-b', 'Alice', 5, 'star-catch');

      expect(store.getArcadeHighScores(5, 'star-catch').map((e) => [e.username, e.score])).toEqual([
        ['OldTimer', 77],
        ['Alicia', 40],
        ['Alice', 5],
      ]);

      store.addFriend('discord-b', 'discord-a', 'Alice', 'sprout');
      expect(store.listFriends('discord-b')[0]?.username).toBe('Alicia');
    } finally {
      store.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('WS rename broadcasts player_profile, rejects bad names, and is rate limited', () => {
    const room = new PlazaRoom({ enableNpcLoop: false });
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];
    const user = { ...TEST_USER, id: 'discord-ws-rename', username: 'Before' };
    const idA = room.addPlayer(user, (m) => inboxA.push(m));
    room.addPlayer({ ...TEST_USER, id: 'guest-ws-b', provider: 'guest' }, (m) => inboxB.push(m));

    room.handleClientRawMessage(idA, JSON.stringify({ type: 'profile', username: 'Nova' }));
    expect(inboxA.some((m) => m.type === 'error' && m.message === 'Name reserved')).toBe(true);

    room.handleClientRawMessage(idA, JSON.stringify({ type: 'profile', username: 'After' }));
    expect(
      inboxB.some((m) => m.type === 'player_profile' && m.id === idA && m.username === 'After')
    ).toBe(true);

    room.handleClientRawMessage(idA, JSON.stringify({ type: 'profile', username: 'Again' }));
    expect(inboxA.some((m) => m.type === 'error' && m.message === 'Try later')).toBe(true);
    expect(
      inboxB.some((m) => m.type === 'player_profile' && m.username === 'Again')
    ).toBe(false);
  });

  it('enforces unique case-insensitive names and no spaces across guest auth, HTTP rename, and WS rename (#97)', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-unique-names-'));
    const dbFile = path.join(tmpDir, 'unique.sqlite');
    const srv = createPlazaServer(makeConfig(dbFile), {
      enableNpcLoop: false,
      staticDir: '/nonexistent',
      databasePath: dbFile,
    });
    try {
      const postGuest = (body: object) =>
        srv.app.request('/api/auth/guest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });

      // Spaces & invalid charset refused on guest creation
      const spacedGuest = await postGuest({ username: 'Foo Bar' });
      expect(spacedGuest.status).toBe(400);
      expect(((await spacedGuest.json()) as { error: string }).error).toBe('Letters, numbers, - _');

      const longGuest = await postGuest({ username: 'x'.repeat(21) });
      expect(longGuest.status).toBe(400);
      expect(((await longGuest.json()) as { error: string }).error).toBe('Too long');

      // First guest claims 'alice'
      const g1Res = await postGuest({ username: 'alice' });
      expect(g1Res.status).toBe(200);
      const g1Cookie = (g1Res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

      // Second guest cannot take 'ALICE' (case-insensitive 409)
      const dupGuest = await postGuest({ username: 'ALICE' });
      expect(dupGuest.status).toBe(409);
      expect(((await dupGuest.json()) as { error: string }).error).toBe('Name taken');

      // Second guest takes 'Bob'
      const g2Res = await postGuest({ username: 'Bob' });
      expect(g2Res.status).toBe(200);
      const g2Cookie = (g2Res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

      const patchName = (cookie: string, username: string) =>
        srv.app.request('/api/auth/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ username }),
        });

      // Bob tries to rename to 'ALICE' -> 409 Name taken, WITHOUT burning Bob's 10m cooldown
      const takenRename = await patchName(g2Cookie, 'ALICE');
      expect(takenRename.status).toBe(409);
      expect(((await takenRename.json()) as { error: string }).error).toBe('Name taken');

      // Bob can immediately rename to an available name 'Bobby'
      const bobOk = await patchName(g2Cookie, 'Bobby');
      expect(bobOk.status).toBe(200);
      expect(((await bobOk.json()) as { user: AuthUser }).user.username).toBe('Bobby');

      // Case-only self-rename: 'alice' -> 'Alice' is allowed
      const selfCase = await patchName(g1Cookie, 'Alice');
      expect(selfCase.status).toBe(200);
      expect(((await selfCase.json()) as { user: AuthUser }).user.username).toBe('Alice');

      // Bob's old name 'Bob' is now free for a new guest
      const g3Res = await postGuest({ username: 'bob' });
      expect(g3Res.status).toBe(200);
      expect(((await g3Res.json()) as { user: AuthUser }).user.username).toBe('bob');

      // allocateUniqueUsername adds numeric suffix on collision (including auto-generated guest names)
      expect(srv.profiles.allocateUniqueUsername('Alice')).toBe('Alice2');
      expect(srv.profiles.allocateUniqueUsername('x'.repeat(20))).toBe('x'.repeat(20));
      srv.profiles.upsertProfile({
        userId: 'discord-long20',
        provider: 'discord',
        username: 'x'.repeat(20),
        avatarId: 'sprout',
        avatarCustom: null,
        statusText: null,
        nameColor: 'default',
      });
      const suffixed20 = srv.profiles.allocateUniqueUsername('x'.repeat(20));
      expect(suffixed20).toBe(`${'x'.repeat(19)}2`);
      expect(suffixed20.length).toBe(20);

      // WS rename checks uniqueness & spaces BEFORE burning wsRenameLimiter, and allows case-only self-rename
      const inboxA: ServerMessage[] = [];
      const inboxB: ServerMessage[] = [];
      const room = new PlazaRoom({
        enableNpcLoop: false,
        isUsernameTaken: (name, excludeId) => srv.profiles.isUsernameTaken(name, excludeId),
      });
      const idA = room.addPlayer({ ...TEST_USER, id: 'ws-u1', username: 'cedar' }, (m) => inboxA.push(m));
      room.addPlayer({ ...TEST_USER, id: 'ws-u2', username: 'Pine' }, (m) => inboxB.push(m));

      room.handleClientRawMessage(idA, JSON.stringify({ type: 'profile', username: 'Bad Name' }));
      expect(inboxA.at(-1)).toEqual({ type: 'error', message: 'Letters, numbers, - _' });

      // Taken in DB ('Alice')
      room.handleClientRawMessage(idA, JSON.stringify({ type: 'profile', username: 'alice' }));
      expect(inboxA.at(-1)).toEqual({ type: 'error', message: 'Name taken' });

      // Taken by live player in room ('Pine')
      room.handleClientRawMessage(idA, JSON.stringify({ type: 'profile', username: 'pine' }));
      expect(inboxA.at(-1)).toEqual({ type: 'error', message: 'Name taken' });

      // Cooldown wasn't consumed: case-only self-rename 'cedar' -> 'Cedar' succeeds
      room.handleClientRawMessage(idA, JSON.stringify({ type: 'profile', username: 'Cedar' }));
      expect(inboxB.some((m) => m.type === 'player_profile' && m.id === idA && m.username === 'Cedar')).toBe(true);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('migrates legacy spaced and duplicate usernames idempotently before creating unique index (#97)', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-name-migration-'));
    const dbFile = path.join(tmpDir, 'legacy.sqlite');
    try {
      // Build a pre-#97 user_profiles table with spaces, case-insensitive duplicates, 20-char collisions, and bad names
      const legacy = new DatabaseSync(dbFile);
      legacy.exec(`
        CREATE TABLE user_profiles (
          user_id TEXT PRIMARY KEY,
          provider TEXT NOT NULL,
          username TEXT NOT NULL,
          avatar_id TEXT NOT NULL,
          avatar_custom TEXT,
          status_text TEXT,
          name_color TEXT NOT NULL DEFAULT 'default',
          updated_at INTEGER NOT NULL
        );
      `);
      const ins = legacy.prepare(
        "INSERT INTO user_profiles (user_id, provider, username, avatar_id, updated_at) VALUES (?, 'discord', ?, 'sprout', ?)"
      );
      ins.run('u1', 'Foo Bar', 100);
      ins.run('u2', 'foo_bar', 200);
      ins.run('u3', 'FOO   BAR', 300);
      ins.run('u4', 'ExactMatch', 400);
      ins.run('u5', 'exactmatch', 500);
      ins.run('u6', '12345678901234567890', 600);
      ins.run('u7', '12345678901234567890', 700);
      ins.run('u8', '   ', 800);
      ins.run('u9', 'Admin', 900);
      legacy.close();

      const store1 = new ProfileStore(dbFile);
      const snapshot1 = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8', 'u9'].map((id) => [
        id,
        store1.getProfile(id)?.username,
      ]);
      expect(snapshot1).toEqual([
        ['u1', 'Foo_Bar'],
        ['u2', 'foo_bar2'],
        ['u3', 'FOO_BAR3'],
        ['u4', 'ExactMatch'],
        ['u5', 'exactmatch2'],
        ['u6', '12345678901234567890'],
        ['u7', '12345678901234567892'],
        ['u8', 'Player'],
        ['u9', 'Player2'],
      ]);

      // Unique index rejects case-insensitive duplicate insert
      expect(() =>
        store1.upsertProfile({
          userId: 'u10',
          provider: 'guest',
          username: 'FOO_BAR',
          avatarId: 'sprout',
          avatarCustom: null,
          statusText: null,
          nameColor: 'default',
        })
      ).toThrow(/UNIQUE constraint failed/i);
      store1.close();

      // Reopening is idempotent: all names remain identical
      const store2 = new ProfileStore(dbFile);
      const snapshot2 = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8', 'u9'].map((id) => [
        id,
        store2.getProfile(id)?.username,
      ]);
      expect(snapshot2).toEqual(snapshot1);
      store2.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Security quick wins (#80, #81, #83, #86)', () => {
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  afterEach(async () => {
    vi.restoreAllMocks();
    await server?.close();
    server = null;
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = null;
  });

  function boot(extra: Partial<AppConfig> = {}): PlazaServerInstance {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-sec-'));
    const dbFile = path.join(tmpDir, 'sec.sqlite');
    server = createPlazaServer(
      {
        port: 0,
        clientOrigin: 'http://localhost:5173',
        sessionSecret: TEST_SECRET,
        databasePath: dbFile,
        discordClientId: '',
        discordClientSecret: '',
        discordRedirectUri: '',
        isDiscordConfigured: false,
        isProduction: false,
        ...extra,
      },
      { enableNpcLoop: false, staticDir: '/nonexistent', databasePath: dbFile }
    );
    return server;
  }

  async function guestCookie(srv: PlazaServerInstance): Promise<{ cookie: string; id: string }> {
    const res = await srv.app.request('/api/auth/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'Twin', avatarId: 'mochi' }),
    });
    const json = (await res.json()) as { user: AuthUser };
    return { cookie: (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '', id: json.user.id };
  }

  it('a second socket for the same account replaces the first (4001, no duplicate player)', async () => {
    const srv = boot();
    await new Promise<void>((r) => srv.httpServer.listen(0, '127.0.0.1', r));
    const port = (srv.httpServer.address() as { port: number }).port;
    const { cookie, id } = await guestCookie(srv);
    const open = () => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: { Cookie: cookie } });
      const welcome = new Promise<string>((resolve) =>
        ws.on('message', (d) => {
          const m = JSON.parse(d.toString()) as ServerMessage;
          if (m.type === 'welcome') resolve(m.selfId);
        })
      );
      return { ws, welcome };
    };

    const a = open();
    expect(await a.welcome).toBe(publicId(id));
    const closedA = new Promise<number>((r) => a.ws.on('close', (code) => r(code)));
    const b = open();
    expect(await b.welcome).toBe(publicId(id));
    expect(await closedA).toBe(WS_CLOSE_REPLACED);

    const plaza = srv.roomManager.getRoom('sunbeam-plaza');
    expect(plaza.getClient(publicId(id))).toBeDefined();
    expect(plaza.getHumanCount()).toBe(1);
    b.ws.close();
  });

  it('seated moves land only on a real seat near the player', () => {
    const room = new PlazaRoom({ enableNpcLoop: false });
    const id = room.addPlayer(TEST_USER, () => {});
    const pos = () => ({ x: room.getClient(id)!.player.x, y: room.getClient(id)!.player.y });
    const start = pos();

    room.handleClientRawMessage(id, JSON.stringify({ type: 'move', x: 1e9, y: -5, facing: 'down', seated: true }));
    expect(Math.hypot(pos().x - start.x, pos().y - start.y)).toBeLessThan(200);

    // Walk next to the Sakura Bench, then sit
    const bench = mapProp('sunbeam-plaza', 'sakura-bench');
    const [L, R] = getPropSeats(bench) as [{ x: number; y: number }, { x: number; y: number }];
    const near = { x: bench.seatX!, y: bench.seatY! + 62 };
    room.getClient(id)!.player.x = near.x;
    room.getClient(id)!.player.y = near.y;
    room.handleClientRawMessage(id, JSON.stringify({ type: 'move', x: L.x, y: L.y, facing: 'down', seated: true }));
    expect(pos()).toEqual({ x: L.x, y: L.y });
  });

  it('benches seat players side by side and reject a held seat (#190)', () => {
    const bench = mapProp('sunbeam-plaza', 'sakura-bench');
    const [L, R] = getPropSeats(bench) as [{ x: number; y: number }, { x: number; y: number }];
    const near = { x: bench.seatX!, y: bench.seatY! + 62 };
    expect([L, R]).toEqual(bench.seatOffsets!.map((o) => ({ x: bench.seatX! + o, y: bench.seatY! })));
    const right = { x: near.x + 40, y: near.y };
    // Nearest free seat, then the other one, then none
    expect(findFreeSeat(bench, right.x, right.y, [])).toEqual(R);
    expect(findFreeSeat(bench, right.x, right.y, [{ ...R, seated: true }])).toEqual(L);
    expect(findFreeSeat(bench, right.x, right.y, [{ ...R, seated: false }])).toEqual(R);
    expect(
      findFreeSeat(bench, right.x, right.y, [
        { ...L, seated: true },
        { ...R, seated: true },
      ])
    ).toBeNull();
    // Single-seat props keep one spot; rotated loft benches spread along y
    const chair = mapProp('sunbeam-plaza', 'campfire-log-left');
    expect(getPropSeats(chair)).toEqual([{ x: chair.seatX, y: chair.seatY }]);
    const loft = compileLoftRoom([{ itemId: 'bench', gx: 4, gy: 4, rot: 1 }]);
    expect(getPropSeats(loft.props[0]!)).toHaveLength(2);
    expect(new Set(getPropSeats(loft.props[0]!).map((s) => s.x)).size).toBe(1);

    const room = new PlazaRoom({ enableNpcLoop: false });
    const idA = room.addPlayer(TEST_USER, () => {});
    const idB = room.addPlayer({ ...TEST_USER, id: 'guest-bench', username: 'Bencher', provider: 'guest' }, () => {});
    const a = room.getClient(idA)!.player;
    const b = room.getClient(idB)!.player;
    const sit = (id: string, x: number) =>
      room.handleClientRawMessage(id, JSON.stringify({ type: 'move', x, y: L.y, facing: 'down', seated: true }));
    a.x = b.x = near.x;
    a.y = b.y = near.y;
    sit(idA, L.x);
    expect(a).toMatchObject({ ...L, seated: true });
    // Held seat: no stacking
    sit(idB, L.x);
    expect(b.seated).toBe(false);
    expect(b.x === L.x && b.y === L.y).toBe(false);
    b.x = near.x;
    b.y = near.y;
    sit(idB, R.x);
    expect(b).toMatchObject({ ...R, seated: true });
    // Re-sending your own seat is fine; standing frees it
    sit(idA, L.x);
    expect(a.seated).toBe(true);
    room.handleClientRawMessage(idA, JSON.stringify({ type: 'move', x: L.x, y: L.y + 32, facing: 'down' }));
    expect(a.seated).toBe(false);
    b.x = near.x;
    b.y = near.y;
    room.removePlayer(idB);
    const idC = room.addPlayer({ ...TEST_USER, id: 'guest-bench-2', username: 'Sitter', provider: 'guest' }, () => {});
    const c = room.getClient(idC)!.player;
    c.x = near.x;
    c.y = near.y;
    sit(idC, R.x);
    expect(c.seated).toBe(true);
    sit(idC, L.x);
    expect(c).toMatchObject({ ...L, seated: true });
  });

  it('guest ids are full UUIDs', async () => {
    const { id } = await guestCookie(boot());
    expect(id).toMatch(/^guest-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it('feedback webhook blocks mentions', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    const srv = boot({ feedbackWebhookUrl: 'https://discord.example/webhook' });
    const { cookie } = await guestCookie(srv);
    const res = await srv.app.request('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ category: 'bug', message: '@everyone hello there' }),
    });
    expect(res.status).toBe(200);
    const call = fetchSpy.mock.calls.find(([url]) => url === 'https://discord.example/webhook');
    expect(JSON.parse(String(call?.[1]?.body)).allowed_mentions).toEqual({ parse: [] });
  });
});

describe('Movement and room-entry trust (#81)', () => {
  it('move spam cannot add distance', () => {
    vi.useFakeTimers();
    const room = new PlazaRoom({ enableNpcLoop: false });
    const id = room.addPlayer(TEST_USER, () => {});
    const p = room.getClient(id)!.player;
    const start = { x: p.x, y: p.y };
    for (let i = 1; i <= 100; i++) {
      room.handleClientRawMessage(id, JSON.stringify({ type: 'move', x: start.x + i * 40, y: start.y, facing: 'right' }));
    }
    const w = COMBAT_TUNING.world;
    expect(Math.hypot(p.x - start.x, p.y - start.y)).toBeLessThanOrEqual(w.moveBurstPx + 1);

    // One second refills at most one second of travel plus the burst
    vi.advanceTimersByTime(5000);
    const mid = { x: p.x, y: p.y };
    for (let i = 1; i <= 100; i++) {
      room.handleClientRawMessage(id, JSON.stringify({ type: 'move', x: mid.x, y: mid.y + i * 40, facing: 'down' }));
    }
    expect(Math.hypot(p.x - mid.x, p.y - mid.y)).toBeLessThanOrEqual(PLAYER_SPEED * w.moveRateMult + w.moveBurstPx + 1);
  });

  it('production room switch uses the door spawn, not client coordinates', () => {
    const manager = new RoomManager({ enableNpcLoop: false });
    const id = manager.addPlayer(TEST_USER, () => {});
    manager.handleClientRawMessage(
      id,
      JSON.stringify({ type: 'switch_room', roomId: 'cozy-library', spawnX: 900, spawnY: 600 })
    );
    const p = manager.getRoom('cozy-library').getClient(id)!.player;
    expect(Math.hypot(p.x - 118, p.y - 400)).toBeLessThan(40);
  });

  it('combat HP and cooldowns survive a room hop; chat limits too', () => {
    const manager = new RoomManager({ enableNpcLoop: false });
    const id = manager.addPlayer(TEST_USER, () => {});
    manager.switchRoom(id, 'lantern-grove');
    const runtime = () =>
      (manager.getRoom('lantern-grove').combat as unknown as {
        players: Map<string, { hp: number; dodgeReadyAt: number }>;
      }).players.get(id)!;
    Object.assign(runtime(), { hp: 3, dodgeReadyAt: Date.now() + 60_000 });
    const chatStamps = () =>
      (manager.getRoom(manager.getClientInfo(id)!.roomId).getClient(id) as unknown as { chatTimestamps: number[] })
        .chatTimestamps;
    chatStamps().push(Date.now());

    manager.switchRoom(id, 'sunbeam-plaza');
    expect(chatStamps()).toHaveLength(1);
    manager.switchRoom(id, 'lantern-grove');
    expect(runtime().hp).toBe(3);
    expect(runtime().dodgeReadyAt).toBeGreaterThan(Date.now());
    expect(chatStamps()).toHaveLength(1);
  });

  it('dungeon entry needs the gate', () => {
    const manager = new RoomManager({ enableNpcLoop: false });
    const inbox: ServerMessage[] = [];
    const id = manager.addPlayer(TEST_USER, (m) => inbox.push(m));
    manager.switchRoom(id, 'lantern-grove', { x: getDungeonExitSpawn().x + 700, y: 500 });
    manager.handleClientRawMessage(id, JSON.stringify({ type: 'dungeon_enter', dungeonId: 'sunken-crypt' }));
    expect(manager.getClientInfo(id)?.roomId).toBe('lantern-grove');

    Object.assign(manager.getRoom('lantern-grove').getClient(id)!.player, getDungeonExitSpawn());
    manager.handleClientRawMessage(id, JSON.stringify({ type: 'dungeon_enter', dungeonId: 'sunken-crypt' }));
    expect(manager.getClientInfo(id)?.roomId?.startsWith('dungeon:sunken-crypt:')).toBe(true);
  });

  it('Run Again counts as a dungeon entry (#204)', () => {
    const entries: string[] = [];
    const manager = new RoomManager({
      enableNpcLoop: false,
      onPlayerAction: (userId, a) => {
        if (a.kind === 'dungeon_enter') entries.push(`${userId}:${a.dungeonId}`);
      },
    });
    const id = manager.addPlayer(TEST_USER, () => {});
    manager.switchRoom(id, 'lantern-grove', getDungeonExitSpawn());
    manager.handleClientRawMessage(id, JSON.stringify({ type: 'dungeon_enter', dungeonId: 'sunken-crypt' }));
    expect(entries).toHaveLength(1);
    manager.getRoom(manager.getClientInfo(id)!.roomId).combat!.dungeonRun!.wipe();
    manager.handleClientRawMessage(id, JSON.stringify({ type: 'dungeon_post_action', action: 'again' }));
    expect(entries).toEqual([entries[0], entries[0]]);
  });
});

describe('Server-side checks on Sunbeam sources (#82)', () => {
  let server: PlazaServerInstance | null = null;
  let tmpDir: string | null = null;

  afterEach(async () => {
    await server?.close();
    server = null;
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
    tmpDir = null;
  });

  function boot(): PlazaServerInstance {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-82-'));
    const dbFile = path.join(tmpDir, 'src.sqlite');
    server = createPlazaServer(
      {
        port: 0,
        clientOrigin: 'http://localhost:5173',
        sessionSecret: TEST_SECRET,
        databasePath: dbFile,
        discordClientId: '',
        discordClientSecret: '',
        discordRedirectUri: '',
        isDiscordConfigured: false,
        isProduction: false,
      },
      { enableNpcLoop: false, staticDir: '/nonexistent', databasePath: dbFile }
    );
    return server;
  }

  it('the daily hard cap pays nothing above it', () => {
    expect(calculateSoftDailyReward(50, COMBAT_TUNING.economy.dailyHardCap - 3).granted).toBe(3);
    expect(calculateSoftDailyReward(50, COMBAT_TUNING.economy.dailyHardCap).granted).toBe(0);
    expect(calculateSoftDailyReward(1, COMBAT_TUNING.economy.dailyHardCap + 100).granted).toBe(0);
  });

  it('arcade scores need a started round near a cabinet and a possible score', () => {
    vi.useFakeTimers();
    const room = new PlazaRoom({ enableNpcLoop: false });
    const inbox: ServerMessage[] = [];
    const id = room.addPlayer(TEST_USER, (m) => inbox.push(m));
    const send = (m: object) => room.handleClientRawMessage(id, JSON.stringify(m));
    const boards = () => inbox.filter((m) => m.type === 'arcade_leaderboard');

    send({ type: 'arcade_score', score: 10 });
    const cabinet = mapProp('sunbeam-plaza', 'arcade-cabinet');
    Object.assign(room.getClient(id)!.player, farFrom('sunbeam-plaza', cabinet));
    send({ type: 'arcade_start', gameId: 'star-catch' });
    vi.advanceTimersByTime(15_000);
    send({ type: 'arcade_score', score: 10 });
    expect(boards()).toHaveLength(0);

    Object.assign(room.getClient(id)!.player, { x: cabinet.x, y: cabinet.y + 90 });
    send({ type: 'arcade_start', gameId: 'star-catch' });
    vi.advanceTimersByTime(1_000);
    send({ type: 'arcade_score', score: 999 });
    expect(boards()).toHaveLength(0);

    send({ type: 'arcade_start', gameId: 'star-catch' });
    vi.advanceTimersByTime(15_000);
    send({ type: 'arcade_score', score: 40 });
    expect(boards()).toHaveLength(1);
  });

  it('brewing needs the station and one start per host per window across rooms', () => {
    vi.useFakeTimers();
    const manager = new RoomManager({ enableNpcLoop: false });
    const inbox: ServerMessage[] = [];
    const id = manager.addPlayer(TEST_USER, (m) => inbox.push(m));
    const plaza = manager.getRoom('sunbeam-plaza');
    const start = () =>
      manager.handleClientRawMessage(
        id,
        JSON.stringify({ type: 'brew_start', propId: 'cafe-brew-station', recipeId: 'sunbeam-latte' })
      );

    const bar = mapProp('sunbeam-plaza', 'cafe-brew-station');
    Object.assign(plaza.getClient(id)!.player, farFrom('sunbeam-plaza', bar));
    start();
    expect(plaza.getActiveBrews()).toHaveLength(0);

    Object.assign(plaza.getClient(id)!.player, { x: bar.x, y: bar.y + 92 });
    start();
    expect(plaza.getActiveBrews()).toHaveLength(1);
    vi.advanceTimersByTime(BREW_DURATION_MS);
    expect(plaza.getActiveBrews()).toHaveLength(0);

    // Rooftop bar right after: still on cooldown
    const rooftopBar = mapProp('rooftop-lounge', 'rooftop-brew-bar');
    manager.switchRoom(id, 'rooftop-lounge', { x: rooftopBar.x, y: rooftopBar.y + 88 });
    manager.handleClientRawMessage(
      id,
      JSON.stringify({ type: 'brew_start', propId: 'rooftop-brew-bar', recipeId: 'sunbeam-latte' })
    );
    expect(manager.getRoom('rooftop-lounge').getActiveBrews()).toHaveLength(0);
    expect(inbox.some((m) => m.type === 'error' && m.message === 'Brew again soon')).toBe(true);
  });

  it('Café Bot matches pay once per cooldown window', () => {
    vi.useFakeTimers();
    const srv = boot();
    const inbox: ServerMessage[] = [];
    const conn = srv.roomManager.addPlayer(TEST_USER, (m) => inbox.push(m));
    const send = (m: object) => srv.roomManager.handleClientRawMessage(conn, JSON.stringify(m));
    const playBotMatch = () => {
      send({ type: 'tabletop_join', propId: 'cafe-table-connect4' });
      send({ type: 'tabletop_add_bot', propId: 'cafe-table-connect4' });
      for (let i = 0; i < 80; i++) {
        const t = srv.room.minigames.getTabletops().find((x) => x.propId === 'cafe-table-connect4');
        if (t?.status === 'finished') break;
        send({ type: 'tabletop_move', propId: 'cafe-table-connect4', col: i % CONNECT4_COLS });
        vi.advanceTimersByTime(600);
      }
      send({ type: 'tabletop_leave', propId: 'cafe-table-connect4' });
    };
    const payouts = () =>
      inbox.filter((m) => m.type === 'economy_update' && /Connect 4/.test(m.toast ?? '')).length;

    playBotMatch();
    expect(payouts()).toBe(1);
    playBotMatch();
    expect(payouts()).toBe(1);
    vi.advanceTimersByTime(COMBAT_TUNING.economy.botRewardCooldownMs);
    playBotMatch();
    expect(payouts()).toBe(2);
  });
});

describe('Rate limits and broadcast load (#85)', () => {
  it('shared message budget drops the overflow', () => {
    const l = COMBAT_TUNING.limits;
    Object.assign(l, { msgPerSec: 20, msgBurst: 5 });
    const manager = new RoomManager({ enableNpcLoop: false });
    const seen: ServerMessage[] = [];
    const id = manager.addPlayer(TEST_USER, (m) => seen.push(m));
    seen.length = 0;
    for (let i = 0; i < 10; i++) {
      manager.handleClientRawMessage(id, JSON.stringify({ type: 'profile', nameColor: 'rose' }));
    }
    expect(seen.filter((m) => m.type === 'player_profile')).toHaveLength(5);
    manager.stopAll();
  });

  it('room switch cooldown, and rooms_update at most once per window', () => {
    vi.useFakeTimers();
    const l = COMBAT_TUNING.limits;
    Object.assign(l, { roomSwitchCooldownMs: 1000, cooldownBurst: 1, roomsUpdateMs: 1000 });
    const manager = new RoomManager({ enableNpcLoop: false });
    const seen: ServerMessage[] = [];
    const id = manager.addPlayer(TEST_USER, (m) => seen.push(m));
    const other = manager.addPlayer({ ...TEST_USER, id: 'guest-other', username: 'Other' }, () => {});
    vi.advanceTimersByTime(2000);
    seen.length = 0;

    manager.handleClientRawMessage(id, JSON.stringify({ type: 'switch_room', roomId: 'cozy-library' }));
    manager.handleClientRawMessage(id, JSON.stringify({ type: 'switch_room', roomId: 'rooftop-lounge' }));
    expect(manager.getClientInfo(id)?.roomId).toBe('cozy-library');
    expect(seen.some((m) => m.type === 'error' && m.message === 'Slow down')).toBe(true);

    manager.switchRoom(other, 'cozy-library');
    manager.switchRoom(other, 'sunbeam-plaza');
    expect(seen.filter((m) => m.type === 'rooms_update')).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(seen.filter((m) => m.type === 'rooms_update')).toHaveLength(2);
    manager.stopAll();
  });

  it('guestbook: per-user cooldown and per-room cap per user', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-gb-'));
    const dbFile = path.join(tmpDir, 'gb.sqlite');
    const srv = createPlazaServer(
      {
        port: 0,
        clientOrigin: 'http://localhost:5173',
        sessionSecret: TEST_SECRET,
        databasePath: dbFile,
        discordClientId: '',
        discordClientSecret: '',
        discordRedirectUri: 'http://localhost/cb',
        isDiscordConfigured: false,
        isProduction: false,
      },
      { enableNpcLoop: false, staticDir: '/nonexistent', databasePath: dbFile }
    );
    try {
      const guest = async (username: string) =>
        ((
          await srv.app.request('/api/auth/guest', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username }),
          })
        ).headers.get('set-cookie') ?? '').split(';')[0]!;
      const a = await guest('Alpha');
      const b = await guest('Bravo');
      const post = (cookie: string, note: string) =>
        srv.app.request('/api/social/guestbook/cozy-library', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ note }),
        });

      expect((await post(b, 'b note')).status).toBe(200);
      for (let i = 0; i < 6; i++) expect((await post(a, `a ${i}`)).status).toBe(200);
      const notes = srv.profiles.listGuestbook('cozy-library').map((e) => e.note);
      expect(notes).toContain('b note');
      expect(notes.filter((n) => n.startsWith('a '))).toEqual(['a 5', 'a 4', 'a 3']);

      COMBAT_TUNING.limits.guestbookCooldownMs = 30_000;
      const c = await guest('Charlie');
      expect((await post(c, 'first')).status).toBe(200);
      expect((await post(c, 'too soon')).status).toBe(429);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Guest limits (#83)', () => {
  it('production blocks guests from trades and stalls', () => {
    const manager = new RoomManager({ enableNpcLoop: false });
    const guestMsgs: ServerMessage[] = [];
    const mainMsgs: ServerMessage[] = [];
    const guest = manager.addPlayer(
      { ...TEST_USER, id: 'guest-abc', username: 'Guesty', provider: 'guest' },
      (m) => guestMsgs.push(m)
    );
    const main = manager.addPlayer(TEST_USER, (m) => mainMsgs.push(m));
    const blocked = (msgs: ServerMessage[]) =>
      msgs.some((m) => m.type === 'error' && m.message === 'Discord sign-in needed');

    manager.handleClientRawMessage(guest, JSON.stringify({ type: 'trade_request', targetId: main }));
    expect(blocked(guestMsgs)).toBe(true);
    manager.handleClientRawMessage(main, JSON.stringify({ type: 'trade_request', targetId: guest }));
    expect(blocked(mainMsgs)).toBe(true);

    guestMsgs.length = 0;
    manager.switchRoom(guest, 'lantern-market');
    manager.handleClientRawMessage(
      guest,
      JSON.stringify({
        type: 'stall_open',
        matId: 'market-mat-1',
        title: 'Shop',
        listings: [{ itemId: 'warm-cocoa', qty: 1, unitPrice: 20 }],
      })
    );
    expect(blocked(guestMsgs)).toBe(true);
    manager.stopAll();
  });

  it('caps new guests per IP per hour in production', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-guests-'));
    const dbFile = path.join(tmpDir, 'g.sqlite');
    const srv = createPlazaServer(
      {
        port: 0,
        clientOrigin: 'http://localhost:5173',
        sessionSecret: 'a-very-strong-random-production-secret',
        databasePath: dbFile,
        discordClientId: '',
        discordClientSecret: '',
        discordRedirectUri: 'http://localhost/cb',
        isDiscordConfigured: false,
        isProduction: true,
      },
      { enableNpcLoop: false, staticDir: '/nonexistent', databasePath: dbFile }
    );
    try {
      COMBAT_TUNING.economy.guestsPerIpPerHour = 2;
      const make = () =>
        srv.app.request('/api/auth/guest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
      expect((await make()).status).toBe(200);
      expect((await make()).status).toBe(200);
      expect((await make()).status).toBe(429);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Privacy and access (#84)', () => {
  const boot = () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-plaza-privacy-'));
    const dbFile = path.join(tmpDir, 'p.sqlite');
    const srv = createPlazaServer(
      {
        port: 0,
        clientOrigin: 'http://localhost:5173',
        sessionSecret: TEST_SECRET,
        databasePath: dbFile,
        discordClientId: '',
        discordClientSecret: '',
        discordRedirectUri: 'http://localhost/cb',
        isDiscordConfigured: false,
        isProduction: false,
      },
      { enableNpcLoop: false, staticDir: '/nonexistent', databasePath: dbFile }
    );
    return { srv, done: async () => { await srv.close(); fs.rmSync(tmpDir, { recursive: true, force: true }); } };
  };

  it('logout revokes the cookie everywhere', async () => {
    const { srv, done } = boot();
    try {
      const res = await srv.app.request('/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'Leaver' }),
      });
      const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0]!;
      const me = async () =>
        ((await (await srv.app.request('/api/auth/me', { headers: { Cookie: cookie } })).json()) as {
          user: AuthUser | null;
        }).user;
      expect((await me())?.username).toBe('Leaver');
      await srv.app.request('/api/auth/logout', { method: 'POST', headers: { Cookie: cookie } });
      // A copy of the old cookie no longer works
      expect(await me()).toBeNull();
    } finally {
      await done();
    }
  });

  it('private clubs refuse direct joins', () => {
    const { srv, done } = boot();
    try {
      const base = { provider: 'discord' as const, avatarCustom: null, statusText: null, nameColor: 'default' as const };
      srv.profiles.upsertProfile({ ...base, userId: 'discord-host', username: 'Host', avatarId: 'sprout' });
      srv.profiles.upsertProfile({ ...base, userId: 'discord-snoop', username: 'Snoop', avatarId: 'sprout' });
      const created = srv.profiles.createClub('discord-host', {
        name: 'Quiet Club',
        tag: 'QT',
        emblemId: 'lantern',
        isPublicRoom: false,
        membersCanDecorate: true,
      });
      if (!created.ok) throw new Error(created.error);
      expect(srv.profiles.joinClub('discord-snoop', created.club.id)).toEqual({ ok: false, error: 'Invite only' });
    } finally {
      void done();
    }
  });
});

describe('Party system core (#98)', () => {
  function setupPartyWorld(options?: { isProduction?: boolean }) {
    const rm = new RoomManager({
      enableNpcLoop: false,
      isProduction: options?.isProduction ?? false,
    });
    const pm = new PartyManager(rm, { enableTimer: false });
    rm.attachPartyHandler(pm);

    const inboxes = new Map<string, ServerMessage[]>();
    const add = (
      id: string,
      username: string,
      opts?: { provider?: 'discord' | 'guest'; roomId?: 'sunbeam-plaza' | 'lantern-grove' | 'cozy-library' }
    ) => {
      const inbox: ServerMessage[] = [];
      inboxes.set(id, inbox);
      const user: AuthUser = {
        id,
        username,
        provider: opts?.provider ?? 'guest',
        avatarId: 'cosmo',
        avatarCustom: null,
        statusText: null,
        nameColor: 'default',
      };
      const connId = rm.addPlayer(user, (m) => inbox.push(m), opts?.roomId ?? 'sunbeam-plaza');
      return { connId, user, inbox };
    };

    const send = (connId: string, msg: object) => {
      rm.handleClientRawMessage(connId, JSON.stringify(msg));
    };

    const lastPartyState = (inbox: ServerMessage[]) => {
      const msg = [...inbox].reverse().find((m) => m.type === 'party_state');
      return msg && msg.type === 'party_state' ? msg.party : undefined;
    };

    const lastInvite = (inbox: ServerMessage[]) => {
      const msg = [...inbox].reverse().find((m) => m.type === 'party_invite');
      return msg && msg.type === 'party_invite' ? msg.invite : undefined;
    };

    const lastError = (inbox: ServerMessage[]) => {
      const msg = [...inbox].reverse().find((m) => m.type === 'error');
      return msg && msg.type === 'error' ? msg.message : undefined;
    };

    return { rm, pm, add, send, lastPartyState, lastInvite, lastError };
  }

  it('registers party tuning knobs and partyInviteCooldownMs', () => {
    expect(COMBAT_TUNING.party.maxSize).toBe(4);
    expect(COMBAT_TUNING.party.inviteTimeoutMs).toBe(60_000);
    expect(COMBAT_TUNING.party.offlineGraceMs).toBe(300_000);
    expect(TUNING_KNOBS.some((k) => k.path === 'tuning.party.maxSize' && k.group === 'party')).toBe(true);
    expect(TUNING_KNOBS.some((k) => k.path === 'tuning.party.inviteTimeoutMs' && k.group === 'party')).toBe(true);
    expect(TUNING_KNOBS.some((k) => k.path === 'tuning.party.offlineGraceMs' && k.group === 'party')).toBe(true);
    expect(
      TUNING_KNOBS.some((k) => k.path === 'tuning.limits.partyInviteCooldownMs' && k.group === 'limits')
    ).toBe(true);
  });

  it('handles invite by id and case-insensitive name, decline without lingering party, and accept', () => {
    const { pm, add, send, lastPartyState, lastInvite } = setupPartyWorld();
    const a = add('guest-a', 'Alice');
    const b = add('guest-b', 'Bob');
    const c = add('guest-c', 'Charlie');

    // Invite by targetId -> decline -> no 1-person party lingers
    send(a.connId, { type: 'party_invite', targetId: b.connId });
    const inv1 = lastInvite(b.inbox);
    expect(inv1).toBeDefined();
    expect(inv1?.fromName).toBe('Alice');
    expect(pm.getPartyForUser('guest-a')).toBeNull();

    send(b.connId, { type: 'party_respond', partyId: inv1!.partyId, accept: false });
    expect(b.inbox.some((m) => m.type === 'party_invite_cleared' && m.partyId === inv1!.partyId)).toBe(true);
    expect(pm.getPartyForUser('guest-a')).toBeNull();
    expect(pm.getPartyForUser('guest-b')).toBeNull();

    // Invite by case-insensitive targetName -> accept -> creates party with Alice as leader
    send(a.connId, { type: 'party_invite', targetName: 'bOb' });
    const inv2 = lastInvite(b.inbox);
    expect(inv2).toBeDefined();
    send(b.connId, { type: 'party_respond', partyId: inv2!.partyId, accept: true });

    const partyA = lastPartyState(a.inbox);
    const partyB = lastPartyState(b.inbox);
    expect(partyA).not.toBeNull();
    expect(partyA?.leaderId).toBe(publicId('guest-a'));
    expect(partyA?.members.map((m) => m.userId)).toEqual([publicId('guest-a'), publicId('guest-b')]);
    expect(partyB?.id).toBe(partyA?.id);
    expect(pm.getPartyMemberIds(partyA!.id)).toEqual(['guest-a', 'guest-b']);
    expect(pm.getPartyById(partyA!.id)?.leaderId).toBe(publicId('guest-a'));

    // Leader invites 3rd member
    send(a.connId, { type: 'party_invite', targetName: 'charlie' });
    expect(lastPartyState(a.inbox)?.pendingInvites).toHaveLength(1);
    const inv3 = lastInvite(c.inbox)!;
    send(c.connId, { type: 'party_respond', partyId: inv3.partyId, accept: true });
    expect(lastPartyState(c.inbox)?.members.map((m) => m.userId)).toEqual([
      publicId('guest-a'),
      publicId('guest-b'),
      publicId('guest-c'),
    ]);
    expect(lastPartyState(a.inbox)?.pendingInvites).toHaveLength(0);
  });

  it('expires invites after inviteTimeoutMs, counts pending invites toward maxSize, and limits 1 invite per target', () => {
    vi.useFakeTimers();
    const baseNow = 1_700_000_000_000;
    vi.setSystemTime(baseNow);

    const { pm, add, send, lastInvite, lastError } = setupPartyWorld();
    COMBAT_TUNING.party.maxSize = 3;
    const a = add('guest-a', 'Alice');
    const b = add('guest-b', 'Bob');
    const c = add('guest-c', 'Charlie');
    const d = add('guest-d', 'Dana');
    const e = add('guest-e', 'Eve');

    // Solo Alice invites Bob and Charlie (1 + 2 pending = 3 == maxSize)
    send(a.connId, { type: 'party_invite', targetId: b.connId });
    send(a.connId, { type: 'party_invite', targetId: c.connId });

    // Third simultaneous invite from solo Alice exceeds cap (pending invites count toward cap!)
    send(a.connId, { type: 'party_invite', targetId: d.connId });
    expect(lastError(a.inbox)).toBe('Party is full');

    // One pending invite per target: Eve cannot also invite Bob while Alice's invite is pending
    send(e.connId, { type: 'party_invite', targetId: b.connId });
    expect(lastError(e.inbox)).toBe('Player already has an invite');

    // Reject self, NPC, and offline targets
    send(e.connId, { type: 'party_invite', targetId: e.connId });
    expect(lastError(e.inbox)).toBe('Cannot invite yourself');
    send(e.connId, { type: 'party_invite', targetId: 'npc-milo' });
    expect(lastError(e.inbox)).toBe('Cannot invite townsfolk');
    send(e.connId, { type: 'party_invite', targetName: 'NobodyOnline' });
    expect(lastError(e.inbox)).toBe('Player is not online');

    // Advance past 60_000ms invite timeout -> tick clears expired invites & frees cap slot
    const invBob = lastInvite(b.inbox)!;
    vi.setSystemTime(baseNow + COMBAT_TUNING.party.inviteTimeoutMs + 1);
    pm.tick(Date.now());
    expect(b.inbox.some((m) => m.type === 'party_invite_cleared' && m.partyId === invBob.partyId)).toBe(true);

    // Expired invite cannot be accepted
    send(b.connId, { type: 'party_respond', partyId: invBob.partyId, accept: true });
    expect(lastError(b.inbox)).toBe('Party invite expired');

    // Eve can now invite Bob since Alice's invite expired
    send(e.connId, { type: 'party_invite', targetId: b.connId });
    expect(lastInvite(b.inbox)?.fromId).toBe(publicId('guest-e'));
  });

  it('enforces #85 per-type cooldown on party_invite', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_700_000_000_000);
    const { add, send } = setupPartyWorld();
    COMBAT_TUNING.limits.partyInviteCooldownMs = 2_000;
    COMBAT_TUNING.limits.cooldownBurst = 1;

    const a = add('guest-a', 'Alice');
    const b = add('guest-b', 'Bob');
    const c = add('guest-c', 'Charlie');

    send(a.connId, { type: 'party_invite', targetId: b.connId });
    expect(a.inbox.some((m) => m.type === 'error')).toBe(false);

    // Immediate second invite hits per-type cooldown
    send(a.connId, { type: 'party_invite', targetId: c.connId });
    expect(a.inbox.some((m) => m.type === 'error' && m.message === 'Slow down')).toBe(true);

    // After 2000ms cooldown passes, invite succeeds
    vi.advanceTimersByTime(2_000);
    a.inbox.length = 0;
    send(a.connId, { type: 'party_invite', targetId: c.connId });
    expect(a.inbox.some((m) => m.type === 'error')).toBe(false);
    expect(c.inbox.some((m) => m.type === 'party_invite')).toBe(true);
  });

  it('enforces leader-only invite/kick/promote, allows anyone to leave, hands off leader, and disbands at 1 member', () => {
    const { pm, add, send, lastPartyState, lastInvite, lastError } = setupPartyWorld();
    const a = add('guest-a', 'Alice');
    const b = add('guest-b', 'Bob');
    const c = add('guest-c', 'Charlie');
    const d = add('guest-d', 'Dana');

    // Form 3-person party: Alice (leader), Bob, Charlie
    send(a.connId, { type: 'party_invite', targetId: b.connId });
    send(b.connId, { type: 'party_respond', partyId: lastInvite(b.inbox)!.partyId, accept: true });
    send(a.connId, { type: 'party_invite', targetId: c.connId });
    send(c.connId, { type: 'party_respond', partyId: lastInvite(c.inbox)!.partyId, accept: true });

    // Non-leader Bob cannot invite, kick, or promote
    send(b.connId, { type: 'party_invite', targetId: d.connId });
    expect(lastError(b.inbox)).toBe('Only the party leader can invite');
    send(b.connId, { type: 'party_kick', targetId: c.connId });
    expect(lastError(b.inbox)).toBe('Only the party leader can kick');
    send(b.connId, { type: 'party_promote', targetId: c.connId });
    expect(lastError(b.inbox)).toBe('Only the party leader can promote');

    // Leader cannot kick self
    send(a.connId, { type: 'party_kick', targetId: a.connId });
    expect(lastError(a.inbox)).toBe('Cannot kick yourself');

    // Leader promotes Charlie -> Charlie becomes leader
    send(a.connId, { type: 'party_promote', targetId: c.connId });
    expect(lastPartyState(c.inbox)?.leaderId).toBe(publicId('guest-c'));

    // Charlie (new leader) leaves -> earliest-joined online member (Alice) becomes leader
    send(c.connId, { type: 'party_leave' });
    expect(lastPartyState(c.inbox)).toBeNull();
    expect(lastPartyState(a.inbox)?.leaderId).toBe(publicId('guest-a'));
    expect(lastPartyState(a.inbox)?.members.map((m) => m.userId)).toEqual([
      publicId('guest-a'),
      publicId('guest-b'),
    ]);

    // Alice invites Dana (pending), then kicks Bob -> only Alice left -> party disbands and Dana's invite clears!
    send(a.connId, { type: 'party_invite', targetId: d.connId });
    const pendingId = lastInvite(d.inbox)!.partyId;
    send(a.connId, { type: 'party_kick', targetId: b.connId });
    expect(lastPartyState(b.inbox)).toBeNull();
    expect(lastPartyState(a.inbox)).toBeNull();
    expect(pm.getPartyForUser('guest-a')).toBeNull();
    expect(d.inbox.some((m) => m.type === 'party_invite_cleared' && m.partyId === pendingId)).toBe(true);
  });

  it('keeps disconnected members offline, promotes earliest online member on leader drop, reconnects in grace, and removes after 5 min', () => {
    vi.useFakeTimers();
    const t0 = 1_700_000_000_000;
    vi.setSystemTime(t0);

    const { rm, pm, add, send, lastPartyState, lastInvite, lastError } = setupPartyWorld();
    const a = add('guest-a', 'Alice');
    const b = add('guest-b', 'Bob');
    const c = add('guest-c', 'Charlie');

    send(a.connId, { type: 'party_invite', targetId: b.connId });
    vi.setSystemTime(t0 + 100);
    send(b.connId, { type: 'party_respond', partyId: lastInvite(b.inbox)!.partyId, accept: true });

    send(a.connId, { type: 'party_invite', targetId: c.connId });
    vi.setSystemTime(t0 + 200);
    send(c.connId, { type: 'party_respond', partyId: lastInvite(c.inbox)!.partyId, accept: true });

    // Leader Alice drops -> Bob (earliest-joined online) immediately becomes leader, Alice stays offline
    vi.setSystemTime(t0 + 1_000);
    rm.removePlayer(a.connId);
    const afterDrop = lastPartyState(b.inbox)!;
    expect(afterDrop.leaderId).toBe(publicId('guest-b'));
    expect(afterDrop.members.find((m) => m.userId === publicId('guest-a'))?.online).toBe(false);

    // Bob cannot promote offline Alice
    send(b.connId, { type: 'party_promote', targetId: publicId('guest-a') });
    expect(lastError(b.inbox)).toBe('Player must be online to be promoted');

    // Alice reconnects within 5 min grace -> stays in party, online = true
    vi.setSystemTime(t0 + 1_000 + 60_000);
    const a2 = add('guest-a', 'Alice');
    const afterReconnect = lastPartyState(a2.inbox)!;
    expect(afterReconnect.leaderId).toBe(publicId('guest-b'));
    expect(afterReconnect.members.find((m) => m.userId === publicId('guest-a'))?.online).toBe(true);

    // Charlie drops and stays offline past offlineGraceMs (300_000ms) -> removed by tick
    const charlieDropAt = t0 + 100_000;
    vi.setSystemTime(charlieDropAt);
    rm.removePlayer(c.connId);
    expect(lastPartyState(b.inbox)?.members).toHaveLength(3);

    vi.setSystemTime(charlieDropAt + COMBAT_TUNING.party.offlineGraceMs - 1);
    pm.tick(Date.now());
    expect(lastPartyState(b.inbox)?.members).toHaveLength(3);

    vi.setSystemTime(charlieDropAt + COMBAT_TUNING.party.offlineGraceMs);
    pm.tick(Date.now());
    expect(lastPartyState(b.inbox)?.members.map((m) => m.userId)).toEqual([
      publicId('guest-a'),
      publicId('guest-b'),
    ]);

    // Now Alice drops and times out -> only Bob remains -> party disbands!
    const aliceDrop2 = charlieDropAt + COMBAT_TUNING.party.offlineGraceMs + 1000;
    vi.setSystemTime(aliceDrop2);
    rm.removePlayer(a2.connId);
    vi.setSystemTime(aliceDrop2 + COMBAT_TUNING.party.offlineGraceMs);
    pm.tick(Date.now());
    expect(lastPartyState(b.inbox)).toBeNull();
    expect(pm.getPartyForUser('guest-b')).toBeNull();
  });

  it('allows guests in production (no #83 guest block) and persists across zones with adventure HP vitals', () => {
    const { rm, pm, add, send, lastPartyState, lastInvite } = setupPartyWorld({ isProduction: true });
    const g1 = add('guest-prod-1', 'GuestOne', { provider: 'guest', roomId: 'sunbeam-plaza' });
    const g2 = add('guest-prod-2', 'GuestTwo', { provider: 'guest', roomId: 'cozy-library' });

    // Cross-room invite works for guests even in production!
    send(g1.connId, { type: 'party_invite', targetName: 'GuestTwo' });
    const inv = lastInvite(g2.inbox);
    expect(inv).toBeDefined();
    send(g2.connId, { type: 'party_respond', partyId: inv!.partyId, accept: true });

    const initial = lastPartyState(g1.inbox)!;
    expect(initial.members).toHaveLength(2);
    expect(initial.members.find((m) => m.userId === publicId('guest-prod-1'))?.inAdventureZone).toBe(false);
    expect(initial.members.find((m) => m.userId === publicId('guest-prod-1'))?.hp).toBeUndefined();

    // GuestOne moves to Lantern Grove (adventure zone) -> party persists & reports HP vitals to GuestTwo in Cozy Library!
    rm.switchRoom(g1.connId, 'lantern-grove');
    const afterGrove = lastPartyState(g2.inbox)!;
    expect(afterGrove.id).toBe(initial.id);
    const m1 = afterGrove.members.find((m) => m.userId === publicId('guest-prod-1'))!;
    expect(m1.roomId).toBe('lantern-grove');
    expect(m1.inAdventureZone).toBe(true);
    expect(m1.hp).toBeGreaterThan(0);
    expect(m1.maxHp).toBeGreaterThan(0);
    expect(m1.fainted).toBe(false);

    // GuestTwo stays in Cozy Library -> still inAdventureZone === false with no HP fields
    const m2 = afterGrove.members.find((m) => m.userId === publicId('guest-prod-2'))!;
    expect(m2.inAdventureZone).toBe(false);
    expect(m2.hp).toBeUndefined();

    // Also persists when entering a Dungeon instance
    const groveRoom = rm.getRoom('lantern-grove');
    const gate = getRoomDefinition('lantern-grove').props.find((p) => p.kind === 'dungeon_gate')!;
    groveRoom.getClient(g1.connId)!.player.x = gate.x;
    groveRoom.getClient(g1.connId)!.player.y = gate.y;
    const instId = rm.enterDungeon(g1.connId, 'sunken-crypt');
    expect(instId).not.toBeNull();
    const afterDungeon = pm.getPartyForUser('guest-prod-1')!;
    expect(afterDungeon.members.find((m) => m.userId === publicId('guest-prod-1'))?.inAdventureZone).toBe(true);
    expect(afterDungeon.members.find((m) => m.userId === publicId('guest-prod-1'))?.hp).toBeGreaterThan(0);
  });
});

describe('Issue #99: Slash commands, combat lastCombatAt & name-based party invites', () => {
  afterEach(() => {
    vi.useRealTimers();
    resetTuning();
  });

  it('parseSlashCommand parses /inv, /invite, /leave, usage errors, unknown commands, and normal chat', () => {
    expect(parseSlashCommand('hello world')).toBeNull();
    expect(parseSlashCommand('  hey /inv bob')).toBeNull();
    expect(parseSlashCommand('')).toBeNull();

    expect(parseSlashCommand('/inv Alice')).toEqual({ kind: 'invite', targetName: 'Alice' });
    expect(parseSlashCommand('/INV bob_42')).toEqual({ kind: 'invite', targetName: 'bob_42' });
    expect(parseSlashCommand('  /invite   Sunny-Peer  ')).toEqual({
      kind: 'invite',
      targetName: 'Sunny-Peer',
    });

    expect(parseSlashCommand('/inv')).toEqual({ kind: 'error', message: 'Usage: /inv name' });
    expect(parseSlashCommand('/invite   ')).toEqual({ kind: 'error', message: 'Usage: /inv name' });
    expect(parseSlashCommand('/inv Alice Bob')).toEqual({
      kind: 'error',
      message: 'Usage: /inv name',
    });

    expect(parseSlashCommand('/leave')).toEqual({ kind: 'leave' });
    expect(parseSlashCommand('  /LEAVE  ')).toEqual({ kind: 'leave' });
    expect(parseSlashCommand('/leave now')).toEqual({ kind: 'error', message: 'Usage: /leave' });

    expect(parseSlashCommand('/dance')).toEqual({ kind: 'error', message: 'Unknown command' });
    expect(parseSlashCommand('/')).toEqual({ kind: 'error', message: 'Unknown command' });
  });

  it('stamps CombatPlayerState.lastCombatAt when dealing damage or taking HP/shield damage, but not on dodge', () => {
    vi.useFakeTimers();
    const t0 = new Date('2026-12-18T12:00:00Z').getTime();
    vi.setSystemTime(t0);

    const rm = new RoomManager({ enableNpcLoop: false, isProduction: false });
    const userA: AuthUser = { ...TEST_USER, id: 'combat-99-a', username: 'FighterA' };
    const userB: AuthUser = { ...TEST_USER, id: 'combat-99-b', username: 'ShieldB' };
    const inboxA: ServerMessage[] = [];
    const inboxB: ServerMessage[] = [];

    const connA = rm.addPlayer(userA, (m) => inboxA.push(m));
    const connB = rm.addPlayer(userB, (m) => inboxB.push(m));

    // Place FighterA near grove-wisp and ShieldB near grove-bramble-east
    rm.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: WISP.x - 55, spawnY: WISP.y })
    );
    rm.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'switch_room', roomId: 'lantern-grove', spawnX: BRAMBLE.x - 40, spawnY: BRAMBLE.y })
    );

    const groveRoom = rm.getRoom('lantern-grove');
    const initialSnap = groveRoom.combat!.getSnapshot(Date.now());
    expect(initialSnap.players.find((p) => p.connectionId === connA)?.lastCombatAt).toBe(0);
    expect(initialSnap.players.find((p) => p.connectionId === connB)?.lastCombatAt).toBe(0);

    // 1. Dealing damage stamps lastCombatAt on FighterA
    vi.advanceTimersByTime(100);
    const attackNow = Date.now();
    rm.handleClientRawMessage(
      connA,
      JSON.stringify({ type: 'combat_attack', aimX: WISP.x, aimY: WISP.y })
    );
    // Advance past sword C1 windup so pendingStrike runs applyEnemyHit
    vi.advanceTimersByTime(120);
    groveRoom.tickCombat(120, Date.now());
    const afterDeal = groveRoom.combat!.getSnapshot(Date.now());
    const fighterAfterDeal = afterDeal.players.find((p) => p.connectionId === connA)!;
    expect(fighterAfterDeal.lastCombatAt).toBeGreaterThanOrEqual(attackNow);
    expect(afterDeal.players.find((p) => p.connectionId === connB)?.lastCombatAt).toBe(0);

    // 2. Taking damage (HP or shield block) stamps lastCombatAt on ShieldB
    // Raise shield on ShieldB and advance ticks until moss-bramble hits ShieldB's shield or HP
    rm.handleClientRawMessage(
      connB,
      JSON.stringify({ type: 'combat_shield', active: true, aimX: BRAMBLE.x, aimY: BRAMBLE.y })
    );
    // Wait past perfect guard window (200ms) so enemy hit damages shield rather than parrying
    vi.advanceTimersByTime(300);
    groveRoom.tickCombat(50, Date.now());
    let shieldBHit = false;
    for (let i = 0; i < 120; i += 1) {
      vi.advanceTimersByTime(50);
      groveRoom.tickCombat(50, Date.now());
      const snap = groveRoom.combat!.getSnapshot(Date.now());
      const sb = snap.players.find((p) => p.connectionId === connB)!;
      if (sb.lastCombatAt > 0) {
        shieldBHit = true;
        expect(sb.shieldHp < sb.shieldMaxHp || sb.hp < sb.maxHp).toBe(true);
        break;
      }
    }
    expect(shieldBHit).toBe(true);
  });

  it('PartyManager resolves case-insensitive targetName across online rooms and rejects bad/offline names', () => {
    const rm = new RoomManager({ enableNpcLoop: false });
    const pm = new PartyManager(rm, { enableTimer: false });
    rm.attachPartyHandler(pm);
    const aliceInbox: ServerMessage[] = [];
    const bobInbox: ServerMessage[] = [];
    const aliceConn = rm.addPlayer(
      { ...TEST_USER, id: 'guest-99-a', username: 'AliceStar', provider: 'guest' },
      (m) => aliceInbox.push(m),
      'sunbeam-plaza'
    );
    rm.addPlayer(
      { ...TEST_USER, id: 'guest-99-b', username: 'BobMoon', provider: 'guest' },
      (m) => bobInbox.push(m),
      'lantern-grove'
    );

    pm.handleMessage(aliceConn, { type: 'party_invite', targetName: 'bobmoon' });
    expect(bobInbox.some((m) => m.type === 'party_invite')).toBe(true);

    pm.handleMessage(aliceConn, { type: 'party_invite', targetName: 'OfflineGhost' });
    const err = [...aliceInbox].reverse().find((m) => m.type === 'error');
    expect(err?.type === 'error' ? err.message : '').toBe('Player is not online');
  });
});

describe('Party Dungeons (#100)', () => {
  afterEach(() => {
    vi.useRealTimers();
    resetTuning();
  });

  function setupPartyDungeonWorld() {
    const rm = new RoomManager({ enableNpcLoop: false, isProduction: false });
    const pm = new PartyManager(rm, { enableTimer: false });
    rm.attachPartyHandler(pm);

    const gate = getRoomDefinition('lantern-grove').props.find((p) => p.kind === 'dungeon_gate')!;

    const add = (
      id: string,
      username: string,
      roomId: 'sunbeam-plaza' | 'lantern-grove' | 'cozy-library' = 'lantern-grove',
      atGate = false
    ) => {
      const inbox: ServerMessage[] = [];
      const user: AuthUser = {
        id,
        username,
        provider: 'guest',
        avatarId: 'cosmo',
        avatarCustom: null,
        statusText: null,
        nameColor: 'default',
      };
      const connId = rm.addPlayer(user, (m) => inbox.push(m), roomId);
      if (atGate && roomId === 'lantern-grove') {
        const client = rm.getRoom('lantern-grove').getClient(connId)!;
        client.player.x = gate.x;
        client.player.y = gate.y;
      }
      return { connId, user, inbox };
    };

    const send = (connId: string, msg: object) => {
      rm.handleClientRawMessage(connId, JSON.stringify(msg));
    };

    const formParty = (
      leader: ReturnType<typeof add>,
      members: Array<ReturnType<typeof add>>
    ): string => {
      let partyId = '';
      for (const m of members) {
        send(leader.connId, { type: 'party_invite', targetId: m.connId });
        const inv = [...m.inbox].reverse().find((x) => x.type === 'party_invite');
        if (!inv || inv.type !== 'party_invite') throw new Error('Expected party_invite');
        partyId = inv.invite.partyId;
        send(m.connId, { type: 'party_respond', partyId, accept: true });
      }
      return partyId;
    };

    const lastWelcome = (inbox: ServerMessage[]) => {
      const msg = [...inbox].reverse().find((m) => m.type === 'welcome');
      return msg && msg.type === 'welcome' ? msg : undefined;
    };

    const lastError = (inbox: ServerMessage[]) => {
      const msg = [...inbox].reverse().find((m) => m.type === 'error');
      return msg && msg.type === 'error' ? msg.message : undefined;
    };

    const lastDungeonPrompt = (inbox: ServerMessage[]) => {
      const msg = [...inbox].reverse().find((m) => m.type === 'party_dungeon_prompt');
      return msg && msg.type === 'party_dungeon_prompt' ? msg.prompt : undefined;
    };

    return { rm, pm, gate, add, send, formParty, lastWelcome, lastError, lastDungeonPrompt };
  }

  it('pulls party members at the gate into dungeon:<id>:<partyId>, ignores bystanders, and prompts members elsewhere', () => {
    const { rm, add, send, formParty, lastWelcome, lastDungeonPrompt } = setupPartyDungeonWorld();
    const leader = add('pd-leader', 'Leader', 'lantern-grove', true);
    const gateMate = add('pd-gate', 'GateMate', 'lantern-grove', true);
    const awayMate = add('pd-away', 'AwayMate', 'sunbeam-plaza', false);
    const farGroveMate = add('pd-far', 'FarGrove', 'lantern-grove', false);
    const bystander = add('pd-stranger', 'Stranger', 'lantern-grove', true);

    // Move farGroveMate far away from the gate inside lantern-grove
    const farClient = rm.getRoom('lantern-grove').getClient(farGroveMate.connId)!;
    farClient.player.x = getDungeonExitSpawn().x + 700;
    farClient.player.y = 500;

    const partyId = formParty(leader, [gateMate, awayMate, farGroveMate]);
    for (const p of [leader, gateMate, awayMate, farGroveMate, bystander]) p.inbox.length = 0;

    send(leader.connId, { type: 'dungeon_enter', dungeonId: 'sunken-crypt', difficulty: 'normal' });

    const expectedInstanceId = `dungeon:sunken-crypt:${partyId}`;
    expect(lastWelcome(leader.inbox)?.roomId).toBe(expectedInstanceId);
    expect(lastWelcome(gateMate.inbox)?.roomId).toBe(expectedInstanceId);
    expect(rm.getDungeonPartyId(expectedInstanceId)).toBe(partyId);

    // Bystander at gate is NOT pulled in
    expect(lastWelcome(bystander.inbox)).toBeUndefined();
    expect(rm.getRoom('lantern-grove').getClient(bystander.connId)).toBeDefined();

    // Party members elsewhere get a Join prompt
    const awayPrompt = lastDungeonPrompt(awayMate.inbox);
    const farPrompt = lastDungeonPrompt(farGroveMate.inbox);
    expect(awayPrompt).toEqual({
      instanceId: expectedInstanceId,
      dungeonId: 'sunken-crypt',
      dungeonName: 'Sunken Lantern Crypt',
      difficulty: 'normal',
      leaderName: 'Leader',
    });
    expect(farPrompt?.instanceId).toBe(expectedInstanceId);
    expect(lastDungeonPrompt(leader.inbox)).toBeUndefined();
    expect(lastDungeonPrompt(gateMate.inbox)).toBeUndefined();
  });

  it('a member who leaves the run gets the prompt again and rejoins the same instance (#260)', () => {
    const { rm, add, send, formParty, lastWelcome, lastDungeonPrompt } = setupPartyDungeonWorld();
    const leader = add('rj-leader', 'Leader', 'lantern-grove', true);
    const mate = add('rj-mate', 'Mate', 'lantern-grove', true);
    const partyId = formParty(leader, [mate]);
    send(leader.connId, { type: 'dungeon_enter', dungeonId: 'sunken-crypt', difficulty: 'normal' });
    const instanceId = `dungeon:sunken-crypt:${partyId}`;
    expect(lastWelcome(mate.inbox)?.roomId).toBe(instanceId);
    expect(lastDungeonPrompt(mate.inbox)).toBeUndefined();

    mate.inbox.length = 0;
    send(mate.connId, { type: 'dungeon_leave' });
    expect(lastWelcome(mate.inbox)?.roomId).toBe('lantern-grove');
    expect(lastDungeonPrompt(mate.inbox)).toEqual({
      instanceId,
      dungeonId: 'sunken-crypt',
      dungeonName: 'Sunken Lantern Crypt',
      difficulty: 'normal',
      leaderName: 'Leader',
    });
    // The leader, still inside, gets no prompt
    expect(lastDungeonPrompt(leader.inbox)).toBeUndefined();

    mate.inbox.length = 0;
    send(mate.connId, { type: 'dungeon_join_party', instanceId });
    expect(lastWelcome(mate.inbox)?.roomId).toBe(instanceId);
  });

  it('no rejoin prompt once the run is over (#260)', () => {
    const { rm, add, send, formParty, lastDungeonPrompt } = setupPartyDungeonWorld();
    const leader = add('ro-leader', 'Leader', 'lantern-grove', true);
    const mate = add('ro-mate', 'Mate', 'lantern-grove', true);
    const partyId = formParty(leader, [mate]);
    send(leader.connId, { type: 'dungeon_enter', dungeonId: 'sunken-crypt', difficulty: 'normal' });
    const run = rm.getRoom(`dungeon:sunken-crypt:${partyId}`).combat!.dungeonRun!;
    expect(run.wipe()).toBe(true);
    mate.inbox.length = 0;
    send(mate.connId, { type: 'dungeon_leave' });
    expect(lastDungeonPrompt(mate.inbox)).toBeUndefined();
  });

  it('refuses non-leader starting a new party dungeon and blocks non-members from joining', () => {
    const { rm, add, send, formParty, lastWelcome, lastError } = setupPartyDungeonWorld();
    const leader = add('nl-leader', 'Leader', 'lantern-grove', true);
    const member = add('nl-member', 'Member', 'lantern-grove', true);
    const outsider = add('nl-outsider', 'Outsider', 'sunbeam-plaza', false);

    const partyId = formParty(leader, [member]);
    member.inbox.length = 0;

    // Non-leader cannot start when no party dungeon exists yet
    send(member.connId, { type: 'dungeon_enter', dungeonId: 'sunken-crypt' });
    expect(lastError(member.inbox)).toBe('Only party leader can start');
    expect(lastWelcome(member.inbox)).toBeUndefined();

    // Leader starts the dungeon
    leader.inbox.length = 0;
    send(leader.connId, { type: 'dungeon_enter', dungeonId: 'sunken-crypt' });
    const instanceId = `dungeon:sunken-crypt:${partyId}`;
    expect(lastWelcome(leader.inbox)?.roomId).toBe(instanceId);

    // Non-member cannot join the party's dungeon instance
    outsider.inbox.length = 0;
    send(outsider.connId, { type: 'dungeon_join_party', instanceId });
    expect(lastError(outsider.inbox)).toBe('Party members only');
    expect(lastWelcome(outsider.inbox)).toBeUndefined();
    expect(rm.getRoom(instanceId).getHumanCount()).toBe(2);
  });

  it('allows late-join via prompt and gate until the boss is pulled, then refuses after boss pull or clear', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T12:00:00Z'));

    const { rm, gate, add, send, formParty, lastWelcome, lastError, lastDungeonPrompt } =
      setupPartyDungeonWorld();
    const leader = add('lj-leader', 'Leader', 'lantern-grove', true);
    const promptMate = add('lj-prompt', 'PromptMate', 'sunbeam-plaza', false);
    const gateMate = add('lj-gate', 'GateMate', 'cozy-library', false);
    const tooLateMate = add('lj-late', 'TooLateMate', 'sunbeam-plaza', false);

    const partyId = formParty(leader, [promptMate, gateMate, tooLateMate]);
    for (const p of [leader, promptMate, gateMate, tooLateMate]) p.inbox.length = 0;

    // Enter Eclipse Sanctum (run starts in the intro; no boss yet)
    send(leader.connId, {
      type: 'dungeon_enter',
      dungeonId: 'eclipse-sanctum',
      difficulty: 'starlit-hard',
    });
    const instanceId = `dungeon:eclipse-sanctum:${partyId}`;
    expect(lastWelcome(leader.inbox)?.roomId).toBe(instanceId);
    const room = rm.getRoom(instanceId);
    expect(room.isDungeonBossPulled()).toBe(false);

    // 1. Late-join via dungeon_join_party prompt succeeds before boss pull
    const prompt = lastDungeonPrompt(promptMate.inbox)!;
    expect(prompt.instanceId).toBe(instanceId);
    promptMate.inbox.length = 0;
    send(promptMate.connId, { type: 'dungeon_join_party', instanceId: prompt.instanceId });
    expect(lastWelcome(promptMate.inbox)?.roomId).toBe(instanceId);
    expect(
      promptMate.inbox.some((m) => m.type === 'party_dungeon_cleared' && m.instanceId === instanceId)
    ).toBe(true);

    // 2. Late-join via dungeon_enter at the gate succeeds before boss pull
    rm.switchRoom(gateMate.connId, 'lantern-grove', { x: gate.x, y: gate.y });
    gateMate.inbox.length = 0;
    send(gateMate.connId, { type: 'dungeon_enter', dungeonId: 'eclipse-sanctum' });
    expect(lastWelcome(gateMate.inbox)?.roomId).toBe(instanceId);
    expect(room.getHumanCount()).toBe(3);

    // 3. Run reaches the boss room; leader hits the Eclipse Archon -> boss is now pulled!
    jumpRun(room.combat!, BOSS_ROOM);
    expect(room.isDungeonBossPulled()).toBe(false);
    const boss = room.combat!.getSnapshot().enemies.find((e) => e.enemyId === 'eclipse-archon')!;
    const leaderClient = room.getClient(leader.connId)!;
    leaderClient.player.x = boss.x;
    leaderClient.player.y = boss.y - 40;
    send(leader.connId, { type: 'combat_attack', aimX: boss.x, aimY: boss.y });
    vi.advanceTimersByTime(300);
    room.combat!.tick(Date.now());
    expect(room.isDungeonBossPulled()).toBe(true);

    // 4. Late-join after boss pull is refused (both via dungeon_join_party and via gate dungeon_enter)
    tooLateMate.inbox.length = 0;
    send(tooLateMate.connId, { type: 'dungeon_join_party', instanceId });
    expect(lastError(tooLateMate.inbox)).toBe('Boss already pulled');
    expect(lastWelcome(tooLateMate.inbox)).toBeUndefined();
    expect(
      tooLateMate.inbox.some((m) => m.type === 'party_dungeon_cleared' && m.instanceId === instanceId)
    ).toBe(true);

    rm.switchRoom(tooLateMate.connId, 'lantern-grove', { x: gate.x, y: gate.y });
    tooLateMate.inbox.length = 0;
    send(tooLateMate.connId, { type: 'dungeon_enter', dungeonId: 'eclipse-sanctum' });
    expect(lastError(tooLateMate.inbox)).toBe('Boss already pulled');
    expect(lastWelcome(tooLateMate.inbox)).toBeUndefined();
  });

  it('evicts members who leave or are kicked from the party inside the dungeon to the Lantern Grove gate', () => {
    const { rm, add, send, formParty, lastWelcome, lastError } = setupPartyDungeonWorld();
    const p1 = add('ev-1', 'Leader', 'lantern-grove', true);
    const p2 = add('ev-2', 'MemberTwo', 'lantern-grove', true);
    const p3 = add('ev-3', 'MemberThree', 'lantern-grove', true);

    const partyId = formParty(p1, [p2, p3]);
    send(p1.connId, { type: 'dungeon_enter', dungeonId: 'sunken-crypt' });
    const instanceId = `dungeon:sunken-crypt:${partyId}`;
    expect(rm.getRoom(instanceId).getHumanCount()).toBe(3);

    // Leader kicks p2 -> p2 is sent out to lantern-grove gate, p1 & p3 remain
    for (const p of [p1, p2, p3]) p.inbox.length = 0;
    send(p1.connId, { type: 'party_kick', targetId: p2.connId });
    expect(lastWelcome(p2.inbox)?.roomId).toBe('lantern-grove');
    const p2Client = rm.getRoom('lantern-grove').getClient(p2.connId)!;
    expect(p2Client.player.x).toBe(getDungeonExitSpawn().x);
    expect(p2Client.player.y).toBe(getDungeonExitSpawn().y);
    expect(rm.getRoom(instanceId).getHumanCount()).toBe(2);
    expect(rm.getDungeonPartyId(instanceId)).toBe(partyId);

    // Now p3 leaves the remaining 2-player party -> party disbands, p3 is evicted, p1 stays solo & binding clears
    for (const p of [p1, p3]) p.inbox.length = 0;
    send(p3.connId, { type: 'party_leave' });
    expect(lastWelcome(p3.inbox)?.roomId).toBe('lantern-grove');
    const p3Client = rm.getRoom('lantern-grove').getClient(p3.connId)!;
    expect(p3Client.player.x).toBe(getDungeonExitSpawn().x);
    expect(p3Client.player.y).toBe(getDungeonExitSpawn().y);
    expect(rm.getRoom(instanceId).getHumanCount()).toBe(1);
    expect(rm.getRoom(instanceId).getClient(p1.connId)).toBeDefined();
    expect(rm.getDungeonPartyId(instanceId)).toBeNull();

    // Evicted player cannot rejoin after leaving
    p3.inbox.length = 0;
    send(p3.connId, { type: 'dungeon_join_party', instanceId });
    expect(lastError(p3.inbox)).toBe('Party members only');
  });

  it('caps dungeon instance capacity by COMBAT_TUNING.party.maxSize instead of DUNGEON_DEFS.maxPlayers', () => {
    const { rm, add, send, formParty, lastWelcome, lastError } = setupPartyDungeonWorld();
    const p1 = add('cap-1', 'CapOne', 'lantern-grove', true);
    const p2 = add('cap-2', 'CapTwo', 'lantern-grove', true);
    const p3 = add('cap-3', 'CapThree', 'lantern-grove', true);

    const partyId = formParty(p1, [p2, p3]);
    // Lower party.maxSize tuning knob to 2 after forming a 3-person party
    COMBAT_TUNING.party.maxSize = 2;
    for (const p of [p1, p2, p3]) p.inbox.length = 0;

    send(p1.connId, { type: 'dungeon_enter', dungeonId: 'sunken-crypt' });
    const instanceId = `dungeon:sunken-crypt:${partyId}`;
    expect(rm.getRoom(instanceId).getHumanCount()).toBe(2);
    expect(lastWelcome(p1.inbox)?.roomId).toBe(instanceId);
    expect(lastWelcome(p2.inbox)?.roomId).toBe(instanceId);
    expect(lastWelcome(p3.inbox)).toBeUndefined();

    // p3 trying to late-join hits the COMBAT_TUNING.party.maxSize cap of 2
    p3.inbox.length = 0;
    send(p3.connId, { type: 'dungeon_join_party', instanceId });
    expect(lastError(p3.inbox)).toBe('Dungeon is full');
    expect(rm.getRoom(instanceId).getHumanCount()).toBe(2);
  });
});

describe('Party Enemy Scaling (#101)', () => {
  beforeEach(() => {
    resetTuning();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetTuning();
  });

  function setupScalingWorld() {
    const rm = new RoomManager({ enableNpcLoop: false, isProduction: false });
    const pm = new PartyManager(rm, { enableTimer: false });
    rm.attachPartyHandler(pm);
    const gate = getRoomDefinition('lantern-grove').props.find((p) => p.kind === 'dungeon_gate')!;

    const add = (
      id: string,
      username: string,
      roomId: 'sunbeam-plaza' | 'lantern-grove' = 'lantern-grove',
      atGate = false
    ) => {
      const inbox: ServerMessage[] = [];
      const user: AuthUser = {
        id,
        username,
        provider: 'guest',
        avatarId: 'cosmo',
        avatarCustom: null,
        statusText: null,
        nameColor: 'default',
      };
      const connId = rm.addPlayer(user, (m) => inbox.push(m), roomId);
      if (atGate && roomId === 'lantern-grove') {
        const client = rm.getRoom('lantern-grove').getClient(connId)!;
        client.player.x = gate.x;
        client.player.y = gate.y;
      }
      return { connId, user, inbox };
    };

    const send = (connId: string, msg: object) => {
      rm.handleClientRawMessage(connId, JSON.stringify(msg));
    };

    const formParty = (
      leader: ReturnType<typeof add>,
      members: Array<ReturnType<typeof add>>
    ): string => {
      let partyId = '';
      for (const m of members) {
        send(leader.connId, { type: 'party_invite', targetId: m.connId });
        const inv = [...m.inbox].reverse().find((x) => x.type === 'party_invite');
        if (!inv || inv.type !== 'party_invite') throw new Error('Expected party_invite');
        partyId = inv.invite.partyId;
        send(m.connId, { type: 'party_respond', partyId, accept: true });
      }
      return partyId;
    };

    return { rm, pm, gate, add, send, formParty };
  }

  let savedFogEnabled = 1;
  beforeEach(() => {
    // Scaling tests inspect spawned trash HP via getSnapshot() across random dungeon arenas; disable fog culling
    savedFogEnabled = COMBAT_TUNING.dungeonRun.visibility.enabledInDungeons;
    COMBAT_TUNING.dungeonRun.visibility.enabledInDungeons = 0;
  });
  afterEach(() => {
    COMBAT_TUNING.dungeonRun.visibility.enabledInDungeons = savedFogEnabled;
  });

  it('registers tuning.party.hpPerExtra and tuning.party.dmgPerExtra under Party and removes superseded partyHpDungeon', () => {
    const hpKnob = TUNING_KNOBS.find((k) => k.path === 'tuning.party.hpPerExtra');
    const dmgKnob = TUNING_KNOBS.find((k) => k.path === 'tuning.party.dmgPerExtra');
    expect(hpKnob).toBeDefined();
    expect(hpKnob?.group).toBe('party');
    expect(dmgKnob).toBeDefined();
    expect(dmgKnob?.group).toBe('party');
    expect(COMBAT_TUNING.party.hpPerExtra).toBeGreaterThan(0);
    expect(COMBAT_TUNING.party.dmgPerExtra).toBe(0);
    expect(TUNING_KNOBS.some((k) => k.path === 'tuning.scaling.partyHpDungeon')).toBe(false);
    expect(TUNING_KNOBS.some((k) => k.path === 'tuning.scaling.partyHpOverworld')).toBe(true);
  });

  it('scales dungeon HP for 1, 2, 3, and 4 alive party members without changing solo tuning', () => {
    const baseArchonHp = ENEMY_DEFS['eclipse-archon']!.maxHp;
    const hardMult = DIFFICULTY_MODIFIERS['starlit-hard'].hpScale;

    for (const partySize of [1, 2, 3, 4]) {
      const { rm, add, send, formParty } = setupScalingWorld();
      const players = Array.from({ length: partySize }, (_, idx) =>
        add(`sc-${partySize}-${idx}`, `Hero${partySize}_${idx}`, 'lantern-grove', true)
      );
      const leader = players[0]!;
      const partyId = partySize > 1 ? formParty(leader, players.slice(1)) : null;

      send(leader.connId, { type: 'dungeon_enter', dungeonId: 'sunken-crypt', difficulty: 'normal' });
      const cryptId = rm.getClientInfo(leader.connId)!.roomId;
      if (partyId) expect(cryptId).toBe(`dungeon:sunken-crypt:${partyId}`);

      const expectedMult = 1 + COMBAT_TUNING.party.hpPerExtra * (partySize - 1);
      jumpRun(rm.getRoom(cryptId).combat!, COMBAT_ROOM);
      const trash = rm.getRoom(cryptId).combat!.getSnapshot().enemies;
      expect(trash.length).toBeGreaterThan(0);
      for (const e of trash) {
        expect(e.maxHp).toBe(Math.round(ENEMY_DEFS[e.enemyId]!.maxHp * expectedMult));
        expect(e.hp).toBe(e.maxHp);
      }

      // Leave crypt and verify Eclipse Sanctum boss HP too
      for (const p of players) send(p.connId, { type: 'dungeon_leave' });
      for (const p of players) {
        const c = rm.getRoom('lantern-grove').getClient(p.connId)!;
        const gate = getRoomDefinition('lantern-grove').props.find((pr) => pr.kind === 'dungeon_gate')!;
        c.player.x = gate.x;
        c.player.y = gate.y;
      }

      send(leader.connId, {
        type: 'dungeon_enter',
        dungeonId: 'eclipse-sanctum',
        difficulty: 'starlit-hard',
      });
      const sanctumId = rm.getClientInfo(leader.connId)!.roomId;
      jumpRun(rm.getRoom(sanctumId).combat!, BOSS_ROOM);
      const boss = rm
        .getRoom(sanctumId)
        .combat!.getSnapshot()
        .enemies.find((e) => e.enemyId === 'eclipse-archon')!;
      expect(boss.maxHp).toBe(Math.round(baseArchonHp * hardMult * expectedMult));
      if (partySize === 1) {
        expect(boss.maxHp).toBe(Math.round(baseArchonHp * hardMult));
      }
    }
  });

  it('locks trash HP at spawn so late joiners never scale trash up, while boss uses present alive members', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T12:00:00Z'));

    const { rm, add, send, formParty } = setupScalingWorld();
    const p1 = add('tr-1', 'Leader', 'lantern-grove', true);
    const p2 = add('tr-2', 'GateMate', 'lantern-grove', true);
    const p3 = add('tr-3', 'LateMate', 'sunbeam-plaza', false);

    const partyId = formParty(p1, [p2, p3]);
    send(p1.connId, { type: 'dungeon_enter', dungeonId: 'sunken-crypt', difficulty: 'normal' });
    const instanceId = `dungeon:sunken-crypt:${partyId}`;
    const room = rm.getRoom(instanceId);

    const twoP = 1 + COMBAT_TUNING.party.hpPerExtra * 1;
    const is2p = (e: { enemyId: string; maxHp: number }) => e.maxHp === Math.round(ENEMY_DEFS[e.enemyId]!.maxHp * twoP);
    jumpRun(room.combat!, COMBAT_ROOM);
    const initialTrash = room.combat!.getSnapshot().enemies;
    expect(initialTrash.length).toBeGreaterThan(0);
    expect(initialTrash.every(is2p)).toBe(true);

    // Late joiner p3 enters while trash is still alive and idle -> trash MUST NOT scale up
    send(p3.connId, { type: 'dungeon_join_party', instanceId });
    expect(room.getHumanCount()).toBe(3);

    // Even after ticking while idle, trash remains locked at 2p HP
    vi.advanceTimersByTime(1500);
    room.combat!.tick(50, Date.now());
    const afterJoinTrash = room.combat!.getSnapshot().enemies;
    expect(afterJoinTrash.every(is2p)).toBe(true);
    expect(afterJoinTrash.every((e) => e.hp === e.maxHp)).toBe(true);
  });

  it('locks boss scaling at pull (counting late joiners before pull, never scaling up after pull)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T12:00:00Z'));

    const { rm, add, send, formParty } = setupScalingWorld();
    const p1 = add('bs-1', 'Leader', 'lantern-grove', true);
    const p2 = add('bs-2', 'EarlyJoin', 'sunbeam-plaza', false);
    const p3 = add('bs-3', 'OutsideMate', 'sunbeam-plaza', false);

    const partyId = formParty(p1, [p2, p3]);
    send(p1.connId, { type: 'dungeon_enter', dungeonId: 'eclipse-sanctum', difficulty: 'normal' });
    const instanceId = `dungeon:eclipse-sanctum:${partyId}`;
    const room = rm.getRoom(instanceId);

    const baseBossHp = ENEMY_DEFS['eclipse-archon']!.maxHp;
    const hp1p = Math.round(baseBossHp * 1);
    const hp2p = Math.round(baseBossHp * (1 + COMBAT_TUNING.party.hpPerExtra * 1));

    // Only p1 is inside (p2 and p3 are outside in sunbeam-plaza) -> n = 1
    jumpRun(room.combat!, BOSS_ROOM);
    let boss = room.combat!.getSnapshot().enemies.find((e) => e.enemyId === 'eclipse-archon')!;
    expect(boss.maxHp).toBe(hp1p);

    // p2 joins BEFORE pull -> unpulled boss reflects n = 2 (p3 still outside is NOT counted)
    send(p2.connId, { type: 'dungeon_join_party', instanceId });
    boss = room.combat!.getSnapshot().enemies.find((e) => e.enemyId === 'eclipse-archon')!;
    expect(boss.maxHp).toBe(hp2p);
    expect(boss.hp).toBe(hp2p);
    expect(room.isDungeonBossPulled()).toBe(false);

    // p1 pulls boss -> boss locks at n = 2
    const c1 = room.getClient(p1.connId)!;
    c1.player.x = boss.x;
    c1.player.y = boss.y - 36;
    send(p1.connId, { type: 'combat_attack', aimX: boss.x, aimY: boss.y });
    vi.advanceTimersByTime(300);
    room.combat!.tick(50, Date.now());
    expect(room.isDungeonBossPulled()).toBe(true);

    boss = room.combat!.getSnapshot().enemies.find((e) => e.enemyId === 'eclipse-archon')!;
    expect(boss.maxHp).toBe(hp2p);
    expect(boss.hp).toBeLessThan(hp2p);
  });

  it('scales down mid-fight on leave while preserving HP % and never scales back up', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T12:00:00Z'));

    const { rm, add, send, formParty } = setupScalingWorld();
    const p1 = add('sd-1', 'Leader', 'lantern-grove', true);
    const p2 = add('sd-2', 'MemberTwo', 'lantern-grove', true);
    const p3 = add('sd-3', 'MemberThree', 'lantern-grove', true);

    const partyId = formParty(p1, [p2, p3]);
    send(p1.connId, { type: 'dungeon_enter', dungeonId: 'eclipse-sanctum', difficulty: 'normal' });
    const instanceId = `dungeon:eclipse-sanctum:${partyId}`;
    const room = rm.getRoom(instanceId);

    const baseBossHp = ENEMY_DEFS['eclipse-archon']!.maxHp;
    const hp3p = Math.round(baseBossHp * (1 + COMBAT_TUNING.party.hpPerExtra * 2));
    const hp2p = Math.round(baseBossHp * (1 + COMBAT_TUNING.party.hpPerExtra * 1));
    const hp1p = Math.round(baseBossHp * 1);

    jumpRun(room.combat!, BOSS_ROOM);
    let boss = room.combat!.getSnapshot().enemies.find((e) => e.enemyId === 'eclipse-archon')!;
    expect(boss.maxHp).toBe(hp3p);

    // Pull and chip boss down to roughly half HP
    const c1 = room.getClient(p1.connId)!;
    c1.player.x = boss.x;
    c1.player.y = boss.y - 34;
    COMBAT_TUNING.global.playerDamageMult = 25;
    send(p1.connId, { type: 'combat_attack', aimX: boss.x, aimY: boss.y });
    vi.advanceTimersByTime(300);
    room.combat!.tick(50, Date.now());
    COMBAT_TUNING.global.playerDamageMult = 1;

    boss = room.combat!.getSnapshot().enemies.find((e) => e.enemyId === 'eclipse-archon')!;
    const hpBeforeFirstLeave = boss.hp;
    expect(hpBeforeFirstLeave).toBeGreaterThan(0);
    expect(hpBeforeFirstLeave).toBeLessThan(hp3p);

    // Member 3 leaves the dungeon mid-fight -> scales down to 2p keeping HP %
    send(p3.connId, { type: 'dungeon_leave' });
    boss = room.combat!.getSnapshot().enemies.find((e) => e.enemyId === 'eclipse-archon')!;
    const expectedHp2p = Math.max(
      1,
      Math.min(hp2p, Math.round((hpBeforeFirstLeave / hp3p) * hp2p))
    );
    expect(boss.maxHp).toBe(hp2p);
    expect(boss.hp).toBe(expectedHp2p);

    // Member 2 leaves party (evicted to gate) -> scales down to 1p keeping HP %
    const hpBeforeSecondLeave = boss.hp;
    send(p2.connId, { type: 'party_leave' });
    boss = room.combat!.getSnapshot().enemies.find((e) => e.enemyId === 'eclipse-archon')!;
    const expectedHp1p = Math.max(
      1,
      Math.min(hp1p, Math.round((hpBeforeSecondLeave / hp2p) * hp1p))
    );
    expect(boss.maxHp).toBe(hp1p);
    expect(boss.hp).toBe(expectedHp1p);
  });

  it('excludes fainted members inside the instance when locking boss scale and never scales up on revive', () => {
    const partyIds = new Set(['u1', 'u2', 'u3']);
    const bossSpawn = DUNGEON_DEFS['eclipse-sanctum'].bossSpawn;
    const positions = [
      { connectionId: 'c1', userId: 'u1', username: 'Alive1', x: bossSpawn.x, y: bossSpawn.y - 34, facing: 'down' as const },
      { connectionId: 'c2', userId: 'u2', username: 'Fainted2', x: bossSpawn.x - 100, y: bossSpawn.y, facing: 'down' as const },
      { connectionId: 'c3', userId: 'u3', username: 'Alive3', x: bossSpawn.x + 100, y: bossSpawn.y, facing: 'down' as const },
    ];
    const engine = new CombatEngine({
      roomId: 'dungeon:eclipse-sanctum:test-faint',
      dungeonConfig: {
        instanceId: 'dungeon:eclipse-sanctum:test-faint',
        dungeonId: 'eclipse-sanctum',
        difficulty: 'normal',
      },
      getPartyMemberIds: () => partyIds,
      getHumanPositions: () => positions,
      moveHuman: () => {},
      broadcast: () => {},
      onEnemyDefeatedReward: () => {},
    });

    const now = 10_000;
    const baseBossHp = ENEMY_DEFS['eclipse-archon']!.maxHp;
    const expected2pHp = Math.round(baseBossHp * (1 + COMBAT_TUNING.party.hpPerExtra * 1));

    // Add 2 alive party members + 1 fainted party member inside the instance
    engine.addPlayer('c1', 'u1');
    engine.addPlayer('c2', 'u2');
    engine.addPlayer('c3', 'u3');
    const run = engine.dungeonRun!;
    run.jumpToNode(nodeOfKind(run.generated, BOSS_ROOM).id, now - COMBAT_TUNING.dungeonRun.waveDelayMs);
    // Down u2 after the room swap (a new room stands downed players up, #259) and before the boss spawns
    Object.assign((engine as unknown as { players: Map<string, Record<string, unknown>> }).players.get('c2')!, {
      hp: 0,
      fainted: true,
      faintRecoverAt: now + 500,
    });
    engine.tick(0, now);

    // Before pull: only 2 alive party members -> boss is 2p HP (fainted u2 NOT counted)
    let boss = engine.getSnapshot(now).enemies.find((e) => e.enemyId === 'eclipse-archon')!;
    expect(boss.maxHp).toBe(expected2pHp);

    // Pull boss with c1 -> locks at n = 2
    engine.attackPrimary('c1', boss.x, boss.y, now);
    engine.tick(50, now + 200);
    boss = engine.getSnapshot(now + 200).enemies.find((e) => e.enemyId === 'eclipse-archon')!;
    expect(boss.maxHp).toBe(expected2pHp);
    expect(boss.hp).toBeLessThan(expected2pHp);

    // Fainted u2 recovers mid-fight (now 3 alive inside) -> boss MUST NOT scale up!
    engine.tick(50, now + 600);
    expect(engine.getPlayerVitals('c2')?.fainted).toBe(false);
    boss = engine.getSnapshot(now + 600).enemies.find((e) => e.enemyId === 'eclipse-archon')!;
    expect(boss.maxHp).toBe(expected2pHp);

    // Even if c3 leaves while u2 is alive (2 alive remain, not < locked 2), boss stays at 2p
    engine.removePlayer('c3');
    boss = engine.getSnapshot(now + 650).enemies.find((e) => e.enemyId === 'eclipse-archon')!;
    expect(boss.maxHp).toBe(expected2pHp);

    // When u2 also leaves (1 alive remains < locked 2), boss scales down to 1p keeping HP %
    const hpBefore = boss.hp;
    engine.removePlayer('c2');
    boss = engine.getSnapshot(now + 700).enemies.find((e) => e.enemyId === 'eclipse-archon')!;
    expect(boss.maxHp).toBe(baseBossHp);
    expect(boss.hp).toBe(Math.max(1, Math.min(baseBossHp, Math.round((hpBefore / expected2pHp) * baseBossHp))));
  });

  it('scales dungeon enemy damage with tuning.party.dmgPerExtra and keeps solo/default damage unchanged', () => {
    const runHitDamage = (partySize: number, dmgPerExtra: number, leaveAfterPull = 0): number => {
      resetTuning();
      COMBAT_TUNING.party.dmgPerExtra = dmgPerExtra;
      const bossSpawn = DUNGEON_DEFS['eclipse-sanctum'].bossSpawn;
      const partyIds = new Set(Array.from({ length: partySize }, (_, i) => `du-${i}`));
      const positions = Array.from({ length: partySize }, (_, i) => ({
        connectionId: `dc-${i}`,
        userId: `du-${i}`,
        username: `DmgHero${i}`,
        x: i === 0 ? bossSpawn.x : bossSpawn.x + 500,
        y: i === 0 ? bossSpawn.y + 30 : bossSpawn.y + 500,
        facing: 'up' as const,
      }));
      const engine = new CombatEngine({
        roomId: 'dungeon:eclipse-sanctum:dmg-test',
        dungeonConfig: {
          instanceId: 'dungeon:eclipse-sanctum:dmg-test',
          dungeonId: 'eclipse-sanctum',
          difficulty: 'normal',
        },
        getPartyMemberIds: () => partyIds,
        getHumanPositions: () => positions,
        moveHuman: () => {},
        broadcast: () => {},
        onEnemyDefeatedReward: () => {},
      });
      for (const p of positions) engine.addPlayer(p.connectionId, p.userId);

      // Tick past the boss's first cast delay to start its telegraph (locks boss at partySize)
      let t = jumpRun(engine, BOSS_ROOM, 5_000) + 900;
      engine.tick(50, t);
      const tg = engine.getSnapshot(t).telegraphs[0];
      expect(tg).toBeDefined();

      // Optionally have members leave mid-telegraph before hit resolves
      for (let i = 0; i < leaveAfterPull; i += 1) {
        const removed = positions.pop()!;
        engine.removePlayer(removed.connectionId);
      }

      const hpBefore = engine.getPlayerVitals('dc-0')!.hp;
      t = tg!.resolvesAt + 10;
      engine.tick(50, t);
      const hpAfter = engine.getPlayerVitals('dc-0')!.hp;
      return hpBefore - hpAfter;
    };

    // Default dmgPerExtra = 0: 1p and 3p deal identical damage
    const soloDefault = runHitDamage(1, 0);
    const trioDefault = runHitDamage(3, 0);
    expect(soloDefault).toBeGreaterThan(0);
    expect(trioDefault).toBe(soloDefault);

    // Non-zero dmgPerExtra = 0.5: solo unchanged, 3p deals 2x, leaving 1 mid-fight drops to 1.5x
    const soloWithKnob = runHitDamage(1, 0.5);
    const trioWithKnob = runHitDamage(3, 0.5);
    const duoAfterLeave = runHitDamage(3, 0.5, 1);
    expect(soloWithKnob).toBe(soloDefault);
    expect(trioWithKnob).toBe(Math.round(soloDefault * 2));
    expect(duoAfterLeave).toBe(Math.round(soloDefault * 1.5));
  });
});

describe('Issue #187: Profile update throttle reconciliation', () => {
  it('RoomManager Slow down cooldown resends authoritative player_profile only to throttled client', () => {
    const prevLimits = { ...COMBAT_TUNING.limits };
    Object.assign(COMBAT_TUNING.limits, { msgBurst: 25, cooldownBurst: 3, profileCooldownMs: 800 });
    const manager = new RoomManager({ enableNpcLoop: false });
    try {
      const aInbox: ServerMessage[] = [];
      const bInbox: ServerMessage[] = [];
      const userA: AuthUser = {
        id: `throttle-rm-a-${Date.now()}`,
        username: 'FastHats',
        avatarId: 'sprout',
        provider: 'guest',
      };
      const userB: AuthUser = {
        id: `throttle-rm-b-${Date.now()}`,
        username: 'Watcher',
        avatarId: 'cosmo',
        provider: 'guest',
      };

      const aId = manager.addPlayer(userA, (m) => aInbox.push(m), 'sunbeam-plaza');
      manager.addPlayer(userB, (m) => bInbox.push(m), 'sunbeam-plaza');
      aInbox.length = 0;
      bInbox.length = 0;

      // cooldownBurst = 3 rapid profile changes succeed; 4th hits RoomManager 'Slow down'
      for (const hat of ['sprout-leaf', 'cat-beanie', 'headphones'] as const) {
        manager.handleClientRawMessage(
          aId,
          JSON.stringify({ type: 'profile', avatarCustom: { headAccessory: hat } })
        );
      }
      aInbox.length = 0;
      bInbox.length = 0;

      manager.handleClientRawMessage(
        aId,
        JSON.stringify({ type: 'profile', avatarCustom: { headAccessory: 'wizard-hat' } })
      );

      expect(aInbox).toHaveLength(2);
      expect(aInbox[0]).toEqual({ type: 'error', message: 'Slow down' });
      expect(aInbox[1]).toMatchObject({
        type: 'player_profile',
        id: aId,
        avatarCustom: { headAccessory: 'headphones' },
        username: 'FastHats',
      });
      expect(bInbox).toHaveLength(0);
    } finally {
      manager.stopAll();
      Object.assign(COMBAT_TUNING.limits, prevLimits);
    }
  });

  it('WS profile throttle resends authoritative player_profile only to the throttled client', () => {
    const room = new PlazaRoom({ enableNpcLoop: false });
    const aInbox: ServerMessage[] = [];
    const bInbox: ServerMessage[] = [];
    const userA: AuthUser = {
      id: `throttle-ws-a-${Date.now()}`,
      username: 'HatSpammer',
      avatarId: 'sprout',
      provider: 'guest',
    };
    const userB: AuthUser = {
      id: `throttle-ws-b-${Date.now()}`,
      username: 'Bystander',
      avatarId: 'cosmo',
      provider: 'guest',
    };

    const aId = room.addPlayer(userA, (m) => aInbox.push(m));
    room.addPlayer(userB, (m) => bInbox.push(m));
    aInbox.length = 0;
    bInbox.length = 0;

    const hats = [
      'sprout-leaf',
      'cat-beanie',
      'headphones',
      'wizard-hat',
      'cowboy-hat',
      'tricorne',
      'viking-helmet',
      'royal-crown',
      'propeller-beanie',
      'knight-helmet',
    ] as const;

    // 10 allowed rapid updates — last accepted hat is knight-helmet
    for (const hat of hats) {
      room.handleClientRawMessage(
        aId,
        JSON.stringify({ type: 'profile', avatarCustom: { headAccessory: hat } })
      );
    }
    aInbox.length = 0;
    bInbox.length = 0;

    // 11th update within 10s hits profileLimiter -> authoritative player_profile + error to sender only
    room.handleClientRawMessage(
      aId,
      JSON.stringify({ type: 'profile', avatarCustom: { headAccessory: 'santa-hat' } })
    );

    expect(aInbox).toHaveLength(2);
    expect(aInbox[0]).toMatchObject({
      type: 'player_profile',
      id: aId,
      avatarCustom: { headAccessory: 'knight-helmet' },
      username: 'HatSpammer',
    });
    expect(aInbox[1]).toEqual({ type: 'error', message: 'Slow down a tiny bit!' });
    expect(bInbox).toHaveLength(0);
  });

  it('HTTP PATCH /api/auth/profile returns 429 with authoritative user and preserves persisted state', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-187-'));
    const srv = createPlazaServer({
      port: 0,
      clientOrigin: 'http://localhost:5173',
      sessionSecret: 'test-secret-187-reconcile',
      databasePath: path.join(tmpDir, 'test.sqlite'),
      discordClientId: '',
      discordClientSecret: '',
      discordRedirectUri: 'http://localhost:3001/api/auth/discord/callback',
      isDiscordConfigured: false,
      isProduction: false,
    });
    try {
      const guestRes = await srv.app.request('/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'WardrobeFast' }),
      });
      expect(guestRes.status).toBe(200);
      const cookie = guestRes.headers.get('set-cookie')?.split(';')[0] ?? '';

      const hats = [
        'sprout-leaf',
        'cat-beanie',
        'headphones',
        'wizard-hat',
        'cowboy-hat',
        'tricorne',
        'viking-helmet',
        'royal-crown',
        'propeller-beanie',
        'knight-helmet',
      ] as const;

      for (const hat of hats) {
        const res = await srv.app.request('/api/auth/profile', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ avatarCustom: { headAccessory: hat } }),
        });
        expect(res.status).toBe(200);
      }

      // 11th request within 10s returns 429 + authoritative persisted user (knight-helmet)
      const throttled = await srv.app.request('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ avatarCustom: { headAccessory: 'santa-hat' } }),
      });
      expect(throttled.status).toBe(429);
      const body = (await throttled.json()) as { error?: string; user?: AuthUser };
      expect(body.error).toBe('Slow down a tiny bit!');
      expect(body.user?.avatarCustom).toEqual({ headAccessory: 'knight-helmet' });

      // Reload (/api/auth/me) confirms SQLite was NOT overwritten with santa-hat
      const meRes = await srv.app.request('/api/auth/me', { headers: { Cookie: cookie } });
      const me = (await meRes.json()) as { user?: AuthUser };
      expect(me.user?.avatarCustom).toEqual({ headAccessory: 'knight-helmet' });
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
