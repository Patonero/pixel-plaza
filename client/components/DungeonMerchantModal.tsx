import { useEffect } from 'react';
import { COMBAT_TUNING, type RunBuffStacks } from '@shared/combatTuning';
import { RUN_BUFFS, type RunBuffId, type RunBuffStat } from '@shared/dungeons';

interface DungeonMerchantModalProps {
  shards: number;
  offers: readonly RunBuffId[];
  stacks: RunBuffStacks | undefined;
  onBuy: (buffId: RunBuffId) => void;
  onClose: () => void;
  /** Shrine mode (#201): one pick for a share of max HP instead of shards */
  shrine?: { costPct: number; taken: boolean };
}

const STAT_LABEL: Record<RunBuffStat, string> = {
  damageMult: 'Damage',
  hasteMult: 'Haste',
  poiseDamageMult: 'Poise dmg',
  abilityCooldownMult: 'Cooldowns',
};

/** Rest-room merchant (#128): buffs for this run, paid from the party's Ember Shards. */
export function DungeonMerchantModal({ shards, offers, stacks, onBuy, onClose, shrine }: DungeonMerchantModalProps) {
  const title = shrine ? 'Shrine' : 'Ember Merchant';
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-label={title}
      className="fixed left-1/2 top-28 z-30 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl border border-orange-300/25 bg-slate-950/90 shadow-2xl shadow-black/60 backdrop-blur-md"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <h2 className="text-sm font-extrabold text-orange-200">{title}</h2>
        <div className="flex items-center gap-3">
          {!shrine && (
            <span className="text-xs font-bold tabular-nums text-orange-300" aria-label="Ember Shards">
              ◆ {shards}
            </span>
          )}
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-lg px-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            ✕
          </button>
        </div>
      </div>
      <div className={`grid gap-2 p-3 ${offers.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
        {offers.map((id) => {
          const def = RUN_BUFFS[id];
          const t = COMBAT_TUNING.dungeonRun.runBuffs[id];
          const have = stacks?.[id] ?? 0;
          const maxed = have >= t.maxStacks;
          const sign = def.stat === 'abilityCooldownMult' ? '−' : '+';
          return (
            <div key={id} className="flex flex-col items-center rounded-xl border border-white/10 bg-white/5 p-2 text-center">
              <div className="text-xs font-extrabold text-white">{def.label}</div>
              <div className="text-[11px] text-slate-300">
                {sign}
                {Math.round(t.delta * 100)}% {STAT_LABEL[def.stat]}
              </div>
              <div className="mt-1 text-[10px] tabular-nums text-slate-500">
                {have}/{t.maxStacks}
              </div>
              <button
                type="button"
                disabled={maxed || (shrine ? shrine.taken : shards < t.costShards)}
                onClick={() => {
                  onBuy(id);
                  if (shrine) onClose();
                }}
                className="mt-1.5 w-full rounded-lg bg-orange-500 px-2 py-1 text-xs font-extrabold text-slate-950 hover:bg-orange-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
              >
                {maxed ? 'Max' : shrine ? (shrine.taken ? 'Taken' : `−${Math.round(shrine.costPct * 100)}% HP`) : `◆ ${t.costShards}`}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
