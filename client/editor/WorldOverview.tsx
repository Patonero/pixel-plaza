import { ROOM_IDS, getRoomDefinition } from '@shared/world';

/** World overview (#251): plaza rooms at their map positions, one arrow per portal; click a room to open it. */
const CELL_W = 170;
const CELL_H = 96;
const BOX_W = 136;
const BOX_H = 60;
const PAD = 24;
/** Two-way links draw as two arrows this far apart. */
const LANE = 6;

export function WorldOverview({ current, onOpen }: { current: string | null; onOpen: (roomId: string) => void }) {
  const rooms = ROOM_IDS.map((id) => ({ id, def: getRoomDefinition(id) }));
  const cols = rooms.map((r) => r.def.mapPos.col);
  const rows = rooms.map((r) => r.def.mapPos.row);
  const minC = Math.min(...cols);
  const minR = Math.min(...rows);
  // Rooms that share a cell fan out instead of hiding each other
  const taken = new Map<string, number>();
  const centre = new Map(
    rooms.map(({ id, def }) => {
      const key = `${def.mapPos.col},${def.mapPos.row}`;
      const n = taken.get(key) ?? 0;
      taken.set(key, n + 1);
      return [id, { x: PAD + (def.mapPos.col - minC) * CELL_W + BOX_W / 2 + n * 12, y: PAD + (def.mapPos.row - minR) * CELL_H + BOX_H / 2 + n * 12 }] as const;
    })
  );
  const links = rooms.flatMap(({ id, def }) => def.portals.filter((p) => centre.has(p.targetRoomId) && p.targetRoomId !== id).map((p) => ({ from: id, to: p.targetRoomId, id: p.id })));
  const width = PAD * 2 + (Math.max(...cols) - minC) * CELL_W + BOX_W + 24;
  const height = PAD * 2 + (Math.max(...rows) - minR) * CELL_H + BOX_H + 24;

  return (
    <svg role="img" aria-label="World overview" viewBox={`0 0 ${width} ${height}`} className="h-full w-full" data-world-overview>
      <defs>
        <marker id="wo-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L8,4 L0,8 z" fill="#a78bfa" />
        </marker>
      </defs>
      {links.map((l) => {
        const a = centre.get(l.from)!;
        const b = centre.get(l.to)!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const [ux, uy] = [dx / len, dy / len];
        // Stop at the box edge, and shift right of travel so a return link sits beside this one
        const t = Math.min(BOX_W / 2 / Math.max(Math.abs(ux), 1e-6), BOX_H / 2 / Math.max(Math.abs(uy), 1e-6)) + 4;
        const ox = -uy * LANE;
        const oy = ux * LANE;
        return (
          <line key={`${l.from}/${l.id}`} x1={a.x + ux * t + ox} y1={a.y + uy * t + oy} x2={b.x - ux * t + ox} y2={b.y - uy * t + oy} stroke="#a78bfa" strokeWidth={1.5} markerEnd="url(#wo-arrow)">
            <title>{`${l.from} → ${l.to} (${l.id})`}</title>
          </line>
        );
      })}
      {rooms.map(({ id, def }) => {
        const c = centre.get(id)!;
        return (
          <g key={id} role="button" aria-label={def.name} tabIndex={0} className="cursor-pointer" onClick={() => onOpen(id)} onKeyDown={(e) => e.key === 'Enter' && onOpen(id)}>
            <rect x={c.x - BOX_W / 2} y={c.y - BOX_H / 2} width={BOX_W} height={BOX_H} rx={10} fill={def.backdropColor} stroke={id === current ? '#ffffff' : def.accentColor} strokeWidth={id === current ? 2.5 : 1.5} />
            <text x={c.x} y={c.y - 2} textAnchor="middle" fill="#f8fafc" fontSize={12} fontWeight={700}>{def.name}</text>
            <text x={c.x} y={c.y + 14} textAnchor="middle" fill="#94a3b8" fontSize={9}>{`${def.mapPos.col},${def.mapPos.row}`}</text>
          </g>
        );
      })}
    </svg>
  );
}
