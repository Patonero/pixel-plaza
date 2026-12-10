import { useEffect, useRef } from 'react';
import { AVATAR_PRESETS, type AvatarId } from '@shared/avatars';
import type { AuthUser } from '@shared/protocol';
import { Check, LogOut } from 'lucide-react';
import { AvatarPortrait } from './AvatarPortrait';

interface AvatarPickerPopoverProps {
  user: AuthUser;
  onSelectAvatar: (avatarId: AvatarId) => void;
  onLogout: () => void;
  onClose: () => void;
}

export function AvatarPickerPopover({
  user,
  onSelectAvatar,
  onLogout,
  onClose,
}: AvatarPickerPopoverProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onClose]);

  return (
    <div
      ref={containerRef}
      className="mt-2 w-72 rounded-2xl border border-white/15 bg-slate-900/95 p-3.5 shadow-2xl shadow-black/50 backdrop-blur-xl"
    >
      <div className="mb-2.5 flex items-center justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Switch Avatar
          </p>
          <p className="text-[11px] text-slate-400">1 click applies instantly</p>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            user.provider === 'discord'
              ? 'bg-[#5865F2]/25 text-indigo-200'
              : 'bg-white/10 text-slate-300'
          }`}
        >
          {user.provider === 'discord' ? 'Discord' : 'Guest'}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {AVATAR_PRESETS.map((preset) => {
          const isCurrent = preset.id === user.avatarId;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectAvatar(preset.id)}
              className={`relative flex cursor-pointer flex-col items-center rounded-xl border p-2 transition ${
                isCurrent
                  ? 'border-amber-300 bg-amber-300/15'
                  : 'border-white/10 bg-white/5 hover:border-white/25 hover:bg-white/10'
              }`}
            >
              {isCurrent && (
                <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-amber-300 text-slate-950">
                  <Check className="h-3 w-3 stroke-[3]" />
                </span>
              )}
              <AvatarPortrait avatarId={preset.id} size={46} />
              <span className="mt-1 text-xs font-semibold text-white">
                {preset.name}
              </span>
              <span className="text-[10px] text-slate-400">{preset.vibe}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 border-t border-white/10 pt-2.5">
        <button
          type="button"
          onClick={onLogout}
          className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white/5 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:bg-rose-500/20 hover:text-rose-200"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );
}
