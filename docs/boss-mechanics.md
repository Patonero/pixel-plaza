# Boss & Elite Mechanics Library

A pool of mechanics to pull from when we design or retune elites and bosses. It is not a plan. Nothing here is committed to a release.

- Sources: three research passes (WoW, FFXIV, top-down/action games), merged and checked against our engine on 2026-12-20.
- Encounter and spell names come mostly from memory. Check a name before you quote it in public.
- Build cost: **S** = data/tuning only. **M** = new behaviour on the telegraph/phase system. **L** = new system.

## 1. Why elites and bosses are easy now

Data: a skilled solo Normal Crypt clear (v0.23.0) beat elites in 54–61% and the boss in 64% of target time, 0 deaths.

Facts from the code:
- An enemy starts a cast only when it has no live telegraph of its own (`server/combatEngine.ts`, enemy AI loop). So one boss shows **one telegraph at a time**.
- Boss patterns hold 2–3 attacks with 2.2–4.2 s cooldowns. Result: one telegraph every ~3 s. A skilled player dodges once, then has ~2 s of free damage.
- `shieldUntilAddsDead` makes the boss immune while its adds live. That lowers pressure at the point where the fight should peak.
- Elites have 2 phases and 2 attacks, no modifiers.

Conclusion: the cheapest levers are **density** (more than one telegraph live), **earned damage windows** (punish after a read, not free time), and **fixed-time segments** that DPS cannot skip. HP stays as is.

## 2. Shared building blocks

Most mechanics need one of these. Build a block once and many entries drop to S.

| Block | What it adds | Exists? | Unlocks |
|---|---|---|---|
| **B1 Telegraph sequence** | One cast spawns N telegraphs with per-step delay, offset and angle | No. One telegraph per cast | Combos, rotations, exaflare, sweeps, tile grids, chained in/out |
| **B2 Timed untargetable phase** | Phase with `durationMs`, boss immune, scripted pattern list, then resume | Partial: immune-until-adds-dead | Dodge phase, desperation move |
| **B3 Player-anchored telegraph** | Telegraph follows a player until it locks | No | Bomb carrier, spread, personal pulse, drop-a-pool |
| **B4 Persistent zones** | Hazard that stays after it resolves | **Yes**: `spawnHazardZone` (circle only) | Ground pools, shrinking arena (needs ring zone) |
| **B5 Cast cancelled by poise break** | Long cast with a bar; poise break cancels and stuns | Poise exists; cancel flag does not | Interrupt checks, stagger checks, shield-break race |
| **B6 Inverse resolve (soak)** | Telegraph that hurts the party if *nobody* stands in it | No | Towers, soak circles |
| **B7 Exposed state** | Boss takes +X% damage for N s, with VFX | No | Dodge-phase reward, punish windows, wall-charge stun |
| **B8 Forced displacement** | Enemy attack pushes players | Not found in code; check | Knockback into hazard, phase-change push |

Suggested order: B1 → B7 → B2 → B5. B1 alone fixes most of §1.

## 3. The dodge phase ("Surge")

The designer's idea, and the top pick in all three research passes.

### Rules from the reference games
- **Short.** 8–12 s solo. Over ~15 s reads as waiting.
- **One idea per beat.** Each ~2 s beat uses one shape family.
- **Ramp inside the phase.** Beat 1 is an intro. The last beat is the signature move.
- **Designed safe spots.** Every beat leaves a guaranteed gap. Random rain keeps minimum spacing (seeded).
- **Boss stays on stage**, centred and animated, with a visible charge bar that drains. The player must read "big move", not "game paused".
- **Pay it off.** A clean dodge gives a damage window. Without it, strong players lose DPS and feel punished.
- **Once per boundary.** Repeating intermissions is the most common complaint (WoW, D4 Lilith).

### Pitfalls for us
- Cone/line attacks snare. A snare inside a Surge can make a beat impossible. Surge attacks must not snare.
- Downed players must stay reachable: hazards skip ~60 px around them.
- Everything must fit the visible canvas.
- Fixed time alone pads the clock. The phase must also hit, or it adds no difficulty.

### Starting numbers (all tunable in `combatTuning.ts`)

