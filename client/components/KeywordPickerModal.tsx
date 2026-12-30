import { useEffect, useState } from 'react';
import { KEYWORDS, KEYWORD_SLOTS, resolveTraits, type ElementId, type KeywordSlot } from '@shared/keywords';
import { Layers, X } from 'lucide-react';

export interface KeywordPickerModalProps {
  /** Owned keyword ids */
  keywords: readonly string[];
  onEnter: (keywords: string[]) => void;
  onClose: () => void;
}

const SLOT_LABELS: Record<KeywordSlot, string> = { A: 'Element', B: 'Family', C: 'Depth' };
const ELEMENT_ICONS: Record<ElementId, string> = { fire: '🔥', water: '💧', nature: '🌿', wind: '🌀', shadow: '🌑' };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Deepway Gate (#389): one owned word per slot, then Enter */
export function KeywordPickerModal({ keywords, onEnter, onClose }: KeywordPickerModalProps) {
  const [picked, setPicked] = useState<Partial<Record<KeywordSlot, string>>>({});

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const owned = new Set(keywords);
  const rows = KEYWORD_SLOTS.map((slot) => ({ slot, words: KEYWORDS.filter((k) => k.slot === slot && owned.has(k.id)) }));
  // Default to the first owned word, so a new player can enter at once
  const triple = rows.map(({ slot, words }) => picked[slot] ?? words[0]?.id ?? '');
  const traits = resolveTraits(triple);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Deepway Gate"
        className="w-full max-w-md overflow-hidden rounded-3xl border border-amber-300/20 bg-slate-900/95 shadow-2xl shadow-black/65 backdrop-blur-xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/15 ring-1 ring-amber-300/30">
              <Layers className="h-4 w-4 text-amber-200" />
            </span>
            <h2 className="text-sm font-extrabold tracking-tight text-white">Deepway Gate</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-300 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          {rows.map(({ slot, words }, i) => (
            <div key={slot} className="flex items-center gap-3">
              <span className="w-14 shrink-0 text-[11px] font-bold uppercase tracking-wide text-slate-400">{SLOT_LABELS[slot]}</span>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={SLOT_LABELS[slot]}>
                {words.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    role="radio"
                    aria-checked={triple[i] === k.id}
                    onClick={() => setPicked((p) => ({ ...p, [slot]: k.id }))}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-bold transition ${
                      triple[i] === k.id
                        ? 'border-amber-300/60 bg-amber-400/25 text-amber-50'
                        : 'border-white/12 bg-white/5 text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
            </div>
          ))}

          <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3">
            <div className="flex flex-wrap gap-1.5 text-[11px] font-extrabold tabular-nums" data-testid="deepway-preview">
              {traits && (
                <>
                  <span className="rounded-full border border-sky-300/35 bg-sky-500/15 px-2 py-0.5 text-sky-100">Lv {traits.level}</span>
                  <span className="rounded-full border border-white/15 bg-white/8 px-2 py-0.5 text-slate-100">
                    {ELEMENT_ICONS[traits.element]} {cap(traits.element)}
                  </span>
                  <span className="rounded-full border border-white/15 bg-white/8 px-2 py-0.5 text-slate-100">{cap(traits.family)}</span>
                  <span className="rounded-full border border-violet-300/35 bg-violet-500/15 px-2 py-0.5 text-violet-100">{traits.floors} {traits.floors === 1 ? 'Floor' : 'Floors'}</span>
                </>
              )}
            </div>
            <button
              type="button"
              disabled={!traits}
              onClick={() => onEnter(triple)}
              className="shrink-0 cursor-pointer rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-lg shadow-amber-400/25 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Enter
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
