# In-browser editor architecture
- Undo: command pattern storing only overwritten fields; one stack + pointer; all mutations through one choke point. tldraw: editor.run batches; marks (pointer-down), squashToMark, bailToMark (Esc); camera/selection not in history. Diff-based undo (before/after per record) avoids a class per op.
- Tools as state machines (tldraw StateNode): idle -> pointing -> translating/resizing/brush; hit-test in idle; drag threshold. Action registry for hotkeys + menus.
- Tiled conventions: click select, shift/ctrl toggle, lasso, alt+click cycles stacked, esc deselect, ctrl drag toggles snap, arrows nudge 1px / shift 1 tile.
- Snapping: 8 screen px / zoom; bbox corners + center; edge handle snaps one axis.
- Camera {x,y,z}, screenToPage/pageToScreen, zoom on cursor, clamped steps.
- Perf: static canvas (cached) + interactive overlay canvas; render on demand; dirty flags; culling; spatial grid; no per-frame allocs. Model is single source of truth, renderer pure fn of model+camera.
- Data: LDtk/Mapvania defs (types, field schemas) vs instances (stable iid).
- Inspector: zod-to-form libs low adoption; hand-written switch over zod types ~100 lines.
Steal: apply(diff) choke point with marks; select-tool state machine; two canvases (game draw code for map, overlay for handles/guides/spawn outlines); screen-space constants; stable ids + defs/instances split, portals pick target by click; inspector from zod via small switch.
Sources: tldraw.dev (docs/editor, history, tools, snapping, camera), gameprogrammingpatterns.com/command.html, atlassian.com/engineering/rendering-like-butter-a-confluence-whiteboards-story, doc.mapeditor.org/en/stable/manual/objects/, ldtk.io/docs/game-dev/json-overview/, github.com/playcanvas/editor, github.com/hlorenzi/mapvania
