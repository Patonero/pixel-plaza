# PixelPlaza — Design Document (v0.2 Live → v1.0 Cozy Browser MMO)

> **Tagline:** *Walk around. Say hi. Hang out—and adventure together—in 2D.*
> **Genre:** Cozy 2D browser MMORPG ("social hangout first, opt-in cozy MMO depth")
> **Status:** Phases 1–3 shipped (P1.1–P3.4, Fly.io launch) · Phase 4 planned (`#28`–`#30`) · **v1.0 Cozy MMO Expansion Blueprint**

---

## 1. Vision & Evolution

PixelPlaza started as a zero-friction 2D avatar hangout (*Sunbeam Plaza*, *Rooftop Lounge*, *Cozy Library*). Every system in the **v1.0 Cozy MMO Expansion** protects that original magic: **social rooms stay 100% peaceful, approachable, and uncluttered**, while players can step through glowing portals or click familiar world props to fish with friends, brew lattes, play tabletop/arcade minigames, join a cozy Club, decorate a personal Loft, or team up for lighthearted, non-punitive PVE encounters.

### Guiding Pillars
1. **Hangout First, Game Second** — Inspired by *WEBFISHING*, *Club Penguin*, *Habbo*, *Palia*, and *Sky: Children of the Light*. You should never feel forced into combat or spreadsheets just to socialize.
2. **Positive-Sum Multiplayer Only** — Shared gathering nodes, "one-hit tag" shared combat credit, proximity fishing luck, and drop-in co-op brewing. Seeing another player is **always** good news.
3. **Steve Krug's *"Don't Make Me Think!"* HUD Budget** — At least **85% of the viewport remains open 2D world**. New MMO systems fold into our 4 existing UI anchors via progressive disclosure rather than spawning permanent toolbars or corner minimaps.
4. **Ponytail Minimalism (YAGNI Architecture)** — Evolve our existing `React 19 + HTML5 2D Canvas + Node 22 + Hono + ws + node:sqlite` stack deliberately. No premature microservices, heavy game engines, or Protobuf rewrites before single-node limits are reached.

---

## 2. What's Already Shipped (v0.1 – v0.2 Baseline)

- **Auth & Persistence:** Discord OAuth2 + instant Guest Mode, HMAC-SHA256 signed `HttpOnly` cookies, and Node 22 `node:sqlite` (WAL mode) storing `user_profiles` (`avatarId`, `avatarCustom`, `statusText`, `nameColor`) and `arcade_scores`.
- **2D World & Movement:** 3 themed `1200×800` rooms (*Sunbeam Plaza*, *Rooftop Lounge*, *Cozy Library*) with offscreen static-layer caching, WASD/arrow controls, cached-grid **A* click-to-move pathfinding** with line-of-sight smoothing, walkable edge portals, and `?room=` invite deep-links.
- **Social & Interactive Props:** 6 starter presets + mix-and-match Wardrobe, floating speech bubbles, optional `260px` **Nearby** proximity chat with canvas earshot ring, quick emotes (`1–5`), procedural Web Audio chimes & room-synced jukebox loops, sittable benches/logs/sofas, **Star Catch Arcade**, and click-avatar **Player Cards** (Wave, local Mute/Hide).

---

## 3. UI/UX Principles — Steve Krug's *"Don't Make Me Think!"* at MMO Scale

Expanding from a hangout into an MMO is where most browser RPGs collapse into cluttered 2005-style spreadsheets. PixelPlaza avoids HUD creep by anchoring every new system into **4 existing screen landmarks** and enforcing **progressive disclosure**:

| Krug Principle                                    | Cozy MMO Rule for PixelPlaza                                                                                                                                                                                                                                                                                                                                                                                    |
| :------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Self-Evident Over Self-Explanatory**         | Peaceful rooms show **zero** HP bars, combat hotbars, or minimaps. Adventure hearts (`3 pips`) and tool/bonk actions appear *only* when you cross into an adventure room or pick up a tool.                                                                                                                                                                                                                     |
| **2. Design for Scanning, Not Reading**           | No scrolling quest logs or multi-page codex prose. Cap HUD tracking to **1 pinned quest chip** (`Sunfish 1/3`), use silhouette grids in the Museum Codex, and limit landmark lore to 1-line canvas bubbles.                                                                                                                                                                                                     |
| **3. Fold Into Existing Conventions (4 Anchors)** | ① **Top-left pill**: District Atlas Map + Quests Journal (`L`) + Live Crowd Badges + Friends/Club tab + clickable 1-Pin Quest Chip. ② **Top-right cluster**: Sunbeam Token pill + single-tray Pocket Inventory + Mute/Music + Wardrobe/Look. ③ **Target Frame + Right-Click Context Menu**: Left-click selects any Player/NPC/Mob in a compact top-center Target Frame; right-click opens target-scoped actions (Player: Wave, Gift, Friend, Follow, Trade, Mute/Hide; NPC: Talk, Gift); left-clicking an NPC walks into melee range and opens a dedicated NPC Dialogue/Quest window. ④ **Bottom Contextual Pill (`nearbyProp`)**: `[E]` interact & auto-fading 3–4 slot Tool/Combat bar. |
| **4. Make Clickable Things Obvious**              | Hovering NPCs, players, critters, and interactive props shows crisp unobtrusive hover rings (plus micro-labels on props); NPCs use distinct warm-amber plates/ground rings so they never blend into players or scenery. Clicking an NPC or prop walks you into range and interacts automatically. Reversible actions apply **immediately**—no "Save/Apply/Are you sure?" modals. |
| **5. Preserve User Goodwill**                     | Never hijack chat typing (`WASD`/`Space`/`1–5`/`E`/`M`/`L` always guard `document.activeElement`). No XP/item loss on fainting, no FOMO streak penalties, and walking away cleanly exits NPC dialogue, Follow, Fishing, or Tabletop seats. |
| **6. Show, Don't Explain (Zero UI Bloat)**        | Avoid noisy AI-style instructional filler ("Click here to…", "Completes automatically…"). Communicate affordances visually via icons, badges, hover rings, and crisp 1–3 word labels; reserve full sentences strictly for in-world NPC dialogue and landmark lore. |

