import {
  CHEER_REVIVE_RANGE,
  COMBAT_ABILITIES,
  COMBAT_STANCES,
  DEFAULT_COMBAT_LOADOUT,
  DODGE_COOLDOWN_MS,
  DODGE_DISTANCE,
  DODGE_IFRAME_MS,
  ENEMY_DEFS,
  FAINT_AUTO_RECOVER_MS,
  PARRY_STUN_MS,
  ROOM_ENEMY_SPAWNS,
  computeCombatStats,
  getCombatGearDef,
  getDefaultWeaponForStance,
  getLoadoutStance,
  isPointInAbilityShape,
  type AbilityDef,
  type ActiveTelegraphState,
  type CombatEnemyState,
  type CombatLoadout,
  type CombatPlayerState,
  type CombatSnapshotState,
  type CombatVfxEvent,
  type EnemyDef,
  type GearSlot,
  type StanceId,
} from '../shared/combat.js';
import type { Direction, ServerMessage } from '../shared/protocol.js';
import {
  PLAYER_RADIUS,
  getRoomDefinition,
  resolveCollisions,
  type RoomId,
} from '../shared/world.js';

export interface HumanCombatPosition {
  connectionId: string;
  userId: string;
  username: string;
  x: number;
  y: number;
  facing: Direction;
}

export interface CombatEngineOptions {
  roomId: RoomId;
  getHumanPositions: () => HumanCombatPosition[];
  moveHuman: (connectionId: string, x: number, y: number, facing: Direction) => void;
  broadcast: (payload: ServerMessage) => void;
  onEnemyDefeatedReward: (
    userId: string,
    sunbeams: number,
    enemyName: string,
    masteryXp: number,
    stance: StanceId
  ) => void;
}

interface CombatPlayerRuntime {
  connectionId: string;
  userId: string;
  loadout: CombatLoadout;
  maxHp: number;
  hp: number;
  shield: number;
  shieldUntil: number;
  fainted: boolean;
  faintRecoverAt: number;
  parryUntil: number;
  hasteUntil: number;
  snareUntil: number;
  dodgeIframeUntil: number;
  dodgeReadyAt: number;
  cooldownEndsAt: [number, number, number, number];
}

interface CombatEnemyRuntime {
  id: string;
  enemyId: string;
  def: EnemyDef;
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  hp: number;
  phaseIndex: number;
  patternIndex: number;
  nextCastAt: number;
  stunUntil: number;
  snareUntil: number;
  snareAmount: number;
  alive: boolean;
  respawnAt: number;
  lastRegenAt: number;
  taggedUsers: Map<string, StanceId>;
}

const SNAPSHOT_INTERVAL_MS = 100; // ~10Hz state sync

function directionToVector(facing: Direction): { x: number; y: number } {
  switch (facing) {
    case 'up':
      return { x: 0, y: -1 };
    case 'down':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
    case 'right':
      return { x: 1, y: 0 };
  }
}

function vectorToDirection(dx: number, dy: number, fallback: Direction): Direction {
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return fallback;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'right' : 'left';
  }
  return dy >= 0 ? 'down' : 'up';
}

export class CombatEngine {
  readonly roomId: RoomId;
  private getHumanPositions: CombatEngineOptions['getHumanPositions'];
  private moveHuman: CombatEngineOptions['moveHuman'];
  private broadcast: CombatEngineOptions['broadcast'];
  private onEnemyDefeatedReward: CombatEngineOptions['onEnemyDefeatedReward'];

  private players = new Map<string, CombatPlayerRuntime>();
  private enemies = new Map<string, CombatEnemyRuntime>();
  private telegraphs: ActiveTelegraphState[] = [];
  private pendingVfx: CombatVfxEvent[] = [];
  private lastBroadcastAt = 0;
  private vfxSeq = 0;
  private telegraphSeq = 0;

