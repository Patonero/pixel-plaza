# Elite Affixes — Research Pass 2

Extends `docs/boss-mechanics.md` §5. The §5 list (Hasted, Molten, Frozen, Volatile, Spokes, Bolstering, Vengeful, Warded, Counterstrike) is not repeated here except in the rolling and ship tables.

- Cost: **S** = data/tuning. **M** = new behaviour on telegraph/phase system. **L** = new system.
- Block refs (B1–B8) are from `boss-mechanics.md` §2.
- Code hooks checked: `TWIST_MUTATOR_IDS` (`shared/dungeons.ts:116`), `spawnHazardZone` (`server/combatEngine.ts:4697`), `objectivePoints` + `pathParMs` (`server/dungeonRun.ts:393`, `server/dungeonScoring.ts`), daily Sunbeam caps (`shared/combatTuning.ts:254`).
- Affix effects from Hades, Gungeon, Lost Ark, Halls of Torment, Soulstone Survivors are from memory. Fandom pages returned HTTP 402. Verify before quoting.

## 1. Lessons: fun vs hated

### 1.1 Pair spikes, not single affixes, cause the hate
- PoE devs: "Archnemesis mods are designed so that certain pairs are very challenging to overcome." Those fights "were occurring far too often". Fix: default 1 mod, chance of 2–3 (was default 2, up to 4). https://pathofexile.com/forum/view-thread/3267053
- 3.19.1 capped boss-fight and no-loot rares at 2 mods. https://www.pathofexile.com/forum/view-thread/3307981
- 3.19.0d: rares with 2–3 mods got 15% less life. Lesson: more mods → less HP, not more. https://poedb.tw/us/Version_3.19.0
- D3: Fast is "most dangerous" with movement-impairing mods (Waller, Jailer). CC + burst combos (Arcane + Jailer/Waller/Vortex) one-shot players. https://di.diablowiki.net/Boss_mods , https://di.diablowiki.net/Arcane_Enchanted
- D4 Mortar: overlapping ground indicators stack into large damage in a small area. https://maxroll.gg/d4/resources/elites-affixes
- **Rule for us:** keep a banned-pair table. Never pair a lock (snare, root, pull, wall) with a burst. Never pair two zone-denial affixes in a small arena.

### 1.2 Readability
- Opaque-on-sight mods (PoE Archnemesis had 40+ with unique VFX) fail in a fast game. Players cannot read 3–4 overlays at once. https://www.poewiki.net/wiki/Archnemesis_modifier
- WoW Entangling got a max-range visual and a distinct sound after feedback. Snare 50% → 30%. https://www.wowhead.com/news/blizzard-responds-to-season-2-mythic-affix-feedback-and-upcoming-changes-332312
- Hades II: armored elites get a yellow outline and an extra bar; immune to stun/knockback until the bar breaks. One clear signifier per state. https://hades.fandom.com/wiki/Gameplay_mechanics/Hades_II
- Gungeon Jammed: one colour (red/black) means "hits harder, pays more". Zero learning cost. https://enterthegungeon.wiki.gg/wiki/Curse
- D4 Teleporter: 0.33 s cast; guides say you cannot react. Below ~400 ms wind-up = no counterplay. https://maxroll.gg/d4/resources/elites-affixes
- **Rule for us:** every affix uses an existing telegraph shape or a tint. One icon. No affix with a tell under 450 ms.

### 1.3 Counterplay must be in the player's hands
- WoW Sanguine: most-hated affix. Pools heal enemies; one pool under a ranged mob extends the fight. The counterplay (move the mob) is the tank's, not yours. https://us.forums.blizzard.com/en/wow/t/which-affix-do-you-think-needs-to-go/558674
- WoW Quaking: hated by healers. One pause = wipe. Punishes the group for one player. https://us.forums.blizzard.com/en/wow/t/a-discussion-on-m-affixes-going-into-df/1338530
- WoW Necrotic, Inspiring: "more anti-fun than anti-progress." Key levels were near other weeks, so they added frustration, not difficulty. Necrotic punished one role. Nerfs did not fix the shape. https://raiderio.com/news/411-goodbye-to-necrotic-and-inspiring-a-retrospective-on-discontinued-affixes
- WoW 11.0.2 removed all old affixes and moved to player buffs (Xal'atath's Bargain). Blizzard dropped "punish" affixes for "pick-up power". https://warcraft.wiki.gg/wiki/Mythic%2B_affix
- MH Frenzy: hunter "overcomes" infection by attacking; reward is +Affinity. Aggression is the counterplay and the reward. https://game.capcom.com/manual/MH4U/en/page-63.html
- **Rule for us:** counterplay = dodge, reposition, shield, or hit a target. Never "wait", never "one specific player must do X".

