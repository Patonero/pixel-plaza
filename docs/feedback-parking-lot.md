# Player Feedback Parking Lot

Validated or interesting long-term ideas parked out of GitHub Issues until they hit a milestone or gain repeat player demand (see [.agents/skills/triage-feedback/SKILL.md](../.agents/skills/triage-feedback/SKILL.md)). Prune untouched items after 60–90 days.

| Added | Reports | Area | Idea / Symptom | Codebase Note |
|---|---:|---|---|---|
| 2026-12-20 | 1 | Combat (`lantern-grove`) | **Enemy lock-on** — optional target lock for combat/bosses. | Aiming is cursor-based (`pickAbilityTarget`, `targetSnapRadius: 90`); `TargetFrame` currently only accepts `PlayerState`. Evaluate whether lock-on fits twin-stick combat feel. |
| 2026-12-20 | 1 | Minigames (`sunbeam-plaza`) | **Chess + Checkers** — classic board games at café tables. | `TabletopModal.tsx` currently supports `connect4` and `card-duel` (`shared/minigames.ts`). |
| 2026-12-20 | 1 | Audio (`sunbeam-plaza`) | **Jukebox MIDI playback** — play real MIDI songs on jukeboxes instead of simple oscillator loops. | `client/audio/chimes.ts` currently steps an 8-note Hz array on a single WebAudio oscillator across 3 tracks. |
| 2026-12-20 | 1 | World (`harbor-boardwalk`) | **Lighthouse zone** — enterable lighthouse interior/zone off Harbor Boardwalk. | Decorative Beacon Lighthouse already sits in NW `harbor-boardwalk` (`shared/world.ts:710`) with no interior portal yet. |
