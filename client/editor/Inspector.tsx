import { useEffect, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { Plus, RotateCw, X } from 'lucide-react';
import { ENEMY_DEFS } from '@shared/combat';
import { DECOR_KINDS, DECOR_KIND_IDS, decorBlocksLoS, decorOverrides, decorParams, isDecorKind } from '@shared/decor';
import { POCKET_ITEM_IDS } from '@shared/economy';
import { MapObjectSchema, type MapObject, type NpcErrand } from '@shared/mapSchema';
import { DUNGEON_ARENA_IDS, HUB_ROOM_ID, ROOM_IDS } from '@shared/world';
import { canRotate } from './mapEdit';

/**
 * Inspector fields from the zod shape of the selected kind (#250); a hand-written switch, no form library.
 * Every commit is the whole object, validated against its kind before it reaches history.
 */
// ROOM_IDS grows when a room is made in the editor (#251), so the list is read per render
const roomRefs = () => [...ROOM_IDS, ...DUNGEON_ARENA_IDS, 'club-lounge'];
const ENEMY_IDS = Object.keys(ENEMY_DEFS).sort();
// Compound fields pick their editor by key, never by shape: a roster and a waypoint list are both arrays of objects (crash fixed in v0.29.1)
const NUMBER_GROUP_KEYS = ['zone', 'trigger', 'mapPos'];
const input = 'w-full rounded bg-black/40 px-1.5 py-0.5 font-mono text-xs text-slate-100 outline-none focus:ring-1 focus:ring-sky-400';

/** A fresh errand for an NPC (#365); the author edits it from here */
const newErrand = (npcId: string): NpcErrand => ({
  id: `errand-${npcId.replace(/^npc-/, '')}`,
  title: 'New errand',
  chipLabel: 'Use 2 emotes',
  promptLine: 'Could you help me out?',
  rewardSunbeams: 10,
  rewardItemId: POCKET_ITEM_IDS[0],
  objective: { kind: 'emote_count', targetCount: 2 },
});
/** Default object for a union option: literals keep their value, numbers start at 1, a room id at the hub */
const blankOption = (o: z.ZodObject<z.ZodRawShape>) =>
  Object.fromEntries(Object.entries(o.shape).map(([k, f]) => [k, f instanceof z.ZodLiteral ? f.value : f instanceof z.ZodNumber ? 1 : HUB_ROOM_ID]));

function unwrap(t: z.ZodTypeAny): { t: z.ZodTypeAny; optional: boolean } {
  if (t instanceof z.ZodOptional) return { t: t.unwrap(), optional: true };
  return { t, optional: false };
}

/** Text box that commits on Enter (a newline when multi-line) or blur and resets when the source value changes. */
function Draft({ value, onCommit, type = 'text', label, placeholder, rows }: { value: string; onCommit: (v: string) => void; type?: string; label: string; placeholder?: string; rows?: number }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const props = {
    'aria-label': label,
    placeholder,
    value: draft,
    className: input,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onBlur: () => draft !== value && onCommit(draft),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !rows) e.currentTarget.blur();
      if (e.key === 'Escape') setDraft(value);
    },
  };
  return rows ? <textarea rows={rows} {...props} /> : <input type={type} {...props} />;
}

function Field({ label, children, revert }: { label: string; children: ReactNode; revert?: () => void }) {
  // A button inside a <label> would become its control, so a row with a revert dot is a plain div
  const Row = revert ? 'div' : 'label';
  return (
    <Row className="grid grid-cols-[5.5rem_1fr] items-center gap-2 text-xs">
      <span className="flex min-w-0 items-center gap-1 text-slate-400">
        <span className="truncate">{label}</span>
        {revert && (
          <button type="button" aria-label={`Revert ${label}`} title="Revert" className="h-2 w-2 shrink-0 cursor-pointer rounded-full bg-sky-400 hover:bg-sky-200" onClick={revert} />
        )}
      </span>
      {children}
    </Row>
  );
}

/** Line-of-sight flags (#314): absent means the default; the checkbox shows the default and stores only overrides */
const LOS_DEFAULTS = { blocksLoS: true, blocksMove: true, revealsFog: true } as const;
const NPC_READ_ONLY = ['id'] as const;

