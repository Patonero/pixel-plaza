import type { ReactNode } from 'react';
import type { WeaponAbilityDef } from '@shared/combat';
import { describeAbility } from '@shared/combatTuning';

const ALIGN = { start: 'left-0', center: 'left-1/2 -translate-x-1/2', end: 'right-0' } as const;

/** Hover/focus card above an ability control. The wrapper owns the hover, so it works on disabled buttons too. */
export function AbilityTooltip({
  ability,
  id,
  footer,
  align = 'center',
  offsetClass = 'mb-2',
  children,
}: {
  ability: WeaponAbilityDef | undefined;
  id: string;
  footer?: ReactNode;
  /** Anchor edge, so cards at a container edge do not clip */
  align?: 'start' | 'center' | 'end';
  /** Vertical gap above the trigger (e.g. mb-10 to clear the vitals bar above the action row) */
  offsetClass?: string;
  children: ReactNode;
}) {
  if (!ability) return <>{children}</>;
  return (
    <span className="ability-tip group/tip relative inline-flex">
      {children}
      <span
        id={id}
        role="tooltip"
        className={`pointer-events-none invisible absolute bottom-full z-50 ${offsetClass} w-56 ${ALIGN[align]} rounded-xl border border-violet-300/30 bg-slate-950/95 px-3 py-2 text-left opacity-0 shadow-xl shadow-black/50 transition-opacity duration-100 group-focus-within/tip:visible group-focus-within/tip:opacity-100 group-hover/tip:visible group-hover/tip:opacity-100`}
      >
        <span className="flex items-center gap-1.5 text-xs font-extrabold text-white">
          <span aria-hidden="true">{ability.emoji}</span>
          {ability.name}
        </span>
        <span className="mt-1 block text-[11px] leading-snug text-slate-300">{describeAbility(ability)}</span>
        {footer && (
          <span className="mt-1.5 block text-[10px] font-bold tabular-nums text-violet-300/90">{footer}</span>
        )}
      </span>
    </span>
  );
}
