import {
  AXE_COMBO_STEPS,
  BLASTER_CONFIG,
  BOMB_CONFIG,
  COMBAT_ABILITIES,
  DEFAULT_COMBAT_LOADOUT,
  DIFFICULTY_MODIFIERS,
  ENEMY_DEFS,
  GLAIVE_COMBO_STEPS,
  HAMMER_COMBO_STEPS,
  SURGE_BEATS,
  SURGE_EXTRA_BEAT,
  computeCombatStats,
  isPointInAbilityShape,
  type AbilityDef,
  type EnemyDef,
  SHIELD_CONFIG,
  STAFF_CONFIG,
  SWORD_COMBO_STEPS,
  getWeaponArchetype,
  type StanceId,
  type SwordComboStepDef,
  type WeaponAbilityDef,
  type WeaponArchetype,
  WEAPON_ABILITIES,
  DIFFICULTY_IDS,
  type DifficultyId,
} from './combat.js';
import { LIGHTING_PRESETS, ROOM_KINDS, RUN_BUFF_IDS, RUN_BUFFS, type LightingPreset, type RoomKind, type RunBuffId, type RunBuffStat } from './dungeons.js';
import tuningFile from './combat-tuning.json' with { type: 'json' };

/** Mutable combat numbers. Read at call time so live tuning applies without restart. */
export const COMBAT_TUNING = {
  sword: {
    comboWindowMs: 780,
    recoveryFloorMs: 100,
    chargeTimeMs: 850,
    chargeDamage: 68,
    chargeRadius: 114,
    chargeKnockback: 112,
    chargeLunge: 38,
    chargeWaveOffset: 78,
    chargeWaveRadius: 76,
    chargeRecoveryMs: 380,
    chargeRecoveryFloorMs: 220,
    chargeStagger: 55,
    swingMoveMult: 0.28,
  },
  blaster: {
    shotFloorMs: 130,
    reloadFloorMs: 320,
    chargeRecoveryMs: 320,
    chargeRecoveryFloorMs: 200,
    orbSnare: 0.45,
    orbSnareMs: 3200,
    boltStagger: 5,
    orbStagger: 35,
  },
  bomb: {
    placeFloorMs: 200,
    chargeRecoveryFloorMs: 220,
    stagger: 10,
    chargeStagger: 55,
    // shortcut: root is client-predicted only, server movement tolerance not tightened
    placeRootMs: 250,
  },
  staff: {
    shotFloorMs: 160,
    chargeRecoveryMs: 360,
    chargeRecoveryFloorMs: 220,
    boltChill: 15,
    boltStagger: 4,
    orbChill: 45,
    orbStagger: 25,
  },
  axe: {
    comboWindowMs: 900,
    recoveryFloorMs: 220,
    chargeTimeMs: 1000,
    chargeDamage: 72,
    chargeRange: 280,
    chargeWidth: 30,
    chargeKnockback: 80,
    chargeStagger: 80,
    chargeRecoveryMs: 560,
    chargeRecoveryFloorMs: 300,
    // Steadfast: damage taken is cut by this fraction during an axe swing's recovery
    steadfastReduction: 0.4,
  },
  glaive: {
    comboWindowMs: 820,
    recoveryFloorMs: 140,
    // Sweeps: an enemy whose circle reaches the outer bladeFrac of the reach is a blade hit, else haft
    bladeFrac: 0.4,
    bladeKnockbackMult: 1,
    haftDamageMult: 0.45,
    haftKnockbackMult: 2.2,
    haftStaggerMult: 0.6,
    // Sliding-Grip Lunge: primary attack during a dodge (iframeMs) or up to dashAttackWindowMs after it
    dashAttackWindowMs: 250,
    dashLungeDistance: 60,
    dashDamage: 30,
    dashRadius: 150,
    dashHalfAngleDeg: 14,
    dashKnockback: 50,
    dashStagger: 14,
    dashRecoveryMs: 460,
    dashRecoveryFloorMs: 200,
    // Butt-End Shove (charge): short arc, heavy push, stun = parry stun x shoveStunMult (per enemy kind)
    chargeTimeMs: 120, // client tap/hold threshold (cancel.chargeHoldMs) adds ~220ms before this starts
    chargeTimeFloorMs: 100,
    chargeDamage: 12,
    chargeRadius: 80,
    chargeHalfAngleDeg: 60,
    chargeKnockback: 140,
    chargeStagger: 20,
    shoveStunMult: 0.4,
    chargeRecoveryMs: 260,
    chargeRecoveryFloorMs: 160,
    // Fortune's Roll damage mult per face 1..6
    fortuneMults: [1, 1.15, 1.3, 1.5, 1.75, 2.25],
  },
  hammer: {
    comboWindowMs: 950,
    recoveryFloorMs: 300,
    // Overhead Slam: core circle + weaker shockwave ring around the same impact point
    slamCoreRadius: 30,
    slamRingRadius: 65,
    ringDamage: 14,
    ringKnockback: 70,
    ringStagger: 12,
    // Furnace Maw: each landed swing +1 Heat; at heatMax the next Slam/Fissure spends it all
    heatMax: 3,
    heatDecayMs: 8000,
    breathRange: 150,
    breathHalfAngleDeg: 30,
    breathDamage: 46,
    breathKnockback: 60,
    breathStagger: 20,
    // Siege Ram: primary attack during a dodge (iframeMs) or up to dashAttackWindowMs after it
    dashAttackWindowMs: 250,
    ramDistance: 110,
    ramHalfWidth: 26,
    ramDamage: 26,
    ramKnockback: 120,
    ramStagger: 26,
    ramRecoveryMs: 520,
    ramRecoveryFloorMs: 300,
    // Underworld Fissure (charge): line ahead of the player; snares, or with full Heat erupts wider + burns
    chargeTimeMs: 320, // client tap/hold threshold (cancel.chargeHoldMs) adds ~220ms before this starts
    chargeTimeFloorMs: 280,
    chargeDamage: 55,
    chargeRange: 160,
    chargeWidth: 18,
    chargeKnockback: 70,
    chargeStagger: 90,
    chargeRecoveryMs: 750,
    chargeRecoveryFloorMs: 400,
    fissureSnare: 0.4,
    fissureSnareMs: 2000,
    heatedWidthMult: 1.6,
    burnPitRadius: 32,
    burnPitMs: 2500,
    // Brace: damage taken is cut by this fraction in the second half of a charge and during Stoke the Furnace
    braceReduction: 0.5,
  },
  shield: {
    bumpDamage: 6,
    bumpStagger: 0,
    // Fraction of shield max HP spent per bump that hits; can break the shield
    bumpShieldCostPct: 0.15,
    breakRefill: 0.45,
    // Perfect guard only arms if the shield was lowered at least this long ago (blocks toggle-spam parry)
    perfectGuardRearmMs: 900,
    // Lowering the shield locks attacks/charge this long (blocks shield-toggle attack loops)
    lowerLagMs: 250,
  },
  /** Enemy pushes on players (#223): slide length, re-push immunity, distance kept through a raised shield */
  push: { durMs: 250, immuneMs: 1000, shieldMult: 0.5 },
  dodge: {
    cooldownMs: 1800,
    iframeMs: 300,
    distance: 92,
  },
  cancel: {
    // Shield- and swap-cancel cut recovery down to this floor, never to 0 (blocks attack/cancel spam loops)
    lockFloorMs: 250,
    // Blocks swap spam (DB writes); the cancel exploit itself is covered by lockFloorMs
    swapCooldownMs: 150,
    chargeHoldMs: 220,
    chargeMoveMult: 0.48,
  },
  scaling: {
    powerDamage: 0.02,
    powerHeal: 0.025,
    hastePerPoint: 0.015,
    hasteBuff: 0.3,
    chargeHastePerPoint: 0.012,
    partyHpOverworld: 0.7,
    knockbackMiniboss: 0.45,
    knockbackBoss: 0.18,
  },
  enemy: {
    parryStunCritterMs: 1500,
    parryStunMinibossMs: 1200,
    parryStunBossMs: 900,
    // Poise: hits add stagger; at max the enemy breaks (telegraphs cleared, stunned, then immune)
    poiseCritter: 30,
    poiseMiniboss: 110,
    poiseBoss: 260,
    poiseRegenPerSec: 25,
    poiseRegenDelayMs: 1500,
    staggerMsCritter: 900,
    staggerMsMiniboss: 700,
    staggerMsBoss: 500,
    staggerImmuneMs: 2500,
    // Exposed (#219): per-player bonus damage window on one enemy
    exposedBonus: 0.5,
    /** The player who breaks an elite's or boss's poise is Exposed on it for this long (0 = off) */
    exposedOnBreakMs: 3000,
    bossInterruptDelayMs: 600,
    // Wind-up floor = this (reaction + input) + time to walk out of the shape (minWindupMs)
    minTelegraphMs: 500,
    // Chill (0..100): at 100 critters/minibosses freeze (stun), bosses are slowed; then freeze-immune
    chillDecayPerSec: 20,
    chillDecayDelayMs: 1500,
    chillMaxSlow: 0.35,
    freezeMs: 1200,
    freezeImmuneMs: 5000,
    bossChillSlow: 0.5,
    // Pathing (#331): straight when the walk line is clear, else A* at the enemy's radius
    repathMs: 400,
    repathsPerTick: 4,
    // Stuck: under stuckPx of progress for stuckMs -> repath + side step; for stuckSnapMs -> snap to a free cell
    stuckPx: 8,
    stuckMs: 1000,
    stuckSnapMs: 3000,
    // Alerted (#332): an enemy that first notices a player pauses this long ("!") before it chases
    alertMs: { swarmer: 250, bruiser: 450, ranged: 350, disruptor: 350, elite: 300 },
    // An enemy entering chase alerts idle neighbours within this radius, in a ripple
    packAlertRadiusPx: 120,
    packAlertDelayMs: 200,
    packAlertStaggerMs: 60,
    /** After a chase ends, re-noticing within this window skips the pause */
    realertCooldownMs: 3000,
    /** "!" and "?" cue length on the client */
    alertCueMs: 600,
    // Search (#333, fog rooms): keep a target to aggroRange x loseSightMul; after losing sight walk to the last
    // seen spot for chaseLostGraceMs, then search searchPoints spots searchSpreadPx apart along its heading
    loseSightMul: 1.25,
    chaseLostGraceMs: 1000,
    searchMs: 6000,
    searchPoints: 3,
    searchSpreadPx: 60,
    /** A returning enemy ignores players until this close to home */
    reaggroHomeRadiusPx: 80,
    // Ranged spacing (#334, archetypes ranged + disruptor): hold this distance band; out of sight, move to a band
    // point that sees the target (repositionSamples candidates, re-picked every repositionMs)
    rangedMinPx: 80,
    rangedMaxPx: 160,
    repositionSamples: 8,
    repositionMs: 1500,
  },
  abilities: {
    // Q/E lock and cooldown never drop below this, whatever the haste
    lockFloorMs: 150,
  },
  global: {
    playerDamageMult: 1,
    playerHealMult: 1,
    enemyHpMult: 1,
    enemyDamageMult: 1,
    telegraphTimeMult: 1,
    enemyCooldownMult: 1,
    faintRecoverMs: 8500,
    heartHeal: 26,
    reviveHp: 0.6,
    reviveShield: 0.5,
    /** A revived player cannot be hit for this long (#258); Second Wind uses its own, longer value */
    reviveInvulnMs: 1500,
    /** Hunter's Mark / Sticky Bomb also take an enemy this close to the cursor (plus its radius) */
    targetSnapRadius: 90,
  },
  /** Server trust limits for movement and room entry (#81) */
  world: {
    /** NPC patrol (#361): wait between route moves when the map NPC sets no pauseMs */
    npcPatrolPauseMs: 24_000,
    /** NPC walk speed along its route (#362); calmer than PLAYER_SPEED */
    npcWalkSpeedPx: 70,
    /** Map lint cap on an NPC errand's Sunbeam reward (#365) */
    errandRewardMaxSunbeams: 50,
    /** Move budget refill, as a multiple of walk speed */
    moveRateMult: 1.45,
    combatMoveRateMult: 1.95,
    /** One-shot move allowance on top of the refill; combat covers a roll chained into a 190px dash */
    moveBurstPx: 36,
    combatMoveBurstPx: 240,
    /** Max distance from a prop's edge for seats, the dungeon gate and rune switches */
    propReachPx: 120,
    /** Combat HP, faint and cooldowns survive a room hop that returns within this window */
    combatCarryMs: 120_000,
  },
  /** Sunbeam caps and server checks on reward sources (#82) */
  economy: {
    /** New guest accounts per IP per hour (production). Guests start with Sunbeams. */
    guestsPerIpPerHour: 10,
    /** Full rewards up to this many Sunbeams per day */
    dailySoftCap: 120,
    /** Share of a reward paid above the soft cap */
    softCapTaper: 0.25,
    /** Nothing pays above this many Sunbeams per day */
    dailyHardCap: 360,
    /** Bobber wait before the bite; the server counts it in the minimum catch time */
    fishWaitMinMs: 1200,
    /** Catch bar start; a perfect reel fills the rest at the fill rate */
    fishStartProgress: 0.28,
    /** Minimum catch time as a share of the fastest honest catch (timer and network slack) */
    fishMinCatchShare: 0.85,
    fishCastCooldownMs: 4_000,
    /** A Café Bot match pays at most once per this window per user */
    botRewardCooldownMs: 180_000,
    /** A host may start one brew per this window */
    brewStartCooldownMs: 30_000,
    /** An arcade score must arrive within the game's duration plus this */
    arcadeGraceMs: 30_000,
    /** Max arcade points per second of play, plus a flat allowance */
    arcadeMaxScorePerSec: 10,
    arcadeScoreAllowance: 10,
  },
  limits: {
    /** Shared per-connection budget for every message except moves, combat, jam notes and sketch strokes */
    msgPerSec: 20,
    msgBurst: 40,
    /** Quick actions allowed in a row before a per-type cooldown starts to bite */
    cooldownBurst: 3,
    /** Room changes: doors, lofts, lounges */
    roomSwitchCooldownMs: 1_000,
    emoteCooldownMs: 800,
    jukeboxCooldownMs: 2_000,
    profileCooldownMs: 1_000,
    clubDecorCooldownMs: 500,
    tradeRequestCooldownMs: 2_000,
    clubInviteCooldownMs: 2_000,
    /** A club invite stays valid this long */
    clubInviteMs: 600_000,
    partyInviteCooldownMs: 2_000,
    sketchClearCooldownMs: 1_000,
    merchantBuyCooldownMs: 300,
    /** rooms_update goes out at most once per this window */
    roomsUpdateMs: 1_000,
    guestbookCooldownMs: 30_000,
    /** Notes one player keeps per room guestbook; older ones drop */
    guestbookPerUser: 3,
    /** Vibe points for placing a new decor item */
    clubDecorVibe: 2,
  },
  party: {
    maxSize: 4,
    inviteTimeoutMs: 60_000,
    offlineGraceMs: 5 * 60_000,
    inCombatMs: 5_000,
    /** Dungeon enemy HP per extra player; 0.85 keeps a 4-player run near solo length (#155) */
    hpPerExtra: 0.85,
    dmgPerExtra: 0,
  },
  /** Arcadey group dungeon runs (#120, docs/arcadey-group-dungeons-tdd.md 3.3) */
  dungeonRun: {
    emptyInstanceGraceMs: 60_000,
    introSplashMs: 3_500,
    readyPadHoldMs: 2_000,
    downedBleedoutMs: 20_000,
    reviveChannelMs: 2_500,
    reviveRadiusPx: 64,
    reviveHpRatio: 0.5,
    soloSecondWindHpRatio: 0.6,
    soloSecondWindInvulnMs: 2_000,
    wipePayoutRatioPerRoom: 0.12,
    merchantOfferCount: 3,
    /** Door vote (#164): a split party goes with the plurality after this; a full party in one door after readyPadHoldMs */
    doorVoteTimeoutMs: 12_000,
    /** Deepways (#379): a party entering through a door lands this far inside it */
    doorArrivalInsetPx: 40,
    /** Route map (#163): act-row node kind weights (relative) and the node payoffs */
    map: {
      weights: { combat: 5, twist: 3, elite: 1, treasure: 1.5, event: 1.5, shop: 1 },
      /** Treasure: chest shards to the pool and hearts at the room centre */
      treasureShards: 20,
      treasureHearts: 2,
      /** Shrine (#201): each player may pay this share of max HP for one stack of an offered buff */
      shrineHpCostPct: 0.25,
      /** Shrine: buffs offered to pick from */
      shrineOfferCount: 2,
    },
    /** Pause between a cleared wave and the next one */
    waveDelayMs: 1_200,
    /** Enemy move speed in a twist room with the hasted-elites mutator */
    hastedSpeedMult: 1.35,
    /** Solo Second Wind pulse: enemies inside the radius are pushed this far */
    secondWindPulseRadiusPx: 160,
    secondWindKnockbackPx: 90,
    sharedLives: {
      normal: { base: 2, perExtraPlayer: 1 },
      'starlit-hard': { base: 1, perExtraPlayer: 1 },
    } as Record<DifficultyId, { base: number; perExtraPlayer: number }>,
    /**
     * Par per node kind (#165): a path's par is the sum over its nodes, so paths of different kinds compare fairly.
     * About 1.2x the target solo time per kind (active time; rest is off the clock).
     */
    nodeParMs: {
      intro: 40_000,
      combat: 75_000,
      twist: 80_000,
      rest: 0,
      elite: 95_000,
      boss: 85_000,
      treasure: 10_000,
      event: 10_000,
      shop: 25_000,
      stairs: 10_000,
    } as Record<RoomKind, number>,
    scoring: {
      baseClearPoints: 1000,
      deathPenalty: 150,
      /** Time bonus scales with the share of par saved (#165): this many points at 0 ms, 0 at par; fair across path lengths */
      timeBonusMaxPoints: 700,
      /** Points per cleared node kind (elite beaten, twist solved), so risky paths can pay off on the board (#165) */
      bonusObjectivePoints: { intro: 0, combat: 0, twist: 40, rest: 0, elite: 60, boss: 0, treasure: 0, event: 0, shop: 0, stairs: 0 } as Record<RoomKind, number>,
      /** Points for breaking a Cracked Wall (secret found) */
      secretPoints: 30,
      rankS: 1250,
      rankA: 1080,
      rankB: 850,
      rankBonusS: 0.15,
      rankBonusA: 0.1,
      /** Stance mastery XP each player gets on a ranked clear (#130) */
      clearMasteryXp: 120,
    },
    /** Post-run sanity flags (TDD 4.5): stored on the run record, never auto-banned */
    anomaly: {
      /** Per node kind; 0 = exempt (no fight to time) (#165) */
      minPlausibleRoomMs: { intro: 4_000, combat: 4_000, twist: 4_000, rest: 0, elite: 4_000, boss: 4_000, treasure: 0, event: 0, shop: 0, stairs: 0 } as Record<
        RoomKind,
        number
      >,
      maxPlausibleDps: 600,
    },
    runBuffs: {
      'quick-hands': { delta: 0.15, maxStacks: 2, costShards: 30 },
      'heavy-impact': { delta: 0.25, maxStacks: 2, costShards: 35 },
      'keen-edge': { delta: 0.12, maxStacks: 2, costShards: 40 },
      'arcane-cadence': { delta: 0.15, maxStacks: 2, costShards: 35 },
    } as Record<RunBuffId, { delta: number; maxStacks: number; costShards: number }>,
    /** Cracked Wall alcove (#162) */
    crackedWall: {
      /** Primary attacks within reachPx of the wall that break it */
      hits: 6,
      reachPx: 70,
      /** Loot when it breaks */
      lootShards: 12,
      lootHearts: 2,
    },
    /** Twist mutators (#161) */
    mutators: {
      /** Blackout: darkness alpha (capped below 1 so telegraphs stay readable) and light radius scale */
      blackoutAlpha: 0.82,
      blackoutLightMult: 0.75,
      /** Blackout also shrinks fog-of-war vision (#315) */
      blackoutVisionMult: 0.65,
      /** Volatile: a hazard pool where an enemy dies */
      volatilePoolRadiusPx: 50,
      volatilePoolMs: 2_500,
      /** Frenzy: wave delay scale; the room also drops its last wave */
      frenzyWaveDelayMult: 0.5,
    },
    /** Room events (#158) */
    roomEvents: {
      pulseIntervalMs: 3_500,
      pulsesPerVolley: 3,
      surviveMs: 45_000,
      surviveWaveIntervalMs: 9_000,
      maxAlive: 12,
      thiefSummonIntervalMs: 6_000,
      plateCount: 3,
      plateRadiusPx: 46,
      plateHoldMs: 20_000,
      /** Plates rooms keep fewer enemies alive than Survive and Braziers (#199) */
      plateMaxAlive: 6,
      /** Each kill in a Plates room takes this off the hold time left (#199) */
      plateKillCutMs: 1_000,
      brazierCount: 4,
      brazierRadiusPx: 34,
      /** Client flash per brazier while the order replays */
      brazierFlashStepMs: 650,
      /** Boss last-phase room hazard cadence (#160) */
      bossHazardIntervalMs: 4_500,
      /** Shielded boss phases (#217): Rally fires this often while adds live; 0 turns it off */
      bossAddTimerMs: 18_000,
    },
    /** Surge (#220): timed dodge phase. Clean dodgers get Exposed for rewardMs and a free poise break */
    /** Elite affixes (#222). Count per elite by difficulty; score and par per affix; party scales cadence, never damage */
    affixes: {
      countNormal: 1,
      countHard: 2,
      scorePoints: 40,
      parMs: 8_000,
      hastedTellMult: 0.8,
      hastedCooldownMult: 0.8,
      hastedMoveMult: 1.15,
      berserkHpPct: 0.4,
      berserkTellMult: 0.75,
      moltenEveryMs: 3_000,
      moltenPoolRadiusPx: 42,
      moltenPoolMs: 4_500,
      mortarEveryMs: 4_000,
      mortarShells: 3,
      mortarSpreadPx: 70,
      /** Player-targeted cadence x this for 1, 2, 3, 4 players */
      partyCadence: [1, 0.85, 0.75, 0.7],
      splitCount: 2,
      jailerEveryMs: 7_000,
      /** Overcharged: HP above this share is shield; it refills after overchargeRegenMs without a hit */
      overchargeHpPct: 0.5,
      overchargeRegenMs: 4_000,
      /** Overcharged regen delay x this for 1, 2, 3, 4 players */
      partyRegenDelay: [1, 1.25, 1.4, 1.5],
      /** Roll weight per affix (#241); 0 disables it */
      weights: { hasted: 1, berserk: 1, molten: 1, mortar: 1, volatile: 1, splitter: 1, jailer: 1, overcharged: 1 },
    },
    /** Stagger check (#221): poise needed to break a breakable cast = poiseBase x (1 + poisePerExtra per extra player) */
    castCheck: { poiseBase: 140, poisePerExtra: 0.6, stunMs: 1500 },
    surge: {
      leadInMs: 900,
      beatMs: 2000,
      extraBeatAtPlayers: 3,
      /** Each beat turns this much from the last, so no spot stays safe all phase */
      beatRotateDeg: 30,
      /** A hit deals this share of the player's max HP and voids their reward */
      hitMaxHpPct: 0.28,
      rewardMs: 4000,
    },
    /** Environment hazards (#157): telegraphs fired by the room, and ground pools that hurt players */
    hazards: { poolDamagePerTick: 8, poolTickMs: 500, poolSnareMs: 300 },
    /** Ember Shards per kill into the party pool (#128); each extra player adds perExtraPlayer of the base */
    emberShards: { critter: 3, miniboss: 20, boss: 0, perExtraPlayer: 0.75 },
    /** Line of sight and fog of war (#319). Flags are 0/1 so the tuning file stays numbers only. */
    visibility: {
      /** Fog in dungeon rooms (boss rooms never) */
      enabledInDungeons: 1,
      /** Each living party member sees this far, blocked by walls */
      playerVisionRadiusPx: 410,
      /** Downed teammates glow this far, so they are easy to find */
      downedRevealRadiusPx: 110,
      /** Fog darkness outside vision */
      fogAlpha: 0.78,
      /** Lowest share of fogAlpha the Fog setting can reach; enemies stay hidden at any setting */
      fogSettingFloor: 0.5,
      /** An enemy that starts a wind-up shows this long (#317) */
      attackRevealMs: 500,
      /** Last-seen silhouette after an enemy leaves vision (#316) */
      ghostMs: 2_000,
      /** 1 = pickups show through fog; 0 = hidden like enemies (#316) */
      pickupsVisible: 1,
    },
    /** Client darkness overlay per act (#125): tint alpha and light pool radii */
    lighting: {
      act1: { alpha: 0.55, playerRadiusPx: 150, propRadiusPx: 190, gateRadiusPx: 120 },
      act2: { alpha: 0.62, playerRadiusPx: 135, propRadiusPx: 220, gateRadiusPx: 120 },
      boss: { alpha: 0.7, playerRadiusPx: 125, propRadiusPx: 170, gateRadiusPx: 120 },
    } as Record<LightingPreset, { alpha: number; playerRadiusPx: number; propRadiusPx: number; gateRadiusPx: number }>,
  },
  /** Deepways keyword crawl (#393). Keyword traits (#380): a word's tier is its index in its slot. */
  deepways: {
    /** Level = base + C tier × stepC + (A tier + B tier) × stepAB */
    levelBase: 1,
    levelStepC: 6,
    levelStepAB: 1,
    /** Floors = base + floor(C tier × perTierC) */
    floorsBase: 3,
    floorsPerTierC: 0.5,
    /** Loot tier = 1 + floor((level - levelBase) / lootTierLevels) */
    lootTierLevels: 7,
    /** Floor generator (#381): rooms per floor = base + floor index × perFloor */
    roomsBase: 4,
    roomsPerFloor: 1,
    /** Floor grid side in cells; the start is the centre cell */
    gridSize: 7,
    /** Chance a free neighbour cell joins while the floor grows */
    growChance: 0.5,
    /** The exit is at least this many doors from the start */
    exitMinDoors: 2,
    /** Most fight rooms in a row on the start-to-exit path */
    maxFightStreak: 2,
    ambushChance: 0.2,
    /** Treasure rooms per floor, on off-path dead ends */
    treasurePerFloor: 1,
    /** Chance the next off-path dead end is a rest room */
    restChance: 0.35,
    /** Crawl (#382): the party moves once every living member is this close to the same open door or the stairs */
    doorReachPx: 16,
    /** Scaling (#387): enemy HP and damage x (1 + (level - levelBase) x perStep) */
    levelHpPerStep: 0.06,
    levelDmgPerStep: 0.03,
    /** Affix weight x this for the affixes the run's element favours */
    elementAffixBias: 3,
    /** Wisp Circles (#384): room triggers that release mobs or a chest. Content weight = base + floor index x perFloor */
    /** Circles a combat room uses out of its spots; ambush rooms use every spot */
    circlesPerRoom: 2,
    circleMobsWeight: 70,
    circleMobsPerFloor: 0,
    circleChestWeight: 20,
    circleChestPerFloor: 3,
    circleTrappedWeight: 6,
    circleTrappedPerFloor: 4,
    /** Glow between a player stepping in and the release */
    circleTelegraphMs: 700,
    /** A living player this far past a circle's edge wakes it. Above ~100 some rooms wake circles at the door */
    circleTriggerReachPx: 96,
    /** Circle mobs stand this far around the circle centre */
    circleSpreadPx: 70,
    /** Collision radius used to place circle mobs clear of walls */
    circleSpawnRadiusPx: 16,
    /** The Idol chest stands this far in front of the altar */
    idolChestGapPx: 40,
    /** Chests (#385): a living player this close opens one; a trapped chest pays this long after its burst */
    chestReachPx: 44,
    chestTrapPayDelayMs: 250,
    /** Loot: Sunbeams = (base + loot tier x perTier) x source mult, then the daily cap */
    lootSunbeamsBase: 6,
    lootSunbeamsPerTier: 3,
    lootTrappedMult: 1.5,
    lootIdolMult: 3,
    /** The Idol chest rolls this many loot tiers above the run */
    lootIdolTierBonus: 1,
    /** Chance of the run element's bound keepsake */
    lootItemChance: 0.15,
    lootItemChanceTrapped: 0.3,
    lootItemChanceIdol: 0.6,
    /** Chance of an unowned keyword up to (highest run keyword tier + reach) */
    keywordChance: 0.04,
    keywordChanceTrapped: 0.08,
    keywordChanceIdol: 0.25,
    keywordTierReach: 1,
    /** Lantern Idol (#386): the run-complete beat (ring fades, idol sinks) before VICTORY */
    idolBeatMs: 2400,
  },
};

