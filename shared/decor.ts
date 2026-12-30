import { z } from 'zod';

/**
 * Decor kinds (#253), the data half: params and the optional collider. The server and map lint need these;
 * the draw half (label, bounds, draw) is one file per kind in client/world/decor/. Adding a kind: one entry here,
 * one file there, one line in client/world/decor/index.ts.
 */
const n = z.number().finite();
const colour = z.string().regex(/^#[0-9a-f]{6}$/i);

/** Collider relative to the decor's (x, y); the map loader adds it to the room's obstacles under the decor's id. */
export type DecorCollider = { kind: 'circle'; dx: number; dy: number; radius: number } | { kind: 'rect'; dx: number; dy: number; width: number; height: number };

/** Optional light emitted by a decor piece (e.g. sconces, braziers), auto-registered as an ArenaLight. */
export interface DecorLight {
  dx: number;
  dy: number;
  radiusPx: number;
  revealsFog: boolean;
}

interface DecorSpec<S extends z.ZodRawShape> {
  schema: z.ZodObject<S, 'strict'>;
  defaults: z.infer<z.ZodObject<S, 'strict'>>;
  collider?: (p: z.infer<z.ZodObject<S, 'strict'>>) => DecorCollider;
  /** Optional attached light source emitted into the room's arena lights. */
  light?: (p: z.infer<z.ZodObject<S, 'strict'>>) => DecorLight | null;
  /** Collider blocks line of sight (#312): tall pillars and walls. Absent = low cover; a placement can override. */
  blocksLoS?: true;
  /** 1-HP breakable clutter (smashes on player melee/projectile hit, removing collider for the run). */
  destructible?: true;
  /** Optional palette category in the Map Editor (e.g. 'crypt'). */
  category?: 'crypt';
}
const spec = <S extends z.ZodRawShape>(s: DecorSpec<S>) => s;

export const DECOR_KINDS = {
  lantern: spec({
    schema: z.object({ color: colour }).strict(),
    defaults: { color: '#fbbf24' },
    collider: () => ({ kind: 'circle', dx: 0, dy: 0, radius: 6 }),
  }),
  tree: spec({
    blocksLoS: true,
    schema: z.object({ radius: n.min(12).max(120), color: colour }).strict(),
    defaults: { radius: 34, color: '#16a34a' },
    // Only the trunk blocks: players walk under the canopy
    collider: (p) => ({ kind: 'circle', dx: 0, dy: 0, radius: Math.round(p.radius * 0.3) }),
  }),
  bench: spec({
    schema: z.object({ width: n.min(24).max(200), vertical: z.boolean() }).strict(),
    defaults: { width: 64, vertical: false },
    collider: (p) => (p.vertical ? { kind: 'rect', dx: -9, dy: -p.width / 2, width: 18, height: p.width } : { kind: 'rect', dx: -p.width / 2, dy: -9, width: p.width, height: 18 }),
  }),
  'flower-bed': spec({
    schema: z.object({ width: n.min(16).max(400), height: n.min(12).max(200), color: colour }).strict(),
    defaults: { width: 80, height: 36, color: '#f472b6' },
  }),
  fence: spec({
    schema: z.object({ length: n.min(20).max(800), vertical: z.boolean(), color: colour }).strict(),
    defaults: { length: 120, vertical: false, color: '#a16207' },
    collider: (p) => (p.vertical ? { kind: 'rect', dx: -5, dy: 0, width: 10, height: p.length } : { kind: 'rect', dx: 0, dy: -5, width: p.length, height: 10 }),
  }),
  // Lantern Grove (#254)
  glade: spec({
    schema: z.object({ rx: n.min(10).max(800), ry: n.min(10).max(800), color: colour, alpha: n.min(0).max(1) }).strict(),
    defaults: { rx: 138, ry: 92, color: '#4ade80', alpha: 0.08 },
  }),
  'stone-ring': spec({
    schema: z.object({ radius: n.min(40).max(400) }).strict(),
    defaults: { radius: 165 },
  }),
  'stepping-stone': spec({
    schema: z.object({ rx: n.min(4).max(60), ry: n.min(3).max(40), rotation: n.min(-3.2).max(3.2), light: z.boolean() }).strict(),
    defaults: { rx: 17, ry: 11, rotation: 0, light: false },
  }),
  'grove-pillar': spec({
    blocksLoS: true,
    schema: z.object({ radius: n.min(10).max(80) }).strict(),
    defaults: { radius: 28 },
    collider: (p) => ({ kind: 'circle', dx: 0, dy: 0, radius: p.radius }),
  }),
  // Sunbeam Plaza (#254). Rect-like kinds are placed by their top-left corner.
  'path-segment': spec({
    schema: z.object({ dx: n.min(-2000).max(2000), dy: n.min(-2000).max(2000), width: n.min(8).max(200), edge: colour, fill: colour }).strict(),
    defaults: { dx: 200, dy: 0, width: 66, edge: '#e5dcc5', fill: '#f1ead7' },
  }),
  'cobble-circle': spec({
    schema: z.object({ radius: n.min(40).max(400) }).strict(),
    defaults: { radius: 175 },
  }),
  'wood-deck': spec({
    schema: z.object({ width: n.min(40).max(1200), height: n.min(40).max(1200) }).strict(),
    defaults: { width: 310, height: 200 },
  }),
  'awning-counter': spec({
    schema: z.object({ width: n.min(60).max(400), stripes: z.number().int().min(2).max(30) }).strict(),
    defaults: { width: 175, stripes: 9 },
    collider: (p) => ({ kind: 'rect', dx: 0, dy: 0, width: p.width, height: 52 }),
  }),
  'bistro-table': spec({
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'circle', dx: 0, dy: 0, radius: 22 }),
  }),
  'tint-rect': spec({
    schema: z.object({ width: n.min(10).max(2400), height: n.min(10).max(2400), radius: n.min(0).max(200), color: colour, alpha: n.min(0).max(1) }).strict(),
    defaults: { width: 310, height: 210, radius: 24, color: '#bbf7d0', alpha: 0.32 },
  }),
  'garden-bench': spec({
    schema: z.object({ width: n.min(30).max(200), color: colour, backColor: colour }).strict(),
    defaults: { width: 76, color: '#92400e', backColor: '#b45309' },
  }),
  'petal-cluster': spec({
    schema: z.object({}).strict(),
    defaults: {},
  }),
  'cedar-planter': spec({
    schema: z.object({ blossoms: z.enum(['sakura', 'meadow']) }).strict(),
    defaults: { blossoms: 'sakura' },
  }),
  campfire: spec({
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'circle', dx: 0, dy: 0, radius: 30 }),
  }),
  'log-seat': spec({
    schema: z.object({ rotation: n.min(-3.2).max(3.2) }).strict(),
    defaults: { rotation: 0 },
  }),
  'arcade-carpet': spec({
    schema: z.object({ width: n.min(80).max(1200), height: n.min(80).max(1200) }).strict(),
    defaults: { width: 310, height: 200 },
  }),
  'arcade-cabinet': spec({
    schema: z.object({ color: colour, screen: colour }).strict(),
    defaults: { color: '#ec4899', screen: '#22d3ee' },
  }),
  fountain: spec({
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'circle', dx: 0, dy: 0, radius: 58 }),
  }),
  'sakura-tree': spec({
    blocksLoS: true,
    schema: z.object({ radius: n.min(12).max(80), trunk: n.min(4).max(60) }).strict(),
    defaults: { radius: 34, trunk: 26 },
    collider: (p) => ({ kind: 'circle', dx: 0, dy: 0, radius: p.trunk }),
  }),
  // Rooftop Lounge (#254)
  'reflection-pool': spec({
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'circle', dx: 0, dy: 0, radius: 52 }),
  }),
  'dj-console': spec({
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'rect', dx: 0, dy: 0, width: 175, height: 50 }),
  }),
  'skyline-sofa': spec({
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'rect', dx: 0, dy: 0, width: 210, height: 46 }),
  }),
  'neon-bar': spec({
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'rect', dx: 0, dy: 0, width: 165, height: 48 }),
  }),
  telescope: spec({
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'circle', dx: 0, dy: 0, radius: 26 }),
  }),
  // Cozy Library (#254)
  'reading-rug': spec({
    schema: z.object({ width: n.min(60).max(1200), height: n.min(60).max(1200) }).strict(),
    defaults: { width: 340, height: 260 },
  }),
  fireplace: spec({
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'rect', dx: 0, dy: 0, width: 160, height: 48 }),
  }),
  bookshelf: spec({
    blocksLoS: true,
    schema: z.object({ width: n.min(40).max(600), height: n.min(24).max(120) }).strict(),
    defaults: { width: 130, height: 42 },
    collider: (p) => ({ kind: 'rect', dx: 0, dy: 0, width: p.width, height: p.height }),
  }),
  'study-desk': spec({
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'rect', dx: 0, dy: 0, width: 130, height: 52 }),
  }),
  'tea-counter': spec({
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'rect', dx: 0, dy: 0, width: 165, height: 50 }),
  }),
  'museum-case': spec({
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'rect', dx: 0, dy: 0, width: 124, height: 44 }),
  }),
  // Harbor Boardwalk (#254)
  lighthouse: spec({
    blocksLoS: true,
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'circle', dx: 0, dy: 0, radius: 52 }),
  }),
  crates: spec({
    schema: z.object({ width: n.min(20).max(400), height: n.min(20).max(200) }).strict(),
    defaults: { width: 140, height: 48 },
    collider: (p) => ({ kind: 'rect', dx: 0, dy: 0, width: p.width, height: p.height }),
  }),
  'tide-bell': spec({
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'circle', dx: 0, dy: 0, radius: 22 }),
  }),
  mooring: spec({
    schema: z.object({}).strict(),
    defaults: {},
  }),
  // Lantern Market (#254)
  'market-stall': spec({
    blocksLoS: true,
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'rect', dx: 0, dy: 0, width: 150, height: 48 }),
  }),
  'vend-mat': spec({
    schema: z.object({}).strict(),
    defaults: {},
  }),
  'notice-board': spec({
    blocksLoS: true,
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'rect', dx: 0, dy: 0, width: 140, height: 38 }),
  }),
  'lantern-tree': spec({
    blocksLoS: true,
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'circle', dx: 0, dy: 0, radius: 40 }),
  }),
  // Whispering Meadow (#254)
  'curve-path': spec({
    schema: z.object({ cx: n.min(-2000).max(2000), cy: n.min(-2000).max(2000), dx: n.min(-2000).max(2000), dy: n.min(-2000).max(2000), width: n.min(8).max(200), color: colour }).strict(),
    defaults: { cx: 150, cy: -40, dx: 300, dy: 0, width: 54, color: '#d6c39c' },
  }),
  'picnic-blanket': spec({
    schema: z.object({}).strict(),
    defaults: {},
  }),
  pond: spec({
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'circle', dx: 0, dy: 0, radius: 56 }),
  }),
  boulder: spec({
    schema: z.object({ radius: n.min(8).max(120) }).strict(),
    defaults: { radius: 34 },
    collider: (p) => ({ kind: 'circle', dx: 0, dy: 0, radius: p.radius }),
  }),
  'wildflower-scatter': spec({
    schema: z.object({ width: n.min(20).max(2400), height: n.min(20).max(2400), count: z.number().int().min(1).max(200) }).strict(),
    defaults: { width: 1020, height: 640, count: 42 },
  }),
  'wildflower-patch': spec({
    schema: z.object({}).strict(),
    defaults: {},
  }),
  willow: spec({
    blocksLoS: true,
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'circle', dx: 0, dy: 0, radius: 44 }),
  }),
  // Sunken Crypt hub and run arenas (#254)
  'crypt-pillar': spec({
    blocksLoS: true,
    category: 'crypt',
    schema: z.object({ radius: n.min(10).max(49) }).strict(),
    defaults: { radius: 24 },
    collider: (p) => ({ kind: 'circle', dx: 0, dy: 0, radius: p.radius }),
  }),
  'rune-well': spec({
    category: 'crypt',
    schema: z.object({ radius: n.min(20).max(200), spin: z.boolean() }).strict(),
    defaults: { radius: 60, spin: true },
    collider: (p) => ({ kind: 'circle', dx: 0, dy: 0, radius: p.radius }),
  }),
  'rubble-block': spec({
    blocksLoS: true,
    category: 'crypt',
    schema: z.object({ width: n.min(4).max(1200), height: n.min(4).max(1200) }).strict(),
    defaults: { width: 120, height: 40 },
    collider: (p) => ({ kind: 'rect', dx: 0, dy: 0, width: p.width, height: p.height }),
  }),
  // Sunken Lantern Crypt 11-prop Grid 20 kit
  'crypt-ruined-wall': spec({
    category: 'crypt',
    schema: z.object({ width: n.min(20).max(800), height: n.min(20).max(800) }).strict(),
    defaults: { width: 120, height: 40 },
    collider: (p) => ({ kind: 'rect', dx: 0, dy: 0, width: p.width, height: p.height }),
  }),
  'crypt-gatepost-arch': spec({
    blocksLoS: true,
    category: 'crypt',
    schema: z.object({ vertical: z.boolean(), flip: z.boolean(), sconce: z.boolean() }).strict(),
    defaults: { vertical: true, flip: false, sconce: true },
    collider: (p) =>
      p.vertical
        ? { kind: 'rect', dx: 0, dy: 0, width: 40, height: 100 }
        : { kind: 'rect', dx: 0, dy: 0, width: 100, height: 40 },
    light: (p) =>
      p.sconce
        ? {
            dx: p.vertical ? 20 : p.flip ? 22 : 78,
            dy: p.vertical ? (p.flip ? 22 : 78) : 20,
            radiusPx: 140,
            revealsFog: true,
          }
        : null,
  }),
  'crypt-ossuary-wall': spec({
    blocksLoS: true,
    category: 'crypt',
    schema: z.object({ width: n.min(40).max(800), height: n.min(40).max(800) }).strict(),
    defaults: { width: 160, height: 60 },
    collider: (p) => ({ kind: 'rect', dx: 0, dy: 0, width: p.width, height: p.height }),
  }),
  'crypt-sunken-altar': spec({
    blocksLoS: true,
    category: 'crypt',
    schema: z.object({ vertical: z.boolean() }).strict(),
    defaults: { vertical: false },
    collider: (p) =>
      p.vertical
        ? { kind: 'rect', dx: 0, dy: 0, width: 80, height: 100 }
        : { kind: 'rect', dx: 0, dy: 0, width: 100, height: 80 },
  }),
  'crypt-wall-sconce': spec({
    category: 'crypt',
    schema: z.object({ radiusPx: n.min(40).max(400), revealsFog: z.boolean() }).strict(),
    defaults: { radiusPx: 160, revealsFog: true },
    light: (p) => ({ dx: 10, dy: 10, radiusPx: p.radiusPx, revealsFog: p.revealsFog }),
  }),
  'crypt-urn-cluster': spec({
    destructible: true,
    category: 'crypt',
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'rect', dx: 0, dy: 0, width: 40, height: 40 }),
  }),
  'crypt-wall-post': spec({
    blocksLoS: true,
    category: 'crypt',
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'rect', dx: 0, dy: 0, width: 40, height: 40 }),
  }),
  'crypt-iron-grate': spec({
    category: 'crypt',
    schema: z.object({ length: n.min(40).max(400), vertical: z.boolean() }).strict(),
    defaults: { length: 80, vertical: false },
    collider: (p) =>
      p.vertical
        ? { kind: 'rect', dx: 0, dy: 0, width: 20, height: p.length }
        : { kind: 'rect', dx: 0, dy: 0, width: p.length, height: 20 },
  }),
  'crypt-sarcophagus': spec({
    category: 'crypt',
    schema: z.object({ vertical: z.boolean() }).strict(),
    defaults: { vertical: true },
    collider: (p) =>
      p.vertical
        ? { kind: 'rect', dx: 0, dy: 0, width: 60, height: 100 }
        : { kind: 'rect', dx: 0, dy: 0, width: 100, height: 60 },
  }),
  'crypt-brazier': spec({
    category: 'crypt',
    schema: z.object({ radiusPx: n.min(40).max(400), revealsFog: z.boolean() }).strict(),
    defaults: { radiusPx: 180, revealsFog: true },
    collider: () => ({ kind: 'rect', dx: 0, dy: 0, width: 40, height: 40 }),
    light: (p) => ({ dx: 20, dy: 20, radiusPx: p.radiusPx, revealsFog: p.revealsFog }),
  }),
  /** Deepways Wisp Circle spot (#384): the run rolls what it holds; the live glow comes from dungeon state */
  'wisp-circle': spec({
    category: 'crypt',
    schema: z.object({ radius: n.min(20).max(80) }).strict(),
    defaults: { radius: 36 },
  }),
  'crypt-rubble-pile': spec({
    category: 'crypt',
    schema: z.object({ vertical: z.boolean() }).strict(),
    defaults: { vertical: false },
    collider: (p) =>
      p.vertical
        ? { kind: 'rect', dx: 0, dy: 0, width: 40, height: 60 }
        : { kind: 'rect', dx: 0, dy: 0, width: 60, height: 40 },
  }),
  // Eclipse Sanctum hub and run arenas (#254)
  obelisk: spec({
    blocksLoS: true,
    schema: z.object({ radius: n.min(10).max(49) }).strict(),
    defaults: { radius: 24 },
    collider: (p) => ({ kind: 'circle', dx: 0, dy: 0, radius: p.radius }),
  }),
  'obsidian-slab': spec({
    blocksLoS: true,
    schema: z.object({ width: n.min(4).max(1200), height: n.min(4).max(1200) }).strict(),
    defaults: { width: 120, height: 40 },
    collider: (p) => ({ kind: 'rect', dx: 0, dy: 0, width: p.width, height: p.height }),
  }),
  // Club Lounge (#254)
  'club-side-table': spec({
    schema: z.object({}).strict(),
    defaults: {},
    collider: () => ({ kind: 'circle', dx: 0, dy: 0, radius: 24 }),
  }),
  armchair: spec({
    schema: z.object({}).strict(),
    defaults: {},
  }),
  pouf: spec({
    schema: z.object({}).strict(),
    defaults: {},
  }),
  'club-jukebox': spec({
    schema: z.object({}).strict(),
    defaults: {},
  }),
} as const;