| Parameter | Value |
|---|---|
| Trigger | Final phase (≤30%). Optional second Surge at 65% on Hard. Replaces `shieldUntilAddsDead` for that phase |
| Duration | 8 s solo, 4 beats. 10 s at 3–4 players, 5 beats |
| Wind-up | 1000 ms → 800 → 800 → 700. Floor 600 |
| Overlap | 1 shape, then 2 same family, then 2 mixed, then signature |
| Damage | Significant: 25–30% max HP per hit. No snare. No score or life cost beyond the damage itself |
| Safe gap | ≥ 2× player radius + dodge distance, every beat. Unit-tested on the pattern data |
| Coverage | ≤ 55% of the floor at any instant |
| Reward | Per player, 100% dodge only: no hit → boss **Exposed** 4 s, +50% damage from that player, free poise break. Any hit → no reward |
| Scaling | More shapes and +1 beat at 3+ players. Never faster wind-ups |

### Beat menu (existing shapes)
- **Spokes**: 4–6 lines from the centre, rotated 30° per beat.
- **Collapse**: ring from the edge, then a centre circle. In, then out.
- **Rain**: 3 + players circles at seeded spots with spacing.
- **Tracked**: 3 circles under each player, 400 ms apart.
- **Sweep** (Heigan): parallel full-width lines fire in order with one safe strip moving back and forth.
- **Exaflare**: circle rows march in from 2–3 walls, one step per 350 ms.
- **Signature**: ring + cone sweep, one safe sector, then Exposed.

Needs: B1, B2, B7.

## 4. Mechanic catalogue

Source tags: **W** WoW, **F** FFXIV, **A** action games. "Solo" = works with 1 player.

### 4.1 Movement and dodge patterns

| Mechanic | Rule | Example | Solo | Cost | Needs |
|---|---|---|---|---|---|
| In / out | Circle on boss (go out) or ring (go in) | F: Nael, Iron Chariot / Lunar Dynamo | Yes | S | — |
| Chained in/out | Out, then in 400 ms later | F: "chariot into dynamo" | Yes | M | B1 |
| In / mid / out bands | Circle + outer ring together; only the mid band is safe | W: Ragnaros, Engulfing Flames | Yes | S | — |
| Half-room cleave | 180° arc, often plus in/out → one safe quadrant | F: P1S, Gaoler's Flail | Yes | S / M | B1 for combo |
| Front + rear cones | Cone at facing and facing+180°; flanks safe | W: Onyxia, Flame Breath / Tail Sweep | Yes | S | — |
| Combo string | 2–3 telegraphs 250–400 ms apart (cone → mirrored cone → line) | A: Hades Theseus; Elden Ring Margit | Yes | M | B1 |
| Overlap | Second wind-up starts before the first resolves | A: Gungeon High Dragun | Yes | M | B1 |
| Rotating cones / beam | Cones at 45° steps, 250 ms apart, with a direction arrow | F: Rubicante; W: Mimiron | Yes | M | B1 |
| Exaflare | Circle rows march across the arena; step into spent spots | F: Exdeath O4S | Yes, best solo | M | B1 |
| Moving wall with gap | Chain of circles crosses the room, one slot missing | W: Al'Akir, Squall Line | Yes | M | B1 |
| Chasing puddles | Hazard fires 4–5× on one player, 300 ms apart | F: Titan; W: Ragnaros seeds | Yes | S | extend hazard timer |
| Echo attack | Telegraph resolves, then again 600 ms later | A: Elden Ring delayed swings | Yes | S–M | — |
| Tile grid | 4×4 tiles; set A lights, then set B 700 ms later | F: P6S Polyominoid | Yes | M | B1 (+ rect shape) |
| Proximity falloff | Damage scales with distance from impact; no safe spot, only a better one | F: Titan, Geocrush | Yes | M | damage-by-distance flag |

### 4.2 Earned damage windows

