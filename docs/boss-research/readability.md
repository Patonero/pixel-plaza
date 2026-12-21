# Telegraph Readability: Research and Spec

Scope: visual, audio and timing rules for the planned multi-telegraph boss work (B1 sequences, Surge, soak towers, player-anchored circles, knockback, elite affixes).
Date: 2026-12-20. Claims marked **(mem)** come from memory of play, not from a fetched source. Check them before you quote them.

## 0. Current state in our code

- `client/world/drawCombat.ts` `drawTelegraph`: enemy telegraphs use a rose base fill `rgba(244,63,94,0.15)`, an orange sweep that grows from the centre (`radius * fillProgress`), a rose rim that turns yellow `#fde047` at 85%, and a sine alpha pulse after 82%. Ring has a dashed green safe-centre cue. This already follows the industry fill-up model.
- Draw order: floor → darkness overlay (`drawLighting.ts`) → telegraphs → entities → particles → floating text. Telegraphs sit above the darkness. Keep that.
- Conflicts found:
  - Room hazard pools (`#ef4444` fill, `#fca5a5` rim) use the same red family as telegraphs. A persistent pool and a resolving telegraph look alike. The spec below separates them by pattern and rim style.
  - `baseFill` / `sweepFill` are template strings built per telegraph per frame. That allocates strings in the hot loop. See §6.
- Audio: `client/audio/chimes.ts` is a procedural WebAudio synth (oscillators + noise buffer). Telegraph cues can reuse it. No sample files needed.
- Movement: `PLAYER_SPEED = 195` px/s (`shared/world.ts`). Dash skills move 70–170 px.

## 1. Reference games: how they show telegraphs

