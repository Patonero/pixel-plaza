import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  JAM_INSTRUMENTS,
  JAM_STEP_MS,
  PENTATONIC_NOTES,
  type JamInstrumentId,
  type JamNoteEvent,
} from '@shared/activities';
import type { InteractiveProp } from '@shared/world';
import { X } from 'lucide-react';

export interface JamOverlayProps {
  prop: InteractiveProp;
  recentNotes: readonly JamNoteEvent[];
  onPlayNote: (propId: string, instrument: JamInstrumentId, noteIndex: number) => void;
  onClose: () => void;
}

const KEY_TO_NOTE_INDEX: Record<string, number> = Object.fromEntries(
  PENTATONIC_NOTES.map((n) => [n.key.toLowerCase(), n.index])
);

const PAD_FLASH_MS = 260;
const ACTIVE_JAMMER_WINDOW_MS = 4_000;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.isContentEditable
  );
}

function getDefaultInstrument(propId: string): JamInstrumentId {
  return propId === 'rooftop-jam-deck' ? 'synth' : 'kalimba';
}

export function JamOverlay({
  prop,
  recentNotes,
  onPlayNote,
  onClose,
}: JamOverlayProps) {
  const [instrument, setInstrument] = useState<JamInstrumentId>(() =>
    getDefaultInstrument(prop.id)
  );
  const [flashingPads, setFlashingPads] = useState<Record<number, number>>({});
  const [nowTick, setNowTick] = useState(() => Date.now());

  const flashTimersRef = useRef<Map<number, number>>(new Map());
  const seenNoteIdsRef = useRef<Set<string>>(new Set());

  const propIdRef = useRef(prop.id);
  propIdRef.current = prop.id;
  const instrumentRef = useRef(instrument);
  instrumentRef.current = instrument;
  const onPlayNoteRef = useRef(onPlayNote);
  onPlayNoteRef.current = onPlayNote;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Reset default instrument when switching jam props
  useEffect(() => {
    setInstrument(getDefaultInstrument(prop.id));
  }, [prop.id]);

  // Cleanup pad flash timers on unmount
  useEffect(() => {
    const timers = flashTimersRef.current;
    return () => {
      for (const id of timers.values()) {
        window.clearTimeout(id);
      }
      timers.clear();
    };
  }, []);

  const flashPad = useCallback((noteIndex: number) => {
    setFlashingPads((prev) => ({ ...prev, [noteIndex]: (prev[noteIndex] ?? 0) + 1 }));
    const prevTimer = flashTimersRef.current.get(noteIndex);
    if (prevTimer !== undefined) {
      window.clearTimeout(prevTimer);
    }
    const timerId = window.setTimeout(() => {
      flashTimersRef.current.delete(noteIndex);
      setFlashingPads((prev) => {
        if (!(noteIndex in prev)) return prev;
        const next = { ...prev };
        delete next[noteIndex];
        return next;
      });
    }, PAD_FLASH_MS);
    flashTimersRef.current.set(noteIndex, timerId);
  }, []);

  const triggerNote = useCallback(
    (noteIndex: number) => {
      flashPad(noteIndex);
      onPlayNoteRef.current(propIdRef.current, instrumentRef.current, noteIndex);
    },
    [flashPad]
  );

  // Flash pads when peers (or echoes) arrive in recentNotes
  useEffect(() => {
    const now = Date.now();
    const seen = seenNoteIdsRef.current;
    for (const evt of recentNotes) {
      if (seen.has(evt.id)) continue;
      seen.add(evt.id);
      if (evt.propId === prop.id && now - evt.timestamp <= 600) {
        flashPad(evt.noteIndex);
      }
    }
    if (seen.size > 200) {
      const keep = new Set(recentNotes.map((n) => n.id));
      seenNoteIdsRef.current = keep;
    }
  }, [recentNotes, prop.id, flashPad]);

  // Global keyboard listener: A-K plays notes, Escape closes
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (isEditableTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;

      const idx = KEY_TO_NOTE_INDEX[e.key.toLowerCase()];
      if (idx !== undefined) {
        e.preventDefault();
        triggerNote(idx);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [triggerNote]);

  // Active jammer chips (unique usernames from recentNotes within last 4s)
  const { activeJammers, nextExpiryMs } = useMemo(() => {
    const cutoff = nowTick - ACTIVE_JAMMER_WINDOW_MS;
    const latestByUser = new Map<string, number>();
    for (const evt of recentNotes) {
      if (evt.propId !== prop.id || evt.timestamp < cutoff) continue;
      const prev = latestByUser.get(evt.username);
      if (prev === undefined || evt.timestamp > prev) {
        latestByUser.set(evt.username, evt.timestamp);
      }
    }

    const usernames = Array.from(latestByUser.keys());
    let earliestExpiry = Infinity;
    for (const ts of latestByUser.values()) {
      const remaining = ts + ACTIVE_JAMMER_WINDOW_MS - nowTick;
      if (remaining < earliestExpiry) earliestExpiry = remaining;
    }

    return {
      activeJammers: usernames,
      nextExpiryMs: Number.isFinite(earliestExpiry) ? Math.max(50, earliestExpiry + 40) : null,
    };
  }, [recentNotes, prop.id, nowTick]);

  // Refresh when new notes arrive so newly active jammers appear immediately
  useEffect(() => {
    setNowTick(Date.now());
  }, [recentNotes]);

  // Expire active jammer chips cleanly after 4s
  useEffect(() => {
    if (nextExpiryMs === null) return;
    const timer = window.setTimeout(() => setNowTick(Date.now()), nextExpiryMs);
    return () => window.clearTimeout(timer);
  }, [nextExpiryMs]);

  return (
    <div
      role="dialog"
      aria-label={prop.label}
      className="pointer-events-auto fixed left-1/2 top-16 z-30 w-[410px] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-3xl border border-violet-300/30 bg-slate-900/94 p-3.5 shadow-2xl shadow-black/60 backdrop-blur-xl"
    >
      {/* Header */}
      <div className="mb-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-violet-400 shadow-[0_0_10px_rgba(167,139,250,0.9)]"
              style={{ animationDuration: `${JAM_STEP_MS * 2}ms` }}
            />
            <span className="truncate text-sm font-extrabold text-white">
              🎵 {prop.label}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close jam circle"
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Instrument Selector Pills */}
        <div className="flex items-center gap-1.5">
          {JAM_INSTRUMENTS.map((inst) => {
            const active = instrument === inst.id;
            return (
              <button
                key={inst.id}
                type="button"
                aria-pressed={active}
                onClick={() => setInstrument(inst.id)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                  active
                    ? 'border-violet-300/60 bg-violet-400/25 text-white shadow-[0_0_12px_rgba(167,139,250,0.3)]'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/25 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span>{inst.emoji}</span>
                <span>{inst.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 8 Pentatonic Note Pads */}
      <div className="grid grid-cols-8 gap-1.5">
        {PENTATONIC_NOTES.map((note) => {
          const isFlashing = note.index in flashingPads;
          return (
            <button
              key={note.index}
              type="button"
              aria-label={`Play ${note.label}`}
              onClick={() => triggerNote(note.index)}
              style={{
                borderColor: isFlashing ? note.color : `${note.color}66`,
                backgroundColor: isFlashing ? `${note.color}55` : `${note.color}22`,
                boxShadow: isFlashing ? `0 0 18px ${note.color}99` : undefined,
              }}
              className={`flex h-16 cursor-pointer select-none flex-col items-center justify-between rounded-2xl border py-2 transition duration-100 hover:brightness-115 active:scale-95 ${
                isFlashing ? 'scale-[1.04] brightness-125' : ''
              }`}
            >
              <span className="text-xs font-black text-white drop-shadow-sm">
                {note.label}
              </span>
              <kbd className="rounded bg-slate-950/55 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-200/90">
                {note.key}
              </kbd>
            </button>
          );
        })}
      </div>

      {/* Active Jammer Chips */}
      {activeJammers.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {activeJammers.map((name) => (
            <span
              key={name}
              className="inline-flex items-center gap-1 rounded-full border border-violet-300/35 bg-violet-400/15 px-2 py-0.5 text-[10px] font-bold text-violet-100"
            >
              ♪ {name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
