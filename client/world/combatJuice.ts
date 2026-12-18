import { serverNow } from '../serverClock';
import {
  BOMB_CONFIG,
  GLAIVE_COMBO_STEPS,
  HAMMER_COMBO_STEPS,
  WEAPON_ABILITIES,
  type CombatEnemyState,
  type CombatVfxEvent,
} from '@shared/combat';
import { soundEngine } from '../audio/chimes';
import { COMBAT_TUNING } from '@shared/combatTuning';

const RIPOSTE_WINDOW_MS = WEAPON_ABILITIES['riposte-spin']!.riposteWindowMs ?? 600;

/** Riposte Spin cast right after the caster's Perfect Guard (the server doubles its damage then). */
export function isRiposteCast(ev: CombatVfxEvent, events: readonly CombatVfxEvent[]): boolean {
  if (ev.visual !== 'riposte-spin' || !ev.casterId) return false;
  for (let i = 0; i < events.length; i++) {
    const p = events[i]!;
    if (p.kind !== 'parry' || p.targetId !== ev.casterId || p.label !== 'PERFECT GUARD!') continue;
    const dt = ev.timestamp - p.timestamp;
    if (dt >= 0 && dt <= RIPOSTE_WINDOW_MS) return true;
  }
  return false;
}

const MAX_PARTICLES = 192;
const SEEN_RING_SIZE = 256;
const MAX_SHAKE_PX = 9;
const HIT_FLASH_MS = 85;
const HIT_RECOIL_MS = 160;
const ENEMY_SNAP_DIST_SQ = 180 * 180;

// Particle kinds (stored in Uint8Array)
const PK_SPARK = 0;
const PK_DUST = 1;
const PK_SHARD = 2;
const PK_RING = 3;
const PK_SMOKE = 4;
const PK_STAR = 5;
const PK_FEATHER = 6;

const SHARD_COLORS = ['#38bdf8', '#7dd3fc', '#fb7185', '#fda4af'] as const;
const FIRE_COLORS = ['#fb923c', '#fbbf24', '#fde047', '#fff7ed'] as const;
const EMERALD_COLORS = ['#34d399', '#6ee7b7', '#fde047', '#ecfdf5'] as const;
const HEART_COLORS = ['#fb7185', '#fda4af', '#fff1f2', '#f43f5e'] as const;
const CRYSTAL_COLORS = ['#fde047', '#fbbf24', '#fef9c3', '#ffffff'] as const;
const ICE_COLORS = ['#67e8f9', '#a5f3fc', '#e0f2fe', '#ffffff'] as const;
const EMBER_COLORS = ['#f97316', '#fb923c', '#fdba74', '#fef3c7'] as const;
const FEATHER_COLORS = ['#0f172a', '#1e293b', '#334155', '#475569'] as const;
const HAFT_DUST = '#a8a29e';

export interface CombatJuiceStepResult {
  shakeX: number;
  shakeY: number;
  hitstopped: boolean;
}

export interface EnemyVisualState {
  flashAlpha: number;
  recoilX: number;
  recoilY: number;
  scaleX: number;
  scaleY: number;
}

export interface EnemyRenderPos {
  x: number;
  y: number;
}

interface EnemyHitRecord {
  hitAt: number;
  dirX: number;
  dirY: number;
}

interface EnemyInterpRecord {
  x: number;
  y: number;
  alive: boolean;
  lastServerHitAt: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export class CombatJuiceController {
  // 192-slot pre-allocated Struct-of-Arrays particle ring buffer (zero per-frame allocations)
  private readonly px = new Float32Array(MAX_PARTICLES);
  private readonly py = new Float32Array(MAX_PARTICLES);
  private readonly pvx = new Float32Array(MAX_PARTICLES);
  private readonly pvy = new Float32Array(MAX_PARTICLES);
  private readonly page = new Float32Array(MAX_PARTICLES);
  private readonly plife = new Float32Array(MAX_PARTICLES);
  private readonly psize = new Float32Array(MAX_PARTICLES);
  private readonly pkind = new Uint8Array(MAX_PARTICLES);
  private readonly pcolor: string[] = new Array<string>(MAX_PARTICLES).fill('#ffffff');

  private particleCursor = 0;
  private activeCount = 0;

  // Camera shake & local hitstop
  private shakeTrauma = 0;
  private shakePhase = 0;
  private hitstopRemainMs = 0;
  private lastWallNow = 0;

  // Deterministic lightweight PRNG state (allocation-free, fast)
  private rngState = 0x9e3779b9;

  // Bounded VFX event ID deduplication ring
  private readonly seenIds = new Set<string>();
  private readonly seenRing: string[] = new Array<string>(SEEN_RING_SIZE).fill('');
  private seenCursor = 0;

  // Enemy hit flash / squash-recoil & 60fps position interpolation caches
  private readonly enemyHits = new Map<string, EnemyHitRecord>();
  private readonly enemyInterp = new Map<string, EnemyInterpRecord>();

  // Pre-allocated reusable return objects (hot-path allocation-free)
  private readonly stepOut: CombatJuiceStepResult = { shakeX: 0, shakeY: 0, hitstopped: false };
  private readonly visualOut: EnemyVisualState = {
    flashAlpha: 0,
    recoilX: 0,
    recoilY: 0,
    scaleX: 1,
    scaleY: 1,
  };
  private readonly posOut: EnemyRenderPos = { x: 0, y: 0 };

  private nextRand(): number {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x;
    return ((x >>> 0) & 0xffff) / 65536;
  }

  private randRange(min: number, max: number): number {
    return min + (max - min) * this.nextRand();
  }

  private spawnParticle(
    kind: number,
    x: number,
    y: number,
    vx: number,
    vy: number,
    lifeMs: number,
    size: number,
    color: string
  ): void {
    const idx = this.particleCursor;
    this.particleCursor = (idx + 1) % MAX_PARTICLES;
    if (this.plife[idx]! <= 0) {
      this.activeCount++;
    }
    this.px[idx] = x;
    this.py[idx] = y;
    this.pvx[idx] = vx;
    this.pvy[idx] = vy;
    this.page[idx] = 0;
    this.plife[idx] = lifeMs;
    this.psize[idx] = size;
    this.pkind[idx] = kind;
    this.pcolor[idx] = color;
  }

  addShake(magnitude: number): void {
    if (magnitude <= 0) return;
    this.shakeTrauma = Math.min(MAX_SHAKE_PX, this.shakeTrauma + magnitude);
  }

  triggerHitstop(durationMs: number): void {
    const clamped = Math.max(25, Math.min(50, durationMs));
    if (clamped > this.hitstopRemainMs) {
      this.hitstopRemainMs = clamped;
    }
  }

  recordEnemyHit(
    enemyId: string | undefined,
    _x: number,
    _y: number,
    dx: number | undefined,
    dy: number | undefined,
    wallNow: number
  ): void {
    if (!enemyId) return;
    let nx = dx ?? 0;
    let ny = dy ?? 0;
    const len = Math.hypot(nx, ny);
    if (len > 0.001) {
      nx /= len;
      ny /= len;
    } else {
      const a = this.randRange(0, Math.PI * 2);
      nx = Math.cos(a);
      ny = Math.sin(a);
    }

    const existing = this.enemyHits.get(enemyId);
    if (existing) {
      existing.hitAt = wallNow;
      existing.dirX = nx;
      existing.dirY = ny;
    } else {
      this.enemyHits.set(enemyId, { hitAt: wallNow, dirX: nx, dirY: ny });
    }
  }

  step(dtMs: number, wallNow: number): CombatJuiceStepResult {
    this.lastWallNow = wallNow;
    const dt = Math.max(0, Math.min(dtMs, 50));
    const hitstopped = this.hitstopRemainMs > 0;
    if (this.hitstopRemainMs > 0) {
      this.hitstopRemainMs = Math.max(0, this.hitstopRemainMs - dt);
    }

    // Smooth exponential camera shake decay
    if (this.shakeTrauma > 0) {
      this.shakePhase += dt * 0.09;
      const mag = this.shakeTrauma;
      this.stepOut.shakeX = Math.sin(this.shakePhase * 1.73 + wallNow * 0.08) * mag;
      this.stepOut.shakeY = Math.cos(this.shakePhase * 2.29 + wallNow * 0.11) * mag * 0.85;
      this.shakeTrauma *= Math.exp(-dt * 0.0115);
      if (this.shakeTrauma < 0.06) {
        this.shakeTrauma = 0;
      }
    } else {
      this.stepOut.shakeX = 0;
      this.stepOut.shakeY = 0;
    }

    // Step pre-allocated 192-slot particle ring buffer
    if (this.activeCount > 0) {
      const pDt = hitstopped ? dt * 0.25 : dt;
      const dtSec = pDt * 0.001;
      const sparkDrag = Math.exp(-dtSec * 6.5);
      const dustDrag = Math.exp(-dtSec * 5.2);
      const shardDrag = Math.exp(-dtSec * 2.8);
      const smokeDrag = Math.exp(-dtSec * 4.0);
      const starDrag = Math.exp(-dtSec * 3.8);

      let alive = 0;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const life = this.plife[i]!;
        if (life <= 0) continue;

        const nextAge = this.page[i]! + pDt;
        if (nextAge >= life) {
          this.plife[i] = 0;
          continue;
        }

        this.page[i] = nextAge;
        alive++;

        const kind = this.pkind[i]!;
        if (kind === PK_RING) continue;

        let vx = this.pvx[i]!;
        let vy = this.pvy[i]!;

        if (kind === PK_SPARK) {
          vx *= sparkDrag;
          vy *= sparkDrag;
        } else if (kind === PK_DUST) {
          vx *= dustDrag;
          vy = vy * dustDrag - 16 * dtSec;
        } else if (kind === PK_SHARD) {
          vx *= shardDrag;
          vy = vy * shardDrag + 210 * dtSec;
        } else if (kind === PK_SMOKE) {
          vx *= smokeDrag;
          vy = vy * smokeDrag - 38 * dtSec;
        } else if (kind === PK_FEATHER) {
          // Heavy drag, then a slow drift down
          vx *= dustDrag;
          vy = vy * dustDrag + 22 * dtSec;
        } else {
          // PK_STAR
          vx *= starDrag;
          vy = vy * starDrag - 24 * dtSec;
        }

        this.pvx[i] = vx;
        this.pvy[i] = vy;
        this.px[i] = this.px[i]! + vx * dtSec;
        this.py[i] = this.py[i]! + vy * dtSec;
      }
      this.activeCount = alive;
    }

    this.stepOut.hitstopped = hitstopped;
    return this.stepOut;
  }

