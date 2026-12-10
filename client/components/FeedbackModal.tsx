import { useEffect, useState, type FormEvent } from 'react';
import type { RoomId } from '@shared/world';
import { MessageSquarePlus, Send, X } from 'lucide-react';

export interface FeedbackModalProps {
  roomId: RoomId;
  onSubmitted: () => void;
  onClose: () => void;
}

type FeedbackCategory = 'bug' | 'idea' | 'other';

const CATEGORIES: ReadonlyArray<{ id: FeedbackCategory; label: string }> = [
  { id: 'bug', label: 'Bug' },
  { id: 'idea', label: 'Idea' },
  { id: 'other', label: 'Other' },
];

export function FeedbackModal({ roomId, onSubmitted, onClose }: FeedbackModalProps) {
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          message: trimmed,
          roomId,
          viewport: `${window.innerWidth}x${window.innerHeight}`,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? 'Send failed');
        return;
      }
      onSubmitted();
      onClose();
    } catch {
      setError('Send failed');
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
        role="dialog"
        aria-modal="true"
        aria-label="Send Feedback"
        className="w-full max-w-sm rounded-3xl border border-white/15 bg-slate-900/95 p-5 shadow-2xl shadow-black/60 backdrop-blur-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-400/15 text-emerald-300">
              <MessageSquarePlus className="h-4 w-4" />
            </span>
            <h2 className="text-base font-extrabold text-white">Feedback</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex items-center gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`flex-1 cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  category === cat.id
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <textarea
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              if (error) setError(null);
            }}
            maxLength={500}
            rows={4}
            autoFocus
            placeholder="What happened?"
            className="w-full resize-none rounded-2xl border border-white/15 bg-slate-950/75 px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400/70 focus:outline-none"
          />

          {error && (
            <div
              role="alert"
              className="rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-center text-[11px] font-semibold text-rose-200"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-between pt-0.5">
            <span className="text-[11px] font-semibold tabular-nums text-slate-400">
              {message.length}/500
            </span>
            <button
              type="submit"
              disabled={submitting || !message.trim()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
