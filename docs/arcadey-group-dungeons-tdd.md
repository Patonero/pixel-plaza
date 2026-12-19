# Technical Design Doc: Arcadey Group Dungeons (v1)

## 0. Decisions & Repo Mapping (2026-12-18)

**Decisions**
* The 6-room run **replaces** the current single-map Sunken Crypt and Eclipse Sanctum flow. Those dungeons become zones of the new system. The current free-retry wipe (full heal and teleport to the checkpoint) goes away.
* **One instance per run, with arena swap.** A run is one `dungeon:<dungeonId>:<runId>` room with one `CombatEngine`. When the run advances, the room swaps its arena template and spawns in place. Run state, buffs and lives stay on that one instance.
* **No "Double Cast" in v1.** `bonusAbilityCharges` is cut. Each ability has a single cooldown timestamp, and `charges` already means hits after a cast. v1 ships 4 buffs: damage, haste, poise and cooldown.

**Where the code actually lives** (the TDD names on the left do not exist)
| TDD name | Repo location |
| :--- | :--- |
| `server/roomManager.ts`, `server/plazaRoom.ts` | `server/room.ts` (`RoomManager`, `PlazaRoom`) |
| `server/wsHandler.ts` | `server/app.ts` (upgrade/auth, socket lifecycle) + `RoomManager.handleClientRawMessage` |
| `shared/messages.ts`, `dungeon:intro` style names | `shared/protocol.ts`; client messages are a zod discriminated union, names are snake_case (`dungeon_intro`, `dungeon_buy_buff`) |
| `server/db/migrations.ts`, `server/db/dungeonRunsRepo.ts` | `server/db.ts` `ProfileStore` (tables in the constructor `exec`, methods on the class) |
| `data/dungeons/*.json` | TS data in `shared/` (room layouts are `RoomDefinition` constants in `shared/world.ts`) |
| `client/ui/*` | `client/components/*` |
| `server/routes/adminDungeon.ts` | `server/admin.ts` (`ADMIN_USER_IDS` allowlist); in-game commands need a new server-side admin check |
| Tab replacement close code `4002` | `WS_CLOSE_REPLACED` is **4001**; 4002 is signed-out |
| "Codex entries" for bosses | The codex is species-only (`user_codex`); boss entries need a new kind or table |

## 1. Design Pillars & Non-Goals

* **10–20 Minute Arcadey Pacing:** A tight 6-room progression with escalating tension, a guaranteed mid-run breather/merchant room, and a climactic boss encounter.
* **Controlled Randomness (Never Messy Mazes):** Deterministic PRNG stitches together **handcrafted combat arenas**, seeded encounter waves, and optional room modifiers so spacing always plays cleanly and any run can be cloned by seed.
* **Anti-Farm Replayability:** Replay value comes from enemy variety, run-to-run buff synergies, mastery/codex progression, and S-Rank/time chasing—never from mandatory gear-treadmill grinding.
* **Cosmetics Stay Free:** All hats and visual cosmetics remain free and unlocked. Dungeon payouts feed existing progression: **Sunbeams**, **Gear unlocks** (`unlockedGearIds`), **Stance Mastery XP**, **Titles**, **Trophies/Codex entries**, and **High Scores**.
* **Zero Hard-Coded Balance Numbers:** Every timer, multiplier, score weight, buff value, and grace window lives in `shared/combat-tuning.json` and is hot-tunable via the in-game tuning bench.
* **Single-Machine Friendly:** Designed for one Fly Node instance (`Node` + `Hono` + `ws` + `node:sqlite` + `zod`) with 33 ms (30 Hz) combat ticks and delta-only state broadcasts.

---

## 2. High-Level Run Flow & State Machine

### Seeded 6-Room Dungeon Cadence (10–20 min)

```text
[1. Intro] ──> [2. Combat] ──> [3. Twist] ──> [4. Rest] ──> [5. Elite] ──> [6. Boss]
Lineup +       Standard        Hazard /       Merchant +    Mini-Boss      Zone Climax
Warmup         Waves           Shrine         Ready Pad     Pack
```

### Instance Lifecycle & Grace Recovery

```text
                  ┌──────────────────────────────────────┐
                  │                                      ▼
[INTRO] ──> [ACTIVE] ──(0 humans)──> [PAUSED_GRACE]   [SUMMARY]
3.5s Splash  30 Hz Tick <──(rejoin)──  60s TTL        Scoreboard + Persist
                                       (AI/Timer paused)
```

