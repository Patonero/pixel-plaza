import { useCallback, useEffect, useRef, useState } from 'react';
import { ARCADE_GAMES, type ArcadeGameId } from '@shared/minigames';
import type { ArcadeScoreEntry, JukeboxTrackId } from '@shared/protocol';
import { Gamepad2, Sparkles, Trophy, X } from 'lucide-react';
import { soundEngine } from '../audio/chimes';

export interface ArcadeModalProps {
  initialGameId?: ArcadeGameId;
  highScores: ArcadeScoreEntry[];
  scoresByGame?: Record<ArcadeGameId, ArcadeScoreEntry[]>;
  jukeboxTrack?: JukeboxTrackId;
  onStartRound: (gameId: ArcadeGameId) => void;
  onSubmitScore: (score: number, gameId: ArcadeGameId) => void;
  onClose: () => void;
}

const SYNTH_BEAT_MS: Record<JukeboxTrackId, number> = {
  'cafe-breeze': 520,
  'twilight-synth': 460,
  'rainy-study': 620,
  off: 500,
};

const SYNTH_LANES = [
  { key: 'A', color: 'cyan', noteClass: 'bg-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.8)]', padActive: 'border-cyan-300 bg-cyan-400/35 text-cyan-100', padIdle: 'border-cyan-400/40 bg-cyan-950/60 text-cyan-200 hover:bg-cyan-500/25' },
  { key: 'S', color: 'violet', noteClass: 'bg-violet-400 shadow-[0_0_16px_rgba(192,132,252,0.8)]', padActive: 'border-violet-300 bg-violet-400/35 text-violet-100', padIdle: 'border-violet-400/40 bg-violet-950/60 text-violet-200 hover:bg-violet-500/25' },
  { key: 'D', color: 'amber', noteClass: 'bg-amber-300 shadow-[0_0_16px_rgba(250,204,21,0.8)]', padActive: 'border-amber-200 bg-amber-300/35 text-amber-100', padIdle: 'border-amber-400/40 bg-amber-950/60 text-amber-200 hover:bg-amber-500/25' },
] as const;

const BG_STARS = [
  { x: 10, y: 16, s: 2 },
  { x: 24, y: 38, s: 1.5 },
  { x: 42, y: 12, s: 2 },
  { x: 63, y: 26, s: 1.5 },
  { x: 82, y: 18, s: 2 },
  { x: 91, y: 46, s: 1.5 },
  { x: 16, y: 68, s: 1.5 },
  { x: 54, y: 58, s: 2 },
  { x: 75, y: 72, s: 1.5 },
  { x: 34, y: 78, s: 2 },
] as const;

const DODGE_SHIP_Y = 84;
const DODGE_MAX_HEARTS = 3;
const SYNTH_HIT_Y = 82;

