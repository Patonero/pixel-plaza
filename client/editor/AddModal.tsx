import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Circle, Clock, DoorOpen, LayoutGrid, Lightbulb, MapPin, Search, Skull, Square, Star, Swords, User, X, type LucideIcon } from 'lucide-react';
import { useStoredIdSet } from '../hooks/useUiHelpers';
import { ADD_CATEGORIES, ADD_ENTRIES, ADD_ENTRY_BY_ID, searchEntries, type AddEntry } from './addCatalog';
import { DecorThumb } from './DecorThumb';
import { LAYERS, type LayerId } from './mapGeometry';

const FAV_KEY = 'pp_editor_add_fav';
const RECENT_KEY = 'pp_editor_add_recent';
const RECENT_MAX = 8;

export function readRecent(): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && ADD_ENTRY_BY_ID.has(x)) : [];
  } catch {
    return [];
  }
}

export function pushRecent(id: string): void {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...readRecent().filter((x) => x !== id)].slice(0, RECENT_MAX)));
  } catch {}
}

const LAYER_ICON: Record<LayerId, LucideIcon> = {
  zones: Square,
  obstacles: Circle,
  portals: DoorOpen,
  props: Box,
  spawns: MapPin,
  arena: Swords,
  lights: Lightbulb,
  npcs: User,
  mobs: Skull,
  decor: Square,
};
const LAYER_COLOR = Object.fromEntries(LAYERS.map((l) => [l.id, l.color])) as Record<LayerId, string>;
const CATEGORY_LABEL = new Map(ADD_CATEGORIES.map((c) => [c.id, c.label]));

function Thumb({ entry, size }: { entry: AddEntry; size: number }) {
  if (entry.decorKind) return <DecorThumb kind={entry.decorKind} size={size} />;
  const Icon = LAYER_ICON[entry.layer];
  return (
    <span className="flex shrink-0 items-center justify-center rounded bg-black/30" style={{ width: size, height: size, color: LAYER_COLOR[entry.layer] }} aria-hidden>
      <Icon style={{ width: size * 0.55, height: size * 0.55 }} />
    </span>
  );
}

type Filter = 'all' | 'fav' | 'recent' | string;

/** Add dialog (#337): search, categories, favorites and recents; picking an entry hands it to the place tool. */
export function AddModal({ onPick, onClose }: { onPick: (entry: AddEntry) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [hi, setHi] = useState(0);
  const { ids: favs, toggle: toggleFav } = useStoredIdSet(FAV_KEY);
  const [recent] = useState(readRecent);
  const rows = useRef<(HTMLDivElement | null)[]>([]);

  const results = useMemo(() => {
    const pool =
      filter === 'all'
        ? ADD_ENTRIES
        : filter === 'fav'
          ? ADD_ENTRIES.filter((e) => favs.has(e.id))
          : filter === 'recent'
            ? recent.map((id) => ADD_ENTRY_BY_ID.get(id)!)
            : ADD_ENTRIES.filter((e) => e.category === filter);
    return query.trim() ? searchEntries(pool, query) : pool;
  }, [filter, favs, recent, query]);

  useEffect(() => {
    setHi(0);
  }, [query, filter]);
  useEffect(() => {
    rows.current[hi]?.scrollIntoView({ block: 'nearest' });
  }, [hi]);
  const current = results[Math.min(hi, results.length - 1)];

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setHi((h) => Math.max(0, Math.min(results.length - 1, h + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter' && current) onPick(current);
    else if (e.key === 'Escape') onClose();
  };

  const side = (id: Filter, label: string, icon: React.ReactNode, count?: number) => (
    <button
      key={id}
      type="button"
      aria-pressed={filter === id}
      onClick={() => setFilter(id)}
      className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-left ${filter === id ? 'bg-white/10 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'}`}
    >
      {icon}
      <span className="flex-1 truncate">{label}</span>
      {count !== undefined && <span className="text-[10px] tabular-nums text-slate-500">{count}</span>}
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label="Add" className="flex h-[min(620px,85vh)] w-[min(920px,94vw)] flex-col overflow-hidden rounded-2xl bg-slate-900 text-sm text-slate-200 shadow-2xl ring-1 ring-white/10" onKeyDown={onKey}>
        <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
          <Search className="h-4 w-4 text-slate-500" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            aria-label="Search"
            className="flex-1 bg-transparent py-1 outline-none placeholder:text-slate-600"
          />
          <button type="button" aria-label="Close" onClick={onClose} className="cursor-pointer rounded-lg p-1 text-slate-500 hover:bg-white/10 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <nav className="w-44 shrink-0 space-y-0.5 overflow-y-auto border-r border-white/10 p-2 text-xs">
            {side('all', 'All', <LayoutGrid className="h-3.5 w-3.5" />, ADD_ENTRIES.length)}
            {side('fav', 'Favorites', <Star className="h-3.5 w-3.5" />, favs.size)}
            {side('recent', 'Recent', <Clock className="h-3.5 w-3.5" />, recent.length)}
            <div className="my-1 border-t border-white/10" />
            {ADD_CATEGORIES.map((c) => {
              const n = ADD_ENTRIES.filter((e) => e.category === c.id).length;
              return n ? side(c.id, c.label, <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c.color }} />, n) : null;
            })}
          </nav>
          <div role="listbox" aria-label="Matches" className="min-w-0 flex-1 overflow-y-auto p-1">
            {results.map((e, i) => (
              <div
                key={e.id}
                ref={(el) => {
                  rows.current[i] = el;
                }}
                role="option"
                aria-selected={i === hi}
                onMouseEnter={() => setHi(i)}
                onClick={() => onPick(e)}
                className={`group flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-left ${i === hi ? 'bg-white/10' : ''}`}
              >
                <Thumb entry={e} size={28} />
                <span className="flex-1 truncate">{e.label}</span>
                <span className="text-[10px] uppercase tracking-wider" style={{ color: LAYER_COLOR[e.layer] }}>{CATEGORY_LABEL.get(e.category)}</span>
                <button
                  type="button"
                  aria-label={favs.has(e.id) ? 'Unfavorite' : 'Favorite'}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    toggleFav(e.id);
                  }}
                  className={`cursor-pointer rounded p-0.5 hover:bg-white/10 ${favs.has(e.id) ? 'text-amber-300' : 'text-slate-600 opacity-0 group-hover:opacity-100'}`}
                >
                  <Star className="h-3.5 w-3.5" fill={favs.has(e.id) ? 'currentColor' : 'none'} />
                </button>
              </div>
            ))}
            {!results.length && <div className="p-4 text-center text-slate-500">No matches</div>}
          </div>
          <aside className="w-56 shrink-0 border-l border-white/10 p-3">
            {current && (
              <div className="flex flex-col items-center gap-2 text-center">
                <Thumb entry={current} size={96} />
                <div className="font-bold text-white">{current.label}</div>
                <div className="text-[10px] uppercase tracking-wider" style={{ color: LAYER_COLOR[current.layer] }}>{CATEGORY_LABEL.get(current.category)}</div>
                <div className="text-xs text-slate-400">{current.blurb}</div>
                <code className="text-[10px] text-slate-600">{current.id}</code>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
