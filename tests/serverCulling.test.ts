import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import type { ActiveTelegraphState, CombatVfxEvent } from '../shared/combat.js';
import { COMBAT_TUNING, applyTuningOverrides } from '../shared/combatTuning.js';
import { canSee, isPointInPartyVision } from '../shared/los.js';
import type { ServerMessage } from '../shared/protocol.js';
import { clearDungeonArena, getDungeonArena, syncDungeonArena } from '../shared/world.js';
import { mapPoint } from './mapPoint.js';
import { jumpToKind } from './runHelpers.js';

// #318 server-side vision culling (Phase 2, anti-cheat)
const KEY = 'dungeon:sunken-crypt:cull-test';
afterEach(() => {
  clearDungeonArena(KEY);
  applyTuningOverrides({ 'tuning.dungeonRun.visibility.enabledInDungeons': 1 });
});

interface EnemyInternal {
  id: string;
  x: number;
  y: number;
  alive: boolean;
  revealUntil: number;
}

interface EngineInternals {
  enemies: Map<string, EnemyInternal>;
  telegraphs: ActiveTelegraphState[];
  spawnEnemy(spawn: { spawnId: string; enemyId: string; x: number; y: number }, now: number): void;
  pushVfx(event: Omit<CombatVfxEvent, 'id' | 'timestamp'>, now: number): void;
  flushBroadcasts(now: number, forceState: boolean): void;
}

// The CRYPT-ROSTER seed's first combat node is crypt-hall-b: gallery pillar at (600, 430)
function setup(px: number, py: number, ex = 600, ey = 350) {
  const pos = { connectionId: 'c1', userId: 'u1', username: 'Hero', x: px, y: py, facing: 'down' as const };
  const broadcasts: ServerMessage[] = [];
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: { instanceId: KEY, dungeonId: 'sunken-crypt', difficulty: 'normal', seed: 'CRYPT-ROSTER' },
    getHumanPositions: () => [pos],
    moveHuman: () => {},
    broadcast: (msg) => broadcasts.push(msg),
    onEnemyDefeatedReward: () => {},
  });
  engine.addPlayer('c1', 'u1');
  jumpToKind(engine.dungeonRun!, 'combat', 1_000);
  expect(getDungeonArena(KEY)?.arenaId).toBe('crypt-hall-b');
  const internals = engine as unknown as EngineInternals;
  internals.enemies.clear();
  internals.telegraphs.length = 0;
  internals.spawnEnemy({ spawnId: 'probe', enemyId: 'crypt-skitter', x: ex, y: ey }, 1_000);
  broadcasts.length = 0;
  return { engine, pos, enemy: internals.enemies.get('probe')!, internals, broadcasts };
}

describe('isPointInPartyVision (#318)', () => {
  it('supports stride-4 [x, y, downed, bonusRadiusPx] with padPx, downed glow, and map lights', () => {
    syncDungeonArena({
      instanceId: KEY,
      arenaId: 'crypt-hall-b',
      lifecycle: 'ACTIVE',
      roomState: 'LOCKED_COMBAT',
      roomKind: 'combat',
      lightingPreset: 'act1',
    });
    const p = mapPoint('crypt-hall-b', 'gallery-pillar');
    const r = COMBAT_TUNING.dungeonRun.visibility.playerVisionRadiusPx;

    // Behind pillar: blocked even with bonus radius / padPx
    expect(isPointInPartyVision(KEY, p.x, p.y + 100, [p.x, p.y - 120, 0, 50], 32)).toBe(false);
    // Clear sight, just beyond base radius, within bonusRadiusPx + padPx
    expect(isPointInPartyVision(KEY, p.x + r + 20, p.y - 120, [p.x, p.y - 120, 0, 0], 0)).toBe(false);
    expect(isPointInPartyVision(KEY, p.x + r + 20, p.y - 120, [p.x, p.y - 120, 0, 0], 32)).toBe(true);
    expect(isPointInPartyVision(KEY, p.x + r + 50, p.y - 120, [p.x, p.y - 120, 0, 60], 0)).toBe(true);

    // Downed viewer sees within downedRevealRadiusPx + padPx through walls
    const downR = COMBAT_TUNING.dungeonRun.visibility.downedRevealRadiusPx;
    expect(isPointInPartyVision(KEY, p.x, p.y - 120 + downR + 20, [p.x, p.y - 120, 1, 0], 0)).toBe(false);
    expect(isPointInPartyVision(KEY, p.x, p.y - 120 + downR + 20, [p.x, p.y - 120, 1, 0], 32)).toBe(true);
  });
});

