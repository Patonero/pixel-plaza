# Design Doc: Arcadey Group Dungeons — Phase 2 (Longer, Richer Runs)

Status: draft for review (2026-12-19). Builds on `docs/arcadey-group-dungeons-tdd.md` (v1, shipped in v0.17.0 and v0.18.0).

## 0. Problem and Goal

* A solo player clears a v1 run in about **2 minutes**. The target is about **10 minutes** for a party of 1–4.
* The core loop is good: seeded rooms, waves, rest and merchant, elite, boss, rank screen. Phase 2 keeps it.
* Phase 2 adds content time and decisions. It does not add waiting, walking or HP.

**Success criteria**
* Median ranked clear time: 8–11 min solo; 7–10 min for 4 players.
* Dead time (walking, delays, holds) is at most 12% of active time.
* A run has at least 2 real decisions besides the merchant (route, risk, event).
* Rank is earned again: S needs a fast, clean clear.
* Solo stays fully playable. No mechanic needs more than one player.

## 1. Where the 2 Minutes Go (measured from code)

Arithmetic from shipped tuning. It is not a recorded run. Error is about ±20%.

* Solo starter sword: combo 27/34/54 = 115 damage per about 1.6 s. That is about **72 DPS single-target**, about 78 on packs with cleave.
* Crypt enemy HP per run is about **6,835** (Sanctum about 7,410) over 8 waves.

| Room | Waves | HP | Solo time |
| :--- | :--- | :--- | :--- |
| Intro | 1 | 540 | ~12 s |
| Combat | 2 | ~1,560 | ~27 s |
| Twist | 2 | 1,480 | ~25 s |
| Rest | 0 | 0 | ~5 s (clock paused) |
| Elite | 2 | 1,750 | ~29 s |
| Boss | 1 | 1,500 | ~28 s |
| **Total** | 8 | ~6,835 | **~126 s** |

* Content to dead time is about 88 s : 32 s (wave delays 9.6 s, gate walks about 15 s, intro 3.5 s, rest hold).
* **Parties are faster than solo.** Enemy HP scales by `1 + 0.6(n−1)` (`dungeonRun.hpPerExtra`). A 4-player party clears in 0.70× solo time.
* **HP cannot fill the gap.** The hits-to-kill guard (`tests/plaza.test.ts`) caps a boss at 35–45 hits (about 24 s of damage) and an elite at 18–22 hits (about 12 s). Longer fights must come from mechanics.
* **Rank is broken today.** Par is 780 s (Crypt) and 900 s (Sanctum). A 120 s clear scores 1000 + 660 × 3 = 2,980. S needs 1,350, so every clear is S.
* **The content pool is thin.** Each zone has 2 combat templates, 2 combat encounters, 1 twist, 1 elite and 1 mutator (`hasted-elites`). A longer run built from this pool repeats.
* **The shard economy breaks if kills double.** Solo earns about 108 shards before rest now. At 2–3× kills a solo player buys every offer, and the choice is gone.

## 2. Design Pillars

1. **Time comes from things to do.** Use more bodies, mechanics, decisions and events. Do not use HP sponges, longer delays or empty walks.
2. **Every room has a hook.** Each room has a readable twist: a hazard, an objective or a puzzle. A player reads it in under 5 s and solves it in 20–60 s.
3. **Choices are spatial.** The party picks a route by walking through a door. There is no menu vote.
4. **Seeded and fair.** The same seed gives the same map. Path choices never shift RNG draws. Ranked score compares like with like.
5. **Solo-safe co-op.** Co-op mechanics scale to the party size (for example, plates needed = `min(players, plates)`).
6. **v1 rules hold.** Allocation-free canvas loops, at least 85% open canvas, labels of 1–3 words, everything tunable in `combatTuning`.

## 3. Target Time Budget (solo, ~10 min)

The run grows from 6 to **10 rooms on a path**, with door choices between rooms.

