import { useEffect, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { Plus, X } from 'lucide-react';
import { ENEMY_DEFS } from '@shared/combat';
import { DECOR_KINDS, DECOR_KIND_IDS, isDecorKind } from '@shared/decor';
import { MapObjectSchema, type MapObject } from '@shared/mapSchema';
import { DUNGEON_ARENA_IDS, ROOM_IDS } from '@shared/world';

/**
 * Inspector fields from the zod shape of the selected kind (#250); a hand-written switch, no form library.
 * Every commit is the whole object, validated against its kind before it reaches history.
 */
// ROOM_IDS grows when a room is made in the editor (#251), so the list is read per render
const roomRefs = () => [...ROOM_IDS, ...DUNGEON_ARENA_IDS, 'club-lounge'];
const ENEMY_IDS = Object.keys(ENEMY_DEFS).sort();
const input = 'w-full rounded bg-black/40 px-1.5 py-0.5 font-mono text-xs text-slate-100 outline-none focus:ring-1 focus:ring-sky-400';

function unwrap(t: z.ZodTypeAny): { t: z.ZodTypeAny; optional: boolean } {
  if (t instanceof z.ZodOptional) return { t: t.unwrap(), optional: true };
  return { t, optional: false };
}

/** Text box that commits on Enter or blur and resets when the source value changes. */
function Draft({ value, onCommit, type = 'text', label }: { value: string; onCommit: (v: string) => void; type?: string; label: string }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <input
      aria-label={label}
      type={type}
      value={draft}
      className={input}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft !== value && onCommit(draft)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setDraft(value);
      }}
    />
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid grid-cols-[5.5rem_1fr] items-center gap-2 text-xs">
      <span className="truncate text-slate-400">{label}</span>
      {children}
    </label>
  );
}

export function Inspector({ object, onChange }: { object: MapObject; onChange: (next: MapObject) => void }) {
  const shape = (MapObjectSchema.optionsMap.get(object.kind) as z.ZodObject<z.ZodRawShape>).shape;
  if (object.kind !== 'decor') return <FieldsForm value={object} shape={shape} schema={MapObjectSchema} onChange={onChange} />;
  // Decor (#253): the kind's own params form; a new kind starts from its defaults
  const kind = isDecorKind(object.decorKind) ? object.decorKind : null;
  const params = kind ? (DECOR_KINDS[kind].schema as unknown as z.ZodObject<z.ZodRawShape>) : null;
  return (
    <div className="flex flex-col gap-3">
      <FieldsForm
        value={object}
        shape={shape}
        schema={MapObjectSchema}
        skip={['params']}
        onChange={(next) => onChange(next.kind === 'decor' && next.decorKind !== object.decorKind && isDecorKind(next.decorKind) ? { ...next, params: { ...DECOR_KINDS[next.decorKind].defaults } } : next)}
      />
      {params && (
        <FieldsForm
          key={kind}
          value={object.params as Record<string, unknown>}
          shape={params.shape}
          schema={params as z.ZodType<Record<string, unknown>, z.ZodTypeDef, unknown>}
          onChange={(p) => onChange({ ...object, params: p as typeof object.params })}
        />
      )}
    </div>
  );
}