### 1.4 Melee interaction
- Our players fight at melee range. Thorns/reflect and on-hit retaliation without a tell punish the main verb. D3 Reflects Damage is a common complaint; D4 dropped it from the base pool. https://maxroll.gg/d4/resources/elites-affixes
- WoW Bursting/Explosive split opinion: fine for melee-heavy groups, bad for others. https://us.forums.blizzard.com/en/wow/t/which-affix-do-you-think-needs-to-go/558674
- RoR2 Overloading: shield regen after 7 s no damage. Rewards sustained pressure, which melee does well. https://riskofrain2.wiki.gg/wiki/Elites
- **Rule for us:** retaliation must be telegraphed (Vengeful ring in §5 is OK). No passive thorns.

### 1.5 HP inflation and stacking
- RoR2 elites: T1 ×4 HP ×2 dmg; T2 ×18 HP ×6 dmg. Works in a horde shooter with item scaling. We have no item scaling, so HP multipliers = tedium. https://riskofrain2.wiki.gg/wiki/Elites
- Grim Dawn heroes: 300+ hand-built heroes with unique skills instead of a shared random pool. Crate called D3 elites "just a pool of random affixes that all of them share." Hand-authored beats random at low content counts. https://www.grimdawn.com/guide/gameplay/monsters , https://forums.crateentertainment.com/t/grim-misadventures-6-of-rats-and-zombies/27933
- **Rule for us:** affixes change behaviour; HP stays. Hand-pick which affixes each elite archetype may roll (whitelist per elite).

### 1.6 RNG spikes in a seeded run
- Seeded runs make bad rolls repeatable. A banned pair that slips through ruins the seed for everyone, every time.
- Mitigation: validate the roll at generation; reroll on a banned pair with the same RNG stream.

## 2. Candidate affixes (new, not in §5)

| # | Name | Rule | Counterplay | Visual / icon | Solo vs co-op | Cost | Banned with |
|---|---|---|---|---|---|---|---|
| 1 | **Mortar** | Every 4 s, 3 circles (r 50px) land around a random player, 900 ms tell | Step out | 3 small rings; icon: shell | Targets 1 player; co-op spreads load | S (exists: timed circle) | Frozen, Tethered |
| 2 | **Arcane Beam** | A line rotates 360° around the elite over 8 s, every 12 s | Circle-strafe with the beam; stay on far side | Thin purple line; icon: eye | Same | M (B1 rotating line) | Spokes, Jailer, Waller |
| 3 | **Waller** | Spawns a short wall segment (blocks movement) behind the target every 10 s; breakable by 2 hits | Break it or path around | Stone line; icon: brick | Co-op: one wall per target cap 2 | M (dynamic collider) | Arcane Beam, Mortar, Molten |
| 4 | **Jailer** | 1.2 s tell circle on a player; if hit, rooted 1 s. No damage | Dodge or shield | Chain ring; icon: shackle | Co-op cap 1 rooted at a time | S–M (root status) | Any burst: Arcane Beam, Mortar, Berserk |
| 5 | **Vortex** | Every 9 s, pull all players 80px toward the elite, 700 ms tell (inward arrows) | Dodge through; shield negates | Inward chevrons; icon: spiral | Same | M (B8 inverse) | Molten, Volatile, Frozen |
| 6 | **Overcharged** | Half HP is a blue shield; regen if no damage for 4 s | Keep pressure | Blue bar segment; icon: battery | Co-op: trivial; scale regen delay with players | M (shield bar) | Warded, Bolstering |
| 7 | **Mending** | Heals nearest wounded add 2%/s; on death drops a heal orb for players | Kill elite first or kill adds fast | Green tether; icon: leaf | Same | S–M | Bolstering, Overcharged |
| 8 | **Linked** | Elite and 1 add share HP pool; tether visible | Cleave both; position them together | Beam between them; icon: chain link | Same | M | Warded, Mending |
| 9 | **Berserk** | Below 40% HP: +25% size, ×0.75 wind-up, red tint (D4 Berserker) | Burst through or save dodge | Red tint + grow; icon: skull | Same | S | Hasted, Jailer |
| 10 | **Blinker** | Teleports behind the farthest player every 10 s; 600 ms shimmer at destination before arrival | Watch the shimmer; turn | Ghost outline; icon: bolt | Picks farthest → spreads co-op | M | Jailer, Fixated |
| 11 | **Fixated** | Locks onto one player for 6 s (marker over head); +30% move; others free-hit | Kite; teammates punish | Red tether + head marker; icon: target | Solo: always you, reduce to +15% | M (fixate exists in §4 list) | Blinker, Hasted |
| 12 | **Splitter** | On death, splits into 2 small non-elite copies (25% HP each) | AoE; position | Crack VFX; icon: split | Same | S (spawn on death) | Volatile (death-chain too long) |
| 13 | **Gilded** | Gold pillars spawn and explode after 1.4 s (circle). Kill drops bonus score orb | Avoid pillars | Gold column; icon: coin | Reward per player | S | Molten |
| 14 | **Shattering** | Slow homing orb (60px/s) chases a player for 6 s, explodes on contact or timeout | Outrun it; bait it away | Ice orb; icon: snowflake-shard | Co-op: pick random player | M (homing projectile) | Frozen, Jailer |
| 15 | **Executioner** | On death, a sword drops on each player's position after 1 s; must move | Keep moving after kill | Sword shadow; icon: sword | Per player | S (player-anchored circle, B3-lite) | Volatile |
| 16 | **Reprisal** | At 66% and 33%, gains a 15% barrier for 5 s; breaking it early staggers | Burst into the barrier | Gold bubble; icon: shield-crack | Co-op easier; scale barrier with players | M (B5) | Overcharged, Warded |
| 17 | **Thundering** | Stacking charge on hit; at 3 stacks player emits a ring that hurts allies nearby | Shield to block stacks; spread | Spark stacks over head; icon: cloud | Co-op only; disable solo | M | Vortex |
| 18 | **Gravebound** | Kill-order inverse of Bolstering: each add death heals elite 5% unless the add dies in a marked zone | Pull adds into the zone | Purple floor rune; icon: grave | Same | M | Bolstering, Mending |
| 19 | **Jammed** (meta-affix) | Red/black tint; ×1.5 damage, ×0.85 wind-up; ×2 score. Only rolled by opt-in Vow or late depth | Play clean | Red-black palette swap; icon: red skull | Same | S | Hasted, Berserk |