export type TuningUnit = 'ms' | 'px' | 'hp' | 'x' | '%' | '/s';

export interface TuningKnob {
  path: string;
  label: string;
  group: string;
  min: number;
  max: number;
  step: number;
  unit?: TuningUnit;
}

const ROOTS: Record<string, unknown> = {
  tuning: COMBAT_TUNING,
  config: {
    SWORD_COMBO_STEPS,
    AXE_COMBO_STEPS,
    GLAIVE_COMBO_STEPS,
    HAMMER_COMBO_STEPS,
    BLASTER_CONFIG,
    BOMB_CONFIG,
    STAFF_CONFIG,
    SHIELD_CONFIG,
  },
  enemy: ENEMY_DEFS,
  ability: COMBAT_ABILITIES,
  weaponAbility: WEAPON_ABILITIES,
};

function resolvePath(path: string): { obj: Record<string, number>; key: string } | null {
  const parts = path.split('.');
  let obj: unknown = ROOTS;
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (typeof obj !== 'object' || obj === null) return null;
    obj = (obj as Record<string, unknown>)[parts[i]!];
  }
  const key = parts[parts.length - 1]!;
  if (typeof obj !== 'object' || obj === null) return null;
  const rec = obj as Record<string, number>;
  return typeof rec[key] === 'number' ? { obj: rec, key } : null;
}