/** Fields for any zod object shape; also the room properties form (#251). `skip` hides keys edited elsewhere. */
export function FieldsForm<T>({ value: object, shape, schema, onChange, skip, ...rest }: {
  value: T;
  shape: z.ZodRawShape;
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  onChange: (next: T) => void;
  skip?: readonly string[];
  'data-room-form'?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);

  const commit = (next: Record<string, unknown>) => {
    const parsed = schema.safeParse(next);
    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
      return;
    }
    setError(null);
    onChange(parsed.data);
  };
  const set = (key: string, value: unknown) => {
    const next: Record<string, unknown> = { ...(object as Record<string, unknown>) };
    if (value === undefined) delete next[key];
    else next[key] = value;
    commit(next);
  };
  const num = (v: string) => (v.trim() === '' ? undefined : Number(v));

  const rows: ReactNode[] = [];
  for (const [key, raw] of Object.entries(shape)) {
    if (skip?.includes(key)) continue;
    const { t, optional } = unwrap(raw as z.ZodTypeAny);
    const value = (object as Record<string, unknown>)[key];
    if (t instanceof z.ZodLiteral) continue;
    if (t instanceof z.ZodNumber) {
      rows.push(
        <Field key={key} label={key}>
          <Draft label={key} type="number" value={value === undefined ? '' : String(value)} onCommit={(v) => set(key, optional ? num(v) : Number(v))} />
        </Field>
      );
    } else if (t instanceof z.ZodEnum || (t instanceof z.ZodString && (key === 'targetRoomId' || key === 'enemyId' || key === 'decorKind'))) {
      const options: readonly string[] = t instanceof z.ZodEnum ? t.options : key === 'targetRoomId' ? roomRefs() : key === 'decorKind' ? DECOR_KIND_IDS : ENEMY_IDS;
      rows.push(
        <Field key={key} label={key}>
          <select aria-label={key} className={input} value={value === undefined ? '' : String(value)} onChange={(e) => set(key, e.target.value === '' ? undefined : e.target.value)}>
            {optional && <option value="">—</option>}
            {!options.includes(String(value)) && value !== undefined && <option value={String(value)}>{String(value)}</option>}
            {options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </Field>
      );
    } else if (t instanceof z.ZodString) {
      const isColour = /^(accent|color)$|Color$/.test(key);
      rows.push(
        <Field key={key} label={key}>
          <span className="flex items-center gap-1">
            {isColour && (
              <input aria-label={`${key} colour`} type="color" value={/^#[0-9a-f]{6}$/i.test(String(value)) ? String(value) : '#000000'} onChange={(e) => set(key, e.target.value)} className="h-5 w-6 cursor-pointer bg-transparent" />
            )}
            <Draft label={key} value={value === undefined ? '' : String(value)} onCommit={(v) => set(key, optional && v === '' ? undefined : v)} />
          </span>
        </Field>
      );
    } else if (t instanceof z.ZodBoolean) {
      rows.push(
        <Field key={key} label={key}>
          <input aria-label={key} type="checkbox" checked={Boolean(value)} onChange={(e) => set(key, e.target.checked || !optional ? e.target.checked : undefined)} />
        </Field>
      );
    } else if (t instanceof z.ZodObject) {
      // Nested rect (pack zone / trigger) or the room's map position
      const sub = value as Record<string, number>;
      rows.push(
        <div key={key} className="flex flex-col gap-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{key}</span>
          {Object.keys(t.shape).map((k) => (
            <Field key={k} label={k}>
              <Draft label={`${key}.${k}`} type="number" value={String(sub[k])} onCommit={(v) => set(key, { ...sub, [k]: Number(v) })} />
            </Field>
          ))}
        </div>
      );
    } else if (t instanceof z.ZodArray && t.element instanceof z.ZodNumber) {
      rows.push(
        <Field key={key} label={key}>
          <Draft
            label={key}
            value={((value as number[] | undefined) ?? []).join(', ')}
            onCommit={(v) => set(key, v.trim() === '' && optional ? undefined : v.split(',').map((n) => Number(n.trim())))}
          />
        </Field>
      );
    } else if (t instanceof z.ZodArray) {
      // Point list (NPC waypoints): one row per node
      const pts = (value as Array<{ x: number; y: number }>) ?? [];
      const o = object as { x: number; y: number };
      rows.push(
        <div key={key} className="flex flex-col gap-1">
          <span className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {key}
            <button type="button" aria-label={`Add ${key} node`} className="cursor-pointer rounded p-0.5 hover:bg-white/10" onClick={() => set(key, [...pts, { ...(pts.at(-1) ?? { x: o.x, y: o.y }) }])}>
              <Plus className="h-3 w-3" />
            </button>
          </span>
          {pts.map((p, i) => (
            <span key={i} className="flex items-center gap-1">
              <span className="w-4 text-[10px] text-slate-500">{i}</span>
              <Draft label={`${key} ${i} x`} type="number" value={String(p.x)} onCommit={(v) => set(key, pts.map((q, j) => (j === i ? { ...q, x: Number(v) } : q)))} />
              <Draft label={`${key} ${i} y`} type="number" value={String(p.y)} onCommit={(v) => set(key, pts.map((q, j) => (j === i ? { ...q, y: Number(v) } : q)))} />
              <button type="button" aria-label={`Remove ${key} node ${i}`} className="cursor-pointer rounded p-0.5 text-slate-500 hover:text-red-300" onClick={() => set(key, pts.filter((_, j) => j !== i))}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      );
    }
  }

  return (
    <div className="flex flex-col gap-1.5" data-map-inspector {...rest}>
      {rows}
      {error && <p className="rounded bg-red-500/15 px-2 py-1 text-[11px] text-red-300">{error}</p>}
    </div>
  );
}
