// Enemy AI state machine (#330). Picks the target and records the AI state; movement and casting read the result.
// Overrides (stun/freeze, surge, knockback) skip this call, so they pause the brain without resetting it.
import type { EnemyAiState, EnemyArchetype } from '../shared/combat.js';
import { PLAYER_RADIUS } from '../shared/world.js';

/** Within this distance of home an enemy without a target counts as idle (regen, rescale). */
export const HOME_EPSILON = 4;

export interface BrainEnemy {
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  def: { kind: string; archetype: EnemyArchetype; radius: number; aggroRange: number; leashRange: number };
  aggroUntil: number;
  lastHitAt: number;
  tauntUntil: number;
  tauntedBy: string | null;
  /** Chase state data: target connection, memory expiry, last seen spot (#317) */
  chaseConn: string | null;
  chaseUntil: number;
  lastSeenX: number;
  lastSeenY: number;
  /** Unit direction the target last moved in while seen; search points spread along it (#333) */
  lastSeenDirX: number;
  lastSeenDirY: number;
  searchIdx: number;
  aiState: EnemyAiState;
  stateAt: number;
  /** When the last chase ended (re-alert cooldown, #332) */
  calmAt: number;
  /** A pack mate's alert lands at this time (0 = none, #332) */
  pendingAlertAt: number;
}

export interface BrainHuman {
  connectionId: string;
  x: number;
  y: number;
}

export interface BrainWorld {
  now: number;
  humans: readonly BrainHuman[];
  posByConn: ReadonlyMap<string, BrainHuman>;
  /** invulnUntil: a just-revived player is untargetable (#258) */
  players: ReadonlyMap<string, { fainted: boolean; invulnUntil: number }>;
  /** Fog room with an active run; bosses are exempt */
  sightGateRoom: boolean;
  canSee: (ax: number, ay: number, bx: number, by: number) => boolean;
  tune: {
    alertMs: Readonly<Record<EnemyArchetype, number>>;
    realertCooldownMs: number;
    loseSightMul: number;
    chaseLostGraceMs: number;
    searchMs: number;
    searchPoints: number;
    searchSpreadPx: number;
    reaggroHomeRadiusPx: number;
  };
}

export interface BrainTarget {
  x: number;
  y: number;
  dist: number;
  /** False when chasing a remembered spot, or hit from out of sight */
  canCast: boolean;
}

// One reused result: the brain runs every tick for every enemy
const target: BrainTarget = { x: 0, y: 0, dist: 0, canCast: true };

export function setAiState(e: BrainEnemy, state: EnemyAiState, now: number): void {
  if (e.aiState === state) return;
  e.aiState = state;
  e.stateAt = now;
}

/**
 * Updates the enemy's AI state and returns its target (a shared object), or null.
 * idle/return -> alerted when it first notices a player (#332): it stands still for alertMs, then chases if the
 * target is still there. A hit, a taunt, a boss, or a re-notice inside realertCooldownMs skips the pause.
 * Fog rooms (#333): a chaser that loses sight walks to the last seen spot for chaseLostGraceMs, then searches
 * points along the target's last heading for searchMs (sight -> chase at once), then returns home.
 */
export function thinkEnemy(e: BrainEnemy, w: BrainWorld): BrainTarget | null {
  const { now } = w;
  const alertMs = w.tune.alertMs[e.def.archetype];
  if (e.pendingAlertAt > 0 && now >= e.pendingAlertAt) {
    e.pendingAlertAt = 0;
    if (e.aiState === 'idle' || e.aiState === 'return') {
      // A pack mate told it where you are: like a hit, it needs no sight for a while
      e.aggroUntil = Math.max(e.aggroUntil, now + alertMs + w.tune.chaseLostGraceMs);
      setAiState(e, 'alerted', now);
    }
  }
  const t = pickTarget(e, w);
  // Its target is immune with no one else to fight: hold still, keep the chase (no walk home, no regen)
  if (reason === 'held' && e.aiState === 'chase') return null;
  if (e.aiState === 'search') {
    if (t) {
      setAiState(e, 'chase', now);
      return t;
    }
    if (now - e.stateAt < w.tune.searchMs && Math.hypot(e.x - e.homeX, e.y - e.homeY) <= e.def.leashRange) {
      return searchTarget(e, w);
    }
  } else if (reason === 'lost' && e.aiState === 'chase') {
    setAiState(e, 'search', now);
    e.searchIdx = 0;
    return searchTarget(e, w);
  } else if (e.aiState === 'alerted') {
    const interrupted = e.lastHitAt > e.stateAt || e.tauntUntil > now;
    if (!interrupted && now - e.stateAt < alertMs) return null;
    if (t) {
      setAiState(e, 'chase', now);
      return t;
    }
  } else if (t) {
    if (e.aiState !== 'chase' && reason === 'noticed' && now - e.calmAt >= w.tune.realertCooldownMs) {
      setAiState(e, 'alerted', now);
      return null;
    }
    setAiState(e, 'chase', now);
    return t;
  }
  if (e.aiState === 'chase' || e.aiState === 'search') e.calmAt = now;
  setAiState(e, Math.hypot(e.x - e.homeX, e.y - e.homeY) > HOME_EPSILON ? 'return' : 'idle', now);
  return null;
}

/**
 * Why pickTarget returned what it did: noticed (may alert), forced (taunt, hit, boss, memory: never alerts),
 * lost (no target: the lost-sight grace just ran out, so a chaser starts searching),
 * held (no target: the only one it could take is immune after a revive, #258)
 */
let reason: 'noticed' | 'forced' | 'lost' | 'held' = 'forced';

