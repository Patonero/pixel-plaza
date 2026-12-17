## Weapon Spec: Cindermaw (v0.x)

### 1. Identity
- **Name:** Cindermaw (original name for the flaming wolf-head warhammer / Grond homage)
- **Role, one line:** Heavy siege warhammer. Trades speed for massive burst, poise breaks, shockwave crowd control, and a built-in furnace heat payoff.
- **Feel / references:** A walking siege engine—slow, committed swings, chunky hitstop, cracked earth decals, and a glowing iron wolf-head maw that literally heats up as you fight. Feels like a Monster Hunter Hammer mixed with a fiery battering ram.

### 2. Balance target
- **Compared to the current weapons** (sword, blaster, bomb, staff, axe, glaive):
  - **Damage:** Highest single-hit burst and poise damage in the game. Sustained DPS roughly on par with or slightly above the axe (~85–90 DPS) *if* landing core hits and heat-empowered blasts; noticeably lower if only grazing with shockwaves.
  - **Reach:** Short-to-medium melee (~95–115 px, similar to sword/axe). Shockwave rings and the charged fissure extend further (~135–160 px).
  - **Speed:** Slowest melee weapon. Heavy wind-up and long recovery (~550–750 ms per step), offset by shockwaves that stagger nearby enemies during recovery.
  - **Risk:** High. Whiffing a slam leaves you exposed during recovery, and slow startups can be interrupted if you mistime your commit.
- **Beats:** High-poise/armored targets, bosses (stagger windows), shielded enemies, and clustered slow-to-medium packs.
- **Loses to:** Fast kiting ranged enemies and erratic dashers that punish slow wind-ups.

### 3. Inputs

| Input                             | Move                    | Notes                                                                         |
| --------------------------------- | ----------------------- | ----------------------------------------------------------------------------- |
| LMB tap, combo step 1             | Drag Cleave             | Wide, heavy horizontal golf-swing; clusters enemies and builds heat           |
| LMB tap, combo step 2             | Overhead Slam           | Vertical smash; triggers Core + Shockwave (2-step combo)                      |
| LMB tap, combo step 3             | *(none — 2-step combo)* | Loops back to Drag Cleave                                                     |
| LMB hold (charge)                 | Underworld Fissure      | Charged slam with brief poise/hyper-armor; sends a jagged fiery crack forward |
| LMB during or right after a dodge | Siege Ram               | Drops the hammerhead forward like a battering ram, scooping light enemies     |

### 4. Each move

*Core passive — **Furnace Maw**:* Landing any direct hammer hit adds 1 Heat (max 3), shown diegetically by the wolf head's jaws and eyes glowing hotter. At 3 Heat, your next **Overhead Slam** or **Underworld Fissure** consumes all Heat to unleash a **Fiery Breath Cone** forward from the impact point.

| Move               | Wind-up / recovery              | Reach                               | Arc                                                         | Damage                           | Knockback                         | Poise damage                           | Special rule                                                                                                                        |
| ------------------ | ------------------------------- | ----------------------------------- | ----------------------------------------------------------- | -------------------------------- | --------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Drag Cleave        | Slow wind-up / ~550 ms recovery | Medium (~110 px)                    | Wide (~80° half-angle)                                      | High (~30)                       | High (sweeps inward/forward)      | High (~18)                             | Grants +1 Heat on hit; slightly steps forward                                                                                       |
| Overhead Slam      | Slow wind-up / ~700 ms recovery | Medium (~105 px)                    | Tight core (~30 px radius) + wide shockwave (~65 px radius) | Huge core (~52) / Low ring (~14) | Moderate core / High ring outward | Massive core (~32) / Medium ring (~12) | Two-stage impact (shockwave fires ~80 ms after core). At 3 Heat, blasts a Fiery Breath Cone forward (~150 px)                       |
| Underworld Fissure | Hold ~500 ms / ~750 ms recovery | Long line (~160 px × ~35 px wide)   | Narrow line                                                 | Huge (~55)                       | High outward from line            | Massive (~36)                          | Brief hyper-armor during late charge; leaves a brief smoldering crack that slows enemies. Consumes 3 Heat for wider eruption + burn |
| Siege Ram          | Fast startup / ~520 ms recovery | Short hitbox + ~110 px forward plow | Narrow front (~35° half-angle)                              | Medium (~26)                     | Very high at end                  | High (~22)                             | Scoops/pushes light enemies along the plow, ending in a small fiery knockback burst; grants +1 Heat                                 |