| Room kind | On path | s each | Content s | Dead s | What fills it |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Intro | 1 | 35 | 25 | 10 | Line-up, 2 warm-up waves, first hazard taught |
| Combat | 3 | 65 | 57 | 8 | 3–4 denser waves, flank spawns, one room event |
| Twist / Event / Puzzle | 2 | 70 | 62 | 8 | Hazard pattern, objective or puzzle, rolled mutator |
| Treasure or Shop | 1 | 30 | 25 | 5 | Short fight or none, chest or buff pick |
| Rest | 1 | 30 | 25 | 5 | Merchant decisions; clock paused (not counted) |
| Elite | 1 | 80 | 72 | 8 | Elite plus adds per phase, hazard arena |
| Boss | 1 | 110 | 100 | 10 | 3 phases, adds between phases, poise-break windows |
| Door picks | 9 | ~3 | 3 | 0 | Walk to a door; no extra wait |
| **Total** | 10 | **~610** | **~540** | **~70** | Dead time ≤ 12% |

* One combat room needs about 4,000 HP of enemies (about 2.5× today). Spread it over 20 or more bodies that stay at 5–7 hits each.

## 4. Proposed Scope (recommendation)

Ship Phase 2 in four steps. Each step ships and is play-tested on its own. Each step adds time, so step 4 can be cut if steps 1–3 reach the target.

### Step 1 — Tuning pass (data only; target ~4–5 min)

* `ENCOUNTERS`: use 3–4 waves per combat, twist and elite room, with more bodies per wave. Keep per-enemy HP inside the hits bands.
* `dungeonRun.hpPerExtra`: change 0.6 → about 0.85. A 4-player run then takes about 0.89× solo time.
* `parTimeMs` and `rankS/A/B`: retune to the new real clear times. Set par to about 1.2× the target clear time. Fix the "always S" bug in the same PR.
* `emberShards.critter`: scale down to the new kill count. Keep about 3 affordable buffs from about 6 offered stacks.
* Leaderboard query: add `generator_version` to the filter. Then v1 and Phase 2 times never mix.
* New arena data: one more combat template per zone through `cryptArena()` / `sanctumArena()`.

### Step 2 — Room events and boss mechanics (target ~6–7 min)

**Room events** (a seeded `roomEvent` id per room, picked by the generator the same way it picks a mutator):

| Event | What it is | Reuses | Size | Rooms |
| :--- | :--- | :--- | :--- | :--- |
| Rune Pulse | Seeded circle/ring telegraphs fire on a cadence from fixed arena points | Telegraphs, ability defs, `drawTelegraph` | S | combat, twist, elite |
| Hold the Plates | N plates held for X s while waves spawn; N = `min(players, plates)` | `tickReadyPad` / `inRect` | S | twist, combat |
| Survive | Waves spawn on a clock for 45–60 s, then the gate opens | Wave director with time-based spawns | S | twist, combat |
| Priority Target | A fleeing "Lantern Thief" elite; killing it clears the room | Elite roster + one clear-condition branch | S | combat, elite |
| Brazier Order | 3–4 braziers flash a seeded order; hit them in order; a wrong hit spawns a swarmer | Props, strike hit test, prop light holes | M | twist |
| Cracked Wall | A cracked obstacle breaks after N hits and opens a loot alcove (shards or a heart) | Needs a dynamic collider slot (also fixes the gate shortcut in `world.ts`) | M | any |

* Environment telegraphs need one engine change: resolve a telegraph without a live caster when the caster id is `env:*`. Check that `applyDamageToPlayer` handles a missing caster for evade and parry.
* Player-hurting ground zones need one new zone id. Today zones hit enemies only.

**Boss and elite mechanics** (the only way to reach 80–110 s fights under the hits guard):
* `BossPhaseDef` gains `addWave` (an encounter id spawned on phase entry) and `shieldUntilAddsDead`.
* Each boss gets 3 phases: an add wave between phases and one arena hazard in the last phase.
* Elites get one add wave at 50% HP.

**More mutators:** add 2–3 more mutators to `TWIST_MUTATOR_IDS`, for example `blackout` (lighting alpha up, capped for readability), `volatile` (enemies leave a short hazard on death) and `frenzy` (wave delay halved, one fewer wave).

### Step 3 — Door-choice route map (target ~9–11 min)

**Shape (first version: "ladder").**
* 10 rows: Intro, then rows 2–4 (Act 1), row 5 Rest (all paths merge), rows 6–8 (Act 2), row 9 Elite (merge), row 10 Boss.
* Rows 2–4 and 6–8 have **2 nodes each**, and every node links to both nodes of the next row.
* Every path has the same row count, so every path has the same length.
* A later version can use 3 columns with Slay the Spire adjacency rules (no crossing edges).