export function Inspector({ object, onChange, onRotate }: { object: MapObject; onChange: (next: MapObject) => void; onRotate?: () => void }) {
  const shape = (MapObjectSchema.optionsMap.get(object.kind) as z.ZodObject<z.ZodRawShape>).shape;
  const rotateBtn = onRotate && canRotate(object) && (
    <button
      type="button"
      onClick={onRotate}
      title="Rotate (R)"
      className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-white/10 px-2 py-1 text-xs font-bold text-slate-100 hover:bg-white/15"
    >
      <RotateCw className="h-3 w-3" /> Rotate (R)
    </button>
  );
  if (object.kind !== 'decor') {
    return (
      <div className="flex flex-col gap-3">
        {rotateBtn}
        {/* NPC ids are fixed once made (#366): the game and errands key off them */}
        <FieldsForm value={object} shape={shape} schema={MapObjectSchema} onChange={onChange} boolDefaults={LOS_DEFAULTS} readOnly={object.kind === 'npc' ? NPC_READ_ONLY : undefined} />
      </div>
    );
  }
  // Decor (#253): the kind's own params form over its defaults; only overrides are stored (#256)
  const kind = isDecorKind(object.decorKind) ? object.decorKind : null;
  const params = kind ? (DECOR_KINDS[kind].schema as unknown as z.ZodObject<z.ZodRawShape>) : null;
  return (
    <div className="flex flex-col gap-3">
      {rotateBtn}
      <FieldsForm
        value={object}
        shape={shape}
        schema={MapObjectSchema}
        skip={['params']}
        boolDefaults={{ blocksLoS: decorBlocksLoS(object.decorKind, undefined) }}
        onChange={(next) => onChange(next.kind === 'decor' && next.decorKind !== object.decorKind && isDecorKind(next.decorKind) ? { ...next, params: {} } : next)}
      />
      {params && (
        <FieldsForm
          key={kind}
          value={decorParams(kind!, object.params)}
          defaults={DECOR_KINDS[kind!].defaults}
          shape={params.shape}
          schema={params as z.ZodType<Record<string, unknown>, z.ZodTypeDef, unknown>}
          onChange={(p) => onChange({ ...object, params: decorOverrides(kind!, p) as typeof object.params })}
        />
      )}
    </div>
  );
}