  constructor(options: CombatEngineOptions) {
    this.roomId = options.roomId;
    this.getHumanPositions = options.getHumanPositions;
    this.moveHuman = options.moveHuman;
    this.broadcast = options.broadcast;
    this.onEnemyDefeatedReward = options.onEnemyDefeatedReward;

    const spawns = ROOM_ENEMY_SPAWNS[this.roomId] ?? [];
    for (const spawn of spawns) {
      const def = ENEMY_DEFS[spawn.enemyId];
      if (!def) continue;
      this.enemies.set(spawn.spawnId, {
        id: spawn.spawnId,
        enemyId: spawn.enemyId,
        def,
        homeX: spawn.x,
        homeY: spawn.y,
        x: spawn.x,
        y: spawn.y,
        hp: def.maxHp,
        phaseIndex: 0,
        patternIndex: 0,
        nextCastAt: 0,
        stunUntil: 0,
        snareUntil: 0,
        snareAmount: 0,
        alive: true,
        respawnAt: 0,
        lastRegenAt: 0,
        taggedUsers: new Map(),
      });
    }
  }

  addPlayer(connectionId: string, userId: string): void {
    const loadout: CombatLoadout = { ...DEFAULT_COMBAT_LOADOUT };
    const stats = computeCombatStats(loadout);
    this.players.set(connectionId, {
      connectionId,
      userId,
      loadout,
      maxHp: stats.maxHp,
      hp: stats.maxHp,
      shield: 0,
      shieldUntil: 0,
      fainted: false,
      faintRecoverAt: 0,
      parryUntil: 0,
      hasteUntil: 0,
      snareUntil: 0,
      dodgeIframeUntil: 0,
      dodgeReadyAt: 0,
      cooldownEndsAt: [0, 0, 0, 0],
    });
  }

  removePlayer(connectionId: string): void {
    this.players.delete(connectionId);
  }

  castPlayerAbility(
    connId: string,
    slot: number,
    aimX: number,
    aimY: number,
    now: number = Date.now()
  ): boolean {
    const player = this.players.get(connId);
    if (!player || player.fainted) return false;
    if (!Number.isInteger(slot) || slot < 0 || slot > 3) return false;
    if ((player.cooldownEndsAt[slot] ?? 0) > now) return false;

    const stance = getLoadoutStance(player.loadout);
    const abilityId = COMBAT_STANCES[stance].abilityIds[slot];
    if (!abilityId) return false;
    const ability = COMBAT_ABILITIES[abilityId];
    if (!ability) return false;

    const humans = this.getHumanPositions();
    const pos = humans.find((h) => h.connectionId === connId);
    if (!pos) return false;

    const dx = aimX - pos.x;
    const dy = aimY - pos.y;
    const fallbackVec = directionToVector(pos.facing);
    const aimAngleRad =
      Math.hypot(dx, dy) >= 0.001
        ? Math.atan2(dy, dx)
        : Math.atan2(fallbackVec.y, fallbackVec.x);

    const stats = computeCombatStats(player.loadout);
    const hasteActive = player.hasteUntil > now;
    const effectiveCd = Math.max(
      250,
      Math.round(ability.cooldownMs / (1 + stats.haste * 0.015 + (hasteActive ? 0.3 : 0)))
    );
    player.cooldownEndsAt[slot] = now + effectiveCd;

    this.applyAbilityEffects(ability, connId, false, pos.x, pos.y, aimAngleRad, now, humans);
    this.flushBroadcasts(now, true);
    return true;
  }

  dodgeRoll(
    connId: string,
    dirX: number,
    dirY: number,
    now: number = Date.now()
  ): boolean {
    const player = this.players.get(connId);
    if (!player || player.fainted) return false;
    if (player.dodgeReadyAt > now) return false;

    const pos = this.getHumanPositions().find((h) => h.connectionId === connId);
    if (!pos) return false;

    let nx = dirX;
    let ny = dirY;
    const mag = Math.hypot(nx, ny);
    if (mag < 0.001) {
      const vec = directionToVector(pos.facing);
      nx = vec.x;
      ny = vec.y;
    } else {
      nx /= mag;
      ny /= mag;
    }

    player.dodgeIframeUntil = now + DODGE_IFRAME_MS;
    player.dodgeReadyAt = now + DODGE_COOLDOWN_MS;

    const resolved = resolveCollisions(
      pos.x + nx * DODGE_DISTANCE,
      pos.y + ny * DODGE_DISTANCE,
      PLAYER_RADIUS,
      this.roomId
    );
    const nextFacing = vectorToDirection(nx, ny, pos.facing);
    this.moveHuman(connId, resolved.x, resolved.y, nextFacing);

    this.pushVfx(
      {
        kind: 'dodge',
        x: resolved.x,
        y: resolved.y,
        aimAngleRad: Math.atan2(ny, nx),
        label: 'DODGE',
        color: '#38bdf8',
      },
      now
    );
    this.flushBroadcasts(now, true);
    return true;
  }

