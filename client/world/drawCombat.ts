import type {
  ActiveTelegraphState,
  CombatBombState,
  CombatEnemyState,
  CombatPickupState,
  CombatPlayerState,
  CombatProjectileState,
  CombatSnapshotState,
  CombatVfxEvent,
  CombatZoneState,
  StanceId,
} from '@shared/combat';
import { COMBAT_ABILITIES, GLAIVE_COMBO_STEPS, WEAPON_ABILITIES } from '@shared/combat';
import { COMBAT_TUNING } from '@shared/combatTuning';
import { AFFIX_ICONS } from '@shared/affixes';
import { ELEMENT_COLORS, type ElementId } from '@shared/keywords';
import { soundEngine } from '../audio/chimes';
import { roundRectPath } from './canvasUtils';
import { isRiposteCast, type CombatJuiceController } from './combatJuice';
import { hiddenEnemies, hiddenPickups } from './enemyVisibility';

// Allocation-free scratch buffer & lookup tables for world-space enemy debuff chips (#294)
const WORLD_DEBUFF_SCRATCH = new Uint8Array(7);
const WORLD_DEBUFF_COLORS = [
  '',
  '#fbbf24', // 1: Mark
  '#fde047', // 2: Exposed
  '#67e8f9', // 3: Frozen
  '#38bdf8', // 4: Chill
  '#7dd3fc', // 5: Snare
  '#fb923c', // 6: Taunt
  '#c4b5fd', // 7: Shielded
] as const;
const WORLD_DEBUFF_GLYPHS = ['', 'M', '!', '❄', '·', 'S', 'T', '⛨'] as const;

export interface LocalChargeOverlayState {
  progress: number;
  ready: boolean;
  aimAngleRad: number;
  x: number;
  y: number;
  color: string;
}

/** Charge aura color per weapon (gold for the sword). */
export function getChargeAccent(stance: StanceId): string {
  switch (stance) {
    case 'starbow':
      return '#38bdf8';
    case 'hearth-mender':
      return '#34d399';
    case 'frost-staff':
      return '#67e8f9';
    case 'ember-axe':
      return '#f97316';
    case 'raven-glaive':
      return '#cbd5e1';
    case 'cindermaw':
      return '#ef4444';
    default:
      return '#fbbf24';
  }
}

export interface LocalShieldOverlayState {
  active: boolean;
  hp: number;
  maxHp: number;
  broken: boolean;
  x: number;
  y: number;
  pulseUntil: number;
}

const VFX_DURATION_MS = 900;
const DEG_TO_RAD = Math.PI / 180;
const RESPAWN_RING_DASH = [4, 4];
const SAFE_RING_DASH = [5, 4];
// Telegraph palette (#216, Okabe-Ito): orange danger, vermillion pools, yellow last 15%, white safe cue
const TG_DANGER = '#E69F00';
const TG_POOL = '#D55E00';
const TG_LATE = '#fde047';
const TG_SAFE = '#ffffff';
// Exposed brackets: light green with a dark backing, an opening, not a threat
const EXPOSED_COLOR = '#86efac';
const TG_FRIEND = '#38bdf8';
const TG_FRIEND_SWEEP = '#bae6fd';
// Player heavy/bomb ground effects (#261): cool hues only; orange, vermillion and yellow stay enemy telegraphs
const PL_SKY = '#38bdf8';
const PL_SKY_SOFT = '#bae6fd';
const PL_SKY_PALE = '#e0f2fe';
const PL_SPIRIT = '#a855f7';
const PL_SPIRIT_EDGE = '#e879f9';
const PL_SPIRIT_SOFT = '#f0abfc';
const PL_SPIRIT_CORE = '#fae8ff';
const PL_SPIRIT_DARK = '#3b0764';
// Urgency pulse at 2.5 Hz: under the 3 Hz flash limit
// Overcharged shield share of the HP bar (#222)
const OVERCHARGE_COLOR = '#38bdf8';
// Affix badge size (#222)
const AFFIX_BADGE_FONT = '11px system-ui, sans-serif';
// Surge charge bar height (#220)
const SURGE_BAR_H = 4;
// Sequence previews (#218)
const PREVIEW_DASH = [7, 6];
const PREVIEW_ALPHA = 0.5;
// Enemy push chevrons (#223): arm length, spacing between the pair, share of the radius they sit at
const PUSH_CHEVRON_PX = 9;
const PUSH_CHEVRON_GAP_PX = 7;
const PUSH_CHEVRON_AT = 0.62;
const PUSH_CHEVRON_RING_COUNT = 6;
const PREVIEW_MAX_DOTS = 4;
// Start radius of the collapsing ring on room-wide telegraphs
const ROOM_WIDE_RING_PX = 640;
const URGENT_PULSE_RAD_PER_MS = (2 * Math.PI * 2.5) / 1000;
let reducedMotion = false;
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  reducedMotion = mq.matches;
  mq.addEventListener?.('change', (e) => (reducedMotion = e.matches));
}
const NO_DASH: number[] = [];
const BOSS_AURA_DASH = [7, 5];
const BOMB_VORTEX_DASH = [8, 6];
const SHIELD_BROKEN_DASH = [4, 4];
const WAR_CRY_DASH = [6, 5];

// Pre-defined static shield fracture polylines (x, y pairs relative to shield center, r=25)
const SHIELD_CRACK_1: readonly number[] = [-16, -12, -9, -7, -4, -10, 1, -5];
const SHIELD_CRACK_1B: readonly number[] = [-9, -7, -11, 0];
const SHIELD_CRACK_2: readonly number[] = [15, -10, 9, -4, 12, 3, 6, 8];
const SHIELD_CRACK_2B: readonly number[] = [9, -4, 3, -2];
const SHIELD_CRACK_3: readonly number[] = [-13, 12, -6, 7, 0, 11, 6, 6, 13, 10];
const SHIELD_CRACK_3B: readonly number[] = [-6, 7, -4, 0, 2, -2];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function hashId(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Scratch position for bombs (sticky bombs follow their enemy's interpolated render position)
const bombPos = { x: 0, y: 0 };

/** Writes the bomb draw position into bombPos; returns the attached enemy's radius, or 0. */
function resolveBombPos(
  bomb: CombatBombState,
  enemies: readonly CombatEnemyState[],
  juice?: CombatJuiceController
): number {
  bombPos.x = bomb.x;
  bombPos.y = bomb.y;
  if (!bomb.attachedTo) return 0;
  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i]!;
    if (enemy.id !== bomb.attachedTo || !enemy.alive) continue;
    const rp = juice ? juice.getEnemyRenderPos(enemy) : enemy;
    bombPos.x = rp.x;
    bombPos.y = rp.y;
    return enemy.radius;
  }
  return 0;
}

/** Four corner brackets + center tick: the Hunter's Mark reticle. */
function drawMarkReticle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rotation: number,
  alpha: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
  ctx.lineWidth = 4.4;
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.arc(0, 0, r, a - 0.32, a + 0.32);
      ctx.stroke();
      const c = Math.cos(a - Math.PI / 4);
      const sn = Math.sin(a - Math.PI / 4);
      ctx.beginPath();
      ctx.moveTo(c * (r + 6), sn * (r + 6));
      ctx.lineTo(c * (r - 5), sn * (r - 5));
      ctx.stroke();
    }
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
  }
  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

const HAZARD_DASH = [6, 6];
/** Room hazard pool (#157): vermillion with a dashed rim and no sweep, so it never reads as a live telegraph (#216). */
function drawHazardPool(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, time: number, fade: number): void {
  const pulse = reducedMotion ? 1 : 0.75 + 0.25 * Math.sin(time * 0.008);
  ctx.save();
  ctx.globalAlpha = fade * 0.34 * pulse;
  ctx.fillStyle = TG_POOL;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = fade * 0.18;
  ctx.fillStyle = '#5c1f00';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = fade;
  ctx.strokeStyle = TG_POOL;
  ctx.lineWidth = 2.6;
  ctx.setLineDash(HAZARD_DASH);
  ctx.lineDashOffset = reducedMotion ? 0 : -time * 0.02;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Ground zone: Healing Mist (green pulse + rising motes) or Gravity Well (purple spiral + inward motes). */
function drawZone(
  ctx: CanvasRenderingContext2D,
  zone: CombatZoneState,
  time: number,
  wallNow: number
): void {
  if (wallNow >= zone.endsAt) return;
  const fade = Math.min(1, (wallNow - zone.startedAt) / 200, (zone.endsAt - wallNow) / 250);
  if (fade <= 0) return;
  const r = zone.radius;
  const seed = hashId(zone.id) & 0xff;
  if (zone.abilityId === 'glacial-path') {
    drawIcePatch(ctx, zone.x, zone.y, r, seed, time, fade);
    return;
  }
  if (zone.abilityId === 'raven-call') {
    drawRavenZone(ctx, zone.x, zone.y, r, seed, time, fade);
    return;
  }
  if (zone.abilityId === 'crater-of-doom') {
    drawBurningPit(ctx, zone.x, zone.y, r, seed, time, fade);
    return;
  }
  if (zone.abilityId === 'hazard-pool') {
    drawHazardPool(ctx, zone.x, zone.y, r, time, fade);
    return;
  }
  const mist = zone.abilityId === 'healing-mist';
  const main = mist ? '#34d399' : '#a855f7';
  const light = mist ? '#a7f3d0' : '#e9d5ff';

  ctx.save();
  ctx.translate(zone.x, zone.y);

  const pulse = 0.8 + 0.2 * Math.sin(time * (mist ? 0.006 : 0.012));
  ctx.globalAlpha = fade * (mist ? 0.2 : 0.18) * pulse;
  ctx.fillStyle = main;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = fade * 0.14;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = fade * 0.7 * pulse;
  ctx.strokeStyle = main;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = light;
  if (mist) {
    // Motes drift upward and wrap
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 + seed;
      const life = (time * 0.0006 + k * 0.37) % 1;
      const dist = r * (0.25 + 0.6 * ((k * 0.618) % 1));
      ctx.globalAlpha = fade * 0.85 * Math.sin(life * Math.PI);
      ctx.beginPath();
      ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist * 0.7 - life * 26, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Three spiral arms turning inward
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = light;
    const spin = time * 0.006;
    for (let arm = 0; arm < 3; arm++) {
      const base = spin + (arm * Math.PI * 2) / 3;
      ctx.globalAlpha = fade * 0.75;
      ctx.beginPath();
      for (let s = 0; s <= 12; s++) {
        const f = s / 12;
        const a = base + f * 3.2;
        const d = r * (1 - f * 0.92);
        if (s === 0) ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
        else ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
      }
      ctx.stroke();
    }
    // Motes pulled to the center
    for (let k = 0; k < 12; k++) {
      const life = (time * 0.0014 + k / 12) % 1;
      const a = (k / 12) * Math.PI * 2 + seed + life * 2.4;
      const d = r * (1 - life);
      ctx.globalAlpha = fade * (0.3 + 0.7 * life);
      ctx.beginPath();
      ctx.arc(Math.cos(a) * d, Math.sin(a) * d, 1.6 + life * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = fade;
    ctx.fillStyle = '#1e1b4b';
    ctx.beginPath();
    ctx.arc(0, 0, 7 + Math.sin(time * 0.02) * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/** Raven silhouette (gull-wing "M" with a beak toward dir) centered at (x, y); flap in -1..1. */
function drawRaven(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, dir: number, flap: number): void {
  const wy = flap * s * 0.6;
  ctx.beginPath();
  ctx.moveTo(x - s * 1.3, y - wy);
  ctx.quadraticCurveTo(x - s * 0.55, y - s * 0.7 - wy * 0.3, x, y);
  ctx.quadraticCurveTo(x + s * 0.55, y - s * 0.7 - wy * 0.3, x + s * 1.3, y - wy);
  ctx.quadraticCurveTo(x + s * 0.5, y - s * 0.2, x, y + s * 0.3);
  ctx.quadraticCurveTo(x - s * 0.5, y - s * 0.2, x - s * 1.3, y - wy);
  ctx.moveTo(x + dir * s * 0.1, y - s * 0.05);
  ctx.lineTo(x + dir * s * 0.45, y + s * 0.12);
  ctx.lineTo(x + dir * s * 0.1, y + s * 0.3);
  ctx.fill();
}

/** Raven Call: dark ground circle, ravens circling overhead, feathers drifting down. */
function drawRavenZone(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  seed: number,
  time: number,
  fade: number
): void {
  ctx.save();
  ctx.translate(x, y);
  const pulse = 0.85 + 0.15 * Math.sin(time * 0.008);
  ctx.globalAlpha = fade * 0.2 * pulse;
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 0.75, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = fade * 0.6;
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Feather motes falling and wrapping
  ctx.fillStyle = '#334155';
  for (let k = 0; k < 8; k++) {
    const life = (time * 0.0005 + k * 0.29) % 1;
    const a = (k / 8) * Math.PI * 2 + seed;
    const d = r * (0.2 + 0.7 * ((k * 0.618) % 1));
    ctx.globalAlpha = fade * 0.8 * Math.sin(life * Math.PI);
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * d + Math.sin(life * 6 + k) * 4, Math.sin(a) * d * 0.7 - 30 + life * 30, 3, 1.1, life * 4 + k, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ravens circling (clockwise), shadow on the ground under each
  for (let k = 0; k < 3; k++) {
    const a = time * 0.0022 + (k * Math.PI * 2) / 3 + seed;
    const cx = Math.cos(a) * r * 0.62;
    const cy = Math.sin(a) * r * 0.45;
    const dir = -Math.sin(a) >= 0 ? 1 : -1;
    ctx.globalAlpha = fade * 0.25;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 7, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = fade;
    ctx.fillStyle = '#0f172a';
    drawRaven(ctx, cx, cy - 26, 9, dir, Math.sin(time * 0.02 + k * 2));
  }
  ctx.restore();
}

// Pip layout per die face, in units of the half-size (x, y pairs)
const DIE_PIPS: readonly (readonly number[])[] = [
  [0, 0],
  [-0.5, -0.5, 0.5, 0.5],
  [-0.5, -0.5, 0, 0, 0.5, 0.5],
  [-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5],
  [-0.5, -0.5, 0.5, -0.5, 0, 0, -0.5, 0.5, 0.5, 0.5],
  [-0.5, -0.55, 0.5, -0.55, -0.5, 0, 0.5, 0, -0.5, 0.55, 0.5, 0.55],
];

/** Ivory die showing face 1-6, centered at (x, y). */
function drawDie(ctx: CanvasRenderingContext2D, x: number, y: number, half: number, face: number): void {
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = Math.max(1, half * 0.18);
  roundRectPath(ctx, x - half, y - half, half * 2, half * 2, half * 0.35);
  ctx.fill();
  ctx.stroke();
  const pips = DIE_PIPS[Math.min(6, Math.max(1, face)) - 1]!;
  ctx.fillStyle = face === 1 ? '#dc2626' : '#0f172a';
  const pr = Math.max(0.8, half * (face === 1 ? 0.3 : 0.18));
  ctx.beginPath();
  for (let i = 0; i < pips.length; i += 2) {
    const px = x + pips[i]! * half * 1.1;
    const py = y + pips[i + 1]! * half * 1.1;
    ctx.moveTo(px + pr, py);
    ctx.arc(px, py, pr, 0, Math.PI * 2);
  }
  ctx.fill();
}

/** Glacial Path: flattened icy ground patch with frost cracks and glints (drawn under avatars). */
/** Crater of Doom / heated Fissure: scorched pit, glowing cracks, embers rising. */
function drawBurningPit(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  seed: number,
  time: number,
  fade: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, 0.62);
  const pulse = 0.75 + 0.25 * Math.sin(time * 0.009 + seed);
  ctx.globalAlpha = fade * 0.5;
  ctx.fillStyle = '#1c1917';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = fade * 0.3 * pulse;
  ctx.fillStyle = '#ea580c';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2);
  ctx.fill();
  // Radial cracks
  ctx.globalAlpha = fade * pulse;
  ctx.strokeStyle = '#f97316';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + (seed % 7) * 0.3;
    ctx.moveTo(Math.cos(a) * r * 0.15, Math.sin(a) * r * 0.15);
    ctx.lineTo(Math.cos(a + 0.2) * r * 0.5, Math.sin(a + 0.2) * r * 0.5);
    ctx.lineTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9);
  }
  ctx.stroke();
  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.globalAlpha = fade * 0.7;
  ctx.strokeStyle = '#7f1d1d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Embers rising (unsquashed)
  ctx.save();
  ctx.translate(x, y);
  for (let k = 0; k < 8; k++) {
    const life = (time * 0.0009 + k * 0.23 + seed * 0.01) % 1;
    const a = (k / 8) * Math.PI * 2 + seed;
    const d = r * (0.15 + 0.7 * ((k * 0.618) % 1));
    ctx.globalAlpha = fade * Math.sin(life * Math.PI);
    ctx.fillStyle = k % 2 === 0 ? '#fb923c' : '#fde68a';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * d, Math.sin(a) * d * 0.62 - life * 26, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawIcePatch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  seed: number,
  time: number,
  fade: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, 0.62);
  // Jagged ice edge: 14-point polygon with seeded radius jitter
  ctx.beginPath();
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    const jr = r * (0.88 + 0.12 * Math.sin(seed + k * 2.3));
    if (k === 0) ctx.moveTo(Math.cos(a) * jr, Math.sin(a) * jr);
    else ctx.lineTo(Math.cos(a) * jr, Math.sin(a) * jr);
  }
  ctx.closePath();
  ctx.globalAlpha = fade * 0.3;
  ctx.fillStyle = '#a5f3fc';
  ctx.fill();
  ctx.globalAlpha = fade * 0.75;
  ctx.strokeStyle = '#e0f2fe';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.globalAlpha = fade * 0.18;
  ctx.fillStyle = '#ecfeff';
  ctx.beginPath();
  ctx.arc(-r * 0.2, -r * 0.25, r * 0.45, 0, Math.PI * 2);
  ctx.fill();
  // Frost cracks from the center
  ctx.globalAlpha = fade * 0.55;
  ctx.strokeStyle = '#67e8f9';
  ctx.lineWidth = 1.3;
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + seed;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.12, Math.sin(a) * r * 0.12);
    ctx.lineTo(Math.cos(a + 0.2) * r * 0.45, Math.sin(a + 0.2) * r * 0.45);
    ctx.lineTo(Math.cos(a - 0.1) * r * 0.8, Math.sin(a - 0.1) * r * 0.8);
    ctx.stroke();
  }
  // Twinkling glints
  ctx.fillStyle = '#ffffff';
  for (let k = 0; k < 5; k++) {
    const a = seed + k * 1.9;
    const d = r * (0.25 + 0.5 * ((k * 0.618) % 1));
    ctx.globalAlpha = fade * Math.max(0, Math.sin(time * 0.004 + k * 1.7));
    ctx.fillRect(Math.cos(a) * d - 1.2, Math.sin(a) * d - 1.2, 2.4, 2.4);
  }
  ctx.restore();
}

export function drawCombatGround(
  ctx: CanvasRenderingContext2D,
  time: number,
  combat: CombatSnapshotState,
  wallNow: number,
  juice?: CombatJuiceController,
  selfId?: string | null,
  element?: ElementId | null
): void {
  // 1. Ground zones (pools, Healing Mist, Gravity Well): under live telegraphs (#216 layering)
  const zones = combat.zones;
  if (zones && zones.length > 0) {
    for (let i = 0; i < zones.length; i++) {
      drawZone(ctx, zones[i]!, time, wallNow);
    }
  }

  // 2. Ground telegraphs (painted beneath entities so silhouettes stay sharp)
  const telegraphs = combat.telegraphs;
  for (let i = 0; i < telegraphs.length; i++) {
    drawTelegraph(ctx, telegraphs[i]!, time, wallNow);
    drawPushChevrons(ctx, telegraphs[i]!, wallNow);
  }

  // 2b. Physical bomb ground blast-radius telegraphs & vortex rings
  const bombs = combat.bombs;
  if (bombs && bombs.length > 0) {
    for (let i = 0; i < bombs.length; i++) {
      const at = bombs[i]!.attachedTo;
      if (at && hiddenEnemies.has(at)) continue; // a sticky bomb would give away a hidden enemy (#316)
      resolveBombPos(bombs[i]!, combat.enemies, juice);
      drawBombGround(ctx, bombs[i]!, bombPos.x, bombPos.y, time, wallNow);
    }
  }

  // 3. Floating pulsing pickups (hearts & golden sunbeam crystals)
  const pickups = combat.pickups;
  if (pickups && pickups.length > 0) {
    for (let i = 0; i < pickups.length; i++) {
      if (hiddenPickups.has(pickups[i]!.id)) continue;
      drawPickup(ctx, pickups[i]!, time, wallNow);
    }
  }

  // 4. Respawn markers & living enemies (interpolated + hit-flash + squash recoil)
  const enemies = combat.enemies;
  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i]!;
    if (enemy.alive) {
      if (!hiddenEnemies.has(enemy.id)) drawEnemy(ctx, enemy, time, wallNow, juice, selfId, element);
    } else if (enemy.respawnAt > 0) {
      drawRespawnRing(ctx, enemy, time, wallNow);
    }
  }

  // 5. Physical hopping bomb sprites on top of ground blast rings
  if (bombs && bombs.length > 0) {
    for (let i = 0; i < bombs.length; i++) {
      const bomb = bombs[i]!;
      if (bomb.attachedTo && hiddenEnemies.has(bomb.attachedTo)) continue;
      const r = resolveBombPos(bomb, combat.enemies, juice);
      drawBombSprite(ctx, bomb, bombPos.x, bombPos.y, r, time, wallNow);
    }
  }
}

