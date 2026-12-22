import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CLUB_DECOR_ITEMS, CLUB_GRID_MAX_ITEMS } from '@shared/clubs';
import {
  LOFT_ITEMS,
  LOFT_MAX_ITEMS,
  decodeLoftShareCode,
  encodeLoftShareCode,
  type GridLayoutItem,
  type LoftDoor,
  type LoftLayoutItem,
  type LoftState,
} from '@shared/lofts';
import {
  Check,
  DoorOpen,
  Download,
  Link2,
  Lock,
  Pencil,
  RotateCw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { drawLoftItemPreview } from '../world/drawLoft';
import { drawClubDecorPreview } from '../world/drawPlaza';
import type { LoftPlacing } from '../world/loftEdit';

/** What one grid editor offers: Personal Loft furniture or Club Lounge decor */
export interface GridCatalog {
  tabs: readonly { id: string; label: string }[];
  items: readonly { id: string; name: string; tab: string }[];
  maxItems: number;
  drawPreview: (ctx: CanvasRenderingContext2D, itemId: string, size: number) => void;
}

export const LOFT_CATALOG: GridCatalog = {
  tabs: [
    { id: 'seating', label: 'Seating' },
    { id: 'decor', label: 'Decor' },
    { id: 'vibes', label: 'Vibes' },
  ],
  items: LOFT_ITEMS,
  maxItems: LOFT_MAX_ITEMS,
  drawPreview: drawLoftItemPreview,
};

export const CLUB_CATALOG: GridCatalog = {
  tabs: [
    { id: 'wall', label: 'Wall' },
    { id: 'corner', label: 'Corner' },
    { id: 'table', label: 'Table' },
    { id: 'center', label: 'Rugs' },
  ],
  items: CLUB_DECOR_ITEMS.map((i) => ({ id: i.id, name: i.label, tab: i.category })),
  maxItems: CLUB_GRID_MAX_ITEMS,
  drawPreview: drawClubDecorPreview,
};

interface LoftHudProps {
  /** Door, share and import controls: Personal Lofts only */
  loft?: LoftState;
  layout: readonly GridLayoutItem[];
  catalog: GridCatalog;
  editing: boolean;
  placing: LoftPlacing | null;
  onSetEditing: (editing: boolean) => void;
  onSetPlacing: (placing: LoftPlacing | null) => void;
  // Method syntax: each grid passes its own narrower item type
  onSetLayout(layout: GridLayoutItem[]): void;
  onSetDoor?: (door: LoftDoor) => void;
  showToast: (message: string) => void;
}

const DOORS: { id: LoftDoor; label: string; Icon: typeof Lock }[] = [
  { id: 'open', label: 'Open', Icon: DoorOpen },
  { id: 'unlisted', label: 'Unlisted', Icon: Link2 },
  { id: 'locked', label: 'Locked', Icon: Lock },
];

const pillBtn =
  'inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] font-bold transition';

function LoftItemIcon({
  itemId,
  drawPreview,
  size = 36,
}: {
  itemId: string;
  drawPreview: GridCatalog['drawPreview'];
  size?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPreview(ctx, itemId, size);
  }, [itemId, drawPreview, size]);
  return <canvas ref={ref} style={{ width: size, height: size }} aria-hidden="true" />;
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable));
}

