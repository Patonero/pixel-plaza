import { describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { HOME_EPSILON, thinkEnemy, type BrainEnemy, type BrainWorld } from '../server/enemyBrain.js';

// #330 enemy AI state machine: transition table and overrides
function brain(over: Partial<BrainEnemy> = {}): BrainEnemy {
  return {
    x: 0, y: 0, homeX: 0, homeY: 0,
    def: { kind: 'normal', aggroRange: 200, leashRange: 400 },
    aggroUntil: 0, tauntUntil: 0, tauntedBy: null,
    chaseConn: null, chaseUntil: 0, lastSeenX: 0, lastSeenY: 0,
    aiState: 'idle', stateAt: 0,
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
    chaseMemoryMs: 2_000,
    hero,
    ...over,
  };
}

describe('enemy brain (#330)', () => {
  it('idle -> chase when a player enters aggro range; stateAt marks the entry', () => {
    const e = brain();
    const w = world(300, 0);
    expect(thinkEnemy(e, w)).toBeNull();
    expect(e.aiState).toBe('idle');
    w.hero.x = 150;
    w.now = 1_500;
    expect(thinkEnemy(e, w)).toMatchObject({ x: 150, y: 0, dist: 150, canCast: true });
    expect(e).toMatchObject({ aiState: 'chase', stateAt: 1_500 });
    w.now = 1_600;
    thinkEnemy(e, w);
    expect(e.stateAt).toBe(1_500);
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
    expect(e).toMatchObject({ aiState: 'chase', chaseConn: 'c1', lastSeenX: 100 });
    visible = false;
    w.hero.x = 120;
    w.now = 2_000;
    expect(thinkEnemy(e, w)).toMatchObject({ x: 100, canCast: false });
    w.now = 3_500;
    expect(thinkEnemy(e, w)).toBeNull();
    expect(e.chaseConn).toBeNull();
  });

  it('bosses ignore the sight gate; a taunt forces the target', () => {
    const w = world(100, 0, { sightGateRoom: true, canSee: () => false });
    expect(thinkEnemy(brain({ def: { kind: 'boss', aggroRange: 200, leashRange: 400 } }), w)).not.toBeNull();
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
    expect(enemy.aiState).toBe('chase');
    enemy.stunUntil = 3_000;
    enemy.x += 50;
    pos.x = enemy.x + 5_000;
    engine.tick(33, 1_100);
    expect(enemy).toMatchObject({ aiState: 'chase', stateAt: 1_000 });
    expect(engine.getSnapshot().enemies.find((s) => s.id === enemy.id)).toMatchObject({ aiState: 'chase', stateAt: 1_000 });
    engine.tick(33, 3_100);
    expect(enemy.aiState).toBe('return');
  });
});