export function drawCombatForeground(
  ctx: CanvasRenderingContext2D,
  time: number,
  combat: CombatSnapshotState,
  vfx: readonly CombatVfxEvent[],
  wallNow: number,
  getPlayerPos?: (id: string) => { x: number; y: number } | null | undefined,
  weaponTrailColor?: string | null,
  juice?: CombatJuiceController,
  localCharge?: LocalChargeOverlayState | null,
  localShield?: LocalShieldOverlayState | null
): void {
  // 1. Traveling glowing gun bolts & charged pulsar orbs
  const projectiles = combat.projectiles;
  if (projectiles && projectiles.length > 0) {
    const rawSkew = wallNow - combat.serverNow;
    const extrapSec = rawSkew > 0 && rawSkew < 65 ? rawSkew * 0.001 : 0;
    for (let i = 0; i < projectiles.length; i++) {
      drawProjectile(ctx, projectiles[i]!, time, extrapSec);
    }
  }

  // 2. Local 0ms charge aura (if active)
  if (localCharge && localCharge.progress > 0.02) {
    drawChargeAura(
      ctx,
      localCharge.x,
      localCharge.y,
      clamp01(localCharge.progress),
      localCharge.ready || localCharge.progress >= 1,
      localCharge.aimAngleRad,
      time,
      localCharge.color
    );
  }

  // 3. Player combat overlays: remote charge auras, Spiral Knights shield bubbles, HUD bars & dizzy
  const players = combat.players;
  let localShieldDrawn = false;
  if (getPlayerPos) {
    for (let i = 0; i < players.length; i++) {
      const p = players[i]!;
      const pos = getPlayerPos(p.connectionId);
      if (!pos) continue;

      const matchesLocalCharge =
        localCharge != null &&
        Math.abs(pos.x - localCharge.x) < 14 &&
        Math.abs(pos.y - localCharge.y) < 14;
      if (!matchesLocalCharge && p.chargingSince !== null && p.chargeReadyAt !== null) {
        const total = Math.max(1, p.chargeReadyAt - p.chargingSince);
        const progress = clamp01((wallNow - p.chargingSince) / total);
        if (progress > 0.02) {
          const accent = getChargeAccent(p.stance);
          drawChargeAura(
            ctx,
            pos.x,
            pos.y,
            progress,
            wallNow >= p.chargeReadyAt,
            p.aimAngleRad,
            time,
            accent
          );
        }
      }

      const matchesLocalShield =
        localShield != null &&
        Math.abs(pos.x - localShield.x) < 14 &&
        Math.abs(pos.y - localShield.y) < 14;
      const parryActive = p.parryUntil > wallNow;
      let drewEnergyShield = false;

      if (matchesLocalShield && localShield) {
        localShieldDrawn = true;
        if (localShield.active) {
          drewEnergyShield = true;
          drawEnergyShieldBubble(
            ctx,
            localShield.x,
            localShield.y,
            localShield.hp,
            localShield.maxHp,
            parryActive,
            localShield.pulseUntil > wallNow,
            time
          );
        } else if (localShield.broken) {
          drawBrokenShieldRing(ctx, localShield.x, localShield.y, time);
        }
      } else if (p.shieldActive) {
        drewEnergyShield = true;
        drawEnergyShieldBubble(
          ctx,
          pos.x,
          pos.y,
          p.shieldHp,
          p.shieldMaxHp,
          parryActive,
          false,
          time
        );
      } else if (p.shieldBrokenUntil > wallNow) {
        drawBrokenShieldRing(ctx, pos.x, pos.y, time);
      }

      drawPlayerCombatOverlay(ctx, p, pos.x, pos.y, time, wallNow, drewEnergyShield);
      if (p.fainted) drawDownedRings(ctx, combat.players, p, pos.x, pos.y, wallNow);
    }
  }

  // Fallback: render local shield if not matched to a player entry above
  if (localShield && !localShieldDrawn) {
    if (localShield.active) {
      drawEnergyShieldBubble(
        ctx,
        localShield.x,
        localShield.y,
        localShield.hp,
        localShield.maxHp,
        false,
        localShield.pulseUntil > wallNow,
        time
      );
    } else if (localShield.broken) {
      drawBrokenShieldRing(ctx, localShield.x, localShield.y, time);
    }
  }

  // 4. Cast flashes & crescent sword slashes (within 900ms)
  for (let i = 0; i < vfx.length; i++) {
    const ev = vfx[i]!;
    if (ev.kind !== 'cast') continue;
    const age = wallNow - ev.timestamp;
    if (age < 0 || age >= VFX_DURATION_MS) continue;
    if (ev.visual && WEAPON_ABILITIES[ev.visual] !== undefined) {
      drawAbilityCastVfx(ctx, ev, age / VFX_DURATION_MS, time, vfx, getPlayerPos);
    } else {
      drawCastVfx(ctx, ev, age / VFX_DURATION_MS, time, weaponTrailColor);
    }
  }

  // 5. Juice particles (sparks, dust, shards, smoke, rings, stars)
  juice?.drawParticles(ctx);

  // 6. Scattered & tiered floating combat numbers/callouts (drawn crisp on top of particles)
  for (let i = 0; i < vfx.length; i++) {
    const ev = vfx[i]!;
    if (ev.kind === 'cast') continue;
    if (ev.targetId && hiddenEnemies.has(ev.targetId)) continue;
    const age = wallNow - ev.timestamp;
    if (age < 0 || age >= VFX_DURATION_MS) continue;
    drawFloatingCombatText(ctx, ev, age / VFX_DURATION_MS);
  }
}

// === TELEGRAPHS ===

