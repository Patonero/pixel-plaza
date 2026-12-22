import type { CombatSnapshotState } from '@shared/combat';
import { COMBAT_TUNING } from '@shared/combatTuning';
import type { PartyMemberState, PartyState } from '@shared/protocol';
import { Crown, LogOut, Users, X } from 'lucide-react';

interface PartyFrameProps {
  party: PartyState;
  selfUserId: string;
  combatState?: CombatSnapshotState | null;
  onLeave: () => void;
  onKick: (targetId: string) => void;
  onPromote: (targetId: string) => void;
  onMemberContextMenu?: (member: PartyMemberState, clientX: number, clientY: number) => void;
}

export function PartyFrame({
  party,
  selfUserId,
  combatState,
  onLeave,
  onKick,
  onPromote,
  onMemberContextMenu,
}: PartyFrameProps) {
  const isSelfLeader = party.leaderId === selfUserId;
  const maxSize = Math.max(2, Math.floor(COMBAT_TUNING.party.maxSize));

  return (
    <section
      aria-label="Party"
      className="w-48 rounded-2xl border border-white/15 bg-slate-900/82 p-2 shadow-xl shadow-black/40 backdrop-blur-md"
    >
      <div className="mb-1.5 flex items-center justify-between px-1">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
          <Users className="h-3.5 w-3.5 text-sky-300" />
          <span>Party</span>
          <span className="tabular-nums text-slate-400">
            {party.members.length}/{maxSize}
          </span>
        </div>
        <button
          type="button"
          onClick={onLeave}
          aria-label="Leave party"
          title="Leave party"
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-1.5 py-0.5 text-[10px] font-bold text-slate-300 transition hover:bg-rose-500/20 hover:text-rose-200"
        >
          <LogOut className="h-3 w-3" />
          <span>Leave</span>
        </button>
      </div>

      <div className="space-y-1">
        {party.members.map((member) => {
          const isSelf = member.userId === selfUserId;
          const liveCombat =
            member.online && member.connectionId && combatState
              ? combatState.players.find((p) => p.connectionId === member.connectionId) ?? null
              : null;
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
              className={`rounded-xl border px-2 py-1.5 transition ${
                member.online
                  ? 'border-white/8 bg-white/5'
                  : 'border-white/5 bg-slate-950/50 opacity-60'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  {member.isLeader ? (
                    <Crown
                      aria-label="Party leader"
                      className="h-3 w-3 shrink-0 text-amber-300"
                    />
                  ) : (
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        member.online ? 'bg-emerald-400' : 'bg-slate-500'
                      }`}
                    />
                  )}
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
                  {isSelfLeader && !isSelf && (
                    <>
                      {member.online && (
                        <button
                          type="button"
                          onClick={() => onPromote(member.userId)}
                          aria-label={`Promote ${member.username}`}
                          title="Promote"
                          className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-md text-slate-400 transition hover:bg-amber-400/20 hover:text-amber-200"
                        >
                          <Crown className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onKick(member.userId)}
                        aria-label={`Kick ${member.username}`}
                        title="Kick"
                        className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-md text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-200"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {showHp && (
                <div className="mt-1 flex items-center gap-1.5">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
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
                  <span
                    className={`shrink-0 text-[10px] font-bold tabular-nums ${
                      fainted ? 'text-rose-300' : 'text-slate-300'
                    }`}
                  >
                    {fainted ? 'KO' : `${hp}/${maxHp}`}
                  </span>
                </div>
              )}
            </div>
          );
        })}

        {party.pendingInvites.map((inv) => (
          <div
            key={inv.targetId}
            className="flex items-center justify-between gap-1 rounded-xl border border-dashed border-sky-300/20 bg-sky-950/25 px-2 py-1 text-[11px] text-sky-200/80"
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
