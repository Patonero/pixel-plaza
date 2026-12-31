import { afterEach, describe, expect, it } from 'vitest';
import { rollCircles } from '../server/deepwaysCircles.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { doorInsidePoint } from '../shared/deepwaysDoors.js';
import { DEEPWAYS_TEMPLATE_MAPS, deepwaysDungeon, useDeepwaysTemplate } from '../shared/deepwaysTemplates.js';
import { clearDungeonArena, getArenaDefinition } from '../shared/world.js';
import { ALL_TRIPLES, DW_KEY, findRoom, setupDeepway } from './deepwaysHarness.js';

// #384: Wisp Circles
const t = COMBAT_TUNING.deepways;
const saved = { ...t };
afterEach(() => {
  Object.assign(t, saved);
  clearDungeonArena(DW_KEY);
});

const circleRooms = () =>
  ALL_TRIPLES.slice(0, 20).flatMap((triple) => {
    const dw = deepwaysDungeon(triple)!;
    return dw.nodes.filter((n) => n.role === 'combat' || n.role === 'ambush').map((n) => ({ dw, n }));
  });

describe('Wisp Circles (#384)', () => {
  it('rolls are deterministic per run seed; ambush rooms use every spot and always hold mobs', () => {
    for (const { dw, n } of circleRooms()) {
      useDeepwaysTemplate(n.templateId);
      const a = rollCircles(dw, n, 'salt');
      expect(rollCircles(deepwaysDungeon(dw.triple)!, n, 'salt')).toEqual(a);
      if (n.role === 'ambush') {
        expect(a.length).toBe(3);
        expect(a.some((c) => c.content === 'mobs')).toBe(true);
      } else expect(a.length).toBe(Math.min(3, t.circlesPerRoom));
    }
  });

  it('spots follow the keywords; contents follow the run salt; treasure rooms have none', () => {
    const rooms = circleRooms();
    let differs = false;
    for (const { dw, n } of rooms) {
      useDeepwaysTemplate(n.templateId);
      const a = rollCircles(dw, n, 'run-a');
      const b = rollCircles(dw, n, 'run-b');
      expect(b.map((c) => c.view)).toEqual(a.map((c) => c.view));
      if (a.some((c, i) => c.content !== b[i]!.content)) differs = true;
    }
    expect(differs).toBe(true);
    const treasure = ALL_TRIPLES.slice(0, 20).flatMap((triple) => {
      const dw = deepwaysDungeon(triple)!;
      return dw.nodes.filter((n) => n.role === 'treasure').map((n) => ({ dw, n }));
    });
    expect(treasure.length).toBeGreaterThan(0);
    for (const { dw, n } of treasure) {
      useDeepwaysTemplate(n.templateId);
      expect(rollCircles(dw, n, 'salt')).toEqual([]);
    }
  });

  it('a circle wakes from its reach, but never from a door arrival or a spawn point', () => {
    for (const id of DEEPWAYS_TEMPLATE_MAPS.keys()) {
      useDeepwaysTemplate(id);
      const def = getArenaDefinition(id);
      const circles = (def.decor ?? []).filter((d) => d.kind === 'wisp-circle');
      const arrivals = [...(def.arena?.playerSpawns ?? []), ...[0, 1, 2, 3].map((s) => doorInsidePoint(def, s))].filter((p) => p !== null);
      for (const c of circles) {
        const wake = (c.params as { radius: number }).radius + t.circleTriggerReachPx;
        for (const p of arrivals) expect(Math.hypot(p.x - c.x, p.y - c.y), id).toBeGreaterThan(wake);
      }
    }
    Object.assign(t, { circleMobsWeight: 1, circleChestWeight: 0, circleChestPerFloor: 0, circleTrappedWeight: 0, circleTrappedPerFloor: 0 });
    const { triple, room } = findRoom('combat');
    const { jump, state, step, standAt } = setupDeepway(triple);
    jump(room.id);
    const c = state().circles![0]!;
    standAt(c.x + c.r + t.circleTriggerReachPx + 2, c.y);
    step();
    expect(state().circles![0]!.state).toBe('idle');
    standAt(c.x + c.r + t.circleTriggerReachPx - 2, c.y);
    step();
    expect(state().circles![0]!.state).toBe('glow');
  });

  it('deeper floors shift the weights', () => {
    Object.assign(t, { circleMobsWeight: 1, circleMobsPerFloor: 0, circleChestWeight: 0, circleChestPerFloor: 1000, circleTrappedWeight: 0, circleTrappedPerFloor: 0 });
    const rooms = circleRooms();
    const contents = (floor: number) => rooms.filter(({ n }) => n.floor === floor && n.role === 'combat').flatMap(({ dw, n }) => (useDeepwaysTemplate(n.templateId), rollCircles(dw, n, 'salt').map((c) => c.content)));
    expect(new Set(contents(0))).toEqual(new Set(['mobs']));
    expect(contents(1).filter((c) => c === 'chest').length).toBeGreaterThan(contents(1).length * 0.9);
  });

  it('a combat room spawns only from its circles: a circle glows, then releases its mobs', () => {
    Object.assign(t, { circleMobsWeight: 1, circleChestWeight: 0, circleChestPerFloor: 0, circleTrappedWeight: 0, circleTrappedPerFloor: 0 });
    const { triple, room } = findRoom('combat');
    const { jump, state, step, standAt, alive, killAll } = setupDeepway(triple);
    jump(room.id);
    // No wave clock: the room is open and empty until a circle wakes
    expect(state().roomState).toBe('CLEARED');
    step(COMBAT_TUNING.dungeonRun.waveDelayMs + 33);
    expect(alive()).toBe(0);
    const c = state().circles![0]!;
    expect(c.state).toBe('idle');
    standAt(c.x, c.y);
    step();
    expect(state().circles![0]!.state).toBe('glow');
    expect(alive()).toBe(0);
    step(t.circleTelegraphMs);
    expect(state().circles![0]!.state).toBe('open');
    expect(alive()).toBeGreaterThan(0);
    // Doors stay open: only an ambush seals
    expect(state().roomState).toBe('CLEARED');
    killAll();
    expect(alive()).toBe(0);
  });

  it('an ambush seals its doors on the first circle and unseals once clear', () => {
    const { triple, room } = findRoom('ambush');
    const { run, jump, state, step, standAt, alive, killAll, walkDoor, node } = setupDeepway(triple);
    jump(room.id);
    // No waves: the room is open until a circle springs
    expect(state().roomState).toBe('CLEARED');
    expect(alive()).toBe(0);
    useDeepwaysTemplate(room.templateId);
    const mobs = (run as unknown as { circles: { content: string }[] }).circles.findIndex((c) => c.content === 'mobs');
    const c = state().circles![mobs]!;
    standAt(c.x, c.y);
    step();
    expect(state().roomState).toBe('LOCKED_COMBAT');
    step(t.circleTelegraphMs);
    expect(alive()).toBeGreaterThan(0);
    const side = [0, 1, 2, 3].find((s) => room.doors & (1 << s))!;
    walkDoor(side);
    expect(node().id).toBe(room.id);
    // Clear: the doors open and the party, still in the door, goes through
    killAll();
    expect(state().roomState).toBe('CLEARED');
    step();
    expect(node().id).not.toBe(room.id);
  });
});