### Target Cozy MMO HUD Wireframe

```text
+-----------------------------------------------------------------------------+
| [● Sunbeam Plaza · 12 ▾][Map][Invite]          [☀ 145][🎒][♫][🔊][Avatar ▾] |
|  └─ (optional 1-pin chip: "Catch Sunfish 1/3")                              |
|                                                                             |
|                        85%+ OPEN 2D WORLD CANVAS                            |
|      (Hub Cities, Glowing Portals, Shared Nodes, Drop-In Tables,            |
|        Ambient NPCs, Speech Bubbles, Opt-In Adventure Encounters)           |
|                                                                             |
|  [Plaza Chat (collapsible)]         [E] Fish at Pier / Play / Sit           |
|  +------------------------+    (only appears near prop or in combat room)   |
|  | Lyra: Anyone for C4?   |                                                 |
|  +------------------------+                                                 |
|              [Room ▾ | Say something...     ][➤]  [👋][❤️][😂][✨][🎉]     |
|           (In adventure rooms, 1–4 swaps cleanly to Bonk / Cheer / Dash)    |
+-----------------------------------------------------------------------------+
```

---

## 4. World, Cities & Districts

Inspired by *Club Penguin*'s illustrated island map, *Habbo*'s live-occupancy navigator, *MapleStory*'s iconic hub towns, and *Palia*'s compact *Kilima Village*, PixelPlaza expands via **hub-and-spoke `1200×800` districts** rather than sprawling empty chunk-streamed terrain.

```mermaid
flowchart TB
  Rooftop["🌌 Rooftop Lounge\n(Twilight DJ · Stargazing)"]
  Harbor["⚓ Harbor Boardwalk\n(Pier Fishing · Lighthouse · Docks)"]
  Plaza["☀️ Sunbeam Plaza\n(Central Hub · Fountain · Café · Arcade)"]
  Library["📚 Cozy Library\n(Community Museum · Codex · Hearth)"]
  Market["🏮 Lantern Market\n(Catalog Stalls · Town Board · Seasonal Hub)"]
  Meadow["🌼 Whispering Meadow\n(Foraging · Bug Catching · Picnics)"]
  Grove["⚔️ Lantern Grove (Opt-In PVE)\n(Telegraphed Critters · Co-op Mini-Boss)"]
  Clubs["🏠 Instanced Club Lounges & Personal Lofts\n(club:<id> · home:<userId>)"]

  Rooftop <-->|North Portal| Plaza
  Harbor <-->|West Portal| Plaza
  Plaza <-->|East Portal| Library
  Plaza <-->|South Portal| Market
  Library <-->|East Portal| Meadow
  Meadow <-->|South Trail| Grove
  Market -.->|Room Atlas / Invite| Clubs
```

### World Systems
- **One-Click Illustrated District Atlas:** Clicking the top-left room pill (or pressing `M`) opens an illustrated map of all districts with live `RoomSummary.onlineCount` crowd badges (and friend pins) so players always know where the hangout is happening—preventing ghost-town dilution.
- **Environmental Storytelling Props:** Extend `InteractiveProp` with `kind: 'landmark'` and a 1-sentence `loreLine` (`<=80 chars`) rendered as a clean canvas bubble that auto-closes when you walk away (*OSRS* examine charm without modal walls).
- **Data-Driven Seasonal District Overlays:** A single `getActiveSeason()` helper (`spring | summer | autumn | winter`) swaps ambient particles (sakura petals → fireflies → autumn leaves → snow) and palette tints in `drawPlaza.ts` while keeping obstacle/portal geometry identical so spatial muscle memory never breaks.

---

## 5. Social Graph: Friends, Hangout Crews & Cozy Clubs (Guilds)

Grounded in *Sky: Children of the Light*, *WEBFISHING*, *Palia*, *Gather.town*, *FFXIV Free Companies*, and *Habbo Groups*:

### Friends & Ephemeral Hangout Crews
- **1-Click Friend Pin & Join-Friend Warp:** Add `+ Friend` directly on `PlayerCard.tsx` (backed by a `friendships` SQLite table—no 12-character friend codes!). Friends appear in a compact tab inside the top-left popover with live room status and a 1-click **Join** warp that drops you ~36px beside them with a soft canvas warp ripple.
- **Discord Mutual-Server Discovery:** Because Discord OAuth2 doesn't expose user friend lists, optionally add the `guilds` scope to highlight *"Shared Server"* pills on players who share a Discord community with you, paired with deep-link invites (`/?room=<id>&x=<x>&y=<y>`).
- **Ephemeral Hangout Crew (Parties):** In-memory crews of up to 6 players (zero DB schema) that share a subtle matching foot-ring on canvas, a 1-click **Follow** tether (cancels instantly on WASD/click), and a non-blocking `"Crew moved to Rooftop Lounge — Follow?"` prompt when a teammate crosses a portal.
- **Beat-Synced Group Emotes & Room Guestbooks:** Typing `:)` / `<3` / `o/` automatically triggers matching emotes; nearby `party`/`sparkle` emotes lock to the room jukebox beat; each district includes a physical chalk/ledger `guestbook` prop storing the latest 20 short visitor notes.