function readPath(path: string): number {
  const r = resolvePath(path);
  if (!r) throw new Error(`combat tuning: bad knob path ${path}`);
  return r.obj[r.key]!;
}

const STEP_BY_UNIT: Record<string, number> = { ms: 10, px: 1, hp: 1, '/s': 1, x: 0.01, '%': 0.01 };

// [key, label, unit, max?] — min is 0; max defaults to 3x the default value
type KnobRow = [string, string, TuningUnit | undefined, number?];

function knobs(group: string, prefix: string, rows: KnobRow[]): TuningKnob[] {
  return rows.map(([key, label, unit, max]) => {
    const path = `${prefix}.${key}`;
    const step = unit ? STEP_BY_UNIT[unit]! : 1;
    const def = readPath(path);
    return {
      path,
      label,
      group,
      min: 0,
      max: max ?? Math.max(step * 10, Math.ceil((def * 3) / step) * step),
      step,
      ...(unit ? { unit } : {}),
    };
  });
}

const stepKnobs = (group: string, name: string, steps: readonly { step: number }[]) =>
  steps.flatMap((s, i) =>
    knobs(group, `config.${name}.${i}`, [
      ['damage', `C${s.step} damage`, 'hp'],
      ['radius', `C${s.step} radius`, 'px'],
      ['halfAngleDeg', `C${s.step} arc°`, undefined, 180],
      ['lungeDistance', `C${s.step} lunge`, 'px'],
      ['windupMs', `C${s.step} windup`, 'ms', 600],
      ['recoveryMs', `C${s.step} recovery`, 'ms'],
      ['knockback', `C${s.step} knockback`, 'px'],
      ['stagger', `C${s.step} stagger`, undefined, 200],
    ])
  );

const WEAPON_ABILITY_KNOB_ROWS: [keyof WeaponAbilityDef, string, TuningUnit | undefined, number?][] = [
  ['cooldownMs', 'cd', 'ms'],
  ['lockMs', 'lock', 'ms'],
  ['stagger', 'stagger', undefined, 300],
  ['knockback', 'knockback', 'px', 300],
  ['range', 'range', 'px', 600],
  ['radius', 'radius', 'px'],
  ['width', 'width', undefined, 180],
  ['dashDistance', 'dash', 'px'],
  ['durationMs', 'duration', 'ms'],
  ['tickMs', 'tick', 'ms'],
  ['fuseMs', 'fuse', 'ms'],
  ['blastRadius', 'blast', 'px'],
  ['pullSpeed', 'pull', '/s'],
  ['markBonus', 'bonus', 'x', 2],
  ['riposteWindowMs', 'window', 'ms'],
  ['riposteMult', 'mult', 'x', 5],
  ['chill', 'chill', undefined, 100],
  ['slowAmount', 'slow', 'x', 0.9],
  ['shatterMult', 'mult', 'x', 5],
  ['damageReduction', 'dmg taken -', 'x', 0.9],
  ['charges', 'hits', undefined, 10],
  ['healPct', 'heal %', 'x', 1],
  ['markMs', 'mark', 'ms'],
  ['wallStaggerMult', 'wall stagger', 'x', 6],
  ['burnDamage', 'burn', 'hp'],
];

