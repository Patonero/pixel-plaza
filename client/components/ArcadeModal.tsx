import { useEffect, useRef, useState } from 'react';
import type { ArcadeScoreEntry } from '@shared/protocol';
import { Gamepad2, Sparkles, Trophy, X } from 'lucide-react';

interface ArcadeModalProps {
  highScores: ArcadeScoreEntry[];
  onSubmitScore: (score: number) => void;
  onClose: () => void;
}

const GAME_SECONDS = 15;

function randomStarPos() {
  return {
    x: 12 + Math.random() * 76,
    y: 14 + Math.random() * 72,
  };
}

export function ArcadeModal({
  highScores,
  onSubmitScore,
  onClose,
}: ArcadeModalProps) {
  const [phase, setPhase] = useState<'ready' | 'playing' | 'done'>('ready');
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(GAME_SECONDS);
  const [star, setStar] = useState(() => randomStarPos());
  const scoreRef = useRef(0);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [onClose]);

  useEffect(() => {
    if (phase !== 'playing') return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          setPhase('done');
          onSubmitScore(scoreRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, onSubmitScore]);

  const startGame = () => {
    scoreRef.current = 0;
    setScore(0);
    setTimeLeft(GAME_SECONDS);
    setStar(randomStarPos());
    setPhase('playing');
  };

  const catchStar = () => {
    if (phase !== 'playing') return;
    scoreRef.current += 1;
    setScore(scoreRef.current);
    setStar(randomStarPos());
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-3xl border border-indigo-400/30 bg-slate-900/95 p-5 shadow-2xl shadow-indigo-950/60">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/25 text-indigo-300">
              <Gamepad2 className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-white">Star Catch Arcade</h2>
              <p className="text-xs text-slate-400">Tap as many stars as you can in 15s</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close arcade"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-[1fr_170px]">
          {/* Playfield */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs font-bold">
              <span className="text-amber-300">Score: {score}</span>
              <span className="text-cyan-300">Time: {timeLeft}s</span>
            </div>

            <div className="relative h-56 overflow-hidden rounded-2xl border border-indigo-400/25 bg-gradient-to-br from-indigo-950 via-slate-950 to-purple-950">
              {phase === 'playing' ? (
                <button
                  type="button"
                  onClick={catchStar}
                  style={{ left: `${star.x}%`, top: `${star.y}%` }}
                  aria-label="Catch star"
                  className="absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full bg-amber-300/20 p-2.5 text-amber-300 shadow-[0_0_20px_rgba(250,204,21,0.5)] transition active:scale-90"
                >
                  <Sparkles className="h-6 w-6 fill-amber-300" />
                </button>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center">
                  {phase === 'done' && (
                    <p className="text-sm font-bold text-amber-300">
                      Nice run! Final score: {score}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={startGame}
                    className="cursor-pointer rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg transition hover:bg-emerald-400"
                  >
                    {phase === 'done' ? 'Play Again' : 'Start 15s Round'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Live Room Leaderboard */}
          <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <Trophy className="h-3.5 w-3.5" />
              High Scores
            </div>
            {highScores.length === 0 ? (
              <p className="text-xs text-slate-400">No scores yet — claim #1!</p>
            ) : (
              <ol className="space-y-1.5 text-xs">
                {highScores.map((entry, idx) => (
                  <li
                    key={`${entry.username}-${idx}`}
                    className="flex items-center justify-between rounded-lg bg-slate-950/60 px-2 py-1"
                  >
                    <span className="truncate text-slate-200">
                      <span className="mr-1.5 text-slate-500">{idx + 1}.</span>
                      {entry.username}
                    </span>
                    <span className="font-bold text-amber-300">{entry.score}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
