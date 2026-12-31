import type { AffixId } from '../shared/affixes.js';
import { canSee, getSightSegments, hasSightLine, isFogRoom, isPointInPartyVision } from '../shared/los.js';
import { HOME_EPSILON, setAiState, thinkEnemy, type BrainWorld } from './enemyBrain.js';
import {
  AXE_COMBO_STEPS,
  BLASTER_CONFIG,
  BOMB_CONFIG,
  CHEER_REVIVE_RANGE,
  COMBAT_ABILITIES,
  COMBAT_GEAR,
  COMBAT_STANCES,
  DEFAULT_COMBAT_LOADOUT,
  DIFFICULTY_MODIFIERS,
  ENEMY_DEFS,
  ENV_CASTER_PREFIX,
  GLAIVE_COMBO_STEPS,
  HAMMER_COMBO_STEPS,
  PICKUP_COLLECT_RADIUS,
  PICKUP_LIFETIME_MS,
  PICKUP_MAGNET_RADIUS,
  SHIELD_CONFIG,
  STAFF_CONFIG,
  SWORD_COMBO_STEPS,
  WEAPON_ABILITIES,
  applyCombatBuild,
  computeCombatStats,
  getCombatGearDef,
  getDefaultWeaponForStance,
  getLoadoutStance,
  getShieldMaxHp,
  getWeaponArchetype,
  isPointInAbilityShape,
  SURGE_BEATS,
  SURGE_EXTRA_BEAT,
  minWindupMs,
  type AbilityDef,
  type ActiveTelegraphState,
  type CombatBombState,
  type CombatEnemyState,
  type CombatLoadout,
  type CombatPickupState,
  type CombatPlayerState,
  type CombatProjectileState,
  type CombatSnapshotState,
  type CombatStats,
  type CombatVfxEvent,
  type DifficultyId,
  type DungeonId,
  type DungeonRunState,
  type EnemyDef,
  type GearSlot,
  type RoomEnemySpawnDef,
  type StanceId,
  type AbilitySlot,
  type CombatZoneState,
  type WeaponAbilityDef,
  type EnemyAiState,
  type EnemyArchetype,
} from '../shared/combat.js';
import {
  COMBAT_TUNING,
  getAxeStepRecoveryMs,
  getBombPlaceCooldownMs,
  getPoiseMax,
  getStaggerMs,
  getChargeRecoveryMs,
  getGlaiveStepRecoveryMs,
  getGlaiveDashRecoveryMs,
  getGlaiveDashAttackWindowMs,
  getHammerDashAttackWindowMs,
  getHammerRamRecoveryMs,
  getHammerStepRecoveryMs,
  getStepWindupMs,
  getHasteFactor,
  getParryStunMs,
  getReloadMs,
  getShotCooldownMs,
  pickAbilityTarget,
  getStaffShotCooldownMs,
  getSwordStepRecoveryMs,
  getWeaponAbilityTimings,
  getWeaponChargeTimeMs,
  scalePlayerDamage,
  scalePlayerHeal,
  getRunBuffMult,
} from '../shared/combatTuning.js';
import { RUN_BUFF_IDS, type RunBuffId, type RunBuffStat } from '../shared/dungeons.js';
import type { DungeonAdminCmd } from '../shared/protocol.js';
import type { Direction, ServerMessage } from '../shared/protocol.js';
import {
  PLAYER_RADIUS,
  clearBrokenDecor,
  getRoomDefinition,
  isCampfireLit,
  isRuntimeRoomId,
  isValidRoomId,
  resolveCollisions,
  setBrokenDecor,
  setDungeonArena,
  syncDungeonArena,
  type DecorPlacement,
  type ArenaTemplateId,
  type DungeonArenaId,
  type WorldPoint,
  findBodyPath,
  hasWalkLine,
  nearestFreePoint,
  NAV_CELL,
} from '../shared/world.js';
import { decorCollider, isDestructibleDecor } from '../shared/decor.js';
import { createDungeonSeed, GENERATOR_VERSION } from '../shared/dungeonGenerator.js';
import { doorInsidePoint } from '../shared/deepwaysDoors.js';
import { DEEPWAYS_TEMPLATE_MAPS, useDeepwaysTemplate } from '../shared/deepwaysTemplates.js';
import { deepwaysLevelScale, resolveTraits, type KeywordTriple } from '../shared/keywords.js';
import type { DeepwaysLootGain, DeepwaysLootRequest } from './deepwaysLoot.js';
import type { MapFile } from '../shared/mapSchema.js';
import { DungeonRun, shiftTimestamps, type DungeonRunHost, type PlayerRunStats, type RunEndOutcome } from './dungeonRun.js';
import { anomalyFlags } from './dungeonScoring.js';
import type { DungeonRunPlayerRecord, DungeonRunRecord } from './db.js';

export interface HumanCombatPosition {
  connectionId: string;
  userId: string;
  username: string;
  x: number;
  y: number;
  facing: Direction;
}

export interface DungeonEngineConfig {
  instanceId: string;
  dungeonId: DungeonId;
  difficulty: DifficultyId;
  /** Pinned run seed (tests, #132 seed cloning); a fresh one otherwise. */
  seed?: string;
  /** Replayed seeds: recorded, never paid or ranked (#130). */
  unranked?: boolean;
  /** Admin clone (#132): stays unranked through Run Again. */
  adminClone?: boolean;
  /** Play room (#252): the run is one node on this arena (admin only, unranked). */
  playTemplate?: DungeonArenaId;
  /** Deepways crawl (#382): `keywords` seed the dungeon; always unranked, own record key */
  mode?: 'route' | 'deepways';
  keywords?: KeywordTriple;
}

const NO_LOOT: ReadonlyMap<string, DeepwaysLootGain> = new Map();

/** Run record key of a Deepways run (#382): no shared leaderboard or clears with route dungeons */
export const DEEPWAYS_RECORD_KEY = 'deepways';

/** Everything the host persists and pays when a run ends (#130). */
export interface DungeonRunResult {
  record: DungeonRunRecord;
  players: DungeonRunPlayerRecord[];
  /** Accounts in the instance at the end; payouts go to them. */
  presentAccountIds: string[];
  stanceByAccount: Record<string, StanceId>;
}

export interface CombatEngineOptions {
  roomId: string;
  dungeonConfig?: DungeonEngineConfig;
  getPartyMemberIds?: () => ReadonlySet<string> | null;
  getHumanPositions: () => HumanCombatPosition[];
  moveHuman: (connectionId: string, x: number, y: number, facing: Direction) => void;
  /** Enemy push (#223): the owner slides to (x, y) over durMs. Falls back to moveHuman */
  pushHuman?: (connectionId: string, x: number, y: number, durMs: number) => void;
  broadcast: (payload: ServerMessage) => void;
  onEnemyDefeatedReward: (
    userId: string,
    sunbeams: number,
    enemyName: string,
    masteryXp: number,
    stance: StanceId
  ) => void;
  getInitialCombatLoadout?: (userId: string) => {
    loadout: CombatLoadout;
    unlockedGearIds: string[];
  };
  onLoadoutChanged?: (userId: string, loadout: CombatLoadout) => void;
  onDungeonCleared?: (
    userIds: string[],
    dungeonId: DungeonId,
    difficulty: DifficultyId
  ) => void;
  onDungeonWiped?: (userIds: string[], dungeonId: DungeonId, difficulty: DifficultyId, roomsCleared: number) => void;
  onDungeonRunEnded?: (result: DungeonRunResult) => void;
  /** Deepways floor reached (#391): accounts in the instance, 1-based floor */
  onRunFloor?: (accountIds: string[], floor: number) => void;
  /** Deepways chest payout (#385): rolls and pays every account, returns what each got */
  onDeepwaysLoot?: (req: DeepwaysLootRequest) => ReadonlyMap<string, DeepwaysLootGain>;
  /** 0..1 RNG (Fortune's Roll, drops); tests inject a fixed one */
  random?: () => number;
}

/** Shielded enemies show the SHIELDED pop at most this often (#160) */
const SHIELD_VFX_GAP_MS = 400;
/** Light green: an opening for you, distinct from orange danger (#219) */
const EXPOSED_COLOR = '#86efac';
const STARTER_GEAR_IDS: readonly string[] = COMBAT_GEAR.filter((g) => !g.bindOnPickup).map(
  (g) => g.id
);
const CAMPFIRE_PROXIMITY_RADIUS = 125;
const CAMPFIRE_COOLDOWN_MS = 2500;
const SNAPSHOT_INTERVAL_MS = 50; // 20Hz authoritative combat sync
const KNOCKBACK_DECAY_RATE = 8; // exp(-8 * dt) -> integral v0 / 8 = target px
/** Enemy push wall sweep step (#223): below the thinnest wall so a push never tunnels */
const PUSH_SWEEP_STEP_PX = 8;
/** Overcharged affix (#222) shield colour, shared with the client bar */
const OVERCHARGE_COLOR = '#38bdf8';
const MAX_KNOCKBACK_SPEED = 960;
const DAMAGE_AGGRO_DURATION_MS = 7000;
const PICKUP_SPAWN_GRACE_MS = 350;
const PICKUP_MAGNET_SPEED = 240;
/** Server-side vision culling (#318): radius pad, 250ms velocity look-ahead, and 500ms linger before hiding. */
const CULL_VISION_PAD_PX = 32;
const CULL_LOOKAHEAD_SEC = 0.25;
const CULL_LOOKAHEAD_MAX_PX = 90;
const CULL_LINGER_MS = 500;

interface SurgeRuntime {
  x: number;
  y: number;
  startedAt: number;
  endsAt: number;
  aimRad: number;
  beats: string[];
  nextBeat: number;
  /** Connections present at the start: only they can earn the reward */
  eligible: Set<string>;
  /** Connections hit by any beat: no reward */
  hit: Set<string>;
}

interface CombatPlayerRuntime {
  connectionId: string;
  userId: string;
  loadout: CombatLoadout;
  unlockedGearIds: Set<string>;
  maxHp: number;
  hp: number;
  shield: number;
  shieldUntil: number;
  shieldHp: number;
  shieldMaxHp: number;
  shieldActive: boolean;
  shieldBrokenUntil: number;
  shieldRaisedAt: number;
  shieldLoweredAt: number;
  lastSwapAt: number;
  lastShieldDamageAt: number;
  lastBumpAt: number;
  lastCampfireAt: number;
  aimAngleRad: number;
  comboStep: 0 | 1 | 2 | 3;
  comboExpiresAt: number;
  actionLockUntil: number;
  chargingSince: number | null;
  chargeReadyAt: number | null;
  chargeReadyNotified: boolean;
  ammo: number;
  reloadingUntil: number;
  fainted: boolean;
  faintRecoverAt: number;
  /** Dungeon Second Wind window (#129): no damage until then */
  invulnUntil: number;
  reviveTargetId: string | null;
  reviveStartedAt: number;
  parryUntil: number;
  hasteUntil: number;
  snareUntil: number;
  rootUntil: number;
  dodgeIframeUntil: number;
  /** No re-push before this (#223) */
  pushImmuneUntil: number;
  dodgeReadyAt: number;
  /** Q/E cooldown ends per weapon, so swapping never resets them */
  abilityCooldownEndsAt: Record<StanceId, [number, number]>;
  lastPerfectGuardAt: number;
  /** Ember Axe Steadfast: set to the swing's lock end; only counts while still action-locked */
  steadfastUntil: number;
  warCryUntil: number;
  bloodthirstHits: number;
  fortuneHits: number;
  fortuneMult: number;
  fortuneFace: number;
  /** When the last Fortune charge was spent: later hits of the same swing reuse it */
  fortuneSpentAt: number;
  /** Glaive: a primary attack before this time is a Sliding-Grip Lunge (set by dodgeRoll) */
  dashAttackUntil: number;
  /** Cindermaw Furnace Maw Heat; counts only while now < heatUntil */
  heat: number;
  heatUntil: number;
  /** Stoke the Furnace: damage taken cut by COMBAT_TUNING.hammer.braceReduction until this time */
  braceUntil: number;
  /** Melee combo hit waiting for its windup to end; shield, swap, dodge and faint drop it */
  pendingStrike: PendingStrike | null;
  /** When the current or last melee strike lands; remote clients draw the raise from it */
  strikeAt: number;
  /** Server timestamp when this player last dealt or took combat damage; 0 if never */
  lastCombatAt: number;
}

interface PendingStrike {
  at: number;
  run: (now: number, pos: HumanCombatPosition) => void;
}

interface CombatEnemyRuntime {
  id: string;
  enemyId: string;
  def: EnemyDef;
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  scaledCount: number;
  scaleLocked: boolean;
  phaseIndex: number;
  patternIndex: number;
  nextCastAt: number;
  /** Phase adds that must die before this enemy takes damage again (#160) */
  shieldAddIds: string[];
  /** Next last-phase room hazard (#160) */
  nextHazardAt: number;
  /** Shielded phase: boss-rally fires at this time if adds still live (0 = off) */
  addTimerAt: number;
  /** Surge (#220): timed dodge phase in progress */
  surge: SurgeRuntime | null;
  /** Stagger check in progress (#221) */
  castCheck: { tgId: string; startedAt: number; endsAt: number; poise: number; target: number } | null;
  /** Elite affixes (#222) and their timers */
  affixes: AffixId[];
  moltenAt: number;
  mortarAt: number;
  jailerAt: number;
  /** Last SHIELDED pop (#160) */
  shieldVfxAt: number;
  stunUntil: number;
  /** Accumulated stagger as of lastHitAt; decays lazily (see currentPoise) */
  poise: number;
  staggerImmuneUntil: number;
  snareUntil: number;
  snareAmount: number;
  markedUntil: number;
  /** Chill as of lastChillAt; decays lazily (see currentChill) */
  chill: number;
  lastChillAt: number;
  frozenUntil: number;
  freezeImmuneUntil: number;
  tauntedBy: string | null;
  tauntUntil: number;
  lastHitAt: number;
  knockbackAngle: number;
  aggroUntil: number;
  /** Sight gate (#317): last target seen, until when the enemy keeps chasing it, and where it was last seen */
  aiState: EnemyAiState;
  stateAt: number;
  calmAt: number;
  pendingAlertAt: number;
  /** Dungeon pack index (#351), -1 outside packs: a pack alerts as one */
  packId: number;
  /** A* waypoints (#331); empty when steering straight */
  path: WorldPoint[];
  pathIdx: number;
  repathAt: number;
  /** Stuck check: position and time of the last real progress, distance the enemy tried to move since */
  progX: number;
  progY: number;
  progAt: number;
  progTried: number;
  stuckNudged: boolean;
  lastSteerAt: number;
  chaseConn: string | null;
  chaseUntil: number;
  lastSeenX: number;
  lastSeenY: number;
  lastSeenDirX: number;
  lastSeenDirY: number;
  searchIdx: number;
  /** Ranged reposition spot and when to re-pick it (0 = pick now, #334) */
  repoX: number;
  repoY: number;
  repoAt: number;
  /** Shown through fog until this time: a wind-up is never hidden (#317) */
  revealUntil: number;
  alive: boolean;
  respawnAt: number;
  /** Dungeon mutators (hasted-elites) scale chase speed */
  speedMult: number;
  lastRegenAt: number;
  /** Account that landed the latest hit: kill and poise-break credit (#130) */
  lastHitBy: string | null;
  taggedUsers: Map<string, StanceId>;
  /** Exposed (#219): attacker connection id -> bonus damage until */
  exposedUntil: Map<string, number>;
}

interface InternalProjectile {
  id: string;
  ownerId: string;
  ownerUserId: string;
  ownerStance: StanceId;
  ownerIsEnemy: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  charged: boolean;
  piercing: boolean;
  damage: number;
  knockback: number;
  blastRadius: number;
  snareAmount: number;
  snareDurationMs: number;
  /** Poise damage on contact and on charged-orb burst */
  stagger: number;
  blastStagger: number;
  chill: number;
  visual?: string;
  spawnedAt: number;
  expiresAt: number;
  hitIds: Set<string>;
}

type ProjectileSpec = Omit<
  InternalProjectile,
  'id' | 'ownerId' | 'ownerUserId' | 'ownerStance' | 'ownerIsEnemy' | 'spawnedAt' | 'hitIds'
>;

interface InternalBomb {
  id: string;
  ownerId: string;
  ownerUserId: string;
  ownerStance: StanceId;
  x: number;
  y: number;
  radius: number;
  charged: boolean;
  color: string;
  damage: number;
  allyHeal: number;
  knockback: number;
  pullRadius: number;
  plantedAt: number;
  detonatesAt: number;
  attachedTo?: string;
  stagger?: number;
}

interface InternalZone extends CombatZoneState {
  healPerTick: number;
  damagePerTick: number;
  nextTickAt: number;
}

interface InternalPickup {
  id: string;
  kind: 'heart' | 'crystal';
  x: number;
  y: number;
  value: number;
  spawnedAt: number;
  expiresAt: number;
}

function directionToVector(facing: Direction): { x: number; y: number } {
  switch (facing) {
    case 'up':
      return { x: 0, y: -1 };
    case 'down':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
    case 'right':
      return { x: 1, y: 0 };
  }
}

function vectorToDirection(dx: number, dy: number, fallback: Direction): Direction {
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return fallback;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'right' : 'left';
  }
  return dy >= 0 ? 'down' : 'up';
}

function isPointInArc(
  originX: number,
  originY: number,
  aimAngleRad: number,
  radius: number,
  halfAngleDeg: number,
  targetX: number,
  targetY: number,
  targetRadius: number
): boolean {
  const dx = targetX - originX;
  const dy = targetY - originY;
  const dist = Math.hypot(dx, dy);
  if (dist > radius + targetRadius) return false;
  if (dist <= targetRadius + 4) return true;
  let diff = Math.atan2(dy, dx) - aimAngleRad;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) <= (halfAngleDeg * Math.PI) / 180;
}

function getDecorHitCircle(d: DecorPlacement): { x: number; y: number; radius: number } {
  const c = decorCollider(d.kind, d.params);
  if (!c) return { x: d.x, y: d.y, radius: 18 };
  if (c.kind === 'circle') return { x: d.x + c.dx, y: d.y + c.dy, radius: c.radius };
  return {
    x: d.x + c.dx + c.width / 2,
    y: d.y + c.dy + c.height / 2,
    radius: Math.max(c.width, c.height) / 2,
  };
}

export type CombatCarry = Pick<
  CombatPlayerRuntime,
  'hp' | 'fainted' | 'faintRecoverAt' | 'dodgeReadyAt' | 'abilityCooldownEndsAt'
>;

const isSpacedArchetype = (a: EnemyArchetype) => a === 'ranged' || a === 'disruptor';

export class CombatEngine {
  /** A* searches left this tick (#331) */
  private repathBudget = 0;
  /** spacingGoal output (#334) */
  private spacedGoalX = 0;
  private spacedGoalY = 0;
  /** Reused goal point for walk-line checks */
  private readonly steerGoal: WorldPoint = { x: 0, y: 0 };
  readonly roomId: string;
  private dungeonConfig?: DungeonEngineConfig;
  private run: DungeonRun | null = null;
  /** Deepways level (#387); levelBase (x1) outside a Deepway */
  private deepwaysLevel: number = COMBAT_TUNING.deepways.levelBase;
  private getPartyMemberIds?: CombatEngineOptions['getPartyMemberIds'];
  private getHumanPositions: CombatEngineOptions['getHumanPositions'];
  private moveHuman: CombatEngineOptions['moveHuman'];
  private pushHuman: CombatEngineOptions['pushHuman'];
  private broadcast: CombatEngineOptions['broadcast'];
  private onEnemyDefeatedReward: CombatEngineOptions['onEnemyDefeatedReward'];
  private getInitialCombatLoadout?: CombatEngineOptions['getInitialCombatLoadout'];
  private onLoadoutChanged?: CombatEngineOptions['onLoadoutChanged'];
  private onDungeonCleared?: CombatEngineOptions['onDungeonCleared'];
  private onDungeonWiped?: CombatEngineOptions['onDungeonWiped'];
  private onDungeonRunEnded?: CombatEngineOptions['onDungeonRunEnded'];
  private onRunFloor?: CombatEngineOptions['onRunFloor'];
  private onDeepwaysLoot?: CombatEngineOptions['onDeepwaysLoot'];
  private random: () => number;

  private players = new Map<string, CombatPlayerRuntime>();
  private enemies = new Map<string, CombatEnemyRuntime>();
  private telegraphs: ActiveTelegraphState[] = [];
  private projectiles: InternalProjectile[] = [];
  private bombs: InternalBomb[] = [];
  private zones: InternalZone[] = [];
  private pickups: InternalPickup[] = [];
  private brokenDecorIds = new Set<string>();
  private pendingVfx: CombatVfxEvent[] = [];
  private prevHumanPos = new Map<string, { x: number; y: number; at: number; vx: number; vy: number }>();
  private lastSeenByPartyAt = new Map<string, number>();
  private culledEnemyIds = new Set<string>();
  private readonly cullingViewers: number[] = [];
  private lastBroadcastAt = 0;
  private vfxSeq = 0;
  private telegraphSeq = 0;
  private projectileSeq = 0;
  private bombSeq = 0;
  private zoneSeq = 0;
  private pickupSeq = 0;

  constructor(options: CombatEngineOptions) {
    this.roomId = options.roomId;
    this.dungeonConfig = options.dungeonConfig;
    this.getPartyMemberIds = options.getPartyMemberIds;
    this.getHumanPositions = options.getHumanPositions;
    this.moveHuman = options.moveHuman;
    this.pushHuman = options.pushHuman;
    this.broadcast = options.broadcast;
    this.onEnemyDefeatedReward = options.onEnemyDefeatedReward;
    this.getInitialCombatLoadout = options.getInitialCombatLoadout;
    this.onLoadoutChanged = options.onLoadoutChanged;
    this.onDungeonCleared = options.onDungeonCleared;
    this.onDungeonWiped = options.onDungeonWiped;
    this.onDungeonRunEnded = options.onDungeonRunEnded;
    this.onRunFloor = options.onRunFloor;
    this.onDeepwaysLoot = options.onDeepwaysLoot;
    this.random = options.random ?? Math.random;
    this.resetBrokenDecor();

    if (this.dungeonConfig) {
      const cfg = this.dungeonConfig;
      if (cfg.keywords) this.deepwaysLevel = resolveTraits(cfg.keywords)?.level ?? this.deepwaysLevel;
      this.run = new DungeonRun(
        {
          seed: cfg.seed ?? createDungeonSeed(cfg.dungeonId),
          generatorVersion: GENERATOR_VERSION,
          dungeonId: cfg.dungeonId,
          difficulty: cfg.difficulty,
        },
        this.createRunHost(),
        cfg.playTemplate,
        cfg.keywords
      );
      // The entry room opens without a swap: its run-time template registers here
      if (isRuntimeRoomId(this.run.room.templateId)) useDeepwaysTemplate(this.run.room.templateId);
      syncDungeonArena(this.run.toState(cfg.instanceId));
    } else if (isValidRoomId(this.roomId)) {
      for (const m of getRoomDefinition(this.roomId).mobSpawns ?? []) {
        this.spawnEnemy({ spawnId: m.id, enemyId: m.enemyId, x: m.x, y: m.y });
      }
    }
  }

  /** Live map publish (#267): moved posts move their mob home (and the mob itself while unhurt); new posts spawn; removed posts despawn. */
  applyMobSpawns(): void {
    if (this.dungeonConfig || !isValidRoomId(this.roomId)) return;
    const posts = getRoomDefinition(this.roomId).mobSpawns ?? [];
    const ids = new Set(posts.map((p) => p.id));
    for (const id of [...this.enemies.keys()]) if (!ids.has(id)) this.enemies.delete(id);
    for (const p of posts) {
      const enemy = this.enemies.get(p.id);
      if (!enemy || enemy.enemyId !== p.enemyId) {
        this.spawnEnemy({ spawnId: p.id, enemyId: p.enemyId, x: p.x, y: p.y });
        continue;
      }
      if (enemy.hp >= enemy.maxHp) {
        enemy.x = p.x;
        enemy.y = p.y;
      }
      enemy.homeX = p.x;
      enemy.homeY = p.y;
    }
  }

  private getEffectiveHumanCount(): number {
    return Math.max(1, this.players.size, this.getHumanPositions().length);
  }

  private getAliveDungeonPartyCount(): number {
    if (!this.dungeonConfig) return this.getEffectiveHumanCount();
    const partyMemberIds = this.getPartyMemberIds?.() ?? null;
    const aliveUsers = new Set<string>();
    for (const p of this.players.values()) {
      if (p.fainted) continue;
      if (partyMemberIds !== null && !partyMemberIds.has(p.userId)) continue;
      aliveUsers.add(p.userId);
    }
    return Math.max(1, aliveUsers.size);
  }

  private computeScaledEnemyMaxHp(def: EnemyDef, humanCount: number): number {
    const humans = Math.max(1, humanCount);
    const hpMult = COMBAT_TUNING.global.enemyHpMult;
    if (this.dungeonConfig) {
      const mod = DIFFICULTY_MODIFIERS[this.dungeonConfig.difficulty];
      const partyScale = 1 + COMBAT_TUNING.party.hpPerExtra * Math.max(0, humans - 1);
      const levelScale = deepwaysLevelScale(this.deepwaysLevel, COMBAT_TUNING.deepways.levelHpPerStep);
      return Math.max(1, Math.round(def.maxHp * hpMult * mod.hpScale * partyScale * levelScale));
    }
    if (def.kind === 'miniboss' || def.kind === 'boss') {
      const scale = 1 + COMBAT_TUNING.scaling.partyHpOverworld * Math.max(0, humans - 1);
      return Math.max(1, Math.round(def.maxHp * hpMult * scale));
    }
    return Math.max(1, Math.round(def.maxHp * hpMult));
  }

  private spawnEnemy(spawn: RoomEnemySpawnDef, now = 0, scaledCountOverride?: number): void {
    const def = ENEMY_DEFS[spawn.enemyId];
    if (!def) return;
    const scaledCount = this.dungeonConfig
      ? Math.max(1, scaledCountOverride ?? this.getAliveDungeonPartyCount())
      : this.getEffectiveHumanCount();
    const scaleLocked = Boolean(this.dungeonConfig && def.kind !== 'boss');
    const maxHp = this.computeScaledEnemyMaxHp(def, scaledCount);
    this.enemies.set(spawn.spawnId, {
      id: spawn.spawnId,
      enemyId: spawn.enemyId,
      def,
      homeX: spawn.x,
      homeY: spawn.y,
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      hp: maxHp,
      maxHp,
      scaledCount,
      scaleLocked,
      phaseIndex: 0,
      patternIndex: 0,
      nextCastAt: now > 0 ? now + 800 : 0,
      shieldAddIds: [],
      nextHazardAt: 0,
      addTimerAt: 0,
      surge: null,
      castCheck: null,
      affixes: [],
      moltenAt: 0,
      mortarAt: 0,
      jailerAt: 0,
      shieldVfxAt: 0,
      stunUntil: 0,
      poise: 0,
      staggerImmuneUntil: 0,
      snareUntil: 0,
      snareAmount: 0,
      markedUntil: 0,
      chill: 0,
      lastChillAt: 0,
      frozenUntil: 0,
      freezeImmuneUntil: 0,
      tauntedBy: null,
      tauntUntil: 0,
      lastHitAt: 0,
      knockbackAngle: 0,
      aggroUntil: 0,
      aiState: 'idle',
      stateAt: 0,
      calmAt: -Infinity,
      pendingAlertAt: 0,
      packId: -1,
      path: [],
      pathIdx: 0,
      repathAt: 0,
      progX: 0,
      progY: 0,
      progAt: 0,
      progTried: 0,
      stuckNudged: false,
      lastSteerAt: 0,
      chaseConn: null,
      chaseUntil: 0,
      lastSeenX: 0,
      lastSeenY: 0,
      lastSeenDirX: 0,
      lastSeenDirY: 0,
      searchIdx: 0,
      repoX: 0,
      repoY: 0,
      repoAt: 0,
      revealUntil: 0,
      alive: true,
      respawnAt: 0,
      speedMult: 1,
      lastRegenAt: 0,
      lastHitBy: null,
      taggedUsers: new Map(),
      exposedUntil: new Map(),
    });
  }