const enemyAbilityIds = new Set<string>();
for (const def of Object.values(ENEMY_DEFS)) {
  for (const phase of def.phases) for (const id of phase.pattern) enemyAbilityIds.add(id);
}
for (const id of [...SURGE_BEATS, SURGE_EXTRA_BEAT, 'affix-mortar', 'affix-volatile', 'affix-jailer', 'chest-trap']) enemyAbilityIds.add(id);
for (const id of [...enemyAbilityIds]) {
  for (const step of COMBAT_ABILITIES[id]?.sequence ?? []) enemyAbilityIds.add(step.abilityId);
}
for (const mod of Object.values(DIFFICULTY_MODIFIERS)) {
  for (const id of mod.bonusPatterns) enemyAbilityIds.add(id);
}

export const TUNING_KNOBS: readonly TuningKnob[] = [
  ...knobs('global', 'tuning.global', [
    ['playerDamageMult', 'Player dmg', 'x', 5],
    ['playerHealMult', 'Player heal', 'x', 5],
    ['enemyHpMult', 'Enemy HP', 'x', 5],
    ['enemyDamageMult', 'Enemy dmg', 'x', 5],
    ['telegraphTimeMult', 'Telegraph time', 'x', 3],
    ['enemyCooldownMult', 'Enemy cooldown', 'x', 3],
    ['faintRecoverMs', 'Faint recover', 'ms'],
    ['heartHeal', 'Heart heal', 'hp'],
    ['reviveHp', 'Revive HP', 'x', 1],
    ['reviveShield', 'Revive shield', 'x', 1],
    ['reviveInvulnMs', 'Revive immunity', 'ms'],
    ['targetSnapRadius', 'Target snap', 'px', 300],
  ]),
  ...knobs('world', 'tuning.world', [
    ['npcPatrolPauseMs', 'NPC patrol pause', 'ms'],
    ['npcWalkSpeedPx', 'NPC walk speed', '/s', 300],
    ['errandRewardMaxSunbeams', 'Errand reward cap', undefined, 500],
    ['moveRateMult', 'Move refill', 'x', 4],
    ['combatMoveRateMult', 'Combat refill', 'x', 4],
    ['moveBurstPx', 'Move burst', 'px'],
    ['combatMoveBurstPx', 'Combat burst', 'px'],
    ['propReachPx', 'Prop reach', 'px'],
    ['combatCarryMs', 'Combat carry', 'ms'],
  ]),
  ...knobs('economy', 'tuning.economy', [
    ['guestsPerIpPerHour', 'Guests per IP/h', undefined],
    ['dailySoftCap', 'Daily soft cap', undefined],
    ['softCapTaper', 'Soft cap taper', 'x', 1],
    ['dailyHardCap', 'Daily hard cap', undefined],
    ['fishWaitMinMs', 'Fish wait', 'ms'],
    ['fishStartProgress', 'Fish start bar', 'x', 0.95],
    ['fishMinCatchShare', 'Min catch share', 'x', 1],
    ['fishCastCooldownMs', 'Cast cooldown', 'ms'],
    ['botRewardCooldownMs', 'Bot pay cooldown', 'ms'],
    ['brewStartCooldownMs', 'Brew cooldown', 'ms'],
    ['arcadeGraceMs', 'Arcade grace', 'ms'],
    ['arcadeMaxScorePerSec', 'Arcade max rate', '/s'],
    ['arcadeScoreAllowance', 'Arcade allowance', undefined],
  ]),
  ...knobs('limits', 'tuning.limits', [
    ['msgPerSec', 'Msgs per sec', '/s'],
    ['msgBurst', 'Msg burst', undefined],
    ['cooldownBurst', 'Cooldown burst', undefined],
    ['roomSwitchCooldownMs', 'Room switch', 'ms'],
    ['emoteCooldownMs', 'Emote', 'ms'],
    ['jukeboxCooldownMs', 'Jukebox', 'ms'],
    ['profileCooldownMs', 'Profile', 'ms'],
    ['clubDecorCooldownMs', 'Club decor', 'ms'],
    ['tradeRequestCooldownMs', 'Trade request', 'ms'],
    ['clubInviteCooldownMs', 'Club invite rate', 'ms'],
    ['clubInviteMs', 'Club invite TTL', 'ms'],
    ['partyInviteCooldownMs', 'Party invite', 'ms'],
    ['sketchClearCooldownMs', 'Sketch clear', 'ms'],
    ['merchantBuyCooldownMs', 'Merchant buy', 'ms'],
    ['roomsUpdateMs', 'Room list rate', 'ms'],
    ['guestbookCooldownMs', 'Guestbook', 'ms'],
    ['guestbookPerUser', 'Guestbook per user', undefined],
    ['clubDecorVibe', 'Decor vibe', undefined],
  ]),
  ...knobs('party', 'tuning.party', [
    ['maxSize', 'Max size', undefined, 8],
    ['inviteTimeoutMs', 'Invite timeout', 'ms'],
    ['offlineGraceMs', 'Offline grace', 'ms'],
    ['inCombatMs', 'In combat', 'ms'],
    ['hpPerExtra', 'HP / extra', 'x', 2],
    ['dmgPerExtra', 'Dmg / extra', 'x', 2],
  ]),
  ...knobs('dungeon run', 'tuning.dungeonRun', [
    ['emptyInstanceGraceMs', 'Empty grace', 'ms'],
    ['introSplashMs', 'Intro splash', 'ms'],
    ['readyPadHoldMs', 'Door hold', 'ms'],
    ['downedBleedoutMs', 'Bleedout', 'ms'],
    ['reviveChannelMs', 'Revive channel', 'ms'],
    ['reviveRadiusPx', 'Revive radius', 'px'],
    ['reviveHpRatio', 'Revive HP', 'x', 1],
    ['soloSecondWindHpRatio', 'Second wind HP', 'x', 1],
    ['soloSecondWindInvulnMs', 'Second wind invuln', 'ms'],
    ['wipePayoutRatioPerRoom', 'Wipe pay / room', 'x', 1],
    ['merchantOfferCount', 'Merchant offers', undefined, RUN_BUFF_IDS.length],
    ['doorVoteTimeoutMs', 'Door vote timeout', 'ms'],
    ['doorArrivalInsetPx', 'Door arrival inset', 'px'],
    ['waveDelayMs', 'Wave delay', 'ms'],
    ['hastedSpeedMult', 'Hasted speed', 'x', 3],
    ['secondWindPulseRadiusPx', 'Second wind radius', 'px'],
    ['secondWindKnockbackPx', 'Second wind push', 'px'],
  ]),
  ...knobs('route map', 'tuning.dungeonRun.map.weights', [
    ['combat', 'Fight weight', 'x', 20],
    ['twist', 'Twist weight', 'x', 20],
    ['elite', 'Elite weight', 'x', 20],
    ['treasure', 'Chest weight', 'x', 20],
    ['event', 'Shrine weight', 'x', 20],
    ['shop', 'Shop weight', 'x', 20],
  ]),
  ...knobs('route map', 'tuning.dungeonRun.map', [
    ['treasureShards', 'Chest shards', undefined, 200],
    ['treasureHearts', 'Chest hearts', undefined, 6],
    ['shrineHpCostPct', 'Shrine HP cost', '%', 0.9],
    ['shrineOfferCount', 'Shrine offers', undefined, 4],
  ]),
  ...knobs('deepways', 'tuning.deepways', [
    ['levelBase', 'Level base', undefined, 50],
    ['levelStepC', 'Level / C tier', undefined, 20],
    ['levelStepAB', 'Level / A,B tier', undefined, 10],
    ['floorsBase', 'Floors base', undefined, 8],
    ['floorsPerTierC', 'Floors / C tier', 'x', 2],
    ['lootTierLevels', 'Levels / loot tier', undefined, 30],
    ['roomsBase', 'Rooms base', undefined, 12],
    ['roomsPerFloor', 'Rooms / floor', undefined, 4],
    ['gridSize', 'Floor grid', undefined, 15],
    ['growChance', 'Grow chance', '%', 1],
    ['exitMinDoors', 'Exit min doors', undefined, 8],
    ['levelHpPerStep', 'HP / level', 'x', 0.5],
    ['levelDmgPerStep', 'Dmg / level', 'x', 0.5],
    ['elementAffixBias', 'Element affix bias', 'x', 10],
    ['maxFightStreak', 'Fight streak', undefined, 6],
    ['ambushChance', 'Ambush chance', '%', 1],
    ['treasurePerFloor', 'Chests / floor', undefined, 4],
    ['restChance', 'Rest chance', '%', 1],
    ['doorReachPx', 'Door reach', 'px'],
    ['circlesPerRoom', 'Circles / room', undefined, 6],
    ['circleMobsWeight', 'Circle mobs wt', undefined, 200],
    ['circleMobsPerFloor', 'Circle mobs / floor', undefined, 50],
    ['circleChestWeight', 'Circle chest wt', undefined, 200],
    ['circleChestPerFloor', 'Circle chest / floor', undefined, 50],
    ['circleTrappedWeight', 'Circle trap wt', undefined, 200],
    ['circleTrappedPerFloor', 'Circle trap / floor', undefined, 50],
    ['circleTelegraphMs', 'Circle glow', 'ms', 2000],
    ['circleTriggerReachPx', 'Circle reach', 'px', 300],
    ['circleSpreadPx', 'Circle spread', 'px', 300],
    ['circleSpawnRadiusPx', 'Circle mob radius', 'px', 64],
    ['idolChestGapPx', 'Idol chest gap', 'px', 200],
    ['chestReachPx', 'Chest reach', 'px', 200],
    ['chestTrapPayDelayMs', 'Trap pay delay', 'ms', 2000],
    ['lootSunbeamsBase', 'Loot ☀ base', undefined, 100],
    ['lootSunbeamsPerTier', 'Loot ☀ / tier', undefined, 50],
    ['lootTrappedMult', 'Loot trap mult', 'x', 5],
    ['lootIdolMult', 'Loot idol mult', 'x', 10],
    ['lootIdolTierBonus', 'Idol tier bonus', undefined, 5],
    ['lootItemChance', 'Item chance', '%', 1],
    ['lootItemChanceTrapped', 'Item chance trap', '%', 1],
    ['lootItemChanceIdol', 'Item chance idol', '%', 1],
    ['keywordChance', 'Keyword chance', '%', 1],
    ['keywordChanceTrapped', 'Keyword chance trap', '%', 1],
    ['keywordChanceIdol', 'Keyword chance idol', '%', 1],
    ['keywordTierReach', 'Keyword tier reach', undefined, 4],
    ['idolBeatMs', 'Idol beat', 'ms', 8000],
  ]),
  ...DIFFICULTY_IDS.flatMap((d) =>
    knobs('dungeon run', `tuning.dungeonRun.sharedLives.${d}`, [
      ['base', `Lives ${d}`, undefined, 10],
      ['perExtraPlayer', `Lives / extra ${d}`, undefined, 5],
    ])
  ),
  ...knobs(
    'dungeon run',
    'tuning.dungeonRun.nodeParMs',
    ROOM_KINDS.map((k): KnobRow => [k, `Par ${k}`, 'ms'])
  ),
  ...knobs(
    'dungeon run',
    'tuning.dungeonRun.scoring.bonusObjectivePoints',
    ROOM_KINDS.map((k): KnobRow => [k, `Objective pts ${k}`, undefined, 500])
  ),
  ...knobs(
    'dungeon run',
    'tuning.dungeonRun.anomaly.minPlausibleRoomMs',
    ROOM_KINDS.map((k): KnobRow => [k, `Min room time ${k}`, 'ms'])
  ),
  ...knobs('dungeon run', 'tuning.dungeonRun.crackedWall', [
    ['hits', 'Wall hits', undefined, 20],
    ['reachPx', 'Wall reach', 'px'],
    ['lootShards', 'Wall shards', undefined, 60],
    ['lootHearts', 'Wall hearts', undefined, 6],
  ]),
  ...knobs('dungeon run', 'tuning.dungeonRun.mutators', [
    ['blackoutAlpha', 'Blackout alpha', 'x', 0.95],
    ['blackoutLightMult', 'Blackout light', 'x', 1],
    ['blackoutVisionMult', 'Blackout vision', 'x', 1],
    ['volatilePoolRadiusPx', 'Volatile pool radius', 'px'],
    ['volatilePoolMs', 'Volatile pool time', 'ms'],
    ['frenzyWaveDelayMult', 'Frenzy wave delay', 'x', 1],
  ]),
  ...knobs('visibility', 'tuning.dungeonRun.visibility', [
    ['enabledInDungeons', 'Fog in dungeons', undefined, 1],
    ['playerVisionRadiusPx', 'Vision radius', 'px', 1200],
    ['downedRevealRadiusPx', 'Downed glow', 'px', 400],
    ['fogAlpha', 'Fog alpha', 'x', 0.95],
    ['fogSettingFloor', 'Fog setting floor', 'x', 1],
    ['attackRevealMs', 'Attack reveal', 'ms', 3000],
    ['ghostMs', 'Ghost time', 'ms', 10000],
    ['pickupsVisible', 'Pickups in fog', undefined, 1],
  ]),
  ...knobs('dungeon run', 'tuning.dungeonRun.roomEvents', [
    ['pulseIntervalMs', 'Rune pulse every', 'ms'],
    ['pulsesPerVolley', 'Rune pulses / volley', undefined, 8],
    ['surviveMs', 'Survive time', 'ms'],
    ['surviveWaveIntervalMs', 'Survive wave every', 'ms'],
    ['maxAlive', 'Max alive (events)', undefined, 30],
    ['thiefSummonIntervalMs', 'Thief summon every', 'ms'],
    ['plateCount', 'Plates', undefined, 6],
    ['plateRadiusPx', 'Plate radius', 'px'],
    ['plateHoldMs', 'Plate hold', 'ms'],
    ['plateMaxAlive', 'Max alive (plates)', undefined, 30],
    ['plateKillCutMs', 'Plate time per kill', 'ms'],
    ['brazierCount', 'Braziers', undefined, 6],
    ['brazierRadiusPx', 'Brazier radius', 'px'],
    ['brazierFlashStepMs', 'Brazier flash step', 'ms'],
    ['bossHazardIntervalMs', 'Boss hazard every', 'ms'],
    ['bossAddTimerMs', 'Boss add timer', 'ms'],
  ]),
  ...knobs('dungeon run', 'tuning.dungeonRun.affixes', [
    ['countNormal', 'Affixes normal', undefined, 2],
    ['countHard', 'Affixes hard', undefined, 2],
    ['scorePoints', 'Affix score', undefined, 500],
    ['parMs', 'Affix par', 'ms'],
    ['hastedTellMult', 'Hasted tell', 'x', 1],
    ['hastedCooldownMult', 'Hasted cd', 'x', 1],
    ['hastedMoveMult', 'Hasted move', 'x', 2],
    ['berserkHpPct', 'Berserk at HP', 'x', 1],
    ['berserkTellMult', 'Berserk tell', 'x', 1],
    ['moltenEveryMs', 'Molten every', 'ms'],
    ['moltenPoolRadiusPx', 'Molten radius', 'px'],
    ['moltenPoolMs', 'Molten pool', 'ms'],
    ['mortarEveryMs', 'Mortar every', 'ms'],
    ['mortarShells', 'Mortar shells', undefined, 6],
    ['mortarSpreadPx', 'Mortar spread', 'px'],
    ['partyCadence.0', 'Cadence 1p', 'x', 1],
    ['partyCadence.1', 'Cadence 2p', 'x', 1],
    ['partyCadence.2', 'Cadence 3p', 'x', 1],
    ['partyCadence.3', 'Cadence 4p', 'x', 1],
    ['splitCount', 'Split count', undefined, 4],
    ['jailerEveryMs', 'Jailer every', 'ms'],
    ['overchargeHpPct', 'Overcharge HP', 'x', 1],
    ['overchargeRegenMs', 'Overcharge regen', 'ms'],
    ['partyRegenDelay.0', 'Regen delay 1p', 'x', 3],
    ['partyRegenDelay.1', 'Regen delay 2p', 'x', 3],
    ['partyRegenDelay.2', 'Regen delay 3p', 'x', 3],
    ['partyRegenDelay.3', 'Regen delay 4p', 'x', 3],
    ['weights.hasted', 'Weight hasted', undefined, 10],
    ['weights.berserk', 'Weight berserk', undefined, 10],
    ['weights.molten', 'Weight molten', undefined, 10],
    ['weights.mortar', 'Weight mortar', undefined, 10],
    ['weights.volatile', 'Weight volatile', undefined, 10],
    ['weights.splitter', 'Weight splitter', undefined, 10],
    ['weights.jailer', 'Weight jailer', undefined, 10],
    ['weights.overcharged', 'Weight overcharged', undefined, 10],
  ]),
  ...knobs('dungeon run', 'tuning.dungeonRun.castCheck', [
    ['poiseBase', 'Check poise', undefined, 2000],
    ['poisePerExtra', 'Check poise / extra', 'x', 2],
    ['stunMs', 'Check stun', 'ms'],
  ]),
  ...knobs('dungeon run', 'tuning.dungeonRun.surge', [
    ['leadInMs', 'Surge lead-in', 'ms'],
    ['beatMs', 'Surge beat', 'ms'],
    ['extraBeatAtPlayers', 'Surge +beat at', undefined, 4],
    ['beatRotateDeg', 'Surge turn', undefined, 180],
    ['hitMaxHpPct', 'Surge hit', 'x', 1],
    ['rewardMs', 'Surge reward', 'ms'],
  ]),
  ...knobs('dungeon run', 'tuning.dungeonRun.hazards', [
    ['poolDamagePerTick', 'Hazard pool dmg', 'hp'],
    ['poolTickMs', 'Hazard pool tick', 'ms'],
    ['poolSnareMs', 'Hazard pool snare', 'ms'],
  ]),
  ...knobs('dungeon run', 'tuning.dungeonRun.scoring', [
    ['baseClearPoints', 'Clear points', undefined],
    ['deathPenalty', 'Death penalty', undefined],
    ['timeBonusMaxPoints', 'Time bonus max', undefined, 3000],
    ['rankS', 'Rank S', undefined],
    ['rankA', 'Rank A', undefined],
    ['rankB', 'Rank B', undefined],
    ['rankBonusS', 'S bonus', 'x', 1],
    ['rankBonusA', 'A bonus', 'x', 1],
    ['clearMasteryXp', 'Clear mastery XP', undefined],
    ['secretPoints', 'Secret pts', undefined, 500],
  ]),
  ...knobs('dungeon run', 'tuning.dungeonRun.anomaly', [
    ['maxPlausibleDps', 'Max DPS', undefined],
  ]),
  ...knobs('dungeon run', 'tuning.dungeonRun.emberShards', [
    ['critter', 'Shards / critter', undefined],
    ['miniboss', 'Shards / miniboss', undefined],
    ['boss', 'Shards / boss', undefined],
    ['perExtraPlayer', 'Shards / extra player', 'x', 2],
  ]),
  ...Object.values(RUN_BUFFS).flatMap((b) =>
    knobs('dungeon run', `tuning.dungeonRun.runBuffs.${b.id}`, [
      ['delta', `${b.label}`, 'x', 1],
      ['maxStacks', `${b.label} stacks`, undefined, 5],
      ['costShards', `${b.label} cost`, undefined],
    ])
  ),
  ...LIGHTING_PRESETS.flatMap((l) =>
    knobs('dungeon run', `tuning.dungeonRun.lighting.${l}`, [
      ['alpha', `Dark ${l}`, 'x', 1],
      ['playerRadiusPx', `Player light ${l}`, 'px'],
      ['propRadiusPx', `Prop light ${l}`, 'px'],
      ['gateRadiusPx', `Gate light ${l}`, 'px'],
    ])
  ),
  ...stepKnobs('sword', 'SWORD_COMBO_STEPS', SWORD_COMBO_STEPS),
  ...knobs('sword', 'tuning.sword', [
    ['comboWindowMs', 'Combo window', 'ms'],
    ['recoveryFloorMs', 'Recovery floor', 'ms'],
    ['chargeTimeMs', 'Charge time', 'ms'],
    ['chargeDamage', 'Charge damage', 'hp'],
    ['chargeRadius', 'Charge radius', 'px'],
    ['chargeKnockback', 'Charge knockback', 'px'],
    ['chargeLunge', 'Charge lunge', 'px'],
    ['chargeWaveOffset', 'Wave offset', 'px'],
    ['chargeWaveRadius', 'Wave radius', 'px'],
    ['chargeRecoveryMs', 'Charge recovery', 'ms'],
    ['chargeRecoveryFloorMs', 'Charge rec. floor', 'ms'],
    ['chargeStagger', 'Charge stagger', undefined, 300],
    ['swingMoveMult', 'Swing move', 'x', 1],
  ]),
  ...knobs('blaster', 'config.BLASTER_CONFIG', [
    ['clipSize', 'Clip size', undefined, 12],
    ['shotCooldownMs', 'Shot cooldown', 'ms'],
    ['reloadMs', 'Reload', 'ms'],
    ['boltSpeed', 'Bolt speed', '/s'],
    ['boltRadius', 'Bolt radius', 'px'],
    ['boltDamage', 'Bolt damage', 'hp'],
    ['boltKnockback', 'Bolt knockback', 'px'],
    ['boltLifetimeMs', 'Bolt lifetime', 'ms'],
    ['chargeTimeMs', 'Charge time', 'ms'],
    ['chargeSpeed', 'Orb speed', '/s'],
    ['chargeRadius', 'Orb radius', 'px'],
    ['chargeDamage', 'Orb damage', 'hp'],
    ['chargeBlastRadius', 'Orb blast', 'px'],
    ['chargeKnockback', 'Orb knockback', 'px'],
    ['chargeLifetimeMs', 'Orb lifetime', 'ms'],
  ]),
  ...knobs('blaster', 'tuning.blaster', [
    ['shotFloorMs', 'Shot floor', 'ms'],
    ['reloadFloorMs', 'Reload floor', 'ms'],
    ['chargeRecoveryMs', 'Charge recovery', 'ms'],
    ['chargeRecoveryFloorMs', 'Charge rec. floor', 'ms'],
    ['orbSnare', 'Orb snare', 'x', 0.85],
    ['orbSnareMs', 'Orb snare time', 'ms'],
    ['boltStagger', 'Bolt stagger', undefined, 100],
    ['orbStagger', 'Orb stagger', undefined, 300],
  ]),
  ...knobs('bomb', 'config.BOMB_CONFIG', [
    ['maxActive', 'Max active', undefined, 6],
    ['placeCooldownMs', 'Place cooldown', 'ms'],
    ['placeOffset', 'Place offset', 'px'],
    ['fuseMs', 'Fuse', 'ms'],
    ['radius', 'Radius', 'px'],
    ['damage', 'Damage', 'hp'],
    ['allyHeal', 'Ally heal', 'hp'],
    ['knockback', 'Knockback', 'px'],
    ['chargeTimeMs', 'Charge time', 'ms'],
    ['chargeFuseMs', 'Charge fuse', 'ms'],
    ['chargeRadius', 'Charge radius', 'px'],
    ['chargeDamage', 'Charge damage', 'hp'],
    ['chargeAllyHeal', 'Charge heal', 'hp'],
    ['chargeKnockback', 'Charge knockback', 'px'],
    ['chargePullRadius', 'Pull radius', 'px'],
  ]),
  ...knobs('bomb', 'tuning.bomb', [
    ['placeFloorMs', 'Place floor', 'ms'],
    ['chargeRecoveryFloorMs', 'Charge rec. floor', 'ms'],
    ['stagger', 'Bomb stagger', undefined, 100],
    ['chargeStagger', 'Charge stagger', undefined, 300],
    ['placeRootMs', 'Place root', 'ms'],
  ]),
  ...knobs('staff', 'config.STAFF_CONFIG', [
    ['shotCooldownMs', 'Shot cooldown', 'ms'],
    ['boltSpeed', 'Bolt speed', '/s'],
    ['boltRadius', 'Bolt radius', 'px'],
    ['boltDamage', 'Bolt damage', 'hp'],
    ['boltKnockback', 'Bolt knockback', 'px'],
    ['boltLifetimeMs', 'Bolt lifetime', 'ms'],
    ['chargeTimeMs', 'Charge time', 'ms'],
    ['orbSpeed', 'Orb speed', '/s'],
    ['orbRadius', 'Orb radius', 'px'],
    ['orbDamage', 'Orb damage', 'hp'],
    ['orbBlastRadius', 'Orb blast', 'px'],
    ['orbKnockback', 'Orb knockback', 'px'],
    ['orbLifetimeMs', 'Orb lifetime', 'ms'],
  ]),
  ...knobs('staff', 'tuning.staff', [
    ['shotFloorMs', 'Shot floor', 'ms'],
    ['chargeRecoveryMs', 'Charge recovery', 'ms'],
    ['chargeRecoveryFloorMs', 'Charge rec. floor', 'ms'],
    ['boltChill', 'Bolt chill', undefined, 100],
    ['boltStagger', 'Bolt stagger', undefined, 100],
    ['orbChill', 'Orb chill', undefined, 100],
    ['orbStagger', 'Orb stagger', undefined, 300],
  ]),
  ...stepKnobs('axe', 'AXE_COMBO_STEPS', AXE_COMBO_STEPS),
  ...knobs('axe', 'tuning.axe', [
    ['comboWindowMs', 'Combo window', 'ms'],
    ['recoveryFloorMs', 'Recovery floor', 'ms'],
    ['chargeTimeMs', 'Charge time', 'ms'],
    ['chargeDamage', 'Charge damage', 'hp'],
    ['chargeRange', 'Charge range', 'px'],
    ['chargeWidth', 'Charge width', 'px'],
    ['chargeKnockback', 'Charge knockback', 'px'],
    ['chargeStagger', 'Charge stagger', undefined, 300],
    ['chargeRecoveryMs', 'Charge recovery', 'ms'],
    ['chargeRecoveryFloorMs', 'Charge rec. floor', 'ms'],
    ['steadfastReduction', 'Steadfast dmg -', 'x', 0.9],
  ]),
  ...stepKnobs('glaive', 'GLAIVE_COMBO_STEPS', GLAIVE_COMBO_STEPS),
  ...knobs('glaive', 'tuning.glaive', [
    ['comboWindowMs', 'Combo window', 'ms'],
    ['recoveryFloorMs', 'Recovery floor', 'ms'],
    ['bladeFrac', 'Blade band', 'x', 1],
    ['bladeKnockbackMult', 'Blade knockback', 'x', 4],
    ['haftDamageMult', 'Haft dmg', 'x', 2],
    ['haftKnockbackMult', 'Haft knockback', 'x', 6],
    ['haftStaggerMult', 'Haft stagger', 'x', 4],
    ['dashAttackWindowMs', 'Dash atk window', 'ms'],
    ['dashLungeDistance', 'Dash lunge', 'px'],
    ['dashDamage', 'Dash damage', 'hp'],
    ['dashRadius', 'Dash reach', 'px'],
    ['dashHalfAngleDeg', 'Dash arc°', undefined, 180],
    ['dashKnockback', 'Dash knockback', 'px'],
    ['dashStagger', 'Dash stagger', undefined, 200],
    ['dashRecoveryMs', 'Dash recovery', 'ms'],
    ['dashRecoveryFloorMs', 'Dash rec. floor', 'ms'],
    ['chargeTimeMs', 'Charge time', 'ms'],
    ['chargeTimeFloorMs', 'Charge time floor', 'ms'],
    ['chargeDamage', 'Charge damage', 'hp'],
    ['chargeRadius', 'Charge radius', 'px'],
    ['chargeHalfAngleDeg', 'Charge arc°', undefined, 180],
    ['chargeKnockback', 'Charge knockback', 'px'],
    ['chargeStagger', 'Charge stagger', undefined, 300],
    ['shoveStunMult', 'Shove stun', 'x', 2],
    ['chargeRecoveryMs', 'Charge recovery', 'ms'],
    ['chargeRecoveryFloorMs', 'Charge rec. floor', 'ms'],
  ]),
  ...knobs(
    'glaive',
    'tuning.glaive.fortuneMults',
    [1, 2, 3, 4, 5, 6].map((face): KnobRow => [String(face - 1), `Fortune ${face}`, 'x', 5])
  ),
  ...stepKnobs('hammer', 'HAMMER_COMBO_STEPS', HAMMER_COMBO_STEPS),
  ...knobs('hammer', 'tuning.hammer', [
    ['comboWindowMs', 'Combo window', 'ms'],
    ['recoveryFloorMs', 'Recovery floor', 'ms'],
    ['slamCoreRadius', 'Slam core', 'px'],
    ['slamRingRadius', 'Slam ring', 'px'],
    ['ringDamage', 'Ring damage', 'hp'],
    ['ringKnockback', 'Ring knockback', 'px'],
    ['ringStagger', 'Ring stagger', undefined, 200],
    ['heatMax', 'Heat max', undefined, 6],
    ['heatDecayMs', 'Heat decay', 'ms'],
    ['breathRange', 'Breath range', 'px'],
    ['breathHalfAngleDeg', 'Breath arc°', undefined, 180],
    ['breathDamage', 'Breath damage', 'hp'],
    ['breathKnockback', 'Breath knockback', 'px'],
    ['breathStagger', 'Breath stagger', undefined, 200],
    ['dashAttackWindowMs', 'Ram window', 'ms'],
    ['ramDistance', 'Ram distance', 'px'],
    ['ramHalfWidth', 'Ram width', 'px'],
    ['ramDamage', 'Ram damage', 'hp'],
    ['ramKnockback', 'Ram knockback', 'px'],
    ['ramStagger', 'Ram stagger', undefined, 200],
    ['ramRecoveryMs', 'Ram recovery', 'ms'],
    ['ramRecoveryFloorMs', 'Ram rec. floor', 'ms'],
    ['chargeTimeMs', 'Charge time', 'ms'],
    ['chargeTimeFloorMs', 'Charge time floor', 'ms'],
    ['chargeDamage', 'Fissure damage', 'hp'],
    ['chargeRange', 'Fissure length', 'px'],
    ['chargeWidth', 'Fissure width', 'px'],
    ['chargeKnockback', 'Fissure knockback', 'px'],
    ['chargeStagger', 'Fissure stagger', undefined, 300],
    ['chargeRecoveryMs', 'Charge recovery', 'ms'],
    ['chargeRecoveryFloorMs', 'Charge rec. floor', 'ms'],
    ['fissureSnare', 'Fissure slow', 'x', 0.9],
    ['fissureSnareMs', 'Fissure slow time', 'ms'],
    ['heatedWidthMult', 'Heated width', 'x', 3],
    ['burnPitRadius', 'Burn pit radius', 'px'],
    ['burnPitMs', 'Burn pit time', 'ms'],
    ['braceReduction', 'Brace dmg -', 'x', 0.9],
  ]),
  ...knobs('shield', 'config.SHIELD_CONFIG', [
    ['baseMaxHp', 'Base HP', 'hp'],
    ['spiritScale', 'HP / spirit', 'hp'],
    ['regenPerSec', 'Regen', '/s'],
    ['regenDelayMs', 'Regen delay', 'ms'],
    ['brokenDurationMs', 'Broken time', 'ms'],
    ['perfectGuardWindowMs', 'Perfect guard', 'ms'],
    ['bumpRadius', 'Bump radius', 'px'],
    ['bumpKnockback', 'Bump knockback', 'px'],
    ['bumpCooldownMs', 'Bump cooldown', 'ms'],
    ['moveSpeedMult', 'Move speed', 'x', 1],
  ]),
  ...knobs('shield', 'tuning.shield', [
    ['bumpDamage', 'Bump damage', 'hp'],
    ['bumpStagger', 'Bump stagger', undefined, 100],
    ['bumpShieldCostPct', 'Bump cost', 'x', 1],
    ['breakRefill', 'Break refill', 'x', 1],
    ['perfectGuardRearmMs', 'Guard rearm', 'ms'],
    ['lowerLagMs', 'Lower lag', 'ms'],
  ]),
  ...knobs('push', 'tuning.push', [
    ['durMs', 'Push slide', 'ms'],
    ['immuneMs', 'Push immunity', 'ms'],
    ['shieldMult', 'Push thru shield', 'x', 1],
  ]),
  ...knobs('dodge', 'tuning.dodge', [
    ['cooldownMs', 'Cooldown', 'ms'],
    ['iframeMs', 'I-frames', 'ms'],
    ['distance', 'Distance', 'px'],
  ]),
  ...knobs('cancel', 'tuning.cancel', [
    ['lockFloorMs', 'Cancel floor', 'ms'],
    ['swapCooldownMs', 'Swap cooldown', 'ms'],
    ['chargeHoldMs', 'Hold to charge', 'ms'],
    ['chargeMoveMult', 'Charge move', 'x', 1],
  ]),
  ...knobs('scaling', 'tuning.scaling', [
    ['powerDamage', 'Dmg / power', 'x', 0.2],
    ['powerHeal', 'Heal / power', 'x', 0.2],
    ['hastePerPoint', 'Speed / haste', 'x', 0.1],
    ['hasteBuff', 'Haste buff', 'x', 1],
    ['chargeHastePerPoint', 'Charge / haste', 'x', 0.1],
    ['partyHpOverworld', 'Party HP boss', 'x', 2],
    ['knockbackMiniboss', 'KB miniboss', 'x', 1],
    ['knockbackBoss', 'KB boss', 'x', 1],
  ]),
  ...knobs('enemy', 'tuning.enemy', [
    ['parryStunCritterMs', 'Parry stun critter', 'ms'],
    ['parryStunMinibossMs', 'Parry stun miniboss', 'ms'],
    ['parryStunBossMs', 'Parry stun boss', 'ms'],
    ['poiseCritter', 'Poise critter', undefined, 300],
    ['poiseMiniboss', 'Poise miniboss', undefined, 600],
    ['poiseBoss', 'Poise boss', undefined, 1000],
    ['poiseRegenPerSec', 'Poise regen', '/s'],
    ['poiseRegenDelayMs', 'Poise regen delay', 'ms'],
    ['staggerMsCritter', 'Stagger critter', 'ms'],
    ['staggerMsMiniboss', 'Stagger miniboss', 'ms'],
    ['staggerMsBoss', 'Stagger boss', 'ms'],
    ['staggerImmuneMs', 'Stagger immune', 'ms'],
    ['exposedBonus', 'Exposed bonus', 'x', 3],
    ['exposedOnBreakMs', 'Exposed on break', 'ms'],
    ['bossInterruptDelayMs', 'Boss recast', 'ms'],
    ['minTelegraphMs', 'Wind-up base', 'ms'],
    ['chillDecayPerSec', 'Chill decay', '/s'],
    ['chillDecayDelayMs', 'Chill decay delay', 'ms'],
    ['chillMaxSlow', 'Chill max slow', 'x', 0.9],
    ['freezeMs', 'Freeze time', 'ms'],
    ['freezeImmuneMs', 'Freeze immune', 'ms'],
    ['bossChillSlow', 'Boss chill slow', 'x', 0.9],
    ['repathMs', 'Repath every', 'ms'],
    ['repathsPerTick', 'Repaths per tick', undefined, 20],
    ['stuckPx', 'Stuck distance', 'px'],
    ['stuckMs', 'Stuck side step', 'ms'],
    ['stuckSnapMs', 'Stuck snap', 'ms'],
    ['packAlertRadiusPx', 'Pack alert radius', 'px'],
    ['packAlertDelayMs', 'Pack alert delay', 'ms'],
    ['packAlertStaggerMs', 'Pack alert stagger', 'ms'],
    ['realertCooldownMs', 'Re-alert cooldown', 'ms'],
    ['alertCueMs', 'Alert cue', 'ms'],
    ['loseSightMul', 'Lose sight range', 'x'],
    ['chaseLostGraceMs', 'Lost sight grace', 'ms'],
    ['searchMs', 'Search time', 'ms'],
    ['searchPoints', 'Search points', undefined, 8],
    ['searchSpreadPx', 'Search spread', 'px'],
    ['reaggroHomeRadiusPx', 'Re-aggro near home', 'px'],
    ['rangedMinPx', 'Ranged min range', 'px'],
    ['rangedMaxPx', 'Ranged max range', 'px'],
    ['repositionSamples', 'Reposition samples', undefined, 24],
    ['repositionMs', 'Reposition every', 'ms'],
  ]),
  ...knobs('enemy', 'tuning.enemy.alertMs', [
    ['swarmer', 'Alert swarmer', 'ms'],
    ['bruiser', 'Alert bruiser', 'ms'],
    ['ranged', 'Alert ranged', 'ms'],
    ['disruptor', 'Alert disruptor', 'ms'],
    ['elite', 'Alert elite', 'ms'],
  ]),
  ...Object.values(ENEMY_DEFS).flatMap((def) =>
    knobs('enemy', `enemy.${def.id}`, [
      ['maxHp', `${def.name} HP`, 'hp'],
      ['moveSpeed', `${def.name} speed`, '/s'],
    ])
  ),
  ...[...enemyAbilityIds].flatMap((id) => {
    const ability = COMBAT_ABILITIES[id];
    if (!ability) return [];
    const rows: KnobRow[] = ability.sequence
      ? [['cooldownMs', `${ability.name} cd`, 'ms']]
      : [
        ['telegraphMs', `${ability.name} tell`, 'ms'],
        ['cooldownMs', `${ability.name} cd`, 'ms'],
      ];
    ability.sequence?.forEach((_, i) => {
      if (i > 0) rows.push([`sequence.${i}.delayMs`, `${ability.name} step ${i + 1} delay`, 'ms']);
    });
    ability.effects.forEach((e, i) => {
      if (e.kind === 'damage') rows.push([`effects.${i}.amount`, `${ability.name} dmg`, 'hp']);
    });
    if (ability.knockback) rows.push(['knockback', `${ability.name} push`, 'px', 400]);
    return knobs('abilities', `ability.${id}`, rows);
  }),
  ...knobs('weapon abilities', 'tuning.abilities', [['lockFloorMs', 'Lock floor', 'ms']]),
  ...Object.values(WEAPON_ABILITIES).flatMap((a) => {
    const rows: KnobRow[] = [];
    for (const [key, label, unit, max] of WEAPON_ABILITY_KNOB_ROWS) {
      if (typeof a[key] === 'number') rows.push([key, `${a.name} ${label}`, unit, max]);
    }
    a.effects.forEach((e, i) => {
      if (e.kind === 'damage' || e.kind === 'heal') {
        rows.push([`effects.${i}.amount`, `${a.name} ${e.kind === 'heal' ? 'heal' : 'dmg'}`, 'hp']);
      }
    });
    return knobs('weapon abilities', `weaponAbility.${a.id}`, rows);
  }),
];

