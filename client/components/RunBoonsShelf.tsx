import { COMBAT_TUNING } from '@shared/combatTuning';
import { RUN_BUFFS, RUN_BUFF_IDS, type RunBuffId } from '@shared/dungeons';

interface RunBoonsShelfProps {
  runBuffs?: Partial<Record<RunBuffId, number>> | null;
}

interface BoonMeta {
  emoji: string;
  border: string;
  badge: string;
  titleColor: string;
  formatEffect: (pct: number) => string;
}

const BOON_META: Record<RunBuffId, BoonMeta> = {
  'quick-hands': {
    emoji: '⚡',
    border: 'border-sky-400/45',
    badge: 'border-sky-400/60 text-sky-300',
    titleColor: 'text-sky-300',
    formatEffect: (pct) => `+${pct}% Haste`,
  },
  'keen-edge': {
    emoji: '🗡️',
    border: 'border-amber-400/45',
    badge: 'border-amber-400/60 text-amber-300',
    titleColor: 'text-amber-300',
    formatEffect: (pct) => `+${pct}% Damage`,
  },
  'heavy-impact': {
    emoji: '🔨',
    border: 'border-orange-400/45',
    badge: 'border-orange-400/60 text-orange-300',
    titleColor: 'text-orange-300',
    formatEffect: (pct) => `+${pct}% Poise Damage`,
  },
  'arcane-cadence': {
    emoji: '⏳',
    border: 'border-purple-400/45',
    badge: 'border-purple-400/60 text-purple-300',
    titleColor: 'text-purple-300',
    formatEffect: (pct) => `-${pct}% Ability Cooldowns`,
  },
};

export function RunBoonsShelf({ runBuffs }: RunBoonsShelfProps) {
  if (!runBuffs) return null;
  const active = RUN_BUFF_IDS.filter((id) => (runBuffs[id] ?? 0) > 0);
  if (active.length === 0) return null;

  return (
    <aside
      id="run-boons-shelf"
      aria-label="Run Boons"
      className="pointer-events-auto flex flex-col items-end gap-1"
    >
      <div className="pr-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
        Run Boons
      </div>
      <div className="flex flex-row-reverse items-center gap-1.5">
        {active.map((id) => {
          const stacks = runBuffs[id] ?? 0;
          const meta = BOON_META[id];
          const pct = Math.round(COMBAT_TUNING.dungeonRun.runBuffs[id].delta * stacks * 100);
          return (
            <div
              key={id}
              tabIndex={0}
              className={`group relative flex h-9 w-9 cursor-help items-center justify-center rounded-lg border bg-[#131722]/85 text-base shadow backdrop-blur-md ${meta.border}`}
            >
              <span>{meta.emoji}</span>
              <span
                className={`absolute -bottom-1 -right-1 rounded border bg-[#131722] px-1 text-[9px] font-bold tabular-nums leading-tight ${meta.badge}`}
              >
                ×{stacks}
              </span>
              <div className="pointer-events-none absolute right-0 top-11 z-50 hidden w-44 rounded-lg border border-slate-700 bg-[#131722]/95 p-2 text-[11px] shadow-xl group-focus-within:block group-hover:block">
                <div className={`font-bold ${meta.titleColor}`}>
                  {RUN_BUFFS[id].label} ×{stacks}
                </div>
                <div className="text-slate-300">{meta.formatEffect(pct)}</div>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
