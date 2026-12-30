import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BrickWall, CloudFog, Crosshair, DoorClosed, DoorOpen, Eye, EyeOff, Flame, Globe, Lock, Magnet, Maximize, Play, Plus, Redo2, Shield, Trash2, Undo2, Unlock, Upload, Download, FileUp } from 'lucide-react';
import { ENEMY_DEFS } from '@shared/combat';
import { decorBlocksLoS, decorCollider, decorParams, isDecorKind } from '@shared/decor';
import { COMBAT_TUNING } from '@shared/combatTuning';
import { MAP_FORMAT_VERSION, MapFile, NEW_ROOM_ID, stringifyMap, toRoomDefinition, type MapObject } from '@shared/mapSchema';
import { lintPackVisibility, type MapIssue } from '@shared/mapLint';
import { DUNGEON_ARENA_IDS, ROOM_IDS, WORLD_HEIGHT, WORLD_PADDING, WORLD_WIDTH, applyRoomDefinition, getRoomDefinition, getRoomSize, isRuntimeRoomId } from '@shared/world';
import { DEEPWAYS_TEMPLATE_MAPS } from '@shared/deepwaysTemplates';
import { drawRoomGround, invalidateStaticRoom } from '../world/drawPlaza';
import { LAYERS, fitRoom, hitAll, layerOf, objectBounds, toWorld, zoomAt, type Box, type Camera, type LayerId } from '../editor/mapGeometry';
import { ArrivalPicker } from '../editor/ArrivalPicker';
import { FieldsForm, Inspector } from '../editor/Inspector';
import { WorldOverview } from '../editor/WorldOverview';
import { checkMapLocally } from '../editor/mapCheck';
import { cloneObjects, freeId } from '../editor/objectPalette';
import { drawFogPreview, drawHiddenHeatmap, drawProbe, editorSightSegments, wallSegment } from '../editor/losTools';
import { AddModal, pushRecent } from '../editor/AddModal';
import type { AddEntry } from '../editor/addCatalog';
import { DECOR_DRAW, type DecorDraw } from '../world/decor';
import {
  appendWaypoint,
  insertWaypointAt,
  removeWaypoint,
  applyDiff,
  canRotate,
  commit,
  diffFrom,
  emptyHistory,
  handlePoint,
  handlesFor,
  intersects,
  redo,
  resize,
  rotateObject,
  snapMove,
  snapValue,
  translate,
  undo,
  unionBounds,
  type Grid,
  type Guide,
  type Diff,
  type Handle,
  type History,
} from '../editor/mapEdit';

interface RoomEntry {
  roomId: string;
  name: string;
  liveVersion: number | null;
}

const LAYER_COLOR = Object.fromEntries(LAYERS.map((l) => [l.id, l.color])) as Record<LayerId, string>;
const isArena = (id: string) => (DUNGEON_ARENA_IDS as readonly string[]).includes(id);
const GROUPS: Array<{ label: string; test: (id: string) => boolean }> = [
  { label: 'Plaza', test: (id) => !isArena(id) && id !== 'club-lounge' && !isRuntimeRoomId(id) },
  { label: 'Arenas', test: isArena },
  { label: 'Deepways', test: isRuntimeRoomId },
  { label: 'Other', test: (id) => id === 'club-lounge' },
];
/** Room properties form: every map field except the ones edited elsewhere */
const ROOM_SHAPE = MapFile.innerType().shape;
const ROOM_SKIP = ['id', 'objects'] as const;
/** Colours of a blank room (#251) */
const BLANK_BACKDROP = '#1e293b';
const BLANK_ACCENT = '#38bdf8';
/** Labels appear once the map is zoomed in this far. */
const LABEL_MIN_ZOOM = 1;
/** Screen px: pointer travel that turns a click into a drag, handle size, click and guide tolerance. */
const DRAG_PX = 4;
const HANDLE_PX = 7;
const HIT_PX = 4;
const GUIDE_PX = 6;
/** Grid lines are drawn once a cell is at least this many screen px. */
const GRID_MIN_PX = 8;
const DEFAULT_GRID: Grid = { step: 20, offset: 0 };

type Gesture =
  | { mode: 'idle' }
  | { mode: 'pointing'; sx: number; sy: number; wx: number; wy: number }
  | { mode: 'translating'; wx: number; wy: number; marked: Map<string, MapObject> }
  | { mode: 'resizing'; handle: Handle; marked: Map<string, MapObject> }
  | { mode: 'marquee'; wx: number; wy: number; box: Box | null; additive: boolean }
  | { mode: 'panning'; sx: number; sy: number; cam: Camera };

interface OverlayState {
  visible: ReadonlySet<LayerId>;
  selection: ReadonlySet<string>;
  guides: readonly Guide[];
  marquee: Box | null;
  grid: Grid | null;
  /** Object ids with map check problems: drawn with a warning badge */
  flagged: ReadonlySet<string>;
}
/** Paste offset so copies do not cover the originals. */
const PASTE_OFFSET = 20;

/** Arena order badge (#252): door i, wave i, enemy zone i */
function drawBadge(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string, px: number): void {
  const r = 8 * px;
  ctx.font = `bold ${10 * px}px ui-sans-serif, system-ui`;
  // Pill when the text outgrows the circle (weighted zone: "1 ×3")
  const half = Math.max(0, ctx.measureText(text).width / 2 + 4 * px - r);
  x += half; // grow rightwards so the badge keeps its anchor
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x - half, y, r, Math.PI / 2, Math.PI * 1.5);
  ctx.arc(x + half, y, r, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  ctx.fillStyle = '#020617';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5 * px);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'top';
  ctx.font = `${11 * px}px ui-sans-serif, system-ui`;
}

/** Low cover outline (#314): colliders that block movement but not sight */
const LOW_COVER_DASH = [6, 4];
/** Sight segments for the Fog preview, Heatmap and Probe (#314, #318), rebuilt when map or door occlusion changes */
let sightCache: { map: MapFile | null; doorsOcclude: boolean; def: ReturnType<typeof toRoomDefinition> | null; segs: Float64Array | null } = { map: null, doorsOcclude: true, def: null, segs: null };