  cheerRevive(connId: string, targetId: string, now: number = Date.now()): boolean {
    const caster = this.players.get(connId);
    const target = this.players.get(targetId);
    if (!caster || caster.fainted || !target || !target.fainted) return false;

    const humans = this.getHumanPositions();
    const casterPos = humans.find((h) => h.connectionId === connId);
    const targetPos = humans.find((h) => h.connectionId === targetId);
    if (!casterPos || !targetPos) return false;

    const dist = Math.hypot(targetPos.x - casterPos.x, targetPos.y - casterPos.y);
    if (dist > CHEER_REVIVE_RANGE) return false;

    target.fainted = false;
    target.faintRecoverAt = 0;
    target.hp = Math.max(1, Math.round(target.maxHp * 0.6));

    this.pushVfx(
      {
        kind: 'revive',
        x: targetPos.x,
        y: targetPos.y,
        value: target.hp,
        label: 'REVIVED!',
        color: '#34d399',
      },
      now
    );
    this.flushBroadcasts(now, true);
    return true;
  }

  switchStance(connId: string, stance: StanceId, now: number = Date.now()): boolean {
    const player = this.players.get(connId);
    if (!player) return false;
    const weapon = getDefaultWeaponForStance(stance);
    this.applyLoadoutUpdate(player, { ...player.loadout, weaponId: weapon.id });
    this.flushBroadcasts(now, true);
    return true;
  }

  equipGear(
    connId: string,
    slot: GearSlot,
    gearId: string,
    now: number = Date.now()
  ): boolean {
    const player = this.players.get(connId);
    if (!player) return false;
    const gear = getCombatGearDef(gearId);
    if (!gear || gear.slot !== slot) return false;

    const nextLoadout: CombatLoadout = { ...player.loadout };
    if (slot === 'weapon') nextLoadout.weaponId = gear.id;
    else if (slot === 'charm') nextLoadout.charmId = gear.id;
    else nextLoadout.cloakId = gear.id;

    this.applyLoadoutUpdate(player, nextLoadout);
    this.flushBroadcasts(now, true);
    return true;
  }