* **Zone Theme Scoping:** One cohesive aesthetic theme per Dungeon Zone (tileset, enemy family, boss). Rooms shift **lighting/mood** across acts (e.g., *Outer Crypt → Torchlit Ossuary → Eclipse Sanctum*) rather than swapping art themes per floor, keeping content production sustainable while giving clear visual progression.
* **Physical Pacing Gates:** Combat rooms lock exits until cleared. The **Rest Room (Room 4)** drops combat state, pauses the run score timer while inside, spawns the **Run Merchant**, and gates Room 5 behind a physical **Ready Pad** requiring all living party members to stand inside for 2 seconds.

---

## 3. Core Architecture & Data Models

### 3.1 Deterministic Seeded Generator (`shared/dungeonGenerator.ts`)

Use a zero-dependency 32-bit PRNG (`mulberry32`) seeded from a human-readable string (e.g., `CRYPT-7K4M9P`) combined with a `generatorVersion` integer. **Use isolated sub-streams** (`layoutRng`, `encounterRng`, `merchantRng`) so future tweaks to merchant rolls never alter room layouts for cloned seeds.

```ts
export type RoomKind = 'intro' | 'combat' | 'twist' | 'rest' | 'elite' | 'boss';

export interface DungeonSeedSpec {
  seed: string;                 // e.g. "CRYPT-7K4M9P"
  generatorVersion: number;     // bump when room pools/weights change
  dungeonId: string;            // e.g. "crypt", "sanctum"
  difficulty: 'normal' | 'starlit-hard';
}

export interface GeneratedRoomNode {
  index: number;                // 0..5
  kind: RoomKind;
  templateId: string;           // references handcrafted arena JSON
  lightingPreset: string;       // e.g. "act1", "act2", "boss"
  encounterId: string | null;   // null for rest room
  mutatorId: string | null;     // e.g. "ember_vents", "hasted_elites"
  merchantOfferIds?: string[];  // seeded 3 buffs for room 4
}

export interface GeneratedDungeon {
  spec: DungeonSeedSpec;
  rooms: GeneratedRoomNode[];
}
```

* **Handcrafted Arena Templates:** Each `templateId` defines walkable bounds, obstacle colliders, player spawn anchors, enemy spawn zones, and the exit gate / Ready Pad coordinates.
* **Enemy Variety (Mechanics + Aesthetics):** Each zone defines an enemy roster with distinct **archetype tags** (`swarmer`, `bruiser`, `ranged`, `disruptor`, `elite`). The encounter director picks wave compositions that mix archetypes (preventing boring uniform packs) and assigns zone-specific visual variants/palettes.

### 3.2 Run State & Reconnect Persistence (`server/dungeonRun.ts`)

Attach `DungeonRunState` to the `PlazaRoom` dungeon instance (keyed by `dungeon:<runId>`). Store per-player run snapshots keyed by `accountId` so browser refreshes restore state cleanly.

```ts
export type InstanceLifecycle = 'INTRO' | 'ACTIVE' | 'PAUSED_GRACE' | 'SUMMARY';

export interface ActiveRunBuff {
  buffId: string;               // references shared/combat-tuning.json
  stacks: number;
  appliedAtMs: number;
}

export interface PlayerRunStats {
  damageDealt: number;
  kills: number;
  deaths: number;
  revives: number;
  poiseBreaks: number;
  damageTaken: number;
}

export interface PlayerRunSnapshot {
  accountId: string;
  displayName: string;
  joinedAtRoomIndex: number;
  hp: number;
  maxHp: number;
  downed: boolean;
  downedAtMs: number | null;
  buffs: ActiveRunBuff[];
  stats: PlayerRunStats;
  connected: boolean;
  lastSeenMs: number;
}

export interface DungeonRunState {
  runId: string;
  partyId: string | null;       // null for solo
  spec: DungeonSeedSpec;
  generated: GeneratedDungeon;
  lifecycle: InstanceLifecycle;
  currentRoomIndex: number;
  roomState: 'LOCKED_COMBAT' | 'CLEARED' | 'REST_READY_WAIT';

  // Survival & timing
  sharedLivesRemaining: number;
  sharedLivesMax: number;
  activeElapsedMs: number;      // increments only during combat rooms (pauses in Rest & PAUSED_GRACE)
  roomClearTimesMs: number[];

  // Grace period & players
  emptySinceMs: number | null;
  players: Map<string, PlayerRunSnapshot>;
  partySizePeak: number;

  // Admin / Debug flags
  isUnranked: boolean;          // true if cloned seed or godMode ever toggled
  godMode: {
    enabled: boolean;
    invulnerable: boolean;
    spawnedByAccountId: string | null;
  };
}
```

