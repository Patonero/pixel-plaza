import { describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { HOME_EPSILON, thinkEnemy, type BrainEnemy, type BrainWorld } from '../server/enemyBrain.js';

// #330 enemy AI state machine: transition table and overrides; #332 alerted pause and pack alert
const ALERT = 300;
function brain(over: Partial<BrainEnemy> = {}): BrainEnemy {
  return {
    x: 0, y: 0, homeX: 0, homeY: 0,
    def: { kind: 'critter', archetype: 'elite', radius: 16, aggroRange: 200, leashRange: 400 },
    aggroUntil: 0, lastHitAt: 0, tauntUntil: 0, tauntedBy: null,
    chaseConn: null, chaseUntil: 0, lastSeenX: 0, lastSeenY: 0, lastSeenDirX: 0, lastSeenDirY: 0, searchIdx: 0,
    aiState: 'idle', stateAt: 0, calmAt: -10_000, pendingAlertAt: 0,
    ...over,
  };
}

function world(hx: number, hy: number, over: Partial<BrainWorld> = {}): BrainWorld & { hero: { connectionId: string; x: number; y: number } } {
  const hero = { connectionId: 'c1', x: hx, y: hy };
  return {
    now: 1_000,
    humans: [hero],
    posByConn: new Map([['c1', hero]]),
    players: new Map([['c1', { fainted: false }]]),
    sightGateRoom: false,
    canSee: () => true,
    tune: { alertMs: { swarmer: ALERT, bruiser: ALERT, ranged: ALERT, disruptor: ALERT, elite: ALERT }, realertCooldownMs: 3_000, loseSightMul: 1.25, chaseLostGraceMs: 2_000, searchMs: 6_000, searchPoints: 3, searchSpreadPx: 60, reaggroHomeRadiusPx: 80 },
    hero,
    ...over,
  };
}

describe('enemy brain (#330)', () => {
  it('idle -> alerted (no target for alertMs) -> chase when a player enters aggro range; stateAt marks each entry', () => {
    const e = brain();
    const w = world(300, 0);
    expect(thinkEnemy(e, w)).toBeNull();
    expect(e.aiState).toBe('idle');
    w.hero.x = 150;
    w.now = 1_500;
    expect(thinkEnemy(e, w)).toBeNull();
    expect(e).toMatchObject({ aiState: 'alerted', stateAt: 1_500 });
    w.now = 1_500 + ALERT - 1;
    expect(thinkEnemy(e, w)).toBeNull();
    w.now = 1_500 + ALERT;
    expect(thinkEnemy(e, w)).toMatchObject({ x: 150, y: 0, dist: 150, canCast: true });
    expect(e).toMatchObject({ aiState: 'chase', stateAt: 1_500 + ALERT });
    w.now += 100;
    thinkEnemy(e, w);
    expect(e.stateAt).toBe(1_500 + ALERT);
  });

  it('alerted -> idle when the target is gone by the end of the pause', () => {
    const e = brain();
    const w = world(150, 0);
    thinkEnemy(e, w);
    expect(e.aiState).toBe('alerted');
    w.hero.x = 900;
    w.now += ALERT;
    expect(thinkEnemy(e, w)).toBeNull();
    expect(e.aiState).toBe('idle');
  });

  it('a hit or a taunt skips or cuts the pause; bosses and a re-notice inside the cooldown never pause', () => {
    const w = world(150, 0);
    const hit = brain();
    thinkEnemy(hit, w);
    hit.lastHitAt = w.now + 10;
    hit.aggroUntil = w.now + 5_000;
    w.now += 50;
    expect(thinkEnemy(hit, w)).not.toBeNull();
    expect(hit.aiState).toBe('chase');
    expect(thinkEnemy(brain({ aggroUntil: w.now + 5_000 }), w)).not.toBeNull();
    expect(thinkEnemy(brain({ def: { kind: 'boss', archetype: 'elite', radius: 16, aggroRange: 200, leashRange: 400 } }), w)).not.toBeNull();
    expect(thinkEnemy(brain({ calmAt: w.now - 1_000 }), w)).not.toBeNull();
    // Chase -> calm stamps calmAt, so stepping back into range at once does not flash "!" again
    const leash = brain({ aiState: 'chase' });
    w.hero.x = 900;
    thinkEnemy(leash, w);
    expect(leash.calmAt).toBe(w.now);
    w.hero.x = 150;
    w.now += 500;
    expect(thinkEnemy(leash, w)).not.toBeNull();
  });

  it('a pack alert lands at pendingAlertAt: pause, then chase without needing sight', () => {
    const e = brain({ pendingAlertAt: 1_200 });
    const w = world(350, 0, { sightGateRoom: true, canSee: () => false });
    expect(thinkEnemy(e, w)).toBeNull();
    expect(e.aiState).toBe('idle');
    w.now = 1_200;
    expect(thinkEnemy(e, w)).toBeNull();
    expect(e).toMatchObject({ aiState: 'alerted', pendingAlertAt: 0 });
    w.now = 1_200 + ALERT;
    expect(thinkEnemy(e, w)).toMatchObject({ dist: 350 });
    expect(e.aiState).toBe('chase');
  });

  it('chase -> return past the leash -> idle at home', () => {
    const e = brain({ x: 450, aiState: 'chase' });
    const w = world(500, 0);
    expect(thinkEnemy(e, w)).toBeNull();
    expect(e.aiState).toBe('return');
    e.x = HOME_EPSILON - 1;
    thinkEnemy(e, w);
    expect(e.aiState).toBe('idle');
  });

  it('damage aggro chases from beyond aggro range, and through walls in fog', () => {
    const e = brain({ aggroUntil: 5_000 });
    const w = world(350, 0, { sightGateRoom: true, canSee: () => false });
    expect(thinkEnemy(e, w)).toMatchObject({ dist: 350, canCast: false });
    expect(e.aiState).toBe('chase');
  });

  it('fog: unseen players are ignored; a lost target is chased to its last seen spot, then dropped', () => {
    const e = brain();
    let visible = false;
    const w = world(100, 0, { sightGateRoom: true, canSee: () => visible });
    expect(thinkEnemy(e, w)).toBeNull();
    visible = true;
    thinkEnemy(e, w);
    w.now += ALERT;
    thinkEnemy(e, w);
    expect(e).toMatchObject({ aiState: 'chase', chaseConn: 'c1', lastSeenX: 100 });
    visible = false;
    w.hero.x = 120;
    w.now = 2_000;
    expect(thinkEnemy(e, w)).toMatchObject({ x: 100, canCast: false });
    // Grace (chaseLostGraceMs 2000 from the last sighting) runs out: search, never casting
    w.now = 3_500;
    expect(thinkEnemy(e, w)).toMatchObject({ canCast: false });
    expect(e).toMatchObject({ aiState: 'search', chaseConn: null, stateAt: 3_500 });
    w.now = 3_500 + 6_000;
    expect(thinkEnemy(e, w)).toBeNull();
    expect(e.aiState).toBe('idle'); // it never left home in this table test
  });

  it('search: points spread along the last heading; sight resumes the chase with no pause', () => {
    const e = brain({ aiState: 'search', stateAt: 1_000, lastSeenX: 100, lastSeenY: 0, lastSeenDirX: 1, lastSeenDirY: 0 });
    let visible = false;
    const w = world(400, 0, { sightGateRoom: true, canSee: () => visible });
    expect(thinkEnemy(e, w)).toMatchObject({ x: 160, y: 0, canCast: false });
    e.x = 160; // arrived: the next point
    expect(thinkEnemy(e, w)).toMatchObject({ x: 220 });
    e.x = 225; // at the second point: on to the last one, which it then holds
    expect(thinkEnemy(e, w)).toMatchObject({ x: 280 });
    e.x = 280;
    expect(thinkEnemy(e, w)).toMatchObject({ x: 280 });
    visible = true;
    expect(thinkEnemy(e, w)).toMatchObject({ x: 400, canCast: true });
    expect(e.aiState).toBe('chase');
  });

  it('a chaser keeps its target to aggroRange x loseSightMul; a returner ignores players until near home', () => {
    const chaser = brain({ aiState: 'chase' });
    const w = world(240, 0);
    expect(thinkEnemy(chaser, w)).not.toBeNull();
    expect(thinkEnemy(brain(), w)).toBeNull();
    const back = brain({ aiState: 'return', x: 150 });
    w.hero.x = 160;
    expect(thinkEnemy(back, w)).toBeNull();
    expect(back.aiState).toBe('return');
    back.x = 60;
    thinkEnemy(back, w);
    expect(back.aiState).toBe('alerted');
    const hit = brain({ aiState: 'return', x: 150, aggroUntil: 5_000 });
    expect(thinkEnemy(hit, w)).not.toBeNull();
  });

  it('an immune player is untargetable: others are picked, else a chaser holds without going home (#258)', () => {
    const e = brain({ aiState: 'chase' });
    const w = world(100, 0);
    const players = new Map([['c1', { fainted: false, invulnUntil: 2_000 }]]);
    w.players = players;
    expect(thinkEnemy(e, w)).toBeNull();
    expect(e.aiState).toBe('chase');
    const other = { connectionId: 'c2', x: 150, y: 0 };
    w.humans = [w.hero, other];
    players.set('c2', { fainted: false, invulnUntil: 0 });
    expect(thinkEnemy(e, w)).toMatchObject({ x: 150 });
    w.humans = [w.hero];
    w.now = 2_000;
    expect(thinkEnemy(e, w)).toMatchObject({ x: 100 });
    // An idle enemy does not even notice an immune player
    const calm = brain();
    players.set('c1', { fainted: false, invulnUntil: 9_000 });
    expect(thinkEnemy(calm, w)).toBeNull();
    expect(calm.aiState).toBe('idle');
  });

  it('bosses ignore the sight gate; a taunt forces the target', () => {
    const w = world(100, 0, { sightGateRoom: true, canSee: () => false });
    expect(thinkEnemy(brain({ def: { kind: 'boss', archetype: 'elite', radius: 16, aggroRange: 200, leashRange: 400 } }), w)).not.toBeNull();
    const far = { connectionId: 'c2', x: 0, y: 380 };
    w.posByConn = new Map([['c2', far]]);
    w.players = new Map([['c1', { fainted: false }], ['c2', { fainted: false }]]);
    expect(thinkEnemy(brain({ tauntUntil: 5_000, tauntedBy: 'c2' }), w)).toMatchObject({ x: 0, y: 380 });
  });

  it('a stun pauses the brain without resetting the state; the snapshot carries it', () => {
    const pos = { connectionId: 'c1', userId: 'u1', username: 'Hero', x: 0, y: 0, facing: 'down' as const };
    const engine = new CombatEngine({
      roomId: 'lantern-grove',
      getHumanPositions: () => [pos],
      moveHuman: () => {},
      broadcast: () => {},
      onEnemyDefeatedReward: () => {},
    });
    engine.addPlayer('c1', 'u1');
    const internals = engine as unknown as { enemies: Map<string, BrainEnemy & { id: string; stunUntil: number }> };
    const enemy = [...internals.enemies.values()][0]!;
    pos.x = enemy.x + 60;
    pos.y = enemy.y;
    engine.tick(33, 1_000);
    expect(enemy.aiState).toBe('alerted');
    const chaseAt = 1_000 + COMBAT_TUNING.enemy.alertMs.elite + 500;
    engine.tick(33, chaseAt);
    expect(enemy.aiState).toBe('chase');
    enemy.stunUntil = 3_000;
    enemy.x += 50;
    pos.x = enemy.x + 5_000;
    engine.tick(33, chaseAt + 100);
    expect(enemy).toMatchObject({ aiState: 'chase', stateAt: chaseAt });
    expect(engine.getSnapshot().enemies.find((s) => s.id === enemy.id)).toMatchObject({ aiState: 'chase', stateAt: chaseAt });
    engine.tick(33, 3_100);
    expect(enemy.aiState).toBe('return');
  });

  it('engine: nothing moves or casts during the pause; chase alerts calm neighbours in a stagger', () => {
    const pos = { connectionId: 'c1', userId: 'u1', username: 'Hero', x: 0, y: 0, facing: 'down' as const };
    const engine = new CombatEngine({
      roomId: 'lantern-grove',
      getHumanPositions: () => [pos],
      moveHuman: () => {},
      broadcast: () => {},
      onEnemyDefeatedReward: () => {},
    });
    engine.addPlayer('c1', 'u1');
    type E = BrainEnemy & { id: string; def: BrainEnemy['def'] };
    const internals = engine as unknown as { enemies: Map<string, E> };
    const [a, b, c] = [...internals.enemies.values()] as [E, E, E];
    // b and c stand next to a, out of the player's range
    b.x = b.homeX = a.x + 70;
    b.y = b.homeY = a.y;
    c.x = c.homeX = a.x - 70;
    c.y = c.homeY = a.y;
    for (const e of internals.enemies.values()) if (e !== a && e !== b && e !== c) internals.enemies.delete(e.id);
    pos.x = a.x;
    pos.y = a.y + a.def.aggroRange - 10;
    b.def = { ...b.def, aggroRange: 1 };
    c.def = { ...c.def, aggroRange: 1 };
    engine.tick(33, 1_000);
    expect(a.aiState).toBe('alerted');
    const ax = a.x;
    const alertMs = COMBAT_TUNING.enemy.alertMs[a.def.archetype];
    for (let now = 1_033; now < 1_000 + alertMs; now += 33) engine.tick(33, now);
    expect(a.x).toBe(ax);
    expect(engine.getSnapshot().telegraphs.some((t) => t.casterId === a.id)).toBe(false);
    engine.tick(33, 1_000 + alertMs);
    expect(a.aiState).toBe('chase');
    const { packAlertDelayMs, packAlertStaggerMs } = COMBAT_TUNING.enemy;
    const due = [b.pendingAlertAt, c.pendingAlertAt].sort((x, y) => x - y);
    expect(due).toEqual([1_000 + alertMs + packAlertDelayMs, 1_000 + alertMs + packAlertDelayMs + packAlertStaggerMs]);
  });
});
