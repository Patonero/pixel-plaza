import { useEffect, useState } from 'react';
import type { OpenLoftEntry } from '@shared/lofts';
import type { RoomSummary } from '@shared/protocol';
import {
  ROOM_DEFINITIONS,
  ROOM_IDS,
  getActiveSeason,
  type RoomId,
} from '@shared/world';
import { Armchair, Compass, House, MapPin, Users, X } from 'lucide-react';

interface DistrictAtlasModalProps {
  currentRoomId: RoomId;
  rooms: RoomSummary[];
  openLofts: OpenLoftEntry[];
  onSelectRoom: (roomId: RoomId) => void;
  onSelectLoft: (ownerId: string) => void;
  onClose: () => void;
}

const SEASON_LABELS = {
  spring: '🌸 Spring',
  summer: '☀️ Summer',
  autumn: '🍂 Autumn',
  winter: '❄️ Winter',
} as const;

export function DistrictAtlasModal({
  currentRoomId,
  rooms,
  openLofts,
  onSelectRoom,
  onSelectLoft,
  onClose,
}: DistrictAtlasModalProps) {
  const season = getActiveSeason();
  const [tab, setTab] = useState<'districts' | 'lofts'>('districts');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || (e.key.toLowerCase() === 'm' && document.activeElement?.tagName !== 'INPUT')) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const countByRoom = new Map(rooms.map((r) => [r.id, r.onlineCount]));

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-3xl border border-white/15 bg-slate-900/95 p-5 shadow-2xl shadow-black/60"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
              <Compass className="h-5 w-5" />
            </span>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-extrabold text-white">PixelPlaza Atlas</h2>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-slate-200">
                {SEASON_LABELS[season]}
              </span>
            </div>
          </div>
          <div role="tablist" className="ml-auto mr-2 flex rounded-full bg-white/5 p-0.5">
            {(['districts', 'lofts'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition ${
                  tab === t ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t === 'districts' ? 'Districts' : 'Open Lofts'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close district map"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/10 text-slate-300 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {tab === 'lofts' ? (
          <div className="max-h-[60vh] overflow-y-auto rounded-2xl border border-white/10 bg-slate-950/70 p-2">
            {openLofts.length === 0 ? (
              <p className="py-8 text-center text-xs font-semibold text-slate-500">No open lofts</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {openLofts.map((l) => (
                  <li key={l.ownerId}>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectLoft(l.ownerId);
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left transition hover:bg-white/10"
                    >
                      <House className="h-4 w-4 shrink-0 text-amber-300" />
                      <span className="min-w-0 flex-1 truncate text-xs font-extrabold text-white">
                        {l.ownerName}
                      </span>
                      <span
                        title="Online"
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          l.online > 0 ? 'bg-emerald-500/20 text-emerald-200' : 'bg-white/5 text-slate-400'
                        }`}
                      >
                        <Users className="h-3 w-3" />
                        {l.online}
                      </span>
                      <span
                        title="Items"
                        className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2 py-0.5 text-[11px] font-bold text-slate-300"
                      >
                        <Armchair className="h-3 w-3" />
                        {l.items}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
        /* Illustrated 4x3 cardinal schematic grid */
        <div className="relative rounded-2xl border border-white/10 bg-slate-950/70 p-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:grid-rows-3">
            {ROOM_IDS.map((id) => {
              const def = ROOM_DEFINITIONS[id];
              const isCurrent = id === currentRoomId;
              const online = countByRoom.get(id) ?? 0;

              // Place onto exact 4x3 cardinal grid on desktop
              const colStart =
                def.mapPos.col === 0
                  ? 'sm:col-start-1'
                  : def.mapPos.col === 1
                    ? 'sm:col-start-2'
                    : def.mapPos.col === 2
                      ? 'sm:col-start-3'
                      : 'sm:col-start-4';
              const rowStart =
                def.mapPos.row === 0
                  ? 'sm:row-start-1'
                  : def.mapPos.row === 1
                    ? 'sm:row-start-2'
                    : 'sm:row-start-3';

              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    onClose();
                    if (!isCurrent) onSelectRoom(id);
                  }}
                  className={`${colStart} ${rowStart} group relative flex cursor-pointer flex-col justify-between rounded-2xl border p-3 text-left transition ${isCurrent
                    ? 'border-emerald-400 bg-emerald-500/15 ring-2 ring-emerald-400/35'
                    : 'border-white/12 bg-slate-900/90 hover:-translate-y-0.5 hover:border-white/30 hover:bg-slate-800/90'
                    }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: def.accentColor }}
                    />
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        online > 0
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : 'bg-white/5 text-slate-400'
                      }`}
                    >
                      <Users className="h-3 w-3" />
                      {online}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <p className="text-xs font-extrabold text-white">{def.name}</p>
                    {def.combatEnabled && (
                      <span className="inline-flex items-center rounded-full border border-amber-300/40 bg-gradient-to-r from-emerald-500/20 to-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                        ⚔️ Adventure
                      </span>
                    )}
                  </div>

                  {isCurrent && (
                    <span className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                      <MapPin className="h-3 w-3" />
                      Here
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
