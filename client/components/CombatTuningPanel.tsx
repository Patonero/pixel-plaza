import { useEffect, useRef, useState } from 'react';
import {
  TUNING_KNOBS,
  applyTuningOverrides,
  computeEnemyTtk,
  getTuningDefault,
  getTuningOverrides,
  getTuningValue,
  type TuningKnob,
} from '@shared/combatTuning';
import { ChevronDown, ChevronRight, RotateCcw, X } from 'lucide-react';
import { isTypingInField } from '../world/PlazaCanvas';

interface CombatTuningPanelProps {
  /** Bumps when the server broadcasts new tuning, to re-read live values. */
  rev: number;
  onChange: (overrides: Record<string, number>, reset?: boolean) => void;
  onSave: () => void;
}

const GROUPS = new Map<string, TuningKnob[]>();
for (const k of TUNING_KNOBS) {
  const list = GROUPS.get(k.group) ?? [];
  list.push(k);
  GROUPS.set(k.group, list);
}

const SEND_INTERVAL_MS = 100;

/** Dev-only live combat tuning. Toggle with the backquote key. */
export function CombatTuningPanel({ rev, onChange, onSave }: CombatTuningPanelProps) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['global']));
  const [, setLocalRev] = useState(0);
  const pending = useRef<Record<string, number>>({});
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '`' || e.repeat) return;
      const active = document.activeElement as HTMLInputElement | null;
      if (isTypingInField() && active?.type !== 'range') return;
      e.preventDefault();
      setOpen((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    []
  );

  void rev; // re-render trigger only; values are read live below
  if (!open) return null;

  const flush = () => {
    timer.current = null;
    const patch = pending.current;
    pending.current = {};
    if (Object.keys(patch).length > 0) onChange(patch);
  };

  const setValue = (path: string, value: number) => {
    if (!Number.isFinite(value)) return;
    applyTuningOverrides({ [path]: value }); // local echo; server broadcast confirms
    pending.current[path] = getTuningValue(path)!;
    setLocalRev((n) => n + 1);
    if (timer.current === null) timer.current = window.setTimeout(flush, SEND_INTERVAL_MS);
  };

  const q = filter.trim().toLowerCase();
  const changedCount = Object.keys(getTuningOverrides()).length;

  return (
    <div className="fixed bottom-3 right-3 top-16 z-40 flex w-80 flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-900/95 text-slate-200 shadow-2xl shadow-black/60 backdrop-blur-xl">
      <div className="flex items-center gap-1.5 border-b border-white/10 px-3 py-2">
        <h2 className="mr-auto text-xs font-extrabold tracking-tight text-white">
          Tuning {changedCount > 0 && <span className="text-amber-300">· {changedCount}</span>}
        </h2>
        <button
          type="button"
          onClick={() => {
            pending.current = {};
            onChange({}, true);
          }}
          className="cursor-pointer rounded-md bg-white/10 px-2 py-1 text-[10px] font-bold hover:bg-white/20"
        >
          Reset all
        </button>
        <button
          type="button"
          onClick={() =>
            void navigator.clipboard?.writeText(JSON.stringify(getTuningOverrides(), null, 2))
          }
          className="cursor-pointer rounded-md bg-white/10 px-2 py-1 text-[10px] font-bold hover:bg-white/20"
        >
          Copy JSON
        </button>
        <button
          type="button"
          onClick={() => {
            flush();
            onSave();
          }}
          className="cursor-pointer rounded-md bg-amber-400/25 px-2 py-1 text-[10px] font-bold text-amber-100 hover:bg-amber-400/40"
        >
          Save
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close"
          className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
      <input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filter"
        aria-label="Filter knobs"
        className="mx-3 my-2 rounded-md border border-white/10 bg-slate-950/60 px-2 py-1 text-xs text-white outline-none focus:border-amber-300/50"
      />
      <div className="flex-1 overflow-y-auto px-3 pb-3">
        <div className="mb-2 rounded-md bg-slate-950/50 px-2 py-1.5 text-[10px]" title="Solo, starter gear, sword C1-C3">
          <div className="mb-0.5 font-extrabold uppercase tracking-wider text-slate-400">TTK · hits · stagger sword/bomb · dmg % HP</div>
          {computeEnemyTtk().map((r) => (
            <div key={r.id} className="flex gap-1.5">
              <span className="w-24 shrink-0 truncate">{r.name}</span>
              <span className="w-6 shrink-0 text-right font-bold text-amber-200">{r.hits}</span>
              <span className="w-10 shrink-0 text-right font-bold text-orange-300" title="Sword hits / bombs to stagger">
                {r.swordHitsToStagger}/{r.bombsToStagger}
              </span>
              <span className="truncate text-slate-400">
                {r.abilities.map((a) => `${a.name} ${a.pct}%`).join(' · ')}
              </span>
            </div>
          ))}
        </div>
        {[...GROUPS].map(([group, knobs]) => {
          const rows = q
            ? knobs.filter((k) => k.label.toLowerCase().includes(q) || k.path.toLowerCase().includes(q))
            : knobs;
          if (rows.length === 0) return null;
          const isOpen = q !== '' || expanded.has(group);
          return (
            <div key={group} className="mb-1">
              <button
                type="button"
                onClick={() =>
                  setExpanded((prev) => {
                    const next = new Set(prev);
                    if (next.has(group)) next.delete(group);
                    else next.add(group);
                    return next;
                  })
                }
                className="flex w-full cursor-pointer items-center gap-1 py-1 text-[11px] font-extrabold uppercase tracking-wider text-slate-400 hover:text-white"
              >
                {isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                {group}
                <span className="font-normal text-slate-500">{rows.length}</span>
              </button>
              {isOpen &&
                rows.map((k) => {
                  const value = getTuningValue(k.path)!;
                  const def = getTuningDefault(k.path)!;
                  const changed = value !== def;
                  return (
                    <div key={k.path} title={k.path} className="flex items-center gap-1.5 py-0.5">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${changed ? 'bg-amber-300' : 'bg-transparent'}`}
                      />
                      <span className="w-24 shrink-0 truncate text-[11px]">{k.label}</span>
                      <input
                        type="range"
                        min={k.min}
                        max={k.max}
                        step={k.step}
                        value={value}
                        onChange={(e) => setValue(k.path, Number(e.target.value))}
                        onPointerUp={flush}
                        aria-label={k.label}
                        className="min-w-0 flex-1 accent-amber-400"
                      />
                      <input
                        type="number"
                        min={k.min}
                        max={k.max}
                        step={k.step}
                        value={value}
                        onChange={(e) => {
                          if (e.target.value !== '') setValue(k.path, Number(e.target.value));
                        }}
                        aria-label={`${k.label} value`}
                        className="w-14 rounded border border-white/10 bg-slate-950/60 px-1 text-right text-[11px] text-white outline-none"
                      />
                      <span className="w-5 shrink-0 text-[10px] text-slate-500">{k.unit ?? ''}</span>
                      <button
                        type="button"
                        onClick={() => setValue(k.path, def)}
                        disabled={!changed}
                        aria-label={`Reset ${k.label}`}
                        className="cursor-pointer text-slate-500 hover:text-white disabled:invisible"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
