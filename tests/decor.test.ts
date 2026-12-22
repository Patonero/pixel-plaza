import { describe, expect, it } from 'vitest';
import { DECOR_KINDS, DECOR_KIND_IDS, decorCollider, decorOverrides } from '../shared/decor.js';
import { lintRoom } from '../shared/mapLint.js';
import { MapFile, toRoomDefinition } from '../shared/mapSchema.js';
import { ROOM_MAPS } from '../shared/maps/index.js';
import { DECOR_DRAW, decorBounds, drawDecor } from '../client/world/decor/index.js';

const plaza = ROOM_MAPS.map((m) => MapFile.parse(m)).find((m) => m.id === 'sunbeam-plaza')!;
const withDecor = (o: Record<string, unknown>) => MapFile.safeParse({ ...plaza, objects: [...plaza.objects, { id: 'd1', kind: 'decor', x: 300, y: 300, ...o }] });
/** Canvas stand-in: every method is a no-op, every property settable. */
const stubCtx = (): CanvasRenderingContext2D => {
  const gradient = { addColorStop: () => undefined };
  const fn = (k: string) => (k.startsWith('create') ? () => gradient : () => undefined);
  const stack: unknown[] = [];
  const t: Record<string, unknown> = {
    save: () => stack.push(t.globalAlpha),
    restore: () => (t.globalAlpha = stack.pop()),
  };
  return new Proxy(t, { get: (t, k) => (k in t ? t[k as string] : fn(String(k))), set: (t, k, v) => ((t[k as string] = v), true) }) as unknown as CanvasRenderingContext2D;
};

describe('decor registry (#253)', () => {
  it('every kind has valid defaults, a draw file, sane bounds, and draws without throwing', () => {
    expect(Object.keys(DECOR_DRAW).sort()).toEqual([...DECOR_KIND_IDS].sort());
    for (const k of DECOR_KIND_IDS) {
      expect(DECOR_KINDS[k].schema.safeParse(DECOR_KINDS[k].defaults).success).toBe(true);
      expect(DECOR_DRAW[k].kind).toBe(k);
      const b = decorBounds(k, DECOR_KINDS[k].defaults);
      expect(b.width).toBeGreaterThan(0);
      expect(b.height).toBeGreaterThan(0);
      // A collider sits inside the drawn bounds
      const c = decorCollider(k, DECOR_KINDS[k].defaults);
      if (c?.kind === 'circle') expect(c.dx - c.radius >= b.x && c.dx + c.radius <= b.x + b.width).toBe(true);
      if (c?.kind === 'rect') expect(c.dx >= b.x && c.dx + c.width <= b.x + b.width && c.dy >= b.y && c.dy + c.height <= b.y + b.height).toBe(true);
      // A leaked globalAlpha dims everything drawn after it, the cached room layer included
      const ctx = stubCtx() as unknown as { globalAlpha?: number };
      DECOR_DRAW[k].draw(ctx as unknown as CanvasRenderingContext2D, 0, 0, DECOR_KINDS[k].defaults as never);
      DECOR_DRAW[k].animate?.(ctx as unknown as CanvasRenderingContext2D, 0, 0, DECOR_KINDS[k].defaults as never, 1234);
      expect(typeof ctx.globalAlpha === 'number' ? ctx.globalAlpha : 1, k).toBe(1);
    }
    const placed = DECOR_KIND_IDS.map((kind, i) => ({ kind, x: i * 50, y: 100, params: DECOR_KINDS[kind].defaults }));
    expect(() => {
      drawDecor(stubCtx(), placed, false, 0);
      drawDecor(stubCtx(), placed, true, 1234);
    }).not.toThrow();
  });

  it('map files check decor kind and params; colliders join the room obstacles', () => {
    expect(withDecor({ decorKind: 'statue', params: {} }).success).toBe(false);
    expect(withDecor({ decorKind: 'tree', params: { radius: 'big', color: '#16a34a' } }).success).toBe(false);
    expect(withDecor({ decorKind: 'tree', params: { radius: 34 } }).success).toBe(true); // missing params take the kind's defaults (#256)
    const ok = withDecor({ decorKind: 'tree', params: { radius: 40, color: '#16a34a' } });
    expect(ok.success).toBe(true);
    const def = toRoomDefinition(ok.data!);
    expect(def.decor?.at(-1)).toEqual({ id: 'd1', kind: 'tree', x: 300, y: 300, params: { radius: 40, color: '#16a34a' } });
    expect(def.obstacles).toContainEqual({ kind: 'circle', id: 'd1', x: 300, y: 300, radius: 12 });
    // Lint sees the trunk: a tree on the spawn blocks it
    const onSpawn = { ...ok.data!, objects: ok.data!.objects.map((o) => (o.id === 'd1' ? { ...o, x: def.defaultSpawn.x, y: def.defaultSpawn.y } : o)) };
    expect(lintRoom(toRoomDefinition(onSpawn), () => undefined).some((i) => i.objectId === 'spawn')).toBe(true);
  });

  it('stores overrides only: defaults fill the rest, and a changed default reaches every instance (#256)', () => {
    const ok = withDecor({ decorKind: 'tree', params: { radius: 50 } });
    expect(ok.success).toBe(true);
    const d1 = toRoomDefinition(ok.data!).decor?.at(-1);
    expect(d1?.params).toEqual({ ...DECOR_KINDS.tree.defaults, radius: 50 });
    expect(decorOverrides('tree', { ...DECOR_KINDS.tree.defaults, radius: 50 })).toEqual({ radius: 50 });
    expect(withDecor({ decorKind: 'tree', params: { nope: 1 } }).success).toBe(false);
    // Committed maps keep no param equal to its default
    for (const m of ROOM_MAPS.map((r) => MapFile.parse(r))) {
      for (const o of m.objects) {
        if (o.kind === 'decor' && o.decorKind in DECOR_KINDS) expect(decorOverrides(o.decorKind as 'tree', o.params as never)).toEqual(o.params);
      }
    }
  });
});