*(Exact ms, px, and damage numbers are **your call** for initial tuning—keep the relative feel vs. axe and glaive.)*

### 5. Abilities (3)

| Unlock | Name              | Emoji | Cooldown | What it does                                                                                                                                            | Tooltip line (what + when to use)                                                                        |
| ------ | ----------------- | ----- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Always | Battering Charge  | 🐺     | 8 s      | Lower the hammer and charge up to ~190 px toward the aim point, plowing light enemies forward and dealing bonus poise damage if slammed into a wall.    | Charge forward like a siege ram, shoving enemies in your path. Great for breaking lines or closing gaps. |
| Rank 2 | Stoke the Furnace | 🔥     | 10 s     | Slam the butt of the haft down to instantly gain max Furnace Maw Heat (3 stacks) and brief stagger resistance for 3 s.                                  | Instantly ignite max Furnace Maw heat and brace against interruption. Pop before a big slam.             |
| Rank 4 | Crater of Doom    | 🌋     | 14 s     | Short leap-slam that craters a wide zone (~95 px radius), dealing heavy poise damage and leaving a smoldering pit that burns and slows enemies for 4 s. | Smash the ground to leave a burning, slowing crater. Drop on bosses or choke points.                     |

### 6. Visuals
- **How it is held at rest:** Two-handed, angled diagonally low across the front (or rested over the right shoulder—**your call** on sprite readability), with the sculpted iron wolf-head snout pointing forward/outward so the glowing eyes and jaws are clearly visible from top-down.
- **Swing arcs and trails:** Heavy, thick dark-iron and ember trail on Drag Cleave; sharp vertical fiery blur + expanding concentric shockwave ring on Overhead Slam; jagged glowing magma crack on Underworld Fissure.
- **Hit particles:**
  - *Core impact:* Molten sparks + cracked, faintly smoking ground decal (persists 3–4 s).
  - *Shockwave ring:* Expanding dust ring and small rock debris.
  - *Max-heat Fiery Breath:* Bright orange-white flame cone bursting from the wolf's jaws.
- **Icon emoji:** 🔨
- **Sounds:** Deep sub-bass iron thud and heavy metallic *clang* on core hits, grinding stone rumble on shockwaves, and a subtle furnace roar / crackling ember swell as Heat hits 3. Avoid sharp sword-whoosh SFX.

### 7. Fixed vs. flexible
- **Must keep:** Flaming wolf-head silhouette, 2-step Cleave → Slam combo, two-stage Core + Shockwave impact on slams, Furnace Maw diegetic heat payoff, Siege Ram dash attack.
- **Can change while tuning:** All numeric values (damage, reach, recovery, poise, cooldowns), Heat stack count (3 vs. 4), whether smoldering ground decals deal minor burn or are purely visual on basic slams, and the exact Rank 2/4 ability kit.

### 8. Test scenario
- **Lantern Grove slimes:** Drag Cleave clusters a scattered pack; Overhead Slam crushes the front slime while the delayed shockwave pushes surrounding slimes back so you aren't immediately punished during recovery. Siege Ram plows a line of slimes across the clearing.
- **2 players vs. the Crypt boss:** The Cindermaw player looks for boss openings to land poise-shredding Overhead Slams and Underworld Fissures, triggering staggers while a faster teammate (sword or glaive) keeps up steady pressure.
