import { useEffect, useState, type ReactNode } from 'react';
import { Settings, X } from 'lucide-react';
import { getEdgeArrowsEnabled, getFogStrength, setEdgeArrowsEnabled, setFogStrength } from '../world/fogSetting';

export interface SettingsModalProps {
  muted: boolean;
  languageFilter: boolean;
  onToggleMute: () => void;
  onToggleLanguageFilter: () => void;
  onClose: () => void;
}

function Toggle({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onClick}
      className="flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/5"
    >
      {label}
      <span
        className={`relative h-5 w-9 rounded-full transition ${on ? 'bg-emerald-500' : 'bg-slate-700'}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? 'left-[18px]' : 'left-0.5'}`}
        />
      </span>
    </button>
  );
}

/** Fog darkness in dungeons (#315); enemies stay hidden at any value */
function FogSlider() {
  const [value, setValue] = useState(getFogStrength);
  return (
    <label className="flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-200">
      Fog
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(value * 100)}
        onChange={(e) => {
          const v = Number(e.target.value) / 100;
          setFogStrength(v);
          setValue(v);
        }}
        className="w-28 cursor-pointer accent-emerald-500"
      />
    </label>
  );
}

/** Off-screen attacker edge arrows (#318, XAG 104) */
function EdgeArrowsToggle() {
  const [on, setOn] = useState(getEdgeArrowsEnabled);
  return (
    <Toggle
      label="Edge Arrows"
      on={on}
      onClick={() => {
        const next = !on;
        setEdgeArrowsEnabled(next);
        setOn(next);
      }}
    />
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1 px-2.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
        {title}
      </h3>
      {children}
    </section>
  );
}

export function SettingsModal({
  muted,
  languageFilter,
  onToggleMute,
  onToggleLanguageFilter,
  onClose,
}: SettingsModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="w-full max-w-xs rounded-3xl border border-white/15 bg-slate-900/95 p-5 shadow-2xl shadow-black/60 backdrop-blur-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-400/15 text-emerald-300">
              <Settings className="h-4 w-4" />
            </span>
            <h2 className="text-base font-extrabold text-white">Settings</h2>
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

        <div className="space-y-3">
          <Section title="Audio">
            <Toggle label="Sound" on={!muted} onClick={onToggleMute} />
          </Section>
          <Section title="Display">
            <FogSlider />
            <EdgeArrowsToggle />
          </Section>
          <Section title="Social">
            <Toggle label="Language Filter" on={languageFilter} onClick={onToggleLanguageFilter} />
          </Section>
        </div>
      </div>
    </div>
  );
}
