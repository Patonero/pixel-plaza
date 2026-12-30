import { afterEach, describe, expect, it } from 'vitest';
import { CombatEngine } from '../server/combatEngine.js';
import { planRoomWaves, runRoster } from '../server/dungeonRun.js';
import { DIFFICULTY_MODIFIERS, DUNGEON_DEFS, ENEMY_DEFS } from '../shared/combat.js';
import { COMBAT_TUNING } from '../shared/combatTuning.js';
import { DUNGEON_ZONES } from '../shared/dungeons.js';
import { DEEPWAYS_TEMPLATE_MAPS, deepwaysDungeon, useDeepwaysTemplate } from '../shared/deepwaysTemplates.js';
import { ELEMENT_AFFIXES, ELEMENT_IDS, FAMILIES, FAMILY_IDS, KEYWORDS, deepwaysLevelScale, elementAffixWeights, resolveTraits, type KeywordTriple } from '../shared/keywords.js';
import { generateDungeon } from '../shared/dungeonGenerator.js';
import { clearDungeonArena } from '../shared/world.js';

// #387: level, family and element scaling
const LOW: KeywordTriple = ['ember', 'hollow', 'shallow'];
const HIGH: KeywordTriple = ['ember', 'hollow', 'abyssal'];
const keys: string[] = [];
afterEach(() => keys.splice(0).forEach(clearDungeonArena));

function setup(triple: KeywordTriple) {
  const key = `dungeon:deepways:scale-${triple.join('-')}`;
  keys.push(key);
  const pos = { connectionId: 'c1', userId: 'u1', username: 'P1', x: 600, y: 500, facing: 'down' as const };
  const engine = new CombatEngine({
    roomId: key,
    dungeonConfig: { instanceId: key, dungeonId: 'sunken-crypt', difficulty: 'normal', mode: 'deepways', keywords: triple, unranked: true },
    getHumanPositions: () => [pos],
    moveHuman: (_id, x, y) => Object.assign(pos, { x, y }),
    broadcast: () => {},
    onEnemyDefeatedReward: () => {},
    onDungeonRunEnded: () => {},
    random: () => 0.5,
  });
  engine.addPlayer('c1', 'u1');
  const run = engine.dungeonRun!;
  let t = 1_000;
  run.jumpToNode(run.deepway!.entryId, t);
  engine.tick(33, (t += 33));
  /** One family bruiser beside the player; returns its snapshot */
  const spawnBruiser = () => {
    run.spawnSplit({ x: pos.x, y: pos.y }, 1, t);
    return engine.getSnapshot(t).enemies.find((e) => e.alive && ENEMY_DEFS[e.enemyId]?.archetype === 'bruiser')!;
  };
  /** HP the player loses to the first enemy hit */
  const firstHit = () => {
    const hp = () => engine.getSnapshot(t).players.find((p) => p.id === 'c1' || p.connectionId === 'c1')!.hp;
    const start = hp();
    for (let i = 0; i < 600 && hp() === start; i++) engine.tick(33, (t += 33));
    return start - hp();
  };
  return { engine, run, spawnBruiser, firstHit };
}

describe('Deepways level scaling (#387)', () => {
  const t = COMBAT_TUNING.deepways;

  it('the test triples sit at level 1 and above', () => {
    expect(resolveTraits(LOW)!.level).toBe(t.levelBase);
    expect(resolveTraits(HIGH)!.level).toBeGreaterThan(t.levelBase);
  });

  it('level 1 is x1 and each level adds the knob', () => {
    expect(deepwaysLevelScale(t.levelBase, t.levelHpPerStep)).toBe(1);
    expect(deepwaysLevelScale(t.levelBase + 4, t.levelHpPerStep)).toBeCloseTo(1 + 4 * t.levelHpPerStep);
  });

  it('level 1 enemies have base HP; higher levels scale by levelHpPerStep', () => {
    const base = (id: string) => ENEMY_DEFS[id]!.maxHp * COMBAT_TUNING.global.enemyHpMult * DIFFICULTY_MODIFIERS.normal.hpScale;
    const low = setup(LOW).spawnBruiser();
    expect(low.maxHp).toBe(Math.round(base(low.enemyId)));
    const high = setup(HIGH).spawnBruiser();
    const scale = deepwaysLevelScale(resolveTraits(HIGH)!.level, t.levelHpPerStep);
    expect(high.maxHp).toBe(Math.round(base(high.enemyId) * scale));
  });

  it('higher levels hit harder by levelDmgPerStep', () => {
    const low = setup(LOW);
    low.spawnBruiser();
    const lowHit = low.firstHit();
    const high = setup(HIGH);
    high.spawnBruiser();
    const highHit = high.firstHit();
    expect(lowHit).toBeGreaterThan(0);
    expect(highHit).toBeGreaterThan(lowHit);
    const scale = deepwaysLevelScale(resolveTraits(HIGH)!.level, t.levelDmgPerStep);
    expect(Math.abs(highHit - lowHit * scale)).toBeLessThanOrEqual(1 + scale);
  });
});

describe('Deepways family rosters (#387)', () => {
  it('every family has a full roster of known enemies in the right archetype', () => {
    for (const f of FAMILY_IDS) {
      for (const [arch, ids] of Object.entries(FAMILIES[f].roster)) {
        expect(ids.length, `${f} ${arch}`).toBeGreaterThan(0);
        for (const id of ids) expect(ENEMY_DEFS[id]?.archetype, `${f} ${id}`).toBe(arch);
      }
    }
  });

  it('a Deepway draws its waves from its family roster', () => {
    for (const id of DEEPWAYS_TEMPLATE_MAPS.keys()) useDeepwaysTemplate(id);
    for (const fam of KEYWORDS.filter((k) => k.slot === 'B')) {
      const dw = deepwaysDungeon(['ember', fam.id, 'deep'])!;
      const roster = FAMILIES[fam.family!].roster;
      expect(runRoster(dw)).toBe(roster);
      const allowed = new Set([...Object.values(roster).flat(), DUNGEON_DEFS[dw.spec.dungeonId].bossSpawn.enemyId]);
      const spawned = dw.nodes.flatMap((n) => planRoomWaves(dw, n).flat()).map((s) => s.enemyId);
      expect(spawned.length).toBeGreaterThan(0);
      for (const id of spawned) expect(allowed.has(id), `${fam.id} ${id}`).toBe(true);
    }
  });

  it('a route run keeps its zone roster', () => {
    const g = generateDungeon({ seed: 'scale', generatorVersion: 1, dungeonId: 'sunken-crypt', difficulty: 'normal' });
    expect(runRoster(g)).toBe(DUNGEON_ZONES['sunken-crypt'].roster);
  });
});

describe('Deepways element bias (#387)', () => {
  it('favoured affixes get x elementAffixBias; the rest keep their weight', () => {
    const base = COMBAT_TUNING.dungeonRun.affixes.weights;
    for (const el of ELEMENT_IDS) {
      const w = elementAffixWeights(el, base);
      for (const [a, v] of Object.entries(base)) {
        const fav = ELEMENT_AFFIXES[el].includes(a as never);
        expect(w[a as keyof typeof w], `${el} ${a}`).toBe(fav ? v * COMBAT_TUNING.deepways.elementAffixBias : v);
      }
    }
  });
});
