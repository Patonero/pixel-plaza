import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AVATAR_PRESETS,
  BACK_ITEM_OPTIONS,
  FACE_ACCESSORY_OPTIONS,
  HAIR_COLORS,
  HAIR_STYLE_OPTIONS,
  HEAD_ACCESSORY_OPTIONS,
  OUTFIT_COLORS,
  SKIN_TONES,
  TOP_STYLE_OPTIONS,
  randomAvatarCustom,
  resolveAvatarAppearance,
  sanitizeAvatarCustom,
  type AvatarCustomization,
  type AvatarId,
} from '@shared/avatars';
import { USERNAME_MAX, normalizeUsername, usernameError } from '@shared/names';
import { computeCombatStats, type CombatProgressionState } from '@shared/combat';
import type { AuthUser } from '@shared/protocol';
import { Check, Dices, House, LogOut, RotateCcw } from 'lucide-react';
import { useDismissible } from '../hooks/useUiHelpers';
import { AvatarPortrait } from './AvatarPortrait';

const WARDROBE_TABS = [
  { id: 'hair', label: 'Hair' },
  { id: 'face', label: 'Face' },
  { id: 'outfit', label: 'Outfit' },
  { id: 'hats', label: 'Hats' },
] as const;

type WardrobeTab = (typeof WARDROBE_TABS)[number]['id'];

interface SwatchOption {
  readonly id: string;
  readonly label: string;
  readonly hex: string;
}