describe('server-side vision culling (#318)', () => {
  it('withholds an unseen enemy behind a wall and lingers for 500ms after losing sight', () => {
    // Player starts behind pillar: enemy never seen -> withheld immediately
    const { engine, pos } = setup(600, 520, 600, 350);
    expect(canSee(KEY, 600, 520, 600, 350)).toBe(false);
    expect(engine.getSnapshot(1_000).enemies.map((e) => e.id)).not.toContain('probe');

    // Step into clear sight -> immediately sent
    pos.x = 680;
    pos.y = 420;
    expect(canSee(KEY, pos.x, pos.y, 600, 350)).toBe(true);
    expect(engine.getSnapshot(2_000).enemies.map((e) => e.id)).toContain('probe');

    // Duck back behind the pillar -> stays visible during the 500ms linger window
    pos.x = 600;
    pos.y = 520;
    expect(engine.getSnapshot(2_200).enemies.map((e) => e.id)).toContain('probe');
    expect(engine.getSnapshot(2_499).enemies.map((e) => e.id)).toContain('probe');

    // Once >= 500ms have passed out of sight -> withheld
    expect(engine.getSnapshot(2_500).enemies.map((e) => e.id)).not.toContain('probe');
  });

  it('sends a hidden enemy immediately when revealUntil > now or when dead', () => {
    const { engine, enemy } = setup(600, 520, 600, 350);
    expect(engine.getSnapshot(1_000).enemies).toHaveLength(0);

    enemy.revealUntil = 1_500;
    expect(engine.getSnapshot(1_200).enemies.map((e) => e.id)).toContain('probe');

    // After revealUntil expires + 500ms linger -> hidden again
    expect(engine.getSnapshot(1_700).enemies).toHaveLength(0);

    // Dead enemies are always sent
    enemy.alive = false;
    expect(engine.getSnapshot(1_800).enemies.map((e) => e.id)).toContain('probe');
  });

  it('applies +32px vision padding and 250ms velocity look-ahead (clamped to 90px)', () => {
    const r = COMBAT_TUNING.dungeonRun.visibility.playerVisionRadiusPx;
    // Place player and enemy along open horizontal line y = 260 (clear of pillars)
    const { engine, pos, enemy } = setup(200, 260, 200 + r + 20, 260);
    expect(canSee(KEY, pos.x, pos.y, enemy.x, enemy.y)).toBe(true);

    // Distance is r + 20 <= r + 32 -> sent via +32px padding
    expect(engine.getSnapshot(1_000).enemies.map((e) => e.id)).toContain('probe');

    // Move enemy to r + 80 (outside r + 32) -> after 500ms linger, withheld while stationary
    enemy.x = 200 + r + 80;
    expect(engine.getSnapshot(1_600).enemies).toHaveLength(0);

    // Move player right at 300 px/s (+15px over 50ms -> 250ms look-ahead = +75px -> reaches 215 + 75 + r + 32 = r + 322 > enemy.x)
    pos.x = 215;
    expect(engine.getSnapshot(1_650).enemies.map((e) => e.id)).toContain('probe');

    // Teleport test: enemy way out at r + 200, huge velocity jump clamped to 90px look-ahead
    enemy.x = 215 + r + 200;
    expect(engine.getSnapshot(2_200).enemies).toHaveLength(0);
    pos.x = 265; // +50px in 10ms = 5000 px/s, unclamped look-ahead would be 1250px, clamped to 90px -> 265 + 90 + r + 32 = 387 + r < 415 + r
    expect(engine.getSnapshot(2_210).enemies).toHaveLength(0);
  });

  it('withholds telegraphs and combat_vfx owned by culled enemies while keeping player/env ones', () => {
    const { engine, internals, broadcasts } = setup(600, 520, 600, 350);

    internals.telegraphs.push(
      {
        id: 'tg-enemy',
        abilityId: 'test',
        casterId: 'probe',
        casterIsEnemy: true,
        shape: 'circle',
        originX: 600,
        originY: 350,
        aimAngleRad: 0,
        range: 100,
        radius: 40,
        startedAt: 1_000,
        resolvesAt: 2_000,
        visual: 'slam',
      },
      {
        id: 'tg-env',
        abilityId: 'test',
        casterId: 'env:hazard-1',
        casterIsEnemy: true,
        shape: 'circle',
        originX: 600,
        originY: 520,
        aimAngleRad: 0,
        range: 100,
        radius: 40,
        startedAt: 1_000,
        resolvesAt: 2_000,
        visual: 'slam',
      },
      {
        id: 'tg-player',
        abilityId: 'test',
        casterId: 'c1',
        casterIsEnemy: false,
        shape: 'circle',
        originX: 600,
        originY: 520,
        aimAngleRad: 0,
        range: 100,
        radius: 40,
        startedAt: 1_000,
        resolvesAt: 2_000,
        visual: 'slam',
      }
    );

    const snap = engine.getSnapshot(1_000);
    expect(snap.enemies).toHaveLength(0);
    expect(snap.telegraphs.map((t) => t.id)).toEqual(['tg-env', 'tg-player']);

    // VFX filtering
    internals.pushVfx({ kind: 'cast', x: 600, y: 350, casterId: 'probe' }, 1_050);
    internals.pushVfx({ kind: 'cast', x: 600, y: 520, casterId: 'c1' }, 1_050);
    internals.pushVfx({ kind: 'heal', x: 600, y: 520 }, 1_050);
    internals.flushBroadcasts(1_050, false);

    const vfxMsg = broadcasts.find((m) => m.type === 'combat_vfx');
    expect(vfxMsg && vfxMsg.type === 'combat_vfx' ? vfxMsg.events.length : 0).toBe(2);
    if (vfxMsg && vfxMsg.type === 'combat_vfx') {
      expect(vfxMsg.events.some((e) => e.casterId === 'probe')).toBe(false);
    }
  });

  it('never culls when visibility.enabledInDungeons === 0', () => {
    applyTuningOverrides({ 'tuning.dungeonRun.visibility.enabledInDungeons': 0 });
    const { engine } = setup(600, 520, 600, 350);
    expect(canSee(KEY, 600, 520, 600, 350)).toBe(false);
    expect(engine.getSnapshot(1_000).enemies.map((e) => e.id)).toContain('probe');
  });
});