### Cozy Clubs (Guilds)
- **Club Tags & Preset Pixel Emblems:** Create a Club in 3 fields (*Name*, *2–4 char Tag*, *Preset Canvas Emblem* from 12 curated icons—no custom image upload moderation risk!). Displays cleanly as `[TAG]` beside canvas nameplates.
- **Drama-Free 2-Role Permissions:** Only two roles (`Host` and `Member`) and two plain-English switches (`Public Room`, `Members Can Decorate`). No officer rank matrices, guild banks, or competitive leaderboards.
- **Instanced Club Lounge & Pin-and-Swap Decor Slots:** Every club lazily instantiates a shared `club:<clubId>` room template with 8–12 pre-placed collision-safe decor slots (rugs, posters, plants, string lights) stored in `clubs.decor_json`—preventing doorway griefing while enabling instant collaborative decorating.
- **Weekly Hearth Vibe Meter:** Passive, zero-FOMO co-op progress bar displayed diegetically on the clubhouse hearth; hanging out together, playing jukebox tracks, and running minigames gently lights up cozy ambient perks (lantern sparkles, bonus jukebox track).

---

## 6. Data-Driven Cozy Combat, Stances & Challenge Progression

Adapted from *Fantasy Life* (tool-driven role switching), *FFXIV* (readable boss choreography + prestige clears), *Palia* (positive-sum credit), and *Stardew Valley* (escalating optional dungeon challenge). Peaceful hubs (*Sunbeam Plaza*, *Rooftop Lounge*, *Cozy Library*, *Harbor Boardwalk*, *Lantern Market*) stay **100% combat-free**; challenge-seekers opt in through adventure portals.

### 6.1 Spiral Knights-Style Action Combat (Zero Class Lock-In)
Each Stance is one weapon archetype. Players hot-swap with `1`/`2`/`3` (no character rerolling). Depth comes from one weapon, a shield, swaps and positioning, not an ability bar. Inside Adventure Zones a compact combat bar slides up; in social rooms it stays hidden.

**Controls:** `LMB` attack (tap = combo, hold = charge attack) · `RMB` / `Shift` hold = shield · `1`–`3` hot-swap · `Space` dodge-roll (i-frames) · `Alt+RMB` social context menu.

| Stance            | Weapon  | Tap                                       | Hold (charge)                                   |
| :---------------- | :------ | :---------------------------------------- | :---------------------------------------------- |
| **Lantern Blade** | Sword   | 3-step combo (Quick → Cross → Solar Cleave) | Solar Vortex: 360° slash + forward shockwave    |
| **Starbow**       | Blaster | Bolt, 3-shot clip, reload                 | Pulsar Orb: piercing, explodes, snares          |
| **Hearth Mender** | Bomb    | Fused bomb (max 1, 250ms root): damages foes, heals allies, never the owner | Supernova: bigger radius + pull, revives fainted allies (not the owner) |

**Shield:** has its own HP. Regen (12/s) starts 2s after the last hit and only while lowered. Breaks for 6s. Raising it Bumps nearby foes and opens a 200ms **Perfect Guard** window. A Perfect Guard stuns the attacker by kind: critter 1.5s, miniboss 1.2s, boss 0.9s.

**Bump:** knockback and stagger on every foe in range. 2s cooldown. A bump that hits costs 15% shield max HP and can break the shield.

**Poise:** every player hit adds stagger (sword 8/10/20, charge 55, bolt 5, orb 35, bomb 10, Supernova 55, bump 12). Max poise: critter 30, miniboss 110, boss 260; it drains 25/s after 1.5s without a hit.
At max the foe breaks: its telegraphs clear, it is stunned (900/700/500ms by kind), then takes no stagger for 2.5s. Knockback is separate.

**Anti-exploit rules (server-authoritative):**
- Shield-cancel and swap-cancel cut recovery down to `COMBAT_TUNING.cancel.lockFloorMs` (250ms), never to 0.
- Lowering the shield locks attack and charge for `COMBAT_TUNING.shield.lowerLagMs` (250ms).
- Perfect Guard only arms if the shield was down for `COMBAT_TUNING.shield.perfectGuardRearmMs` (900ms).
- Enemy telegraphs never resolve faster than `COMBAT_TUNING.enemy.minTelegraphMs` (500ms).
- Weapon swap has a `COMBAT_TUNING.cancel.swapCooldownMs` (150ms) cooldown; blaster reload keeps running while holstered.
- `combat_*` inputs are rate-limited to 30/s per client.

### 6.2 Scannable Gear & Stat Progression (Adventure-Scoped)
- **3 Readable Stats:** **Power** (damage/heals), **Haste** (recovery/charge/reload speed), **Spirit** (shield HP).
- **3 Gear Slots:** **Weapon** (sets Stance + Power), **Charm** (passives/Haste, often crafted by artisans), **Cloak** (Spirit + visual canvas cape).
- **Mastery Ranks:** Each Stance tracks independent mastery XP from adventure clears, unlocking cosmetic trails and titles—never locking friends out of playing together.

### 6.3 Reusable Data-Driven Engine (Zero Per-Boss One-Off Code)
Following game design best practices and Ponytail minimalism, **all player skills, critters, bosses, and dungeons are declared as data** in `shared/combat.ts` and executed by one shared server simulation loop (`server/combatEngine.ts`):

1. **Unified `AbilityDef` Schema** (powers *both* player kits and enemy/boss attacks):
   ```ts
   interface AbilityDef {
     id: string;
     shape: 'arc' | 'circle' | 'ring' | 'line' | 'cone' | 'self';
     range: number;
     radius: number;
     telegraphMs: number;    // 0 for instant player hits; 800–1400ms painted canvas shapes for enemy attacks
     cooldownMs: number;
     effects: EffectDef[];   // composed from 6 atomic primitives
     visual: string;         // reusable canvas particle/color preset
   }
   ```