const KNOB_BY_PATH = new Map(TUNING_KNOBS.map((k) => [k.path, k]));
const DEFAULTS = new Map(TUNING_KNOBS.map((k) => [k.path, readPath(k.path)]));

export function getTuningKnob(path: string): TuningKnob | undefined {
  return KNOB_BY_PATH.get(path);
}

export function getTuningDefault(path: string): number | undefined {
  return DEFAULTS.get(path);
}

export function getTuningValue(path: string): number | undefined {
  return KNOB_BY_PATH.has(path) ? readPath(path) : undefined;
}

/** Merges overrides into live values. Unknown paths and non-finite values are ignored; values clamp to knob range. */
export function applyTuningOverrides(overrides: Record<string, unknown>): void {
  for (const [path, value] of Object.entries(overrides)) {
    const knob = KNOB_BY_PATH.get(path);
    if (!knob || typeof value !== 'number' || !Number.isFinite(value)) continue;
    const r = resolvePath(path)!;
    r.obj[r.key] = Math.round(Math.min(knob.max, Math.max(knob.min, value)) * 1e4) / 1e4;
  }
}

export function getTuningOverrides(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [path, def] of DEFAULTS) {
    const cur = readPath(path);
    if (cur !== def) out[path] = cur;
  }
  return out;
}

