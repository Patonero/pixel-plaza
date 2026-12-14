import type {
  ActiveTelegraphState,
  CombatEnemyState,
  CombatPlayerState,
  CombatSnapshotState,
  CombatVfxEvent,
} from '@shared/combat';
import { roundRectPath } from './canvasUtils';

const VFX_DURATION_MS = 900;
const DEG_TO_RAD = Math.PI / 180;
const RESPAWN_RING_DASH = [4, 4];
const SAFE_RING_DASH = [5, 4];
const BOSS_AURA_DASH = [7, 5];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function drawCombatGround(
  ctx: CanvasRenderingContext2D,
  time: number,
  combat: CombatSnapshotState,
  wallNow: number
): void {
  // 1. Ground telegraphs (painted beneath entities so silhouettes stay sharp)
  const telegraphs = combat.telegraphs;
  for (let i = 0; i < telegraphs.length; i++) {
    drawTelegraph(ctx, telegraphs[i]!, time, wallNow);
  }

  // 2. Respawn markers & living enemies
  const enemies = combat.enemies;
  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i]!;
    if (enemy.alive) {
      drawEnemy(ctx, enemy, time, wallNow);
    } else if (enemy.respawnAt > 0) {
      drawRespawnRing(ctx, enemy, time, wallNow);
    }
  }
}

export function drawCombatForeground(
  ctx: CanvasRenderingContext2D,
  time: number,
  combat: CombatSnapshotState,
  vfx: readonly CombatVfxEvent[],
  wallNow: number,
  getPlayerPos?: (id: string) => { x: number; y: number } | null | undefined,
  weaponTrailColor?: string | null
): void {
  // 1. Player combat HUD bars, parry ward domes & dizzy states
  const players = combat.players;
  if (getPlayerPos) {
    for (let i = 0; i < players.length; i++) {
      const p = players[i]!;
      const pos = getPlayerPos(p.connectionId);
      if (!pos) continue;
      drawPlayerCombatOverlay(ctx, p, pos.x, pos.y, time, wallNow);
    }
  }

  // 2. Cast flashes & floating combat text (within 900ms)
  for (let i = 0; i < vfx.length; i++) {
    const ev = vfx[i]!;
    const age = wallNow - ev.timestamp;
    if (age < 0 || age >= VFX_DURATION_MS) continue;
    const t = age / VFX_DURATION_MS;
    if (ev.kind === 'cast') {
      drawCastVfx(ctx, ev, t, time, weaponTrailColor);
    } else {
      drawFloatingCombatText(ctx, ev, t);
    }
  }
}

// === TELEGRAPHS ===

