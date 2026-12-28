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
- `shared/maps/<roomId>.json` (built in #245): room fields, then a flat `objects[]`, one object per line. Kinds: `spawn`, `zone`, `obstacle-circle`, `obstacle-rect`, `portal`, `prop`, `player-spawn`, `enemy-zone`, `exit-gate`, `pack`, `light`, `merchant`, `cracked-wall`, `npc` (#267: id is the NPC id, with facing and patrol waypoints; #361/#362: `patrol`, `pauseMs`, `idleFacings`, per-node `waitMs`; #364: `name`, `avatarId`, `statusText`, chatter `lines`, `emotes`, optional room `welcomeLine`; #365: optional `errand` (id fixed once shipped, reward capped by `tuning.world.errandRewardMaxSunbeams`)), `mob-spawn` (#267: id is the spawn id, `enemyId` keys `ENEMY_DEFS`).
- Objects keep authored order, not id order: exit gate i is door i, packs are waves in order, enemy zones feed seeded picks. The editor must preserve order and expose it where it matters.
- `shared/mapSchema.ts`: zod schema (strict, unique ids, one spawn), `stringifyMap` (canonical text, checked by a test), `toRoomDefinition`. A `migrate` chain comes with format version 2.
- `shared/maps/index.ts` lists every file; a test fails if a file or a room id is missing.
- Loader builds the same `RoomDefinition` objects as before, so #245 changes no behaviour.
- Not yet: portals still store target spawn x/y; spawn references by id come with the portal picker (#251).

### Decor as data
- `client/world/decor/`: one file per decor kind, `{ kind, schema, bounds(params), draw(ctx, x, y, params, time) }`, registered in one index. Adding a kind = one file + one registry line.
- Static decor draws into the existing cached static canvas; animated decor draws per frame. Draw code stays allocation-free.
- Hand-drawn routines are split into decor kinds room by room. A screenshot diff per room checks the result matches before/after.

Built in #253. Map object: `{ "id", "kind": "decor", "decorKind", "x", "y", "params": { ... } }`. The map schema checks `params` against the kind; an unknown kind fails the file.

How to add a decor kind (example: `rock`):
1. `shared/decor.ts`: add `rock: spec({ schema: z.object({ radius: n.min(8).max(80) }).strict(), defaults: { radius: 20 }, collider: (p) => ({ kind: 'circle', dx: 0, dy: 0, radius: p.radius }) })`. Leave `collider` out for walkable decor. The server and lint read this half.
2. `client/world/decor/rock.ts`: export `rock: DecorDraw<'rock'>` with `label`, `bounds(p)` relative to (x, y), `draw(ctx, x, y, p)` (once, into the room's cached layer) and optionally `animate(ctx, x, y, p, time)` (every frame, on top). Neither may allocate: no arrays, objects or template strings per call.
3. `client/world/decor/index.ts`: add `rock,` to `DECOR_DRAW`.
4. `npm test`: `tests/decor.test.ts` checks that every kind has a draw file, valid defaults, bounds and a collider inside them, and that it draws.

The editor picks it up: Add menu thumbnail (the kind's own draw), params form from the schema, collider outline in the overlay.
Notes:
- Colliders join `obstacles` under the decor's id, so movement, walk grids and lint see them.
- Decor draws in the ground layer, under avatars. Y-sorting is not built.
- First kinds: lantern (animated), tree (trunk collider), bench (decor only; a sittable bench is a `seat` prop), flower bed, fence.

Converted in #254 (one PR per room; screenshot diff of the ground layer before and after):
- Lantern Grove: `glade`, `stone-ring`, `stepping-stone`, `grove-pillar` (collider, animated glow). The eight pillar obstacles became pillar decor with the same ids. Moss, ferns and fireflies stay in the room routine as background; waystones stay drawn from their landmark props.
- Sunbeam Plaza: `path-segment`, `cobble-circle`, `wood-deck`, `awning-counter` (collider, fairy lights), `bistro-table` (collider), `tint-rect`, `garden-bench`, `petal-cluster`, `cedar-planter`, `campfire` (collider, glow), `log-seat`, `arcade-carpet`, `arcade-cabinet` (screen glow), `fountain` (collider, ripples, wish glint), `sakura-tree` (trunk collider, swaying canopy). Obstacles owned by decor keep their ids. Grass, dots and border stay in the room routine. The arcade row collider stays an `obstacle-rect`.
- Rooftop Lounge: `reflection-pool`, `dj-console` (equaliser), `skyline-sofa`, `neon-bar`, `telescope`, all with colliders; zone tints and walkways are `tint-rect`. Sky, deck, grid and stars stay in the room routine.
- Cozy Library: `reading-rug`, `fireplace` (hearth glow), `bookshelf`, `study-desk`, `tea-counter`, `museum-case`; all but the rug have colliders. Floor, planks and walls stay in the room routine.
- Harbor Boardwalk: `lighthouse` (rotating beam), `crates`, `tide-bell`, `mooring` (water ripples); the pier bench reuses `garden-bench`, which got colour params. Sea, deck, planks and wave glints stay in the room routine; the water edge stays an `obstacle-rect`.
- Lantern Market: `market-stall`, `vend-mat`, `notice-board`, `lantern-tree` (orbiting lanterns); the medallion and the tree bench are `tint-rect` (a radius of half the size draws a circle). Cobbles and the brick border stay in the room routine.
- Whispering Meadow: `curve-path`, `picnic-blanket`, `pond`, `boulder`, `wildflower-scatter`, `wildflower-patch` (glow, fireflies), `willow` (swaying canopy); the planter reuses `cedar-planter`. Grass and border stay in the room routine.
- Sunken Crypt hub and the 8 crypt arenas: `crypt-pillar` (cyan halo), `rune-well` (`spin` turns the violet arc), `rubble-block`, all with colliders. The arena drawer no longer guesses art from obstacle shape and size. Shell, floor markings and motes stay in the room routine.
- Eclipse Sanctum hub and the 8 sanctum arenas: `obelisk` (pedestal cached, crystal floats per frame), `obsidian-slab`, and `rune-well` with `spin: false`. Shell, dais, rings and dust stay in the room routine.
- Club Lounge: `club-side-table` (collider), `armchair`, `pouf`, `club-jukebox`. The wall shell (windows, plaques), the hearth and the centre rug stay in the room routine: the hearth fire and the rug follow club state and mark the decor slots.
- A kind's `draw`/`animate` must leave `globalAlpha` at 1: the decor test checks every kind.

### Save and publish (admins, live)
Built in #247 (`server/maps.ts`):
- `PUT /api/admin/maps/:roomId` body `{ map, note? }`, max 512 KiB. Server: zod parse, id check, map lint on this room and every room with a portal into it, then a new row in `map_versions` (room id, version, json, base hash, author, note, created_at). Errors: 422 with the lint list; 409 for an arena with a run inside it.
- `GET /api/admin/maps` (rooms and live versions), `GET /api/admin/maps/:roomId` (current text and history), `POST /api/admin/maps/:roomId/revert` `{ version }` (publishes that version again as a new one), `GET /api/admin/maps-export`.
- Live: the room definition is swapped in place and walk grids rebuilt. Clients get `map_update`; joiners get `mapOverrides` in `welcome`. Players left inside a collider or past the edge move to the nearest open spot.
- Arenas: a publish waits until no run is inside that arena, since a run reads its layout all through a room.
- Boot: each room's newest version is applied if its base hash matches the repo file. A deploy that changes the repo file makes older versions stale, so the repo wins.
- Audit: `map_published` log line (admin, room, version, note).
- Editor role (#255): an admin sets it from the player page (Make editor / Revoke editor; `POST /api/admin/players/:id/editor` `{ editor }`, audit line `admin_map_editor`). Stored as `user_profiles.map_editor_at`. An editor reaches only the `/api/admin/maps*` routes (list, export, read, publish, create, play, revert); every other admin route answers 403. `/api/admin/me` reports `editor`.
- Map pipeline (#335):
  - Dev: `npm run dev` passes `--maps-write-repo` (or set `MAPS_WRITE_REPO=1`; ignored in production), so each local publish also writes `shared/maps/<roomId>.json` and shows in `git diff`. The dev watchers ignore map files: restart `npm run dev` after pulling map changes from git.
  - `npm run maps:pull -- --local [room...]`: newest versions from the local SQLite file (`DATABASE_PATH`, read-only, no cookie). Skips stale versions and rewrites the map index for new rooms.
  - `npm run maps:pull [-- --url <server>] [room...]`: live overrides from a server.
  - `npm run maps:push -- <room> [--note "text"] [--force] [--url <server>]`: publishes one repo map to a server through `PUT /api/admin/maps/:roomId` (same checks, a new version, revertable). Refuses when the server has a published edit the repo lacks, unless `--force`. Commit the same file so the next deploy keeps it.
  - `npm run maps:status [-- --url <server>]`: per room, server against repo. Exits 1 when deploying this checkout would drop a published edit (it would load as `map_version_stale`). Run it before tagging a release.
  - Server auth for the scripts: `MAPS_API_TOKEN` (a Fly secret, 32+ characters; the scripts read it from `.env`) as `Authorization: Bearer <token>`. It reaches the `/api/admin/maps*` routes only (other admin routes answer 403), is compared in constant time, and is rate limited (30 per minute). `map_published` logs `maps-token:<hash prefix>`, never the token. Without a token, the scripts accept `PLAZA_SESSION=<admin pp_session cookie>`.
  - To re-apply a stale version on the new baseline, revert to it: `POST /api/admin/maps/:roomId/revert` publishes it with the current base hash.
  - Editor: Export downloads the room JSON; Import loads a JSON file as an unsaved draft (same checks, then Publish).

### Editor UI
- Admin-only route. Left: room list (tree is organizational only) and layers (visible/lock). Centre: canvas. Right: inspector. Top: tools, snap, undo/redo, publish. Labels 1–3 words (AGENTS.md).
- Layers map to object arrays: zones, obstacles, portals, props, spawns, arena markers, decor.

Built in #248 (`/admin/maps`, `client/components/MapEditorPage.tsx`, `client/editor/mapGeometry.ts`), read-only:
- Room list grouped Plaza / Arenas / Other; `?room=<id>` deep link; live version badge.
- One canvas per frame: the game's `drawRoomGround` (static layer cached), then overlays. The fetched map goes into the shared registry so the renderer draws the published version.
- Layer toggles: Zones, Colliders, Portals (edge arrow, target label), Props, Spawns, Arena (enemy zones, exit gates, packs with dashed trigger, merchant, cracked wall), Lights. Labels from 100% zoom. Selected prop shows its interact reach.
- Camera: drag to pan, wheel zooms on the cursor in fixed steps (25%–400%), `F` or Fit, `+`/`-`.
- Click selects the smallest visible object under the cursor; the inspector lists its fields. `Esc` clears.

Built in #249 (`client/editor/mapEdit.ts`): editing, local until publish (#250).
- Every change is a diff of whole objects by id (`before`/`after`, null for add/delete). A gesture marks the objects it touches at pointer-down, edits live, then squashes into one undo entry at pointer-up; `Esc` rolls it back. Selection and camera are not in history.
- Select: click (smallest object under the cursor, 4 px screen tolerance), Shift+click toggles, Alt+click steps through the stack, drag on empty floor draws a marquee. Left drag moves the selection; middle or right drag pans.
- NPC route (#363), with one NPC selected: click empty floor appends a node, Alt+click a route segment inserts one, drag a node handle to move it, Delete removes the last grabbed or added node (the next Delete removes the NPC). Node numbers show on canvas; the route closes for `loop` and stays open for `pingpong` and `once`. Locked layers are not hit, so lock Decor to click through walkways.
- Move carries seats, the cracked wall's loot spot and a pack's trigger. Portal landing spots belong to the target room and stay.
- Resize: eight handles on rects, one radius handle on circles and props; the nearest handle wins. Points and packs move only.
- Snap: grid (step and offset in the toolbar), smart guides to other objects' edges and centres (6 px screen), Ctrl for free placement. Arrows nudge 1 px, Shift+arrows one grid cell.
- Layer lock: a locked layer stays visible but cannot be selected. Lock Zones to marquee inside big zones.

Built in #250 (`client/editor/Inspector.tsx`, `objectPalette.ts`, `mapCheck.ts`):
- Inspector fields come from the zod shape of the selected kind: numbers, enums (selects), strings, `accent` colour picker, `targetRoomId` and `enemyId` selects, nested rects (pack zone and trigger), number lists, waypoint node lists. A commit validates the whole object; a bad value shows the zod error and changes nothing. A rename keeps the object's slot (order is runtime order).
- Add menu per layer with a starting shape per kind (`objectPalette.ts`), dropped at the view centre with a free id. The one spawn cannot be added or deleted.
- Delete (Del), duplicate (Ctrl+D), copy/paste in the room (Ctrl+C/V), all through history.
- The browser runs the publish check (schema plus map lint on this room and rooms linking in) on every edit. Flagged objects get a red badge; the problems list selects an object on click. A blocked spawn is reported once, not once per unreachable object.
- Publish (bottom right) is enabled when the map differs from the server version and has no problems. It asks for an optional note, then calls the #247 endpoint. Server errors (422, 409 for an arena in use) show in the problems list.

Built in #251:
- The plaza room list is data: every map file that is not a dungeon arena or the club lounge is a plaza room (`ROOM_IDS` in `shared/world.ts`, sorted by map position). `RoomId` is a string; `isValidRoomId` checks the registry.
- New room (sidebar, Room): blank (one spawn, plain ground) or a copy of the open room. `POST /api/admin/maps` checks the id (`NEW_ROOM_ID`: lower-case slug, not `home`/`club`/`dungeon`) and publishes v1 at once. The server makes its live room; clients get it through `map_update`. It has no portal in until one is published.
- Rooms made in the editor live only as published versions. On boot they load before the rest, so portals into them check clean. `npm run maps:pull` writes their files and rewrites `shared/maps/index.ts` (`npm run maps:index` does that alone). After a deploy with the file, the repo version wins.
- Rooms with no hand-drawn art draw a plain ground: backdrop, accent border, zones, colliders.
- Room properties form (nothing selected): name, tagline, colours, map position, outdoor, combat, size. It reuses the inspector (`FieldsForm`). It is not in undo history. Objects cut off by a resize show in the problems list (map lint) and block publish.
- Portal Pick arrival: the target room's ground; a click sets `spawnX/spawnY`. The editor loads every published map first (`/maps-export`), so previews, links and checks see the live world.
- World overview (sidebar, World): plaza rooms at `mapPos`, one arrow per portal, click to open.
- Not built: arrival facing (portals have no facing field; players keep their direction) and a matching return portal.

Built in #252:
- Arena markers were already map kinds (#245) with lint (#246): exits and pack triggers reachable from every player spawn with the cracked wall closed, enemy zones on reachable floor, standing spots off colliders.
- Overlays: wave number on each pack zone and its trigger, joined by a line; door number on each exit gate (door i leads to column i of the next row); enemy zone order; dashed light radius (act 1 preset); cracked wall loot point.
- Lint names markers by kind and order (`pack-0`); the editor maps those names to object ids, so badges and the problems list work after adds and renames.
- Play (arena maps): `POST /api/admin/maps/:roomId/play` starts an unranked admin run of one node on the live arena (`pinToTemplate` in `shared/dungeonGenerator.ts`). The admin's open game tab moves in; clearing the room ends the run. Publish first: Play is off while the map has unpublished changes.

### Templates and cross-room copy (#256)

- A decor kind is the template; a placed decor is an instance. A map stores only `params` that differ from the kind's `defaults` (`decorOverrides`); `toRoomDefinition` merges them back (`decorParams`), so draws never merge per frame.
- Changing a default in `shared/decor.ts` moves every instance that did not override it, in every room. The map check tests the merged params.
- Inspector: a dot after a field name marks an override; clicking it restores the default.
- Copy (Ctrl+C) keeps its objects across room switches in the editor tab; Ctrl+V in another room pastes them with fresh ids.

### Spawn regions and seed stats (#256)

- An `enemy-zone` is a painted spawn region. `weight` (default 1) is its share of a wave's spawns; `table` maps enemy ids to weights and replaces the roster pick for spawns of the same archetype in that zone. Packs still place their wave in their own zone.
- Equal weights draw exactly like before (`pickWeighted` defers to `pickOne`), so maps without weights or tables keep every seed's spawns. Map lint flags unknown enemy ids in a table.
- `npm run maps:stats [-- --runs 1000 --difficulty normal]`: fixed seeds, whole dungeons, every room's waves planned. Per arena template: share of runs it appears in, runs where it repeats, visits per run, mobs per visit, top enemies. About 2 s for 1000 runs per dungeon.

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
