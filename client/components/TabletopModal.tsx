import { useEffect, useRef, useState } from 'react';
import {
  CONNECT4_COLS,
  CONNECT4_ROWS,
  type DuelElement,
  type TabletopSessionState,
} from '@shared/minigames';
import type { InteractiveProp } from '@shared/world';
import { Bot, Gamepad2, RotateCcw, Trophy, X } from 'lucide-react';

export interface TabletopModalProps {
  prop: InteractiveProp;
  session: TabletopSessionState | null;
  selfConnectionId: string | null;
  onAddBot: (propId: string) => void;
  onMove: (propId: string, move: { col?: number; element?: DuelElement }) => void;
  onRematch: (propId: string) => void;
  onClose: () => void;
}

const DUEL_CARDS: readonly {
  element: DuelElement;
  emoji: string;
  label: string;
  ariaLabel: string;
  ring: string;
}[] = [
  {
    element: 'sun',
    emoji: '☀️',
    label: 'Sun',
    ariaLabel: 'Play Sun',
    ring: 'hover:border-amber-300/65 hover:bg-amber-400/15',
  },
  {
    element: 'frost',
    emoji: '❄️',
    label: 'Frost',
    ariaLabel: 'Play Frost',
    ring: 'hover:border-sky-300/65 hover:bg-sky-400/15',
  },
  {
    element: 'ember',
    emoji: '🔥',
    label: 'Ember',
    ariaLabel: 'Play Ember',
    ring: 'hover:border-rose-300/65 hover:bg-rose-400/15',
  },
];

const ELEMENT_EMOJI: Record<DuelElement, string> = {
  sun: '☀️',
  frost: '❄️',
  ember: '🔥',
};

function calcSecsLeft(endsAt: number): number {
  return Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
}