2. **6 Atomic `EffectDef` Primitives:** `damage`, `heal`, `shield`, `haste`, `snare`, and `parry_window`. Every stance skill, Café buff pastry, and boss debuff composes strictly from these 6 primitives—no bespoke per-skill conditionals.
3. **Phase-Driven `EnemyDef` & `BossPhaseDef`:** A boss is ~40 lines of data defining base stats, HP-threshold phases (e.g., `100%` / `65%` / `30%`), and ordered/weighted `AbilityDef` pattern sequences (`cone-swipe → expanding-ring → safe-pillar-beam → summon-wisps`). Adding a new boss requires **zero new engine code**.
4. **Template-Backed `DungeonDef` & Difficulty Modifiers:** Dungeons reuse existing `RoomDefinition` templates (`encounter`, `switch-puzzle`, `campfire-rest`, `boss-arena`) lazily instanced by `RoomManager` (`dungeon:<dungeonId>:<partyId>`). Difficulty tiers (**Normal** vs **Starlit Hard Mode**) apply purely data-driven modifier tables (`hpScale`, `telegraphSpeedScale`, `bonusPatterns`, `rewardTableId`).

### 6.4 Escalating Challenge Tiers & Positive-Sum Rules
- **Tier 1 — Lantern Grove (Open Co-op):** Drop-in critters + periodic world Mini-Boss; **One-Hit Tag** shared credit (every contributor gets 100% rewards, zero kill-stealing).
- **Tier 2 — Sunken Lantern Crypt (1–4p Instanced Dungeon):** 3-room gauntlet (trash pack → co-op switch puzzle → multi-phase boss) with campfire checkpoints.
- **Tier 3 — Eclipse Sanctum (Starlit Hard Mode Boss Gauntlet):** Tight telegraph timing, multi-mechanic phase choreography, and **Bind-on-Pickup Prestige Rewards** (glowing weapon trails, animated cloaks, Boss Trophy statues for Personal Lofts, and Challenge Titles).
- **Zero-Toxicity Defeat Loop:** No XP loss, no gear breakage, no corpse runs. Hitting 0 hearts triggers a playful **Dizzy Faint**; teammates can **Cheer-Revive** you mid-fight, or a full wipe resets cleanly at the dungeon campfire.

