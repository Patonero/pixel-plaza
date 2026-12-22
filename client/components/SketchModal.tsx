import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import {
  SKETCH_MAX_PLAYERS,
  type SketchSessionState,
  type SketchStrokeSegment,
} from '@shared/minigames';
import type { InteractiveProp } from '@shared/world';
import { Play, Send, SkipForward, Trash2, Users, X } from 'lucide-react';
import type { SketchGuessEvent } from '../hooks/usePlazaSocket';

export interface SketchModalProps {
  prop: InteractiveProp;
  session: SketchSessionState | null;
  secretWord: string | null;
  selfConnectionId: string | null;
  onStartRound: (propId: string) => void;
  onStroke: (propId: string, stroke: SketchStrokeSegment) => void;
  onClear: (propId: string) => void;
  guesses: SketchGuessEvent[];
  onGuess: (propId: string, text: string) => void;
  onClose: () => void;
}

const CANVAS_W = 340;
const CANVAS_H = 200;
const BRUSH_SIZE = 4;

const SWATCHES = [
  { color: '#f8fafc', label: 'White' },
  { color: '#fb7185', label: 'Coral' },
  { color: '#facc15', label: 'Yellow' },
  { color: '#4ade80', label: 'Green' },
  { color: '#38bdf8', label: 'Sky' },
] as const;

function calcSecsLeft(endsAt: number): number {
  return Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
}

function drawSegment(
  ctx: CanvasRenderingContext2D,
  seg: SketchStrokeSegment,
  w: number,
  h: number
) {
  ctx.strokeStyle = seg.color;
  ctx.lineWidth = seg.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(seg.x1 * w, seg.y1 * h);
  ctx.lineTo(seg.x2 * w, seg.y2 * h);
  ctx.stroke();
}