export function TabletopModal({
  prop,
  session,
  selfConnectionId,
  onAddBot,
  onMove,
  onRematch,
  onClose,
}: TabletopModalProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const isPlaying = session?.status === 'playing';
  const turnEndsAt = session?.turnEndsAt ?? 0;

  const [secsLeft, setSecsLeft] = useState(() =>
    isPlaying ? calcSecsLeft(turnEndsAt) : 0
  );

  // Escape closes modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Live 20s turn countdown while playing
  useEffect(() => {
    if (!isPlaying) {
      setSecsLeft(0);
      return;
    }
    setSecsLeft(calcSecsLeft(turnEndsAt));
    const timer = window.setInterval(() => {
      setSecsLeft(calcSecsLeft(turnEndsAt));
    }, 250);
    return () => window.clearInterval(timer);
  }, [isPlaying, turnEndsAt]);

  const status = session?.status ?? 'waiting';
  const gameId = session?.gameId ?? prop.tabletopGame ?? 'connect4';
  const seat0 = session?.seats[0] ?? null;
  const seat1 = session?.seats[1] ?? null;
  const turnIndex = session?.turnIndex ?? 0;

  const mySeatIndex =
    selfConnectionId && seat0?.connectionId === selfConnectionId
      ? 0
      : selfConnectionId && seat1?.connectionId === selfConnectionId
        ? 1
        : -1;

  const isMyTurn =
    status === 'playing' &&
    Boolean(selfConnectionId) &&
    session?.seats[turnIndex]?.connectionId === selfConnectionId;

  const board = session?.board ?? [];
  const duelRound = session?.duelRound ?? 1;
  const duelScores = session?.duelScores ?? [0, 0];
  const duelLocked = session?.duelLocked ?? [false, false];
  const duelLastReveal = session?.duelLastReveal ?? null;
  const isDuelLocked = mySeatIndex !== -1 && Boolean(duelLocked[mySeatIndex]);
  const seat0Active =
    status === 'playing' && (gameId === 'card-duel' ? !duelLocked[0] : turnIndex === 0);
  const seat1Active =
    status === 'playing' && (gameId === 'card-duel' ? !duelLocked[1] : turnIndex === 1);

  const winnerIndex = session?.winnerIndex ?? null;
  const winnerName =
    winnerIndex === 0
      ? (seat0?.username ?? 'Player 1')
      : winnerIndex === 1
        ? (seat1?.username ?? 'Player 2')
        : null;

  return (
    <div
      role="dialog"
      aria-label={prop.label}
      className="pointer-events-auto fixed left-1/2 top-16 z-30 w-[390px] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-3xl border border-amber-300/30 bg-slate-900/94 p-3.5 shadow-2xl shadow-black/60 backdrop-blur-xl"
    >
      {/* Header */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Gamepad2 className="h-4 w-4 shrink-0 text-amber-300" />
          <span className="truncate text-sm font-extrabold text-white">
            {prop.label}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {status === 'playing' && (
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${
                secsLeft <= 5
                  ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                  : 'border-amber-300/40 bg-amber-400/15 text-amber-200'
              }`}
            >
              {secsLeft}s
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Seat Strip */}
      <div className="mb-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div
          className={`flex min-w-0 items-center gap-1.5 rounded-2xl border px-2.5 py-1.5 text-xs font-bold transition ${
            seat0Active
              ? 'border-rose-400/70 bg-rose-500/20 text-white shadow-[0_0_12px_rgba(251,113,133,0.28)]'
              : 'border-white/10 bg-slate-950/65 text-slate-200'
          }`}
        >
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.8)]" />
          <span className="truncate">{seat0 ? seat0.username : 'Open Seat'}</span>
        </div>

        <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
          vs
        </span>

        <div
          className={`flex min-w-0 items-center justify-end gap-1.5 rounded-2xl border px-2.5 py-1.5 text-xs font-bold transition ${
            seat1Active
              ? 'border-amber-300/70 bg-amber-400/20 text-white shadow-[0_0_12px_rgba(251,191,36,0.28)]'
              : seat1
                ? 'border-white/10 bg-slate-950/65 text-slate-200'
                : 'border-dashed border-white/15 bg-slate-950/40 text-slate-400'
          }`}
        >
          <span className="truncate">{seat1 ? seat1.username : 'Open Seat'}</span>
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
              seat1
                ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.8)]'
                : 'bg-slate-600'
            }`}
          />
        </div>
      </div>

      {/* Waiting State: Add Café Bot */}
      {status === 'waiting' && (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-slate-950/60 p-4">
          <button
            type="button"
            onClick={() => onAddBot(prop.id)}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 px-4 py-2.5 text-sm font-black text-slate-950 shadow-lg shadow-amber-950/40 transition hover:brightness-105 active:scale-[0.98]"
          >
            <Bot className="h-4 w-4" />
            <span>vs Café Bot</span>
          </button>
        </div>
      )}

      {/* Connect 4 Board */}
      {gameId === 'connect4' && status !== 'waiting' && (
        <div className="rounded-2xl border border-indigo-300/20 bg-slate-950/85 p-2 shadow-inner">
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: CONNECT4_COLS }, (_, col) => {
              const topOccupied = (board[col] ?? 0) !== 0;
              const canDrop = isMyTurn && !topOccupied;
              return (
                <button
                  key={col}
                  type="button"
                  aria-label={`Drop column ${col + 1}`}
                  disabled={!canDrop}
                  onClick={() => onMove(prop.id, { col })}
                  className={`group flex flex-col gap-1.5 rounded-xl p-1 transition ${
                    canDrop
                      ? 'cursor-pointer hover:bg-white/10 active:scale-[0.98]'
                      : 'cursor-default'
                  }`}
                >
                  {Array.from({ length: CONNECT4_ROWS }, (_, row) => {
                    const cell = board[row * CONNECT4_COLS + col] ?? 0;
                    return (
                      <span
                        key={row}
                        className={`aspect-square w-full rounded-full transition-all ${
                          cell === 1
                            ? 'bg-rose-400 shadow-[inset_0_-3px_5px_rgba(136,19,55,0.45),0_0_8px_rgba(251,113,133,0.45)]'
                            : cell === 2
                              ? 'bg-amber-400 shadow-[inset_0_-3px_5px_rgba(120,53,15,0.45),0_0_8px_rgba(251,191,36,0.45)]'
                              : 'border border-white/10 bg-slate-900/95 shadow-[inset_0_2px_6px_rgba(0,0,0,0.85)]'
                        }`}
                      />
                    );
                  })}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 3-Element Card Duel */}
      {gameId === 'card-duel' && status !== 'waiting' && (
        <div className="space-y-2.5">
          {/* Best-of-3 Header & Triangle Hint */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-slate-950/65 px-3 py-2 text-xs">
            <div className="flex items-center gap-2 font-extrabold text-white">
              <span>Round {duelRound}/3</span>
              <span className="text-white/25">·</span>
              <span className="tabular-nums">
                <span className="text-rose-300">{duelScores[0]}</span>
                <span className="mx-1 text-slate-500">–</span>
                <span className="text-amber-300">{duelScores[1]}</span>
              </span>
            </div>
            <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-slate-300">
              ☀️&gt;❄️&gt;🔥&gt;☀️
            </span>
          </div>

          {/* Last Reveal Strip */}
          {duelLastReveal && (
            <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-slate-950/75 px-3 py-1.5 text-xs">
              <span className="font-bold text-white">
                {ELEMENT_EMOJI[duelLastReveal.picks[0]]} vs{' '}
                {ELEMENT_EMOJI[duelLastReveal.picks[1]]}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                  duelLastReveal.winner === 1
                    ? 'bg-rose-400/20 text-rose-200'
                    : duelLastReveal.winner === 2
                      ? 'bg-amber-400/20 text-amber-200'
                      : 'bg-white/10 text-slate-300'
                }`}
              >
                {duelLastReveal.winner === 0
                  ? 'Tie'
                  : duelLastReveal.winner === 1
                    ? `${seat0?.username ?? 'P1'} +1`
                    : `${seat1?.username ?? 'P2'} +1`}
              </span>
            </div>
          )}

          {/* Element Cards */}
          <div className="grid grid-cols-3 gap-2">
            {DUEL_CARDS.map((card) => {
              const disabled =
                status !== 'playing' || mySeatIndex === -1 || isDuelLocked;
              return (
                <button
                  key={card.element}
                  type="button"
                  aria-label={card.ariaLabel}
                  disabled={disabled}
                  onClick={() => onMove(prop.id, { element: card.element })}
                  className={`flex flex-col items-center justify-center gap-1 rounded-2xl border border-white/12 bg-slate-950/75 px-2 py-3 text-center transition ${
                    disabled
                      ? 'cursor-default opacity-60'
                      : `cursor-pointer active:scale-[0.97] ${card.ring}`
                  }`}
                >
                  <span className="text-2xl leading-none">{card.emoji}</span>
                  <span className="text-xs font-extrabold text-white">
                    {card.label}
                  </span>
                </button>
              );
            })}
          </div>

          {status === 'playing' && isDuelLocked && (
            <div className="flex justify-center">
              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-200">
                Locked ✓
              </span>
            </div>
          )}
        </div>
      )}

      {/* Finished Result Banner & Rematch / Leave */}
      {status === 'finished' && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-center gap-1.5 rounded-2xl border border-amber-300/40 bg-amber-400/15 px-3 py-2 text-sm font-black text-amber-100">
            <Trophy className="h-4 w-4 text-amber-300" />
            <span>{winnerName ? `${winnerName} Wins!` : 'Draw!'}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onRematch(prop.id)}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-amber-400 px-3 py-2 text-xs font-black text-slate-950 shadow-md shadow-amber-950/40 transition hover:bg-amber-300 active:scale-[0.98]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Play Again</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex cursor-pointer items-center justify-center rounded-2xl border border-white/15 bg-white/8 px-3 py-2 text-xs font-bold text-slate-200 transition hover:bg-white/15 hover:text-white active:scale-[0.98]"
            >
              Leave
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