export type DecorKind = keyof typeof DECOR_KINDS;
export type DecorParams<K extends DecorKind> = (typeof DECOR_KINDS)[K]['defaults'];
export const DECOR_KIND_IDS = Object.keys(DECOR_KINDS) as DecorKind[];
export const isDecorKind = (k: string): k is DecorKind => Object.hasOwn(DECOR_KINDS, k);

/**
 * Templates with overrides (#256): the kind is the template. A map stores only the params that differ from
 * the kind's defaults, so changing a default in code moves every instance that did not override it.
 */
export function decorParams(kind: DecorKind, overrides: unknown): Record<string, unknown> {
  return { ...DECOR_KINDS[kind].defaults, ...(overrides as Record<string, unknown>) };
}

/** The overrides of a full params object: keys whose value differs from the kind's default. */
export function decorOverrides<P extends Record<string, unknown>>(kind: DecorKind, params: P): Partial<P> {
  const d = DECOR_KINDS[kind].defaults as Record<string, unknown>;
  return Object.fromEntries(Object.entries(params).filter(([k, v]) => d[k] !== v)) as Partial<P>;
}

/** Params check for one decor object; the map schema runs it on every decor (unknown kind or bad params fail the file). */
export function decorParamsIssue(kind: string, params: unknown): string | null {
  if (!isDecorKind(kind)) return `unknown decor kind ${kind}`;
  const r = (DECOR_KINDS[kind].schema as z.ZodTypeAny).safeParse(decorParams(kind, params));
  return r.success ? null : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
}