export function resetTuning(): void {
  for (const [path, def] of DEFAULTS) {
    const r = resolvePath(path)!;
    r.obj[r.key] = def;
  }
}

/** Shared server/client formulas so client prediction matches server recovery. */
export function getHasteFactor(haste: number, hasteBuffActive: boolean): number {
  const s = COMBAT_TUNING.scaling;
  return 1 + haste * s.hastePerPoint + (hasteBuffActive ? s.hasteBuff : 0);
}

function scaleMs(baseMs: number, floorMs: number, hasteFactor: number): number {
  return Math.max(floorMs, Math.round(baseMs / hasteFactor));
}

/** Haste-scaled Q/E action lock and cooldown */
export function getWeaponAbilityTimings(
  ability: Pick<WeaponAbilityDef, 'lockMs' | 'cooldownMs'>,
  hasteFactor: number
): { lockMs: number; cooldownMs: number } {
  const floor = COMBAT_TUNING.abilities.lockFloorMs;
  return {
    lockMs: scaleMs(ability.lockMs, floor, hasteFactor),
    cooldownMs: scaleMs(ability.cooldownMs, floor, hasteFactor),
  };
}

/** Haste-scaled windup of a melee combo step; no floor, so 0 stays 0 */
export function getStepWindupMs(step: Pick<SwordComboStepDef, 'windupMs'>, hasteFactor: number): number {
  return Math.round(step.windupMs / hasteFactor);
}

