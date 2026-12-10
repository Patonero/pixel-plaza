import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ACCESSORY_OPTIONS,
  AVATAR_PRESETS,
  HAIR_COLORS,
  NAME_COLORS,
  OUTFIT_COLORS,
  resolveAvatarAppearance,
  type AvatarCustomization,
  type AvatarId,
  type NameColorId,
} from '@shared/avatars';
import type { AuthUser } from '@shared/protocol';
import { Check, LogOut, RotateCcw } from 'lucide-react';
import { AvatarPortrait } from './AvatarPortrait';

interface AvatarPickerPopoverProps {
  user: AuthUser;
  onSelectAvatar: (avatarId: AvatarId) => void;
  onUpdateProfile: (patch: {
    statusText?: string;
    nameColor?: NameColorId;
    avatarCustom?: AvatarCustomization | null;
  }) => void;
  onLogout: () => void;
  onClose: () => void;
}

export function AvatarPickerPopover({
  user,
  onSelectAvatar,
  onUpdateProfile,
  onLogout,
  onClose,
}: AvatarPickerPopoverProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [tab, setTab] = useState<'presets' | 'wardrobe'>('presets');
  const [statusDraft, setStatusDraft] = useState(user.statusText ?? '');
  const [savedPing, setSavedPing] = useState(false);

  useEffect(() => {
    setStatusDraft(user.statusText ?? '');
  }, [user.statusText]);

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

  const commitStatus = () => {
    const trimmed = statusDraft.trim().slice(0, 40);
    if (trimmed === (user.statusText ?? '')) return;
    onUpdateProfile({ statusText: trimmed });
    setSavedPing(true);
    window.setTimeout(() => setSavedPing(false), 1200);
  };

  const handleStatusSubmit = (e: FormEvent) => {
    e.preventDefault();
    commitStatus();
  };

  const updateCustom = (partial: AvatarCustomization) => {
    const merged: AvatarCustomization = {
      ...(user.avatarCustom ?? {}),
      ...partial,
    };
    onUpdateProfile({ avatarCustom: merged });
  };

  const activeColor = user.nameColor ?? 'default';
  const resolvedAppearance = resolveAvatarAppearance(user.avatarId, user.avatarCustom);

  return (
    <div
      ref={containerRef}
      className="mt-2 w-80 rounded-2xl border border-white/15 bg-slate-900/95 p-3.5 shadow-2xl shadow-black/50 backdrop-blur-xl"
    >
      {/* Header + 2-tab switch (Krug: Presets default so new users never hit choice paralysis) */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-white/8 p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('presets')}
            className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
              tab === 'presets'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Presets
          </button>
          <button
            type="button"
            onClick={() => setTab('wardrobe')}
            className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
              tab === 'wardrobe'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Wardrobe
          </button>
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

      {tab === 'presets' ? (
        <div className="grid grid-cols-3 gap-2">
          {AVATAR_PRESETS.map((preset) => {
            const isCurrent = preset.id === user.avatarId && !user.avatarCustom;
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
                <AvatarPortrait avatarId={preset.id} size={44} />
                <span className="mt-1 text-xs font-semibold text-white">
                  {preset.name}
                </span>
                <span className="text-[10px] text-slate-400">{preset.vibe}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Live miniature preview + reset */}
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-950/70">
                <AvatarPortrait
                  avatarId={user.avatarId}
                  avatarCustom={user.avatarCustom}
                  size={48}
                />
              </div>
              <div>
                <p className="text-xs font-bold text-white">Mix &amp; Match</p>
                <p className="text-[11px] text-slate-400">Applies live instantly</p>
              </div>
            </div>
            {user.avatarCustom && (
              <button
                type="button"
                onClick={() => onUpdateProfile({ avatarCustom: null })}
                title="Reset to preset"
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-slate-200 transition hover:bg-white/20"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>

          {/* Outfit color */}
          <div>
            <span className="mb-1.5 block text-[11px] font-semibold text-slate-300">
              Outfit
            </span>
            <div className="flex flex-wrap gap-1.5">
              {OUTFIT_COLORS.map((swatch) => {
                const selected = resolvedAppearance.bodyColor === swatch.hex;
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    title={swatch.label}
                    aria-label={`Outfit color ${swatch.label}`}
                    onClick={() => updateCustom({ outfitColor: swatch.id })}
                    style={{ backgroundColor: swatch.hex }}
                    className={`h-6 w-6 cursor-pointer rounded-full border-2 transition ${
                      selected
                        ? 'scale-110 border-white ring-2 ring-amber-300/60'
                        : 'border-slate-800 hover:scale-105'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Hair color */}
          <div>
            <span className="mb-1.5 block text-[11px] font-semibold text-slate-300">
              Hair
            </span>
            <div className="flex flex-wrap gap-1.5">
              {HAIR_COLORS.map((swatch) => {
                const selected = resolvedAppearance.hairColor === swatch.hex;
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    title={swatch.label}
                    aria-label={`Hair color ${swatch.label}`}
                    onClick={() => updateCustom({ hairColor: swatch.id })}
                    style={{ backgroundColor: swatch.hex }}
                    className={`h-6 w-6 cursor-pointer rounded-full border-2 transition ${
                      selected
                        ? 'scale-110 border-white ring-2 ring-amber-300/60'
                        : 'border-slate-800 hover:scale-105'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Accessory */}
          <div>
            <span className="mb-1.5 block text-[11px] font-semibold text-slate-300">
              Accessory
            </span>
            <div className="flex flex-wrap gap-1.5">
              {ACCESSORY_OPTIONS.map((opt) => {
                const selected = resolvedAppearance.accessory === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateCustom({ accessory: opt.id })}
                    className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                      selected
                        ? 'border-amber-300 bg-amber-300/20 text-amber-100'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Nameplate Color */}
      <div className="mt-3 border-t border-white/10 pt-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-300">Name color</span>
          <span className="text-[10px] text-slate-400">
            {NAME_COLORS.find((c) => c.id === activeColor)?.label}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {NAME_COLORS.map((swatch) => {
            const selected = swatch.id === activeColor;
            return (
              <button
                key={swatch.id}
                type="button"
                title={swatch.label}
                aria-label={`Name color ${swatch.label}`}
                onClick={() => onUpdateProfile({ nameColor: swatch.id })}
                style={{ backgroundColor: swatch.hex }}
                className={`h-6 w-6 cursor-pointer rounded-full border-2 transition ${
                  selected
                    ? 'scale-110 border-white ring-2 ring-amber-300/50'
                    : 'border-slate-800 hover:scale-105'
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Short Status Line */}
      <form onSubmit={handleStatusSubmit} className="mt-3 border-t border-white/10 pt-2.5">
        <div className="mb-1 flex items-center justify-between">
          <label
            htmlFor="pp-status-input"
            className="text-[11px] font-semibold text-slate-300"
          >
            Status
          </label>
          <span className="text-[10px] text-emerald-300">
            {savedPing ? 'Saved!' : `${statusDraft.length}/40`}
          </span>
        </div>
        <input
          id="pp-status-input"
          type="text"
          value={statusDraft}
          onChange={(e) => setStatusDraft(e.target.value)}
          onBlur={commitStatus}
          maxLength={40}
          placeholder="Chilling by the campfire…"
          className="w-full rounded-xl border border-white/12 bg-slate-950/75 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
        />
      </form>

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
