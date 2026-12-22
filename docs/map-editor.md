# Map Editor: Research and Plan

Context for building the WYSIWYG map editor (epic #243). Research of 2026-12-21: 8 passes over GameMaker, Tiled, LDtk, Godot/Construct, RPG Maker/Ogmo, in-browser editor architecture, map data pipelines and dungeon room templates. Sourced notes per topic: `map-editor-research/`.

## 1. Owner decisions (2026-12-21)

- **Who edits:** admins (the `isAdmin` user-id list), on the live server. Later: an `editor` role.
- **Decor:** convert all hand-drawn decor to placeable data. Adding a new decor kind must be easy.
- **Engine:** our own in-browser editor. It reuses the game renderer, so the map looks as it does in game.

## 2. Where we are

| Data | Today | Location |
|---|---|---|
| Rooms (7 plaza, 18 dungeon arenas, club lounge) | TS literals, `RoomDefinition` | `shared/world.ts` |
| Size, zones, obstacles, portals, props | typed fields, no ids on some, no schema | `shared/world.ts` |
| Arena markers (player spawns, enemy zones, exit gates, packs, lights, cracked wall) | `ArenaLayout` | `shared/world.ts` |
| Decor | 12 hand-written `draw*Static` routines (plus animated ones) in a 6,066-line file | `client/world/drawPlaza.ts` |
| Room links | `PortalDefinition.targetRoomId` + raw spawn x/y; atlas `mapPos` | `shared/world.ts` |
| Tests | 22 test files hard-code coordinates | `tests/` |

The server uses room data for collision, spawns, portals and dungeon runs. Any edit is a gameplay change, so it needs validation at the trust boundary.

## 3. What the research agrees on

- **Not Tiled or LDtk as the tool.** Neither can draw our canvas decor; designers would see grey boxes. Copy their data model instead.
- **One JSON file per room**, `formatVersion`, stable string id on every object, fixed key order, defaults omitted. (Research says sort by id; our object order carries meaning, see section 4.) Small, mergeable diffs (LDtk separate level files, Godot `.tscn`, BeamNG, Unreal one file per actor).
- **One zod schema per object kind** drives load validation, the inspector form and the TS types (Godot `@export`, GameMaker variable definitions, LDtk typed fields with ranges).
- **References by id.** A portal stores `{targetRoom, targetSpawnId}`. The editor picks the target spawn by clicking on a preview of the target room (RPG Maker Transfer Player).
- **Invariant checks, not coordinate tests:** spawns outside obstacles, portals and NPCs reachable from the entry, portal targets exist, ids unique, objects in bounds. Run in the editor (warning icons) and in `npm test` (Unreal data validation, Basement Renovator).
- **Editor architecture** (tldraw, Excalidraw, Tiled):
  - All edits through one `apply(diff)` choke point with before/after per object id. Pointer-down sets a mark, pointer-up squashes, Esc bails. Selection and camera stay out of history.
  - Select tool as a state machine: idle, pointing, translating, resizing, marquee. Drag threshold. Alt+click cycles stacked hits.
  - Two canvases: game renderer for the map (redraw on change), overlay for handles, guides and gameplay markers (every frame).
  - Screen-space constants (handle size, hit tolerance, 8 px snap) divided by zoom. Grid snap on, modifier for free placement, arrows nudge.
- **Editor-only overlays** with per-layer toggles: spawn rects, trigger zones, interact radii, light radii, portal arrows (Godot `@tool`, GameMaker paths).
- **Templates with overrides** (Godot prefabs, Tiled templates, Ogmo): instances store only changed fields; a revert dot per overridden field. Later phase.
- **Dungeon templates** keep geometry and markers only; encounter tables fill them (Hades, Gungeon). We already split this. Add "play this room" (Isaac InstaPreview) and a seeded batch-stats script (Path of Exile).
- **Live edits:** studios ship geometry as reviewed content, not live config. Our choice (admins edit live) needs: validation before publish, version history with revert, an audit log, and a way to bring live edits back into the repo so tests and deploys keep them.

## 4. Design

### Data
- `shared/maps/<roomId>.json` (built in #245): room fields, then a flat `objects[]`, one object per line. Kinds: `spawn`, `zone`, `obstacle-circle`, `obstacle-rect`, `portal`, `prop`, `player-spawn`, `enemy-zone`, `exit-gate`, `pack`, `light`, `merchant`, `cracked-wall`.
- Objects keep authored order, not id order: exit gate i is door i, packs are waves in order, enemy zones feed seeded picks. The editor must preserve order and expose it where it matters.
- `shared/mapSchema.ts`: zod schema (strict, unique ids, one spawn), `stringifyMap` (canonical text, checked by a test), `toRoomDefinition`. A `migrate` chain comes with format version 2.
- `shared/maps/index.ts` lists every file; a test fails if a file or a room id is missing.
- Loader builds the same `RoomDefinition` objects as before, so #245 changes no behaviour.
- Not yet: portals still store target spawn x/y; spawn references by id come with the portal picker (#251).

### Decor as data
- `client/world/decor/`: one file per decor kind, `{ kind, schema, bounds(params), draw(ctx, x, y, params, time) }`, registered in one index. Adding a kind = one file + one registry line.
- Static decor draws into the existing cached static canvas; animated decor draws per frame. Draw code stays allocation-free.
- Hand-drawn routines are split into decor kinds room by room. A screenshot diff per room checks the result matches before/after.

### Save and publish (admins, live)
- Admin `PUT /api/admin/maps/:roomId` with the full map JSON. Server: zod parse, invariants, then store a new version in `map_versions` (room id, version, json, author, created_at).
- Published version overrides the repo baseline at load. Rooms reload in place (players stay; out-of-bounds players move to the default spawn).
- History list with revert. Audit log entry per publish.
- Repo sync: `npm run maps:pull` downloads published versions into `shared/maps/` for a PR, so tests and fresh deploys carry them. A baseline newer in the repo than in the DB wins after deploy.
- Dev: the same endpoint also writes `shared/maps/<roomId>.json` directly.

### Editor UI
- Admin-only route. Left: room list (tree is organizational only) and layers (visible/lock). Centre: canvas. Right: inspector. Top: tools, snap, undo/redo, publish. Labels 1–3 words (AGENTS.md).
- Layers map to object arrays: zones, obstacles, portals, props, spawns, arena markers, decor.

## 5. Phases

1. #245 Maps to JSON with schema and stable ids; no behaviour change.
2. #246 Map invariants in `npm test`; tests look objects up by id.
3. #247 Map store: versions, publish, live room reload, history, audit, repo pull.
4. #248 Editor shell: route, renderer + overlay, camera, layers, room list.
5. #249 Select, move, resize, snap, nudge, multi-select, undo/redo.
6. #250 Inspector from schema; add, delete, duplicate; object palette.
7. #251 Room links and size: portal target picker, world overview with link arrows, new room, resize with shrink warning.
8. #252 Dungeon arenas: arena markers, validation overlay, play this room.
9. #253 Decor registry and the first decor kinds.
10. #254 Convert decor: plaza rooms, then dungeon arenas and club lounge.
11. #255 Editor role.
12. #256 Later: templates with overrides, copy/paste across rooms, batch seed stats.
