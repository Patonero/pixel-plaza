import { useEffect, useState } from 'react';
import {
  listErrands,
  getErrandDef,
  getPocketItemDef,
  type ErrandDef,
  type PlayerEconomyState,
} from '@shared/economy';
import { getRoomDefinition, type RoomId } from '@shared/world';
import {
  CheckCircle2,
  Circle,
  Compass,
  MapPin,
  ScrollText,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

interface QuestJournalModalProps {
  economy: PlayerEconomyState;
  currentRoomId: RoomId;
  onAbandonErrand: () => void;
  onTravelToRoom: (roomId: RoomId) => void;
  onClose: () => void;
}

export function QuestJournalModal({
  economy,
  currentRoomId,
  onAbandonErrand,
  onTravelToRoom,
  onClose,
}: QuestJournalModalProps) {
  // Errands come from the room maps (#365)
  const errands = listErrands();
  const activeErrand = economy.activeErrand ? getErrandDef(economy.activeErrand.errandId) : null;
  const completedSet = new Set(economy.completedErrandIds);

  const [selectedId, setSelectedId] = useState<string>(
    () => activeErrand?.id ?? errands.find((e) => !completedSet.has(e.id))?.id ?? errands[0]!.id
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const selected: ErrandDef =
    errands.find((e) => e.id === selectedId) ?? activeErrand ?? errands[0]!;
  const isSelectedActive = Boolean(activeErrand && selected.id === activeErrand.id);
  const isSelectedCompleted = completedSet.has(selected.id);
  const rewardItem = getPocketItemDef(selected.rewardItemId);
  const giverRoom = getRoomDefinition(selected.roomId);
  const progress = isSelectedActive
    ? (economy.activeErrand?.progress ?? 0)
    : isSelectedCompleted
      ? selected.objective.targetCount
      : 0;
  const targetCount = selected.objective.targetCount;
  const progressPct = Math.min(100, Math.round((progress / targetCount) * 100));

  const availableErrands = errands.filter(
    (e) => e.id !== activeErrand?.id && !completedSet.has(e.id)
  );
  const completedErrands = errands.filter((e) => completedSet.has(e.id));

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-amber-200/20 bg-slate-900/95 shadow-2xl shadow-black/60 backdrop-blur-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-300/30">
              <ScrollText className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold tracking-tight text-white">
                Quests
              </h2>
              <p className="text-[11px] text-slate-400">
                {completedErrands.length}/{errands.length} done
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close quest journal"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Two-column Cozy Quest Log */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-white/10 overflow-y-auto sm:grid-cols-[225px_1fr] sm:divide-x sm:divide-y-0">
          {/* Left column: Quest List */}
          <div className="space-y-3 overflow-y-auto bg-slate-950/35 p-3">
            {/* Active Quest */}
            <div>
              <p className="mb-1.5 px-1.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300/90">
                Active
              </p>
              {activeErrand ? (
                <button
                  type="button"
                  onClick={() => setSelectedId(activeErrand.id)}
                  className={`flex w-full cursor-pointer items-start gap-2 rounded-xl px-2.5 py-2 text-left transition ${
                    selected.id === activeErrand.id
                      ? 'bg-amber-400/20 text-white ring-1 ring-amber-300/50'
                      : 'bg-amber-400/8 text-amber-100 hover:bg-amber-400/15'
                  }`}
                >
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold leading-snug">{activeErrand.title}</p>
                    <p className="mt-0.5 text-[10px] text-amber-200/80">
                      {activeErrand.npcName} · {economy.activeErrand?.progress ?? 0}/
                      {activeErrand.objective.targetCount}
                    </p>
                  </div>
                </button>
              ) : (
                <p className="rounded-xl border border-dashed border-white/10 px-2.5 py-2 text-[11px] text-slate-400">
                  None active
                </p>
              )}
            </div>

            {/* Available Residents */}
            {availableErrands.length > 0 && (
              <div>
                <p className="mb-1.5 px-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  Available ({availableErrands.length})
                </p>
                <div className="space-y-1">
                  {availableErrands.map((errand) => {
                    const room = getRoomDefinition(errand.roomId);
                    const isPicked = selected.id === errand.id;
                    return (
                      <button
                        key={errand.id}
                        type="button"
                        onClick={() => setSelectedId(errand.id)}
                        className={`flex w-full cursor-pointer items-start gap-2 rounded-xl px-2.5 py-1.5 text-left transition ${
                          isPicked
                            ? 'bg-white/12 text-white ring-1 ring-white/25'
                            : 'text-slate-300 hover:bg-white/6 hover:text-white'
                        }`}
                      >
                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-400/20 text-[10px] font-black text-amber-300">
                          !
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold leading-snug">{errand.title}</p>
                          <p className="text-[10px] text-slate-400">
                            {errand.npcName} · {room.name}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Completed Today */}
            {completedErrands.length > 0 && (
              <div>
                <p className="mb-1.5 px-1.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300/80">
                  Done ({completedErrands.length})
                </p>
                <div className="space-y-1">
                  {completedErrands.map((errand) => {
                    const isPicked = selected.id === errand.id;
                    return (
                      <button
                        key={errand.id}
                        type="button"
                        onClick={() => setSelectedId(errand.id)}
                        className={`flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-left transition ${
                          isPicked
                            ? 'bg-emerald-500/15 text-emerald-100 ring-1 ring-emerald-400/35'
                            : 'text-slate-400 hover:bg-white/6 hover:text-slate-200'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span className="truncate text-xs font-medium line-through decoration-emerald-400/40">
                          {errand.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right column: Warm Parchment Quest Detail */}
          <div className="flex flex-col justify-between gap-4 overflow-y-auto p-5">
            <div className="space-y-4">
              {/* Title & status badge */}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                      isSelectedCompleted
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : isSelectedActive
                          ? 'bg-amber-400/20 text-amber-200'
                          : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {isSelectedCompleted
                      ? 'Done'
                      : isSelectedActive
                        ? 'Active'
                        : 'Available'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                    <MapPin className="h-3 w-3 text-amber-300/80" />
                    {selected.npcName} in {giverRoom.name}
                  </span>
                </div>
                <h3 className="mt-1.5 text-lg font-extrabold tracking-tight text-white">
                  {selected.title}
                </h3>
              </div>

              {/* Cozy WoW-style NPC dialogue quote (never truncated!) */}
              <blockquote className="rounded-2xl border border-amber-300/20 bg-amber-400/[0.07] px-4 py-3 text-[13px] italic leading-relaxed text-amber-50/95">
                “{selected.promptLine}”
              </blockquote>

              {/* Objective progress */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-white">
                  <span className="inline-flex items-center gap-2">
                    {isSelectedCompleted ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <Circle className="h-4 w-4 text-amber-300" />
                    )}
                    {selected.chipLabel}
                  </span>
                  <span className="tabular-nums text-amber-200">
                    {progress}/{targetCount}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isSelectedCompleted ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* Rewards */}
              <div>
                <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  Rewards
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-xl border border-amber-300/30 bg-amber-400/15 px-3 py-1.5 text-xs font-bold tabular-nums text-amber-200">
                    +{selected.rewardSunbeams} ☀
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/8 px-3 py-1.5 text-xs font-semibold text-white">
                    <span>{rewardItem.emoji}</span>
                    <span>{rewardItem.name}</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Footer actions */}
            {(isSelectedActive || isSelectedCompleted || selected.roomId !== currentRoomId) && (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-3">
                {isSelectedActive ? (
                  <button
                    type="button"
                    onClick={() => {
                      onAbandonErrand();
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Abandon
                  </button>
                ) : isSelectedCompleted ? (
                  <span className="mr-auto inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Completed
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onTravelToRoom(selected.roomId);
                      onClose();
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
                  >
                    <Compass className="h-3.5 w-3.5" />
                    Go to {giverRoom.name}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