interface DodgeEntity {
  id: number;
  kind: 'meteor' | 'star';
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface DodgeRenderState {
  shipX: number;
  hearts: number;
  shieldActive: boolean;
  starFlash: boolean;
  entities: DodgeEntity[];
}

interface SynthNote {
  id: number;
  lane: 0 | 1 | 2;
  y: number;
}

interface SynthRenderState {
  notes: SynthNote[];
  combo: number;
  laneFlash: [number, number, number];
}

function getGameDef(id: ArcadeGameId) {
  return ARCADE_GAMES.find((g) => g.id === id) ?? ARCADE_GAMES[0];
}

function randomStarPos() {
  return {
    x: 12 + Math.random() * 76,
    y: 14 + Math.random() * 72,
  };
}

export function ArcadeModal({
  initialGameId,
  highScores,
  scoresByGame,
  jukeboxTrack = 'off',
  onStartRound,
  onSubmitScore,
  onClose,
}: ArcadeModalProps) {
  const [gameId, setGameId] = useState<ArcadeGameId>(initialGameId ?? 'star-catch');
  const [phase, setPhase] = useState<'ready' | 'playing' | 'done'>('ready');
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState<number>(() => getGameDef(initialGameId ?? 'star-catch').durationSec);
  const [star, setStar] = useState(() => randomStarPos());

  const [dodgeView, setDodgeView] = useState<DodgeRenderState>({
    shipX: 50,
    hearts: DODGE_MAX_HEARTS,
    shieldActive: false,
    starFlash: false,
    entities: [],
  });

  const [synthView, setSynthView] = useState<SynthRenderState>({
    notes: [],
    combo: 0,
    laneFlash: [0, 0, 0],
  });

  const activeGame = getGameDef(gameId);
  const activeScores =
    scoresByGame?.[gameId] ?? (gameId === 'star-catch' ? highScores : []);
  const beatMs = SYNTH_BEAT_MS[jukeboxTrack] ?? 500;

  const scoreRef = useRef(0);
  const submittedRef = useRef(false);
  const prevInitialIdRef = useRef(initialGameId);

  // Meteor Dodge refs
  const dodgeFieldRef = useRef<HTMLDivElement | null>(null);
  const dodgeKeysRef = useRef({ left: false, right: false });
  const dodgeShipXRef = useRef(50);

  // Synth Tap refs
  const synthNotesRef = useRef<SynthNote[]>([]);
  const synthComboRef = useRef(0);
  const synthLaneFlashRef = useRef<[number, number, number]>([0, 0, 0]);

  const finishRound = useCallback(
    (finalScore: number, roundGameId: ArcadeGameId) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setScore(finalScore);
      setTimeLeft(0);
      setPhase('done');
      onSubmitScore(finalScore, roundGameId);
    },
    [onSubmitScore]
  );

  // Sync if initialGameId changes while mounted
  useEffect(() => {
    if (initialGameId && initialGameId !== prevInitialIdRef.current) {
      prevInitialIdRef.current = initialGameId;
      setGameId(initialGameId);
      setPhase('ready');
      scoreRef.current = 0;
      submittedRef.current = false;
      setScore(0);
      setTimeLeft(getGameDef(initialGameId).durationSec);
    }
  }, [initialGameId]);

