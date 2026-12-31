import { useEffect, useRef, useState } from 'react';
import {
  CODEX_SPECIES,
  MUSEUM_DONATION_REWARD,
  type CodexCategory,
  type CodexOverviewState,
  type SpeciesId,
  type SpeciesRarity,
} from '@shared/codex';
import type { PlayerEconomyState } from '@shared/economy';
import { KEYWORDS, KEYWORD_SLOTS, KEYWORD_SLOT_LABELS } from '@shared/keywords';
import { BookOpen, Lock, X } from 'lucide-react';

export interface MuseumModalProps {
  mode: 'museum' | 'codex';
  codex: CodexOverviewState;
  economy: PlayerEconomyState;
  /** Owned Deepways keyword ids */
  keywords: readonly string[];
  onDonate: (speciesId: SpeciesId) => Promise<void> | void;
  onClose: () => void;
}

type FilterTab = 'all' | CodexCategory | 'keywords';

const RARITY_CARD_STYLES: Record<SpeciesRarity, string> = {
  common: 'border-white/15 bg-white/[0.04]',
  uncommon: 'border-emerald-400/35 bg-emerald-500/[0.06]',
  rare: 'border-sky-400/40 bg-sky-500/[0.07]',
  mythic: 'border-amber-300/50 bg-amber-400/[0.09]',
};

const RARITY_BADGE_STYLES: Record<SpeciesRarity, string> = {
  common: 'bg-white/10 text-slate-300',
  uncommon: 'bg-emerald-500/20 text-emerald-200',
  rare: 'bg-sky-500/20 text-sky-200',
  mythic: 'bg-amber-400/25 text-amber-200',
};

const RARITY_DOT_STYLES: Record<SpeciesRarity, string> = {
  common: 'bg-slate-400/45',
  uncommon: 'bg-emerald-400/70',
  rare: 'bg-sky-400/80',
  mythic: 'bg-amber-300/90',
};

const FILTER_TABS: readonly { id: FilterTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'fish', label: 'Fish' },
  { id: 'forage', label: 'Forage' },
  { id: 'keywords', label: 'Keywords' },
];

