# Top-down / 2D co-op boss research (pass 4)

Scope: mechanics NOT in `docs/boss-mechanics.md`. Sources: web search 2026-12-20 + memory. Items tagged **(mem)** come from memory only; check before quoting in public.
Cost: S = data. M = new behaviour on telegraph/phase system. L = new system. Block refs (B1–B8) are from the main doc.

## 1. New mechanics

| # | Name | Rule | Example | Solo / co-op | 2D sketch (our shapes) | Cost |
|---|---|---|---|---|---|---|
| 1 | **Linked twins** | Two boss bodies share phase thresholds. The body that reaches the next threshold first goes immune until the other catches up | MapleStory Will P1: two dimensions, HP split, swap via portal (mem). RotMG Tomb of the Ancients: 3 bosses, survivors enrage when one dies (mem) | Solo: alternate targets. Co-op: natural split | 2 bodies at opposite sides. Each casts own circle/cone set. Immune body shows grey tint + lock icon on Target Frame | M |
| 2 | **Stacking mark + cleanse spot** | Each boss hit adds 1 stack. At N stacks: 1.5 s stun. Walk to a cleanse totem to clear stacks; the walk costs DPS | MapleStory Damien Stigma (stun at max stacks, cleanse at statue); Gloom corruption gauge (mem) | Yes | Pip counter over player. 1 glowing circle zone in a corner = cleanse | M |
| 3 | **Fail counter forces phase** | Phase changes at HP% OR when a fail counter fills (e.g. 7 missed mechanics), whichever first. Next phase is harder if forced early | Damien: crystal count 7 forces P2 regardless of HP | Yes | Small counter next to boss HP bar: `3/7` | S–M |
| 4 | **Throwable ammo** | Arena spawns a pickup (bomb, pie, rock). Carry with LMB-hold, throw on a line. Only ammo stuns or strips armor | Toontown VP pies, CFO goons via crane; Lost Ark Valtan destruction bombs on wall-stun | Yes. Co-op: one carries, one guards | Pickup = small circle prop. Throw = line telegraph from player. Hit = poise break + B7 Exposed | L |
| 5 | **Objective bar replaces HP** | Boss is beaten by filling an objective, not by damage. Damage only stuns | Toontown Chief Justice: load evidence onto the scale; CFO: only thrown goons count | Yes. Cozy fit: low twitch skill | Scale/bar UI top-centre. Deposit circle zone. Boss keeps casting circles/lines on carriers | L |
| 6 | **Colour delivery** | Boss emits coloured orbs. Push or carry each orb into the matching coloured gate. Orb touches boss or wrong gate = big hit | Lost Ark Vykas G1 orbs/portals | Yes (1 orb at a time) | 2 gate circles at walls (red/blue). Orb = slow add the player body-blocks | M |
| 7 | **Polymorph** | Marked player turns into a critter for 3 s: no attack, no shield, +20% speed. They can only dodge. Then a short barrage on them | Hades II Hecate sheep curse | Yes | Self-telegraph on player, then 3 tracked circles (B3) | M |
| 8 | **Safe pads** | Room-wide hit. Only N lit pads are safe. N < players at 3–4p, so players share pads | MapleStory Lucid green dragon (jump to marked safe spots) | Yes | Full-room telegraph with 2–3 circle holes. Needs "inverse circle" render | M |
| 9 | **Arena clutter** | Boss spawns blockers (webs, barricades) that stay and slow or block movement. Players break them (1–3 hits). Clutter grows each loop | MapleStory Will P3 webs; Lotus P3 barricades (mem detail) | Yes | Small breakable props. Reuse prop + poise HP. Max 6 | M |
| 10 | **Shuffled phase deck** | Boss draws phases from a pool in random (seeded) order. 2 s immune taunt between phases. Fixed final "rage" phase | RotMG Oryx: random phases, invulnerable between phases, then rage phase | Yes | Phase table becomes a pool + `final`. Taunt = speech bubble | S–M |
| 11 | **Bullet ring with gap** | Boss fires a ring of slow projectiles with 1–2 gaps. Gap rotates per volley. Players walk through the gap | RotMG bosses (projectile patterns, no floor telegraphs) | Yes | Ring of 12–16 small moving circles (B1 steps of 300 ms outward). Gap = missing slot | M |
| 12 | **Spiral arms** | 2–4 lines rotate around the boss continuously for 4–6 s. Player circles with them | RotMG, Archvale, Enter the Gungeon-style spirals (mem) | Yes | Line telegraphs re-emitted every 250 ms at +15° (B1) | M |
| 13 | **Beat-synced casts** | Boss casts land on the music beat. Killing an add (band member) removes its attack family and changes the track | Hades II Scylla and the Sirens | Yes. Audio cue helps casual players | Telegraph delay = n × beat. Adds = Sirens | M |
| 14 | **Optional challenge** | Each boss has 1 seeded optional rule ("no shield", "no hit in P2", "under 80 s"). Success = bonus cosmetic/codex mark. No fail penalty | Dofus fight challenges (mem); Wakfu same | Yes. Per-player in co-op | Icon on boss HP bar; tick or cross at end | S |
| 15 | **Charge-to-cancel gauge** | A player gauge fills while the player avoids hits. Spend it (key) to cancel one big boss mechanic per phase. Getting hit drains it | MapleStory Will "Moonlight" gauge | Yes. Per-player | Gauge under player HP. Spend = cancels the active signature telegraph | M |
| 16 | **Growing shadow** | Falling-object telegraph: shadow circle grows from 20% to 100% radius over wind-up instead of a fill bar | Moonlighter Golem King rocks (mem); common 2D convention | Yes | Circle render mode: radius lerp | S |
| 17 | **Ghost phase on down** | Downed player becomes a ghost in a parallel layer. Ghost kills wisps / dodges to earn revive instead of waiting | Lost Ark Valtan G2 ghost phase (mem); Children of Morta co-op revive (mem) | Co-op only (solo = checkpoint) | Ghost avatar, half alpha. 3 wisp adds only ghosts can hit | L |

