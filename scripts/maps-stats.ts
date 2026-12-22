// Seeded batch stats per arena template (#256): `npm run maps:stats [-- --runs 1000 --difficulty normal]`.
// Generates whole dungeons from fixed seeds, plans every room's waves, and reports per template:
// share of runs it appears in, runs where it repeats, mobs per visit, and its most common enemies; then sight coverage.
import { planRoomWaves } from '../server/dungeonRun.js';
import { DIFFICULTY_IDS, DUNGEON_IDS, type DifficultyId } from '../shared/combat.js';
import { GENERATOR_VERSION, createDungeonSeed, generateDungeon } from '../shared/dungeonGenerator.js';
import { canSee } from '../shared/los.js';
import { createStream } from '../shared/prng.js';
import { DUNGEON_ROOM_DEFINITIONS, clearDungeonArena, syncDungeonArena } from '../shared/world.js';

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const runs = Math.max(1, Math.min(100_000, Number(arg('runs', '1000')) || 1000));
const difficulty = arg('difficulty', 'normal') as DifficultyId;
if (!DIFFICULTY_IDS.includes(difficulty)) throw new Error(`difficulty must be one of ${DIFFICULTY_IDS.join(', ')}`);

interface TemplateStats {
  runsWith: number;
  runsRepeated: number;
  visits: number;
  mobs: number;
  enemies: Map<string, number>;
}

for (const dungeonId of DUNGEON_IDS) {
  const rng = createStream('maps-stats', dungeonId);
  const stats = new Map<string, TemplateStats>();
  for (let r = 0; r < runs; r++) {
    const g = generateDungeon({ seed: createDungeonSeed(dungeonId, rng), generatorVersion: GENERATOR_VERSION, dungeonId, difficulty });
    const seen = new Map<string, number>();
    for (const node of g.nodes) {
      const s = stats.get(node.templateId) ?? { runsWith: 0, runsRepeated: 0, visits: 0, mobs: 0, enemies: new Map() };
      stats.set(node.templateId, s);
      seen.set(node.templateId, (seen.get(node.templateId) ?? 0) + 1);
      s.visits++;
      for (const spawn of planRoomWaves(g, node).flat()) {
        s.mobs++;
        s.enemies.set(spawn.enemyId, (s.enemies.get(spawn.enemyId) ?? 0) + 1);
      }
    }
    for (const [id, count] of seen) {
      const s = stats.get(id)!;
      s.runsWith++;
      if (count > 1) s.runsRepeated++;
    }
  }

  console.log(`\n${dungeonId} (${difficulty}, ${runs} runs, generator v${GENERATOR_VERSION})`);
  const pct = (n: number) => `${((100 * n) / runs).toFixed(1)}%`.padStart(7);
  console.log(`${'template'.padEnd(18)}${'in runs'.padStart(8)}${'repeats'.padStart(8)}${'visits/run'.padStart(11)}${'mobs/visit'.padStart(11)}  top enemies`);
  for (const [id, s] of [...stats].sort((a, b) => a[0].localeCompare(b[0]))) {
    const top = [...s.enemies].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([e, n]) => `${e} ${((100 * n) / Math.max(1, s.mobs)).toFixed(0)}%`);
    console.log(
      `${id.padEnd(18)}${pct(s.runsWith).padStart(8)}${pct(s.runsRepeated).padStart(8)}${(s.visits / runs).toFixed(2).padStart(11)}${(s.mobs / Math.max(1, s.visits)).toFixed(2).padStart(11)}  ${top.join(', ')}`
    );
  }
}

// Sight coverage (#317): per arena, share of (player spawn, enemy zone sample) pairs with no clear sight line,
// locked room, cracked wall intact. High = fog and the sight gate change the room the most.
{
  const key = 'dungeon:stats:sight';
  console.log(`\nsight (player spawns x enemy zone grid, room locked)`);
  console.log(`${'template'.padEnd(18)}${'blocked'.padStart(8)}`);
  for (const id of Object.keys(DUNGEON_ROOM_DEFINITIONS).sort()) {
    const arena = DUNGEON_ROOM_DEFINITIONS[id as keyof typeof DUNGEON_ROOM_DEFINITIONS].arena;
    if (!arena || arena.enemyZones.length === 0) continue;
    syncDungeonArena({ instanceId: key, arenaId: id as never, lifecycle: 'ACTIVE', roomState: 'LOCKED_COMBAT', roomKind: 'combat', lightingPreset: 'act1', wallHitsLeft: 1 });
    let pairs = 0;
    let blocked = 0;
    for (const p of arena.playerSpawns) {
      for (const z of arena.enemyZones) {
        for (let gx = 0.1; gx < 1; gx += 0.2) {
          for (let gy = 0.1; gy < 1; gy += 0.2) {
            pairs++;
            if (!canSee(key, p.x, p.y, z.x + z.width * gx, z.y + z.height * gy)) blocked++;
          }
        }
      }
    }
    clearDungeonArena(key);
    console.log(`${id.padEnd(18)}${`${((100 * blocked) / Math.max(1, pairs)).toFixed(1)}%`.padStart(8)}`);
  }
}