  private markSeen(id: string): boolean {
    if (this.seenIds.has(id)) return false;
    const evicted = this.seenRing[this.seenCursor]!;
    if (evicted) {
      this.seenIds.delete(evicted);
    }
    this.seenRing[this.seenCursor] = id;
    this.seenCursor = (this.seenCursor + 1) % SEEN_RING_SIZE;
    this.seenIds.add(id);
    return true;
  }

  ingestVfx(events: readonly CombatVfxEvent[], selfId: string | null, wallNow: number): void {
    this.lastWallNow = wallNow;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      if (!this.markSeen(ev.id)) continue;
      if (wallNow - ev.timestamp > 2500) continue;

      switch (ev.kind) {
        case 'damage': {
          this.recordEnemyHit(ev.targetId, ev.x, ev.y, ev.dx, ev.dy, wallNow);
          if (ev.zone) {
            this.spawnGlaiveHit(ev, selfId !== null && ev.casterId === selfId);
            break;
          }
          const isHeavy = Boolean(ev.isCrit) || (ev.value ?? 0) >= 35;
          const baseAngle =
            ev.dx !== undefined && ev.dy !== undefined && (ev.dx !== 0 || ev.dy !== 0)
              ? Math.atan2(ev.dy, ev.dx)
              : this.randRange(0, Math.PI * 2);

          // Directional hit sparks along (dx, dy)
          const sparkCount = isHeavy ? 9 : 5;
          for (let s = 0; s < sparkCount; s++) {
            const a = baseAngle + this.randRange(-0.72, 0.72);
            const spd = this.randRange(isHeavy ? 150 : 110, isHeavy ? 310 : 230);
            const col =
              s === 0
                ? '#ffffff'
                : isHeavy
                  ? s % 2 === 0
                    ? '#fde047'
                    : '#fbbf24'
                  : (ev.color ?? '#fef08a');
            this.spawnParticle(
              PK_SPARK,
              ev.x + Math.cos(a) * 4,
              ev.y + Math.sin(a) * 4,
              Math.cos(a) * spd,
              Math.sin(a) * spd,
              this.randRange(180, 310),
              isHeavy ? this.randRange(3.2, 4.6) : this.randRange(2.4, 3.6),
              col
            );
          }

          // Knockback dust puffs
          const dustCount = isHeavy ? 4 : 2;
          for (let d = 0; d < dustCount; d++) {
            const a = baseAngle + this.randRange(-0.9, 0.9);
            const spd = this.randRange(35, 95);
            this.spawnParticle(
              PK_DUST,
              ev.x + this.randRange(-5, 5),
              ev.y + 8 + this.randRange(-3, 4),
              Math.cos(a) * spd,
              Math.sin(a) * spd,
              this.randRange(240, 380),
              this.randRange(4.5, 7.5),
              '#e2e8f0'
            );
          }

          if (isHeavy) {
            this.spawnParticle(PK_RING, ev.x, ev.y, 0, 0, 240, 32, '#fde047');
            this.spawnParticle(PK_STAR, ev.x, ev.y - 2, 0, -18, 260, 7.5, '#fef9c3');
          }

          this.addShake(isHeavy ? 5.0 : 2.2);
          if (ev.isCrit && selfId !== null && ev.casterId === selfId) {
            this.triggerHitstop(34);
          }
          break;
        }

        case 'cast': {
          const visual = ev.visual ?? '';
          const aim = ev.aimAngleRad ?? 0;

          if (
            visual === 'blaster-shot' ||
            visual === 'star-bolt' ||
            visual === 'blaster-charge' ||
            visual === 'frost-bolt' ||
            visual === 'staff-charge'
          ) {
            const charged = visual === 'blaster-charge' || visual === 'staff-charge';
            const mx = ev.x + Math.cos(aim) * 16;
            const my = ev.y + Math.sin(aim) * 16;
            const starCount = charged ? 4 : 2;
            for (let s = 0; s < starCount; s++) {
              const a = aim + this.randRange(-0.55, 0.55);
              const spd = this.randRange(50, charged ? 150 : 105);
              this.spawnParticle(
                PK_STAR,
                mx,
                my,
                Math.cos(a) * spd,
                Math.sin(a) * spd,
                this.randRange(160, 260),
                charged ? this.randRange(5.5, 7.5) : this.randRange(3.6, 5.2),
                s === 0 ? '#ffffff' : (ev.color ?? '#7dd3fc')
              );
            }
            const sparkCount = charged ? 8 : 4;
            for (let s = 0; s < sparkCount; s++) {
              const a = aim + this.randRange(-0.45, 0.45);
              const spd = this.randRange(140, charged ? 290 : 220);
              this.spawnParticle(
                PK_SPARK,
                mx,
                my,
                Math.cos(a) * spd,
                Math.sin(a) * spd,
                this.randRange(150, 240),
                charged ? 3.8 : 2.6,
                ev.color ?? '#38bdf8'
              );
            }
            this.addShake(charged ? 3.8 : 1.3);
          } else if (visual === 'sword-c3' || visual === 'sword-charge') {
            const isCharge = visual === 'sword-charge';
            const r = ev.radius ?? (isCharge ? 114 : 108);
            const sparkCount = isCharge ? 14 : 10;
            const span = isCharge ? Math.PI * 2 : 4.2;
            for (let s = 0; s < sparkCount; s++) {
              const a = aim + ((s / sparkCount) - 0.5) * span + this.randRange(-0.15, 0.15);
              const spd = this.randRange(110, isCharge ? 260 : 210);
              this.spawnParticle(
                PK_SPARK,
                ev.x + Math.cos(a) * (r * 0.45),
                ev.y + Math.sin(a) * (r * 0.45),
                Math.cos(a) * spd,
                Math.sin(a) * spd,
                this.randRange(210, 350),
                isCharge ? 4.2 : 3.4,
                s % 3 === 0 ? '#ffffff' : (ev.color ?? '#fde047')
              );
            }
            const dustCount = isCharge ? 6 : 4;
            for (let d = 0; d < dustCount; d++) {
              const a = aim + this.randRange(-1.8, 1.8);
              const spd = this.randRange(45, 110);
              this.spawnParticle(
                PK_DUST,
                ev.x + Math.cos(a) * 18,
                ev.y + 8 + Math.sin(a) * 10,
                Math.cos(a) * spd,
                Math.sin(a) * spd,
                this.randRange(260, 420),
                this.randRange(5, 8.5),
                '#f1f5f9'
              );
            }
            this.spawnParticle(
              PK_RING,
              ev.x,
              ev.y,
              0,
              0,
              isCharge ? 360 : 290,
              r,
              ev.color ?? '#fbbf24'
            );
            if (isCharge) {
              for (let k = 0; k < 4; k++) {
                const a = aim + (k * Math.PI) / 2;
                this.spawnParticle(
                  PK_STAR,
                  ev.x + Math.cos(a) * 28,
                  ev.y + Math.sin(a) * 28,
                  Math.cos(a) * 140,
                  Math.sin(a) * 140,
                  320,
                  6.5,
                  '#fef9c3'
                );
              }
            }
            this.addShake(isCharge ? 5.5 : 3.8);
          } else if (visual === 'sword-c1' || visual === 'sword-c2') {
            const isC2 = visual === 'sword-c2';
            const r = ev.radius ?? 90;
            for (let s = 0; s < (isC2 ? 5 : 4); s++) {
              const a = aim + this.randRange(-1.1, 1.1);
              const spd = this.randRange(85, 165);
              this.spawnParticle(
                PK_SPARK,
                ev.x + Math.cos(a) * (r * 0.45),
                ev.y + Math.sin(a) * (r * 0.45),
                Math.cos(a) * spd,
                Math.sin(a) * spd,
                this.randRange(160, 260),
                2.8,
                ev.color ?? '#fde047'
              );
            }
            this.addShake(isC2 ? 1.8 : 1.2);
          } else if (visual.startsWith('glaive-')) {
            // The local caster spawned these on input
            if (!(ev.castNonce && selfId !== null && ev.casterId === selfId)) this.spawnGlaiveJuice(ev);
          } else if (visual.startsWith('hammer-') || visual === 'cindermaw-breath') {
            // The local caster spawned hammer swings on input; the breath is server-only
            if (!(ev.castNonce && selfId !== null && ev.casterId === selfId)) this.spawnHammerJuice(ev);
          } else if (visual === 'axe-c1' || visual === 'axe-c2') {
            const isC2 = visual === 'axe-c2';
            const r = ev.radius ?? 104;
            for (let s = 0; s < (isC2 ? 9 : 7); s++) {
              const a = aim + this.randRange(-1.5, 1.5);
              const spd = this.randRange(90, 190);
              this.spawnParticle(PK_SPARK, ev.x + Math.cos(a) * r * 0.5, ev.y + Math.sin(a) * r * 0.5, Math.cos(a) * spd, Math.sin(a) * spd - 30, this.randRange(220, 360), 3.4, EMBER_COLORS[s % EMBER_COLORS.length]!);
            }
            for (let d = 0; d < 3; d++) {
              this.spawnParticle(PK_SMOKE, ev.x + Math.cos(aim) * 20, ev.y + 8 + Math.sin(aim) * 12, this.randRange(-30, 30), this.randRange(-20, 0), this.randRange(300, 440), this.randRange(6, 9), '#78716c');
            }
            this.addShake(isC2 ? 3.6 : 2.6);
          } else if (visual === 'axe-charge') {
            // Earthsplitter: dust and embers along the line
            const len = ev.radius ?? 280;
            const c = Math.cos(aim);
            const sn = Math.sin(aim);
            for (let k = 0; k < 8; k++) {
              const f = (k + 0.5) / 8;
              this.spawnParticle(PK_DUST, ev.x + c * len * f, ev.y + 6 + sn * len * f, this.randRange(-40, 40), this.randRange(-50, -10), this.randRange(300, 460), this.randRange(5, 8), '#d6d3d1');
              this.spawnParticle(PK_SPARK, ev.x + c * len * f, ev.y + sn * len * f, this.randRange(-60, 60), this.randRange(-140, -60), this.randRange(220, 360), 3, EMBER_COLORS[k % EMBER_COLORS.length]!);
            }
            this.addShake(6);
            this.triggerHitstop(30);
          } else if (WEAPON_ABILITIES[visual] !== undefined) {
            this.spawnAbilityCastJuice(ev, visual, aim, isRiposteCast(ev, events));
            // Local caster already heard it on input (the server echo carries its castNonce), except targeted casts
            const targeted = visual === 'hunters-mark' || visual === 'sticky-bomb';
            if (targeted || !(ev.castNonce && selfId !== null && ev.casterId === selfId)) {
              soundEngine.playWeaponAbility(visual);
            }
          } else if (visual === 'bomb-plant') {
            for (let d = 0; d < 4; d++) {
              const a = (d / 4) * Math.PI * 2 + this.randRange(-0.2, 0.2);
              this.spawnParticle(
                PK_DUST,
                ev.x,
                ev.y + 4,
                Math.cos(a) * 55,
                Math.sin(a) * 40,
                260,
                5,
                '#cbd5e1'
              );
            }
            for (let s = 0; s < 3; s++) {
              const a = this.randRange(-Math.PI, 0);
              this.spawnParticle(
                PK_SPARK,
                ev.x,
                ev.y - 6,
                Math.cos(a) * 65,
                Math.sin(a) * 75 - 20,
                210,
                2.4,
                '#fde047'
              );
            }
          }
          break;
        }

        case 'explosion': {
          const isEmerald =
            ev.color === '#34d399' ||
            ev.color === '#10b981' ||
            ev.color === '#4ade80' ||
            ev.visual === 'bomb-remedy' ||
            ev.visual === 'bomb-supernova';
          const isIce = ev.visual === 'blizzard-orb-blast';
          const palette = isIce ? ICE_COLORS : isEmerald ? EMERALD_COLORS : FIRE_COLORS;
          const blastR = ev.radius ?? BOMB_CONFIG.radius;

          // 14 fiery/emerald smoke + spark bursts + expanding shockwave ring
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2 + this.randRange(-0.35, 0.35);
            const spd = this.randRange(45, 130);
            this.spawnParticle(
              PK_SMOKE,
              ev.x + Math.cos(a) * 10,
              ev.y + Math.sin(a) * 10,
              Math.cos(a) * spd,
              Math.sin(a) * spd,
              this.randRange(380, 560),
              this.randRange(9, 14),
              isIce ? '#cffafe' : isEmerald ? '#6ee7b7' : '#fb923c'
            );
          }
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2 + this.randRange(-0.25, 0.25);
            const spd = this.randRange(140, 290);
            this.spawnParticle(
              PK_SPARK,
              ev.x + Math.cos(a) * 8,
              ev.y + Math.sin(a) * 8,
              Math.cos(a) * spd,
              Math.sin(a) * spd,
              this.randRange(220, 380),
              this.randRange(3.2, 5.0),
              palette[k % palette.length]!
            );
          }
          this.spawnParticle(
            PK_RING,
            ev.x,
            ev.y,
            0,
            0,
            380,
            blastR,
            ev.color ?? (isEmerald ? '#34d399' : '#fb923c')
          );
          this.spawnParticle(PK_STAR, ev.x, ev.y, 0, 0, 240, 12, '#ffffff');
          this.addShake(6);
          this.triggerHitstop(35);
          break;
        }