Notes:
- 1, 4, 9, 12, 13, 15, 19 reuse `spawnHazardZone`, timed circles, death hooks, or tint. Build first.
- 3 (Waller) needs dynamic collision on the pathfinder. Highest risk in the list; park until the grid supports it.
- 17 punishes allies; WoW Quaking lesson. Ship only if co-op testing shows players like it.

## 3. Rolling rules

### 3.1 Count
| Run position | Normal | Hard | Vow / late depth |
|---|---|---|---|
| Elite room 1 | 1 | 1 | 2 |
| Elite room 2 | 1 | 2 | 2 |
| Boss adds | 0 | 0 | 1 (PoE 3.19.1: cap mods in boss fights) |
- Hard cap 2 per elite. PoE went from 2–4 down to default 1 for this reason.
- Jammed counts as one slot and is never paired with a speed affix.

### 3.2 Seeding
- Roll from the run seed with a separate stream per room: `rng(seed, roomIndex, 'affix')`. Same seed = same affixes, independent of other RNG draws.
- Pick from the elite archetype's whitelist (Grim Dawn lesson: hand-curate per enemy). Ranged elite never gets Fixated; slow brute never gets Hasted+Berserk.
- After roll, check the banned-pair table. On a hit, redraw slot 2 from the same stream. Max 5 redraws, then drop slot 2.
- Twist mutator `hasted-elites` in the same room counts as Hasted; skip Hasted/Berserk/Jammed rolls there.

### 3.3 Banned pairs (global)
- Lock + burst: {Jailer, Vortex, Waller, Frozen} × {Arcane Beam, Mortar, Berserk, Molten, Jammed}.
- Two zone-denial: any two of {Molten, Frozen, Mortar, Gilded, Shattering}.
- Two shields/immunity: any two of {Warded, Overcharged, Reprisal, Bolstering}.
- Two speed: any two of {Hasted, Berserk, Fixated, Blinker, Jammed}.
- Two death effects: any two of {Volatile, Splitter, Executioner}.
- Two rotators: Spokes + Arcane Beam.

### 3.4 Target Frame
- Row of 16px icons under the elite name. Max 2. No text.
- Hover tooltip: name only (1 word). AGENTS.md §1.
- Nameplate gains a coloured rim per first affix (D4/Hades pattern). Rim colour = affix family (fire, frost, arcane, guard).
- On first spawn: icon pulse 600 ms. No banner, no prose.
- Each affix VFX must also show on the world sprite (tint, aura, orbit). The icon confirms; the world tells.

### 3.5 Scaling 1→4 players
- Keep affix rules flat; scale cadence, not damage.
- Player-targeted affixes (Mortar, Jailer, Shattering, Executioner): cadence ×(1, 0.85, 0.75, 0.7) by party size, each cast picks a random alive player.
- Pressure-check affixes (Overcharged, Reprisal, Mending): regen delay / barrier size ×(1, 1.25, 1.4, 1.5).
- Fixated: solo gets +15% move instead of +30%; co-op others get free hits, so full value.
- Thundering: disabled at party size 1.
- Rolls do not change with party size. Seed stays shareable.

## 4. Reward hooks