  tick(dtMs: number, now: number = Date.now()): void {
    const dtSec = Math.max(0, Math.min(1.0, dtMs / 1000));
    let stateChanged = false;

    // 1. Player upkeep: shield expiry & faint auto-recovery
    for (const player of this.players.values()) {
      if (player.shield > 0 && player.shieldUntil <= now) {
        player.shield = 0;
        player.shieldUntil = 0;
        stateChanged = true;
      }
      if (player.fainted && now >= player.faintRecoverAt) {
        player.fainted = false;
        player.faintRecoverAt = 0;
        player.hp = player.maxHp;
        player.shield = 0;
        player.shieldUntil = 0;
        const spawn = getRoomDefinition(this.roomId).defaultSpawn;
        const resolved = resolveCollisions(spawn.x, spawn.y, PLAYER_RADIUS, this.roomId);
        this.moveHuman(player.connectionId, resolved.x, resolved.y, 'down');
        this.pushVfx(
          {
            kind: 'revive',
            x: resolved.x,
            y: resolved.y,
            value: player.maxHp,
            label: 'RECOVERED',
            color: '#34d399',
          },
          now
        );
        stateChanged = true;
      }
    }

    const humans = this.getHumanPositions();

    // 2. Resolve ready telegraphs via the unified ability pipeline
    if (this.telegraphs.length > 0) {
      const ready: ActiveTelegraphState[] = [];
      const pending: ActiveTelegraphState[] = [];
      for (const tg of this.telegraphs) {
        if (now >= tg.resolvesAt) ready.push(tg);
        else pending.push(tg);
      }
      this.telegraphs = pending;

      for (const tg of ready) {
        const ability = COMBAT_ABILITIES[tg.abilityId];
        if (!ability) continue;
        if (tg.casterIsEnemy) {
          const casterEnemy = this.enemies.get(tg.casterId);
          if (!casterEnemy || !casterEnemy.alive) continue;
        }
        this.applyAbilityEffects(
          ability,
          tg.casterId,
          tg.casterIsEnemy,
          tg.originX,
          tg.originY,
          tg.aimAngleRad,
          now,
          humans
        );
        stateChanged = true;
      }
    }

    // 3. Step each data-driven enemy
    for (const enemy of this.enemies.values()) {
      if (!enemy.alive) {
        if (now >= enemy.respawnAt) {
          enemy.alive = true;
          enemy.x = enemy.homeX;
          enemy.y = enemy.homeY;
          enemy.hp = enemy.def.maxHp;
          enemy.phaseIndex = 0;
          enemy.patternIndex = 0;
          enemy.stunUntil = 0;
          enemy.snareUntil = 0;
          enemy.snareAmount = 0;
          enemy.nextCastAt = now + 800;
          enemy.respawnAt = 0;
          enemy.taggedUsers.clear();
          stateChanged = true;
        }
        continue;
      }

      if (enemy.stunUntil > now) {
        continue;
      }

      // Phase transition driven strictly by EnemyDef.phases thresholds
      if (this.syncEnemyPhase(enemy)) {
        stateChanged = true;
      }

      const activePhase = enemy.def.phases[enemy.phaseIndex] ?? enemy.def.phases[0];
      if (!activePhase) continue;

      // Nearest living non-fainted human within aggroRange & leashRange
      let target: { x: number; y: number; dist: number } | null = null;
      const enemyDistHome = Math.hypot(enemy.x - enemy.homeX, enemy.y - enemy.homeY);
      if (enemyDistHome <= enemy.def.leashRange) {
        for (const h of humans) {
          const p = this.players.get(h.connectionId);
          if (!p || p.fainted) continue;
          const dToEnemy = Math.hypot(h.x - enemy.x, h.y - enemy.y);
          const dToHome = Math.hypot(h.x - enemy.homeX, h.y - enemy.homeY);
          if (dToEnemy <= enemy.def.aggroRange && dToHome <= enemy.def.leashRange) {
            if (!target || dToEnemy < target.dist) {
              target = { x: h.x, y: h.y, dist: dToEnemy };
            }
          }
        }
      }

      const hasActiveTelegraph = this.telegraphs.some(
        (t) => t.casterIsEnemy && t.casterId === enemy.id
      );

      if (target) {
        // Attempt telegraph cast if off cooldown and within ability reach
        if (!hasActiveTelegraph && now >= enemy.nextCastAt && activePhase.pattern.length > 0) {
          const abilityId = activePhase.pattern[enemy.patternIndex % activePhase.pattern.length]!;
          const ability = COMBAT_ABILITIES[abilityId];
          if (ability) {
            const castReach = ability.range + ability.radius + PLAYER_RADIUS + 8;
            if (target.dist <= castReach) {
              const aimAngleRad = Math.atan2(target.y - enemy.y, target.x - enemy.x);
              if (ability.telegraphMs > 0) {
                this.telegraphs.push({
                  id: `tg-${++this.telegraphSeq}`,
                  abilityId: ability.id,
                  casterId: enemy.id,
                  casterIsEnemy: true,
                  shape: ability.shape,
                  originX: enemy.x,
                  originY: enemy.y,
                  aimAngleRad,
                  range: ability.range,
                  radius: ability.radius,
                  ...(ability.innerRadius !== undefined
                    ? { innerRadius: ability.innerRadius }
                    : {}),
                  ...(ability.width !== undefined ? { width: ability.width } : {}),
                  startedAt: now,
                  resolvesAt: now + ability.telegraphMs,
                  visual: ability.visual,
                });
              } else {
                this.applyAbilityEffects(
                  ability,
                  enemy.id,
                  true,
                  enemy.x,
                  enemy.y,
                  aimAngleRad,
                  now,
                  humans
                );
              }
              enemy.patternIndex = (enemy.patternIndex + 1) % activePhase.pattern.length;
              enemy.nextCastAt = now + ability.cooldownMs;
              stateChanged = true;
            }
          }
        }

        // Gently pursue target when not mid-telegraph
        const desiredStopDist = enemy.def.radius + PLAYER_RADIUS + 14;
        if (!hasActiveTelegraph && target.dist > desiredStopDist) {
          const phaseSpeedMult = activePhase.aggroSpeedMult ?? 1;
          const snareMult =
            enemy.snareUntil > now ? Math.max(0.15, 1 - enemy.snareAmount) : 1;
          const maxStep = Math.min(
            target.dist - desiredStopDist,
            enemy.def.moveSpeed * phaseSpeedMult * snareMult * dtSec
          );
          if (maxStep > 0.1) {
            const dirX = (target.x - enemy.x) / target.dist;
            const dirY = (target.y - enemy.y) / target.dist;
            const resolved = resolveCollisions(
              enemy.x + dirX * maxStep,
              enemy.y + dirY * maxStep,
              enemy.def.radius,
              this.roomId
            );
            enemy.x = resolved.x;
            enemy.y = resolved.y;
          }
        }
      } else if (!hasActiveTelegraph) {
        // Gently return to home position and recover HP once idle at home
        const dxHome = enemy.homeX - enemy.x;
        const dyHome = enemy.homeY - enemy.y;
        const distHome = Math.hypot(dxHome, dyHome);
        if (distHome > 4) {
          const step = Math.min(distHome, enemy.def.moveSpeed * 0.85 * dtSec);
          const resolved = resolveCollisions(
            enemy.x + (dxHome / distHome) * step,
            enemy.y + (dyHome / distHome) * step,
            enemy.def.radius,
            this.roomId
          );
          enemy.x = resolved.x;
          enemy.y = resolved.y;
        } else if (enemy.hp < enemy.def.maxHp && now - enemy.lastRegenAt >= 1000) {
          enemy.lastRegenAt = now;
          enemy.hp = Math.min(
            enemy.def.maxHp,
            enemy.hp + Math.max(1, Math.round(enemy.def.maxHp * 0.08))
          );
          if (enemy.hp >= enemy.def.maxHp) {
            enemy.taggedUsers.clear();
          }
          stateChanged = true;
        }
      }
    }

    this.flushBroadcasts(now, stateChanged);
  }