  // Escape to close
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [onClose]);

  const selectGame = (nextId: ArcadeGameId) => {
    if (nextId === gameId && phase === 'ready') return;
    setGameId(nextId);
    setPhase('ready');
    scoreRef.current = 0;
    submittedRef.current = false;
    setScore(0);
    setTimeLeft(getGameDef(nextId).durationSec);
    setDodgeView({
      shipX: 50,
      hearts: DODGE_MAX_HEARTS,
      shieldActive: false,
      starFlash: false,
      entities: [],
    });
    synthNotesRef.current = [];
    synthComboRef.current = 0;
    synthLaneFlashRef.current = [0, 0, 0];
    setSynthView({ notes: [], combo: 0, laneFlash: [0, 0, 0] });
  };

  const startGame = () => {
    soundEngine.unlock();
    onStartRound(gameId);
    scoreRef.current = 0;
    submittedRef.current = false;
    setScore(0);
    setTimeLeft(activeGame.durationSec);
    if (gameId === 'star-catch') {
      setStar(randomStarPos());
    } else if (gameId === 'meteor-dodge') {
      dodgeShipXRef.current = 50;
      dodgeKeysRef.current = { left: false, right: false };
      setDodgeView({
        shipX: 50,
        hearts: DODGE_MAX_HEARTS,
        shieldActive: false,
        starFlash: false,
        entities: [],
      });
    } else if (gameId === 'synth-tap') {
      synthNotesRef.current = [];
      synthComboRef.current = 0;
      synthLaneFlashRef.current = [0, 0, 0];
      setSynthView({ notes: [], combo: 0, laneFlash: [0, 0, 0] });
    }
    setPhase('playing');
  };

  // === GAME 1: STAR CATCH ===
  useEffect(() => {
    if (phase !== 'playing' || gameId !== 'star-catch') return;
    const duration = getGameDef('star-catch').durationSec;
    const endAt = performance.now() + duration * 1000;
    const timer = window.setInterval(() => {
      const remaining = Math.ceil((endAt - performance.now()) / 1000);
      if (remaining <= 0) {
        window.clearInterval(timer);
        finishRound(scoreRef.current, 'star-catch');
      } else {
        setTimeLeft(remaining);
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, [phase, gameId, finishRound]);

  const catchStar = () => {
    if (phase !== 'playing' || gameId !== 'star-catch') return;
    scoreRef.current += 1;
    setScore(scoreRef.current);
    setStar(randomStarPos());
    soundEngine.playReelTick();
  };

  // === GAME 2: METEOR DODGE ===
  useEffect(() => {
    if (phase !== 'playing' || gameId !== 'meteor-dodge') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        dodgeKeysRef.current.left = true;
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        dodgeKeysRef.current.right = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        dodgeKeysRef.current.left = false;
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        dodgeKeysRef.current.right = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const durationSec = getGameDef('meteor-dodge').durationSec;
    const startAt = performance.now();
    let prevAt = startAt;
    let nextEntityId = 1;
    let nextMeteorAt = startAt + 220;
    let nextStarAt = startAt + 1150;
    let shieldUntil = 0;
    let starFlashUntil = 0;
    let hearts = DODGE_MAX_HEARTS;
    let lastSurvivalSec = 0;
    let lastDisplayedTime: number = durationSec;
    let entities: DodgeEntity[] = [];
    let rafId = 0;

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - prevAt) / 1000));
      prevAt = now;
      const elapsedSec = (now - startAt) / 1000;

      if (elapsedSec >= durationSec) {
        const finalBonus = Math.max(0, durationSec - lastSurvivalSec);
        if (finalBonus > 0) {
          scoreRef.current += finalBonus;
        }
        finishRound(scoreRef.current, 'meteor-dodge');
        return;
      }

      // +1 survival point per full second survived
      const wholeSec = Math.floor(elapsedSec);
      if (wholeSec > lastSurvivalSec) {
        scoreRef.current += wholeSec - lastSurvivalSec;
        lastSurvivalSec = wholeSec;
        setScore(scoreRef.current);
      }

      const remaining = Math.ceil(durationSec - elapsedSec);
      if (remaining !== lastDisplayedTime) {
        lastDisplayedTime = remaining;
        setTimeLeft(remaining);
      }

      // Ship movement
      const dir =
        (dodgeKeysRef.current.right ? 1 : 0) - (dodgeKeysRef.current.left ? 1 : 0);
      if (dir !== 0) {
        dodgeShipXRef.current = Math.max(8, Math.min(92, dodgeShipXRef.current + dir * 72 * dt));
      }

      // Spawn meteors & bonus stars
      if (now >= nextMeteorAt) {
        const progress = elapsedSec / durationSec;
        const interval = 460 - progress * 150 + Math.random() * 140;
        nextMeteorAt = now + interval;
        entities.push({
          id: nextEntityId++,
          kind: 'meteor',
          x: 8 + Math.random() * 84,
          y: -8,
          vx: (Math.random() - 0.5) * 14,
          vy: 44 + progress * 20 + Math.random() * 18,
        });
      }

      if (now >= nextStarAt) {
        nextStarAt = now + 1350 + Math.random() * 650;
        entities.push({
          id: nextEntityId++,
          kind: 'star',
          x: 12 + Math.random() * 76,
          y: -8,
          vx: 0,
          vy: 38 + Math.random() * 12,
        });
      }

      // Advance & collide
      const shipX = dodgeShipXRef.current;
      const kept: DodgeEntity[] = [];
      let scoreChanged = false;

      for (let i = 0; i < entities.length; i++) {
        const obj = entities[i]!;
        obj.x = Math.max(5, Math.min(95, obj.x + obj.vx * dt));
        obj.y += obj.vy * dt;
        if (obj.y > 108) continue;

        const hit =
          Math.abs(obj.x - shipX) < 7.8 && Math.abs(obj.y - DODGE_SHIP_Y) < 9.5;
        if (hit) {
          if (obj.kind === 'star') {
            scoreRef.current += 3;
            scoreChanged = true;
            starFlashUntil = now + 260;
            soundEngine.playEmoteChime();
            continue;
          } else if (now >= shieldUntil) {
            hearts -= 1;
            scoreRef.current = Math.max(0, scoreRef.current - 2);
            scoreChanged = true;
            shieldUntil = now + 850;
            if (hearts <= 0) {
              setDodgeView({
                shipX,
                hearts: 0,
                shieldActive: true,
                starFlash: false,
                entities: kept,
              });
              finishRound(scoreRef.current, 'meteor-dodge');
              return;
            }
            continue;
          }
        }
        kept.push(obj);
      }
      entities = kept;

      if (scoreChanged) {
        setScore(scoreRef.current);
      }

      setDodgeView({
        shipX,
        hearts,
        shieldActive: now < shieldUntil,
        starFlash: now < starFlashUntil,
        entities: [...entities],
      });

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      dodgeKeysRef.current = { left: false, right: false };
    };
  }, [phase, gameId, finishRound]);

  const updateDodgePointer = (clientX: number) => {
    if (phase !== 'playing' || gameId !== 'meteor-dodge') return;
    const rect = dodgeFieldRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    dodgeShipXRef.current = Math.max(8, Math.min(92, pct));
  };

  // === GAME 3: SYNTH TAP ===
  const triggerSynthLane = useCallback((lane: 0 | 1 | 2) => {
    if (phase !== 'playing' || gameId !== 'synth-tap') return;
    soundEngine.unlock();
    const now = performance.now();
    const notes = synthNotesRef.current;

    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i]!;
      if (n.lane !== lane) continue;
      if (n.y < 66 || n.y > 96) continue;
      const dist = Math.abs(n.y - SYNTH_HIT_Y);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }

    if (bestIdx >= 0) {
      notes.splice(bestIdx, 1);
      scoreRef.current += 1;
      synthComboRef.current += 1;
      synthLaneFlashRef.current[lane] = now + 180;
      setScore(scoreRef.current);
      soundEngine.playJamNote('synth', lane * 2 + 1);
    } else {
      synthComboRef.current = 0;
      synthLaneFlashRef.current[lane] = now + 100;
    }
  }, [phase, gameId]);

  useEffect(() => {
    if (phase !== 'playing' || gameId !== 'synth-tap') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key.toLowerCase();
      if (k === 'a') {
        e.preventDefault();
        triggerSynthLane(0);
      } else if (k === 's') {
        e.preventDefault();
        triggerSynthLane(1);
      } else if (k === 'd') {
        e.preventDefault();
        triggerSynthLane(2);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const durationSec = getGameDef('synth-tap').durationSec;
    const startAt = performance.now();
    let prevAt = startAt;
    let nextNoteId = 1;
    let nextSpawnAt = startAt;
    let lastLane = -1;
    let sameLaneRun = 0;
    let lastDisplayedTime: number = durationSec;
    // Reach hit line (y = 82) cleanly in 2.4 beats
    const noteSpeedPctPerSec = 86 / ((beatMs * 2.4) / 1000);
    let rafId = 0;

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - prevAt) / 1000));
      prevAt = now;
      const elapsedSec = (now - startAt) / 1000;

      if (elapsedSec >= durationSec) {
        finishRound(scoreRef.current, 'synth-tap');
        return;
      }

      const remaining = Math.ceil(durationSec - elapsedSec);
      if (remaining !== lastDisplayedTime) {
        lastDisplayedTime = remaining;
        setTimeLeft(remaining);
      }

      // Spawn beat-synced notes (stop spawning in last 0.8s so final notes are hittable)
      if (now >= nextSpawnAt && durationSec - elapsedSec > 0.8) {
        nextSpawnAt += beatMs;
        let lane = Math.floor(Math.random() * 3) as 0 | 1 | 2;
        if (lane === lastLane && sameLaneRun >= 2) {
          lane = ((lane + 1 + Math.floor(Math.random() * 2)) % 3) as 0 | 1 | 2;
        }
        sameLaneRun = lane === lastLane ? sameLaneRun + 1 : 1;
        lastLane = lane;
        synthNotesRef.current.push({ id: nextNoteId++, lane, y: -4 });
      }

      // Advance notes
      const kept: SynthNote[] = [];
      for (let i = 0; i < synthNotesRef.current.length; i++) {
        const n = synthNotesRef.current[i]!;
        n.y += noteSpeedPctPerSec * dt;
        if (n.y > 97) {
          synthComboRef.current = 0;
          continue;
        }
        kept.push(n);
      }
      synthNotesRef.current = kept;

      const flashes = synthLaneFlashRef.current;
      setSynthView({
        notes: [...kept],
        combo: synthComboRef.current,
        laneFlash: [
          now < flashes[0] ? 1 : 0,
          now < flashes[1] ? 1 : 0,
          now < flashes[2] ? 1 : 0,
        ],
      });

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [phase, gameId, beatMs, triggerSynthLane, finishRound]);

  const bpm = Math.round(60000 / beatMs);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-3xl border border-indigo-400/30 bg-slate-900/95 p-5 shadow-2xl shadow-indigo-950/60">
        {/* Header */}
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/25 text-indigo-300">
              <Gamepad2 className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-white">{activeGame.name}</h2>
              <p className="text-xs text-slate-400">
                {gameId === 'synth-tap'
                  ? `${activeGame.durationSec}s · ${bpm} BPM`
                  : `${activeGame.durationSec}s`}
              </p>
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

        {/* 3-Game Tab Bar */}
        <div className="mb-4 grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-slate-950/70 p-1">
          {ARCADE_GAMES.map((g) => {
            const active = g.id === gameId;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => selectGame(g.id)}
                className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'bg-indigo-500/30 text-white shadow-inner ring-1 ring-indigo-400/50'
                    : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                }`}
              >
                <span>{g.emoji}</span>
                <span className="truncate">{g.name}</span>
              </button>
            );
          })}
        </div>

        <div className="grid gap-4 sm:grid-cols-[1fr_175px]">
          {/* Playfield */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs font-bold">
              <div className="flex items-center gap-2.5">
                <span className="text-amber-300">Score: {score}</span>
                {gameId === 'meteor-dodge' && (
                  <span className="tracking-tight" aria-label="Lives">
                    {Array.from({ length: DODGE_MAX_HEARTS }, (_, i) => (
                      <span
                        key={i}
                        className={i < dodgeView.hearts ? 'opacity-100' : 'opacity-25'}
                      >
                        ❤️
                      </span>
                    ))}
                  </span>
                )}
                {gameId === 'synth-tap' && synthView.combo >= 2 && (
                  <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[11px] text-amber-300">
                    🔥 {synthView.combo}x
                  </span>
                )}
              </div>
              <span className="text-cyan-300">Time: {timeLeft}s</span>
            </div>

            <div
              ref={dodgeFieldRef}
              onPointerDown={(e) => updateDodgePointer(e.clientX)}
              onPointerMove={(e) => {
                if (e.buttons > 0 || e.pointerType === 'mouse') {
                  updateDodgePointer(e.clientX);
                }
              }}
              className="relative h-60 touch-none select-none overflow-hidden rounded-2xl border border-indigo-400/25 bg-gradient-to-br from-indigo-950 via-slate-950 to-purple-950"
            >
              {/* Subtle starfield backdrop */}
              {BG_STARS.map((s, i) => (
                <span
                  key={i}
                  style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s }}
                  className="pointer-events-none absolute rounded-full bg-white/30"
                />
              ))}

              {phase === 'playing' ? (
                <>
                  {/* GAME 1: STAR CATCH */}
                  {gameId === 'star-catch' && (
                    <button
                      type="button"
                      onClick={catchStar}
                      style={{ left: `${star.x}%`, top: `${star.y}%` }}
                      aria-label="Catch star"
                      className="absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full bg-amber-300/20 p-2.5 text-amber-300 shadow-[0_0_20px_rgba(250,204,21,0.5)] transition active:scale-90"
                    >
                      <Sparkles className="h-6 w-6 fill-amber-300" />
                    </button>
                  )}

                  {/* GAME 2: METEOR DODGE */}
                  {gameId === 'meteor-dodge' && (
                    <>
                      {dodgeView.entities.map((obj) => (
                        <span
                          key={obj.id}
                          style={{ left: `${obj.x}%`, top: `${obj.y}%` }}
                          className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 text-lg leading-none ${
                            obj.kind === 'star'
                              ? 'drop-shadow-[0_0_10px_rgba(250,204,21,0.9)]'
                              : 'drop-shadow-[0_0_10px_rgba(251,113,133,0.85)]'
                          }`}
                        >
                          {obj.kind === 'star' ? '⭐' : '☄️'}
                        </span>
                      ))}

                      {/* Glowing cyan pixel ship */}
                      <div
                        style={{ left: `${dodgeView.shipX}%`, top: `${DODGE_SHIP_Y}%` }}
                        className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 transition-transform ${
                          dodgeView.shieldActive ? 'animate-pulse' : ''
                        }`}
                      >
                        <div
                          className={`relative flex h-8 w-8 items-center justify-center rounded-full ${
                            dodgeView.shieldActive
                              ? 'bg-rose-400/25 ring-2 ring-rose-300/80'
                              : dodgeView.starFlash
                                ? 'bg-amber-300/30 ring-2 ring-amber-300'
                                : 'bg-cyan-400/15'
                          }`}
                        >
                          <svg
                            viewBox="0 0 24 24"
                            className="h-6 w-6 drop-shadow-[0_0_10px_rgba(34,211,238,0.95)]"
                            aria-hidden="true"
                          >
                            <polygon points="12,2 20,20 12,16 4,20" fill="#22d3ee" />
                            <polygon points="12,6 15,15 12,13 9,15" fill="#ecfeff" />
                          </svg>
                        </div>
                      </div>
                    </>
                  )}

                  {/* GAME 3: SYNTH TAP */}
                  {gameId === 'synth-tap' && (
                    <div className="relative grid h-full grid-cols-3">
                      {/* Hit line at y = 82% */}
                      <div
                        style={{ top: `${SYNTH_HIT_Y}%` }}
                        className="pointer-events-none absolute inset-x-0 h-0.5 -translate-y-1/2 bg-gradient-to-r from-cyan-400/60 via-violet-400/70 to-amber-300/60 shadow-[0_0_12px_rgba(192,132,252,0.75)]"
                      />

                      {SYNTH_LANES.map((laneCfg, idx) => {
                        const laneIdx = idx as 0 | 1 | 2;
                        const flashed = synthView.laneFlash[laneIdx] === 1;
                        return (
                          <div
                            key={laneCfg.key}
                            className="relative h-full border-r border-white/10 last:border-r-0"
                          >
                            {synthView.notes
                              .filter((n) => n.lane === laneIdx)
                              .map((n) => (
                                <span
                                  key={n.id}
                                  style={{ top: `${n.y}%` }}
                                  className={`pointer-events-none absolute left-1/2 h-3.5 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full ${laneCfg.noteClass}`}
                                />
                              ))}

                            <button
                              type="button"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                triggerSynthLane(laneIdx);
                              }}
                              style={{ top: `${SYNTH_HIT_Y}%` }}
                              aria-label={`Lane ${laneCfg.key}`}
                              className={`absolute left-1/2 flex h-9 w-12 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-xl border text-xs font-extrabold transition active:scale-95 ${
                                flashed ? laneCfg.padActive : laneCfg.padIdle
                              }`}
                            >
                              {laneCfg.key}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center">
                  <span className="text-3xl leading-none">{activeGame.emoji}</span>
                  {phase === 'done' && (
                    <p className="text-sm font-bold text-amber-300">Score: {score}</p>
                  )}
                  <button
                    type="button"
                    onClick={startGame}
                    className="cursor-pointer rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-lg transition hover:bg-emerald-400"
                  >
                    {phase === 'done' ? 'Play Again' : 'Play'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Per-Game Live Room Leaderboard */}
          <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <Trophy className="h-3.5 w-3.5" />
              High Scores
            </div>
            {activeScores.length === 0 ? (
              <p className="text-xs text-slate-400">No scores yet</p>
            ) : (
              <ol className="space-y-1.5 text-xs">
                {activeScores.map((entry, idx) => (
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
