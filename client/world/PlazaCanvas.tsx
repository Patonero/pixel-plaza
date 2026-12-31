import { useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import { serverNow } from '../serverClock';
import type {
  BrewCompletedEvent,
  BrewStationState,
  JamNoteEvent,
} from '@shared/activities';
import { getClubGrid, type ClubLoungeState } from '@shared/clubs';
import { LOFT_GRID, LOFT_TILE, validateGridLayout, type GridLayoutItem, type LoftState } from '@shared/lofts';
import { FISHING_LUCK_RADIUS } from '@shared/codex';
import {
  AXE_COMBO_STEPS,
  BOMB_CONFIG,
  COMBAT_STANCES,
  GLAIVE_COMBO_STEPS,
  HAMMER_COMBO_STEPS,
  SHIELD_CONFIG,
  STAFF_CONFIG,
  SWORD_COMBO_STEPS,
  WEAPON_ABILITIES,
  computeCombatStats,
  createDefaultCombatBuild,
  getCombatGearDef,
  getWeaponArchetype,
  type AbilitySlot,
  type CombatBuild,
  type CombatEnemyState,
  type CombatPlayerState,
  type CombatSnapshotState,
  type CombatVfxEvent,
  type StanceId,
} from '@shared/combat';
import {
  COMBAT_TUNING,
  getAxeStepRecoveryMs,
  getGlaiveStepRecoveryMs,
  getGlaiveDashAttackWindowMs,
  getGlaiveDashRecoveryMs,
  getHammerDashAttackWindowMs,
  getHammerRamRecoveryMs,
  getHammerStepRecoveryMs,
  getStepWindupMs,
  pickAbilityTarget,
  getBombPlaceCooldownMs,
  getChargeRecoveryMs,
  getHasteFactor,
  getShotCooldownMs,
  getStaffShotCooldownMs,
  getSwordStepRecoveryMs,
  getWeaponAbilityTimings,
  getWeaponChargeTimeMs,
  getRunBuffMult,
} from '@shared/combatTuning';
import { TREAT_DEFS, getHeldLightBonusPx, getPocketItemDef } from '@shared/economy';
import type {
  SketchSessionState,
  TabletopSessionState,
  TileFlipState,
} from '@shared/minigames';
import type {
  ChatScope,
  Direction,
  MarketStallState,
  PlayerState,
  TreatGiftEvent,
  WorldPing,
} from '@shared/protocol';
import type { LiveEntityCoord } from '../hooks/usePlazaSocket';
import { decorCollider } from '@shared/decor';
import {
  AUTO_SPRINT_OOC_MS,
  PLAYER_RADIUS,
  NPC_INTERACT_RANGE,
  PLAYER_SPEED,
  PROXIMITY_CHAT_RADIUS,
  computeAutoSprintMult,
  findPath,
  findTriggeredPortal,
  getDungeonArena,
  isCampfireLit,
  getRoomDefinition,
  getRoomSize,
  resolveCollisions,
  resolveRoomTemplateId,
  setBrokenDecor,
  type InteractiveProp,
  type RoomId,
  type WorldPoint,
} from '@shared/world';
import { soundEngine } from '../audio/chimes';
import { maskChatCached } from '../socialSettings';
import { roundRectPath, vectorToDirection } from './canvasUtils';
import { createCombatJuice, type CombatJuiceController } from './combatJuice';
import { drawAvatarSprite, type AvatarCombatAnim } from './drawAvatar';
import {
  drawCombatForeground,
  drawCombatGround,
  getChargeAccent,
  type LocalChargeOverlayState,
  type LocalShieldOverlayState,
} from './drawCombat';
import {
  drawFishingLineAndBobber,
  drawMarketStallCounter,
  drawMarketStallSign,
  drawRoomForegroundEffects,
  drawRoomGround,
  type DrawPlazaOptions,
} from './drawPlaza';
import type { LoftDrawView } from './drawLoft';
import { drawDungeonLighting } from './drawLighting';
import { drawOffscreenAttackerArrows } from './drawEdgeArrows';
import { drawWorldPings } from './drawPings';
import { clearEnemyGhosts, drawEnemyGhosts, hiddenEnemies, updateHiddenEntities } from './enemyVisibility';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_STORAGE_KEY,
  cameraOffset,
  clampCameraAxis,
  clampZoom,
  screenToWorldAxis,
  worldToScreenAxis,
} from './camera';
import { buildLoftCandidate, findLoftItemAt, snapLoftCell, type LoftPlacing } from './loftEdit';


// Dev frame-time readout (#311): `?perf` shows ms per frame (1 s average and worst). Read at load, before App rewrites the URL.
const SHOW_PERF = (() => {
  if (typeof window === 'undefined') return false;
  if (new URLSearchParams(window.location.search).has('perf')) sessionStorage.setItem('pp_perf', '1');
  return sessionStorage.getItem('pp_perf') === '1'; // survives reloads in this tab
})();
export { NPC_INTERACT_RANGE };
// Reused per frame: flat [x, y, ...] light positions for the dungeon overlay
const lightBuf: number[] = [];
const lightBonusBuf: number[] = [];
const EMPTY_PINGS: readonly WorldPing[] = [];
export const NPC_DIALOGUE_DISMISS_RANGE = 115;

const LEAP_SLAM_DIST = WEAPON_ABILITIES['leap-slam']?.dashDistance ?? 160;
const LEAP_ANIM_MS = 250;
const LEAP_HOP_PX = 26;
const VAULT_ANIM_MS = WEAPON_ABILITIES['pole-vault']?.durationMs ?? 350;
const VAULT_HOP_PX = 40;
// Forced server reconcile after a leap/vault may move the player this far
const LEAP_SMOOTH_DIST = Math.max(LEAP_SLAM_DIST, WEAPON_ABILITIES['pole-vault']?.dashDistance ?? 170);

export interface LocalCombatHudState {
  chargeProgress: number;
  chargeReady: boolean;
  shieldActive: boolean;
  comboStep: 0 | 1 | 2 | 3;
}

interface PlazaCanvasProps {
  roomId: string;
  /** DEEPWAYS flag allows this player: shows the Deepway Gate (#389) */
  deepways?: boolean;
  chatScope?: ChatScope;
  players: PlayerState[];
  liveCoordsRef?: RefObject<Map<string, LiveEntityCoord>>;
  selfId: string | null;
  selectedTargetId?: string | null;
  activeNpcDialogueId?: string | null;
  mutedPlayerIds?: ReadonlySet<string>;
  languageFilter?: boolean;
  followTargetId?: string | null;
  celebrationEndsAt?: number | null;
  treatEvents?: readonly TreatGiftEvent[];
  stalls?: readonly MarketStallState[];
  brews?: readonly BrewStationState[];
  brewEvents?: readonly BrewCompletedEvent[];
  jamNotes?: readonly JamNoteEvent[];
  tabletops?: readonly TabletopSessionState[];
  sketch?: SketchSessionState | null;
  tileFlip?: TileFlipState | null;
  combatState?: CombatSnapshotState | null;
  combatVfx?: readonly CombatVfxEvent[];
  combatStateRef?: MutableRefObject<CombatSnapshotState | null>;
  combatVfxRef?: MutableRefObject<CombatVfxEvent[]>;
  pingsRef?: MutableRefObject<WorldPing[]>;
  onPing?: (x: number, y: number, kind?: 'alert' | 'enemy', targetId?: string) => void;
  clubLounge?: ClubLoungeState | null;
  loft?: LoftState | null;
  loftEditing?: boolean;
  loftPlacing?: LoftPlacing | null;
  /** Edit-mode click; return true to consume it (no click-to-walk) */
  onLoftClick?: (worldX: number, worldY: number) => boolean;
  aimRef?: RefObject<{ x: number; y: number }>;
  jamMode?: boolean;
  availableErrandNpcIds?: ReadonlySet<string>;
  activeErrandNpcId?: string | null;
  previewMode?: boolean;
  sitRequest?: { x: number; y: number; facing: Direction; nonce: number } | null;
  walkToNpcRequest?: { npcId: string; nonce: number } | null;
  onMove: (x: number, y: number, facing: Direction, seated?: boolean) => void;
  onSwitchRoom: (roomId: RoomId, spawn?: { x: number; y: number }) => void;
  onSelectPlayer?: (player: PlayerState | null) => void;
  onSelectStall?: (stall: MarketStallState) => void;
  onInteractNpc?: (npc: PlayerState) => void;
  onCloseNpcDialogue?: () => void;
  onContextMenuPlayer?: (player: PlayerState, clientX: number, clientY: number) => void;
  onStopFollow?: () => void;
  onNearbyPropChange?: (prop: InteractiveProp | null) => void;
  onNearbyNpcChange?: (npc: PlayerState | null) => void;
  onPropInteract?: (prop: InteractiveProp) => void;
  onFirstMove?: () => void;
  onCombatDodge?: (dirX: number, dirY: number) => void;
  /** Hold E on a downed ally to channel a revive; null stops (#189) */
  onReviveChannel?: (targetId: string | null) => void;
  onCombatAttack?: (aimX: number, aimY: number, castNonce?: string) => void;
  onCombatChargeStart?: (aimX: number, aimY: number) => void;
  onCombatChargeRelease?: (aimX: number, aimY: number, castNonce?: string) => void;
  onCombatChargeCancel?: () => void;
  onCombatShield?: (active: boolean, aimX?: number, aimY?: number) => void;
  onCombatSwitchStance?: (stance: StanceId) => void;
  combatBuild?: CombatBuild | null;
  onCombatCastAbility?: (slot: AbilitySlot, aimX: number, aimY: number, castNonce?: string) => void;
  onLocalCombatHudUpdate?: (localHud: LocalCombatHudState) => void;
}

interface RenderEntity {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  facing: Direction;
  walkPhase: number;
  isMoving: boolean;
  seated: boolean;
}

interface ClickRipple {
  x: number;
  y: number;
  createdAt: number;
}

const PREVIEW_NPCS: PlayerState[] = [
  { id: 'preview-milo', username: 'Milo', provider: 'npc', avatarId: 'mochi', x: 285, y: 195, facing: 'down' },
  { id: 'preview-pip', username: 'Pip', provider: 'npc', avatarId: 'sprout', x: 745, y: 320, facing: 'left' },
  { id: 'preview-nova', username: 'Nova', provider: 'npc', avatarId: 'cosmo', x: 335, y: 615, facing: 'left' },
  { id: 'preview-pixel', username: 'Pixel', provider: 'npc', avatarId: 'pixel', x: 920, y: 625, facing: 'up' },
];

const MOVE_KEYS = new Set([
  'w',
  'a',
  's',
  'd',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
]);

const EMPTY_COMBAT_VFX: readonly CombatVfxEvent[] = [];
const COMBAT_WORLD_PROP_KINDS = new Set(['dungeon_gate', 'deepway_gate', 'dungeon_campfire', 'dungeon_merchant', 'dungeon_shrine', 'armory']);
const COMBAT_WORLD_PROP_CLICK_RADIUS_SQ = 48 * 48;
const INPUT_BUFFER_WINDOW_MS = 120;
const IMPULSE_DECAY_RATE = 14;
const LOCAL_VFX_MAX_AGE_MS = 700;
const DEFAULT_COMBAT_BUILD = createDefaultCombatBuild();
// Local Q/R cooldown only bridges the gap until the snapshot carries the server value
const LOCAL_ABILITY_CD_GRACE_MS = 400;

export function isTypingInField(): boolean {
  const active = document.activeElement;
  if (!active) return false;
  const tag = active.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || (active as HTMLElement).isContentEditable;
}


// Edge arrow inset from the viewport border, and its size (#168)
const EDGE_ARROW_INSET = 26;
const EDGE_ARROW_SIZE = 9;

/** Arrow on the viewport edge pointing at an off-screen screen point; nothing when the point is visible. */
function drawEdgeArrow(ctx: CanvasRenderingContext2D, viewW: number, viewH: number, sx: number, sy: number, color: string): void {
  if (sx >= 0 && sx <= viewW && sy >= 0 && sy <= viewH) return;
  const cx = viewW / 2;
  const cy = viewH / 2;
  const angle = Math.atan2(sy - cy, sx - cx);
  // Scale the centre-to-target ray onto the inset rectangle
  const hx = cx - EDGE_ARROW_INSET;
  const hy = cy - EDGE_ARROW_INSET;
  const k = Math.min(hx / Math.max(1e-6, Math.abs(sx - cx)), hy / Math.max(1e-6, Math.abs(sy - cy)));
  ctx.save();
  ctx.translate(cx + (sx - cx) * k, cy + (sy - cy) * k);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(EDGE_ARROW_SIZE, 0);
  ctx.lineTo(-EDGE_ARROW_SIZE * 0.7, -EDGE_ARROW_SIZE * 0.75);
  ctx.lineTo(-EDGE_ARROW_SIZE * 0.7, EDGE_ARROW_SIZE * 0.75);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.85)';
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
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