const searchX = (e: BrainEnemy, w: BrainWorld) => e.lastSeenX + e.lastSeenDirX * (e.searchIdx + 1) * w.tune.searchSpreadPx;
const searchY = (e: BrainEnemy, w: BrainWorld) => e.lastSeenY + e.lastSeenDirY * (e.searchIdx + 1) * w.tune.searchSpreadPx;

/** The current search point; moves to the next one on arrival. Never casts. */
function searchTarget(e: BrainEnemy, w: BrainWorld): BrainTarget {
  const arrive = e.def.radius + PLAYER_RADIUS + 20;
  const last = Math.max(0, w.tune.searchPoints - 1);
  // At most searchPoints steps: skip points already reached
  while (e.searchIdx < last && Math.hypot(searchX(e, w) - e.x, searchY(e, w) - e.y) <= arrive) e.searchIdx += 1;
  const px = searchX(e, w);
  const py = searchY(e, w);
  return setTarget(px, py, Math.hypot(px - e.x, py - e.y), false);
}

function setTarget(x: number, y: number, dist: number, canCast: boolean): BrainTarget {
  target.x = x;
  target.y = y;
  target.dist = dist;
  target.canCast = canCast;
  return target;
}

function pickTarget(e: BrainEnemy, w: BrainWorld): BrainTarget | null {
  const { now } = w;
  // Nearest living non-fainted human within aggroRange & leashRange (extended on damage-aggro)
  const damageAggroActive = e.aggroUntil > now;
  // Hysteresis (#333): a chaser keeps a target a bit past the range it noticed it at
  const engaged = e.aiState === 'chase' || e.aiState === 'search';
  const aggroRange = damageAggroActive
    ? Math.max(e.def.aggroRange, e.def.leashRange)
    : e.def.aggroRange * (engaged ? w.tune.loseSightMul : 1);
  const leashRange = damageAggroActive ? e.def.leashRange + 140 : e.def.leashRange;
  const distHome = Math.hypot(e.x - e.homeX, e.y - e.homeY);
  if (distHome > leashRange) return null;

  const taunter = e.tauntUntil > now && e.tauntedBy ? w.posByConn.get(e.tauntedBy) : undefined;
  reason = 'forced';
  const taunterRt = taunter ? w.players.get(taunter.connectionId) : undefined;
  if (taunter && taunterRt && !taunterRt.fainted && !(taunterRt.invulnUntil > now)) {
    return setTarget(taunter.x, taunter.y, Math.hypot(taunter.x - e.x, taunter.y - e.y), true);
  }
  // A returner ignores players until it is nearly home: no ping-pong at the leash edge (#333)
  if (e.aiState === 'return' && !damageAggroActive && distHome > w.tune.reaggroHomeRadiusPx) return null;

  // Sight gate (#317): in fog rooms, non-boss enemies acquire only what they can see; a hit (damage aggro) or a
  // taunt tells them where you are. A lost target is chased to its last seen spot for chaseLostGraceMs.
  const sightGate = w.sightGateRoom && e.def.kind !== 'boss';
  let best: BrainHuman | null = null;
  let bestDist = 0;
  let held = false;
  for (const h of w.humans) {
    const p = w.players.get(h.connectionId);
    if (!p || p.fainted) continue;
    const dToEnemy = Math.hypot(h.x - e.x, h.y - e.y);
    const dToHome = Math.hypot(h.x - e.homeX, h.y - e.homeY);
    if (dToEnemy <= aggroRange && dToHome <= leashRange && (!best || dToEnemy < bestDist)) {
      if (sightGate && !damageAggroActive && !w.canSee(e.x, e.y, h.x, h.y)) continue;
      if (p.invulnUntil > now) {
        held = true;
        continue;
      }
      best = h;
      bestDist = dToEnemy;
    }
  }
  if (best && !damageAggroActive && e.def.kind !== 'boss') reason = 'noticed';
  const chased = e.chaseConn ? w.players.get(e.chaseConn) : undefined;
  if (!best && (held || (chased && !chased.fainted && chased.invulnUntil > now))) {
    reason = 'held';
    return null;
  }
  if (!sightGate) return best ? setTarget(best.x, best.y, bestDist, true) : null;

  if (best) {
    const mx = best.x - e.lastSeenX;
    const my = best.y - e.lastSeenY;
    const moved = Math.hypot(mx, my);
    if (e.chaseConn === best.connectionId && moved > 1) {
      e.lastSeenDirX = mx / moved;
      e.lastSeenDirY = my / moved;
    } else if (e.chaseConn !== best.connectionId) {
      // New target: until it moves, search ahead of the enemy's own approach
      const d = Math.hypot(best.x - e.x, best.y - e.y) || 1;
      e.lastSeenDirX = (best.x - e.x) / d;
      e.lastSeenDirY = (best.y - e.y) / d;
    }
    e.chaseConn = best.connectionId;
    e.chaseUntil = now + w.tune.chaseLostGraceMs;
    e.lastSeenX = best.x;
    e.lastSeenY = best.y;
    return setTarget(best.x, best.y, bestDist, damageAggroActive ? w.canSee(e.x, e.y, best.x, best.y) : true);
  }
  if (e.chaseConn && e.chaseUntil > now && !w.players.get(e.chaseConn)?.fainted) {
    // Lost sight: walk to where the target was last seen; no casting blind
    return setTarget(e.lastSeenX, e.lastSeenY, Math.hypot(e.lastSeenX - e.x, e.lastSeenY - e.y), false);
  }
  if (e.chaseConn) reason = 'lost';
  e.chaseConn = null;
  return null;
}
