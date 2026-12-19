import { useEffect } from 'react';
import { getCombatGearDef, type CombatSnapshotState, type DungeonRunState } from '@shared/combat';
import type { PlayerState } from '@shared/protocol';
import { AvatarPortrait } from './AvatarPortrait';

interface DungeonIntroBannerProps {
  dungeon: DungeonRunState;
  players: PlayerState[];
  combat: CombatSnapshotState | null;
  onSkip: () => void;
}

/** Non-blocking party line-up during INTRO (#131); Space or a click votes to skip. */
export function DungeonIntroBanner({ dungeon, players, combat, onSkip }: DungeonIntroBannerProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      e.preventDefault();
      onSkip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSkip]);

  const humans = players.filter((p) => p.provider !== 'npc');
  // shortcut: no titles here, other players' active titles are not on the wire; add them to the snapshot if wanted
  return (
    <button
      type="button"
      onClick={onSkip}
      aria-label="Skip intro"
      className="pointer-events-auto fixed left-1/2 top-24 z-30 -translate-x-1/2 rounded-2xl border border-amber-300/25 bg-slate-950/80 px-5 py-3 text-center shadow-2xl shadow-black/60 backdrop-blur-md"
    >
      <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-200/80">
        {dungeon.dungeonName}
      </div>
      <div className="mt-2 flex items-end justify-center gap-4">
        {humans.map((p) => {
          const weaponId = combat?.players.find((c) => c.connectionId === p.id)?.loadout.weaponId;
          return (
            <div key={p.id} className="flex w-28 flex-col items-center">
              <AvatarPortrait avatarId={p.avatarId} avatarCustom={p.avatarCustom} size={48} />
              <div className="mt-1 max-w-full truncate text-xs font-bold text-white">{p.username}</div>
              {weaponId && (
                <div className="max-w-full truncate text-[10px] text-slate-400">{getCombatGearDef(weaponId)?.name}</div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">Skip ␣</div>
    </button>
  );
}
