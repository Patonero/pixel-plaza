import { DECOR_KINDS, decorBlocksLoS, decorLight, isDestructibleDecor, type DecorKind } from '@shared/decor';
import { PROP_KINDS, type MapFile, type MapObject } from '@shared/mapSchema';
import { DECOR_DRAW, decorBounds } from '../world/decor';
import { LAYERS, layerOf, type LayerId } from './mapGeometry';
import { ADDABLE_KINDS, freeId, newDecor, newObject } from './objectPalette';

/**
 * Everything the Add dialog (#337) can place: each object kind, each prop type and each decor kind,
 * with a category for the sidebar and tags for search.
 */
export type DecorTheme = 'common' | 'plaza' | 'grove' | 'harbor' | 'library' | 'rooftop' | 'market' | 'crypt' | 'sanctum' | 'club';

export const DECOR_THEMES: readonly { id: DecorTheme; label: string }[] = [
  { id: 'common', label: 'Common' },
  { id: 'plaza', label: 'Plaza' },
  { id: 'grove', label: 'Grove' },
  { id: 'harbor', label: 'Harbor' },
  { id: 'library', label: 'Library' },
  { id: 'rooftop', label: 'Rooftop' },
  { id: 'market', label: 'Market' },
  { id: 'crypt', label: 'Crypt' },
  { id: 'sanctum', label: 'Sanctum' },
  { id: 'club', label: 'Club' },
];

/** One line per decor kind: a new kind fails typecheck until it gets a theme here. Tags are search synonyms. */
const DECOR_META: { [K in DecorKind]: [DecorTheme, string?] } = {
  'tint-rect': ['common', 'floor colour area'],
  'path-segment': ['common', 'road floor'],
  'curve-path': ['common', 'road floor'],
  boulder: ['common', 'rock stone'],
  lantern: ['plaza', 'light lamp'],
  tree: ['plaza', 'plant'],
  bench: ['plaza', 'seat'],
  'flower-bed': ['plaza', 'plant garden'],
  fence: ['plaza', 'wall barrier'],
  'cobble-circle': ['plaza', 'floor'],
  fountain: ['plaza', 'water'],
  'garden-bench': ['plaza', 'seat'],
  'petal-cluster': ['plaza', 'flower'],
  'cedar-planter': ['plaza', 'plant'],
  'sakura-tree': ['plaza', 'tree plant cherry'],
  'reflection-pool': ['plaza', 'water'],
  'arcade-carpet': ['plaza', 'floor rug'],
  'arcade-cabinet': ['plaza', 'game machine'],
  glade: ['grove', 'floor clearing'],
  'stone-ring': ['grove', 'circle'],
  'stepping-stone': ['grove', 'path floor'],
  'grove-pillar': ['grove', 'column'],
  'lantern-tree': ['grove', 'tree light'],
  willow: ['grove', 'tree plant'],
  pond: ['grove', 'water'],
  'wildflower-scatter': ['grove', 'flower plant'],
  'wildflower-patch': ['grove', 'flower plant'],
  'picnic-blanket': ['grove', 'rug'],
  campfire: ['grove', 'fire light'],
  'log-seat': ['grove', 'seat bench'],
  'wood-deck': ['harbor', 'floor pier'],
  lighthouse: ['harbor', 'tower light'],
  crates: ['harbor', 'boxes'],
  'tide-bell': ['harbor', 'bell'],
  mooring: ['harbor', 'post rope'],
  'reading-rug': ['library', 'rug floor'],
  fireplace: ['library', 'fire hearth'],
  bookshelf: ['library', 'shelf books wall'],
  'study-desk': ['library', 'table'],
  'tea-counter': ['library', 'bar table'],
  'museum-case': ['library', 'display'],
  'dj-console': ['rooftop', 'music'],
  'skyline-sofa': ['rooftop', 'seat couch'],
  'neon-bar': ['rooftop', 'counter'],
  telescope: ['rooftop', 'stars'],
  'awning-counter': ['market', 'stall shop'],
  'bistro-table': ['market', 'table cafe'],
  'market-stall': ['market', 'shop'],
  'vend-mat': ['market', 'rug shop'],
  'notice-board': ['market', 'sign board'],
  'crypt-pillar': ['crypt', 'column'],
  'rubble-block': ['crypt', 'wall rock'],
  'crypt-ruined-wall': ['crypt', 'wall low cover masonry'],
  'crypt-gatepost-arch': ['crypt', 'gate arch iron choke wall sconce'],
  'crypt-ossuary-wall': ['crypt', 'wall skull bones catacomb'],
  'crypt-sunken-altar': ['crypt', 'altar centerpiece rune'],
  'crypt-wall-sconce': ['crypt', 'light lantern lamp fog'],
  'crypt-urn-cluster': ['crypt', 'urn pot crate breakable clutter'],
  'crypt-wall-post': ['crypt', 'pillar corner buttress wall cap'],
  'crypt-iron-grate': ['crypt', 'bars portcullis fence see-through'],
  'crypt-sarcophagus': ['crypt', 'tomb coffin low cover'],
  'crypt-brazier': ['crypt', 'fire light lantern fog'],
  'crypt-rubble-pile': ['crypt', 'rock debris low cover'],
  'wisp-circle': ['crypt', 'deepways trigger rune ambush chest'],
  'rune-well': ['sanctum', 'circle magic'],
  obelisk: ['sanctum', 'pillar column'],
  'obsidian-slab': ['sanctum', 'wall block'],
  'club-side-table': ['club', 'table'],
  armchair: ['club', 'seat chair'],
  pouf: ['club', 'seat'],
  'club-jukebox': ['club', 'music'],
};

