import { describe, expect, it } from 'vitest';
import { generateDeepwaysFloor } from '../shared/deepwaysGenerator.js';
import { DEEPWAYS_TEMPLATE_MAPS, DEEPWAYS_TEMPLATES } from '../shared/deepwaysTemplates.js';
import { CRYPT_TEMPLATE_ENTRIES } from '../shared/deepwaysTemplatesCrypt.js';
import { KEYWORDS, resolveTraits } from '../shared/keywords.js';
import { lintMap } from '../shared/mapLint.js';

// #383: hand-authored crypt rooms in the real pool
const ids = CRYPT_TEMPLATE_ENTRIES.map((e) => (e.map as { id: string }).id);

describe('Deepways crypt templates (#383)', () => {
  it('every authored room is in the pool and passes map lint (lint shuts every door, so it covers all masks)', () => {
    for (const id of ids) {
      const map = DEEPWAYS_TEMPLATE_MAPS.get(id);
      expect(map, id).toBeDefined();
      expect(lintMap(map!).filter((i) => i.severity !== 'warning'), id).toEqual([]);
      expect(map!.width === 1200 && map!.height === 800, id).toBe(true);
    }
    const stairs = DEEPWAYS_TEMPLATE_MAPS.get('dw-crypt-stair-arches')!;
    expect(stairs.objects.filter((o) => o.kind === 'exit-gate' && !o.side)).toHaveLength(1);
    expect(DEEPWAYS_TEMPLATE_MAPS.get('dw-crypt-idol-altar')!.objects.some((o) => o.kind === 'decor' && o.decorKind === 'crypt-sunken-altar')).toBe(true);
  });

  it('the generator never throws over 2000 seeds and places every authored room', () => {
    const slot = (s: string) => KEYWORDS.filter((k) => k.slot === s).map((k) => k.id);
    const triples = slot('A').flatMap((a) => slot('B').flatMap((b) => slot('C').map((c) => [a, b, c])));
    const used = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const traits = resolveTraits(triples[i % triples.length]!)!;
      for (let f = 0; f < traits.floors; f++) for (const r of generateDeepwaysFloor(`seed-${i}`, traits, f, DEEPWAYS_TEMPLATES).rooms) used.add(r.templateId);
    }
    expect(ids.filter((id) => !used.has(id))).toEqual([]);
  });
});