export function MuseumModal({
  mode,
  codex,
  economy,
  keywords,
  onDonate,
  onClose,
}: MuseumModalProps) {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [donatingId, setDonatingId] = useState<SpeciesId | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const discoveredMap = new Map(codex.discovered.map((d) => [d.speciesId, d]));
  const museumMap = new Map(codex.museum.map((m) => [m.speciesId, m]));
  const pocketQtyMap = new Map<string, number>(
    economy.pocket.map((slot) => [slot.itemId, slot.qty])
  );

  const visibleSpecies =
    filter === 'all'
      ? CODEX_SPECIES
      : CODEX_SPECIES.filter((species) => species.category === filter);
  const ownedKeywords = new Set(keywords);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-amber-200/20 bg-slate-900/95 shadow-2xl shadow-black/60 backdrop-blur-xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-300/30">
              <BookOpen className="h-4 w-4" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-extrabold tracking-tight text-white">
                {mode === 'museum' ? 'Cozy Library Museum' : 'Codex'}
              </h2>
              {filter === 'keywords' ? (
                <span className="rounded-full bg-violet-400/15 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-violet-200">
                  {ownedKeywords.size}/{KEYWORDS.length} owned
                </span>
              ) : (
                <>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-200">
                    {codex.discovered.length}/{CODEX_SPECIES.length} found
                  </span>
                  <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-amber-200">
                    {codex.museum.length}/{CODEX_SPECIES.length} donated
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl bg-white/8 p-0.5 text-[11px] font-semibold">
              {FILTER_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
                    filter === tab.id
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close museum"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {filter === 'keywords' ? (
          <div className="grid grid-cols-3 gap-2.5 overflow-y-auto p-4">
            {KEYWORD_SLOTS.map((slot) => {
              const words = KEYWORDS.filter((k) => k.slot === slot);
              return (
                <div key={slot} className="flex flex-col gap-1.5 rounded-2xl border border-white/8 bg-white/[0.02] p-2.5">
                  <div className="flex items-center justify-between px-1 text-[11px] font-bold text-slate-300">
                    <span>{KEYWORD_SLOT_LABELS[slot]}</span>
                    <span className="tabular-nums text-slate-400">
                      {words.filter((k) => ownedKeywords.has(k.id)).length}/{words.length}
                    </span>
                  </div>
                  {words.map((k) =>
                    ownedKeywords.has(k.id) ? (
                      <div key={k.id} className="rounded-lg border border-violet-300/35 bg-violet-400/10 px-2 py-1.5 text-xs font-bold text-violet-100">
                        {k.label}
                      </div>
                    ) : (
                      <div key={k.id} className="flex items-center gap-1.5 rounded-lg border border-white/8 px-2 py-1.5 text-xs font-semibold tracking-wider text-slate-500">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        ???
                      </div>
                    )
                  )}
                </div>
              );
            })}
          </div>
        ) : (
        /* 4-column Silhouette Grid */
        <div className="overflow-y-auto p-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {visibleSpecies.map((species) => {
              const disc = discoveredMap.get(species.id);
              const donation = museumMap.get(species.id);
              const ownedQty = pocketQtyMap.get(species.id) ?? 0;
              const unlocked = Boolean(disc || donation || ownedQty > 0);

              if (!unlocked) {
                return (
                  <div
                    key={species.id}
                    className="relative flex min-h-[124px] flex-col items-center justify-center gap-2 rounded-2xl border border-white/8 bg-white/[0.02] p-3"
                  >
                    <span
                      title={species.rarity}
                      className={`absolute right-2.5 top-2.5 h-2 w-2 rounded-full ${RARITY_DOT_STYLES[species.rarity]}`}
                    />
                    <span
                      aria-hidden="true"
                      className="select-none text-3xl leading-none opacity-30 brightness-0 grayscale"
                    >
                      {species.emoji}
                    </span>
                    <span className="text-xs font-semibold tracking-wider text-slate-500">
                      ???
                    </span>
                  </div>
                );
              }

              return (
                <div
                  key={species.id}
                  className={`flex min-h-[124px] flex-col items-center rounded-2xl border p-2.5 transition ${RARITY_CARD_STYLES[species.rarity]}`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${RARITY_BADGE_STYLES[species.rarity]}`}
                    >
                      {species.rarity}
                    </span>
                    {disc && (disc.caughtCount > 0 || (disc.bestSizeCm ?? 0) > 0) && (
                      <div className="flex shrink-0 items-center gap-1 text-[10px] font-bold tabular-nums">
                        {disc.bestSizeCm && disc.bestSizeCm > 0 ? (
                          <span className="text-sky-200/90">
                            {disc.bestSizeCm} cm
                          </span>
                        ) : null}
                        {disc.caughtCount > 0 && (
                          <span className="text-slate-300">
                            ×{disc.caughtCount}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <span className="my-1.5 select-none text-3xl leading-none">
                    {species.emoji}
                  </span>

                  <p className="line-clamp-1 text-center text-xs font-bold text-white">
                    {species.name}
                  </p>

                  <div className="mt-auto w-full pt-2">
                    {donation ? (
                      <div
                        title={`★ ${donation.donorName}`}
                        className="truncate rounded-lg border border-amber-300/35 bg-amber-400/15 px-2 py-1 text-center text-[10px] font-bold text-amber-200"
                      >
                        ★ {donation.donorName}
                      </div>
                    ) : mode === 'museum' && ownedQty > 0 ? (
                      <button
                        type="button"
                        disabled={donatingId !== null}
                        onClick={() => {
                          setDonatingId(species.id);
                          Promise.resolve(onDonate(species.id)).finally(() =>
                            setDonatingId(null)
                          );
                        }}
                        className={`w-full rounded-lg px-2 py-1 text-[11px] font-extrabold tabular-nums transition ${
                          donatingId !== null
                            ? 'cursor-not-allowed bg-amber-400/40 text-slate-900'
                            : 'cursor-pointer bg-amber-400 text-slate-950 hover:bg-amber-300 active:scale-95'
                        }`}
                      >
                        Donate +{MUSEUM_DONATION_REWARD}☀
                      </button>
                    ) : ownedQty > 0 ? (
                      <div className="rounded-lg bg-white/8 px-2 py-1 text-center text-[10px] font-semibold text-slate-300">
                        In pocket
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
