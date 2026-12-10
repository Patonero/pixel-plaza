# PixelPlaza — Design Document (v0.2 Live → v1.0 Cozy Browser MMO)

> **Tagline:** *Walk around. Say hi. Hang out—and adventure together—in 2D.*
> **Genre:** Cozy 2D browser MMORPG ("social hangout first, opt-in cozy MMO depth")
> **Status:** v0.2 Social Hangout shipped (Issues `#1`–`#6`, A* pathfinding, offscreen canvas cache) · **v1.0 Cozy MMO Expansion Blueprint**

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

| Krug Principle | Cozy MMO Rule for PixelPlaza |
| :--- | :--- |
| **1. Self-Evident Over Self-Explanatory** | Peaceful rooms show **zero** HP bars, combat hotbars, or minimaps. Adventure hearts (`3 pips`) and tool/bonk actions appear *only* when you cross into an adventure room or pick up a tool. |
| **2. Design for Scanning, Not Reading** | No scrolling quest logs or multi-page codex prose. Cap HUD tracking to **1 pinned quest chip** (`Sunfish 1/3`), use silhouette grids in the Museum Codex, and limit landmark lore to 1-line canvas bubbles. |
| **3. Fold Into Existing Conventions (4 Anchors)** | ① **Top-left pill**: District Atlas Map + Live Crowd Badges + Friends/Club tab + 1-Pin Quest Chip. ② **Top-right cluster**: Sunbeam Token pill + single-tray Pocket Inventory + Mute/Music + Wardrobe/Look. ③ **Avatar Click (`PlayerCard`)**: Friend, Join, Follow, Gift Treat, Invite to Club, Mute/Hide. ④ **Bottom Contextual Pill (`nearbyProp`)**: `[E]` interact & auto-fading 3–4 slot Tool/Combat bar. |
| **4. Make Clickable Things Obvious** | Hovering critters shows a crisp target ring; decor slots glow softly in Edit Mode; fishing spots/tables show live status (`1/2 Seated — Join`). Reversible actions apply **immediately**—no "Save/Apply/Are you sure?" modals. |
| **5. Preserve User Goodwill** | Never hijack chat typing (`WASD`/`Space`/`1–5`/`E` always guard `document.activeElement`). No XP/item loss on fainting, no FOMO streak penalties, and walking away cleanly exits Follow, Fishing, or Tabletop seats. |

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

## 6. Cozy Combat & Non-Punitive PVE (*Lantern Grove*)

Adapted from *Palia*, *Toontown*, *Stardew Valley*, *Heartwood Online*, and *Fantasy Life*:

- **Opt-In Adventure Zones Only:** Combat never intrudes into peaceful hubs. Players step through the glowing **Lantern Grove** portal whenever they feel like adventuring.
- **One-Button Bonk & Ground-Telegraphed Dodges:** No 12-slot MMO hotbars. Clicking a playful shadow-slime/lantern-wisp or pressing `Space` swings a cozy bonk arc (500ms cooldown). Critters telegraph every attack for `1.0–1.2s` with expanding amber/rose canvas floor shapes that players dodge using WASD or A* click-to-move.
- **"One-Hit Tag" Shared Credit:** Every player who lands even a single bonk receives **100% full Sunbeam Token / codex rewards** on defeat—direct floating `+5 ☀` sparkles over each avatar with zero ground-loot clutter and zero kill-stealing.
- **Zero-XP-Loss "Dizzy Faint" & Cheer-Revive:** Players get 3 ephemeral heart pips only while inside an adventure room. Taking 3 hits triggers a playful 5-second spinning-stars faint that wakes you safely at the zone's campfire—or any nearby player can click you (or pop a `❤️` emote) for an instant **Cheer Revive**!
- **Cooperative Mini-Bosses:** Periodic room-wide cozy mini-boss (e.g., *Grumpy Moss Golem*) whose HP scales gently with nearby players and showers everyone with celebration confetti and bonus tokens.

---

## 7. Cozy Life-Skills, Minigames & Player Housing

### Evergreen Life-Skills (Chat-Friendly, Non-Competitive)
- **Social Pier & Fountain Fishing:** Walk to water edges in *Harbor Boardwalk* or *Sunbeam Plaza* → `[E] Fish`. Low-attention bobber wait with `'!'` chime cue (`chimes.ts`) so chat never stops; fishing within `120px` of friends grants a shared **+Luck** aura.
- **Shared Community Museum & Silhouette Codex:** Per-player shared forage/bug/fish spawns (never despawn for others!) feed a visual silhouette Codex and a physical Display Case in *Cozy Library* that permanently credits each species' first donor.
- **Drop-In Co-op Brewing & Communal Planters:** Start a recipe at *Café Terrace* or *Campfire Circle* and let passersby click **Help Stir** for faster completion and visible held-mug sprites + sparkle trails; tend shared planter boxes in *Sakura Park*.
- **Pentatonic Jam Circles:** Stand around the Campfire or Rooftop DJ Deck and tap 7 keys quantized to a room-synced pentatonic scale via `chimes.ts`—mathematically impossible to play off-key!