Not added (already in main doc under another name): gaze/look-away (Hecate shield), clones/fake copies (Hecate copies), counter (Lost Ark blue glow), stagger check, armor break (Valtan), shrinking floor (Brelshaza).

## 2. Readability in casual co-op

- **One danger colour.** Hostile floor telegraphs share one hue (red/orange). Special colours mean one thing each. Lost Ark: blue glow = counterable ([sportskeeda](https://sportskeeda.com/esports/lost-ark-boss-monster-guide-when-counterattack), [mein-mmo](https://mein-mmo.de/en/lost-ark-how-to-counter-attacks-from-bosses,787486)).
- **Fill shows timing.** Lost Ark and Albion telegraphs fill from centre to edge; impact at full (mem). Moonlighter-style shadow growth for drops (mem).
- **Ally VFX turned down.** RotMG and Lost Ark offer options to hide or dim ally projectiles and effects (mem). In 4p, ally VFX is the main noise source. Draw order: floor telegraphs > enemies > own VFX > ally VFX at ~40% alpha.
- **Segmented HP bar.** Lost Ark uses multi-line bars (`x100`); players use bar counts as cues for the next mechanic ([gameplay.tips](https://gameplay.tips/guides/lost-ark-why-cant-i-see-the-boss-hp-bar.html)). Hades bosses show phase ticks on the bar (mem). For us: tick marks at phase thresholds and the Surge threshold.
- **Second bar = state.** Lost Ark stagger meter sits under HP ([gamepressure](https://gamepressure.com/lost-ark/stagger/zbf7f8)). Damien shows a fail counter by the timer ([strategywiki](https://strategywiki.org/wiki/MapleStory/Damien)). For us: poise bar + optional counter, no prose.
- **Named announcements.** RotMG and MapleStory bosses speak a line before a phase (mem). Short speech bubble, 1 line, no tutorial text. Fits AGENTS.md rule 1.
- **Practice / story mode.** MapleStory Lotus practice mode ([digitaltq](https://www.digitaltq.com/maplestory-lotus-remaster-guide)); Will story mode removes the Moonlight skill ([maplestorywiki](https://maplestorywiki.net/w/Will/Monster)).
- **Audio.** Each attack family gets one wind-up sound. Hades II Sirens fight ties attacks to music ([mobalytics](https://mobalytics.gg/hades-2/guides/how-to-beat-hecate), [epic](https://store.epicgames.com/news/how-to-take-down-every-boss-in-hades-2-so-far)).
- **Fairness test.** If a death replay shows what the player should have done, the telegraph works ([gamedeveloper](https://gamedeveloper.com/blogs/designing-for-difficulty-readability-in-arpgs), [molbv](https://molbv.github.io/blog/2025-07-08-boss-phases.html)).
- **Cozy guardrails (13+).** No inverted controls (Vykas charm style). No permanent loss inside a fight. Objective-based bosses (Toontown) and optional challenges (Dofus) give depth without forcing reflex skill.

## 3. Scaling 1 → 4 players

| Game | HP | Patterns | Targeting |
|---|---|---|---|
| RotMG | Adaptive: `HP = base × (1 + 0.1k + 0.008k²)`, k = players − 1. 2p ×1.11, 4p ×1.37, 8p ×2.09. Re-check every ~20 s ([realmeye rev 59](https://www.realmeye.com/wiki/hp-scaling/59)) | Same patterns | Many patterns aim at nearest player or random player |
| MapleStory | Fixed per difficulty (mem). Party shares a death count | Same | Marks (bombs, Stigma) per player |
| Lost Ark | Fixed party size (4/8). Solo raids: same main patterns, reduced rewards ([maxroll](https://maxroll.gg/lost-ark/resources/solo-raids-guide-collection)); HP and revive changes not confirmed | Gimmicks need N players in party mode | Role-free; gimmick picks random players |
| Toontown | Fixed (Corporate Clash tiers removed in v1.3.0) ([wiki](https://corporateclash.wiki.gg/wiki/Boss_Tiers)) | Same | Random toon |
| Children of Morta, Hades (no co-op) | Co-op enemy HP up per player (mem) | — | — |

Takeaways for us:
- HP sub-linear, like RotMG. Example: 1p ×1.0, 2p ×1.4, 3p ×1.75, 4p ×2.1 (players also add DPS; keep fight time roughly constant).
- Add pattern count, not speed: +1 tracked circle per player, +1 Surge beat at 3+ (matches main doc §3).
- Per-player marks (B3) scale naturally: one mark per player.
- Safe pads / soak counts = f(players), so co-op has to share space.
- Re-check player count on join/leave and on phase change, not mid-cast.

## 4. Top 5 additions for us

1. **Shuffled phase deck (#10)** — S–M. Runs feel different with no new art. Seeded, so replays match.
2. **Bullet ring with gap + spiral arms (#11, #12)** — M, both on B1. RotMG's core language; fills the Surge beat menu and fixes low density.
3. **Linked twins (#1)** — M. New boss shape for co-op and solo with existing attacks. Good Sanctum/Crypt finale variant.
4. **Stacking mark + cleanse spot (#2)** — M. Punishes facetanking without big damage spikes. Cozy-friendly: stun, not death.
5. **Optional challenge (#14)** — S. Difficulty for skilled players, zero cost for casual players, per-player in co-op.

Later (L): throwable ammo (#4) and objective-bar boss (#5). Best cozy fit, needs pickup/carry system.