export function getSwordStepRecoveryMs(step: 1 | 2 | 3, hasteFactor: number): number {
  return scaleMs(
    SWORD_COMBO_STEPS[step - 1]!.recoveryMs,
    COMBAT_TUNING.sword.recoveryFloorMs,
    hasteFactor
  );
}

export function getAxeStepRecoveryMs(step: 1 | 2, hasteFactor: number): number {
  return scaleMs(AXE_COMBO_STEPS[step - 1]!.recoveryMs, COMBAT_TUNING.axe.recoveryFloorMs, hasteFactor);
}

export function getGlaiveStepRecoveryMs(step: 1 | 2 | 3, hasteFactor: number): number {
  return scaleMs(GLAIVE_COMBO_STEPS[step - 1]!.recoveryMs, COMBAT_TUNING.glaive.recoveryFloorMs, hasteFactor);
}

export function getGlaiveDashRecoveryMs(hasteFactor: number): number {
  const g = COMBAT_TUNING.glaive;
  return scaleMs(g.dashRecoveryMs, g.dashRecoveryFloorMs, hasteFactor);
}

/** A glaive primary attack within this many ms of the dodge start is a Sliding-Grip Lunge */
export function getGlaiveDashAttackWindowMs(): number {
  return COMBAT_TUNING.dodge.iframeMs + COMBAT_TUNING.glaive.dashAttackWindowMs;
}

export function getHammerStepRecoveryMs(step: 1 | 2, hasteFactor: number): number {
  return scaleMs(HAMMER_COMBO_STEPS[step - 1]!.recoveryMs, COMBAT_TUNING.hammer.recoveryFloorMs, hasteFactor);
}

export function getHammerRamRecoveryMs(hasteFactor: number): number {
  const h = COMBAT_TUNING.hammer;
  return scaleMs(h.ramRecoveryMs, h.ramRecoveryFloorMs, hasteFactor);
}

/** A hammer primary attack within this many ms of the dodge start is a Siege Ram */
export function getHammerDashAttackWindowMs(): number {
  return COMBAT_TUNING.dodge.iframeMs + COMBAT_TUNING.hammer.dashAttackWindowMs;
}

/** Frost Bolt lock (no clip, no reload) */
export function getStaffShotCooldownMs(hasteFactor: number): number {
  return scaleMs(STAFF_CONFIG.shotCooldownMs, COMBAT_TUNING.staff.shotFloorMs, hasteFactor);
}