  getSnapshot(now: number = Date.now()): CombatSnapshotState {
    const players: CombatPlayerState[] = [];
    for (const p of this.players.values()) {
      players.push({
        connectionId: p.connectionId,
        hp: p.hp,
        maxHp: p.maxHp,
        shield: p.shieldUntil > now ? p.shield : 0,
        stance: getLoadoutStance(p.loadout),
        loadout: { ...p.loadout },
        fainted: p.fainted,
        faintRecoverAt: p.faintRecoverAt,
        parryUntil: p.parryUntil,
        hasteUntil: p.hasteUntil,
        snareUntil: p.snareUntil,
        dodgeIframeUntil: p.dodgeIframeUntil,
        dodgeReadyAt: p.dodgeReadyAt,
        cooldownEndsAt: [
          p.cooldownEndsAt[0],
          p.cooldownEndsAt[1],
          p.cooldownEndsAt[2],
          p.cooldownEndsAt[3],
        ],
      });
    }

    const enemies: CombatEnemyState[] = [];
    for (const e of this.enemies.values()) {
      enemies.push({
        id: e.id,
        enemyId: e.enemyId,
        name: e.def.name,
        emoji: e.def.emoji,
        kind: e.def.kind,
        x: Math.round(e.x * 10) / 10,
        y: Math.round(e.y * 10) / 10,
        hp: e.hp,
        maxHp: e.def.maxHp,
        radius: e.def.radius,
        color: e.def.color,
        phaseIndex: e.phaseIndex,
        stunUntil: e.stunUntil,
        snareUntil: e.snareUntil,
        alive: e.alive,
        respawnAt: e.respawnAt,
        taggedCount: e.taggedUsers.size,
      });
    }

    return {
      roomId: this.roomId,
      serverNow: now,
      players,
      enemies,
      telegraphs: this.telegraphs.map((t) => ({ ...t })),
    };
  }