export function decorCollider(kind: DecorKind, params: unknown): DecorCollider | null {
  const s = DECOR_KINDS[kind] as DecorSpec<z.ZodRawShape>;
  return s.collider ? s.collider(decorParams(kind, params) as never) : null;
}

/** Does this placement's collider block sight (#312)? The placement override wins over the kind default. */
export function decorBlocksLoS(kind: string, override: boolean | undefined): boolean {
  if (override !== undefined) return override;
  return isDecorKind(kind) && (DECOR_KINDS[kind] as { blocksLoS?: true }).blocksLoS === true;
}

/** Optional attached light emitted by a decor piece (e.g. wall sconce, brazier, gatepost sconce). */
export function decorLight(kind: DecorKind, params: unknown): DecorLight | null {
  const s = DECOR_KINDS[kind] as DecorSpec<z.ZodRawShape>;
  return s.light ? s.light(decorParams(kind, params) as never) : null;
}

/** True when this decor kind is 1-HP breakable clutter (e.g. clay urn cluster). */
export function isDestructibleDecor(kind: string): boolean {
  return isDecorKind(kind) && (DECOR_KINDS[kind] as { destructible?: true }).destructible === true;
}

/** Palette category for a decor kind in the Map Editor. */
export function decorCategory(kind: DecorKind): 'crypt' | 'general' {
  return (DECOR_KINDS[kind] as { category?: 'crypt' }).category === 'crypt' ? 'crypt' : 'general';
}
