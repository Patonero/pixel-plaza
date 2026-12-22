# RPG Maker / Ogmo / Stardew / BYOND
- RPG Maker: map tree (organizational only); map properties (display name, size w/ shrink deletes content, BGM, encounter steps); encounters = troop + weight + scope (map or region IDs); Region mode paints IDs 1-255; events with pages + conditions + triggers; Transfer Player picks target map + x/y by clicking a preview of the target map, plus facing + fade.
- Ogmo 3: project (layer/entity templates, level value templates) + one JSON per level; layers tile/grid/entity/decal (free-placed scaled/rotated images); entity templates with typed values; nodes (extra points for patrols/links).
- Stardew: Tiled TMX, fixed layer names, Warp map property; all props strings; modders edit existing maps.
- BYOND: place type, edit vars per instance; vars equal to default dropped.
Steal: pick portal target spawn + facing by clicking on target room preview; paint regions then reference from weighted spawn tables; template schema + instance overrides (store only diffs); typed room properties form, warn on shrink deleting content; entity nodes (spawn point, patrol waypoints) as drag handles; room tree that only organizes. Decal layer = our doodads.
Sources: rpgmakerofficial.com/product/MZ_help-en/ (01_07_01-03, 01_09_03, 01_10_06, 01_03), ogmo-editor-3.github.io, docs.rs/ogmo3/0.1.0/src/ogmo3/project.rs.html