### 3.3 Tuning Config Extension (`shared/combat-tuning.json`)

Keep every new knob data-driven alongside the existing `COMBAT_TUNING` structure:

```json
{
  "dungeonRun": {
    "emptyInstanceGraceMs": 60000,
    "introSplashMs": 3500,
    "readyPadHoldMs": 2000,
    "downedBleedoutMs": 20000,
    "reviveChannelMs": 2500,
    "reviveRadiusPx": 64,
    "reviveHpRatio": 0.5,
    "soloSecondWindHpRatio": 0.6,
    "soloSecondWindInvulnMs": 2000,
    "sharedLives": {
      "normal": { "base": 2, "perExtraPlayer": 1 },
      "starlit-hard": { "base": 1, "perExtraPlayer": 1 }
    },
    "wipePayoutRatioPerRoom": 0.12,
    "scoring": {
      "parTimeSec": { "crypt": 780, "sanctum": 900 },
      "baseClearPoints": 1000,
      "deathPenalty": 150,
      "timeBonusPerSecUnderPar": 3,
      "rankThresholds": { "S": 1350, "A": 1050, "B": 750, "C": 0 }
    },
    "runBuffs": {
      "quick_hands": { "label": "Quick Hands", "stat": "hasteMult", "delta": 0.15, "maxStacks": 2, "costShards": 30 },
      "heavy_impact": { "label": "Heavy Impact", "stat": "poiseDamageMult", "delta": 0.25, "maxStacks": 2, "costShards": 35 },
      "keen_edge": { "label": "Keen Edge", "stat": "damageMult", "delta": 0.12, "maxStacks": 2, "costShards": 40 },
      "arcane_cadence": { "label": "Arcane Cadence", "stat": "abilityCooldownMult", "delta": -0.15, "maxStacks": 2, "costShards": 35 }
    }
  }
}
```

---

## 4. Subsystem Specifications

### 4.1 Instance Lifecycle, Reconnects & Mid-Run Joining (`RoomManager`)

* **Empty Instance Grace Period:** Modify `cleanupIfEmptyInstance(roomKey)`:
  * If room is a `dungeon:*` instance and `lifecycle` is `ACTIVE` or `INTRO`:
    * Do **not** delete immediately when human count hits `0`.
    * Transition `lifecycle = 'PAUSED_GRACE'`, record `emptySinceMs = now`, and **suspend enemy AI, combat tick damage, bleedout timers, and `activeElapsedMs`** so a refreshing solo player never dies while loading.
    * Schedule cleanup sweep: if still empty after `dungeonRun.emptyInstanceGraceMs` (60s), mark run as `ABANDONED`, flush telemetry to SQLite, and delete the instance.
* **Direct Reconnect Routing:**
  * Maintain an in-memory map `activeDungeonByAccount: Map<accountId, roomKey>` inside `RoomManager`.
  * When a socket authenticates and connects (including after a `4001` tab replacement or browser refresh):
    * Check `activeDungeonByAccount.get(accountId)`.
    * If the instance still exists and isn't closed, route the player **straight into `dungeon:<runId>`**, restore their `PlayerRunSnapshot` (HP, active run buffs, stats, downed state), and if `lifecycle === 'PAUSED_GRACE'`, resume `ACTIVE`.