### 6.5 Combat Tuning
- Knobs: `TUNING_KNOBS` in `shared/combatTuning.ts`. Each knob has a path, label, range, and unit.
- Open the panel: press `` ` `` in a dev build (`npm run dev`). The panel does not exist in production builds.
- Edits apply live on the server. The server broadcasts them to all clients in all rooms.
- `Save` writes the changed values to `shared/combat-tuning.json`. Commit that file to ship the tuning.
- Server and client load `shared/combat-tuning.json` at startup. Production uses the same file.
- Tests ignore saved tuning: `tests/setup.ts` resets every knob to its code default before each test. A bench save cannot break a test.
- `tests/combatTuningFile.test.ts` checks the saved file: every key is a live knob and inside its range. It fails when a knob is renamed or removed.
- Tests read tuning numbers from the config (`COMBAT_TUNING`, `*_COMBO_STEPS`, helpers), not literals. Use the same rule in new tests.
- The server accepts tuning messages only when `NODE_ENV` is not `production`.
- Some values apply on the next spawn, join, or cast: enemy max HP (next respawn or idle rescale), projectile and bomb stats (next shot or bomb), and shield max HP (next join or gear change).

### 6.6 Two-Weapon Builds & Weapon Abilities (P3.4)
A build is 2 weapons plus 2 chosen abilities per weapon. The weapon pair is the player's pseudo-class (New World model). Shield and dodge stay universal (Spiral Knights model).

**Build rules**
- Pick 2 different weapons at the **Armory** prop in Sunbeam Plaza (walk-to-interact). For each weapon, pick 2 of its 3 abilities.
- Ability options unlock by that weapon's mastery rank: option 1 at rank 0, option 2 at rank 2, option 3 at rank 4. A slot can be empty.
- The server rejects build edits inside combat rooms. In a combat room the build is fixed.
- Default build: Sword + Blaster, rank-0 ability in slot `Q`, slot `R` empty.

**Controls in combat rooms:** `1`/`2` swap between the 2 build weapons · `Q`/`R` cast the active weapon's abilities · `E` interact · `LMB` tap/hold · `RMB`/`Shift` shield · `Space` dodge.

**Ability rules (anti-exploit, same pipeline as weapons)**
- An ability needs `now >= actionLockUntil`. Casting sets its own per-slot cooldown and an action lock (`lockMs`). No ability skips weapon recovery.
- A Blaster reload blocks bolts, not abilities. The last bolt locks only for the shot cooldown, so Roll Reload and Scatter Shot work on an empty clip.
- Roll Reload rolls along the movement input (as Dodge Roll), else toward the cursor, else facing.
- Hunter's Mark and Sticky Bomb pick their target with `pickAbilityTarget` (server and client): an enemy on the aim line, or within `tuning.global.targetSnapRadius` of the cursor; the one closest to the cursor wins. Their cast sound plays on the server echo.
- Abilities cannot be cast with the shield raised. Casting cancels a charge.
- Every enemy hit goes through `applyEnemyHit` with a stagger value (poise meter). No ability interrupts directly.
- Each ability is a data entry (reuses `AbilityDef`/`EffectDef` and `applyAbilityEffects`). Every number is a tuning knob.

**Weapons and abilities** (numbers are starting points for the tuning panel)

| Weapon | Role | Tap / Hold | Q/R options (rank 0 / 2 / 4) |
|---|---|---|---|
| Sword | Melee damage | 3-step combo / Solar Vortex | **Lunge Strike**: 110px dash-slash · **Guard Breaker**: low-damage thrust, high stagger · **Riposte Spin**: 360° spin, double damage within 600ms of a Perfect Guard |
| Blaster | Ranged damage | Bolts / Pulsar Orb | **Roll Reload**: short roll that refills the clip · **Scatter Shot**: 5-bolt cone with knockback · **Hunter's Mark**: marked enemy takes +25% damage from everyone for 6s |
| Bomb | Support, control | Fused bomb / Supernova | **Healing Mist**: 4s zone that heals allies (not self) · **Sticky Bomb**: sticks to an enemy, short fuse, high stagger · **Gravity Well**: pulls enemies to a point for 1.5s, no damage |
| Frost Staff | Control | Frost Bolt (no clip, +15 Chill) / Blizzard Orb (slow piercing orb, +45 Chill on contact and on burst) | **Frost Nova**: circle around self, +40 Chill · **Glacial Path**: 5s zone at the aim point (≤160px), enemies inside slowed 50% · **Shatter**: frozen enemies take 2.5×, others a small hit |
| Ember Axe | Heavy hitter | 2-step heavy cleave with Steadfast (−40% damage taken during the swing recovery) / Earthsplitter 280px line shockwave | **Leap Slam**: leap to the aim point (≤160px), AoE on landing · **War Cry**: taunt enemies within 200px for 4s, −20% damage taken · **Bloodthirst**: next 3 enemy hits heal 25% of damage dealt |
| Raven Glaive | Reach, spacing | 3-step combo (Sweep 140px 140° → Reverse Sweep → Snap Thrust 168px narrow). Sweeps are dual-zone: blade (outer 40% of reach, overlap counts) ×1 damage; haft (inner) ×0.45 damage, ×2.2 knockback outward from the player. Snap Thrust is always blade. Dash attack within 250ms after a dodge: Sliding-Grip Lunge (60px lunge + blade thrust, resets the combo) / Butt-End Shove: 300ms charge, 80px ±60°, low damage, heavy knockback, stun = parry stun ×0.4 (no telegraph interrupt on bosses) | **Pole Vault**: vault toward the aim point (≤170px), 350ms i-frames · **Raven Call**: 4s zone at the aim point (≤180px), damage every 500ms, marks enemies inside (Hunter's Mark bonus) · **Fortune's Roll**: roll 1–6, next 3 glaive hits ×0.5/0.75/1/1.25/1.5/2 |
| Cindermaw | Siege hammer, poise breaks | 2-step combo (Drag Cleave 110px ±80° → Overhead Slam: core 52 dmg in a 30px circle 105px ahead + 65px shockwave ring 14 dmg, ring pushes outward). **Furnace Maw**: each landed swing +1 Heat (max 3, cools after 8s); at 3 Heat the next Slam breathes a 150px ±30° flame cone (46 dmg) and the next Fissure erupts 1.6× wider and leaves 3 burning pits. Dash attack within 250ms after a dodge: Siege Ram (110px plow, pushes along the ram) / Underworld Fissure: ~540ms hold, 160px line, 55 dmg, 90 poise, snares 40% for 2s. Brace (damage taken −50%) in the second half of the charge | **Battering Charge**: 190px charge, plows enemies, ×2.5 poise if pinned to a wall · **Stoke the Furnace**: max Heat + 3s brace · **Crater of Doom**: leap ≤150px, 95px impact, 4s pit that burns every 500ms and slows 40% |

**Data and protocol**
- `CombatLoadout.build: { weapons: [StanceId, StanceId]; abilities: Record<StanceId, [id | null, id | null]> }`. `weaponId` is the active weapon and is always a build weapon. Saves without `build` load the default.
- Abilities: `WEAPON_ABILITIES` in `shared/combat.ts`. Knobs: `weaponAbility.<id>.*` and `tuning.abilities.lockFloorMs`.
- Messages: `combat_ability { slot: 0|1, aimX, aimY, castNonce? }`, `combat_set_build { weapons, abilities }` (covered by the `combat_*` rate limit in all rooms).
- Scatter Shot is one cone hit per enemy (the client draws 5 bolts). Hunter's Mark and Sticky Bomb need an enemy on their aim line; a miss costs no cooldown.

**Chill** (Frost Staff): enemy status 0–100. It drains 20/s after 1.5s without new Chill and slows movement up to 35%. At 100 the enemy is Frozen (stunned 1.2s, telegraphs cleared; bosses are slowed 50% instead), then freeze-immune for 5s. Knobs: `tuning.enemy.chill*`, `freeze*`, `bossChillSlow`, `tuning.staff.*`, `tuning.axe.*`.

**Melee windup**: every sword, axe, glaive and hammer combo step has `windupMs` (raise before the hit; knob `C<n> windup`). The hit resolves on the server tick after the windup. The action lock is windup + recovery. Shield, dodge, swap and faint drop a raised swing. Other weapons have recovery cut by their windup, so their cycle and DPS stay the same.

**Raven Glaive** knobs: `config.GLAIVE_COMBO_STEPS.*`, `tuning.glaive.*` (blade/haft zones, `dash*`, shove `charge*` + `shoveStunMult`, `fortuneMults.0-5`). Sustained tap DPS: blade 82.5, haft sweeps 56.7 (sword 83.2). Raven Call ticks and the shield bump do not spend Fortune's Roll hits. Each enemy hit spends 1.

**Cindermaw** knobs: `config.HAMMER_COMBO_STEPS.*`, `tuning.hammer.*` (slam core/ring, Heat + breath, `ram*`, fissure `charge*`, burn pits, `braceReduction`). Sustained DPS landing every swing: ~44 without Heat, ~56 with the Heat cycle (Cleave, Slam, Cleave, Slam + breath per ~3.8s). Saved tuning: windup 270/430, recovery 540/640. Shockwave ring, breath, burn ticks and ability hits add no Heat.

**Steadfast** has no knockback part: enemy hits do not knock players back.

**Phases:** (1) build model, protocol, ability pipeline, 9 abilities for existing weapons · (2) combat HUD, Armory, ability VFX · (3) Frost Staff and Ember Axe · (4) balance pass, e2e, PR.

---

## 7. Cozy Life-Skills, Minigames & Player Housing

### Evergreen Life-Skills (Chat-Friendly, Non-Competitive)
- **Social Pier & Fountain Fishing:** Walk to water edges in *Harbor Boardwalk* or *Sunbeam Plaza* → `[E] Fish`. Low-attention bobber wait with `'!'` chime cue (`chimes.ts`) so chat never stops; fishing within `120px` of friends grants a shared **+Luck** aura.
- **Shared Community Museum & Silhouette Codex:** Per-player shared forage/bug/fish spawns (never despawn for others!) feed a visual silhouette Codex and a physical Display Case in *Cozy Library* that permanently credits each species' first donor.
- **Drop-In Co-op Brewing & Communal Planters:** Start a recipe at *Café Terrace* or *Campfire Circle* and let passersby click **Help Stir** for faster completion and visible held-mug sprites + sparkle trails; tend shared planter boxes in *Sakura Park*.
- **Pentatonic Jam Circles:** Stand around the Campfire or Rooftop DJ Deck and tap 7 keys quantized to a room-synced pentatonic scale via `chimes.ts`—mathematically impossible to play off-key!

### Drop-In Minigames (Zero Matchmaking Queues)
| Minigame                         | Location                        |         Players         | Reference & Hook                                                                                                 |
| :------------------------------- | :------------------------------ | :---------------------: | :--------------------------------------------------------------------------------------------------------------- |
| **Multi-Cabinet Arcade Suite**   | Arcade Nook                     | 1P (Shared Leaderboard) | Expand *Star Catch* with *Meteor Dodge* (20s) & *Synth Tap* (4-lane rhythm synced to jukebox)                    |
| **Drop-In Café Tabletops**       | Café Terrace (`cafe-table-1/2`) |  1–2P (+ Bot fallback)  | *Club Penguin* / *Gold Saucer* style **Connect 4** & **3-Element Card Duel** with 20s turn timers                |
| **Quick-Sketch Party Board**     | Cozy Library / Market           |          2–4P           | *Skribbl*-style 45s draw & guess directly through existing Plaza Chat speech bubbles (6 colors, 2 brushes, Undo) |
| **Fountain Tile-Flip Mini-GATE** | Sunbeam Fountain                |      Open Drop-In       | *Habbo Battle Banzai* / *FFXIV GATE*: step into a glowing ring for a 30s live-canvas color-tile flip round       |

### Personal Housing & Layered Fashion (Phase 4)
- **Grid-Snapped Personal Lofts (`home:<userId>`):** A coarse `48px` tile grid inside the existing `1200×800` room engine, stored as compact `{ itemId, gx, gy, rot }` JSON in SQLite (`player_rooms`, capped at 40 items) and compiled directly into standard `RectObstacle` + `InteractiveProp` entries so collisions, seating, and A* pathing work unchanged!
- **Starter Furniture Catalog & Open-House Directory:** 12–16 procedural Canvas 2D items across 3 tabs (*Seating*, *Decor*, *Vibes*), 3-state door toggle (`open | unlisted | locked`), an **Open Lofts** tab in the room switcher, and **1-Click Base64 Room Layout Share Codes** to trade designs in Discord.
#### P4.1 Personal Lofts — Implementation Spec
- **Room:** `home:<userId>` uses template `home-loft` (1200×800, empty floor, walls, 1 door portal back to Sunbeam Plaza, on the left wall so the bottom HUD never hides it). Instanced like `club:<id>`: lazy create, evict when empty.
- **Grid:** 48px tiles, 25×16. Edge ring and the door approach tile stay clear. Max 40 items. Layout row: `{ itemId, gx, gy, rot }`, `rot` 0–3 (90° steps; swaps w/h).
- **Catalog:** 14 starter items, free, in 3 tabs:
  - **Seating:** sofa, armchair, stool, bench. These have sit props.
  - **Decor:** bookshelf, plant, table, lamp, rug, bed. A rug does not block movement.
  - **Vibes:** lantern string, fireplace, aquarium, record player.
  Each item has a footprint in tiles, a `blocks` flag and an optional seat. Data lives in `shared/lofts.ts`.
- **Compile:** a layout becomes `RectObstacle[]` + `InteractiveProp[]` on a per-instance `RoomDefinition`. `getRoomDefinition('home:<id>')` reads a shared loft registry. The walk-grid cache keys on the room id for lofts and is invalidated on layout change.
- **Editing:**
  - Only the owner can edit, inside their own loft.
  - The client sends the full layout (`loft_set_layout`). The server validates it: catalog ids, bounds, no overlap of blocking items, clear door tile, not standing on a player (players are nudged), cap.
  - The server persists the layout and broadcasts `loft_state`.
- **Door:**
  - `open`: listed in the directory; anyone can enter.
  - `unlisted`: anyone with a link can enter.
  - `locked`: only the owner and friends can enter.
  Locking kicks out anyone not allowed, as `syncClubLounge` does.
- **Directory:** an **Open Lofts** tab in the District Atlas lists `open` lofts (owner name, online count, item count). Entry from the Atlas, the avatar menu ("My Loft"), and the player context menu ("Visit Loft").
- **Share codes:** `PPL1.` + base64url(JSON layout). Importing one runs the same validator and replaces the layout after a confirmation.
- **Storage:** `player_rooms (user_id PK, layout_json, door, updated_at)`.
- **Out of scope:** crafted or bought furniture, wallpaper, loft expansions, trophies.
- **Layered Paper-Doll Cosmetics:** Extend `AvatarCustomization` with `topStyle`, `backItem` (capes/wings/satchels), split `headAccessory` + `faceAccessory` slots, and `skinTone` (#183), rendered procedurally with zero sprite-sheet bloat.

---

## 8. Ragnarok-Inspired Bounded P2P Economy & Lantern Market

Grounded in the cozy MMO economy consensus (*Ragnarok Online* Prontera stalls + *FFXIV* housing/consumable markets + *Palia* anti-RMT guardrails): **celebrate social trading and shopkeeper roleplay while keeping core endgame prestige earned, never bought.**

### 8.1 What Is Tradable vs. Account-Bound (The Sweet Spot)
| Category                                    |       Tradable?       | Examples                                                        | Why                                                                       |
| :------------------------------------------ | :-------------------: | :-------------------------------------------------------------- | :------------------------------------------------------------------------ |
| **Crafted Decor & Furniture**               | ✅ Yes (P2P + Stalls)  | Chairs, lanterns, rugs, wallpaper, Loft props                   | Fuels a joyful *FFXIV*/*Habbo*-style decorator economy                    |
| **Café Buff Food & Potions**                | ✅ Yes (P2P + Stalls)  | *Starlight Latte* (`+15% Haste`), *Hearth Cocoa* (`+1 Shield`)  | Connects cozy chefs & gatherers directly to dungeon runners!              |
| **Gathering Mats, Dyes & Collectibles**     | ✅ Yes (P2P + Stalls)  | Plushies, rare fish, dyes, Charm crafting mats                  | Rewards exploration & lets friends complete sets together                 |
| **Endgame Weapons, Boss Trophies & Titles** | 🔒 Account-Bound (BoP) | Tier 3 Hard-Mode weapons, Boss Statues, Challenge Titles, Codex | Preserves the prestige of hard clears and removes RMT/bot-farm incentives |

### 8.2 Trading Mechanics (Prontera Vibes, Zero Undercut-Bot Spam)
- **Lantern Market Pop-Up Stalls (*Ragnarok Online* Vending):** Walk onto any open market mat in *Lantern Market* → `[E] Open Stall`. Set a short shop title (`"Milo's Lattes & Charms"`) and list up to **6 fixed-price items**. Your avatar sits cozily behind a wooden stall with a **clickable floating overhead sign**—other players stroll through the cobblestones window-shopping and buy in 1 click!
- **Safe 2-Step Face-to-Face P2P Trade:** Click any nearby player's avatar → **Trade** on `PlayerCard.tsx`. Opens a compact dual-pane window supporting **items and/or Sunbeams** with a classic **Lock → Confirm** two-step handshake (any change unlocks both sides immediately, eliminating scam swaps).
- **No Global Automated Auction House:** Intentionally omitted to avoid 1-token undercut bots and cold spreadsheet pricing wars—trading stays spatial, social, and alive inside *Lantern Market*.

### 8.3 Currencies, Errands & Healthy Sinks
- **Sunbeam Tokens (`☀`) + Soft Daily Bonus:** Earned server-side from daily check-ins, 1-click NPC Cozy Errands, fishing, arcade/minigames, and dungeon clears—front-loaded with a generous daily bonus (`~120 ☀/day` boosted, gentle taper after, nothing above `360 ☀/day`) so casual visitors stay competitive without AFK farms. Sunbeam sources check time, proximity or a per-user cooldown on the server.
- **1-Click NPC Cozy Errands:** Wandering NPCs (`Milo`, `Pip`, `Nova`, `Lyra`, `Bram`) display a crisp `!` bubble offering bite-sized social/exploration errands that auto-complete on arrival.
- **Inflation Sinks & Goodwill:**
  - **5% Market Stall Fee** on completed stall sales (light, predictable currency sink).
  - **Catalog Cosmetics, Loft Expansions & Fountain Wishes** (`25 ☀` triggers a 60s room-wide celebration).
  - **Soulbound Treat Gifting** (`10 ☀` on `PlayerCard` pops a cozy cocoa/blossom moment on canvas).
  - **Zero pay-to-win, zero lootboxes, zero FOMO streak punishment.**

---

## 9. Browser MMO Architecture & Scaling Path (Ponytail Stack Evolution)

```mermaid
flowchart LR
  subgraph Client["Client (React 19 + HTML5 2D Canvas)"]
    HUD["React HUD\n(Joins, Chat, Popovers Only)"]
    RefMap["Mutable Entity Map Ref\n(Zero React Re-Renders on Move)"]
    Canvas["60fps Canvas Loop\n(Cached Layers + A* + LERP)"]
  end

  subgraph Server["Node 22 Server (Hono + ws)"]
    Tick["15Hz Authoritative Room Tick\n(Speed-Cap Anti-Cheat, NPCs, Combat)"]
    Spatial["Spatial Grid + Dirty Deltas\n(240x240 Interest Sync)"]
    Inst["Template RoomManager\n(City Shards, club:<id>, home:<id>)"]
    Store["WorldStore Repository Seam\n(Write-Behind Batching)"]
  end

  DB[("node:sqlite WAL (<=500 CCU)\n→ Postgres + Pub/Sub (>500 CCU)")]

  Canvas <--> RefMap
  HUD --> Server
  RefMap <-->|Batched JSON Deltas| Spatial
  Spatial --> Tick --> Inst --> Store --> DB
