import { describe, expect, it } from 'vitest';
import { ADD_CATEGORIES, ADD_ENTRIES, searchEntries } from '../client/editor/addCatalog.js';
import { ADDABLE_KINDS } from '../client/editor/objectPalette.js';
import { DECOR_KIND_IDS } from '../shared/decor.js';
import { ROOM_MAPS } from '../shared/maps/index.js';
import { MapFile, MapObjectSchema, PROP_KINDS } from '../shared/mapSchema.js';

// #337 Add dialog catalog
const map = MapFile.parse(ROOM_MAPS.find((m) => m.id === 'sunbeam-plaza'));
const ids = (q: string, n: number) => searchEntries(ADD_ENTRIES, q).slice(0, n).map((e) => e.id);

describe('Add dialog catalog (#337)', () => {
  it('lists every object kind, prop type and decor kind once, each in a known category', () => {
    const keys = ADD_ENTRIES.map((e) => e.id);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of ADDABLE_KINDS) if (k !== 'prop' && k !== 'decor') expect(keys).toContain(k);
    for (const p of PROP_KINDS) expect(keys).toContain(`prop:${p}`);
    for (const d of DECOR_KIND_IDS) expect(keys).toContain(`decor:${d}`);
    const cats = new Set(ADD_CATEGORIES.map((c) => c.id));
    for (const e of ADD_ENTRIES) expect(cats.has(e.category)).toBe(true);
  });

  it('every entry creates a schema-valid object at the given point with a free id', () => {
    const taken = new Set(map.objects.map((o) => o.id));
    for (const e of ADD_ENTRIES) {
      const o = MapObjectSchema.parse(e.create(map, 300, 200));
      expect(taken.has(o.id)).toBe(false);
      if (e.id.startsWith('prop:')) expect(o).toMatchObject({ kind: 'prop', propKind: e.id.slice(5) });
    }
  });

  it('search ranks synonyms and prefixes first', () => {
    expect(ids('wall', 10)).toEqual(expect.arrayContaining(['obstacle-rect', 'decor:obsidian-slab']));
    expect(ids('pillar', 4)).toEqual(expect.arrayContaining(['decor:crypt-pillar', 'decor:grove-pillar']));
    expect(ids('light', 3)).toContain('light');
    expect(ids('armory', 1)).toEqual(['prop:armory']);
    expect(ids('dung gate', 1)).toEqual(['prop:dungeon_gate']);
    expect(searchEntries(ADD_ENTRIES, 'zzqx')).toEqual([]);
    expect(searchEntries(ADD_ENTRIES, '  ')).toHaveLength(ADD_ENTRIES.length);
  });
});