export function LoftHud({
  loft,
  layout,
  catalog,
  editing,
  placing,
  onSetEditing,
  onSetPlacing,
  onSetLayout,
  onSetDoor,
  showToast,
}: LoftHudProps) {
  const [tab, setTab] = useState(catalog.tabs[0]!.id);
  const [importOpen, setImportOpen] = useState(false);
  const [importCode, setImportCode] = useState('');
  const [importError, setImportError] = useState(false);
  const [pendingImport, setPendingImport] = useState<LoftLayoutItem[] | null>(null);

  const removeHeld = () => {
    if (placing?.fromIndex == null) return;
    onSetLayout(layout.filter((_, i) => i !== placing.fromIndex));
    onSetPlacing(null);
  };

  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || !placing) return;
      const key = e.key.toLowerCase();
      if (key === 'r' && !e.repeat) {
        e.preventDefault();
        onSetPlacing({ ...placing, rot: (placing.rot + 1) % 4 });
      } else if (key === 'escape') {
        onSetPlacing(null);
      } else if ((key === 'delete' || key === 'backspace') && placing.fromIndex !== null) {
        e.preventDefault();
        onSetLayout(layout.filter((_, i) => i !== placing.fromIndex));
        onSetPlacing(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, placing, layout, onSetPlacing, onSetLayout]);

  const handleShare = () => {
    if (!loft) return;
    const code = encodeLoftShareCode(loft.layout);
    if (!navigator.clipboard) {
      showToast('Copy failed');
      return;
    }
    navigator.clipboard.writeText(code).then(
      () => showToast('Copied'),
      () => showToast('Copy failed')
    );
  };

  const handleImportSubmit = (e: FormEvent) => {
    e.preventDefault();
    const layout = decodeLoftShareCode(importCode);
    setImportError(!layout);
    setPendingImport(layout);
  };

  const closeImport = () => {
    setImportOpen(false);
    setImportCode('');
    setImportError(false);
    setPendingImport(null);
  };

  return (
    <>
      {loft && (
        <div className="pointer-events-auto fixed left-1/2 top-16 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5">
          <div className="inline-flex max-w-[calc(100vw-2rem)] items-center gap-1.5 rounded-full border border-amber-300/45 bg-slate-900/92 p-1 text-xs font-bold text-amber-100 shadow-xl shadow-black/45 backdrop-blur-md">
            <button
              type="button"
              aria-label="Edit loft"
              aria-pressed={editing}
              onClick={() => onSetEditing(!editing)}
              className={`${pillBtn} ${
                editing ? 'bg-amber-400 text-slate-950 hover:bg-amber-300' : 'bg-white/10 text-slate-100 hover:bg-white/20'
              }`}
            >
              {editing ? <Check className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
              {editing ? 'Done' : 'Edit'}
            </button>

            <div role="radiogroup" aria-label="Door" className="flex rounded-full bg-white/5 p-0.5">
              {DOORS.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={loft.door === id}
                  aria-label={`Door ${label}`}
                  title={label}
                  onClick={() => loft.door !== id && onSetDoor?.(id)}
                  className={`inline-flex h-6 cursor-pointer items-center gap-1 rounded-full px-2 text-[11px] font-bold transition ${
                    loft.door === id ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              aria-label="Share layout"
              title="Share"
              onClick={handleShare}
              className={`${pillBtn} bg-white/10 text-slate-100 hover:bg-white/20`}
            >
              <Share2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Share</span>
            </button>
            <button
              type="button"
              aria-label="Import layout"
              aria-expanded={importOpen}
              title="Import"
              onClick={() => (importOpen ? closeImport() : setImportOpen(true))}
              className={`${pillBtn} bg-white/10 text-slate-100 hover:bg-white/20`}
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Import</span>
            </button>
          </div>

          {importOpen && (
            <div className="w-72 rounded-2xl border border-white/15 bg-slate-900/95 p-2 shadow-2xl shadow-black/50 backdrop-blur-xl">
              {pendingImport ? (
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-xs font-bold text-white">Replace layout?</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onSetPlacing(null);
                        onSetLayout(pendingImport);
                        closeImport();
                      }}
                      className={`${pillBtn} bg-amber-400 text-slate-950 hover:bg-amber-300`}
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingImport(null)}
                      className={`${pillBtn} bg-white/10 text-slate-200 hover:bg-white/20`}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleImportSubmit} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    aria-label="Share code"
                    value={importCode}
                    onChange={(e) => {
                      setImportCode(e.target.value);
                      setImportError(false);
                    }}
                    placeholder="PPL1.…"
                    className="min-w-0 flex-1 rounded-xl border border-white/12 bg-slate-950/75 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-300 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!importCode.trim()}
                    className={`${pillBtn} bg-amber-400 text-slate-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40`}
                  >
                    Load
                  </button>
                </form>
              )}
              {importError && (
                <p role="alert" className="mt-1 px-1 text-[11px] font-bold text-rose-300">
                  Invalid code
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {editing && (
        <div className="pointer-events-auto fixed bottom-20 left-1/2 z-20 w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl border border-white/15 bg-slate-900/92 p-2 shadow-2xl shadow-black/50 backdrop-blur-xl">
          <div className="mb-1.5 flex items-center gap-1.5">
            <div role="tablist" aria-label="Catalog" className="flex rounded-full bg-white/5 p-0.5">
              {catalog.tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition ${
                    tab === t.id ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <span
              className={`ml-auto text-[11px] font-bold tabular-nums ${
                layout.length >= catalog.maxItems ? 'text-rose-300' : 'text-slate-300'
              }`}
            >
              {layout.length}/{catalog.maxItems}
            </span>
            {placing && (
              <>
                <button
                  type="button"
                  aria-label="Rotate"
                  title="Rotate (R)"
                  onClick={() => onSetPlacing({ ...placing, rot: (placing.rot + 1) % 4 })}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-200 transition hover:bg-white/20"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
                {placing.fromIndex !== null && (
                  <button
                    type="button"
                    aria-label="Remove item"
                    title="Remove (Del)"
                    onClick={removeHeld}
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-rose-500/20 text-rose-200 transition hover:bg-rose-500/35"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Cancel"
                  title="Cancel (Esc)"
                  onClick={() => onSetPlacing(null)}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
          <div className="flex gap-1.5 overflow-x-auto">
            {catalog.items.filter((item) => item.tab === tab).map((item) => {
              const held = placing?.fromIndex === null && placing.itemId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-label={item.name}
                  aria-pressed={held}
                  data-loft-item={item.id}
                  onClick={() => onSetPlacing(held ? null : { itemId: item.id, rot: 0, fromIndex: null })}
                  className={`flex w-16 shrink-0 cursor-pointer flex-col items-center gap-0.5 rounded-xl border p-1 transition ${
                    held
                      ? 'border-amber-300 bg-amber-400/15'
                      : 'border-white/10 bg-white/5 hover:border-white/30 hover:bg-white/10'
                  }`}
                >
                  <LoftItemIcon itemId={item.id} drawPreview={catalog.drawPreview} />
                  <span className="w-full truncate text-center text-[10px] font-semibold text-slate-200">
                    {item.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