  private lockBossScaleIfNeeded(enemy: CombatEnemyRuntime): void {
    if (!this.dungeonConfig || enemy.def.kind !== 'boss' || enemy.scaleLocked) return;
    const n = this.getAliveDungeonPartyCount();
    const prevMaxHp = enemy.maxHp;
    const nextMaxHp = this.computeScaledEnemyMaxHp(enemy.def, n);
    enemy.scaledCount = n;
    enemy.scaleLocked = true;
    if (nextMaxHp !== prevMaxHp) {
      enemy.maxHp = nextMaxHp;
      if (enemy.hp >= prevMaxHp) {
        enemy.hp = nextMaxHp;
      } else if (enemy.hp > 0) {
        enemy.hp = Math.max(
          1,
          Math.min(nextMaxHp, Math.round((enemy.hp / Math.max(1, prevMaxHp)) * nextMaxHp))
        );
      }
    }
  }

  private scaleDownDungeonEnemiesOnLeave(): void {
    if (!this.dungeonConfig) return;
    const nextN = this.getAliveDungeonPartyCount();
    for (const enemy of this.enemies.values()) {
      if (!enemy.alive || nextN >= enemy.scaledCount) continue;
      const prevMaxHp = enemy.maxHp;
      const nextMaxHp = this.computeScaledEnemyMaxHp(enemy.def, nextN);
      enemy.scaledCount = nextN;
      enemy.maxHp = nextMaxHp;
      if (enemy.hp >= prevMaxHp) {
        enemy.hp = nextMaxHp;
      } else if (enemy.hp > 0) {
        enemy.hp = Math.max(
          1,
          Math.min(nextMaxHp, Math.round((enemy.hp / Math.max(1, prevMaxHp)) * nextMaxHp))
        );
      }
    }
  }

  private rescaleIdleEnemies(): void {
    const count = this.dungeonConfig
      ? this.getAliveDungeonPartyCount()
      : this.getEffectiveHumanCount();
    for (const enemy of this.enemies.values()) {
      if (!enemy.alive || enemy.taggedUsers.size > 0 || enemy.hp < enemy.maxHp) continue;
      if (this.dungeonConfig && enemy.scaleLocked) continue;
      enemy.scaledCount = count;
      const nextMaxHp = this.computeScaledEnemyMaxHp(enemy.def, count);
      if (nextMaxHp !== enemy.maxHp) {
        enemy.maxHp = nextMaxHp;
        enemy.hp = nextMaxHp;
      }
    }
  }

  private getEffectiveEnemyPattern(enemy: CombatEnemyRuntime): readonly string[] {
    const activePhase = enemy.def.phases[enemy.phaseIndex] ?? enemy.def.phases[0];
    if (!activePhase) return [];
    if (this.dungeonConfig && enemy.def.kind === 'boss' && enemy.phaseIndex >= 1) {
      const bonus = DIFFICULTY_MODIFIERS[this.dungeonConfig.difficulty].bonusPatterns;
      if (bonus.length > 0) {
        const combined = [...activePhase.pattern];
        for (const id of bonus) {
          if (!combined.includes(id)) combined.push(id);
        }
        return combined;
      }
    }
    return activePhase.pattern;
  }

  private resolveAimAngle(pos: HumanCombatPosition, aimX: number, aimY: number): number {
    if (Number.isFinite(aimX) && Number.isFinite(aimY)) {
      const dx = aimX - pos.x;
      const dy = aimY - pos.y;
      if (Math.hypot(dx, dy) >= 0.001) {
        return Math.atan2(dy, dx);
      }
    }
    const fallbackVec = directionToVector(pos.facing);
    return Math.atan2(fallbackVec.y, fallbackVec.x);
  }

  private getPlayerHasteFactor(
    player: CombatPlayerRuntime,
    stats: CombatStats,
    now: number
  ): number {
    return getHasteFactor(stats.haste, player.hasteUntil > now) * this.buffMult(player.userId, 'hasteMult');
  }

  /** One run buff multiplier for a player (#128); 1 outside runs. */
  private buffMult(userId: string, stat: RunBuffStat): number {
    return getRunBuffMult(this.run?.players.get(userId)?.buffs, stat);
  }

  /** Merchant buy (#128): the run checks room, offer, cap and the shared pool. */
  buyRunBuff(connectionId: string, buffId: RunBuffId): boolean {
    const p = this.players.get(connectionId);
    return Boolean(p && this.run?.buyBuff(p.userId, buffId));
  }

  /** Shrine pick (#201): the run checks room, offer, cap and once-per-player. */
  takeShrineBuff(connectionId: string, buffId: RunBuffId, now: number = Date.now()): boolean {
    const p = this.players.get(connectionId);
    return Boolean(p && this.run?.takeShrine(p.userId, buffId, now));
  }

  get dungeonRun(): DungeonRun | null {
    return this.run;
  }

  getDungeonState(): DungeonRunState | null {
    return this.run && this.dungeonConfig ? this.run.toState(this.dungeonConfig.instanceId) : null;
  }

  /** Empty instance (#123): freeze the run. False when there is no run to keep (over, or not a dungeon). */
  pauseRun(now: number = Date.now()): boolean {
    return this.run?.pause(now) ?? false;
  }

  /** Ends a grace pause and shifts every absolute timer by the paused time. */
  private resumeRun(now: number): void {
    const dt = this.run?.resume(now) ?? 0;
    if (dt <= 0) return;
    for (const e of this.enemies.values()) shiftTimestamps(e, dt);
    for (const p of this.players.values()) shiftTimestamps(p, dt);
    for (const list of [this.telegraphs, this.projectiles, this.bombs, this.zones, this.pickups]) {
      for (const item of list) shiftTimestamps(item, dt);
    }
  }

  /** Intro skip vote; the intro ends once every present player votes. */
  skipIntro(connId: string, now: number = Date.now()): boolean {
    const player = this.players.get(connId);
    return Boolean(player && this.run?.voteSkipIntro(player.userId, now));
  }

  /** Moves the instance into another arena in place: hazards go, players keep HP and runtime. */
  /** Room-fired telegraph (#157): resolves through the enemy pipeline (difficulty-scaled, evade and parry apply). */
  spawnEnvTelegraph(abilityId: string, x: number, y: number, aimAngleRad: number, now: number): boolean {
    const ability = COMBAT_ABILITIES[abilityId];
    if (!ability) return false;
    this.telegraphs.push({
      id: `tg-${++this.telegraphSeq}`,
      abilityId,
      casterId: `${ENV_CASTER_PREFIX}${abilityId}`,
      casterIsEnemy: true,
      shape: ability.shape,
      originX: x,
      originY: y,
      aimAngleRad,
      range: ability.range,
      radius: ability.radius,
      ...(ability.innerRadius !== undefined ? { innerRadius: ability.innerRadius } : {}),
      ...(ability.width !== undefined ? { width: ability.width } : {}),
      startedAt: now,
      resolvesAt: now + Math.max(minWindupMs(ability, COMBAT_TUNING.enemy.minTelegraphMs), ability.telegraphMs),
      visual: ability.visual,
    });
    return true;
  }

  /** Ground pool that damages and snares players inside it every tick (#157). */
  spawnHazardZone(x: number, y: number, radius: number, durationMs: number, now: number): void {
    this.zones.push({
      id: `zone-${++this.zoneSeq}`,
      ownerId: ENV_CASTER_PREFIX,
      abilityId: 'hazard-pool',
      x,
      y,
      radius,
      startedAt: now,
      endsAt: now + durationMs,
      healPerTick: 0,
      damagePerTick: COMBAT_TUNING.dungeonRun.hazards.poolDamagePerTick,
      nextTickAt: now,
    });
  }

  /** Raw map of the run-time template now playing, for a joiner's welcome (#382); null for fixed arenas */
  runtimeMap(): MapFile | null {
    const id = this.run?.room.templateId;
    return (id && isRuntimeRoomId(id) && DEEPWAYS_TEMPLATE_MAPS.get(id)) || null;
  }

  swapArena(arenaId: ArenaTemplateId, now: number = Date.now(), enterSide?: number, firstVisit = false): void {
    if (!this.dungeonConfig) return;
    // Run-time template (#378): register, then clients get the map before the dungeon_state that plays it
    if (isRuntimeRoomId(arenaId)) this.broadcast({ type: 'map_update', map: useDeepwaysTemplate(arenaId) });
    this.enemies.clear();
    this.lastSeenByPartyAt.clear();
    this.culledEnemyIds.clear();
    this.prevHumanPos.clear();
    this.telegraphs.length = 0;
    this.projectiles.length = 0;
    this.bombs.length = 0;
    this.zones.length = 0;
    this.pickups.length = 0;
    this.resetBrokenDecor();
    // New rooms start locked; the run's next state broadcast opens the gate when cleared
    setDungeonArena(this.roomId, arenaId, true);
    const def = getRoomDefinition(this.roomId);
    // Through a Deepways door (#382): everyone lands inside the opposite door
    const arrival = enterSide === undefined ? null : doorInsidePoint(def, enterSide);
    const spawns = arrival ? [arrival] : (def.arena?.playerSpawns ?? [def.defaultSpawn]);
    let i = 0;
    for (const pos of this.getHumanPositions()) {
      const player = this.players.get(pos.connectionId);
      if (player) {
        player.pendingStrike = null;
        player.chargingSince = null;
        player.chargeReadyAt = null;
      }
      const spawn = spawns[i++ % spawns.length]!;
      // A 0 ms push: the room drops moves sent before the client saw the swap, so momentum cannot drag it back
      if (this.pushHuman) this.pushHuman(pos.connectionId, spawn.x, spawn.y, 0);
      else this.moveHuman(pos.connectionId, spawn.x, spawn.y, 'down');
      if (!player) continue;
      player.reviveTargetId = null;
      // A new room stands every downed player up at the entrance, free (#259): an empty lives pool no longer benches them
      // Deepways: only a new floor or a room not entered before, so walking back and forth is no free revive
      if (this.run && player.fainted && (!arrival || firstVisit)) this.reviveInRun(player, COMBAT_TUNING.dungeonRun.reviveHpRatio, null, 'BACK UP', now, spawn);
    }
    // Floor reached (#391): a Deepways swap with no door side is the stairs; floor 1 is the run start
    if (this.run?.deepway && !arrival && this.run.room.row > 0) {
      this.onRunFloor?.([...new Set(Array.from(this.players.values(), (p) => p.userId))], this.run.room.row + 1);
    }
    this.lastBroadcastAt = 0;
  }

  private createRunHost(): DungeonRunHost {
    let spawnSeq = 0;
    return {
      spawnEnemy: (spawn, speedMult, now) => {
        const def = ENEMY_DEFS[spawn.enemyId];
        if (!def) return null;
        const pos = resolveCollisions(spawn.x, spawn.y, def.radius, this.roomId);
        const spawnId = `run-${++spawnSeq}`;
        this.spawnEnemy({ spawnId, enemyId: spawn.enemyId, x: pos.x, y: pos.y }, now);
        const enemy = this.enemies.get(spawnId);
        if (enemy) {
          enemy.speedMult = speedMult;
          enemy.packId = spawn.pack ?? -1;
        }
        return enemy ? enemy.id : null;
      },
      isEnemyAlive: (id) => Boolean(this.enemies.get(id)?.alive),
      despawnEnemies: () => {
        this.enemies.clear();
        this.lastSeenByPartyAt.clear();
        this.culledEnemyIds.clear();
        this.telegraphs = this.telegraphs.filter((t) => !t.casterIsEnemy || t.casterId.startsWith(ENV_CASTER_PREFIX));
      },
      spawnEnvTelegraph: (abilityId, x, y, aim, now) => {
        this.spawnEnvTelegraph(abilityId, x, y, aim, now);
      },
      applyAffixes: (enemyId, affixes, now) => {
        const enemy = this.enemies.get(enemyId);
        if (!enemy) return;
        const a = COMBAT_TUNING.dungeonRun.affixes;
        enemy.affixes = [...affixes];
        if (affixes.includes('hasted')) enemy.speedMult *= a.hastedMoveMult;
        enemy.moltenAt = affixes.includes('molten') ? now + a.moltenEveryMs : 0;
        enemy.mortarAt = affixes.includes('mortar') ? now + this.affixCadenceMs(a.mortarEveryMs) : 0;
        enemy.jailerAt = affixes.includes('jailer') ? now + this.affixCadenceMs(a.jailerEveryMs) : 0;
      },
      aliveEnemyCount: () => {
        let n = 0;
        for (const e of this.enemies.values()) if (e.alive) n++;
        return n;
      },
      swapArena: (arenaId, now, enterSide, firstVisit) => this.swapArena(arenaId, now, enterSide, firstVisit),
      spawnHearts: (at, count, now) => {
        for (let i = 0; i < count; i++) this.spawnPickup('heart', at.x, at.y, (i * Math.PI * 2) / count, 18, COMBAT_TUNING.global.heartHeal, now);
      },
      chargeHpPct: (accountId, pct, buffLabel, now) => {
        const pos = this.getHumanPositions().find((h) => h.userId === accountId);
        const p = pos && this.players.get(pos.connectionId);
        if (!pos || !p || p.fainted) return false;
        const before = p.hp;
        p.hp = Math.max(1, p.hp - Math.round(p.maxHp * pct));
        this.pushVfx({ kind: 'damage', x: pos.x, y: pos.y, value: before - p.hp, color: '#fb7185', targetId: p.connectionId }, now);
        this.pushVfx({ kind: 'heal', x: pos.x, y: pos.y - 22, label: `+${buffLabel}`, color: '#fbbf24' }, now);
        return true;
      },
      livingPlayers: () =>
        this.getHumanPositions()
          .filter((h) => {
            const p = this.players.get(h.connectionId);
            return Boolean(p && !p.fainted);
          })
          .map((h) => ({ accountId: h.userId, x: h.x, y: h.y })),
      presentAccountIds: () => new Set(this.getHumanPositions().map((h) => h.userId)),
      broadcastState: () => {
        const state = this.getDungeonState();
        if (!state) return;
        syncDungeonArena(state);
        this.broadcast({ type: 'dungeon_state', dungeon: state });
      },
      onRunEnded: (outcome) => this.emitRunResult(outcome),
      payLoot: (source, key) => {
        const dw = this.run?.deepway;
        // God mode pays nothing (#132)
        if (!dw || !this.onDeepwaysLoot || this.run!.godModeUsed) return NO_LOOT;
        const accountIds = [...new Set(this.getHumanPositions().map((h) => h.userId))];
        return this.onDeepwaysLoot({ accountIds, source, key, triple: dw.triple, traits: dw.traits });
      },
      onRunWiped: () => {
        if (!this.dungeonConfig || !this.run) return;
        this.onDungeonWiped?.(
          Array.from(new Set(Array.from(this.players.values(), (p) => p.userId))),
          this.dungeonConfig.dungeonId,
          this.dungeonConfig.difficulty,
          this.run.roomsCleared
        );
      },
      onRunCleared: () => {
        if (!this.dungeonConfig) return;
        this.onDungeonCleared?.(
          Array.from(new Set(Array.from(this.players.values(), (p) => p.userId))),
          this.dungeonConfig.dungeonId,
          this.dungeonConfig.difficulty
        );
      },
    };
  }

  isDungeonCleared(): boolean {
    return this.run?.lifecycle === 'SUMMARY';
  }

  /** Late joins stop once the boss is engaged or the run is over. */
  isBossPulled(): boolean {
    if (!this.run) return false;
    if (this.run.lifecycle === 'SUMMARY') return true;
    if (this.run.room.kind !== 'boss') return false;
    for (const boss of this.enemies.values()) {
      if (boss.def.kind !== 'boss') continue;
      if (!boss.alive) return true;
      if (boss.scaleLocked || boss.hp < boss.maxHp || boss.taggedUsers.size > 0 || boss.lastHitAt > 0) return true;
      return this.telegraphs.some((t) => t.casterIsEnemy && t.casterId === boss.id);
    }
    return false;
  }

  getPlayerVitals(connectionId: string): { hp: number; maxHp: number; fainted: boolean } | null {
    const p = this.players.get(connectionId);
    if (!p) return null;
    return {
      hp: Math.round(p.hp),
      maxHp: Math.round(p.maxHp),
      fainted: p.fainted,
    };
  }

  syncPlayerUnlocks(userId: string, unlockedGearIds: string[]): void {
    for (const p of this.players.values()) {
      if (p.userId !== userId) continue;
      for (const id of unlockedGearIds) {
        p.unlockedGearIds.add(id);
      }
    }
  }

  addPlayer(connectionId: string, userId: string, carry?: CombatCarry): void {
    if (this.run) {
      this.resumeRun(Date.now());
      // A run never heals or resets cooldowns by leaving and returning
      carry ??= this.run.players.get(userId)?.carry ?? undefined;
    }
    const initial = this.getInitialCombatLoadout?.(userId);
    const unlockedGearIds = new Set<string>(STARTER_GEAR_IDS);
    if (initial?.unlockedGearIds) {
      for (const id of initial.unlockedGearIds) {
        unlockedGearIds.add(id);
      }
    }
    const pickSlot = (
      gearId: string | undefined,
      slot: GearSlot,
      fallback: string
    ): string => {
      if (!gearId) return fallback;
      const def = getCombatGearDef(gearId);
      if (!def || def.slot !== slot) return fallback;
      if (def.bindOnPickup && !unlockedGearIds.has(def.id)) return fallback;
      return def.id;
    };
    const loadout: CombatLoadout = applyCombatBuild(
      {
        weaponId: pickSlot(initial?.loadout.weaponId, 'weapon', DEFAULT_COMBAT_LOADOUT.weaponId),
        charmId: pickSlot(initial?.loadout.charmId, 'charm', DEFAULT_COMBAT_LOADOUT.charmId),
        cloakId: pickSlot(initial?.loadout.cloakId, 'cloak', DEFAULT_COMBAT_LOADOUT.cloakId),
      },
      initial?.loadout.build ?? DEFAULT_COMBAT_LOADOUT.build
    );
    const stats = computeCombatStats(loadout);
    const shieldMaxHp = getShieldMaxHp(stats.spirit);
    this.players.set(connectionId, {
      connectionId,
      userId,
      loadout,
      unlockedGearIds,
      maxHp: stats.maxHp,
      hp: stats.maxHp,
      shield: 0,
      shieldUntil: 0,
      shieldHp: shieldMaxHp,
      shieldMaxHp,
      shieldActive: false,
      shieldBrokenUntil: 0,
      shieldRaisedAt: 0,
      shieldLoweredAt: 0,
      lastSwapAt: Number.NEGATIVE_INFINITY,
      lastShieldDamageAt: 0,
      lastCombatAt: 0,
      lastBumpAt: 0,
      lastCampfireAt: 0,
      aimAngleRad: Math.PI / 2,
      comboStep: 0,
      comboExpiresAt: 0,
      actionLockUntil: 0,
      chargingSince: null,
      chargeReadyAt: null,
      chargeReadyNotified: false,
      ammo: BLASTER_CONFIG.clipSize,
      reloadingUntil: 0,
      fainted: false,
      faintRecoverAt: 0,
      invulnUntil: 0,
      reviveTargetId: null,
      reviveStartedAt: 0,
      parryUntil: 0,
      hasteUntil: 0,
      snareUntil: 0,
      rootUntil: 0,
      dodgeIframeUntil: 0,
      pushImmuneUntil: 0,
      dodgeReadyAt: 0,
      abilityCooldownEndsAt: {
        'lantern-blade': [0, 0],
        starbow: [0, 0],
        'hearth-mender': [0, 0],
        'frost-staff': [0, 0],
        'ember-axe': [0, 0],
        'raven-glaive': [0, 0],
        cindermaw: [0, 0],
      },
      lastPerfectGuardAt: Number.NEGATIVE_INFINITY,
      steadfastUntil: 0,
      warCryUntil: 0,
      bloodthirstHits: 0,
      fortuneHits: 0,
      fortuneMult: 1,
      fortuneFace: 0,
      fortuneSpentAt: -1,
      dashAttackUntil: 0,
      heat: 0,
      heatUntil: 0,
      braceUntil: 0,
      pendingStrike: null,
      strikeAt: 0,
      ...carry,
      ...(carry && { hp: Math.min(carry.hp, stats.maxHp) }),
    });
    if (this.run) {
      const name = this.getHumanPositions().find((h) => h.connectionId === connectionId)?.username ?? userId;
      this.run.addPlayer(userId, name);
    }
    this.rescaleIdleEnemies();
  }

  /** Returns the state that must survive a room hop, so leaving and returning cannot heal or reset cooldowns (#81). */
  removePlayer(connectionId: string): CombatCarry | null {
    const p = this.players.get(connectionId);
    this.players.delete(connectionId);
    this.prevHumanPos.delete(connectionId);
    this.scaleDownDungeonEnemiesOnLeave();
    this.rescaleIdleEnemies();
    if (!p) return null;
    const carry: CombatCarry = {
      hp: p.hp,
      fainted: p.fainted,
      faintRecoverAt: p.faintRecoverAt,
      dodgeReadyAt: p.dodgeReadyAt,
      abilityCooldownEndsAt: p.abilityCooldownEndsAt,
    };
    const snap = this.run?.players.get(p.userId);
    if (snap) {
      snap.carry = structuredClone(carry);
      snap.weapons = [...p.loadout.build.weapons];
    }
    return carry;
  }

  /** Runs a melee strike now, or queues it until its windup ends (resolved in tick). */
  private queueStrike(
    player: CombatPlayerRuntime,
    at: number,
    now: number,
    pos: HumanCombatPosition,
    run: PendingStrike['run']
  ): void {
    player.strikeAt = Math.max(at, now);
    if (at <= now) {
      run(now, pos);
    } else {
      player.pendingStrike = { at, run };
    }
    this.flushBroadcasts(now, true);
  }