| Mechanic | Rule | Example | Solo | Cost | Needs |
|---|---|---|---|---|---|
| Punish window | Boss stuck 2–3 s after a big move, takes bonus damage. Shorten idle time between normal attacks to compensate | A: Souls recoveries; MH | Yes | M | B7 |
| Counter check | Marked telegraph; RMB shield in its last 200 ms → boss stagger | A: Lost Ark counters; Cuphead parry | Yes | M | — |
| Interruptible cast | 2–3 s cast bar; poise break cancels and stuns 1.5 s; else a big hit | W: Kel'Thuzad | Yes | M | B5 |
| Stagger check | Charged move; party deals N poise in time or eats a wipe-level hit. N scales by party size | A: Lost Ark; F: "break the cast" | Yes | M | B5 |
| Shield-break race | Absorb bar + 5 s cast; break it or boss heals 15% | W: Twin Val'kyr | Yes | M | B5 |
| Bait the charge into a wall | Line telegraph, boss dashes; hitting a wall stuns 3 s, Exposed | W: Sludgefist | Yes | M | B7 + dash |
| Armor bar | Damage ×0.6 until poise breaks strip armor | A: MH part breaks; Hades armor | Yes | M | — |
| Back-attack bonus | Bonus damage from behind; boss turns slowly | A: Lost Ark; Zelda Darknut | Yes | M | facing check |
| Guard break | Flagged attack goes through the RMB shield and staggers | A: Souls | Yes | S–M | — |

### 4.3 Positioning, soak, spread

| Mechanic | Rule | Example | Solo | Cost | Needs |
|---|---|---|---|---|---|
| Towers / soak | Circle must be occupied at resolve, else party hit or a shared life lost | F: TOP Program Loop; W: Maiden | Yes (1 tower, far from boss) | M | B6 |
| Bomb carrier | Circle follows a player 3 s, then explodes on allies, adds and boss | W: Baron Geddon, Living Bomb | Yes (a resource vs adds) | M | B3 |
| Spread | Circle on each player; overlaps hurt | F: O4S Flare | Yes | M | B3 |
| Stack / shared damage | Damage split across players inside | F: O4S Holy; W: Brutallus | No; 2+ only | M | B3 |
| Drop-a-pool debuff | Circle follows a player 4 s, then leaves a persistent pool | W: Grobbulus | Yes | M | B3 + B4 |
| Personal pulse | Each player emits a ring; hit = chip + 300 ms stagger | W: M+ Quaking | Yes | M | B3 |
| Fixate chase | Boss locks a player 5–7 s, ×1.4 speed; poise break ends it | W: Rezan | Yes | M | — |
| Move / stop | Icon on player; resolve checks velocity (moving or still) | F: O4S Fire III / Blizzard III | Yes | M | velocity check |
| Gaze | Facing the boss at resolve → 1.5 s stun | F: P8S | Yes | M | facing check |
| Polarity | Solo: stand on your colour half; colours swap every 10 s | W: Thaddius | Solo variant | M | — |

### 4.4 Adds

| Mechanic | Rule | Example | Solo | Cost | Needs |
|---|---|---|---|---|---|
| Adds + boss keeps attacking | Replace the add-shield with boss attacks at a reduced rate | W: Ragnaros transition; A: Hades | Yes | S | — |
| Nails DPS check | Add-shield gets a timer; boss nukes per surviving add | F: Ifrit, Infernal Nails | Yes | S–M | timer + fail cast |
| Runners | Slow adds walk to the boss; each arrival buffs or heals it | W: Ragnaros, Sons of Flame | Yes | M | — |
| Explosive orb | 1-hit add, growing circle; kill it before it detonates | W: M+ Explosive | Yes | S–M | — |
| Linked adds | Adds buff the boss while alive; a line shows the link | A: Hades Furies; W: councils | Yes | M | — |
| Fake copies | Boss splits; one is real, copies hit soft | W: Skeram; A: Grimm | Yes | M | — |
| Clone replay | A ghost repeats the boss's last attack 2.5 s later from a new spot | F: E8S Mirror, Mirror | Yes | M | delayed replay |
| Charged adds | Boss cast tints adds; tint picks their detonation shape | F: Silkie | Yes | M | — |
| Kill in position | Add death drops a zone; lure the boss onto it | W: Kael'thas | Yes | M | B4 |

### 4.5 Arena and enrage