function drawCombatAimReticle(
  ctx: CanvasRenderingContext2D,
  selfX: number,
  selfY: number,
  aimX: number,
  aimY: number,
  accentColor: string,
  hoveringEnemy: boolean,
  charging: boolean,
  chargeReady: boolean,
  now: number
): void {
  const aimAngle = Math.atan2(aimY - selfY, aimX - selfX);

  // 1. Subtle 360-degree directional aim ring & forward chevron around player
  ctx.save();
  ctx.translate(selfX, selfY + 4);
  ctx.strokeStyle = chargeReady
    ? 'rgba(253, 224, 71, 0.72)'
    : 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 26, aimAngle - 0.55, aimAngle + 0.55);
  ctx.stroke();

  ctx.rotate(aimAngle);
  ctx.fillStyle = chargeReady ? '#fde047' : accentColor;
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.moveTo(32, 0);
  ctx.lineTo(25.5, -4);
  ctx.lineTo(27.2, 0);
  ctx.lineTo(25.5, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 2. Crisp 360-degree crosshair reticle at cursor (visible even over enemies!)
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.012);
  const ringR = hoveringEnemy ? 8.5 + pulse * 1.4 : charging ? 7.5 + pulse * 1.2 : 9.5;
  const tickInner = ringR + 2;
  const tickOuter = ringR + (hoveringEnemy ? 6.5 : 5);
  const reticleColor = hoveringEnemy
    ? '#fb7185'
    : chargeReady
      ? '#fde047'
      : accentColor;

  ctx.save();
  ctx.translate(aimX, aimY);
  if (charging) {
    ctx.rotate(now * 0.004);
  }

  // Dark contrast halo for crisp readability on bright & dark floors alike
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.arc(0, 0, ringR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = reticleColor;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, ringR, 0, Math.PI * 2);
  ctx.stroke();

  // 4 directional ticks
  ctx.beginPath();
  ctx.moveTo(tickInner, 0);
  ctx.lineTo(tickOuter, 0);
  ctx.moveTo(-tickInner, 0);
  ctx.lineTo(-tickOuter, 0);
  ctx.moveTo(0, tickInner);
  ctx.lineTo(0, tickOuter);
  ctx.moveTo(0, -tickInner);
  ctx.lineTo(0, -tickOuter);
  ctx.stroke();

  // Crisp center pip
  ctx.fillStyle = hoveringEnemy ? '#fef08a' : '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, hoveringEnemy ? 2.2 : 1.7, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function PlazaCanvas(props: PlazaCanvasProps) {
  const { previewMode = false } = props;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const clubLoungeRef = useRef<ClubLoungeState | null>(props.clubLounge ?? null);
  clubLoungeRef.current = props.clubLounge ?? null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const entities = new Map<string, RenderEntity>();
    const getPlayerPos = (playerId: string) => entities.get(playerId);
    const drawOptions: DrawPlazaOptions = { getPlayerPos };
    const loftView: LoftDrawView = {
      grid: LOFT_GRID,
      layout: [],
      editing: false,
      hoveredIndex: -1,
      liftedIndex: -1,
      ghostItemId: null,
      ghostGx: 0,
      ghostGy: 0,
      ghostRot: 0,
      ghostValid: false,
    };
    // Ghost validity re-runs only when the pointer, held item or layout changes
    let ghostKeyHover: WorldPoint | null = null;
    let ghostKeyPlacing: LoftPlacing | null = null;
    let ghostKeyLayout: readonly GridLayoutItem[] | null = null;
    const pressedKeys = new Set<string>();
    const ripples: ClickRipple[] = [];
    // Allocation-free pottery/dust burst buffer for 1-HP destructible decor
    const POTTERY_MAX = 48;
    const POTTERY_SHARD_COLORS = ['#b45309', '#92400e', '#d97706', '#78350f'] as const;
    const POTTERY_DUST_COLORS = ['#d6d3d1', '#a8a29e'] as const;
    const ppX = new Float32Array(POTTERY_MAX);
    const ppY = new Float32Array(POTTERY_MAX);
    const ppVx = new Float32Array(POTTERY_MAX);
    const ppVy = new Float32Array(POTTERY_MAX);
    const ppAge = new Float32Array(POTTERY_MAX);
    const ppLife = new Float32Array(POTTERY_MAX);
    const ppSize = new Float32Array(POTTERY_MAX);
    const ppKind = new Uint8Array(POTTERY_MAX); // 0 = clay shard, 1 = dust puff
    const ppColor: string[] = new Array<string>(POTTERY_MAX).fill('#b45309');
    let ppCursor = 0;
    let ppActive = 0;
    const seenBrokenDecor = new Set<string>();
    const spawnPotteryBurst = (cx: number, cy: number) => {
      for (let i = 0; i < 10; i++) {
        const idx = ppCursor;
        ppCursor = (idx + 1) % POTTERY_MAX;
        if (ppLife[idx]! <= 0) ppActive++;
        const a = (i / 10) * Math.PI * 2 + (i % 3) * 0.18;
        const spd = 75 + (i % 4) * 32;
        ppX[idx] = cx + Math.cos(a) * 6;
        ppY[idx] = cy + Math.sin(a) * 6;
        ppVx[idx] = Math.cos(a) * spd;
        ppVy[idx] = Math.sin(a) * spd - 45;
        ppAge[idx] = 0;
        ppLife[idx] = 320 + (i % 3) * 80;
        ppSize[idx] = 3.2 + (i % 3) * 1.2;
        ppKind[idx] = 0;
        ppColor[idx] = POTTERY_SHARD_COLORS[i % POTTERY_SHARD_COLORS.length]!;
      }
      for (let i = 0; i < 5; i++) {
        const idx = ppCursor;
        ppCursor = (idx + 1) % POTTERY_MAX;
        if (ppLife[idx]! <= 0) ppActive++;
        const a = (i / 5) * Math.PI * 2 + 0.3;
        const spd = 28 + (i % 3) * 18;
        ppX[idx] = cx + Math.cos(a) * 8;
        ppY[idx] = cy + 4 + Math.sin(a) * 6;
        ppVx[idx] = Math.cos(a) * spd;
        ppVy[idx] = Math.sin(a) * spd - 14;
        ppAge[idx] = 0;
        ppLife[idx] = 360 + (i % 2) * 110;
        ppSize[idx] = 5.5 + (i % 3) * 1.8;
        ppKind[idx] = 1;
        ppColor[idx] = POTTERY_DUST_COLORS[i % POTTERY_DUST_COLORS.length]!;
      }
    };
    const spawnSprintDust = (cx: number, cy: number) => {
      const idx = ppCursor;
      ppCursor = (idx + 1) % POTTERY_MAX;
      if (ppLife[idx]! <= 0) ppActive++;
      ppX[idx] = cx + (Math.random() - 0.5) * 8;
      ppY[idx] = cy + 12;
      ppVx[idx] = (Math.random() - 0.5) * 18;
      ppVy[idx] = -10 - Math.random() * 12;
      ppAge[idx] = 0;
      ppLife[idx] = 280;
      ppSize[idx] = 3.2 + Math.random() * 1.4;
      ppKind[idx] = 1;
      ppColor[idx] = 'rgba(226, 232, 240, 0.75)';
    };
    let continuousMoveMs = 0;
    let sprintDustCooldownMs = 0;
    const clearPotteryBurst = () => {
      ppLife.fill(0);
      ppActive = 0;
      continuousMoveMs = 0;
      sprintDustCooldownMs = 0;
    };
    const camera = { x: 600, y: 400 };
    const juice: CombatJuiceController = createCombatJuice();
    const localVfx: CombatVfxEvent[] = [];
    const mergedVfx: CombatVfxEvent[] = [];
    const liveIds = new Set<string>();
    const sortedPlayers: PlayerState[] = [];
    const combatPlayerMap = new Map<string, CombatPlayerState>();
    const selfCombatAnim: AvatarCombatAnim = {
      weapon: 'sword',
      aimAngleRad: 0,
      attackPhase: 0,
      windup: 0,
      comboStep: 0,
      lungePx: 0,
      chargeProgress: 0,
      shieldActive: false,
      weaponTrailColor: null,
      heat: 0,
    };
    const remoteCombatAnim: AvatarCombatAnim = {
      weapon: 'sword',
      aimAngleRad: 0,
      attackPhase: 0,
      windup: 0,
      comboStep: 0,
      lungePx: 0,
      chargeProgress: 0,
      shieldActive: false,
      weaponTrailColor: null,
      heat: 0,
    };
    const localChargeOverlay: LocalChargeOverlayState = {
      progress: 0,
      ready: false,
      aimAngleRad: 0,
      x: 0,
      y: 0,
      color: '#fbbf24',
    };
    const localShieldOverlay: LocalShieldOverlayState = {
      active: false,
      hp: 60,
      maxHp: 60,
      broken: false,
      x: 0,
      y: 0,
      pulseUntil: 0,
    };
    const localCombat = {
      lmbHeld: false,
      lmbDownAt: 0,
      charging: false,
      chargeStartedAt: 0,
      chargeDurationMs: 850,
      chargeProgress: 0,
      chargeReady: false,
      chargeReadyFired: false,
      rmbHeld: false,
      shiftHeld: false,
      shieldActive: false,
      shieldPulseUntil: 0,
      comboStep: 0 as 0 | 1 | 2 | 3,
      comboExpiresAt: 0,
      actionLockUntil: 0,
      rootUntil: 0,
      shieldLagUntil: 0,
      bufferedAttackUntil: 0,
      swingStartedAt: 0, // strike start; the windup runs before it
      swingDurationMs: 0,
      swingWindupMs: 0,
      pendingStrikeTimer: 0,
      pendingStrikeNonce: '',
      swingAimAngle: 0,
      swingComboStep: 0 as 0 | 1 | 2 | 3 | 4 | 5,
      swingLungePx: 0,
      localDodgeReadyAt: 0,
      dodgeUntil: 0,
      // Glaive: a primary attack within getGlaiveDashAttackWindowMs() of this is a Sliding-Grip Lunge
      dodgeStartedAt: Number.NEGATIVE_INFINITY,
      impulseVx: 0,
      impulseVy: 0,
      predictedStance: null as StanceId | null,
      predictedStanceUntil: 0,
      lastSwapAt: Number.NEGATIVE_INFINITY,
      abilityDashUntil: 0,
      leapStartedAt: Number.NEGATIVE_INFINITY,
      leapAnimMs: LEAP_ANIM_MS,
      leapHopPx: LEAP_HOP_PX,
      nonceSeq: 0,
      lastHudChargePct: -1,
      lastHudChargeReady: false,
      lastHudShield: false,
      lastHudCombo: 0 as 0 | 1 | 2 | 3,
      lastHudPushAt: 0,
    };
    // Q/R cooldown ends (wall-clock) per weapon: last value seen in a snapshot, and local prediction
    const abilityCdSeen = new Map<StanceId, [number, number]>();
    const abilityCdLocal = new Map<StanceId, [number, number]>();
    const getAbilityCd = (map: Map<StanceId, [number, number]>, stance: StanceId) => {
      let cd = map.get(stance);
      if (!cd) {
        cd = [0, 0];
        map.set(stance, cd);
      }
      return cd;
    };
    const recordSeenAbilityCd = (selfCombat: CombatPlayerState | null) => {
      if (!selfCombat) return;
      const seen = getAbilityCd(abilityCdSeen, selfCombat.stance);
      seen[0] = selfCombat.abilityCooldownEndsAt[0];
      seen[1] = selfCombat.abilityCooldownEndsAt[1];
    };
    const getSelfBuild = (): CombatBuild => propsRef.current.combatBuild ?? DEFAULT_COMBAT_BUILD;
    let viewW = window.innerWidth;
    let viewH = window.innerHeight;
    let dpr = window.devicePixelRatio || 1;
    let waypoints: WorldPoint[] = [];
    let hoverWorld: WorldPoint | null = null;
    let lastPointerClient: { x: number; y: number } | null = null;
    let lastSendTime = 0;
    let portalCooldownUntil = performance.now() + 900;
    let lastRoomId: string = propsRef.current.roomId;
    let lastTemplateId = resolveRoomTemplateId(lastRoomId);
    // Snap (not pan) the camera onto the player after join or a room switch
    let cameraSnapPending = true;
    let lastNearbyPropId: string | null = null;
    let lastNearbyNpcId: string | null = null;
    let lastHandledSitNonce = -1;
    let lastHandledWalkNpcNonce = -1;
    let pendingNpcInteractId: string | null = null;
    let pendingNpcRepathed = false;
    let pendingPropInteractId: string | null = null;
    let pendingStallMatId: string | null = null;
    let lastCursor = '';
    let lastReconcileNonce = 0;
    // Enemy push slide (#223): eased from where the push found us to the server's landing point
    const pushSlide = { fromX: 0, fromY: 0, toX: 0, toY: 0, startedAt: 0, durMs: 0 };
    let hasMovedOnce = false;
    let animId = 0;
    let lastFrameTime = performance.now();
    let zoomTarget = 1;
    if (!previewMode) {
      try {
        zoomTarget = clampZoom(Number(window.localStorage.getItem(ZOOM_STORAGE_KEY) ?? 1));
      } catch {
        // storage blocked: keep default zoom
      }
    }
    let zoom = zoomTarget;
    // Unsnapped accumulator so small trackpad deltas can leave the 1x detent
    let zoomRaw = zoomTarget;
    let zoomSaveTimer = 0;
    const scaleZoom = (factor: number) => {
      zoomRaw = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoomRaw * factor));
      zoomTarget = clampZoom(zoomRaw);
      window.clearTimeout(zoomSaveTimer);
      zoomSaveTimer = window.setTimeout(() => {
        try {
          window.localStorage.setItem(ZOOM_STORAGE_KEY, String(zoomTarget));
        } catch {
          // storage blocked: zoom stays for this session only
        }
      }, 300);
    };

    const getOffset = () => ({
      offsetX: cameraOffset(viewW, camera.x, zoom),
      offsetY: cameraOffset(viewH, camera.y, zoom),
    });

    const screenToWorld = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const { offsetX, offsetY } = getOffset();
      return {
        x: screenToWorldAxis(clientX - rect.left, offsetX, zoom),
        y: screenToWorldAxis(clientY - rect.top, offsetY, zoom),
      };
    };

    // e2e camera hook (#167): world -> page coords, so tests never assume the room fits the viewport
    (window as unknown as { __plazaCamera?: unknown }).__plazaCamera = {
      worldToScreen: (x: number, y: number) => {
        const rect = canvas.getBoundingClientRect();
        const { offsetX, offsetY } = getOffset();
        return { x: rect.left + worldToScreenAxis(x, offsetX, zoom), y: rect.top + worldToScreenAxis(y, offsetY, zoom) };
      },
    };

    let reviveHeldTarget: string | null = null;
    const stopReviveHold = () => {
      if (!reviveHeldTarget) return;
      reviveHeldTarget = null;
      propsRef.current.onReviveChannel?.(null);
    };
    /** Nearest downed ally within the revive radius, or null (#189) */
    const findDownedAllyInReach = (cur: PlazaCanvasProps): string | null => {
      const combat = getActiveCombatState(cur);
      const selfEnt = cur.selfId ? entities.get(cur.selfId) : null;
      if (!combat || !selfEnt) return null;
      if (combat.players.find((p) => p.connectionId === cur.selfId)?.fainted) return null;
      let best: string | null = null;
      let bestSq = COMBAT_TUNING.dungeonRun.reviveRadiusPx ** 2;
      for (const cp of combat.players) {
        if (!cp.fainted || cp.connectionId === cur.selfId) continue;
        const ent = entities.get(cp.connectionId);
        if (!ent) continue;
        const d = (ent.x - selfEnt.x) ** 2 + (ent.y - selfEnt.y) ** 2;
        if (d <= bestSq) {
          bestSq = d;
          best = cp.connectionId;
        }
      }
      return best;
    };
    const getActiveCombatState = (cur: PlazaCanvasProps): CombatSnapshotState | null =>
      cur.combatStateRef ? cur.combatStateRef.current : (cur.combatState ?? null);

    // Mirrors server bomb gate: tap needs a free slot; charged release only fails if a charged bomb is live.
    const isBombBlocked = (
      cur: PlazaCanvasProps,
      combat: CombatSnapshotState | null,
      charged: boolean
    ): boolean => {
      if (!combat || !cur.selfId) return false;
      let own = 0;
      for (let i = 0; i < combat.bombs.length; i++) {
        const b = combat.bombs[i]!;
        if (b.ownerId !== cur.selfId) continue;
        if (charged && !b.charged) continue;
        own += 1;
      }
      return own >= BOMB_CONFIG.maxActive;
    };

    const getActiveCombatVfx = (cur: PlazaCanvasProps): readonly CombatVfxEvent[] =>
      cur.combatVfxRef ? cur.combatVfxRef.current : (cur.combatVfx ?? EMPTY_COMBAT_VFX);

    const getSelfCombatPlayer = (
      cur: PlazaCanvasProps,
      combat: CombatSnapshotState | null
    ): CombatPlayerState | null => {
      if (!combat || !cur.selfId) return null;
      for (let i = 0; i < combat.players.length; i++) {
        const cp = combat.players[i]!;
        if (cp.connectionId === cur.selfId) return cp;
      }
      return null;
    };

    const getSelfStance = (selfCombat: CombatPlayerState | null, now: number): StanceId => {
      if (localCombat.predictedStance && now < localCombat.predictedStanceUntil) {
        return localCombat.predictedStance;
      }
      return selfCombat?.stance ?? 'lantern-blade';
    };

    // Same haste formula as the server so predicted recovery matches authoritative recovery
    const getSelfHasteFactor = (selfCombat: CombatPlayerState | null, wallNow: number): number =>
      getHasteFactor(
        selfCombat?.loadout ? computeCombatStats(selfCombat.loadout).haste : 6,
        (selfCombat?.hasteUntil ?? 0) > wallNow
      ) * getRunBuffMult(selfCombat?.runBuffs, 'hasteMult');

    const getSelfTrailColor = (selfCombat: CombatPlayerState | null, stance: StanceId): string => {
      if (selfCombat) {
        const weaponTrail = getCombatGearDef(selfCombat.loadout.weaponId)?.weaponTrailColor;
        if (weaponTrail) return weaponTrail;
        const cloakTrail = getCombatGearDef(selfCombat.loadout.cloakId)?.weaponTrailColor;
        if (cloakTrail) return cloakTrail;
      }
      return COMBAT_STANCES[stance].accentColor;
    };

    const findAvatarAt = (worldPt: WorldPoint, humansOnly = false): PlayerState | null => {
      const { players, selfId } = propsRef.current;
      let closest: PlayerState | null = null;
      let bestDistSq = 24 * 24;
      for (const p of players) {
        if (p.id === selfId) continue;
        if (humansOnly && p.provider === 'npc') continue;
        const ent = entities.get(p.id);
        const px = ent?.x ?? p.x;
        const py = (ent?.y ?? p.y) - 6;
        const dx = worldPt.x - px;
        const dy = worldPt.y - py;
        const distSq = dx * dx + dy * dy;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          closest = p;
        }
      }
      return closest;
    };

    const findHumanAvatarAt = (worldPt: WorldPoint): PlayerState | null =>
      findAvatarAt(worldPt, true);

    const isSelfInCombat = (wallNow: number): boolean => {
      const combat = getActiveCombatState(propsRef.current);
      const selfCombat = getSelfCombatPlayer(propsRef.current, combat);
      return Boolean(
        selfCombat &&
          selfCombat.lastCombatAt > 0 &&
          wallNow - selfCombat.lastCombatAt < COMBAT_TUNING.party.inCombatMs
      );
    };

    const shouldOpenCombatContextMenu = (
      altKey: boolean,
      worldPt: WorldPoint,
      wallNow: number
    ): PlayerState | null => {
      if (altKey) return findAvatarAt(worldPt);
      if (!isSelfInCombat(wallNow)) return findHumanAvatarAt(worldPt);
      return null;
    };

    const findEnemyAt = (worldPt: WorldPoint): CombatEnemyState | null => {
      const enemies = getActiveCombatState(propsRef.current)?.enemies;
      if (!enemies || enemies.length === 0) return null;
      let closest: CombatEnemyState | null = null;
      let bestDistSq = Infinity;
      for (let i = 0; i < enemies.length; i++) {
        const enemy = enemies[i]!;
        if (!enemy.alive || hiddenEnemies.has(enemy.id)) continue;
        const renderPos = juice.getEnemyRenderPos(enemy);
        const hitR = enemy.radius + 10;
        const dx = worldPt.x - renderPos.x;
        const dy = worldPt.y - renderPos.y;
        const distSq = dx * dx + dy * dy;
        if (distSq <= hitR * hitR && distSq < bestDistSq) {
          bestDistSq = distSq;
          closest = enemy;
        }
      }
      return closest;
    };

    const findNearestEnemy = (x: number, y: number, maxDist: number): CombatEnemyState | null => {
      const enemies = getActiveCombatState(propsRef.current)?.enemies;
      if (!enemies || enemies.length === 0) return null;
      let closest: CombatEnemyState | null = null;
      let bestDistSq = maxDist * maxDist;
      for (let i = 0; i < enemies.length; i++) {
        const enemy = enemies[i]!;
        if (!enemy.alive || hiddenEnemies.has(enemy.id)) continue;
        const renderPos = juice.getEnemyRenderPos(enemy);
        const dx = renderPos.x - x;
        const dy = renderPos.y - y;
        const distSq = dx * dx + dy * dy;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          closest = enemy;
        }
      }
      return closest;
    };

    const findCombatWorldPropAt = (worldPt: WorldPoint, roomId: string): InteractiveProp | null => {
      const roomProps = getRoomDefinition(roomId).props;
      let closest: InteractiveProp | null = null;
      let bestDistSq = COMBAT_WORLD_PROP_CLICK_RADIUS_SQ;
      for (let i = 0; i < roomProps.length; i++) {
        const prop = roomProps[i]!;
        if (!COMBAT_WORLD_PROP_KINDS.has(prop.kind)) continue;
        if (prop.kind === 'deepway_gate' && !propsRef.current.deepways) continue;
        if (prop.kind === 'dungeon_campfire' && !isCampfireLit(roomId)) continue;
        const dx = worldPt.x - prop.x;
        const dy = worldPt.y - prop.y;
        const distSq = dx * dx + dy * dy;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          closest = prop;
        }
      }
      return closest;
    };

    const resolveAimPoint = (selfEnt: RenderEntity | null): WorldPoint => {
      if (hoverWorld) return hoverWorld;
      const aim = propsRef.current.aimRef?.current;
      if (aim) return aim;
      if (selfEnt) {
        const nearest = findNearestEnemy(selfEnt.x, selfEnt.y, 320);
        if (nearest) {
          const rp = juice.getEnemyRenderPos(nearest);
          return { x: rp.x, y: rp.y };
        }
        const dir = directionToVector(selfEnt.facing);
        return { x: selfEnt.x + dir.x * 120, y: selfEnt.y + dir.y * 120 };
      }
      return { x: 600, y: 400 };
    };

    const pushLocalCombatHud = (now: number, force = false) => {
      const cb = propsRef.current.onLocalCombatHudUpdate;
      if (!cb) return;
      const pct = Math.round(localCombat.chargeProgress * 100);
      const changed =
        pct !== localCombat.lastHudChargePct ||
        localCombat.chargeReady !== localCombat.lastHudChargeReady ||
        localCombat.shieldActive !== localCombat.lastHudShield ||
        localCombat.comboStep !== localCombat.lastHudCombo;
      if (!changed && !force) return;
      if (
        !force &&
        localCombat.chargeReady === localCombat.lastHudChargeReady &&
        localCombat.shieldActive === localCombat.lastHudShield &&
        localCombat.comboStep === localCombat.lastHudCombo &&
        now - localCombat.lastHudPushAt < 32
      ) {
        return;
      }
      localCombat.lastHudChargePct = pct;
      localCombat.lastHudChargeReady = localCombat.chargeReady;
      localCombat.lastHudShield = localCombat.shieldActive;
      localCombat.lastHudCombo = localCombat.comboStep;
      localCombat.lastHudPushAt = now;
      cb({
        chargeProgress: localCombat.chargeProgress,
        chargeReady: localCombat.chargeReady,
        shieldActive: localCombat.shieldActive,
        comboStep: localCombat.comboStep,
      });
    };

    const cancelLocalCharge = (notifyServer: boolean) => {
      if (!localCombat.charging) return;
      localCombat.charging = false;
      localCombat.chargeProgress = 0;
      localCombat.chargeReady = false;
      localCombat.chargeReadyFired = false;
      if (notifyServer) {
        propsRef.current.onCombatChargeCancel?.();
      }
    };

    const resetLocalCombat = (notifyServer: boolean) => {
      cancelLocalCharge(notifyServer);
      if (notifyServer && localCombat.shieldActive) {
        propsRef.current.onCombatShield?.(false);
      }
      localCombat.lmbHeld = false;
      localCombat.rmbHeld = false;
      localCombat.shiftHeld = false;
      localCombat.shieldActive = false;
      localCombat.shieldPulseUntil = 0;
      localCombat.comboStep = 0;
      localCombat.comboExpiresAt = 0;
      localCombat.actionLockUntil = 0;
      localCombat.bufferedAttackUntil = 0;
      localCombat.swingStartedAt = 0;
      localCombat.swingDurationMs = 0;
      localCombat.swingComboStep = 0;
      localCombat.swingLungePx = 0;
      localCombat.dodgeUntil = 0;
      localCombat.dodgeStartedAt = Number.NEGATIVE_INFINITY;
      localCombat.abilityDashUntil = 0;
      localCombat.leapStartedAt = Number.NEGATIVE_INFINITY;
      localCombat.impulseVx = 0;
      localCombat.impulseVy = 0;
      localCombat.predictedStance = null;
      localCombat.predictedStanceUntil = 0;
      cancelLocalWindup();
      localVfx.length = 0;
      pushLocalCombatHud(performance.now(), true);
    };

    const raiseLocalShield = (now: number) => {
      const cur = propsRef.current;
      const combat = getActiveCombatState(cur);
      const selfCombat = getSelfCombatPlayer(cur, combat);
      const wallNow = serverNow();

      // Shield-Cancel: raising shield cancels active swing recovery & charge buildup immediately
      cancelLocalCharge(true);
      localCombat.actionLockUntil = Math.min(localCombat.actionLockUntil, now + COMBAT_TUNING.cancel.lockFloorMs);
      localCombat.bufferedAttackUntil = 0;

      if (selfCombat && (selfCombat.fainted || selfCombat.shieldBrokenUntil > wallNow)) {
        return;
      }

      const selfEnt = cur.selfId ? entities.get(cur.selfId) ?? null : null;
      const aim = resolveAimPoint(selfEnt);
      if (selfEnt) {
        const dx = aim.x - selfEnt.x;
        const dy = aim.y - selfEnt.y;
        if (dx * dx + dy * dy > 1) {
          selfEnt.facing = vectorToDirection(dx, dy);
        }
      }
      if (!localCombat.shieldActive) {
        cancelLocalWindup();
        localCombat.shieldActive = true;
        localCombat.shieldPulseUntil = wallNow + 220;
        soundEngine.playShieldUp();
        cur.onCombatShield?.(true, aim.x, aim.y);
        pushLocalCombatHud(now, true);
      }
    };

    /** Roll direction: movement keys, else the cursor, else facing (Dodge Roll and Roll Reload) */
    const getRollDir = (selfEnt: RenderEntity | null): { x: number; y: number } => {
      let dx = 0;
      let dy = 0;
      if (pressedKeys.has('w') || pressedKeys.has('arrowup')) dy -= 1;
      if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) dy += 1;
      if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) dx -= 1;
      if (pressedKeys.has('d') || pressedKeys.has('arrowright')) dx += 1;
      if (dx === 0 && dy === 0 && selfEnt) {
        if (hoverWorld) {
          dx = hoverWorld.x - selfEnt.x;
          dy = hoverWorld.y - selfEnt.y;
        }
        if (dx * dx + dy * dy <= 4) {
          const dir = directionToVector(selfEnt.facing);
          dx = dir.x;
          dy = dir.y;
        }
      }
      const len = Math.hypot(dx, dy) || 1;
      return { x: dx / len, y: dy / len };
    };

    /** Drops a raised melee swing (shield, dodge, swap, room change), like the server does. */
    const cancelLocalWindup = () => {
      if (!localCombat.pendingStrikeTimer) return;
      window.clearTimeout(localCombat.pendingStrikeTimer);
      localCombat.pendingStrikeTimer = 0;
      localCombat.swingDurationMs = 0;
      for (let i = localVfx.length - 1; i >= 0; i--) {
        if (localVfx[i]!.castNonce === localCombat.pendingStrikeNonce) localVfx.splice(i, 1);
      }
    };

    /** Runs the strike feedback (lunge, sound, juice) when the windup ends; at once without one. */
    const strikeAfterWindup = (windupMs: number, castNonce: string, strike: () => void) => {
      if (windupMs <= 0) {
        strike();
        return;
      }
      localCombat.pendingStrikeNonce = castNonce;
      localCombat.pendingStrikeTimer = window.setTimeout(() => {
        localCombat.pendingStrikeTimer = 0;
        strike();
      }, windupMs);
    };

    const maybeLowerLocalShield = (now: number) => {
      if (!localCombat.rmbHeld && !localCombat.shiftHeld && localCombat.shieldActive) {
        localCombat.shieldActive = false;
        localCombat.shieldLagUntil = now + COMBAT_TUNING.shield.lowerLagMs;
        localCombat.actionLockUntil = Math.max(localCombat.actionLockUntil, localCombat.shieldLagUntil);
        propsRef.current.onCombatShield?.(false);
        pushLocalCombatHud(now, true);
      }
    };

    const executePrimaryAttack = (now: number, wallNow: number, aimX: number, aimY: number) => {
      const cur = propsRef.current;
      const selfEnt = cur.selfId ? entities.get(cur.selfId) ?? null : null;
      if (!selfEnt) return;
      const combat = getActiveCombatState(cur);
      const selfCombat = getSelfCombatPlayer(cur, combat);
      if (selfCombat?.fainted) return;

      waypoints = [];
      pendingPropInteractId = null;
      pendingNpcInteractId = null;
      pendingStallMatId = null;

      const dx = aimX - selfEnt.x;
      const dy = aimY - selfEnt.y;
      const aimAngle =
        dx * dx + dy * dy > 1
          ? Math.atan2(dy, dx)
          : Math.atan2(directionToVector(selfEnt.facing).y, directionToVector(selfEnt.facing).x);
      if (dx * dx + dy * dy > 1) {
        selfEnt.facing = vectorToDirection(dx, dy);
      }

      const stance = getSelfStance(selfCombat, now);
      const archetype = getWeaponArchetype(stance);
      const trailColor = getSelfTrailColor(selfCombat, stance);
      const castNonce = `p${++localCombat.nonceSeq}-${wallNow & 0xffff}`;
      const hasteFactor = getSelfHasteFactor(selfCombat, wallNow);

      if (archetype === 'sword') {
        const nextStep: 1 | 2 | 3 =
          localCombat.comboStep > 0 &&
          now <= localCombat.comboExpiresAt &&
          localCombat.comboStep < 3
            ? ((localCombat.comboStep + 1) as 1 | 2 | 3)
            : 1;
        const stepDef = SWORD_COMBO_STEPS[nextStep - 1]!;
        const windupMs = getStepWindupMs(stepDef, hasteFactor);
        localCombat.comboStep = nextStep;
        localCombat.comboExpiresAt = now + windupMs + COMBAT_TUNING.sword.comboWindowMs;
        localCombat.actionLockUntil = now + windupMs + getSwordStepRecoveryMs(nextStep, hasteFactor);

        localCombat.swingStartedAt = now + windupMs;
        localCombat.swingWindupMs = windupMs;
        localCombat.swingDurationMs = stepDef.recoveryMs + 75;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = nextStep;
        localCombat.swingLungePx = stepDef.lungeDistance * 0.4;

        strikeAfterWindup(windupMs, castNonce, () => {
          // Smooth exponential-decay lunge impulse
          localCombat.impulseVx = Math.cos(aimAngle) * stepDef.lungeDistance * IMPULSE_DECAY_RATE;
          localCombat.impulseVy = Math.sin(aimAngle) * stepDef.lungeDistance * IMPULSE_DECAY_RATE;
          soundEngine.playSwordSlash(nextStep);
          juice.spawnLocalSwingJuice(selfEnt.x, selfEnt.y, aimAngle, nextStep, trailColor);
        });
        localVfx.push({
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x,
          y: selfEnt.y,
          visual: stepDef.visual,
          aimAngleRad: aimAngle,
          radius: stepDef.radius,
          comboStep: nextStep,
          color: trailColor,
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow + windupMs,
        });
      } else if (archetype === 'axe') {
        // Mirrors server: 2-step combo, Steadfast is server-side only
        const nextStep: 1 | 2 =
          localCombat.comboStep === 1 && now <= localCombat.comboExpiresAt ? 2 : 1;
        const stepDef = AXE_COMBO_STEPS[nextStep - 1]!;
        const windupMs = getStepWindupMs(stepDef, hasteFactor);
        localCombat.comboStep = nextStep;
        localCombat.comboExpiresAt = now + windupMs + COMBAT_TUNING.axe.comboWindowMs;
        localCombat.actionLockUntil = now + windupMs + getAxeStepRecoveryMs(nextStep, hasteFactor);

        // Swing art reuses the sword step timing; the lock stays the axe's longer recovery
        localCombat.swingStartedAt = now + windupMs;
        localCombat.swingWindupMs = windupMs;
        localCombat.swingDurationMs = SWORD_COMBO_STEPS[nextStep - 1]!.recoveryMs + 75;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = nextStep;
        localCombat.swingLungePx = stepDef.lungeDistance * 0.4;

        strikeAfterWindup(windupMs, castNonce, () => {
          localCombat.impulseVx = Math.cos(aimAngle) * stepDef.lungeDistance * IMPULSE_DECAY_RATE;
          localCombat.impulseVy = Math.sin(aimAngle) * stepDef.lungeDistance * IMPULSE_DECAY_RATE;
          soundEngine.playAxeCleave(nextStep);
          juice.spawnLocalSwingJuice(selfEnt.x, selfEnt.y, aimAngle, nextStep === 2 ? 3 : 2, trailColor);
        });
        localVfx.push({
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x,
          y: selfEnt.y,
          visual: stepDef.visual,
          aimAngleRad: aimAngle,
          radius: stepDef.radius,
          comboStep: nextStep,
          color: trailColor,
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow + windupMs,
        });
      } else if (archetype === 'hammer' && now - localCombat.dodgeStartedAt <= getHammerDashAttackWindowMs()) {
        // Siege Ram: mirrors server (one per dodge, resets the combo); moveHuman reconciles the endpoint
        const h = COMBAT_TUNING.hammer;
        localCombat.dodgeStartedAt = Number.NEGATIVE_INFINITY;
        localCombat.comboStep = 0;
        localCombat.comboExpiresAt = 0;
        localCombat.actionLockUntil = now + getHammerRamRecoveryMs(hasteFactor);
        localCombat.impulseVx = Math.cos(aimAngle) * h.ramDistance * IMPULSE_DECAY_RATE;
        localCombat.impulseVy = Math.sin(aimAngle) * h.ramDistance * IMPULSE_DECAY_RATE;
        localCombat.abilityDashUntil = now + 360;
        localCombat.swingStartedAt = now;
        localCombat.swingDurationMs = 360;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = 5;
        localCombat.swingLungePx = 0;

        soundEngine.playHammerSwing('ram');
        const ev: CombatVfxEvent = {
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x + Math.cos(aimAngle) * h.ramDistance,
          y: selfEnt.y + Math.sin(aimAngle) * h.ramDistance,
          visual: 'hammer-ram',
          aimAngleRad: aimAngle,
          radius: h.ramDistance,
          color: trailColor,
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow,
        };
        localVfx.push(ev);
        juice.spawnHammerJuice(ev);
      } else if (archetype === 'hammer') {
        // Mirrors server: Drag Cleave -> Overhead Slam (the slam VFX sits on the impact point)
        const h = COMBAT_TUNING.hammer;
        const nextStep: 1 | 2 = localCombat.comboStep === 1 && now <= localCombat.comboExpiresAt ? 2 : 1;
        const stepDef = HAMMER_COMBO_STEPS[nextStep - 1]!;
        const windupMs = getStepWindupMs(stepDef, hasteFactor);
        localCombat.comboStep = nextStep;
        localCombat.comboExpiresAt = now + windupMs + h.comboWindowMs;
        localCombat.actionLockUntil = now + windupMs + getHammerStepRecoveryMs(nextStep, hasteFactor);
        localCombat.swingStartedAt = now + windupMs;
        localCombat.swingWindupMs = windupMs;
        localCombat.swingDurationMs = stepDef.recoveryMs * 0.8;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = nextStep;
        localCombat.swingLungePx = stepDef.lungeDistance * 0.4;

        const reach = nextStep === 2 ? stepDef.lungeDistance * 0.65 + stepDef.radius - h.slamCoreRadius : 0;
        const ev: CombatVfxEvent = {
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x + Math.cos(aimAngle) * reach,
          y: selfEnt.y + Math.sin(aimAngle) * reach,
          visual: stepDef.visual,
          aimAngleRad: aimAngle,
          radius: nextStep === 2 ? h.slamRingRadius : stepDef.radius,
          comboStep: nextStep,
          color: trailColor,
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow + windupMs,
        };
        localVfx.push(ev);
        strikeAfterWindup(windupMs, castNonce, () => {
          localCombat.impulseVx = Math.cos(aimAngle) * stepDef.lungeDistance * IMPULSE_DECAY_RATE;
          localCombat.impulseVy = Math.sin(aimAngle) * stepDef.lungeDistance * IMPULSE_DECAY_RATE;
          soundEngine.playHammerSwing(nextStep);
          juice.spawnHammerJuice(ev);
        });
      } else if (archetype === 'glaive' && now - localCombat.dodgeStartedAt <= getGlaiveDashAttackWindowMs()) {
        // Sliding-Grip Lunge: mirrors server (one per dodge, resets the combo); moveHuman reconciles the endpoint
        const g = COMBAT_TUNING.glaive;
        localCombat.dodgeStartedAt = Number.NEGATIVE_INFINITY;
        localCombat.comboStep = 0;
        localCombat.comboExpiresAt = 0;
        localCombat.actionLockUntil = now + getGlaiveDashRecoveryMs(hasteFactor);
        localCombat.impulseVx = Math.cos(aimAngle) * g.dashLungeDistance * IMPULSE_DECAY_RATE;
        localCombat.impulseVy = Math.sin(aimAngle) * g.dashLungeDistance * IMPULSE_DECAY_RATE;
        localCombat.abilityDashUntil = now + 320;
        localCombat.swingStartedAt = now;
        localCombat.swingDurationMs = 320;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = 5;
        localCombat.swingLungePx = 0;

        soundEngine.playGlaiveSwing('dash');
        const ev: CombatVfxEvent = {
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x + Math.cos(aimAngle) * g.dashLungeDistance,
          y: selfEnt.y + Math.sin(aimAngle) * g.dashLungeDistance,
          visual: 'glaive-dash',
          aimAngleRad: aimAngle,
          radius: g.dashRadius,
          color: trailColor,
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow,
        };
        localVfx.push(ev);
        juice.spawnGlaiveJuice(ev);
      } else if (archetype === 'glaive') {
        // Mirrors server: Sweep -> Reverse Sweep -> Snap Thrust
        const nextStep: 1 | 2 | 3 =
          localCombat.comboStep > 0 && now <= localCombat.comboExpiresAt && localCombat.comboStep < 3
            ? ((localCombat.comboStep + 1) as 2 | 3)
            : 1;
        const stepDef = GLAIVE_COMBO_STEPS[nextStep - 1]!;
        const windupMs = getStepWindupMs(stepDef, hasteFactor);
        localCombat.comboStep = nextStep;
        localCombat.comboExpiresAt = now + windupMs + COMBAT_TUNING.glaive.comboWindowMs;
        localCombat.actionLockUntil = now + windupMs + getGlaiveStepRecoveryMs(nextStep, hasteFactor);
        localCombat.swingStartedAt = now + windupMs;
        localCombat.swingWindupMs = windupMs;
        localCombat.swingDurationMs = stepDef.recoveryMs * 0.8;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = nextStep;
        localCombat.swingLungePx = stepDef.lungeDistance * 0.4;

        const ev: CombatVfxEvent = {
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x,
          y: selfEnt.y,
          visual: stepDef.visual,
          aimAngleRad: aimAngle,
          radius: stepDef.radius,
          comboStep: nextStep,
          color: trailColor,
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow + windupMs,
        };
        localVfx.push(ev);
        strikeAfterWindup(windupMs, castNonce, () => {
          localCombat.impulseVx = Math.cos(aimAngle) * stepDef.lungeDistance * IMPULSE_DECAY_RATE;
          localCombat.impulseVy = Math.sin(aimAngle) * stepDef.lungeDistance * IMPULSE_DECAY_RATE;
          soundEngine.playGlaiveSwing(nextStep);
          juice.spawnGlaiveJuice(ev);
        });
      } else if (archetype === 'staff') {
        // Frost Bolt: no clip, fixed shot cooldown
        localCombat.comboStep = 0;
        localCombat.comboExpiresAt = 0;
        localCombat.actionLockUntil = now + getStaffShotCooldownMs(hasteFactor);
        localCombat.swingStartedAt = now;
        localCombat.swingDurationMs = 175;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = 1;
        localCombat.swingLungePx = -2;

        soundEngine.playStaffCast(false);
        localVfx.push({
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x,
          y: selfEnt.y,
          visual: 'frost-bolt',
          aimAngleRad: aimAngle,
          color: '#67e8f9',
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow,
        });
      } else if (archetype === 'blaster') {
        if (selfCombat && selfCombat.reloadingUntil > wallNow) {
          return;
        }
        localCombat.comboStep = 0;
        localCombat.comboExpiresAt = 0;
        localCombat.actionLockUntil = now + getShotCooldownMs(hasteFactor);
        localCombat.swingStartedAt = now;
        localCombat.swingDurationMs = 175;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = 1;
        localCombat.swingLungePx = -3;

        soundEngine.playBlasterPew(false);
        localVfx.push({
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x,
          y: selfEnt.y,
          visual: 'blaster-shot',
          aimAngleRad: aimAngle,
          radius: 42,
          color: '#38bdf8',
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow,
        });
      } else {
        if (isBombBlocked(cur, combat, false)) return;
        localCombat.comboStep = 0;
        localCombat.comboExpiresAt = 0;
        localCombat.actionLockUntil = now + getBombPlaceCooldownMs(hasteFactor);
        localCombat.rootUntil = now + COMBAT_TUNING.bomb.placeRootMs;
        localCombat.swingStartedAt = now;
        localCombat.swingDurationMs = 230;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = 1;
        localCombat.swingLungePx = 4;

        soundEngine.playBombPlant();
        localVfx.push({
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x + Math.cos(aimAngle) * BOMB_CONFIG.placeOffset,
          y: selfEnt.y + Math.sin(aimAngle) * BOMB_CONFIG.placeOffset,
          visual: 'bomb-plant',
          aimAngleRad: aimAngle,
          radius: 36,
          color: '#34d399',
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow,
        });
      }

      cur.onMove(selfEnt.x, selfEnt.y, selfEnt.facing, false);
      lastSendTime = now;
      cur.onCombatAttack?.(aimX, aimY, castNonce);
      pushLocalCombatHud(now, true);
    };

    const executeChargeRelease = (now: number, wallNow: number, aimX: number, aimY: number) => {
      const cur = propsRef.current;
      const selfEnt = cur.selfId ? entities.get(cur.selfId) ?? null : null;
      if (!selfEnt) return;
      const combat = getActiveCombatState(cur);
      const selfCombat = getSelfCombatPlayer(cur, combat);
      if (selfCombat?.fainted) return;

      const dx = aimX - selfEnt.x;
      const dy = aimY - selfEnt.y;
      const aimAngle =
        dx * dx + dy * dy > 1
          ? Math.atan2(dy, dx)
          : Math.atan2(directionToVector(selfEnt.facing).y, directionToVector(selfEnt.facing).x);
      if (dx * dx + dy * dy > 1) {
        selfEnt.facing = vectorToDirection(dx, dy);
      }

      const stance = getSelfStance(selfCombat, now);
      const archetype = getWeaponArchetype(stance);
      const trailColor = getSelfTrailColor(selfCombat, stance);
      if (archetype === 'bomb' && isBombBlocked(cur, combat, true)) {
        cur.onCombatChargeCancel?.();
        pushLocalCombatHud(now, true);
        return;
      }
      const castNonce = `q${++localCombat.nonceSeq}-${wallNow & 0xffff}`;
      const hasteFactor = getSelfHasteFactor(selfCombat, wallNow);

      localCombat.comboStep = 0;
      localCombat.comboExpiresAt = 0;
      soundEngine.playChargeRelease();

      if (archetype === 'sword') {
        localCombat.actionLockUntil = now + getChargeRecoveryMs('sword', hasteFactor);
        localCombat.impulseVx =
          Math.cos(aimAngle) * COMBAT_TUNING.sword.chargeLunge * IMPULSE_DECAY_RATE;
        localCombat.impulseVy =
          Math.sin(aimAngle) * COMBAT_TUNING.sword.chargeLunge * IMPULSE_DECAY_RATE;
        localCombat.swingStartedAt = now;
        localCombat.swingDurationMs = 360;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = 4;
        localCombat.swingLungePx = 14;

        juice.spawnLocalSwingJuice(selfEnt.x, selfEnt.y, aimAngle, 'charge', trailColor);
        localVfx.push({
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x,
          y: selfEnt.y,
          visual: 'sword-charge',
          aimAngleRad: aimAngle,
          radius: COMBAT_TUNING.sword.chargeRadius,
          comboStep: 3,
          color: trailColor,
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow,
        });
      } else if (archetype === 'axe') {
        // Earthsplitter: forward line shockwave, no lunge on the server
        localCombat.actionLockUntil = now + getChargeRecoveryMs('axe', hasteFactor);
        localCombat.swingStartedAt = now;
        localCombat.swingDurationMs = 360;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = 4;
        localCombat.swingLungePx = 10;

        soundEngine.playAxeCleave(3);
        juice.spawnLocalSwingJuice(selfEnt.x, selfEnt.y, aimAngle, 3, trailColor);
        localVfx.push({
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x,
          y: selfEnt.y,
          visual: 'axe-charge',
          aimAngleRad: aimAngle,
          radius: COMBAT_TUNING.axe.chargeRange,
          color: '#f97316',
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow,
        });
      } else if (archetype === 'hammer') {
        // Underworld Fissure: line crack, no lunge on the server; full Heat (last snapshot) erupts wider
        const heated = (selfCombat?.heat ?? 0) >= COMBAT_TUNING.hammer.heatMax;
        localCombat.actionLockUntil = now + getChargeRecoveryMs('hammer', hasteFactor);
        localCombat.swingStartedAt = now;
        localCombat.swingDurationMs = 420;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = 4;
        localCombat.swingLungePx = 8;

        soundEngine.playHammerSwing('fissure');
        const ev: CombatVfxEvent = {
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x,
          y: selfEnt.y,
          visual: heated ? 'hammer-charge-heated' : 'hammer-charge',
          aimAngleRad: aimAngle,
          radius: COMBAT_TUNING.hammer.chargeRange,
          color: trailColor,
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow,
        };
        localVfx.push(ev);
        juice.spawnHammerJuice(ev);
      } else if (archetype === 'glaive') {
        // Butt-End Shove: short arc from the player, no lunge on the server
        soundEngine.playGlaiveSwing('shove');
        localCombat.actionLockUntil = now + getChargeRecoveryMs('glaive', hasteFactor);
        localCombat.swingStartedAt = now;
        localCombat.swingDurationMs = 300;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = 4;
        localCombat.swingLungePx = 6;

        const ev: CombatVfxEvent = {
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x,
          y: selfEnt.y,
          visual: 'glaive-shove',
          aimAngleRad: aimAngle,
          radius: COMBAT_TUNING.glaive.chargeRadius,
          color: trailColor,
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow,
        };
        localVfx.push(ev);
        juice.spawnGlaiveJuice(ev);
      } else if (archetype === 'staff') {
        localCombat.actionLockUntil = now + getChargeRecoveryMs('staff', hasteFactor);
        localCombat.impulseVx = -Math.cos(aimAngle) * 6 * IMPULSE_DECAY_RATE;
        localCombat.impulseVy = -Math.sin(aimAngle) * 6 * IMPULSE_DECAY_RATE;
        localCombat.swingStartedAt = now;
        localCombat.swingDurationMs = 260;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = 4;
        localCombat.swingLungePx = -4;

        soundEngine.playStaffCast(true);
        localVfx.push({
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x,
          y: selfEnt.y,
          visual: 'staff-charge',
          aimAngleRad: aimAngle,
          radius: STAFF_CONFIG.orbBlastRadius,
          color: '#a5f3fc',
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow,
        });
      } else if (archetype === 'blaster') {
        localCombat.actionLockUntil = now + getChargeRecoveryMs('blaster', hasteFactor);
        localCombat.impulseVx = -Math.cos(aimAngle) * 10 * IMPULSE_DECAY_RATE;
        localCombat.impulseVy = -Math.sin(aimAngle) * 10 * IMPULSE_DECAY_RATE;
        localCombat.swingStartedAt = now;
        localCombat.swingDurationMs = 260;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = 4;
        localCombat.swingLungePx = -6;

        soundEngine.playBlasterPew(true);
        localVfx.push({
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x,
          y: selfEnt.y,
          visual: 'blaster-charge',
          aimAngleRad: aimAngle,
          radius: 72,
          color: '#7dd3fc',
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow,
        });
      } else {
        localCombat.actionLockUntil = now + getChargeRecoveryMs('bomb', hasteFactor);
        localCombat.rootUntil = now + COMBAT_TUNING.bomb.placeRootMs;
        localCombat.impulseVx = Math.cos(aimAngle) * 14 * IMPULSE_DECAY_RATE;
        localCombat.impulseVy = Math.sin(aimAngle) * 14 * IMPULSE_DECAY_RATE;
        localCombat.swingStartedAt = now;
        localCombat.swingDurationMs = 300;
        localCombat.swingAimAngle = aimAngle;
        localCombat.swingComboStep = 4;
        localCombat.swingLungePx = 8;

        soundEngine.playBombPlant();
        localVfx.push({
          id: `local-${castNonce}`,
          kind: 'cast',
          x: selfEnt.x + Math.cos(aimAngle) * BOMB_CONFIG.placeOffset,
          y: selfEnt.y + Math.sin(aimAngle) * BOMB_CONFIG.placeOffset,
          visual: 'bomb-plant',
          aimAngleRad: aimAngle,
          radius: 56,
          color: '#6ee7b7',
          casterId: cur.selfId ?? undefined,
          castNonce,
          timestamp: wallNow,
        });
      }

      cur.onMove(selfEnt.x, selfEnt.y, selfEnt.facing, false);
      lastSendTime = now;
      cur.onCombatChargeRelease?.(aimX, aimY, castNonce);
      pushLocalCombatHud(now, true);
    };

    /** Mirrors server castWeaponAbility gates. Returns false only for an empty slot (key falls through). */
    const executeWeaponAbility = (slot: AbilitySlot, now: number, wallNow: number): boolean => {
      const cur = propsRef.current;
      const selfEnt = cur.selfId ? entities.get(cur.selfId) ?? null : null;
      const combat = getActiveCombatState(cur);
      const selfCombat = getSelfCombatPlayer(cur, combat);
      const stance = getSelfStance(selfCombat, now);
      const abilityId = getSelfBuild().abilities[stance]?.[slot] ?? null;
      const ability = abilityId ? WEAPON_ABILITIES[abilityId] : undefined;
      if (!ability) return false;
      if (!selfEnt || !cur.onCombatCastAbility || selfCombat?.fainted) return true;
      if (localCombat.shieldActive || now < localCombat.actionLockUntil) return true;
      recordSeenAbilityCd(selfCombat);
      if (
        getAbilityCd(abilityCdSeen, stance)[slot] > wallNow ||
        getAbilityCd(abilityCdLocal, stance)[slot] > wallNow
      ) {
        return true;
      }

      let aim = resolveAimPoint(selfEnt);
      if (ability.id === 'roll-reload') {
        // Rolls along the movement input (#89); a far aim point keeps the angle when positions differ a little
        const dir = getRollDir(selfEnt);
        aim = { x: selfEnt.x + dir.x * 1000, y: selfEnt.y + dir.y * 1000 };
      }
      const dx = aim.x - selfEnt.x;
      const dy = aim.y - selfEnt.y;
      const facingVec = directionToVector(selfEnt.facing);
      const aimAngle = dx * dx + dy * dy > 1 ? Math.atan2(dy, dx) : Math.atan2(facingVec.y, facingVec.x);

      // Targeted abilities need a target; same picker as the server, which refuses a miss
      const targeted = ability.id === 'hunters-mark' || ability.id === 'sticky-bomb';
      if (
        targeted &&
        !pickAbilityTarget(ability, selfEnt.x, selfEnt.y, aimAngle, aim.x, aim.y, combat?.enemies ?? [], (e) => e.radius)
      ) {
        return true;
      }

      waypoints = [];
      pendingPropInteractId = null;
      pendingNpcInteractId = null;
      pendingStallMatId = null;
      if (dx * dx + dy * dy > 1) selfEnt.facing = vectorToDirection(dx, dy);

      const timings = getWeaponAbilityTimings(ability, getSelfHasteFactor(selfCombat, wallNow));
      cancelLocalCharge(false); // the server cancels the charge as part of the cast
      localCombat.actionLockUntil = now + timings.lockMs;
      localCombat.bufferedAttackUntil = 0;
      localCombat.comboStep = 0;
      localCombat.comboExpiresAt = 0;
      getAbilityCd(abilityCdLocal, stance)[slot] =
        wallNow + Math.min(timings.cooldownMs, LOCAL_ABILITY_CD_GRACE_MS);
      const vault = ability.id === 'pole-vault';
      const leap = vault || ability.id === 'leap-slam' || ability.id === 'crater-of-doom';
      const aimDist = Math.hypot(dx, dy);
      // Mirrors server: Leap Slam / Pole Vault land at the aim point (capped); zones sit at the aim point (capped)
      const reach = leap
        ? Math.min(ability.dashDistance ?? 0, aimDist || (ability.dashDistance ?? 0))
        : ability.durationMs && ability.range > 0
          ? Math.min(ability.range, aimDist || ability.range)
          : 0;
      if (ability.dashDistance) {
        const dist = leap ? reach : ability.dashDistance;
        localCombat.impulseVx = Math.cos(aimAngle) * dist * IMPULSE_DECAY_RATE;
        localCombat.impulseVy = Math.sin(aimAngle) * dist * IMPULSE_DECAY_RATE;
        // Leap keeps the smoothing window open long enough for the server's forced reconcile
        localCombat.abilityDashUntil = now + (leap ? 600 : 220);
        if (leap) {
          localCombat.leapStartedAt = now;
          localCombat.leapAnimMs = vault ? VAULT_ANIM_MS : LEAP_ANIM_MS;
          localCombat.leapHopPx = vault ? VAULT_HOP_PX : LEAP_HOP_PX;
        }
      }

      const castNonce = `a${++localCombat.nonceSeq}-${wallNow & 0xffff}`;
      localVfx.push({
        id: `local-${castNonce}`,
        kind: 'cast',
        x: selfEnt.x + Math.cos(aimAngle) * reach,
        y: selfEnt.y + Math.sin(aimAngle) * reach,
        visual: ability.visual,
        aimAngleRad: aimAngle,
        radius: ability.radius,
        label: ability.name,
        color: COMBAT_STANCES[stance].accentColor,
        casterId: cur.selfId ?? undefined,
        castNonce,
        // Leap Slam / Pole Vault impact plays on landing
        timestamp: leap ? wallNow + localCombat.leapAnimMs : wallNow,
      });
      // Targeted casts sound on the server echo: the server may still refuse a near miss (#89)
      if (!targeted) soundEngine.playWeaponAbility(ability.id);

      cur.onMove(selfEnt.x, selfEnt.y, selfEnt.facing, false);
      lastSendTime = now;
      cur.onCombatCastAbility(slot, aim.x, aim.y, castNonce);
      pushLocalCombatHud(now, true);
      return true;
    };

    const findPropAt = (worldPt: WorldPoint, roomId: string): InteractiveProp | null => {
      const roomProps = getRoomDefinition(roomId).props;
      let closest: InteractiveProp | null = null;
      let bestDistSq = 32 * 32;
      for (const prop of roomProps) {
        // Legacy slot props (live map overrides): the decor grid replaced them (#191)
        if (prop.kind === 'club_decor_slot' || (prop.kind === 'deepway_gate' && !propsRef.current.deepways)) continue;
        const dx = worldPt.x - prop.x;
        const dy = worldPt.y - prop.y;
        const distSq = dx * dx + dy * dy;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          closest = prop;
        }
      }
      return closest;
    };

    const findInteractableNearestProp = (
      roomId: string,
      x: number,
      y: number
    ): InteractiveProp | null => {
      const roomProps = getRoomDefinition(roomId).props;
      let nearest: InteractiveProp | null = null;
      let bestDistSq = Infinity;
      for (let i = 0; i < roomProps.length; i++) {
        const prop = roomProps[i]!;
        // Legacy slot props (live map overrides): the decor grid replaced them (#191)
        if (prop.kind === 'club_decor_slot' || (prop.kind === 'deepway_gate' && !propsRef.current.deepways)) continue;
        const dx = x - prop.x;
        const dy = y - prop.y;
        const distSq = dx * dx + dy * dy;
        if (distSq <= prop.radius * prop.radius && distSq < bestDistSq) {
          bestDistSq = distSq;
          nearest = prop;
        }
      }
      return nearest;
    };

    const findNearestNpc = (
      selfEnt: RenderEntity,
      players: PlayerState[]
    ): PlayerState | null => {
      let closest: PlayerState | null = null;
      let bestDistSq = NPC_INTERACT_RANGE * NPC_INTERACT_RANGE;
      for (const p of players) {
        if (p.provider !== 'npc') continue;
        const ent = entities.get(p.id);
        const nx = ent?.x ?? p.x;
        const ny = ent?.y ?? p.y;
        const dx = selfEnt.x - nx;
        const dy = selfEnt.y - ny;
        const distSq = dx * dx + dy * dy;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          closest = p;
        }
      }
      return closest;
    };

    const isPointOnStallSign = (worldPt: WorldPoint, stall: MarketStallState): boolean => {
      const dx = Math.abs(worldPt.x - stall.x);
      const dy = worldPt.y - stall.y;
      return dx <= 74 && dy >= -72 && dy <= -36;
    };

    const findStallAt = (
      worldPt: WorldPoint,
      stalls?: readonly MarketStallState[]
    ): MarketStallState | null => {
      if (!stalls || stalls.length === 0) return null;
      let hitSign: MarketStallState | null = null;
      let bestSignDx = Infinity;
      let hitCounter: MarketStallState | null = null;
      let bestCounterDx = Infinity;

      for (let i = 0; i < stalls.length; i++) {
        const stall = stalls[i]!;
        const adx = Math.abs(worldPt.x - stall.x);
        const dy = worldPt.y - stall.y;
        if (adx <= 74 && dy >= -72 && dy <= -36 && adx < bestSignDx) {
          bestSignDx = adx;
          hitSign = stall;
        } else if (adx <= 48 && dy >= -36 && dy <= 36 && adx < bestCounterDx) {
          bestCounterDx = adx;
          hitCounter = stall;
        }
      }
      return hitSign ?? hitCounter;
    };

    const initiateStallInteract = (stall: MarketStallState) => {
      const cur = propsRef.current;
      cur.onSelectPlayer?.(null);
      if (cur.followTargetId) cur.onStopFollow?.();
      pendingNpcInteractId = null;
      pendingNpcRepathed = false;
      pendingPropInteractId = null;

      const selfEnt = cur.selfId ? entities.get(cur.selfId) : null;
      if (
        !selfEnt ||
        stall.ownerConnectionId === cur.selfId ||
        Math.hypot(selfEnt.x - stall.x, selfEnt.y - stall.y) <= 88
      ) {
        pendingStallMatId = null;
        waypoints = [];
        cur.onSelectStall?.(stall);
        return;
      }

      pendingStallMatId = stall.matId;
      waypoints = findPath(
        cur.roomId,
        { x: selfEnt.x, y: selfEnt.y },
        { x: stall.x, y: stall.y + 38 }
      );
      const dest = waypoints[waypoints.length - 1];
      if (dest) {
        ripples.push({ x: dest.x, y: dest.y, createdAt: performance.now() });
      }
      if (!hasMovedOnce && waypoints.length > 0) {
        hasMovedOnce = true;
        cur.onFirstMove?.();
      }
    };

    const initiateNpcInteract = (npc: PlayerState) => {
      const cur = propsRef.current;
      if (cur.followTargetId) cur.onStopFollow?.();
      pendingPropInteractId = null;
      pendingStallMatId = null;

      const selfEnt = cur.selfId ? entities.get(cur.selfId) : null;
      const npcEnt = entities.get(npc.id);
      const nx = npcEnt?.x ?? npc.x;
      const ny = npcEnt?.y ?? npc.y;

      if (!selfEnt) {
        cur.onInteractNpc?.(npc);
        return;
      }

      const dist = Math.hypot(selfEnt.x - nx, selfEnt.y - ny);
      if (dist <= NPC_INTERACT_RANGE) {
        pendingNpcInteractId = null;
        pendingNpcRepathed = false;
        waypoints = [];
        if (dist > 0.1) {
          selfEnt.facing = vectorToDirection(nx - selfEnt.x, ny - selfEnt.y);
          cur.onMove(selfEnt.x, selfEnt.y, selfEnt.facing, selfEnt.seated);
          lastSendTime = performance.now();
        }
        cur.onInteractNpc?.(npc);
      } else {
        pendingNpcInteractId = npc.id;
        pendingNpcRepathed = false;
        waypoints = findPath(cur.roomId, { x: selfEnt.x, y: selfEnt.y }, { x: nx, y: ny });
        if (!hasMovedOnce && waypoints.length > 0) {
          hasMovedOnce = true;
          cur.onFirstMove?.();
        }
      }
    };

    const initiatePropWalkInteract = (clickedProp: InteractiveProp) => {
      const cur = propsRef.current;
      cur.onSelectPlayer?.(null);
      if (cur.followTargetId) cur.onStopFollow?.();
      pendingNpcInteractId = null;
      pendingNpcRepathed = false;
      pendingStallMatId = null;

      const selfEnt = cur.selfId ? entities.get(cur.selfId) : null;
      if (
        selfEnt &&
        Math.hypot(selfEnt.x - clickedProp.x, selfEnt.y - clickedProp.y) <= clickedProp.radius
      ) {
        pendingPropInteractId = null;
        waypoints = [];
        cur.onPropInteract?.(clickedProp);
      } else if (selfEnt) {
        pendingPropInteractId = clickedProp.id;
        waypoints = findPath(
          cur.roomId,
          { x: selfEnt.x, y: selfEnt.y },
          { x: clickedProp.x, y: clickedProp.y }
        );
        const dest = waypoints[waypoints.length - 1];
        if (dest) {
          ripples.push({ x: dest.x, y: dest.y, createdAt: performance.now() });
        }
        if (!hasMovedOnce && waypoints.length > 0) {
          hasMovedOnce = true;
          cur.onFirstMove?.();
        }
      }
    };

    const handleResize = () => {
      dpr = window.devicePixelRatio || 1;
      viewW = window.innerWidth;
      viewH = window.innerHeight;
      canvas.width = Math.floor(viewW * dpr);
      canvas.height = Math.floor(viewH * dpr);
      canvas.style.width = `${viewW}px`;
      canvas.style.height = `${viewH}px`;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (previewMode || isTypingInField()) return;
      const cur = propsRef.current;
      const key = e.key.toLowerCase();
      if (!e.ctrlKey && !e.metaKey && (key === '+' || key === '=' || key === '-' || key === '_')) {
        e.preventDefault();
        scaleZoom(key === '-' || key === '_' ? 1 / 1.1 : 1.1);
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && key === 'g') {
        if (cur.onPing) {
          e.preventDefault();
          const pt = hoverWorld ?? (cur.aimRef?.current ? { x: cur.aimRef.current.x, y: cur.aimRef.current.y } : null);
          if (pt) {
            const snap = getActiveCombatState(cur);
            let targetEnemy: { id: string; x: number; y: number } | null = null;
            if (snap) {
              for (let i = 0; i < snap.enemies.length; i++) {
                const foe = snap.enemies[i]!;
                if (!foe.alive || hiddenEnemies.has(foe.id)) continue;
                const d = Math.hypot(foe.x - pt.x, foe.y - pt.y);
                if (d <= foe.radius + 16) {
                  targetEnemy = foe;
                  break;
                }
              }
            }
            if (targetEnemy) cur.onPing(targetEnemy.x, targetEnemy.y, 'enemy', targetEnemy.id);
            else cur.onPing(pt.x, pt.y, 'alert');
          }
          return;
        }
      }
      const inCombat = Boolean(getRoomDefinition(cur.roomId).combatEnabled);

      if (inCombat) {
        // Shift hold -> Energy Shield (with Shield-Cancel!)
        if (e.key === 'Shift' && !e.repeat) {
          localCombat.shiftHeld = true;
          raiseLocalShield(performance.now());
          return;
        }

        // Keys 1 / 2 -> Instant swap between the 2 build weapons (with Switch-Cancel!)
        if ((key === '1' || key === '2') && !e.repeat) {
          const targetStance = getSelfBuild().weapons[key === '1' ? 0 : 1];
          if (cur.onCombatSwitchStance) {
            e.preventDefault();
            const now = performance.now();
            const selfCombat = getSelfCombatPlayer(cur, getActiveCombatState(cur));
            if (getSelfStance(selfCombat, now) === targetStance) return;
            if (now - localCombat.lastSwapAt < COMBAT_TUNING.cancel.swapCooldownMs) return;
            recordSeenAbilityCd(selfCombat);
            localCombat.lastSwapAt = now;
            cancelLocalCharge(true);
            cancelLocalWindup();
            localCombat.actionLockUntil = Math.min(localCombat.actionLockUntil, now + COMBAT_TUNING.cancel.lockFloorMs);
            localCombat.bufferedAttackUntil = 0;
            localCombat.comboStep = 0;
            localCombat.comboExpiresAt = 0;
            localCombat.predictedStance = targetStance;
            localCombat.predictedStanceUntil = now + 650;
            cur.onCombatSwitchStance(targetStance);
            pushLocalCombatHud(now, true);
            return;
          }
        }

        // Q / R -> active weapon's ability slot 0 / 1 (E stays interact, New World convention)
        if ((key === 'q' || key === 'r') && !e.repeat) {
          if (executeWeaponAbility(key === 'q' ? 0 : 1, performance.now(), serverNow())) {
            e.preventDefault();
            return;
          }
        }

        // Space -> Predicted Smooth Dash Roll (cancels charge/shield!)
        if (e.code === 'Space' && !e.repeat && cur.onCombatDodge) {
          e.preventDefault();
          const now = performance.now();
          const wallNow = serverNow();
          const combat = getActiveCombatState(cur);
          const selfCombat = getSelfCombatPlayer(cur, combat);
          if (selfCombat?.fainted) return;
          if (
            (selfCombat && wallNow < selfCombat.dodgeReadyAt) ||
            now < localCombat.localDodgeReadyAt
          ) {
            return;
          }

          // Cancel charge & shield on dodge roll
          cancelLocalCharge(true);
          if (localCombat.shieldActive) {
            localCombat.shieldActive = false;
            localCombat.shieldLagUntil = now + COMBAT_TUNING.shield.lowerLagMs; // server still gates charge
            cur.onCombatShield?.(false);
          }
          localCombat.actionLockUntil = 0;
          localCombat.bufferedAttackUntil = 0;
          waypoints = [];

          const selfEnt = cur.selfId ? entities.get(cur.selfId) ?? null : null;
          const { x: ndx, y: ndy } = getRollDir(selfEnt);

          if (selfEnt) {
            selfEnt.facing = vectorToDirection(ndx, ndy);
          }
          localCombat.impulseVx = ndx * COMBAT_TUNING.dodge.distance * IMPULSE_DECAY_RATE;
          localCombat.impulseVy = ndy * COMBAT_TUNING.dodge.distance * IMPULSE_DECAY_RATE;
          localCombat.dodgeUntil = now + 180;
          localCombat.dodgeStartedAt = now;
          localCombat.localDodgeReadyAt = now + COMBAT_TUNING.dodge.cooldownMs - 80;
          cancelLocalWindup();

          soundEngine.playDodgeWhoosh();
          cur.onCombatDodge(ndx, ndy);
          pushLocalCombatHud(now, true);
          return;
        }
      }

      if (key === 'e' && !e.repeat) {
        // Hold E next to a downed ally: revive channel, ahead of prop/NPC interact (#189)
        const reviveTarget = findDownedAllyInReach(cur);
        if (reviveTarget && cur.onReviveChannel) {
          e.preventDefault();
          reviveHeldTarget = reviveTarget;
          cur.onReviveChannel(reviveTarget);
          return;
        }
        const {
          selfId,
          roomId,
          players,
          onPropInteract,
          onSelectPlayer,
          onInteractNpc,
          onMove,
        } = cur;
        const selfEnt = selfId ? entities.get(selfId) : null;
        if (selfEnt) {
          const prop = findInteractableNearestProp(roomId, selfEnt.x, selfEnt.y);
          if (prop) {
            e.preventDefault();
            onPropInteract?.(prop);
            return;
          }
          const nearNpc = findNearestNpc(selfEnt, players);
          if (nearNpc) {
            e.preventDefault();
            const npcEnt = entities.get(nearNpc.id);
            const nx = npcEnt?.x ?? nearNpc.x;
            const ny = npcEnt?.y ?? nearNpc.y;
            if (Math.hypot(nx - selfEnt.x, ny - selfEnt.y) > 0.1) {
              selfEnt.facing = vectorToDirection(nx - selfEnt.x, ny - selfEnt.y);
              onMove(selfEnt.x, selfEnt.y, selfEnt.facing, selfEnt.seated);
              lastSendTime = performance.now();
            }
            onSelectPlayer?.(nearNpc);
            onInteractNpc?.(nearNpc);
            return;
          }
        }
      }
      if (MOVE_KEYS.has(key)) {
        if (cur.jamMode && (key === 'a' || key === 's' || key === 'd')) {
          return;
        }
        pressedKeys.add(key);
        waypoints = [];
        pendingNpcInteractId = null;
        pendingNpcRepathed = false;
        pendingPropInteractId = null;
        pendingStallMatId = null;
        if (cur.followTargetId) cur.onStopFollow?.();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'e') stopReviveHold();
      if (e.key === 'Shift') {
        localCombat.shiftHeld = false;
        maybeLowerLocalShield(performance.now());
      }
      pressedKeys.delete(e.key.toLowerCase());
    };

    const handleBlur = () => {
      stopReviveHold();
      pressedKeys.clear();
      resetLocalCombat(true);
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (previewMode) return;
      soundEngine.unlock();
      lastPointerClient = { x: e.clientX, y: e.clientY };
      const worldPt = screenToWorld(e.clientX, e.clientY);
      hoverWorld = worldPt;
      const aim = propsRef.current.aimRef?.current;
      if (aim) {
        aim.x = worldPt.x;
        aim.y = worldPt.y;
      }

      const cur = propsRef.current;
      const {
        selfId,
        roomId,
        stalls,
        onSelectPlayer,
        onFirstMove,
      } = cur;
      const inCombat = Boolean(getRoomDefinition(roomId).combatEnabled);

      // Middle-click: Apex-style world / enemy ping (#318)
      if (e.button === 1 && cur.onPing) {
        e.preventDefault();
        const snap = getActiveCombatState(cur);
        let targetEnemy: { id: string; x: number; y: number } | null = null;
        if (snap) {
          for (let i = 0; i < snap.enemies.length; i++) {
            const foe = snap.enemies[i]!;
            if (!foe.alive || hiddenEnemies.has(foe.id)) continue;
            if (Math.hypot(foe.x - worldPt.x, foe.y - worldPt.y) <= foe.radius + 16) {
              targetEnemy = foe;
              break;
            }
          }
        }
        if (targetEnemy) cur.onPing(targetEnemy.x, targetEnemy.y, 'enemy', targetEnemy.id);
        else cur.onPing(worldPt.x, worldPt.y, 'alert');
        return;
      }

      // Modal Spiral Knights Combat Controls (combat rooms only)
      if (inCombat) {
        // Right-click: open menu on human player when out of combat (or Alt+RMB); otherwise raise shield
        if (e.button === 2) {
          if (!shouldOpenCombatContextMenu(e.altKey, worldPt, serverNow())) {
            e.preventDefault();
            localCombat.rmbHeld = true;
            raiseLocalShield(performance.now());
          }
          return;
        }

        if (e.button !== 0) return;

        // 1. Out-of-combat world props (Adventure Gate, Dungeon Switches, Campfire) remain click-to-walk
        const combatProp = findCombatWorldPropAt(worldPt, roomId);
        if (combatProp) {
          initiatePropWalkInteract(combatProp);
          return;
        }

        // 2. Left-click on another human player targets them without attacking
        const hitPlayer = findHumanAvatarAt(worldPt);
        if (hitPlayer) {
          onSelectPlayer?.(hitPlayer);
          return;
        }

        // 3. Combat LMB: 0ms Predicted Primary Attack + Hold-to-Charge (NEVER A* walk)
        e.preventDefault();
        const now = performance.now();
        const wallNow = serverNow();
        const combat = getActiveCombatState(cur);
        const selfCombat = getSelfCombatPlayer(cur, combat);
        if (selfCombat?.fainted) return;

        localCombat.lmbHeld = true;
        localCombat.lmbDownAt = now;

        if (localCombat.shieldActive) {
          return;
        }

        if (now < localCombat.actionLockUntil) {
          if (localCombat.actionLockUntil - now <= INPUT_BUFFER_WINDOW_MS) {
            localCombat.bufferedAttackUntil = localCombat.actionLockUntil + 80;
          }
          return;
        }

        executePrimaryAttack(now, wallNow, worldPt.x, worldPt.y);
        return;
      }

      // Social rooms: 100% untouched click-to-walk & inspect interaction model
      if (e.button !== 0) return;

      if (cur.loftEditing && cur.onLoftClick?.(worldPt.x, worldPt.y)) return;

      const clickedStall = findStallAt(worldPt, stalls);
      if (clickedStall && isPointOnStallSign(worldPt, clickedStall)) {
        initiateStallInteract(clickedStall);
        return;
      }

      const hitAvatar = findAvatarAt(worldPt);
      if (hitAvatar) {
        pendingStallMatId = null;
        onSelectPlayer?.(hitAvatar);
        if (hitAvatar.provider === 'npc') {
          initiateNpcInteract(hitAvatar);
        }
        return;
      }

      if (clickedStall) {
        initiateStallInteract(clickedStall);
        return;
      }

      const clickedProp = findPropAt(worldPt, roomId);
      if (clickedProp) {
        initiatePropWalkInteract(clickedProp);
        return;
      }

      pendingNpcInteractId = null;
      pendingNpcRepathed = false;
      pendingPropInteractId = null;
      pendingStallMatId = null;
      onSelectPlayer?.(null);
      if (cur.followTargetId) cur.onStopFollow?.();
      const selfEnt = selfId ? entities.get(selfId) : null;
      const path = selfEnt
        ? findPath(roomId, { x: selfEnt.x, y: selfEnt.y }, worldPt)
        : [resolveCollisions(worldPt.x, worldPt.y, PLAYER_RADIUS, roomId)];
      waypoints = path;
      const dest = path[path.length - 1];
      if (dest) {
        ripples.push({ x: dest.x, y: dest.y, createdAt: performance.now() });
      }
      if (!hasMovedOnce && path.length > 0) {
        hasMovedOnce = true;
        onFirstMove?.();
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (previewMode) return;
      const now = performance.now();
      if (e.button === 2) {
        localCombat.rmbHeld = false;
        maybeLowerLocalShield(now);
        return;
      }
      if (e.button === 0 && localCombat.lmbHeld) {
        localCombat.lmbHeld = false;
        if (localCombat.charging) {
          const progress = localCombat.chargeProgress;
          const wasReady = localCombat.chargeReady || progress >= 0.98;
          localCombat.charging = false;
          localCombat.chargeProgress = 0;
          localCombat.chargeReady = false;
          localCombat.chargeReadyFired = false;

          if (wasReady && getRoomDefinition(propsRef.current.roomId).combatEnabled) {
            const selfEnt = propsRef.current.selfId
              ? entities.get(propsRef.current.selfId) ?? null
              : null;
            const aim = resolveAimPoint(selfEnt);
            executeChargeRelease(now, serverNow(), aim.x, aim.y);
          } else {
            propsRef.current.onCombatChargeCancel?.();
            pushLocalCombatHud(now, true);
          }
        }
      }
    };

    const handlePointerCancel = () => {
      if (previewMode) return;
      const now = performance.now();
      localCombat.lmbHeld = false;
      localCombat.rmbHeld = false;
      cancelLocalCharge(true);
      maybeLowerLocalShield(now);
      pushLocalCombatHud(now, true);
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (previewMode) return;
      const inCombat = Boolean(getRoomDefinition(propsRef.current.roomId).combatEnabled);
      if (inCombat) {
        e.preventDefault();
        const hit = shouldOpenCombatContextMenu(
          e.altKey,
          screenToWorld(e.clientX, e.clientY),
          serverNow()
        );
        if (hit) {
          propsRef.current.onSelectPlayer?.(hit);
          propsRef.current.onContextMenuPlayer?.(hit, e.clientX, e.clientY);
        }
        return;
      }
      const hit = findAvatarAt(screenToWorld(e.clientX, e.clientY));
      if (hit) {
        e.preventDefault();
        propsRef.current.onSelectPlayer?.(hit);
        propsRef.current.onContextMenuPlayer?.(hit, e.clientX, e.clientY);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!previewMode) {
        lastPointerClient = { x: e.clientX, y: e.clientY };
        hoverWorld = screenToWorld(e.clientX, e.clientY);
        const aim = propsRef.current.aimRef?.current;
        if (aim) {
          aim.x = hoverWorld.x;
          aim.y = hoverWorld.y;
        }
      }
    };
    const handlePointerLeave = () => {
      lastPointerClient = null;
      hoverWorld = null;
    };

    handleResize();
    // Wheel over HUD panels never reaches the canvas, so they keep scrolling
    const handleWheel = (e: WheelEvent) => {
      if (previewMode) return;
      e.preventDefault();
      // ctrlKey = trackpad pinch (small deltas); deltaMode 1 = lines (Firefox)
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      scaleZoom(Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)));
    };

    window.addEventListener('resize', handleResize);
    canvas.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('contextmenu', handleContextMenu);
    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerleave', handlePointerLeave);

    // One throwing draw call must not kill the loop: schedule first, log at most every 5s
    let lastFrameErrorAt = Number.NEGATIVE_INFINITY;
    let perfSum = 0;
    let perfMax = 0;
    let perfCount = 0;
    let perfWindowAt = 0;
    let perfLabel = '';
    const frame = (now: number) => {
      animId = requestAnimationFrame(frame);
      try {
        const t0 = SHOW_PERF ? performance.now() : 0;
        renderFrame(now);
        if (SHOW_PERF) {
          const ms = performance.now() - t0;
          perfSum += ms;
          perfCount++;
          if (ms > perfMax) perfMax = ms;
          if (now - perfWindowAt >= 1000) {
            perfLabel = `${(perfSum / perfCount).toFixed(2)} ms avg · ${perfMax.toFixed(2)} max`;
            (window as unknown as { __plazaPerf?: unknown }).__plazaPerf = { avg: perfSum / perfCount, max: perfMax };
            perfSum = perfMax = perfCount = 0;
            perfWindowAt = now;
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.font = '12px monospace';
          ctx.fillStyle = 'rgba(0,0,0,0.6)';
          ctx.fillRect(8, viewH - 26, 190, 18);
          ctx.fillStyle = '#a3e635';
          ctx.fillText(perfLabel, 12, viewH - 13);
        }
      } catch (err) {
        ctx.reset?.(); // drop the save() stack and state a throwing draw left behind
        if (now - lastFrameErrorAt > 5000) {
          lastFrameErrorAt = now;
          console.error('[PlazaCanvas] frame error', err);
        }
      }
    };

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
      lastFrameTime = now;
      const wallNow = serverNow();

      const cur = propsRef.current;
      if (cur.roomId !== lastRoomId) {
        lastRoomId = cur.roomId;
        entities.clear();
        waypoints = [];
        ripples.length = 0;
        pendingNpcInteractId = null;
        pendingNpcRepathed = false;
        pendingPropInteractId = null;
        pendingStallMatId = null;
        portalCooldownUntil = now + 1500;
        cameraSnapPending = true;
        resetLocalCombat(false);
        juice.reset();
        seenBrokenDecor.clear();
        clearPotteryBurst();
      }
      // An arena swap keeps the room key but changes the layout under the player (#122)
      const templateId = resolveRoomTemplateId(cur.roomId);
      if (templateId !== lastTemplateId) {
        lastTemplateId = templateId;
        waypoints = [];
        pendingPropInteractId = null;
        cameraSnapPending = true;
        seenBrokenDecor.clear();
        clearPotteryBurst();
        clearEnemyGhosts();
      }

      const inCombat = Boolean(getRoomDefinition(cur.roomId).combatEnabled);
      const combatState = inCombat ? getActiveCombatState(cur) : null;
      const serverVfx = inCombat ? getActiveCombatVfx(cur) : EMPTY_COMBAT_VFX;

      // Sync broken destructible decor colliders & spawn pottery/dust bursts for newly broken props
      const brokenIds = combatState?.brokenDecorIds;
      setBrokenDecor(cur.roomId, brokenIds);
      if (!brokenIds || brokenIds.length === 0) {
        if (seenBrokenDecor.size > 0) seenBrokenDecor.clear();
      } else {
        const roomDecor = getRoomDefinition(cur.roomId).decor;
        for (let i = 0; i < brokenIds.length; i++) {
          const id = brokenIds[i]!;
          if (seenBrokenDecor.has(id)) continue;
          seenBrokenDecor.add(id);
          if (!roomDecor) continue;
          for (let j = 0; j < roomDecor.length; j++) {
            const d = roomDecor[j]!;
            if (d.id !== id) continue;
            const c = decorCollider(d.kind, d.params);
            const cx = c ? (c.kind === 'circle' ? d.x + c.dx : d.x + c.dx + c.width / 2) : d.x;
            const cy = c ? (c.kind === 'circle' ? d.y + c.dy : d.y + c.dy + c.height / 2) : d.y;
            spawnPotteryBurst(cx, cy);
            break;
          }
        }
      }

      combatPlayerMap.clear();
      if (combatState) {
        for (let i = 0; i < combatState.players.length; i++) {
          const cp = combatState.players[i]!;
          combatPlayerMap.set(cp.connectionId, cp);
        }
      }
      const selfCombat = cur.selfId ? (combatPlayerMap.get(cur.selfId) ?? null) : null;

      if (selfCombat) {
        if (localCombat.predictedStance && selfCombat.stance === localCombat.predictedStance) {
          localCombat.predictedStance = null;
          localCombat.predictedStanceUntil = 0;
        }
        if (
          localCombat.shieldActive &&
          (selfCombat.fainted || selfCombat.shieldBrokenUntil > wallNow)
        ) {
          localCombat.shieldActive = false;
        }
        if (selfCombat.fainted && localCombat.charging) {
          cancelLocalCharge(false);
        }
      }
      if (localCombat.comboStep > 0 && now > localCombat.comboExpiresAt) {
        localCombat.comboStep = 0;
      }

      const activePlayers =
        previewMode && cur.players.length === 0 ? PREVIEW_NPCS : cur.players;

      // Sync render entities with roster + zero-React-churn liveCoordsRef
      const liveCoords = cur.liveCoordsRef?.current;
      liveIds.clear();
      for (let i = 0; i < activePlayers.length; i++) {
        const p = activePlayers[i]!;
        liveIds.add(p.id);
        const live = liveCoords?.get(p.id);
        const existing = entities.get(p.id);
        if (!existing) {
          const sx = live?.x ?? p.x;
          const sy = live?.y ?? p.y;
          entities.set(p.id, {
            x: sx,
            y: sy,
            targetX: sx,
            targetY: sy,
            facing: live?.facing ?? p.facing,
            walkPhase: 0,
            isMoving: false,
            seated: live?.seated ?? Boolean(p.seated),
          });
        } else if (p.id !== cur.selfId) {
          existing.targetX = live?.x ?? p.x;
          existing.targetY = live?.y ?? p.y;
          existing.facing = live?.facing ?? p.facing;
          existing.seated = live?.seated ?? Boolean(p.seated);
        } else if (live?.reconcileNonce && live.reconcileNonce !== lastReconcileNonce) {
          lastReconcileNonce = live.reconcileNonce;
          const rdx = live.x - existing.x;
          const rdy = live.y - existing.y;
          const maxSmoothDist =
            (now - localCombat.leapStartedAt < 600 ? LEAP_SMOOTH_DIST : COMBAT_TUNING.dodge.distance) + 36;
          if (
            inCombat &&
            now < Math.max(localCombat.dodgeUntil, localCombat.abilityDashUntil) &&
            rdx * rdx + rdy * rdy <= maxSmoothDist * maxSmoothDist
          ) {
            // Smoothly steer predicted dash roll onto exact authoritative endpoint
            localCombat.impulseVx = rdx * IMPULSE_DECAY_RATE;
            localCombat.impulseVy = rdy * IMPULSE_DECAY_RATE;
          } else {
            existing.x = live.x;
            existing.y = live.y;
            existing.facing = live.facing;
            existing.seated = live.seated;
            waypoints = [];
          }
        }
      }
      for (const id of entities.keys()) {
        if (!liveIds.has(id)) entities.delete(id);
      }

      // Local player movement, combat speed/impulses, charge, sitting, props & portals
      const selfEntity = !previewMode && cur.selfId ? entities.get(cur.selfId) : undefined;
      if (selfEntity) {
        if (cur.sitRequest && cur.sitRequest.nonce !== lastHandledSitNonce) {
          lastHandledSitNonce = cur.sitRequest.nonce;
          waypoints = [];
          pendingNpcInteractId = null;
          pendingNpcRepathed = false;
          pendingPropInteractId = null;
          pendingStallMatId = null;
          selfEntity.x = cur.sitRequest.x;
          selfEntity.y = cur.sitRequest.y;
          selfEntity.facing = cur.sitRequest.facing;
          selfEntity.isMoving = false;
          selfEntity.seated = true;
          cur.onMove(selfEntity.x, selfEntity.y, selfEntity.facing, true);
          lastSendTime = now;
        }

        if (
          cur.walkToNpcRequest &&
          cur.walkToNpcRequest.nonce !== lastHandledWalkNpcNonce
        ) {
          lastHandledWalkNpcNonce = cur.walkToNpcRequest.nonce;
          const npc = activePlayers.find((p) => p.id === cur.walkToNpcRequest!.npcId);
          if (npc) {
            initiateNpcInteract(npc);
          }
        }

        // Compute combat movement speed multiplier + out-of-combat auto-sprint (#345)
        let speedMult = 1;
        let sprintEligible = !selfEntity.seated;
        if (inCombat) {
          if (selfCombat?.fainted || now < localCombat.rootUntil || (selfCombat?.rootUntil ?? 0) > wallNow) {
            speedMult = 0;
            sprintEligible = false;
          } else {
            const oocReady = wallNow - (selfCombat?.lastCombatAt ?? 0) >= AUTO_SPRINT_OOC_MS;
            if (!oocReady) sprintEligible = false;
            if (localCombat.charging) {
              speedMult *= COMBAT_TUNING.cancel.chargeMoveMult;
              sprintEligible = false;
            } else if (localCombat.shieldActive) {
              speedMult *= SHIELD_CONFIG.moveSpeedMult;
              sprintEligible = false;
            } else if (
              now < localCombat.actionLockUntil &&
              localCombat.actionLockUntil > localCombat.shieldLagUntil // shield lower lag blocks attacks, not movement
            ) {
              speedMult *= COMBAT_TUNING.sword.swingMoveMult;
              sprintEligible = false;
            }
            if (selfCombat && selfCombat.snareUntil > wallNow) {
              speedMult *= 0.55;
              sprintEligible = false;
            }
            if (selfCombat && selfCombat.hasteUntil > wallNow) {
              speedMult *= 1.25;
            }
          }
        }
        const autoSprintMult = computeAutoSprintMult(continuousMoveMs, sprintEligible);
        speedMult *= autoSprintMult;

        let moveX = 0;
        let moveY = 0;
        if (pressedKeys.has('w') || pressedKeys.has('arrowup')) moveY -= 1;
        if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) moveY += 1;
        if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) moveX -= 1;
        if (pressedKeys.has('d') || pressedKeys.has('arrowright')) moveX += 1;

        let isMoving = false;
        if ((moveX !== 0 || moveY !== 0) && speedMult > 0) {
          selfEntity.seated = false;
          const len = Math.hypot(moveX, moveY) || 1;
          const stepDist = PLAYER_SPEED * speedMult * dt;
          const next = resolveCollisions(
            selfEntity.x + (moveX / len) * stepDist,
            selfEntity.y + (moveY / len) * stepDist,
            PLAYER_RADIUS,
            cur.roomId
          );
          selfEntity.x = next.x;
          selfEntity.y = next.y;
          if (!inCombat || (!localCombat.charging && now >= localCombat.actionLockUntil)) {
            selfEntity.facing = vectorToDirection(moveX, moveY);
          }
          isMoving = true;
          if (!hasMovedOnce) {
            hasMovedOnce = true;
            cur.onFirstMove?.();
          }
        } else if (waypoints.length > 0 && speedMult > 0) {
          selfEntity.seated = false;
          let remaining = PLAYER_SPEED * speedMult * dt;
          while (waypoints.length > 0 && remaining > 0) {
            const target = waypoints[0]!;
            const dx = target.x - selfEntity.x;
            const dy = target.y - selfEntity.y;
            const dist = Math.hypot(dx, dy);

            if (dist <= Math.max(4, remaining)) {
              const snapped = resolveCollisions(target.x, target.y, PLAYER_RADIUS, cur.roomId);
              selfEntity.x = snapped.x;
              selfEntity.y = snapped.y;
              if (dist > 0.1) selfEntity.facing = vectorToDirection(dx, dy);
              waypoints.shift();
              remaining -= dist;
              isMoving = true;
            } else {
              const prevX = selfEntity.x;
              const prevY = selfEntity.y;
              const next = resolveCollisions(
                selfEntity.x + (dx / dist) * remaining,
                selfEntity.y + (dy / dist) * remaining,
                PLAYER_RADIUS,
                cur.roomId
              );
              selfEntity.x = next.x;
              selfEntity.y = next.y;
              selfEntity.facing = vectorToDirection(dx, dy);
              isMoving = true;
              if (Math.hypot(next.x - prevX, next.y - prevY) < remaining * 0.12) {
                waypoints = [];
              }
              break;
            }
          }
          if (waypoints.length === 0) {
            cur.onMove(selfEntity.x, selfEntity.y, selfEntity.facing, false);
            lastSendTime = now;
          }
        } else if (cur.followTargetId && speedMult > 0) {
          const targetEnt = entities.get(cur.followTargetId);
          if (targetEnt) {
            const dx = targetEnt.x - selfEntity.x;
            const dy = targetEnt.y - selfEntity.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 44) {
              selfEntity.seated = false;
              const step = Math.min(dist - 38, PLAYER_SPEED * speedMult * dt);
              const next = resolveCollisions(
                selfEntity.x + (dx / dist) * step,
                selfEntity.y + (dy / dist) * step,
                PLAYER_RADIUS,
                cur.roomId
              );
              selfEntity.x = next.x;
              selfEntity.y = next.y;
              selfEntity.facing = vectorToDirection(dx, dy);
              isMoving = true;
            }
          }
        }

        // Apply smooth exponential-decay combat velocity impulses (sword lunges, charge lunges, dash roll)
        if (
          inCombat &&
          (Math.abs(localCombat.impulseVx) > 2 || Math.abs(localCombat.impulseVy) > 2)
        ) {
          selfEntity.seated = false;
          const next = resolveCollisions(
            selfEntity.x + localCombat.impulseVx * dt,
            selfEntity.y + localCombat.impulseVy * dt,
            PLAYER_RADIUS,
            cur.roomId
          );
          selfEntity.x = next.x;
          selfEntity.y = next.y;
          const decay = Math.exp(-IMPULSE_DECAY_RATE * dt);
          localCombat.impulseVx *= decay;
          localCombat.impulseVy *= decay;
          isMoving = true;
        } else {
          localCombat.impulseVx = 0;
          localCombat.impulseVy = 0;
        }

        // Update auto-sprint timer & subtle dust puffs while sprinting (#345)
        if (isMoving && sprintEligible && !selfEntity.seated) {
          const stepMs = dt * 1000;
          continuousMoveMs += stepMs;
          if (autoSprintMult > 1.05) {
            sprintDustCooldownMs -= stepMs;
            if (sprintDustCooldownMs <= 0) {
              spawnSprintDust(selfEntity.x, selfEntity.y);
              sprintDustCooldownMs = 135;
            }
          }
        } else {
          continuousMoveMs = 0;
          sprintDustCooldownMs = 0;
        }

        const selfLive = liveCoords && cur.selfId ? liveCoords.get(cur.selfId) : undefined;
        const livePush = selfLive?.push;
        // The field is the signal: cleared once applied, so a server seq that restarts per room cannot hide a push
        if (livePush) {
          // Applied: moves may carry this push's ack from now on (sendMove waits for this)
          selfLive!.push = undefined;
          // A 0 ms push is a door or gate swap: a new room, even when it reuses the template
          if (livePush.durMs === 0) {
            pendingNpcInteractId = null;
            pendingPropInteractId = null;
            cameraSnapPending = true;
            seenBrokenDecor.clear();
            clearPotteryBurst();
            clearEnemyGhosts();
          }
          pushSlide.fromX = selfEntity.x;
          pushSlide.fromY = selfEntity.y;
          pushSlide.toX = livePush.x;
          pushSlide.toY = livePush.y;
          pushSlide.startedAt = now;
          pushSlide.durMs = Math.max(1, livePush.durMs);
          localCombat.impulseVx = 0;
          localCombat.impulseVy = 0;
          waypoints = [];
        }
        if (pushSlide.durMs > 0) {
          // Overrides input for the slide; ease-out cubic
          const t = Math.min(1, (now - pushSlide.startedAt) / pushSlide.durMs);
          const e = 1 - (1 - t) ** 3;
          selfEntity.x = pushSlide.fromX + (pushSlide.toX - pushSlide.fromX) * e;
          selfEntity.y = pushSlide.fromY + (pushSlide.toY - pushSlide.fromY) * e;
          isMoving = true;
          if (t >= 1) pushSlide.durMs = 0;
        }

        // Write latest selfEntity coords back into liveCoordsRef every frame so CombatBar always has fresh coords
        if (liveCoords && cur.selfId) {
          const existingLive = liveCoords.get(cur.selfId);
          if (existingLive) {
            existingLive.x = selfEntity.x;
            existingLive.y = selfEntity.y;
            existingLive.facing = selfEntity.facing;
            existingLive.seated = selfEntity.seated;
          } else {
            liveCoords.set(cur.selfId, {
              x: selfEntity.x,
              y: selfEntity.y,
              facing: selfEntity.facing,
              seated: selfEntity.seated,
            });
          }
        }

        // Hold-to-Charge progression + Input Buffer flush (combat rooms only)
        if (inCombat) {
          if (
            localCombat.lmbHeld &&
            !localCombat.charging &&
            !localCombat.shieldActive &&
            now >= localCombat.shieldLagUntil &&
            !selfCombat?.fainted &&
            now - localCombat.lmbDownAt >= COMBAT_TUNING.cancel.chargeHoldMs
          ) {
            const stance = getSelfStance(selfCombat, now);
            const haste = selfCombat?.loadout ? computeCombatStats(selfCombat.loadout).haste : 6;
            localCombat.charging = true;
            localCombat.chargeStartedAt = now;
            localCombat.chargeDurationMs = getWeaponChargeTimeMs(stance, haste, getRunBuffMult(selfCombat?.runBuffs, 'hasteMult'));
            localCombat.chargeProgress = 0;
            localCombat.chargeReady = false;
            localCombat.chargeReadyFired = false;
            const aim = resolveAimPoint(selfEntity);
            cur.onCombatChargeStart?.(aim.x, aim.y);
          }

          if (localCombat.charging) {
            localCombat.chargeProgress = Math.min(
              1,
              (now - localCombat.chargeStartedAt) / Math.max(1, localCombat.chargeDurationMs)
            );
            const aim = resolveAimPoint(selfEntity);
            const adx = aim.x - selfEntity.x;
            const ady = aim.y - selfEntity.y;
            if (adx * adx + ady * ady > 1) {
              selfEntity.facing = vectorToDirection(adx, ady);
            }
            if (localCombat.chargeProgress >= 1 && !localCombat.chargeReadyFired) {
              localCombat.chargeReady = true;
              localCombat.chargeReadyFired = true;
              soundEngine.playChargeReady();
              juice.spawnChargeReadyFlash(selfEntity.x, selfEntity.y);
            }
          }

          if (localCombat.bufferedAttackUntil > 0) {
            if (now > localCombat.bufferedAttackUntil) {
              localCombat.bufferedAttackUntil = 0;
            } else if (
              now >= localCombat.actionLockUntil &&
              !localCombat.shieldActive &&
              !localCombat.charging &&
              !selfCombat?.fainted
            ) {
              localCombat.bufferedAttackUntil = 0;
              const aim = resolveAimPoint(selfEntity);
              executePrimaryAttack(now, wallNow, aim.x, aim.y);
            }
          }

          pushLocalCombatHud(now);
        }

        const wasMoving = selfEntity.isMoving;
        selfEntity.isMoving = isMoving;
        if (isMoving) {
          selfEntity.walkPhase += dt * 13;
          if (now - lastSendTime > 55) {
            cur.onMove(selfEntity.x, selfEntity.y, selfEntity.facing, false);
            lastSendTime = now;
          }
        } else if (wasMoving) {
          cur.onMove(selfEntity.x, selfEntity.y, selfEntity.facing, false);
          lastSendTime = now;
        }

        if (pendingNpcInteractId) {
          const targetNpc = activePlayers.find((p) => p.id === pendingNpcInteractId);
          if (!targetNpc) {
            pendingNpcInteractId = null;
            pendingNpcRepathed = false;
          } else {
            const npcEnt = entities.get(targetNpc.id);
            const nx = npcEnt?.x ?? targetNpc.x;
            const ny = npcEnt?.y ?? targetNpc.y;
            const dist = Math.hypot(selfEntity.x - nx, selfEntity.y - ny);
            if (dist <= NPC_INTERACT_RANGE) {
              pendingNpcInteractId = null;
              pendingNpcRepathed = false;
              waypoints = [];
              selfEntity.isMoving = false;
              if (dist > 0.1) {
                selfEntity.facing = vectorToDirection(nx - selfEntity.x, ny - selfEntity.y);
              }
              cur.onMove(selfEntity.x, selfEntity.y, selfEntity.facing, false);
              lastSendTime = now;
              cur.onInteractNpc?.(targetNpc);
            } else if (waypoints.length === 0) {
              if (!pendingNpcRepathed) {
                pendingNpcRepathed = true;
                waypoints = findPath(
                  cur.roomId,
                  { x: selfEntity.x, y: selfEntity.y },
                  { x: nx, y: ny }
                );
                if (waypoints.length === 0) {
                  pendingNpcInteractId = null;
                  pendingNpcRepathed = false;
                }
              } else {
                pendingNpcInteractId = null;
                pendingNpcRepathed = false;
              }
            }
          }
        }

        if (pendingPropInteractId) {
          const targetProp = getRoomDefinition(cur.roomId).props.find(
            (pr) => pr.id === pendingPropInteractId
          );
          if (
            !targetProp ||
            targetProp.kind === 'club_decor_slot'
          ) {
            pendingPropInteractId = null;
          } else if (
            Math.hypot(selfEntity.x - targetProp.x, selfEntity.y - targetProp.y) <=
            targetProp.radius
          ) {
            pendingPropInteractId = null;
            waypoints = [];
            selfEntity.isMoving = false;
            cur.onMove(selfEntity.x, selfEntity.y, selfEntity.facing, false);
            lastSendTime = now;
            cur.onPropInteract?.(targetProp);
          } else if (waypoints.length === 0) {
            pendingPropInteractId = null;
          }
        }

        if (pendingStallMatId) {
          let targetStall: MarketStallState | null = null;
          const stallsList = cur.stalls;
          if (stallsList) {
            for (let i = 0; i < stallsList.length; i++) {
              const s = stallsList[i]!;
              if (s.matId === pendingStallMatId) {
                targetStall = s;
                break;
              }
            }
          }
          if (!targetStall) {
            pendingStallMatId = null;
          } else {
            const dist = Math.hypot(selfEntity.x - targetStall.x, selfEntity.y - targetStall.y);
            if (dist <= 92) {
              pendingStallMatId = null;
              waypoints = [];
              selfEntity.isMoving = false;
              if (dist > 0.1) {
                selfEntity.facing = vectorToDirection(
                  targetStall.x - selfEntity.x,
                  targetStall.y - selfEntity.y
                );
              }
              cur.onMove(selfEntity.x, selfEntity.y, selfEntity.facing, false);
              lastSendTime = now;
              cur.onSelectStall?.(targetStall);
            } else if (waypoints.length === 0) {
              pendingStallMatId = null;
            }
          }
        }

        if (cur.activeNpcDialogueId) {
          const dlgEnt = entities.get(cur.activeNpcDialogueId);
          const dlgPlayer = dlgEnt
            ? null
            : activePlayers.find((p) => p.id === cur.activeNpcDialogueId);
          const nx = dlgEnt?.x ?? dlgPlayer?.x;
          const ny = dlgEnt?.y ?? dlgPlayer?.y;
          if (
            nx === undefined ||
            ny === undefined ||
            Math.hypot(selfEntity.x - nx, selfEntity.y - ny) > NPC_DIALOGUE_DISMISS_RANGE
          ) {
            cur.onCloseNpcDialogue?.();
          }
        }

        const nearProp = findInteractableNearestProp(cur.roomId, selfEntity.x, selfEntity.y);
        const nearPropId = nearProp?.id ?? null;
        if (nearPropId !== lastNearbyPropId) {
          lastNearbyPropId = nearPropId;
          cur.onNearbyPropChange?.(nearProp);
        }

        const nearNpc = findNearestNpc(selfEntity, activePlayers);
        const nearNpcId = nearNpc?.id ?? null;
        if (nearNpcId !== lastNearbyNpcId) {
          lastNearbyNpcId = nearNpcId;
          cur.onNearbyNpcChange?.(nearNpc);
        }

        if (now >= portalCooldownUntil) {
          const portal = findTriggeredPortal(cur.roomId, selfEntity.x, selfEntity.y);
          if (portal) {
            portalCooldownUntil = now + 2000;
            waypoints = [];
            cur.onSwitchRoom(portal.targetRoomId, { x: portal.spawnX, y: portal.spawnY });
          }
        }
      }

      // Smooth interpolation for remote players & NPCs
      const lerpFactor = 1 - Math.exp(-9 * dt);
      for (const [id, ent] of entities.entries()) {
        if (id === cur.selfId) continue;
        const dx = ent.targetX - ent.x;
        const dy = ent.targetY - ent.y;
        if (dx * dx + dy * dy > 0.64) {
          ent.x += dx * lerpFactor;
          ent.y += dy * lerpFactor;
          ent.isMoving = true;
          ent.walkPhase += dt * 11;
        } else {
          ent.x = ent.targetX;
          ent.y = ent.targetY;
          ent.isMoving = false;
        }
      }

      // Smooth camera tracking
      const roomSize = getRoomSize(cur.roomId);
      let camX = previewMode
        ? roomSize.width / 2 + Math.sin(now * 0.00025) * 90
        : (selfEntity?.x ?? roomSize.width / 2);
      let camY = previewMode
        ? roomSize.height / 2 + Math.cos(now * 0.0002) * 55
        : (selfEntity?.y ?? roomSize.height / 2);

      if (zoom !== zoomTarget) {
        zoom += (zoomTarget - zoom) * (1 - Math.exp(-12 * dt));
        if (Math.abs(zoomTarget - zoom) < 0.002) zoom = zoomTarget;
      }
      const isCombat = !previewMode && Boolean(getRoomDefinition(cur.roomId).combatEnabled);
      const padTopPx = previewMode ? 0 : 56;
      const padBottomPx = previewMode ? 0 : isCombat ? 165 : 72;
      camX = clampCameraAxis(camX, viewW, roomSize.width, zoom);
      camY = clampCameraAxis(camY, viewH, roomSize.height, zoom, padTopPx, padBottomPx);

      if (cameraSnapPending && (selfEntity || previewMode)) {
        cameraSnapPending = false;
        camera.x = camX;
        camera.y = camY;
      } else {
        const camSmooth = 1 - Math.exp(-7 * dt);
        camera.x += (camX - camera.x) * camSmooth;
        camera.y += (camY - camera.y) * camSmooth;
      }

      // Fix Cursor Aim Drift: recompute hoverWorld & aimRef every frame after camera updates!
      if (!previewMode && lastPointerClient) {
        hoverWorld = screenToWorld(lastPointerClient.x, lastPointerClient.y);
        const aim = cur.aimRef?.current;
        if (aim) {
          aim.x = hoverWorld.x;
          aim.y = hoverWorld.y;
        }
      }

      // Step combat juice (hitstop, micro-shake, particles, 60fps enemy interpolation, VFX ingest & dedup)
      const dtMs = dt * 1000;
      const juiceStep = inCombat ? juice.step(dtMs, wallNow) : null;
      if (inCombat && combatState) {
        juice.updateEnemyInterp(combatState.enemies, juiceStep?.hitstopped ? 0 : dtMs);
        juice.ingestVfx(serverVfx, cur.selfId, wallNow);

        // Pulse local shield dome on server-confirmed block/bump
        if (cur.selfId && serverVfx.length > 0) {
          for (let i = 0; i < serverVfx.length; i++) {
            const ev = serverVfx[i]!;
            if (
              (ev.kind === 'shield_block' || ev.kind === 'shield_bump') &&
              (ev.targetId === cur.selfId || ev.casterId === cur.selfId) &&
              wallNow - ev.timestamp < 140
            ) {
              localCombat.shieldPulseUntil = Math.max(localCombat.shieldPulseUntil, wallNow + 240);
            }
          }
        }

        // Prune expired or server-acknowledged local predicted VFX (zero double-rendering!)
        for (let i = localVfx.length - 1; i >= 0; i--) {
          const lv = localVfx[i]!;
          if (wallNow - lv.timestamp > LOCAL_VFX_MAX_AGE_MS) {
            localVfx.splice(i, 1);
            continue;
          }
          if (lv.castNonce) {
            let matched = false;
            for (let j = 0; j < serverVfx.length; j++) {
              const sv = serverVfx[j]!;
              if (sv.castNonce === lv.castNonce) {
                // The echo is stamped ~RTT/2 after the prediction. Keep the earlier time so the
                // animation continues instead of restarting (Fortune's Roll die popped twice).
                if (lv.timestamp < sv.timestamp) sv.timestamp = lv.timestamp;
                matched = true;
                break;
              }
            }
            if (matched) {
              localVfx.splice(i, 1);
            }
          }
        }

        mergedVfx.length = 0;
        for (let i = 0; i < serverVfx.length; i++) {
          mergedVfx.push(serverVfx[i]!);
        }
        for (let i = 0; i < localVfx.length; i++) {
          mergedVfx.push(localVfx[i]!);
        }
      } else {
        mergedVfx.length = 0;
      }

      const hoveredEnemy = !previewMode && hoverWorld && inCombat ? findEnemyAt(hoverWorld) : null;
      const rawHoveredStall =
        !previewMode && hoverWorld && !inCombat ? findStallAt(hoverWorld, cur.stalls) : null;
      const hoveringStallSign =
        rawHoveredStall !== null &&
        hoverWorld !== null &&
        isPointOnStallSign(hoverWorld, rawHoveredStall);
      const hoveredCombatProp =
        !previewMode && hoverWorld && inCombat
          ? findCombatWorldPropAt(hoverWorld, cur.roomId)
          : null;
      const hoveredAvatar =
        !previewMode && hoverWorld && !hoveringStallSign
          ? inCombat
            ? !hoveredCombatProp
              ? findHumanAvatarAt(hoverWorld)
              : null
            : findAvatarAt(hoverWorld)
          : null;
      const hoveredStall = hoveredAvatar ? null : rawHoveredStall;
      const rawHoveredProp =
        !previewMode && hoverWorld
          ? inCombat
            ? hoveredCombatProp
            : !hoveredAvatar && !hoveredStall && !hoveredEnemy
              ? findPropAt(hoverWorld, cur.roomId)
              : null
          : null;
      let hoveredProp = rawHoveredProp;
      if (hoveredProp && cur.stalls && cur.stalls.length > 0) {
        for (let i = 0; i < cur.stalls.length; i++) {
          if (cur.stalls[i]!.matId === hoveredProp.id) {
            hoveredProp = null;
            break;
          }
        }
      }
      // Personal Loft furniture or Club Lounge decor share one grid editor (#191)
      const loftLayout: readonly GridLayoutItem[] | null = cur.loft?.layout ?? cur.clubLounge?.layout ?? null;
      const grid = cur.loft ? LOFT_GRID : getClubGrid();
      const loftEditing = Boolean(cur.loftEditing && loftLayout && !previewMode);
      const loftPlacing = loftEditing ? cur.loftPlacing ?? null : null;
      let loftHoverIndex = -1;
      if (loftLayout) {
        if (loftEditing && !loftPlacing && hoverWorld) {
          loftHoverIndex = findLoftItemAt(
            loftLayout,
            Math.floor(hoverWorld.x / LOFT_TILE),
            Math.floor(hoverWorld.y / LOFT_TILE),
            grid
          );
        }
        loftView.grid = grid;
        loftView.layout = loftLayout;
        loftView.editing = loftEditing;
        loftView.hoveredIndex = loftHoverIndex;
        loftView.liftedIndex = loftPlacing?.fromIndex ?? -1;
        if (loftPlacing && hoverWorld) {
          if (
            hoverWorld !== ghostKeyHover ||
            loftPlacing !== ghostKeyPlacing ||
            loftLayout !== ghostKeyLayout
          ) {
            ghostKeyHover = hoverWorld;
            ghostKeyPlacing = loftPlacing;
            ghostKeyLayout = loftLayout;
            const cell = snapLoftCell(hoverWorld.x, hoverWorld.y, loftPlacing.itemId, loftPlacing.rot, grid);
            loftView.ghostGx = cell.gx;
            loftView.ghostGy = cell.gy;
            loftView.ghostRot = loftPlacing.rot;
            loftView.ghostValid = validateGridLayout(
              buildLoftCandidate(loftLayout, loftPlacing, cell.gx, cell.gy),
              grid,
              loftLayout
            ).ok;
          }
          loftView.ghostItemId = loftPlacing.itemId;
        } else {
          loftView.ghostItemId = null;
        }
        drawOptions.loft = loftView;
      } else {
        drawOptions.loft = null;
      }
      // Edit mode: furniture picks up instead of sitting
      if (loftEditing) hoveredProp = null;

      const nextCursor = previewMode
        ? 'default'
        : loftPlacing
          ? 'grabbing'
          : loftHoverIndex >= 0
            ? 'pointer'
            : inCombat
          ? hoveredProp || hoveredAvatar
            ? 'pointer'
            : 'crosshair'
          : hoveredEnemy || hoveredAvatar || hoveredProp || hoveredStall
            ? 'pointer'
            : 'default';
      if (nextCursor !== lastCursor) {
        lastCursor = nextCursor;
        canvas.style.cursor = nextCursor;
      }

      // Render pass
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = getRoomDefinition(cur.roomId).backdropColor;
      ctx.fillRect(0, 0, viewW, viewH);

      const { offsetX, offsetY } = getOffset();
      const shakeX = juiceStep ? juiceStep.shakeX : 0;
      const shakeY = juiceStep ? juiceStep.shakeY : 0;
      drawOptions.brews = cur.brews;
      drawOptions.brewEvents = cur.brewEvents;
      drawOptions.jamNotes = cur.jamNotes;
      drawOptions.tabletops = cur.tabletops;
      drawOptions.sketch = cur.sketch;
      drawOptions.tileFlip = cur.tileFlip;
      // Combat ground & foreground are rendered directly below with juice + local overlays
      drawOptions.combatState = null;
      drawOptions.combatVfx = undefined;
      drawOptions.clubLounge = clubLoungeRef.current;
      drawOptions.hoveredPropId = hoveredProp?.id ?? null;
      drawOptions.deepways = cur.deepways === true;
      drawOptions.wallNow = wallNow;

      ctx.save();
      ctx.translate(offsetX + shakeX, offsetY + shakeY);
      ctx.scale(zoom, zoom);

      drawRoomGround(ctx, now, cur.roomId, drawOptions);

      lightBuf.length = 0;
      lightBonusBuf.length = 0;
      for (let i = 0; i < activePlayers.length; i++) {
        const pl = activePlayers[i]!;
        const ent = entities.get(pl.id);
        if (ent) {
          lightBuf.push(ent.x, ent.y, combatPlayerMap.get(pl.id)?.fainted ? 1 : 0);
          lightBonusBuf.push(
            pl.heldItemId ? getHeldLightBonusPx(getPocketItemDef(pl.heldItemId).heldVisual) : 0
          );
        }
      }
      // Darkness covers only the visible part of the room (#167): integer world rect, clamped to the room
      const lightX = Math.max(0, Math.floor(screenToWorldAxis(0, offsetX + shakeX, zoom)));
      const lightY = Math.max(0, Math.floor(screenToWorldAxis(0, offsetY + shakeY, zoom)));
      drawDungeonLighting(
        ctx,
        cur.roomId,
        lightX,
        lightY,
        Math.min(roomSize.width, Math.ceil(screenToWorldAxis(viewW, offsetX + shakeX, zoom))) - lightX,
        Math.min(roomSize.height, Math.ceil(screenToWorldAxis(viewH, offsetY + shakeY, zoom))) - lightY,
        lightBuf,
        now,
        lightBonusBuf
      );

      // Fog of war (#316): decide once per frame what the party cannot see
      updateHiddenEntities(cur.roomId, combatState, lightBuf, wallNow, juice, lightBonusBuf);
      // Combat ground layer (telegraphs, bombs, pickups, 60fps interpolated enemies with hit-flash & recoil)
      if (inCombat && combatState) {
        drawCombatGround(ctx, now, combatState, wallNow, juice, cur.selfId, getDungeonArena(cur.roomId)?.element);
        drawEnemyGhosts(ctx, wallNow);
      }

      // Pottery shards & dust puffs from broken destructible decor (allocation-free)
      if (ppActive > 0) {
        const shardDrag = Math.exp(-dt * 3.2);
        const dustDrag = Math.exp(-dt * 4.8);
        let alive = 0;
        ctx.save();
        for (let i = 0; i < POTTERY_MAX; i++) {
          const life = ppLife[i]!;
          if (life <= 0) continue;
          const age = ppAge[i]! + dtMs;
          if (age >= life) {
            ppLife[i] = 0;
            continue;
          }
          ppAge[i] = age;
          alive++;
          const isDust = ppKind[i] === 1;
          let vx = ppVx[i]!;
          let vy = ppVy[i]!;
          if (isDust) {
            vx *= dustDrag;
            vy = vy * dustDrag - 12 * dt;
          } else {
            vx *= shardDrag;
            vy = vy * shardDrag + 240 * dt;
          }
          ppVx[i] = vx;
          ppVy[i] = vy;
          const px = (ppX[i] = ppX[i]! + vx * dt);
          const py = (ppY[i] = ppY[i]! + vy * dt);
          const t = age / life;
          ctx.globalAlpha = (1 - t) * (isDust ? 0.65 : 0.95);
          ctx.fillStyle = ppColor[i]!;
          if (isDust) {
            ctx.beginPath();
            ctx.arc(px, py, ppSize[i]! * (0.7 + t * 0.8), 0, Math.PI * 2);
            ctx.fill();
          } else {
            const sz = ppSize[i]!;
            ctx.beginPath();
            ctx.moveTo(px - sz, py - sz * 0.5);
            ctx.lineTo(px + sz, py - sz * 0.2);
            ctx.lineTo(px + sz * 0.2, py + sz);
            ctx.closePath();
            ctx.fill();
          }
        }
        ctx.restore();
        ppActive = alive;
      }

      // Lantern Market pop-up stall counters (ground layer, beneath avatars)
      if (cur.stalls && cur.stalls.length > 0) {
        for (let i = 0; i < cur.stalls.length; i++) {
          const stall = cur.stalls[i]!;
          drawMarketStallCounter(ctx, stall, hoveredStall?.matId === stall.matId);
        }
      }

      // Proximity chat earshot ring
      if (!previewMode && cur.chatScope === 'nearby' && selfEntity) {
        ctx.save();
        ctx.fillStyle = 'rgba(129, 140, 248, 0.08)';
        ctx.strokeStyle = 'rgba(165, 180, 252, 0.55)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([7, 7]);
        ctx.beginPath();
        ctx.arc(selfEntity.x, selfEntity.y, PROXIMITY_CHAT_RADIUS, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Social room hover reticle (open ground only)
      if (
        !previewMode &&
        !inCombat &&
        hoverWorld &&
        !hoveredEnemy &&
        !hoveredAvatar &&
        !hoveredProp &&
        !hoveredStall &&
        hoverWorld.x > 20 &&
        hoverWorld.x < roomSize.width - 20 &&
        hoverWorld.y > 20 &&
        hoverWorld.y < roomSize.height - 20
      ) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(hoverWorld.x, hoverWorld.y, 12, 6, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Interactive prop luminous hover ring
      if (hoveredProp) {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.005);
        const ringRx = 24 + pulse * 3;
        const ringRy = 12 + pulse * 1.6;
        ctx.save();
        ctx.fillStyle = `rgba(254, 240, 138, ${0.1 + pulse * 0.07})`;
        ctx.beginPath();
        ctx.ellipse(hoveredProp.x, hoveredProp.y + 4, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(254, 243, 199, ${0.62 + pulse * 0.28})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(hoveredProp.x, hoveredProp.y + 4, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Click ripples & target dot
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rip = ripples[i]!;
        const age = now - rip.createdAt;
        if (age > 550) {
          ripples.splice(i, 1);
          continue;
        }
        const progress = age / 550;
        ctx.strokeStyle = `rgba(254, 240, 138, ${1 - progress})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(rip.x, rip.y, 8 + progress * 22, 4 + progress * 11, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (!previewMode && waypoints.length > 0 && selfEntity) {
        ctx.save();
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.55)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo(selfEntity.x, selfEntity.y + 8);
        for (const wp of waypoints) {
          ctx.lineTo(wp.x, wp.y);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        const dest = waypoints[waypoints.length - 1]!;
        ctx.fillStyle = 'rgba(254, 240, 138, 0.9)';
        ctx.beginPath();
        ctx.ellipse(dest.x, dest.y, 5, 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (!previewMode && cur.followTargetId && selfEntity) {
        const targetEnt = entities.get(cur.followTargetId);
        if (targetEnt) {
          ctx.save();
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 6]);
          ctx.beginPath();
          ctx.moveTo(selfEntity.x, selfEntity.y + 8);
          ctx.lineTo(targetEnt.x, targetEnt.y + 8);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      }

      // Y-sorted avatars (reusing sortedPlayers buffer for zero GC)
      sortedPlayers.length = 0;
      for (let i = 0; i < activePlayers.length; i++) {
        sortedPlayers.push(activePlayers[i]!);
      }
      sortedPlayers.sort(
        (a, b) => (entities.get(a.id)?.y ?? a.y) - (entities.get(b.id)?.y ?? b.y)
      );

      let selfWeaponTrailColor: string | null = null;
      const selfAimPt = inCombat && selfEntity ? resolveAimPoint(selfEntity) : null;

      for (let i = 0; i < sortedPlayers.length; i++) {
        const p = sortedPlayers[i]!;
        const ent = entities.get(p.id);
        if (!ent) continue;

        const isMuted = Boolean(cur.mutedPlayerIds?.has(p.id));
        const speech =
          !isMuted && p.lastMessage && wallNow - p.lastMessage.timestamp < 7500
            ? {
              text: cur.languageFilter ? maskChatCached(p.lastMessage.text) : p.lastMessage.text,
              ageMs: wallNow - p.lastMessage.timestamp,
              scope: p.lastMessage.scope,
            }
            : null;
        const emote =
          !isMuted && p.lastEmote && wallNow - p.lastEmote.timestamp < 3200
            ? { emote: p.lastEmote.emote, ageMs: wallNow - p.lastEmote.timestamp }
            : null;

        const errandBadge =
          cur.activeErrandNpcId === p.id
            ? 'active'
            : cur.availableErrandNpcIds?.has(p.id)
              ? 'available'
              : null;

        const combatPlayer = combatPlayerMap.get(p.id) ?? null;
        const cloakColor = combatPlayer
          ? (getCombatGearDef(combatPlayer.loadout.cloakId)?.cloakColor ?? null)
          : null;
        const weaponTrailColor = combatPlayer
          ? (getCombatGearDef(combatPlayer.loadout.weaponId)?.weaponTrailColor ??
              getCombatGearDef(combatPlayer.loadout.cloakId)?.weaponTrailColor ??
              null)
          : null;
        const isSelf = p.id === cur.selfId;
        if (isSelf) {
          selfWeaponTrailColor = weaponTrailColor;
        }
        const dodgeGlow = Boolean(
          (combatPlayer && combatPlayer.dodgeIframeUntil > wallNow) ||
            (isSelf && inCombat && now < localCombat.dodgeUntil)
        );

        let combatAnim: AvatarCombatAnim | null = null;
        if (inCombat && p.provider !== 'npc') {
          if (isSelf) {
            const stance = getSelfStance(combatPlayer, now);
            const swingElapsed = now - localCombat.swingStartedAt;
            const swingActive =
              localCombat.swingDurationMs > 0 &&
              swingElapsed >= 0 &&
              swingElapsed < localCombat.swingDurationMs;
            const attackPhase = swingActive ? swingElapsed / localCombat.swingDurationMs : 0;
            // swingStartedAt is the strike; the windup runs in the swingWindupMs before it
            const inWindup =
              localCombat.swingDurationMs > 0 &&
              swingElapsed < 0 &&
              swingElapsed >= -localCombat.swingWindupMs;
            const liveAimAngle =
              selfAimPt && (selfAimPt.x - ent.x) ** 2 + (selfAimPt.y - ent.y) ** 2 > 1
                ? Math.atan2(selfAimPt.y - ent.y, selfAimPt.x - ent.x)
                : Math.atan2(directionToVector(ent.facing).y, directionToVector(ent.facing).x);

            selfCombatAnim.weapon = getWeaponArchetype(stance);
            selfCombatAnim.aimAngleRad = swingActive || inWindup ? localCombat.swingAimAngle : liveAimAngle;
            selfCombatAnim.attackPhase = attackPhase;
            selfCombatAnim.windup = inWindup ? 1 + swingElapsed / localCombat.swingWindupMs : 0;
            selfCombatAnim.comboStep = swingActive || inWindup ? localCombat.swingComboStep : 0;
            selfCombatAnim.lungePx = swingActive
              ? Math.sin(attackPhase * Math.PI) * localCombat.swingLungePx
              : 0;
            selfCombatAnim.chargeProgress = localCombat.charging ? localCombat.chargeProgress : 0;
            selfCombatAnim.shieldActive = localCombat.shieldActive;
            selfCombatAnim.weaponTrailColor = weaponTrailColor;
            selfCombatAnim.heat = combatPlayer?.heat ?? 0;
            combatAnim = selfCombatAnim;
          } else if (combatPlayer && !combatPlayer.fainted) {
            let remoteCharge = 0;
            if (combatPlayer.chargingSince !== null && combatPlayer.chargeReadyAt !== null) {
              const total = Math.max(1, combatPlayer.chargeReadyAt - combatPlayer.chargingSince);
              remoteCharge = Math.max(
                0,
                Math.min(1, (wallNow - combatPlayer.chargingSince) / total)
              );
            }
            const lockRem = combatPlayer.actionLockUntil - wallNow;
            const remoteAttacking = lockRem > 0 && combatPlayer.comboStep > 0;
            const strikeRem = combatPlayer.strikeAt - wallNow;
            const remoteWindup = remoteAttacking && strikeRem > 0;
            const remotePhase =
              remoteAttacking && !remoteWindup ? Math.max(0.05, 1 - Math.min(1, lockRem / 260)) : 0;

            remoteCombatAnim.weapon = getWeaponArchetype(combatPlayer.stance);
            remoteCombatAnim.aimAngleRad = combatPlayer.aimAngleRad;
            remoteCombatAnim.attackPhase = remotePhase;
            // shortcut: the windup length is not in the snapshot, so remotes ramp over a fixed 300ms
            remoteCombatAnim.windup = remoteWindup ? Math.max(0.05, 1 - strikeRem / 300) : 0;
            remoteCombatAnim.comboStep = remoteAttacking ? combatPlayer.comboStep : 0;
            remoteCombatAnim.lungePx = remoteAttacking ? Math.sin(remotePhase * Math.PI) * 6 : 0;
            remoteCombatAnim.chargeProgress = remoteCharge;
            remoteCombatAnim.shieldActive = combatPlayer.shieldActive;
            remoteCombatAnim.weaponTrailColor = weaponTrailColor;
            remoteCombatAnim.heat = combatPlayer.heat;
            combatAnim = remoteCombatAnim;
          }
        }

        const leapT = isSelf ? (now - localCombat.leapStartedAt) / localCombat.leapAnimMs : 1;
        drawAvatarSprite(ctx, {
          x: ent.x,
          y: leapT >= 0 && leapT < 1 ? ent.y - Math.sin(leapT * Math.PI) * localCombat.leapHopPx : ent.y,
          avatarId: p.avatarId,
          avatarCustom: p.avatarCustom,
          facing: ent.facing,
          walkPhase: ent.walkPhase,
          isMoving: ent.isMoving,
          seated: ent.seated,
          time: now,
          username: p.username,
          statusText: p.statusText,
          nameColor: p.nameColor,
          provider: p.provider,
          isSelf,
          isHovered: hoveredAvatar?.id === p.id,
          isTargeted: cur.selectedTargetId === p.id,
          heldItemId: p.heldItemId,
          errandBadge,
          speech,
          emote,
          cloakColor,
          weaponTrailColor,
          dodgeGlow,
          clubBadge: p.clubBadge ?? null,
          combatAnim,
          fallen: combatPlayer?.fainted ?? false,
        });
      }

      // Fishing rods, lines, bobbers & social +Luck aura
      const luckRadiusSq = FISHING_LUCK_RADIUS * FISHING_LUCK_RADIUS;
      for (let i = 0; i < sortedPlayers.length; i++) {
        const p = sortedPlayers[i]!;
        if (!p.fishing) continue;
        const ent = entities.get(p.id);
        if (!ent) continue;

        let hasLuckAura = false;
        const pBaseId = p.id.split('#')[0] ?? p.id;
        for (let j = 0; j < sortedPlayers.length; j++) {
          const other = sortedPlayers[j]!;
          if (other.id === p.id || other.provider === 'npc') continue;
          if ((other.id.split('#')[0] ?? other.id) === pBaseId) continue;
          const otherEnt = entities.get(other.id);
          if (!otherEnt) continue;
          const dx = otherEnt.x - ent.x;
          const dy = otherEnt.y - ent.y;
          if (dx * dx + dy * dy <= luckRadiusSq) {
            hasLuckAura = true;
            break;
          }
        }

        if (hasLuckAura) {
          const shimmer = 0.55 + 0.45 * Math.sin(now * 0.005 + i);
          const rx = 23 + shimmer * 3;
          const ry = 10.5 + shimmer * 1.4;
          ctx.save();
          ctx.fillStyle = `rgba(250, 204, 21, ${0.12 * shimmer})`;
          ctx.beginPath();
          ctx.ellipse(ent.x, ent.y + 12, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = `rgba(253, 224, 71, ${0.55 + shimmer * 0.35})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(ent.x, ent.y + 12, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = '#fef9c3';
          for (let k = 0; k < 3; k++) {
            const ang = now * 0.0022 + k * ((Math.PI * 2) / 3);
            ctx.beginPath();
            ctx.arc(
              ent.x + Math.cos(ang) * rx,
              ent.y + 12 + Math.sin(ang) * ry,
              2,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
          ctx.restore();
        }

        drawFishingLineAndBobber(ctx, ent.x, ent.y, p.fishing, now);
      }

      // Lantern Market pop-up stall floating overhead signs (above avatars, before foreground)
      if (cur.stalls && cur.stalls.length > 0) {
        for (let i = 0; i < cur.stalls.length; i++) {
          const stall = cur.stalls[i]!;
          drawMarketStallSign(ctx, stall, now, hoveredStall?.matId === stall.matId);
        }
      }

      // Active Treat Gifting bursts (expanding warm golden/pink ring + rising treat emoji)
      if (cur.treatEvents && cur.treatEvents.length > 0) {
        for (const ev of cur.treatEvents) {
          const age = wallNow - ev.timestamp;
          if (age < 0 || age >= 3400) continue;
          const progress = age / 3400;
          const alpha = progress < 0.7 ? 1 : 1 - (progress - 0.7) / 0.3;
          const emoji = TREAT_DEFS[ev.treat]?.emoji ?? (ev.treat === 'blossom' ? '🌸' : '☕');
          const isBlossom = ev.treat === 'blossom';

          for (let side = 0; side < 2; side++) {
            const targetId = side === 0 ? ev.fromId : ev.toId;
            if (side === 1 && targetId === ev.fromId) continue;
            const ent = entities.get(targetId);
            if (!ent) continue;

            // Warm expanding golden/pink ring at avatar's feet
            const ringProgress = Math.min(1, progress * 1.45);
            const ringAlpha = (1 - ringProgress) * 0.85;
            if (ringAlpha > 0.01) {
              ctx.save();
              ctx.strokeStyle = isBlossom
                ? `rgba(244, 114, 182, ${ringAlpha})`
                : `rgba(250, 204, 21, ${ringAlpha})`;
              ctx.lineWidth = 2.6;
              ctx.beginPath();
              ctx.ellipse(
                ent.x,
                ent.y + 12,
                16 + ringProgress * 28,
                7.5 + ringProgress * 13,
                0,
                0,
                Math.PI * 2
              );
              ctx.stroke();

              ctx.strokeStyle = isBlossom
                ? `rgba(250, 204, 21, ${ringAlpha * 0.7})`
                : `rgba(244, 114, 182, ${ringAlpha * 0.7})`;
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.ellipse(
                ent.x,
                ent.y + 12,
                11 + ringProgress * 20,
                5 + ringProgress * 9.5,
                0,
                0,
                Math.PI * 2
              );
              ctx.stroke();
              ctx.restore();
            }

            // Rising floating treat emoji with gentle fade-out
            const rise = progress * 38;
            const swayX = Math.sin(progress * Math.PI * 3 + side) * 5;
            const popScale = progress < 0.12 ? 0.55 + (progress / 0.12) * 0.55 : 1.05;

            ctx.save();
            ctx.globalAlpha = Math.max(0, alpha);
            ctx.translate(ent.x + swayX, ent.y - 34 - rise);
            ctx.scale(popScale, popScale);

            ctx.fillStyle = isBlossom
              ? 'rgba(253, 242, 248, 0.94)'
              : 'rgba(254, 252, 232, 0.94)';
            ctx.beginPath();
            ctx.arc(0, 0, 14, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = isBlossom
              ? 'rgba(244, 114, 182, 0.65)'
              : 'rgba(250, 204, 21, 0.75)';
            ctx.lineWidth = 1.6;
            ctx.stroke();

            ctx.font = '17px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(emoji, 0, 1);
            ctx.restore();
          }
        }
      }

      // Combat foreground layer (projectiles, 0ms local charge aura & shield bubble, slash VFX, juice particles, floating numbers)
      if (inCombat && combatState) {
        let activeLocalCharge: LocalChargeOverlayState | null = null;
        if (selfEntity && localCombat.charging && localCombat.chargeProgress > 0.02) {
          const aim = selfAimPt ?? resolveAimPoint(selfEntity);
          localChargeOverlay.progress = localCombat.chargeProgress;
          localChargeOverlay.ready = localCombat.chargeReady;
          localChargeOverlay.aimAngleRad = Math.atan2(aim.y - selfEntity.y, aim.x - selfEntity.x);
          localChargeOverlay.x = selfEntity.x;
          localChargeOverlay.y = selfEntity.y;
          localChargeOverlay.color =
            selfWeaponTrailColor ?? getChargeAccent(getSelfStance(selfCombat, now));
          activeLocalCharge = localChargeOverlay;
        }

        let activeLocalShield: LocalShieldOverlayState | null = null;
        if (selfEntity) {
          const shieldBroken = Boolean(selfCombat && selfCombat.shieldBrokenUntil > wallNow);
          if (localCombat.shieldActive || shieldBroken) {
            localShieldOverlay.active = localCombat.shieldActive && !shieldBroken;
            localShieldOverlay.hp = selfCombat?.shieldHp ?? SHIELD_CONFIG.baseMaxHp;
            localShieldOverlay.maxHp = selfCombat?.shieldMaxHp ?? SHIELD_CONFIG.baseMaxHp;
            localShieldOverlay.broken = shieldBroken;
            localShieldOverlay.x = selfEntity.x;
            localShieldOverlay.y = selfEntity.y;
            localShieldOverlay.pulseUntil = localCombat.shieldPulseUntil;
            activeLocalShield = localShieldOverlay;
          }
        }

        drawCombatForeground(
          ctx,
          now,
          combatState,
          mergedVfx,
          wallNow,
          getPlayerPos,
          selfWeaponTrailColor,
          juice,
          activeLocalCharge,
          activeLocalShield
        );
      }

      drawRoomForegroundEffects(
        ctx,
        now,
        cur.roomId,
        Boolean(cur.celebrationEndsAt && wallNow < cur.celebrationEndsAt),
        drawOptions
      );

      // 360-degree Combat Aim Reticle + Self Directional Aim Ring (visible even over enemies!)
      if (!previewMode && inCombat && selfEntity && !selfCombat?.fainted && hoverWorld) {
        const stance = getSelfStance(selfCombat, now);
        drawCombatAimReticle(
          ctx,
          selfEntity.x,
          selfEntity.y,
          hoverWorld.x,
          hoverWorld.y,
          COMBAT_STANCES[stance].accentColor,
          hoveredEnemy !== null,
          localCombat.charging,
          localCombat.chargeReady,
          now
        );
      }

      // Crisp floating micro-label pill above hovered interactive prop
      if (hoveredProp) {
        ctx.save();
        ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
        const label = hoveredProp.label;
        const pillW = ctx.measureText(label).width + 14;
        const pillH = 20;
        const pillX = hoveredProp.x - pillW / 2;
        const pillY = hoveredProp.y - 44;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        roundRectPath(ctx, pillX, pillY, pillW, pillH, 10);
        ctx.fill();
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = '#fef9c3';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, hoveredProp.x, pillY + pillH / 2 + 0.5);
        ctx.restore();
      }
      // Co-op world/enemy pings & off-screen revealed attacker edge arrows (#318)
      const viewWorldX = screenToWorldAxis(0, offsetX + shakeX, zoom);
      const viewWorldY = screenToWorldAxis(0, offsetY + shakeY, zoom);
      const viewWorldW = viewW / zoom;
      const viewWorldH = viewH / zoom;
      const activePings = cur.pingsRef?.current ?? EMPTY_PINGS;
      if (activePings.length > 0) {
        drawWorldPings(ctx, activePings, combatState?.enemies, viewWorldX, viewWorldY, viewWorldW, viewWorldH, wallNow);
      }
      if (inCombat && combatState) {
        drawOffscreenAttackerArrows(ctx, combatState.enemies, hiddenEnemies, viewWorldX, viewWorldY, viewWorldW, viewWorldH, wallNow);
      }
      ctx.restore();

      // Edge arrows (#168): off-screen teammates and open doors in dungeon rooms, in screen space
      const arenaSlot = getDungeonArena(cur.roomId);
      if (arenaSlot) {
        const camX = offsetX + shakeX;
        const camY = offsetY + shakeY;
        for (let i = 0; i < activePlayers.length; i++) {
          const pid = activePlayers[i]!.id;
          if (pid === cur.selfId) continue;
          const ent = entities.get(pid);
          if (ent) drawEdgeArrow(ctx, viewW, viewH, camX + ent.x * zoom, camY + ent.y * zoom, '#7dd3fc');
        }
        const gates = getRoomDefinition(cur.roomId).arena?.exitGates;
        for (let i = 0; gates && i < arenaSlot.doors.length && i < gates.length; i++) {
          const g = gates[i]!;
          drawEdgeArrow(ctx, viewW, viewH, camX + (g.x + g.width / 2) * zoom, camY + (g.y + g.height / 2) * zoom, '#fcd34d');
        }
      }
    };

    animId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('wheel', handleWheel);
      window.clearTimeout(zoomSaveTimer);
      delete (window as unknown as { __plazaCamera?: unknown }).__plazaCamera;
      canvas.removeEventListener('contextmenu', handleContextMenu);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [previewMode]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 block touch-none select-none cursor-default"
      aria-label="PixelPlaza 2D hangout world"
    />
  );
}