  private applyLoadoutUpdate(player: CombatPlayerRuntime, nextLoadout: CombatLoadout): void {
    const hpPct = player.maxHp > 0 ? player.hp / player.maxHp : 1;
    player.loadout = nextLoadout;
    const stats = computeCombatStats(nextLoadout);
    player.maxHp = stats.maxHp;
    player.hp = player.fainted
      ? 0
      : Math.max(1, Math.min(player.maxHp, Math.round(player.maxHp * hpPct)));
    player.shield = Math.min(player.shield, Math.round(player.maxHp * 0.6));
  }

  private applyAbilityEffects(
    ability: AbilityDef,
    casterId: string,
    casterIsEnemy: boolean,
    originX: number,
    originY: number,
    aimAngleRad: number,
    now: number,
    humans: HumanCombatPosition[]
  ): void {
    const casterPlayer = casterIsEnemy ? undefined : this.players.get(casterId);
    const casterEnemy = casterIsEnemy ? this.enemies.get(casterId) : undefined;
    const casterStats = casterPlayer ? computeCombatStats(casterPlayer.loadout) : null;
    const casterStance: StanceId = casterPlayer
      ? getLoadoutStance(casterPlayer.loadout)
      : 'lantern-blade';

    const vfxX =
      ability.range > 0 ? originX + Math.cos(aimAngleRad) * ability.range : originX;
    const vfxY =
      ability.range > 0 ? originY + Math.sin(aimAngleRad) * ability.range : originY;

    this.pushVfx(
      {
        kind: 'cast',
        x: vfxX,
        y: vfxY,
        visual: ability.visual,
        aimAngleRad,
        radius: ability.radius,
        label: ability.name,
        color: casterIsEnemy
          ? casterEnemy?.def.color
          : COMBAT_STANCES[casterStance].accentColor,
      },
      now
    );

    const posByConn = new Map<string, HumanCombatPosition>(
      humans.map((h) => [h.connectionId, h])
    );
    const evadedConns = new Set<string>();

    const getTargetedPlayers = (
      targetScope: 'enemy' | 'ally' | 'self' | undefined,
      includeFainted: boolean
    ): Array<{ player: CombatPlayerRuntime; pos: HumanCombatPosition }> => {
      const results: Array<{ player: CombatPlayerRuntime; pos: HumanCombatPosition }> = [];
      if (targetScope === 'self') {
        if (!casterIsEnemy && casterPlayer) {
          const pos = posByConn.get(casterPlayer.connectionId);
          if (pos && (includeFainted || !casterPlayer.fainted)) {
            results.push({ player: casterPlayer, pos });
          }
        }
        return results;
      }

      const targetsPlayers = casterIsEnemy
        ? targetScope === undefined || targetScope === 'enemy'
        : targetScope === 'ally';
      if (!targetsPlayers) return results;

      for (const [connId, p] of this.players) {
        if (!includeFainted && p.fainted) continue;
        const pos = posByConn.get(connId);
        if (!pos) continue;
        if (
          isPointInAbilityShape(
            ability,
            originX,
            originY,
            aimAngleRad,
            pos.x,
            pos.y,
            PLAYER_RADIUS
          )
        ) {
          results.push({ player: p, pos });
        }
      }
      return results;
    };

    const getTargetedEnemies = (
      targetScope: 'enemy' | 'ally' | 'self' | undefined
    ): CombatEnemyRuntime[] => {
      const results: CombatEnemyRuntime[] = [];
      if (targetScope === 'self') {
        if (casterIsEnemy && casterEnemy && casterEnemy.alive) {
          results.push(casterEnemy);
        }
        return results;
      }

      const targetsEnemies = casterIsEnemy
        ? targetScope === 'ally'
        : targetScope === undefined || targetScope === 'enemy';
      if (!targetsEnemies) return results;

      for (const enemy of this.enemies.values()) {
        if (!enemy.alive) continue;
        if (
          isPointInAbilityShape(
            ability,
            originX,
            originY,
            aimAngleRad,
            enemy.x,
            enemy.y,
            enemy.def.radius
          )
        ) {
          results.push(enemy);
        }
      }
      return results;
    };

    for (const effect of ability.effects) {
      switch (effect.kind) {
        case 'damage': {
          if (!casterIsEnemy && casterPlayer && casterStats) {
            const dmg = Math.max(1, Math.round(effect.amount * (1 + casterStats.power * 0.03)));
            for (const enemy of getTargetedEnemies(effect.target)) {
              enemy.taggedUsers.set(casterPlayer.userId, casterStance);
              enemy.hp = Math.max(0, enemy.hp - dmg);
              this.pushVfx(
                {
                  kind: 'damage',
                  x: enemy.x,
                  y: enemy.y,
                  value: dmg,
                  color: '#fbbf24',
                },
                now
              );
              if (enemy.hp <= 0) {
                this.handleEnemyDefeated(enemy, now);
              } else {
                this.syncEnemyPhase(enemy);
              }
            }
          } else {
            const dmg = Math.max(1, Math.round(effect.amount));
            for (const { player: target, pos } of getTargetedPlayers(effect.target, false)) {
              if (target.dodgeIframeUntil > now) {
                evadedConns.add(target.connectionId);
                this.pushVfx(
                  {
                    kind: 'dodge',
                    x: pos.x,
                    y: pos.y,
                    label: 'DODGE!',
                    color: '#38bdf8',
                  },
                  now
                );
                continue;
              }
              if (target.parryUntil > now) {
                evadedConns.add(target.connectionId);
                this.pushVfx(
                  {
                    kind: 'parry',
                    x: pos.x,
                    y: pos.y,
                    label: 'PARRY!',
                    color: '#fbbf24',
                  },
                  now
                );
                if (casterEnemy && casterEnemy.alive) {
                  casterEnemy.stunUntil = Math.max(casterEnemy.stunUntil, now + PARRY_STUN_MS);
                  this.telegraphs = this.telegraphs.filter(
                    (t) => !(t.casterIsEnemy && t.casterId === casterEnemy.id)
                  );
                }
                continue;
              }

              if (target.shieldUntil <= now) {
                target.shield = 0;
                target.shieldUntil = 0;
              }
              let remaining = dmg;
              if (target.shield > 0) {
                const absorbed = Math.min(target.shield, remaining);
                target.shield -= absorbed;
                remaining -= absorbed;
                if (target.shield <= 0) {
                  target.shieldUntil = 0;
                }
              }
              target.hp = Math.max(0, target.hp - remaining);
              this.pushVfx(
                {
                  kind: 'damage',
                  x: pos.x,
                  y: pos.y,
                  value: remaining,
                  ...(remaining === 0 ? { label: 'BLOCKED' } : {}),
                  color: remaining === 0 ? '#38bdf8' : '#fb7185',
                },
                now
              );
              if (target.hp <= 0) {
                target.hp = 0;
                target.fainted = true;
                target.faintRecoverAt = now + FAINT_AUTO_RECOVER_MS;
                target.shield = 0;
                target.shieldUntil = 0;
                target.parryUntil = 0;
              }
            }
          }
          break;
        }
        case 'heal': {
          const healAmt = Math.max(
            1,
            Math.round(
              casterStats ? effect.amount * (1 + casterStats.power * 0.025) : effect.amount
            )
          );
          for (const { player: target, pos } of getTargetedPlayers(
            effect.target,
            Boolean(effect.reviveFainted)
          )) {
            if (target.fainted) {
              if (!effect.reviveFainted) continue;
              target.fainted = false;
              target.faintRecoverAt = 0;
              target.hp = Math.max(1, Math.min(target.maxHp, Math.round(target.maxHp * 0.6)));
              this.pushVfx(
                {
                  kind: 'revive',
                  x: pos.x,
                  y: pos.y,
                  value: target.hp,
                  label: 'REVIVED!',
                  color: '#34d399',
                },
                now
              );
            } else {
              const before = target.hp;
              target.hp = Math.min(target.maxHp, target.hp + healAmt);
              const gained = target.hp - before;
              this.pushVfx(
                {
                  kind: 'heal',
                  x: pos.x,
                  y: pos.y,
                  value: gained > 0 ? gained : healAmt,
                  color: '#34d399',
                },
                now
              );
            }
          }
          break;
        }
        case 'shield': {
          const shieldAmt = Math.max(
            1,
            Math.round(
              casterStats ? effect.amount * (1 + casterStats.spirit * 0.03) : effect.amount
            )
          );
          const duration = effect.durationMs ?? 4000;
          for (const { player: target, pos } of getTargetedPlayers(effect.target, false)) {
            if (target.shieldUntil <= now) {
              target.shield = 0;
            }
            const cap = Math.round(target.maxHp * 0.6);
            target.shield = Math.min(cap, target.shield + shieldAmt);
            target.shieldUntil = Math.max(target.shieldUntil, now + duration);
            this.pushVfx(
              {
                kind: 'shield',
                x: pos.x,
                y: pos.y,
                value: shieldAmt,
                color: '#38bdf8',
              },
              now
            );
          }
          break;
        }
        case 'haste': {
          const duration = effect.durationMs ?? 5000;
          for (const { player: target } of getTargetedPlayers(effect.target, false)) {
            target.hasteUntil = Math.max(target.hasteUntil, now + duration);
          }
          break;
        }
        case 'snare': {
          const duration = effect.durationMs ?? 3000;
          if (!casterIsEnemy) {
            for (const enemy of getTargetedEnemies(effect.target)) {
              enemy.snareUntil = Math.max(enemy.snareUntil, now + duration);
              enemy.snareAmount = Math.max(0, Math.min(0.85, effect.amount));
            }
          } else {
            for (const { player: target } of getTargetedPlayers(effect.target, false)) {
              if (evadedConns.has(target.connectionId)) continue;
              target.snareUntil = Math.max(target.snareUntil, now + duration);
            }
          }
          break;
        }
        case 'parry_window': {
          const duration = effect.durationMs ?? 900;
          for (const { player: target } of getTargetedPlayers(effect.target ?? 'self', false)) {
            target.parryUntil = Math.max(target.parryUntil, now + duration);
          }
          break;
        }
      }
    }
  }