function ColorSwatchRow<T extends SwatchOption>({
  label,
  ariaPrefix,
  options,
  isSelected,
  onSelect,
  original,
}: {
  label: string;
  ariaPrefix: string;
  options: readonly T[];
  isSelected: (option: T) => boolean;
  onSelect: (option: T) => void;
  /** Leading swatch that clears the pick */
  original?: { selected: boolean; onSelect: () => void };
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[11px] font-semibold text-slate-300">{label}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {original && (
          <button
            type="button"
            title="Original"
            aria-label={`${ariaPrefix} Original`}
            aria-pressed={original.selected}
            onClick={original.onSelect}
            className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border-2 bg-white/10 text-slate-200 transition ${
              original.selected
                ? 'scale-110 border-white ring-2 ring-amber-300/60'
                : 'border-white/25 hover:scale-105'
            }`}
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        )}
        {options.map((swatch) => (
          <button
            key={swatch.id}
            type="button"
            title={swatch.label}
            aria-label={`${ariaPrefix} ${swatch.label}`}
            aria-pressed={isSelected(swatch)}
            onClick={() => onSelect(swatch)}
            style={{ backgroundColor: swatch.hex }}
            className={`h-6 w-6 cursor-pointer rounded-full border-2 transition ${
              isSelected(swatch)
                ? 'scale-110 border-white ring-2 ring-amber-300/60'
                : 'border-white/25 hover:scale-105'
            }`}
          />
        ))}
      </div>
    </div>
  );
}

function OptionChipRow<T extends string>({
  label,
  options,
  value,
  onSelect,
}: {
  label: string;
  options: readonly { readonly id: T; readonly label: string }[];
  value: T;
  onSelect: (id: T) => void;
}) {
  return (
    <div>
      <span className="mb-1 block text-[11px] font-semibold text-slate-300">{label}</span>
      <div className="flex flex-wrap gap-1">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-label={`${label} ${opt.label}`}
            aria-pressed={value === opt.id}
            onClick={() => onSelect(opt.id)}
            className={`cursor-pointer rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition ${
              value === opt.id
                ? 'border-amber-300 bg-amber-300/20 text-amber-100'
                : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

interface AvatarPickerPopoverProps {
  user: AuthUser;
  combatProgress?: CombatProgressionState | null;
  onSelectAvatar: (avatarId: AvatarId) => void;
  onUpdateProfile: (patch: {
    statusText?: string;
    avatarCustom?: AvatarCustomization | null;
  }) => void;
  onRename: (username: string) => Promise<string | null>;
  onLogout: () => void;
  onOpenMyLoft?: () => void;
  onClose: () => void;
}

export function AvatarPickerPopover({
  user,
  combatProgress,
  onSelectAvatar,
  onUpdateProfile,
  onRename,
  onLogout,
  onOpenMyLoft,
  onClose,
}: AvatarPickerPopoverProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [tab, setTab] = useState<'presets' | 'wardrobe'>('presets');
  const [wardrobeTab, setWardrobeTab] = useState<WardrobeTab>('hair');
  const [statusDraft, setStatusDraft] = useState(user.statusText ?? '');
  const [savedPing, setSavedPing] = useState(false);

  const [nameDraft, setNameDraft] = useState(user.username);
  const [nameStatus, setNameStatus] = useState<string | null>(null);

  useEffect(() => setStatusDraft(user.statusText ?? ''), [user.statusText]);
  useEffect(() => setNameDraft(user.username), [user.username]);

  const renamingRef = useRef(false);
  const commitName = async () => {
    const next = normalizeUsername(nameDraft);
    if (next === user.username || renamingRef.current) {
      if (next === user.username) setNameStatus(null);
      return;
    }
    renamingRef.current = true;
    const error = usernameError(next) ?? (await onRename(next));
    renamingRef.current = false;
    setNameStatus(error ?? 'Saved!');
    if (!error) window.setTimeout(() => setNameStatus(null), 1200);
  };

  const handleNameSubmit = (e: FormEvent) => {
    e.preventDefault();
    void commitName();
  };
  useDismissible(containerRef, true, onClose);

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

  // Sanitizing drops cleared slots and turns an empty look into null, the same as the server
  const updateCustom = (partial: AvatarCustomization) =>
    onUpdateProfile({ avatarCustom: sanitizeAvatarCustom({ ...user.avatarCustom, ...partial }) });

  const resolved = resolveAvatarAppearance(user.avatarId, user.avatarCustom);
  const combatStats = combatProgress ? computeCombatStats(combatProgress.loadout) : null;
  const activeTitle = combatProgress?.activeTitle ?? null;

  return (
    <div
      ref={containerRef}
      className="flex max-h-[calc(100vh-9.5rem)] w-80 flex-col overflow-y-auto rounded-2xl border border-slate-700/70 bg-[#131722]/95 p-3 shadow-2xl shadow-black/50 backdrop-blur-xl"
    >
      {combatStats && (
        <div
          id="profile-combat-stats"
          className="mb-2.5 rounded-xl border border-slate-700/60 bg-[#1b2130]/75 p-2.5"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Gear Stats
            </span>
            {activeTitle && (
              <span className="truncate rounded-md border border-purple-400/40 bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-purple-200">
                ✦ {activeTitle}
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-center">
            <div className="rounded-lg border border-slate-700/50 bg-[#131722]/90 py-1">
              <div className="text-[9px] font-bold uppercase text-slate-400">PWR</div>
              <div className="text-xs font-extrabold tabular-nums text-amber-300">
                {combatStats.power}
              </div>
            </div>
            <div className="rounded-lg border border-slate-700/50 bg-[#131722]/90 py-1">
              <div className="text-[9px] font-bold uppercase text-slate-400">HST</div>
              <div className="text-xs font-extrabold tabular-nums text-sky-300">
                {combatStats.haste}
              </div>
            </div>
            <div className="rounded-lg border border-slate-700/50 bg-[#131722]/90 py-1">
              <div className="text-[9px] font-bold uppercase text-slate-400">SPR</div>
              <div className="text-xs font-extrabold tabular-nums text-emerald-300">
                {combatStats.spirit}
              </div>
            </div>
          </div>
        </div>
      )}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-white/8 p-0.5 text-xs font-semibold">
          {(['presets', 'wardrobe'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`cursor-pointer rounded-lg px-2.5 py-1 capitalize transition ${
                tab === t
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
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
                <span className="mt-1 text-xs font-semibold text-white">{preset.name}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-950/70">
              <AvatarPortrait
                avatarId={user.avatarId}
                avatarCustom={user.avatarCustom}
                size={44}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateProfile({
                    avatarCustom: randomAvatarCustom(Math.random, user.avatarCustom?.skinTone),
                  })
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-500/20 px-2 py-1 text-[11px] font-semibold text-emerald-100 transition hover:bg-emerald-500/30"
              >
                <Dices className="h-3 w-3" />
                Surprise Me
              </button>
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
          </div>

          <div className="grid grid-cols-4 rounded-xl bg-white/8 p-0.5 text-[11px] font-semibold">
            {WARDROBE_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={wardrobeTab === t.id}
                onClick={() => setWardrobeTab(t.id)}
                className={`cursor-pointer rounded-lg py-1 transition ${
                  wardrobeTab === t.id
                    ? 'bg-amber-400/90 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {wardrobeTab === 'hair' && (
            <div className="space-y-2.5">
              <ColorSwatchRow
                label="Hair"
                ariaPrefix="Hair color"
                options={HAIR_COLORS}
                isSelected={(s) => resolved.hairColor === s.hex}
                onSelect={(s) => updateCustom({ hairColor: s.id })}
              />
              <OptionChipRow
                label="Hairstyle"
                options={HAIR_STYLE_OPTIONS}
                value={resolved.hairStyle}
                onSelect={(id) => updateCustom({ hairStyle: id })}
              />
            </div>
          )}

          {wardrobeTab === 'face' && (
            <div className="space-y-2.5">
              <ColorSwatchRow
                label="Skin"
                ariaPrefix="Skin tone"
                options={SKIN_TONES}
                isSelected={(s) => resolved.skinColor === s.hex}
                onSelect={(s) => updateCustom({ skinTone: s.id })}
              />
              <OptionChipRow
                label="Face"
                options={FACE_ACCESSORY_OPTIONS}
                value={resolved.faceAccessory}
                onSelect={(id) => updateCustom({ faceAccessory: id })}
              />
            </div>
          )}

          {wardrobeTab === 'outfit' && (
            <div className="space-y-2">
              <ColorSwatchRow
                label="Outfit"
                ariaPrefix="Outfit color"
                options={OUTFIT_COLORS}
                isSelected={(s) => user.avatarCustom?.outfitColor === s.id}
                onSelect={(s) => updateCustom({ outfitColor: s.id })}
                original={{
                  selected: !user.avatarCustom?.outfitColor,
                  onSelect: () => updateCustom({ outfitColor: undefined }),
                }}
              />
              <OptionChipRow
                label="Top"
                options={TOP_STYLE_OPTIONS}
                value={resolved.topStyle}
                onSelect={(id) => updateCustom({ topStyle: id })}
              />
              <OptionChipRow
                label="Back"
                options={BACK_ITEM_OPTIONS}
                value={resolved.backItem}
                onSelect={(id) => updateCustom({ backItem: id })}
              />
            </div>
          )}

          {wardrobeTab === 'hats' && (
            <OptionChipRow
              label="Head"
              options={HEAD_ACCESSORY_OPTIONS}
              value={resolved.headAccessory}
              onSelect={(id) => updateCustom({ headAccessory: id })}
            />
          )}
        </div>
      )}

      <form onSubmit={handleNameSubmit} className="mt-2.5 border-t border-white/10 pt-2">
        <div className="mb-1 flex items-center justify-between">
          <label htmlFor="pp-name-input" className="text-[11px] font-semibold text-slate-300">
            Name
          </label>
          <span
            className={`text-[10px] ${
              nameStatus && nameStatus !== 'Saved!' ? 'text-rose-300' : 'text-emerald-300'
            }`}
          >
            {nameStatus ?? `${nameDraft.length}/${USERNAME_MAX}`}
          </span>
        </div>
        <input
          id="pp-name-input"
          type="text"
          value={nameDraft}
          onChange={(e) => {
            setNameDraft(e.target.value);
            setNameStatus(null);
          }}
          onBlur={() => void commitName()}
          maxLength={USERNAME_MAX}
          aria-invalid={Boolean(nameStatus && nameStatus !== 'Saved!')}
          className="w-full rounded-xl border border-white/12 bg-slate-950/75 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
        />
      </form>

      <form onSubmit={handleStatusSubmit} className="mt-2.5 border-t border-white/10 pt-2">
        <div className="mb-1 flex items-center justify-between">
          <label htmlFor="pp-status-input" className="text-[11px] font-semibold text-slate-300">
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
          placeholder="Set a status…"
          className="w-full rounded-xl border border-white/12 bg-slate-950/75 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
        />
      </form>

      <div className="mt-2.5 flex items-center gap-1.5 border-t border-white/10 pt-2">
        {onOpenMyLoft && (
          <button
            type="button"
            onClick={() => {
              onOpenMyLoft();
              onClose();
            }}
            className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-100 transition hover:bg-amber-400/25"
          >
            <House className="h-3.5 w-3.5" />
            My Loft
          </button>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-rose-500/20 hover:text-rose-200"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );
}
