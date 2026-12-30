import { describe, expect, it } from 'vitest';
import { COMBAT_TUNING } from '../shared/combatTuning';
import { ENCOUNTERS } from '../shared/dungeons';
import {
  DEEPWAYS_ROLES,
  DOOR_E,
  DOOR_N,
  DOOR_S,
  DOOR_W,
  deepwaysRoomCount,
  generateDeepway,
  generateDeepwaysFloor,
  type DeepwaysFloor,
  type DeepwaysRole,
  type DeepwaysTemplate,
} from '../shared/deepwaysGenerator';
import { KEYWORDS, resolveTraits, type KeywordTriple } from '../shared/keywords';

const t = COMBAT_TUNING.deepways;
const ALL = DOOR_N | DOOR_E | DOOR_S | DOOR_W;

// Fake pool until #383: generic 4-door templates per role, plus Hollow-only rooms with fewer doors
const POOL: DeepwaysTemplate[] = [
  ...DEEPWAYS_ROLES.flatMap((role) =>
    Array.from({ length: role === 'combat' || role === 'ambush' ? 8 : 3 }, (_, i) => ({ id: `gen-${role}-${i}`, doors: ALL, roles: [role], families: [] }))
  ),
  { id: 'hollow-hall-ns', doors: DOOR_N | DOOR_S, roles: ['combat', 'ambush'], families: ['hollow'] },
  { id: 'hollow-hall-ew', doors: DOOR_E | DOOR_W, roles: ['combat', 'ambush'], families: ['hollow'] },
  { id: 'hollow-vault', doors: ALL, roles: ['treasure'], families: ['hollow'] },
];
const TEMPLATE_BY_ID = new Map(POOL.map((p) => [p.id, p]));

const bySlot = (slot: string) => KEYWORDS.filter((k) => k.slot === slot).map((k) => k.id);
const TRIPLES: KeywordTriple[] = bySlot('A').flatMap((a) => bySlot('B').flatMap((b) => bySlot('C').map((c) => [a, b, c] as const)));
const DIRS = [
  [DOOR_N, 0, -1],
  [DOOR_E, 1, 0],
  [DOOR_S, 0, 1],
  [DOOR_W, -1, 0],
] as const;

const GLYPH: Record<DeepwaysRole, string> = { start: 'S', combat: 'C', ambush: 'A', treasure: 'T', rest: 'R', stairs: '>', idol: 'I' };
function ascii(floor: DeepwaysFloor): string {
  const xs = floor.rooms.map((r) => r.x);
  const ys = floor.rooms.map((r) => r.y);
  const lines: string[] = [];
  for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
    let line = '';
    for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
      const room = floor.rooms.find((r) => r.x === x && r.y === y);
      line += room ? GLYPH[room.role] : '.';
    }
    lines.push(line);
  }
  return lines.join('\n');
}

function checkFloor(floor: DeepwaysFloor, f: number, floors: number): void {
  const rooms = floor.rooms;
  const at = new Map(rooms.map((r) => [`${r.x},${r.y}`, r]));
  const byId = new Map(rooms.map((r) => [r.id, r]));
  // Plain asserts: expect() per room is too slow for 2000 seeds
  const ok = (cond: unknown, what: string) => {
    if (!cond) throw new Error(`floor ${f} ${what}\n${ascii(floor)}`);
  };
  ok(rooms.length === deepwaysRoomCount(f), 'room count');
  ok(at.size === rooms.length, 'one room per cell');
  // Door masks match neighbours, and `next` on the floor is exactly those neighbours
  for (const r of rooms) {
    let sameFloor = 0;
    for (const [bit, dx, dy] of DIRS) {
      const n = at.get(`${r.x + dx},${r.y + dy}`);
      ok(Boolean(r.doors & bit) === Boolean(n), `${r.id} mask`);
      if (n) ok(r.next.includes(n.id), `${r.id} next`);
    }
    for (const id of r.next) if (byId.has(id)) sameFloor++;
    ok(sameFloor === DIRS.filter(([bit]) => r.doors & bit).length, `${r.id} next count`);
    ok(r.row === f, `${r.id} row`);
    const tpl = TEMPLATE_BY_ID.get(r.templateId)!;
    ok(tpl.roles.includes(r.role) && (tpl.doors & r.doors) === r.doors, `${r.id} template`);
    ok(!r.encounterId || ENCOUNTERS[r.encounterId], `${r.id} encounter`);
  }
  // Connected; exit reachable at least exitMinDoors away
  const dist = new Map([[floor.startId, 0]]);
  const queue = [floor.startId];
  while (queue.length) {
    const id = queue.shift()!;
    for (const n of byId.get(id)!.next) if (byId.has(n) && !dist.has(n)) (dist.set(n, dist.get(id)! + 1), queue.push(n));
  }
  ok(dist.size === rooms.length, 'connected');
  ok(dist.get(floor.exitId)! >= Math.min(t.exitMinDoors, rooms.length - 1), 'exit distance');
  // One exit; idol only on the last floor
  const last = f === floors - 1;
  const exits = rooms.filter((r) => r.role === 'stairs' || r.role === 'idol');
  ok(exits.length === 1 && exits[0]!.id === floor.exitId, 'one exit');
  ok(exits[0]!.role === (last ? 'idol' : 'stairs'), 'idol on last floor only');
  ok(last || exits[0]!.next.includes(`${f + 1}.0`), 'stairs link down');
  ok(byId.get(floor.startId)!.role === 'start' && rooms.filter((r) => r.role === 'start').length === 1, 'one start');
  // Path rules: no long fight streak; treasure only on off-path dead ends
  const path = new Set<string>();
  for (let id = floor.exitId; ; ) {
    path.add(id);
    if (id === floor.startId) break;
    id = byId.get(id)!.next.find((n) => dist.get(n) === dist.get(id)! - 1)!;
  }
  let streak = 0;
  for (const id of [...path].reverse()) {
    const role = byId.get(id)!.role;
    streak = role === 'combat' || role === 'ambush' ? streak + 1 : 0;
    ok(streak <= t.maxFightStreak, 'fight streak');
  }
  const treasure = rooms.filter((r) => r.role === 'treasure');
  ok(treasure.length <= t.treasurePerFloor, 'treasure count');
  for (const r of treasure) ok(!path.has(r.id) && r.doors && (r.doors & (r.doors - 1)) === 0, 'treasure off-path dead end');
  // Pool is big enough here, so no template repeats on a floor
  ok(new Set(rooms.map((r) => r.templateId)).size === rooms.length, 'template repeat');
}

