import { ENEMY_DEFS, type CombatEnemyState } from '@shared/combat';
import { serverNow } from '../serverClock';

interface BossBarProps {
  enemy: CombatEnemyState;
  selfId?: string | null;
}

interface BossStatusChip {
  key: string;
  emoji: string;
  label: string;
  tone: string;
}

export function BossBar({ enemy, selfId }: BossBarProps) {
  const now = serverNow();
  const maxHp = Math.max(1, enemy.maxHp);
  const hpPct = Math.max(0, Math.min(100, (enemy.hp / maxHp) * 100));
  const hpLabel = enemy.hp > 0 ? `${Math.max(1, Math.ceil(hpPct))}%` : '0%';
  const poisePct = Math.max(0, Math.min(100, enemy.poise * 100));
  const poiseImmune = enemy.staggerImmuneUntil > now;
  const phaseTicks = (ENEMY_DEFS[enemy.enemyId]?.phases ?? [])
    .map((p) => p.hpPercentThreshold)
    .filter((t) => t > 0 && t < 1);

  const statuses: BossStatusChip[] = [];
  if (enemy.markedUntil > now) {
    statuses.push({
      key: 'mark',
      emoji: '🪶',
      label: 'Mark',
      tone: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
    });
  }
  if (selfId && (enemy.exposed?.[selfId] ?? 0) > now) {
    statuses.push({
      key: 'exposed',
      emoji: '🎯',
      label: 'Exposed',
      tone: 'border-amber-300/55 bg-amber-500/20 text-amber-100',
    });
  }
  if (enemy.frozenUntil > now) {
    statuses.push({
      key: 'frozen',
      emoji: '🧊',
      label: 'Frozen',
      tone: 'border-cyan-300/60 bg-cyan-500/20 text-cyan-100',
    });
  } else if (enemy.chill > 0.05) {
    statuses.push({
      key: 'chill',
      emoji: '❄️',
      label: 'Chill',
      tone: 'border-sky-400/50 bg-sky-500/15 text-sky-200',
    });
  }
  if (enemy.snareUntil > now) {
    statuses.push({
      key: 'snare',
      emoji: '🕸️',
      label: 'Snare',
      tone: 'border-sky-400/50 bg-sky-500/15 text-sky-200',
    });
  }
  if (enemy.tauntUntil > now) {
    statuses.push({
      key: 'taunt',
      emoji: '📣',
      label: 'Taunt',
      tone: 'border-orange-400/55 bg-orange-500/15 text-orange-200',
    });
  }
  if (enemy.shielded) {
    statuses.push({
      key: 'shielded',
      emoji: '🛡️',
      label: 'Shielded',
      tone: 'border-violet-400/55 bg-violet-500/20 text-violet-200',
    });
  }

  const castActive = Boolean(enemy.castCheck && enemy.castCheck.endsAt > now);
  const surgeActive = Boolean(enemy.surge && enemy.surge.endsAt > now);

  return (
    <div
      id="boss-bar"
      aria-label={`${enemy.name} boss bar`}
      className="pointer-events-none w-[340px] max-w-[calc(100vw-2rem)] rounded-xl border border-slate-700/60 bg-[#131722]/88 px-3.5 py-2 shadow-xl backdrop-blur-md sm:w-[400px]"
    >
      <div className="mb-1 flex items-center justify-between gap-2 text-xs">
        <span className="truncate font-bold text-amber-100">
          {enemy.name}
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          {castActive && (
            <span className="animate-pulse rounded bg-amber-400/25 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-amber-200">
              Break
            </span>
          )}
          {surgeActive && (
            <span className="animate-pulse rounded bg-violet-400/25 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-violet-200">
              Surge
            </span>
          )}
          <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-300">
            {hpLabel}
          </span>
        </div>
      </div>

      {/* Boss HP Bar with Phase Ticks */}
      <div className="relative mb-1 h-2.5 w-full overflow-hidden rounded-full border border-slate-700/70 bg-slate-900">
        <div
          className="h-full bg-gradient-to-r from-rose-600 to-rose-400 transition-[width] duration-200"
          style={{ width: `${hpPct}%` }}
        />
        {phaseTicks.map((threshold) => (
          <span
            key={threshold}
            className="pointer-events-none absolute inset-y-0 w-px bg-white/55"
            style={{ left: `${Math.round(threshold * 100)}%` }}
          />
        ))}
      </div>

      {/* Boss Poise / Stagger Bar */}
      <div
        className={`h-1.5 w-full overflow-hidden rounded-full bg-slate-900/90 ${
          poiseImmune ? 'ring-1 ring-slate-500/50' : ''
        }`}
      >
        <div
          className="h-full bg-amber-400/90 transition-[width] duration-150"
          style={{ width: `${poiseImmune ? 0 : poisePct}%` }}
        />
      </div>

      {/* Mirrored Target Status Chips */}
      {statuses.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {statuses.map((s) => (
            <span
              key={s.key}
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold leading-none ${s.tone}`}
            >
              <span>{s.emoji}</span>
              <span>{s.label}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