        case 'shield_block':
        case 'parry': {
          const isParry = ev.kind === 'parry';
          const count = isParry ? 12 : 8;
          for (let s = 0; s < count; s++) {
            const a = (s / count) * Math.PI * 2 + this.randRange(-0.2, 0.2);
            const spd = this.randRange(110, isParry ? 260 : 195);
            this.spawnParticle(
              PK_SPARK,
              ev.x + Math.cos(a) * 14,
              ev.y - 4 + Math.sin(a) * 14,
              Math.cos(a) * spd,
              Math.sin(a) * spd,
              this.randRange(200, 340),
              isParry ? 3.8 : 3.0,
              isParry
                ? s % 2 === 0
                  ? '#fde047'
                  : '#ffffff'
                : s % 2 === 0
                  ? '#38bdf8'
                  : '#e0f2fe'
            );
          }
          if (isParry) {
            for (let k = 0; k < 4; k++) {
              const a = (k * Math.PI) / 2 + 0.35;
              this.spawnParticle(
                PK_STAR,
                ev.x + Math.cos(a) * 20,
                ev.y - 4 + Math.sin(a) * 20,
                Math.cos(a) * 90,
                Math.sin(a) * 90,
                320,
                6.2,
                '#fef08a'
              );
            }
          }
          this.spawnParticle(
            PK_RING,
            ev.x,
            ev.y - 4,
            0,
            0,
            isParry ? 320 : 250,
            isParry ? 54 : 38,
            isParry ? '#fde047' : '#38bdf8'
          );
          this.addShake(isParry ? 6.0 : 4.0);
          if (isParry) {
            this.triggerHitstop(42);
          }
          break;
        }