describe('Deepways floor generator (#381)', () => {
  it('keeps the floor invariants over 2000+ seeds', () => {
    let floorsChecked = 0;
    for (let i = 0; i < 2000; i++) {
      const traits = resolveTraits(TRIPLES[i % TRIPLES.length]!)!;
      for (let f = 0; f < traits.floors; f++) {
        checkFloor(generateDeepwaysFloor(`seed-${i}`, traits, f, POOL), f, traits.floors);
        floorsChecked++;
      }
    }
    expect(floorsChecked).toBeGreaterThan(2000 * t.floorsBase);
  });

  it('rooms per floor grow with the floor; low levels stay at 4-7 rooms', () => {
    expect(deepwaysRoomCount(0)).toBe(t.roomsBase);
    expect(deepwaysRoomCount(1)).toBe(t.roomsBase + t.roomsPerFloor);
    const shallow = generateDeepway(['ember', 'hollow', 'shallow'], POOL)!;
    for (const f of shallow.floors) {
      expect(f.rooms.length).toBeGreaterThanOrEqual(4);
      expect(f.rooms.length).toBeLessThanOrEqual(7);
    }
  });

  it('is deterministic, also when floors are generated out of order', () => {
    const triple = ['gloam', 'restless', 'abyssal'] as const;
    const a = generateDeepway(triple, POOL)!;
    expect(generateDeepway(triple, POOL)).toEqual(a);
    const reversed = [...a.floors.keys()].reverse().map((f) => generateDeepwaysFloor(a.spec.seed, a.traits, f, POOL));
    expect(reversed.reverse()).toEqual(a.floors);
    expect(generateDeepwaysFloor(a.spec.seed, a.traits, 2, POOL)).toEqual(a.floors[2]);
  });

  it('fits the GeneratedDungeon shape the runner reads', () => {
    const d = generateDeepway(['tidal', 'ironbound', 'deep'], POOL)!;
    expect(d.nodes).toHaveLength(d.floors.reduce((n, f) => n + f.rooms.length, 0));
    expect(d.entryId).toBe('0.0');
    expect(d.nodes.find((n) => n.id === d.bossId)!.role).toBe('idol');
    expect(d.nodes.find((n) => n.id === d.bossId)!.kind).toBe('boss');
    expect(new Set(d.nodes.map((n) => n.id)).size).toBe(d.nodes.length);
    expect(d.spec.seed).toMatch(/^[0-9a-f]{8}$/);
    for (const n of d.nodes) for (const id of n.next) expect(d.nodes.some((m) => m.id === id)).toBe(true);
    expect(generateDeepway(['deep', 'tidal', 'ironbound'], POOL)).toBeNull();
  });

  it('prefers family templates and falls back to generic ones', () => {
    const hollow = generateDeepway(['ember', 'hollow', 'abyssal'], POOL)!;
    const thorned = generateDeepway(['ember', 'thorned', 'abyssal'], POOL)!;
    expect(hollow.nodes.some((n) => n.templateId.startsWith('hollow-'))).toBe(true);
    expect(thorned.nodes.every((n) => n.templateId.startsWith('gen-'))).toBe(true);
    const tiny: DeepwaysTemplate[] = DEEPWAYS_ROLES.map((role) => ({ id: `one-${role}`, doors: ALL, roles: [role], families: [] }));
    const d = generateDeepway(['ember', 'hollow', 'abyssal'], tiny)!;
    expect(d.nodes.every((n) => n.templateId === `one-${n.role}`)).toBe(true);
    expect(() => generateDeepway(['ember', 'hollow', 'abyssal'], tiny.slice(1))).toThrow(/no template/);
  });

  it('golden floors for fixed triples', () => {
    const map = (triple: KeywordTriple) => generateDeepway(triple, POOL)!.floors.map(ascii).join('\n\n');
    expect(map(['ember', 'hollow', 'shallow'])).toMatchInlineSnapshot(`
      ">C.
      .ST

      T..
      CS.
      .C>

      .CI
      .S.
      AC.
      .T."
    `);
    expect(map(['verdant', 'thorned', 'deep'])).toMatchInlineSnapshot(`
      ".>
      SC
      .T

      C..
      SA>
      .T.

      .C>
      CS.
      .C.
      .T.

      C...
      CS..
      .CCI
      .T.."
    `);
    expect(map(['gloam', 'skittering', 'abyssal'])).toMatchInlineSnapshot(`
      "TS.
      .C>

      .ST
      CC.
      .>.

      RCA
      C.S
      >..

      .C..
      RCA.
      >.ST

      RI.
      C..
      A..
      SA.
      .CT"
    `);
  });
});
