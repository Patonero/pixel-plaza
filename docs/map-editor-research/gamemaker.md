# GameMaker
- Typed layers: instance, tile, asset (sprites, no behavior), background, path (editor-only), effect, UI. Per-layer visible/lock, folders, searchable element list.
- Objects declare typed Variable Definitions (real/int with range, string, bool, enum, asset ref, colour); per-instance overrides in Inspector. Creation code = free-form escape hatch (.gml).
- Room: size, persistent flag, creation code, up to 8 cameras.
- Room inheritance: child room is a linked clone; per-property override breaks inheritance for that part only.
- No visual link graph: doors are objects with target room + x/y vars; room_goto.
- Grid 32 default, G toggle, Shift+G snap, Ctrl free place; smart guides; drag from asset browser.
- Disk: one .yy JSON per room in own folder; per-resource lines since 2.3 for easier merges (community claim).
Fits: typed layers = our entity arrays; typed per-instance fields; one JSON per room. Not: creation code, tiles, effect/UI layers, cameras, persistent rooms. Later maybe: inheritance for arena variants (start with copy-room).
Steal: typed field schema per kind drives inspector + validator; layers = entity arrays with visible/lock; portal = instance with target room dropdown + target spawn dropdown, editor draws room-link arrows; grid snap + free-place modifier + smart guides; one JSON per room, fixed key order, stable ids; editor-only overlays (spawn rects, trigger radii).
Sources: manual.gamemaker.io (Rooms, Layer_Properties, Room_Properties, Room_Inheritance, Object_Variables), doc.mapeditor.org/en/stable/manual/export-yy/