**Node kinds** (extends `ROOM_KINDS`): `combat`, `twist`, `elite`, `treasure` (short fight or none, chest or free buff pick), `event` (a shrine with a trade: HP for a buff, or a life for shards), `shop` (merchant without a rest), `rest`.
* Generator rules:
  * At most 1 elite in Act 1.
  * No two treasure nodes in a row.
  * Every row in rows 2–4 and 6–8 has at least 1 combat node.

**Picking a path (door-walk).**
* A cleared room opens 2 exit gates. Each gate has a floor plate showing the node icon and 1 word (`Elite`, `Chest`, `Shrine`, `Shop`) plus a `2/3` count of players standing in it.
* A gate locks in when all living players stand in it for `readyPadHoldMs` (reuses `tickReadyPad`). Solo resolves at once.
* If the party splits, the plurality wins after `doorVoteTimeoutMs` (about 12 s, in tuning). On a tie, the lower column wins. There is no leader pick, because the party has no leader role today.

**UI** (AGENTS.md §1 and §3):
* HUD pill: `Act 1 · 3/10`.
* Collapsed mini-map, about 160×60 px, top-right: one dot per node; current, visited and reachable nodes marked. `M` expands it only in the rest room or during the intro.
* Summary modal: a path strip of node icons.

**Determinism and fairness.**
* The generator builds the full graph up front from the seed. A dedicated `graph` stream builds the topology.
* Each node has its own streams (`node|<row>.<col>` for layout and encounter, `waves|<nodeId>` for waves). Path choices then never change any draw. Same seed + same path = same run.
* `GENERATOR_VERSION` → 2. Do not keep a v1 code path. Admin clone already returns 409 on a version mismatch.
* Per-path par: `parMs = Σ nodeParMs[kind]`, from tuning. `scoreRun` takes `pathParMs`.
* `bonusObjectivePoints` per node kind (elite cleared, puzzle solved, secret found), so risky paths can pay off on the board.
* `fast-room` anomaly: use a per-kind `minPlausibleRoomMs`. Treasure and event nodes are exempt, the same as rest.

**Data shape.**
* `GeneratedDungeon.nodes[]: { id, row, col, kind, templateId, lighting, encounterId, mutatorId, roomEventId, merchantOfferIds?, next[] }`, plus `entryId` and `bossId`.
* `DungeonRunState`: add `map` (static nodes and edges, about 20–30 nodes), `nodeId`, `pathNodeIds`, `doorCounts`, `doorVoteEndsAt`. `roomIndex`/`roomCount` mean step/stepCount.
* `ArenaLayout.exitGate` → `exitGates[]` (1–2 gates per arena). This touches every hand-made arena. It is the largest content cost in this step.
* `dungeon_runs`: add `path_json`; keep `room_clear_times_json` parallel to it; add `wipe_node_kind`. Metrics aggregate by node kind and row, not by index.
* Lighting preset comes from the act and the node kind, not from `LIGHTING_BY_ROOM` by index.
* Reconnect and late join: send the map in the first `dungeon_state`. `joinedAtRoomIndex` → `joinedAtStep`. `resume()` also shifts `doorVoteDeadlineAt`.

### Step 4 — Larger combat rooms (optional; only if steps 1–3 fall short)

The engine already supports rooms bigger than one screen. Lantern Grove is 2400 wide, and the follow camera and its bounds clamp already work. The dungeon code does not support them yet.

* Scope: some combat templates at **2400×1600** (2×), as an "Expanse" room variant. Intro, rest, elite and boss rooms stay single-screen. 3× is out of scope: memory and walk time grow faster than content.
* Prerequisites, all required before any big room ships:
  * **Static-layer cache eviction** for dungeon templates other than the current one. Today the cache never evicts: about 15 MB per 2× template, and about 215 MB over a session. This is an iOS Safari risk.
  * **Viewport-sized lighting layer.** Today it is room-sized and redrawn every frame.
  * Shell renderers (`drawCryptShell`, `drawSanctumShell`) tile to the room size, the same way Lantern Grove does.
  * `cryptArena()` / `sanctumArena()` take gate and spawn positions. The gate is opposite the spawn, not always east.
  * **Packs instead of waves**: `ArenaLayout.packs[{ zone, trigger }]`. A pack spawns when the party enters its trigger. The room clears when all packs are dead. Enemy leash keeps packs local.
  * Respawn after bleedout at the nearest checkpoint the party reached, not at `playerSpawns[0]`.
  * Edge arrows for off-screen teammates and the gate.
  * e2e: expose the camera offset on the debug hook. Replace the blind walk with a dev jump plus a teleport.