### Timing
| Game | Timing cue |
|---|---|
| FFXIV | Bright orange ground marker. Damage snapshots when the marker disappears, not when the animation plays. Harder content shows the marker late or not at all; players read the cast bar and boss animation instead. [consolegameswiki AoE](https://ffxiv.consolegameswiki.com/wiki/AoE) |
| WoW (native) | Ground "swirlies". Blizzard rebuilt them in TWW with a clearer, defined outline because they were lost among other effects. [PC Gamer](https://www.pcgamer.com/games/world-of-warcraft/wows-finally-upgrading-its-dreaded-swirlies-so-players-can-actually-tell-where-its-safe-to-stand). Patch 11.2 "Spell Density" cuts VFX that carry no combat information; hostile ground effects are exempt. [Blizzard Watch](https://blizzardwatch.com/2025/07/28/blizzard-adding-new-ways-reduce-spell-density-better-performance-visibility-patch-11-2), [Blizzard forum](https://eu.forums.blizzard.com/en/wow/t/578089/1) |
| WoW (DBM/BigWigs) | Timer bars + countdown voice ("3, 2, 1") + special warning text/sound. Ground stays native. **(mem)** |
| Lost Ark | Red ground zone fills from centre or edge. Blue body glow = counterable window. Purple zones marked safe on some bosses. Colour meaning varies per boss, which guides flag as a problem. [Vulkk](https://vulkk.com/2022/02/11/how-to-use-advanced-combat-mechanics-in-lost-ark), [Mobalytics Vykas](https://mobalytics.gg/lost-ark/boss-guides/legion-raids/vykas-gate-1) |
| LoL / Dota | Enemy skillshot indicators are shown only for some abilities (e.g. Illaoi tentacles, Dota Kunkka Torrent bubbles). Riot tested Illaoi's red indicator in colour-blind mode and found it hard to separate from green grass. Riot shifts danger red to orange for that reason. [Riot Illaoi update](https://nexus.leagueoflegends.com/en-us/2018/02/resistance-illaoi-the-final-update/), [Riot colour-blind support](https://support.riotgames.com/ar-ae/league-of-legends/gameplay/colorblind-mode) |
| Hades | Red ground telegraph for area attacks; enemy body flashes before melee. Community criticism of Hades II: animation does not show attack radius. [nex-3](https://nex-3.com/blog/hades-ii-has-a-legibility-problem/) |
| Gungeon / RotMG | Bullets are the telegraph. Boss wind-up animation + bullet pattern shape. Few ground markers. **(mem)** Lesson: for bullet-hell beats, the projectile itself must be high contrast; no floor paint needed. |

Common rule: fill grows to the edge; the hit fires when the fill reaches the edge and the marker vanishes. Our current model matches.

### Danger vs safe (soak) zones
- FFXIV towers: a distinct pillar-of-light circle, colour different from orange AoE. Number of required soakers shown by pips/markers. Stack marker: arrows point *down into* the target. Spread marker: circle on the player with arrows pointing *out*. [consolegameswiki Common mechanics](https://ffxiv.consolegameswiki.com/wiki/Common_mechanics_and_markers), [Boblers sandbox](https://ffxiv.consolegameswiki.com/wiki/User:Boblers/sandbox)
- Rule from FFXIV: arrow direction carries the verb. In = gather. Out = separate. Shape carries meaning; colour reinforces.
- Lost Ark: safe zones in a separate hue (purple on Vykas). Inconsistent across bosses; we should not copy the inconsistency.

### Sequence order
- FFXIV exaflare: circle + arrows that show where the next circles will march. Radial-square: arrows in 8 directions, tiles detonate in a wave. [consolegameswiki AoE](https://ffxiv.consolegameswiki.com/wiki/AoE)
- FFXIV staggered AoEs: next set appears while the current set is live, often at lower intensity, then brightens. **(mem)**
- FFXIV "limit cut" uses numbered head markers 1–8 for order. **(mem)** Numbers work for players, but our rule bans text clutter. Pips or dots (●, ●●, ●●●) are an icon-only alternative.

### Direction of rotation / movement
- Chevrons along the path (FFXIV homing AoE: yellow chevrons; moving AoE: arrows). [consolegameswiki AoE](https://ffxiv.consolegameswiki.com/wiki/AoE)
- Rotating cones: FFXIV shows a curved arrow at the boss or a rotating marker on the boss **(mem)**.

### Damage tier
- FFXIV tankbusters and "Caution" variants use distinct head markers. Raidwide damage shows a cast bar only. [consolegameswiki Common mechanics](https://ffxiv.consolegameswiki.com/wiki/Common_mechanics_and_markers)
- Lethal-tier cues in most games: thicker rim, faster pulse, red-shifted rim, bigger audio. **(mem)**

## 2. Accessibility

- **Never colour alone.** Game Accessibility Guidelines (basic tier): "Ensure no essential information is conveyed by a fixed colour alone." [GAG](https://gameaccessibilityguidelines.com/ensure-no-essential-information-is-conveyed-by-a-fixed-colour-alone/). XAG 103: critical visual content must also be carried by at least one other channel. [XAG 103](https://learn.microsoft.com/en-gb/gaming/accessibility/xbox-accessibility-guidelines/103)
- **Contrast.** XAG 102: important non-text gameplay elements ≥ 4.5:1 against background (large ≥ 3:1); high-contrast mode ≥ 7:1. Measure against the lowest-contrast area behind the element. Use a dual outline (dark + light) for icons over mixed backgrounds (For Honor example). [XAG 102](https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/102)
- **Red/green.** XAG 102 calls out red vs green targeting cues as a problem. Riot moves danger red to orange. Our ring safe-cue is green on a rose ring: a red/green pair. Shape (dashed line) saves it, but the pair is weak for deuteranopes.
- **Palette basis.** Okabe–Ito colour-universal-design palette: orange `#E69F00`, sky blue `#56B4E9`, bluish green `#009E73`, yellow `#F0E442`, blue `#0072B2`, vermillion `#D55E00`, reddish purple `#CC79A7`. Distinct under protan/deutan/tritan. [Okabe & Ito, CUD](https://jfly.uni-koeln.de/color/)
- **Dark dungeons.** Our floors are dark and lit by holes in a darkness layer. A 0.15 alpha fill over a near-black floor has low luminance contrast. The rim carries the read. Rule: rim stroke must hit ≥ 3:1 against the darkest floor tile; fill may be faint.
- **Flashing.** WCAG 2.3.1: ≤ 3 flashes per second; red flashes have a lower threshold. [W3C](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html). Our 82% pulse is `sin(time*0.03)` with `time = performance.now()` (ms) → **4.8 Hz**, above the 3/s limit. At 4.8 Hz with a small alpha swing it is likely under the luminance threshold, but a full-screen Surge with many pulsing telegraphs could sum to a large flashing area. Keep pulse ≤ 3 Hz.
- **Motion.** GAG: avoid flickering images and repetitive patterns. [GAG](https://gameaccessibilityguidelines.com/avoid-flickering-images-and-repetitive-patterns/). Honour `prefers-reduced-motion`: disable screen shake and pulse, keep the fill sweep (the fill is information). [MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion)
- **Colour option.** XAG 102 and GAG recommend letting players pick key colours. Cheapest version for us: one "danger colour" setting with 3 presets. Defer until requested.

## 3. Audio cues

- Pair every telegraph class with a distinct sound. XAG 103 lists pings/stingers for new threats and spatial audio for direction. [XAG 103](https://learn.microsoft.com/en-gb/gaming/accessibility/xbox-accessibility-guidelines/103). Telegraph design articles: charge-up sound + visual build-up, then a sharp release. [Game Developer](https://gamedeveloper.com/design/enemy-attacks-and-telegraphing)
- Audio reaction is faster than visual: ~160 ms vs ~190 ms mean. [UW BME report](https://bmedesign.engr.wisc.edu/public/projects/f10/reaction_time/file/view/c8421640-aa46-4a6c-8356-26fc652f683a/MidSem%20Report%20Bme%20300%20final.pdf)
- DBM/BigWigs model: one cue at telegraph start, countdown ticks for long casts, distinct alert for "you are targeted". **(mem)**
- Rule: sound marks *class and start*, not each telegraph. In a 6-telegraph beat, play one cue per beat, not six. Volume cap prevents stacking.
- Use stereo pan by telegraph x vs. camera centre (`StereoPannerNode`). Cheap direction channel.

## 4. Load and timing

### How many telegraphs can players parse
- Multiple-object tracking capacity is ~4 objects (Pylyshyn & Storm 1988). It is resource-limited, not fixed: up to ~8 at slow speed, ~1 at high speed. [Alvarez & Franconeri 2007](https://visualcognition.psych.northwestern.edu/publications/AlvarezTracking2007.pdf), [PMC review](https://pmc.ncbi.nlm.nih.gov/articles/PMC2927139/)
- Static telegraphs are cheaper than moving targets: the player reads the *union* as a region and looks for the gap. The real cost is the number of distinct **groups** (shape + timing) the player must hold.
- Design rule (inference from the above): ≤ 4 independent groups per beat. A sequence with a visible order (exaflare row, sweep) counts as 1 group. ≤ 2 shape families per beat. Moving telegraphs (rotating cone, marching circles) count double.
- WoW and FFXIV players complain most about clutter, not about count: telegraphs lost in other VFX. [Blizzard forum](https://us.forums.blizzard.com/en/wow/t/ground-aoe-visual-clutter-is-ruining-gameplay/1871802), [SE forum](https://forum.square-enix.com/ffxiv/threads/508358-Dawntrail-Battle-Effects-Readability-and-Visual-Clutter). Rule: during a Surge, dim player skill VFX.

### Fair minimum wind-up
- Simple visual reaction ≈ 190–200 ms; fast young players ~150 ms. [Blur Busters](https://www.blurbusters.com/human-reflex-part1-input-lag-and-the-limits-of-human-reaction-time), [UW BME report](https://bmedesign.engr.wisc.edu/public/projects/f10/reaction_time/file/view/c8421640-aa46-4a6c-8356-26fc652f683a/MidSem%20Report%20Bme%20300%20final.pdf). Choice reaction (which way to go) adds ~100–200 ms.
- Formula for us: `windupMs ≥ 400 (choice reaction) + 100 (network/server tick) + 1000 × escapePx / 195`.
  - Circle r=60 from centre: 400+100+308 = **~810 ms**.
  - Circle r=90: **~960 ms**.
  - Line half-width 30: **~650 ms**.
  - With dash available, escape is near-instant, but do not assume dash is off cooldown.
- Current 600–1100 ms range is fair only for small shapes. A 600 ms floor is too short for any shape whose escape distance > ~20 px without dash. Make the floor shape-dependent: compute it from escape distance at load time and assert in a unit test.
- Sequences: the *first* telegraph needs the full wind-up. Later steps can be shorter if they were visible ("previewed") from the start of the sequence, because the read has already happened.

## 5. Spec for pixel-plaza

### 5.1 Colour roles (dark-floor tuned, Okabe–Ito based)
| Role | Fill (alpha) | Rim | Pattern / shape cue | Meaning |
|---|---|---|---|---|
| Danger (enemy AoE) | orange `#E69F00` @ 0.18 → sweep @ 0.35 | `#FFB000` 2.2 px, → yellow `#F0E442` at 85% | solid rim | Leave |
| Danger, lethal tier (Surge, signature) | vermillion `#D55E00` @ 0.22 | `#F0E442` 3.5 px double rim | double rim + 3 Hz pulse | Leave or die |
| Persistent hazard (pool) | vermillion `#D55E00` @ 0.30, no sweep | dashed crawling rim (existing) | dashed rim, no fill animation | Stays; do not stand |
| Soak / tower | sky blue `#56B4E9` @ 0.20, fills *down* as soaked | white `#FFFFFF` 2.5 px | pips on rim = required soakers; chevrons point **in** | Stand inside |
| Safe gap (ring centre, Surge gap) | none (floor shows) | bluish green `#009E73` dashed 1.2 px | dashed | Go here (optional cue) |
| Player-anchored (follows you) | orange `#E69F00` @ 0.18 | reddish purple `#CC79A7` 2.5 px + small arrows **out** | arrows out; bound to player sprite | Move away from allies; drop it somewhere safe |
| Knockback | no fill | white `#FFFFFF` arrows radiating from origin, 3–5 arrowheads | arrows only | You will be pushed this way |
| Next-in-sequence (preview) | danger colour @ 0.06, no sweep | same rim @ 0.35 alpha, dashed | dashed + pips (●, ●●, ●●●) for order | Coming after the current one |
| Ally skill (existing) | sky blue @ 0.14 | `#38bdf8` | — | Keep, but lower alpha during Surge |

Notes:
- Drop rose `rgb(244,63,94)` as the enemy base fill; it collides with the red hazard pool and with red/green safe cues. Orange keeps the FFXIV convention and Riot's colour-blind choice.
- Blue for soak, orange for danger: the orange/blue pair survives all three common CVD types.
- Every role has a shape/pattern cue as well as a colour. That satisfies GAG/XAG.

### 5.2 Fill animation rule
- One rule for every danger telegraph: sweep fills from origin to edge, linear in time. Hit at 100%. Marker removed on the hit frame.
- Cone: sweep grows radially from the caster. Line: sweep grows along the length from the caster. Ring: inner edge to outer edge (existing).
- Soak: inverse. Fill drains from the edge while nobody stands in it; turns to full white rim when the soak count is met.
- Last 15%: rim switches to yellow. Pulse max 3 Hz, alpha swing ≤ 0.1. With reduced motion: no pulse, rim switch only.
- Hit frame: one 80 ms white rim flash (single flash, not repeated).

### 5.3 Order cues
- Preview the whole sequence at cast start, dashed and faint. Step N becomes solid when it becomes "current" (starts its sweep).
- Order marks: 1–3 dots at the telegraph centre. No numerals (UI rule). More than 3 steps: use direction instead (chevrons along the march path).
- Exaflare / marching: chevrons on the leading edge, pointing in the march direction.
- Rotating cone: curved arrow arc at the cone's leading edge, pointing in rotation direction. Show it from cast start.
- Max 3 steps of preview visible at once. Older previews appear as earlier ones resolve.

### 5.4 Layering
Bottom → top:
1. Floor
2. Darkness overlay
3. Persistent hazards
4. Telegraph previews (dashed)
5. Current telegraph fills + rims (danger, then soak on top so towers never hide)
6. Knockback arrows, player-anchored rims
7. Entities (players, enemies)
8. Player skill VFX / particles — alpha × 0.5 during Surge
9. Floating text

- Telegraph rims must never be covered by ally VFX. If a skill VFX overlaps a live enemy telegraph, it loses.

### 5.5 Max simultaneous per beat
- ≤ 4 independent groups live. ≤ 2 shape families. Moving groups count 2.
- ≤ 12 individual telegraph primitives on screen (perf + read).
- ≤ 55% floor coverage (already in boss doc). Safe gap ≥ 2× player radius + 30 px.
- 3–4 players: add primitives to existing groups (more circles in the rain), do not add new groups.

### 5.6 Audio cue list (procedural, reuse `chimes.ts` engine)
| Cue | Trigger | Sound sketch |
|---|---|---|
| `tg_start` | first telegraph of a cast appears | short rising sine blip, 120 ms, panned to x |
| `tg_lethal` | lethal-tier telegraph appears | low square swell 300 ms + noise |
| `tg_resolve` | hit frame | noise burst 60 ms, low-pass |
| `targeted` | player-anchored telegraph on *you* | two-note high ping, local only |
| `soak_need` | tower appears | soft bell, sustain until soaked |
| `soak_ok` | tower count met | upward 3rd |
| `knockback` | knockback telegraph appears | whoosh: noise with falling band-pass |
| `surge_start` | Surge phase begins | boss stinger, 600 ms |
| `surge_beat` | each beat start | single tick (metronome) |
| `surge_clean` | player finished Surge with 0 hits | bright arpeggio, local only |
| `exposed` | boss Exposed state begins/ends | shimmer loop / stop |
- Throttle: one `tg_start` per cast, max one per 150 ms globally. Respect the existing mute.

### 5.7 Elite affix icons
- Icon-only badges on the target frame and a small glyph ring under the elite. Each affix needs one unique glyph *and* colour. Reuse the dual outline (dark + light) from XAG 102.

## 6. Canvas 2D implementation notes

- **No per-frame string building.** Replace `` `rgba(244,63,94,${a})` `` with a constant `fillStyle` and vary `ctx.globalAlpha`. Strings from template literals allocate every call.
- **Cache `Path2D` per telegraph** at spawn (shape geometry is fixed in local space). Draw with `ctx.translate/rotate` + `ctx.fill(path)`. Sweep scale: `ctx.scale(p, p)` on the same path for circle/cone; for line, scale along one axis. No new paths per frame.
- **Dash patterns:** keep module-level constant arrays (existing `SAFE_RING_DASH` pattern). `setLineDash([])` to reset, with a shared empty array constant.
- **Batch by style.** Sort telegraphs by role once on change (not per frame), then set `fillStyle`/`strokeStyle` once per role group. State changes cost more than path draws.
- **`globalCompositeOperation`:**
  - Keep `source-over` for fills. `lighter` (additive) blows out overlaps into white; with many overlapping orange fills the union saturates, which hides inner rims. Use it only for rim glow if needed.
  - Overlap problem: 4 overlapping 0.18 fills reach ~0.55 alpha and look like a different tier. Fix: draw all danger fills of one beat into an offscreen canvas at full alpha with `source-over`, then blit that canvas once at 0.18 `globalAlpha`. Union reads as one even region. Rims draw after, on the main canvas. One offscreen canvas, reused, sized to the viewport (same pattern as the darkness layer in `drawLighting.ts`).
  - Safe-gap emphasis: optional `destination-out` on the offscreen danger layer to cut the guaranteed gaps clean.
- **Pre-render chevrons/pips/affix glyphs** to small offscreen canvases once; `drawImage` them per frame.
- **Reduced motion:** read `matchMedia('(prefers-reduced-motion: reduce)')` once and on change; store a boolean. Do not query per frame.
- **Pulse frequency:** change `Math.sin(time * 0.03)` to `Math.sin(time * 0.0188)` (3 Hz) or lower.

## 7. Open questions

- Does the server snapshot hits at `resolvesAt` exactly? The client fill must end on the same timestamp, or players get hit "after" the marker. `serverClock.ts` exists; check clock skew handling.
- Do we want a player colour setting now, or later? Recommendation: later.
- Should soak towers count downed players? Probably no.

## Sources
- FFXIV AoE types: https://ffxiv.consolegameswiki.com/wiki/AoE
- FFXIV markers index: https://ffxiv.consolegameswiki.com/wiki/Common_mechanics_and_markers
- FFXIV stack/spread detail: https://ffxiv.consolegameswiki.com/wiki/User:Boblers/sandbox
- WoW swirlies update: https://www.pcgamer.com/games/world-of-warcraft/wows-finally-upgrading-its-dreaded-swirlies-so-players-can-actually-tell-where-its-safe-to-stand
- WoW Spell Density 11.2: https://blizzardwatch.com/2025/07/28/blizzard-adding-new-ways-reduce-spell-density-better-performance-visibility-patch-11-2
- WoW clutter thread: https://us.forums.blizzard.com/en/wow/t/ground-aoe-visual-clutter-is-ruining-gameplay/1871802
- FFXIV clutter thread: https://forum.square-enix.com/ffxiv/threads/508358-Dawntrail-Battle-Effects-Readability-and-Visual-Clutter
- Lost Ark indicator colours: https://vulkk.com/2022/02/11/how-to-use-advanced-combat-mechanics-in-lost-ark
- Riot Illaoi colour-blind test: https://nexus.leagueoflegends.com/en-us/2018/02/resistance-illaoi-the-final-update/
- Riot colour-blind mode: https://support.riotgames.com/ar-ae/league-of-legends/gameplay/colorblind-mode
- Hades II legibility: https://nex-3.com/blog/hades-ii-has-a-legibility-problem/
- Telegraph design: https://gamedeveloper.com/design/enemy-attacks-and-telegraphing
- GAG colour: https://gameaccessibilityguidelines.com/ensure-no-essential-information-is-conveyed-by-a-fixed-colour-alone/
- GAG flicker: https://gameaccessibilityguidelines.com/avoid-flickering-images-and-repetitive-patterns/
- XAG 102 contrast: https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/102
- XAG 103 additional cues: https://learn.microsoft.com/en-gb/gaming/accessibility/xbox-accessibility-guidelines/103
- WCAG 2.3.1: https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html
- prefers-reduced-motion: https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion
- Okabe–Ito CUD palette: https://jfly.uni-koeln.de/color/
- MOT capacity: https://visualcognition.psych.northwestern.edu/publications/AlvarezTracking2007.pdf ; https://pmc.ncbi.nlm.nih.gov/articles/PMC2927139/
- Reaction time: https://www.blurbusters.com/human-reflex-part1-input-lag-and-the-limits-of-human-reaction-time ; https://bmedesign.engr.wisc.edu/public/projects/f10/reaction_time/file/view/c8421640-aa46-4a6c-8356-26fc652f683a/MidSem%20Report%20Bme%20300%20final.pdf