/** Sequence step not yet live (#218): faint dashed outline + order dots, no fill */
function drawTelegraphPreview(ctx: CanvasRenderingContext2D, tg: ActiveTelegraphState, cx: number, cy: number): void {
  const cos = Math.cos(tg.aimAngleRad);
  const sin = Math.sin(tg.aimAngleRad);
  let lx = cx;
  let ly = cy;
  ctx.save();
  ctx.strokeStyle = TG_DANGER;
  ctx.globalAlpha *= PREVIEW_ALPHA;
  ctx.lineWidth = 1.6;
  ctx.setLineDash(PREVIEW_DASH);
  ctx.beginPath();
  switch (tg.shape) {
    case 'ring': {
      const inner = tg.innerRadius ?? tg.radius * 0.45;
      ctx.arc(cx, cy, tg.radius, 0, Math.PI * 2);
      ctx.moveTo(cx + inner, cy);
      ctx.arc(cx, cy, inner, 0, Math.PI * 2);
      lx = cx + cos * (tg.radius + inner) * 0.5;
      ly = cy + sin * (tg.radius + inner) * 0.5;
      break;
    }
    case 'arc':
    case 'cone': {
      const half = (tg.width ?? 50) * DEG_TO_RAD;
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, tg.radius, tg.aimAngleRad - half, tg.aimAngleRad + half);
      ctx.closePath();
      lx = cx + cos * tg.radius * 0.55;
      ly = cy + sin * tg.radius * 0.55;
      break;
    }
    case 'line': {
      const hw = tg.width ?? 24;
      const len = tg.radius;
      ctx.moveTo(cx - sin * hw, cy + cos * hw);
      ctx.lineTo(cx + cos * len - sin * hw, cy + sin * len + cos * hw);
      ctx.lineTo(cx + cos * len + sin * hw, cy + sin * len - cos * hw);
      ctx.lineTo(cx + sin * hw, cy - cos * hw);
      ctx.closePath();
      lx = cx + cos * len * 0.5;
      ly = cy + sin * len * 0.5;
      break;
    }
    default:
      ctx.arc(cx, cy, tg.radius, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  const dots = Math.min(tg.step ?? 0, PREVIEW_MAX_DOTS);
  if (dots > 0) {
    ctx.fillStyle = TG_DANGER;
    ctx.globalAlpha = Math.min(1, ctx.globalAlpha * 1.8);
    // Dots run across the aim so they read as a count, not a direction
    for (let i = 0; i < dots; i++) {
      const o = (i - (dots - 1) / 2) * 8;
      ctx.beginPath();
      ctx.arc(lx - sin * o, ly + cos * o, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Paired chevrons along the push direction (#223): out from the origin, inward for a pull, off the axis for lines */
function drawPushChevrons(ctx: CanvasRenderingContext2D, tg: ActiveTelegraphState, wallNow: number): void {
  if (!tg.casterIsEnemy || wallNow < tg.startedAt) return;
  const push = COMBAT_ABILITIES[tg.abilityId]?.knockback;
  if (!push) return;
  const dir = push > 0 ? 1 : -1;
  ctx.save();
  ctx.strokeStyle = TG_SAFE;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.globalAlpha *= 0.85;
  ctx.beginPath();
  if (tg.shape === 'line') {
    const mx = tg.originX + Math.cos(tg.aimAngleRad) * tg.radius * 0.5;
    const my = tg.originY + Math.sin(tg.aimAngleRad) * tg.radius * 0.5;
    const off = (tg.width ?? 24) * 0.5;
    chevronPair(ctx, mx, my, tg.aimAngleRad + Math.PI / 2, off, dir);
    chevronPair(ctx, mx, my, tg.aimAngleRad - Math.PI / 2, off, dir);
  } else if (tg.shape === 'cone' || tg.shape === 'arc') {
    const half = (tg.width ?? 50) * DEG_TO_RAD * 0.5;
    for (let k = -1; k <= 1; k++) chevronPair(ctx, tg.originX, tg.originY, tg.aimAngleRad + k * half, tg.radius * PUSH_CHEVRON_AT, dir);
  } else {
    for (let k = 0; k < PUSH_CHEVRON_RING_COUNT; k++) {
      chevronPair(ctx, tg.originX, tg.originY, (k / PUSH_CHEVRON_RING_COUNT) * Math.PI * 2, tg.radius * PUSH_CHEVRON_AT, dir);
    }
  }
  ctx.stroke();
  ctx.restore();
}

/** Two ">" marks at distance d from (ox, oy) along angle a, pointing out (dir 1) or in (dir -1). Adds to the current path. */
function chevronPair(ctx: CanvasRenderingContext2D, ox: number, oy: number, a: number, d: number, dir: number): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  for (let j = 0; j < 2; j++) {
    const r = d + (j - 0.5) * PUSH_CHEVRON_GAP_PX;
    const tipX = ox + c * (r + dir * PUSH_CHEVRON_PX * 0.5);
    const tipY = oy + s * (r + dir * PUSH_CHEVRON_PX * 0.5);
    const bx = ox + c * (r - dir * PUSH_CHEVRON_PX * 0.5);
    const by = oy + s * (r - dir * PUSH_CHEVRON_PX * 0.5);
    ctx.moveTo(bx - s * PUSH_CHEVRON_PX * 0.6, by + c * PUSH_CHEVRON_PX * 0.6);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(bx + s * PUSH_CHEVRON_PX * 0.6, by - c * PUSH_CHEVRON_PX * 0.6);
  }
}

function drawTelegraph(
  ctx: CanvasRenderingContext2D,
  tg: ActiveTelegraphState,
  time: number,
  wallNow: number
): void {
  const duration = Math.max(1, tg.resolvesAt - tg.startedAt);
  const fillProgress = clamp01((wallNow - tg.startedAt) / duration);
  const cx = tg.range > 0 ? tg.originX + Math.cos(tg.aimAngleRad) * tg.range : tg.originX;
  const cy = tg.range > 0 ? tg.originY + Math.sin(tg.aimAngleRad) * tg.range : tg.originY;

  if (wallNow < tg.startedAt) {
    drawTelegraphPreview(ctx, tg, cx, cy);
    return;
  }

  // Constant colours + globalAlpha: no per-frame rgba() strings (#216)
  const a0 = ctx.globalAlpha;
  const urgent = fillProgress > 0.82 && !reducedMotion ? 0.14 * Math.sin(time * URGENT_PULSE_RAD_PER_MS) : 0;
  const enemy = tg.casterIsEnemy;
  const tint = enemy ? TG_DANGER : TG_FRIEND;
  const baseAlpha = a0 * (enemy ? 0.15 + urgent : 0.14);
  const sweepAlpha = a0 * (enemy ? 0.26 + fillProgress * 0.18 : 0.22 + fillProgress * 0.16);
  const borderStroke = enemy ? (fillProgress > 0.85 ? TG_LATE : TG_DANGER) : TG_FRIEND;
  const sweepStroke = enemy ? TG_LATE : TG_FRIEND_SWEEP;

  ctx.save();

  if (COMBAT_ABILITIES[tg.abilityId]?.roomWide) {
    // Room-wide (#217): faint wash everywhere + one ring collapsing onto the caster; dodge is the counter
    ctx.fillStyle = tint;
    ctx.globalAlpha = a0 * (0.06 + 0.06 * fillProgress + urgent * 0.5);
    ctx.beginPath();
    ctx.arc(tg.originX, tg.originY, tg.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = borderStroke;
    ctx.globalAlpha = a0;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(tg.originX, tg.originY, Math.max(8, ROOM_WIDE_RING_PX * (1 - fillProgress)), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  switch (tg.shape) {
    case 'circle': {
      // Base danger zone
      ctx.fillStyle = tint;
      ctx.globalAlpha = baseAlpha;
      ctx.beginPath();
      ctx.arc(cx, cy, tg.radius, 0, Math.PI * 2);
      ctx.fill();

      // Expanding inner progress sweep
      const innerR = tg.radius * fillProgress;
      if (innerR > 1) {
        ctx.fillStyle = tint;
        ctx.globalAlpha = sweepAlpha;
        ctx.beginPath();
        ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = sweepStroke;
        ctx.globalAlpha = a0 * 0.88;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Sharp outer border
      ctx.strokeStyle = borderStroke;
      ctx.globalAlpha = a0;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, tg.radius, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'ring': {
      const inner = tg.innerRadius ?? tg.radius * 0.45;
      const outer = tg.radius;

      // Donut base fill (even-odd leaves safe center completely unshaded)
      ctx.fillStyle = tint;
      ctx.globalAlpha = baseAlpha;
      ctx.beginPath();
      ctx.arc(cx, cy, outer, 0, Math.PI * 2, false);
      ctx.arc(cx, cy, inner, 0, Math.PI * 2, true);
      ctx.fill('evenodd');

      // Expanding sweep from inner edge toward outer rim
      const sweepR = inner + (outer - inner) * fillProgress;
      if (sweepR > inner + 0.5) {
        ctx.fillStyle = tint;
        ctx.globalAlpha = sweepAlpha;
        ctx.beginPath();
        ctx.arc(cx, cy, sweepR, 0, Math.PI * 2, false);
        ctx.arc(cx, cy, inner, 0, Math.PI * 2, true);
        ctx.fill('evenodd');

        ctx.strokeStyle = sweepStroke;
        ctx.globalAlpha = a0 * 0.88;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, sweepR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Sharp outer danger rim
      ctx.strokeStyle = borderStroke;
      ctx.globalAlpha = a0;
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.arc(cx, cy, outer, 0, Math.PI * 2);
      ctx.stroke();

      // Crisp inner boundary + subtle safe-center dashed cue
      ctx.strokeStyle = borderStroke;
      ctx.globalAlpha = a0;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, inner, 0, Math.PI * 2);
      ctx.stroke();

      // White safe cue: green-on-orange is a weak red/green pair
      ctx.strokeStyle = TG_SAFE;
      ctx.globalAlpha = a0 * 0.6;
      ctx.lineWidth = 1.2;
      ctx.setLineDash(SAFE_RING_DASH);
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(4, inner - 4), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    }

    case 'arc':
    case 'cone': {
      const halfRad = (tg.width ?? 50) * DEG_TO_RAD;
      const startA = tg.aimAngleRad - halfRad;
      const endA = tg.aimAngleRad + halfRad;

      // Base aimed wedge
      ctx.fillStyle = tint;
      ctx.globalAlpha = baseAlpha;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, tg.radius, startA, endA);
      ctx.closePath();
      ctx.fill();

      // Radial fill sweep
      const sweepR = tg.radius * fillProgress;
      if (sweepR > 1) {
        ctx.fillStyle = tint;
        ctx.globalAlpha = sweepAlpha;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, sweepR, startA, endA);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = sweepStroke;
        ctx.globalAlpha = a0 * 0.88;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, sweepR, startA, endA);
        ctx.stroke();
      }

      // Sharp wedge perimeter
      ctx.strokeStyle = borderStroke;
      ctx.globalAlpha = a0;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, tg.radius, startA, endA);
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case 'line': {
      const len = tg.radius;
      const halfW = tg.width ?? 24;
      ctx.translate(cx, cy);
      ctx.rotate(tg.aimAngleRad);

      // Base beam corridor
      ctx.fillStyle = tint;
      ctx.globalAlpha = baseAlpha;
      roundRectPath(ctx, 0, -halfW, len, halfW * 2, 6);
      ctx.fill();

      // Sweeping beam progress fill
      const sweepLen = len * fillProgress;
      if (sweepLen > 1) {
        ctx.fillStyle = tint;
        ctx.globalAlpha = sweepAlpha;
        roundRectPath(ctx, 0, -halfW, sweepLen, halfW * 2, 5);
        ctx.fill();

        ctx.strokeStyle = sweepStroke;
        ctx.globalAlpha = a0 * 0.88;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sweepLen, -halfW + 2);
        ctx.lineTo(sweepLen, halfW - 2);
        ctx.stroke();
      }

      // Sharp corridor border
      ctx.strokeStyle = borderStroke;
      ctx.globalAlpha = a0;
      ctx.lineWidth = 2.1;
      roundRectPath(ctx, 0, -halfW, len, halfW * 2, 6);
      ctx.stroke();
      break;
    }

    case 'self': {
      const pulse = reducedMotion ? 1 : 0.78 + 0.22 * Math.sin(time * 0.01);
      ctx.fillStyle = tint;
      ctx.globalAlpha = baseAlpha;
      ctx.beginPath();
      ctx.arc(cx, cy, tg.radius * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = borderStroke;
      ctx.globalAlpha = a0;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, tg.radius * (0.55 + 0.45 * fillProgress), 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

// === ENEMIES ===

function drawRespawnRing(
  ctx: CanvasRenderingContext2D,
  enemy: CombatEnemyState,
  time: number,
  wallNow: number
): void {
  const pulse = 0.35 + 0.25 * Math.sin(time * 0.003 + enemy.x * 0.02);
  const r = Math.max(14, enemy.radius * 0.78);
  ctx.save();
  ctx.strokeStyle = `rgba(148, 163, 184, ${pulse})`;
  ctx.lineWidth = 1.6;
  ctx.setLineDash(RESPAWN_RING_DASH);
  ctx.beginPath();
  ctx.arc(enemy.x, enemy.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Subtle remaining countdown arc
  const remainMs = Math.max(0, enemy.respawnAt - wallNow);
  if (remainMs > 0) {
    const frac = clamp01(1 - remainMs / 25_000);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(enemy.x, enemy.y, r - 4, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = `rgba(203, 213, 225, ${pulse * 0.75})`;
  ctx.beginPath();
  ctx.arc(enemy.x, enemy.y, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEnemyBodyById(
  ctx: CanvasRenderingContext2D,
  enemy: CombatEnemyState,
  time: number
): void {
  if (enemy.enemyId === 'grove-wisp') {
    drawGroveWispBody(ctx, enemy.radius, time);
  } else if (enemy.enemyId === 'moss-bramble') {
    drawMossBrambleBody(ctx, enemy.radius, time);
  } else if (enemy.enemyId === 'lantern-stag') {
    drawLanternStagBody(ctx, enemy.radius, enemy.phaseIndex >= 1, time);
  } else if (enemy.enemyId === 'crypt-shade') {
    drawCryptShadeBody(ctx, enemy.radius, time);
  } else if (enemy.enemyId === 'crypt-skitter') {
    drawBoneSkitterBody(ctx, enemy.radius, time);
  } else if (enemy.enemyId === 'crypt-brute') {
    drawGraveBruteBody(ctx, enemy.radius, time);
  } else if (enemy.enemyId === 'crypt-hexer') {
    drawHexLanternBody(ctx, enemy.radius, time);
  } else if (enemy.enemyId === 'crypt-knight') {
    drawDrownedKnightBody(ctx, enemy.radius, enemy.phaseIndex >= 1, time);
  } else if (enemy.enemyId === 'lantern-thief') {
    drawLanternThiefBody(ctx, enemy.radius, time);
  } else if (enemy.enemyId === 'star-mote') {
    drawStarMoteBody(ctx, enemy.radius, time);
  } else if (enemy.enemyId === 'eclipse-sentinel') {
    drawEclipseSentinelBody(ctx, enemy.radius, enemy.phaseIndex >= 1, time);
  } else if (enemy.enemyId === 'crypt-warden') {
    drawCryptWardenBody(ctx, enemy.radius, enemy.phaseIndex, time);
  } else if (enemy.enemyId === 'eclipse-archon') {
    drawEclipseArchonBody(ctx, enemy.radius, enemy.phaseIndex, time);
  } else {
    drawFallbackEnemyBody(ctx, enemy.radius, enemy.color);
  }
}

// Alert cue (#332): "!" when an enemy notices you, "?" when it loses you during the pause or starts searching (#333).
// One entry per enemy id, mutated in place; drawEnemy runs only for enemies the party can see.
interface AlertCue {
  state: CombatEnemyState['aiState'];
  glyph: '!' | '?';
  at: number;
}
const alertCues = new Map<string, AlertCue>();
const ALERT_HOP_MS = 200;
const ALERT_POP_MS = 120;
const ALERT_FADE_MS = 200;

/** Tracks state changes; returns the cue age in ms, or -1 when no cue shows. */
function updateAlertCue(enemy: CombatEnemyState, wallNow: number): number {
  const cueMs = COMBAT_TUNING.enemy.alertCueMs;
  let cue = alertCues.get(enemy.id);
  if (!cue) {
    cue = { state: enemy.aiState, glyph: '!', at: -Infinity };
    alertCues.set(enemy.id, cue);
    if (enemy.aiState === 'alerted') cue.at = enemy.stateAt;
  } else if (cue.state !== enemy.aiState) {
    if (enemy.aiState === 'alerted') {
      cue.glyph = '!';
      cue.at = enemy.stateAt;
      if (wallNow - enemy.stateAt < cueMs) soundEngine.playEnemyAlert(enemy.radius);
    } else if (enemy.aiState === 'search' || (cue.state === 'alerted' && enemy.aiState !== 'chase')) {
      cue.glyph = '?';
      cue.at = wallNow;
    }
    cue.state = enemy.aiState;
  }
  const age = wallNow - cue.at;
  return age >= 0 && age < cueMs ? age : -1;
}

function drawAlertGlyph(ctx: CanvasRenderingContext2D, glyph: '!' | '?', age: number, y: number): void {
  const cueMs = COMBAT_TUNING.enemy.alertCueMs;
  const pop = age < ALERT_POP_MS ? 0.4 + 0.8 * (age / ALERT_POP_MS) : 1.2 - 0.2 * Math.min(1, (age - ALERT_POP_MS) / ALERT_POP_MS);
  const alpha = Math.min(1, (cueMs - age) / ALERT_FADE_MS);
  ctx.save();
  ctx.translate(0, y);
  ctx.scale(pop, pop);
  ctx.globalAlpha = alpha;
  ctx.font = '900 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.strokeText(glyph, 0, 0);
  ctx.fillStyle = glyph === '!' ? '#fbbf24' : '#cbd5e1';
  ctx.fillText(glyph, 0, 0);
  ctx.restore();
}

function drawEnemy(
  ctx: CanvasRenderingContext2D,
  enemy: CombatEnemyState,
  time: number,
  wallNow: number,
  juice?: CombatJuiceController,
  selfId?: string | null,
  element?: ElementId | null
): void {
  const isBoss = enemy.kind === 'miniboss' || enemy.kind === 'boss';
  const isStunned = enemy.stunUntil > wallNow;
  const isSnared = enemy.snareUntil > wallNow;

  const renderPos = juice ? juice.getEnemyRenderPos(enemy) : null;
  const ex = renderPos ? renderPos.x : enemy.x;
  const ey = renderPos ? renderPos.y : enemy.y;

  const vis = juice ? juice.getEnemyVisual(enemy.id, wallNow) : null;
  const flashAlpha = vis ? vis.flashAlpha : 0;
  const recoilX = vis ? vis.recoilX : 0;
  const recoilY = vis ? vis.recoilY : 0;
  const scaleX = vis ? vis.scaleX : 1;
  const scaleY = vis ? vis.scaleY : 1;

  const cueAge = updateAlertCue(enemy, wallNow);
  const cue = cueAge >= 0 ? alertCues.get(enemy.id)! : null;
  // A small hop as it notices you
  const hop = cue?.glyph === '!' && cueAge < ALERT_HOP_MS ? -Math.sin((cueAge / ALERT_HOP_MS) * Math.PI) * 5 : 0;
  const bob =
    hop +
    (isStunned ? Math.sin(time * 0.028) * 1.4 : Math.sin(time * 0.0048 + ex * 0.03) * (isBoss ? 2.4 : 2.1));

  ctx.save();
  ctx.translate(ex, ey);

  // Deepways element aura (#387): the roster wears the run's element
  if (element) {
    const tint = ELEMENT_COLORS[element];
    ctx.fillStyle = tint.aura;
    ctx.strokeStyle = tint.ring;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, enemy.radius * 0.55, enemy.radius + 7, enemy.radius * 0.45 + 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Snare vine ring around feet
  if (isSnared) {
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.78)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash(SAFE_RING_DASH);
    ctx.beginPath();
    ctx.ellipse(0, enemy.radius * 0.55, enemy.radius + 5, enemy.radius * 0.45 + 3, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Boss escalating phase ground auras
  if (enemy.enemyId === 'lantern-stag' && enemy.phaseIndex >= 1) {
    const auraPulse = 0.76 + 0.24 * Math.sin(time * 0.009);
    ctx.fillStyle = `rgba(251, 191, 36, ${0.2 * auraPulse})`;
    ctx.beginPath();
    ctx.ellipse(0, 8, enemy.radius + 14, enemy.radius * 0.62 + 8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(0, 8);
    ctx.scale(1, 0.55);
    ctx.rotate(time * 0.0022);
    ctx.strokeStyle = `rgba(253, 224, 71, ${0.65 * auraPulse})`;
    ctx.lineWidth = 2.2;
    ctx.setLineDash(BOSS_AURA_DASH);
    ctx.beginPath();
    ctx.arc(0, 0, enemy.radius + 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  } else if (enemy.enemyId === 'crypt-warden' && enemy.phaseIndex >= 1) {
    const p3 = enemy.phaseIndex >= 2;
    const auraPulse = 0.74 + 0.26 * Math.sin(time * (p3 ? 0.012 : 0.0085));
    ctx.fillStyle = p3
      ? `rgba(56, 189, 248, ${0.24 * auraPulse})`
      : `rgba(56, 189, 248, ${0.16 * auraPulse})`;
    ctx.beginPath();
    ctx.ellipse(0, 9, enemy.radius + (p3 ? 19 : 14), enemy.radius * 0.62 + (p3 ? 10 : 7), 0, 0, Math.PI * 2);
    ctx.fill();

    // Phase-2 sapphire rune ring
    ctx.save();
    ctx.translate(0, 9);
    ctx.scale(1, 0.56);
    ctx.rotate(time * 0.0024);
    ctx.strokeStyle = `rgba(56, 189, 248, ${0.78 * auraPulse})`;
    ctx.lineWidth = 2.4;
    ctx.setLineDash(BOSS_AURA_DASH);
    ctx.beginPath();
    ctx.arc(0, 0, enemy.radius + 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Phase-3 escalating outer cyan-gold counter-rotating aura ring
    if (p3) {
      ctx.save();
      ctx.translate(0, 9);
      ctx.scale(1, 0.56);
      ctx.rotate(-time * 0.0032);
      ctx.strokeStyle = `rgba(253, 224, 71, ${0.72 * auraPulse})`;
      ctx.lineWidth = 2.1;
      ctx.setLineDash(SAFE_RING_DASH);
      ctx.beginPath();
      ctx.arc(0, 0, enemy.radius + 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  } else if (enemy.enemyId === 'eclipse-archon') {
    const p2 = enemy.phaseIndex >= 1;
    const p3 = enemy.phaseIndex >= 2;
    const auraPulse = 0.72 + 0.28 * Math.sin(time * (p3 ? 0.013 : 0.008));
    ctx.fillStyle = `rgba(168, 85, 247, ${(p3 ? 0.26 : p2 ? 0.2 : 0.14) * auraPulse})`;
    ctx.beginPath();
    ctx.ellipse(0, 10, enemy.radius + (p3 ? 21 : 15), enemy.radius * 0.58 + (p3 ? 11 : 7), 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(0, 10);
    ctx.scale(1, 0.54);
    ctx.rotate(time * (p3 ? 0.003 : 0.0018));
    ctx.strokeStyle = p2
      ? `rgba(250, 204, 21, ${0.75 * auraPulse})`
      : `rgba(192, 132, 252, ${0.58 * auraPulse})`;
    ctx.lineWidth = p2 ? 2.4 : 1.8;
    ctx.setLineDash(BOSS_AURA_DASH);
    ctx.beginPath();
    ctx.arc(0, 0, enemy.radius + 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    if (p3) {
      ctx.rotate(-time * 0.0056);
      ctx.strokeStyle = `rgba(233, 213, 255, ${0.78 * auraPulse})`;
      ctx.lineWidth = 2;
      ctx.setLineDash(SAFE_RING_DASH);
      ctx.beginPath();
      ctx.arc(0, 0, enemy.radius + 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // Soft ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
  ctx.beginPath();
  ctx.ellipse(0, enemy.radius * 0.62, enemy.radius * 0.9, enemy.radius * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stylized creature sprite with squash-and-stretch recoil + crisp white hit-flash
  ctx.save();
  ctx.translate(recoilX, bob + recoilY);
  if (scaleX !== 1 || scaleY !== 1) {
    ctx.scale(scaleX, scaleY);
  }
  drawEnemyBodyById(ctx, enemy, time);

  // Chill: icy tint proportional to chill
  const chill = clamp01(enemy.chill);
  if (chill > 0.01) {
    ctx.globalAlpha = chill * 0.42;
    ctx.fillStyle = '#67e8f9';
    ctx.beginPath();
    ctx.ellipse(0, -1, enemy.radius * 0.92, enemy.radius * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  if (flashAlpha > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Pure-white hit-flash silhouette overlay
    ctx.globalAlpha = Math.min(1, flashAlpha * 0.88);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, -1, enemy.radius * 0.92, enemy.radius * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();

    // Brightened sprite pass so antlers, pauldrons & wings flash crisply too
    ctx.globalAlpha = Math.min(1, flashAlpha * 0.82);
    drawEnemyBodyById(ctx, enemy, time);

    // Crisp bright white impact rim
    ctx.globalAlpha = Math.min(1, flashAlpha * 0.96);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, -1, enemy.radius * 0.96 + (1 - flashAlpha) * 3.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }
  ctx.restore();

  // Frozen: translucent ice block over the body
  const isFrozen = enemy.frozenUntil > wallNow;
  if (isFrozen) {
    const bw = enemy.radius * 2.2;
    const bh = enemy.radius * 2.1;
    ctx.globalAlpha = 0.38;
    ctx.fillStyle = '#a5f3fc';
    roundRectPath(ctx, -bw / 2, -bh / 2 - 2, bw, bh, 5);
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.7;
    ctx.fillRect(-bw / 2 + 4, -bh / 2 + 2, bw * 0.3, 2.5);
    ctx.fillRect(-bw / 2 + 4, -bh / 2 + 6, 2.5, bh * 0.3);
    ctx.globalAlpha = 1;
  }

  // Phase shield (#160): a pale bubble with a turning hex rim while its adds live
  if (enemy.shielded) {
    const sr = enemy.radius + 12;
    const shimmer = 0.6 + 0.4 * Math.sin(time * 0.01);
    ctx.fillStyle = `rgba(165, 180, 252, ${0.16 * shimmer})`;
    ctx.beginPath();
    ctx.arc(0, -2, sr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(199, 210, 254, ${0.55 + 0.35 * shimmer})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let k = 0; k <= 6; k++) {
      const a = time * 0.0015 + (k * Math.PI) / 3;
      const px = Math.cos(a) * sr;
      const py = -2 + Math.sin(a) * sr;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Stun stars (💫 + orbiting golden stars) when parried/stunned
  if (isStunned && !isFrozen) {
    const stunY = -enemy.radius - (isBoss ? 14 : 9);
    ctx.font = '13px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('💫', Math.sin(time * 0.012) * 5, stunY);

    ctx.fillStyle = '#fef08a';
    for (let s = 0; s < 3; s++) {
      const a = time * 0.008 + (s * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 14, stunY + Math.sin(a) * 4.5, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Hunter's Mark reticle (blinks in its last second)
  const markLeft = enemy.markedUntil - wallNow;
  if (markLeft > 0 && (markLeft > 1000 || Math.sin(time * 0.03) > -0.4)) {
    drawMarkReticle(ctx, 0, 0, enemy.radius + 8, time * 0.0025, 0.9);
  }

  // Exposed (#219): four brackets, only for the player who earned the window
  const exposedLeft = selfId ? (enemy.exposed?.[selfId] ?? 0) - wallNow : 0;
  if (exposedLeft > 0 && (exposedLeft > 600 || reducedMotion || Math.sin(time * URGENT_PULSE_RAD_PER_MS) > -0.4)) {
    const r = enemy.radius + 12;
    const spin = reducedMotion ? 0 : time * 0.002;
    ctx.save();
    ctx.beginPath();
    for (let k = 0; k < 4; k++) {
      const a = spin + (k * Math.PI) / 2;
      ctx.moveTo(Math.cos(a - 0.35) * r, Math.sin(a - 0.35) * r);
      ctx.arc(0, 0, r, a - 0.35, a + 0.35);
    }
    // Dark backing keeps the green readable on dark floors
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5.5;
    ctx.stroke();
    ctx.strokeStyle = EXPOSED_COLOR;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // Crisp HP bar above head
  const barW = isBoss ? 64 : 42;
  const barH = isBoss ? 7 : 5.5;
  const barY = -enemy.radius - (isBoss ? 29 : 16);
  const hpPct = clamp01(enemy.hp / Math.max(1, enemy.maxHp));

  if (isBoss) {
    // Concise boss nameplate above HP bar
    ctx.font = '700 10.5px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.strokeText(enemy.name, 0, barY - 3);
    ctx.fillStyle = '#fde68a';
    ctx.fillText(enemy.name, 0, barY - 3);
  }

  // Track
  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
  roundRectPath(ctx, -barW / 2 - 1, barY - 1, barW + 2, barH + 2, 4);
  ctx.fill();

  // Fill
  if (hpPct > 0) {
    ctx.fillStyle =
      isBoss && enemy.phaseIndex >= 2
        ? '#c084fc'
        : isBoss && enemy.phaseIndex >= 1
          ? '#f59e0b'
          : '#fb7185';
    roundRectPath(ctx, -barW / 2, barY, Math.max(3, barW * hpPct), barH, 3);
    ctx.fill();
    // Overcharged (#222): the HP above the shield share is blue; it refills when left alone
    const oc = COMBAT_TUNING.dungeonRun.affixes.overchargeHpPct;
    if (enemy.affixes?.includes('overcharged') && hpPct > oc) {
      ctx.fillStyle = OVERCHARGE_COLOR;
      ctx.fillRect(-barW / 2 + barW * oc, barY, barW * (hpPct - oc), barH);
    }
  }

  // Border (golden for miniboss/boss)
  ctx.strokeStyle = isBoss ? '#fbbf24' : 'rgba(226, 232, 240, 0.42)';
  ctx.lineWidth = isBoss ? 1.6 : 1;
  roundRectPath(ctx, -barW / 2 - 1, barY - 1, barW + 2, barH + 2, 4);
  ctx.stroke();

  // Surge (#220): charge bar drains under the HP bar; orange ring marks the immune boss
  if (enemy.surge && enemy.surge.endsAt > wallNow) {
    const left = clamp01((enemy.surge.endsAt - wallNow) / Math.max(1, enemy.surge.endsAt - enemy.surge.startedAt));
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-barW / 2, barY + barH + 3, barW, SURGE_BAR_H);
    ctx.fillStyle = TG_DANGER;
    ctx.fillRect(-barW / 2, barY + barH + 3, barW * left, SURGE_BAR_H);
    ctx.strokeStyle = TG_DANGER;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, enemy.radius + 6, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Stagger check (#221): break meter fills with the party's poise; full = cast cancelled
  if (enemy.castCheck && enemy.castCheck.endsAt > wallNow) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-barW / 2, barY + barH + 3, barW, SURGE_BAR_H);
    ctx.fillStyle = EXPOSED_COLOR;
    ctx.fillRect(-barW / 2, barY + barH + 3, barW * clamp01(enemy.castCheck.progress), SURGE_BAR_H);
  }

  // Elite affixes (#222): icon badges left of the HP bar; Berserk adds a vermillion ring once active
  const affixes = enemy.affixes;
  if (affixes && affixes.length > 0) {
    ctx.font = AFFIX_BADGE_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < affixes.length; i++) {
      ctx.fillText(AFFIX_ICONS[affixes[i]!], -barW / 2 - 9 - i * 14, barY + barH / 2);
    }
    if (affixes.includes('berserk') && hpPct < COMBAT_TUNING.dungeonRun.affixes.berserkHpPct) {
      ctx.strokeStyle = TG_POOL;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, enemy.radius + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // War Cry taunt mark right of the HP bar
  if (enemy.tauntUntil > wallNow) {
    const mx = barW / 2 + 8;
    const my = barY + barH / 2;
    ctx.fillStyle = '#ea580c';
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(mx, my - 6);
    ctx.lineTo(mx + 5.5, my + 4);
    ctx.lineTo(mx - 5.5, my + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff7ed';
    ctx.fillRect(mx - 0.8, my - 3, 1.6, 4);
    ctx.fillRect(mx - 0.8, my + 1.8, 1.6, 1.4);
  }

  // Poise (stagger) bar: hidden when empty; grey outline while stagger-immune
  const poiseImmune = enemy.staggerImmuneUntil > wallNow;
  const poisePct = clamp01(enemy.poise);
  if (poiseImmune || poisePct > 0) {
    const poiseY = barY + barH + 2;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.fillRect(-barW / 2, poiseY, barW, 2.5);
    if (poiseImmune) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-barW / 2, poiseY, barW, 2.5);
    } else {
      ctx.fillStyle = '#f97316';
      ctx.fillRect(-barW / 2, poiseY, barW * poisePct, 2.5);
    }
  }

  // Frost (chill) bar under the poise bar slot; hidden at 0
  const hasFrostBar = chill > 0.01 || isFrozen;
  if (hasFrostBar) {
    const frostY = barY + barH + 5.5;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.fillRect(-barW / 2, frostY, barW, 2.5);
    ctx.fillStyle = isFrozen ? '#ecfeff' : '#67e8f9';
    ctx.fillRect(-barW / 2, frostY, barW * (isFrozen ? 1 : chill), 2.5);
  }

  // World-space target debuff chips (#294): allocation-free 14x14 icons under enemy bars
  let debuffCount = 0;
  if (markLeft > 0) WORLD_DEBUFF_SCRATCH[debuffCount++] = 1; // Mark (amber)
  if (selfId && (enemy.exposed?.[selfId] ?? 0) > wallNow) WORLD_DEBUFF_SCRATCH[debuffCount++] = 2; // Exposed (gold)
  if (isFrozen) WORLD_DEBUFF_SCRATCH[debuffCount++] = 3; // Frozen (cyan)
  else if (chill > 0.05) WORLD_DEBUFF_SCRATCH[debuffCount++] = 4; // Chill (sky)
  if (isSnared) WORLD_DEBUFF_SCRATCH[debuffCount++] = 5; // Snare (sky)
  if (enemy.tauntUntil > wallNow) WORLD_DEBUFF_SCRATCH[debuffCount++] = 6; // Taunt (orange)
  if (enemy.shielded) WORLD_DEBUFF_SCRATCH[debuffCount++] = 7; // Shielded (violet)

  if (debuffCount > 0) {
    const chipSize = 14;
    const chipGap = 3;
    const totalW = debuffCount * chipSize + (debuffCount - 1) * chipGap;
    const startX = -totalW / 2;
    const chipY = barY + barH + (hasFrostBar ? 10 : poiseImmune || poisePct > 0 ? 6.5 : 3);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 9px system-ui, sans-serif';
    for (let i = 0; i < debuffCount; i++) {
      const code = WORLD_DEBUFF_SCRATCH[i];
      const cx = startX + i * (chipSize + chipGap);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(cx, chipY, chipSize, chipSize);
      ctx.strokeStyle = WORLD_DEBUFF_COLORS[code];
      ctx.lineWidth = 1.2;
      ctx.strokeRect(cx + 0.5, chipY + 0.5, chipSize - 1, chipSize - 1);
      ctx.fillStyle = WORLD_DEBUFF_COLORS[code];
      ctx.fillText(WORLD_DEBUFF_GLYPHS[code], cx + chipSize / 2, chipY + chipSize / 2 + 0.5);
    }
  }

  if (cue) drawAlertGlyph(ctx, cue.glyph, cueAge, barY - 4);

  ctx.restore();
}

function drawGroveWispBody(ctx: CanvasRenderingContext2D, r: number, time: number): void {
  const pulse = 0.78 + 0.22 * Math.sin(time * 0.007);

  // Soft outer cyan spirit glow
  ctx.fillStyle = `rgba(56, 189, 248, ${0.22 * pulse})`;
  ctx.beginPath();
  ctx.arc(0, -2, r + 7, 0, Math.PI * 2);
  ctx.fill();

  // Little floating tail wisps
  const tailSway = Math.sin(time * 0.009) * 2.5;
  ctx.fillStyle = 'rgba(125, 211, 252, 0.72)';
  ctx.beginPath();
  ctx.arc(-5 + tailSway * 0.6, r * 0.45, 4.2, 0, Math.PI * 2);
  ctx.arc(5 - tailSway * 0.5, r * 0.42, 3.6, 0, Math.PI * 2);
  ctx.arc(tailSway, r * 0.62, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Round glowing lantern-spirit body
  ctx.fillStyle = '#0ea5e9';
  ctx.beginPath();
  ctx.arc(0, -2, r * 0.86, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#7dd3fc';
  ctx.beginPath();
  ctx.arc(0, -3, r * 0.64, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.arc(-2, -6, r * 0.34, 0, Math.PI * 2);
  ctx.fill();

  // Expressive eyes
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-4.5, -2.5, 2.2, 0, Math.PI * 2);
  ctx.arc(4.5, -2.5, 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-5.1, -3.2, 0.85, 0, Math.PI * 2);
  ctx.arc(3.9, -3.2, 0.85, 0, Math.PI * 2);
  ctx.fill();

  // Bobbing golden-cyan lantern halo above head
  const haloY = -r - 4 + Math.sin(time * 0.009) * 1.8;
  ctx.strokeStyle = '#bae6fd';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, haloY, 9.5, 3.3, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(Math.cos(time * 0.006) * 9.5, haloY + Math.sin(time * 0.006) * 2.4, 2, 0, Math.PI * 2);
  ctx.fill();
}

function drawMossBrambleBody(ctx: CanvasRenderingContext2D, r: number, time: number): void {
  const leafSway = Math.sin(time * 0.006) * 0.14;

  // Stubby forest feet
  ctx.fillStyle = '#14532d';
  ctx.beginPath();
  ctx.ellipse(-6.5, r * 0.56, 4.5, 2.8, 0, 0, Math.PI * 2);
  ctx.ellipse(6.5, r * 0.56, 4.5, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Leafy outer collar tufts
  ctx.fillStyle = '#16a34a';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2;
    ctx.beginPath();
    ctx.ellipse(
      Math.cos(a) * (r * 0.72),
      -1 + Math.sin(a) * (r * 0.62),
      6.4,
      4.4,
      a,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // Main round mossy critter body
  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(0, -1, r * 0.82, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Bright mossy highlight
  ctx.fillStyle = '#86efac';
  ctx.beginPath();
  ctx.ellipse(-4, -7, 6.2, 3.6, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // Sprout leaf crown
  ctx.save();
  ctx.translate(0, -r * 0.82);
  ctx.rotate(leafSway);
  ctx.fillStyle = '#4ade80';
  ctx.beginPath();
  ctx.ellipse(-5.5, -2.5, 5.8, 2.8, -0.45, 0, Math.PI * 2);
  ctx.ellipse(5.5, -2.5, 5.8, 2.8, 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Rosy berry cheeks
  ctx.fillStyle = 'rgba(251, 113, 133, 0.55)';
  ctx.beginPath();
  ctx.arc(-8, 1.5, 2.5, 0, Math.PI * 2);
  ctx.arc(8, 1.5, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Bright sparkling eyes
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-5, -2, 2.4, 0, Math.PI * 2);
  ctx.arc(5, -2, 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(-5.6, -2.8, 0.95, 0, Math.PI * 2);
  ctx.arc(4.4, -2.8, 0.95, 0, Math.PI * 2);
  ctx.fill();
}

function drawLanternStagBody(
  ctx: CanvasRenderingContext2D,
  r: number,
  phaseTwo: boolean,
  time: number
): void {
  const glowPulse = 0.78 + 0.22 * Math.sin(time * 0.008);

  // Hooves
  ctx.fillStyle = '#451a03';
  roundRectPath(ctx, -12, r * 0.36, 7, 8, 3);
  ctx.fill();
  roundRectPath(ctx, 5, r * 0.36, 7, 8, 3);
  ctx.fill();

  // Majestic torso
  ctx.fillStyle = phaseTwo ? '#d97706' : '#b45309';
  ctx.beginPath();
  ctx.ellipse(0, 2, r * 0.86, r * 0.68, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = phaseTwo ? '#fde047' : '#78350f';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Warm cream chest mane
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.ellipse(0, 5, r * 0.46, r * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stag head
  ctx.fillStyle = phaseTwo ? '#f59e0b' : '#d97706';
  ctx.beginPath();
  ctx.arc(0, -10, r * 0.56, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Pointed ears
  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.ellipse(-13, -14, 5.5, 2.8, -0.45, 0, Math.PI * 2);
  ctx.ellipse(13, -14, 5.5, 2.8, 0.45, 0, Math.PI * 2);
  ctx.fill();

  // Branching golden antlers
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  // Left antler
  ctx.moveTo(-6, -20);
  ctx.lineTo(-15, -31);
  ctx.lineTo(-22, -37);
  ctx.moveTo(-14, -29);
  ctx.lineTo(-10, -37);
  // Right antler
  ctx.moveTo(6, -20);
  ctx.lineTo(15, -31);
  ctx.lineTo(22, -37);
  ctx.moveTo(14, -29);
  ctx.lineTo(10, -37);
  ctx.stroke();

  // Glowing hanging lanterns at outer antler tips
  ctx.fillStyle = `rgba(253, 224, 71, ${0.32 * glowPulse})`;
  ctx.beginPath();
  ctx.arc(-22, -31, 7, 0, Math.PI * 2);
  ctx.arc(22, -31, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(-22, -31, 3.2, 0, Math.PI * 2);
  ctx.arc(22, -31, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Floating radiant lantern crown between antlers
  const crownY = -30 + Math.sin(time * 0.007) * 1.5;
  ctx.fillStyle = `rgba(251, 191, 36, ${0.38 * glowPulse})`;
  ctx.beginPath();
  ctx.arc(0, crownY, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.arc(0, crownY, 4.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Expressive glowing eyes & dark snout
  ctx.fillStyle = phaseTwo ? '#fef08a' : '#0f172a';
  ctx.beginPath();
  ctx.arc(-5.5, -10.5, 2.4, 0, Math.PI * 2);
  ctx.arc(5.5, -10.5, 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-6.1, -11.2, 0.9, 0, Math.PI * 2);
  ctx.arc(4.9, -11.2, 0.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#451a03';
  ctx.beginPath();
  ctx.ellipse(0, -5.5, 3, 2, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Priority target (#158): a hooded thief clutching a stolen lantern that swings as it runs. */
function drawLanternThiefBody(ctx: CanvasRenderingContext2D, r: number, time: number): void {
  const swing = Math.sin(time * 0.012) * 0.5;
  ctx.fillStyle = '#292524';
  ctx.beginPath();
  ctx.moveTo(-r * 0.85, r * 0.8);
  ctx.quadraticCurveTo(-r * 0.9, -r * 0.6, 0, -r * 1.05);
  ctx.quadraticCurveTo(r * 0.9, -r * 0.6, r * 0.85, r * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(-r * 0.22, -r * 0.35, r * 0.1, 0, Math.PI * 2);
  ctx.arc(r * 0.22, -r * 0.35, r * 0.1, 0, Math.PI * 2);
  ctx.fill();
  // Stolen lantern on a swinging cord
  const lx = r * 0.95 + Math.sin(swing) * r * 0.35;
  const ly = r * 0.25 + Math.cos(swing) * r * 0.2;
  ctx.strokeStyle = '#a8a29e';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(r * 0.7, -r * 0.1);
  ctx.lineTo(lx, ly - r * 0.25);
  ctx.stroke();
  ctx.fillStyle = 'rgba(251, 191, 36, 0.35)';
  ctx.beginPath();
  ctx.arc(lx, ly, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(lx - r * 0.2, ly - r * 0.25, r * 0.4, r * 0.5);
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(lx - r * 0.1, ly - r * 0.12, r * 0.2, r * 0.26);
}

/** Sanctum swarmer (#133): a darting four-point star with a hot core. */
function drawStarMoteBody(ctx: CanvasRenderingContext2D, r: number, time: number): void {
  const pulse = 0.7 + 0.3 * Math.sin(time * 0.014);
  const spin = time * 0.004;
  ctx.fillStyle = `rgba(253, 224, 71, ${0.22 * pulse})`;
  ctx.beginPath();
  ctx.arc(0, -1, r + 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = spin + (i * Math.PI) / 4;
    const rr = i % 2 === 0 ? r * 1.05 : r * 0.4;
    const px = Math.cos(a) * rr;
    const py = -1 + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#a16207';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = `rgba(255, 251, 235, ${0.9 * pulse})`;
  ctx.beginPath();
  ctx.arc(0, -1, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

/** Sanctum elite (#133): an obsidian sentinel with a crescent halo; the halo burns rose in phase 2. */
function drawEclipseSentinelBody(ctx: CanvasRenderingContext2D, r: number, enraged: boolean, time: number): void {
  const pulse = 0.75 + 0.25 * Math.sin(time * (enraged ? 0.012 : 0.006));
  ctx.fillStyle = '#1e1033';
  ctx.beginPath();
  ctx.moveTo(-r * 0.8, r * 0.75);
  ctx.lineTo(-r * 0.62, -r * 0.45);
  ctx.quadraticCurveTo(0, -r * 1.0, r * 0.62, -r * 0.45);
  ctx.lineTo(r * 0.8, r * 0.75);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#7e22ce';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = '#3b0764';
  ctx.beginPath();
  ctx.ellipse(-r * 0.68, -r * 0.3, r * 0.3, r * 0.22, -0.4, 0, Math.PI * 2);
  ctx.ellipse(r * 0.68, -r * 0.3, r * 0.3, r * 0.22, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-r * 0.4, r * 0.2);
  ctx.lineTo(0, r * 0.45);
  ctx.lineTo(r * 0.4, r * 0.2);
  ctx.stroke();
  ctx.fillStyle = enraged ? `rgba(251, 113, 133, ${pulse})` : `rgba(216, 180, 254, ${pulse})`;
  ctx.fillRect(-r * 0.28, -r * 0.55, r * 0.56, r * 0.11);
  // Crescent halo: a lit disc with an offset dark bite
  ctx.fillStyle = enraged ? `rgba(251, 113, 133, ${0.85 * pulse})` : `rgba(253, 224, 71, ${0.85 * pulse})`;
  ctx.beginPath();
  ctx.arc(0, -r * 1.2, r * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#130b24';
  ctx.beginPath();
  ctx.arc(r * 0.14, -r * 1.27, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

/** Crypt swarmer (#127): a scuttling bone-white skull on spindly legs. */
function drawBoneSkitterBody(ctx: CanvasRenderingContext2D, r: number, time: number): void {
  const step = Math.sin(time * 0.03);
  ctx.strokeStyle = '#a8a29e';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const y = -2 + i * 4;
    const kick = (i % 2 === 0 ? step : -step) * 3;
    ctx.moveTo(-r * 0.5, y);
    ctx.lineTo(-r * 1.15, y + 4 + kick);
    ctx.moveTo(r * 0.5, y);
    ctx.lineTo(r * 1.15, y + 4 - kick);
  }
  ctx.stroke();
  ctx.fillStyle = '#f5f5f4';
  ctx.beginPath();
  ctx.ellipse(0, -1, r * 0.78, r * 0.68, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#57534e';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = '#1c1917';
  ctx.beginPath();
  ctx.arc(-r * 0.3, -r * 0.18, r * 0.2, 0, Math.PI * 2);
  ctx.arc(r * 0.3, -r * 0.18, r * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fb7185';
  ctx.beginPath();
  ctx.arc(-r * 0.3, -r * 0.18, r * 0.07, 0, Math.PI * 2);
  ctx.arc(r * 0.3, -r * 0.18, r * 0.07, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#57534e';
  ctx.beginPath();
  ctx.moveTo(-r * 0.3, r * 0.32);
  ctx.lineTo(r * 0.3, r * 0.32);
  ctx.stroke();
}

/** Crypt bruiser (#127): a hulking mossy gravestone golem. */
function drawGraveBruteBody(ctx: CanvasRenderingContext2D, r: number, time: number): void {
  const heave = Math.sin(time * 0.004) * 1.2;
  ctx.fillStyle = '#44403c';
  ctx.beginPath();
  ctx.ellipse(-r * 0.95, 2 + heave, r * 0.32, r * 0.42, 0.3, 0, Math.PI * 2);
  ctx.ellipse(r * 0.95, 2 - heave, r * 0.32, r * 0.42, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#78716c';
  ctx.beginPath();
  ctx.moveTo(-r * 0.78, r * 0.6);
  ctx.lineTo(-r * 0.78, -r * 0.35);
  ctx.quadraticCurveTo(-r * 0.78, -r * 1.05, 0, -r * 1.05);
  ctx.quadraticCurveTo(r * 0.78, -r * 1.05, r * 0.78, -r * 0.35);
  ctx.lineTo(r * 0.78, r * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#292524';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = 'rgba(74, 222, 128, 0.45)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.35, -r * 0.8, r * 0.34, r * 0.14, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#44403c';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-r * 0.15, r * 0.1);
  ctx.lineTo(r * 0.05, -r * 0.2);
  ctx.lineTo(r * 0.25, r * 0.25);
  ctx.stroke();
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(-r * 0.28, -r * 0.42, r * 0.1, 0, Math.PI * 2);
  ctx.arc(r * 0.28, -r * 0.42, r * 0.1, 0, Math.PI * 2);
  ctx.fill();
}

/** Crypt disruptor (#127): a floating cracked lantern with a violet hex flame. */
function drawHexLanternBody(ctx: CanvasRenderingContext2D, r: number, time: number): void {
  const pulse = 0.7 + 0.3 * Math.sin(time * 0.008);
  const spin = time * 0.0025;
  ctx.fillStyle = `rgba(192, 132, 252, ${0.2 * pulse})`;
  ctx.beginPath();
  ctx.arc(0, -2, r + 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(216, 180, 254, ${0.55 * pulse})`;
  ctx.lineWidth = 1.4;
  ctx.setLineDash(SAFE_RING_DASH);
  ctx.lineDashOffset = -spin * 20;
  ctx.beginPath();
  ctx.arc(0, -2, r + 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash(NO_DASH);
  ctx.lineDashOffset = 0;
  ctx.fillStyle = '#3b0764';
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, -r * 0.6);
  ctx.lineTo(r * 0.55, -r * 0.6);
  ctx.lineTo(r * 0.7, r * 0.45);
  ctx.lineTo(-r * 0.7, r * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#a855f7';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = `rgba(233, 213, 255, ${0.85 * pulse})`;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.45);
  ctx.quadraticCurveTo(r * 0.32, 0, 0, r * 0.3);
  ctx.quadraticCurveTo(-r * 0.32, 0, 0, -r * 0.45);
  ctx.fill();
  ctx.fillStyle = '#581c87';
  ctx.fillRect(-r * 0.4, -r * 0.82, r * 0.8, r * 0.22);
  ctx.strokeStyle = '#a855f7';
  ctx.beginPath();
  ctx.arc(0, -r * 0.9, r * 0.22, Math.PI, 0);
  ctx.stroke();
}

/** Crypt elite (#127): a drowned knight in verdigris plate; the visor glows hotter in phase 2. */
function drawDrownedKnightBody(ctx: CanvasRenderingContext2D, r: number, enraged: boolean, time: number): void {
  const pulse = 0.75 + 0.25 * Math.sin(time * (enraged ? 0.012 : 0.006));
  ctx.fillStyle = '#134e4a';
  ctx.beginPath();
  ctx.moveTo(-r * 0.85, -r * 0.2);
  ctx.quadraticCurveTo(-r * 1.0, r * 0.7, -r * 0.5, r * 0.85);
  ctx.lineTo(r * 0.5, r * 0.85);
  ctx.quadraticCurveTo(r * 1.0, r * 0.7, r * 0.85, -r * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#0f766e';
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.05, r * 0.72, r * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#042f2e';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = '#2dd4bf';
  ctx.beginPath();
  ctx.ellipse(-r * 0.62, -r * 0.3, r * 0.3, r * 0.22, -0.4, 0, Math.PI * 2);
  ctx.ellipse(r * 0.62, -r * 0.3, r * 0.3, r * 0.22, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#115e59';
  ctx.beginPath();
  ctx.moveTo(-r * 0.42, -r * 0.35);
  ctx.quadraticCurveTo(-r * 0.45, -r * 1.1, 0, -r * 1.12);
  ctx.quadraticCurveTo(r * 0.45, -r * 1.1, r * 0.42, -r * 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#042f2e';
  ctx.stroke();
  ctx.fillStyle = enraged ? `rgba(251, 113, 133, ${pulse})` : `rgba(94, 234, 212, ${pulse})`;
  ctx.fillRect(-r * 0.3, -r * 0.78, r * 0.6, r * 0.12);
  ctx.strokeStyle = '#99f6e4';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.12);
  ctx.lineTo(0, -r * 1.4);
  ctx.stroke();
}

function drawCryptShadeBody(ctx: CanvasRenderingContext2D, r: number, time: number): void {
  const pulse = 0.76 + 0.24 * Math.sin(time * 0.0075);
  const sway = Math.sin(time * 0.009) * 3;
  const sway2 = Math.cos(time * 0.0075) * 2.2;

  // Soft spectral indigo aura
  ctx.fillStyle = `rgba(129, 140, 248, ${0.22 * pulse})`;
  ctx.beginPath();
  ctx.arc(0, -2, r + 7, 0, Math.PI * 2);
  ctx.fill();

  // Ragged fluttering spectral cloak tail
  ctx.fillStyle = '#1e1b4b';
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, 1);
  ctx.quadraticCurveTo(-r * 0.78 + sway * 0.4, r * 0.55, -r * 0.55 + sway, r * 0.92);
  ctx.lineTo(-r * 0.18 + sway2 * 0.6, r * 0.58);
  ctx.lineTo(sway * 0.85, r * 1.02);
  ctx.lineTo(r * 0.24 - sway2 * 0.5, r * 0.56);
  ctx.lineTo(r * 0.58 + sway * 0.7, r * 0.88);
  ctx.quadraticCurveTo(r * 0.78 + sway * 0.3, r * 0.5, r * 0.72, 1);
  ctx.closePath();
  ctx.fill();

  // Hooded indigo cloak body
  ctx.fillStyle = '#312e81';
  ctx.beginPath();
  ctx.moveTo(-r * 0.78, 3);
  ctx.quadraticCurveTo(-r * 0.82, -r * 0.68, 0, -r * 1.02);
  ctx.quadraticCurveTo(r * 0.82, -r * 0.68, r * 0.78, 3);
  ctx.quadraticCurveTo(0, r * 0.42, -r * 0.78, 3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = `rgba(165, 180, 252, ${0.62 * pulse})`;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Ethereal shoulder highlight fold
  ctx.fillStyle = 'rgba(99, 102, 241, 0.48)';
  ctx.beginPath();
  ctx.ellipse(-3, -6, r * 0.35, r * 0.46, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Deep shadow hood face recess
  ctx.fillStyle = '#090d1f';
  ctx.beginPath();
  ctx.ellipse(0, -4.5, r * 0.45, r * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glowing spectral cyan-lavender eyes
  ctx.fillStyle = `rgba(56, 189, 248, ${0.42 * pulse})`;
  ctx.beginPath();
  ctx.arc(-4.6, -4.8, 4.2, 0, Math.PI * 2);
  ctx.arc(4.6, -4.8, 4.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.ellipse(-4.6, -4.8, 2.3, 1.5, -0.2, 0, Math.PI * 2);
  ctx.ellipse(4.6, -4.8, 2.3, 1.5, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Tiny drifting spectral ember beside hood
  const orbA = time * 0.0048;
  ctx.fillStyle = `rgba(199, 210, 254, ${0.75 * pulse})`;
  ctx.beginPath();
  ctx.arc(Math.cos(orbA) * (r * 0.9), -5 + Math.sin(orbA) * 5, 2.1, 0, Math.PI * 2);
  ctx.fill();
}

function drawCryptWardenBody(
  ctx: CanvasRenderingContext2D,
  r: number,
  phaseIndex: number,
  time: number
): void {
  const p2 = phaseIndex >= 1;
  const p3 = phaseIndex >= 2;
  const pulse = 0.76 + 0.24 * Math.sin(time * (p3 ? 0.012 : 0.0075));
  const coreColor = p3 ? '#fde047' : '#38bdf8';
  const coreGlow = p3 ? `rgba(250, 204, 21, ${0.42 * pulse})` : `rgba(56, 189, 248, ${0.38 * pulse})`;

  // Heavy stone greaves
  ctx.fillStyle = '#1e293b';
  roundRectPath(ctx, -14, r * 0.34, 9.5, 9.5, 3);
  ctx.fill();
  roundRectPath(ctx, 4.5, r * 0.34, 9.5, 9.5, 3);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Broad armored sapphire-slate stone torso
  ctx.fillStyle = '#334155';
  roundRectPath(ctx, -r * 0.76, -r * 0.36, r * 1.52, r * 0.9, 8);
  ctx.fill();
  ctx.strokeStyle = p3 ? '#fde047' : p2 ? '#38bdf8' : '#64748b';
  ctx.lineWidth = p2 ? 2.2 : 1.8;
  ctx.stroke();

  // Layered chest stone plates
  ctx.fillStyle = '#1e293b';
  roundRectPath(ctx, -r * 0.56, -r * 0.24, r * 1.12, r * 0.66, 6);
  ctx.fill();

  // Massive carved stone shoulder pauldrons with sapphire trim
  for (let side = -1; side <= 1; side += 2) {
    ctx.save();
    ctx.translate(side * (r * 0.78), -r * 0.22);
    ctx.rotate(side * 0.18);
    ctx.fillStyle = '#475569';
    roundRectPath(ctx, -9.5, -8.5, 19, 17, 5);
    ctx.fill();
    ctx.strokeStyle = p3 ? '#facc15' : '#38bdf8';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Engraved pauldron rune stripe
    ctx.fillStyle = p2 ? coreColor : 'rgba(125, 211, 252, 0.7)';
    roundRectPath(ctx, -5, -2, 10, 3.5, 1.5);
    ctx.fill();
    ctx.restore();
  }

  // Hollow chest cavity housing the floating lantern core
  const coreBob = Math.sin(time * 0.008) * 1.6;
  ctx.fillStyle = '#090f1c';
  ctx.beginPath();
  ctx.arc(0, 2, 9.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = coreGlow;
  ctx.beginPath();
  ctx.arc(0, 2 + coreBob, 11.5 + (p2 ? 2.5 : 0), 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.moveTo(0, -5 + coreBob);
  ctx.lineTo(5.8, 2 + coreBob);
  ctx.lineTo(0, 9 + coreBob);
  ctx.lineTo(-5.8, 2 + coreBob);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 2 + coreBob, 2.6, 0, Math.PI * 2);
  ctx.fill();

  // Stoic horned stone sentinel helm
  ctx.fillStyle = '#475569';
  roundRectPath(ctx, -11.5, -r * 0.94, 23, 17, 5.5);
  ctx.fill();
  ctx.strokeStyle = p2 ? coreColor : '#94a3b8';
  ctx.lineWidth = 1.7;
  ctx.stroke();

  // Twin carved stone crest fins
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.moveTo(-9, -r * 0.9);
  ctx.lineTo(-14, -r * 1.24);
  ctx.lineTo(-4, -r * 0.95);
  ctx.closePath();
  ctx.moveTo(9, -r * 0.9);
  ctx.lineTo(14, -r * 1.24);
  ctx.lineTo(4, -r * 0.95);
  ctx.closePath();
  ctx.fill();

  // Glowing visor slit
  ctx.fillStyle = '#0f172a';
  roundRectPath(ctx, -8.5, -r * 0.66, 17, 5, 2.2);
  ctx.fill();
  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.arc(-4.2, -r * 0.57, 2.1, 0, Math.PI * 2);
  ctx.arc(4.2, -r * 0.57, 2.1, 0, Math.PI * 2);
  ctx.fill();

  // Orbiting rune shards above helm in phase 2 & 3
  if (p2) {
    const shardCount = p3 ? 4 : 2;
    const crownY = -r * 1.18;
    for (let i = 0; i < shardCount; i++) {
      const a = time * (p3 ? 0.0055 : 0.0038) + (i * Math.PI * 2) / shardCount;
      const sx = Math.cos(a) * 16;
      const sy = crownY + Math.sin(a) * 4.5;
      ctx.fillStyle = p3 && i % 2 === 0 ? '#fef08a' : '#7dd3fc';
      ctx.beginPath();
      ctx.moveTo(sx, sy - 3.6);
      ctx.lineTo(sx + 2.6, sy);
      ctx.lineTo(sx, sy + 3.6);
      ctx.lineTo(sx - 2.6, sy);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawEclipseArchonBody(
  ctx: CanvasRenderingContext2D,
  r: number,
  phaseIndex: number,
  time: number
): void {
  const p2 = phaseIndex >= 1;
  const p3 = phaseIndex >= 2;
  const pulse = 0.78 + 0.22 * Math.sin(time * (p3 ? 0.012 : 0.0075));
  const robeSway = Math.sin(time * 0.0055) * 2.4;

  // Orbiting eclipse crescent halo behind crown
  const haloY = -r * 0.92;
  ctx.save();
  ctx.translate(0, haloY);

  // Outer golden corona glow
  ctx.fillStyle = `rgba(250, 204, 21, ${(p3 ? 0.34 : 0.24) * pulse})`;
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.fill();

  // Golden eclipse ring
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, 13.5, 0, Math.PI * 2);
  ctx.stroke();

  // Dark eclipsed moon core with glowing golden crescent edge
  ctx.fillStyle = '#1e1038';
  ctx.beginPath();
  ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  const crescentRot = time * 0.0014;
  ctx.beginPath();
  ctx.arc(0, 0, 10.5, crescentRot - 0.95, crescentRot + 0.95);
  ctx.stroke();
  ctx.restore();

  // Twin celestial mantle wings
  ctx.fillStyle = '#4c1d95';
  ctx.beginPath();
  ctx.moveTo(-6, -6);
  ctx.quadraticCurveTo(-r * 1.15, -r * 0.45, -r * 0.96, r * 0.34 + robeSway * 0.4);
  ctx.quadraticCurveTo(-r * 0.52, r * 0.12, -8, 8);
  ctx.closePath();
  ctx.moveTo(6, -6);
  ctx.quadraticCurveTo(r * 1.15, -r * 0.45, r * 0.96, r * 0.34 - robeSway * 0.4);
  ctx.quadraticCurveTo(r * 0.52, r * 0.12, 8, 8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Flowing regal violet-and-gold levitating robe
  ctx.fillStyle = '#2e1065';
  ctx.beginPath();
  ctx.moveTo(-13, -10);
  ctx.lineTo(13, -10);
  ctx.quadraticCurveTo(17, 6, 10 + robeSway * 0.6, r * 0.62);
  ctx.lineTo(robeSway, r * 0.88);
  ctx.lineTo(-10 + robeSway * 0.6, r * 0.62);
  ctx.quadraticCurveTo(-17, 6, -13, -10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = p2 ? '#fde047' : '#c084fc';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Golden ceremonial stole & chest starlight sigil
  ctx.fillStyle = '#7e22ce';
  ctx.beginPath();
  ctx.moveTo(-7, -10);
  ctx.lineTo(7, -10);
  ctx.lineTo(4.5, r * 0.48);
  ctx.lineTo(0, r * 0.64);
  ctx.lineTo(-4.5, r * 0.48);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Glowing golden core diamond on chest
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.moveTo(0, -4.5);
  ctx.lineTo(4.2, 1);
  ctx.lineTo(0, 6.5);
  ctx.lineTo(-4.2, 1);
  ctx.closePath();
  ctx.fill();

  // Regal head & obsidian-violet visage
  ctx.fillStyle = '#1e1b4b';
  ctx.beginPath();
  ctx.arc(0, -14, 10.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Golden twin-horned crown tiara
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(-9.5, -18);
  ctx.lineTo(-12.5, -28);
  ctx.lineTo(-4, -22.5);
  ctx.lineTo(0, -29.5);
  ctx.lineTo(4, -22.5);
  ctx.lineTo(12.5, -28);
  ctx.lineTo(9.5, -18);
  ctx.closePath();
  ctx.fill();

  // Radiant golden starlight eyes
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.ellipse(-4, -13.5, 2.5, 1.4, -0.15, 0, Math.PI * 2);
  ctx.ellipse(4, -13.5, 2.5, 1.4, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Orbiting starlight motes
  const moteCount = p3 ? 6 : 4;
  const orbitSpeed = p3 ? 0.0046 : p2 ? 0.0036 : 0.0028;
  for (let i = 0; i < moteCount; i++) {
    const a = time * orbitSpeed + (i * Math.PI * 2) / moteCount;
    const mx = Math.cos(a) * (r * 1.12);
    const my = -4 + Math.sin(a) * (r * 0.48);
    const ms = i % 2 === 0 ? 3.8 : 2.6;
    ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#e9d5ff';
    ctx.beginPath();
    ctx.moveTo(mx, my - ms);
    ctx.lineTo(mx + ms * 0.45, my - ms * 0.45);
    ctx.lineTo(mx + ms, my);
    ctx.lineTo(mx + ms * 0.45, my + ms * 0.45);
    ctx.lineTo(mx, my + ms);
    ctx.lineTo(mx - ms * 0.45, my + ms * 0.45);
    ctx.lineTo(mx - ms, my);
    ctx.lineTo(mx - ms * 0.45, my - ms * 0.45);
    ctx.closePath();
    ctx.fill();
  }
}

function drawFallbackEnemyBody(ctx: CanvasRenderingContext2D, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, -1, r * 0.82, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-4.5, -2.5, 2.1, 0, Math.PI * 2);
  ctx.arc(4.5, -2.5, 2.1, 0, Math.PI * 2);
  ctx.fill();
}

// === PHYSICAL BOMBS, PROJECTILES & PICKUPS ===

function drawBombGround(
  ctx: CanvasRenderingContext2D,
  bomb: CombatBombState,
  bx: number,
  by: number,
  time: number,
  wallNow: number
): void {
  const totalFuse = Math.max(1, bomb.detonatesAt - bomb.plantedAt);
  const progress = clamp01((wallNow - bomb.plantedAt) / totalFuse);
  const final25 = progress >= 0.75;
  const urgencyPulse = final25
    ? 0.55 + 0.45 * Math.sin(time * 0.045)
    : 0.75 + 0.25 * Math.sin(time * 0.012);
  const accent = bomb.color || '#34d399';

  ctx.save();
  ctx.translate(bx, by);

  // Subtle ground blast footprint
  ctx.globalAlpha = 0.14 + (final25 ? 0.1 * urgencyPulse : 0.04);
  ctx.fillStyle = final25 ? PL_SKY_PALE : accent;
  ctx.beginPath();
  ctx.arc(0, 0, bomb.radius, 0, Math.PI * 2);
  ctx.fill();

  // Expanding inner fuse fill circle
  const fillR = bomb.radius * progress;
  if (fillR > 2) {
    ctx.globalAlpha = 0.18 + progress * 0.18;
    ctx.fillStyle = final25 ? PL_SKY_PALE : accent;
    ctx.beginPath();
    ctx.arc(0, 0, fillR, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // Pulsing outer blast-radius ring
  ctx.globalAlpha = 0.65 + 0.3 * urgencyPulse;
  ctx.strokeStyle = final25 ? PL_SKY_PALE : accent;
  ctx.lineWidth = final25 ? 2.6 : 2.0;
  ctx.beginPath();
  ctx.arc(0, 0, bomb.radius, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle swirling inward vortex rings for charged Supernova Remedy Bombs
  if (bomb.charged) {
    ctx.save();
    ctx.rotate(time * 0.0045);
    ctx.globalAlpha = 0.62;
    ctx.strokeStyle = '#6ee7b7';
    ctx.lineWidth = 2.0;
    ctx.setLineDash(BOMB_VORTEX_DASH);
    ctx.beginPath();
    ctx.arc(0, 0, bomb.radius * 0.78, 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(-time * 0.0095);
    ctx.strokeStyle = PL_SKY;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(0, 0, bomb.radius * 0.48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  ctx.restore();
}

function drawBombSprite(
  ctx: CanvasRenderingContext2D,
  bomb: CombatBombState,
  bx: number,
  by: number,
  attachedR: number,
  time: number,
  wallNow: number
): void {
  const totalFuse = Math.max(1, bomb.detonatesAt - bomb.plantedAt);
  const progress = clamp01((wallNow - bomb.plantedAt) / totalFuse);
  const attached = attachedR > 0;
  const final25 = progress >= 0.75;
  // Sticky bombs have a short fuse: blink for the whole fuse, faster near the end
  const flashWhite = attached
    ? Math.sin(time * (final25 ? 0.09 : 0.05)) > 0
    : final25 && Math.sin(time * 0.055) > 0;
  const hop = attached
    ? 0
    : Math.abs(Math.sin(time * (final25 ? 0.028 : 0.013) + bomb.x * 0.05)) * (final25 ? 5.2 : 2.6);
  const swell = final25 ? 1 + (progress - 0.75) * 0.75 : 1 + Math.sin(time * 0.016) * 0.04;
  const r = bomb.charged ? 11.5 : 9.2;
  const accent = bomb.color || '#34d399';

  ctx.save();
  if (attached) {
    // Stuck on the enemy's upper flank, no ground shadow
    ctx.translate(bx + attachedR * 0.55, by - attachedR * 0.35);
  } else {
    ctx.translate(bx, by);

    // Soft shadow on ground
    ctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
    ctx.beginPath();
    ctx.ellipse(0, 6, r * 0.92, r * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hopping ceramic/alchemy bomb body
  ctx.translate(0, -3 - hop);
  ctx.scale(swell, swell);

  ctx.fillStyle = flashWhite ? '#fff7ed' : '#1e293b';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = flashWhite ? PL_SKY : bomb.charged ? PL_SKY : '#64748b';
  ctx.lineWidth = bomb.charged ? 2.0 : 1.6;
  ctx.stroke();

  // Glowing alchemy core band / gem
  ctx.fillStyle = flashWhite ? PL_SKY_PALE : accent;
  ctx.beginPath();
  ctx.arc(0, 0.8, r * 0.44, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.arc(-r * 0.34, -r * 0.34, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Metallic fuse collar
  ctx.fillStyle = '#475569';
  roundRectPath(ctx, -3.8, -r - 2.4, 7.6, 4, 1.5);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Lit fuse wick & sparkling ember tip
  const wickLen = Math.max(3, 8.5 * (1 - progress * 0.65));
  ctx.strokeStyle = '#d6d3d1';
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -r - 2.4);
  ctx.quadraticCurveTo(3.5, -r - 2.4 - wickLen * 0.6, 5.5, -r - 2.4 - wickLen);
  ctx.stroke();

  const sx = 5.5;
  const sy = -r - 2.4 - wickLen;
  const sparkR = (final25 ? 4.8 : 3.5) + Math.sin(time * 0.05) * 1.1;
  ctx.fillStyle = flashWhite ? '#ffffff' : '#fb923c';
  ctx.beginPath();
  ctx.arc(sx, sy, sparkR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fef9c3';
  ctx.beginPath();
  ctx.moveTo(sx, sy - sparkR * 1.25);
  ctx.lineTo(sx + sparkR * 0.38, sy - sparkR * 0.38);
  ctx.lineTo(sx + sparkR * 1.25, sy);
  ctx.lineTo(sx + sparkR * 0.38, sy + sparkR * 0.38);
  ctx.lineTo(sx, sy + sparkR * 1.25);
  ctx.lineTo(sx - sparkR * 0.38, sy + sparkR * 0.38);
  ctx.lineTo(sx - sparkR * 1.25, sy);
  ctx.lineTo(sx - sparkR * 0.38, sy - sparkR * 0.38);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawProjectile(
  ctx: CanvasRenderingContext2D,
  proj: CombatProjectileState,
  time: number,
  extrapSec: number
): void {
  const bx = proj.x + proj.vx * extrapSec;
  const by = proj.y + proj.vy * extrapSec;
  const angle = Math.atan2(proj.vy, proj.vx);
  const color = proj.color || (proj.ownerIsEnemy ? '#fb7185' : '#38bdf8');

  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(angle);

  if (proj.visual === 'frost-bolt') {
    // Ice shard: cyan tail, faceted diamond, white core
    const r = Math.max(6, proj.radius);
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = '#67e8f9';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(-r * 3.2, 0);
    ctx.lineTo(0, r * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = '#a5f3fc';
    ctx.strokeStyle = '#0e7490';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(r * 1.5, 0);
    ctx.lineTo(0, -r * 0.6);
    ctx.lineTo(-r * 0.9, 0);
    ctx.lineTo(0, r * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(r * 1.1, 0);
    ctx.lineTo(0, -r * 0.22);
    ctx.lineTo(-r * 0.4, 0);
    ctx.lineTo(0, r * 0.22);
    ctx.closePath();
    ctx.fill();
    // Trailing frost motes
    for (let i = 1; i <= 3; i++) {
      ctx.globalAlpha = 0.7 - i * 0.18;
      ctx.fillRect(-r * (0.9 + i * 0.75), Math.sin(time * 0.03 + i * 2) * r * 0.35 - 1, 2, 2);
    }
  } else if (proj.visual === 'blizzard-orb') {
    // Blizzard Orb: frosty halo, pale sphere, rotating snowflake spokes, orbiting flakes
    const r = Math.max(12, proj.radius);
    const pulse = 0.92 + 0.1 * Math.sin(time * 0.02);
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = '#67e8f9';
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.45 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#cffafe';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(time * 0.006);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#0891b2';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI) / 3;
      const c = Math.cos(a) * r * 0.7;
      const sn = Math.sin(a) * r * 0.7;
      ctx.moveTo(-c, -sn);
      ctx.lineTo(c, sn);
    }
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
    for (let k = 0; k < 4; k++) {
      const a = -time * 0.012 + (k * Math.PI) / 2;
      ctx.fillRect(Math.cos(a) * r * 1.25 - 1.5, Math.sin(a) * r * 1.25 - 1.5, 3, 3);
    }
  } else if (proj.charged) {
    // Charged Pulsar orb: wide plasma wake + glowing orb + orbiting crackling arcs
    const r = Math.max(12, proj.radius);
    const pulse = 0.9 + 0.14 * Math.sin(time * 0.032);

    // Tapered speed wake
    ctx.globalAlpha = 0.36;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(4, -r * 0.78);
    ctx.lineTo(-r * 2.7, 0);
    ctx.lineTo(4, r * 0.78);
    ctx.closePath();
    ctx.fill();

    // Outer plasma halo
    ctx.globalAlpha = 0.38;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.32 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Main energy sphere
    ctx.globalAlpha = 0.88;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
    ctx.fill();

    // Pure white-hot core
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(1.5, 0, r * 0.48, 0, Math.PI * 2);
    ctx.fill();

    // Orbiting crackling electric arcs
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    const rot = time * 0.018;
    for (let i = 0; i < 3; i++) {
      const a0 = rot + (i * Math.PI * 2) / 3;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.15, a0, a0 + 0.82);
      ctx.stroke();
    }
  } else {
    // Elongated glowing white-core energy bolt with colored outer aura + tapered speed tail
    const halfH = Math.max(2.6, proj.radius * 0.34);
    const len = Math.max(12, proj.radius * 1.55);

    // Tapered outer speed tail
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(len * 0.3, -halfH * 1.35);
    ctx.lineTo(-len * 2.1, 0);
    ctx.lineTo(len * 0.3, halfH * 1.35);
    ctx.closePath();
    ctx.fill();

    // Colored outer aura capsule
    ctx.globalAlpha = 0.62;
    ctx.fillStyle = color;
    roundRectPath(ctx, -len * 0.85, -halfH * 1.45, len * 1.55, halfH * 2.9, halfH * 1.45);
    ctx.fill();

    // Elongated bright white core
    ctx.globalAlpha = 0.98;
    ctx.fillStyle = '#ffffff';
    roundRectPath(ctx, -len * 0.55, -halfH * 0.72, len * 1.15, halfH * 1.44, halfH * 0.72);
    ctx.fill();
  }

  ctx.restore();
}

function drawPickup(
  ctx: CanvasRenderingContext2D,
  pickup: CombatPickupState,
  time: number,
  wallNow: number
): void {
  const remainMs = pickup.expiresAt - wallNow;
  if (remainMs <= 0) return;

  // Despawn blink in last 3 seconds
  const blinkAlpha = remainMs < 3000 && Math.floor(remainMs / 130) % 2 === 0 ? 0.28 : 1;
  const pulse = 0.76 + 0.24 * Math.sin(time * 0.007 + pickup.x * 0.04);
  const bob = Math.sin(time * 0.0055 + pickup.x * 0.07) * 3.2;

  ctx.save();
  ctx.globalAlpha = blinkAlpha;
  ctx.translate(pickup.x, pickup.y);

  if (pickup.kind === 'heart') {
    // Pulsing pink floor halo
    ctx.fillStyle = `rgba(251, 113, 133, ${0.26 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(0, 5, 12.5, 5.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(253, 164, 175, ${0.62 * pulse})`;
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Glowing ruby heart sprite
    ctx.translate(0, -6 + bob);
    ctx.fillStyle = `rgba(244, 63, 94, ${0.26 * pulse})`;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.moveTo(0, 6.8);
    ctx.bezierCurveTo(-1.2, 5.6, -8.5, 1.2, -8.5, -3.2);
    ctx.bezierCurveTo(-8.5, -6.8, -5.2, -8.4, -2.5, -7.2);
    ctx.bezierCurveTo(-1.0, -6.5, 0, -5.0, 0, -4.4);
    ctx.bezierCurveTo(0, -5.0, 1.0, -6.5, 2.5, -7.2);
    ctx.bezierCurveTo(5.2, -8.4, 8.5, -6.8, 8.5, -3.2);
    ctx.bezierCurveTo(8.5, 1.2, 1.2, 5.6, 0, 6.8);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#881337';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Bright ruby lobe tint + white specular gleam
    ctx.fillStyle = '#fda4af';
    ctx.beginPath();
    ctx.ellipse(-3.6, -3.4, 2.2, 1.4, -0.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-4.2, -3.8, 1.15, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Faceted golden spinning sunbeam crystal
    ctx.fillStyle = `rgba(250, 204, 21, ${0.24 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(0, 5, 12, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(253, 224, 71, ${0.58 * pulse})`;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.translate(0, -7 + bob);
    const spin = 0.55 + 0.45 * Math.abs(Math.cos(time * 0.0048 + pickup.x * 0.05));
    const hw = 7.4 * spin;
    const hh = 9.8;

    // Soft golden aura
    ctx.fillStyle = `rgba(253, 224, 71, ${0.25 * pulse})`;
    ctx.beginPath();
    ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
    ctx.fill();

    // Left brighter facet
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(0, hh);
    ctx.lineTo(-hw, 0);
    ctx.closePath();
    ctx.fill();

    // Right deeper amber facet
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw, 0);
    ctx.lineTo(0, hh);
    ctx.closePath();
    ctx.fill();

    // Upper specular crystal glint
    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw * 0.35, -hh * 0.15);
    ctx.lineTo(-hw * 0.55, -hh * 0.08);
    ctx.closePath();
    ctx.fill();

    // Crisp outline
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw, 0);
    ctx.lineTo(0, hh);
    ctx.lineTo(-hw, 0);
    ctx.closePath();
    ctx.stroke();

    // 2 tiny orbiting star sparkles
    for (let s = 0; s < 2; s++) {
      const a = time * 0.0065 + s * Math.PI;
      const sx = Math.cos(a) * 11;
      const sy = Math.sin(a) * 5.5 - 1;
      const sr = 2.6 * (0.65 + 0.35 * Math.sin(time * 0.014 + s * 2.1));
      ctx.fillStyle = s === 0 ? '#ffffff' : '#fef08a';
      ctx.beginPath();
      ctx.moveTo(sx, sy - sr);
      ctx.lineTo(sx + sr * 0.35, sy - sr * 0.35);
      ctx.lineTo(sx + sr, sy);
      ctx.lineTo(sx + sr * 0.35, sy + sr * 0.35);
      ctx.lineTo(sx, sy + sr);
      ctx.lineTo(sx - sr * 0.35, sy + sr * 0.35);
      ctx.lineTo(sx - sr, sy);
      ctx.lineTo(sx - sr * 0.35, sy - sr * 0.35);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.restore();
}

// === CHARGE-UP SPIRAL AURA & ENERGY SHIELD BUBBLE ===

function drawChargeAura(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  progress: number,
  ready: boolean,
  aimAngleRad: number,
  time: number,
  accentColor: string
): void {
  const footY = y + 4;
  const ringR = 22;
  const col = ready ? '#fde047' : accentColor;

  ctx.save();
  ctx.translate(x, footY);

  // Subtle base foot track
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(0, 0, ringR, 0, Math.PI * 2);
  ctx.stroke();

  // Clockwise foot charge progress arc
  ctx.strokeStyle = col;
  ctx.lineWidth = ready ? 3.2 : 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
  ctx.stroke();

  // Crisp aim direction pip on charge ring
  const ax = Math.cos(aimAngleRad) * (ringR + 4);
  const ay = Math.sin(aimAngleRad) * (ringR + 4);
  ctx.fillStyle = ready ? '#ffffff' : col;
  ctx.beginPath();
  ctx.arc(ax, ay, ready ? 3.2 : 2.4, 0, Math.PI * 2);
  ctx.fill();

  // Converging spiral energy ribbons pulling inward
  ctx.translate(0, -8);
  const ribbonCount = 3;
  for (let i = 0; i < ribbonCount; i++) {
    const phase = (time * 0.0024 + i / ribbonCount) % 1;
    const inv = 1 - phase;
    const r = 10 + inv * 26;
    const a0 = phase * 3.8 + (i * Math.PI * 2) / ribbonCount;
    const a1 = a0 + 0.72 + progress * 0.38;
    ctx.globalAlpha = Math.sin(phase * Math.PI) * (0.45 + 0.45 * progress);
    ctx.strokeStyle = ready ? '#fef08a' : col;
    ctx.lineWidth = 2.1 * (0.5 + 0.5 * inv);
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a1);
    ctx.stroke();
  }

  // Radiant pulsing golden corona + 4 orbiting glints when charge reaches 100%
  if (ready) {
    const pulse = 0.76 + 0.24 * Math.sin(time * 0.018);
    ctx.globalAlpha = 0.22 * pulse;
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.88 * pulse;
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 24.5 + pulse * 1.5, 0, Math.PI * 2);
    ctx.stroke();

    // 4 orbiting starlight glints
    ctx.globalAlpha = 0.96;
    for (let i = 0; i < 4; i++) {
      const a = time * 0.0068 + (i * Math.PI) / 2;
      const gx = Math.cos(a) * 25.5;
      const gy = Math.sin(a) * 25.5;
      const gr = i % 2 === 0 ? 4.4 : 3.4;
      ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#fde047';
      ctx.beginPath();
      ctx.moveTo(gx, gy - gr);
      ctx.lineTo(gx + gr * 0.34, gy - gr * 0.34);
      ctx.lineTo(gx + gr, gy);
      ctx.lineTo(gx + gr * 0.34, gy + gr * 0.34);
      ctx.lineTo(gx, gy + gr);
      ctx.lineTo(gx - gr * 0.34, gy + gr * 0.34);
      ctx.lineTo(gx - gr, gy);
      ctx.lineTo(gx - gr * 0.34, gy - gr * 0.34);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.restore();
}

function strokePolyline(ctx: CanvasRenderingContext2D, pts: readonly number[]): void {
  if (pts.length < 4) return;
  ctx.beginPath();
  ctx.moveTo(pts[0]!, pts[1]!);
  for (let i = 2; i < pts.length; i += 2) {
    ctx.lineTo(pts[i]!, pts[i + 1]!);
  }
  ctx.stroke();
}

function drawEnergyShieldBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  hp: number,
  maxHp: number,
  parryActive: boolean,
  pulseActive: boolean,
  time: number
): void {
  const frac = clamp01(hp / Math.max(1, maxHp));
  const isCritical = frac < 0.3;
  const isDamaged = frac <= 0.6 && !isCritical;

  // Rapid micro-jitter when shield durability is critical (<30%)
  const jitterX = isCritical ? Math.sin(time * 0.085) * 1.4 : 0;
  const jitterY = isCritical ? Math.cos(time * 0.098) * 1.1 : 0;
  const r = pulseActive ? 27 : 25;

  const fillCol = isCritical
    ? 'rgba(251, 113, 133, 0.24)'
    : isDamaged
      ? 'rgba(245, 158, 11, 0.21)'
      : 'rgba(56, 189, 248, 0.20)';
  const rimCol = isCritical ? '#fb7185' : isDamaged ? '#f59e0b' : '#38bdf8';
  const specCol = isCritical
    ? 'rgba(255, 228, 230, 0.85)'
    : isDamaged
      ? 'rgba(254, 243, 199, 0.85)'
      : 'rgba(224, 242, 254, 0.88)';

  ctx.save();
  ctx.translate(x + jitterX, y - 4 + jitterY);

  // Translucent dome fill
  ctx.fillStyle = fillCol;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Bright outer rim
  ctx.strokeStyle = rimCol;
  ctx.lineWidth = pulseActive ? 3.0 : 2.3;
  ctx.stroke();

  // Subtle inner energy ring
  ctx.strokeStyle = specCol;
  ctx.globalAlpha = 0.32;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, r - 3.5, 0, Math.PI * 2);
  ctx.stroke();

  // Upper-left specular crescent highlight
  ctx.globalAlpha = 0.88;
  ctx.strokeStyle = specCol;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, r - 4.2, Math.PI * 1.08, Math.PI * 1.46);
  ctx.stroke();

  // Progressive static crack polylines below 66%, 40%, and 20%
  if (frac < 0.66) {
    ctx.globalAlpha = isCritical ? 0.92 : 0.76;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.35;
    ctx.lineJoin = 'round';
    strokePolyline(ctx, SHIELD_CRACK_1);
    strokePolyline(ctx, SHIELD_CRACK_1B);
    if (frac < 0.4) {
      strokePolyline(ctx, SHIELD_CRACK_2);
      strokePolyline(ctx, SHIELD_CRACK_2B);
    }
    if (frac < 0.2) {
      ctx.strokeStyle = '#ffe4e6';
      ctx.lineWidth = 1.6;
      strokePolyline(ctx, SHIELD_CRACK_3);
      strokePolyline(ctx, SHIELD_CRACK_3B);
    }
  }

  // Bright golden flash rim during Perfect Guard window
  if (parryActive) {
    const pPulse = 0.78 + 0.22 * Math.sin(time * 0.032);
    ctx.globalAlpha = 0.95 * pPulse;
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.arc(0, 0, r + 2.2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#fffbeb';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r + 4.8, Math.PI * 1.15, Math.PI * 1.6);
    ctx.stroke();
  }

  ctx.restore();
}

function drawBrokenShieldRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time: number
): void {
  const pulse = 0.45 + 0.35 * Math.sin(time * 0.015);
  ctx.save();
  ctx.translate(x, y + 6);
  ctx.strokeStyle = `rgba(251, 113, 133, ${pulse})`;
  ctx.lineWidth = 1.7;
  ctx.setLineDash(SHIELD_BROKEN_DASH);
  ctx.beginPath();
  ctx.ellipse(0, 0, 17, 7.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

// === PLAYER COMBAT OVERLAY ===

/** Dungeon downed state (#129): red bleedout arc, green revive-channel arc while an ally channels. */
function drawDownedRings(
  ctx: CanvasRenderingContext2D,
  players: readonly CombatPlayerState[],
  downed: CombatPlayerState,
  x: number,
  y: number,
  wallNow: number
): void {
  const t = COMBAT_TUNING.dungeonRun;
  const start = -Math.PI / 2;
  ctx.save();
  ctx.lineCap = 'round';
  if (downed.faintRecoverAt > wallNow) {
    const left = Math.min(1, (downed.faintRecoverAt - wallNow) / t.downedBleedoutMs);
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y + 6, 26, start, start + left * Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < players.length; i++) {
    const r = players[i]!;
    if (r.reviveTargetId !== downed.connectionId) continue;
    const done = Math.min(1, Math.max(0, (wallNow - r.reviveStartedAt) / t.reviveChannelMs));
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y + 6, 33, start, start + done * Math.PI * 2);
    ctx.stroke();
    break;
  }
  ctx.restore();
}

function drawPlayerCombatOverlay(
  ctx: CanvasRenderingContext2D,
  player: CombatPlayerState,
  x: number,
  y: number,
  time: number,
  wallNow: number,
  hasEnergyShield: boolean
): void {
  ctx.save();
  ctx.translate(x, y);

  // Revive immunity (#258): a soft pulsing white ring; it blinks out over the last 400 ms
  const invulnLeft = (player.invulnUntil ?? 0) - wallNow;
  if (invulnLeft > 0) {
    const blink = invulnLeft < 400 ? (Math.floor(invulnLeft / 80) % 2 === 0 ? 1 : 0.35) : 1;
    ctx.globalAlpha = (0.55 + 0.25 * Math.sin(time * 0.012)) * blink;
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, -6, 24, 30, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Standalone golden parry ward dome (only when not already wrapped in the energy shield bubble)
  if (player.parryUntil > wallNow && !hasEnergyShield) {
    const pulse = 0.8 + 0.2 * Math.sin(time * 0.018);
    ctx.fillStyle = `rgba(250, 204, 21, ${0.18 * pulse})`;
    ctx.beginPath();
    ctx.arc(0, -4, 24, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(253, 224, 71, ${0.9 * pulse})`;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Specular highlight crescent on upper-left of dome
    ctx.strokeStyle = 'rgba(255, 251, 235, 0.82)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, -4, 20, Math.PI * 1.12, Math.PI * 1.48);
    ctx.stroke();
  }

  // War Cry: dashed ember ring at the feet
  if (player.warCryUntil > wallNow) {
    const pulse = 0.75 + 0.25 * Math.sin(time * 0.014);
    ctx.save();
    ctx.translate(0, 8);
    ctx.scale(1, 0.5);
    ctx.rotate(time * 0.002);
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 2.6;
    ctx.setLineDash(WAR_CRY_DASH);
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Steadfast: amber shimmer rim around the body during an axe swing's recovery
  if (player.steadfastUntil > wallNow) {
    const sweep = time * 0.012;
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.ellipse(0, -6, 17, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -6, 17, 22, 0, sweep, sweep + 1.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, -6, 17, 22, 0, sweep + Math.PI, sweep + Math.PI + 1.4);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Bloodthirst: crimson glow while charges remain
  if (player.bloodthirstHits > 0) {
    ctx.globalAlpha = 0.16 + 0.08 * Math.sin(time * 0.01);
    ctx.fillStyle = '#e11d48';
    ctx.beginPath();
    ctx.ellipse(0, -6, 19, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Compact HP bar + cyan shield segment tucked cleanly below feet (above nameplate)
  const barW = 40;
  const barH = 5;
  const barX = -barW / 2;
  const barY = 12;
  const maxHp = Math.max(1, player.maxHp);
  const hpPct = clamp01(player.hp / maxHp);
  const shieldPct = clamp01(player.shield / maxHp);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  roundRectPath(ctx, barX - 1, barY - 1, barW + 2, barH + 2, 3.5);
  ctx.fill();

  if (hpPct > 0) {
    ctx.fillStyle = hpPct > 0.5 ? '#34d399' : hpPct > 0.25 ? '#fbbf24' : '#fb7185';
    roundRectPath(ctx, barX, barY, Math.max(2.5, barW * hpPct), barH, 2.5);
    ctx.fill();
  }

  if (shieldPct > 0) {
    const sw = Math.max(3, Math.min(barW, barW * shieldPct));
    const sx = hpPct + shieldPct <= 1 ? barX + barW * hpPct : barX + barW - sw;
    ctx.fillStyle = '#38bdf8';
    roundRectPath(ctx, sx, barY, sw, barH, 2.5);
    ctx.fill();

    ctx.fillStyle = 'rgba(224, 242, 254, 0.7)';
    ctx.fillRect(sx + 1, barY + 0.6, Math.max(1, sw - 2), 1.2);
  }

  ctx.strokeStyle = player.shield > 0 ? 'rgba(125, 211, 252, 0.72)' : 'rgba(226, 232, 240, 0.34)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, barX - 1, barY - 1, barW + 2, barH + 2, 3.5);
  ctx.stroke();

  // Bloodthirst pips right of the HP bar
  for (let k = 0; k < player.bloodthirstHits && k < 5; k++) {
    ctx.fillStyle = '#fb7185';
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(barX + barW + 5 + k * 5, barY + barH / 2, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Fortune's Roll: rolled die left of the HP bar, remaining-hit pips right of it
  if (player.fortuneHits > 0 && player.fortuneFace > 0) {
    drawDie(ctx, barX - 7, barY + barH / 2, 4.5, player.fortuneFace);
    for (let k = 0; k < player.fortuneHits && k < 5; k++) {
      ctx.fillStyle = '#fde68a';
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(barX + barW + 5 + k * 5, barY + barH / 2, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Fainted swirling dizzy stars (★) + Dizzy micro-tag
  if (player.fainted) {
    const orbitY = -14; // over the head of the fallen pose (#189)
    ctx.font = '800 11px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) {
      const a = time * 0.0055 + (i * Math.PI * 2) / 3;
      const sx = Math.cos(a) * 14;
      const sy = orbitY + Math.sin(a) * 4.2;
      ctx.fillStyle = i === 0 ? '#fde047' : i === 1 ? '#fbbf24' : '#fef08a';
      ctx.fillText('★', sx, sy);
    }

    const tagW = 38;
    const tagH = 16;
    const tagY = -47;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    roundRectPath(ctx, -tagW / 2, tagY, tagW, tagH, 8);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.font = '700 9.5px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Dizzy', 0, tagY + tagH / 2 + 0.5);
  }

  ctx.restore();
}

// === COMBAT VFX & FLOATING TEXT ===

/** Traces a closed tapered crescent blade path (outer arc + tapered inner return arc, zero allocations) */
function traceTaperedCrescent(
  ctx: CanvasRenderingContext2D,
  radius: number,
  tailAngle: number,
  headAngle: number,
  maxThickness: number
): void {
  const segs = 14;
  ctx.beginPath();
  for (let i = 0; i <= segs; i++) {
    const f = i / segs;
    const a = tailAngle + (headAngle - tailAngle) * f;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const f = i / segs;
    const a = tailAngle + (headAngle - tailAngle) * f;
    const taper = Math.sin(f * Math.PI) * (0.38 + 0.62 * f);
    const innerR = Math.max(8, radius - maxThickness * taper);
    ctx.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
  }
  ctx.closePath();
}

function drawSweepingCrescent(
  ctx: CanvasRenderingContext2D,
  radius: number,
  startAngle: number,
  endAngle: number,
  st: number,
  thickness: number,
  outerColor: string,
  innerColor: string,
  trailAccent: string | null
): void {
  const easeOut = 1 - (1 - st) * (1 - st) * (1 - st);
  const headU = Math.min(1, 0.24 + easeOut * 0.88);
  const tailU = Math.max(0, (st - 0.14) * 1.18);
  if (headU <= tailU + 0.03) return;

  const span = endAngle - startAngle;
  const tailA = startAngle + span * tailU;
  const headA = startAngle + span * headU;
  const alpha = 1 - st * st;

  // Optional prestige outer glow crescent
  if (trailAccent) {
    ctx.globalAlpha = alpha * 0.36;
    ctx.fillStyle = trailAccent;
    traceTaperedCrescent(ctx, radius + 5, tailA, headA, thickness * 1.25);
    ctx.fill();
  }

  // Primary tapered golden crescent body
  ctx.globalAlpha = alpha * 0.62;
  ctx.fillStyle = outerColor;
  traceTaperedCrescent(ctx, radius, tailA, headA, thickness);
  ctx.fill();

  // Bright inner core crescent
  ctx.globalAlpha = alpha * 0.94;
  ctx.fillStyle = innerColor;
  traceTaperedCrescent(ctx, radius, tailA + (headA - tailA) * 0.18, headA, thickness * 0.48);
  ctx.fill();

  // Razor-bright white leading edge arc
  ctx.globalAlpha = alpha * 0.98;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.5, 3.4 * (1 - st * 0.5));
  ctx.lineCap = 'round';
  const rimStart = tailA + (headA - tailA) * 0.35;
  ctx.beginPath();
  ctx.arc(0, 0, radius, Math.min(rimStart, headA), Math.max(rimStart, headA));
  ctx.stroke();
}

/** Annular sector path between radii r0..r1 over angles a..b (either order). */
function traceBand(ctx: CanvasRenderingContext2D, r0: number, r1: number, a: number, b: number): void {
  const lo = a < b ? a : b;
  const hi = a < b ? b : a;
  ctx.beginPath();
  ctx.arc(0, 0, r1, lo, hi);
  ctx.arc(0, 0, r0, hi, lo, true);
  ctx.closePath();
}

const GLAIVE_HALF_ARC = GLAIVE_COMBO_STEPS[0].halfAngleDeg * DEG_TO_RAD;
const GLAIVE_THRUST_HALF = GLAIVE_COMBO_STEPS[2].halfAngleDeg * DEG_TO_RAD;

/**
 * Raven Glaive sweep: bright sharp trail only on the outer blade band (sweetspot), faint haft band inside it.
 * dir 1 = aim-half to aim+half (clockwise on screen). Drawn in the rotated aim frame.
 */
function drawGlaiveSweep(
  ctx: CanvasRenderingContext2D,
  radius: number,
  dir: number,
  st: number,
  accent: string | null
): void {
  const ease = 1 - (1 - st) * (1 - st) * (1 - st);
  const headU = Math.min(1, 0.12 + ease * 1.0);
  const tailU = Math.max(0, (st - 0.22) * 1.3);
  if (headU <= tailU + 0.02) return;
  const start = -dir * GLAIVE_HALF_ARC;
  const span = dir * 2 * GLAIVE_HALF_ARC;
  const tailA = start + span * tailU;
  const headA = start + span * headU;
  const alpha = 1 - st * st;
  const r0 = radius * (1 - COMBAT_TUNING.glaive.bladeFrac);

  // Haft band: faint, dull
  ctx.globalAlpha = alpha * 0.16;
  ctx.fillStyle = '#d6d3d1';
  traceBand(ctx, 14, r0, tailA, headA);
  ctx.fill();

  // Blade band: steel body, white core near the rim, razor edge at full reach
  if (accent) {
    ctx.globalAlpha = alpha * 0.35;
    ctx.fillStyle = accent;
    traceBand(ctx, radius - 2, radius + 4, tailA, headA);
    ctx.fill();
  }
  ctx.globalAlpha = alpha * 0.55;
  ctx.fillStyle = '#94a3b8';
  traceBand(ctx, r0, radius, tailA, headA);
  ctx.fill();
  ctx.globalAlpha = alpha * 0.9;
  ctx.fillStyle = '#f1f5f9';
  traceBand(ctx, radius - (radius - r0) * 0.45, radius, tailA + (headA - tailA) * 0.3, headA);
  ctx.fill();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineWidth = 3;
  ctx.beginPath();
  const rimA = tailA + (headA - tailA) * 0.4;
  ctx.arc(0, 0, radius, Math.min(rimA, headA), Math.max(rimA, headA));
  ctx.stroke();
  // Thin seam where the blade band starts
  ctx.globalAlpha = alpha * 0.5;
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, r0, Math.min(tailA, headA), Math.max(tailA, headA));
  ctx.stroke();
}

/** Long narrow bright thrust streak from `from` to `len` along +x (rotated aim frame). */
function drawGlaiveThrust(ctx: CanvasRenderingContext2D, from: number, len: number, st: number): void {
  const ext = Math.min(1, st * 3.2);
  const alpha = 1 - st * st;
  const tip = from + (len - from) * ext;
  const halfW = Math.min(14, len * Math.tan(GLAIVE_THRUST_HALF) * 0.45);
  // Faint full hit cone
  ctx.globalAlpha = alpha * 0.1;
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(from, 0);
  ctx.arc(0, 0, tip, -GLAIVE_THRUST_HALF, GLAIVE_THRUST_HALF);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = alpha * 0.6;
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  ctx.moveTo(from, -halfW * 0.4);
  ctx.lineTo(tip - 10, -halfW);
  ctx.lineTo(tip + 6, 0);
  ctx.lineTo(tip - 10, halfW);
  ctx.lineTo(from, halfW * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(from + (tip - from) * 0.3, 0);
  ctx.lineTo(tip + 4, 0);
  ctx.stroke();
}

function drawCastVfx(
  ctx: CanvasRenderingContext2D,
  ev: CombatVfxEvent,
  t: number,
  time: number,
  weaponTrailColor?: string | null
): void {
  const visual = ev.visual ?? 'warmth-pulse';
  const radius = ev.radius ?? 96;
  const angle = ev.aimAngleRad ?? 0;
  const easeOut = 1 - (1 - t) * (1 - t);
  const isEnemyCast = visual.startsWith('enemy-');
  const prestigeTrail = !isEnemyCast ? (weaponTrailColor ?? null) : null;

  ctx.save();

  if (visual === 'sword-c1' || visual === 'sword-c2') {
    const durFrac = visual === 'sword-c2' ? 0.42 : 0.38;
    if (t < durFrac) {
      const st = t / durFrac;
      const isC2 = visual === 'sword-c2';
      const halfArc = isC2 ? 1.32 : 1.18;
      const startA = isC2 ? halfArc : -halfArc;
      const endA = isC2 ? -halfArc : halfArc;
      const r = radius * (0.86 + 0.16 * st);
      const trailAccent = prestigeTrail ?? ev.color ?? null;

      ctx.translate(ev.x, ev.y);
      ctx.rotate(angle);
      drawSweepingCrescent(
        ctx,
        r,
        startA,
        endA,
        st,
        isC2 ? 27 : 23,
        isC2 ? '#f59e0b' : '#fbbf24',
        isC2 ? '#fef9c3' : '#fef08a',
        trailAccent
      );
    }
  } else if (visual === 'sword-c3') {
    // Wide 260° heavy golden double-crescent + expanding shockwave ring
    const durFrac = 0.52;
    if (t < durFrac) {
      const st = t / durFrac;
      const halfArc = 2.27; // ~260 degrees total sweep
      const r = radius * (0.84 + 0.2 * st);
      const trailAccent = prestigeTrail ?? ev.color ?? '#f59e0b';

      ctx.translate(ev.x, ev.y);
      ctx.rotate(angle);

      // Primary heavy outer crescent
      drawSweepingCrescent(ctx, r, -halfArc, halfArc, st, 34, '#f59e0b', '#fef08a', trailAccent);

      // Secondary offset inner golden crescent
      drawSweepingCrescent(
        ctx,
        r * 0.72,
        -halfArc * 0.85,
        halfArc * 0.92,
        clamp01(st * 1.08),
        18,
        '#fbbf24',
        '#ffffff',
        null
      );

      // Crisp shockwave ring
      const alpha = 1 - st;
      ctx.globalAlpha = alpha * 0.72;
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3.2 * (1 - st * 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, radius * (0.42 + 0.65 * (1 - (1 - st) * (1 - st))), 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (visual === 'sword-charge') {
    // Radiant spinning solar vortex + 3 forward shock-bursts
    const durFrac = 0.64;
    if (t < durFrac) {
      const st = t / durFrac;
      const alpha = 1 - st * st;
      const ease = 1 - (1 - st) * (1 - st);
      const r = radius * (0.76 + 0.28 * ease);
      const trailAccent = prestigeTrail ?? ev.color ?? PL_SKY;

      ctx.translate(ev.x, ev.y);

      // Warm radiant solar core bloom
      ctx.globalAlpha = alpha * 0.26;
      ctx.fillStyle = PL_SKY_SOFT;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
      ctx.fill();

      // Spinning dual-layer solar vortex crescents
      ctx.save();
      ctx.rotate(angle + st * Math.PI * 3.1);
      drawSweepingCrescent(ctx, r, 0, Math.PI * 1.45, st * 0.88, 30, PL_SKY, PL_SKY_PALE, trailAccent);
      drawSweepingCrescent(
        ctx,
        r * 0.76,
        Math.PI,
        Math.PI * 2.4,
        st * 0.92,
        22,
        PL_SKY_SOFT,
        '#ffffff',
        null
      );
      ctx.restore();

      // 3 forward shock-bursts arcing outward along aimAngleRad
      for (let b = -1; b <= 1; b++) {
        const ba = angle + b * 0.36;
        const dist = radius * (0.35 + 0.92 * ease);
        const bx = Math.cos(ba) * dist;
        const by = Math.sin(ba) * dist;
        const burstR = (b === 0 ? 22 : 16) * (0.55 + 0.75 * ease);

        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(ba);
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = b === 0 ? '#ffffff' : PL_SKY_SOFT;
        ctx.lineWidth = (b === 0 ? 4.2 : 3.0) * (1 - st * 0.45);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-burstR * 0.4, 0, burstR, -0.78, 0.78);
        ctx.stroke();

        ctx.globalAlpha = alpha * 0.42;
        ctx.strokeStyle = PL_SKY;
        ctx.lineWidth = (b === 0 ? 9 : 6.5) * (1 - st * 0.5);
        ctx.beginPath();
        ctx.arc(-burstR * 0.45, 0, burstR, -0.82, 0.82);
        ctx.stroke();
        ctx.restore();
      }
    }
  } else if (visual === 'glaive-c1' || visual === 'glaive-c2') {
    if (t < 0.36) {
      ctx.translate(ev.x, ev.y);
      ctx.rotate(angle);
      drawGlaiveSweep(ctx, radius, visual === 'glaive-c1' ? 1 : -1, t / 0.36, prestigeTrail);
    }
  } else if (visual === 'glaive-c3') {
    if (t < 0.32) {
      ctx.translate(ev.x, ev.y);
      ctx.rotate(angle);
      drawGlaiveThrust(ctx, 16, radius, t / 0.32);
    }
  } else if (visual === 'glaive-dash') {
    // Low slide streak behind the end point, then the thrust from it
    if (t < 0.4) {
      const st = t / 0.4;
      const back = COMBAT_TUNING.glaive.dashLungeDistance;
      ctx.translate(ev.x, ev.y + 6);
      ctx.rotate(angle);
      ctx.globalAlpha = (1 - st) * 0.35;
      ctx.fillStyle = '#d6d3d1';
      roundRectPath(ctx, -back, -5, back, 10, 5);
      ctx.fill();
      ctx.translate(0, -6);
      drawGlaiveThrust(ctx, 4, radius, st);
    }
  } else if (visual === 'glaive-shove') {
    // Short wide haft-coloured arc + outward push chevrons
    if (t < 0.34) {
      const st = t / 0.34;
      const ease = 1 - (1 - st) * (1 - st);
      const alpha = 1 - st;
      const half = COMBAT_TUNING.glaive.chargeHalfAngleDeg * DEG_TO_RAD;
      const r = radius * (0.55 + 0.45 * ease);
      ctx.translate(ev.x, ev.y);
      ctx.rotate(angle);
      ctx.globalAlpha = alpha * 0.32;
      ctx.fillStyle = '#a3b18a';
      traceBand(ctx, 12, r, -half, half);
      ctx.fill();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = '#d9e4c4';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r, -half, half);
      ctx.stroke();
      ctx.lineWidth = 2;
      for (let k = -1; k <= 1; k++) {
        const a = k * half * 0.6;
        const d = r + 6 + ease * 10;
        const c = Math.cos(a);
        const sn = Math.sin(a);
        ctx.beginPath();
        ctx.moveTo(c * (d - 5) - sn * 4, sn * (d - 5) + c * 4);
        ctx.lineTo(c * d, sn * d);
        ctx.lineTo(c * (d - 5) + sn * 4, sn * (d - 5) - c * 4);
        ctx.stroke();
      }
    }
  } else if (visual === 'axe-c1' || visual === 'axe-c2') {
    // Heavy ember cleave: wider, thicker crescent + trailing ember sparks
    const durFrac = 0.5;
    if (t < durFrac) {
      const st = t / durFrac;
      const isC2 = visual === 'axe-c2';
      const halfArc = isC2 ? 1.92 : 1.48;
      const startA = isC2 ? halfArc : -halfArc;
      const endA = isC2 ? -halfArc : halfArc;
      const r = radius * (0.84 + 0.18 * st);
      ctx.translate(ev.x, ev.y);
      ctx.rotate(angle);
      drawSweepingCrescent(ctx, r, startA, endA, st, isC2 ? 40 : 34, '#ea580c', '#fdba74', prestigeTrail ?? '#7c2d12');
      const head = startA + (endA - startA) * Math.min(1, 0.24 + (1 - (1 - st) ** 3) * 0.88);
      ctx.fillStyle = '#fb923c';
      for (let k = 1; k <= 5; k++) {
        const a = head - (endA - startA) * k * 0.07;
        ctx.globalAlpha = (1 - st) * (1 - k * 0.15);
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (r + 6 + k), Math.sin(a) * (r + 6 + k), 3 - k * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (visual === 'hammer-c1') {
    // Drag Cleave: thick dark-iron crescent with an ember edge
    if (t < 0.5) {
      const st = t / 0.5;
      const half = 1.4;
      const r = radius * (0.84 + 0.18 * st);
      ctx.translate(ev.x, ev.y);
      ctx.rotate(angle);
      drawSweepingCrescent(ctx, r, -half, half, st, 40, '#44403c', '#f97316', prestigeTrail ?? '#7f1d1d');
    }
  } else if (visual === 'hammer-c2') {
    // Overhead Slam at the impact point: falling blur, core flash, shockwave ring ~80ms later, cracked ground
    const core = COMBAT_TUNING.hammer.slamCoreRadius;
    ctx.translate(ev.x, ev.y);
    if (t < 0.1) {
      const st = t / 0.1;
      ctx.globalAlpha = 1 - st;
      ctx.strokeStyle = PL_SPIRIT_SOFT;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -46 * (1 - st));
      ctx.lineTo(0, 0);
      ctx.stroke();
    }
    if (t < 0.3) {
      const st = t / 0.3;
      ctx.globalAlpha = (1 - st) * 0.85;
      ctx.fillStyle = st < 0.3 ? PL_SPIRIT_CORE : PL_SPIRIT;
      ctx.beginPath();
      ctx.ellipse(0, 0, core * (0.6 + 0.6 * st), core * 0.62 * (0.6 + 0.6 * st), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const rt = (t - 0.09) / 0.45;
    if (rt > 0 && rt < 1) {
      const ease = 1 - (1 - rt) * (1 - rt);
      const rr = core + (radius - core) * ease;
      ctx.globalAlpha = (1 - rt) * 0.9;
      ctx.strokeStyle = '#d6d3d1';
      ctx.lineWidth = 5 * (1 - rt * 0.6);
      ctx.beginPath();
      ctx.ellipse(0, 0, rr, rr * 0.62, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = PL_SPIRIT;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // Cracked, faintly glowing ground for the rest of the VFX life
    const seed = hashId(ev.id) & 0xff;
    ctx.globalAlpha = Math.min(1, (1 - t) * 1.6) * 0.9;
    ctx.strokeStyle = '#292524';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + (seed % 6) * 0.25;
      const len = core * (1.1 + ((seed + k * 29) % 5) * 0.12);
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a + 0.18) * len * 0.5, Math.sin(a + 0.18) * len * 0.3);
      ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len * 0.62);
    }
    ctx.stroke();
    ctx.globalAlpha *= 0.6;
    ctx.strokeStyle = PL_SPIRIT_EDGE;
    ctx.lineWidth = 0.9;
    ctx.stroke();
  } else if (visual === 'hammer-ram') {
    // Plow streak behind the end point + fiery burst at the maw
    if (t < 0.45) {
      const st = t / 0.45;
      const back = radius;
      ctx.translate(ev.x, ev.y + 6);
      ctx.rotate(angle);
      ctx.globalAlpha = (1 - st) * 0.35;
      ctx.fillStyle = '#a8a29e';
      roundRectPath(ctx, -back, -12, back, 24, 12);
      ctx.fill();
      const ease = 1 - (1 - st) * (1 - st);
      ctx.translate(16, -6);
      ctx.globalAlpha = (1 - st) * 0.8;
      ctx.fillStyle = PL_SPIRIT;
      ctx.beginPath();
      ctx.arc(0, 0, 8 + 16 * ease, -1.1, 1.1);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = PL_SPIRIT_CORE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 8 + 16 * ease, -1.1, 1.1);
      ctx.stroke();
    }
  } else if (visual === 'cindermaw-breath') {
    // Flame cone out of the maw: red edge, orange body, white-hot core
    if (t < 0.55) {
      const st = t / 0.55;
      const ease = 1 - (1 - st) * (1 - st);
      const half = COMBAT_TUNING.hammer.breathHalfAngleDeg * DEG_TO_RAD;
      const reach = radius * (0.3 + 0.7 * ease);
      const alpha = st < 0.6 ? 1 : (1 - st) / 0.4;
      ctx.translate(ev.x, ev.y);
      ctx.rotate(angle);
      ctx.globalAlpha = alpha * 0.4;
      ctx.fillStyle = PL_SPIRIT_DARK;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, reach, -half, half);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = alpha * 0.6;
      ctx.fillStyle = PL_SPIRIT;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, reach * 0.85, -half * 0.75, half * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = alpha * 0.85;
      ctx.fillStyle = PL_SPIRIT_CORE;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, reach * 0.55, -half * 0.35, half * 0.35);
      ctx.closePath();
      ctx.fill();
      // Flickering tongues along the rim
      ctx.strokeStyle = PL_SPIRIT_EDGE;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.globalAlpha = alpha * 0.8;
      ctx.beginPath();
      for (let k = -2; k <= 2; k++) {
        const a = k * half * 0.4 + Math.sin(time * 0.03 + k) * 0.08;
        ctx.moveTo(Math.cos(a) * reach * 0.8, Math.sin(a) * reach * 0.8);
        ctx.lineTo(Math.cos(a) * (reach + 6), Math.sin(a) * (reach + 6));
      }
      ctx.stroke();
    }
  } else if (visual === 'axe-charge' || visual === 'hammer-charge' || visual === 'hammer-charge-heated') {
    // Earthsplitter / Underworld Fissure: glowing fissure racing forward + jagged cracks + ember band
    const hammer = visual !== 'axe-charge';
    const band = visual === 'hammer-charge-heated'
      ? COMBAT_TUNING.hammer.chargeWidth * COMBAT_TUNING.hammer.heatedWidthMult
      : hammer
        ? COMBAT_TUNING.hammer.chargeWidth
        : 15;
    const durFrac = 0.7;
    if (t < durFrac) {
      const st = t / durFrac;
      const head = radius * Math.min(1, st * 2.2);
      const alpha = st < 0.55 ? 1 : (1 - st) / 0.45;
      const seed = hashId(ev.id) & 0xff;
      ctx.translate(ev.x, ev.y);
      ctx.rotate(angle);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = alpha * (visual === 'hammer-charge-heated' ? 0.42 : 0.28);
      ctx.fillStyle = hammer ? PL_SPIRIT_DARK : PL_SPIRIT;
      roundRectPath(ctx, 0, -band, head, band * 2, Math.min(12, band));
      ctx.fill();
      // Main zigzag fissure
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const segs = 12;
      for (let k = 1; k <= segs; k++) {
        const fx = (radius * k) / segs;
        if (fx > head) break;
        ctx.lineTo(fx, (((seed + k * 37) % 9) - 4) * 1.5);
      }
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = PL_SPIRIT_DARK;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = PL_SPIRIT_EDGE;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = PL_SPIRIT_CORE;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Branch cracks
      ctx.strokeStyle = PL_SPIRIT_EDGE;
      ctx.lineWidth = 1.6;
      for (let k = 1; k < segs; k += 2) {
        const fx = (radius * k) / segs;
        if (fx > head) break;
        const side = (seed + k) % 2 === 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(fx, 0);
        ctx.lineTo(fx + 8, side * 9);
        ctx.lineTo(fx + 12, side * 15);
        ctx.stroke();
      }
      // Shock bulge at the head
      if (st < 0.5) {
        ctx.globalAlpha = (1 - st * 2) * 0.85;
        ctx.strokeStyle = PL_SPIRIT_SOFT;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(head - 10, 0, 18, -1.1, 1.1);
        ctx.stroke();
      }
    }
  } else if (
    visual === 'blaster-shot' ||
    visual === 'blaster-charge' ||
    visual === 'frost-bolt' ||
    visual === 'staff-charge'
  ) {
    const isCharged = visual === 'blaster-charge' || visual === 'staff-charge';
    const durFrac = isCharged ? 0.34 : 0.22;
    if (t < durFrac) {
      const st = t / durFrac;
      const alpha = 1 - st;
      const mx = ev.x + Math.cos(angle) * 16;
      const my = ev.y + Math.sin(angle) * 16;
      const sr = (isCharged ? 18 : 11) * (1 - st * 0.55);

      ctx.translate(mx, my);
      ctx.rotate(angle);
      ctx.globalAlpha = alpha * 0.92;
      ctx.fillStyle = ev.color ?? '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, 0, sr * 0.75, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(sr * 1.4, 0);
      ctx.lineTo(0, -sr * 0.38);
      ctx.lineTo(-sr * 0.5, 0);
      ctx.lineTo(0, sr * 0.38);
      ctx.closePath();
      ctx.fill();
    }
  } else if (visual === 'bomb-plant') {
    if (t < 0.32) {
      const st = t / 0.32;
      ctx.globalAlpha = (1 - st) * 0.75;
      ctx.strokeStyle = ev.color ?? '#34d399';
      ctx.lineWidth = 2.4 * (1 - st * 0.5);
      ctx.beginPath();
      ctx.arc(ev.x, ev.y, 12 + st * 22, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (visual === 'solar-slash' || visual === 'ember-wisps') {
    if (t < 0.62) {
      const st = t / 0.62;
      const alpha = 1 - st;
      const sweep = visual === 'solar-slash' ? 1.15 : 0.92;
      const r = radius * (0.72 + 0.3 * st);
      const primary = visual === 'solar-slash' ? '#fbbf24' : '#fb923c';
      const core = visual === 'solar-slash' ? '#fef9c3' : '#ffedd5';
      const trailAccent = prestigeTrail ?? ev.color ?? null;

      ctx.translate(ev.x, ev.y);
      ctx.rotate(angle);
      ctx.lineCap = 'round';

      if (trailAccent) {
        ctx.globalAlpha = alpha * 0.38;
        ctx.strokeStyle = trailAccent;
        ctx.lineWidth = 20 * (1 - st * 0.5);
        ctx.beginPath();
        ctx.arc(0, 0, r + 3, -sweep * 1.05, sweep * 1.05);
        ctx.stroke();
      }

      ctx.globalAlpha = alpha * 0.45;
      ctx.strokeStyle = primary;
      ctx.lineWidth = 14 * (1 - st * 0.55);
      ctx.beginPath();
      ctx.arc(0, 0, r, -sweep, sweep);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.95;
      ctx.strokeStyle = core;
      ctx.lineWidth = 4.5 * (1 - st * 0.4);
      ctx.beginPath();
      ctx.arc(0, 0, r + 2, -sweep * 0.88, sweep * 0.88);
      ctx.stroke();

      if (trailAccent) {
        ctx.globalAlpha = alpha * 0.92;
        ctx.fillStyle = trailAccent;
        for (let i = 0; i < 3; i++) {
          const sa = -sweep * 0.72 + i * sweep * 0.72 + st * 0.25;
          ctx.beginPath();
          ctx.arc(Math.cos(sa) * (r + 5), Math.sin(sa) * (r + 5), 2.8 * (1 - st * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (visual === 'whirlwind') {
    if (t < 0.72) {
      const wt = t / 0.72;
      const alpha = 1 - wt;
      const r = radius * (0.65 + 0.38 * wt);
      const trailAccent = prestigeTrail ?? ev.color ?? null;
      ctx.translate(ev.x, ev.y);
      ctx.rotate(time * 0.016 + wt * Math.PI * 2.5);
      ctx.lineCap = 'round';

      ctx.globalAlpha = alpha * 0.24;
      ctx.fillStyle = trailAccent ?? '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 3; i++) {
        const start = (i * Math.PI * 2) / 3;
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = i % 2 === 0 ? '#fde047' : '#f59e0b';
        ctx.lineWidth = 5 * (1 - wt * 0.45);
        ctx.beginPath();
        ctx.arc(0, 0, r, start, start + 1.3);
        ctx.stroke();

        if (trailAccent) {
          ctx.globalAlpha = alpha * 0.82;
          ctx.strokeStyle = trailAccent;
          ctx.lineWidth = 2.6 * (1 - wt * 0.4);
          ctx.beginPath();
          ctx.arc(0, 0, r + 5, start + 0.2, start + 1.15);
          ctx.stroke();
        }
      }
    }
  } else if (
    visual === 'comet-beam' ||
    visual === 'star-bolt' ||
    visual === 'solar-wave' ||
    visual === 'enemy-line'
  ) {
    if (t < 0.65) {
      const bt = t / 0.65;
      const alpha = 1 - bt;
      const beamColor =
        visual === 'solar-wave'
          ? '#fbbf24'
          : visual === 'enemy-line'
            ? '#fb7185'
            : visual === 'comet-beam'
              ? '#38bdf8'
              : '#7dd3fc';
      const coreColor =
        visual === 'solar-wave'
          ? '#fef9c3'
          : visual === 'enemy-line'
            ? '#ffe4e6'
            : '#f0f9ff';
      const halfW = (visual === 'star-bolt' ? 9 : 14) * (1 - bt * 0.6);
      const trailAccent = !isEnemyCast ? (prestigeTrail ?? ev.color ?? null) : null;

      ctx.translate(ev.x, ev.y);
      ctx.rotate(angle);

      if (trailAccent) {
        ctx.globalAlpha = alpha * 0.34;
        ctx.fillStyle = trailAccent;
        roundRectPath(ctx, 0, -halfW * 2.0, radius, halfW * 4.0, halfW * 1.4);
        ctx.fill();
      }

      ctx.globalAlpha = alpha * 0.42;
      ctx.fillStyle = beamColor;
      roundRectPath(ctx, 0, -halfW * 1.45, radius, halfW * 2.9, halfW);
      ctx.fill();

      ctx.globalAlpha = alpha * 0.94;
      ctx.fillStyle = coreColor;
      roundRectPath(ctx, 0, -halfW * 0.55, radius, halfW * 1.1, halfW * 0.5);
      ctx.fill();

      if (trailAccent) {
        ctx.globalAlpha = alpha * 0.88;
        ctx.fillStyle = trailAccent;
        for (let i = 0; i < 3; i++) {
          const bx = radius * (0.24 + i * 0.28);
          const by = (i % 2 === 0 ? -1 : 1) * (halfW * 1.15);
          ctx.beginPath();
          ctx.arc(bx, by, 2.4 * (1 - bt * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (visual === 'enemy-cone') {
    if (t < 0.6) {
      const ct = t / 0.6;
      const alpha = 1 - ct;
      ctx.translate(ev.x, ev.y);
      ctx.rotate(angle);
      ctx.globalAlpha = alpha * 0.45;
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radius * (0.7 + 0.3 * ct), -0.85, 0.85);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Expanding colored ring (warmth-pulse, breeze-aura, revival-light, briar-snare, starfall, parry-ward, enemy-ring, enemy-circle)
    const alpha = 1 - t;
    const r = radius * (0.28 + 0.72 * easeOut);
    const ringColor =
      ev.color ??
      (visual === 'warmth-pulse'
        ? '#34d399'
        : visual === 'breeze-aura'
          ? '#6ee7b7'
          : visual === 'revival-light' || visual === 'parry-ward'
            ? '#fbbf24'
            : visual === 'briar-snare'
              ? '#4ade80'
              : visual === 'starfall'
                ? '#a855f7'
                : '#fb7185');

    ctx.globalAlpha = alpha * 0.18;
    ctx.fillStyle = ringColor;
    ctx.beginPath();
    ctx.arc(ev.x, ev.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = alpha * 0.92;
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 3.2 * (1 - t * 0.5);
    ctx.beginPath();
    ctx.arc(ev.x, ev.y, r, 0, Math.PI * 2);
    ctx.stroke();

    if (prestigeTrail) {
      ctx.globalAlpha = alpha * 0.65;
      ctx.strokeStyle = prestigeTrail;
      ctx.lineWidth = 1.8 * (1 - t * 0.4);
      ctx.beginPath();
      ctx.arc(ev.x, ev.y, r + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Inner sparkle ring accent for revival-light, starfall, or prestige weapon trail
    if (visual === 'revival-light' || visual === 'starfall' || prestigeTrail) {
      ctx.fillStyle = prestigeTrail ?? (visual === 'revival-light' ? '#fef08a' : '#e0f2fe');
      ctx.globalAlpha = alpha * 0.95;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + t * 1.4;
        ctx.beginPath();
        ctx.arc(ev.x + Math.cos(a) * r * 0.78, ev.y + Math.sin(a) * r * 0.78, 2.8 * (1 - t * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

const LUNGE_DASH = WEAPON_ABILITIES['lunge-strike']!.dashDistance ?? 110;
const ROLL_DASH = WEAPON_ABILITIES['roll-reload']!.dashDistance ?? 70;
const SCATTER_HALF_RAD = ((WEAPON_ABILITIES['scatter-shot']!.width ?? 30) * Math.PI) / 180;

/** Q/E weapon ability cast silhouettes (§6.6); particles come from combatJuice. */
function drawAbilityCastVfx(
  ctx: CanvasRenderingContext2D,
  ev: CombatVfxEvent,
  t: number,
  time: number,
  vfx: readonly CombatVfxEvent[],
  getPlayerPos?: (id: string) => { x: number; y: number } | null | undefined
): void {
  const color = ev.color ?? '#ffffff';
  const angle = ev.aimAngleRad ?? 0;
  const radius = ev.radius ?? 96;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // Local echoes of targeted casts sit on the caster with no target: wait for the server event
  if ((ev.visual === 'hunters-mark' || ev.visual === 'sticky-bomb') && !ev.targetId) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (ev.visual) {
    case 'lunge-strike': {
      // Dash streak from the start point, then a slash at the end
      if (t < 0.5) {
        const st = t / 0.5;
        const head = Math.min(1, st * 2.4);
        const tail = Math.max(0, st * 1.6 - 0.4);
        ctx.translate(ev.x, ev.y);
        ctx.rotate(angle);
        ctx.globalAlpha = (1 - st) * 0.5;
        ctx.fillStyle = color;
        roundRectPath(ctx, LUNGE_DASH * tail, -9, LUNGE_DASH * (head - tail) + 1, 18, 9);
        ctx.fill();
        ctx.globalAlpha = 1 - st;
        ctx.fillStyle = '#fef9c3';
        roundRectPath(ctx, LUNGE_DASH * tail, -3, LUNGE_DASH * (head - tail) + 1, 6, 3);
        ctx.fill();
        if (st > 0.25) {
          ctx.translate(LUNGE_DASH, 0);
          drawSweepingCrescent(ctx, 46, -1.2, 1.2, (st - 0.25) / 0.75, 20, '#f59e0b', '#fef08a', color);
        }
      }
      break;
    }
    case 'guard-breaker': {
      // Narrow piercing thrust + armor-crack spark at the tip
      if (t < 0.45) {
        const st = t / 0.45;
        const ext = Math.min(1, st * 3);
        const alpha = 1 - st * st;
        ctx.translate(ev.x, ev.y);
        ctx.rotate(angle);
        ctx.globalAlpha = alpha * 0.55;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(10, -7);
        ctx.lineTo(radius * ext, 0);
        ctx.lineTo(10, 7);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(14, 0);
        ctx.lineTo(radius * ext, 0);
        ctx.stroke();
        if (ext >= 1) {
          // Jagged crack star at the tip
          const cr = 10 + st * 14;
          ctx.translate(radius, 0);
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 2;
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * Math.PI * 2 + 0.3;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a + 0.25) * cr * 0.5, Math.sin(a + 0.25) * cr * 0.5);
            ctx.lineTo(Math.cos(a) * cr, Math.sin(a) * cr);
            ctx.stroke();
          }
        }
      }
      break;
    }
    case 'riposte-spin': {
      // 360° golden spin ring; riposte bonus = bigger, brighter, double ring
      if (t < 0.6) {
        const st = t / 0.6;
        const bonus = isRiposteCast(ev, vfx);
        const ease = 1 - (1 - st) * (1 - st);
        const r = radius * (bonus ? 1.15 : 1) * (0.6 + 0.4 * ease);
        ctx.translate(ev.x, ev.y);
        ctx.globalAlpha = (1 - st) * (bonus ? 0.3 : 0.18);
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.rotate(angle + st * Math.PI * 4);
        drawSweepingCrescent(ctx, r, 0, Math.PI * 2, st, bonus ? 30 : 22, '#f59e0b', '#fef08a', bonus ? '#ffffff' : color);
        if (bonus) {
          ctx.globalAlpha = (1 - st) * 0.9;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, r + 8, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      break;
    }
    case 'roll-reload': {
      // Roll trail behind the caster + 3 ammo pips filling above the head
      // (follows the caster: the local echo starts at the roll start, the server event at its end)
      const at = ev.casterId && getPlayerPos ? getPlayerPos(ev.casterId) : null;
      const px = at ? at.x : ev.x;
      const py = at ? at.y : ev.y;
      if (t < 0.55) {
        const st = t / 0.55;
        for (let k = 1; k <= 3; k++) {
          const d = (ROLL_DASH * k) / 3;
          ctx.globalAlpha = (1 - st) * (0.5 - k * 0.12);
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(px - cos * d, py - sin * d, 12 - k * 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      for (let k = 0; k < 3; k++) {
        const pt = (t - k * 0.1) / 0.6;
        if (pt <= 0 || pt >= 1) continue;
        const pop = pt < 0.2 ? pt / 0.2 : 1;
        ctx.globalAlpha = pt < 0.75 ? 1 : (1 - pt) / 0.25;
        ctx.fillStyle = pt < 0.2 ? '#ffffff' : color;
        roundRectPath(ctx, px - 14 + k * 10, py - 40 - 3 * pop, 7, 10 * pop + 0.5, 2);
        ctx.fill();
      }
      break;
    }
    case 'scatter-shot': {
      // 5 bolts fanning out across the cone
      if (t < 0.4) {
        const st = t / 0.4;
        const dist = radius * (0.15 + 0.85 * (1 - (1 - st) * (1 - st)));
        ctx.translate(ev.x, ev.y);
        for (let b = 0; b < 5; b++) {
          const a = angle + ((b - 2) / 2) * SCATTER_HALF_RAD;
          ctx.save();
          ctx.rotate(a);
          ctx.globalAlpha = (1 - st) * 0.5;
          ctx.fillStyle = color;
          roundRectPath(ctx, dist - 26, -3.5, 26, 7, 3.5);
          ctx.fill();
          ctx.globalAlpha = 1 - st * st;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(dist, 0, 3.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
      break;
    }
    case 'hunters-mark': {
      // Large reticle snaps onto the target, then flashes
      const st = Math.min(1, t / 0.3);
      const snap = 1 - (1 - st) * (1 - st) * (1 - st);
      const r = radius + 8 + (1 - snap) * 46;
      drawMarkReticle(ctx, ev.x, ev.y, r, (1 - snap) * 1.6, t < 0.3 ? 0.4 + 0.6 * st : 1 - (t - 0.3) / 0.7);
      if (t >= 0.3 && t < 0.5) {
        ctx.globalAlpha = 1 - (t - 0.3) / 0.2;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(ev.x, ev.y, radius + 8 + (t - 0.3) * 60, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'healing-mist': {
      // Soft puff expanding to the zone edge
      if (t < 0.5) {
        const st = t / 0.5;
        const ease = 1 - (1 - st) * (1 - st);
        ctx.fillStyle = '#6ee7b7';
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + 0.4;
          ctx.globalAlpha = (1 - st) * 0.35;
          ctx.beginPath();
          ctx.arc(ev.x + Math.cos(a) * radius * 0.5 * ease, ev.y + Math.sin(a) * radius * 0.35 * ease, 14 + 12 * ease, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = (1 - st) * 0.9;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(ev.x, ev.y, radius * ease, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'sticky-bomb': {
      // Bomb arcs from the caster onto the target, then a splat ring
      const from = ev.casterId && getPlayerPos ? getPlayerPos(ev.casterId) : null;
      const flight = 0.3;
      if (from && t < flight) {
        const ft = t / flight;
        const bx = from.x + (ev.x - from.x) * ft;
        const by = from.y + (ev.y - from.y) * ft - Math.sin(ft * Math.PI) * 40 - 10;
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(bx, by, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(bx + 4, by - 8, 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (t < flight + 0.3) {
        const st = (t - (from ? flight : 0)) / 0.3;
        if (st >= 0 && st < 1) {
          ctx.globalAlpha = 1 - st;
          ctx.strokeStyle = '#f97316';
          ctx.lineWidth = 3 * (1 - st * 0.5);
          ctx.beginPath();
          ctx.arc(ev.x, ev.y, 10 + st * 22, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      break;
    }
    case 'frost-nova': {
      // Icy ring burst + 8 ice spikes radiating out
      if (t < 0.55) {
        const st = t / 0.55;
        const ease = 1 - (1 - st) * (1 - st);
        const r = radius * (0.3 + 0.7 * ease);
        ctx.translate(ev.x, ev.y);
        ctx.globalAlpha = (1 - st) * 0.25;
        ctx.fillStyle = '#a5f3fc';
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1 - st;
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = '#cffafe';
        ctx.strokeStyle = '#0891b2';
        ctx.lineWidth = 1;
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + 0.2;
          const c = Math.cos(a);
          const sn = Math.sin(a);
          ctx.beginPath();
          ctx.moveTo(c * r * 0.55 - sn * 4, sn * r * 0.55 + c * 4);
          ctx.lineTo(c * r, sn * r);
          ctx.lineTo(c * r * 0.55 + sn * 4, sn * r * 0.55 - c * 4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
      break;
    }
    case 'glacial-path': {
      // Frost spreading out to the zone edge
      if (t < 0.4) {
        const st = t / 0.4;
        ctx.translate(ev.x, ev.y);
        ctx.scale(1, 0.62);
        ctx.globalAlpha = 1 - st;
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, radius * (0.2 + 0.8 * st), 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'shatter': {
      // Crystalline burst: white flash ring + spinning shard triangles
      if (t < 0.5) {
        const st = t / 0.5;
        const ease = 1 - (1 - st) * (1 - st);
        const r = radius * (0.2 + 0.8 * ease);
        ctx.translate(ev.x, ev.y);
        ctx.globalAlpha = (1 - st) * 0.9;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.5 * (1 - st * 0.5);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#a5f3fc';
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2 + st * 1.5;
          const d = r * (0.6 + 0.3 * (k % 2));
          const sx = Math.cos(a) * d;
          const sy = Math.sin(a) * d;
          ctx.beginPath();
          ctx.moveTo(sx + Math.cos(a) * 7, sy + Math.sin(a) * 7);
          ctx.lineTo(sx - Math.sin(a) * 3, sy + Math.cos(a) * 3);
          ctx.lineTo(sx + Math.sin(a) * 3, sy - Math.cos(a) * 3);
          ctx.closePath();
          ctx.fill();
        }
      }
      break;
    }
    case 'leap-slam': {
      // Landing impact: dust ring + ground cracks
      if (t < 0.55) {
        const st = t / 0.55;
        const ease = 1 - (1 - st) * (1 - st);
        ctx.translate(ev.x, ev.y);
        ctx.globalAlpha = (1 - st) * 0.3;
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.ellipse(0, 0, radius * ease, radius * 0.6 * ease, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1 - st;
        ctx.strokeStyle = '#fdba74';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.strokeStyle = '#7c2d12';
        ctx.lineWidth = 2;
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + 0.4;
          const len = radius * 0.55 * Math.min(1, st * 3);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a + 0.15) * len * 0.5, Math.sin(a + 0.15) * len * 0.3);
          ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len * 0.6);
          ctx.stroke();
        }
      }
      break;
    }
    case 'battering-charge': {
      // Charge streak behind the end point + push chevrons ahead
      if (t < 0.5) {
        const st = t / 0.5;
        ctx.translate(ev.x, ev.y);
        ctx.rotate(angle);
        ctx.globalAlpha = (1 - st) * 0.4;
        ctx.fillStyle = '#a8a29e';
        roundRectPath(ctx, -radius, -14, radius, 28, 14);
        ctx.fill();
        ctx.globalAlpha = 1 - st;
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 3;
        for (let k = 0; k < 3; k++) {
          const d = 14 + k * 10 + st * 18;
          ctx.beginPath();
          ctx.moveTo(d - 7, -10);
          ctx.lineTo(d, 0);
          ctx.lineTo(d - 7, 10);
          ctx.stroke();
        }
      }
      break;
    }
    case 'stoke-the-furnace': {
      // Flame column on the caster, then a hot ring
      if (t < 0.6) {
        const at = ev.casterId && getPlayerPos ? getPlayerPos(ev.casterId) : null;
        const st = t / 0.6;
        ctx.translate(at ? at.x : ev.x, at ? at.y : ev.y);
        ctx.globalAlpha = (1 - st) * 0.55;
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.ellipse(0, -18 - st * 14, 10 * (1 - st * 0.5), 26 + st * 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1 - st;
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 3 * (1 - st * 0.6);
        ctx.beginPath();
        ctx.ellipse(0, 6, 12 + st * 26, (12 + st * 26) * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'crater-of-doom': {
      // Impact: red flash disc + thick radial cracks (the pit itself is the zone)
      if (t < 0.55) {
        const st = t / 0.55;
        const ease = 1 - (1 - st) * (1 - st);
        ctx.translate(ev.x, ev.y);
        ctx.globalAlpha = (1 - st) * 0.45;
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.ellipse(0, 0, radius * ease, radius * 0.62 * ease, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1 - st;
        ctx.strokeStyle = '#fdba74';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = '#431407';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + 0.3;
          const len = radius * 0.8 * Math.min(1, st * 3);
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a + 0.15) * len * 0.5, Math.sin(a + 0.15) * len * 0.31);
          ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len * 0.62);
        }
        ctx.stroke();
      }
      break;
    }
    case 'war-cry': {
      // Two expanding ember shout rings
      if (t < 0.6) {
        const at = ev.casterId && getPlayerPos ? getPlayerPos(ev.casterId) : null;
        ctx.translate(at ? at.x : ev.x, at ? at.y : ev.y);
        for (let k = 0; k < 2; k++) {
          const st = (t - k * 0.12) / 0.48;
          if (st <= 0 || st >= 1) continue;
          ctx.globalAlpha = (1 - st) * 0.9;
          ctx.strokeStyle = k === 0 ? '#f97316' : '#fde68a';
          ctx.lineWidth = 4 * (1 - st * 0.6);
          ctx.beginPath();
          ctx.arc(0, -6, radius * (0.15 + 0.85 * (1 - (1 - st) * (1 - st))), 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      break;
    }
    case 'bloodthirst': {
      // Crimson motes spiral into the caster
      if (t < 0.6) {
        const st = t / 0.6;
        const at = ev.casterId && getPlayerPos ? getPlayerPos(ev.casterId) : null;
        ctx.translate(at ? at.x : ev.x, (at ? at.y : ev.y) - 6);
        ctx.fillStyle = '#e11d48';
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + st * 3;
          const d = 34 * (1 - st);
          ctx.globalAlpha = 0.4 + 0.6 * st;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * d, Math.sin(a) * d, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = (1 - st) * 0.8;
        ctx.strokeStyle = '#fb7185';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 14 + st * 8, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'pole-vault': {
      // Vault arc trailing back from the landing + landing dust ring
      if (t < 0.5) {
        const st = t / 0.5;
        const alpha = 1 - st;
        ctx.translate(ev.x, ev.y);
        ctx.globalAlpha = alpha * 0.7;
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let k = 0; k <= 10; k++) {
          const f = k / 10;
          const d = 110 * (1 - f);
          const h = Math.sin(f * Math.PI) * 40;
          const px = -cos * d;
          const py = -sin * d - h;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        const ease = 1 - (1 - st) * (1 - st);
        ctx.globalAlpha = alpha * 0.8;
        ctx.strokeStyle = '#d6d3d1';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(0, 8, 10 + 24 * ease, (10 + 24 * ease) * 0.4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'raven-call': {
      // Summon flash: ring + a raven bursting up from the center
      if (t < 0.45) {
        const st = t / 0.45;
        ctx.translate(ev.x, ev.y);
        ctx.globalAlpha = (1 - st) * 0.8;
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 3 * (1 - st * 0.6);
        ctx.beginPath();
        ctx.ellipse(0, 0, radius * (0.3 + 0.7 * st), radius * 0.75 * (0.3 + 0.7 * st), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        drawRaven(ctx, 0, -10 - st * 40, 10, 1, Math.sin(st * 20));
      }
      break;
    }
    case 'fortunes-roll': {
      // Die pops above the caster; the local echo (no value yet) tumbles until the server face arrives
      if (t < 0.85) {
        const at = ev.casterId && getPlayerPos ? getPlayerPos(ev.casterId) : null;
        const pop = t < 0.12 ? t / 0.12 : 1;
        const scale = pop < 1 ? 0.5 + pop * 0.8 : 1.3 - Math.min(0.3, (t - 0.12) * 2);
        const face = ev.value ? ev.value : 1 + (Math.floor(time / 70) % 6);
        ctx.translate(at ? at.x : ev.x, (at ? at.y : ev.y) - 46);
        ctx.globalAlpha = t > 0.7 ? (0.85 - t) / 0.15 : 1;
        if (!ev.value) ctx.rotate(Math.sin(time * 0.03) * 0.4);
        drawDie(ctx, 0, 0, 8 * scale, face);
      }
      break;
    }
    case 'gravity-well': {
      // Implosion: shrinking ring + spiral arms swirling inward
      if (t < 0.55) {
        const st = t / 0.55;
        const r = radius * (1.3 - 1.1 * st * st);
        ctx.translate(ev.x, ev.y);
        ctx.globalAlpha = (1 - st) * 0.22;
        ctx.fillStyle = '#7c3aed';
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.4 + 0.6 * st;
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.rotate(-st * Math.PI * 2.5 + time * 0.002);
        ctx.strokeStyle = '#e9d5ff';
        ctx.lineWidth = 2;
        for (let arm = 0; arm < 4; arm++) {
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.7, (arm * Math.PI) / 2, (arm * Math.PI) / 2 + 1.1);
          ctx.stroke();
        }
      }
      break;
    }
  }

  ctx.restore();
}

function drawFloatingCombatText(
  ctx: CanvasRenderingContext2D,
  ev: CombatVfxEvent,
  t: number
): void {
  let text = ev.label;
  let color = ev.color;
  const isBigHit = ev.kind === 'damage' && (Boolean(ev.isCrit) || (ev.value ?? 0) >= 35);

  if (!text) {
    if (ev.kind === 'damage') {
      text = ev.value !== undefined ? `-${Math.round(ev.value)}` : '';
    } else if (ev.kind === 'heal') {
      text = ev.value !== undefined ? `+${Math.round(ev.value)}` : '';
    } else if (ev.kind === 'pickup') {
      if (ev.value !== undefined) {
        text = ev.visual === 'heart' ? `+${Math.round(ev.value)} HP` : `+${Math.round(ev.value)}`;
      }
    } else if (ev.kind === 'shield') {
      text = ev.value !== undefined ? `+${Math.round(ev.value)}` : '';
    } else if (ev.kind === 'parry') {
      text = 'PERFECT GUARD!';
    } else if (ev.kind === 'shield_break') {
      text = 'SHIELD BREAK!';
    } else if (ev.kind === 'shield_bump') {
      text = 'BUMP!';
    } else if (ev.kind === 'shield_block') {
      text = 'BLOCK';
    } else if (ev.kind === 'dodge') {
      text = 'DODGE';
    } else if (ev.kind === 'revive') {
      text = 'REVIVED!';
    }
  }
  if (!text) return;

  if (!color) {
    if (isBigHit) color = '#fde047';
    else if (ev.kind === 'damage') color = '#fb7185';
    else if (ev.kind === 'heal' || (ev.kind === 'pickup' && ev.visual === 'heart')) color = '#34d399';
    else if (ev.kind === 'shield' || ev.kind === 'shield_block' || ev.kind === 'shield_bump' || ev.kind === 'dodge') {
      color = '#38bdf8';
    } else if (ev.kind === 'shield_break') color = '#fb7185';
    else if (ev.kind === 'parry') color = '#fde047';
    else color = '#fbbf24';
  }

  // Deterministic horizontal scatter from ev.id + parabolic pop-up arc
  const h = hashId(ev.id);
  const scatterDir = ((h % 29) - 14) * 1.25;
  const easeOut = 1 - (1 - t) * (1 - t);
  const popX = ev.x + scatterDir * (0.4 + 0.6 * easeOut);
  const popY = ev.y - 22 - (t * 50 - t * t * 18);

  const alpha = t < 0.65 ? 1 : (1 - t) / 0.35;
  const isMajorCallout =
    ev.kind === 'parry' ||
    ev.kind === 'shield_break' ||
    ev.kind === 'revive' ||
    ev.kind === 'stagger' ||
    ev.kind === 'freeze';
  const isCallout =
    isMajorCallout ||
    ev.kind === 'dodge' ||
    ev.kind === 'shield_bump' ||
    ev.kind === 'shield_block';

  const scale = isBigHit || isMajorCallout
    ? t < 0.14
      ? 0.55 + (t / 0.14) * 0.72
      : 1.18 - t * 0.18
    : t < 0.14
      ? 0.7 + (t / 0.14) * 0.42
      : 1.05 - t * 0.12;

  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.translate(popX, popY);
  ctx.scale(scale, scale);

  ctx.font = isBigHit
    ? '800 16px "Plus Jakarta Sans", system-ui, sans-serif'
    : isMajorCallout
      ? '800 14.5px "Plus Jakarta Sans", system-ui, sans-serif'
      : isCallout
        ? '800 13.5px "Plus Jakarta Sans", system-ui, sans-serif'
        : '800 13px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = isBigHit ? 'rgba(69, 26, 3, 0.92)' : 'rgba(15, 23, 42, 0.88)';
  ctx.lineWidth = isBigHit ? 3.8 : 3.2;
  ctx.lineJoin = 'round';
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
