import { useEffect, useState } from 'react';
import {
  STALL_MAX_LISTINGS,
  STALL_MAX_PRICE,
  STALL_MIN_PRICE,
  getPocketItemDef,
  isItemTradable,
  type PlayerEconomyState,
  type PocketItemId,
} from '@shared/economy';
import type { MarketStallState } from '@shared/protocol';
import { Check, Minus, Plus, Store, X } from 'lucide-react';

export interface StallModalProps {
  mode: 'setup' | 'browse';
  matId: string;
  stall: MarketStallState | null;
  selfConnectionId: string | null;
  selfUsername: string;
  economy: PlayerEconomyState;
  onOpenStall: (
    matId: string,
    title: string,
    listings: { itemId: PocketItemId; qty: number; unitPrice: number }[]
  ) => void;
  onBuyListing: (matId: string, listingId: string, qty?: number) => void;
  onCloseStall: () => void;
  onClose: () => void;
}

interface DraftListing {
  itemId: PocketItemId;
  qty: number;
  priceText: string;
}

function clampPrice(raw: string, fallback: number): number {
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(STALL_MIN_PRICE, Math.min(STALL_MAX_PRICE, parsed));
}

export function StallModal({
  mode,
  matId,
  stall,
  selfConnectionId,
  selfUsername,
  economy,
  onOpenStall,
  onBuyListing,
  onCloseStall,
  onClose,
}: StallModalProps) {
  const [title, setTitle] = useState(() => `${selfUsername}'s Stall`.slice(0, 32));
  const [drafts, setDrafts] = useState<DraftListing[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (mode === 'browse' && !stall) return null;

  const pocketQtyMap = new Map<PocketItemId, number>(
    economy.pocket.map((slot) => [slot.itemId, slot.qty])
  );

  const validDrafts = drafts.filter((d) => (pocketQtyMap.get(d.itemId) ?? 0) > 0);

  const toggleDraft = (itemId: PocketItemId) => {
    if (!isItemTradable(itemId)) return;
    setDrafts((prev) => {
      const exists = prev.some((d) => d.itemId === itemId);
      if (exists) {
        return prev.filter((d) => d.itemId !== itemId);
      }
      const activeCount = prev.filter((d) => (pocketQtyMap.get(d.itemId) ?? 0) > 0).length;
      if (activeCount >= STALL_MAX_LISTINGS) return prev;
      const def = getPocketItemDef(itemId);
      return [
        ...prev,
        {
          itemId,
          qty: 1,
          priceText: String(def.shopPrice ?? 15),
        },
      ];
    });
  };

  const adjustDraftQty = (itemId: PocketItemId, delta: number, maxQty: number) => {
    setDrafts((prev) =>
      prev.map((d) =>
        d.itemId === itemId
          ? { ...d, qty: Math.max(1, Math.min(maxQty, d.qty + delta)) }
          : d
      )
    );
  };

  const setDraftPriceText = (itemId: PocketItemId, priceText: string) => {
    setDrafts((prev) =>
      prev.map((d) => (d.itemId === itemId ? { ...d, priceText } : d))
    );
  };

  const normalizeDraftPrice = (itemId: PocketItemId) => {
    const def = getPocketItemDef(itemId);
    const fallback = def.shopPrice ?? 15;
    setDrafts((prev) =>
      prev.map((d) =>
        d.itemId === itemId
          ? { ...d, priceText: String(clampPrice(d.priceText, fallback)) }
          : d
      )
    );
  };

  const handleOpenStall = () => {
    const trimmed = title.trim();
    if (!trimmed || validDrafts.length === 0) return;
    const listings = validDrafts.map((d) => {
      const def = getPocketItemDef(d.itemId);
      const maxQty = pocketQtyMap.get(d.itemId) ?? 1;
      return {
        itemId: d.itemId,
        qty: Math.max(1, Math.min(maxQty, d.qty)),
        unitPrice: clampPrice(d.priceText, def.shopPrice ?? 15),
      };
    });
    onOpenStall(matId, trimmed, listings);
  };

  const isOwner = Boolean(
    stall && selfConnectionId && stall.ownerConnectionId === selfConnectionId
  );

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-amber-300/25 bg-slate-900/95 shadow-2xl shadow-black/60 backdrop-blur-xl">
        {mode === 'setup' ? (
          <>
            {/* Setup Header */}
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-300/30">
                  <Store className="h-4 w-4" />
                </div>
                <h2 className="text-sm font-extrabold text-white">Open Stall</h2>
                <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-200 ring-1 ring-amber-300/25">
                  5% fee
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close stall"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Setup Body */}
            <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={32}
                placeholder="Stall title"
                aria-label="Stall title"
                className="w-full rounded-xl border border-white/15 bg-slate-950/75 px-3 py-2 text-xs font-semibold text-white placeholder:text-slate-500 focus:border-amber-300 focus:outline-none"
              />

              <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
                {economy.pocket.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    Empty pocket
                  </p>
                ) : (
                  economy.pocket.map((slot) => {
                    const def = getPocketItemDef(slot.itemId);
                    const tradable = isItemTradable(slot.itemId);
                    const draft =
                      validDrafts.find((d) => d.itemId === slot.itemId) ?? null;
                    const clampedQty = draft
                      ? Math.min(draft.qty, slot.qty)
                      : 1;
                    const atLimit =
                      !draft && validDrafts.length >= STALL_MAX_LISTINGS;

                    if (!tradable) {
                      return (
                        <div
                          key={slot.itemId}
                          aria-disabled="true"
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-white/[0.02] px-2.5 py-2 opacity-55"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="shrink-0 text-lg leading-none">
                              {def.emoji}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-slate-300">
                                {def.name}
                              </p>
                              <p className="text-[10px] tabular-nums text-slate-500">
                                ×{slot.qty}
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                            🔒 Bound
                          </span>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={slot.itemId}
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-2.5 py-2 transition ${
                          draft
                            ? 'border-amber-300/45 bg-amber-400/10'
                            : 'border-white/10 bg-white/[0.04]'
                        }`}
                      >
                        <button
                          type="button"
                          disabled={atLimit}
                          onClick={() => toggleDraft(slot.itemId)}
                          className={`flex min-w-0 flex-1 items-center gap-2 text-left ${
                            atLimit
                              ? 'cursor-not-allowed opacity-50'
                              : 'cursor-pointer'
                          }`}
                        >
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[10px] font-bold transition ${
                              draft
                                ? 'border-amber-300 bg-amber-400 text-slate-950'
                                : 'border-white/20 bg-white/5 text-slate-400'
                            }`}
                          >
                            {draft ? (
                              <Check className="h-3 w-3" />
                            ) : (
                              <Plus className="h-3 w-3" />
                            )}
                          </span>
                          <span className="shrink-0 text-lg leading-none">
                            {def.emoji}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-white">
                              {def.name}
                            </p>
                            <p className="text-[10px] tabular-nums text-slate-400">
                              ×{slot.qty}
                            </p>
                          </div>
                        </button>

                        {draft && (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <div className="inline-flex items-center rounded-lg border border-white/15 bg-slate-950/75 p-0.5">
                              <button
                                type="button"
                                disabled={clampedQty <= 1}
                                onClick={() =>
                                  adjustDraftQty(slot.itemId, -1, slot.qty)
                                }
                                aria-label={`Decrease ${def.name} quantity`}
                                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-slate-300 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="min-w-[1.5rem] text-center text-[11px] font-bold tabular-nums text-white">
                                {clampedQty}
                              </span>
                              <button
                                type="button"
                                disabled={clampedQty >= slot.qty}
                                onClick={() =>
                                  adjustDraftQty(slot.itemId, 1, slot.qty)
                                }
                                aria-label={`Increase ${def.name} quantity`}
                                className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-slate-300 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>

                            <label className="inline-flex items-center gap-1 rounded-lg border border-amber-300/30 bg-slate-950/80 px-2 py-1 text-[11px] font-bold text-amber-200">
                              <span>☀</span>
                              <input
                                type="number"
                                min={STALL_MIN_PRICE}
                                max={STALL_MAX_PRICE}
                                value={draft.priceText}
                                onChange={(e) =>
                                  setDraftPriceText(slot.itemId, e.target.value)
                                }
                                onBlur={() => normalizeDraftPrice(slot.itemId)}
                                aria-label={`${def.name} price`}
                                className="w-12 bg-transparent text-right tabular-nums text-white focus:outline-none"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Setup Footer */}
            <div className="flex items-center justify-between gap-3 border-t border-white/10 px-5 py-3">
              <span className="text-xs font-semibold tabular-nums text-slate-300">
                {validDrafts.length}/{STALL_MAX_LISTINGS} listed
              </span>
              <button
                type="button"
                disabled={validDrafts.length === 0 || !title.trim()}
                onClick={handleOpenStall}
                className="cursor-pointer rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-md shadow-amber-500/15 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Open Stall
              </button>
            </div>
          </>
        ) : stall ? (
          <>
            {/* Browse Header */}
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-5 py-3.5">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-extrabold text-white">
                  🏪 {stall.title}
                </h2>
                <p className="truncate text-[11px] font-medium text-amber-200/80">
                  {stall.ownerName}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {!isOwner && (
                  <span className="rounded-full bg-amber-400/15 px-2.5 py-1 text-[11px] font-bold tabular-nums text-amber-200">
                    ☀ {economy.sunbeams}
                  </span>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close stall"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Browse Listings */}
            <div className="max-h-72 space-y-1.5 overflow-y-auto p-4">
              {stall.listings.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">
                  Sold out
                </p>
              ) : (
                stall.listings.map((listing) => {
                  const def = getPocketItemDef(listing.itemId);
                  const canAfford = economy.sunbeams >= listing.unitPrice;
                  return (
                    <div
                      key={listing.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="shrink-0 text-xl leading-none">
                          {def.emoji}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-white">
                            {def.name}
                          </p>
                          <p className="text-[10px] font-semibold tabular-nums text-slate-400">
                            ×{listing.qty}
                          </p>
                        </div>
                      </div>

                      {isOwner ? (
                        <span className="shrink-0 rounded-lg bg-amber-400/15 px-2.5 py-1 text-[11px] font-bold tabular-nums text-amber-200">
                          ☀ {listing.unitPrice}
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() =>
                            onBuyListing(stall.matId, listing.id, 1)
                          }
                          className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-extrabold tabular-nums transition ${
                            canAfford
                              ? 'cursor-pointer bg-amber-400 text-slate-950 hover:bg-amber-300 active:scale-95'
                              : 'cursor-not-allowed bg-white/8 text-slate-500'
                          }`}
                        >
                          ☀ {listing.unitPrice}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Owner Footer */}
            {isOwner && (
              <div className="flex justify-end border-t border-white/10 px-5 py-3">
                <button
                  type="button"
                  onClick={() => {
                    onCloseStall();
                    onClose();
                  }}
                  className="cursor-pointer rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25"
                >
                  Close Stall
                </button>
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
