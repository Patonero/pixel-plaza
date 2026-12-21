# B8 Player Knockback — Research and Recommendation

- Scope: enemy → player forced displacement. Designer decision: specific mechanics only.
- Library: `docs/boss-mechanics.md` (B8, "Knockback into hazard").
- Tags: **[src]** = cited page. **[mem]** = from memory, not verified this pass. Check before you quote in public.

## 1. How other games use it

| Game | Who pushes | How often | Distance / feel | Counterplay | Tag |
|---|---|---|---|---|---|
| FFXIV | Bosses only, on named casts (radial from boss, directional, targeted, line, draw-in) | 1–3 per fight phase | Fixed per cast; ~10–20 yalms typical [mem] | Arm's Length / Surecast make most pushes no-ops. Since 6.4, unresistable pushes use **purple** telegraphs. Pushes are a positioning puzzle: stand so the push lands you safe | [src] |
| WoW | Bosses, some elites. Classic: Ragnaros "Wrath of Ragnaros" knocks melee back [mem] | Timed, 1 per 20–60 s [mem] | Long, airborne | Positional (stand with back to a wall). PvP: knockbacks have immediate DR immunity, reset 10–18 s | [src] DR, rest [mem] |
| Diablo III | Some monsters and affixes (e.g. "Knockback" affix) | Capped | Short | Players cannot be knocked back more than once per 6 s | [src] (search snippet, page paywalled) |
| Diablo IV | Monsters; knockback is 1 of 11 CC types | Common on elites | Short | **Unstoppable** buff: immune to all CC and clears it | [src] |
| Lost Ark | Bosses constantly (knockdowns, pushes) | Very often | Short push or knockdown | Skill tiers: Paralysis Immunity < **Push Immunity** < All Immunity. Getting up from knockdown gives brief immunity (anti-chain) | [src] |
| Path of Exile | Monster mods and some bosses | Was common; players disliked it | Short "stutter" | Players accept it only on chargers, rollers, big sluggers, big explosions. Not on small fodder. Also a desync source | [src] |
| LoL / MOBAs | Specific champion abilities | Per cooldown | Fixed, short (≤ ~0.5–1 s airborne) | Tenacity does **not** reduce airborne/knockback; only cleanse-type immunity (QSS-like, unstoppable states) | [src] |
| Hades | Few enemy attacks (bosses, brutes) push Zagreus [mem]. Player knockback on enemies + wall slam is the main use | Rare on player | Short | Dash i-frames avoid the hit and the push [mem] | [mem] |
| Hollow Knight | Every contact hit pushes the Knight a short distance, then ~1.3 s invulnerability [mem] | Every hit | ~1 tile | Post-hit invuln prevents chain hits | [mem] |
| Enter the Gungeon | Bullets do not push the player. Some boss attacks push (wind/tables) [mem] | Rare | — | Dodge roll i-frames | [mem] |
| Realm of the Mad God | No player knockback. Uses status effects (Slowed, Paralyzed, Stunned) instead [mem] | — | — | Status immunity items | [mem] |

Patterns:
- Push sits on **big, telegraphed, signature casts** and on **heavy enemy types** (chargers, brutes, bosses). Fodder does not push. PoE players say small-enemy pushes "feel like a bug".
- Purpose is almost always **positioning**: push into a hazard, edge, or out of melee. The push itself does low damage.
- Every game has an **anti-chain rule**: post-hit invuln (Hollow Knight), once per 6 s (D3), DR immunity (WoW PvP), getting-up immunity (Lost Ark).
- Readability: the telegraph shows **direction arrows**. Unblockable pushes get a distinct colour (FFXIV purple). Some casts show the landing point (FFXIV uppercut arc).

## 2. Design rules

