import { useEffect, useState, type FormEvent } from 'react';
import type { GuestbookEntry } from '@shared/protocol';
import type { RoomId } from '@shared/world';
import { BookHeart, Send, X } from 'lucide-react';
import { AvatarPortrait } from './AvatarPortrait';

interface GuestbookModalProps {
  roomId: RoomId;
  roomName: string;
  onClose: () => void;
}

const STICKERS = ['☕', '⭐', '🌸'] as const;

export function GuestbookModal({ roomId, roomName, onClose }: GuestbookModalProps) {
  const [entries, setEntries] = useState<GuestbookEntry[]>([]);
  const [note, setNote] = useState('');
  const [sticker, setSticker] = useState<'☕' | '⭐' | '🌸'>('☕');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [onClose]);

  useEffect(() => {
    fetch(`/api/social/guestbook/${encodeURIComponent(roomId)}`)
      .then((res) => res.json() as Promise<{ entries?: GuestbookEntry[] }>)
      .then((data) => setEntries(data.entries ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [roomId]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = note.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/social/guestbook/${encodeURIComponent(roomId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: trimmed, sticker }),
      });
      if (res.ok) {
        const data = (await res.json()) as { entries: GuestbookEntry[] };
        setEntries(data.entries);
        setNote('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-amber-300/25 bg-slate-900/95 p-5 shadow-2xl shadow-black/60"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300">
              <BookHeart className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-extrabold text-white">{roomName} Guestbook</h2>
              <p className="text-xs text-slate-400">Leave a short note for passing travelers</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guestbook"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mb-4 space-y-2">
          <div className="flex items-center gap-1.5">
            {STICKERS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSticker(s)}
                className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border text-sm transition ${
                  sticker === s
                    ? 'border-amber-300 bg-amber-300/20'
                    : 'border-white/10 bg-white/5 hover:bg-white/10'
                }`}
              >
                {s}
              </button>
            ))}
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={80}
              placeholder="Write a 1-line note…"
              className="flex-1 rounded-xl border border-white/15 bg-slate-950/75 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-300 focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting || !note.trim()}
              aria-label="Sign guestbook"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-emerald-500 text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </div>
        </form>

        <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
          {loading ? (
            <p className="py-4 text-center text-xs text-slate-400">Opening pages…</p>
          ) : entries.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              No notes yet — be the first to sign!
            </p>
          ) : (
            entries.map((entry) => (
              <div
                key={entry.id}
                className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-950/70">
                  <AvatarPortrait avatarId={entry.avatarId} size={30} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-white">{entry.username}</span>
                    <span className="text-sm">{entry.sticker}</span>
                  </div>
                  <p className="break-words text-xs text-slate-300">{entry.note}</p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
