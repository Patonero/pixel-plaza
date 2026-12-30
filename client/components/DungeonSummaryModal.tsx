import { NODE_KIND_ICONS, NODE_KIND_LABELS } from '@shared/dungeons';
import { useState } from 'react';
import type { DeepwaysLoot, DungeonRunState } from '@shared/combat';
import { getPocketItemDef, type PocketItemId } from '@shared/economy';
import { getKeyword } from '@shared/keywords';
import { AWARD_CARDS } from '@shared/dungeons';

interface DungeonSummaryModalProps {
  dungeon: DungeonRunState;
  onReturn: () => void;
  onPostAction: (action: 'again' | 'replay') => void;
}

const RANK_COLOR: Record<string, string> = {
  S: 'text-amber-300 ring-amber-300/50',
  A: 'text-sky-300 ring-sky-300/50',
  B: 'text-emerald-300 ring-emerald-300/50',
  C: 'text-slate-300 ring-slate-300/40',
};
const AWARD_LABEL = new Map<string, string>(AWARD_CARDS.map((c) => [c.id, c.label]));
const COLUMNS = [
  ['damageDealt', 'Damage'],
  ['kills', 'Kills'],
  ['poiseBreaks', 'Poise'],
  ['revives', 'Revives'],
  ['deaths', 'Deaths'],
] as const;

/** Deepways loot cell (#386): Sunbeams, keepsake emojis, new keywords */
function lootText(loot: DeepwaysLoot): string {
  const parts = [`+${loot.sunbeams} ☀`];
  for (const id of loot.items) parts.push(getPocketItemDef(id as PocketItemId)?.emoji ?? id);
  for (const id of loot.keywords) parts.push(`🔑 ${getKeyword(id)?.label ?? id}`);
  if (loot.pocketFull > 0) parts.push('Pocket full');
  return parts.join(' ');
}

function formatTime(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** End-of-run results (#131): rank stamp, award cards, scoreboard. */
export function DungeonSummaryModal({ dungeon, onReturn, onPostAction }: DungeonSummaryModalProps) {
  const [hidden, setHidden] = useState(false);
  const summary = dungeon.summary;
  if (!summary || hidden) return null;
  const victory = dungeon.outcome === 'VICTORY';
  const hasLoot = summary.players.some((p) => p.loot);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Run Summary"
        className="w-full max-w-xl overflow-hidden rounded-3xl border border-white/10 bg-slate-900/95 shadow-2xl shadow-black/65"
      >
        <div className="flex items-center gap-4 border-b border-white/10 px-5 py-4">
          {summary.rank ? (
            <span
              className={`flex h-14 w-14 -rotate-6 items-center justify-center rounded-2xl bg-white/5 text-4xl font-black ring-2 ${RANK_COLOR[summary.rank]}`}
            >
              {summary.rank}
            </span>
          ) : (
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/10 text-2xl ring-2 ring-rose-400/40">
              ☠
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 className={`text-lg font-extrabold ${victory ? 'text-white' : 'text-rose-200'}`}>
              {victory ? 'Victory' : 'Defeat'}
            </h2>
            <div className="text-xs text-slate-400">
              {dungeon.dungeonName} · {formatTime(dungeon.activeElapsedMs)}
              {victory && ` · ${summary.score} pts`}
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => setHidden(true)}
            className="rounded-lg px-2 py-1 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            ✕
          </button>
        </div>

        {dungeon.map.length > 0 && (
          <div aria-label="Path" className="flex flex-wrap items-center justify-center gap-1 border-b border-white/5 px-5 py-2.5 text-base">
            {dungeon.pathNodeIds.map((id, i) => {
              const kind = dungeon.map.find((n) => n.id === id)?.kind;
              return (
                kind && (
                  // Index key: Deepways revisits repeat ids (#390)
                  <span key={i} className="flex items-center gap-1" title={NODE_KIND_LABELS[kind]}>
                    {i > 0 && <span className="text-[10px] text-slate-600">›</span>}
                    {NODE_KIND_ICONS[kind]}
                  </span>
                )
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap justify-center gap-2 px-5 pt-4">
          {summary.players.map(
            (p) =>
              p.award && (
                <div
                  key={p.name}
                  className="w-32 rounded-xl border border-amber-300/25 bg-amber-300/5 px-3 py-2 text-center"
                >
                  <div className="text-xs font-extrabold text-amber-200">{AWARD_LABEL.get(p.award)}</div>
                  <div className="truncate text-[11px] text-slate-300">{p.name}</div>
                </div>
              )
          )}
        </div>

        <table className="mx-5 my-4 w-[calc(100%-2.5rem)] text-right text-xs tabular-nums">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-slate-500">
              <th className="py-1 text-left font-semibold">Player</th>
              {COLUMNS.map(([, label]) => (
                <th key={label} className="py-1 font-semibold">
                  {label}
                </th>
              ))}
              {hasLoot && <th className="py-1 pl-3 font-semibold">Loot</th>}
            </tr>
          </thead>
          <tbody>
            {summary.players.map((p) => (
              <tr key={p.name} className="border-t border-white/5 text-slate-200">
                <td className="max-w-[8rem] truncate py-1.5 text-left font-bold text-white">{p.name}</td>
                {COLUMNS.map(([key]) => (
                  <td key={key} className="py-1.5">
                    {p[key]}
                  </td>
                ))}
                {hasLoot && <td className="whitespace-nowrap py-1.5 pl-3 font-bold text-amber-200">{p.loot ? lootText(p.loot) : ''}</td>}
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex justify-end gap-2 border-t border-white/10 px-5 py-3">
          <button
            type="button"
            onClick={() => onPostAction('replay')}
            className="rounded-xl px-3 py-2 text-xs font-bold text-slate-300 hover:bg-white/10"
          >
            Replay Seed
          </button>
          <button
            type="button"
            onClick={() => onPostAction('again')}
            className="rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/15"
          >
            Run Again
          </button>
          <button
            type="button"
            onClick={onReturn}
            className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-sky-400"
          >
            Return
          </button>
        </div>
      </div>
    </div>
  );
}
