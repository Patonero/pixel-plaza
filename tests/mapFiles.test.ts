import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLUB_DECOR_SLOTS } from '../shared/clubs.js';
import { MapFile, loadMap, stringifyMap } from '../shared/mapSchema.js';
import { ROOM_MAPS } from '../shared/maps/index.js';
import { CLUB_LOUNGE_ROOM_DEFINITION, DUNGEON_ARENA_IDS, ROOM_DEFINITIONS, ROOM_IDS } from '../shared/world.js';

const DIR = new URL('../shared/maps/', import.meta.url);
const files = readdirSync(DIR).filter((f) => f.endsWith('.json'));

describe('room map files (#245)', () => {
  it('every file is canonical: parse then stringify gives the same text', () => {
    for (const f of files) {
      const text = readFileSync(new URL(f, DIR), 'utf8').replace(/\r\n/g, '\n');
      expect(stringifyMap(MapFile.parse(JSON.parse(text))), f).toBe(text);
      expect(f).toBe(`${JSON.parse(text).id}.json`);
    }
  });

  it('every room id has a map and every map is registered', () => {
    expect(ROOM_MAPS).toHaveLength(files.length);
    expect(files.sort()).toEqual([...ROOM_IDS, ...DUNGEON_ARENA_IDS, 'club-lounge'].map((id) => `${id}.json`).sort());
  });

  it('portals target real rooms', () => {
    for (const def of Object.values(ROOM_DEFINITIONS)) for (const p of def.portals) expect(ROOM_IDS, `${def.id}/${p.id}`).toContain(p.targetRoomId);
  });

  it('rejects duplicate ids, unknown keys and a missing spawn', () => {
    const base = JSON.parse(readFileSync(new URL('crypt-elite.json', DIR), 'utf8'));
    const dup = { ...base, objects: [...base.objects, base.objects[1]] };
    expect(() => loadMap(dup)).toThrow(/duplicate object id/);
    expect(() => loadMap({ ...base, extra: 1 })).toThrow(/crypt-elite/);
    expect(() => loadMap({ ...base, objects: base.objects.filter((o: { kind: string }) => o.kind !== 'spawn') })).toThrow(/spawn/);
  });

  // shortcut: slot positions live in clubs.ts and in the lounge map; merge when decor becomes data (#254)
  it('club decor slots match the lounge map props', () => {
    for (const slot of CLUB_DECOR_SLOTS) {
      const prop = CLUB_LOUNGE_ROOM_DEFINITION.props.find((p) => p.id === slot.id);
      expect(prop, slot.id).toMatchObject({ kind: 'club_decor_slot', label: slot.label, x: slot.x, y: slot.y });
    }
  });
});