### Readability
- Telegraph carries push chevrons (arrows) in the push direction. Radial: arrows outward from origin. Pull: arrows inward.
- Optional: own client draws a faint landing ghost at `pos + dir * pushPx`, clipped by walls. Only for your own player (each player's landing differs). Cost S on the client: data already local.
- Push casts need the full wind-up (≥ 800 ms). Never the 600 ms floor.

### Distance and duration
- 120–220 px. Shorter reads as jitter (PoE "stutter"). Longer leaves the visible canvas on small screens.
- Slide 200–300 ms, ease-out. Input locked during the slide only. No stun after.

### Walls
- Push stops at the wall (sweep the path; stop at the first blocked point).
- No wall-slam damage on players by default. Wall slam stays a player → enemy reward. Optional per-ability `wallSlamDmg` later, only for a boss that teaches "keep your back off the wall".

### Hazards
- Landing in a pool takes normal pool damage. That is the intended threat (Titan UWU).
- Rule: the pool must exist **before** the push telegraph starts. A player can plan around what they can see.
- Never push into an unwinnable spot: no push + snare combo; push casts never inside Surge beats.

### Dodge and shield
- Dodge i-frames avoid the hit, so no push. Same rule as damage. Simple and consistent (Hades, Gungeon).
- RMB shield: blocks damage, push applies at **50% distance**. Full negation makes the shield trivialise every push. Zero effect makes the shield feel broken.
- Optional flag later: `pushIgnoresShield` for a signature cast, with a distinct telegraph colour (FFXIV purple rule). Do not ship until a fight needs it.

### Anti-chain
- After a push, the player is push-immune for **1000 ms** (damage still applies). Covers B1 sequences that would chain two pushes.
- Downed players are never pushed.

### Co-op
- Players never push players. Bomb-carrier and spread explosions damage, never push, allies.
- Push origin is the enemy or the telegraph centre, never another player. This removes griefing paths.
- Push direction per player is computed from that player's own position. No shared "the party gets moved".

### Where push does NOT go
- Surge beats (designer rule: Surge hits = damage + lose payoff). Push would cascade into more hits.
- Basic attacks of fodder enemies.
- Tracked / player-anchored telegraphs (B3). Push + follow = no counterplay.

## 3. Netcode

### Our current model (from code)
- Movement: client sends absolute `move {x, y}`. Server clamps by a move budget and walls (`server/room.ts` `case 'move'`).
- Server-forced moves: `moveHuman()` sets position and marks `forceSelf: true`, so the owner snaps to the server position (`server/room.ts` ~L838). Lunge, Siege Ram, Leap Slam use it. Those are client-initiated, so the client expects the move.
- Enemy knockback (player → enemy) uses an exponential velocity decay on the server (`KNOCKBACK_DECAY_RATE = 8`, `MAX_KNOCKBACK_SPEED = 960`, `server/combatEngine.ts` L167).

### The problem
- A server-initiated push arrives at the client ~RTT/2 late.
- Moves the client sent before it got the push still carry pre-push positions. The server reads them as a long move back toward the old spot, clamps by budget, and drags the player back. Then `forceSelf` snaps again. Result: rubber-band.
- Forum practitioners report the same: client-predicted server knockback "rubber-bands almost 100% of the time"; Unreal Root Motion Sources jitter when the server initiates and the client has 100 ms lag; Epic lists a desync bug (UE-206616).

### Options
| Option | How | Pros | Cons |
|---|---|---|---|
| A. Impulse + reconcile | Server adds velocity; client replays inputs on top | Physically consistent | Needs input-seq replay. We do not have it (absolute-position moves). L |
| **B. Scripted displacement event** | Server computes end point at resolve, sends `{from, to, durMs, seq}`. Owner plays the curve and drops its own moves until done | Deterministic; one message; matches our `forceSelf` model; remote clients just interpolate | Up to RTT/2 delay before the slide starts. Fine: the push follows an 800+ ms telegraph |
| C. Client-authoritative set-velocity (Minecraft) | Server tells client "apply velocity", trusts result | No rubber-band | Weakens the move-budget cheat checks (#81). No |

### Recommended: B
1. On hit, server: sweep from current pos along dir for `pushPx` (wall stop). Set position to the end point at once. Set `pushImmuneUntil = now + 1000`, `pushSeq++`.
2. Server sends `player_pushed {id, fromX, fromY, toX, toY, durMs, seq}` to the room.
3. Server drops `move` messages from that client whose `pushAck < seq` (client echoes the last seq it applied). Ack beats a time window: it is exact under jitter.
4. Owner client: on event, lock input, ease its rendered position from current to `to` over `durMs`, set `pushAck = seq`, resume sending moves from `to`.
5. Remote clients: ease the avatar along the same curve (or let normal interpolation handle it).
- Server-side hit checks during the 250 ms slide use the end point. Acceptable at 20 Hz; pushes are rare.
- Same fix applies to `moveHuman` lunges if they ever show the stale-move drag. Not checked.

Cost: **M** (one message type, one server move gate, one client curve).

## 4. Recommendation for us

### Mechanics that push (from our library)
| Mechanic | Push | Origin | px | Cost |
|---|---|---|---|---|
| Knockback into hazard (§4.5) | Out | Telegraph centre (circle/self) | 200 | S once B8 exists |
| Phase-change shove (B2 start, before Surge) | Out, no damage | Boss | 220 | S once B8 + B2 |
| Draw-in → out circle ("pull then chariot") | Pull, then circle | Boss | −160 | M (needs B1) |
| Bait the charge into a wall (§4.2) | Sideways off the dash line | Line axis | 140 | M (dash exists? check) |
| Brute / charger elite slam (cone/arc) | Out | Caster | 140 | S once B8 |
| Vengeful affix (§5): ring on poise break | Out | Caster | 160 | M |
| New affix "Repelling": self ring every 6 s pushes melee off | Out | Caster | 140 | S once B8 |
| Front + rear cones, half-room cleave | Optional: rear tail sweep pushes | Caster | 120 | S once B8 |

Do not push: Surge beats, exaflare, chasing puddles, tracked/B3 telegraphs, fodder basics, grab (grab holds, it does not push).

### Default parameters (`combatTuning.ts`)
| Param | Value |
|---|---|
| `push.durMs` | 250 (ease-out) |
| `push.immuneMs` | 1000 |
| `push.shieldMult` | 0.5 |
| Dodge i-frames | Negate hit and push |
| Downed | Never pushed |
| Wall | Stop, no damage |
| Min wind-up on push casts | 800 ms |
| Range | 120–220 px |

### Data shape
Reuse the existing `AbilityDef.knockback?: number` (today "player casters only"). Extend it to enemy casters. One new optional field.

```ts
// shared/combat.ts, AbilityDef
/** Player casters: knockback px on enemies. Enemy casters: push px on players; negative = pull */
knockback?: number;
/** Enemy casters only. Default by shape: circle/ring/self -> 'center', arc/cone -> 'caster', line -> 'axis' */
pushFrom?: 'caster' | 'center' | 'axis';
```
- `caster`: away from the caster.
- `center`: away from the telegraph centre (radial).
- `axis`: perpendicular away from the line's centre line (charge, beam).
- Fixed directional push ("wind from the north") is skipped until a fight needs it; add `'aim'` then.

### Build list
| Item | Cost |
|---|---|
| Server push on enemy hit: sweep + wall stop + immunity + dodge/shield/downed rules | S–M |
| `player_pushed` event + move gate (`pushAck`) + client ease curve | M |
| Telegraph chevrons (client render, from `knockback` sign + `pushFrom`) | S |
| Own-player landing ghost | S (optional) |
| Unit tests: wall stop, immunity window, shield 50%, i-frame negate, stale-move drop | S |
| Total B8 | **M** |

## Sources
- FFXIV knockback types, arrows, purple unresistable, Arm's Length/Surecast: https://ffxiv.consolegameswiki.com/wiki/Knockback , https://ffxiv.consolegameswiki.com/wiki/Surecast , https://ffxiv.consolegameswiki.com/wiki/Arm%27s_Length
- Surecast exceptions complaint: https://forum.square-enix.com/ffxiv/threads/331203-Surecast-Not-as-buffed-up-as-it-says
- WoW diminishing returns (knockback immunity): https://warcraft.wiki.gg/wiki/Diminishing_returns
- Diablo knockback (D3 once per 6 s; page paywalled, from search snippet): https://diablo.fandom.com/wiki/Knockback
- Diablo IV CC and Unstoppable: https://www.icy-veins.com/d4/guides/crowd-control-status-effects , https://www.icy-veins.com/d4/guides/unstoppable-status-effect
- Lost Ark super armor tiers / push immunity: https://dignitas.gg/articles/understanding-pvp-crowd-control-and-super-armor-in-lost-ark , https://maxroll.gg/lost-ark/resources/ranked-pvp-guide
- PoE "Being pushed around is not fun": https://www.pathofexile.com/forum/view-thread/3595804
- PoE knockback desync: https://www.pathofexile.com/forum/view-thread/2073405 ; PoE wiki: https://www.poewiki.net/wiki/Knockback
- LoL knockback / tenacity: https://wiki.leagueoflegends.com/en-us/Knock_back , https://leagueoflegends.fandom.com/wiki/Pacify
- Netcode: client-side prediction and reconciliation: https://www.gabrielgambetta.com/client-side-prediction-server-reconciliation.html , https://en.wikipedia.com/wiki/Client-side_prediction
- Knockback rubber-band reports: https://devforum.roblox.com/t/reducing-replication-delay-in-fast-paced-combat-game-for-knockback-eg-velocity-applied-to-player/231117 , https://discussions.unity.com/t/netcode-for-gameobjects-custom-client-prediction-tips/1535760
- Unreal Root Motion Sources and server-initiated knockback: https://forums.unrealengine.com/t/proper-usage-of-rootmotionsources/154568 , https://issues.unrealengine.com/issue/UE-206616 , https://dev.epicgames.com/documentation/en-us/unreal-engine/understanding-networked-movement-in-the-character-movement-component-for-unreal-engine
- Overwatch netcode (GDC 2017, Tim Ford): https://www.gdcvault.com/play/1024001