function drawTelegraph(
  ctx: CanvasRenderingContext2D,
  tg: ActiveTelegraphState,
  time: number,
  wallNow: number
): void {
  const duration = Math.max(1, tg.resolvesAt - tg.startedAt);
  const fillProgress = clamp01((wallNow - tg.startedAt) / duration);
  const cx = tg.range > 0 ? tg.originX + Math.cos(tg.aimAngleRad) * tg.range : tg.originX;
  const cy = tg.range > 0 ? tg.originY + Math.sin(tg.aimAngleRad) * tg.range : tg.originY;

  const urgent = fillProgress > 0.82 ? 0.14 * Math.sin(time * 0.03) : 0;
  const baseFill = tg.casterIsEnemy
    ? `rgba(244, 63, 94, ${0.15 + urgent})`
    : 'rgba(56, 189, 248, 0.14)';
  const sweepFill = tg.casterIsEnemy
    ? `rgba(251, 146, 60, ${0.26 + fillProgress * 0.18})`
    : `rgba(56, 189, 248, ${0.22 + fillProgress * 0.16})`;
  const borderStroke = tg.casterIsEnemy
    ? fillProgress > 0.85
      ? '#fde047'
      : '#fb7185'
    : '#38bdf8';
  const sweepStroke = tg.casterIsEnemy ? 'rgba(253, 224, 71, 0.88)' : 'rgba(186, 230, 253, 0.88)';

  ctx.save();

  switch (tg.shape) {
    case 'circle': {
      // Base danger zone
      ctx.fillStyle = baseFill;
      ctx.beginPath();
      ctx.arc(cx, cy, tg.radius, 0, Math.PI * 2);
      ctx.fill();

      // Expanding inner progress sweep
      const innerR = tg.radius * fillProgress;
      if (innerR > 1) {
        ctx.fillStyle = sweepFill;
        ctx.beginPath();
        ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = sweepStroke;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Sharp outer border
      ctx.strokeStyle = borderStroke;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, tg.radius, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'ring': {
      const inner = tg.innerRadius ?? tg.radius * 0.45;
      const outer = tg.radius;

      // Donut base fill (even-odd leaves safe center completely unshaded)
      ctx.fillStyle = baseFill;
      ctx.beginPath();
      ctx.arc(cx, cy, outer, 0, Math.PI * 2, false);
      ctx.arc(cx, cy, inner, 0, Math.PI * 2, true);
      ctx.fill('evenodd');

      // Expanding sweep from inner edge toward outer rim
      const sweepR = inner + (outer - inner) * fillProgress;
      if (sweepR > inner + 0.5) {
        ctx.fillStyle = sweepFill;
        ctx.beginPath();
        ctx.arc(cx, cy, sweepR, 0, Math.PI * 2, false);
        ctx.arc(cx, cy, inner, 0, Math.PI * 2, true);
        ctx.fill('evenodd');

        ctx.strokeStyle = sweepStroke;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, sweepR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Sharp outer danger rim
      ctx.strokeStyle = borderStroke;
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.arc(cx, cy, outer, 0, Math.PI * 2);
      ctx.stroke();

      // Crisp inner boundary + subtle safe-center dashed cue
      ctx.strokeStyle = borderStroke;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, inner, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(110, 231, 183, 0.52)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash(SAFE_RING_DASH);
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(4, inner - 4), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    }

    case 'arc':
    case 'cone': {
      const halfRad = (tg.width ?? 50) * DEG_TO_RAD;
      const startA = tg.aimAngleRad - halfRad;
      const endA = tg.aimAngleRad + halfRad;

      // Base aimed wedge
      ctx.fillStyle = baseFill;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, tg.radius, startA, endA);
      ctx.closePath();
      ctx.fill();

      // Radial fill sweep
      const sweepR = tg.radius * fillProgress;
      if (sweepR > 1) {
        ctx.fillStyle = sweepFill;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, sweepR, startA, endA);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = sweepStroke;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, sweepR, startA, endA);
        ctx.stroke();
      }

      // Sharp wedge perimeter
      ctx.strokeStyle = borderStroke;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, tg.radius, startA, endA);
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case 'line': {
      const len = tg.radius;
      const halfW = tg.width ?? 24;
      ctx.translate(cx, cy);
      ctx.rotate(tg.aimAngleRad);

      // Base beam corridor
      ctx.fillStyle = baseFill;
      roundRectPath(ctx, 0, -halfW, len, halfW * 2, 6);
      ctx.fill();

      // Sweeping beam progress fill
      const sweepLen = len * fillProgress;
      if (sweepLen > 1) {
        ctx.fillStyle = sweepFill;
        roundRectPath(ctx, 0, -halfW, sweepLen, halfW * 2, 5);
        ctx.fill();

        ctx.strokeStyle = sweepStroke;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sweepLen, -halfW + 2);
        ctx.lineTo(sweepLen, halfW - 2);
        ctx.stroke();
      }

      // Sharp corridor border
      ctx.strokeStyle = borderStroke;
      ctx.lineWidth = 2.1;
      roundRectPath(ctx, 0, -halfW, len, halfW * 2, 6);
      ctx.stroke();
      break;
    }

    case 'self': {
      const pulse = 0.78 + 0.22 * Math.sin(time * 0.01);
      ctx.fillStyle = baseFill;
      ctx.beginPath();
      ctx.arc(cx, cy, tg.radius * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = borderStroke;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, tg.radius * (0.55 + 0.45 * fillProgress), 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

// === ENEMIES ===

function drawRespawnRing(
  ctx: CanvasRenderingContext2D,
  enemy: CombatEnemyState,
  time: number,
  wallNow: number
): void {
  const pulse = 0.35 + 0.25 * Math.sin(time * 0.003 + enemy.x * 0.02);
  const r = Math.max(14, enemy.radius * 0.78);
  ctx.save();
  ctx.strokeStyle = `rgba(148, 163, 184, ${pulse})`;
  ctx.lineWidth = 1.6;
  ctx.setLineDash(RESPAWN_RING_DASH);
  ctx.beginPath();
  ctx.arc(enemy.x, enemy.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Subtle remaining countdown arc
  const remainMs = Math.max(0, enemy.respawnAt - wallNow);
  if (remainMs > 0) {
    const frac = clamp01(1 - remainMs / 25_000);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(enemy.x, enemy.y, r - 4, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = `rgba(203, 213, 225, ${pulse * 0.75})`;
  ctx.beginPath();
  ctx.arc(enemy.x, enemy.y, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEnemy(
  ctx: CanvasRenderingContext2D,
  enemy: CombatEnemyState,
  time: number,
  wallNow: number
): void {
  const isBoss = enemy.kind === 'miniboss' || enemy.kind === 'boss';
  const isStunned = enemy.stunUntil > wallNow;
  const isSnared = enemy.snareUntil > wallNow;
  const bob = isStunned
    ? Math.sin(time * 0.028) * 1.4
    : Math.sin(time * 0.0048 + enemy.x * 0.03) * (isBoss ? 2.4 : 2.1);

  ctx.save();
  ctx.translate(enemy.x, enemy.y);

  // Snare vine ring around feet
  if (isSnared) {
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.78)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash(SAFE_RING_DASH);
    ctx.beginPath();
    ctx.ellipse(0, enemy.radius * 0.55, enemy.radius + 5, enemy.radius * 0.45 + 3, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Boss escalating phase ground auras
  if (enemy.enemyId === 'lantern-stag' && enemy.phaseIndex >= 1) {
    const auraPulse = 0.76 + 0.24 * Math.sin(time * 0.009);
    ctx.fillStyle = `rgba(251, 191, 36, ${0.2 * auraPulse})`;
    ctx.beginPath();
    ctx.ellipse(0, 8, enemy.radius + 14, enemy.radius * 0.62 + 8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(0, 8);
    ctx.scale(1, 0.55);
    ctx.rotate(time * 0.0022);
    ctx.strokeStyle = `rgba(253, 224, 71, ${0.65 * auraPulse})`;
    ctx.lineWidth = 2.2;
    ctx.setLineDash(BOSS_AURA_DASH);
    ctx.beginPath();
    ctx.arc(0, 0, enemy.radius + 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  } else if (enemy.enemyId === 'crypt-warden' && enemy.phaseIndex >= 1) {
    const p3 = enemy.phaseIndex >= 2;
    const auraPulse = 0.74 + 0.26 * Math.sin(time * (p3 ? 0.012 : 0.0085));
    ctx.fillStyle = p3
      ? `rgba(56, 189, 248, ${0.24 * auraPulse})`
      : `rgba(56, 189, 248, ${0.16 * auraPulse})`;
    ctx.beginPath();
    ctx.ellipse(0, 9, enemy.radius + (p3 ? 19 : 14), enemy.radius * 0.62 + (p3 ? 10 : 7), 0, 0, Math.PI * 2);
    ctx.fill();

    // Phase-2 sapphire rune ring
    ctx.save();
    ctx.translate(0, 9);
    ctx.scale(1, 0.56);
    ctx.rotate(time * 0.0024);
    ctx.strokeStyle = `rgba(56, 189, 248, ${0.78 * auraPulse})`;
    ctx.lineWidth = 2.4;
    ctx.setLineDash(BOSS_AURA_DASH);
    ctx.beginPath();
    ctx.arc(0, 0, enemy.radius + 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Phase-3 escalating outer cyan-gold counter-rotating aura ring
    if (p3) {
      ctx.save();
      ctx.translate(0, 9);
      ctx.scale(1, 0.56);
      ctx.rotate(-time * 0.0032);
      ctx.strokeStyle = `rgba(253, 224, 71, ${0.72 * auraPulse})`;
      ctx.lineWidth = 2.1;
      ctx.setLineDash(SAFE_RING_DASH);
      ctx.beginPath();
      ctx.arc(0, 0, enemy.radius + 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  } else if (enemy.enemyId === 'eclipse-archon') {
    const p2 = enemy.phaseIndex >= 1;
    const p3 = enemy.phaseIndex >= 2;
    const auraPulse = 0.72 + 0.28 * Math.sin(time * (p3 ? 0.013 : 0.008));
    ctx.fillStyle = `rgba(168, 85, 247, ${(p3 ? 0.26 : p2 ? 0.2 : 0.14) * auraPulse})`;
    ctx.beginPath();
    ctx.ellipse(0, 10, enemy.radius + (p3 ? 21 : 15), enemy.radius * 0.58 + (p3 ? 11 : 7), 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(0, 10);
    ctx.scale(1, 0.54);
    ctx.rotate(time * (p3 ? 0.003 : 0.0018));
    ctx.strokeStyle = p2
      ? `rgba(250, 204, 21, ${0.75 * auraPulse})`
      : `rgba(192, 132, 252, ${0.58 * auraPulse})`;
    ctx.lineWidth = p2 ? 2.4 : 1.8;
    ctx.setLineDash(BOSS_AURA_DASH);
    ctx.beginPath();
    ctx.arc(0, 0, enemy.radius + 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    if (p3) {
      ctx.rotate(-time * 0.0056);
      ctx.strokeStyle = `rgba(233, 213, 255, ${0.78 * auraPulse})`;
      ctx.lineWidth = 2;
      ctx.setLineDash(SAFE_RING_DASH);
      ctx.beginPath();
      ctx.arc(0, 0, enemy.radius + 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // Soft ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
  ctx.beginPath();
  ctx.ellipse(0, enemy.radius * 0.62, enemy.radius * 0.9, enemy.radius * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stylized creature sprite
  ctx.save();
  ctx.translate(0, bob);
  if (enemy.enemyId === 'grove-wisp') {
    drawGroveWispBody(ctx, enemy.radius, time);
  } else if (enemy.enemyId === 'moss-bramble') {
    drawMossBrambleBody(ctx, enemy.radius, time);
  } else if (enemy.enemyId === 'lantern-stag') {
    drawLanternStagBody(ctx, enemy.radius, enemy.phaseIndex >= 1, time);
  } else if (enemy.enemyId === 'crypt-shade') {
    drawCryptShadeBody(ctx, enemy.radius, time);
  } else if (enemy.enemyId === 'crypt-warden') {
    drawCryptWardenBody(ctx, enemy.radius, enemy.phaseIndex, time);
  } else if (enemy.enemyId === 'eclipse-archon') {
    drawEclipseArchonBody(ctx, enemy.radius, enemy.phaseIndex, time);
  } else {
    drawFallbackEnemyBody(ctx, enemy.radius, enemy.color);
  }
  ctx.restore();

  // Stun stars (💫 + orbiting golden stars) when parried/stunned
  if (isStunned) {
    const stunY = -enemy.radius - (isBoss ? 14 : 9);
    ctx.font = '13px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('💫', Math.sin(time * 0.012) * 5, stunY);

    ctx.fillStyle = '#fef08a';
    for (let s = 0; s < 3; s++) {
      const a = time * 0.008 + (s * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 14, stunY + Math.sin(a) * 4.5, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Crisp HP bar above head
  const barW = isBoss ? 64 : 42;
  const barH = isBoss ? 7 : 5.5;
  const barY = -enemy.radius - (isBoss ? 29 : 16);
  const hpPct = clamp01(enemy.hp / Math.max(1, enemy.maxHp));

  if (isBoss) {
    // Concise boss nameplate above HP bar
    ctx.font = '700 10.5px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.strokeText(enemy.name, 0, barY - 3);
    ctx.fillStyle = '#fde68a';
    ctx.fillText(enemy.name, 0, barY - 3);
  }

  // Track
  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
  roundRectPath(ctx, -barW / 2 - 1, barY - 1, barW + 2, barH + 2, 4);
  ctx.fill();

  // Fill
  if (hpPct > 0) {
    ctx.fillStyle =
      isBoss && enemy.phaseIndex >= 2
        ? '#c084fc'
        : isBoss && enemy.phaseIndex >= 1
          ? '#f59e0b'
          : '#fb7185';
    roundRectPath(ctx, -barW / 2, barY, Math.max(3, barW * hpPct), barH, 3);
    ctx.fill();
  }

  // Border (golden for miniboss/boss)
  ctx.strokeStyle = isBoss ? '#fbbf24' : 'rgba(226, 232, 240, 0.42)';
  ctx.lineWidth = isBoss ? 1.6 : 1;
  roundRectPath(ctx, -barW / 2 - 1, barY - 1, barW + 2, barH + 2, 4);
  ctx.stroke();

  ctx.restore();
}

function drawGroveWispBody(ctx: CanvasRenderingContext2D, r: number, time: number): void {
  const pulse = 0.78 + 0.22 * Math.sin(time * 0.007);

  // Soft outer cyan spirit glow
  ctx.fillStyle = `rgba(56, 189, 248, ${0.22 * pulse})`;
  ctx.beginPath();
  ctx.arc(0, -2, r + 7, 0, Math.PI * 2);
  ctx.fill();

  // Little floating tail wisps
  const tailSway = Math.sin(time * 0.009) * 2.5;
  ctx.fillStyle = 'rgba(125, 211, 252, 0.72)';
  ctx.beginPath();
  ctx.arc(-5 + tailSway * 0.6, r * 0.45, 4.2, 0, Math.PI * 2);
  ctx.arc(5 - tailSway * 0.5, r * 0.42, 3.6, 0, Math.PI * 2);
  ctx.arc(tailSway, r * 0.62, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Round glowing lantern-spirit body
  ctx.fillStyle = '#0ea5e9';
  ctx.beginPath();
  ctx.arc(0, -2, r * 0.86, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#7dd3fc';
  ctx.beginPath();
  ctx.arc(0, -3, r * 0.64, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.arc(-2, -6, r * 0.34, 0, Math.PI * 2);
  ctx.fill();

  // Expressive eyes
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-4.5, -2.5, 2.2, 0, Math.PI * 2);
  ctx.arc(4.5, -2.5, 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-5.1, -3.2, 0.85, 0, Math.PI * 2);
  ctx.arc(3.9, -3.2, 0.85, 0, Math.PI * 2);
  ctx.fill();

  // Bobbing golden-cyan lantern halo above head
  const haloY = -r - 4 + Math.sin(time * 0.009) * 1.8;
  ctx.strokeStyle = '#bae6fd';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, haloY, 9.5, 3.3, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(Math.cos(time * 0.006) * 9.5, haloY + Math.sin(time * 0.006) * 2.4, 2, 0, Math.PI * 2);
  ctx.fill();
}

function drawMossBrambleBody(ctx: CanvasRenderingContext2D, r: number, time: number): void {
  const leafSway = Math.sin(time * 0.006) * 0.14;

  // Stubby forest feet
  ctx.fillStyle = '#14532d';
  ctx.beginPath();
  ctx.ellipse(-6.5, r * 0.56, 4.5, 2.8, 0, 0, Math.PI * 2);
  ctx.ellipse(6.5, r * 0.56, 4.5, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Leafy outer collar tufts
  ctx.fillStyle = '#16a34a';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2;
    ctx.beginPath();
    ctx.ellipse(
      Math.cos(a) * (r * 0.72),
      -1 + Math.sin(a) * (r * 0.62),
      6.4,
      4.4,
      a,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  // Main round mossy critter body
  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(0, -1, r * 0.82, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Bright mossy highlight
  ctx.fillStyle = '#86efac';
  ctx.beginPath();
  ctx.ellipse(-4, -7, 6.2, 3.6, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // Sprout leaf crown
  ctx.save();
  ctx.translate(0, -r * 0.82);
  ctx.rotate(leafSway);
  ctx.fillStyle = '#4ade80';
  ctx.beginPath();
  ctx.ellipse(-5.5, -2.5, 5.8, 2.8, -0.45, 0, Math.PI * 2);
  ctx.ellipse(5.5, -2.5, 5.8, 2.8, 0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Rosy berry cheeks
  ctx.fillStyle = 'rgba(251, 113, 133, 0.55)';
  ctx.beginPath();
  ctx.arc(-8, 1.5, 2.5, 0, Math.PI * 2);
  ctx.arc(8, 1.5, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Bright sparkling eyes
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-5, -2, 2.4, 0, Math.PI * 2);
  ctx.arc(5, -2, 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(-5.6, -2.8, 0.95, 0, Math.PI * 2);
  ctx.arc(4.4, -2.8, 0.95, 0, Math.PI * 2);
  ctx.fill();
}

function drawLanternStagBody(
  ctx: CanvasRenderingContext2D,
  r: number,
  phaseTwo: boolean,
  time: number
): void {
  const glowPulse = 0.78 + 0.22 * Math.sin(time * 0.008);

  // Hooves
  ctx.fillStyle = '#451a03';
  roundRectPath(ctx, -12, r * 0.36, 7, 8, 3);
  ctx.fill();
  roundRectPath(ctx, 5, r * 0.36, 7, 8, 3);
  ctx.fill();

  // Majestic torso
  ctx.fillStyle = phaseTwo ? '#d97706' : '#b45309';
  ctx.beginPath();
  ctx.ellipse(0, 2, r * 0.86, r * 0.68, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = phaseTwo ? '#fde047' : '#78350f';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Warm cream chest mane
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.ellipse(0, 5, r * 0.46, r * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stag head
  ctx.fillStyle = phaseTwo ? '#f59e0b' : '#d97706';
  ctx.beginPath();
  ctx.arc(0, -10, r * 0.56, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Pointed ears
  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.ellipse(-13, -14, 5.5, 2.8, -0.45, 0, Math.PI * 2);
  ctx.ellipse(13, -14, 5.5, 2.8, 0.45, 0, Math.PI * 2);
  ctx.fill();

  // Branching golden antlers
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  // Left antler
  ctx.moveTo(-6, -20);
  ctx.lineTo(-15, -31);
  ctx.lineTo(-22, -37);
  ctx.moveTo(-14, -29);
  ctx.lineTo(-10, -37);
  // Right antler
  ctx.moveTo(6, -20);
  ctx.lineTo(15, -31);
  ctx.lineTo(22, -37);
  ctx.moveTo(14, -29);
  ctx.lineTo(10, -37);
  ctx.stroke();

  // Glowing hanging lanterns at outer antler tips
  ctx.fillStyle = `rgba(253, 224, 71, ${0.32 * glowPulse})`;
  ctx.beginPath();
  ctx.arc(-22, -31, 7, 0, Math.PI * 2);
  ctx.arc(22, -31, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(-22, -31, 3.2, 0, Math.PI * 2);
  ctx.arc(22, -31, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Floating radiant lantern crown between antlers
  const crownY = -30 + Math.sin(time * 0.007) * 1.5;
  ctx.fillStyle = `rgba(251, 191, 36, ${0.38 * glowPulse})`;
  ctx.beginPath();
  ctx.arc(0, crownY, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.arc(0, crownY, 4.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Expressive glowing eyes & dark snout
  ctx.fillStyle = phaseTwo ? '#fef08a' : '#0f172a';
  ctx.beginPath();
  ctx.arc(-5.5, -10.5, 2.4, 0, Math.PI * 2);
  ctx.arc(5.5, -10.5, 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-6.1, -11.2, 0.9, 0, Math.PI * 2);
  ctx.arc(4.9, -11.2, 0.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#451a03';
  ctx.beginPath();
  ctx.ellipse(0, -5.5, 3, 2, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawCryptShadeBody(ctx: CanvasRenderingContext2D, r: number, time: number): void {
  const pulse = 0.76 + 0.24 * Math.sin(time * 0.0075);
  const sway = Math.sin(time * 0.009) * 3;
  const sway2 = Math.cos(time * 0.0075) * 2.2;

  // Soft spectral indigo aura
  ctx.fillStyle = `rgba(129, 140, 248, ${0.22 * pulse})`;
  ctx.beginPath();
  ctx.arc(0, -2, r + 7, 0, Math.PI * 2);
  ctx.fill();

  // Ragged fluttering spectral cloak tail
  ctx.fillStyle = '#1e1b4b';
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, 1);
  ctx.quadraticCurveTo(-r * 0.78 + sway * 0.4, r * 0.55, -r * 0.55 + sway, r * 0.92);
  ctx.lineTo(-r * 0.18 + sway2 * 0.6, r * 0.58);
  ctx.lineTo(sway * 0.85, r * 1.02);
  ctx.lineTo(r * 0.24 - sway2 * 0.5, r * 0.56);
  ctx.lineTo(r * 0.58 + sway * 0.7, r * 0.88);
  ctx.quadraticCurveTo(r * 0.78 + sway * 0.3, r * 0.5, r * 0.72, 1);
  ctx.closePath();
  ctx.fill();

  // Hooded indigo cloak body
  ctx.fillStyle = '#312e81';
  ctx.beginPath();
  ctx.moveTo(-r * 0.78, 3);
  ctx.quadraticCurveTo(-r * 0.82, -r * 0.68, 0, -r * 1.02);
  ctx.quadraticCurveTo(r * 0.82, -r * 0.68, r * 0.78, 3);
  ctx.quadraticCurveTo(0, r * 0.42, -r * 0.78, 3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = `rgba(165, 180, 252, ${0.62 * pulse})`;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Ethereal shoulder highlight fold
  ctx.fillStyle = 'rgba(99, 102, 241, 0.48)';
  ctx.beginPath();
  ctx.ellipse(-3, -6, r * 0.35, r * 0.46, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Deep shadow hood face recess
  ctx.fillStyle = '#090d1f';
  ctx.beginPath();
  ctx.ellipse(0, -4.5, r * 0.45, r * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glowing spectral cyan-lavender eyes
  ctx.fillStyle = `rgba(56, 189, 248, ${0.42 * pulse})`;
  ctx.beginPath();
  ctx.arc(-4.6, -4.8, 4.2, 0, Math.PI * 2);
  ctx.arc(4.6, -4.8, 4.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.ellipse(-4.6, -4.8, 2.3, 1.5, -0.2, 0, Math.PI * 2);
  ctx.ellipse(4.6, -4.8, 2.3, 1.5, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // Tiny drifting spectral ember beside hood
  const orbA = time * 0.0048;
  ctx.fillStyle = `rgba(199, 210, 254, ${0.75 * pulse})`;
  ctx.beginPath();
  ctx.arc(Math.cos(orbA) * (r * 0.9), -5 + Math.sin(orbA) * 5, 2.1, 0, Math.PI * 2);
  ctx.fill();
}

function drawCryptWardenBody(
  ctx: CanvasRenderingContext2D,
  r: number,
  phaseIndex: number,
  time: number
): void {
  const p2 = phaseIndex >= 1;
  const p3 = phaseIndex >= 2;
  const pulse = 0.76 + 0.24 * Math.sin(time * (p3 ? 0.012 : 0.0075));
  const coreColor = p3 ? '#fde047' : '#38bdf8';
  const coreGlow = p3 ? `rgba(250, 204, 21, ${0.42 * pulse})` : `rgba(56, 189, 248, ${0.38 * pulse})`;

  // Heavy stone greaves
  ctx.fillStyle = '#1e293b';
  roundRectPath(ctx, -14, r * 0.34, 9.5, 9.5, 3);
  ctx.fill();
  roundRectPath(ctx, 4.5, r * 0.34, 9.5, 9.5, 3);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Broad armored sapphire-slate stone torso
  ctx.fillStyle = '#334155';
  roundRectPath(ctx, -r * 0.76, -r * 0.36, r * 1.52, r * 0.9, 8);
  ctx.fill();
  ctx.strokeStyle = p3 ? '#fde047' : p2 ? '#38bdf8' : '#64748b';
  ctx.lineWidth = p2 ? 2.2 : 1.8;
  ctx.stroke();

  // Layered chest stone plates
  ctx.fillStyle = '#1e293b';
  roundRectPath(ctx, -r * 0.56, -r * 0.24, r * 1.12, r * 0.66, 6);
  ctx.fill();

  // Massive carved stone shoulder pauldrons with sapphire trim
  for (let side = -1; side <= 1; side += 2) {
    ctx.save();
    ctx.translate(side * (r * 0.78), -r * 0.22);
    ctx.rotate(side * 0.18);
    ctx.fillStyle = '#475569';
    roundRectPath(ctx, -9.5, -8.5, 19, 17, 5);
    ctx.fill();
    ctx.strokeStyle = p3 ? '#facc15' : '#38bdf8';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Engraved pauldron rune stripe
    ctx.fillStyle = p2 ? coreColor : 'rgba(125, 211, 252, 0.7)';
    roundRectPath(ctx, -5, -2, 10, 3.5, 1.5);
    ctx.fill();
    ctx.restore();
  }

  // Hollow chest cavity housing the floating lantern core
  const coreBob = Math.sin(time * 0.008) * 1.6;
  ctx.fillStyle = '#090f1c';
  ctx.beginPath();
  ctx.arc(0, 2, 9.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = coreGlow;
  ctx.beginPath();
  ctx.arc(0, 2 + coreBob, 11.5 + (p2 ? 2.5 : 0), 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.moveTo(0, -5 + coreBob);
  ctx.lineTo(5.8, 2 + coreBob);
  ctx.lineTo(0, 9 + coreBob);
  ctx.lineTo(-5.8, 2 + coreBob);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 2 + coreBob, 2.6, 0, Math.PI * 2);
  ctx.fill();

  // Stoic horned stone sentinel helm
  ctx.fillStyle = '#475569';
  roundRectPath(ctx, -11.5, -r * 0.94, 23, 17, 5.5);
  ctx.fill();
  ctx.strokeStyle = p2 ? coreColor : '#94a3b8';
  ctx.lineWidth = 1.7;
  ctx.stroke();

  // Twin carved stone crest fins
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.moveTo(-9, -r * 0.9);
  ctx.lineTo(-14, -r * 1.24);
  ctx.lineTo(-4, -r * 0.95);
  ctx.closePath();
  ctx.moveTo(9, -r * 0.9);
  ctx.lineTo(14, -r * 1.24);
  ctx.lineTo(4, -r * 0.95);
  ctx.closePath();
  ctx.fill();

  // Glowing visor slit
  ctx.fillStyle = '#0f172a';
  roundRectPath(ctx, -8.5, -r * 0.66, 17, 5, 2.2);
  ctx.fill();
  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.arc(-4.2, -r * 0.57, 2.1, 0, Math.PI * 2);
  ctx.arc(4.2, -r * 0.57, 2.1, 0, Math.PI * 2);
  ctx.fill();

  // Orbiting rune shards above helm in phase 2 & 3
  if (p2) {
    const shardCount = p3 ? 4 : 2;
    const crownY = -r * 1.18;
    for (let i = 0; i < shardCount; i++) {
      const a = time * (p3 ? 0.0055 : 0.0038) + (i * Math.PI * 2) / shardCount;
      const sx = Math.cos(a) * 16;
      const sy = crownY + Math.sin(a) * 4.5;
      ctx.fillStyle = p3 && i % 2 === 0 ? '#fef08a' : '#7dd3fc';
      ctx.beginPath();
      ctx.moveTo(sx, sy - 3.6);
      ctx.lineTo(sx + 2.6, sy);
      ctx.lineTo(sx, sy + 3.6);
      ctx.lineTo(sx - 2.6, sy);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawEclipseArchonBody(
  ctx: CanvasRenderingContext2D,
  r: number,
  phaseIndex: number,
  time: number
): void {
  const p2 = phaseIndex >= 1;
  const p3 = phaseIndex >= 2;
  const pulse = 0.78 + 0.22 * Math.sin(time * (p3 ? 0.012 : 0.0075));
  const robeSway = Math.sin(time * 0.0055) * 2.4;

  // Orbiting eclipse crescent halo behind crown
  const haloY = -r * 0.92;
  ctx.save();
  ctx.translate(0, haloY);

  // Outer golden corona glow
  ctx.fillStyle = `rgba(250, 204, 21, ${(p3 ? 0.34 : 0.24) * pulse})`;
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, Math.PI * 2);
  ctx.fill();

  // Golden eclipse ring
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, 13.5, 0, Math.PI * 2);
  ctx.stroke();

  // Dark eclipsed moon core with glowing golden crescent edge
  ctx.fillStyle = '#1e1038';
  ctx.beginPath();
  ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  const crescentRot = time * 0.0014;
  ctx.beginPath();
  ctx.arc(0, 0, 10.5, crescentRot - 0.95, crescentRot + 0.95);
  ctx.stroke();
  ctx.restore();

  // Twin celestial mantle wings
  ctx.fillStyle = '#4c1d95';
  ctx.beginPath();
  ctx.moveTo(-6, -6);
  ctx.quadraticCurveTo(-r * 1.15, -r * 0.45, -r * 0.96, r * 0.34 + robeSway * 0.4);
  ctx.quadraticCurveTo(-r * 0.52, r * 0.12, -8, 8);
  ctx.closePath();
  ctx.moveTo(6, -6);
  ctx.quadraticCurveTo(r * 1.15, -r * 0.45, r * 0.96, r * 0.34 - robeSway * 0.4);
  ctx.quadraticCurveTo(r * 0.52, r * 0.12, 8, 8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Flowing regal violet-and-gold levitating robe
  ctx.fillStyle = '#2e1065';
  ctx.beginPath();
  ctx.moveTo(-13, -10);
  ctx.lineTo(13, -10);
  ctx.quadraticCurveTo(17, 6, 10 + robeSway * 0.6, r * 0.62);
  ctx.lineTo(robeSway, r * 0.88);
  ctx.lineTo(-10 + robeSway * 0.6, r * 0.62);
  ctx.quadraticCurveTo(-17, 6, -13, -10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = p2 ? '#fde047' : '#c084fc';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Golden ceremonial stole & chest starlight sigil
  ctx.fillStyle = '#7e22ce';
  ctx.beginPath();
  ctx.moveTo(-7, -10);
  ctx.lineTo(7, -10);
  ctx.lineTo(4.5, r * 0.48);
  ctx.lineTo(0, r * 0.64);
  ctx.lineTo(-4.5, r * 0.48);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Glowing golden core diamond on chest
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.moveTo(0, -4.5);
  ctx.lineTo(4.2, 1);
  ctx.lineTo(0, 6.5);
  ctx.lineTo(-4.2, 1);
  ctx.closePath();
  ctx.fill();

  // Regal head & obsidian-violet visage
  ctx.fillStyle = '#1e1b4b';
  ctx.beginPath();
  ctx.arc(0, -14, 10.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Golden twin-horned crown tiara
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(-9.5, -18);
  ctx.lineTo(-12.5, -28);
  ctx.lineTo(-4, -22.5);
  ctx.lineTo(0, -29.5);
  ctx.lineTo(4, -22.5);
  ctx.lineTo(12.5, -28);
  ctx.lineTo(9.5, -18);
  ctx.closePath();
  ctx.fill();

  // Radiant golden starlight eyes
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.ellipse(-4, -13.5, 2.5, 1.4, -0.15, 0, Math.PI * 2);
  ctx.ellipse(4, -13.5, 2.5, 1.4, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Orbiting starlight motes
  const moteCount = p3 ? 6 : 4;
  const orbitSpeed = p3 ? 0.0046 : p2 ? 0.0036 : 0.0028;
  for (let i = 0; i < moteCount; i++) {
    const a = time * orbitSpeed + (i * Math.PI * 2) / moteCount;
    const mx = Math.cos(a) * (r * 1.12);
    const my = -4 + Math.sin(a) * (r * 0.48);
    const ms = i % 2 === 0 ? 3.8 : 2.6;
    ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#e9d5ff';
    ctx.beginPath();
    ctx.moveTo(mx, my - ms);
    ctx.lineTo(mx + ms * 0.45, my - ms * 0.45);
    ctx.lineTo(mx + ms, my);
    ctx.lineTo(mx + ms * 0.45, my + ms * 0.45);
    ctx.lineTo(mx, my + ms);
    ctx.lineTo(mx - ms * 0.45, my + ms * 0.45);
    ctx.lineTo(mx - ms, my);
    ctx.lineTo(mx - ms * 0.45, my - ms * 0.45);
    ctx.closePath();
    ctx.fill();
  }
}

function drawFallbackEnemyBody(ctx: CanvasRenderingContext2D, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, -1, r * 0.82, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-4.5, -2.5, 2.1, 0, Math.PI * 2);
  ctx.arc(4.5, -2.5, 2.1, 0, Math.PI * 2);
  ctx.fill();
}

// === PLAYER COMBAT OVERLAY ===

function drawPlayerCombatOverlay(
  ctx: CanvasRenderingContext2D,
  player: CombatPlayerState,
  x: number,
  y: number,
  time: number,
  wallNow: number
): void {
  ctx.save();
  ctx.translate(x, y);

  // Golden parry shield dome
  if (player.parryUntil > wallNow) {
    const pulse = 0.8 + 0.2 * Math.sin(time * 0.018);
    ctx.fillStyle = `rgba(250, 204, 21, ${0.18 * pulse})`;
    ctx.beginPath();
    ctx.arc(0, -4, 24, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(253, 224, 71, ${0.9 * pulse})`;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Specular highlight crescent on upper-left of dome
    ctx.strokeStyle = 'rgba(255, 251, 235, 0.82)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, -4, 20, Math.PI * 1.12, Math.PI * 1.48);
    ctx.stroke();
  }

  // Compact HP bar + cyan shield segment tucked cleanly below feet (above nameplate)
  const barW = 40;
  const barH = 5;
  const barX = -barW / 2;
  const barY = 12;
  const maxHp = Math.max(1, player.maxHp);
  const hpPct = clamp01(player.hp / maxHp);
  const shieldPct = clamp01(player.shield / maxHp);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  roundRectPath(ctx, barX - 1, barY - 1, barW + 2, barH + 2, 3.5);
  ctx.fill();

  if (hpPct > 0) {
    ctx.fillStyle = hpPct > 0.5 ? '#34d399' : hpPct > 0.25 ? '#fbbf24' : '#fb7185';
    roundRectPath(ctx, barX, barY, Math.max(2.5, barW * hpPct), barH, 2.5);
    ctx.fill();
  }

  if (shieldPct > 0) {
    const sw = Math.max(3, Math.min(barW, barW * shieldPct));
    const sx = hpPct + shieldPct <= 1 ? barX + barW * hpPct : barX + barW - sw;
    ctx.fillStyle = '#38bdf8';
    roundRectPath(ctx, sx, barY, sw, barH, 2.5);
    ctx.fill();

    ctx.fillStyle = 'rgba(224, 242, 254, 0.7)';
    ctx.fillRect(sx + 1, barY + 0.6, Math.max(1, sw - 2), 1.2);
  }

  ctx.strokeStyle = player.shield > 0 ? 'rgba(125, 211, 252, 0.72)' : 'rgba(226, 232, 240, 0.34)';
  ctx.lineWidth = 1;
  roundRectPath(ctx, barX - 1, barY - 1, barW + 2, barH + 2, 3.5);
  ctx.stroke();

  // Fainted swirling dizzy stars (★) + Dizzy micro-tag
  if (player.fainted) {
    const orbitY = -31;
    ctx.font = '800 11px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) {
      const a = time * 0.0055 + (i * Math.PI * 2) / 3;
      const sx = Math.cos(a) * 14;
      const sy = orbitY + Math.sin(a) * 4.2;
      ctx.fillStyle = i === 0 ? '#fde047' : i === 1 ? '#fbbf24' : '#fef08a';
      ctx.fillText('★', sx, sy);
    }

    const tagW = 38;
    const tagH = 16;
    const tagY = -47;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    roundRectPath(ctx, -tagW / 2, tagY, tagW, tagH, 8);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.font = '700 9.5px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Dizzy', 0, tagY + tagH / 2 + 0.5);
  }

  ctx.restore();
}

// === COMBAT VFX & FLOATING TEXT ===

function drawCastVfx(
  ctx: CanvasRenderingContext2D,
  ev: CombatVfxEvent,
  t: number,
  time: number,
  weaponTrailColor?: string | null
): void {
  const visual = ev.visual ?? 'warmth-pulse';
  const radius = ev.radius ?? 96;
  const angle = ev.aimAngleRad ?? 0;
  const easeOut = 1 - (1 - t) * (1 - t);
  const isEnemyCast = visual.startsWith('enemy-');
  const prestigeTrail = !isEnemyCast ? (weaponTrailColor ?? null) : null;

  ctx.save();

  if (visual === 'solar-slash' || visual === 'ember-wisps') {
    if (t < 0.62) {
      const st = t / 0.62;
      const alpha = 1 - st;
      const sweep = visual === 'solar-slash' ? 1.15 : 0.92;
      const r = radius * (0.72 + 0.3 * st);
      const primary = visual === 'solar-slash' ? '#fbbf24' : '#fb923c';
      const core = visual === 'solar-slash' ? '#fef9c3' : '#ffedd5';
      const trailAccent = prestigeTrail ?? ev.color ?? null;

      ctx.translate(ev.x, ev.y);
      ctx.rotate(angle);
      ctx.lineCap = 'round';

      if (trailAccent) {
        ctx.globalAlpha = alpha * 0.38;
        ctx.strokeStyle = trailAccent;
        ctx.lineWidth = 20 * (1 - st * 0.5);
        ctx.beginPath();
        ctx.arc(0, 0, r + 3, -sweep * 1.05, sweep * 1.05);
        ctx.stroke();
      }

      ctx.globalAlpha = alpha * 0.45;
      ctx.strokeStyle = primary;
      ctx.lineWidth = 14 * (1 - st * 0.55);
      ctx.beginPath();
      ctx.arc(0, 0, r, -sweep, sweep);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.95;
      ctx.strokeStyle = core;
      ctx.lineWidth = 4.5 * (1 - st * 0.4);
      ctx.beginPath();
      ctx.arc(0, 0, r + 2, -sweep * 0.88, sweep * 0.88);
      ctx.stroke();

      if (trailAccent) {
        ctx.globalAlpha = alpha * 0.92;
        ctx.fillStyle = trailAccent;
        for (let i = 0; i < 3; i++) {
          const sa = -sweep * 0.72 + i * sweep * 0.72 + st * 0.25;
          ctx.beginPath();
          ctx.arc(Math.cos(sa) * (r + 5), Math.sin(sa) * (r + 5), 2.8 * (1 - st * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (visual === 'whirlwind') {
    if (t < 0.72) {
      const wt = t / 0.72;
      const alpha = 1 - wt;
      const r = radius * (0.65 + 0.38 * wt);
      const trailAccent = prestigeTrail ?? ev.color ?? null;
      ctx.translate(ev.x, ev.y);
      ctx.rotate(time * 0.016 + wt * Math.PI * 2.5);
      ctx.lineCap = 'round';

      ctx.globalAlpha = alpha * 0.24;
      ctx.fillStyle = trailAccent ?? '#fbbf24';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 3; i++) {
        const start = (i * Math.PI * 2) / 3;
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = i % 2 === 0 ? '#fde047' : '#f59e0b';
        ctx.lineWidth = 5 * (1 - wt * 0.45);
        ctx.beginPath();
        ctx.arc(0, 0, r, start, start + 1.3);
        ctx.stroke();

        if (trailAccent) {
          ctx.globalAlpha = alpha * 0.82;
          ctx.strokeStyle = trailAccent;
          ctx.lineWidth = 2.6 * (1 - wt * 0.4);
          ctx.beginPath();
          ctx.arc(0, 0, r + 5, start + 0.2, start + 1.15);
          ctx.stroke();
        }
      }
    }
  } else if (
    visual === 'comet-beam' ||
    visual === 'star-bolt' ||
    visual === 'solar-wave' ||
    visual === 'enemy-line'
  ) {
    if (t < 0.65) {
      const bt = t / 0.65;
      const alpha = 1 - bt;
      const beamColor =
        visual === 'solar-wave'
          ? '#fbbf24'
          : visual === 'enemy-line'
            ? '#fb7185'
            : visual === 'comet-beam'
              ? '#38bdf8'
              : '#7dd3fc';
      const coreColor =
        visual === 'solar-wave'
          ? '#fef9c3'
          : visual === 'enemy-line'
            ? '#ffe4e6'
            : '#f0f9ff';
      const halfW = (visual === 'star-bolt' ? 9 : 14) * (1 - bt * 0.6);
      const trailAccent = !isEnemyCast ? (prestigeTrail ?? ev.color ?? null) : null;

      ctx.translate(ev.x, ev.y);
      ctx.rotate(angle);

      if (trailAccent) {
        ctx.globalAlpha = alpha * 0.34;
        ctx.fillStyle = trailAccent;
        roundRectPath(ctx, 0, -halfW * 2.0, radius, halfW * 4.0, halfW * 1.4);
        ctx.fill();
      }

      ctx.globalAlpha = alpha * 0.42;
      ctx.fillStyle = beamColor;
      roundRectPath(ctx, 0, -halfW * 1.45, radius, halfW * 2.9, halfW);
      ctx.fill();

      ctx.globalAlpha = alpha * 0.94;
      ctx.fillStyle = coreColor;
      roundRectPath(ctx, 0, -halfW * 0.55, radius, halfW * 1.1, halfW * 0.5);
      ctx.fill();

      if (trailAccent) {
        ctx.globalAlpha = alpha * 0.88;
        ctx.fillStyle = trailAccent;
        for (let i = 0; i < 3; i++) {
          const bx = radius * (0.24 + i * 0.28);
          const by = (i % 2 === 0 ? -1 : 1) * (halfW * 1.15);
          ctx.beginPath();
          ctx.arc(bx, by, 2.4 * (1 - bt * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (visual === 'enemy-cone') {
    if (t < 0.6) {
      const ct = t / 0.6;
      const alpha = 1 - ct;
      ctx.translate(ev.x, ev.y);
      ctx.rotate(angle);
      ctx.globalAlpha = alpha * 0.45;
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radius * (0.7 + 0.3 * ct), -0.85, 0.85);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Expanding colored ring (warmth-pulse, breeze-aura, revival-light, briar-snare, starfall, parry-ward, enemy-ring, enemy-circle)
    const alpha = 1 - t;
    const r = radius * (0.28 + 0.72 * easeOut);
    const ringColor =
      ev.color ??
      (visual === 'warmth-pulse'
        ? '#34d399'
        : visual === 'breeze-aura'
          ? '#6ee7b7'
          : visual === 'revival-light' || visual === 'parry-ward'
            ? '#fbbf24'
            : visual === 'briar-snare'
              ? '#4ade80'
              : visual === 'starfall'
                ? '#a855f7'
                : '#fb7185');

    ctx.globalAlpha = alpha * 0.18;
    ctx.fillStyle = ringColor;
    ctx.beginPath();
    ctx.arc(ev.x, ev.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = alpha * 0.92;
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 3.2 * (1 - t * 0.5);
    ctx.beginPath();
    ctx.arc(ev.x, ev.y, r, 0, Math.PI * 2);
    ctx.stroke();

    if (prestigeTrail) {
      ctx.globalAlpha = alpha * 0.65;
      ctx.strokeStyle = prestigeTrail;
      ctx.lineWidth = 1.8 * (1 - t * 0.4);
      ctx.beginPath();
      ctx.arc(ev.x, ev.y, r + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Inner sparkle ring accent for revival-light, starfall, or prestige weapon trail
    if (visual === 'revival-light' || visual === 'starfall' || prestigeTrail) {
      ctx.fillStyle = prestigeTrail ?? (visual === 'revival-light' ? '#fef08a' : '#e0f2fe');
      ctx.globalAlpha = alpha * 0.95;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + t * 1.4;
        ctx.beginPath();
        ctx.arc(ev.x + Math.cos(a) * r * 0.78, ev.y + Math.sin(a) * r * 0.78, 2.8 * (1 - t * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

function drawFloatingCombatText(
  ctx: CanvasRenderingContext2D,
  ev: CombatVfxEvent,
  t: number
): void {
  let text = ev.label;
  let color = ev.color;

  if (!text) {
    if (ev.kind === 'damage') {
      text = ev.value !== undefined ? `-${Math.round(ev.value)}` : '';
    } else if (ev.kind === 'heal') {
      text = ev.value !== undefined ? `+${Math.round(ev.value)}` : '';
    } else if (ev.kind === 'shield') {
      text = ev.value !== undefined ? `+${Math.round(ev.value)}` : '';
    } else if (ev.kind === 'parry') {
      text = 'PARRY!';
    } else if (ev.kind === 'dodge') {
      text = 'DODGE';
    } else if (ev.kind === 'revive') {
      text = 'REVIVED!';
    }
  }
  if (!text) return;

  if (!color) {
    if (ev.kind === 'damage') color = '#fb7185';
    else if (ev.kind === 'heal') color = '#34d399';
    else if (ev.kind === 'shield' || ev.kind === 'dodge') color = '#38bdf8';
    else if (ev.kind === 'parry') color = '#facc15';
    else color = '#fbbf24';
  }

  const easeOut = 1 - (1 - t) * (1 - t);
  const alpha = t < 0.65 ? 1 : (1 - t) / 0.35;
  const scale = t < 0.14 ? 0.7 + (t / 0.14) * 0.42 : 1.05 - t * 0.12;
  const isCallout = ev.kind === 'parry' || ev.kind === 'dodge' || ev.kind === 'revive';

  ctx.save();
  ctx.globalAlpha = clamp01(alpha);
  ctx.translate(ev.x, ev.y - 24 - easeOut * 36);
  ctx.scale(scale, scale);

  ctx.font = isCallout
    ? '800 13.5px "Plus Jakarta Sans", system-ui, sans-serif'
    : '800 13px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.lineWidth = 3.2;
  ctx.lineJoin = 'round';
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
