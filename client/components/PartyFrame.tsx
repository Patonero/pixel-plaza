import type { CombatSnapshotState } from '@shared/combat';
import { COMBAT_TUNING } from '@shared/combatTuning';
import type { PartyMemberState, PartyState, PlayerState } from '@shared/protocol';
import { Crown, DoorOpen, LogOut, X } from 'lucide-react';
import { AvatarPortrait } from './AvatarPortrait';

interface PartyFrameProps {
  party: PartyState;
  selfUserId: string;
  combatState?: CombatSnapshotState | null;
  roomPlayers?: readonly PlayerState[];
  onLeave: () => void;
  onKick: (targetId: string) => void;
  onPromote: (targetId: string) => void;
  onMemberContextMenu?: (member: PartyMemberState, clientX: number, clientY: number) => void;
  /** The party has a live run this player is outside of (#260) */
  onRejoin?: () => void;
}

export function PartyFrame({
  party,
  selfUserId,
  combatState,
  roomPlayers,
  onLeave,
  onKick,
  onPromote,
  onMemberContextMenu,
  onRejoin,
}: PartyFrameProps) {
  const isSelfLeader = party.leaderId === selfUserId;
  const maxSize = Math.max(2, Math.floor(COMBAT_TUNING.party.maxSize));

  return (
    <section
      id="party-frames"
      aria-label="Party"
      className="flex w-44 flex-col gap-1.5"
    >
      <div className="flex items-center justify-between px-1">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Party ({party.members.length}/{maxSize})
        </span>
        <button
          type="button"
          onClick={onLeave}
          aria-label="Leave party"
          title="Leave party"
          className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-200"
        >
          <LogOut className="h-3 w-3" />
          <span>Leave</span>
        </button>
      </div>

      {onRejoin && (
        <button
          type="button"
          onClick={onRejoin}
          className="flex cursor-pointer items-center justify-center gap-1 rounded-lg bg-emerald-500 px-2 py-1 text-[11px] font-extrabold text-slate-950 transition hover:bg-emerald-400"
        >
          <DoorOpen className="h-3 w-3" /> Rejoin
        </button>
      )}

      <div className="flex flex-col gap-1.5">
        {party.members.map((member) => {
          const isSelf = member.userId === selfUserId;
          const liveCombat =
            member.online && member.connectionId && combatState
              ? combatState.players.find((p) => p.connectionId === member.connectionId) ?? null
              : null;
          const roomPlayer = roomPlayers?.find(
            (p) =>
              (member.connectionId && p.id === member.connectionId) ||
              (p.id.split('#')[0] ?? p.id) === member.userId
          );
          const hp = liveCombat ? Math.round(liveCombat.hp) : member.hp;
          const maxHp = liveCombat ? Math.round(liveCombat.maxHp) : member.maxHp;
          const fainted = liveCombat ? liveCombat.fainted : Boolean(member.fainted);
          const showHp =
            member.online &&
            member.inAdventureZone &&
            typeof hp === 'number' &&
            typeof maxHp === 'number' &&
            maxHp > 0;
          const hpPct = showHp ? Math.max(0, Math.min(100, (hp / maxHp) * 100)) : 0;

          return (
            <div
              key={member.userId}
              data-party-member={member.userId}
              onContextMenu={(e) => {
                e.preventDefault();
                if (!isSelf) onMemberContextMenu?.(member, e.clientX, e.clientY);
              }}
              className={`rounded-xl border px-2 py-1.5 shadow-md backdrop-blur-md transition ${
                !member.online
                  ? 'border-white/5 bg-[#131722]/60 opacity-60'
                  : fainted
                    ? 'animate-pulse border-rose-400/80 bg-rose-950/75 shadow-[0_0_12px_rgba(244,63,94,0.3)]'
                    : 'border-slate-700/60 bg-[#131722]/85'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  {roomPlayer ? (
                    <div className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/10">
                      <AvatarPortrait
                        avatarId={roomPlayer.avatarId}
                        avatarCustom={roomPlayer.avatarCustom}
                        size={20}
                      />
                    </div>
                  ) : null}
                  {member.isLeader ? (
                    <Crown
                      aria-label="Party leader"
                      className="h-3 w-3 shrink-0 text-amber-300"
                    />
                  ) : !roomPlayer ? (
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        member.online ? 'bg-emerald-400' : 'bg-slate-500'
                      }`}
                    />
                  ) : null}
                  <span
                    className={`truncate text-xs font-semibold ${
                      member.online ? 'text-white' : 'text-slate-400'
                    }`}
                  >
                    {member.username}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-0.5">
                  {!member.online && (
                    <span className="rounded bg-white/8 px-1 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-400">
                      Offline
                    </span>
                  )}
                  {showHp && fainted && (
                    <span className="rounded bg-rose-500/25 px-1 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-rose-200">
                      DOWNED
                    </span>
                  )}
                  {showHp && !fainted && (
                    <span className="font-mono text-[10px] font-semibold tabular-nums text-slate-300">
                      {hp}/{maxHp}
                    </span>
                  )}
                  {isSelfLeader && !isSelf && (
                    <>
                      {member.online && (
                        <button
                          type="button"
                          onClick={() => onPromote(member.userId)}
                          aria-label={`Promote ${member.username}`}
                          title="Promote"
                          className="flex h-4 w-4 cursor-pointer items-center justify-center rounded text-slate-400 transition hover:bg-amber-400/20 hover:text-amber-200"
                        >
                          <Crown className="h-2.5 w-2.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onKick(member.userId)}
                        aria-label={`Kick ${member.username}`}
                        title="Kick"
                        className="flex h-4 w-4 cursor-pointer items-center justify-center rounded text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-200"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {showHp && (
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-900/90">
                  <div
                    className={`h-full rounded-full transition-all duration-150 ${
                      fainted || hpPct <= 25
                        ? 'bg-rose-400'
                        : hpPct <= 55
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                    }`}
                    style={{ width: `${fainted ? 0 : hpPct}%` }}
                  />
                </div>
              )}
            </div>
          );
        })}

        {party.pendingInvites.map((inv) => (
          <div
            key={inv.targetId}
            className="flex items-center justify-between gap-1 rounded-xl border border-dashed border-sky-300/25 bg-sky-950/35 px-2 py-1 text-[11px] text-sky-200/85 backdrop-blur-md"
          >
            <span className="truncate">{inv.targetName}</span>
            <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide text-sky-300/80">
              Invited
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
