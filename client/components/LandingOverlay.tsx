import { useState, type FormEvent } from 'react';
import { AVATAR_PRESETS, type AvatarId } from '@shared/avatars';
import { normalizeUsername, usernameError } from '@shared/names';
import { ArrowRight } from 'lucide-react';
import { AvatarPortrait } from './AvatarPortrait';

interface LandingOverlayProps {
  discordConfigured: boolean;
  authNotice: string | null;
  onGuestLogin: (username: string, avatarId: AvatarId) => Promise<string | null>;
}

function DiscordIcon() {
  return (
    <svg className="h-5 w-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
    </svg>
  );
}

export function LandingOverlay({
  discordConfigured,
  authNotice,
  onGuestLogin,
}: LandingOverlayProps) {
  const [guestName, setGuestName] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState<AvatarId>('sprout');
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const typedName = normalizeUsername(guestName);
  // Empty is fine: the server picks a random name.
  const nameError = typedName ? usernameError(typedName) : null;
  const displayError = nameError ?? serverError;

  const handleDiscordClick = () => {
    if (discordConfigured) {
      window.location.href = '/api/auth/discord';
    }
  };

  const handleGuestSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || nameError) return;
    setServerError(null);
    setSubmitting(true);
    try {
      const err = await onGuestLogin(typedName, selectedAvatar);
      if (err) setServerError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[3px]">
      <div className="w-full max-w-md rounded-3xl border border-white/15 bg-slate-900/90 p-6 shadow-2xl shadow-black/50 backdrop-blur-xl">
        {/* Header */}
        <div className="mb-5 text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-white">
            PixelPlaza
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            2D social hangout
          </p>
        </div>

        {authNotice && (
          <div className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3.5 py-2 text-xs text-amber-200">
            {authNotice}
          </div>
        )}

        {/* Primary CTA: Discord Login */}
        <button
          type="button"
          disabled={!discordConfigured}
          onClick={handleDiscordClick}
          className="flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-[#5865F2] px-4 py-3 text-sm font-bold text-white shadow-lg shadow-[#5865F2]/25 transition hover:bg-[#4752C4] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <DiscordIcon />
          <span>Continue with Discord</span>
        </button>

        {/* Divider */}
        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-white/10" />
          <span className="text-xs font-medium text-slate-400">or</span>
          <div className="h-px flex-1 bg-white/10" />
        </div>

        {/* Instant Guest Mode with 1-click seeded avatar picker */}
        <form onSubmit={handleGuestSubmit} className="space-y-3.5">
          <div className="grid grid-cols-6 gap-1.5">
            {AVATAR_PRESETS.map((preset) => {
              const active = preset.id === selectedAvatar;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSelectedAvatar(preset.id)}
                  title={preset.name}
                  aria-label={preset.name}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border p-1 transition ${
                    active
                      ? 'border-amber-300 bg-amber-300/15 ring-2 ring-amber-300/30'
                      : 'border-white/10 bg-white/5 hover:border-white/25 hover:bg-white/10'
                  }`}
                >
                  <AvatarPortrait avatarId={preset.id} size={42} />
                </button>
              );
            })}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={guestName}
              onChange={(e) => {
                setGuestName(e.target.value);
                if (serverError) setServerError(null);
              }}
              maxLength={20}
              placeholder="Nickname"
              aria-invalid={Boolean(displayError)}
              title={displayError ?? undefined}
              className="w-full rounded-xl border border-white/15 aria-[invalid=true]:border-rose-400 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting || Boolean(nameError)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              <span>{submitting ? 'Joining…' : 'Enter'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
          {displayError && <p className="mt-1.5 text-xs text-rose-300">{displayError}</p>}
        </form>
        <a
          href="/privacy"
          target="_blank"
          rel="noreferrer"
          className="mt-4 block text-center text-[11px] text-slate-400 hover:text-slate-200"
        >
          Privacy
        </a>
      </div>
    </div>
  );
}