export function SketchModal({
  prop,
  session,
  secretWord,
  selfConnectionId,
  onStartRound,
  onStroke,
  onClear,
  guesses,
  onGuess,
  onClose,
}: SketchModalProps) {
  const [color, setColor] = useState<string>(SWATCHES[0].color);
  const [guess, setGuess] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const movedRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const status = session?.status ?? 'lobby';
  const players = session?.players ?? [];
  const isDrawingRound = status === 'drawing';
  const roundEndsAt = session?.roundEndsAt ?? 0;
  // Drawing deadline, or the reveal countdown before the next round auto-starts
  const timed = status !== 'lobby' && roundEndsAt > 0;

  const [secsLeft, setSecsLeft] = useState(() =>
    timed ? calcSecsLeft(roundEndsAt) : 0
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

  // Live countdown while drawing or revealing
  useEffect(() => {
    if (!timed) {
      setSecsLeft(0);
      return;
    }
    setSecsLeft(calcSecsLeft(roundEndsAt));
    const timer = window.setInterval(() => {
      setSecsLeft(calcSecsLeft(roundEndsAt));
    }, 250);
    return () => window.clearInterval(timer);
  }, [timed, roundEndsAt]);

  // Redraw strokes whenever session strokes update
  const strokes = session?.strokes;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!strokes || strokes.length === 0) return;

    for (let i = 0; i < strokes.length; i += 1) {
      drawSegment(ctx, strokes[i]!, canvas.width, canvas.height);
    }
  }, [strokes]);

  const isDrawer = Boolean(
    selfConnectionId && session?.drawerConnectionId === selfConnectionId
  );
  const canDraw = status === 'lobby' || (status === 'drawing' && isDrawer);

  const submitGuess = (e: FormEvent) => {
    e.preventDefault();
    const text = guess.trim();
    if (!text) return;
    onGuess(prop.id, text);
    setGuess('');
  };

  const getNormPoint = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  };

  const emitAndPaint = (seg: SketchStrokeSegment) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      drawSegment(ctx, seg, canvas.width, canvas.height);
    }
    onStroke(prop.id, seg);
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!canDraw) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    movedRef.current = false;
    lastPointRef.current = getNormPoint(e);
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canDraw || !lastPointRef.current) return;
    const next = getNormPoint(e);
    const prev = lastPointRef.current;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    if (dx * dx + dy * dy < 0.00001) return;

    movedRef.current = true;
    lastPointRef.current = next;
    emitAndPaint({
      x1: prev.x,
      y1: prev.y,
      x2: next.x,
      y2: next.y,
      color,
      size: BRUSH_SIZE,
    });
  };

  const finishStroke = () => {
    if (!drawingRef.current) return;
    const pt = lastPointRef.current;
    if (!movedRef.current && pt && canDraw) {
      emitAndPaint({
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
        color,
        size: BRUSH_SIZE,
      });
    }
    drawingRef.current = false;
    movedRef.current = false;
    lastPointRef.current = null;
  };

  return (
    <div
      role="dialog"
      aria-label={prop.label}
      className="pointer-events-auto fixed left-1/2 top-16 z-30 w-[390px] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-3xl border border-cyan-300/30 bg-slate-900/94 p-3.5 shadow-2xl shadow-black/60 backdrop-blur-xl"
    >
      {/* Header */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="truncate text-sm font-extrabold text-white">
          🎨 {prop.label}
        </span>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/8 px-2 py-0.5 text-[11px] font-bold tabular-nums text-slate-200">
            <Users className="h-3 w-3 text-cyan-300" />
            {players.length}/{SKETCH_MAX_PLAYERS}
          </span>

          {timed && (
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${
                !isDrawingRound
                  ? 'border-emerald-300/40 bg-emerald-400/15 text-emerald-200'
                  : secsLeft <= 8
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

      {/* Status Strip */}
      <div className="mb-2.5">
        {status === 'drawing' && isDrawer && (
          <div className="flex items-center justify-center gap-1.5">
            <span className="rounded-full border border-amber-300/45 bg-amber-400/20 px-3 py-1 text-xs font-black text-amber-100">
              Draw: {secretWord ?? '...'}
            </span>
            <button
              type="button"
              onClick={() => onStartRound(prop.id)}
              aria-label="Skip word"
              title="Skip"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/8 text-slate-300 transition hover:bg-white/15 hover:text-white"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {status === 'drawing' && !isDrawer && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cyan-300/25 bg-cyan-950/45 px-3 py-1.5">
            <span className="font-mono text-sm font-black tracking-widest text-cyan-200">
              {session?.wordHint ?? '_ _ _'}
            </span>
            <span className="max-w-[140px] truncate text-[11px] font-bold text-cyan-100/80">
              ✏️ {session?.drawerName}
            </span>
          </div>
        )}

        {status === 'round_end' && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-300/35 bg-emerald-500/15 px-3 py-1.5">
            <span className="truncate text-xs font-extrabold text-emerald-100">
              {session?.lastWinnerName
                ? `${session.lastWinnerName} got "${session.wordHint ?? ''}"!`
                : `Word: ${session?.wordHint ?? ''}`}
            </span>
            {!timed && (
              <button
                type="button"
                onClick={() => onStartRound(prop.id)}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-emerald-400 px-3 py-1 text-xs font-black text-slate-950 transition hover:bg-emerald-300 active:scale-[0.98]"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Start</span>
              </button>
            )}
          </div>
        )}

        {status === 'lobby' && (
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1">
              {players.map((p) => (
                <span
                  key={p.connectionId}
                  className="max-w-[96px] truncate rounded-full border border-white/12 bg-white/8 px-2 py-0.5 text-[11px] font-bold text-slate-200"
                >
                  {p.username}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onStartRound(prop.id)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-3 py-1.5 text-xs font-black text-slate-950 shadow-md shadow-cyan-950/40 transition hover:brightness-105 active:scale-[0.98]"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>Start Round</span>
            </button>
          </div>
        )}
      </div>

      {/* Drawing Canvas (340x200) */}
      <div className="flex justify-center">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className={`block h-[200px] w-[340px] max-w-full touch-none rounded-2xl border border-white/15 bg-slate-950 ${
            canDraw ? 'cursor-crosshair' : 'cursor-default'
          }`}
        />
      </div>

      {/* Guess Feed */}
      {isDrawingRound && guesses.length > 0 && (
        <ul aria-label="Guesses" className="mt-2 space-y-0.5 px-1 text-[11px] leading-tight">
          {guesses.map((g) => (
            <li key={g.id} className="truncate text-slate-300">
              <span className="font-bold text-cyan-200">{g.username}</span> {g.text}
            </li>
          ))}
        </ul>
      )}

      {isDrawingRound && !isDrawer ? (
        <form onSubmit={submitGuess} className="mt-2.5 flex items-center gap-1.5">
          <input
            autoFocus
            value={guess}
            onChange={(e) => setGuess(e.target.value)}
            maxLength={40}
            placeholder="Guess"
            aria-label="Guess"
            className="min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-950/80 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-300/60 focus:outline-none"
          />
          <button
            type="submit"
            aria-label="Send guess"
            disabled={!guess.trim()}
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-cyan-400 text-slate-950 transition hover:bg-cyan-300 disabled:cursor-default disabled:opacity-45"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      ) : (
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {SWATCHES.map((swatch) => {
            const active = color === swatch.color;
            return (
              <button
                key={swatch.color}
                type="button"
                aria-label={`Color ${swatch.label}`}
                disabled={!canDraw}
                onClick={() => setColor(swatch.color)}
                style={{ backgroundColor: swatch.color }}
                className={`h-6 w-6 rounded-full transition ${
                  canDraw ? 'cursor-pointer hover:scale-110' : 'cursor-default opacity-45'
                } ${
                  active
                    ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900'
                    : 'ring-1 ring-white/25'
                }`}
              />
            );
          })}
        </div>

        <button
          type="button"
          disabled={!canDraw}
          onClick={() => onClear(prop.id)}
          className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-white/15 bg-white/8 px-2.5 py-1 text-xs font-bold text-slate-200 transition hover:bg-white/15 hover:text-white disabled:cursor-default disabled:opacity-45"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Clear</span>
        </button>
      </div>
      )}
    </div>
  );
}