function drawOverlays(ctx: CanvasRenderingContext2D, map: MapFile, st: OverlayState, zoom: number): void {
  const { visible, selection } = st;
  const { width, height } = getRoomSize(map.id);
  const px = 1 / zoom;
  if (st.grid && st.grid.step * zoom >= GRID_MIN_PX) {
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = px;
    ctx.beginPath();
    for (let x = st.grid.offset % st.grid.step; x <= width; x += st.grid.step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = st.grid.offset % st.grid.step; y <= height; y += st.grid.step) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.stroke();
  }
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
  // Fixed arena lights cut this radius from the dark (act 1 preset; drawLighting.ts)
  const lightRadius = COMBAT_TUNING.dungeonRun.lighting.act1.propRadiusPx;
  let door = 0;
  let wave = 0;
  let enemyZone = 0;

  for (const o of map.objects) {
    const layer = layerOf(o);
    if (!visible.has(layer)) continue;
    const color = LAYER_COLOR[layer];
    ctx.strokeStyle = color;
    ctx.fillStyle = `${color}22`;
    ctx.lineWidth = 2 * px;
    switch (o.kind) {
      case 'obstacle-circle':
        // Line of sight (#314): solid = blocks sight, dashed = low cover; sight-only blockers in the light colour
        if (o.blocksLoS === false) ctx.setLineDash(LOW_COVER_DASH.map((d) => d * px));
        if (o.blocksMove === false) ctx.strokeStyle = LAYER_COLOR.lights;
        ctx.beginPath();
        ctx.arc(o.x, o.y, o.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        break;
      case 'prop':
        ctx.beginPath();
        ctx.arc(o.x, o.y, Math.max(o.radius, 3), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (selection.size === 1 && selection.has(o.id)) {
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
        // Fog radius ring (#314); a light that does not reveal fog gets a faint ring
        ctx.setLineDash([3 * px, 5 * px]);
        ctx.lineWidth = px;
        if (o.revealsFog === false) ctx.globalAlpha = 0.35;
        ctx.beginPath();
        ctx.arc(o.x, o.y, o.radiusPx ?? lightRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.setLineDash([]);
        break;
      case 'npc': {
        // Post as a diamond; patrol route dashed through its waypoint nodes
        if (o.waypoints.length > 1) {
          ctx.setLineDash([4 * px, 3 * px]);
          ctx.lineWidth = px;
          ctx.beginPath();
          o.waypoints.forEach((w, i) => (i ? ctx.lineTo(w.x, w.y) : ctx.moveTo(w.x, w.y)));
          // Loop (the default) closes back to node 0; pingpong and once stay open (#363)
          if ((o.patrol ?? 'loop') === 'loop') ctx.closePath();
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineWidth = 2 * px;
        }
        ctx.beginPath();
        ctx.moveTo(o.x, o.y - 10);
        ctx.lineTo(o.x + 8, o.y);
        ctx.lineTo(o.x, o.y + 10);
        ctx.lineTo(o.x - 8, o.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'mob-spawn': {
        ctx.beginPath();
        ctx.arc(o.x, o.y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        const def = ENEMY_DEFS[o.enemyId];
        if (def && selection.has(o.id)) {
          // Aggro (solid) and leash (dashed) ranges for the selected mob
          ctx.lineWidth = px;
          ctx.beginPath();
          ctx.arc(o.x, o.y, def.aggroRange, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([6 * px, 4 * px]);
          ctx.beginPath();
          ctx.arc(o.x, o.y, def.leashRange, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        break;
      }
      case 'pack': {
        ctx.fillRect(o.zone.x, o.zone.y, o.zone.width, o.zone.height);
        ctx.strokeRect(o.zone.x, o.zone.y, o.zone.width, o.zone.height);
        const zx = o.zone.x + o.zone.width / 2;
        const zy = o.zone.y + o.zone.height / 2;
        wave++;
        // Badge: wave order, plus the roster size when authored (#351)
        const size = o.roster ? ` ×${o.roster.reduce((sum, r) => sum + r.count, 0)}` : '';
        drawBadge(ctx, zx, zy, `${wave}${size}`, color, px);
        // Placed packs (#351) have no trigger: solid zone only
        if (!o.trigger) break;
        ctx.setLineDash([4 * px, 4 * px]);
        ctx.strokeRect(o.trigger.x, o.trigger.y, o.trigger.width, o.trigger.height);
        // Trigger to the zone it wakes; badges give the wave order
        const tx = o.trigger.x + o.trigger.width / 2;
        const ty = o.trigger.y + o.trigger.height / 2;
        ctx.lineWidth = px;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(zx, zy);
        ctx.stroke();
        ctx.setLineDash([]);
        drawBadge(ctx, tx, ty, String(wave), color, px);
        break;
      }
      case 'decor': {
        // The art is in the ground layer: a faint outline of its bounds; its collider in the collider colour,
        // solid when it blocks sight, dashed for low cover (#314)
        const b = objectBounds(o);
        ctx.lineWidth = px;
        ctx.globalAlpha = 0.4;
        ctx.strokeRect(b.x, b.y, b.width, b.height);
        ctx.globalAlpha = 1;
        const c = isDecorKind(o.decorKind) ? decorCollider(o.decorKind, o.params) : null;
        if (c) {
          ctx.strokeStyle = LAYER_COLOR.obstacles;
          ctx.lineWidth = 2 * px;
          if (!decorBlocksLoS(o.decorKind, o.blocksLoS)) ctx.setLineDash(LOW_COVER_DASH.map((d) => d * px));
          ctx.beginPath();
          if (c.kind === 'circle') ctx.arc(o.x + c.dx, o.y + c.dy, c.radius, 0, Math.PI * 2);
          else ctx.rect(o.x + c.dx, o.y + c.dy, c.width, c.height);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        break;
      }
      default:
        if (o.kind === 'obstacle-rect') {
          if (o.blocksLoS === false) ctx.setLineDash(LOW_COVER_DASH.map((d) => d * px));
          if (o.blocksMove === false) ctx.strokeStyle = LAYER_COLOR.lights;
        }
        ctx.fillRect(o.x, o.y, o.width, o.height);
        ctx.strokeRect(o.x, o.y, o.width, o.height);
        ctx.setLineDash([]);
        // Door i leads to column i of the next map row; enemy zones feed seeded picks in order
        if (o.kind === 'exit-gate') drawBadge(ctx, o.x + o.width / 2, o.y + o.height / 2, o.side?.toUpperCase() ?? String(++door), color, px);
        if (o.kind === 'enemy-zone') drawBadge(ctx, o.x + 10 * px, o.y + 10 * px, o.weight !== undefined && o.weight !== 1 ? `${++enemyZone} ×${o.weight}` : String(++enemyZone), color, px);
        if (o.kind === 'cracked-wall') {
          // Loot point behind the wall
          ctx.lineWidth = px;
          ctx.setLineDash([3 * px, 3 * px]);
          ctx.beginPath();
          ctx.moveTo(o.x + o.width / 2, o.y + o.height / 2);
          ctx.lineTo(o.lootX, o.lootY);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineWidth = 2 * px;
          ctx.beginPath();
          ctx.moveTo(o.lootX - 6, o.lootY - 6);
          ctx.lineTo(o.lootX + 6, o.lootY + 6);
          ctx.moveTo(o.lootX + 6, o.lootY - 6);
          ctx.lineTo(o.lootX - 6, o.lootY + 6);
          ctx.stroke();
        }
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

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2 * px;
  ctx.setLineDash([5 * px, 3 * px]);
  let single: MapObject | null = null;
  for (const o of map.objects) {
    if (!selection.has(o.id)) continue;
    single = o;
    const b = objectBounds(o);
    ctx.strokeRect(b.x - 3 * px, b.y - 3 * px, b.width + 6 * px, b.height + 6 * px);
  }
  ctx.setLineDash([]);
  if (single && selection.size === 1) {
    const hs = HANDLE_PX * px;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = px;
    for (const h of handlesFor(single)) {
      const p = handlePoint(single, h);
      ctx.fillRect(p.x - hs / 2, p.y - hs / 2, hs, hs);
      ctx.strokeRect(p.x - hs / 2, p.y - hs / 2, hs, hs);
    }
    // Route node numbers (#363)
    if (single.kind === 'npc' && single.waypoints.length) {
      ctx.font = `bold ${10 * px}px ui-monospace, monospace`;
      ctx.textBaseline = 'bottom';
      single.waypoints.forEach((w, i) => {
        ctx.fillStyle = '#020617';
        ctx.fillText(String(i), w.x + hs * 0.8 + px, w.y - hs * 0.8 + px);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(String(i), w.x + hs * 0.8, w.y - hs * 0.8);
      });
    }
  }
  ctx.strokeStyle = '#f472b6';
  ctx.lineWidth = px;
  for (const g of st.guides) {
    ctx.beginPath();
    if (g.axis === 'x') {
      ctx.moveTo(g.at, 0);
      ctx.lineTo(g.at, height);
    } else {
      ctx.moveTo(0, g.at);
      ctx.lineTo(width, g.at);
    }
    ctx.stroke();
  }
  for (const o of map.objects) {
    if (!st.flagged.has(o.id)) continue;
    const b = objectBounds(o);
    const r = 7 * px;
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(b.x + b.width, b.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${10 * px}px ui-sans-serif, system-ui`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', b.x + b.width, b.y + 0.5 * px);
    ctx.textAlign = 'start';
    ctx.textBaseline = 'top';
  }
  if (st.marquee) {
    ctx.fillStyle = 'rgba(56,189,248,0.12)';
    ctx.strokeStyle = '#38bdf8';
    ctx.fillRect(st.marquee.x, st.marquee.y, st.marquee.width, st.marquee.height);
    ctx.strokeRect(st.marquee.x, st.marquee.y, st.marquee.width, st.marquee.height);
  }
}

function RoomSummary({ map }: { map: MapFile }) {
  const size = getRoomSize(map.id);
  const rows: Array<[string, unknown]> = [
        ['id', map.id],
        ['size', `${size.width} × ${size.height}`],
        ['objects', map.objects.length],
      ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs" data-room-summary>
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
  const [locked, setLocked] = useState<Set<LayerId>>(() => new Set());
  const [selection, setSelection] = useState<Set<string>>(() => new Set());
  const [hist, setHist] = useState<History>(emptyHistory);
  const [grid, setGrid] = useState<Grid>(DEFAULT_GRID);
  const [snapOn, setSnapOn] = useState(true);
  // Line-of-sight tools (#314): Wall draws chained wall rects, Probe shows one point's sight; Fog previews the fog
  const [tool, setTool] = useState<'select' | 'wall' | 'probe' | 'place'>('select');
  // Add dialog (#337): the picked entry, and its ghost under the cursor while placing
  const placing = useRef<AddEntry | null>(null);
  const ghost = useRef<MapObject | null>(null);
  const [fogOn, setFogOn] = useState(false);
  const [doorsOcclude, setDoorsOcclude] = useState(true);
  const [heatmapOn, setHeatmapOn] = useState(false);
  const wallChain = useRef<{ x: number; y: number } | null>(null);
  const pointerWorld = useRef<{ x: number; y: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const camRef = useRef<Camera>({ x: 0, y: 0, zoom: 1 });
  const [zoomLabel, setZoomLabel] = useState(100);
  const gesture = useRef<Gesture>({ mode: 'idle' });
  const overlay = useRef<{ guides: Guide[]; marquee: Box | null }>({ guides: [], marquee: null });
  const fitPending = useRef(false);
  const altCycle = useRef<{ key: string; index: number }>({ key: '', index: 0 });
  const clipboard = useRef<MapObject[]>([]);
  /** Text of the version on the server; publish is enabled when the map differs from it */
  const [savedText, setSavedText] = useState('');
  const [publishing, setPublishing] = useState<'closed' | 'open' | 'sending'>('closed');
  const [note, setNote] = useState('');
  const [serverIssues, setServerIssues] = useState<MapIssue[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [view, setView] = useState<'room' | 'world'>('room');
  const [picking, setPicking] = useState(false);
  /** Play room result (#252): shown beside the button until the next room loads */
  const [playNote, setPlayNote] = useState('');
  const [creating, setCreating] = useState<{ id: string; name: string; from: 'blank' | 'copy'; error: string } | null>(null);
  // Map check runs on the deferred map so drags stay smooth
  const deferredMap = useDeferredValue(map);
  const issues = useMemo(() => (deferredMap ? [...checkMapLocally(deferredMap), ...lintPackVisibility(deferredMap)] : []), [deferredMap]);
  const blockingIssues = useMemo(() => issues.filter((i) => i.severity !== 'warning'), [issues]);
  const flagged = useMemo(() => new Set(issues.filter((i) => i.roomId === map?.id).map((i) => i.objectId)), [issues, map?.id]);
  const dirty = Boolean(map) && stringifyMap(map!) !== savedText;
  // Handlers and the frame loop read the latest state through this ref instead of re-binding
  const live = useRef({ map, visible, locked, selection, hist, grid, snapOn, tool, fogOn, doorsOcclude, heatmapOn });
  live.current = { map, visible, locked, selection, hist, grid, snapOn, tool, fogOn, doorsOcclude, heatmapOn };
  const flaggedRef = useRef(flagged);
  flaggedRef.current = flagged;
  const editable = (l: ReadonlySet<LayerId>, lk: ReadonlySet<LayerId>) => new Set([...l].filter((id) => !lk.has(id)));

  useEffect(() => {
    document.title = 'Maps · Pixel Plaza';
    // /me answers non-admins with 200, so a denied visit logs no failed request
    fetch('/api/admin/me', { credentials: 'same-origin' })
      .then(async (me) => {
        if (!me.ok) return setAccess('signed-out');
        const who = (await me.json()) as { admin: boolean; editor?: boolean };
        if (!who.admin && !who.editor) return setAccess('denied');
        const res = await fetch('/api/admin/maps', { credentials: 'same-origin' });
        if (!res.ok) return setAccess('denied');
        const body = (await res.json()) as { maps: RoomEntry[] };
        // Other rooms' published versions, so links, the overview and checks see the live world
        const exp = await fetch('/api/admin/maps-export', { credentials: 'same-origin' });
        if (exp.ok) for (const text of Object.values(((await exp.json()) as { maps: Record<string, string> }).maps)) applyRoomDefinition(toRoomDefinition(MapFile.parse(JSON.parse(text))));
        // Deepways templates (#383) ship as repo files, not published maps: listed here, opened from the bundle
        setRooms([...body.maps, ...[...DEEPWAYS_TEMPLATE_MAPS.values()].map((m) => ({ roomId: m.id, name: m.name, liveVersion: null }))]);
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
    const template = isRuntimeRoomId(roomId) ? DEEPWAYS_TEMPLATE_MAPS.get(roomId) : undefined;
    const load = template ? Promise.resolve(template) : fetch(`/api/admin/maps/${encodeURIComponent(roomId)}`, { credentials: 'same-origin' }).then(async (res) => (res.ok ? MapFile.parse(JSON.parse(((await res.json()) as { text: string }).text)) : null));
    load
      .then((parsed) => {
        if (!parsed || cancelled) return;
        // The game renderer reads the shared registry, so the fetched (maybe published) map goes there
        applyRoomDefinition(toRoomDefinition(parsed));
        invalidateStaticRoom(parsed.id);
        setSelection(new Set());
        setHist(emptyHistory());
        gesture.current = { mode: 'idle' };
        fitPending.current = true;
        setSavedText(stringifyMap(parsed));
        setServerIssues([]);
        setPublishing('closed');
        setPlayNote('');
        setMap(parsed);
      })
      .catch((err) => console.warn('map load failed', err));
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  // Fit once per loaded room; the game renderer follows every edit (props are drawn from the registry)
  useEffect(() => {
    if (!map) return;
    if (fitPending.current) {
      fitPending.current = false;
      fit();
    }
    applyRoomDefinition(toRoomDefinition(map));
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
      const { map: m, visible: v, selection: sel, grid: g, snapOn: snap, tool: tl, fogOn: fog, doorsOcclude: doors, heatmapOn: heatmap } = live.current;
      if (!m) return;
      const cam = camRef.current;
      const s = cam.zoom * dpr;
      ctx.setTransform(s, 0, 0, s, -cam.x * s, -cam.y * s);
      drawRoomGround(ctx, time, m.id);
      if (fog || heatmap || tl !== 'select') {
        if (sightCache.map !== m || sightCache.doorsOcclude !== doors) {
          const def = toRoomDefinition(m);
          sightCache = { map: m, doorsOcclude: doors, def, segs: editorSightSegments(m, def, doors) };
        }
        if (fog) drawFogPreview(ctx, m, sightCache.def!, sightCache.segs!);
        if (heatmap) drawHiddenHeatmap(ctx, m, sightCache.def!, sightCache.segs!);
      }
      drawOverlays(ctx, m, { visible: v, selection: sel, guides: overlay.current.guides, marquee: overlay.current.marquee, grid: snap ? g : null, flagged: flaggedRef.current }, cam.zoom);
      const pw = pointerWorld.current;
      if (tl === 'probe' && pw && sightCache.segs) drawProbe(ctx, sightCache.segs, pw.x, pw.y, 1 / cam.zoom);
      const gh = ghost.current;
      if (tl === 'place' && gh) {
        ctx.globalAlpha = 0.6;
        if (gh.kind === 'decor' && isDecorKind(gh.decorKind)) (DECOR_DRAW[gh.decorKind] as unknown as DecorDraw).draw(ctx, gh.x, gh.y, decorParams(gh.decorKind, gh.params) as never);
        const b = objectBounds(gh);
        ctx.strokeStyle = LAYER_COLOR[layerOf(gh)];
        ctx.lineWidth = 1.5 / cam.zoom;
        ctx.setLineDash(LOW_COVER_DASH.map((d) => d / cam.zoom));
        ctx.strokeRect(b.x, b.y, b.width, b.height);
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }
      const chain = wallChain.current;
      if (tl === 'wall' && chain && pw) {
        const seg = wallSegment(chain.x, chain.y, pw.x, pw.y);
        if (seg) {
          ctx.fillStyle = `${LAYER_COLOR.obstacles}55`;
          ctx.fillRect(seg.rect.x, seg.rect.y, seg.rect.width, seg.rect.height);
        }
      }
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

  /** Live edit during a gesture: no history entry until the gesture ends. */
  const setObjects = (next: ReadonlyMap<string, MapObject>) =>
    setMap((m) => (m ? { ...m, objects: m.objects.map((o) => next.get(o.id) ?? o) } : m));

  const endGesture = (cancel: boolean) => {
    const g = gesture.current;
    const m = live.current.map;
    gesture.current = { mode: 'idle' };
    overlay.current = { guides: [], marquee: null };
    if (!m || (g.mode !== 'translating' && g.mode !== 'resizing')) return;
    if (cancel) {
      setObjects(g.marked);
    } else {
      const diff = diffFrom(g.marked, m);
      setHist((h) => commit(h, diff));
    }
    invalidateStaticRoom(m.id);
  };

  const step = (dir: 'undo' | 'redo') => {
    const { map: m, hist: h } = live.current;
    if (!m || gesture.current.mode !== 'idle') return;
    const r = dir === 'undo' ? undo(h, m) : redo(h, m);
    if (!r) return;
    setHist(r.history);
    setMap(r.map);
    invalidateStaticRoom(m.id);
  };

  /** One undoable edit from outside a gesture (inspector, add, delete, paste). */
  /** Last grabbed or added NPC route node: Delete removes it (#363) */
  const activeNode = useRef<{ id: string; index: number } | null>(null);
  const applyEdit = (diff: Diff, select?: string[]) => {
    const m = live.current.map;
    if (!m || !diff.length || gesture.current.mode !== 'idle') return;
    setMap(applyDiff(m, diff));
    setHist((h) => commit(h, diff));
    if (select) setSelection(new Set(select));
    invalidateStaticRoom(m.id);
  };

  const selectedObjects = () => {
    const { map: m, selection: sel } = live.current;
    return m ? m.objects.filter((o) => sel.has(o.id)) : [];
  };

  const deleteSelected = () => {
    // The room's one spawn stays: the schema needs exactly one
    const gone = selectedObjects().filter((o) => o.kind !== 'spawn');
    applyEdit(gone.map((o) => ({ id: o.id, before: o, after: null })), []);
  };

  const rotateSelected = () => {
    const { map: m, selection: sel, grid: g, snapOn: snap } = live.current;
    if (!m || !sel.size || gesture.current.mode !== 'idle') return;
    const stepPx = snap ? g.step : undefined;
    const diff: Diff = [];
    for (const o of m.objects) {
      if (!sel.has(o.id) || !canRotate(o)) continue;
      const after = rotateObject(o, stepPx);
      if (JSON.stringify(o) !== JSON.stringify(after)) diff.push({ id: o.id, before: o, after });
    }
    applyEdit(diff);
  };

  const paste = (objects: readonly MapObject[]) => {
    const m = live.current.map;
    if (!m || !objects.length) return;
    const copies = cloneObjects(m, objects.filter((o) => o.kind !== 'spawn'), PASTE_OFFSET, PASTE_OFFSET);
    applyEdit(copies.map((o) => ({ id: o.id, before: null, after: o })), copies.map((o) => o.id));
  };

  const startPlacing = (entry: AddEntry) => {
    setAddOpen(false);
    wallChain.current = null;
    placing.current = entry;
    ghost.current = null;
    setTool('place');
  };

  // Export / import (#335): the room as its repo JSON; an import is an unsaved draft, checked like any edit
  const importInput = useRef<HTMLInputElement>(null);
  const exportMap = () => {
    const m = live.current.map;
    if (!m) return;
    const url = URL.createObjectURL(new Blob([stringifyMap(m)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${m.id}.json`;
    a.click();
    // Revoking in the same task can cancel the download in Chromium
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importMap = async (file: File) => {
    const m = live.current.map;
    if (!m) return;
    const issue = (message: string) => setServerIssues([{ roomId: m.id, objectId: '', message }]);
    let raw: unknown;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      issue('import: not JSON');
      return;
    }
    const parsed = MapFile.safeParse(raw);
    if (!parsed.success) {
      setServerIssues(parsed.error.issues.slice(0, 8).map((i) => ({ roomId: m.id, objectId: '', message: `import: ${i.path.join('.') || 'map'}: ${i.message}` })));
      return;
    }
    if (parsed.data.id !== m.id) {
      issue(`import: map id ${parsed.data.id} is not ${m.id}`);
      return;
    }
    setServerIssues([]);
    setSelection(new Set());
    setHist(emptyHistory());
    gesture.current = { mode: 'idle' };
    setMap(parsed.data);
  };

  const publish = async () => {
    const m = live.current.map;
    if (!m) return;
    setPublishing('sending');
    const res = await fetch(`/api/admin/maps/${encodeURIComponent(m.id)}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ map: m, note: note.trim() || undefined }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { version?: number; error?: string; errors?: string[] } | null;
    if (res?.ok && body?.version) {
      setSavedText(stringifyMap(m));
      setRooms((rs) => rs.map((r) => (r.roomId === m.id ? { ...r, liveVersion: body.version! } : r)));
      setServerIssues([]);
      setNote('');
      setPublishing('closed');
      return;
    }
    const errors = body?.errors ?? [body?.error ?? `HTTP ${res?.status ?? 'network error'}`];
    setServerIssues(errors.map((message) => ({ roomId: m.id, objectId: '', message })));
    setPublishing('open');
  };

  /** Room properties (#251). Not in undo history: history holds object edits only. */
  const setRoomProps = (next: MapFile) => {
    const m = live.current.map;
    if (!m) return;
    const resized = next.width !== m.width || next.height !== m.height;
    setMap(next);
    invalidateStaticRoom(m.id);
    if (resized) fitPending.current = true;
  };

  const createRoom = async () => {
    const m = live.current.map;
    if (!creating) return;
    const id = creating.id.trim();
    const cols = ROOM_IDS.map((r) => getRoomDefinition(r).mapPos);
    // A free cell right of the widest row, so the overview shows the room on its own
    const mapPos = { col: Math.max(...cols.map((p) => p.col)) + 1, row: m?.mapPos.row ?? 0 };
    const base: MapFile = creating.from === 'copy' && m
      ? { ...m, id, name: creating.name, mapPos }
      : {
          formatVersion: MAP_FORMAT_VERSION, id, name: creating.name, tagline: '', backdropColor: BLANK_BACKDROP, accentColor: BLANK_ACCENT, mapPos,
          objects: [{ id: 'spawn', kind: 'spawn', x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 }],
        };
    const res = await fetch('/api/admin/maps', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ map: base }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { version?: number; error?: string; errors?: string[] } | null;
    if (!res?.ok || !body?.version) {
      setCreating({ ...creating, error: (body?.errors ?? [body?.error ?? 'Failed']).join('; ') });
      return;
    }
    setRooms((rs) => [...rs, { roomId: id, name: creating.name, liveVersion: body.version! }]);
    setCreating(null);
    setView('room');
    setRoomId(id);
  };

  /** One-node unranked run on the live arena, in the admin's open game tab (#252) */
  const playRoom = async () => {
    const m = live.current.map;
    if (!m) return;
    const res = await fetch(`/api/admin/maps/${encodeURIComponent(m.id)}/play`, { method: 'POST', credentials: 'same-origin' }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { error?: string } | null;
    setPlayNote(res?.ok ? 'Started in game' : (body?.error ?? 'Failed'));
  };

  const nudge = (dx: number, dy: number) => {
    const { map: m, selection: sel } = live.current;
    if (!m || !sel.size || gesture.current.mode !== 'idle') return;
    const marked = new Map(m.objects.filter((o) => sel.has(o.id)).map((o) => [o.id, o] as const));
    const next = new Map([...marked].map(([id, o]) => [id, translate(o, dx, dy)] as const));
    const after = { ...m, objects: m.objects.map((o) => next.get(o.id) ?? o) };
    setMap(after);
    setHist((h) => commit(h, diffFrom(marked, after)));
    invalidateStaticRoom(m.id);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        // A grabbed route node of the selected NPC goes first (#363); the NPC itself on the next press
        const an = activeNode.current;
        const { map: m, selection: sel } = live.current;
        const npc = an && sel.size === 1 && sel.has(an.id) ? m?.objects.find((o) => o.id === an.id) : undefined;
        activeNode.current = null;
        if (npc?.kind === 'npc' && an!.index < npc.waypoints.length) {
          applyEdit([{ id: npc.id, before: npc, after: removeWaypoint(npc, an!.index) }], [npc.id]);
          return;
        }
        deleteSelected();
        return;
      }
      if (mod && (e.key === 'c' || e.key === 'C')) {
        clipboard.current = selectedObjects();
        return;
      }
      if (mod && (e.key === 'v' || e.key === 'V')) {
        e.preventDefault();
        paste(clipboard.current);
        return;
      }
      if (mod && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        paste(selectedObjects());
        return;
      }
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (mod && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        step(e.shiftKey ? 'redo' : 'undo');
      } else if (mod && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        step('redo');
      } else if (arrows[e.key]) {
        e.preventDefault();
        const [ax, ay] = arrows[e.key]!;
        const d = e.shiftKey ? live.current.grid.step : 1;
        nudge(ax * d, ay * d);
      } else if (!mod && !e.altKey && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        rotateSelected();
      } else if (e.shiftKey && !mod && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        setAddOpen(true);
      } else if (e.key === 'f' || e.key === 'F') fit();
      else if (e.key === '+' || e.key === '=' || e.key === '-') {
        camRef.current = zoomAt(camRef.current, canvas.clientWidth / 2, canvas.clientHeight / 2, e.key !== '-');
        setZoomLabel(Math.round(camRef.current.zoom * 100));
      } else if (e.key === 'Escape') {
        if (wallChain.current) wallChain.current = null;
        else if (live.current.tool !== 'select') setTool('select');
        else if (gesture.current.mode === 'idle') setSelection(new Set());
        else endGesture(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // step, nudge and endGesture read state through `live`
  }, [fit]);

  const screenPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { sx: e.clientX - r.left, sy: e.clientY - r.top };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { map: m, visible: v, locked: lk, selection: sel } = live.current;
    if (!m || gesture.current.mode !== 'idle') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { sx, sy } = screenPoint(e);
    const cam = camRef.current;
    // Middle or right drag pans
    if (e.button !== 0) {
      gesture.current = { mode: 'panning', sx: e.clientX, sy: e.clientY, cam };
      return;
    }
    const w = toWorld(cam, sx, sy);
    if (live.current.tool === 'place' && placing.current) {
      const gr = live.current.snapOn && !(e.ctrlKey || e.metaKey) ? live.current.grid : null;
      const o = placing.current.create(m, gr ? snapValue(w.x, gr) : w.x, gr ? snapValue(w.y, gr) : w.y);
      setVisible((vv) => (vv.has(layerOf(o)) ? vv : new Set([...vv, layerOf(o)])));
      applyEdit([{ id: o.id, before: null, after: o }], [o.id]);
      pushRecent(placing.current.id);
      // Shift+click keeps placing
      if (!e.shiftKey) setTool('select');
      return;
    }
    if (live.current.tool === 'probe') return;
    if (live.current.tool === 'wall') {
      // Click adds a chain point; each step becomes one wall (obstacle-rect); double-click or Esc ends the chain
      const gr = live.current.snapOn && !(e.ctrlKey || e.metaKey) ? live.current.grid : null;
      const p = gr ? { x: snapValue(w.x, gr), y: snapValue(w.y, gr) } : w;
      const prev = wallChain.current;
      const seg = prev ? wallSegment(prev.x, prev.y, p.x, p.y) : null;
      if (prev && seg) {
        const o: MapObject = { id: freeId(m, 'wall'), kind: 'obstacle-rect', ...seg.rect };
        setVisible((vv) => (vv.has('obstacles') ? vv : new Set([...vv, 'obstacles'])));
        applyEdit([{ id: o.id, before: null, after: o }], [o.id]);
        wallChain.current = seg.end;
      } else if (!prev) wallChain.current = p;
      return;
    }
    const layers = editable(v, lk);
    const only = sel.size === 1 ? m.objects.find((o) => sel.has(o.id)) : undefined;
    // Alt+click on a selected NPC's route segment inserts a node there (#363); elsewhere Alt+click still cycles the stack
    if (e.altKey && only?.kind === 'npc' && layers.has(layerOf(only))) {
      const gr = live.current.snapOn && !(e.ctrlKey || e.metaKey) ? live.current.grid : null;
      const added = insertWaypointAt(only, gr ? snapValue(w.x, gr) : w.x, gr ? snapValue(w.y, gr) : w.y, HIT_PX / cam.zoom);
      if (added) {
        applyEdit([{ id: only.id, before: only, after: added.npc }], [only.id]);
        activeNode.current = { id: only.id, index: added.index };
        return;
      }
    }
    // A handle of the single selected object starts a resize
    if (only) {
      {
        // Nearest handle wins: on thin objects several sit inside the tolerance
        const tol = HANDLE_PX / cam.zoom;
        let best: { h: Handle; d: number } | null = null;
        for (const h of handlesFor(only)) {
          const p = handlePoint(only, h);
          const d = Math.max(Math.abs(p.x - w.x), Math.abs(p.y - w.y));
          if (d <= tol && (!best || d < best.d)) best = { h, d };
        }
        if (best) {
          gesture.current = { mode: 'resizing', handle: best.h, marked: new Map([[only.id, only]]) };
          activeNode.current = best.h.startsWith('wp') ? { id: only.id, index: Number(best.h.slice(2)) } : null;
          return;
        }
      }
    }
    const hits = hitAll(m.objects, w.x, w.y, layers, HIT_PX / cam.zoom);
    if (!hits.length) {
      gesture.current = { mode: 'marquee', wx: w.x, wy: w.y, box: null, additive: e.shiftKey };
      return;
    }
    // Alt+click on the same stack steps to the next object under the cursor
    const key = hits.map((o) => o.id).join('|');
    let hit = hits[0]!;
    if (e.altKey) {
      altCycle.current = { key, index: altCycle.current.key === key ? (altCycle.current.index + 1) % hits.length : 1 % hits.length };
      hit = hits[altCycle.current.index]!;
    } else altCycle.current = { key: '', index: 0 };
    if (e.shiftKey) {
      const next = new Set(sel);
      if (next.has(hit.id)) next.delete(hit.id);
      else next.add(hit.id);
      setSelection(next);
    } else if (!sel.has(hit.id)) setSelection(new Set([hit.id]));
    gesture.current = { mode: 'pointing', sx, sy, wx: w.x, wy: w.y };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    const { map: m, visible: v, selection: sel, grid: gr, snapOn: snap } = live.current;
    if (live.current.tool !== 'select') {
      const { sx: px, sy: py } = screenPoint(e);
      pointerWorld.current = toWorld(camRef.current, px, py);
      if (live.current.tool === 'place' && placing.current && m) {
        const pw = pointerWorld.current;
        const snapGrid = snap && !(e.ctrlKey || e.metaKey) ? gr : null;
        ghost.current = placing.current.create(m, snapGrid ? snapValue(pw.x, snapGrid) : pw.x, snapGrid ? snapValue(pw.y, snapGrid) : pw.y);
      }
    }
    if (!m || g.mode === 'idle') return;
    const cam = camRef.current;
    if (g.mode === 'panning') {
      camRef.current = { ...g.cam, x: g.cam.x - (e.clientX - g.sx) / g.cam.zoom, y: g.cam.y - (e.clientY - g.sy) / g.cam.zoom };
      return;
    }
    const { sx, sy } = screenPoint(e);
    const w = toWorld(cam, sx, sy);
    const free = e.ctrlKey || e.metaKey || !snap;
    if (g.mode === 'pointing') {
      if (Math.hypot(sx - g.sx, sy - g.sy) < DRAG_PX || !sel.size) return;
      gesture.current = {
        mode: 'translating',
        wx: g.wx,
        wy: g.wy,
        marked: new Map(m.objects.filter((o) => sel.has(o.id)).map((o) => [o.id, o] as const)),
      };
      return;
    }
    if (g.mode === 'translating') {
      const dx = w.x - g.wx;
      const dy = w.y - g.wy;
      const start = unionBounds([...g.marked.values()].map(objectBounds));
      const moved = { ...start, x: start.x + dx, y: start.y + dy };
      const others = m.objects.filter((o) => !g.marked.has(o.id) && v.has(layerOf(o))).map(objectBounds);
      const snapped = free ? { dx: 0, dy: 0, guides: [] } : snapMove(moved, others, gr, GUIDE_PX / cam.zoom);
      overlay.current.guides = snapped.guides;
      const tx = dx + snapped.dx;
      const ty = dy + snapped.dy;
      setObjects(new Map([...g.marked].map(([id, o]) => [id, translate(o, tx, ty)] as const)));
      return;
    }
    if (g.mode === 'resizing') {
      const [id, o] = [...g.marked][0]!;
      const px = free ? w.x : snapValue(w.x, gr);
      const py = free ? w.y : snapValue(w.y, gr);
      setObjects(new Map([[id, resize(o, g.handle, px, py)]]));
      return;
    }
    if (g.mode === 'marquee') {
      g.box = { x: Math.min(g.wx, w.x), y: Math.min(g.wy, w.y), width: Math.abs(w.x - g.wx), height: Math.abs(w.y - g.wy) };
      overlay.current.marquee = g.box;
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    const { map: m, visible: v, locked: lk, selection: sel } = live.current;
    const only = sel.size === 1 && m ? m.objects.find((o) => sel.has(o.id)) : undefined;
    // A click (no drag) on empty floor with an NPC selected appends a route node (#363); Esc deselects
    const clicked = g.mode === 'marquee' && (!g.box || Math.max(g.box.width, g.box.height) < DRAG_PX / camRef.current.zoom);
    if (g.mode === 'marquee' && clicked && !g.additive && only?.kind === 'npc' && editable(v, lk).has(layerOf(only))) {
      const snap = live.current.snapOn && !(e.ctrlKey || e.metaKey) ? live.current.grid : null;
      const { npc, index } = appendWaypoint(only, snap ? snapValue(g.wx, snap) : g.wx, snap ? snapValue(g.wy, snap) : g.wy);
      endGesture(false);
      applyEdit([{ id: only.id, before: only, after: npc }], [only.id]);
      activeNode.current = { id: only.id, index };
      return;
    }
    if (g.mode === 'marquee' && m) {
      const layers = editable(v, lk);
      const inside = g.box ? m.objects.filter((o) => layers.has(layerOf(o)) && intersects(objectBounds(o), g.box!)).map((o) => o.id) : [];
      setSelection(new Set([...(g.additive ? sel : []), ...inside]));
    }
    endGesture(false);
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

  const selected = map && selection.size === 1 ? (map.objects.find((o) => selection.has(o.id)) ?? null) : null;
  return (
    <div className="flex h-screen w-full bg-slate-950 font-sans text-slate-100">
      <aside className="flex w-52 shrink-0 flex-col gap-4 overflow-y-auto border-r border-white/10 p-3">
        <a href="/admin" className="flex items-center gap-2 text-sm font-extrabold">
          <Shield className="h-4 w-4 text-emerald-300" /> Maps
        </a>
        <div className="flex gap-1 text-xs">
          <button type="button" aria-pressed={view === 'world'} onClick={() => setView((v) => (v === 'world' ? 'room' : 'world'))} className={`flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 py-1 ${view === 'world' ? 'bg-white/15 text-white' : 'text-slate-300 hover:bg-white/5'}`}>
            <Globe className="h-3 w-3" /> World
          </button>
          <button type="button" aria-expanded={creating !== null} onClick={() => setCreating((c) => (c ? null : { id: '', name: '', from: 'blank', error: '' }))} className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg px-2 py-1 text-slate-300 hover:bg-white/5">
            <Plus className="h-3 w-3" /> Room
          </button>
        </div>
        {creating && (
          <form
            aria-label="New room"
            className="flex flex-col gap-1 rounded-lg bg-white/5 p-2 text-xs"
            onSubmit={(e) => {
              e.preventDefault();
              void createRoom();
            }}
          >
            <input autoFocus aria-label="Room id" placeholder="id" title="a-z, 0-9, -" aria-invalid={creating.id !== '' && !NEW_ROOM_ID.test(creating.id)} value={creating.id} onChange={(e) => setCreating({ ...creating, id: e.target.value.toLowerCase() })} className="rounded bg-black/40 px-1.5 py-0.5 font-mono outline-none aria-[invalid=true]:ring-1 aria-[invalid=true]:ring-red-400" />
            <input aria-label="Room name" placeholder="Name" value={creating.name} onChange={(e) => setCreating({ ...creating, name: e.target.value })} className="rounded bg-black/40 px-1.5 py-0.5 outline-none" />
            <select aria-label="Start from" value={creating.from} onChange={(e) => setCreating({ ...creating, from: e.target.value as 'blank' | 'copy' })} className="rounded bg-black/40 px-1 py-0.5">
              <option value="blank">Blank</option>
              {map && <option value="copy">Copy of {map.name}</option>}
            </select>
            {creating.error && <p className="text-[11px] text-red-300">{creating.error}</p>}
            <button type="submit" disabled={!NEW_ROOM_ID.test(creating.id) || !creating.name} className="cursor-pointer rounded-lg bg-emerald-500 px-2 py-1 font-bold text-slate-950 disabled:cursor-default disabled:opacity-40">Create</button>
          </form>
        )}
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
                    onClick={() => {
                      setRoomId(r.roomId);
                      setView('room');
                    }}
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
          className="block h-full w-full cursor-crosshair"
          aria-label="Map canvas"
          onPointerDown={onPointerDown}
            onDoubleClick={() => (wallChain.current = null)}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => endGesture(true)}
          onContextMenu={(e) => e.preventDefault()}
        />
        {view === 'world' && (
          <div className="absolute inset-0 z-10 bg-slate-950 p-6">
            <WorldOverview
              current={roomId}
              onOpen={(id) => {
                setRoomId(id);
                setView('room');
              }}
            />
          </div>
        )}
        {picking && selected?.kind === 'portal' && (
          <ArrivalPicker
            roomId={selected.targetRoomId}
            x={selected.spawnX}
            y={selected.spawnY}
            onClose={() => setPicking(false)}
            onPick={(x, y) => {
              applyEdit([{ id: selected.id, before: selected, after: { ...selected, spawnX: x, spawnY: y } }]);
              setPicking(false);
            }}
          />
        )}
        <div className="absolute left-3 top-3 flex items-center gap-1 rounded-xl bg-slate-900/85 p-1 text-xs">
          {LAYERS.map((l) => {
            const on = visible.has(l.id);
            const isLocked = locked.has(l.id);
            const toggle = (set: typeof setVisible, has: boolean) =>
              set((prev) => {
                const next = new Set(prev);
                if (has) next.delete(l.id);
                else next.add(l.id);
                return next;
              });
            return (
              <span key={l.id} className="flex items-center">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle(setVisible, on)}
                className={`flex cursor-pointer items-center gap-1 rounded-lg py-1 pl-2 pr-1 ${on ? 'text-white' : 'text-slate-500'}`}
              >
                {on ? <Eye className="h-3 w-3" style={{ color: l.color }} /> : <EyeOff className="h-3 w-3" />}
                {l.label}
              </button>
              <button
                type="button"
                aria-pressed={isLocked}
                aria-label={`Lock ${l.label}`}
                onClick={() => toggle(setLocked, isLocked)}
                className={`cursor-pointer rounded p-1 ${isLocked ? 'text-amber-300' : 'text-slate-600 hover:text-slate-300'}`}
              >
                {isLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              </button>
              </span>
            );
          })}
        </div>
        <div className="absolute bottom-3 right-3 flex items-end gap-1 text-xs">
          {map && isArena(map.id) && (
            <div className="flex items-center gap-1">
              {playNote && <span className="rounded-lg bg-slate-900/85 px-2 py-1.5 text-slate-300" role="status">{playNote}</span>}
              <button
                type="button"
                disabled={dirty}
                onClick={() => void playRoom()}
                title={dirty ? 'Publish first' : 'Play room (unranked)'}
                className="flex cursor-pointer items-center gap-1 rounded-xl bg-slate-900/85 px-3 py-1.5 font-bold hover:bg-slate-800 disabled:cursor-default disabled:text-slate-500"
              >
                <Play className="h-3.5 w-3.5" /> Play
              </button>
            </div>
          )}
          <div className="relative">
            <button type="button" aria-haspopup="dialog" title="Add (Shift+A)" onClick={() => setAddOpen(true)} className="flex cursor-pointer items-center gap-1 rounded-xl bg-slate-900/85 px-3 py-1.5 font-bold hover:bg-slate-800">
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
            {addOpen && <AddModal onPick={startPlacing} onClose={() => setAddOpen(false)} />}
          </div>
          <div className="flex flex-col-reverse items-end gap-1">
            <button
              type="button"
              disabled={!dirty || blockingIssues.length > 0 || publishing === 'sending' || Boolean(map && isRuntimeRoomId(map.id))}
              onClick={() => setPublishing((v) => (v === 'closed' ? 'open' : 'closed'))}
              title={map && isRuntimeRoomId(map.id) ? 'Repo file: use Export' : blockingIssues.length ? 'Fix problems first' : dirty ? 'Publish live' : 'No changes'}
              className="flex cursor-pointer items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1.5 font-extrabold text-slate-950 hover:bg-emerald-400 disabled:cursor-default disabled:bg-slate-700 disabled:text-slate-400"
            >
              <Upload className="h-3.5 w-3.5" /> Publish
            </button>
            {publishing !== 'closed' && (
              <form
                className="flex items-center gap-1 rounded-xl bg-slate-900/95 p-1 ring-1 ring-white/10"
                onSubmit={(e) => {
                  e.preventDefault();
                  void publish();
                }}
              >
                <input autoFocus aria-label="Publish note" placeholder="Note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} className="w-48 rounded bg-black/40 px-2 py-1 text-slate-100 outline-none" />
                <button type="submit" disabled={publishing === 'sending'} className="cursor-pointer rounded-lg bg-emerald-500 px-2 py-1 font-bold text-slate-950 disabled:opacity-50">
                  {publishing === 'sending' ? '…' : 'Go live'}
                </button>
              </form>
            )}
          </div>
        </div>
        <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-xl bg-slate-900/85 p-1 text-xs">
          <button type="button" onClick={fit} className="flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 hover:bg-white/10" title="Fit (F)">
            <Maximize className="h-3 w-3" /> Fit
          </button>
          <span className="px-2 tabular-nums text-slate-400">{zoomLabel}%</span>
          <span className="mx-1 h-4 w-px bg-white/10" />
          <button type="button" onClick={() => step('undo')} disabled={!hist.past.length} aria-label="Undo" title="Undo (Ctrl+Z)" className="cursor-pointer rounded-lg p-1.5 hover:bg-white/10 disabled:cursor-default disabled:opacity-30">
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => step('redo')} disabled={!hist.future.length} aria-label="Redo" title="Redo (Ctrl+Shift+Z)" className="cursor-pointer rounded-lg p-1.5 hover:bg-white/10 disabled:cursor-default disabled:opacity-30">
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <span className="mx-1 h-4 w-px bg-white/10" />
          <button type="button" aria-pressed={snapOn} onClick={() => setSnapOn((v) => !v)} title="Snap (hold Ctrl for free)" className={`flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 ${snapOn ? 'text-pink-300' : 'text-slate-500'}`}>
            <Magnet className="h-3 w-3" /> Snap
          </button>
          <span className="mx-1 h-4 w-px bg-white/10" />
          {(['wall', 'probe'] as const).map((t) => (
            <button key={t} type="button" aria-pressed={tool === t} onClick={() => { wallChain.current = null; setTool((cur) => (cur === t ? 'select' : t)); }} title={t === 'wall' ? 'Wall (click points, Esc ends)' : 'Probe sight'} className={`flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 capitalize ${tool === t ? 'text-amber-300' : 'text-slate-500'}`}>
              {t === 'wall' ? <BrickWall className="h-3 w-3" /> : <Eye className="h-3 w-3" />} {t}
            </button>
          ))}
          <button type="button" aria-pressed={fogOn} onClick={() => setFogOn((v) => !v)} title="Fog preview" className={`flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 ${fogOn ? 'text-sky-300' : 'text-slate-500'}`}>
            <CloudFog className="h-3 w-3" /> Fog
          </button>
          <button type="button" aria-pressed={doorsOcclude} onClick={() => setDoorsOcclude((v) => !v)} title="Doors block sight" className={`flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 ${doorsOcclude ? 'text-amber-300' : 'text-slate-500'}`}>
            {doorsOcclude ? <DoorClosed className="h-3 w-3" /> : <DoorOpen className="h-3 w-3" />} Doors
          </button>
          <button type="button" aria-pressed={heatmapOn} onClick={() => setHeatmapOn((v) => !v)} title="Hidden-area heatmap" className={`flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 ${heatmapOn ? 'text-rose-300' : 'text-slate-500'}`}>
            <Flame className="h-3 w-3" /> Heatmap
          </button>
          <label className="flex items-center gap-1 text-slate-400">
            Grid
            <input type="number" min={1} max={200} value={grid.step} aria-label="Grid step"
              onChange={(e) => setGrid((g) => ({ ...g, step: Math.min(200, Math.max(1, Number(e.target.value) || 1)) }))}
              className="w-12 rounded bg-black/40 px-1 py-0.5 text-slate-100" />
          </label>
          <label className="flex items-center gap-1 text-slate-400">
            Offset
            <input type="number" min={0} max={199} value={grid.offset} aria-label="Grid offset"
              onChange={(e) => setGrid((g) => ({ ...g, offset: Math.max(0, Number(e.target.value) || 0) }))}
              className="w-12 rounded bg-black/40 px-1 py-0.5 text-slate-100" />
          </label>
        </div>
      </main>

      <aside className="w-64 shrink-0 overflow-y-auto border-l border-white/10 p-3">
        <h2 className="mb-2 flex items-center justify-between text-xs font-extrabold">
          {selected ? selected.kind : selection.size > 1 ? `${selection.size} selected` : (map?.name ?? '')}
          {selection.size > 0 && (
            <button type="button" aria-label="Delete" title="Delete (Del)" onClick={deleteSelected} className="cursor-pointer rounded p-1 text-slate-400 hover:bg-white/10 hover:text-red-300">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </h2>
        {map && selected && (
          <Inspector
            key={selected.id}
            object={selected}
            onChange={(after) => applyEdit([{ id: selected.id, before: selected, after }], [after.id])}
            onRotate={rotateSelected}
          />
        )}
        {selected?.kind === 'portal' && (
          <button type="button" onClick={() => setPicking(true)} className="mt-2 flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg bg-violet-500/20 px-2 py-1 text-xs font-bold text-violet-200 hover:bg-violet-500/30">
            <Crosshair className="h-3 w-3" /> Pick arrival
          </button>
        )}
        {map && !selected && selection.size === 0 && (
          <div className="flex flex-col gap-3">
            <RoomSummary map={map} />
            <div className="flex gap-1 text-xs">
              <button type="button" title="Export JSON" onClick={exportMap} className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg bg-white/5 px-2 py-1 font-bold text-slate-200 hover:bg-white/10">
                <Download className="h-3 w-3" /> Export
              </button>
              <button type="button" title="Import JSON as a draft" onClick={() => importInput.current?.click()} className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg bg-white/5 px-2 py-1 font-bold text-slate-200 hover:bg-white/10">
                <FileUp className="h-3 w-3" /> Import
              </button>
              <input
                ref={importInput}
                type="file"
                accept=".json,application/json"
                aria-label="Import file"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void importMap(f);
                }}
              />
            </div>
            <FieldsForm key={map.id} value={map} shape={ROOM_SHAPE} schema={MapFile} skip={ROOM_SKIP} onChange={setRoomProps} data-room-form />
          </div>
        )}
        {[...serverIssues, ...issues].length > 0 && (
          <section className="mt-4 border-t border-white/10 pt-3" aria-label="Problems" data-map-problems>
            <h3 className="mb-1 flex items-center gap-1 text-xs font-extrabold text-red-300">
              <AlertTriangle className="h-3.5 w-3.5" /> {serverIssues.length + issues.length} problems
            </h3>
            <ul className="flex flex-col gap-0.5">
              {[...serverIssues, ...issues].map((i, k) => (
                <li key={k}>
                  <button
                    type="button"
                    onClick={() => map?.objects.some((o) => o.id === i.objectId) && i.roomId === map.id && setSelection(new Set([i.objectId]))}
                    className="w-full cursor-pointer rounded px-1.5 py-0.5 text-left text-[11px] text-slate-300 hover:bg-white/5"
                  >
                    {i.roomId !== map?.id && <span className="text-slate-500">{i.roomId}/</span>}
                    {i.objectId && <span className={`font-mono ${i.severity === 'warning' ? 'text-amber-200' : 'text-red-200'}`}>{i.objectId}</span>} {i.message}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </aside>
    </div>
  );
}