```

### Key Technical Upgrades (Prioritized by Impact)
1. **Zero-React-Churn Canvas Pipeline (Immediate Scaling Win):** Move high-frequency `player_move` updates in `usePlazaSocket.ts` into a mutable `Map` ref read directly by `PlazaCanvas.tsx`'s `requestAnimationFrame` loop—reserving React state strictly for joins/leaves, chat, and UI popovers.
2. **15Hz Authoritative Tick Loop & Sanity Anti-Cheat:** Replace immediate per-packet `player_move` rebroadcasts with a 15Hz (`66ms`) room tick validating max movement distance (`PLAYER_SPEED * dt * 1.25`), running NPC patrols, gathering timers, and adventure critter telegraphs, and emitting compact **dirty-entity delta batches**.
3. **Template-Backed Dynamic Room Instancing:** Generalize `RoomManager` keys to `templateId:instanceId` so busy cities auto-shard above `MAX_HUMANS_PER_ROOM (40)`, while `club:<id>` and `home:<userId>` spin up lazily and evict cleanly after 60s idle.
4. **Write-Behind Repository Seam (`ProfileStore` → `WorldStore`):** Keep live tick state strictly in memory, flushing dirty currency/codex/loft updates asynchronously on disconnect, room switch, or a 60s timer. `node:sqlite` (WAL) comfortably carries single-node launches to **~300–500 concurrent users** before swapping the repository adapter to PostgreSQL + lightweight pub/sub.

---

## 10. Phased Implementation Roadmap (Ready for GitHub Issues)

### Phase 1 — Living World & Social Graph
- [x] **P1.1: Zero-React-Churn Movement Ref & 15Hz Authoritative Tick Loop** (foundation before adding more rooms/players)
- [x] **P1.2: Hub-and-Spoke Districts + Illustrated District Atlas** (*Harbor Boardwalk*, *Lantern Market*, *Whispering Meadow*, live crowd map, 1-line landmark lore, seasonal overlays)
- [x] **P1.3: Friends, Join-Friend Warp & Ephemeral Hangout Crews** (`friendships` SQLite table, `PlayerCard` actions, Follow tether, Discord mutual-server pill, room guestbooks)

### Phase 2 — Cozy Activities, Minigames & Ragnarok-Style Economy
- [x] **P2.1: Sunbeam Tokens, Pocket Inventory & 1-Click NPC Errands** (soft daily bonus, Wardrobe/Fountain Wishing sinks, soulbound Treat Gifting, 1-pin quest chip)
- [x] **P2.2: Bounded P2P Trading & Lantern Market Pop-Up Stalls** (safe 2-step Lock→Confirm face-to-face trade, RO-style floating-sign Vending stalls with 5% fee, Bind-on-Pickup item flag)
- [x] **P2.3: Social Fishing, Community Museum & Silhouette Codex** (*Harbor Boardwalk* fishing with proximity luck, *Cozy Library* Museum display case, shared forage/planter boxes)
- [x] **P2.4: Co-op Café Brewing & Pentatonic Jam Circles** ("Help Stir" dungeon-buff lattes & held-cup sprites, room-synced pentatonic jamming)
- [x] **P2.5: Drop-In Minigame Suite** (Multi-cabinet Arcade, 2P Café Connect 4 / Card Duel tables, 2–4p Quick-Sketch Easel, 30s Fountain Tile-Flip Mini-GATE)

### Phase 3 — Data-Driven Cozy Combat, Tiered Dungeons & Clubs (Guilds)
- [x] **P3.1: Reusable Data-Driven Combat Engine (`shared/combat.ts` + `server/combatEngine.ts`)** (Unified `AbilityDef`, 6 atomic `EffectDef` primitives, 3 weapon Stances, reworked into Spiral Knights-style action combat: combo/charge, shield, hot-swap, `Space` Dodge-Roll, 3 Stats / 3 Gear Slots)
- [x] **P3.2: Tiered Adventure Content (Data-Only Expansion)** (Tier 1 *Lantern Grove* open co-op, Tier 2 *Sunken Lantern Crypt* 1–4p instanced dungeon, Tier 3 *Eclipse Sanctum* Starlit Hard Mode with BoP prestige trophies & titles)
- [x] **P3.3: Cozy Clubs (Guilds) & Instanced Club Lounges** (Club tags/preset emblems, 2-role Host/Member permissions, `club:<id>` template, Pin-and-Swap decor slots, Weekly Hearth Vibe Meter)
- [x] **P3.4: Two-Weapon Builds & Weapon Abilities** (Armory, 2 weapons × Q/R abilities by mastery rank, Frost Staff with Chill/Freeze, Ember Axe with Steadfast; §6.6)

### Phase 4 — Personal Housing, Layered Fashion & Horizontal Scale
- [x] **P4.1: Grid-Snapped Personal Lofts & Open-House Directory** (`home:<userId>` dynamic rooms, 48px furniture grid, Starter Catalog, 1-click Layout Share Codes)
- [x] **P4.2: Layered Paper-Doll Cosmetics** (`topStyle`, `backItem`, split `head`/`face` slots + "Surprise Me" randomizer)
- [ ] **P4.3: Horizontal Scaling Seam** (Auto-sharding busy city hubs, Postgres + pub/sub adapter swap when exceeding single-node limits)