| Mechanic | Rule | Example | Solo | Cost | Needs |
|---|---|---|---|---|---|
| Shrinking arena | Persistent edge ring; inner radius shrinks per phase | W: Lich King, Quake | Yes | M | B4 ring zone |
| Ground pools | Hazards leave pools for 20 s, cap ~5 | W: Grobbulus | Yes | S | B4 exists |
| Knockback into hazard | Push 200 px; edges and pools hurt | F: Titan UWU | Yes | M–L | B8 |
| Line-of-sight hide | Room-wide blast; hide behind pillars | W: Sindragosa | Yes | L | occlusion |
| Phase speed-up | Per-phase wind-up and cooldown multipliers | A: Cuphead; W: Faerlina frenzy | Yes | S | new phase fields |
| Soft enrage | Each loop: wind-up ×0.9 (floor 600), +1 puddle | F: UWU; W: Gruul | Yes | S–M | — |
| Hard enrage | At 1.6× target time, an unavoidable room-wide cast | F: UCoB | Yes | S | — |
| Desperation move | At ~10%, one long signature sequence | A: Malenia; Cuphead finals | Yes | S once B2 exists | B2 |
| Grab | Rare short cone, slow subtle wind-up, 60% max HP | A: Souls; MH Rajang | Yes | S | — |

### 4.6 Memory

| Mechanic | Rule | Example | Solo | Cost | Needs |
|---|---|---|---|---|---|
| Quote / icon tell | Speech bubble shows the next 2 shapes; then telegraphs use a 450 ms wind-up | F: Nael quotes | Yes | S–M | B1 |
| Numbered order | Numbered circles detonate in order, 500 ms apart | F: TEA Limit Cut | Weak solo | M | B1 |
| Stored attack | Icon on the boss; resolves 6–10 s later during another mechanic | F: UWU, Pandaemonium | Yes | M | — |

## 5. Elite affixes

Model: Diablo elites, WoW Mythic+, Hades elite perks. Lesson from PoE Archnemesis: too many opaque mods become unreadable.

Rules:
- 1 affix on normal elites, 2 on deep elites. Cap 2.
- One shape + one rule per affix. It renders with existing telegraphs or a tint.
- An icon badge on the Target Frame, no prose.
- Seeded per run, so the same seed gives the same affixes.
- Change behaviour, not HP.

| Affix | Rule | Cost |
|---|---|---|
| Hasted | ×0.8 wind-up and cooldown, +15% move. Twist mutator exists | S |
| Molten | Drops a hazard pool where it stood every 3 s | S (B4) |
| Frozen | Circle under a random player every 5 s, snares | S (boss hazard timer) |
| Volatile | Circle explosion on death, 900 ms. Twist mutator exists | S |
| Spokes | 2 rotating lines around the elite every 6 s | M (B1) |
| Bolstering | Gains a shield when a nearby add dies; forces kill order | M |
| Vengeful | Ring retaliation on poise break | M |
| Warded | Immune until a linked totem dies; totem respawns once | M |
| Counterstrike | One counterable attack per cycle | M |

Opt-in tier: a run "Vow" toggle (Hades Heat) adds affixes and boss remixes for better rewards. Cost M.

## 6. Top picks across all three passes

| Pick | Picked by | Cost | Why |
|---|---|---|---|
| Surge dodge phase + Exposed reward | W, F, A | M | The designer's idea; fixed time; reward avoids dead time |
| Telegraph sequences: combos, overlap, exaflare | A, F | M (B1) | Fixes the one-telegraph-per-3-s root cause |
| Interrupt / stagger / shield-break checks | W, A | M (B5) | Uses poise; punishes passive play |
| Elite affixes (Hasted, Molten, Frozen, Volatile) | A | S | Variety and difficulty, mostly data |
| Replace add-shield with "boss keeps attacking" or nails timer | A, F, W | S | Removes the pressure dip in phases 2–3 |
| In/mid/out bands, front/rear cones | W, F | S | Data-only variety now |
| Towers | F | M (B6) | Pulls the solo player off the boss |
| Wall-charge stun | W | M | Positioning creates the damage window |
| Fixate chase | W | M | Stops boss-camping |

## 7. Decisions (2026-12-20)

- A Surge hit deals significant damage and removes that player's payoff. Only a 100% dodge earns Exposed. No partial reward.
- Elites get affixes.
- Co-op rewards are per player (Surge payoff, Exposed bonus).
- Player knockback (B8): yes, for specific enemy mechanics only. Not on every enemy hit.