export function getShotCooldownMs(hasteFactor: number): number {
  return scaleMs(BLASTER_CONFIG.shotCooldownMs, COMBAT_TUNING.blaster.shotFloorMs, hasteFactor);
}

export function getReloadMs(hasteFactor: number): number {
  return scaleMs(BLASTER_CONFIG.reloadMs, COMBAT_TUNING.blaster.reloadFloorMs, hasteFactor);
}

export function getBombPlaceCooldownMs(hasteFactor: number): number {
  return scaleMs(BOMB_CONFIG.placeCooldownMs, COMBAT_TUNING.bomb.placeFloorMs, hasteFactor);
}

export function getChargeRecoveryMs(archetype: WeaponArchetype, hasteFactor: number): number {
  const t = COMBAT_TUNING;
  if (archetype === 'blaster') {
    return scaleMs(t.blaster.chargeRecoveryMs, t.blaster.chargeRecoveryFloorMs, hasteFactor);
  }
  if (archetype === 'bomb') {
    return scaleMs(BOMB_CONFIG.placeCooldownMs, t.bomb.chargeRecoveryFloorMs, hasteFactor);
  }
  if (archetype === 'staff') {
    return scaleMs(t.staff.chargeRecoveryMs, t.staff.chargeRecoveryFloorMs, hasteFactor);
  }
  if (archetype === 'axe') {
    return scaleMs(t.axe.chargeRecoveryMs, t.axe.chargeRecoveryFloorMs, hasteFactor);
  }
  if (archetype === 'glaive') {
    return scaleMs(t.glaive.chargeRecoveryMs, t.glaive.chargeRecoveryFloorMs, hasteFactor);
  }
  if (archetype === 'hammer') {
    return scaleMs(t.hammer.chargeRecoveryMs, t.hammer.chargeRecoveryFloorMs, hasteFactor);
  }
  return scaleMs(t.sword.chargeRecoveryMs, t.sword.chargeRecoveryFloorMs, hasteFactor);
}

const CHARGE_TIME_MS: Record<WeaponArchetype, () => number> = {
  sword: () => COMBAT_TUNING.sword.chargeTimeMs,
  blaster: () => BLASTER_CONFIG.chargeTimeMs,
  bomb: () => BOMB_CONFIG.chargeTimeMs,
  staff: () => STAFF_CONFIG.chargeTimeMs,
  axe: () => COMBAT_TUNING.axe.chargeTimeMs,
  glaive: () => COMBAT_TUNING.glaive.chargeTimeMs,
  hammer: () => COMBAT_TUNING.hammer.chargeTimeMs,
};

export function getWeaponChargeTimeMs(stance: StanceId, haste: number, hasteMult = 1): number {
  const archetype = getWeaponArchetype(stance);
  const base = CHARGE_TIME_MS[archetype]();
  return Math.max(
    archetype === 'glaive' || archetype === 'hammer' ? COMBAT_TUNING[archetype].chargeTimeFloorMs : 420,
    Math.round(base / (1 + Math.max(0, haste) * COMBAT_TUNING.scaling.chargeHastePerPoint) / hasteMult)
  );
}

export function scalePlayerDamage(base: number, power: number): number {
  return Math.max(1, Math.round(base * (1 + power * COMBAT_TUNING.scaling.powerDamage)));
}

export function getParryStunMs(kind: EnemyDef['kind']): number {
  const e = COMBAT_TUNING.enemy;
  return kind === 'boss' ? e.parryStunBossMs : kind === 'miniboss' ? e.parryStunMinibossMs : e.parryStunCritterMs;
}

export function getPoiseMax(kind: EnemyDef['kind']): number {
  const e = COMBAT_TUNING.enemy;
  return kind === 'boss' ? e.poiseBoss : kind === 'miniboss' ? e.poiseMiniboss : e.poiseCritter;
}

export function getStaggerMs(kind: EnemyDef['kind']): number {
  const e = COMBAT_TUNING.enemy;
  return kind === 'boss' ? e.staggerMsBoss : kind === 'miniboss' ? e.staggerMsMiniboss : e.staggerMsCritter;
}

export interface EnemyTtkRow {
  id: string;
  name: string;
  hp: number;
  /** Sword hits to kill, chaining C1-C2-C3 (solo, starter gear) */
  hits: number;
  /** Sword hits to stagger from 0 poise, chaining C1-C2-C3 */
  swordHitsToStagger: number;
  /** Normal bombs to stagger from 0 poise */
  bombsToStagger: number;
  /** Each ability's hit damage as % of starter max HP */
  abilities: { name: string; pct: number }[];
}

/** Solo starter-gear time-to-kill readout from live knobs (normal difficulty). */
export function computeEnemyTtk(): EnemyTtkRow[] {
  const stats = computeCombatStats(DEFAULT_COMBAT_LOADOUT);
  const g = COMBAT_TUNING.global;
  const swing = SWORD_COMBO_STEPS.map((s) =>
    Math.max(1, Math.round(scalePlayerDamage(s.damage, stats.power) * g.playerDamageMult))
  );
  return Object.values(ENEMY_DEFS).map((def) => {
    const hp = Math.max(1, Math.round(def.maxHp * g.enemyHpMult));
    let hits = 0;
    for (let dealt = 0; dealt < hp; hits += 1) dealt += swing[hits % 3]!;
    const ids = [...new Set(def.phases.flatMap((p) => p.pattern))];
    const abilities = ids.flatMap((id) => {
      const a = COMBAT_ABILITIES[id];
      if (!a) return [];
      const dmg = a.effects.reduce(
        (sum, e) => (e.kind === 'damage' ? sum + Math.max(1, Math.round(e.amount * g.enemyDamageMult)) : sum),
        0
      );
      return [{ name: a.name, pct: Math.round((dmg / stats.maxHp) * 100) }];
    });
    const poise = getPoiseMax(def.kind);
    let swordHitsToStagger = 0;
    for (let acc = 0; acc < poise && swordHitsToStagger < 999; swordHitsToStagger += 1) {
      acc += SWORD_COMBO_STEPS[swordHitsToStagger % 3]!.stagger;
    }
    const bombStagger = COMBAT_TUNING.bomb.stagger;
    const bombsToStagger = bombStagger > 0 ? Math.ceil(poise / bombStagger) : 999;
    return { id: def.id, name: def.name, hp, hits, swordHitsToStagger, bombsToStagger, abilities };
  });
}

export function scalePlayerHeal(base: number, power: number): number {
  return Math.max(1, Math.round(base * (1 + power * COMBAT_TUNING.scaling.powerHeal)));
}

// Checked-in tuning ships with the build (server and client both load it here).
applyTuningOverrides(tuningFile as Record<string, unknown>);

/**
 * Target of Hunter's Mark / Sticky Bomb, shared by server and client so both agree.
 * Candidates: alive enemies on the aim line, or within targetSnapRadius of the cursor, and in range of the caster.
 * The enemy closest to the cursor wins.
 */
export function pickAbilityTarget<E extends { x: number; y: number; alive: boolean }>(
  ability: Pick<AbilityDef, 'shape' | 'range' | 'radius' | 'innerRadius' | 'width'>,
  originX: number,
  originY: number,
  aimAngleRad: number,
  aimX: number,
  aimY: number,
  enemies: Iterable<E>,
  radiusOf: (enemy: E) => number
): E | undefined {
  const snap = COMBAT_TUNING.global.targetSnapRadius;
  let best: E | undefined;
  let bestDist = Infinity;
  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    const r = radiusOf(enemy);
    if (Math.hypot(enemy.x - originX, enemy.y - originY) > ability.radius + r) continue;
    const toCursor = Math.hypot(enemy.x - aimX, enemy.y - aimY);
    const onLine = isPointInAbilityShape(ability, originX, originY, aimAngleRad, enemy.x, enemy.y, r);
    if (!onLine && toCursor > snap + r) continue;
    if (toCursor < bestDist) {
      bestDist = toCursor;
      best = enemy;
    }
  }
  return best;
}

/** Tooltip text with live numbers from the ability def and COMBAT_TUNING, so bench edits never leave stale copy (#68). */
export function describeAbility(def: WeaponAbilityDef): string {
  const glaiveMults = COMBAT_TUNING.glaive.fortuneMults;

  const values: Record<string, number> = {
    markPct: (def.markBonus ?? 0) * 100,
    riposteMult: def.riposteMult ?? 1,
    shatterMult: def.shatterMult ?? 1,
    charges: def.charges ?? 0,
    durationS: (def.durationMs ?? 0) / 1000,
    fortuneMin: Math.min(...glaiveMults),
    fortuneMax: Math.max(...glaiveMults),
    damageReduction: (def.damageReduction ?? 0) * 100,
    damage: (def.effects.find((e) => e.kind === 'damage')?.amount ?? 0) * COMBAT_TUNING.global.playerDamageMult,
    markDurationS: (def.markMs ?? 0) / 1000,
    slowAmount: (def.slowAmount ?? 0) * 100,
    tickS: (def.tickMs ?? 0) / 1000,
    burnDamage: (def.burnDamage ?? 0) * COMBAT_TUNING.global.playerDamageMult,
    healAmount: (def.effects.find((e) => e.kind === 'heal')?.amount ?? 0) * COMBAT_TUNING.global.playerHealMult,
    fuseS: (def.fuseMs ?? 0) / 1000,
    healPct: (def.healPct ?? 0) * 100,
  };
  // toFixed(2) then Number: 0.1 * 3 shows as 0.3, 2 shows as 2
  return def.description.replace(/\{(\w+)\}/g, (token, name: string) =>
    name in values ? String(Number(values[name]!.toFixed(2))) : token
  );
}

export type RunBuffStacks = Partial<Record<RunBuffId, number>>;
export type RunBuffAggregate = Record<RunBuffStat, number>;
export const NO_RUN_BUFFS: Readonly<RunBuffAggregate> = { damageMult: 1, hasteMult: 1, poiseDamageMult: 1, abilityCooldownMult: 1 };

/** One run buff multiplier, allocation-free for render loops (#128). Cooldown is a reduction: 1 - delta x stacks, min 0. */
export function getRunBuffMult(stacks: RunBuffStacks | null | undefined, stat: RunBuffStat): number {
  let mult = 1;
  if (!stacks) return mult;
  for (const id of RUN_BUFF_IDS) {
    const n = stacks[id];
    if (!n || RUN_BUFFS[id].stat !== stat) continue;
    const step = COMBAT_TUNING.dungeonRun.runBuffs[id].delta * n;
    mult = stat === 'abilityCooldownMult' ? Math.max(0, mult - step) : mult + step;
  }
  return mult;
}

export function getRunBuffAggregate(stacks: RunBuffStacks | null | undefined): Readonly<RunBuffAggregate> {
  if (!stacks) return NO_RUN_BUFFS;
  return {
    damageMult: getRunBuffMult(stacks, 'damageMult'),
    hasteMult: getRunBuffMult(stacks, 'hasteMult'),
    poiseDamageMult: getRunBuffMult(stacks, 'poiseDamageMult'),
    abilityCooldownMult: getRunBuffMult(stacks, 'abilityCooldownMult'),
  };
}
