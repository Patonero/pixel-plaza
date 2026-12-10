import { PLAZA_ZONES, WORLD_HEIGHT, WORLD_WIDTH } from '@shared/world';

interface Petal {
  x: number;
  y: number;
  speedX: number;
  speedY: number;
  size: number;
  phase: number;
}

const SAKURA_PETALS: Petal[] = Array.from({ length: 18 }, (_, i) => ({
  x: 780 + ((i * 73) % 360),
  y: 60 + ((i * 59) % 270),
  speedX: 0.014 + (i % 4) * 0.004,
  speedY: 0.01 + (i % 3) * 0.004,
  size: 3 + (i % 3),
  phase: i * 1.1,
}));

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawPlazaGround(
  ctx: CanvasRenderingContext2D,
  time: number
): void {
  // Base sunlit meadow grass
  const grassGrad = ctx.createLinearGradient(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  grassGrad.addColorStop(0, '#86c67c');
  grassGrad.addColorStop(0.5, '#78bc70');
  grassGrad.addColorStop(1, '#6cb068');
  ctx.fillStyle = grassGrad;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Subtle tileable lawn dots/blades for depth
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  for (let gx = 40; gx < WORLD_WIDTH; gx += 64) {
    for (let gy = 40; gy < WORLD_HEIGHT; gy += 64) {
      const offset = ((gx + gy) % 128) * 0.12;
      ctx.beginPath();
      ctx.arc(gx + offset, gy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Border hedge frame around the plaza
  ctx.strokeStyle = '#3f7a44';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, WORLD_WIDTH - 22, WORLD_HEIGHT - 22);
  ctx.strokeStyle = '#539954';
  ctx.lineWidth = 8;
  ctx.strokeRect(20, 20, WORLD_WIDTH - 40, WORLD_HEIGHT - 40);

  // Warm flagstone paths connecting zones to central square
  ctx.save();
  ctx.strokeStyle = '#e5dcc5';
  ctx.lineCap = 'round';
  ctx.lineWidth = 66;
  ctx.beginPath();
  // Cross paths
  ctx.moveTo(260, 210);
  ctx.lineTo(600, 400);
  ctx.lineTo(940, 210);
  ctx.moveTo(260, 610);
  ctx.lineTo(600, 400);
  ctx.lineTo(940, 610);
  ctx.stroke();

  // Inner cobble path highlight
  ctx.strokeStyle = '#f1ead7';
  ctx.lineWidth = 54;
  ctx.stroke();
  ctx.restore();

  // Central cobblestone plaza circle
  ctx.fillStyle = '#ddd3ba';
  ctx.beginPath();
  ctx.arc(600, 400, 175, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#efe7d2';
  ctx.beginPath();
  ctx.arc(600, 400, 162, 0, Math.PI * 2);
  ctx.fill();

  // Subtle decorative stone ring
  ctx.strokeStyle = 'rgba(148, 127, 94, 0.25)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  ctx.arc(600, 400, 132, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // === ZONE 1: CAFÉ TERRACE (top-left) ===
  drawCafeTerrace(ctx, time);

  // === ZONE 2: SAKURA PARK (top-right) ===
  drawSakuraPark(ctx, time);

  // === ZONE 3: CAMPFIRE CIRCLE (bottom-left) ===
  drawCampfireCircle(ctx, time);

  // === ZONE 4: ARCADE NOOK (bottom-right) ===
  drawArcadeNook(ctx, time);

  // === ZONE 5: SUNBEAM FOUNTAIN (center) ===
  drawFountain(ctx, time);

  // Subtle scannable zone plaques (Krug: instant orientation without clutter)
  ctx.save();
  ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const zone of PLAZA_ZONES) {
    const labelX = zone.x + zone.width / 2;
    const labelY = zone.id === 'fountain' ? zone.y + zone.height + 16 : zone.y + zone.height - 14;
    const w = ctx.measureText(zone.label).width + 20;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
    roundedRect(ctx, labelX - w / 2, labelY - 10, w, 20, 10);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.fillText(zone.label, labelX, labelY + 0.5);
  }
  ctx.restore();
}

export function drawPlazaForegroundEffects(
  ctx: CanvasRenderingContext2D,
  time: number
): void {
  // Drifting sakura petals in the breeze
  ctx.save();
  for (const petal of SAKURA_PETALS) {
    const px =
      760 + ((petal.x - 760 + time * petal.speedX + Math.sin(time * 0.002 + petal.phase) * 14) % 410);
    const py = 50 + ((petal.y - 50 + time * petal.speedY) % 290);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(time * 0.002 + petal.phase);
    ctx.fillStyle = 'rgba(251, 207, 232, 0.85)';
    ctx.beginPath();
    ctx.ellipse(0, 0, petal.size, petal.size * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawFountain(ctx: CanvasRenderingContext2D, time: number): void {
  const cx = 600;
  const cy = 400;

  // Outer shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.beginPath();
  ctx.arc(cx, cy + 5, 62, 0, Math.PI * 2);
  ctx.fill();

  // Stone rim
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.arc(cx, cy, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Sparkling pool water
  const waterGrad = ctx.createRadialGradient(cx - 10, cy - 10, 8, cx, cy, 48);
  waterGrad.addColorStop(0, '#7dd3fc');
  waterGrad.addColorStop(1, '#0284c7');
  ctx.fillStyle = waterGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 47, 0, Math.PI * 2);
  ctx.fill();

  // Animated water ripples
  const ripple1 = ((time * 0.028) % 34) + 10;
  const ripple2 = (((time * 0.028) + 17) % 34) + 10;
  for (const r of [ripple1, ripple2]) {
    const alpha = Math.max(0, 1 - (r - 10) / 34) * 0.55;
    ctx.strokeStyle = `rgba(224, 242, 254, ${alpha})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Center pedestal & water spout
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(cx, cy, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#bae6fd';
  const pulse = 5 + Math.sin(time * 0.009) * 2;
  ctx.beginPath();
  ctx.arc(cx, cy, pulse, 0, Math.PI * 2);
  ctx.fill();
}

function drawCafeTerrace(ctx: CanvasRenderingContext2D, time: number): void {
  // Warm wooden patio deck
  ctx.fillStyle = '#c89d72';
  roundedRect(ctx, 90, 75, 310, 200, 18);
  ctx.fill();
  ctx.strokeStyle = '#9a6f47';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Deck plank lines
  ctx.strokeStyle = 'rgba(120, 76, 36, 0.2)';
  ctx.lineWidth = 1.2;
  for (let py = 95; py < 270; py += 18) {
    ctx.beginPath();
    ctx.moveTo(96, py);
    ctx.lineTo(394, py);
    ctx.stroke();
  }

  // Café counter
  ctx.fillStyle = '#78350f';
  roundedRect(ctx, 118, 95, 175, 52, 8);
  ctx.fill();

  // Striped rose & cream awning on top of counter
  const stripeW = 19.4;
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#fb7185' : '#fff1f2';
    ctx.fillRect(118 + i * stripeW, 95, stripeW, 24);
  }
  ctx.strokeStyle = '#881337';
  ctx.lineWidth = 1.5;
  roundedRect(ctx, 118, 95, 175, 52, 8);
  ctx.stroke();

  // Warm fairy lights along awning
  for (let i = 0; i < 7; i++) {
    const glow = 0.65 + 0.35 * Math.sin(time * 0.005 + i);
    ctx.fillStyle = `rgba(254, 240, 138, ${glow})`;
    ctx.beginPath();
    ctx.arc(132 + i * 24, 121, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Two bistro tables with coffee cups
  for (const table of [
    { x: 335, y: 175 },
    { x: 245, y: 225 },
  ]) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.arc(table.x, table.y + 4, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fff7ed';
    ctx.beginPath();
    ctx.arc(table.x, table.y, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Coffee mug
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(table.x - 5, table.y - 3, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.arc(table.x - 5, table.y - 3, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSakuraPark(ctx: CanvasRenderingContext2D, time: number): void {
  // Soft park clearing
  ctx.fillStyle = 'rgba(187, 247, 208, 0.32)';
  roundedRect(ctx, 800, 75, 310, 210, 24);
  ctx.fill();

  // Cozy wooden park bench (walk-around decoration)
  ctx.fillStyle = '#92400e';
  roundedRect(ctx, 912, 165, 76, 18, 5);
  ctx.fill();
  ctx.fillStyle = '#b45309';
  roundedRect(ctx, 914, 160, 72, 7, 3);
  ctx.fill();

  // Blossoming sakura trees
  const trees = [
    { x: 855, y: 145, r: 34 },
    { x: 1035, y: 135, r: 36 },
    { x: 1050, y: 245, r: 31 },
  ];

  for (const tree of trees) {
    const sway = Math.sin(time * 0.002 + tree.x) * 2;
    // Tree shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.ellipse(tree.x, tree.y + 16, tree.r * 0.9, tree.r * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();

    // Trunk
    ctx.fillStyle = '#6b4226';
    roundedRect(ctx, tree.x - 7, tree.y - 4, 14, 22, 4);
    ctx.fill();

    // Canopy puffs
    ctx.fillStyle = '#f9a8d4';
    ctx.beginPath();
    ctx.arc(tree.x + sway, tree.y - 14, tree.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fbcfe8';
    ctx.beginPath();
    ctx.arc(tree.x - 10 + sway, tree.y - 20, tree.r * 0.65, 0, Math.PI * 2);
    ctx.arc(tree.x + 12 + sway, tree.y - 10, tree.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCampfireCircle(ctx: CanvasRenderingContext2D, time: number): void {
  const cx = 255;
  const cy = 620;

  // Gravel clearing
  ctx.fillStyle = '#c4b59b';
  ctx.beginPath();
  ctx.arc(cx, cy, 98, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d6c8b0';
  ctx.beginPath();
  ctx.arc(cx, cy, 86, 0, Math.PI * 2);
  ctx.fill();

  // Warm ambient fire glow
  const flicker = 0.85 + Math.sin(time * 0.015) * 0.15;
  const glowGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 95);
  glowGrad.addColorStop(0, `rgba(251, 146, 60, ${0.42 * flicker})`);
  glowGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.fillStyle = glowGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 95, 0, Math.PI * 2);
  ctx.fill();

  // Sitting logs around campfire
  const logs = [
    { x: cx - 64, y: cy - 10, rot: -1.35 },
    { x: cx + 64, y: cy - 8, rot: 1.35 },
    { x: cx, y: cy + 64, rot: 0 },
  ];
  for (const log of logs) {
    ctx.save();
    ctx.translate(log.x, log.y);
    ctx.rotate(log.rot);
    ctx.fillStyle = '#78350f';
    roundedRect(ctx, -26, -8, 52, 16, 7);
    ctx.fill();
    ctx.fillStyle = '#a16207';
    roundedRect(ctx, -23, -5, 46, 5, 3);
    ctx.fill();
    ctx.restore();
  }

  // Stone fire ring
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    ctx.fillStyle = i % 2 === 0 ? '#64748b' : '#94a3b8';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(angle) * 26, cy + Math.sin(angle) * 26, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crossed logs in fire
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 14, cy - 10);
  ctx.lineTo(cx + 14, cy + 10);
  ctx.moveTo(cx + 14, cy - 10);
  ctx.lineTo(cx - 14, cy + 10);
  ctx.stroke();

  // Flickering flame layers
  const flameH = 22 + Math.sin(time * 0.018) * 4;
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.ellipse(cx, cy - 4, 13, flameH * 0.65, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.ellipse(cx, cy - 2, 7.5, flameH * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawArcadeNook(ctx: CanvasRenderingContext2D, time: number): void {
  // Synth-carpeted patio
  ctx.fillStyle = '#312e81';
  roundedRect(ctx, 800, 515, 310, 200, 18);
  ctx.fill();
  ctx.strokeStyle = '#6366f1';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Retro neon diamond rug pattern
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.22)';
  ctx.lineWidth = 1.5;
  for (let x = 835; x <= 1075; x += 48) {
    for (let y = 605; y <= 680; y += 38) {
      ctx.beginPath();
      ctx.moveTo(x, y - 10);
      ctx.lineTo(x + 12, y);
      ctx.lineTo(x, y + 10);
      ctx.lineTo(x - 12, y);
      ctx.closePath();
      ctx.stroke();
    }
  }

  // Three glowing retro arcade cabinets
  const cabinets = [
    { x: 855, color: '#ec4899', screen: '#22d3ee' },
    { x: 928, color: '#8b5cf6', screen: '#4ade80' },
    { x: 1001, color: '#06b6d4', screen: '#facc15' },
  ];

  cabinets.forEach((cab, i) => {
    ctx.fillStyle = '#1e1b4b';
    roundedRect(ctx, cab.x, 536, 56, 46, 7);
    ctx.fill();
    ctx.strokeStyle = cab.color;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const pulse = 0.72 + 0.28 * Math.sin(time * 0.006 + i * 2);
    ctx.fillStyle = cab.screen;
    ctx.globalAlpha = pulse;
    roundedRect(ctx, cab.x + 8, 544, 40, 22, 4);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Tiny joystick + buttons
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.arc(cab.x + 19, 574, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(cab.x + 36, 574, 2.4, 0, Math.PI * 2);
    ctx.arc(cab.x + 43, 572, 2.4, 0, Math.PI * 2);
    ctx.fill();
  });
}