        case 'stagger': {
          this.recordEnemyHit(ev.targetId, ev.x, ev.y, undefined, undefined, wallNow);
          const color = ev.color ?? '#f97316';
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2 + this.randRange(-0.2, 0.2);
            this.spawnParticle(
              PK_STAR,
              ev.x + Math.cos(a) * 16,
              ev.y - 8 + Math.sin(a) * 16,
              Math.cos(a) * 120,
              Math.sin(a) * 120,
              320,
              5.5,
              k % 2 === 0 ? color : '#fef08a'
            );
          }
          this.spawnParticle(PK_RING, ev.x, ev.y - 4, 0, 0, 320, 52, color);
          this.addShake(5);
          this.triggerHitstop(40);
          break;
        }

        case 'shield_break': {
          // 14 triangular cyan/rose shard particles flying outward + 7px shake
          for (let k = 0; k < 14; k++) {
            const a = (k / 14) * Math.PI * 2 + this.randRange(-0.18, 0.18);
            const spd = this.randRange(115, 250);
            this.spawnParticle(
              PK_SHARD,
              ev.x + Math.cos(a) * 14,
              ev.y - 4 + Math.sin(a) * 14,
              Math.cos(a) * spd,
              Math.sin(a) * spd - 45,
              this.randRange(340, 520),
              this.randRange(4.8, 7.6),
              SHARD_COLORS[k % SHARD_COLORS.length]!
            );
          }
          this.spawnParticle(PK_RING, ev.x, ev.y - 4, 0, 0, 340, 58, '#fb7185');
          this.addShake(7);
          break;
        }

        case 'shield_bump': {
          const bumpR = ev.radius ?? 64;
          this.spawnParticle(PK_RING, ev.x, ev.y - 2, 0, 0, 260, bumpR, '#7dd3fc');
          for (let d = 0; d < 6; d++) {
            const a = (d / 6) * Math.PI * 2 + this.randRange(-0.2, 0.2);
            const spd = this.randRange(70, 145);
            this.spawnParticle(
              PK_DUST,
              ev.x + Math.cos(a) * 14,
              ev.y + 4 + Math.sin(a) * 10,
              Math.cos(a) * spd,
              Math.sin(a) * spd,
              this.randRange(240, 360),
              this.randRange(5, 7.5),
              '#bae6fd'
            );
          }
          for (let s = 0; s < 5; s++) {
            const a = (s / 5) * Math.PI * 2;
            this.spawnParticle(
              PK_SPARK,
              ev.x + Math.cos(a) * 16,
              ev.y - 2 + Math.sin(a) * 16,
              Math.cos(a) * 165,
              Math.sin(a) * 165,
              210,
              2.8,
              '#ffffff'
            );
          }
          this.addShake(3);
          break;
        }

        case 'pickup': {
          const isHeart = ev.visual === 'heart' || ev.color === '#fb7185' || ev.color === '#f43f5e';
          const colors = isHeart ? HEART_COLORS : CRYSTAL_COLORS;
          for (let k = 0; k < 8; k++) {
            const spreadX = this.randRange(-48, 48);
            const riseY = this.randRange(-115, -45);
            this.spawnParticle(
              k % 2 === 0 ? PK_STAR : PK_SPARK,
              ev.x + this.randRange(-8, 8),
              ev.y + this.randRange(-6, 4),
              spreadX,
              riseY,
              this.randRange(320, 520),
              k % 2 === 0 ? this.randRange(4.2, 6.2) : 2.8,
              colors[k % colors.length]!
            );
          }
          this.spawnParticle(PK_RING, ev.x, ev.y, 0, 0, 260, 28, colors[0]!);
          break;
        }

        case 'charge_ready': {
          this.spawnChargeReadyFlash(ev.x, ev.y);
          break;
        }

        case 'freeze': {
          this.recordEnemyHit(ev.targetId, ev.x, ev.y, undefined, undefined, wallNow);
          for (let k = 0; k < 12; k++) {
            const a = (k / 12) * Math.PI * 2 + this.randRange(-0.2, 0.2);
            const spd = this.randRange(90, 200);
            this.spawnParticle(PK_SHARD, ev.x + Math.cos(a) * 12, ev.y - 4 + Math.sin(a) * 12, Math.cos(a) * spd, Math.sin(a) * spd - 50, this.randRange(320, 480), this.randRange(4, 6.5), ICE_COLORS[k % ICE_COLORS.length]!);
          }
          this.spawnParticle(PK_RING, ev.x, ev.y - 4, 0, 0, 320, 48, ev.color ?? '#67e8f9');
          this.spawnParticle(PK_STAR, ev.x, ev.y - 6, 0, -12, 280, 9, '#ecfeff');
          this.addShake(4);
          this.triggerHitstop(35);
          break;
        }
      }
    }
  }

  /** Q/E weapon ability cast particles (§6.6); the drawn silhouette lives in drawCombat drawAbilityCastVfx. */
  private spawnAbilityCastJuice(ev: CombatVfxEvent, visual: string, aim: number, riposte: boolean): void {
    const color = ev.color ?? '#ffffff';
    const x = ev.x;
    const y = ev.y;
    const cos = Math.cos(aim);
    const sin = Math.sin(aim);
    switch (visual) {
      case 'lunge-strike': {
        const dash = WEAPON_ABILITIES['lunge-strike']!.dashDistance ?? 110;
        // Dust kicked along the dash path, sparks at the slash end
        for (let d = 0; d < 4; d++) {
          const f = d / 4;
          this.spawnParticle(PK_DUST, x + cos * dash * f, y + 8 + sin * dash * f, -cos * 40, -sin * 40, this.randRange(220, 340), this.randRange(4.5, 6.5), '#e2e8f0');
        }
        for (let s = 0; s < 6; s++) {
          const a = aim + this.randRange(-0.9, 0.9);
          const spd = this.randRange(110, 220);
          this.spawnParticle(PK_SPARK, x + cos * dash, y + sin * dash, Math.cos(a) * spd, Math.sin(a) * spd, this.randRange(160, 260), 3, s % 3 === 0 ? '#ffffff' : color);
        }
        this.addShake(1.6);
        break;
      }
      case 'guard-breaker': {
        const reach = ev.radius ?? 120;
        const tx = x + cos * reach;
        const ty = y + sin * reach;
        for (let s = 0; s < 4; s++) {
          const a = aim + this.randRange(-0.5, 0.5);
          const spd = this.randRange(120, 240);
          this.spawnParticle(PK_SHARD, tx, ty, Math.cos(a) * spd, Math.sin(a) * spd - 60, this.randRange(260, 380), this.randRange(3, 4.5), s % 2 === 0 ? '#e2e8f0' : '#94a3b8');
        }
        for (let s = 0; s < 6; s++) {
          const a = aim + this.randRange(-1.2, 1.2);
          const spd = this.randRange(140, 280);
          this.spawnParticle(PK_SPARK, tx, ty, Math.cos(a) * spd, Math.sin(a) * spd, this.randRange(150, 240), 3.4, s % 2 === 0 ? '#ffffff' : color);
        }
        this.spawnParticle(PK_STAR, tx, ty, 0, 0, 220, 8, '#fef9c3');
        this.addShake(3.2);
        break;
      }
      case 'riposte-spin': {
        const r = (ev.radius ?? 100) * (riposte ? 1.15 : 1);
        const count = riposte ? 16 : 10;
        for (let s = 0; s < count; s++) {
          const a = (s / count) * Math.PI * 2 + this.randRange(-0.15, 0.15);
          const spd = this.randRange(120, riposte ? 280 : 210);
          this.spawnParticle(PK_SPARK, x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, Math.cos(a) * spd, Math.sin(a) * spd, this.randRange(200, 340), riposte ? 4.2 : 3.2, s % 3 === 0 ? '#ffffff' : '#fde047');
        }
        this.spawnParticle(PK_RING, x, y, 0, 0, riposte ? 380 : 300, r, riposte ? '#fde047' : color);
        if (riposte) {
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2 + Math.PI / 4;
            this.spawnParticle(PK_STAR, x + Math.cos(a) * 24, y + Math.sin(a) * 24, Math.cos(a) * 120, Math.sin(a) * 120, 340, 7, '#fef9c3');
          }
          this.triggerHitstop(40);
        }
        this.addShake(riposte ? 5.5 : 3.5);
        break;
      }
      case 'roll-reload': {
        // Event sits at the roll end; dust trails back along the roll
        const dash = WEAPON_ABILITIES['roll-reload']!.dashDistance ?? 70;
        for (let d = 0; d < 4; d++) {
          const f = d / 4;
          this.spawnParticle(PK_DUST, x - cos * dash * f, y + 8 - sin * dash * f, this.randRange(-20, 20), this.randRange(-12, 8), this.randRange(220, 360), this.randRange(4, 6.5), '#e2e8f0');
        }
        for (let k = 0; k < 3; k++) {
          this.spawnParticle(PK_STAR, x - 12 + k * 12, y - 34, 0, -20, 260 + k * 60, 4.8, k === 2 ? '#ffffff' : color);
        }
        break;
      }
      case 'scatter-shot': {
        const mx = x + cos * 16;
        const my = y + sin * 16;
        for (let s = 0; s < 8; s++) {
          const a = aim + this.randRange(-0.55, 0.55);
          const spd = this.randRange(150, 280);
          this.spawnParticle(PK_SPARK, mx, my, Math.cos(a) * spd, Math.sin(a) * spd, this.randRange(150, 240), 3, s % 3 === 0 ? '#ffffff' : color);
        }
        this.spawnParticle(PK_STAR, mx, my, 0, 0, 180, 8, '#e0f2fe');
        this.addShake(2.4);
        break;
      }
      case 'hunters-mark': {
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2;
          this.spawnParticle(PK_SPARK, x + Math.cos(a) * 30, y + Math.sin(a) * 30, -Math.cos(a) * 140, -Math.sin(a) * 140, 200, 3, color);
        }
        this.spawnParticle(PK_RING, x, y, 0, 0, 260, (ev.radius ?? 20) + 14, color);
        break;
      }
      case 'healing-mist': {
        const r = ev.radius ?? 90;
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2 + this.randRange(-0.3, 0.3);
          const spd = this.randRange(30, 70);
          this.spawnParticle(PK_SMOKE, x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3, Math.cos(a) * spd, Math.sin(a) * spd, this.randRange(420, 620), this.randRange(10, 15), k % 2 === 0 ? '#6ee7b7' : '#a7f3d0');
        }
        for (let k = 0; k < 4; k++) {
          this.spawnParticle(PK_STAR, x + this.randRange(-r * 0.5, r * 0.5), y + this.randRange(-r * 0.3, r * 0.3), 0, -30, 380, 4.5, '#ecfdf5');
        }
        break;
      }
      case 'sticky-bomb': {
        for (let s = 0; s < 5; s++) {
          const a = this.randRange(-Math.PI, 0);
          const spd = this.randRange(60, 130);
          this.spawnParticle(PK_SPARK, x, y - 8, Math.cos(a) * spd, Math.sin(a) * spd, 220, 2.6, s % 2 === 0 ? '#fde047' : '#f97316');
        }
        this.spawnParticle(PK_RING, x, y, 0, 0, 220, 24, '#f97316');
        break;
      }
      case 'frost-nova':
      case 'shatter': {
        const r = ev.radius ?? 110;
        const shatter = visual === 'shatter';
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2 + this.randRange(-0.2, 0.2);
          const spd = this.randRange(140, shatter ? 280 : 220);
          this.spawnParticle(shatter ? PK_SHARD : PK_SPARK, x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3, Math.cos(a) * spd, Math.sin(a) * spd, this.randRange(260, 400), shatter ? 5 : 3.2, ICE_COLORS[k % ICE_COLORS.length]!);
        }
        this.spawnParticle(PK_RING, x, y, 0, 0, 320, r, '#a5f3fc');
        this.addShake(shatter ? 4.5 : 3);
        break;
      }
      case 'glacial-path': {
        const r = ev.radius ?? 90;
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          this.spawnParticle(PK_STAR, x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.4, 0, -20, this.randRange(320, 460), 4.5, ICE_COLORS[k % ICE_COLORS.length]!);
        }
        break;
      }
      case 'leap-slam': {
        const r = ev.radius ?? 90;
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2 + this.randRange(-0.2, 0.2);
          const spd = this.randRange(70, 150);
          this.spawnParticle(PK_DUST, x + Math.cos(a) * 14, y + 6 + Math.sin(a) * 8, Math.cos(a) * spd, Math.sin(a) * spd * 0.6, this.randRange(300, 460), this.randRange(6, 9), '#d6d3d1');
          this.spawnParticle(PK_SPARK, x, y, Math.cos(a) * spd * 1.6, Math.sin(a) * spd * 1.2 - 40, this.randRange(220, 340), 3.2, EMBER_COLORS[k % EMBER_COLORS.length]!);
        }
        this.spawnParticle(PK_RING, x, y, 0, 0, 340, r, color);
        this.addShake(6);
        this.triggerHitstop(38);
        break;
      }
      case 'battering-charge': {
        // Dust plume along the charge, sparks off the maw
        for (let k = 0; k < 7; k++) {
          const d = (k / 6) * (ev.radius ?? 190);
          this.spawnParticle(PK_DUST, x - cos * d, y + 8 - sin * d, -cos * 30 + this.randRange(-20, 20), this.randRange(-30, 0), this.randRange(300, 420), this.randRange(6, 9), '#d6d3d1');
        }
        for (let k = 0; k < 6; k++) {
          const a = aim + this.randRange(-0.7, 0.7);
          this.spawnParticle(PK_SPARK, x, y, Math.cos(a) * 180, Math.sin(a) * 180, this.randRange(180, 280), 3.2, EMBER_COLORS[k % EMBER_COLORS.length]!);
        }
        this.addShake(4.5);
        break;
      }
      case 'stoke-the-furnace': {
        // Embers rush up from the haft
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          this.spawnParticle(PK_SPARK, x + Math.cos(a) * 14, y + 6 + Math.sin(a) * 6, Math.cos(a) * 30, this.randRange(-160, -90), this.randRange(380, 560), 3, EMBER_COLORS[k % EMBER_COLORS.length]!);
        }
        this.spawnParticle(PK_RING, x, y, 0, 0, 320, 34, '#f97316');
        this.addShake(2.4);
        break;
      }
      case 'crater-of-doom': {
        const r = ev.radius ?? 95;
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2 + this.randRange(-0.2, 0.2);
          const spd = this.randRange(80, 170);
          this.spawnParticle(PK_DUST, x + Math.cos(a) * 16, y + 6 + Math.sin(a) * 8, Math.cos(a) * spd, Math.sin(a) * spd * 0.6, this.randRange(340, 520), this.randRange(7, 10), '#a8a29e');
          this.spawnParticle(PK_SPARK, x, y, Math.cos(a) * spd * 1.7, Math.sin(a) * spd * 1.2 - 50, this.randRange(240, 380), 3.4, EMBER_COLORS[k % EMBER_COLORS.length]!);
        }
        this.spawnParticle(PK_RING, x, y, 0, 0, 380, r, '#ef4444');
        this.addShake(8);
        this.triggerHitstop(50);
        break;
      }
      case 'war-cry': {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          this.spawnParticle(PK_SPARK, x + Math.cos(a) * 16, y - 6 + Math.sin(a) * 16, Math.cos(a) * 200, Math.sin(a) * 200, 260, 3, k % 2 === 0 ? '#f97316' : '#fde68a');
        }
        this.addShake(3.5);
        break;
      }
      case 'bloodthirst': {
        for (let k = 0; k < 6; k++) {
          this.spawnParticle(PK_STAR, x + this.randRange(-14, 14), y - 4 + this.randRange(-10, 6), 0, -40, this.randRange(300, 420), 4.2, k % 2 === 0 ? '#e11d48' : '#fb7185');
        }
        break;
      }
      case 'pole-vault': {
        // Landing dust skid
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const spd = this.randRange(50, 110);
          this.spawnParticle(PK_DUST, x + Math.cos(a) * 10, y + 8 + Math.sin(a) * 5, Math.cos(a) * spd, Math.sin(a) * spd * 0.5, this.randRange(280, 420), this.randRange(5, 7.5), '#d6d3d1');
        }
        this.addShake(1.5);
        break;
      }
      case 'raven-call': {
        const r = ev.radius ?? 85;
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2 + this.randRange(-0.2, 0.2);
          const d = r * this.randRange(0.3, 0.9);
          this.spawnParticle(PK_FEATHER, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7 - 10, Math.cos(a) * 40, -40, this.randRange(600, 900), this.randRange(4.5, 6.5), FEATHER_COLORS[k % FEATHER_COLORS.length]!);
        }
        break;
      }
      case 'fortunes-roll': {
        for (let k = 0; k < 5; k++) {
          const a = -Math.PI / 2 + (k - 2) * 0.5;
          this.spawnParticle(PK_STAR, x, y - 34, Math.cos(a) * 90, Math.sin(a) * 90, this.randRange(260, 380), 4.5, k % 2 === 0 ? '#fde68a' : '#ffffff');
        }
        break;
      }
      case 'gravity-well': {
        const r = ev.radius ?? 120;
        // Particles start at the rim and fly to the center (implosion)
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          const life = this.randRange(320, 420);
          const spd = (r * 0.9) / (life * 0.001);
          this.spawnParticle(PK_SPARK, x + Math.cos(a) * r, y + Math.sin(a) * r, -Math.cos(a + 0.4) * spd, -Math.sin(a + 0.4) * spd, life, 3, k % 3 === 0 ? '#f5f3ff' : '#a855f7');
        }
        this.spawnParticle(PK_STAR, x, y, 0, 0, 300, 10, '#e9d5ff');
        this.addShake(3);
        break;
      }
    }
  }

  /** Raven Glaive hit by zone: blade = sparks + slash flash + hitstop; haft = dust puff, no hitstop. */
  private spawnGlaiveHit(ev: CombatVfxEvent, byLocal: boolean): void {
    const base =
      ev.dx !== undefined && ev.dy !== undefined && (ev.dx !== 0 || ev.dy !== 0)
        ? Math.atan2(ev.dy, ev.dx)
        : this.randRange(0, Math.PI * 2);
    if (ev.zone === 'haft') {
      for (let d = 0; d < 5; d++) {
        const a = base + this.randRange(-1.1, 1.1);
        const spd = this.randRange(40, 110);
        this.spawnParticle(PK_DUST, ev.x + this.randRange(-4, 4), ev.y + 4, Math.cos(a) * spd, Math.sin(a) * spd, this.randRange(260, 380), this.randRange(5, 8), HAFT_DUST);
      }
      this.spawnParticle(PK_RING, ev.x, ev.y, 0, 0, 180, 18, '#d6d3d1');
      this.addShake(1.2);
      return;
    }
    const heavy = Boolean(ev.isCrit);
    for (let s = 0; s < (heavy ? 10 : 7); s++) {
      const a = base + this.randRange(-0.6, 0.6);
      const spd = this.randRange(150, heavy ? 330 : 270);
      this.spawnParticle(PK_SPARK, ev.x, ev.y, Math.cos(a) * spd, Math.sin(a) * spd, this.randRange(180, 300), this.randRange(2.8, 4), s % 2 === 0 ? '#ffffff' : '#e2e8f0');
    }
    this.spawnParticle(PK_STAR, ev.x, ev.y - 2, 0, -10, 220, heavy ? 10 : 8, '#ffffff');
    this.spawnParticle(PK_RING, ev.x, ev.y, 0, 0, 220, heavy ? 30 : 24, '#f8fafc');
    this.addShake(heavy ? 4.5 : 3);
    // Damage VFX carry no step: isCrit marks the finisher (Snap Thrust)
    if (byLocal) this.triggerHitstop(GLAIVE_COMBO_STEPS[heavy ? 2 : 0].hitstopMs);
  }

  /** Cindermaw particles (hammer-c1/c2/charge/ram, cindermaw-breath); also used by local prediction. */
  spawnHammerJuice(ev: CombatVfxEvent): void {
    const aim = ev.aimAngleRad ?? 0;
    const r = ev.radius ?? 110;
    const cos = Math.cos(aim);
    const sin = Math.sin(aim);
    switch (ev.visual) {
      case 'hammer-c1': {
        // Heavy drag: dust thrown wide plus a few embers
        for (let s = 0; s < 6; s++) {
          const a = aim + (s / 5 - 0.5) * 2.6;
          this.spawnParticle(PK_DUST, ev.x + Math.cos(a) * r * 0.7, ev.y + 6 + Math.sin(a) * r * 0.5, Math.cos(a) * 70, Math.sin(a) * 50 - 10, this.randRange(280, 420), this.randRange(6, 9), '#a8a29e');
          this.spawnParticle(PK_SPARK, ev.x + Math.cos(a) * r * 0.8, ev.y + Math.sin(a) * r * 0.8, Math.cos(a) * 120, Math.sin(a) * 120 - 30, this.randRange(180, 300), 3, EMBER_COLORS[s % EMBER_COLORS.length]!);
        }
        this.addShake(2.8);
        break;
      }
      case 'hammer-c2': {
        // Core: molten sparks straight up and out; ring: dust and rock bits 80ms later (drawn by drawCombat)
        for (let s = 0; s < 10; s++) {
          const a = (s / 10) * Math.PI * 2;
          const spd = this.randRange(90, 200);
          this.spawnParticle(PK_SPARK, ev.x, ev.y, Math.cos(a) * spd, Math.sin(a) * spd * 0.7 - 60, this.randRange(240, 380), 3.4, EMBER_COLORS[s % EMBER_COLORS.length]!);
          this.spawnParticle(PK_DUST, ev.x + Math.cos(a) * r * 0.8, ev.y + 6 + Math.sin(a) * r * 0.5, Math.cos(a) * 60, Math.sin(a) * 40, this.randRange(300, 460), this.randRange(6, 9), '#a8a29e');
        }
        for (let k = 0; k < 4; k++) {
          const a = this.randRange(0, Math.PI * 2);
          this.spawnParticle(PK_SHARD, ev.x + Math.cos(a) * 20, ev.y + Math.sin(a) * 12, Math.cos(a) * 110, -this.randRange(80, 150), this.randRange(300, 420), 3.5, '#57534e');
        }
        this.spawnParticle(PK_SMOKE, ev.x, ev.y, 0, -14, 900, 18, '#78716c');
        this.addShake(HAMMER_COMBO_STEPS[1].shake);
        this.triggerHitstop(HAMMER_COMBO_STEPS[1].hitstopMs);
        break;
      }
      case 'hammer-charge':
      case 'hammer-charge-heated': {
        const heated = ev.visual === 'hammer-charge-heated';
        for (let k = 0; k < 9; k++) {
          const f = (k + 0.5) / 9;
          this.spawnParticle(PK_DUST, ev.x + cos * r * f, ev.y + 6 + sin * r * f, this.randRange(-40, 40), this.randRange(-50, -10), this.randRange(320, 480), this.randRange(6, 9), '#a8a29e');
          this.spawnParticle(PK_SPARK, ev.x + cos * r * f, ev.y + sin * r * f, this.randRange(-60, 60), this.randRange(heated ? -220 : -140, -60), this.randRange(240, 380), heated ? 3.8 : 3, EMBER_COLORS[k % EMBER_COLORS.length]!);
        }
        this.addShake(heated ? 8 : 6.5);
        this.triggerHitstop(heated ? 60 : 45);
        break;
      }
      case 'hammer-ram': {
        // Plow: dust trail behind, a fiery burst at the end
        for (let d = 0; d < 6; d++) {
          this.spawnParticle(PK_DUST, ev.x - cos * (8 + d * 16), ev.y + 8 - sin * (8 + d * 16), -cos * 40 + this.randRange(-20, 20), this.randRange(-25, 0), this.randRange(280, 400), this.randRange(6, 8), '#a8a29e');
        }
        for (let s = 0; s < 6; s++) {
          const a = aim + this.randRange(-0.8, 0.8);
          this.spawnParticle(PK_SPARK, ev.x + cos * 16, ev.y + sin * 16, Math.cos(a) * 170, Math.sin(a) * 170, this.randRange(160, 260), 3.2, EMBER_COLORS[s % EMBER_COLORS.length]!);
        }
        this.addShake(3.4);
        break;
      }
      case 'cindermaw-breath': {
        const half = COMBAT_TUNING.hammer.breathHalfAngleDeg * (Math.PI / 180);
        for (let k = 0; k < 14; k++) {
          const a = aim + this.randRange(-half, half);
          const spd = this.randRange(180, 320);
          this.spawnParticle(PK_SPARK, ev.x, ev.y, Math.cos(a) * spd, Math.sin(a) * spd, this.randRange(260, 420), this.randRange(3, 4.5), EMBER_COLORS[k % EMBER_COLORS.length]!);
        }
        for (let k = 0; k < 4; k++) {
          const a = aim + this.randRange(-half, half);
          this.spawnParticle(PK_SMOKE, ev.x + Math.cos(a) * r * 0.6, ev.y + Math.sin(a) * r * 0.6, Math.cos(a) * 40, -20, this.randRange(500, 700), 14, '#57534e');
        }
        this.addShake(5);
        break;
      }
    }
  }

  /** Raven Glaive swing particles (glaive-c1/c2/c3/shove/dash); also used by local prediction. */
  spawnGlaiveJuice(ev: CombatVfxEvent): void {
    const aim = ev.aimAngleRad ?? 0;
    const r = ev.radius ?? 140;
    const cos = Math.cos(aim);
    const sin = Math.sin(aim);
    switch (ev.visual) {
      case 'glaive-c1':
      case 'glaive-c2': {
        // Glints off the blade band only
        const dir = ev.visual === 'glaive-c1' ? 1 : -1;
        for (let s = 0; s < 5; s++) {
          const a = aim + dir * (s / 4 - 0.5) * 2.2;
          const d = r * this.randRange(0.7, 0.95);
          const spd = this.randRange(90, 170);
          this.spawnParticle(PK_SPARK, ev.x + Math.cos(a) * d, ev.y + Math.sin(a) * d, -Math.sin(a) * spd * dir, Math.cos(a) * spd * dir, this.randRange(140, 220), 2.4, s % 2 === 0 ? '#ffffff' : '#cbd5e1');
        }
        this.addShake(1.2);
        break;
      }
      case 'glaive-c3':
      case 'glaive-dash': {
        for (let s = 0; s < 4; s++) {
          const a = aim + this.randRange(-0.25, 0.25);
          const spd = this.randRange(140, 240);
          this.spawnParticle(PK_SPARK, ev.x + cos * r * 0.9, ev.y + sin * r * 0.9, Math.cos(a) * spd, Math.sin(a) * spd, this.randRange(140, 220), 2.6, s === 0 ? '#ffffff' : '#e2e8f0');
        }
        if (ev.visual === 'glaive-dash') {
          // Dust kicked up behind the slide
          for (let d = 0; d < 5; d++) {
            this.spawnParticle(PK_DUST, ev.x - cos * (10 + d * 9), ev.y + 8 - sin * (10 + d * 9), -cos * 40 + this.randRange(-20, 20), this.randRange(-25, 0), this.randRange(260, 380), this.randRange(5, 7.5), '#d6d3d1');
          }
        }
        this.addShake(1.6);
        break;
      }
      case 'glaive-shove': {
        const half = COMBAT_TUNING.glaive.chargeHalfAngleDeg * (Math.PI / 180);
        for (let k = 0; k < 5; k++) {
          const a = aim - half + (k / 4) * half * 2;
          this.spawnParticle(PK_DUST, ev.x + Math.cos(a) * r * 0.6, ev.y + Math.sin(a) * r * 0.6, Math.cos(a) * 90, Math.sin(a) * 90, this.randRange(240, 340), this.randRange(5, 7), HAFT_DUST);
        }
        this.addShake(2.4);
        break;
      }
    }
  }

  spawnLocalSwingJuice(
    x: number,
    y: number,
    aimAngleRad: number,
    comboStep: 1 | 2 | 3 | 'charge',
    color: string
  ): void {
    const isCharge = comboStep === 'charge';
    const isHeavy = isCharge || comboStep === 3;
    const sparkCount = isCharge ? 12 : comboStep === 3 ? 9 : comboStep === 2 ? 6 : 4;
    const dustCount = isCharge ? 5 : comboStep === 3 ? 4 : 2;
    const span = isCharge ? Math.PI * 2 : comboStep === 3 ? 4.0 : 2.1;
    const radius = isCharge ? 96 : comboStep === 3 ? 92 : 68;

    for (let s = 0; s < sparkCount; s++) {
      const frac = sparkCount > 1 ? s / (sparkCount - 1) - 0.5 : 0;
      const a = aimAngleRad + frac * span + this.randRange(-0.14, 0.14);
      const spd = this.randRange(isHeavy ? 115 : 80, isHeavy ? 245 : 175);
      this.spawnParticle(
        PK_SPARK,
        x + Math.cos(a) * (radius * 0.48),
        y + Math.sin(a) * (radius * 0.48),
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        this.randRange(165, isHeavy ? 310 : 240),
        isHeavy ? this.randRange(3.2, 4.4) : this.randRange(2.4, 3.2),
        s % 3 === 0 ? '#ffffff' : color
      );
    }

    for (let d = 0; d < dustCount; d++) {
      const a = aimAngleRad + Math.PI + this.randRange(-0.85, 0.85);
      const spd = this.randRange(30, 82);
      this.spawnParticle(
        PK_DUST,
        x + this.randRange(-6, 6),
        y + 10 + this.randRange(-3, 3),
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        this.randRange(220, 340),
        this.randRange(4.5, 7.2),
        '#e2e8f0'
      );
    }

    if (isHeavy) {
      this.spawnParticle(PK_RING, x, y, 0, 0, isCharge ? 340 : 270, radius, color);
      if (isCharge) {
        for (let k = 0; k < 4; k++) {
          const a = aimAngleRad + (k * Math.PI) / 2;
          this.spawnParticle(
            PK_STAR,
            x + Math.cos(a) * 22,
            y + Math.sin(a) * 22,
            Math.cos(a) * 125,
            Math.sin(a) * 125,
            290,
            6.2,
            '#fef08a'
          );
        }
      }
    }

    this.addShake(isCharge ? 4.8 : comboStep === 3 ? 3.5 : comboStep === 2 ? 2.0 : 1.4);
  }

  spawnChargeReadyFlash(x: number, y: number): void {
    this.spawnParticle(PK_RING, x, y - 4, 0, 0, 320, 48, '#fde047');
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      this.spawnParticle(
        PK_STAR,
        x + Math.cos(a) * 10,
        y - 4 + Math.sin(a) * 10,
        Math.cos(a) * 95,
        Math.sin(a) * 95,
        300,
        6.8,
        k % 2 === 0 ? '#ffffff' : '#fde047'
      );
    }
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      this.spawnParticle(
        PK_SPARK,
        x + Math.cos(a) * 12,
        y - 4 + Math.sin(a) * 12,
        Math.cos(a) * 145,
        Math.sin(a) * 145,
        240,
        3.2,
        '#fbbf24'
      );
    }
  }

  getEnemyVisual(enemyId: string, wallNow: number): EnemyVisualState {
    const out = this.visualOut;
    const rec = this.enemyHits.get(enemyId);
    if (!rec) {
      out.flashAlpha = 0;
      out.recoilX = 0;
      out.recoilY = 0;
      out.scaleX = 1;
      out.scaleY = 1;
      return out;
    }

    const age = wallNow - rec.hitAt;
    if (age < 0 || age >= HIT_RECOIL_MS) {
      out.flashAlpha = 0;
      out.recoilX = 0;
      out.recoilY = 0;
      out.scaleX = 1;
      out.scaleY = 1;
      return out;
    }

    // Crisp pure-white hit flash (85ms: solid pop for first 28ms, smooth decay to 85ms)
    if (age < HIT_FLASH_MS) {
      out.flashAlpha = age < 28 ? 1 : clamp01(1 - (age - 28) / (HIT_FLASH_MS - 28));
    } else {
      out.flashAlpha = 0;
    }

    // Decaying squash-and-stretch recoil (160ms)
    const rt = age / HIT_RECOIL_MS;
    const damp = (1 - rt) * (1 - rt);
    const push = Math.sin(rt * Math.PI) * (1 - rt * 0.4) * 7.5;
    out.recoilX = rec.dirX * push;
    out.recoilY = rec.dirY * push;

    const squash = Math.cos(rt * Math.PI * 1.5) * damp;
    out.scaleX = 1 + 0.21 * squash;
    out.scaleY = 1 - 0.18 * squash;
    return out;
  }

  updateEnemyInterp(enemies: readonly CombatEnemyState[], dtMs: number): void {
    const dt = Math.max(0, Math.min(dtMs, 100));
    const alpha = 1 - Math.exp(-dt * 0.018);

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i]!;
      const existing = this.enemyInterp.get(e.id);
      if (!existing) {
        this.enemyInterp.set(e.id, {
          x: e.x,
          y: e.y,
          alive: e.alive,
          lastServerHitAt: e.lastHitAt,
        });
        continue;
      }

      const dx = e.x - existing.x;
      const dy = e.y - existing.y;
      const respawned = !existing.alive && e.alive;
      if (respawned || dx * dx + dy * dy > ENEMY_SNAP_DIST_SQ) {
        existing.x = e.x;
        existing.y = e.y;
      } else {
        existing.x += dx * alpha;
        existing.y += dy * alpha;
      }
      existing.alive = e.alive;

      // Fallback sync for enemy hit flash if snapshot updated lastHitAt without a VFX hit event
      if (e.lastHitAt > existing.lastServerHitAt) {
        existing.lastServerHitAt = e.lastHitAt;
        const now = this.lastWallNow || serverNow();
        const hitRec = this.enemyHits.get(e.id);
        if (!hitRec || now - hitRec.hitAt > 70) {
          this.recordEnemyHit(
            e.id,
            e.x,
            e.y,
            Math.cos(e.knockbackAngle),
            Math.sin(e.knockbackAngle),
            now
          );
        }
      }
    }
  }

  getEnemyRenderPos(enemy: CombatEnemyState): EnemyRenderPos {
    const entry = this.enemyInterp.get(enemy.id);
    if (entry) {
      this.posOut.x = entry.x;
      this.posOut.y = entry.y;
    } else {
      this.posOut.x = enemy.x;
      this.posOut.y = enemy.y;
    }
    return this.posOut;
  }

  drawParticles(ctx: CanvasRenderingContext2D): void {
    if (this.activeCount === 0) return;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const life = this.plife[i]!;
      if (life <= 0) continue;

      const t = clamp01(this.page[i]! / life);
      const inv = 1 - t;
      const x = this.px[i]!;
      const y = this.py[i]!;
      const size = this.psize[i]!;
      const kind = this.pkind[i]!;
      const color = this.pcolor[i]!;

      if (kind === PK_SPARK) {
        const vx = this.pvx[i]!;
        const vy = this.pvy[i]!;
        const spd = Math.hypot(vx, vy);
        const dirX = spd > 1 ? vx / spd : 1;
        const dirY = spd > 1 ? vy / spd : 0;
        const len = Math.max(size * 1.5, Math.min(20, spd * 0.042)) * inv;

        ctx.globalAlpha = inv * 0.95;
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1.2, size * 0.56 * inv);
        ctx.beginPath();
        ctx.moveTo(x - dirX * len, y - dirY * len);
        ctx.lineTo(x + dirX * (size * 0.35), y + dirY * (size * 0.35));
        ctx.stroke();

        ctx.globalAlpha = inv * 0.9;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.9, size * 0.32 * inv), 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === PK_DUST) {
        const r = size * (0.55 + t * 0.95);
        ctx.globalAlpha = inv * inv * 0.58;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === PK_SHARD) {
        const vx = this.pvx[i]!;
        const vy = this.pvy[i]!;
        const angle = Math.atan2(vy, vx) + t * 6.5 + (i % 7);
        const r = size * (0.45 + 0.55 * inv);
        const c0 = Math.cos(angle);
        const s0 = Math.sin(angle);
        const c1 = Math.cos(angle + 2.25);
        const s1 = Math.sin(angle + 2.25);
        const c2 = Math.cos(angle - 2.15);
        const s2 = Math.sin(angle - 2.15);

        ctx.globalAlpha = Math.min(1, inv * 1.25);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(x + c0 * r * 1.25, y + s0 * r * 1.25);
        ctx.lineTo(x + c1 * r * 0.85, y + s1 * r * 0.85);
        ctx.lineTo(x + c2 * r * 0.85, y + s2 * r * 0.85);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      } else if (kind === PK_RING) {
        const ease = 1 - inv * inv;
        const r = size * (0.28 + 0.72 * ease);
        ctx.globalAlpha = inv * 0.86;
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1.1, 3.6 * inv);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (kind === PK_SMOKE) {
        const r = size * (0.58 + t * 1.15);
        ctx.globalAlpha = inv * 0.44;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === PK_FEATHER) {
        // Tumbling feather: dark vane + pale quill
        const a = (i % 5) + t * 5;
        const len = size * (1 - t * 0.3);
        const c = Math.cos(a);
        const sn = Math.sin(a);
        ctx.globalAlpha = inv * 0.9;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(x, y, len, len * 0.32, a, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(x - c * len, y - sn * len);
        ctx.lineTo(x + c * len, y + sn * len);
        ctx.stroke();
      } else {
        // PK_STAR (crisp 4-point star)
        const scale = t < 0.2 ? 0.45 + (t / 0.2) * 0.75 : inv * 1.25;
        const r = size * scale;
        const ir = r * 0.32;
        ctx.globalAlpha = Math.min(1, inv * 1.35);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(x, y - r);
        ctx.lineTo(x + ir, y - ir);
        ctx.lineTo(x + r, y);
        ctx.lineTo(x + ir, y + ir);
        ctx.lineTo(x, y + r);
        ctx.lineTo(x - ir, y + ir);
        ctx.lineTo(x - r, y);
        ctx.lineTo(x - ir, y - ir);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();
  }

  reset(): void {
    this.plife.fill(0);
    this.page.fill(0);
    this.particleCursor = 0;
    this.activeCount = 0;
    this.shakeTrauma = 0;
    this.hitstopRemainMs = 0;
    this.seenIds.clear();
    this.seenRing.fill('');
    this.seenCursor = 0;
    this.enemyHits.clear();
    this.enemyInterp.clear();
  }
}

export function createCombatJuice(): CombatJuiceController {
  return new CombatJuiceController();
}
