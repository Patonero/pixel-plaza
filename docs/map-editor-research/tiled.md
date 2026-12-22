# Tiled
- TMJ: objectgroup layers, objects {id,name,class,x,y,w,h,rotation,props}; shape flags ellipse/point/polygon. Needs a tile grid; objects free-placed.
- Custom types editor: enums + classes with defaults; overrides shown black vs gray defaults. Object-reference property by id.
- Templates: reusable objects, instance overrides, detach on export.
- .world: map positions only; links stay object props.
- JS scripting API (registerMapFormat can write our format directly); @mapeditor/tiled-api typings; CLI export.
- Precedent: BrowserQuest TMX -> processmap.js -> separate client and server maps.
- Against: cannot render our hand-coded canvas decor (grey boxes, not WYSIWYG) unless a baked background PNG per room; drift between .tmj and TS; desktop install; no live server rules preview.
Steal: flat objects[] model with stable ids; schema-generated inspector with default/override styling; references by id; templates with overrides; world file + portal graph view; build step splitting client/server output.
Sources: doc.mapeditor.org (json-map-format, custom-properties, worlds, using-templates, projects, export, automapping), mapeditor.org/docs/scripting, github.com/mozilla/BrowserQuest/tree/master/tools/maps, github.com/kayahr/tiled
