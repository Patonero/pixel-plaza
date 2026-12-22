import { afterEach, describe, expect, it } from 'vitest';
import { planRoomWaves } from '../server/dungeonRun.js';
import { ENEMY_DEFS } from '../shared/combat.js';
import { GENERATOR_VERSION, generateDungeon, type GeneratedDungeon } from '../shared/dungeonGenerator.js';
import { DUNGEON_ZONES, ENCOUNTERS } from '../shared/dungeons.js';
import { mulberry32, pickOne, pickWeighted } from '../shared/prng.js';
import { DUNGEON_ROOM_DEFINITIONS, applyRoomDefinition, type RoomDefinition } from '../shared/world.js';

// Weighted spawn regions (#256)
describe('spawn regions', () => {
  const restore: RoomDefinition[] = [];
  afterEach(() => {
    for (const def of restore.splice(0)) applyRoomDefinition(def);
  });

  it('pickWeighted with equal weights draws exactly like pickOne', () => {
    const items = ['a', 'b', 'c', 'd', 'e'];
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 500; i++) expect(pickWeighted(a, items, () => 3)).toBe(pickOne(b, items));
  });

  it('a zone weight steers spawns and a zone table replaces the roster pick for its archetype', () => {
    // A fight room on a pack-free arena with two or more enemy zones
    let found: { g: GeneratedDungeon; nodeId: string } | null = null;
    for (let s = 0; s < 400 && !found; s++) {
      const g = generateDungeon({ seed: `ZONES${s}`, generatorVersion: GENERATOR_VERSION, dungeonId: 'sunken-crypt', difficulty: 'normal' });
      const node = g.nodes.find((n) => {
        const arena = DUNGEON_ROOM_DEFINITIONS[n.templateId].arena;
        return n.encounterId && !ENCOUNTERS[n.encounterId]!.boss && arena && !arena.packs && arena.enemyZones.length >= 2;
      });
      if (node) found = { g, nodeId: node.id };
    }
    expect(found).not.toBeNull();
    const { g, nodeId } = found!;
    const node = g.nodes.find((n) => n.id === nodeId)!;
    const def = DUNGEON_ROOM_DEFINITIONS[node.templateId];
    restore.push(def);
    const arena = def.arena!;
    const heavy = arena.enemyZones[0]!;
    const roster = DUNGEON_ZONES['sunken-crypt'].roster;
    const archetype = (Object.keys(roster) as (keyof typeof roster)[]).find((k) => roster[k].length > 0)!;
    const forced = Object.keys(ENEMY_DEFS).find((id) => ENEMY_DEFS[id as keyof typeof ENEMY_DEFS].archetype === archetype)!;
    applyRoomDefinition({
      ...def,
      arena: {
        ...arena,
        enemyZones: arena.enemyZones.map((z, i) => (i === 0 ? { ...z, weight: 1000, table: { [forced]: 1 } } : { ...z, weight: 0.01 })),
      },
    });

    const spawns = planRoomWaves(g, node).flat();
    expect(spawns.length).toBeGreaterThan(0);
    const inHeavy = spawns.filter((s) => s.x >= heavy.x && s.x <= heavy.x + heavy.width && s.y >= heavy.y && s.y <= heavy.y + heavy.height);
    expect(inHeavy.length).toBe(spawns.length);
    for (const s of spawns) {
      if (ENEMY_DEFS[s.enemyId as keyof typeof ENEMY_DEFS].archetype === archetype) expect(s.enemyId).toBe(forced);
    }
  });
});
