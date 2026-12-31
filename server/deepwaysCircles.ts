/** Deepways Wisp Circles (#384): spots from the room template, seeded contents, and the pack a circle releases. */
import type { WispCircleView } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import type { DeepwaysDungeon, DeepwaysRoomNode } from '../shared/deepwaysGenerator.js';
import { ENCOUNTERS } from '../shared/dungeons.js';
import { FAMILIES } from '../shared/keywords.js';
import { createStream, pickDistinct, pickOne, pickWeighted } from '../shared/prng.js';
import { getArenaDefinition, resolveCollisions } from '../shared/world.js';
import type { PlannedSpawn } from './dungeonRun.js';

export type CircleContent = 'mobs' | 'chest' | 'trapped';

export interface WispCircle {
  /** The wire view; the run sends this object as is */
  view: WispCircleView;
  content: CircleContent;
  /** Server clock: when a glowing circle releases */
  releaseAt: number;
}

/** Circle packs alert as one, apart from template packs (indices 0..n) */
const CIRCLE_PACK_BASE = 100;

/**
 * The room's circles and what each holds. Spots come from the run seed (layout); contents also take the run's salt,
 * so a chest spot cannot be learned per keyword triple. Rolled once per room per run, so revisits match.
 */
export function rollCircles(dw: DeepwaysDungeon, room: DeepwaysRoomNode, salt: string): WispCircle[] {
  const t = COMBAT_TUNING.deepways;
  // A treasure room's circles would roll mobs with no encounter to release
  if (room.role === 'treasure') return [];
  const spots = (getArenaDefinition(room.templateId).decor ?? []).filter((d) => d.kind === 'wisp-circle');
  if (spots.length === 0) return [];
  const rng = createStream(dw.spec.seed, `circles|${room.id}`);
  const ambush = room.role === 'ambush';
  const used = ambush ? spots : pickDistinct(rng, spots, Math.round(t.circlesPerRoom));
  const f = room.floor;
  const weights: [CircleContent, number][] = [
    ['mobs', t.circleMobsWeight + f * t.circleMobsPerFloor],
    ['chest', t.circleChestWeight + f * t.circleChestPerFloor],
    ['trapped', t.circleTrappedWeight + f * t.circleTrappedPerFloor],
  ];
  const contentRng = createStream(`${dw.spec.seed}|${salt}`, `circle-content|${room.id}`);
  const circles = used.map(
    (d): WispCircle => ({
      view: { x: d.x, y: d.y, r: (d.params as { radius: number }).radius, state: 'idle' },
      content: pickWeighted(contentRng, weights, (w) => w[1])[0],
      releaseAt: 0,
    })
  );
  // An ambush always springs
  if (ambush && circles.length > 0 && !circles.some((c) => c.content === 'mobs')) circles[0]!.content = 'mobs';
  return circles;
}

/** Circle `index`'s pack: one wave of the room's encounter in turn, from the family roster, around the circle. */
export function planCircleMobs(dw: DeepwaysDungeon, room: DeepwaysRoomNode, index: number, at: WispCircleView): PlannedSpawn[] {
  const waves = room.encounterId ? (ENCOUNTERS[room.encounterId]?.waves ?? []) : [];
  if (waves.length === 0) return [];
  const roster = FAMILIES[dw.traits.family].roster;
  const rng = createStream(dw.spec.seed, `circle-mobs|${room.id}|${index}`);
  const spread = COMBAT_TUNING.deepways.circleSpreadPx;
  const out: PlannedSpawn[] = [];
  for (const slot of waves[index % waves.length]!) {
    const pool = roster[slot.archetype];
    for (let i = 0; i < slot.count && pool.length > 0; i++) {
      const enemyId = pickOne(rng, pool);
      const a = rng() * Math.PI * 2;
      const d = spread * (0.5 + 0.5 * rng());
      const p = resolveCollisions(at.x + Math.cos(a) * d, at.y + Math.sin(a) * d, COMBAT_TUNING.deepways.circleSpawnRadiusPx, room.templateId);
      out.push({ enemyId, x: Math.round(p.x), y: Math.round(p.y), pack: CIRCLE_PACK_BASE + index });
    }
  }
  return out;
}