  attackPrimary(
    connectionId: string,
    aimX: number,
    aimY: number,
    now: number = Date.now(),
    castNonce?: string
  ): boolean {
    const player = this.players.get(connectionId);
    if (!player || player.fainted || player.shieldActive) return false;
    if (now < player.actionLockUntil) return false;

    const humans = this.getHumanPositions();
    const pos = humans.find((h) => h.connectionId === connectionId);
    if (!pos) return false;

    const stance = getLoadoutStance(player.loadout);
    const archetype = getWeaponArchetype(stance);
    const stats = computeCombatStats(player.loadout);
    const hasteFactor = this.getPlayerHasteFactor(player, stats, now);
    const aimAngleRad = this.resolveAimAngle(pos, aimX, aimY);
    this.run?.hitWall(pos.x, pos.y, now);

    // Clear any in-progress charge when issuing a primary attack
    player.chargingSince = null;
    player.chargeReadyAt = null;
    player.chargeReadyNotified = false;

    if (archetype === 'glaive' && now <= player.dashAttackUntil) {
      // Sliding-Grip Lunge: server move (moveHuman reconciles the client), blade thrust from the end point; resets the combo
      const g = COMBAT_TUNING.glaive;
      const cos = Math.cos(aimAngleRad);
      const sin = Math.sin(aimAngleRad);
      player.dashAttackUntil = 0;
      player.aimAngleRad = aimAngleRad;
      player.comboStep = 0;
      player.comboExpiresAt = 0;
      player.actionLockUntil = now + getGlaiveDashRecoveryMs(hasteFactor);
      const end = resolveCollisions(
        pos.x + cos * g.dashLungeDistance,
        pos.y + sin * g.dashLungeDistance,
        PLAYER_RADIUS,
        this.roomId
      );
      this.moveHuman(connectionId, end.x, end.y, vectorToDirection(cos, sin, pos.facing));
      this.pushVfx(
        {
          kind: 'cast',
          x: end.x,
          y: end.y,
          visual: 'glaive-dash',
          aimAngleRad,
          radius: g.dashRadius,
          label: 'Sliding-Grip Lunge',
          color: COMBAT_STANCES[stance].accentColor,
          casterId: connectionId,
          ...(castNonce ? { castNonce } : {}),
        },
        now
      );
      const dmg = scalePlayerDamage(g.dashDamage, stats.power);
      this.breakDecorInArc(end.x, end.y, aimAngleRad, g.dashRadius, g.dashHalfAngleDeg);
      for (const enemy of this.enemies.values()) {
        if (!enemy.alive) continue;
        if (!isPointInArc(end.x, end.y, aimAngleRad, g.dashRadius, g.dashHalfAngleDeg, enemy.x, enemy.y, enemy.def.radius)) {
          continue;
        }
        this.applyEnemyHit(
          enemy,
          player.userId,
          connectionId,
          stance,
          dmg,
          end.x,
          end.y,
          aimAngleRad,
          g.dashKnockback,
          g.dashStagger,
          true,
          now,
          true,
          'blade'
        );
      }
      this.flushBroadcasts(now, true);
      return true;
    }

    if (archetype === 'hammer' && now <= player.dashAttackUntil) {
      // Siege Ram: server move (moveHuman reconciles the client), plows enemies along the path; resets the combo
      const h = COMBAT_TUNING.hammer;
      const cos = Math.cos(aimAngleRad);
      const sin = Math.sin(aimAngleRad);
      player.dashAttackUntil = 0;
      player.aimAngleRad = aimAngleRad;
      player.comboStep = 0;
      player.comboExpiresAt = 0;
      player.actionLockUntil = now + getHammerRamRecoveryMs(hasteFactor);
      const end = resolveCollisions(pos.x + cos * h.ramDistance, pos.y + sin * h.ramDistance, PLAYER_RADIUS, this.roomId);
      this.moveHuman(connectionId, end.x, end.y, vectorToDirection(cos, sin, pos.facing));
      this.pushVfx(
        {
          kind: 'cast',
          x: end.x,
          y: end.y,
          visual: 'hammer-ram',
          aimAngleRad,
          radius: h.ramDistance,
          label: 'Siege Ram',
          color: COMBAT_STANCES[stance].accentColor,
          casterId: connectionId,
          ...(castNonce ? { castNonce } : {}),
        },
        now
      );
      const path = { shape: 'line', range: 0, radius: Math.hypot(end.x - pos.x, end.y - pos.y) + 30, width: h.ramHalfWidth } as const;
      this.breakDecorInShape(path, pos.x, pos.y, aimAngleRad);
      const dmg = scalePlayerDamage(h.ramDamage, stats.power);
      let landed = false;
      for (const enemy of this.enemies.values()) {
        if (!enemy.alive) continue;
        if (!isPointInAbilityShape(path, pos.x, pos.y, aimAngleRad, enemy.x, enemy.y, enemy.def.radius)) continue;
        landed = true;
        // Origin just behind the enemy: knockback runs along the ram, not away from the player
        this.applyEnemyHit(enemy, player.userId, connectionId, stance, dmg, enemy.x - cos * 10, enemy.y - sin * 10, aimAngleRad, h.ramKnockback, h.ramStagger, true, now);
      }
      if (landed) this.gainHeat(player, now);
      this.flushBroadcasts(now, true);
      return true;
    }

    if (archetype === 'hammer') {
      // Drag Cleave -> Overhead Slam
      const h = COMBAT_TUNING.hammer;
      const nextStep: 1 | 2 = player.comboStep === 1 && now <= player.comboExpiresAt ? 2 : 1;
      const stepDef = HAMMER_COMBO_STEPS[nextStep - 1]!;
      const cos = Math.cos(aimAngleRad);
      const sin = Math.sin(aimAngleRad);
      player.aimAngleRad = aimAngleRad;
      player.comboStep = nextStep;
      const windupMs = getStepWindupMs(stepDef, hasteFactor);
      player.comboExpiresAt = now + windupMs + h.comboWindowMs;
      player.actionLockUntil = now + windupMs + getHammerStepRecoveryMs(nextStep, hasteFactor);
      this.queueStrike(player, now + windupMs, now, pos, (at, pos) => {
        const originX = pos.x + cos * stepDef.lungeDistance * 0.65;
        const originY = pos.y + sin * stepDef.lungeDistance * 0.65;
        const slam = nextStep === 2;
        // Slam impact point: the core circle's far edge sits at the step's reach
        const impactX = slam ? originX + cos * (stepDef.radius - h.slamCoreRadius) : originX;
        const impactY = slam ? originY + sin * (stepDef.radius - h.slamCoreRadius) : originY;
        this.pushVfx(
          {
            kind: 'cast',
            x: impactX,
            y: impactY,
            visual: stepDef.visual,
            comboStep: stepDef.step,
            aimAngleRad,
            radius: slam ? h.slamRingRadius : stepDef.radius,
            label: stepDef.name,
            color: COMBAT_STANCES[stance].accentColor,
            casterId: connectionId,
            ...(castNonce ? { castNonce } : {}),
          },
          at
        );
        const heated = slam && this.spendHeat(player, at);
        const dmg = scalePlayerDamage(stepDef.damage, stats.power);
        const ringDmg = scalePlayerDamage(h.ringDamage, stats.power);
        if (!slam) this.breakDecorInArc(originX, originY, aimAngleRad, stepDef.radius, stepDef.halfAngleDeg);
        else this.breakDecorInCircle(impactX, impactY, h.slamRingRadius);
        let landed = false;
        for (const enemy of this.enemies.values()) {
          if (!enemy.alive) continue;
          if (!slam) {
            if (!isPointInArc(originX, originY, aimAngleRad, stepDef.radius, stepDef.halfAngleDeg, enemy.x, enemy.y, enemy.def.radius)) continue;
            landed = true;
            this.applyEnemyHit(enemy, player.userId, connectionId, stance, dmg, originX, originY, aimAngleRad, stepDef.knockback, stepDef.stagger, false, at);
            continue;
          }
          const d = Math.hypot(enemy.x - impactX, enemy.y - impactY);
          if (d <= h.slamCoreRadius + enemy.def.radius) {
            landed = true;
            this.applyEnemyHit(enemy, player.userId, connectionId, stance, dmg, impactX, impactY, aimAngleRad, stepDef.knockback, stepDef.stagger, true, at);
          } else if (d <= h.slamRingRadius + enemy.def.radius) {
            // Shockwave ring: outward push, no Heat
            this.applyEnemyHit(enemy, player.userId, connectionId, stance, ringDmg, impactX, impactY, aimAngleRad, h.ringKnockback, h.ringStagger, false, at);
          }
        }
        if (heated) this.fieryBreath(player, connectionId, stance, impactX, impactY, aimAngleRad, stats.power, at);
        else if (landed) this.gainHeat(player, at);
      });
      return true;
    }

    if (archetype === 'sword' || archetype === 'axe' || archetype === 'glaive') {
      const axe = archetype === 'axe';
      const glaive = archetype === 'glaive';
      const steps = axe ? AXE_COMBO_STEPS : glaive ? GLAIVE_COMBO_STEPS : SWORD_COMBO_STEPS;
      const nextStep: 1 | 2 | 3 =
        now <= player.comboExpiresAt && player.comboStep > 0 && player.comboStep < steps.length
          ? ((player.comboStep + 1) as 2 | 3)
          : 1;
      const stepDef = steps[nextStep - 1]!;
      const scaledRecovery = axe
        ? getAxeStepRecoveryMs(nextStep as 1 | 2, hasteFactor)
        : glaive
          ? getGlaiveStepRecoveryMs(nextStep, hasteFactor)
          : getSwordStepRecoveryMs(nextStep, hasteFactor);

      player.aimAngleRad = aimAngleRad;
      player.comboStep = nextStep;
      const windupMs = getStepWindupMs(stepDef, hasteFactor);
      player.comboExpiresAt = now + windupMs + COMBAT_TUNING[archetype].comboWindowMs;
      player.actionLockUntil = now + windupMs + scaledRecovery;
      if (axe) player.steadfastUntil = player.actionLockUntil;

      this.queueStrike(player, now + windupMs, now, pos, (at, pos) => {
        // Evaluate hit arc from forward lunge offset without snapping client position
        const originX = pos.x + Math.cos(aimAngleRad) * stepDef.lungeDistance * 0.65;
        const originY = pos.y + Math.sin(aimAngleRad) * stepDef.lungeDistance * 0.65;

        this.pushVfx(
          {
            kind: 'cast',
            x: originX,
            y: originY,
            visual: stepDef.visual,
            comboStep: stepDef.step,
            aimAngleRad,
            radius: stepDef.radius,
            label: stepDef.name,
            color: COMBAT_STANCES[stance].accentColor,
            casterId: connectionId,
            ...(castNonce ? { castNonce } : {}),
          },
          at
        );

        const dmg = scalePlayerDamage(stepDef.damage, stats.power);
        this.breakDecorInArc(originX, originY, aimAngleRad, stepDef.radius, stepDef.halfAngleDeg);
        const g = COMBAT_TUNING.glaive;
        // Glaive sweeps are dual-zone; Snap Thrust (no sweepDir) is always blade
        const dualZone = glaive && stepDef.sweepDir !== undefined;
        const innerEdge = (1 - g.bladeFrac) * stepDef.radius;
        for (const enemy of this.enemies.values()) {
          if (!enemy.alive) continue;
          if (
            isPointInArc(
              originX,
              originY,
              aimAngleRad,
              stepDef.radius,
              stepDef.halfAngleDeg,
              enemy.x,
              enemy.y,
              enemy.def.radius
            )
          ) {
            // Overlap with the blade band resolves as blade
            const haft =
              dualZone && Math.hypot(enemy.x - originX, enemy.y - originY) + enemy.def.radius < innerEdge;
            const zone = glaive ? (haft ? 'haft' : 'blade') : undefined;
            this.applyEnemyHit(
              enemy,
              player.userId,
              connectionId,
              stance,
              haft ? dmg * g.haftDamageMult : dmg,
              // Haft pushes radially outward from the player, toward the blade band
              haft ? pos.x : originX,
              haft ? pos.y : originY,
              aimAngleRad,
              stepDef.knockback * (haft ? g.haftKnockbackMult : glaive ? g.bladeKnockbackMult : 1),
              haft ? stepDef.stagger * g.haftStaggerMult : stepDef.stagger,
              nextStep === steps.length,
              at,
              true,
              zone
            );
          }
        }
      });
      return true;
    }

    if (archetype === 'blaster') {
      if (player.reloadingUntil > now) return false;
      if (player.ammo <= 0) {
        player.ammo = BLASTER_CONFIG.clipSize;
        player.reloadingUntil = 0;
      }

      player.aimAngleRad = aimAngleRad;
      player.comboStep = 0;
      player.comboExpiresAt = 0;

      const cos = Math.cos(aimAngleRad);
      const sin = Math.sin(aimAngleRad);
      const spawnX = pos.x + cos * 18;
      const spawnY = pos.y + sin * 18;
      const dmg = scalePlayerDamage(BLASTER_CONFIG.boltDamage, stats.power);

      this.spawnProjectile(player, stance, now, {
        x: spawnX,
        y: spawnY,
        vx: cos * BLASTER_CONFIG.boltSpeed,
        vy: sin * BLASTER_CONFIG.boltSpeed,
        radius: BLASTER_CONFIG.boltRadius,
        color: '#38bdf8',
        charged: false,
        piercing: false,
        damage: dmg,
        knockback: BLASTER_CONFIG.boltKnockback,
        blastRadius: 0,
        snareAmount: 0,
        snareDurationMs: 0,
        stagger: COMBAT_TUNING.blaster.boltStagger,
        blastStagger: 0,
        chill: 0,
        expiresAt: now + BLASTER_CONFIG.boltLifetimeMs,
      });

      player.ammo = Math.max(0, player.ammo - 1);
      // The reload gates bolts (reloadingUntil check above), not abilities: Roll Reload is for an empty clip (#89)
      if (player.ammo <= 0) player.reloadingUntil = now + getReloadMs(hasteFactor);
      player.actionLockUntil = now + getShotCooldownMs(hasteFactor);

      this.pushVfx(
        {
          kind: 'cast',
          x: spawnX,
          y: spawnY,
          visual: 'blaster-shot',
          aimAngleRad,
          color: '#38bdf8',
          casterId: connectionId,
          ...(castNonce ? { castNonce } : {}),
        },
        now
      );

      this.flushBroadcasts(now, true);
      return true;
    }

    if (archetype === 'staff') {
      // Frost Bolt: no clip, adds Chill
      player.aimAngleRad = aimAngleRad;
      player.comboStep = 0;
      player.comboExpiresAt = 0;
      const cos = Math.cos(aimAngleRad);
      const sin = Math.sin(aimAngleRad);
      const spawnX = pos.x + cos * 18;
      const spawnY = pos.y + sin * 18;
      this.spawnProjectile(player, stance, now, {
        x: spawnX,
        y: spawnY,
        vx: cos * STAFF_CONFIG.boltSpeed,
        vy: sin * STAFF_CONFIG.boltSpeed,
        radius: STAFF_CONFIG.boltRadius,
        color: '#67e8f9',
        charged: false,
        piercing: false,
        damage: scalePlayerDamage(STAFF_CONFIG.boltDamage, stats.power),
        knockback: STAFF_CONFIG.boltKnockback,
        blastRadius: 0,
        snareAmount: 0,
        snareDurationMs: 0,
        stagger: COMBAT_TUNING.staff.boltStagger,
        blastStagger: 0,
        chill: COMBAT_TUNING.staff.boltChill,
        visual: 'frost-bolt',
        expiresAt: now + STAFF_CONFIG.boltLifetimeMs,
      });
      player.actionLockUntil = now + getStaffShotCooldownMs(hasteFactor);
      this.pushVfx(
        {
          kind: 'cast',
          x: spawnX,
          y: spawnY,
          visual: 'frost-bolt',
          aimAngleRad,
          color: '#67e8f9',
          casterId: connectionId,
          ...(castNonce ? { castNonce } : {}),
        },
        now
      );
      this.flushBroadcasts(now, true);
      return true;
    }

    // archetype === 'bomb'
    let activeBombs = 0;
    for (const b of this.bombs) {
      if (b.ownerId === connectionId && !b.attachedTo) activeBombs += 1;
    }
    if (activeBombs >= BOMB_CONFIG.maxActive) return false;

    player.aimAngleRad = aimAngleRad;
    player.comboStep = 0;
    player.comboExpiresAt = 0;

    const bombPos = resolveCollisions(
      pos.x + Math.cos(aimAngleRad) * BOMB_CONFIG.placeOffset,
      pos.y + Math.sin(aimAngleRad) * BOMB_CONFIG.placeOffset,
      14,
      this.roomId
    );
    const dmg = scalePlayerDamage(BOMB_CONFIG.damage, stats.power);
    const allyHeal = scalePlayerHeal(BOMB_CONFIG.allyHeal, stats.power);

    this.bombs.push({
      id: `bomb-${++this.bombSeq}`,
      ownerId: connectionId,
      ownerUserId: player.userId,
      ownerStance: stance,
      x: bombPos.x,
      y: bombPos.y,
      radius: BOMB_CONFIG.radius,
      charged: false,
      color: '#34d399',
      damage: dmg,
      allyHeal,
      knockback: BOMB_CONFIG.knockback,
      pullRadius: 0,
      plantedAt: now,
      detonatesAt: now + BOMB_CONFIG.fuseMs,
    });

    const placeCd = getBombPlaceCooldownMs(hasteFactor);
    player.actionLockUntil = now + placeCd;

    this.pushVfx(
      {
        kind: 'cast',
        x: bombPos.x,
        y: bombPos.y,
        visual: 'bomb-plant',
        aimAngleRad,
        radius: BOMB_CONFIG.radius,
        color: '#34d399',
        casterId: connectionId,
        ...(castNonce ? { castNonce } : {}),
      },
      now
    );

    this.flushBroadcasts(now, true);
    return true;
  }

  startCharge(
    connectionId: string,
    aimX: number,
    aimY: number,
    now: number = Date.now()
  ): boolean {
    const player = this.players.get(connectionId);
    if (!player || player.fainted || player.shieldActive) return false;
    if (now - player.shieldLoweredAt < COMBAT_TUNING.shield.lowerLagMs) return false;

    const pos = this.getHumanPositions().find((h) => h.connectionId === connectionId);
    if (!pos) return false;

    player.aimAngleRad = this.resolveAimAngle(pos, aimX, aimY);
    if (player.chargingSince !== null) {
      return true;
    }

    const stance = getLoadoutStance(player.loadout);
    const stats = computeCombatStats(player.loadout);
    const chargeMs = getWeaponChargeTimeMs(stance, stats.haste, this.buffMult(player.userId, 'hasteMult'));

    player.chargingSince = now;
    player.chargeReadyAt = now + chargeMs;
    player.chargeReadyNotified = false;
    player.comboStep = 0;
    player.comboExpiresAt = 0;

    this.flushBroadcasts(now, true);
    return true;
  }

  releaseCharge(
    connectionId: string,
    aimX: number,
    aimY: number,
    now: number = Date.now(),
    castNonce?: string
  ): boolean {
    const player = this.players.get(connectionId);
    if (!player || player.fainted || player.shieldActive) return false;
    if (player.chargingSince === null || player.chargeReadyAt === null) return false;
    if (now < player.chargeReadyAt) return false;

    const pos = this.getHumanPositions().find((h) => h.connectionId === connectionId);
    if (!pos) return false;

    player.chargingSince = null;
    player.chargeReadyAt = null;
    player.chargeReadyNotified = false;
    player.comboStep = 0;
    player.comboExpiresAt = 0;

    const stance = getLoadoutStance(player.loadout);
    const archetype = getWeaponArchetype(stance);
    const stats = computeCombatStats(player.loadout);
    const hasteFactor = this.getPlayerHasteFactor(player, stats, now);
    const aimAngleRad = this.resolveAimAngle(pos, aimX, aimY);
    player.aimAngleRad = aimAngleRad;

    const cos = Math.cos(aimAngleRad);
    const sin = Math.sin(aimAngleRad);

    if (archetype === 'sword') {
      // Brandish Solar Vortex: heavy 360° slash + forward shockwave point
      const sw = COMBAT_TUNING.sword;
      const lungeX = pos.x + cos * sw.chargeLunge * 0.65;
      const lungeY = pos.y + sin * sw.chargeLunge * 0.65;
      const waveX = lungeX + cos * sw.chargeWaveOffset;
      const waveY = lungeY + sin * sw.chargeWaveOffset;
      const waveRadius = sw.chargeWaveRadius;

      player.actionLockUntil = now + getChargeRecoveryMs('sword', hasteFactor);

      this.pushVfx(
        {
          kind: 'cast',
          x: lungeX,
          y: lungeY,
          visual: 'sword-charge',
          aimAngleRad,
          radius: sw.chargeRadius,
          label: 'Solar Vortex',
          color: '#38bdf8',
          isCrit: true,
          casterId: connectionId,
          ...(castNonce ? { castNonce } : {}),
        },
        now
      );

      const dmg = scalePlayerDamage(sw.chargeDamage, stats.power);
      this.breakDecorInCircle(lungeX, lungeY, sw.chargeRadius);
      this.breakDecorInCircle(waveX, waveY, waveRadius);
      for (const enemy of this.enemies.values()) {
        if (!enemy.alive) continue;
        const inVortex =
          Math.hypot(enemy.x - lungeX, enemy.y - lungeY) <=
          sw.chargeRadius + enemy.def.radius;
        const inWave =
          Math.hypot(enemy.x - waveX, enemy.y - waveY) <= waveRadius + enemy.def.radius;
        if (!inVortex && !inWave) continue;

        this.applyEnemyHit(
          enemy,
          player.userId,
          connectionId,
          stance,
          dmg,
          lungeX,
          lungeY,
          aimAngleRad,
          sw.chargeKnockback,
          sw.chargeStagger,
          true,
          now
        );
      }

      this.flushBroadcasts(now, true);
      return true;
    }

    if (archetype === 'blaster') {
      // Pulsar Charge Orb: piercing orb that explodes on wall/expiry with heavy KB + 45% snare
      const spawnX = pos.x + cos * 20;
      const spawnY = pos.y + sin * 20;
      const dmg = scalePlayerDamage(BLASTER_CONFIG.chargeDamage, stats.power);

      this.spawnProjectile(player, stance, now, {
        x: spawnX,
        y: spawnY,
        vx: cos * BLASTER_CONFIG.chargeSpeed,
        vy: sin * BLASTER_CONFIG.chargeSpeed,
        radius: BLASTER_CONFIG.chargeRadius,
        color: '#bae6fd',
        charged: true,
        piercing: true,
        damage: dmg,
        knockback: BLASTER_CONFIG.chargeKnockback,
        blastRadius: BLASTER_CONFIG.chargeBlastRadius,
        snareAmount: COMBAT_TUNING.blaster.orbSnare,
        snareDurationMs: COMBAT_TUNING.blaster.orbSnareMs,
        stagger: COMBAT_TUNING.blaster.boltStagger,
        blastStagger: COMBAT_TUNING.blaster.orbStagger,
        chill: 0,
        expiresAt: now + BLASTER_CONFIG.chargeLifetimeMs,
      });

      player.actionLockUntil = now + getChargeRecoveryMs('blaster', hasteFactor);

      this.pushVfx(
        {
          kind: 'cast',
          x: spawnX,
          y: spawnY,
          visual: 'blaster-charge',
          aimAngleRad,
          radius: BLASTER_CONFIG.chargeBlastRadius,
          label: 'Pulsar Orb',
          color: '#bae6fd',
          isCrit: true,
          casterId: connectionId,
          ...(castNonce ? { castNonce } : {}),
        },
        now
      );

      this.flushBroadcasts(now, true);
      return true;
    }

    if (archetype === 'staff') {
      // Blizzard Orb: slow piercing orb, chills on contact and on burst
      const spawnX = pos.x + cos * 20;
      const spawnY = pos.y + sin * 20;
      this.spawnProjectile(player, stance, now, {
        x: spawnX,
        y: spawnY,
        vx: cos * STAFF_CONFIG.orbSpeed,
        vy: sin * STAFF_CONFIG.orbSpeed,
        radius: STAFF_CONFIG.orbRadius,
        color: '#a5f3fc',
        charged: true,
        piercing: true,
        damage: scalePlayerDamage(STAFF_CONFIG.orbDamage, stats.power),
        knockback: STAFF_CONFIG.orbKnockback,
        blastRadius: STAFF_CONFIG.orbBlastRadius,
        snareAmount: 0,
        snareDurationMs: 0,
        stagger: COMBAT_TUNING.staff.boltStagger,
        blastStagger: COMBAT_TUNING.staff.orbStagger,
        chill: COMBAT_TUNING.staff.orbChill,
        visual: 'blizzard-orb',
        expiresAt: now + STAFF_CONFIG.orbLifetimeMs,
      });
      player.actionLockUntil = now + getChargeRecoveryMs('staff', hasteFactor);
      this.pushVfx(
        {
          kind: 'cast',
          x: spawnX,
          y: spawnY,
          visual: 'staff-charge',
          aimAngleRad,
          radius: STAFF_CONFIG.orbBlastRadius,
          label: 'Blizzard Orb',
          color: '#a5f3fc',
          isCrit: true,
          casterId: connectionId,
          ...(castNonce ? { castNonce } : {}),
        },
        now
      );
      this.flushBroadcasts(now, true);
      return true;
    }

    if (archetype === 'glaive') {
      // Butt-End Shove: short arc, heavy outward push, brief stun (interrupts non-boss telegraphs)
      const t = COMBAT_TUNING.glaive;
      player.actionLockUntil = now + getChargeRecoveryMs('glaive', hasteFactor);
      this.pushVfx(
        {
          kind: 'cast',
          x: pos.x,
          y: pos.y,
          visual: 'glaive-shove',
          aimAngleRad,
          radius: t.chargeRadius,
          label: 'Butt-End Shove',
          color: COMBAT_STANCES[stance].accentColor,
          isCrit: true,
          casterId: connectionId,
          ...(castNonce ? { castNonce } : {}),
        },
        now
      );
      const dmg = scalePlayerDamage(t.chargeDamage, stats.power);
      this.breakDecorInArc(pos.x, pos.y, aimAngleRad, t.chargeRadius, t.chargeHalfAngleDeg);
      for (const enemy of this.enemies.values()) {
        if (!enemy.alive) continue;
        if (
          !isPointInArc(pos.x, pos.y, aimAngleRad, t.chargeRadius, t.chargeHalfAngleDeg, enemy.x, enemy.y, enemy.def.radius)
        ) {
          continue;
        }
        this.applyEnemyHit(
          enemy,
          player.userId,
          connectionId,
          stance,
          dmg,
          pos.x,
          pos.y,
          aimAngleRad,
          t.chargeKnockback,
          t.chargeStagger,
          true,
          now,
          true,
          'haft'
        );
        if (!enemy.alive) continue;
        enemy.stunUntil = Math.max(enemy.stunUntil, now + Math.round(getParryStunMs(enemy.def.kind) * t.shoveStunMult));
        if (enemy.def.kind !== 'boss') this.interruptEnemy(enemy, now);
      }
      this.flushBroadcasts(now, true);
      return true;
    }

    if (archetype === 'hammer') {
      // Underworld Fissure: line crack; full Heat erupts wider and leaves burning pits, else it snares
      const h = COMBAT_TUNING.hammer;
      player.actionLockUntil = now + getChargeRecoveryMs('hammer', hasteFactor);
      const heated = this.spendHeat(player, now);
      const width = h.chargeWidth * (heated ? h.heatedWidthMult : 1);
      this.pushVfx(
        {
          kind: 'cast',
          x: pos.x,
          y: pos.y,
          visual: heated ? 'hammer-charge-heated' : 'hammer-charge',
          aimAngleRad,
          radius: h.chargeRange,
          label: 'Underworld Fissure',
          color: COMBAT_STANCES[stance].accentColor,
          isCrit: true,
          casterId: connectionId,
          ...(castNonce ? { castNonce } : {}),
        },
        now
      );
      const line = { shape: 'line', range: 0, radius: h.chargeRange, width } as const;
      this.breakDecorInShape(line, pos.x, pos.y, aimAngleRad);
      const dmg = scalePlayerDamage(h.chargeDamage, stats.power);
      let landed = false;
      for (const enemy of this.enemies.values()) {
        if (!enemy.alive) continue;
        if (!isPointInAbilityShape(line, pos.x, pos.y, aimAngleRad, enemy.x, enemy.y, enemy.def.radius)) continue;
        landed = true;
        // Push outward from the nearest point on the crack
        const along = Math.max(0, (enemy.x - pos.x) * cos + (enemy.y - pos.y) * sin);
        this.applyEnemyHit(enemy, player.userId, connectionId, stance, dmg, pos.x + cos * along, pos.y + sin * along, aimAngleRad, h.chargeKnockback, h.chargeStagger, true, now);
        if (enemy.alive && !heated) {
          enemy.snareAmount = enemy.snareUntil > now ? Math.max(enemy.snareAmount, h.fissureSnare) : h.fissureSnare;
          enemy.snareUntil = Math.max(enemy.snareUntil, now + h.fissureSnareMs);
        }
      }
      if (heated) {
        const burn = scalePlayerDamage(WEAPON_ABILITIES['crater-of-doom']?.burnDamage ?? 0, stats.power);
        for (const f of [0.25, 0.55, 0.85]) {
          const c = resolveCollisions(pos.x + cos * h.chargeRange * f, pos.y + sin * h.chargeRange * f, 8, this.roomId);
          this.pushBurnZone(connectionId, c.x, c.y, h.burnPitRadius, h.burnPitMs, burn, now);
        }
      } else if (landed) {
        this.gainHeat(player, now);
      }
      this.flushBroadcasts(now, true);
      return true;
    }

    if (archetype === 'axe') {
      // Earthsplitter: forward line shockwave
      const t = COMBAT_TUNING.axe;
      player.actionLockUntil = now + getChargeRecoveryMs('axe', hasteFactor);
      player.steadfastUntil = player.actionLockUntil;
      this.pushVfx(
        {
          kind: 'cast',
          x: pos.x,
          y: pos.y,
          visual: 'axe-charge',
          aimAngleRad,
          radius: t.chargeRange,
          label: 'Earthsplitter',
          color: '#a855f7',
          isCrit: true,
          casterId: connectionId,
          ...(castNonce ? { castNonce } : {}),
        },
        now
      );
      const line = { shape: 'line', range: 0, radius: t.chargeRange, width: t.chargeWidth } as const;
      this.breakDecorInShape(line, pos.x, pos.y, aimAngleRad);
      const dmg = scalePlayerDamage(t.chargeDamage, stats.power);
      for (const enemy of this.enemies.values()) {
        if (!enemy.alive) continue;
        if (!isPointInAbilityShape(line, pos.x, pos.y, aimAngleRad, enemy.x, enemy.y, enemy.def.radius)) continue;
        this.applyEnemyHit(
          enemy,
          player.userId,
          connectionId,
          stance,
          dmg,
          pos.x,
          pos.y,
          aimAngleRad,
          t.chargeKnockback,
          t.chargeStagger,
          true,
          now
        );
      }
      this.flushBroadcasts(now, true);
      return true;
    }

    // Supernova Remedy Bomb
    let activeBombs = 0;
    let oldestNormalIdx = -1;
    for (let i = 0; i < this.bombs.length; i += 1) {
      const b = this.bombs[i]!;
      if (b.ownerId === connectionId && !b.attachedTo) {
        activeBombs += 1;
        if (!b.charged && oldestNormalIdx === -1) oldestNormalIdx = i;
      }
    }
    if (activeBombs >= BOMB_CONFIG.maxActive) {
      if (oldestNormalIdx !== -1) {
        this.bombs.splice(oldestNormalIdx, 1);
      } else {
        return false;
      }
    }

    const bombPos = resolveCollisions(
      pos.x + cos * BOMB_CONFIG.placeOffset,
      pos.y + sin * BOMB_CONFIG.placeOffset,
      14,
      this.roomId
    );
    const dmg = scalePlayerDamage(BOMB_CONFIG.chargeDamage, stats.power);
    const allyHeal = scalePlayerHeal(BOMB_CONFIG.chargeAllyHeal, stats.power);

    this.bombs.push({
      id: `bomb-${++this.bombSeq}`,
      ownerId: connectionId,
      ownerUserId: player.userId,
      ownerStance: stance,
      x: bombPos.x,
      y: bombPos.y,
      radius: BOMB_CONFIG.chargeRadius,
      charged: true,
      color: '#2dd4bf',
      damage: dmg,
      allyHeal,
      knockback: BOMB_CONFIG.chargeKnockback,
      pullRadius: BOMB_CONFIG.chargePullRadius,
      plantedAt: now,
      detonatesAt: now + BOMB_CONFIG.chargeFuseMs,
    });

    player.actionLockUntil = now + getChargeRecoveryMs('bomb', hasteFactor);

    this.pushVfx(
      {
        kind: 'cast',
        x: bombPos.x,
        y: bombPos.y,
        visual: 'bomb-charge-plant',
        aimAngleRad,
        radius: BOMB_CONFIG.chargeRadius,
        label: 'Supernova',
        color: '#38bdf8',
        isCrit: true,
        casterId: connectionId,
        ...(castNonce ? { castNonce } : {}),
      },
      now
    );

    this.flushBroadcasts(now, true);
    return true;
  }

