// Enemy AI state machine (#330). Picks the target and records the AI state; movement and casting read the result.
// Overrides (stun/freeze, surge, knockback) skip this call, so they pause the brain without resetting it.
import type { EnemyAiState } from '../shared/combat.js';

/** Within this distance of home an enemy without a target counts as idle (regen, rescale). */
export const HOME_EPSILON = 4;

export interface BrainEnemy {
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  def: { kind: string; aggroRange: number; leashRange: number };
  aggroUntil: number;
  tauntUntil: number;
  tauntedBy: string | null;
  /** Chase state data: target connection, memory expiry, last seen spot (#317) */
  chaseConn: string | null;
  chaseUntil: number;
  lastSeenX: number;
  lastSeenY: number;
  aiState: EnemyAiState;
  stateAt: number;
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
  players: ReadonlyMap<string, { fainted: boolean }>;
  /** Fog room with an active run; bosses are exempt */
  sightGateRoom: boolean;
  canSee: (ax: number, ay: number, bx: number, by: number) => boolean;
  chaseMemoryMs: number;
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

/** Updates the enemy's AI state and returns its target (a shared object), or null. */
export function thinkEnemy(e: BrainEnemy, w: BrainWorld): BrainTarget | null {
  const t = pickTarget(e, w);
  if (t) setAiState(e, 'chase', w.now);
  else setAiState(e, Math.hypot(e.x - e.homeX, e.y - e.homeY) > HOME_EPSILON ? 'return' : 'idle', w.now);
  return t;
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
  const aggroRange = damageAggroActive ? Math.max(e.def.aggroRange, e.def.leashRange) : e.def.aggroRange;
  const leashRange = damageAggroActive ? e.def.leashRange + 140 : e.def.leashRange;
  const distHome = Math.hypot(e.x - e.homeX, e.y - e.homeY);
  if (distHome > leashRange) return null;

  const taunter = e.tauntUntil > now && e.tauntedBy ? w.posByConn.get(e.tauntedBy) : undefined;
  if (taunter && !w.players.get(taunter.connectionId)?.fainted) {
    return setTarget(taunter.x, taunter.y, Math.hypot(taunter.x - e.x, taunter.y - e.y), true);
  }

  // Sight gate (#317): in fog rooms, non-boss enemies acquire only what they can see; a hit (damage aggro) or a
  // taunt tells them where you are. A lost target is chased to its last seen spot for chaseMemoryMs.
  const sightGate = w.sightGateRoom && e.def.kind !== 'boss';
  let best: BrainHuman | null = null;
  let bestDist = 0;
  for (const h of w.humans) {
    const p = w.players.get(h.connectionId);
    if (!p || p.fainted) continue;
    const dToEnemy = Math.hypot(h.x - e.x, h.y - e.y);
    const dToHome = Math.hypot(h.x - e.homeX, h.y - e.homeY);
    if (dToEnemy <= aggroRange && dToHome <= leashRange && (!best || dToEnemy < bestDist)) {
      if (sightGate && !damageAggroActive && !w.canSee(e.x, e.y, h.x, h.y)) continue;
      best = h;
      bestDist = dToEnemy;
    }
  }
  if (!sightGate) return best ? setTarget(best.x, best.y, bestDist, true) : null;

  if (best) {
    e.chaseConn = best.connectionId;
    e.chaseUntil = now + w.chaseMemoryMs;
    e.lastSeenX = best.x;
    e.lastSeenY = best.y;
    return setTarget(best.x, best.y, bestDist, damageAggroActive ? w.canSee(e.x, e.y, best.x, best.y) : true);
  }
  if (e.chaseConn && e.chaseUntil > now && !w.players.get(e.chaseConn)?.fainted) {
    // Lost sight: walk to where the target was last seen; no casting blind
    return setTarget(e.lastSeenX, e.lastSeenY, Math.hypot(e.lastSeenX - e.x, e.lastSeenY - e.y), false);
  }
  e.chaseConn = null;
  return null;
}
