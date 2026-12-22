import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Maximize, Shield } from 'lucide-react';
import { COMBAT_TUNING } from '@shared/combatTuning';
import { MapFile, toRoomDefinition, type MapObject } from '@shared/mapSchema';
import { DUNGEON_ARENA_IDS, ROOM_IDS, WORLD_PADDING, applyRoomDefinition, getRoomSize } from '@shared/world';
import { drawRoomGround, invalidateStaticRoom } from '../world/drawPlaza';
import { LAYERS, fitRoom, hitTest, layerOf, objectBounds, toWorld, zoomAt, type Camera, type LayerId } from '../editor/mapGeometry';

interface RoomEntry {
  roomId: string;
  name: string;
  liveVersion: number | null;
}

const LAYER_COLOR = Object.fromEntries(LAYERS.map((l) => [l.id, l.color])) as Record<LayerId, string>;
const GROUPS: Array<{ label: string; test: (id: string) => boolean }> = [
  { label: 'Plaza', test: (id) => (ROOM_IDS as readonly string[]).includes(id) },
  { label: 'Arenas', test: (id) => (DUNGEON_ARENA_IDS as readonly string[]).includes(id) },
  { label: 'Other', test: (id) => !(ROOM_IDS as readonly string[]).includes(id) && !(DUNGEON_ARENA_IDS as readonly string[]).includes(id) },
];
/** Labels appear once the map is zoomed in this far. */
const LABEL_MIN_ZOOM = 1;
/** Pointer travel (px) that turns a click into a pan. */
const DRAG_PX = 4;