### Drop-In Minigames (Zero Matchmaking Queues)
| Minigame | Location | Players | Reference & Hook |
| :--- | :--- | :---: | :--- |
| **Multi-Cabinet Arcade Suite** | Arcade Nook | 1P (Shared Leaderboard) | Expand *Star Catch* with *Meteor Dodge* (20s) & *Synth Tap* (4-lane rhythm synced to jukebox) |
| **Drop-In Café Tabletops** | Café Terrace (`cafe-table-1/2`) | 1–2P (+ Bot fallback) | *Club Penguin* / *Gold Saucer* style **Connect 4** & **3-Element Card Duel** with 20s turn timers |
| **Quick-Sketch Party Board** | Cozy Library / Market | 2–4P | *Skribbl*-style 45s draw & guess directly through existing Plaza Chat speech bubbles (6 colors, 2 brushes, Undo) |
| **Fountain Tile-Flip Mini-GATE** | Sunbeam Fountain | Open Drop-In | *Habbo Battle Banzai* / *FFXIV GATE*: step into a glowing ring for a 30s live-canvas color-tile flip round |

### Personal Housing & Layered Fashion (Phase 4)
- **Grid-Snapped Personal Lofts (`home:<userId>`):** A coarse `48px` tile grid inside the existing `1200×800` room engine, stored as compact `{ itemId, gx, gy, rot }` JSON in SQLite (`player_rooms`, capped at 40 items) and compiled directly into standard `RectObstacle` + `InteractiveProp` entries so collisions, seating, and A* pathing work unchanged!
- **Starter Furniture Catalog & Open-House Directory:** 12–16 procedural Canvas 2D items across 3 tabs (*Seating*, *Decor*, *Vibes*), 3-state door toggle (`open | unlisted | locked`), an **Open Lofts** tab in the room switcher, and **1-Click Base64 Room Layout Share Codes** to trade designs in Discord.
- **Layered Paper-Doll Cosmetics:** Extend `AvatarCustomization` with `topStyle`, `backItem` (capes/wings/satchels), and split `headAccessory` + `faceAccessory` slots rendered procedurally with zero sprite-sheet bloat.

---

## 8. Cozy Economy, Errands & Anti-Grind Loops

- **Sunbeam Tokens (`☀`) + Morning Routine Soft Cap:** Earned server-side from daily visits, prop interactions, errands, fishing, arcade rounds, and adventure bonks—front-loaded with a gentle soft cap (`~120 ☀/day`) so casual 10-minute visitors and active chatters progress fairly without AFK bot farms.
- **1-Click NPC Cozy Errands:** Wandering NPCs (`Milo`, `Pip`, `Nova`, `Lyra`, `Bram`) occasionally display a crisp `!` bubble offering a 1-sentence social errand (*"Wave to someone on the Rooftop!"*, *"Deliver an oat latte to Bram"*). One click accepts; arrival auto-completes.
- **Horizontal Cosmetic & Communal Sinks:** Spend Sunbeams on locked Wardrobe swatches/accessories, Loft furniture unlocks, **Fountain Wishes** (`25 ☀` triggers a 60s room-wide celebration), and **Soulbound Treat Gifting** (`10 ☀` sends a floating cocoa/blossom treat on `PlayerCard`). **No open P2P item trading, no auction house, no pay-to-win, no power gear.**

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
- [ ] **P1.1: Zero-React-Churn Movement Ref & 15Hz Authoritative Tick Loop** (foundation before adding more rooms/players)
- [ ] **P1.2: Hub-and-Spoke Districts + Illustrated District Atlas** (*Harbor Boardwalk*, *Lantern Market*, *Whispering Meadow*, live crowd map, 1-line landmark lore, seasonal overlays)
- [ ] **P1.3: Friends, Join-Friend Warp & Ephemeral Hangout Crews** (`friendships` SQLite table, `PlayerCard` actions, Follow tether, Discord mutual-server pill, room guestbooks)

### Phase 2 — Cozy Activities, Minigames & Anti-Grind Economy
- [ ] **P2.1: Sunbeam Tokens, Pocket Inventory & 1-Click NPC Errands** (soft daily cap, Wardrobe/Fountain Wishing sinks, soulbound Treat Gifting, 1-pin quest chip)
- [ ] **P2.2: Social Fishing, Community Museum & Silhouette Codex** (*Harbor Boardwalk* fishing with proximity luck, *Cozy Library* Museum display case, shared forage/planter boxes)
- [ ] **P2.3: Co-op Café Brewing & Pentatonic Jam Circles** ("Help Stir" held-cup sprites, room-synced pentatonic campfire/rooftop jamming)
- [ ] **P2.4: Drop-In Minigame Suite** (Multi-cabinet Arcade, 2P Café Connect 4 / Card Duel tables, 2–4p Quick-Sketch Easel, 30s Fountain Tile-Flip Mini-GATE)

### Phase 3 — Opt-In Cozy Combat & Clubs (Guilds)
- [ ] **P3.1: Lantern Grove Opt-In Adventure Room** (One-button Bonk, 1.0–1.2s ground-telegraphed critters, One-Hit Tag shared credit, Dizzy Faint + Cheer Revive, scaling co-op Mini-Boss)
- [ ] **P3.2: Cozy Clubs (Guilds) & Instanced Club Lounges** (Club tags/preset emblems, 2-role Host/Member permissions, `club:<id>` template, Pin-and-Swap decor slots, Weekly Hearth Vibe Meter)

### Phase 4 — Personal Housing, Layered Fashion & Horizontal Scale
- [ ] **P4.1: Grid-Snapped Personal Lofts & Open-House Directory** (`home:<userId>` dynamic rooms, 48px furniture grid, Starter Catalog, 1-click Layout Share Codes)
- [ ] **P4.2: Layered Paper-Doll Cosmetics** (`topStyle`, `backItem`, split `head`/`face` slots + "Surprise Me" randomizer)
- [ ] **P4.3: Horizontal Scaling Seam** (Auto-sharding busy city hubs, Postgres + pub/sub adapter swap when exceeding single-node limits)
