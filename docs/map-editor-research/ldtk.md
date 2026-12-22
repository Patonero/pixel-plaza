# LDtk
- Entity defs: shape, size, pivot, typed fields (Int, Float, Bool, String, Color, Enum, FilePath, Tile, EntityRef, Point; arrays) with min/max, nullable, array length. Display as label or radius circle; Point fields drawn as handles.
- max_count + limit_behavior (DiscardOld/PreventAdding/MoveLastOne) for singletons. exportToToc: project-level index of flagged entities (e.g. all portals).
- EntityRef {entityIid, layerIid, levelIid, worldIid}; every object has a UUID iid; allowed_refs, allow_out_of_level_ref, symmetrical_ref (undocumented). Portal pattern: ref to target entity in another level.
- World layouts: Free, GridVania, Linear; derived __neighbours.
- Auto-layers: IntGrid design data -> tile rules (design separate from art). Not for us (no tiles).
- JSON: defs + levels + toc + jsonVersion; derived __ fields for loaders; published JSON Schema, QuickType generates types.
- externalLevels: one file per level + defs file; smaller diffs.
- Hot reload: no official API; GM loader polls 0.5s + full room restart; bevy file watchers.
- Tiled is weaker on typed data: no ranges, no instance limits, refs map-local.
Steal: stable iid on rooms + entities, portal stores {roomIid, spawnIid}; schema-first defs with constraints (zod); max_count for singletons; one file per room + defs file, dev file-watch restarts the room; free world layout for room overview; derived fields only in runtime export.
Sources: ldtk.io/docs/general/editor-components/entities/, ldtk.io/docs/general/world/, ldtk.io/docs/general/auto-layers/, ldtk.io/json/, raw.githubusercontent.com/deepnight/ldtk/master/docs/JSON_SCHEMA.json, ldtk.io/docs/game-dev/json-overview/, ldtk.io/docs/game-dev/loading/, ldtk.io/docs/game-dev/haxe-in-game-api/reloading-data-at-runtime/, github.com/Hyomoto/LDtk-GM