type ObjectKind = Exclude<(typeof ADDABLE_KINDS)[number], 'prop' | 'decor'>;
const KIND_META: { [K in ObjectKind]: [string, string, string] } = {
  zone: ['Zone', 'area region label', 'Named area'],
  'obstacle-circle': ['Circle collider', 'pillar column round obstacle', 'Blocks movement'],
  'obstacle-rect': ['Rect collider', 'wall block obstacle', 'Blocks movement'],
  portal: ['Portal', 'door exit travel', 'Leads to another room'],
  'player-spawn': ['Player spawn', 'start', 'Dungeon arrival point'],
  'enemy-zone': ['Enemy zone', 'spawn region monster', 'Enemies spawn inside'],
  'exit-gate': ['Exit gate', 'door', 'Opens when the room clears'],
  pack: ['Enemy pack', 'group ambush trigger', 'Wakes when a player enters its trigger'],
  light: ['Light', 'lamp glow fog', 'Lights the dark; reveals fog'],
  merchant: ['Merchant', 'shop vendor', 'Dungeon shop spot'],
  'cracked-wall': ['Cracked wall', 'secret loot breakable', 'Breakable wall with loot'],
  npc: ['NPC', 'character person', 'Talking character'],
  'mob-spawn': ['Mob spawn', 'enemy monster', 'Overworld enemy'],
};

export interface AddEntry {
  /** Stable key for favorites and recents */
  id: string;
  label: string;
  /** Layer id, or `decor:<theme>` */
  category: string;
  layer: LayerId;
  decorKind?: DecorKind;
  blurb: string;
  /** Lowercase text the search matches against */
  haystack: string;
  create(map: MapFile, x: number, y: number): MapObject;
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');

function decorBlurb(kind: DecorKind): string {
  const b = decorBounds(kind, DECOR_KINDS[kind].defaults);
  const bits = [`${Math.round(b.width)}×${Math.round(b.height)}`];
  if ((DECOR_KINDS[kind] as { collider?: unknown }).collider) bits.push('collides');
  if (decorBlocksLoS(kind, undefined)) bits.push('blocks sight');
  if (decorLight(kind, DECOR_KINDS[kind].defaults)) bits.push('lights');
  if (isDestructibleDecor(kind)) bits.push('breakable');
  return bits.join(' · ');
}

function build(): AddEntry[] {
  const out: AddEntry[] = [];
  for (const kind of ADDABLE_KINDS) {
    if (kind === 'prop' || kind === 'decor') continue;
    const [label, tags, blurb] = KIND_META[kind];
    const layer = layerOf({ kind } as MapObject);
    out.push({ id: kind, label, category: layer, layer, blurb, haystack: `${label} ${kind} ${layer} ${tags}`.toLowerCase(), create: (m, x, y) => newObject(m, kind, x, y) });
  }
  for (const propKind of PROP_KINDS) {
    const label = sentence(propKind);
    out.push({
      id: `prop:${propKind}`,
      label,
      category: 'props',
      layer: 'props',
      blurb: 'Interactive prop',
      haystack: `${label} ${propKind} prop`.toLowerCase(),
      create: (m, x, y) => ({ ...newObject(m, 'prop', x, y), id: freeId(m, propKind.replace(/_/g, '-')), propKind, label } as MapObject),
    });
  }
  for (const kind of Object.keys(DECOR_META) as DecorKind[]) {
    const [theme, tags = ''] = DECOR_META[kind];
    const label = DECOR_DRAW[kind].label;
    out.push({
      id: `decor:${kind}`,
      label,
      category: `decor:${theme}`,
      layer: 'decor',
      decorKind: kind,
      blurb: decorBlurb(kind),
      haystack: `${label} ${kind} decor ${theme} ${tags}`.toLowerCase(),
      create: (m, x, y) => newDecor(m, kind, x, y),
    });
  }
  return out;
}

export const ADD_ENTRIES: readonly AddEntry[] = build();
export const ADD_ENTRY_BY_ID = new Map(ADD_ENTRIES.map((e) => [e.id, e]));

/** Sidebar categories in order: layers (Decor split into themes). */
type Category = { id: string; label: string; color: string };
export const ADD_CATEGORIES: readonly Category[] = LAYERS.flatMap((l): Category[] =>
  l.id === 'decor' ? DECOR_THEMES.map((t) => ({ id: `decor:${t.id}`, label: t.label, color: l.color })) : [{ id: l.id, label: l.label, color: l.color }]
);

function isSubsequence(needle: string, hay: string): boolean {
  let i = 0;
  for (let j = 0; j < hay.length && i < needle.length; j++) if (hay[j] === needle[i]) i++;
  return i === needle.length;
}

/** Every query word must match; label prefix beats word prefix beats any substring beats a loose subsequence. */
export function searchEntries(entries: readonly AddEntry[], query: string): AddEntry[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [...entries];
  const scored: { e: AddEntry; s: number }[] = [];
  for (const e of entries) {
    const label = e.label.toLowerCase();
    let s = 0;
    for (const w of words) {
      if (label.startsWith(w)) s += 100;
      else if (label.split(/\s+/).some((p) => p.startsWith(w))) s += 70;
      else if (e.haystack.split(/\s+/).some((p) => p.startsWith(w))) s += 50;
      else if (e.haystack.includes(w)) s += 30;
      else if (w.length > 2 && isSubsequence(w, label)) s += 10;
      else {
        s = -1;
        break;
      }
    }
    if (s > 0) scored.push({ e, s });
  }
  return scored.sort((a, b) => b.s - a.s || a.e.label.localeCompare(b.e.label)).map((x) => x.e);
}
