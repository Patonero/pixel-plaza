import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import {
  COMBAT_ABILITIES,
  ENEMY_DEFS,
  SURGE_BEATS,
  SURGE_EXTRA_BEAT,
  isPointInAbilityShape,
  minWindupMs,
  type AbilityDef,
  type ActiveTelegraphState,
} from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { PLAYER_RADIUS, clearDungeonArena, getRoomSize } from '../shared/world.js';
import { rowOf } from './runHelpers.js';

const KEY = 'dungeon:sunken-crypt:surge-test';
afterEach(() => clearDungeonArena(KEY));
const S = COMBAT_TUNING.dungeonRun.surge;

type Enemy = {
  id: string; alive: boolean; enemyId: string; hp: number; maxHp: number; x: number; y: number; homeX: number; homeY: number;
  phaseIndex: number; stunUntil: number; exposedUntil: Map<string, number>;
  surge: { aimRad: number; beats: string[]; endsAt: number; hit: Set<string> } | null;
};
type Player = { hp: number; maxHp: number; fainted: boolean; dodgeIframeUntil: number };

function setup(players = 1) {
  const positions = Array.from({ length: players }, (_, i) => ({
    connectionId: `c${i + 1}`, userId: `u${i + 1}`, username: `P${i + 1}`, x: 200 + i * 40, y: 160, facing: 'down' as const,
  }));
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: 'CRYPT-SURGE1' },
    getHumanPositions: () => positions,
    moveHuman: () => {},
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  for (const p of positions) engine.addPlayer(p.connectionId, p.userId);
  const internals = engine as unknown as {
    enemies: Map<string, Enemy>;
    players: Map<string, Player>;
    telegraphs: ActiveTelegraphState[];
    applyEnemyHit(e: Enemy, uid: string, cid: string, stance: string, dmg: number, ox: number, oy: number, a: number, kb: number, st: number, crit: boolean, now: number): void;
  };
  engine.dungeonRun!.jumpToRoom(rowOf('boss'), 1_000);
  engine.tick(0, 1_000 + COMBAT_TUNING.dungeonRun.waveDelayMs);
  const boss = [...internals.enemies.values()].find((e) => ENEMY_DEFS[e.enemyId]!.kind === 'boss')!;
  const hit = (dmg: number, now: number) => internals.applyEnemyHit(boss, 'u1', 'c1', 'lantern-blade', dmg, boss.x, boss.y, 0, 0, 0, false, now);
  return { engine, internals, boss, positions, hit };
}

/** Drops the boss into its Surge phase at `now`. */
function enterSurge(boss: Enemy, hit: (d: number, now: number) => void, now: number) {
  const phases = ENEMY_DEFS[boss.enemyId]!.phases;
  const idx = phases.findIndex((p) => p.surge);
  hit(boss.hp - Math.floor(boss.maxHp * phases[idx]!.hpPercentThreshold) + 1, now);
  expect(boss.phaseIndex).toBe(idx);
  expect(boss.surge).not.toBeNull();
}

const windup = (a: AbilityDef) =>
  Math.max(minWindupMs(a, COMBAT_TUNING.enemy.minTelegraphMs), Math.round(a.telegraphMs * COMBAT_TUNING.global.telegraphTimeMult));