  /** Q/E weapon ability (§6.6): same gates as attacks, own per-weapon slot cooldown, sets an action lock. */
  castWeaponAbility(
    connectionId: string,
    slot: AbilitySlot,
    aimX: number,
    aimY: number,
    now: number = Date.now(),
    castNonce?: string
  ): boolean {
    const player = this.players.get(connectionId);
    if (!player || player.fainted || player.shieldActive) return false;
    if (now < player.actionLockUntil) return false;
    const stance = getLoadoutStance(player.loadout);
    const abilityId = player.loadout.build.abilities[stance][slot];
    const ability = abilityId ? WEAPON_ABILITIES[abilityId] : undefined;
    const cooldowns = player.abilityCooldownEndsAt[stance];
    if (!ability || now < cooldowns[slot]) return false;

    const humans = this.getHumanPositions();
    const pos = humans.find((h) => h.connectionId === connectionId);
    if (!pos) return false;
    const aimAngleRad = this.resolveAimAngle(pos, aimX, aimY);
    const cos = Math.cos(aimAngleRad);
    const sin = Math.sin(aimAngleRad);

    // Targeted abilities need a target; a miss costs nothing
    let target: CombatEnemyRuntime | undefined;
    if (ability.id === 'hunters-mark' || ability.id === 'sticky-bomb') {
      target = pickAbilityTarget(ability, pos.x, pos.y, aimAngleRad, aimX, aimY, this.enemies.values(), (e) => e.def.radius);
      if (!target) return false;
    }

    const stats = computeCombatStats(player.loadout);
    const timings = getWeaponAbilityTimings(ability, this.getPlayerHasteFactor(player, stats, now));
    player.actionLockUntil = now + timings.lockMs;
    const cooldownMult = this.buffMult(player.userId, 'abilityCooldownMult');
    cooldowns[slot] = now + Math.max(COMBAT_TUNING.abilities.lockFloorMs, Math.round(timings.cooldownMs * cooldownMult));
    player.aimAngleRad = aimAngleRad;
    player.chargingSince = null;
    player.chargeReadyAt = null;
    player.chargeReadyNotified = false;
    player.comboStep = 0;
    player.comboExpiresAt = 0;

    const castVfx = (x: number, y: number, radius: number, targetId?: string) =>
      this.pushVfx(
        {
          kind: 'cast',
          x,
          y,
          visual: ability.visual,
          aimAngleRad,
          radius,
          label: ability.name,
          color: COMBAT_STANCES[stance].accentColor,
          casterId: connectionId,
          ...(targetId ? { targetId } : {}),
          ...(castNonce ? { castNonce } : {}),
        },
        now
      );
    const dash = (distance: number) => {
      const end = resolveCollisions(pos.x + cos * distance, pos.y + sin * distance, PLAYER_RADIUS, this.roomId);
      this.moveHuman(connectionId, end.x, end.y, vectorToDirection(cos, sin, pos.facing));
      return end;
    };

    switch (ability.id) {
      case 'lunge-strike': {
        dash(ability.dashDistance ?? 0);
        this.applyAbilityEffects(ability, connectionId, false, pos.x, pos.y, aimAngleRad, now, humans, castNonce);
        break;
      }
      case 'leap-slam': {
        // Instant server move (moveHuman reconciles the client); AoE at the landing point
        const max = ability.dashDistance ?? 0;
        const end = dash(Math.min(max, Math.hypot(aimX - pos.x, aimY - pos.y) || max));
        this.applyAbilityEffects(ability, connectionId, false, end.x, end.y, aimAngleRad, now, humans, castNonce);
        break;
      }
      case 'war-cry': {
        const until = now + (ability.durationMs ?? 0);
        player.warCryUntil = until;
        for (const enemy of this.enemies.values()) {
          if (!enemy.alive) continue;
          if (!isPointInAbilityShape(ability, pos.x, pos.y, aimAngleRad, enemy.x, enemy.y, enemy.def.radius)) continue;
          this.lockBossScaleIfNeeded(enemy);
          enemy.tauntedBy = connectionId;
          enemy.tauntUntil = until;
          enemy.aggroUntil = Math.max(enemy.aggroUntil, until);
        }
        castVfx(pos.x, pos.y, ability.radius);
        break;
      }
      case 'bloodthirst': {
        player.bloodthirstHits = ability.charges ?? 0;
        castVfx(pos.x, pos.y, ability.radius);
        break;
      }
      case 'pole-vault': {
        // Instant server move like Leap Slam (moveHuman reconciles the client); i-frames cover the vault
        const max = ability.dashDistance ?? 0;
        const end = dash(Math.min(max, Math.hypot(aimX - pos.x, aimY - pos.y) || max));
        player.dodgeIframeUntil = Math.max(player.dodgeIframeUntil, now + (ability.durationMs ?? 0));
        castVfx(end.x, end.y, ability.radius);
        break;
      }
      case 'fortunes-roll': {
        const mults = COMBAT_TUNING.glaive.fortuneMults;
        const face = Math.min(6, Math.floor(this.random() * 6) + 1);
        player.fortuneFace = face;
        player.fortuneMult = mults[face - 1] ?? 1;
        player.fortuneHits = ability.charges ?? 0;
        // value = rolled face 1-6
        this.pushVfx(
          {
            kind: 'cast',
            x: pos.x,
            y: pos.y,
            visual: ability.visual,
            aimAngleRad,
            radius: ability.radius,
            label: ability.name,
            value: face,
            color: COMBAT_STANCES[stance].accentColor,
            casterId: connectionId,
            ...(castNonce ? { castNonce } : {}),
          },
          now
        );
        break;
      }
      case 'battering-charge': {
        // Plow along the path; an enemy with a wall right behind it takes extra poise damage
        const start = { x: pos.x, y: pos.y };
        const end = dash(ability.dashDistance ?? 0);
        const path = { shape: 'line', range: 0, radius: Math.hypot(end.x - start.x, end.y - start.y) + 30, width: ability.width } as const;
        this.breakDecorInShape(path, start.x, start.y, aimAngleRad);
        const dmg = scalePlayerDamage(this.getEffectAmount(ability, 'damage'), stats.power);
        for (const enemy of this.enemies.values()) {
          if (!enemy.alive) continue;
          if (!isPointInAbilityShape(path, start.x, start.y, aimAngleRad, enemy.x, enemy.y, enemy.def.radius)) continue;
          const probe = resolveCollisions(enemy.x + cos * 48, enemy.y + sin * 48, enemy.def.radius, this.roomId);
          const pinned = Math.hypot(probe.x - enemy.x, probe.y - enemy.y) < 36;
          const stagger = ability.stagger * (pinned ? (ability.wallStaggerMult ?? 1) : 1);
          this.applyEnemyHit(enemy, player.userId, connectionId, stance, dmg, enemy.x - cos * 10, enemy.y - sin * 10, aimAngleRad, ability.knockback, stagger, pinned, now, false);
        }
        castVfx(end.x, end.y, ability.radius);
        break;
      }
      case 'stoke-the-furnace': {
        player.heat = COMBAT_TUNING.hammer.heatMax;
        player.heatUntil = now + COMBAT_TUNING.hammer.heatDecayMs;
        player.braceUntil = now + (ability.durationMs ?? 0);
        castVfx(pos.x, pos.y, ability.radius);
        break;
      }
      case 'crater-of-doom': {
        // Leap like Leap Slam, impact at the landing point, then a burning pit there
        const max = ability.dashDistance ?? 0;
        const end = dash(Math.min(max, Math.hypot(aimX - pos.x, aimY - pos.y) || max));
        this.applyAbilityEffects(ability, connectionId, false, end.x, end.y, aimAngleRad, now, humans, castNonce);
        this.pushBurnZone(
          connectionId,
          end.x,
          end.y,
          ability.radius,
          ability.durationMs ?? 0,
          scalePlayerDamage(ability.burnDamage ?? 0, stats.power),
          now
        );
        break;
      }
      case 'riposte-spin': {
        const riposte = now - player.lastPerfectGuardAt <= (ability.riposteWindowMs ?? 0);
        const mult = riposte ? (ability.riposteMult ?? 1) : 1;
        this.applyAbilityEffects(ability, connectionId, false, pos.x, pos.y, aimAngleRad, now, humans, castNonce, mult);
        break;
      }
      case 'roll-reload': {
        const end = dash(ability.dashDistance ?? 0);
        player.ammo = BLASTER_CONFIG.clipSize;
        player.reloadingUntil = 0;
        castVfx(end.x, end.y, ability.radius);
        break;
      }
      case 'hunters-mark': {
        this.lockBossScaleIfNeeded(target!);
        target!.markedUntil = now + (ability.durationMs ?? 0);
        target!.taggedUsers.set(player.userId, stance);
        castVfx(target!.x, target!.y, target!.def.radius, target!.id);
        break;
      }
      case 'sticky-bomb': {
        const blastRadius = ability.blastRadius ?? 0;
        this.bombs.push({
          id: `bomb-${++this.bombSeq}`,
          ownerId: connectionId,
          ownerUserId: player.userId,
          ownerStance: stance,
          x: target!.x,
          y: target!.y,
          radius: blastRadius,
          charged: false,
          color: '#e879f9',
          damage: scalePlayerDamage(this.getEffectAmount(ability, 'damage'), stats.power),
          allyHeal: 0,
          knockback: ability.knockback,
          pullRadius: 0,
          plantedAt: now,
          detonatesAt: now + (ability.fuseMs ?? 0),
          attachedTo: target!.id,
          stagger: ability.stagger,
        });
        castVfx(target!.x, target!.y, blastRadius, target!.id);
        break;
      }
      case 'healing-mist':
      case 'gravity-well':
      case 'glacial-path':
      case 'raven-call': {
        const reach = Math.min(ability.range, Math.hypot(aimX - pos.x, aimY - pos.y) || ability.range);
        const center = resolveCollisions(pos.x + cos * reach, pos.y + sin * reach, 8, this.roomId);
        this.zones.push({
          id: `zone-${++this.zoneSeq}`,
          ownerId: connectionId,
          abilityId: ability.id,
          x: center.x,
          y: center.y,
          radius: ability.radius,
          startedAt: now,
          endsAt: now + (ability.durationMs ?? 0),
          healPerTick: scalePlayerHeal(this.getEffectAmount(ability, 'heal'), stats.power),
          damagePerTick: scalePlayerDamage(this.getEffectAmount(ability, 'damage'), stats.power),
          nextTickAt: now,
        });
        castVfx(center.x, center.y, ability.radius);
        break;
      }
      default:
        // guard-breaker, scatter-shot, frost-nova, shatter: pure data through the shared pipeline
        this.applyAbilityEffects(ability, connectionId, false, pos.x, pos.y, aimAngleRad, now, humans, castNonce);
    }

    this.flushBroadcasts(now, true);
    return true;
  }

  private getEffectAmount(ability: WeaponAbilityDef, kind: 'damage' | 'heal'): number {
    return ability.effects.find((e) => e.kind === kind)?.amount ?? 0;
  }

