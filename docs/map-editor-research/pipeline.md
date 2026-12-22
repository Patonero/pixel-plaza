# Map data pipeline
- Engines keep level data as text in VCS (Unity YAML, Unreal OFPA, BeamNG line JSON, LDtk/Tiled JSON): diffs, review, rollback free.
- Live config by risk: linkages + geometry = content, ship by reviewed deploy; small reversible values = live config.
- One file per map (LDtk separate level files; Unreal one file per actor). BeamNG: one object per line, sorted by class+name; bad line skipped+logged.
- Merge-friendly: one attribute per line, fixed order, sort by GUID not creation order. Unity smart merge matches by fileID.
- Stable IDs: LDtk UUID iid + readable identifier; Tiled nextobjectid never reuses. Unreal: validate refs before submit.
- Versioning: formatVersion per file + ordered migrate_N_to_N+1 at load; editor writes latest only.
- Validation: Unreal Data Validation on save + manual + CI; Charon validates data in PR CI.
- Save path: dev-only Vite configureServer middleware POST /__editor/save -> zod validate -> write formatted JSON -> HMR; localhost only, path whitelist. Commit + PR = content review. Export/download fallback.
- No runtime map overrides; ship by tag deploy. At most admin toggle to disable portal/spawn.
- Tests: invariants per map (spawn not in obstacle, A* reachability of portals/NPCs, portal targets exist, unique ids, in bounds); lookups by stable id not coordinates.
Steal: maps/<id>.json with formatVersion, size, objects[] sorted by id, canonical stringify, shared zod schema + migrations; stable string ids never reused; npm run lint:maps in npm test/CI; dev-only save endpoint + file watch; content ships by tag deploy only.
Sources: documentation.beamng.com/modding/levels/level_formats/items/, gamedeveloper.com/programming/making-your-files-merge-friendly, ldtk.io/docs/game-dev/json-overview/unique-identifiers/, dev.epicgames.com/documentation/unreal-engine/data-validation-in-unreal-engine, gamedeveloper.com/programming/so-you-want-to-make-a-change-patching-configuration-in-live-games (+ search-summary-only: Unity smart merge, Unreal OFPA, Charon CI, Vite plugin API)