describe('Surge (#220)', () => {
  it('the final phase starts one Surge: boss centred and immune, beats on schedule, then normal play', () => {
    const { engine, internals, boss, hit } = setup();
    let now = 5_000;
    boss.x += 120;
    enterSurge(boss, hit, now);
    expect([boss.x, boss.y]).toEqual([boss.homeX, boss.homeY]);
    expect(boss.surge!.beats).toEqual([...SURGE_BEATS]);
    expect(engine.getSnapshot(now).enemies.find((e) => e.id === boss.id)?.surge).toBeDefined();

    const hp = boss.hp;
    hit(500, now + 10);
    expect(boss.hp).toBe(hp);

    const surgeTgs = () => internals.telegraphs.filter((t) => t.surgeOf === boss.id);
    engine.tick(33, (now += S.leadInMs - 10));
    expect(surgeTgs()).toHaveLength(0);
    engine.tick(33, (now += 20));
    expect(surgeTgs()).toHaveLength(COMBAT_ABILITIES[SURGE_BEATS[0]]!.sequence!.length);

    const end = boss.surge!.endsAt;
    for (let t = now; boss.surge && t <= end + 3_000; t += 100) engine.tick(100, (now = t));
    expect(boss.surge).toBeNull();
    expect(surgeTgs()).toHaveLength(0);
  });

  it('a clean dodger gets Exposed and a free poise break; a hit player gets damage and nothing', () => {
    const { engine, internals, boss, positions, hit } = setup(2);
    let now = 5_000;
    enterSurge(boss, hit, now);
    boss.surge!.aimRad = 0;
    // c1 dodges everything; c2 stands on the east spoke of the first beat
    internals.players.get('c1')!.dodgeIframeUntil = Number.MAX_SAFE_INTEGER;
    positions[1]!.x = boss.homeX + 300;
    positions[1]!.y = boss.homeY;
    const p2 = internals.players.get('c2')!;
    const hp2 = p2.hp;
    engine.tick(33, (now += S.leadInMs));
    const spoke = internals.telegraphs.find((t) => t.surgeOf === boss.id && Math.abs(t.aimAngleRad) < 1e-6)!;
    engine.tick(33, (now = spoke.resolvesAt));
    expect(hp2 - p2.hp).toBe(Math.round(p2.maxHp * S.hitMaxHpPct));
    expect(boss.surge!.hit.has('c2')).toBe(true);
    expect(boss.surge!.hit.has('c1')).toBe(false);

    // Keep c2 out of later beats so the test checks the reward rule, not a faint
    positions[1]!.x = 20;
    positions[1]!.y = 20;
    p2.dodgeIframeUntil = Number.MAX_SAFE_INTEGER;
    for (let t = now; boss.surge && t < now + 20_000; t += 100) engine.tick(100, t);
    expect(boss.surge).toBeNull();
    const end = Math.max(...[...boss.exposedUntil.values()]);
    expect(boss.exposedUntil.has('c1')).toBe(true);
    expect(boss.exposedUntil.has('c2')).toBe(false);
    expect(end).toBeGreaterThan(boss.stunUntil);
    expect(boss.stunUntil).toBeGreaterThan(0);
  });

  it(`adds a beat at ${S.extraBeatAtPlayers}+ players`, () => {
    const { boss, hit } = setup(S.extraBeatAtPlayers);
    enterSurge(boss, hit, 5_000);
    expect(boss.surge!.beats).toEqual([...SURGE_BEATS, SURGE_EXTRA_BEAT]);
  });

  it('every instant of the Surge timeline leaves a safe gap and paints at most 55% of the floor', () => {
    const { boss } = setup();
    const { width, height } = getRoomSize(KEY);
    const clearance = (2 * PLAYER_RADIUS + COMBAT_TUNING.dodge.distance) / 2;
    const grid: Array<[number, number]> = [];
    for (let x = PLAYER_RADIUS; x < width - PLAYER_RADIUS; x += 20) for (let y = PLAYER_RADIUS; y < height - PLAYER_RADIUS; y += 20) grid.push([x, y]);
    const beats = [...SURGE_BEATS, SURGE_EXTRA_BEAT];
    for (let aimDeg = 0; aimDeg < 360; aimDeg += 30) {
      const steps = beats.flatMap((id, b) =>
        COMBAT_ABILITIES[id]!.sequence!.map((s) => {
          const a = COMBAT_ABILITIES[s.abilityId]!;
          const start = b * S.beatMs + s.delayMs;
          const aim = ((aimDeg + b * S.beatRotateDeg + (s.angleDeg ?? 0)) * Math.PI) / 180;
          return { a, aim, start, end: start + windup(a) };
        })
      );
      for (const T of new Set(steps.map((s) => s.end))) {
        const resolving = steps.filter((s) => Math.abs(s.end - T) <= 50);
        const painted = steps.filter((s) => s.start <= T && s.end >= T);
        const inside = (s: (typeof steps)[number], x: number, y: number, r: number) =>
          isPointInAbilityShape(s.a, boss.homeX, boss.homeY, s.aim, x, y, r);
        const covered = grid.filter(([x, y]) => painted.some((s) => inside(s, x, y, 0))).length / grid.length;
        expect(covered, `aim ${aimDeg} t ${T}`).toBeLessThanOrEqual(0.55);
        expect(grid.some(([x, y]) => !resolving.some((s) => inside(s, x, y, clearance))), `aim ${aimDeg} t ${T}`).toBe(true);
      }
    }
  });
});