  /** Pulls living enemies within radius toward a point; bosses and minibosses resist. */
  private pullEnemies(x: number, y: number, radius: number, speed: number, dtSec: number): boolean {
    let moved = false;
    for (const enemy of this.enemies.values()) {
      if (!enemy.alive) continue;
      const dx = x - enemy.x;
      const dy = y - enemy.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 14 || dist > radius) continue;
      const pullScale = enemy.def.kind === 'boss' ? 0.2 : enemy.def.kind === 'miniboss' ? 0.5 : 1.0;
      const pullStep = Math.min(dist - 12, speed * pullScale * dtSec);
      const resolved = resolveCollisions(
        enemy.x + (dx / dist) * pullStep,
        enemy.y + (dy / dist) * pullStep,
        enemy.def.radius,
        this.roomId
      );
      if (Math.abs(resolved.x - enemy.x) > 0.05 || Math.abs(resolved.y - enemy.y) > 0.05) {
        enemy.x = resolved.x;
        enemy.y = resolved.y;
        moved = true;
      }
    }
    return moved;
  }

  cancelCharge(connectionId: string, now: number = Date.now()): void {
    const player = this.players.get(connectionId);
    if (!player || player.chargingSince === null) return;
    player.chargingSince = null;
    player.chargeReadyAt = null;
    player.chargeReadyNotified = false;
    this.flushBroadcasts(now, true);
  }

  setShield(
    connectionId: string,
    active: boolean,
    aimX?: number,
    aimY?: number,
    now: number = Date.now()
  ): boolean {
    const player = this.players.get(connectionId);
    if (!player) return false;

    if (!active) {
      if (!player.shieldActive) return true;
      player.shieldActive = false;
      player.shieldLoweredAt = now;
      player.actionLockUntil = Math.max(player.actionLockUntil, now + COMBAT_TUNING.shield.lowerLagMs);
      this.flushBroadcasts(now, true);
      return true;
    }

    if (player.fainted || now < player.shieldBrokenUntil || player.shieldHp <= 0) {
      return false;
    }

    const pos = this.getHumanPositions().find((h) => h.connectionId === connectionId);
    if (pos && aimX !== undefined && aimY !== undefined) {
      player.aimAngleRad = this.resolveAimAngle(pos, aimX, aimY);
    }

    if (player.shieldActive) {
      return true;
    }

    // Spiral Knights Shield-Cancel: cuts recovery/charge/combo, down to a floor; a raised swing is dropped
    player.pendingStrike = null;
    player.actionLockUntil = Math.min(player.actionLockUntil, now + COMBAT_TUNING.cancel.lockFloorMs);
    player.chargingSince = null;
    player.chargeReadyAt = null;
    player.chargeReadyNotified = false;
    player.comboStep = 0;
    player.comboExpiresAt = 0;

    player.shieldActive = true;
    player.shieldRaisedAt = now;
    if (now - player.shieldLoweredAt >= COMBAT_TUNING.shield.perfectGuardRearmMs) {
      player.parryUntil = Math.max(player.parryUntil, now + SHIELD_CONFIG.perfectGuardWindowMs);
    }

    // Shield Bump: knockback + light chip damage (never breaks enemy poise). Costs shield HP.
    if (pos && now - player.lastBumpAt >= SHIELD_CONFIG.bumpCooldownMs) {
      const bumped: CombatEnemyRuntime[] = [];
      for (const enemy of this.enemies.values()) {
        if (!enemy.alive) continue;
        const dist = Math.hypot(enemy.x - pos.x, enemy.y - pos.y);
        if (dist <= SHIELD_CONFIG.bumpRadius + enemy.def.radius) {
          bumped.push(enemy);
        }
      }
      if (bumped.length > 0) {
        player.lastBumpAt = now;
        this.pushVfx(
          {
            kind: 'shield_bump',
            x: pos.x,
            y: pos.y,
            radius: SHIELD_CONFIG.bumpRadius,
            label: 'BUMP!',
            color: '#38bdf8',
            casterId: connectionId,
          },
          now
        );
        const stance = getLoadoutStance(player.loadout);
        for (const enemy of bumped) {
          this.applyEnemyHit(
            enemy,
            player.userId,
            connectionId,
            stance,
            COMBAT_TUNING.shield.bumpDamage,
            pos.x,
            pos.y,
            player.aimAngleRad,
            SHIELD_CONFIG.bumpKnockback,
            COMBAT_TUNING.shield.bumpStagger,
            false,
            now,
            false,
            undefined,
            false
          );
        }
        player.shieldHp = Math.max(
          0,
          player.shieldHp - player.shieldMaxHp * COMBAT_TUNING.shield.bumpShieldCostPct
        );
        player.lastShieldDamageAt = now;
        if (player.shieldHp <= 0) this.breakShield(player, pos, now);
      }
    }

    this.flushBroadcasts(now, true);
    return true;
  }

  dodgeRoll(
    connId: string,
    dirX: number,
    dirY: number,
    now: number = Date.now()
  ): boolean {
    const player = this.players.get(connId);
    if (!player || player.fainted) return false;
    if (player.dodgeReadyAt > now) return false;

    const pos = this.getHumanPositions().find((h) => h.connectionId === connId);
    if (!pos) return false;

    let nx = dirX;
    let ny = dirY;
    const mag = Math.hypot(nx, ny);
    if (mag < 0.001) {
      const vec = directionToVector(pos.facing);
      nx = vec.x;
      ny = vec.y;
    } else {
      nx /= mag;
      ny /= mag;
    }

    player.shieldActive = false;
    player.pendingStrike = null;
    player.chargingSince = null;
    player.chargeReadyAt = null;
    player.chargeReadyNotified = false;
    player.actionLockUntil = 0;
    player.dodgeIframeUntil = now + COMBAT_TUNING.dodge.iframeMs;
    player.dodgeReadyAt = now + COMBAT_TUNING.dodge.cooldownMs;
    player.dashAttackUntil =
      now +
      (getWeaponArchetype(getLoadoutStance(player.loadout)) === 'hammer'
        ? getHammerDashAttackWindowMs()
        : getGlaiveDashAttackWindowMs());
    player.aimAngleRad = Math.atan2(ny, nx);

    const resolved = resolveCollisions(
      pos.x + nx * COMBAT_TUNING.dodge.distance,
      pos.y + ny * COMBAT_TUNING.dodge.distance,
      PLAYER_RADIUS,
      this.roomId
    );
    const nextFacing = vectorToDirection(nx, ny, pos.facing);
    this.moveHuman(connId, resolved.x, resolved.y, nextFacing);

    this.pushVfx(
      {
        kind: 'dodge',
        x: resolved.x,
        y: resolved.y,
        aimAngleRad: player.aimAngleRad,
        label: 'DODGE',
        color: '#38bdf8',
        casterId: connId,
      },
      now
    );
    this.flushBroadcasts(now, true);
    return true;
  }

  cheerRevive(connId: string, targetId: string, now: number = Date.now()): boolean {
    const caster = this.players.get(connId);
    const target = this.players.get(targetId);
    // Runs revive through the channel and the shared lives pool (#129)
    if (this.run || !caster || caster.fainted || !target || !target.fainted) return false;

    const humans = this.getHumanPositions();
    const casterPos = humans.find((h) => h.connectionId === connId);
    const targetPos = humans.find((h) => h.connectionId === targetId);
    if (!casterPos || !targetPos) return false;

    const dist = Math.hypot(targetPos.x - casterPos.x, targetPos.y - casterPos.y);
    if (dist > CHEER_REVIVE_RANGE) return false;

    target.fainted = false;
    target.faintRecoverAt = 0;

    this.grantReviveInvuln(target, now);
    target.hp = Math.max(1, Math.round(target.maxHp * COMBAT_TUNING.global.reviveHp));
    target.shieldHp = Math.max(
      target.shieldHp,
      Math.round(target.shieldMaxHp * COMBAT_TUNING.global.reviveShield)
    );
    target.shieldBrokenUntil = 0;

    this.pushVfx(
      {
        kind: 'revive',
        x: targetPos.x,
        y: targetPos.y,
        value: target.hp,
        label: 'REVIVED!',
        color: '#34d399',
        targetId,
      },
      now
    );
    this.flushBroadcasts(now, true);
    return true;
  }

  switchStance(connId: string, stance: StanceId, now: number = Date.now()): boolean {
    const player = this.players.get(connId);
    if (!player) return false;
    if (!player.loadout.build.weapons.includes(stance)) return false;
    if (now - player.lastSwapAt < COMBAT_TUNING.cancel.swapCooldownMs) return false;
    const weapon = getDefaultWeaponForStance(stance);
    if (player.loadout.weaponId === weapon.id) return true;
    this.applyLoadoutUpdate(player, { ...player.loadout, weaponId: weapon.id });
    this.applySwapCancel(player, now);

    this.onLoadoutChanged?.(player.userId, { ...player.loadout });
    this.flushBroadcasts(now, true);
    return true;
  }

  // Swap-Cancel: cancels charge and combo, cuts recovery to a floor. Reload keeps running while holstered.
  private applySwapCancel(player: CombatPlayerRuntime, now: number): void {
    player.lastSwapAt = now;
    player.steadfastUntil = 0;
    player.pendingStrike = null;
    player.chargingSince = null;
    player.chargeReadyAt = null;
    player.chargeReadyNotified = false;
    player.actionLockUntil = Math.min(player.actionLockUntil, now + COMBAT_TUNING.cancel.lockFloorMs);
    player.comboStep = 0;
    player.comboExpiresAt = 0;
  }

  equipGear(
    connId: string,
    slot: GearSlot,
    gearId: string,
    now: number = Date.now()
  ): boolean {
    const player = this.players.get(connId);
    if (!player) return false;
    const gear = getCombatGearDef(gearId);
    if (!gear || gear.slot !== slot) return false;
    if (gear.bindOnPickup && !player.unlockedGearIds.has(gear.id)) return false;
    if (gear.stance && !player.loadout.build.weapons.includes(gear.stance)) return false;
    if (slot === 'weapon' && now - player.lastSwapAt < COMBAT_TUNING.cancel.swapCooldownMs) return false;

    const nextLoadout: CombatLoadout = { ...player.loadout };
    if (slot === 'weapon') nextLoadout.weaponId = gear.id;
    else if (slot === 'charm') nextLoadout.charmId = gear.id;
    else nextLoadout.cloakId = gear.id;

    this.applyLoadoutUpdate(player, nextLoadout);
    if (slot === 'weapon') this.applySwapCancel(player, now);
    this.onLoadoutChanged?.(player.userId, { ...player.loadout });
    this.flushBroadcasts(now, true);
    return true;
  }

  /** Armory build change inside a combat room. Cooldowns carry over; a weapon change counts as a swap. */
  setBuild(connId: string, loadout: CombatLoadout, now: number = Date.now()): boolean {
    const player = this.players.get(connId);
    if (!player || player.fainted) return false;
    const weaponChanged = loadout.weaponId !== player.loadout.weaponId;
    this.applyLoadoutUpdate(player, loadout);
    if (weaponChanged) this.applySwapCancel(player, now);
    this.flushBroadcasts(now, true);
    return true;
  }

  restAtCampfire(connId: string, now: number = Date.now()): boolean {
    const player = this.players.get(connId);
    if (!player) return false;
    if (!isCampfireLit(this.roomId)) return false;
    if (player.lastCampfireAt > 0 && now - player.lastCampfireAt < CAMPFIRE_COOLDOWN_MS) {
      return false;
    }

    const campfire = getRoomDefinition(this.roomId).props.find(
      (p) => p.kind === 'dungeon_campfire'
    );
    const pos = this.getHumanPositions().find((h) => h.connectionId === connId);
    if (!campfire || !pos || Math.hypot(pos.x - campfire.x, pos.y - campfire.y) > CAMPFIRE_PROXIMITY_RADIUS) {
      return false;
    }

    player.lastCampfireAt = now;
    this.healParty(1.0, true, 'CAMPFIRE', '#f59e0b', now);
    this.flushBroadcasts(now, true);
    return true;
  }

  private healParty(
    hpFraction: number,
    reviveFainted: boolean,
    label: string,
    color: string,
    now: number
  ): void {
    const posByConn = new Map<string, HumanCombatPosition>(
      this.getHumanPositions().map((h) => [h.connectionId, h])
    );
    for (const p of this.players.values()) {
      const pos = posByConn.get(p.connectionId);
      if (hpFraction >= 1) {
        p.shieldHp = p.shieldMaxHp;
        p.shieldBrokenUntil = 0;
      }
      if (p.fainted) {
        if (!reviveFainted || this.run) continue;
        p.fainted = false;
        p.faintRecoverAt = 0;
        this.grantReviveInvuln(p, now);
        p.hp = Math.max(1, Math.min(p.maxHp, Math.round(p.maxHp * hpFraction)));
        p.snareUntil = 0;
        if (pos) {
          this.pushVfx(
            {
              kind: 'revive',
              x: pos.x,
              y: pos.y,
              value: p.hp,
              label,
              color,
              targetId: p.connectionId,
            },
            now
          );
        }
      } else {
        const targetHp =
          hpFraction >= 1
            ? p.maxHp
            : Math.min(p.maxHp, p.hp + Math.max(1, Math.round(p.maxHp * hpFraction)));
        const gained = Math.max(0, targetHp - p.hp);
        p.hp = targetHp;
        p.snareUntil = 0;
        if (pos) {
          this.pushVfx(
            {
              kind: 'heal',
              x: pos.x,
              y: pos.y,
              value: gained > 0 ? gained : p.maxHp,
              label,
              color,
              targetId: p.connectionId,
            },
            now
          );
        }
      }
    }
  }

  tick(dtMs: number, now: number = Date.now()): void {
    const dtSec = Math.max(0, Math.min(1.0, dtMs / 1000));
    let stateChanged = false;
    this.run?.tick(now);

    // 0. Melee strikes whose windup ended; the swing lands where the player stands now
    for (const player of this.players.values()) {
      const strike = player.pendingStrike;
      if (!strike || now < strike.at) continue;
      player.pendingStrike = null;
      const pos = this.getHumanPositions().find((h) => h.connectionId === player.connectionId);
      if (player.fainted || !pos) continue;
      strike.run(now, pos);
      stateChanged = true;
    }

    // 1. Player upkeep: run survival (revive channels, bleedout, wipe), buffs, shield regen, reloads, charge ready
    if (this.run && this.players.size > 0 && this.tickRunSurvival(now)) stateChanged = true;
    else if (!this.run && this.tickReviveChannels(now)) stateChanged = true;

    const humans = this.getHumanPositions();
    const posByConn = new Map<string, HumanCombatPosition>(
      humans.map((h) => [h.connectionId, h])
    );
    const sightGateRoom = this.run !== null && isFogRoom(this.roomId);
    if (isFogRoom(this.roomId)) this.updateHumanVelocity(humans, now);

    for (const player of this.players.values()) {
      if (player.shield > 0 && player.shieldUntil <= now) {
        player.shield = 0;
        player.shieldUntil = 0;
        stateChanged = true;
      }
      if (player.comboStep > 0 && player.comboExpiresAt <= now) {
        player.comboStep = 0;
        player.comboExpiresAt = 0;
        stateChanged = true;
      }
      if (player.reloadingUntil > 0 && now >= player.reloadingUntil) {
        player.reloadingUntil = 0;
        player.ammo = BLASTER_CONFIG.clipSize;
        stateChanged = true;
      }
      if (
        player.chargingSince !== null &&
        player.chargeReadyAt !== null &&
        !player.chargeReadyNotified &&
        now >= player.chargeReadyAt
      ) {
        player.chargeReadyNotified = true;
        const pos = posByConn.get(player.connectionId);
        if (pos) {
          this.pushVfx(
            {
              kind: 'charge_ready',
              x: pos.x,
              y: pos.y,
              color: COMBAT_STANCES[getLoadoutStance(player.loadout)].accentColor,
              casterId: player.connectionId,
            },
            now
          );
        }
        stateChanged = true;
      }
      if (player.shieldBrokenUntil > 0 && now >= player.shieldBrokenUntil) {
        player.shieldBrokenUntil = 0;
        if (player.shieldHp <= 0) {
          player.shieldHp = Math.round(player.shieldMaxHp * COMBAT_TUNING.shield.breakRefill);
        }
        stateChanged = true;
      }
      if (
        !player.fainted &&
        !player.shieldActive &&
        now >= player.shieldBrokenUntil &&
        now - player.lastShieldDamageAt >= SHIELD_CONFIG.regenDelayMs &&
        player.shieldHp < player.shieldMaxHp
      ) {
        const nextShieldHp = Math.min(
          player.shieldMaxHp,
          player.shieldHp + SHIELD_CONFIG.regenPerSec * dtSec
        );
        if (nextShieldHp !== player.shieldHp) {
          player.shieldHp = nextShieldHp;
          stateChanged = true;
        }
      }
      if (!this.run && player.fainted && now >= player.faintRecoverAt) {
        player.fainted = false;
        player.faintRecoverAt = 0;
        this.grantReviveInvuln(player, now);
        player.hp = player.maxHp;
        player.shield = 0;
        player.shieldUntil = 0;
        player.shieldHp = player.shieldMaxHp;
        player.shieldActive = false;
        player.shieldBrokenUntil = 0;
        player.chargingSince = null;
        player.chargeReadyAt = null;
        player.chargeReadyNotified = false;
        player.ammo = BLASTER_CONFIG.clipSize;
        player.reloadingUntil = 0;
        const spawn = getRoomDefinition(this.roomId).defaultSpawn;
        const resolved = resolveCollisions(spawn.x, spawn.y, PLAYER_RADIUS, this.roomId);
        this.moveHuman(player.connectionId, resolved.x, resolved.y, 'down');
        this.pushVfx(
          {
            kind: 'revive',
            x: resolved.x,
            y: resolved.y,
            value: player.maxHp,
            label: 'RECOVERED',
            color: '#34d399',
            targetId: player.connectionId,
          },
          now
        );
        stateChanged = true;
      }
    }

    // 1c. Integrate physical projectiles (Blaster bolts & Pulsar charge orbs)
    if (this.projectiles.length > 0) {
      const nextProjectiles: InternalProjectile[] = [];
      for (const proj of this.projectiles) {
        const nextX = proj.x + proj.vx * dtSec;
        const nextY = proj.y + proj.vy * dtSec;
        let consumed = false;
        if (!proj.ownerIsEnemy && this.breakDecorInCircle(nextX, nextY, proj.radius)) {
          stateChanged = true;
          if (!proj.piercing) consumed = true;
        }
        const resolved = resolveCollisions(
          nextX,
          nextY,
          Math.max(4, proj.radius * 0.6),
          this.roomId
        );
        const wallHit = Math.hypot(resolved.x - nextX, resolved.y - nextY) > 2;
        proj.x = resolved.x;
        proj.y = resolved.y;
        stateChanged = true;

        const aimAngle = Math.atan2(proj.vy, proj.vx);

        if (!proj.ownerIsEnemy && !consumed) {
          for (const enemy of this.enemies.values()) {
            if (!enemy.alive || proj.hitIds.has(enemy.id)) continue;
            const dist = Math.hypot(enemy.x - proj.x, enemy.y - proj.y);
            if (dist <= proj.radius + enemy.def.radius) {
              proj.hitIds.add(enemy.id);
              if (proj.piercing) {
                const pierceDmg = Math.max(1, Math.round(proj.damage * 0.45));
                this.applyEnemyHit(
                  enemy,
                  proj.ownerUserId,
                  proj.ownerId,
                  proj.ownerStance,
                  pierceDmg,
                  proj.x,
                  proj.y,
                  aimAngle,
                  24,
                  proj.stagger,
                  false,
                  now
                );
                this.addChill(enemy, proj.chill, now);
                if (enemy.alive && proj.snareAmount > 0) {
                  enemy.snareUntil = Math.max(enemy.snareUntil, now + proj.snareDurationMs);
                  enemy.snareAmount = Math.max(enemy.snareAmount, proj.snareAmount);
                }
              } else {
                this.applyEnemyHit(
                  enemy,
                  proj.ownerUserId,
                  proj.ownerId,
                  proj.ownerStance,
                  proj.damage,
                  proj.x,
                  proj.y,
                  aimAngle,
                  proj.knockback,
                  proj.stagger,
                  false,
                  now
                );
                this.addChill(enemy, proj.chill, now);
                consumed = true;
                break;
              }
            }
          }
        } else {
          // Enemy projectile hits players through shield/dodge/parry pipeline
          for (const h of humans) {
            if (proj.hitIds.has(h.connectionId)) continue;
            const target = this.players.get(h.connectionId);
            if (!target || target.fainted) continue;
            if (Math.hypot(h.x - proj.x, h.y - proj.y) <= proj.radius + PLAYER_RADIUS) {
              proj.hitIds.add(h.connectionId);
              const casterEnemy = this.enemies.get(proj.ownerId);
              this.applyDamageToPlayer(target, h, proj.damage, casterEnemy, now);
              if (!proj.piercing) {
                consumed = true;
                break;
              }
            }
          }
        }

        const expired = wallHit || now >= proj.expiresAt;
        if (expired && proj.charged && proj.blastRadius > 0 && !proj.ownerIsEnemy) {
          this.detonateChargedOrb(proj, aimAngle, now);
          consumed = true;
        }

        if (!consumed && !expired) {
          nextProjectiles.push(proj);
        }
      }
      this.projectiles = nextProjectiles;
    }

    // 1d. Step physical bombs (Supernova pull + detonation)
    if (this.bombs.length > 0) {
      const nextBombs: InternalBomb[] = [];
      for (const bomb of this.bombs) {
        const host = bomb.attachedTo ? this.enemies.get(bomb.attachedTo) : undefined;
        if (host?.alive) {
          bomb.x = host.x;
          bomb.y = host.y;
        }
        if (
          bomb.charged &&
          bomb.pullRadius > 0 &&
          now < bomb.detonatesAt &&
          bomb.detonatesAt - now <= 450
        ) {
          if (this.pullEnemies(bomb.x, bomb.y, bomb.pullRadius, 135, dtSec)) stateChanged = true;
        }

        if (now >= bomb.detonatesAt) {
          this.detonateBomb(bomb, humans, now);
          stateChanged = true;
        } else {
          nextBombs.push(bomb);
        }
      }
      this.bombs = nextBombs;
    }

    // 1e. Weapon ability zones: Gravity Well pulls, Healing Mist heals allies (never the owner)
    if (this.zones.length > 0) {
      const mist = WEAPON_ABILITIES['healing-mist'];
      const well = WEAPON_ABILITIES['gravity-well'];
      for (const zone of this.zones) {
        if (zone.abilityId === 'gravity-well') {
          this.pullEnemies(zone.x, zone.y, zone.radius, well?.pullSpeed ?? 0, dtSec);
          continue;
        }
        if (zone.abilityId === 'glacial-path') {
          // Short rolling snare: ends soon after the enemy leaves the zone
          const slow = WEAPON_ABILITIES['glacial-path']?.slowAmount ?? 0;
          for (const enemy of this.enemies.values()) {
            if (!enemy.alive) continue;
            if (Math.hypot(enemy.x - zone.x, enemy.y - zone.y) > zone.radius + enemy.def.radius) continue;
            enemy.snareAmount = enemy.snareUntil > now ? Math.max(enemy.snareAmount, slow) : slow;
            enemy.snareUntil = Math.max(enemy.snareUntil, now + 200);
          }
          continue;
        }
        if (zone.abilityId === 'crater-of-doom') {
          // Burning pit (Crater of Doom, heated Fissure): burn ticks + rolling snare like Glacial Path
          const crater = WEAPON_ABILITIES['crater-of-doom'];
          const owner = this.players.get(zone.ownerId);
          const slow = crater?.slowAmount ?? 0;
          for (const enemy of this.enemies.values()) {
            if (!enemy.alive) continue;
            if (Math.hypot(enemy.x - zone.x, enemy.y - zone.y) > zone.radius + enemy.def.radius) continue;
            enemy.snareAmount = enemy.snareUntil > now ? Math.max(enemy.snareAmount, slow) : slow;
            enemy.snareUntil = Math.max(enemy.snareUntil, now + 200);
          }
          for (; zone.nextTickAt < zone.endsAt && now >= zone.nextTickAt; zone.nextTickAt += Math.max(50, crater?.tickMs ?? 500)) {
            if (!owner) continue;
            for (const enemy of this.enemies.values()) {
              if (!enemy.alive) continue;
              if (Math.hypot(enemy.x - zone.x, enemy.y - zone.y) > zone.radius + enemy.def.radius) continue;
              this.applyEnemyHit(enemy, owner.userId, owner.connectionId, 'cindermaw', zone.damagePerTick, zone.x, zone.y, 0, 0, 2, false, now, false);
            }
          }
          continue;
        }
        if (zone.abilityId === 'hazard-pool') {
          const hz = COMBAT_TUNING.dungeonRun.hazards;
          for (; zone.nextTickAt < zone.endsAt && now >= zone.nextTickAt; zone.nextTickAt += Math.max(50, hz.poolTickMs)) {
            for (const h of humans) {
              const target = this.players.get(h.connectionId);
              if (!target || target.fainted) continue;
              if (Math.hypot(h.x - zone.x, h.y - zone.y) > zone.radius + PLAYER_RADIUS) continue;
              if (!this.applyDamageToPlayer(target, h, zone.damagePerTick, undefined, now)) {
                target.snareUntil = Math.max(target.snareUntil, now + hz.poolSnareMs);
              }
            }
          }
          continue;
        }
        if (zone.abilityId === 'raven-call') {
          const raven = WEAPON_ABILITIES['raven-call'];
          const owner = this.players.get(zone.ownerId);
          for (; zone.nextTickAt < zone.endsAt && now >= zone.nextTickAt; zone.nextTickAt += Math.max(50, raven?.tickMs ?? 500)) {
            if (!owner) continue;
            for (const enemy of this.enemies.values()) {
              if (!enemy.alive) continue;
              if (Math.hypot(enemy.x - zone.x, enemy.y - zone.y) > zone.radius + enemy.def.radius) continue;
              // weaponHit=false: ticks do not spend Fortune's Roll hits
              this.applyEnemyHit(
                enemy,
                owner.userId,
                owner.connectionId,
                'raven-glaive',
                zone.damagePerTick,
                zone.x,
                zone.y,
                0,
                raven?.knockback ?? 0,
                raven?.stagger ?? 0,
                false,
                now,
                false
              );
              if (enemy.alive) enemy.markedUntil = Math.max(enemy.markedUntil, now + (raven?.markMs ?? 0));
            }
          }
          continue;
        }
        for (; zone.nextTickAt < zone.endsAt && now >= zone.nextTickAt; zone.nextTickAt += Math.max(50, mist?.tickMs ?? 500)) {
          for (const h of humans) {
            if (h.connectionId === zone.ownerId) continue;
            const target = this.players.get(h.connectionId);
            if (!target || target.fainted) continue;
            if (Math.hypot(h.x - zone.x, h.y - zone.y) > zone.radius + PLAYER_RADIUS) continue;
            const before = target.hp;
            target.hp = Math.min(target.maxHp, target.hp + zone.healPerTick);
            this.pushVfx(
              {
                kind: 'heal',
                x: h.x,
                y: h.y,
                value: target.hp - before,
                color: '#34d399',
                targetId: target.connectionId,
              },
              now
            );
          }
        }
      }
      this.zones = this.zones.filter((z) => now < z.endsAt);
      stateChanged = true;
    }

    // 2. Resolve ready telegraphs via the unified ability pipeline
    if (this.telegraphs.length > 0) {
      const ready: ActiveTelegraphState[] = [];
      const pending: ActiveTelegraphState[] = [];
      for (const tg of this.telegraphs) {
        if (now >= tg.resolvesAt) ready.push(tg);
        else pending.push(tg);
      }
      this.telegraphs = pending;

      for (const tg of ready) {
        const ability = COMBAT_ABILITIES[tg.abilityId];
        if (!ability) continue;
        if (tg.casterIsEnemy && !tg.casterId.startsWith(ENV_CASTER_PREFIX)) {
          const casterEnemy = this.enemies.get(tg.casterId);
          if (!casterEnemy || !casterEnemy.alive) continue;
          if (tg.surgeOf) {
            this.resolveSurgeHit(casterEnemy, ability, tg, now, humans);
            stateChanged = true;
            continue;
          }
        }
        this.applyAbilityEffects(
          ability,
          tg.casterId,
          tg.casterIsEnemy,
          tg.originX,
          tg.originY,
          tg.aimAngleRad,
          now,
          humans,
          undefined,
          tg.damageMult ?? 1
        );
        stateChanged = true;
      }
    }

    // 3. Step each data-driven enemy
    this.repathBudget = COMBAT_TUNING.enemy.repathsPerTick;
    const brainWorld: BrainWorld = {
      now,
      humans,
      posByConn,
      players: this.players,
      sightGateRoom,
      canSee: (ax, ay, bx, by) => canSee(this.roomId, ax, ay, bx, by),
      tune: COMBAT_TUNING.enemy,
    };
    const difficultyMod = this.dungeonConfig
      ? DIFFICULTY_MODIFIERS[this.dungeonConfig.difficulty]
      : null;

    for (const enemy of this.enemies.values()) {
      if (!enemy.alive) {
        if (enemy.def.respawnMs > 0 && enemy.respawnAt > 0 && now >= enemy.respawnAt) {
          enemy.alive = true;
          enemy.x = enemy.homeX;
          enemy.y = enemy.homeY;
          enemy.vx = 0;
          enemy.vy = 0;
          const respawnCount = this.dungeonConfig
            ? this.getAliveDungeonPartyCount()
            : this.getEffectiveHumanCount();
          enemy.scaledCount = respawnCount;
          enemy.scaleLocked = Boolean(this.dungeonConfig && enemy.def.kind !== 'boss');
          enemy.maxHp = this.computeScaledEnemyMaxHp(enemy.def, respawnCount);
          enemy.hp = enemy.maxHp;
          enemy.phaseIndex = 0;
          enemy.patternIndex = 0;
          enemy.stunUntil = 0;
          enemy.poise = 0;
          enemy.staggerImmuneUntil = 0;
          enemy.snareUntil = 0;
          enemy.snareAmount = 0;
          this.clearFrostAndTaunt(enemy);
          enemy.lastHitAt = 0;
          enemy.knockbackAngle = 0;
          enemy.aggroUntil = 0;
          setAiState(enemy, 'idle', now);
          enemy.path = [];
          enemy.calmAt = -Infinity;
          enemy.pendingAlertAt = 0;
          enemy.chaseConn = null;
          enemy.chaseUntil = 0;
          enemy.nextCastAt = now + 800;
          enemy.respawnAt = 0;
          enemy.taggedUsers.clear();
          enemy.exposedUntil.clear();
          stateChanged = true;
        }
        continue;
      }

      // Integrate knockback physics even while stunned/flinching
      if (Math.abs(enemy.vx) > 2 || Math.abs(enemy.vy) > 2) {
        const prevX = enemy.x;
        const prevY = enemy.y;
        const resolved = resolveCollisions(
          enemy.x + enemy.vx * dtSec,
          enemy.y + enemy.vy * dtSec,
          enemy.def.radius,
          this.roomId
        );
        enemy.x = resolved.x;
        enemy.y = resolved.y;
        const decay = Math.exp(-KNOCKBACK_DECAY_RATE * dtSec);
        enemy.vx *= decay;
        enemy.vy *= decay;
        if (Math.hypot(enemy.vx, enemy.vy) < 4) {
          enemy.vx = 0;
          enemy.vy = 0;
        }
        if (Math.abs(enemy.x - prevX) > 0.05 || Math.abs(enemy.y - prevY) > 0.05) {
          stateChanged = true;
        }
      }

      if (enemy.surge) {
        if (this.stepSurge(enemy, now)) stateChanged = true;
        continue;
      }
      // Check ends when its telegraph resolves or is cleared (freeze, death of the cast)
      if (enemy.castCheck && !this.telegraphs.some((t) => t.id === enemy.castCheck!.tgId)) {
        enemy.castCheck = null;
        stateChanged = true;
      }

      if (enemy.stunUntil > now) {
        continue;
      }

      // Phase transition driven strictly by EnemyDef.phases thresholds
      if (this.syncEnemyPhase(enemy, now)) {
        stateChanged = true;
      }

      const activePhase = enemy.def.phases[enemy.phaseIndex] ?? enemy.def.phases[0];
      if (!activePhase) continue;
      if (this.run && activePhase.hazardAbilityId && now >= enemy.nextHazardAt && humans.length > 0) {
        enemy.nextHazardAt = now + Math.max(500, COMBAT_TUNING.dungeonRun.roomEvents.bossHazardIntervalMs);
        const target = humans[Math.floor(Math.random() * humans.length)]!;
        this.spawnEnvTelegraph(activePhase.hazardAbilityId, target.x, target.y, 0, now);
      }
      if (enemy.affixes.length > 0 && this.run?.lifecycle === 'ACTIVE' && this.tickAffixes(enemy, now, humans)) stateChanged = true;
      if (enemy.addTimerAt > 0 && now >= enemy.addTimerAt) {
        const adds = this.isShielded(enemy) ? this.countAliveShieldAdds(enemy) : 0;
        enemy.addTimerAt = adds > 0 ? now + COMBAT_TUNING.dungeonRun.roomEvents.bossAddTimerMs : 0;
        if (adds > 0) {
          this.castRally(enemy, adds, now);
          stateChanged = true;
        }
      }
      const effectivePattern = this.getEffectiveEnemyPattern(enemy);

      brainWorld.now = now;
      const wasChasing = enemy.aiState === 'chase';
      const target = thinkEnemy(enemy, brainWorld);
      if (!wasChasing && enemy.aiState === 'chase') this.alertPack(enemy, now);
      // Ranged/disruptor (#334): cast only with sight, in every room with walls; keep a range band while chasing
      const spaced = target !== null && enemy.aiState === 'chase' && isSpacedArchetype(enemy.def.archetype);
      const sees = !spaced || canSee(this.roomId, enemy.x, enemy.y, target.x, target.y);
      const canCastAtTarget = (target?.canCast ?? false) && sees;

      const hasActiveTelegraph = this.telegraphs.some(
        (t) => t.casterIsEnemy && t.casterId === enemy.id
      );

      if (target) {
        // Attempt telegraph cast if off cooldown and within ability reach
        if (canCastAtTarget && !hasActiveTelegraph && now >= enemy.nextCastAt && effectivePattern.length > 0) {
          const abilityId = effectivePattern[enemy.patternIndex % effectivePattern.length]!;
          const ability = COMBAT_ABILITIES[abilityId];
          if (ability) {
            const castReach = ability.range + ability.radius + PLAYER_RADIUS + 8;
            if (target.dist <= castReach) {
              this.lockBossScaleIfNeeded(enemy);
              enemy.revealUntil = now + COMBAT_TUNING.dungeonRun.visibility.attackRevealMs;
              const aimAngleRad = Math.atan2(target.y - enemy.y, target.x - enemy.x);
              const speedScale = (difficultyMod?.telegraphSpeedScale ?? 1) * this.affixTellMult(enemy);
              if (ability.sequence) {
                this.castSequence(ability, enemy.id, enemy.x, enemy.y, aimAngleRad, now, speedScale);
              } else if (ability.telegraphMs > 0) {
                const tg = this.pushEnemyTelegraph(ability, enemy.id, enemy.x, enemy.y, aimAngleRad, now, this.enemyWindupMs(ability, speedScale));
                if (ability.breakable && this.run) {
                  const c = COMBAT_TUNING.dungeonRun.castCheck;
                  const n = Math.max(1, this.getAliveDungeonPartyCount());
                  enemy.castCheck = { tgId: tg.id, startedAt: now, endsAt: tg.resolvesAt, poise: 0, target: Math.round(c.poiseBase * (1 + c.poisePerExtra * (n - 1))) };
                }
              } else {
                this.applyAbilityEffects(
                  ability,
                  enemy.id,
                  true,
                  enemy.x,
                  enemy.y,
                  aimAngleRad,
                  now,
                  humans
                );
              }
              enemy.patternIndex = (enemy.patternIndex + 1) % effectivePattern.length;
              enemy.nextCastAt =
                now +
                Math.round(
                  ability.cooldownMs *
                    COMBAT_TUNING.global.enemyCooldownMult *
                    (enemy.affixes.includes('hasted') ? COMBAT_TUNING.dungeonRun.affixes.hastedCooldownMult : 1)
                );
              stateChanged = true;
            }
          }
        }

        // Gently pursue target when not mid-telegraph (spaced enemies: toward their range-band goal)
        let goalX = target.x;
        let goalY = target.y;
        let goalDist = target.dist;
        let desiredStopDist = enemy.def.radius + PLAYER_RADIUS + 14;
        if (spaced) {
          if (this.spacingGoal(enemy, target, sees, now)) {
            goalX = this.spacedGoalX;
            goalY = this.spacedGoalY;
            goalDist = Math.hypot(goalX - enemy.x, goalY - enemy.y);
            desiredStopDist = 2;
          } else goalDist = 0; // in the band with sight: hold
        }
        if (!hasActiveTelegraph && goalDist > desiredStopDist) {
          const phaseSpeedMult = activePhase.aggroSpeedMult ?? 1;
          const snareMult =
            enemy.snareUntil > now ? Math.max(0.15, 1 - enemy.snareAmount) : 1;
          const chillMult = 1 - (COMBAT_TUNING.enemy.chillMaxSlow * this.currentChill(enemy, now)) / 100;
          const maxStep = Math.min(
            goalDist - desiredStopDist,
            enemy.def.moveSpeed * enemy.speedMult * phaseSpeedMult * snareMult * chillMult * dtSec
          );
          if (maxStep > 0.1 && this.steerEnemy(enemy, goalX, goalY, maxStep, now)) {
            stateChanged = true;
          }
        }
      } else if (!hasActiveTelegraph && enemy.aiState !== 'alerted' && enemy.aiState !== 'chase') {
        // Gently return to home position (a chaser with no target is holding for an immune player, #258) and recover HP once idle at home
        const dxHome = enemy.homeX - enemy.x;
        const dyHome = enemy.homeY - enemy.y;
        const distHome = Math.hypot(dxHome, dyHome);
        if (distHome > HOME_EPSILON) {
          const step = Math.min(distHome, enemy.def.moveSpeed * 0.85 * dtSec);
          if (this.steerEnemy(enemy, enemy.homeX, enemy.homeY, step, now)) stateChanged = true;
        } else if (enemy.hp < enemy.maxHp && now - enemy.lastRegenAt >= 1000) {
          enemy.lastRegenAt = now;
          enemy.hp = Math.min(
            enemy.maxHp,
            enemy.hp + Math.max(1, Math.round(enemy.maxHp * 0.08))
          );
          if (enemy.hp >= enemy.maxHp) {
            enemy.taggedUsers.clear();
            enemy.exposedUntil.clear();
          }
          stateChanged = true;
        } else if (enemy.hp >= enemy.maxHp && enemy.taggedUsers.size === 0) {
          if (this.dungeonConfig) {
            if (!enemy.scaleLocked) {
              enemy.scaledCount = this.getAliveDungeonPartyCount();
            }
          } else {
            enemy.scaledCount = this.getEffectiveHumanCount();
          }
          const scaledMaxHp = this.computeScaledEnemyMaxHp(enemy.def, enemy.scaledCount);
          if (scaledMaxHp !== enemy.maxHp) {
            enemy.maxHp = scaledMaxHp;
            enemy.hp = scaledMaxHp;
            stateChanged = true;
          }
        }
      }
    }

    // 4. Gentle enemy-to-enemy separation so mobs fan out instead of stacking
    if (this.enemies.size > 1) {
      const living: CombatEnemyRuntime[] = [];
      for (const e of this.enemies.values()) {
        if (e.alive) living.push(e);
      }
      for (let i = 0; i < living.length; i += 1) {
        const a = living[i]!;
        for (let j = i + 1; j < living.length; j += 1) {
          const b = living[j]!;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minSep = a.def.radius + b.def.radius + 8;
          if (dist < minSep) {
            const nx = dist > 0.01 ? dx / dist : 1;
            const ny = dist > 0.01 ? dy / dist : 0;
            const push = (minSep - dist) * Math.min(1, 5 * dtSec) * 0.5;
            if (push > 0.05) {
              const resA = resolveCollisions(
                a.x - nx * push,
                a.y - ny * push,
                a.def.radius,
                this.roomId
              );
              const resB = resolveCollisions(
                b.x + nx * push,
                b.y + ny * push,
                b.def.radius,
                this.roomId
              );
              if (
                Math.abs(resA.x - a.x) > 0.05 ||
                Math.abs(resA.y - a.y) > 0.05 ||
                Math.abs(resB.x - b.x) > 0.05 ||
                Math.abs(resB.y - b.y) > 0.05
              ) {
                a.x = resA.x;
                a.y = resA.y;
                b.x = resB.x;
                b.y = resB.y;
                stateChanged = true;
              }
            }
          }
        }
      }
    }

    // 5. Heart & Crystal pickups magnet + collection
    if (this.pickups.length > 0) {
      const nextPickups: InternalPickup[] = [];
      for (const pickup of this.pickups) {
        if (now >= pickup.expiresAt) {
          stateChanged = true;
          continue;
        }
        if (now - pickup.spawnedAt < PICKUP_SPAWN_GRACE_MS) {
          nextPickups.push(pickup);
          continue;
        }

        let nearestHuman: HumanCombatPosition | null = null;
        let nearestPlayer: CombatPlayerRuntime | null = null;
        let bestDist = Infinity;

        for (const h of humans) {
          const p = this.players.get(h.connectionId);
          if (!p || p.fainted) continue;
          const d = Math.hypot(h.x - pickup.x, h.y - pickup.y);
          if (d < bestDist) {
            bestDist = d;
            nearestHuman = h;
            nearestPlayer = p;
          }
        }

        if (nearestHuman && nearestPlayer && bestDist <= PICKUP_COLLECT_RADIUS) {
          if (pickup.kind === 'heart') {
            const before = nearestPlayer.hp;
            nearestPlayer.hp = Math.min(nearestPlayer.maxHp, nearestPlayer.hp + pickup.value);
            const healed = nearestPlayer.hp - before;
            this.pushVfx(
              {
                kind: 'pickup',
                x: nearestHuman.x,
                y: nearestHuman.y,
                value: healed > 0 ? healed : pickup.value,
                label: `+${healed > 0 ? healed : pickup.value} ♥`,
                color: '#fb7185',
                targetId: nearestHuman.connectionId,
              },
              now
            );
          } else {
            this.onEnemyDefeatedReward(
              nearestPlayer.userId,
              pickup.value,
              'Sunbeam Crystal',
              0,
              getLoadoutStance(nearestPlayer.loadout)
            );
            this.pushVfx(
              {
                kind: 'pickup',
                x: nearestHuman.x,
                y: nearestHuman.y,
                value: pickup.value,
                label: `+${pickup.value} ☀`,
                color: '#facc15',
                targetId: nearestHuman.connectionId,
              },
              now
            );
          }
          stateChanged = true;
          continue;
        }

        if (nearestHuman && bestDist <= PICKUP_MAGNET_RADIUS && bestDist > 0.1) {
          const step = Math.min(bestDist, PICKUP_MAGNET_SPEED * dtSec);
          pickup.x += ((nearestHuman.x - pickup.x) / bestDist) * step;
          pickup.y += ((nearestHuman.y - pickup.y) / bestDist) * step;
          stateChanged = true;
        }

        nextPickups.push(pickup);
      }
      this.pickups = nextPickups;
    }

    this.flushBroadcasts(now, stateChanged);
  }

  /** Track per-connection velocity for 250ms look-ahead vision culling (#318). */
  private updateHumanVelocity(humans: readonly HumanCombatPosition[], now: number): void {
    for (let i = 0; i < humans.length; i++) {
      const h = humans[i]!;
      const prev = this.prevHumanPos.get(h.connectionId);
      if (!prev) {
        this.prevHumanPos.set(h.connectionId, { x: h.x, y: h.y, at: now, vx: 0, vy: 0 });
        continue;
      }
      const dtMs = now - prev.at;
      if (dtMs > 0) {
        const dtSec = dtMs / 1000;
        prev.vx = (h.x - prev.x) / dtSec;
        prev.vy = (h.y - prev.y) / dtSec;
        prev.x = h.x;
        prev.y = h.y;
        prev.at = now;
      }
    }
  }

  /** Server-side vision culling (#318): update `culledEnemyIds` and `lastSeenByPartyAt` for fog rooms. */
  private refreshVisionCulling(now: number): void {
    this.culledEnemyIds.clear();
    if (!isFogRoom(this.roomId)) return;

    const humans = this.getHumanPositions();
    this.updateHumanVelocity(humans, now);

    const viewers = this.cullingViewers;
    viewers.length = 0;
    const segs = getSightSegments(this.roomId);
    for (let i = 0; i < humans.length; i++) {
      const h = humans[i]!;
      const downed = this.players.get(h.connectionId)?.fainted ? 1 : 0;
      viewers.push(h.x, h.y, downed, 0);
      if (downed) continue;
      const prev = this.prevHumanPos.get(h.connectionId);
      if (!prev) continue;
      let lx = prev.vx * CULL_LOOKAHEAD_SEC;
      let ly = prev.vy * CULL_LOOKAHEAD_SEC;
      const dist = Math.hypot(lx, ly);
      if (dist > 1) {
        if (dist > CULL_LOOKAHEAD_MAX_PX) {
          const s = CULL_LOOKAHEAD_MAX_PX / dist;
          lx *= s;
          ly *= s;
        }
        const ax = h.x + lx;
        const ay = h.y + ly;
        if (hasSightLine(segs, h.x, h.y, ax, ay)) {
          viewers.push(ax, ay, 0, 0);
        }
      }
    }

    for (const enemy of this.enemies.values()) {
      const visible =
        !enemy.alive ||
        enemy.def.kind === 'boss' ||
        enemy.revealUntil > now ||
        isPointInPartyVision(this.roomId, enemy.x, enemy.y, viewers, CULL_VISION_PAD_PX);
      if (visible) {
        this.lastSeenByPartyAt.set(enemy.id, now);
      } else {
        const lastSeen = this.lastSeenByPartyAt.get(enemy.id) ?? -Infinity;
        if (now - lastSeen >= CULL_LINGER_MS) {
          this.culledEnemyIds.add(enemy.id);
        }
      }
    }
  }

  getSnapshot(now: number = Date.now()): CombatSnapshotState {
    this.refreshVisionCulling(now);
    const players: CombatPlayerState[] = [];
    for (const p of this.players.values()) {
      const displayShieldHp =
        p.shieldHp > 0 ? Math.min(p.shieldMaxHp, Math.max(1, Math.round(p.shieldHp))) : 0;
      const comboStep: 0 | 1 | 2 | 3 = p.comboExpiresAt > now ? p.comboStep : 0;
      players.push({
        connectionId: p.connectionId,
        hp: p.hp,
        maxHp: p.maxHp,
        shield: p.shieldUntil > now ? p.shield : 0,
        shieldHp: displayShieldHp,
        shieldMaxHp: p.shieldMaxHp,
        shieldActive: p.shieldActive,
        shieldBrokenUntil: p.shieldBrokenUntil,
        shieldRaisedAt: p.shieldRaisedAt,
        aimAngleRad: Math.round(p.aimAngleRad * 1000) / 1000,
        comboStep,
        comboExpiresAt: comboStep > 0 ? p.comboExpiresAt : 0,
        actionLockUntil: p.actionLockUntil,
        chargingSince: p.chargingSince,
        chargeReadyAt: p.chargeReadyAt,
        ammo: p.ammo,
        maxAmmo: BLASTER_CONFIG.clipSize,
        reloadingUntil: p.reloadingUntil,
        stance: getLoadoutStance(p.loadout),
        loadout: { weaponId: p.loadout.weaponId, charmId: p.loadout.charmId, cloakId: p.loadout.cloakId },
        fainted: p.fainted,
        faintRecoverAt: p.faintRecoverAt,
        reviveTargetId: p.reviveTargetId,
        reviveStartedAt: p.reviveStartedAt,
        runBuffs: this.run?.players.get(p.userId)?.buffs,
        parryUntil: p.parryUntil,
        hasteUntil: p.hasteUntil,
        snareUntil: p.snareUntil,
        ...(p.rootUntil > 0 ? { rootUntil: p.rootUntil } : {}),
        dodgeIframeUntil: p.dodgeIframeUntil,
        ...(p.invulnUntil > now ? { invulnUntil: p.invulnUntil } : {}),
        dodgeReadyAt: p.dodgeReadyAt,
        abilityCooldownEndsAt: [...p.abilityCooldownEndsAt[getLoadoutStance(p.loadout)]],
        steadfastUntil: Math.min(p.steadfastUntil, p.actionLockUntil),
        warCryUntil: p.warCryUntil,
        bloodthirstHits: p.bloodthirstHits,
        fortuneHits: p.fortuneHits,
        fortuneFace: p.fortuneFace,
        heat: this.currentHeat(p, now),
        strikeAt: p.strikeAt,
        lastCombatAt: p.lastCombatAt,
      });
    }

    const enemies: CombatEnemyState[] = [];
    for (const e of this.enemies.values()) {
      if (this.culledEnemyIds.has(e.id)) continue;
      enemies.push({
        id: e.id,
        enemyId: e.enemyId,
        name: e.def.name,
        emoji: e.def.emoji,
        kind: e.def.kind,
        x: Math.round(e.x * 10) / 10,
        y: Math.round(e.y * 10) / 10,
        hp: e.hp,
        maxHp: e.maxHp,
        radius: e.def.radius,
        color: e.def.color,
        phaseIndex: e.phaseIndex,
        stunUntil: e.stunUntil,
        poise: Math.round((this.currentPoise(e, now) / Math.max(1, getPoiseMax(e.def.kind))) * 100) / 100,
        staggerImmuneUntil: e.staggerImmuneUntil,
        snareUntil: e.snareUntil,
        markedUntil: e.markedUntil,
        ...(e.exposedUntil.size > 0 ? { exposed: this.liveExposed(e, now) } : {}),
        ...(e.surge ? { surge: { startedAt: e.surge.startedAt, endsAt: e.surge.endsAt } } : {}),
        ...(e.affixes.length > 0 ? { affixes: e.affixes } : {}),
        ...(e.castCheck
          ? { castCheck: { startedAt: e.castCheck.startedAt, endsAt: e.castCheck.endsAt, progress: Math.min(1, Math.round((e.castCheck.poise / e.castCheck.target) * 100) / 100) } }
          : {}),
        chill: Math.round(this.currentChill(e, now)) / 100,
        frozenUntil: e.frozenUntil,
        freezeImmuneUntil: e.freezeImmuneUntil,
        ...(e.revealUntil > now ? { revealUntil: e.revealUntil } : {}),
        aiState: e.aiState,
        stateAt: e.stateAt,
        tauntedBy: e.tauntUntil > now ? e.tauntedBy : null,
        tauntUntil: e.tauntUntil,
        lastHitAt: e.lastHitAt,
        knockbackAngle: Math.round(e.knockbackAngle * 1000) / 1000,
        alive: e.alive,
        respawnAt: e.respawnAt,
        taggedCount: e.taggedUsers.size,
        ...(this.isShielded(e) ? { shielded: true } : {}),
      });
    }

    const projectiles: CombatProjectileState[] = this.projectiles.map((p) => ({
      id: p.id,
      ownerId: p.ownerId,
      ownerIsEnemy: p.ownerIsEnemy,
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
      vx: Math.round(p.vx * 10) / 10,
      vy: Math.round(p.vy * 10) / 10,
      radius: p.radius,
      color: p.color,
      charged: p.charged,
      piercing: p.piercing,
      ...(p.visual ? { visual: p.visual } : {}),
      spawnedAt: p.spawnedAt,
      expiresAt: p.expiresAt,
    }));

    const bombs: CombatBombState[] = this.bombs.map((b) => ({
      id: b.id,
      ownerId: b.ownerId,
      x: Math.round(b.x * 10) / 10,
      y: Math.round(b.y * 10) / 10,
      radius: b.radius,
      charged: b.charged,
      color: b.color,
      plantedAt: b.plantedAt,
      detonatesAt: b.detonatesAt,
      ...(b.attachedTo ? { attachedTo: b.attachedTo } : {}),
    }));

    const zones: CombatZoneState[] = this.zones.map((z) => ({
      id: z.id,
      ownerId: z.ownerId,
      abilityId: z.abilityId,
      x: Math.round(z.x * 10) / 10,
      y: Math.round(z.y * 10) / 10,
      radius: z.radius,
      startedAt: z.startedAt,
      endsAt: z.endsAt,
    }));

    const pickups: CombatPickupState[] = this.pickups.map((pk) => ({
      id: pk.id,
      kind: pk.kind,
      x: Math.round(pk.x * 10) / 10,
      y: Math.round(pk.y * 10) / 10,
      value: pk.value,
      spawnedAt: pk.spawnedAt,
      expiresAt: pk.expiresAt,
    }));

    const telegraphs =
      this.culledEnemyIds.size > 0
        ? this.telegraphs
            .filter((t) => !(t.casterIsEnemy && t.casterId && this.culledEnemyIds.has(t.casterId)))
            .map((t) => ({ ...t }))
        : this.telegraphs.map((t) => ({ ...t }));

    return {
      roomId: this.roomId,
      serverNow: now,
      players,
      enemies,
      telegraphs,
      projectiles,
      bombs,
      zones,
      pickups,
      ...(this.brokenDecorIds.size > 0 ? { brokenDecorIds: Array.from(this.brokenDecorIds) } : {}),
    };
  }

  private applyLoadoutUpdate(player: CombatPlayerRuntime, nextLoadout: CombatLoadout): void {
    const hpPct = player.maxHp > 0 ? player.hp / player.maxHp : 1;
    const prevShieldMaxHp = player.shieldMaxHp;
    player.loadout = nextLoadout;
    const stats = computeCombatStats(nextLoadout);
    player.maxHp = stats.maxHp;
    player.hp = player.fainted
      ? 0
      : Math.max(1, Math.min(player.maxHp, Math.round(player.maxHp * hpPct)));
    player.shield = Math.min(player.shield, Math.round(player.maxHp * 0.6));

    const nextShieldMaxHp = getShieldMaxHp(stats.spirit);
    player.shieldMaxHp = nextShieldMaxHp;
    if (prevShieldMaxHp > 0 && player.shieldHp >= prevShieldMaxHp) {
      player.shieldHp = nextShieldMaxHp;
    } else {
      player.shieldHp = Math.min(nextShieldMaxHp, player.shieldHp);
    }
  }

  private currentHeat(player: CombatPlayerRuntime, now: number): number {
    return now < player.heatUntil ? player.heat : 0;
  }

  private gainHeat(player: CombatPlayerRuntime, now: number): void {
    const h = COMBAT_TUNING.hammer;
    player.heat = Math.min(h.heatMax, this.currentHeat(player, now) + 1);
    player.heatUntil = now + h.heatDecayMs;
  }

  /** Spends all Heat if it is full; true when it was */
  private spendHeat(player: CombatPlayerRuntime, now: number): boolean {
    if (this.currentHeat(player, now) < COMBAT_TUNING.hammer.heatMax) return false;
    player.heat = 0;
    player.heatUntil = 0;
    return true;
  }

  /** Stoke the Furnace, or the second half of a Cindermaw charge */
  private isBraced(player: CombatPlayerRuntime, now: number): boolean {
    if (now < player.braceUntil) return true;
    if (player.chargingSince === null || player.chargeReadyAt === null) return false;
    if (getWeaponArchetype(getLoadoutStance(player.loadout)) !== 'hammer') return false;
    return now >= (player.chargingSince + player.chargeReadyAt) / 2;
  }

  /** Furnace Maw payoff: flame cone forward from the slam's impact point */
  private fieryBreath(
    player: CombatPlayerRuntime,
    connectionId: string,
    stance: StanceId,
    x: number,
    y: number,
    aimAngleRad: number,
    power: number,
    now: number
  ): void {
    const h = COMBAT_TUNING.hammer;
    this.pushVfx(
      { kind: 'cast', x, y, visual: 'cindermaw-breath', aimAngleRad, radius: h.breathRange, label: 'Fiery Breath', color: '#a855f7', isCrit: true, casterId: connectionId },
      now
    );
    const dmg = scalePlayerDamage(h.breathDamage, power);
    this.breakDecorInArc(x, y, aimAngleRad, h.breathRange, h.breathHalfAngleDeg);
    for (const enemy of this.enemies.values()) {
      if (!enemy.alive) continue;
      if (!isPointInArc(x, y, aimAngleRad, h.breathRange, h.breathHalfAngleDeg, enemy.x, enemy.y, enemy.def.radius)) continue;
      this.applyEnemyHit(enemy, player.userId, connectionId, stance, dmg, x, y, aimAngleRad, h.breathKnockback, h.breathStagger, true, now, false);
    }
  }

  private pushBurnZone(ownerId: string, x: number, y: number, radius: number, durationMs: number, damagePerTick: number, now: number): void {
    this.zones.push({
      id: `zone-${++this.zoneSeq}`,
      ownerId,
      abilityId: 'crater-of-doom',
      x,
      y,
      radius,
      startedAt: now,
      endsAt: now + durationMs,
      healPerTick: 0,
      damagePerTick,
      nextTickAt: now,
    });
  }

  private applyEnemyHit(
    enemy: CombatEnemyRuntime,
    attackerUserId: string,
    attackerConnId: string,
    stance: StanceId,
    dmg: number,
    originX: number,
    originY: number,
    fallbackAngleRad: number,
    knockback: number,
    stagger: number,
    isCrit: boolean,
    now: number,
    weaponHit = true, // false for shield bump and Raven Call ticks: they do not feed Bloodthirst / Fortune's Roll
    zone?: 'blade' | 'haft', // Raven Glaive hit zone, echoed on the damage VFX
    canBreakPoise = true
  ): void {
    // Single choke point for every player-to-enemy hit
    const attacker = this.players.get(attackerConnId);
    if (attacker) attacker.lastCombatAt = now;
    // Hitting an enemy ends revive immunity (#258); the dev toggle (infinite) stays
    if (attacker && weaponHit && attacker.invulnUntil > now && attacker.invulnUntil !== Number.POSITIVE_INFINITY) attacker.invulnUntil = now;
    if (this.isShielded(enemy) || enemy.surge) {
      if (now - enemy.shieldVfxAt >= SHIELD_VFX_GAP_MS) {
        enemy.shieldVfxAt = now;
        this.pushVfx({ kind: 'shield_block', x: enemy.x, y: enemy.y, value: 0, label: 'SHIELDED', color: '#a5b4fc' }, now);
      }
      return;
    }
    this.lockBossScaleIfNeeded(enemy);
    const markMult = enemy.markedUntil > now ? 1 + (WEAPON_ABILITIES['hunters-mark']?.markBonus ?? 0) : 1;
    const exposedMult = (enemy.exposedUntil.get(attackerConnId) ?? 0) > now ? 1 + COMBAT_TUNING.enemy.exposedBonus : 1;
    let fortuneMult = 1;
    if (stance === 'raven-glaive' && weaponHit && attacker) {
      // One charge per swing (#202): every hit of a swing shares its timestamp.
      // shortcut: keyed on `now`, so two swings in the same ms would share a charge; add a swing id if that ever happens
      if (attacker.fortuneSpentAt === now) fortuneMult = attacker.fortuneMult;
      else if (attacker.fortuneHits > 0) {
        attacker.fortuneHits -= 1;
        attacker.fortuneSpentAt = now;
        fortuneMult = attacker.fortuneMult;
      }
    }
    // Run buff applies to every hit here, shield bumps and Raven ticks included (#128)
    const buffMult = this.buffMult(attackerUserId, 'damageMult');
    dmg = Math.max(1, Math.round(dmg * COMBAT_TUNING.global.playerDamageMult * markMult * exposedMult * fortuneMult * buffMult));
    enemy.taggedUsers.set(attackerUserId, stance);
    const stats = this.runStats(attackerUserId);
    if (stats) stats.damageDealt += Math.min(enemy.hp, dmg);
    enemy.lastHitBy = attackerUserId;
    enemy.hp = Math.max(0, enemy.hp - dmg);
    enemy.poise = this.currentPoise(enemy, now);
    enemy.lastHitAt = now;
    enemy.aggroUntil = Math.max(enemy.aggroUntil, now + DAMAGE_AGGRO_DURATION_MS);

    const kdx = enemy.x - originX;
    const kdy = enemy.y - originY;
    const kbAngle = Math.hypot(kdx, kdy) >= 1 ? Math.atan2(kdy, kdx) : fallbackAngleRad;
    enemy.knockbackAngle = kbAngle;

    if (knockback > 0) {
      const kbMult =
        enemy.def.kind === 'boss'
          ? COMBAT_TUNING.scaling.knockbackBoss
          : enemy.def.kind === 'miniboss'
            ? COMBAT_TUNING.scaling.knockbackMiniboss
            : 1.0;
      const impulse = knockback * KNOCKBACK_DECAY_RATE * kbMult;
      enemy.vx += Math.cos(kbAngle) * impulse;
      enemy.vy += Math.sin(kbAngle) * impulse;
      const speed = Math.hypot(enemy.vx, enemy.vy);
      if (speed > MAX_KNOCKBACK_SPEED) {
        const s = MAX_KNOCKBACK_SPEED / speed;
        enemy.vx *= s;
        enemy.vy *= s;
      }
    }

    if (enemy.castCheck && stagger > 0 && enemy.hp > 0) {
      // Stagger check (#221): poise goes to the check, stagger immunity does not apply
      enemy.castCheck.poise += stagger * this.buffMult(attackerUserId, 'poiseDamageMult');
      if (enemy.castCheck.poise >= enemy.castCheck.target) {
        enemy.castCheck = null;
        this.breakEnemyPoise(enemy, now, attackerConnId);
        enemy.stunUntil = Math.max(enemy.stunUntil, now + COMBAT_TUNING.dungeonRun.castCheck.stunMs);
        enemy.staggerImmuneUntil = Math.max(enemy.staggerImmuneUntil, enemy.stunUntil + COMBAT_TUNING.enemy.staggerImmuneMs);
      }
    } else if (stagger > 0 && enemy.hp > 0 && now >= enemy.staggerImmuneUntil) {
      const poiseMax = getPoiseMax(enemy.def.kind);
      const nextPoise = enemy.poise + stagger * this.buffMult(attackerUserId, 'poiseDamageMult');
      if (canBreakPoise) {
        enemy.poise = nextPoise;
        if (enemy.poise >= poiseMax) this.breakEnemyPoise(enemy, now, attackerConnId);
      } else {
        enemy.poise = Math.min(nextPoise, Math.max(enemy.poise, poiseMax - 1));
      }
    }

    if (stance === 'ember-axe' && weaponHit) this.applyBloodthirst(attackerConnId, dmg, now);

    this.pushVfx(
      {
        kind: 'damage',
        x: enemy.x,
        y: enemy.y,
        value: dmg,
        color: isCrit ? '#fde047' : '#fbbf24',
        isCrit,
        casterId: attackerConnId,
        targetId: enemy.id,
        dx: Math.round(Math.cos(kbAngle) * 100) / 100,
        dy: Math.round(Math.sin(kbAngle) * 100) / 100,
        ...(zone ? { zone } : {}),
      },
      now
    );

    if (enemy.hp <= 0) {
      this.handleEnemyDefeated(enemy, now);
    } else {
      this.syncEnemyPhase(enemy, now);
    }
  }

  /** Stagger after decay: drains at poiseRegenPerSec once poiseRegenDelayMs passes without a hit */
  private currentPoise(enemy: CombatEnemyRuntime, now: number): number {
    const e = COMBAT_TUNING.enemy;
    const idleMs = now - enemy.lastHitAt - e.poiseRegenDelayMs;
    return idleMs > 0 ? Math.max(0, enemy.poise - (idleMs / 1000) * e.poiseRegenPerSec) : enemy.poise;
  }

  private breakEnemyPoise(enemy: CombatEnemyRuntime, now: number, breakerConnId: string): void {
    // Poise Breaker counts boss and elite staggers only (TDD award spec, #204)
    const breaker = enemy.lastHitBy && enemy.def.kind !== 'critter' ? this.runStats(enemy.lastHitBy) : null;
    if (breaker) breaker.poiseBreaks++;
    const staggerMs = getStaggerMs(enemy.def.kind);
    enemy.poise = 0;
    enemy.stunUntil = Math.max(enemy.stunUntil, now + staggerMs);
    enemy.staggerImmuneUntil = now + staggerMs + COMBAT_TUNING.enemy.staggerImmuneMs;
    this.interruptEnemy(enemy, now);
    this.pushVfx(
      { kind: 'stagger', x: enemy.x, y: enemy.y, label: 'STAGGER!', color: '#f97316', targetId: enemy.id },
      now
    );
    if (enemy.def.kind !== 'critter') this.exposeEnemy(enemy, breakerConnId, COMBAT_TUNING.enemy.exposedOnBreakMs, now);
  }

  /** Exposed (#219): `connId` deals exposedBonus extra damage to `enemy` for `ms`. Surge and punish windows call this too. */
  exposeEnemy(enemy: CombatEnemyRuntime, connId: string, ms: number, now: number): void {
    if (ms <= 0 || !enemy.alive) return;
    for (const [conn, until] of enemy.exposedUntil) if (until <= now) enemy.exposedUntil.delete(conn);
    enemy.exposedUntil.set(connId, Math.max(enemy.exposedUntil.get(connId) ?? 0, now + ms));
    this.pushVfx(
      { kind: 'stagger', x: enemy.x, y: enemy.y - enemy.def.radius, label: 'EXPOSED', color: EXPOSED_COLOR, targetId: enemy.id, casterId: connId },
      now
    );
  }

  private liveExposed(enemy: CombatEnemyRuntime, now: number): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [conn, until] of enemy.exposedUntil) {
      if (until > now) out[conn] = until;
    }
    return out;
  }

  /** Clears the enemy's pending telegraphs (stagger break, freeze) */
  private interruptEnemy(enemy: CombatEnemyRuntime, now: number): void {
    const prevLen = this.telegraphs.length;
    this.telegraphs = this.telegraphs.filter((t) => !(t.casterIsEnemy && t.casterId === enemy.id));
    if (this.telegraphs.length < prevLen && enemy.def.kind === 'boss') {
      enemy.nextCastAt = Math.max(enemy.nextCastAt, now + COMBAT_TUNING.enemy.bossInterruptDelayMs);
    }
  }

  /** Chill after decay: drains at chillDecayPerSec once chillDecayDelayMs passes without new Chill */
  private currentChill(enemy: CombatEnemyRuntime, now: number): number {
    if (enemy.chill <= 0) return 0;
    const e = COMBAT_TUNING.enemy;
    const idleMs = now - enemy.lastChillAt - e.chillDecayDelayMs;
    return idleMs > 0 ? Math.max(0, enemy.chill - (idleMs / 1000) * e.chillDecayPerSec) : enemy.chill;
  }

  /** At 100 Chill: critters/minibosses freeze (stun + interrupt), bosses are slowed; then freeze-immune */
  private addChill(enemy: CombatEnemyRuntime, amount: number, now: number): void {
    if (amount <= 0 || !enemy.alive || now < enemy.freezeImmuneUntil) return;
    enemy.chill = this.currentChill(enemy, now) + amount;
    enemy.lastChillAt = now;
    if (enemy.chill < 100) return;
    const e = COMBAT_TUNING.enemy;
    enemy.chill = 0;
    enemy.freezeImmuneUntil = now + e.freezeMs + e.freezeImmuneMs;
    const boss = enemy.def.kind === 'boss';
    if (boss) {
      enemy.snareAmount = enemy.snareUntil > now ? Math.max(enemy.snareAmount, e.bossChillSlow) : e.bossChillSlow;
      enemy.snareUntil = Math.max(enemy.snareUntil, now + e.freezeMs);
    } else {
      enemy.frozenUntil = now + e.freezeMs;
      enemy.stunUntil = Math.max(enemy.stunUntil, enemy.frozenUntil);
      this.interruptEnemy(enemy, now);
    }
    this.pushVfx(
      {
        kind: 'freeze',
        x: enemy.x,
        y: enemy.y,
        label: boss ? 'CHILLED!' : 'FROZEN!',
        color: '#67e8f9',
        targetId: enemy.id,
      },
      now
    );
  }

  private clearFrostAndTaunt(enemy: CombatEnemyRuntime): void {
    enemy.chill = 0;
    enemy.lastChillAt = 0;
    enemy.frozenUntil = 0;
    enemy.freezeImmuneUntil = 0;
    enemy.tauntedBy = null;
    enemy.tauntUntil = 0;
  }

  /** Bloodthirst: each axe hit heals healPct of its damage while charges remain */
  private applyBloodthirst(connId: string, dmg: number, now: number): void {
    const player = this.players.get(connId);
    if (!player || player.bloodthirstHits <= 0 || player.fainted) return;
    player.bloodthirstHits -= 1;
    const heal = Math.max(1, Math.round(dmg * (WEAPON_ABILITIES.bloodthirst?.healPct ?? 0)));
    player.hp = Math.min(player.maxHp, player.hp + heal);
    const pos = this.getHumanPositions().find((h) => h.connectionId === connId);
    if (pos) {
      this.pushVfx({ kind: 'heal', x: pos.x, y: pos.y, value: heal, color: '#f97316', targetId: connId }, now);
    }
  }

  private spawnProjectile(player: CombatPlayerRuntime, stance: StanceId, now: number, spec: ProjectileSpec): void {
    this.projectiles.push({
      ...spec,
      id: `proj-${++this.projectileSeq}`,
      ownerId: player.connectionId,
      ownerUserId: player.userId,
      ownerStance: stance,
      ownerIsEnemy: false,
      spawnedAt: now,
      hitIds: new Set(),
    });
  }

  private detonateChargedOrb(
    proj: InternalProjectile,
    aimAngle: number,
    now: number
  ): void {
    this.pushVfx(
      {
        kind: 'explosion',
        x: proj.x,
        y: proj.y,
        visual: proj.visual ? `${proj.visual}-blast` : 'blaster-charge-blast',
        radius: proj.blastRadius,
        color: proj.color,
        isCrit: true,
        casterId: proj.ownerId,
      },
      now
    );

    this.breakDecorInCircle(proj.x, proj.y, proj.blastRadius);
    for (const enemy of this.enemies.values()) {
      if (!enemy.alive) continue;
      if (Math.hypot(enemy.x - proj.x, enemy.y - proj.y) <= proj.blastRadius + enemy.def.radius) {
        this.applyEnemyHit(
          enemy,
          proj.ownerUserId,
          proj.ownerId,
          proj.ownerStance,
          proj.damage,
          proj.x,
          proj.y,
          aimAngle,
          proj.knockback,
          proj.blastStagger,
          true,
          now
        );
        this.addChill(enemy, proj.chill, now);
        if (enemy.alive && proj.snareAmount > 0) {
          enemy.snareUntil = Math.max(enemy.snareUntil, now + proj.snareDurationMs);
          enemy.snareAmount = Math.max(enemy.snareAmount, proj.snareAmount);
        }
      }
    }
  }

  private detonateBomb(
    bomb: InternalBomb,
    humans: HumanCombatPosition[],
    now: number
  ): void {
    this.pushVfx(
      {
        kind: 'explosion',
        x: bomb.x,
        y: bomb.y,
        visual: bomb.charged ? 'bomb-charge-blast' : 'bomb-blast',
        radius: bomb.radius,
        color: bomb.color,
        isCrit: bomb.charged,
        casterId: bomb.ownerId,
      },
      now
    );

    this.breakDecorInCircle(bomb.x, bomb.y, bomb.radius);
    for (const enemy of this.enemies.values()) {
      if (!enemy.alive) continue;
      if (Math.hypot(enemy.x - bomb.x, enemy.y - bomb.y) <= bomb.radius + enemy.def.radius) {
        this.applyEnemyHit(
          enemy,
          bomb.ownerUserId,
          bomb.ownerId,
          bomb.ownerStance,
          bomb.damage,
          bomb.x,
          bomb.y,
          Math.atan2(enemy.y - bomb.y, enemy.x - bomb.x),
          bomb.knockback,
          bomb.stagger ?? (bomb.charged ? COMBAT_TUNING.bomb.chargeStagger : COMBAT_TUNING.bomb.stagger),
          bomb.charged,
          now
        );
      }
    }

    // Heal allies in radius (and revive fainted allies if charged); never the owner
    if (bomb.attachedTo) return; // sticky bombs only hurt
    for (const h of humans) {
      if (h.connectionId === bomb.ownerId) continue;
      const target = this.players.get(h.connectionId);
      if (!target) continue;
      if (Math.hypot(h.x - bomb.x, h.y - bomb.y) > bomb.radius + PLAYER_RADIUS) continue;
      if (target.fainted) {
        if (!bomb.charged || this.run) continue;
        target.fainted = false;
        target.faintRecoverAt = 0;
        this.grantReviveInvuln(target, now);
        target.hp = Math.max(
          1,
          Math.min(target.maxHp, Math.round(target.maxHp * COMBAT_TUNING.global.reviveHp))
        );
        target.shieldHp = Math.max(
          target.shieldHp,
          Math.round(target.shieldMaxHp * COMBAT_TUNING.global.reviveShield)
        );
        target.shieldBrokenUntil = 0;
        this.pushVfx(
          {
            kind: 'revive',
            x: h.x,
            y: h.y,
            value: target.hp,
            label: 'REVIVED!',
            color: '#34d399',
            targetId: target.connectionId,
          },
          now
        );
      } else {
        const before = target.hp;
        target.hp = Math.min(target.maxHp, target.hp + bomb.allyHeal);
        const gained = target.hp - before;
        this.pushVfx(
          {
            kind: 'heal',
            x: h.x,
            y: h.y,
            value: gained > 0 ? gained : bomb.allyHeal,
            color: '#34d399',
            targetId: target.connectionId,
          },
          now
        );
      }
    }
  }

  private breakShield(target: CombatPlayerRuntime, pos: { x: number; y: number }, now: number): void {
    target.shieldHp = 0;
    target.shieldActive = false;
    target.parryUntil = 0; // a broken shield cannot Perfect Guard
    target.shieldBrokenUntil = now + SHIELD_CONFIG.brokenDurationMs;
    this.pushVfx(
      {
        kind: 'shield_break',
        x: pos.x,
        y: pos.y,
        label: 'SHIELD BREAK!',
        color: '#fb7185',
        targetId: target.connectionId,
      },
      now
    );
  }

  /** Returns true if the attack was fully evaded/blocked (so secondary snares don't apply) */
  private applyDamageToPlayer(
    target: CombatPlayerRuntime,
    pos: HumanCombatPosition,
    dmg: number,
    casterEnemy: CombatEnemyRuntime | undefined,
    now: number
  ): boolean {
    // Single choke point for every enemy-to-player hit
    let taken = COMBAT_TUNING.global.enemyDamageMult;
    if (now < target.steadfastUntil && now < target.actionLockUntil) taken *= 1 - COMBAT_TUNING.axe.steadfastReduction;
    if (now < target.warCryUntil) taken *= 1 - (WEAPON_ABILITIES['war-cry']?.damageReduction ?? 0);
    if (this.isBraced(target, now)) taken *= 1 - COMBAT_TUNING.hammer.braceReduction;
    dmg = Math.max(1, Math.round(dmg * taken));
    if (target.invulnUntil > now) return true;
    if (target.dodgeIframeUntil > now) {
      this.pushVfx(
        {
          kind: 'dodge',
          x: pos.x,
          y: pos.y,
          label: 'DODGE!',
          color: '#38bdf8',
          targetId: target.connectionId,
        },
        now
      );
      return true;
    }

    if (target.parryUntil > now) {
      if (target.shieldActive) target.lastPerfectGuardAt = now;
      this.pushVfx(
        {
          kind: 'parry',
          x: pos.x,
          y: pos.y,
          label: target.shieldActive ? 'PERFECT GUARD!' : 'PARRY!',
          color: '#fbbf24',
          targetId: target.connectionId,
        },
        now
      );
      if (casterEnemy && casterEnemy.alive) {
        casterEnemy.stunUntil = Math.max(casterEnemy.stunUntil, now + getParryStunMs(casterEnemy.def.kind));
        this.telegraphs = this.telegraphs.filter(
          (t) => !(t.casterIsEnemy && t.casterId === casterEnemy.id)
        );
      }
      return true;
    }

    target.lastCombatAt = now;
    let remaining = dmg;

    // Active Energy Shield absorption & Shield Break
    if (target.shieldActive && target.shieldHp > 0 && now >= target.shieldBrokenUntil) {
      target.lastShieldDamageAt = now;
      if (remaining < target.shieldHp) {
        target.shieldHp -= remaining;
        this.pushVfx(
          {
            kind: 'shield_block',
            x: pos.x,
            y: pos.y,
            value: remaining,
            label: 'BLOCKED',
            color: '#38bdf8',
            targetId: target.connectionId,
          },
          now
        );
        return true;
      }

      // Shield Break! Cap overflow HP damage at 25% of incoming hit
      const overflow = remaining - target.shieldHp;
      this.breakShield(target, pos, now);
      remaining = Math.min(Math.round(overflow), Math.round(dmg * 0.25));
      if (remaining <= 0) return false;
    }

    if (target.shieldUntil <= now) {
      target.shield = 0;
      target.shieldUntil = 0;
    }
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, remaining);
      target.shield -= absorbed;
      remaining -= absorbed;
      if (target.shield <= 0) {
        target.shieldUntil = 0;
      }
    }

    const victimStats = this.runStats(target.userId);
    if (victimStats) victimStats.damageTaken += Math.min(target.hp, remaining);
    target.hp = Math.max(0, target.hp - remaining);
    if (victimStats) victimStats.lowestHpPct = Math.min(victimStats.lowestHpPct, target.hp / Math.max(1, target.maxHp));
    this.pushVfx(
      {
        kind: 'damage',
        x: pos.x,
        y: pos.y,
        value: remaining,
        ...(remaining === 0 ? { label: 'BLOCKED' } : {}),
        color: remaining === 0 ? '#38bdf8' : '#fb7185',
        targetId: target.connectionId,
      },
      now
    );

    if (target.hp <= 0) {
      target.hp = 0;
      target.fainted = true;
      target.pendingStrike = null;
      target.faintRecoverAt = now + COMBAT_TUNING.global.faintRecoverMs;
      target.shield = 0;
      target.shieldUntil = 0;
      target.shieldActive = false;
      target.chargingSince = null;
      target.chargeReadyAt = null;
      target.chargeReadyNotified = false;
      target.comboStep = 0;
      target.actionLockUntil = 0;
      target.parryUntil = 0;
      target.heat = 0;
      target.braceUntil = 0;
      target.reviveTargetId = null;
      if (this.run) this.onRunPlayerDown(target, pos, casterEnemy?.def.id ?? 'hazard', now);
    }

    return false;
  }

  /** Run rules at 0 HP (TDD 4.3): solo spends a life on Second Wind, a party member goes DOWNED. */
  private onRunPlayerDown(target: CombatPlayerRuntime, pos: HumanCombatPosition, source: string, now: number): void {
    const run = this.run!;
    const t = COMBAT_TUNING.dungeonRun;
    const snap = run.players.get(target.userId);
    if (snap) {
      snap.stats.deaths++;
      snap.deathLog.push({ room: run.currentRoomIndex, kind: run.room.kind, source });
    }
    const solo = this.players.size === 1;
    if (!solo) {
      target.faintRecoverAt = now + t.downedBleedoutMs;
      return;
    }
    // Solo with no lives stays down; the tick's wipe check ends the run
    target.faintRecoverAt = 0;
    if (!run.spendLife()) return;
    this.secondWind(target, pos, now);
  }

  /** Second Wind (solo down, or the last party member down with a life left, #200): back up, invulnerable, enemies pushed off. */
  private secondWind(target: CombatPlayerRuntime, pos: HumanCombatPosition, now: number): void {
    const t = COMBAT_TUNING.dungeonRun;
    this.reviveInRun(target, t.soloSecondWindHpRatio, null, 'SECOND WIND', now, pos);
    target.invulnUntil = Math.max(target.invulnUntil, now + t.soloSecondWindInvulnMs);
    const impulse = Math.min(MAX_KNOCKBACK_SPEED, t.secondWindKnockbackPx * KNOCKBACK_DECAY_RATE);
    for (const enemy of this.enemies.values()) {
      if (!enemy.alive) continue;
      const dx = enemy.x - pos.x;
      const dy = enemy.y - pos.y;
      const dist = Math.hypot(dx, dy);
      if (dist > t.secondWindPulseRadiusPx) continue;
      const angle = dist >= 1 ? Math.atan2(dy, dx) : 0;
      enemy.vx = Math.cos(angle) * impulse;
      enemy.vy = Math.sin(angle) * impulse;
    }
  }

  /** Brings a downed run player back; `spawn` moves them (room entrance), null keeps them in place. */
  /** Dev-only (#167): place a player, resolved out of walls, as a forced self move. */
  devTeleport(connectionId: string, x: number, y: number): void {
    const p = resolveCollisions(x, y, PLAYER_RADIUS, this.roomId);
    this.moveHuman(connectionId, p.x, p.y, 'down');
  }

  /** Brief immunity after any revive (#258); keeps a longer window (Second Wind, dev toggle) */
  private grantReviveInvuln(target: CombatPlayerRuntime, now: number): void {
    target.invulnUntil = Math.max(target.invulnUntil, now + COMBAT_TUNING.global.reviveInvulnMs);
  }

  private reviveInRun(
    target: CombatPlayerRuntime,
    hpRatio: number,
    spawn: WorldPoint | null,
    label: string,
    now: number,
    at: WorldPoint
  ): void {
    target.fainted = false;
    target.faintRecoverAt = 0;
    this.grantReviveInvuln(target, now);
    target.hp = Math.max(1, Math.round(target.maxHp * hpRatio));
    target.shieldBrokenUntil = 0;
    target.snareUntil = 0;
    let x = at.x;
    let y = at.y;
    if (spawn) {
      const resolved = resolveCollisions(spawn.x, spawn.y, PLAYER_RADIUS, this.roomId);
      x = resolved.x;
      y = resolved.y;
      this.moveHuman(target.connectionId, x, y, 'down');
    }
    this.pushVfx(
      { kind: 'revive', x, y, value: target.hp, label, color: '#34d399', targetId: target.connectionId },
      now
    );
  }

  private runStats(userId: string): PlayerRunStats | null {
    return this.run?.players.get(userId)?.stats ?? null;
  }

  /** Run Again (fresh seed) or Replay Seed (same seed, unranked) from the summary, in the same instance (#131). */
  restartRun(replaySeed: boolean): boolean {
    const cfg = this.dungeonConfig;
    if (!cfg || this.run?.lifecycle !== 'SUMMARY') return false;
    const seed = replaySeed ? this.run.generated.spec.seed : createDungeonSeed(cfg.dungeonId);
    cfg.seed = seed;
    cfg.unranked = replaySeed || Boolean(cfg.adminClone);
    this.run = new DungeonRun(
      { seed, generatorVersion: GENERATOR_VERSION, dungeonId: cfg.dungeonId, difficulty: cfg.difficulty },
      this.createRunHost(),
      cfg.playTemplate,
      cfg.keywords
    );
    // Fresh HP, cooldowns and stats: re-add everyone without a carry
    for (const [connId, p] of Array.from(this.players)) {
      this.players.delete(connId);
      this.addPlayer(connId, p.userId);
    }
    const state = this.run.toState(cfg.instanceId);
    this.swapArena(state.arenaId);
    syncDungeonArena(state);
    this.broadcast({ type: 'dungeon_state', dungeon: state });
    return true;
  }

  /** God-mode tools (#132). The room already checked the admin allowlist; any use marks the run unranked. */
  adminCommand(connectionId: string, cmd: DungeonAdminCmd, arg: string | undefined, now = Date.now()): string {
    const run = this.run;
    const p = this.players.get(connectionId);
    if (!run || !p || !this.dungeonConfig) return 'Not in a dungeon';
    run.godModeUsed = true;
    switch (cmd) {
      case 'toggle_invuln':
        p.invulnUntil = p.invulnUntil === Number.POSITIVE_INFINITY ? 0 : Number.POSITIVE_INFINITY;
        return `Invuln ${p.invulnUntil > now ? 'on' : 'off'}`;
      case 'warp_room': {
        const count = run.rowCount;
        const index = Number(arg) - 1;
        if (!Number.isInteger(index) || index < 0 || index >= count) return `Usage: warp_room 1-${count}`;
        run.jumpToRoom(index, now);
        return `Room ${index + 1}/${count}`;
      }
      case 'clear_room': {
        let n = 0;
        for (const e of this.enemies.values()) {
          if (!e.alive) continue;
          e.hp = 0;
          this.handleEnemyDefeated(e, now);
          n++;
        }
        return `Cleared ${n}`;
      }
      case 'grant_buff': {
        const id = RUN_BUFF_IDS.find((b) => b === arg);
        if (!id) return `Usage: grant_buff ${RUN_BUFF_IDS.join('|')}`;
        const snap = run.players.get(p.userId);
        if (!snap) return 'Not in the run';
        snap.buffs[id] = Math.min(COMBAT_TUNING.dungeonRun.runBuffs[id].maxStacks, (snap.buffs[id] ?? 0) + 1);
        return `${id} ${snap.buffs[id]}`;
      }
      case 'dump_state': {
        const state = run.toState(this.dungeonConfig.instanceId);
        return JSON.stringify({
          ...state,
          aliveEnemies: Array.from(this.enemies.values(), (e) => (e.alive ? e.def.id : null)).filter(Boolean),
          players: Array.from(run.players.values(), (s) => ({ name: s.displayName, stats: s.stats, buffs: s.buffs })),
        });
      }
    }
  }

  /** The instance is being deleted before the run ended (#130 ABANDONED record). */
  abandonRun(): void {
    this.lastSeenByPartyAt.clear();
    this.culledEnemyIds.clear();
    this.prevHumanPos.clear();
    this.resetBrokenDecor();
    this.run?.abandon();
  }

  private resetBrokenDecor(): void {
    this.brokenDecorIds.clear();
    clearBrokenDecor(this.roomId);
  }

  private breakDecorBy(pred: (cx: number, cy: number, r: number) => boolean): boolean {
    const decor = getRoomDefinition(this.roomId).decor;
    if (!decor || decor.length === 0) return false;
    let broke = false;
    for (let i = 0; i < decor.length; i++) {
      const d = decor[i]!;
      if (!isDestructibleDecor(d.kind) || this.brokenDecorIds.has(d.id)) continue;
      const hit = getDecorHitCircle(d);
      if (pred(hit.x, hit.y, hit.radius)) {
        this.brokenDecorIds.add(d.id);
        broke = true;
      }
    }
    if (broke) {
      setBrokenDecor(this.roomId, this.brokenDecorIds);
    }
    return broke;
  }

  private breakDecorInArc(ox: number, oy: number, aimAngleRad: number, radius: number, halfAngleDeg: number): boolean {
    return this.breakDecorBy((x, y, r) => isPointInArc(ox, oy, aimAngleRad, radius, halfAngleDeg, x, y, r));
  }

  private breakDecorInCircle(cx: number, cy: number, radius: number): boolean {
    return this.breakDecorBy((x, y, r) => Math.hypot(x - cx, y - cy) <= radius + r);
  }

  private breakDecorInShape(
    shape: Pick<AbilityDef, 'shape' | 'range' | 'radius' | 'innerRadius' | 'width'>,
    originX: number,
    originY: number,
    aimAngleRad: number
  ): boolean {
    return this.breakDecorBy((x, y, r) => isPointInAbilityShape(shape, originX, originY, aimAngleRad, x, y, r));
  }

  private emitRunResult(outcome: RunEndOutcome): void {
    const run = this.run;
    const cfg = this.dungeonConfig;
    if (!run || !cfg || !this.onDungeonRunEnded) return;
    const snaps = Array.from(run.players.values());
    const presentByAccount = new Map<string, CombatPlayerRuntime>();
    for (const p of this.players.values()) presentByAccount.set(p.userId, p);
    const stanceByAccount: Record<string, StanceId> = {};
    for (const [accountId, p] of presentByAccount) stanceByAccount[accountId] = getLoadoutStance(p.loadout);
    const { spec } = run.generated;
    const kinds = run.pathKinds();
    this.onDungeonRunEnded({
      record: {
        runId: crypto.randomUUID(),
        seed: spec.seed,
        generatorVersion: spec.generatorVersion,
        dungeonId: cfg.mode === 'deepways' ? DEEPWAYS_RECORD_KEY : spec.dungeonId,
        difficulty: spec.difficulty,
        outcome,
        rank: run.summary?.rank ?? null,
        score: run.summary?.score ?? 0,
        activeElapsedMs: run.activeElapsedMs,
        partySizePeak: run.partySizePeak,
        roomsCleared: run.roomsCleared,
        wipeRoomIndex: outcome === 'DEFEAT' ? run.currentRoomIndex : null,
        wipeNodeKind: outcome === 'DEFEAT' ? run.room.kind : null,
        path: run.pathNodeIds.map((id, i) => ({ id, kind: kinds[i]! })),
        roomClearTimesMs: [...run.roomClearTimesMs],
        nodeTimesMs: run.nodeTimesMs,
        nodeContents: run.nodeContents,
        isUnranked: Boolean(cfg.unranked) || run.godModeUsed || cfg.mode === 'deepways',
        godModeUsed: run.godModeUsed,
        anomalyFlags: anomalyFlags(run.roomClearTimesMs, kinds, run.activeElapsedMs, snaps),
        createdAt: Date.now(),
      },
      players: snaps.map((s) => ({
        accountId: s.accountId,
        weapons: presentByAccount.get(s.accountId)?.loadout.build.weapons ?? s.weapons,
        buffs: s.buffs,
        deathLog: s.deathLog,
        damageDealt: s.stats.damageDealt,
        kills: s.stats.kills,
        deaths: s.stats.deaths,
        revives: s.stats.revives,
        poiseBreaks: s.stats.poiseBreaks,
        damageTaken: s.stats.damageTaken,
        lowestHpPct: s.stats.lowestHpPct,
        awardCardId: run.awards.get(s.accountId) ?? null,
      })),
      presentAccountIds: [...presentByAccount.keys()],
      stanceByAccount,
    });
  }

  /** True for a downed player in a dungeon run; the room rejects their moves. */
  isDowned(connId: string): boolean {
    return Boolean(this.run && this.players.get(connId)?.fainted);
  }

  /** Starts (targetId) or stops (null) a revive channel on a downed ally in a run. */
  /** Starts (or with null stops) a revive channel on a downed ally, in runs and in the overworld (#189). */
  setReviveChannel(connId: string, targetId: string | null, now: number = Date.now()): boolean {
    const caster = this.players.get(connId);
    if (!caster) return false;
    if (targetId === null) {
      caster.reviveTargetId = null;
      return true;
    }
    const target = this.players.get(targetId);
    if (caster.fainted || !target?.fainted || targetId === connId) return false;
    // Another tab of the same account cannot revive you (#80)
    if (target.userId === caster.userId || (this.run && this.run.livesRemaining <= 0)) return false;
    if (!this.inReviveRange(connId, targetId)) return false;
    caster.reviveTargetId = targetId;
    caster.reviveStartedAt = now;
    this.lastBroadcastAt = 0;
    return true;
  }

  private inReviveRange(casterId: string, targetId: string): boolean {
    const humans = this.getHumanPositions();
    const a = humans.find((h) => h.connectionId === casterId);
    const b = humans.find((h) => h.connectionId === targetId);
    return Boolean(a && b && Math.hypot(a.x - b.x, a.y - b.y) <= COMBAT_TUNING.dungeonRun.reviveRadiusPx);
  }

  /**
   * Revive channels (#129, overworld #189): a channel completes after reviveChannelMs in range. In a run it spends
   * a life; in the overworld it is a cheer revive.
   */
  private tickReviveChannels(now: number): boolean {
    const run = this.run;
    const t = COMBAT_TUNING.dungeonRun;
    let changed = false;
    for (const caster of this.players.values()) {
      if (!caster.reviveTargetId) continue;
      const target = this.players.get(caster.reviveTargetId);
      if (caster.fainted || !target?.fainted || !this.inReviveRange(caster.connectionId, caster.reviveTargetId)) {
        caster.reviveTargetId = null;
        changed = true;
        continue;
      }
      if (now - caster.reviveStartedAt < t.reviveChannelMs) continue;
      caster.reviveTargetId = null;
      changed = true;
      if (!run) {
        this.cheerRevive(caster.connectionId, target.connectionId, now);
        continue;
      }
      if (!run.spendLife()) continue;
      const pos = this.getHumanPositions().find((h) => h.connectionId === target.connectionId);
      if (pos) this.reviveInRun(target, t.reviveHpRatio, null, 'REVIVED!', now, pos);
      const snap = run.players.get(caster.userId);
      if (snap) snap.stats.revives++;
    }
    return changed;
  }

  /** Channels, bleedouts and the wipe check for a run; replaces the overworld faint recovery. */
  private tickRunSurvival(now: number): boolean {
    const run = this.run!;
    const t = COMBAT_TUNING.dungeonRun;
    let changed = this.tickReviveChannels(now);
    for (const player of this.players.values()) {
      if (!player.fainted || player.faintRecoverAt <= 0 || now < player.faintRecoverAt) continue;
      // Bleedout: back at the nearest reached checkpoint for a life (#168), or out for the room when the pool is empty
      player.faintRecoverAt = 0;
      changed = true;
      if (!run.spendLife()) continue;
      const fellAt = this.getHumanPositions().find((h) => h.connectionId === player.connectionId);
      const def = getRoomDefinition(this.roomId);
      const entrance = run.respawnPoint(fellAt ?? def.arena?.playerSpawns[0] ?? def.defaultSpawn);
      this.reviveInRun(player, t.reviveHpRatio, entrance, 'RECOVERED', now, entrance);
    }
    let allDown = this.players.size > 0;
    for (const player of this.players.values()) {
      if (!player.fainted) {
        allDown = false;
        break;
      }
    }
    if (!allDown) return changed;
    // A party with a life left gets a Second Wind for whoever fell first, instead of a wipe (#200)
    let first: CombatPlayerRuntime | null = null;
    for (const player of this.players.values()) {
      if (!first || (player.faintRecoverAt > 0 && (first.faintRecoverAt <= 0 || player.faintRecoverAt < first.faintRecoverAt))) first = player;
    }
    const pos = first && this.getHumanPositions().find((h) => h.connectionId === first.connectionId);
    if (first && pos && run.spendLife()) {
      this.secondWind(first, pos, now);
      return true;
    }
    if (run.wipe()) changed = true;
    return changed;
  }

  private applyAbilityEffects(
    ability: AbilityDef,
    casterId: string,
    casterIsEnemy: boolean,
    originX: number,
    originY: number,
    aimAngleRad: number,
    now: number,
    humans: HumanCombatPosition[],
    castNonce?: string,
    damageMult = 1
  ): void {
    const casterPlayer = casterIsEnemy ? undefined : this.players.get(casterId);
    const casterEnemy = casterIsEnemy ? this.enemies.get(casterId) : undefined;
    const casterStats = casterPlayer ? computeCombatStats(casterPlayer.loadout) : null;
    const casterStance: StanceId = casterPlayer
      ? getLoadoutStance(casterPlayer.loadout)
      : 'lantern-blade';

    const vfxX =
      ability.range > 0 ? originX + Math.cos(aimAngleRad) * ability.range : originX;
    const vfxY =
      ability.range > 0 ? originY + Math.sin(aimAngleRad) * ability.range : originY;

    this.pushVfx(
      {
        kind: 'cast',
        x: vfxX,
        y: vfxY,
        visual: ability.visual,
        aimAngleRad,
        radius: ability.radius,
        label: ability.name,
        color: casterIsEnemy
          ? casterEnemy?.def.color
          : COMBAT_STANCES[casterStance].accentColor,
        casterId,
        ...(castNonce ? { castNonce } : {}),
      },
      now
    );

    const posByConn = new Map<string, HumanCombatPosition>(
      humans.map((h) => [h.connectionId, h])
    );
    const evadedConns = new Set<string>();

    const getTargetedPlayers = (
      targetScope: 'enemy' | 'ally' | 'self' | undefined,
      includeFainted: boolean
    ): Array<{ player: CombatPlayerRuntime; pos: HumanCombatPosition }> => {
      const results: Array<{ player: CombatPlayerRuntime; pos: HumanCombatPosition }> = [];
      if (targetScope === 'self') {
        if (!casterIsEnemy && casterPlayer) {
          const pos = posByConn.get(casterPlayer.connectionId);
          if (pos && (includeFainted || !casterPlayer.fainted)) {
            results.push({ player: casterPlayer, pos });
          }
        }
        return results;
      }

      const targetsPlayers = casterIsEnemy
        ? targetScope === undefined || targetScope === 'enemy'
        : targetScope === 'ally';
      if (!targetsPlayers) return results;

      for (const [connId, p] of this.players) {
        if (!includeFainted && p.fainted) continue;
        const pos = posByConn.get(connId);
        if (!pos) continue;
        if (
          isPointInAbilityShape(
            ability,
            originX,
            originY,
            aimAngleRad,
            pos.x,
            pos.y,
            PLAYER_RADIUS
          )
        ) {
          results.push({ player: p, pos });
        }
      }
      return results;
    };

    const getTargetedEnemies = (
      targetScope: 'enemy' | 'ally' | 'self' | undefined
    ): CombatEnemyRuntime[] => {
      const results: CombatEnemyRuntime[] = [];
      if (targetScope === 'self') {
        if (casterIsEnemy && casterEnemy && casterEnemy.alive) {
          results.push(casterEnemy);
        }
        return results;
      }

      const targetsEnemies = casterIsEnemy
        ? targetScope === 'ally'
        : targetScope === undefined || targetScope === 'enemy';
      if (!targetsEnemies) return results;

      for (const enemy of this.enemies.values()) {
        if (!enemy.alive) continue;
        if (
          isPointInAbilityShape(
            ability,
            originX,
            originY,
            aimAngleRad,
            enemy.x,
            enemy.y,
            enemy.def.radius
          )
        ) {
          results.push(enemy);
        }
      }
      return results;
    };

    for (const effect of ability.effects) {
      switch (effect.kind) {
        case 'damage': {
          if (!casterIsEnemy && casterPlayer && casterStats) {
            this.breakDecorInShape(ability, originX, originY, aimAngleRad);
            const dmg = scalePlayerDamage(effect.amount, casterStats.power) * damageMult;
            const shatterMult = WEAPON_ABILITIES[ability.id]?.shatterMult ?? 1;
            for (const enemy of getTargetedEnemies(effect.target)) {
              const mult = enemy.frozenUntil > now ? shatterMult : 1;
              this.applyEnemyHit(
                enemy,
                casterPlayer.userId,
                casterPlayer.connectionId,
                casterStance,
                dmg * mult,
                originX,
                originY,
                aimAngleRad,
                ability.knockback ?? 0,
                ability.stagger ?? 0,
                damageMult * mult > 1,
                now
              );
              this.addChill(enemy, ability.chill ?? 0, now);
            }
          } else {
            if (this.dungeonConfig && casterEnemy) {
              this.lockBossScaleIfNeeded(casterEnemy);
            }
            const diffScale = this.dungeonConfig
              ? DIFFICULTY_MODIFIERS[this.dungeonConfig.difficulty].damageScale *
                deepwaysLevelScale(this.deepwaysLevel, COMBAT_TUNING.deepways.levelDmgPerStep)
              : 1;
            const partyDmgScale =
              this.dungeonConfig && casterEnemy
                ? 1 + COMBAT_TUNING.party.dmgPerExtra * Math.max(0, casterEnemy.scaledCount - 1)
                : 1;
            const dmg = Math.max(1, Math.round(effect.amount * diffScale * partyDmgScale * damageMult));
            for (const { player: target, pos } of getTargetedPlayers(effect.target, false)) {
              // Dodge, parry and invuln negate the push with the hit; a raised shield only shortens it (#223)
              const avoidsPush = target.invulnUntil > now || target.dodgeIframeUntil > now || target.parryUntil > now;
              const shielded = target.shieldActive && target.shieldHp > 0 && now >= target.shieldBrokenUntil;
              const evaded = this.applyDamageToPlayer(target, pos, dmg, casterEnemy, now);
              if (evaded) {
                evadedConns.add(target.connectionId);
              }
              if (ability.knockback && !avoidsPush) {
                this.pushPlayer(target, pos, ability, originX, originY, aimAngleRad, shielded ? COMBAT_TUNING.push.shieldMult : 1, now);
              }
            }
          }
          break;
        }
        case 'heal': {
          const healAmt = Math.max(
            1,
            Math.round(
              casterStats
                ? effect.amount * (1 + casterStats.power * COMBAT_TUNING.scaling.powerHeal) * COMBAT_TUNING.global.playerHealMult
                : effect.amount
            )
          );
          for (const { player: target, pos } of getTargetedPlayers(
            effect.target,
            Boolean(effect.reviveFainted)
          )) {
            if (target.fainted) {
              if (!effect.reviveFainted || this.run) continue;
              target.fainted = false;
              target.faintRecoverAt = 0;
              this.grantReviveInvuln(target, now);
              target.hp = Math.max(
                1,
                Math.min(target.maxHp, Math.round(target.maxHp * COMBAT_TUNING.global.reviveHp))
              );
              target.shieldHp = Math.max(
                target.shieldHp,
                Math.round(target.shieldMaxHp * COMBAT_TUNING.global.reviveShield)
              );
              target.shieldBrokenUntil = 0;
              this.pushVfx(
                {
                  kind: 'revive',
                  x: pos.x,
                  y: pos.y,
                  value: target.hp,
                  label: 'REVIVED!',
                  color: '#34d399',
                  targetId: target.connectionId,
                },
                now
              );
            } else {
              const before = target.hp;
              target.hp = Math.min(target.maxHp, target.hp + healAmt);
              const gained = target.hp - before;
              this.pushVfx(
                {
                  kind: 'heal',
                  x: pos.x,
                  y: pos.y,
                  value: gained > 0 ? gained : healAmt,
                  color: '#34d399',
                  targetId: target.connectionId,
                },
                now
              );
            }
          }
          break;
        }
        case 'shield': {
          const shieldAmt = Math.max(
            1,
            Math.round(
              casterStats ? effect.amount * (1 + casterStats.spirit * 0.03) : effect.amount
            )
          );
          const duration = effect.durationMs ?? 4000;
          for (const { player: target, pos } of getTargetedPlayers(effect.target, false)) {
            if (target.shieldUntil <= now) {
              target.shield = 0;
            }
            const cap = Math.round(target.maxHp * 0.6);
            target.shield = Math.min(cap, target.shield + shieldAmt);
            target.shieldUntil = Math.max(target.shieldUntil, now + duration);
            this.pushVfx(
              {
                kind: 'shield',
                x: pos.x,
                y: pos.y,
                value: shieldAmt,
                color: '#38bdf8',
                targetId: target.connectionId,
              },
              now
            );
          }
          break;
        }
        case 'haste': {
          const duration = effect.durationMs ?? 5000;
          for (const { player: target } of getTargetedPlayers(effect.target, false)) {
            target.hasteUntil = Math.max(target.hasteUntil, now + duration);
          }
          break;
        }
        case 'snare': {
          const duration = effect.durationMs ?? 3000;
          if (!casterIsEnemy) {
            for (const enemy of getTargetedEnemies(effect.target)) {
              enemy.snareUntil = Math.max(enemy.snareUntil, now + duration);
              enemy.snareAmount = Math.max(0, Math.min(0.85, effect.amount));
            }
          } else {
            for (const { player: target } of getTargetedPlayers(effect.target, false)) {
              if (evadedConns.has(target.connectionId)) continue;
              target.snareUntil = Math.max(target.snareUntil, now + duration);
            }
          }
          break;
        }
        case 'root': {
          // Jailer (#222): no damage; dodge, parry, invuln or a raised shield avoid it
          if (!casterIsEnemy) break;
          for (const { player: target } of getTargetedPlayers(effect.target, false)) {
            if (target.invulnUntil > now || target.dodgeIframeUntil > now || target.parryUntil > now || target.shieldActive) continue;
            target.rootUntil = Math.max(target.rootUntil, now + (effect.durationMs ?? 1000));
          }
          break;
        }
        case 'parry_window': {
          const duration = effect.durationMs ?? 900;
          for (const { player: target } of getTargetedPlayers(effect.target ?? 'self', false)) {
            target.parryUntil = Math.max(target.parryUntil, now + duration);
          }
          break;
        }
      }
    }
  }

  private spawnPickup(
    kind: 'heart' | 'crystal',
    originX: number,
    originY: number,
    angleRad: number,
    offsetDist: number,
    value: number,
    now: number
  ): void {
    const pos = resolveCollisions(
      originX + Math.cos(angleRad) * offsetDist,
      originY + Math.sin(angleRad) * offsetDist,
      12,
      this.roomId
    );
    this.pickups.push({
      id: `pk-${++this.pickupSeq}`,
      kind,
      x: pos.x,
      y: pos.y,
      value,
      spawnedAt: now,
      expiresAt: now + PICKUP_LIFETIME_MS,
    });
  }

  /** Phase adds still alive (#160); the list empties once they are all dead. */
  /** Enemy wind-up: scaled tell, never under the shape's walk-out floor (#216) */
  private enemyWindupMs(ability: AbilityDef, speedScale: number): number {
    return Math.max(
      minWindupMs(ability, COMBAT_TUNING.enemy.minTelegraphMs),
      Math.round(ability.telegraphMs * COMBAT_TUNING.global.telegraphTimeMult * speedScale)
    );
  }

  /** Every step spawns now; one not yet started is drawn as a preview (#218) */
  private castSequence(
    ability: AbilityDef,
    casterId: string,
    x: number,
    y: number,
    aimAngleRad: number,
    now: number,
    speedScale: number,
    surgeOf?: string
  ): void {
    const seq = ability.sequence ?? [];
    // Order dots count groups (steps that start together), not single steps
    const delays = [...new Set(seq.map((st) => st.delayMs))].sort((a, b) => a - b);
    for (const step of seq) {
      const stepAbility = COMBAT_ABILITIES[step.abilityId];
      if (!stepAbility) continue;
      const a = aimAngleRad + (step.angleDeg ?? 0) * (Math.PI / 180);
      const off = step.offsetPx ?? 0;
      const startAt = now + step.delayMs;
      const group = delays.indexOf(step.delayMs) + 1;
      this.pushEnemyTelegraph(stepAbility, casterId, x + Math.cos(a) * off, y + Math.sin(a) * off, a, startAt, this.enemyWindupMs(stepAbility, speedScale), group, surgeOf);
    }
  }

  /** Surge (#220): boss returns to its spawn point, goes immune and casts the beats in order. */
  private startSurge(enemy: CombatEnemyRuntime, now: number): void {
    const t = COMBAT_TUNING.dungeonRun.surge;
    const eligible = new Set<string>();
    for (const [conn, p] of this.players) if (!p.fainted) eligible.add(conn);
    const beats: string[] = [...SURGE_BEATS];
    if (eligible.size >= t.extraBeatAtPlayers) beats.push(SURGE_EXTRA_BEAT);
    this.telegraphs = this.telegraphs.filter((tg) => !(tg.casterIsEnemy && tg.casterId === enemy.id));
    enemy.x = enemy.homeX;
    enemy.y = enemy.homeY;
    enemy.vx = 0;
    enemy.vy = 0;
    enemy.surge = {
      x: enemy.homeX,
      y: enemy.homeY,
      startedAt: now,
      endsAt: now + t.leadInMs + beats.length * t.beatMs,
      aimRad: Math.random() * Math.PI * 2,
      beats,
      nextBeat: 0,
      eligible,
      hit: new Set(),
    };
    this.pushVfx({ kind: 'stagger', x: enemy.x, y: enemy.y - enemy.def.radius, label: 'SURGE', color: '#E69F00', targetId: enemy.id }, now);
  }

  /** Casts due beats; when the last beat is gone, rewards clean dodgers. Returns true if state changed. */
  /**
   * Moves an enemy up to maxStep toward (gx, gy) (#331): straight when the walk line at its radius is clear,
   * else along an A* path, repathed every repathMs or when the goal moves off the path end. No route that fits:
   * it holds. No progress: repath and side step after stuckMs, snap to a free cell after stuckSnapMs.
   * Returns true when the enemy moved.
   */
  private steerEnemy(enemy: CombatEnemyRuntime, gx: number, gy: number, maxStep: number, now: number): boolean {
    const tune = COMBAT_TUNING.enemy;
    const radius = enemy.def.radius;
    if (now - enemy.lastSteerAt > 250) this.resetProgress(enemy, now);
    enemy.lastSteerAt = now;
    const goal = this.steerGoal;
    goal.x = gx;
    goal.y = gy;

    let tx = gx;
    let ty = gy;
    if (hasWalkLine(this.roomId, enemy, goal, radius)) {
      if (enemy.path.length > 0) enemy.path = [];
    } else {
      const end = enemy.path[enemy.path.length - 1];
      const goalMoved = !end || Math.hypot(end.x - gx, end.y - gy) > NAV_CELL * 2;
      if ((goalMoved || now >= enemy.repathAt) && this.repathBudget > 0) {
        this.repathBudget -= 1;
        enemy.path = findBodyPath(this.roomId, enemy, goal, radius) ?? [];
        enemy.pathIdx = 0;
        // Random spread keeps a pack from repathing on the same tick
        enemy.repathAt = now + tune.repathMs * (0.75 + Math.random() * 0.5);
      }
      const path = enemy.path;
      // No route fits: a chaser holds rather than wedge itself; a returner walks straight (stuck recovery covers it)
      if (path.length === 0 && enemy.aiState !== 'return') return false;
      if (path.length > 0) {
        let wp = path[enemy.pathIdx]!;
        if (Math.hypot(wp.x - enemy.x, wp.y - enemy.y) < NAV_CELL / 2 && enemy.pathIdx < path.length - 1) {
          enemy.pathIdx += 1;
          wp = path[enemy.pathIdx]!;
        }
        if (enemy.pathIdx < path.length - 1 && hasWalkLine(this.roomId, enemy, path[enemy.pathIdx + 1]!, radius)) {
          enemy.pathIdx += 1;
          wp = path[enemy.pathIdx]!;
        }
        tx = wp.x;
        ty = wp.y;
      }
    }

    const dist = Math.hypot(tx - enemy.x, ty - enemy.y);
    if (dist < 0.1) return false;
    const step = Math.min(maxStep, dist);
    const dirX = (tx - enemy.x) / dist;
    const dirY = (ty - enemy.y) / dist;
    const prevX = enemy.x;
    const prevY = enemy.y;
    const moved = resolveCollisions(enemy.x + dirX * step, enemy.y + dirY * step, radius, this.roomId);
    enemy.x = moved.x;
    enemy.y = moved.y;

    enemy.progTried += step;
    if (Math.hypot(enemy.x - enemy.progX, enemy.y - enemy.progY) >= tune.stuckPx) {
      this.resetProgress(enemy, now);
    } else if (enemy.progTried >= tune.stuckPx * 2) {
      const stuckFor = now - enemy.progAt;
      if (stuckFor >= tune.stuckSnapMs) {
        const free = nearestFreePoint(this.roomId, enemy.x, enemy.y, radius);
        if (free) {
          enemy.x = free.x;
          enemy.y = free.y;
        }
        enemy.path = [];
        enemy.repathAt = 0;
        this.resetProgress(enemy, now);
      } else if (stuckFor >= tune.stuckMs && !enemy.stuckNudged) {
        enemy.stuckNudged = true;
        enemy.path = [];
        enemy.repathAt = 0;
        // Side step: perpendicular to the blocked heading, alternating by id parity
        const side = enemy.id.charCodeAt(enemy.id.length - 1) % 2 === 0 ? 1 : -1;
        const nudged = resolveCollisions(enemy.x - dirY * side * tune.stuckPx, enemy.y + dirX * side * tune.stuckPx, radius, this.roomId);
        enemy.x = nudged.x;
        enemy.y = nudged.y;
      }
    }
    return Math.abs(enemy.x - prevX) > 0.05 || Math.abs(enemy.y - prevY) > 0.05;
  }

  /**
   * Range-band goal for a ranged/disruptor chaser (#334), written to spacedGoalX/Y. With sight: a point at the
   * middle of the band along the line from the target (backs off or closes in), or false when already in the band.
   * Without sight: the nearest of repositionSamples band points around the target that sees it, re-picked every
   * repositionMs; none found -> close in on the target.
   */
  private spacingGoal(enemy: CombatEnemyRuntime, target: { x: number; y: number; dist: number }, sees: boolean, now: number): boolean {
    const tune = COMBAT_TUNING.enemy;
    const band = (tune.rangedMinPx + tune.rangedMaxPx) / 2;
    if (sees) {
      enemy.repoAt = 0;
      if (target.dist >= tune.rangedMinPx && target.dist <= tune.rangedMaxPx) return false;
      const d = target.dist || 1;
      this.spacedGoalX = target.x + ((enemy.x - target.x) / d) * band;
      this.spacedGoalY = target.y + ((enemy.y - target.y) / d) * band;
      return true;
    }
    if (now >= enemy.repoAt) {
      enemy.repoAt = now + tune.repositionMs;
      enemy.repoX = target.x;
      enemy.repoY = target.y;
      let best = Infinity;
      const n = Math.max(1, Math.round(tune.repositionSamples));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const px = target.x + Math.cos(a) * band;
        const py = target.y + Math.sin(a) * band;
        const fit = resolveCollisions(px, py, enemy.def.radius, this.roomId);
        if (Math.abs(fit.x - px) > 1 || Math.abs(fit.y - py) > 1) continue; // inside a wall or off the map
        if (!canSee(this.roomId, px, py, target.x, target.y)) continue;
        const dist = Math.hypot(px - enemy.x, py - enemy.y);
        if (dist < best) {
          best = dist;
          enemy.repoX = px;
          enemy.repoY = py;
        }
      }
    }
    this.spacedGoalX = enemy.repoX;
    this.spacedGoalY = enemy.repoY;
    return true;
  }

  /**
   * An enemy entering chase alerts calm neighbours in a ripple (#332); each of them then alerts its own.
   * A dungeon pack (#351) alerts as one at any range and never wakes another pack.
   */
  private alertPack(source: CombatEnemyRuntime, now: number): void {
    const tune = COMBAT_TUNING.enemy;
    let n = 0;
    for (const other of this.enemies.values()) {
      if (other === source || !other.alive || other.pendingAlertAt > 0) continue;
      if (other.aiState !== 'idle' && other.aiState !== 'return') continue;
      if (source.packId >= 0 || other.packId >= 0) {
        if (other.packId !== source.packId) continue;
      } else if (Math.hypot(other.x - source.x, other.y - source.y) > tune.packAlertRadiusPx) continue;
      other.pendingAlertAt = now + tune.packAlertDelayMs + tune.packAlertStaggerMs * n;
      n += 1;
    }
  }

  private resetProgress(enemy: CombatEnemyRuntime, now: number): void {
    enemy.progX = enemy.x;
    enemy.progY = enemy.y;
    enemy.progAt = now;
    enemy.progTried = 0;
    enemy.stuckNudged = false;
  }

  private stepSurge(enemy: CombatEnemyRuntime, now: number): boolean {
    const s = enemy.surge!;
    const t = COMBAT_TUNING.dungeonRun.surge;
    let changed = false;
    while (s.nextBeat < s.beats.length && now >= s.startedAt + t.leadInMs + s.nextBeat * t.beatMs) {
      const beat = COMBAT_ABILITIES[s.beats[s.nextBeat]!];
      const aim = s.aimRad + s.nextBeat * t.beatRotateDeg * (Math.PI / 180);
      // Never faster with difficulty: Surge wind-ups use the base tell and the walk-out floor
      if (beat) this.castSequence(beat, enemy.id, s.x, s.y, aim, now, 1, enemy.id);
      s.nextBeat++;
      changed = true;
    }
    if (now < s.endsAt || this.telegraphs.some((tg) => tg.surgeOf === enemy.id)) return changed;
    enemy.surge = null;
    enemy.nextCastAt = now + COMBAT_TUNING.enemy.bossInterruptDelayMs;
    enemy.nextHazardAt = now + COMBAT_TUNING.dungeonRun.roomEvents.bossHazardIntervalMs;
    let firstClean: string | null = null;
    for (const conn of s.eligible) {
      const p = this.players.get(conn);
      if (!p || p.fainted || s.hit.has(conn)) continue;
      firstClean ??= conn;
      this.exposeEnemy(enemy, conn, t.rewardMs, now);
    }
    // Free poise break for the clean dodgers (stun + interrupt); its own Exposed window is shorter, so the reward stands
    if (firstClean) this.breakEnemyPoise(enemy, now, firstClean);
    return true;
  }

  /** A Surge beat lands: share-of-max-HP damage, no snare; any hit voids that player's reward. */
  private resolveSurgeHit(
    boss: CombatEnemyRuntime,
    ability: AbilityDef,
    tg: ActiveTelegraphState,
    now: number,
    humans: HumanCombatPosition[]
  ): void {
    this.pushVfx({ kind: 'cast', x: tg.originX, y: tg.originY, visual: ability.visual, aimAngleRad: tg.aimAngleRad, radius: ability.radius, label: ability.name, color: boss.def.color, casterId: boss.id }, now);
    const pct = COMBAT_TUNING.dungeonRun.surge.hitMaxHpPct;
    for (const pos of humans) {
      const p = this.players.get(pos.connectionId);
      if (!p || p.fainted) continue;
      if (!isPointInAbilityShape(ability, tg.originX, tg.originY, tg.aimAngleRad, pos.x, pos.y, PLAYER_RADIUS)) continue;
      const evaded = this.applyDamageToPlayer(p, pos, Math.max(1, Math.round(p.maxHp * pct)), boss, now);
      if (!evaded) boss.surge?.hit.add(pos.connectionId);
    }
  }

  private pushEnemyTelegraph(
    ability: AbilityDef,
    casterId: string,
    originX: number,
    originY: number,
    aimAngleRad: number,
    startAt: number,
    windupMs: number,
    step?: number,
    surgeOf?: string
  ): ActiveTelegraphState {
    const tg: ActiveTelegraphState = {
      id: `tg-${++this.telegraphSeq}`,
      abilityId: ability.id,
      casterId,
      casterIsEnemy: true,
      shape: ability.shape,
      originX,
      originY,
      aimAngleRad,
      range: ability.range,
      radius: ability.radius,
      ...(ability.innerRadius !== undefined ? { innerRadius: ability.innerRadius } : {}),
      ...(ability.width !== undefined ? { width: ability.width } : {}),
      startedAt: startAt,
      resolvesAt: startAt + windupMs,
      visual: ability.visual,
      ...(step !== undefined ? { step } : {}),
      ...(surgeOf ? { surgeOf } : {}),
    };
    this.telegraphs.push(tg);
    return tg;
  }

  /**
   * Enemy push on a player (#223): away from the origin, or off the axis for lines; negative pulls.
   * Sweeps in short steps and stops at the first wall. Never pushes the downed or the push-immune.
   */
  private pushPlayer(
    target: CombatPlayerRuntime,
    pos: HumanCombatPosition,
    ability: AbilityDef,
    originX: number,
    originY: number,
    aimAngleRad: number,
    mult: number,
    now: number
  ): void {
    if (target.fainted || target.hp <= 0 || now < target.pushImmuneUntil) return;
    let dx: number;
    let dy: number;
    if (ability.shape === 'line') {
      const nx = -Math.sin(aimAngleRad);
      const ny = Math.cos(aimAngleRad);
      const side = (pos.x - originX) * nx + (pos.y - originY) * ny >= 0 ? 1 : -1;
      dx = nx * side;
      dy = ny * side;
    } else {
      dx = pos.x - originX;
      dy = pos.y - originY;
      const len = Math.hypot(dx, dy);
      if (len < 1) {
        dx = Math.cos(aimAngleRad);
        dy = Math.sin(aimAngleRad);
      } else {
        dx /= len;
        dy /= len;
      }
    }
    const dist = (ability.knockback ?? 0) * mult;
    if (dist === 0) return;
    const sign = dist < 0 ? -1 : 1;
    // A pull never overshoots the origin
    const total = sign < 0 && ability.shape !== 'line' ? Math.min(-dist, Math.max(0, Math.hypot(pos.x - originX, pos.y - originY) - PLAYER_RADIUS)) : Math.abs(dist);
    let x = pos.x;
    let y = pos.y;
    for (let moved = 0; moved < total; ) {
      const step = Math.min(PUSH_SWEEP_STEP_PX, total - moved);
      const tx = x + dx * sign * step;
      const ty = y + dy * sign * step;
      const r = resolveCollisions(tx, ty, PLAYER_RADIUS, this.roomId);
      if (Math.hypot(r.x - tx, r.y - ty) > 0.5) break;
      x = r.x;
      y = r.y;
      moved += step;
    }
    if (Math.hypot(x - pos.x, y - pos.y) < 1) return;
    target.pushImmuneUntil = now + COMBAT_TUNING.push.immuneMs;
    target.pendingStrike = null;
    target.chargingSince = null;
    target.chargeReadyAt = null;
    const durMs = COMBAT_TUNING.push.durMs;
    if (this.pushHuman) this.pushHuman(target.connectionId, x, y, durMs);
    else this.moveHuman(target.connectionId, x, y, pos.facing);
    pos.x = x;
    pos.y = y;
  }

  /** Hasted always, Berserk below its HP share: shorter tells (the walk-out floor still holds) */
  private affixTellMult(enemy: CombatEnemyRuntime): number {
    if (enemy.affixes.length === 0) return 1;
    const a = COMBAT_TUNING.dungeonRun.affixes;
    let m = 1;
    if (enemy.affixes.includes('hasted')) m *= a.hastedTellMult;
    if (enemy.affixes.includes('berserk') && enemy.hp < enemy.maxHp * a.berserkHpPct) m *= a.berserkTellMult;
    return m;
  }

  /** Player-targeted affix cadence: faster with more players, never more damage */
  private affixCadenceMs(baseMs: number): number {
    const c = COMBAT_TUNING.dungeonRun.affixes.partyCadence;
    const n = Math.max(1, this.getAliveDungeonPartyCount());
    return Math.round(baseMs * (c[Math.min(n, c.length) - 1] ?? 1));
  }

  /** Molten pools and Mortar shells (#222). Returns true if state changed. */
  private tickAffixes(enemy: CombatEnemyRuntime, now: number, humans: HumanCombatPosition[]): boolean {
    const a = COMBAT_TUNING.dungeonRun.affixes;
    let changed = false;
    if (enemy.moltenAt > 0 && now >= enemy.moltenAt) {
      enemy.moltenAt = now + a.moltenEveryMs;
      this.spawnHazardZone(enemy.x, enemy.y, a.moltenPoolRadiusPx, a.moltenPoolMs, now);
      changed = true;
    }
    if (enemy.jailerAt > 0 && now >= enemy.jailerAt) {
      enemy.jailerAt = now + this.affixCadenceMs(a.jailerEveryMs);
      // One root target per cast, never someone already rooted
      const free = humans.filter((h) => {
        const p = this.players.get(h.connectionId);
        return p && !p.fainted && p.rootUntil <= now;
      });
      const target = free[Math.floor(Math.random() * free.length)];
      if (target) {
        this.spawnEnvTelegraph('affix-jailer', target.x, target.y, 0, now);
        changed = true;
      }
    }
    if (enemy.affixes.includes('overcharged') && enemy.hp < enemy.maxHp && enemy.hp > enemy.maxHp * a.overchargeHpPct) {
      const d = a.partyRegenDelay;
      const n = Math.max(1, this.getAliveDungeonPartyCount());
      if (now - enemy.lastHitAt >= a.overchargeRegenMs * (d[Math.min(n, d.length) - 1] ?? 1)) {
        enemy.hp = enemy.maxHp;
        this.pushVfx({ kind: 'shield_block', x: enemy.x, y: enemy.y, value: 0, label: 'RECHARGED', color: OVERCHARGE_COLOR }, now);
        changed = true;
      }
    }
    if (enemy.mortarAt > 0 && now >= enemy.mortarAt) {
      enemy.mortarAt = now + this.affixCadenceMs(a.mortarEveryMs);
      const living = humans.filter((h) => !this.players.get(h.connectionId)?.fainted);
      const target = living[Math.floor(Math.random() * living.length)];
      if (target) {
        // First shell on the player, the rest around them
        for (let i = 0; i < a.mortarShells; i++) {
          const ang = Math.random() * Math.PI * 2;
          const r = i === 0 ? 0 : a.mortarSpreadPx;
          this.spawnEnvTelegraph('affix-mortar', target.x + Math.cos(ang) * r, target.y + Math.sin(ang) * r, 0, now);
        }
        changed = true;
      }
    }
    return changed;
  }

  private countAliveShieldAdds(enemy: CombatEnemyRuntime): number {
    let n = 0;
    for (const id of enemy.shieldAddIds) if (this.enemies.get(id)?.alive) n++;
    return n;
  }

  /** Room-wide hit from a shielded boss: damage x surviving adds (#217) */
  private castRally(enemy: CombatEnemyRuntime, adds: number, now: number): void {
    const ability = COMBAT_ABILITIES['boss-rally'];
    if (!ability) return;
    const ms = Math.max(minWindupMs(ability, COMBAT_TUNING.enemy.minTelegraphMs), ability.telegraphMs);
    this.telegraphs.push({
      id: `tg-${++this.telegraphSeq}`,
      abilityId: ability.id,
      casterId: enemy.id,
      casterIsEnemy: true,
      shape: ability.shape,
      originX: enemy.x,
      originY: enemy.y,
      aimAngleRad: 0,
      range: 0,
      radius: ability.radius,
      startedAt: now,
      resolvesAt: now + ms,
      visual: ability.visual,
      damageMult: adds,
    });
  }

  private isShielded(enemy: CombatEnemyRuntime): boolean {
    if (enemy.shieldAddIds.length === 0) return false;
    for (const id of enemy.shieldAddIds) if (this.enemies.get(id)?.alive) return true;
    enemy.shieldAddIds.length = 0;
    return false;
  }

  private syncEnemyPhase(enemy: CombatEnemyRuntime, now?: number): boolean {
    const hpPct = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 1;
    let nextPhaseIdx = 0;
    let lowestThreshold = Infinity;
    for (let i = 0; i < enemy.def.phases.length; i++) {
      const phase = enemy.def.phases[i]!;
      if (hpPct <= phase.hpPercentThreshold && phase.hpPercentThreshold <= lowestThreshold) {
        lowestThreshold = phase.hpPercentThreshold;
        nextPhaseIdx = i;
      }
    }
    if (nextPhaseIdx !== enemy.phaseIndex) {
      const increased = nextPhaseIdx > enemy.phaseIndex;
      enemy.phaseIndex = nextPhaseIdx;
      enemy.patternIndex = 0;
      if (
        increased &&
        now !== undefined &&
        now > 0 &&
        (enemy.def.kind === 'miniboss' || enemy.def.kind === 'boss')
      ) {
        this.spawnPickup('heart', enemy.x, enemy.y, 0.4, 34, COMBAT_TUNING.global.heartHeal, now);
        this.spawnPickup('heart', enemy.x, enemy.y, Math.PI + 0.4, 34, COMBAT_TUNING.global.heartHeal, now);
      }
      const phase = enemy.def.phases[nextPhaseIdx];
      if (increased && now !== undefined && this.run && phase) {
        const adds = phase.addWave ? this.run.spawnPhaseAdds(phase.addWave, now) : [];
        if (phase.shieldUntilAddsDead) enemy.shieldAddIds = adds;
        const addTimerMs = COMBAT_TUNING.dungeonRun.roomEvents.bossAddTimerMs;
        enemy.addTimerAt = phase.shieldUntilAddsDead && adds.length > 0 && addTimerMs > 0 ? now + addTimerMs : 0;
        enemy.nextHazardAt = now + COMBAT_TUNING.dungeonRun.roomEvents.bossHazardIntervalMs;
        if (phase.surge) this.startSurge(enemy, now);
      }
      return true;
    }
    return false;
  }

  private handleEnemyDefeated(enemy: CombatEnemyRuntime, now: number): void {
    const killer = enemy.lastHitBy ? this.runStats(enemy.lastHitBy) : null;
    if (killer) killer.kills++;
    this.run?.addShardsForKill(enemy.def.kind);
    this.run?.noteKill();
    if (this.run?.lifecycle === 'ACTIVE' && this.run.room.mutatorId === 'volatile') {
      const m = COMBAT_TUNING.dungeonRun.mutators;
      this.spawnHazardZone(enemy.x, enemy.y, m.volatilePoolRadiusPx, m.volatilePoolMs, now);
    }
    if (enemy.affixes.length > 0 && this.run?.lifecycle === 'ACTIVE') {
      // Death effects (#222): Volatile blast, Splitter adds; score per affix
      if (enemy.affixes.includes('volatile')) this.spawnEnvTelegraph('affix-volatile', enemy.x, enemy.y, 0, now);
      if (enemy.affixes.includes('splitter')) this.run.spawnSplit({ x: enemy.x, y: enemy.y }, COMBAT_TUNING.dungeonRun.affixes.splitCount, now);
      this.run.noteAffixedKill(enemy.affixes.length);
      enemy.affixes = [];
    }
    enemy.lastHitBy = null;
    enemy.alive = false;
    enemy.hp = 0;
    enemy.vx = 0;
    enemy.vy = 0;
    enemy.aggroUntil = 0;
    // Dungeon waves never respawn; the run spawns the next one
    enemy.respawnAt = !this.dungeonConfig && enemy.def.respawnMs > 0 ? now + enemy.def.respawnMs : 0;
    enemy.stunUntil = 0;
    enemy.poise = 0;
    enemy.staggerImmuneUntil = 0;
    enemy.snareUntil = 0;
    enemy.snareAmount = 0;
    enemy.markedUntil = 0;
    this.clearFrostAndTaunt(enemy);
    this.telegraphs = this.telegraphs.filter(
      (t) => !(t.casterIsEnemy && t.casterId === enemy.id)
    );

    // Spiral Knights Heart & Crystal drops
    if (enemy.def.kind === 'critter') {
      let anyWounded = false;
      for (const p of this.players.values()) {
        if (!p.fainted && p.hp < p.maxHp * 0.8) {
          anyWounded = true;
          break;
        }
      }
      if (anyWounded || this.random() < 0.5) {
        this.spawnPickup('heart', enemy.x, enemy.y, -0.7, 24, COMBAT_TUNING.global.heartHeal, now);
      }
      this.spawnPickup('crystal', enemy.x, enemy.y, 1.9, 26, 2, now);
    } else {
      // Miniboss & Boss pop 2 Heart pickups on defeat
      this.spawnPickup('heart', enemy.x, enemy.y, 0.3, 34, COMBAT_TUNING.global.heartHeal, now);
      this.spawnPickup('heart', enemy.x, enemy.y, Math.PI + 0.3, 34, COMBAT_TUNING.global.heartHeal, now);
    }

    const taggedEntries = Array.from(enemy.taggedUsers.entries());
    enemy.taggedUsers.clear();
    enemy.exposedUntil.clear();

    for (const [userId, taggedStance] of taggedEntries) {
      let currentStance: StanceId = taggedStance;
      for (const p of this.players.values()) {
        if (p.userId === userId) {
          currentStance = getLoadoutStance(p.loadout);
          break;
        }
      }
      this.onEnemyDefeatedReward(
        userId,
        enemy.def.rewardSunbeams,
        enemy.def.name,
        enemy.def.masteryXp,
        currentStance
      );
    }
  }

  private pushVfx(
    event: Omit<CombatVfxEvent, 'id' | 'timestamp'>,
    now: number
  ): void {
    this.pendingVfx.push({
      ...event,
      id: `vfx-${++this.vfxSeq}`,
      timestamp: now,
    });
  }

  private flushBroadcasts(now: number, forceState: boolean): void {
    if (this.pendingVfx.length > 0) {
      this.refreshVisionCulling(now);
      const raw = this.pendingVfx.splice(0);
      const events =
        this.culledEnemyIds.size > 0
          ? raw.filter((e) => !(e.casterId && this.culledEnemyIds.has(e.casterId)))
          : raw;
      if (events.length > 0) {
        this.broadcast({ type: 'combat_vfx', events });
      }
    }
    if (forceState || now - this.lastBroadcastAt >= SNAPSHOT_INTERVAL_MS) {
      this.lastBroadcastAt = now;
      this.broadcast({ type: 'combat_state', state: this.getSnapshot(now) });
    }
  }
}