* Level-design rules:
  * One lit landmark per quadrant.
  * 2–3 lanes that split and rejoin (a short lane guarded by an elite, a long safe lane).
  * Side pockets with rewards.
  * No two adjacent packs on the same geometry.
  * At most about 600 px (3 s) of walking between packs.

## 5. Options Considered and Rejected

* **Raise enemy HP or `enemyHpMult`.** Sponges; fails the hits guard. Rejected.
* **Longer delays or holds (wave delay, intro, ready pad).** Pure waiting. Rejected.
* **Isaac-style room grid per floor.** Backtracking splits the party and wastes the clock, and it needs the most new state. Rejected. Route choice lives on the run map instead.
* **Chained single-screen sub-arenas per floor.** Cheap, but it is the same loop with teleports and no sense of place. Rejected. The door-choice map gives the same extra room count, with decisions.
* **Escort / carry objectives.** Slow and frustrating solo; needs a held-item state. Deferred to Phase 3.
* **Sweeping beam hazard.** Needs a continuous hit test. Deferred to Phase 3.
* **Risk of Rain–style difficulty that rises over time.** Conflicts with per-path par. Deferred.
* **Leader picks the door.** No leader role exists, and door-walk works for solo and party alike. Rejected.

## 6. Ticket Breakdown (dependency order)

| # | Ticket | Step | Depends on | Size |
| :--- | :--- | :--- | :--- | :--- |
| P2-1 | Tuning pass: denser waves, `hpPerExtra`, par and rank retune, shard yield; leaderboard filters by `generator_version` | 1 | — | S |
| P2-2 | One more combat arena per zone (data) | 1 | — | S |
| P2-3 | Environment telegraphs (`env:*` caster) + player-hurting zone id | 2 | — | S |
| P2-4 | Room event framework (`roomEventId` in generator and run) + Rune Pulse, Survive, Priority Target | 2 | P2-3 | M |
| P2-5 | Hold the Plates + Brazier Order | 2 | P2-4 | M |
| P2-6 | Boss and elite phases with add waves and shields | 2 | — | M |
| P2-7 | 2–3 new mutators | 2 | P2-3 | S |
| P2-8 | Dynamic collider slot + Cracked Wall secret | 2 | — | M |
| P2-9 | Generator v2: node graph, per-node RNG streams, node kinds (treasure, event, shop) | 3 | P2-4 | L |
| P2-10 | Multi-gate arenas (`exitGates[]`), door plates, door vote | 3 | P2-9 | L |
| P2-11 | Per-path par, objective points, per-kind anomaly limits, `path_json`, metrics by kind | 3 | P2-9 | M |
| P2-12 | Mini-map, HUD pill, summary path strip | 3 | P2-10 | M |
| P2-13 | Big-room prerequisites: cache eviction, viewport lighting, sized shells, e2e camera hook | 4 | — | M |
| P2-14 | Packs + checkpoints + edge arrows; first 2× Expanse template per zone | 4 | P2-13 | L |

* Every ticket keeps tests that read values from tuning (no hard-coded numbers). Every ticket passes typecheck, unit tests, build and the browser e2e with 0 console or page errors.
* P2-13 is worth doing even without big rooms. Cache eviction and viewport lighting lower memory and fill cost now.

## 7. Open Questions (owner decision)

1. **Route map shape.** Start with the 2-wide ladder (recommended), or go straight to a 3-column Slay the Spire map?
2. **Big rooms.** Keep step 4 optional (recommended), or commit to it in Phase 2?
3. **Door vote.** Plurality after a timeout (recommended), or require every living player in the same door?
4. **Old leaderboards.** Keep v1 times visible as a separate board, or hide them when generator v2 ships?
5. **Second rest.** Add a mid-Act-2 shop node only (recommended), or a second full rest?

## 8. Risks

* The time estimates are arithmetic, not measured play. Step 1 must ship and be timed before steps 2–3 are sized.
* Multi-gate arenas touch every hand-made arena and the e2e gate walk.
* More enemies per room raises the snapshot payload. Payload scales with live enemies, so keep at most about 12 alive at once.
* Room events plus mutators plus hazards can stack into unreadable rooms. Rule: at most one room event and one mutator per room.
