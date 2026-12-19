import { useRef, useState } from 'react';
import {
  POCKET_ITEMS,
  getPocketItemDef,
  type PlayerEconomyState,
  type PocketItemId,
} from '@shared/economy';
import { BookOpen } from 'lucide-react';
import { useDismissible } from '../hooks/useUiHelpers';

const SHOP_ITEMS = POCKET_ITEMS.filter(
  (item) => 'shopPrice' in item && typeof item.shopPrice === 'number'
);

interface PocketPopoverProps {
  economy: PlayerEconomyState;
  onUseItem: (itemId: PocketItemId) => void;
  onBuyItem: (itemId: PocketItemId) => void;
  onOpenCodex?: () => void;
  onClose: () => void;
}

export function PocketPopover({
  economy,
  onUseItem,
  onBuyItem,
  onOpenCodex,
  onClose,
}: PocketPopoverProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [tab, setTab] = useState<'pocket' | 'shop'>('pocket');
  const [hoveredId, setHoveredId] = useState<PocketItemId | null>(null);

  useDismissible(containerRef, true, onClose);

  const clampedDaily = Math.min(economy.dailyEarned, economy.dailyCap);
  const dailyPct =
    economy.dailyCap > 0
      ? Math.min(100, Math.round((clampedDaily / economy.dailyCap) * 100))
      : 0;

  const slotCount = Math.max(12, Math.ceil(economy.pocket.length / 4) * 4);
  const hoveredSlot = hoveredId
    ? economy.pocket.find((s) => s.itemId === hoveredId) ?? null
    : null;
  const hoveredItem = hoveredSlot ? getPocketItemDef(hoveredSlot.itemId) : null;

  return (
    <div
      ref={containerRef}
      className="max-h-[calc(100vh-9.5rem)] w-72 overflow-y-auto rounded-2xl border border-white/15 bg-slate-900/95 p-3 shadow-2xl shadow-black/50 backdrop-blur-xl sm:w-80"
    >
      {/* Header: Title + Sunbeam Balance + Codex + Pocket/Shop Switch */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-bold text-white">Pocket</span>
          <span className="inline-flex items-center rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold tabular-nums text-amber-200">
            ☀ {economy.sunbeams}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onOpenCodex && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCodex();
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-amber-300/25 bg-amber-400/10 px-2 py-1 text-[11px] font-semibold text-amber-200 transition hover:border-amber-300/50 hover:bg-amber-400/20 hover:text-amber-100"
            >
              <BookOpen className="h-3 w-3" />
              <span>Codex</span>
            </button>
          )}

          <div className="inline-flex rounded-xl bg-white/8 p-0.5 text-[11px] font-semibold">
            {(['pocket', 'shop'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`cursor-pointer rounded-lg px-2 py-1 capitalize transition ${
                  tab === t
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Daily Soft-Bonus Progress Bar */}
      <div className="mt-2.5 mb-3">
        <div className="mb-1 flex items-center justify-between text-[10px] font-medium text-slate-400">
          <span>
            Daily {clampedDaily}/{economy.dailyCap} ☀
          </span>
          {clampedDaily >= economy.dailyCap && (
            <span className="text-amber-300">Maxed</span>
          )}
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-amber-400 transition-all duration-300"
            style={{ width: `${dailyPct}%` }}
          />
        </div>
      </div>

      {tab === 'pocket' ? (
        <>
          <div className="grid max-h-56 grid-cols-4 gap-1.5 overflow-y-auto pr-0.5">
            {Array.from({ length: slotCount }, (_, idx) => {
              const slot = economy.pocket[idx];
              if (!slot) {
                return (
                  <div
                    key={`empty-${idx}`}
                    aria-hidden="true"
                    className="h-14 rounded-xl border border-dashed border-white/10 bg-white/[0.02]"
                  />
                );
              }

              const item = getPocketItemDef(slot.itemId);
              const isGear = item.category === 'gear';
              const equipped = !isGear && economy.equippedItemId === slot.itemId;

              return (
                <button
                  key={slot.itemId}
                  type="button"
                  onClick={() => onUseItem(slot.itemId)}
                  onMouseEnter={() => setHoveredId(slot.itemId)}
                  onMouseLeave={() =>
                    setHoveredId((cur) => (cur === slot.itemId ? null : cur))
                  }
                  onFocus={() => setHoveredId(slot.itemId)}
                  onBlur={() =>
                    setHoveredId((cur) => (cur === slot.itemId ? null : cur))
                  }
                  aria-label={`${item.name}${isGear ? ' (Gear)' : equipped ? ' (Held)' : ''}`}
                  aria-pressed={equipped}
                  className={`relative flex h-14 cursor-pointer items-center justify-center rounded-xl border transition active:scale-95 ${
                    equipped
                      ? 'border-emerald-400 bg-emerald-500/15 ring-2 ring-emerald-400/50'
                      : 'border-white/12 bg-white/6 hover:border-white/30 hover:bg-white/12'
                  }`}
                >
                  {equipped && (
                    <span
                      title="Held"
                      className="absolute left-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]"
                    />
                  )}
                  <span className="text-xl leading-none">{item.emoji}</span>
                  {slot.qty > 1 && (
                    <span className="absolute bottom-1 right-1 rounded-md bg-slate-950/85 px-1 py-0.5 text-[9px] font-bold leading-none tabular-nums text-slate-200">
                      ×{slot.qty}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {hoveredItem && (
            <div className="mt-2.5 flex flex-col justify-center rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-[11px] font-semibold text-white">
                  {hoveredItem.name}
                </p>
                {hoveredItem.category === 'gear' ? (
                  <span className="shrink-0 rounded-md border border-sky-300/25 bg-sky-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200">
                    Gear
                  </span>
                ) : (
                  <span className="shrink-0 text-[10px] font-semibold text-amber-200/90">
                    {hoveredItem.category === 'consumable'
                      ? 'Use'
                      : economy.equippedItemId === hoveredItem.id
                        ? 'Unequip'
                        : 'Hold'}
                  </span>
                )}
              </div>
              <p className="truncate text-[10px] text-slate-400">
                {hoveredItem.description}
              </p>
            </div>
          )}
        </>
      ) : (
        <div className="max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
          {SHOP_ITEMS.map((item) => {
            const ownedUnique =
              'uniqueOwned' in item &&
              Boolean(item.uniqueOwned) &&
              economy.pocket.some((s) => s.itemId === item.id);
            const canAfford = economy.sunbeams >= item.shopPrice;
            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 text-lg leading-none">{item.emoji}</span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white">{item.name}</p>
                    <p className="truncate text-[10px] text-slate-400">
                      {item.description}
                    </p>
                  </div>
                </div>
                {ownedUnique ? (
                  <button
                    type="button"
                    disabled
                    className="shrink-0 cursor-default rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300"
                  >
                    Owned ✓
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={() => onBuyItem(item.id)}
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold tabular-nums transition ${
                      canAfford
                        ? 'cursor-pointer bg-amber-400 text-slate-950 hover:bg-amber-300 active:scale-95'
                        : 'cursor-not-allowed bg-white/8 text-slate-500'
                    }`}
                  >
                    ☀ {item.shopPrice}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
