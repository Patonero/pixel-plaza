import { useEffect, useRef, useState } from 'react';
import {
  TRADE_MAX_ITEMS,
  TRADE_MAX_SUNBEAMS,
  getPocketItemDef,
  isItemTradable,
  type PlayerEconomyState,
  type PocketItemId,
  type PocketSlot,
} from '@shared/economy';
import type { TradeSessionState, TradeSideState } from '@shared/protocol';
import { ArrowLeftRight, X } from 'lucide-react';

export interface TradeModalProps {
  trade: TradeSessionState;
  selfConnectionId: string;
  economy: PlayerEconomyState;
  onUpdateOffer: (tradeId: string, items: PocketSlot[], sunbeams: number) => void;
  onLock: (tradeId: string) => void;
  onConfirm: (tradeId: string) => void;
  onCancel: (tradeId: string) => void;
}

function StatusPill({ side }: { side: TradeSideState }) {
  if (side.confirmed) {
    return (
      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-200 ring-1 ring-emerald-400/35">
        Confirmed ✓
      </span>
    );
  }
  if (side.locked) {
    return (
      <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-200 ring-1 ring-amber-300/35">
        Locked 🔒
      </span>
    );
  }
  return (
    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
      Unlocked
    </span>
  );
}

export function TradeModal({
  trade,
  selfConnectionId,
  economy,
  onUpdateOffer,
  onLock,
  onConfirm,
  onCancel,
}: TradeModalProps) {
  const isSideA = trade.a.connectionId === selfConnectionId;
  const selfSide = isSideA ? trade.a : trade.b;
  const partnerSide = isSideA ? trade.b : trade.a;

  const maxSunbeams = Math.min(economy.sunbeams, TRADE_MAX_SUNBEAMS);
  const [sunbeamText, setSunbeamText] = useState(() => String(selfSide.sunbeams));
  const sunbeamFocusedRef = useRef(false);

  useEffect(() => {
    if (!sunbeamFocusedRef.current) {
      setSunbeamText(String(selfSide.sunbeams));
    }
  }, [selfSide.sunbeams]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel(trade.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel, trade.id]);

  const handleAddItem = (itemId: PocketItemId) => {
    if (!isItemTradable(itemId)) return;
    const pocketSlot = economy.pocket.find((s) => s.itemId === itemId);
    if (!pocketSlot) return;

    const existing = selfSide.items.find((s) => s.itemId === itemId);
    const currentQty = existing?.qty ?? 0;
    if (currentQty >= pocketSlot.qty) return;
    if (!existing && selfSide.items.length >= TRADE_MAX_ITEMS) return;

    const nextItems: PocketSlot[] = existing
      ? selfSide.items.map((s) =>
          s.itemId === itemId ? { ...s, qty: s.qty + 1 } : s
        )
      : [...selfSide.items, { itemId, qty: 1 }];

    onUpdateOffer(trade.id, nextItems, selfSide.sunbeams);
  };

  const handleRemoveItem = (itemId: PocketItemId) => {
    const existing = selfSide.items.find((s) => s.itemId === itemId);
    if (!existing) return;

    const nextItems: PocketSlot[] =
      existing.qty > 1
        ? selfSide.items.map((s) =>
            s.itemId === itemId ? { ...s, qty: s.qty - 1 } : s
          )
        : selfSide.items.filter((s) => s.itemId !== itemId);

    onUpdateOffer(trade.id, nextItems, selfSide.sunbeams);
  };

  const handleSunbeamChange = (raw: string) => {
    setSunbeamText(raw);
    const parsed = raw.trim() === '' ? 0 : Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(0, Math.min(maxSunbeams, parsed));
    if (clamped !== selfSide.sunbeams) {
      onUpdateOffer(trade.id, selfSide.items, clamped);
    }
  };

  const handleSunbeamBlur = () => {
    sunbeamFocusedRef.current = false;
    const parsed = sunbeamText.trim() === '' ? 0 : Number.parseInt(sunbeamText, 10);
    const clamped = Number.isFinite(parsed)
      ? Math.max(0, Math.min(maxSunbeams, parsed))
      : 0;
    setSunbeamText(String(clamped));
    if (clamped !== selfSide.sunbeams) {
      onUpdateOffer(trade.id, selfSide.items, clamped);
    }
  };

  const offeredQtyMap = new Map<PocketItemId, number>(
    selfSide.items.map((s) => [s.itemId, s.qty])
  );

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-amber-300/25 bg-slate-900/95 shadow-2xl shadow-black/60 backdrop-blur-xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-300/30">
              <ArrowLeftRight className="h-4 w-4" />
            </div>
            <h2 className="truncate text-sm font-extrabold text-white">
              Trade · {partnerSide.username}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => onCancel(trade.id)}
            aria-label="Cancel trade"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {/* Two Side-by-Side Offer Panes */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Your Offer Pane */}
            <div
              className={`rounded-2xl border p-3 transition ${
                selfSide.confirmed
                  ? 'border-emerald-400/45 bg-emerald-500/[0.06]'
                  : selfSide.locked
                    ? 'border-amber-300/45 bg-amber-400/[0.06]'
                    : 'border-white/12 bg-white/[0.03]'
              }`}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-white">You</span>
                <StatusPill side={selfSide} />
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {Array.from({ length: TRADE_MAX_ITEMS }, (_, idx) => {
                  const slot = selfSide.items[idx];
                  if (!slot) {
                    return (
                      <div
                        key={`self-empty-${idx}`}
                        aria-hidden="true"
                        className="h-14 rounded-xl border border-dashed border-white/10 bg-white/[0.02]"
                      />
                    );
                  }
                  const def = getPocketItemDef(slot.itemId);
                  return (
                    <button
                      key={slot.itemId}
                      type="button"
                      onClick={() => handleRemoveItem(slot.itemId)}
                      title={def.name}
                      aria-label={`Remove ${def.name}`}
                      className="relative flex h-14 cursor-pointer items-center justify-center rounded-xl border border-amber-300/35 bg-amber-400/10 transition hover:border-rose-400/60 hover:bg-rose-500/15 active:scale-95"
                    >
                      <span className="text-xl leading-none">{def.emoji}</span>
                      {slot.qty > 1 && (
                        <span className="absolute bottom-1 right-1 rounded-md bg-slate-950/85 px-1 py-0.5 text-[9px] font-bold leading-none tabular-nums text-slate-200">
                          ×{slot.qty}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/70 px-2.5 py-1.5">
                <span className="text-xs font-bold text-amber-300">☀</span>
                <input
                  type="number"
                  min={0}
                  max={maxSunbeams}
                  value={sunbeamText}
                  onFocus={() => {
                    sunbeamFocusedRef.current = true;
                  }}
                  onChange={(e) => handleSunbeamChange(e.target.value)}
                  onBlur={handleSunbeamBlur}
                  aria-label="Offer Sunbeams"
                  className="w-full bg-transparent text-right text-xs font-bold tabular-nums text-white focus:outline-none"
                />
                <span className="shrink-0 text-[10px] font-semibold tabular-nums text-slate-400">
                  /{economy.sunbeams}
                </span>
              </div>
            </div>

            {/* Partner Offer Pane */}
            <div
              className={`rounded-2xl border p-3 transition ${
                partnerSide.confirmed
                  ? 'border-emerald-400/45 bg-emerald-500/[0.06]'
                  : partnerSide.locked
                    ? 'border-amber-300/45 bg-amber-400/[0.06]'
                    : 'border-white/12 bg-white/[0.03]'
              }`}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="truncate text-xs font-extrabold text-white">
                  {partnerSide.username}
                </span>
                <StatusPill side={partnerSide} />
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {Array.from({ length: TRADE_MAX_ITEMS }, (_, idx) => {
                  const slot = partnerSide.items[idx];
                  if (!slot) {
                    return (
                      <div
                        key={`partner-empty-${idx}`}
                        aria-hidden="true"
                        className="h-14 rounded-xl border border-dashed border-white/10 bg-white/[0.02]"
                      />
                    );
                  }
                  const def = getPocketItemDef(slot.itemId);
                  return (
                    <div
                      key={slot.itemId}
                      title={def.name}
                      className="relative flex h-14 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06]"
                    >
                      <span className="text-xl leading-none">{def.emoji}</span>
                      {slot.qty > 1 && (
                        <span className="absolute bottom-1 right-1 rounded-md bg-slate-950/85 px-1 py-0.5 text-[9px] font-bold leading-none tabular-nums text-slate-200">
                          ×{slot.qty}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-2.5 flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/45 px-2.5 py-1.5 text-xs font-bold tabular-nums text-amber-200">
                <span>☀ {partnerSide.sunbeams}</span>
              </div>
            </div>
          </div>

          {/* Compact Pocket Picker Strip */}
          <div className="rounded-2xl border border-white/10 bg-slate-950/45 p-2.5">
            <div className="mb-2 flex items-center justify-between px-0.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                Pocket
              </span>
              <span className="text-[10px] font-bold tabular-nums text-slate-400">
                {selfSide.items.length}/{TRADE_MAX_ITEMS}
              </span>
            </div>

            {economy.pocket.length === 0 ? (
              <p className="py-2 text-center text-xs text-slate-500">
                Empty pocket
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {economy.pocket.map((slot) => {
                  const def = getPocketItemDef(slot.itemId);
                  const tradable = isItemTradable(slot.itemId);
                  const offered = offeredQtyMap.get(slot.itemId) ?? 0;
                  const remaining = Math.max(0, slot.qty - offered);
                  const slotsFull =
                    offered === 0 && selfSide.items.length >= TRADE_MAX_ITEMS;
                  const disabled = !tradable || remaining <= 0 || slotsFull;

                  return (
                    <button
                      key={slot.itemId}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleAddItem(slot.itemId)}
                      title={tradable ? def.name : `${def.name} (Bound)`}
                      aria-label={
                        tradable
                          ? `Add ${def.name}`
                          : `${def.name} bound`
                      }
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                        !tradable
                          ? 'cursor-not-allowed border-white/8 bg-white/[0.02] text-slate-500 opacity-50'
                          : disabled
                            ? 'cursor-not-allowed border-white/8 bg-white/[0.03] text-slate-500 opacity-50'
                            : 'cursor-pointer border-white/12 bg-white/[0.06] text-white hover:border-amber-300/50 hover:bg-amber-400/12 active:scale-95'
                      }`}
                    >
                      <span className="text-sm leading-none">{def.emoji}</span>
                      <span className="max-w-[96px] truncate text-[11px]">
                        {def.name}
                      </span>
                      {!tradable ? (
                        <span className="text-[10px]">🔒</span>
                      ) : (
                        <span className="rounded bg-slate-950/75 px-1 py-0.5 text-[10px] font-bold tabular-nums text-slate-300">
                          ×{remaining}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer Handshake Bar */}
        <div className="flex items-center justify-between gap-2 border-t border-white/10 px-5 py-3">
          <button
            type="button"
            onClick={() => onCancel(trade.id)}
            className="cursor-pointer rounded-xl bg-white/10 px-4 py-2 text-xs font-bold text-slate-200 transition hover:bg-white/20 hover:text-white"
          >
            Cancel
          </button>

          {!selfSide.locked ? (
            <button
              type="button"
              onClick={() => onLock(trade.id)}
              className="cursor-pointer rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-md shadow-amber-500/15 transition hover:bg-amber-300"
            >
              Lock Offer
            </button>
          ) : !partnerSide.locked ? (
            <button
              type="button"
              disabled
              className="cursor-not-allowed rounded-xl bg-slate-700/80 px-4 py-2 text-xs font-bold text-slate-300"
            >
              Waiting for {partnerSide.username}…
            </button>
          ) : !selfSide.confirmed ? (
            <button
              type="button"
              onClick={() => onConfirm(trade.id)}
              className="cursor-pointer rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-md shadow-emerald-500/20 transition hover:bg-emerald-400"
            >
              Confirm Trade
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="cursor-not-allowed rounded-xl bg-emerald-500/25 px-4 py-2 text-xs font-extrabold text-emerald-200 ring-1 ring-emerald-400/40"
            >
              Confirmed ✓
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
