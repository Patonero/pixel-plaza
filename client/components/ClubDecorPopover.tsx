import { useEffect } from 'react';
import {
  getClubDecorItemsForSlot,
  getClubDecorSlotDef,
  type ClubDecorItemId,
} from '@shared/clubs';
import { X } from 'lucide-react';

interface ClubDecorPopoverProps {
  slotId: string;
  currentItemId: ClubDecorItemId;
  onSelectDecor: (slotId: string, itemId: ClubDecorItemId) => void;
  onClose: () => void;
}

export function ClubDecorPopover({
  slotId,
  currentItemId,
  onSelectDecor,
  onClose,
}: ClubDecorPopoverProps) {
  const slot = getClubDecorSlotDef(slotId);
  const options = getClubDecorItemsForSlot(slotId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!slot) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={slot.label}
        className="w-full max-w-xs overflow-hidden rounded-3xl border border-amber-300/25 bg-slate-900/95 shadow-2xl shadow-black/60 backdrop-blur-xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h2 className="text-sm font-extrabold tracking-tight text-white">
            {slot.label}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div
          className={`grid gap-2 p-3.5 ${
            options.length >= 5 ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          {options.map((item) => {
            const active = item.id === currentItemId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectDecor(slotId, item.id);
                  onClose();
                }}
                className={`flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border px-2 py-2.5 text-center transition ${
                  active
                    ? 'border-amber-300/65 bg-amber-400/20 text-amber-100 ring-1 ring-amber-300/40'
                    : 'border-white/10 bg-white/[0.04] text-slate-200 hover:border-white/25 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="text-xl leading-none">{item.emoji}</span>
                <span className="text-[11px] font-bold leading-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