/** Fields for any zod object shape; also the room properties form (#251). `skip` hides keys edited elsewhere. */
export function FieldsForm<T>({ value: object, shape, schema, onChange, skip, readOnly, defaults, boolDefaults, ...rest }: {
  value: T;
  shape: z.ZodRawShape;
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  onChange: (next: T) => void;
  skip?: readonly string[];
  /** Shown, not editable (NPC id, #366) */
  readOnly?: readonly string[];
  /** Template defaults (#256): a field that differs gets a revert dot */
  defaults?: Readonly<Record<string, unknown>>;
  /** Optional booleans with a known default: shown as the default, stored only when they differ, revert dot clears */
  boolDefaults?: Readonly<Record<string, boolean>>;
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
  const rev = (key: string) =>
    defaults && key in defaults && (object as Record<string, unknown>)[key] !== defaults[key] ? () => set(key, defaults[key]) : undefined;

  const rows: ReactNode[] = [];
  for (const [key, raw] of Object.entries(shape)) {
    if (skip?.includes(key)) continue;
    const { t, optional } = unwrap(raw as z.ZodTypeAny);
    const value = (object as Record<string, unknown>)[key];
    if (t instanceof z.ZodLiteral) continue;
    if (readOnly?.includes(key)) {
      rows.push(
        <Field key={key} label={key}>
          <span className="break-all font-mono text-xs text-slate-300" data-readonly-field={key}>
            {String(value ?? '')}
          </span>
        </Field>
      );
    } else if (t instanceof z.ZodNumber) {
      rows.push(
        <Field key={key} label={key} revert={rev(key)}>
          <Draft label={key} type="number" value={value === undefined ? '' : String(value)} onCommit={(v) => set(key, optional ? num(v) : Number(v))} />
        </Field>
      );
    } else if (t instanceof z.ZodEnum || (t instanceof z.ZodString && (key === 'targetRoomId' || key === 'enemyId' || key === 'decorKind' || key === 'rewardItemId'))) {
      const options: readonly string[] =
        t instanceof z.ZodEnum ? t.options : key === 'targetRoomId' ? roomRefs() : key === 'decorKind' ? DECOR_KIND_IDS : key === 'rewardItemId' ? POCKET_ITEM_IDS : ENEMY_IDS;
      rows.push(
        <Field key={key} label={key} revert={rev(key)}>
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
    } else if (t instanceof z.ZodString && key === 'promptLine') {
      // Errand prompt (#365): a dialogue paragraph, full width
      rows.push(
        <div key={key} className="flex flex-col gap-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{key}</span>
          <Draft label={key} rows={5} value={String(value ?? '')} onCommit={(v) => set(key, v.replace(/\s*\n\s*/g, ' '))} />
        </div>
      );
    } else if (t instanceof z.ZodString) {
      const isColour = /^(accent|color)$|Color$/.test(key);
      rows.push(
        <Field key={key} label={key} revert={rev(key)}>
          <span className="flex items-center gap-1">
            {isColour && (
              <input aria-label={`${key} colour`} type="color" value={/^#[0-9a-f]{6}$/i.test(String(value)) ? String(value) : '#000000'} onChange={(e) => set(key, e.target.value)} className="h-5 w-6 cursor-pointer bg-transparent" />
            )}
            <Draft label={key} value={value === undefined ? '' : String(value)} onCommit={(v) => set(key, optional && v === '' ? undefined : v)} />
          </span>
        </Field>
      );
    } else if (t instanceof z.ZodBoolean && optional && boolDefaults?.[key] !== undefined) {
      const def = boolDefaults[key]!;
      rows.push(
        <Field key={key} label={key} revert={value !== undefined ? () => set(key, undefined) : undefined}>
          <input aria-label={key} type="checkbox" checked={value === undefined ? def : Boolean(value)} onChange={(e) => set(key, e.target.checked === def ? undefined : e.target.checked)} />
        </Field>
      );
    } else if (t instanceof z.ZodBoolean) {
      rows.push(
        <Field key={key} label={key} revert={rev(key)}>
          <input aria-label={key} type="checkbox" checked={Boolean(value)} onChange={(e) => set(key, e.target.checked || !optional ? e.target.checked : undefined)} />
        </Field>
      );
    } else if (t instanceof z.ZodObject && NUMBER_GROUP_KEYS.includes(key)) {
      // Nested rect (pack zone / trigger) or the room's map position; an optional one (pack trigger, #351) can be added or removed
      const sub = value as Record<string, number> | undefined;
      const zone = (object as Record<string, unknown>).zone as Record<string, number> | undefined;
      rows.push(
        <div key={key} className="flex flex-col gap-1">
          <span className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {key}
            {optional && !sub && (
              <button type="button" aria-label={`Add ${key}`} className="cursor-pointer rounded p-0.5 hover:bg-white/10" onClick={() => set(key, zone ? { x: zone.x - 80, y: zone.y, width: 60, height: zone.height } : Object.fromEntries(Object.keys(t.shape).map((k) => [k, 0])))}>
                <Plus className="h-3 w-3" />
              </button>
            )}
            {optional && sub && (
              <button type="button" aria-label={`Remove ${key}`} className="cursor-pointer rounded p-0.5 text-slate-500 hover:text-red-300" onClick={() => set(key, undefined)}>
                <X className="h-3 w-3" />
              </button>
            )}
          </span>
          {sub && Object.keys(t.shape).map((k) => (
            <Field key={k} label={k}>
              <Draft label={`${key}.${k}`} type="number" value={String(sub[k])} onCommit={(v) => set(key, { ...sub, [k]: Number(v) })} />
            </Field>
          ))}
        </div>
      );
    } else if (t instanceof z.ZodArray && key === 'roster') {
      // Pack roster (#351): archetype x count rows
      const shapeOf = (t.element as z.ZodObject<z.ZodRawShape>).shape;
      const archetypes: readonly string[] = (shapeOf.archetype as z.ZodEnum<[string, ...string[]]>).options;
      const list = (value as { archetype: string; count: number }[] | undefined) ?? [];
      const write = (next: { archetype: string; count: number }[]) => set(key, next.length || !optional ? next : undefined);
      const total = list.reduce((sum, r) => sum + r.count, 0);
      rows.push(
        <div key={key} className="flex flex-col gap-1">
          <span className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {key}{list.length > 0 && ` · ${total}`}
            <button type="button" aria-label={`Add ${key} row`} className="cursor-pointer rounded p-0.5 hover:bg-white/10" onClick={() => write([...list, { archetype: archetypes[0]!, count: 1 }])}>
              <Plus className="h-3 w-3" />
            </button>
          </span>
          {list.map((r, i) => (
            <span key={i} className="flex items-center gap-1">
              <select aria-label={`${key} ${i} archetype`} className={input} value={r.archetype} onChange={(e) => write(list.map((row, j) => (j === i ? { ...row, archetype: e.target.value } : row)))}>
                {archetypes.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
              <Draft label={`${key} ${i} count`} type="number" value={String(r.count)} onCommit={(v) => write(list.map((row, j) => (j === i ? { ...row, count: Number(v) } : row)))} />
              <button type="button" aria-label={`Remove ${key} row ${i}`} className="cursor-pointer rounded p-0.5 text-slate-500 hover:text-red-300" onClick={() => write(list.filter((_, j) => j !== i))}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      );
    } else if (t instanceof z.ZodRecord && key === 'table') {
      // Weighted enemy table (enemy-zone, #256): one row per enemy id
      const table = (value as Record<string, number> | undefined) ?? {};
      const entries = Object.entries(table);
      const write = (next: [string, number][]) => set(key, next.length || !optional ? Object.fromEntries(next) : undefined);
      const unused = ENEMY_IDS.filter((id) => !(id in table));
      rows.push(
        <div key={key} className="flex flex-col gap-1">
          <span className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {key}
            <button type="button" aria-label={`Add ${key} row`} disabled={!unused.length} className="cursor-pointer rounded p-0.5 hover:bg-white/10 disabled:opacity-40" onClick={() => write([...entries, [unused[0]!, 1]])}>
              <Plus className="h-3 w-3" />
            </button>
          </span>
          {entries.map(([id, wt], i) => (
            <span key={id} className="flex items-center gap-1">
              <select aria-label={`${key} ${i} enemy`} className={input} value={id} onChange={(e) => write(entries.map((r, j) => (j === i ? [e.target.value, r[1]] : r)))}>
                {[id, ...unused].map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
              <Draft label={`${key} ${i} weight`} type="number" value={String(wt)} onCommit={(v) => write(entries.map((r, j) => (j === i ? [r[0], Number(v)] : r)))} />
              <button type="button" aria-label={`Remove ${key} row ${i}`} className="cursor-pointer rounded p-0.5 text-slate-500 hover:text-red-300" onClick={() => write(entries.filter((_, j) => j !== i))}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      );
    } else if (t instanceof z.ZodArray && t.element instanceof z.ZodNumber) {
      rows.push(
        <Field key={key} label={key} revert={rev(key)}>
          <Draft
            label={key}
            value={((value as number[] | undefined) ?? []).join(', ')}
            onCommit={(v) => set(key, v.trim() === '' && optional ? undefined : v.split(',').map((n) => Number(n.trim())))}
          />
        </Field>
      );
    } else if (t instanceof z.ZodArray && (key === 'idleFacings' || key === 'emotes') && t.element instanceof z.ZodEnum) {
      // NPC idle turns (#361) and emotes (#364): toggles in the enum's order
      const on = new Set((value as string[] | undefined) ?? []);
      const dirs: readonly string[] = t.element.options;
      rows.push(
        <Field key={key} label={key}>
          <span className="flex flex-wrap gap-1">
            {dirs.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={on.has(d)}
                aria-label={`${key} ${d}`}
                className={`cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-bold ${on.has(d) ? 'bg-sky-500/30 text-sky-100' : 'bg-white/5 text-slate-400 hover:bg-white/10'}`}
                onClick={() => {
                  const next = dirs.filter((x) => (x === d ? !on.has(d) : on.has(x)));
                  set(key, next.length || !optional ? next : undefined);
                }}
              >
                {d}
              </button>
            ))}
          </span>
        </Field>
      );
    } else if (t instanceof z.ZodArray && key === 'lines' && t.element instanceof z.ZodString) {
      // NPC chatter (#364): one line per row; blank rows are dropped
      rows.push(
        <div key={key} className="flex flex-col gap-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{key}</span>
          <Draft label={key} rows={Math.min(10, ((value as string[] | undefined)?.length ?? 0) * 2 + 2)} value={((value as string[] | undefined) ?? []).join('\n')} onCommit={(v) => set(key, v.split('\n').map((l) => l.trim()).filter(Boolean))} />
        </div>
      );
    } else if (t instanceof z.ZodObject && key === 'errand') {
      // NPC errand (#365): nested form; add or remove the whole errand
      const errand = value as NpcErrand | undefined;
      const npcId = String((object as Record<string, unknown>).id ?? 'npc');
      rows.push(
        <div key={key} className="flex flex-col gap-1">
          <span className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {key}
            {errand ? (
              <button type="button" aria-label="Remove errand" className="cursor-pointer rounded p-0.5 text-slate-500 hover:text-red-300" onClick={() => set(key, undefined)}>
                <X className="h-3 w-3" />
              </button>
            ) : (
              <button type="button" aria-label="Add errand" className="cursor-pointer rounded p-0.5 hover:bg-white/10" onClick={() => set(key, newErrand(npcId))}>
                <Plus className="h-3 w-3" />
              </button>
            )}
          </span>
          {errand && (
            <div className="border-l border-white/10 pl-2">
              {/* Id fixed like the NPC's (#366): the database keeps it */}
              <FieldsForm value={errand} shape={t.shape} schema={t as z.ZodType<NpcErrand, z.ZodTypeDef, unknown>} readOnly={NPC_READ_ONLY} onChange={(next) => set(key, next)} />
            </div>
          )}
        </div>
      );
    } else if (t instanceof z.ZodDiscriminatedUnion && key === 'objective') {
      // Errand objective (#365): kind select, then that kind's fields
      const current = value as Record<string, unknown>;
      const opts = t.options as z.ZodObject<z.ZodRawShape>[];
      const kindOf = (o: z.ZodObject<z.ZodRawShape>) => String((o.shape[t.discriminator] as z.ZodLiteral<string>).value);
      const option = opts.find((o) => kindOf(o) === current[t.discriminator]) ?? opts[0]!;
      rows.push(
        <div key={key} className="flex flex-col gap-1">
          <Field label={key}>
            <select aria-label={`${key} kind`} className={input} value={kindOf(option)} onChange={(e) => set(key, blankOption(opts.find((o) => kindOf(o) === e.target.value)!))}>
              {opts.map((o) => (
                <option key={kindOf(o)} value={kindOf(o)}>
                  {kindOf(o)}
                </option>
              ))}
            </select>
          </Field>
          <FieldsForm value={current} shape={option.shape} schema={option} onChange={(next) => set(key, next)} />
        </div>
      );
    } else if (t instanceof z.ZodArray && key === 'waypoints') {
      // Point list (NPC waypoints): one row per node
      const pts = (value as Array<{ x: number; y: number; waitMs?: number }>) ?? [];
      const o = object as { x: number; y: number };
      rows.push(
        <div key={key} className="flex flex-col gap-1">
          <span className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {key}
            <button type="button" aria-label={`Add ${key} node`} title="Add node (click floor)" className="cursor-pointer rounded p-0.5 hover:bg-white/10" onClick={() => { const last = pts.at(-1) ?? o; set(key, [...pts, { x: last.x, y: last.y }]); }}>
              <Plus className="h-3 w-3" />
            </button>
          </span>
          {pts.map((p, i) => (
            <span key={i} className="flex items-center gap-1">
              <span className="w-4 text-[10px] text-slate-500">{i}</span>
              <Draft label={`${key} ${i} x`} type="number" value={String(p.x)} onCommit={(v) => set(key, pts.map((q, j) => (j === i ? { ...q, x: Number(v) } : q)))} />
              <Draft label={`${key} ${i} y`} type="number" value={String(p.y)} onCommit={(v) => set(key, pts.map((q, j) => (j === i ? { ...q, y: Number(v) } : q)))} />
              {/* Pause after arriving here (#362); empty = the NPC's pauseMs */}
              <Draft
                label={`${key} ${i} waitMs`}
                placeholder="wait"
                type="number"
                value={p.waitMs === undefined ? '' : String(p.waitMs)}
                onCommit={(v) => set(key, pts.map((q, j) => (j !== i ? q : v.trim() === '' ? { x: q.x, y: q.y } : { ...q, waitMs: Number(v) })))}
              />
              <button type="button" aria-label={`Remove ${key} node ${i}`} className="cursor-pointer rounded p-0.5 text-slate-500 hover:text-red-300" onClick={() => set(key, pts.filter((_, j) => j !== i))}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      );
    } else {
      // A field with no editor is shown, not dropped (tests/inspector.test.tsx fails on it)
      rows.push(
        <Field key={key} label={key}>
          <span className="text-[11px] text-amber-300" data-unsupported-field={key}>
            unsupported
          </span>
        </Field>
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