- Yes, but score, not raw Sunbeams. Sunbeams have daily caps and anti-abuse rules (#82, `combatTuning.ts:254`). Score already feeds rank → `rankPayoutMult`, which already pays Sunbeams.
- Mechanism: on affixed elite kill, `objectivePoints += affixPoints × affixCount`. Hook exists (`dungeonRun.ts:862` adds bonus objective points per room kind).
- Par time: affixes slow kills. Add `+N s` per affix to `pathParMs` so time bonus does not drop. Otherwise affixes reduce score, which reverses the incentive.
- Gilded and Jammed carry their own payoff (Gungeon: Jammed drops bonus rewards; RoR2 Gilded drops gold). Jammed ×2 elite points.
- Co-op: per-player, per decision §7. Points go to each player alive at kill; Executioner/Gilded orbs credited to the picker.
- Opt-in Vow (§5): +1 affix on every elite, +X% rank payout. Hades Heat model: player chooses risk, gets reward. https://rpgsite.net/feature/10287-hades-pact-of-punishment-heat-modifiers-and-how-to-maximize-your-rewards
- Do not reward "flawless vs affix" separately. Surge already owns the flawless payoff; two flawless rules confuse.

## 5. Top 6 to ship first

| # | Affix | Source | Cost | Why |
|---|---|---|---|---|
| 1 | Molten (§5) | D3/D4 | S | `spawnHazardZone` exists; teaches the system |
| 2 | Mortar | D3/D4 | S | Timed circles exist; pulls player off the elite |
| 3 | Berserk | D4 Berserker | S | Tint + tuning multipliers; changes the last 40% |
| 4 | Jailer | D3 | S–M | One root status; tests the banned-pair checker |
| 5 | Splitter | D4 | S | Death hook exists (volatile); rewards AoE |
| 6 | Overcharged | RoR2 | M | Rewards sustained melee pressure; one shield bar reused later by Reprisal/Warded |

- Ship with: banned-pair table, per-archetype whitelist, Target Frame icons, `objectivePoints` + par adjustment.
- Hasted and Volatile exist as twist mutators; promote to affixes in the same PR at no cost (6 → 8 live).
- Next wave: Vortex (needs B8), Arcane Beam (needs B1), Fixated, Reprisal (B5).

## Sources
- PoE Archnemesis Rare Changes Part 2: https://pathofexile.com/forum/view-thread/3267053
- PoE 3.19.1 notes: https://www.pathofexile.com/forum/view-thread/3307981
- PoE 3.19.0 (poedb): https://poedb.tw/us/Version_3.19.0
- PoE Archnemesis modifier list: https://www.poewiki.net/wiki/Archnemesis_modifier
- WoW Mythic+ affix list and removals: https://warcraft.wiki.gg/wiki/Mythic%2B_affix
- Raider.IO Necrotic/Inspiring retrospective: https://raiderio.com/news/411-goodbye-to-necrotic-and-inspiring-a-retrospective-on-discontinued-affixes
- Blizzard forums, affix opinions: https://us.forums.blizzard.com/en/wow/t/which-affix-do-you-think-needs-to-go/558674 , https://us.forums.blizzard.com/en/wow/t/a-discussion-on-m-affixes-going-into-df/1338530
- Wowhead, S2 affix feedback: https://www.wowhead.com/news/blizzard-responds-to-season-2-mythic-affix-feedback-and-upcoming-changes-332312
- D4 elite affixes (Maxroll): https://maxroll.gg/d4/resources/elites-affixes
- D3 elite affixes (Maxroll): https://maxroll.gg/d3/resources/elite-affixes
- D3 boss mods (diablowiki): https://di.diablowiki.net/Boss_mods , https://di.diablowiki.net/Arcane_Enchanted
- RoR2 elites: https://riskofrain2.wiki.gg/wiki/Elites
- Grim Dawn monsters: https://www.grimdawn.com/guide/gameplay/monsters ; dev post: https://forums.crateentertainment.com/t/grim-misadventures-6-of-rats-and-zombies/27933
- Gungeon Curse/Jammed: https://enterthegungeon.wiki.gg/wiki/Curse
- Hades II mechanics: https://hades.fandom.com/wiki/Gameplay_mechanics/Hades_II
- Hades Pact of Punishment: https://rpgsite.net/feature/10287-hades-pact-of-punishment-heat-modifiers-and-how-to-maximize-your-rewards
- MH4U Frenzy manual: https://game.capcom.com/manual/MH4U/en/page-63.html
- MH Wilds Frenzied/Tempered: https://www.icy-veins.com/monster-hunter-wilds/news/tempered-monsters-return-in-monster-hunter-wilds-but-with-a-twist/

Not researched with sources (memory only, or no useful result): Last Epoch, Torchlight, Halls of Torment, Soulstone Survivors, Lost Ark.