  private syncEnemyPhase(enemy: CombatEnemyRuntime): boolean {
    const hpPct = enemy.def.maxHp > 0 ? enemy.hp / enemy.def.maxHp : 1;
    let nextPhaseIdx = 0;
    let lowestThreshold = Infinity;
    for (let i = 0; i < enemy.def.phases.length; i++) {
      const phase = enemy.def.phases[i]!;
      if (hpPct <= phase.hpPercentThreshold && phase.hpPercentThreshold <= lowestThreshold) {
        lowestThreshold = phase.hpPercentThreshold;
        nextPhaseIdx = i;
      }
    }
    if (nextPhaseIdx !== enemy.phaseIndex) {
      enemy.phaseIndex = nextPhaseIdx;
      enemy.patternIndex = 0;
      return true;
    }
    return false;
  }

  private handleEnemyDefeated(enemy: CombatEnemyRuntime, now: number): void {
    enemy.alive = false;
    enemy.hp = 0;
    enemy.respawnAt = now + enemy.def.respawnMs;
    enemy.stunUntil = 0;
    enemy.snareUntil = 0;
    enemy.snareAmount = 0;
    this.telegraphs = this.telegraphs.filter(
      (t) => !(t.casterIsEnemy && t.casterId === enemy.id)
    );

    const taggedEntries = Array.from(enemy.taggedUsers.entries());
    enemy.taggedUsers.clear();

    for (const [userId, taggedStance] of taggedEntries) {
      let currentStance: StanceId = taggedStance;
      for (const p of this.players.values()) {
        if (p.userId === userId) {
          currentStance = getLoadoutStance(p.loadout);
          break;
        }
      }
      this.onEnemyDefeatedReward(
        userId,
        enemy.def.rewardSunbeams,
        enemy.def.name,
        enemy.def.masteryXp,
        currentStance
      );
    }
  }

  private pushVfx(
    event: Omit<CombatVfxEvent, 'id' | 'timestamp'>,
    now: number
  ): void {
    this.pendingVfx.push({
      ...event,
      id: `vfx-${++this.vfxSeq}`,
      timestamp: now,
    });
  }

  private flushBroadcasts(now: number, forceState: boolean): void {
    if (this.pendingVfx.length > 0) {
      const events = this.pendingVfx.splice(0);
      this.broadcast({ type: 'combat_vfx', events });
    }
    if (forceState || now - this.lastBroadcastAt >= SNAPSHOT_INTERVAL_MS) {
      this.lastBroadcastAt = now;
      this.broadcast({ type: 'combat_state', state: this.getSnapshot(now) });
    }
  }
}