* **Mid-Run Party Join (#100 Compatibility):**
  * Friends continue joining mid-run only through the existing party Join prompt.
  * When a late joiner enters: initialize a fresh `PlayerRunSnapshot` at full HP (`joinedAtRoomIndex = currentRoomIndex`), update `partySizePeak`, and dynamically recompute `party.hpPerExtra` scaling for unengaged enemies (and unengaged boss).
  * Leaving the party removes the player from `activeDungeonByAccount` and ejects them to the hub, matching current behavior.

### 4.2 In-Run Buffs & Mid-Run Merchant (`server/combatEngine.ts`)

* **Strict Multiplier-Only Architecture:** Run buffs never add new abilities. When `combatEngine.ts` computes effective stats for a player (`PWR/HST/SPR` from gear + weapon level + timed effects), it multiplies in the aggregated `PlayerRunSnapshot.buffs` modifiers (`damageMult`, `hasteMult`, `poiseDamageMult`, `abilityCooldownMult`).
* **Ephemeral Run Currency ("Ember Shards"):** Enemies drop temporary Run Shards (auto-collected, shared across the party, zero persistence). Players spend them at the **Room 4 Merchant** (and optional Room 3 Shrine) on 3 server-rolled buffs from `dungeonRun.runBuffs`.
* **Hard Reset:** Buffs and Run Shards exist *only* on `DungeonRunState` and are discarded when the instance closes—guaranteeing zero power leakage into the overworld.

### 4.3 Survival, Shared Revive Pool & Failure Payout

* **Shared Lives:** Starts at `base + perExtraPlayer * (initialPlayers - 1)` from `combat-tuning.json` (e.g., Normal: 2 solo, 5 for a 4-player party).
* **On 0 HP:**
  * **Multiplayer (≥ 2 players in instance):** Player enters `DOWNED` (invulnerable, immobile, `downedBleedoutMs` countdown). A living teammate standing within `reviveRadiusPx` channels for `reviveChannelMs` to revive them at `reviveHpRatio` HP, decrementing `sharedLivesRemaining` by 1. If bleedout hits 0 and lives remain, auto-revive at the room entrance (also costs 1 life).
  * **Solo (1 player):** If `sharedLivesRemaining > 0`, trigger **Second Wind** (brief knockback pulse + `soloSecondWindInvulnMs` invulnerability + heal to `soloSecondWindHpRatio`, costs 1 life).
* **Wipe Condition:** All connected players are simultaneously `DOWNED` (or a player drops to 0 HP with `sharedLivesRemaining === 0` and no living teammates).
* **Partial Payout on Wipe:** Transition to `SUMMARY` (`outcome: 'DEFEAT'`). Pay out `floor(baseSunbeams * roomsCleared * wipePayoutRatioPerRoom)` + accumulated Stance Mastery XP. Forfeit Boss Chest (gear roll, trophy/codex boss entry, title unlock, and S-Rank eligibility).

### 4.4 Scoring, Progression & Overwatch-Style Screens

* **Pre-Run Lineup Screen (`INTRO`, 3.5s):**
  * Server broadcasts `dungeon:intro` with `{ spec, players: [{ accountId, displayName, cosmetics, equippedWeapons, title, masteryRank }] }`.
  * Client overlays a crisp party banner over the locked entrance room showcasing everyone's hats, weapons, and titles. Pressing Space/Click casts a skip vote (skips early when all players vote).
* **Post-Run Summary & Scoreboard (`SUMMARY`):**
  * **Rank Formula:** Server computes `score = baseClearPoints + timeBonus - (totalDeaths * deathPenalty) + bonusObjectivePoints` → maps to **S / A / B / C** via `rankThresholds`.
  * **Full Scoreboard Table:** Columns per player: `Damage`, `Kills`, `Poise Breaks`, `Revives`, `Deaths`.
  * **Overwatch-Style Highlight Cards (1 guaranteed per player):** Deterministic priority allocator assigns each player a distinct shoutout badge:
    1. *Heavy Hitter* (highest damage dealt)
    2. *Poise Breaker* (most boss/elite staggers)
    3. *Clutch Medic* (most revives / least damage taken)
    4. *Untouchable* (0 deaths + high combat participation)
    5. *Crowd Sweeper* (most kills)
    6. *Floor Inspector* (lighthearted fallback if most deaths ≥ 2)
  * **Progression Payouts:** Existing Sunbeams (with small bonus for S/A rank, e.g., +15% / +10%—never mandatory), Gear unlock roll, Stance Mastery XP, Clear Count increment, Title/Trophy/Codex unlocks.
  * **Post-Run Actions:** `Return to Plaza`, `Run Again (New Seed)`, `Replay Seed (Unranked)`.

### 4.5 Admin, Anti-Cheat, Telemetry & Seed Cloning (God Mode)

* **Server-Authoritative Anti-Cheat & Anomaly Flags:**
  * Combat math, cooldowns, buff purchases, room clears, and timers execute exclusively on the server.
  * Add lightweight **Post-Run Sanity Validators** that flag suspicious runs in SQLite (`anomaly_flags` JSON) rather than silently banning:
    * Impossible room clear duration (`< minPlausibleRoomMs` for non-GodMode runs)
    * DPS exceeding theoretical max ceiling (`> theoreticalMaxDpsMultiplier * baseCap`)
    * Client message rate spikes (validated via existing `zod` WebSocket router + token-bucket rate limiter)
* **SQLite Persistence & Metrics (`node:sqlite`):**

```sql
CREATE TABLE IF NOT EXISTS dungeon_runs (
  run_id TEXT PRIMARY KEY,
  dungeon_id TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  seed TEXT NOT NULL,
  generator_version INTEGER NOT NULL,
  outcome TEXT NOT NULL,              -- 'VICTORY' | 'DEFEAT' | 'ABANDONED'
  rank TEXT,                          -- 'S' | 'A' | 'B' | 'C' | NULL
  score INTEGER NOT NULL DEFAULT 0,
  active_elapsed_ms INTEGER NOT NULL,
  party_size_peak INTEGER NOT NULL,
  rooms_cleared INTEGER NOT NULL,
  wipe_room_index INTEGER,
  room_clear_times_json TEXT NOT NULL,
  is_unranked INTEGER NOT NULL DEFAULT 0,
  god_mode_used INTEGER NOT NULL DEFAULT 0,
  anomaly_flags_json TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS dungeon_run_players (
  run_id TEXT NOT NULL REFERENCES dungeon_runs(run_id) ON DELETE CASCADE,
  account_id TEXT NOT NULL,
  weapons_json TEXT NOT NULL,
  buffs_json TEXT NOT NULL,
  damage_dealt INTEGER NOT NULL,
  kills INTEGER NOT NULL,
  deaths INTEGER NOT NULL,
  revives INTEGER NOT NULL,
  poise_breaks INTEGER NOT NULL,
  award_card_id TEXT,
  PRIMARY KEY (run_id, account_id)
);

CREATE INDEX IF NOT EXISTS idx_dungeon_runs_leaderboard
  ON dungeon_runs (dungeon_id, difficulty, is_unranked, outcome, score DESC, active_elapsed_ms ASC);
```

* **Admin Seed Cloning & God Mode (`server/routes/adminDungeon.ts` + WS commands):**
  * **Clone Seed:** Admin endpoint or slash command `/admin clone-run <runId | seed> [--god]` spawns a private instance using the exact `{ seed, generatorVersion, dungeonId, difficulty }` from `dungeon_runs`.
  * **Strict Isolation:** Any cloned run with `--god` (or any run where an admin invokes a debug command) permanently flips `isUnranked = true` and `godMode.enabled = true`. It is **never** eligible for leaderboards, gear/Sunbeam payouts, or production balance aggregates.
  * **God Mode Tooling (Zod-validated, admin-role gated):**
    * `admin:toggle_invuln` — player cannot take damage
    * `admin:warp_room <0..5>` — jump directly to any room in the generated graph
    * `admin:clear_room` — defeat all active enemies in current room
    * `admin:grant_buff <buffId>` — test specific buff stacks immediately
    * `admin:dump_state` — returns JSON snapshot of PRNG state, room seed, entity HP, and active multipliers

---

## 5. WebSocket Message Contracts (`shared/messages.ts` via Zod)

New server-to-client and client-to-server schemas to add to the existing `zod` protocol:

* **S → C:**
  * `dungeon:intro` (`{ spec, durationMs, players[] }`)
  * `dungeon:state_delta` (`{ roomIndex, roomState, sharedLives, activeElapsedMs, readyPadCount, shards }`)
  * `dungeon:merchant_offers` (`{ offers: Array<{ buffId, costShards, purchasedByAccountIds }> }`)
  * `dungeon:player_downed` / `dungeon:player_revived` (`{ accountId, bleedoutMs, sharedLivesRemaining }`)
  * `dungeon:summary` (`{ outcome, rank, scoreBreakdown, players[], awardCards[], payouts, seed }`)
* **C → S:**
  * `dungeon:skip_intro` (`{}`)
  * `dungeon:buy_buff` (`{ buffId }`)
  * `dungeon:revive_channel` (`{ targetAccountId, active: boolean }`)
  * `dungeon:post_action` (`{ action: 'return_plaza' | 'rematch_new_seed' | 'replay_seed' }`)
  * `dungeon:admin_cmd` (`{ cmd, args }` — strictly gated by server-side admin check)

---

## 6. Agent-Ready Ticket Breakdown (Dependency Order)

> Superseded by the GitHub backlog (label `dungeons`), which re-cuts these tickets against the real code and adds the arena-swap, content and lighting work. The table below is kept for history.

Hand these sequentially to Claude Code / agy. Each ticket is scoped to be independently testable without mid-build rework:

| Ticket | Title | Key Files | Dependencies | Done Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **T1** | **Tuning Schema & Seeded PRNG Core** | `shared/combat-tuning.json`, `shared/prng.ts`, `shared/dungeonGenerator.ts` | None | Given `(seed, generatorVersion, dungeonId, difficulty)`, generator deterministically produces identical 6-room `GeneratedDungeon` across runs; unit-tested for determinism and sub-stream isolation. |
| **T2** | **SQLite Run & Telemetry Schema** | `server/db/migrations.ts`, `server/db/dungeonRunsRepo.ts` | None | `dungeon_runs` and `dungeon_run_players` tables created; CRUD helpers for recording runs, querying leaderboards (excluding `is_unranked = 1`), and fetching a run spec by `run_id` for cloning. |
| **T3** | **Instance Grace Period & Direct Reconnect** | `server/roomManager.ts`, `server/plazaRoom.ts`, `server/wsHandler.ts` | T1 | Empty dungeon pauses simulation (`PAUSED_GRACE`) for `emptyInstanceGraceMs` instead of immediate deletion; refreshed player (solo or party) routes straight back into `dungeon:<id>` with restored `PlayerRunSnapshot` (HP, buffs, stats). |
| **T4** | **Room Progression, Ready Pad & Encounter Director** | `server/dungeonRun.ts`, `server/combatEngine.ts`, `data/dungeons/*.json` | T1, T3 | Party progresses linearly through 6 rooms (`LOCKED_COMBAT` → `CLEARED`); Room 4 pauses timer and gates Room 5 behind 2s Ready Pad; enemy waves spawn from seeded archetype pools with existing `hpPerExtra` scaling. |
| **T5** | **In-Run Buffs & Mid-Run Merchant** | `server/combatEngine.ts`, `server/dungeonRun.ts`, `shared/messages.ts`, client merchant UI | T1, T4 | Enemies drop temporary Run Shards; Room 4 Merchant sells 3 seeded buffs; `combatEngine.ts` applies stacked multipliers (`damage`, `haste`, `poise`, `cooldown`, `charges`); buffs vanish cleanly on run end. |
| **T6** | **Shared Revive Pool, Downed State & Wipe Payout** | `server/dungeonRun.ts`, `server/combatEngine.ts`, client HUD | T3, T4 | Multiplayer `DOWNED` + 2.5s revive channel and solo `Second Wind` work using `sharedLivesRemaining`; wipe ends run cleanly and pays partial Sunbeams + Mastery XP without Boss Chest. |
| **T7** | **Scoring, Award Cards & Progression Payouts** | `server/dungeonScoring.ts`, `server/dungeonRun.ts` | T2, T6 | Server computes S/A/B/C rank, assigns 1 unique Overwatch-style award card per player, awards Sunbeams/Gear/Mastery/Titles/Codex, and persists full record + anomaly flags to SQLite. |
| **T8** | **Pre-Run Lineup & Post-Run Summary UI** | `client/ui/DungeonIntroOverlay.tsx`, `client/ui/DungeonSummaryModal.tsx` | T5, T7 | 3.5s skippable Pre-Run party showcase (hats, weapons, titles) and Post-Run modal with rank stamp, award cards, scoreboard table, and Rematch / Replay Seed / Return buttons. |
| **T9** | **Admin Seed Cloning, God Mode & Metrics Endpoint** | `server/routes/adminDungeon.ts`, `server/wsHandler.ts`, admin panel UI | T2, T4, T5, T7 | Admin can clone any historical `run_id` or raw seed, toggle God Mode commands (`invuln`, `warp_room`, `clear_room`, `grant_buff`), and view aggregate run metrics (clear rates, avg room times, wipe hotspots, anomaly flags) with cloned/god runs strictly tagged `isUnranked = true`. |