function drawOverlays(ctx: CanvasRenderingContext2D, map: MapFile, visible: ReadonlySet<LayerId>, selectedId: string | null, zoom: number): void {
  const { width, height } = getRoomSize(map.id);
  const px = 1 / zoom;
  ctx.lineWidth = px;
  ctx.setLineDash([6 * px, 4 * px]);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.strokeRect(WORLD_PADDING, WORLD_PADDING, width - WORLD_PADDING * 2, height - WORLD_PADDING * 2);
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.strokeRect(0, 0, width, height);
  ctx.font = `${11 * px}px ui-sans-serif, system-ui`;
  ctx.textBaseline = 'top';
  const reach = COMBAT_TUNING.world.propReachPx;

  for (const o of map.objects) {
    const layer = layerOf(o);
    if (!visible.has(layer)) continue;
    const color = LAYER_COLOR[layer];
    ctx.strokeStyle = color;
    ctx.fillStyle = `${color}22`;
    ctx.lineWidth = 2 * px;
    switch (o.kind) {
      case 'obstacle-circle':
        ctx.beginPath();
        ctx.arc(o.x, o.y, o.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      case 'prop':
        ctx.beginPath();
        ctx.arc(o.x, o.y, Math.max(o.radius, 3), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (o.id === selectedId) {
          // Interact reach, only for the selected prop to keep busy rooms readable
          ctx.setLineDash([4 * px, 4 * px]);
          ctx.lineWidth = px;
          ctx.beginPath();
          ctx.arc(o.x, o.y, o.radius + reach, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        break;
      case 'spawn':
      case 'player-spawn':
      case 'merchant':
        ctx.beginPath();
        ctx.moveTo(o.x, o.y - 10);
        ctx.lineTo(o.x + 8, o.y + 6);
        ctx.lineTo(o.x - 8, o.y + 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      case 'light':
        ctx.beginPath();
        ctx.arc(o.x, o.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      case 'pack':
        ctx.fillRect(o.zone.x, o.zone.y, o.zone.width, o.zone.height);
        ctx.strokeRect(o.zone.x, o.zone.y, o.zone.width, o.zone.height);
        ctx.setLineDash([4 * px, 4 * px]);
        ctx.strokeRect(o.trigger.x, o.trigger.y, o.trigger.width, o.trigger.height);
        ctx.setLineDash([]);
        break;
      default:
        ctx.fillRect(o.x, o.y, o.width, o.height);
        ctx.strokeRect(o.x, o.y, o.width, o.height);
        if (o.kind === 'portal') {
          // Arrow points out of the room through the portal's edge
          const cx = o.x + o.width / 2;
          const cy = o.y + o.height / 2;
          const [dx, dy] = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] }[o.edge];
          ctx.beginPath();
          ctx.moveTo(cx - dx * 18, cy - dy * 18);
          ctx.lineTo(cx + dx * 18, cy + dy * 18);
          ctx.lineTo(cx + dx * 10 - dy * 7, cy + dy * 10 + dx * 7);
          ctx.moveTo(cx + dx * 18, cy + dy * 18);
          ctx.lineTo(cx + dx * 10 + dy * 7, cy + dy * 10 - dx * 7);
          ctx.stroke();
        }
    }
    if (zoom >= LABEL_MIN_ZOOM) {
      const b = objectBounds(o);
      const label = o.kind === 'portal' ? `→ ${o.targetRoomId}` : o.id;
      ctx.fillStyle = 'rgba(2,6,23,0.75)';
      const w = ctx.measureText(label).width;
      ctx.fillRect(b.x, b.y + b.height + 2 * px, w + 6 * px, 14 * px);
      ctx.fillStyle = color;
      ctx.fillText(label, b.x + 3 * px, b.y + b.height + 3.5 * px);
    }
  }

  const sel = selectedId ? map.objects.find((o) => o.id === selectedId) : null;
  if (sel) {
    const b = objectBounds(sel);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2 * px;
    ctx.setLineDash([5 * px, 3 * px]);
    ctx.strokeRect(b.x - 3 * px, b.y - 3 * px, b.width + 6 * px, b.height + 6 * px);
    ctx.setLineDash([]);
  }
}

function Inspector({ map, selected }: { map: MapFile; selected: MapObject | null }) {
  const size = getRoomSize(map.id);
  const rows: Array<[string, unknown]> = selected
    ? Object.entries(selected)
    : [
        ['id', map.id],
        ['name', map.name],
        ['size', `${size.width} × ${size.height}`],
        ['objects', map.objects.length],
        ['combat', Boolean(map.combatEnabled)],
      ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs" data-map-inspector>
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-slate-400">{k}</dt>
          <dd className="break-all font-mono text-slate-100">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function MapEditorPage() {
  const [access, setAccess] = useState<'loading' | 'signed-out' | 'denied' | 'ok'>('loading');
  const [rooms, setRooms] = useState<RoomEntry[]>([]);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [map, setMap] = useState<MapFile | null>(null);
  const [visible, setVisible] = useState<Set<LayerId>>(() => new Set(LAYERS.map((l) => l.id)));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const camRef = useRef<Camera>({ x: 0, y: 0, zoom: 1 });
  const [zoomLabel, setZoomLabel] = useState(100);
  // The frame loop reads the latest state through this ref instead of restarting
  const live = useRef({ map, visible, selectedId });
  live.current = { map, visible, selectedId };

  useEffect(() => {
    document.title = 'Maps · Pixel Plaza';
    // /me answers non-admins with 200, so a denied visit logs no failed request
    fetch('/api/admin/me', { credentials: 'same-origin' })
      .then(async (me) => {
        if (!me.ok) return setAccess('signed-out');
        if (!((await me.json()) as { admin: boolean }).admin) return setAccess('denied');
        const res = await fetch('/api/admin/maps', { credentials: 'same-origin' });
        if (!res.ok) return setAccess('denied');
        const body = (await res.json()) as { maps: RoomEntry[] };
        setRooms(body.maps);
        setAccess('ok');
        setRoomId(new URLSearchParams(window.location.search).get('room') ?? body.maps[0]?.roomId ?? null);
      })
      .catch(() => setAccess('denied'));
  }, []);

  const fit = useCallback(() => {
    const canvas = canvasRef.current;
    const m = live.current.map;
    if (!canvas || !m) return;
    const { width, height } = getRoomSize(m.id);
    camRef.current = fitRoom(width, height, canvas.clientWidth, canvas.clientHeight);
    setZoomLabel(Math.round(camRef.current.zoom * 100));
  }, []);

  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    history.replaceState(null, '', `/admin/maps?room=${encodeURIComponent(roomId)}`);
    fetch(`/api/admin/maps/${encodeURIComponent(roomId)}`, { credentials: 'same-origin' })
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const parsed = MapFile.parse(JSON.parse(((await res.json()) as { text: string }).text));
        // The game renderer reads the shared registry, so the fetched (maybe published) map goes there
        applyRoomDefinition(toRoomDefinition(parsed));
        invalidateStaticRoom(parsed.id);
        setSelectedId(null);
        setMap(parsed);
      })
      .catch((err) => console.warn('map load failed', err));
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  useEffect(() => {
    if (map) fit();
  }, [map, fit]);

  // Frame loop: ground through the game renderer, then overlays
  useEffect(() => {
    if (access !== 'ok') return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let raf = 0;
    const frame = (time: number) => {
      raf = requestAnimationFrame(frame);
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#020617';
      ctx.fillRect(0, 0, w, h);
      const { map: m, visible: v, selectedId: sel } = live.current;
      if (!m) return;
      const cam = camRef.current;
      const s = cam.zoom * dpr;
      ctx.setTransform(s, 0, 0, s, -cam.x * s, -cam.y * s);
      drawRoomGround(ctx, time, m.id);
      drawOverlays(ctx, m, v, sel, cam.zoom);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [access]);

  // Wheel zoom must be non-passive to stop the page from scrolling
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      camRef.current = zoomAt(camRef.current, e.clientX - r.left, e.clientY - r.top, e.deltaY < 0);
      setZoomLabel(Math.round(camRef.current.zoom * 100));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [access]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      if (e.key === 'f' || e.key === 'F') fit();
      else if (e.key === '+' || e.key === '=' || e.key === '-') {
        camRef.current = zoomAt(camRef.current, canvas.clientWidth / 2, canvas.clientHeight / 2, e.key !== '-');
        setZoomLabel(Math.round(camRef.current.zoom * 100));
      } else if (e.key === 'Escape') setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fit]);

  const drag = useRef<{ sx: number; sy: number; cam: Camera; moved: boolean } | null>(null);
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { sx: e.clientX, sy: e.clientY, cam: camRef.current, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_PX) return;
    d.moved = true;
    camRef.current = { ...d.cam, x: d.cam.x - dx / d.cam.zoom, y: d.cam.y - dy / d.cam.zoom };
  };
  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved || !map) return;
    const r = e.currentTarget.getBoundingClientRect();
    const w = toWorld(camRef.current, e.clientX - r.left, e.clientY - r.top);
    setSelectedId(hitTest(map.objects, w.x, w.y, visible)?.id ?? null);
  };

  if (access === 'loading') return <div className="h-screen bg-slate-950" />;
  if (access !== 'ok') {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 text-slate-100">
        <div className="text-center" data-admin-denied>
          <Shield className="mx-auto h-8 w-8 text-slate-500" />
          <h1 className="mt-3 text-base font-extrabold">{access === 'signed-out' ? 'Sign in first' : 'No access'}</h1>
          <a href={access === 'signed-out' ? '/' : '/admin'} className="mt-4 inline-block rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-slate-950">
            {access === 'signed-out' ? 'Open game' : 'Admin'}
          </a>
        </div>
      </div>
    );
  }

  const selected = map && selectedId ? (map.objects.find((o) => o.id === selectedId) ?? null) : null;
  return (
    <div className="flex h-screen w-full bg-slate-950 font-sans text-slate-100">
      <aside className="flex w-52 shrink-0 flex-col gap-4 overflow-y-auto border-r border-white/10 p-3">
        <a href="/admin" className="flex items-center gap-2 text-sm font-extrabold">
          <Shield className="h-4 w-4 text-emerald-300" /> Maps
        </a>
        <nav aria-label="Rooms" className="flex flex-col gap-3">
          {GROUPS.map((g) => {
            const list = rooms.filter((r) => g.test(r.roomId));
            if (!list.length) return null;
            return (
              <div key={g.label}>
                <h2 className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">{g.label}</h2>
                {list.map((r) => (
                  <button
                    key={r.roomId}
                    type="button"
                    onClick={() => setRoomId(r.roomId)}
                    aria-current={r.roomId === roomId}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-2 py-1 text-left text-xs ${
                      r.roomId === roomId ? 'bg-white/15 text-white' : 'text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <span className="truncate">{r.name}</span>
                    {r.liveVersion !== null && <span className="ml-1 rounded bg-emerald-500/20 px-1 text-[10px] text-emerald-300">v{r.liveVersion}</span>}
                  </button>
                ))}
              </div>
            );
          })}
        </nav>
      </aside>

      <main className="relative flex-1">
        <canvas
          ref={canvasRef}
          className="block h-full w-full cursor-grab touch-none active:cursor-grabbing"
          aria-label="Map canvas"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        />
        <div className="absolute left-3 top-3 flex items-center gap-1 rounded-xl bg-slate-900/85 p-1 text-xs">
          {LAYERS.map((l) => {
            const on = visible.has(l.id);
            return (
              <button
                key={l.id}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  setVisible((prev) => {
                    const next = new Set(prev);
                    if (on) next.delete(l.id);
                    else next.add(l.id);
                    return next;
                  })
                }
                className={`flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 ${on ? 'text-white' : 'text-slate-500'}`}
              >
                {on ? <Eye className="h-3 w-3" style={{ color: l.color }} /> : <EyeOff className="h-3 w-3" />}
                {l.label}
              </button>
            );
          })}
        </div>
        <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-xl bg-slate-900/85 p-1 text-xs">
          <button type="button" onClick={fit} className="flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 hover:bg-white/10" title="Fit (F)">
            <Maximize className="h-3 w-3" /> Fit
          </button>
          <span className="px-2 tabular-nums text-slate-400">{zoomLabel}%</span>
        </div>
      </main>

      <aside className="w-64 shrink-0 overflow-y-auto border-l border-white/10 p-3">
        <h2 className="mb-2 text-xs font-extrabold">{selected ? selected.kind : (map?.name ?? '')}</h2>
        {map && <Inspector map={map} selected={selected} />}
      </aside>
    </div>
  );
}
