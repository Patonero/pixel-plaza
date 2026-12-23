import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { BOMB_CONFIG } from '../shared/combat.js';
import {
  PLAYER_RADIUS,
  applyRoomDefinition,
  baselineRoom,
  clearDungeonArena,
  getRoomDefinition,
  hasWalkLine,
  resolveCollisions,
  type RoomDefinition,
} from '../shared/world.js';

const KEY = 'dungeon:sunken-crypt:destructible-test';
const TEMPLATE = 'crypt-intro' as const;
const URN_MELEE = { id: 'urn-melee', x: 500, y: 400 };
const URN_PROJ = { id: 'urn-proj', x: 640, y: 400 };
const URN_BOMB = { id: 'urn-bomb', x: 500, y: 520 };

function installTestArena(): void {
  const base = baselineRoom(TEMPLATE)!;
  const patched: RoomDefinition = {
    ...base,
    decor: [
      ...(base.decor ?? []),
      { id: URN_MELEE.id, kind: 'crypt-urn-cluster', x: URN_MELEE.x, y: URN_MELEE.y, params: {} },
      { id: URN_PROJ.id, kind: 'crypt-urn-cluster', x: URN_PROJ.x, y: URN_PROJ.y, params: {} },
      { id: URN_BOMB.id, kind: 'crypt-urn-cluster', x: URN_BOMB.x, y: URN_BOMB.y, params: {} },
    ],
    obstacles: [
      ...base.obstacles,
      { kind: 'rect', id: URN_MELEE.id, x: URN_MELEE.x, y: URN_MELEE.y, width: 40, height: 40, blocksLoS: false },
      { kind: 'rect', id: URN_PROJ.id, x: URN_PROJ.x, y: URN_PROJ.y, width: 40, height: 40, blocksLoS: false },
      { kind: 'rect', id: URN_BOMB.id, x: URN_BOMB.x, y: URN_BOMB.y, width: 40, height: 40, blocksLoS: false },
    ],
  };
  applyRoomDefinition(patched);
}

afterEach(() => {
  clearDungeonArena(KEY);
  const base = baselineRoom(TEMPLATE);
  if (base) applyRoomDefinition(base);
});

function setup() {
  installTestArena();
  const pos = { connectionId: 'c1', userId: 'u1', username: 'Delver', x: 440, y: 420, facing: 'right' as const };
  const engine = new CombatEngine({
    roomId: KEY,
    dungeonConfig: {
      instanceId: KEY,
      dungeonId: 'sunken-crypt',
      difficulty: 'normal',
      playTemplate: TEMPLATE,
    },
    getHumanPositions: () => [pos],
    moveHuman: (_c, x, y) => {
      pos.x = x;
      pos.y = y;
    },
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
  });
  engine.addPlayer('c1', 'u1');
  return { engine, pos };
}

describe('1-HP destructible clutter (crypt-urn-cluster)', () => {
  it('breaks on melee swing, adds ID to brokenDecorIds, clears collider, and resets on arena swap', () => {
    const { engine, pos } = setup();
    const urnCenter = { x: URN_MELEE.x + 20, y: URN_MELEE.y + 20 };

    // Before breaking: snapshot omits brokenDecorIds and collider blocks movement/walk line
    expect(engine.getSnapshot(1_000).brokenDecorIds).toBeUndefined();
    const blocked = resolveCollisions(urnCenter.x, urnCenter.y, PLAYER_RADIUS, KEY);
    expect(Math.hypot(blocked.x - urnCenter.x, blocked.y - urnCenter.y)).toBeGreaterThan(10);
    expect(hasWalkLine(KEY, { x: URN_MELEE.x - 30, y: urnCenter.y }, { x: URN_MELEE.x + 70, y: urnCenter.y })).toBe(false);

    // Swing sword toward the urn cluster and advance past windup
    pos.x = URN_MELEE.x - 35;
    pos.y = urnCenter.y;
    expect(engine.attackPrimary('c1', urnCenter.x, urnCenter.y, 2_000)).toBe(true);
    engine.tick(150, 2_150);

    // Broken: ID appears in snapshot and collider is cleared
    const snap = engine.getSnapshot(2_150);
    expect(snap.brokenDecorIds).toEqual([URN_MELEE.id]);
    const cleared = resolveCollisions(urnCenter.x, urnCenter.y, PLAYER_RADIUS, KEY);
    expect(cleared.x).toBeCloseTo(urnCenter.x, 1);
    expect(cleared.y).toBeCloseTo(urnCenter.y, 1);
    expect(hasWalkLine(KEY, { x: URN_MELEE.x - 30, y: urnCenter.y }, { x: URN_MELEE.x + 70, y: urnCenter.y })).toBe(true);

    // Room/arena reset clears brokenDecorIds and restores collider
    engine.swapArena(TEMPLATE);
    expect(engine.getSnapshot(3_000).brokenDecorIds).toBeUndefined();
    const restored = resolveCollisions(urnCenter.x, urnCenter.y, PLAYER_RADIUS, KEY);
    expect(Math.hypot(restored.x - urnCenter.x, restored.y - urnCenter.y)).toBeGreaterThan(10);
  });

  it('breaks on player projectile and bomb detonation', () => {
    const { engine, pos } = setup();

    // Switch to Starbow (blaster) and shoot URN_PROJ
    expect(engine.switchStance('c1', 'starbow', 1_000)).toBe(true);
    pos.x = URN_PROJ.x - 80;
    pos.y = URN_PROJ.y + 20;
    expect(engine.attackPrimary('c1', URN_PROJ.x + 20, URN_PROJ.y + 20, 2_000)).toBe(true);
    for (let t = 2_050; t <= 2_300; t += 50) {
      engine.tick(50, t);
    }
    expect(engine.getSnapshot(2_300).brokenDecorIds).toContain(URN_PROJ.id);
    const projCleared = resolveCollisions(URN_PROJ.x + 20, URN_PROJ.y + 20, PLAYER_RADIUS, KEY);
    expect(projCleared.x).toBeCloseTo(URN_PROJ.x + 20, 1);

    // Switch to Hearth Bombs and detonate near URN_BOMB
    engine.setBuild(
      'c1',
      {
        weaponId: 'hearth-staff-starter',
        charmId: 'sunbeam-charm-gear',
        cloakId: 'traveler-cloak',
        build: {
          weapons: ['hearth-mender', 'starbow'],
          abilities: {
            'lantern-blade': ['lunge-strike', null],
            starbow: ['roll-reload', null],
            'hearth-mender': ['healing-mist', null],
            'frost-staff': ['frost-nova', null],
            'ember-axe': ['leap-slam', null],
            'raven-glaive': ['pole-vault', null],
            cindermaw: ['battering-charge', null],
          },
        },
      },
      3_000
    );
    pos.x = URN_BOMB.x - 40;
    pos.y = URN_BOMB.y + 20;
    expect(engine.attackPrimary('c1', URN_BOMB.x + 20, URN_BOMB.y + 20, 4_000)).toBe(true);
    engine.tick(BOMB_CONFIG.fuseMs + 50, 4_000 + BOMB_CONFIG.fuseMs + 50);

    const snap = engine.getSnapshot(4_000 + BOMB_CONFIG.fuseMs + 50);
    expect(snap.brokenDecorIds).toContain(URN_BOMB.id);
    expect(getRoomDefinition(KEY).decor?.some((d) => d.id === URN_BOMB.id)).toBe(true);
    const bombCleared = resolveCollisions(URN_BOMB.x + 20, URN_BOMB.y + 20, PLAYER_RADIUS, KEY);
    expect(bombCleared.x).toBeCloseTo(URN_BOMB.x + 20, 1);
  });
});
