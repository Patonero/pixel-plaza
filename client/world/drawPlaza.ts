import {
  WORLD_HEIGHT,
  WORLD_WIDTH,
  getRoomDefinition,
  type PortalDefinition,
  type RoomId,
} from '@shared/world';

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

const ROOFTOP_STARS = Array.from({ length: 34 }, (_, i) => ({
  x: (i * 137) % WORLD_WIDTH,
  y: i % 2 === 0 ? 12 + (i * 19) % 44 : WORLD_HEIGHT - 14 - ((i * 17) % 34),
  r: 1 + (i % 3) * 0.6,
  phase: i * 0.9,
}));

const LIBRARY_MOTES = Array.from({ length: 16 }, (_, i) => ({
  x: 120 + ((i * 91) % 960),
  y: 100 + ((i * 67) % 600),
  phase: i * 1.3,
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

export function drawRoomGround(
  ctx: CanvasRenderingContext2D,
  time: number,
  roomId: RoomId = 'sunbeam-plaza'
): void {
  if (roomId === 'rooftop-lounge') {
    drawRooftopLounge(ctx, time);
  } else if (roomId === 'cozy-library') {
    drawCozyLibrary(ctx, time);
  } else {
    drawSunbeamPlaza(ctx, time);
  }

  // Draw glowing walkable portals for the current room
  const roomDef = getRoomDefinition(roomId);
  for (const portal of roomDef.portals) {
    drawPortal(ctx, portal, time);
  }

  // Subtle scannable zone plaques (Krug: instant orientation)
  ctx.save();
  ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const zone of roomDef.zones) {
    const labelX = zone.x + zone.width / 2;
    const labelY =
      zone.id === 'fountain' || zone.id === 'stargaze-pool'
        ? zone.y + zone.height + 16
        : zone.y + zone.height - 14;
    const w = ctx.measureText(zone.label).width + 20;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.48)';
    roundedRect(ctx, labelX - w / 2, labelY - 10, w, 20, 10);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillText(zone.label, labelX, labelY + 0.5);
  }
  ctx.restore();
}

export function drawRoomForegroundEffects(
  ctx: CanvasRenderingContext2D,
  time: number,
  roomId: RoomId = 'sunbeam-plaza'
): void {
  if (roomId === 'sunbeam-plaza') {
    drawSakuraPetals(ctx, time);
  } else if (roomId === 'rooftop-lounge') {
    drawRooftopStringLights(ctx, time);
  } else if (roomId === 'cozy-library') {
    drawLibraryMotes(ctx, time);
  }
}

export const drawPlazaGround = drawRoomGround;
export const drawPlazaForegroundEffects = drawRoomForegroundEffects;

function drawPortal(
  ctx: CanvasRenderingContext2D,
  portal: PortalDefinition,
  time: number
): void {
  const pulse = 0.72 + Math.sin(time * 0.0055) * 0.28;
  const left = portal.x - portal.width / 2;
  const top = portal.y - portal.height / 2;

  ctx.save();

  // Outer aura glow
  const glow = ctx.createRadialGradient(
    portal.x,
    portal.y,
    8,
    portal.x,
    portal.y,
    Math.max(portal.width, portal.height) * 0.75
  );
  glow.addColorStop(0, `${portal.accent}88`);
  glow.addColorStop(1, `${portal.accent}00`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(portal.x, portal.y, Math.max(portal.width, portal.height) * 0.75, 0, Math.PI * 2);
  ctx.fill();

  // Floor pad
  ctx.fillStyle = `rgba(15, 23, 42, 0.62)`;
  roundedRect(ctx, left, top, portal.width, portal.height, 14);
  ctx.fill();

  ctx.strokeStyle = portal.accent;
  ctx.globalAlpha = pulse;
  ctx.lineWidth = 3;
  roundedRect(ctx, left + 2, top + 2, portal.width - 4, portal.height - 4, 12);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Floating destination sign pill
  ctx.font = '700 11.5px "Plus Jakarta Sans", system-ui, sans-serif';
  const textW = ctx.measureText(portal.label).width;
  const pillW = textW + 20;
  const pillH = 24;
  let pillX = portal.x;
  let pillY = portal.y;

  if (portal.edge === 'top') pillY = portal.y + 38;
  else if (portal.edge === 'bottom') pillY = portal.y - 38;
  else if (portal.edge === 'right') pillX = portal.x - pillW / 2 - 28;
  else if (portal.edge === 'left') pillX = portal.x + pillW / 2 + 28;

  const bob = Math.sin(time * 0.004) * 2;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  roundedRect(ctx, pillX - pillW / 2, pillY - pillH / 2 + bob, pillW, pillH, 12);
  ctx.fill();
  ctx.strokeStyle = portal.accent;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(portal.label, pillX, pillY + bob + 0.5);

  ctx.restore();
}

function drawSunbeamPlaza(ctx: CanvasRenderingContext2D, time: number): void {
  const grassGrad = ctx.createLinearGradient(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  grassGrad.addColorStop(0, '#86c67c');
  grassGrad.addColorStop(0.5, '#78bc70');
  grassGrad.addColorStop(1, '#6cb068');
  ctx.fillStyle = grassGrad;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  for (let gx = 40; gx < WORLD_WIDTH; gx += 64) {
    for (let gy = 40; gy < WORLD_HEIGHT; gy += 64) {
      const offset = ((gx + gy) % 128) * 0.12;
      ctx.beginPath();
      ctx.arc(gx + offset, gy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.strokeStyle = '#3f7a44';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, WORLD_WIDTH - 22, WORLD_HEIGHT - 22);
  ctx.strokeStyle = '#539954';
  ctx.lineWidth = 8;
  ctx.strokeRect(20, 20, WORLD_WIDTH - 40, WORLD_HEIGHT - 40);

  // Flagstone paths (including paths leading to north & east portals)
  ctx.save();
  ctx.strokeStyle = '#e5dcc5';
  ctx.lineCap = 'round';
  ctx.lineWidth = 66;
  ctx.beginPath();
  ctx.moveTo(260, 210);
  ctx.lineTo(600, 400);
  ctx.lineTo(940, 210);
  ctx.moveTo(260, 610);
  ctx.lineTo(600, 400);
  ctx.lineTo(940, 610);
  // North portal walkway
  ctx.moveTo(600, 240);
  ctx.lineTo(600, 52);
  // East portal walkway
  ctx.moveTo(760, 400);
  ctx.lineTo(1148, 400);
  ctx.stroke();

  ctx.strokeStyle = '#f1ead7';
  ctx.lineWidth = 54;
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#ddd3ba';
  ctx.beginPath();
  ctx.arc(600, 400, 175, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#efe7d2';
  ctx.beginPath();
  ctx.arc(600, 400, 162, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(148, 127, 94, 0.25)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 10]);
  ctx.beginPath();
  ctx.arc(600, 400, 132, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  drawCafeTerrace(ctx, time);
  drawSakuraPark(ctx, time);
  drawCampfireCircle(ctx, time);
  drawArcadeNook(ctx, time);
  drawFountain(ctx, time);
}

function drawRooftopLounge(ctx: CanvasRenderingContext2D, time: number): void {
  // Deep twilight sky perimeter
  const skyGrad = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
  skyGrad.addColorStop(0, '#1e1b4b');
  skyGrad.addColorStop(0.5, '#1e293b');
  skyGrad.addColorStop(1, '#0f172a');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Twinkling stars around the rooftop rim
  for (const s of ROOFTOP_STARS) {
    const alpha = 0.4 + 0.6 * Math.abs(Math.sin(time * 0.002 + s.phase));
    ctx.fillStyle = `rgba(224, 242, 254, ${alpha})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Elevated rooftop terrace deck
  ctx.fillStyle = '#334155';
  roundedRect(ctx, 26, 26, WORLD_WIDTH - 52, WORLD_HEIGHT - 52, 24);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 5;
  ctx.stroke();

  // Slate deck tile grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
  ctx.lineWidth = 1;
  for (let x = 60; x < WORLD_WIDTH - 40; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 30);
    ctx.lineTo(x, WORLD_HEIGHT - 30);
    ctx.stroke();
  }
  for (let y = 60; y < WORLD_HEIGHT - 40; y += 60) {
    ctx.beginPath();
    ctx.moveTo(30, y);
    ctx.lineTo(WORLD_WIDTH - 30, y);
    ctx.stroke();
  }

  // Central twilight walkway cross
  ctx.fillStyle = 'rgba(99, 102, 241, 0.14)';
  roundedRect(ctx, 540, 120, 120, 620, 20);
  ctx.fill();
  roundedRect(ctx, 180, 330, 840, 110, 20);
  ctx.fill();

  // Central Reflection Pool
  const cx = 600;
  const cy = 385;
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(cx, cy, 56, 0, Math.PI * 2);
  ctx.fill();

  const poolGrad = ctx.createRadialGradient(cx - 8, cy - 8, 6, cx, cy, 48);
  poolGrad.addColorStop(0, '#818cf8');
  poolGrad.addColorStop(0.7, '#312e81');
  poolGrad.addColorStop(1, '#1e1b4b');
  ctx.fillStyle = poolGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 48, 0, Math.PI * 2);
  ctx.fill();

  // Shimmering moon reflection
  const r1 = ((time * 0.022) % 32) + 8;
  ctx.strokeStyle = `rgba(199, 210, 254, ${Math.max(0, 1 - r1 / 40) * 0.65})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r1, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(254, 249, 195, 0.78)';
  ctx.beginPath();
  ctx.arc(cx - 12, cy - 10, 9, 0, Math.PI * 2);
  ctx.fill();

  // Lo-Fi DJ Booth (top-left)
  ctx.fillStyle = 'rgba(168, 85, 247, 0.16)';
  roundedRect(ctx, 95, 90, 280, 185, 18);
  ctx.fill();
  ctx.fillStyle = '#1e1b4b';
  roundedRect(ctx, 130, 115, 175, 50, 10);
  ctx.fill();
  ctx.strokeStyle = '#a855f7';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Animated EQ bars
  for (let i = 0; i < 8; i++) {
    const h = 8 + Math.abs(Math.sin(time * 0.008 + i * 0.9)) * 20;
    ctx.fillStyle = i % 2 === 0 ? '#22d3ee' : '#e879f9';
    ctx.fillRect(148 + i * 18, 152 - h, 10, h);
  }

  // Skyline Sofas (top-right)
  ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
  roundedRect(ctx, 800, 90, 300, 185, 18);
  ctx.fill();
  ctx.fillStyle = '#3b82f6';
  roundedRect(ctx, 845, 110, 210, 46, 14);
  ctx.fill();
  ctx.fillStyle = '#60a5fa';
  roundedRect(ctx, 855, 118, 60, 28, 8);
  ctx.fill();
  roundedRect(ctx, 922, 118, 60, 28, 8);
  ctx.fill();
  roundedRect(ctx, 989, 118, 56, 28, 8);
  ctx.fill();

  // Lantern Bar (bottom-left)
  ctx.fillStyle = 'rgba(244, 114, 182, 0.14)';
  roundedRect(ctx, 100, 510, 280, 185, 18);
  ctx.fill();
  ctx.fillStyle = '#500724';
  roundedRect(ctx, 130, 545, 165, 48, 10);
  ctx.fill();
  ctx.strokeStyle = '#f472b6';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Neon drink glasses
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#38bdf8' : '#fb7185';
    ctx.beginPath();
    ctx.arc(158 + i * 36, 568, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Telescope Deck (bottom-right)
  ctx.fillStyle = 'rgba(250, 204, 21, 0.12)';
  roundedRect(ctx, 820, 510, 280, 185, 18);
  ctx.fill();
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(985, 590, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Brass telescope tube
  ctx.save();
  ctx.translate(985, 590);
  ctx.rotate(-0.55);
  ctx.fillStyle = '#eab308';
  roundedRect(ctx, -18, -5, 38, 10, 4);
  ctx.fill();
  ctx.restore();
}

function drawCozyLibrary(ctx: CanvasRenderingContext2D, time: number): void {
  // Rich warm oak wood floor
  const floorGrad = ctx.createLinearGradient(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  floorGrad.addColorStop(0, '#5c3d28');
  floorGrad.addColorStop(0.5, '#513523');
  floorGrad.addColorStop(1, '#472e1e');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Floorboard planks
  ctx.strokeStyle = 'rgba(30, 16, 8, 0.28)';
  ctx.lineWidth = 1.5;
  for (let y = 32; y < WORLD_HEIGHT - 24; y += 28) {
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(WORLD_WIDTH - 24, y);
    ctx.stroke();
  }

  // Wainscoting wall border
  ctx.strokeStyle = '#2d1a0f';
  ctx.lineWidth = 24;
  ctx.strokeRect(12, 12, WORLD_WIDTH - 24, WORLD_HEIGHT - 24);
  ctx.strokeStyle = '#7c4d2e';
  ctx.lineWidth = 5;
  ctx.strokeRect(23, 23, WORLD_WIDTH - 46, WORLD_HEIGHT - 46);

  // Central ornate woven reading rug
  ctx.fillStyle = '#881337';
  roundedRect(ctx, 430, 265, 340, 260, 16);
  ctx.fill();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 4;
  roundedRect(ctx, 444, 279, 312, 232, 10);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.4)';
  ctx.lineWidth = 2;
  roundedRect(ctx, 458, 293, 284, 204, 8);
  ctx.stroke();

  // Hearth Reading Nook (top-left)
  const flicker = 0.85 + Math.sin(time * 0.015) * 0.15;
  const hearthGlow = ctx.createRadialGradient(230, 145, 10, 230, 145, 155);
  hearthGlow.addColorStop(0, `rgba(251, 146, 60, ${0.35 * flicker})`);
  hearthGlow.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.fillStyle = hearthGlow;
  ctx.beginPath();
  ctx.arc(230, 145, 155, 0, Math.PI * 2);
  ctx.fill();

  // Stone fireplace mantle
  ctx.fillStyle = '#475569';
  roundedRect(ctx, 150, 88, 160, 48, 8);
  ctx.fill();
  ctx.fillStyle = '#1e293b';
  roundedRect(ctx, 185, 114, 90, 22, 6);
  ctx.fill();
  // Crackling flame inside hearth
  ctx.fillStyle = '#f97316';
  ctx.beginPath();
  ctx.ellipse(230, 128, 26, 9 + flicker * 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.ellipse(230, 129, 14, 5 + flicker * 2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Grand Stacks bookshelves (top-right)
  const shelves = [
    { x: 785, y: 98, w: 130, h: 42 },
    { x: 960, y: 98, w: 130, h: 42 },
    { x: 865, y: 205, w: 155, h: 42 },
  ];
  const bookColors = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#f97316'];
  for (const shelf of shelves) {
    ctx.fillStyle = '#3b2112';
    roundedRect(ctx, shelf.x, shelf.y, shelf.w, shelf.h, 6);
    ctx.fill();
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Colorful book tops
    for (let bx = shelf.x + 8; bx < shelf.x + shelf.w - 12; bx += 11) {
      ctx.fillStyle = bookColors[(bx + shelf.y) % bookColors.length] ?? '#eab308';
      ctx.fillRect(bx, shelf.y + 8, 8, shelf.h - 16);
    }
  }

  // Study Desks with emerald banker's lamps (bottom-left)
  for (const deskX of [155, 350]) {
    ctx.fillStyle = '#78350f';
    roundedRect(ctx, deskX, 560, 130, 52, 8);
    ctx.fill();
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Open book
    ctx.fillStyle = '#fef3c7';
    roundedRect(ctx, deskX + 20, 574, 38, 24, 3);
    ctx.fill();

    // Emerald banker's lamp + warm glow
    const lampGlow = ctx.createRadialGradient(deskX + 98, 582, 3, deskX + 98, 582, 36);
    lampGlow.addColorStop(0, 'rgba(74, 222, 128, 0.35)');
    lampGlow.addColorStop(1, 'rgba(74, 222, 128, 0)');
    ctx.fillStyle = lampGlow;
    ctx.beginPath();
    ctx.arc(deskX + 98, 582, 36, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#15803d';
    roundedRect(ctx, deskX + 86, 574, 24, 14, 5);
    ctx.fill();
  }

  // Tea Corner (bottom-right)
  ctx.fillStyle = '#7c2d12';
  roundedRect(ctx, 885, 558, 165, 50, 10);
  ctx.fill();
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Ceramic teapot + cups
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(935, 582, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.arc(985, 582, 6, 0, Math.PI * 2);
  ctx.arc(1012, 582, 6, 0, Math.PI * 2);
  ctx.fill();
}

function drawSakuraPetals(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.save();
  for (const petal of SAKURA_PETALS) {
    const px =
      760 +
      ((petal.x - 760 + time * petal.speedX + Math.sin(time * 0.002 + petal.phase) * 14) % 410);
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

function drawRooftopStringLights(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.save();
  // Overhead string cables across the terrace corners
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(80, 60);
  ctx.quadraticCurveTo(600, 120, 1120, 60);
  ctx.moveTo(80, 740);
  ctx.quadraticCurveTo(600, 680, 1120, 740);
  ctx.stroke();

  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const x = 80 + t * 1040;
    const sagTop = 60 + Math.sin(t * Math.PI) * 32;
    const sagBot = 740 - Math.sin(t * Math.PI) * 32;
    const glow = 0.65 + 0.35 * Math.sin(time * 0.004 + i);
    ctx.fillStyle = `rgba(254, 240, 138, ${glow})`;
    ctx.beginPath();
    ctx.arc(x, sagTop, 3.6, 0, Math.PI * 2);
    ctx.arc(x, sagBot, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawLibraryMotes(ctx: CanvasRenderingContext2D, time: number): void {
  ctx.save();
  for (const mote of LIBRARY_MOTES) {
    const x = mote.x + Math.sin(time * 0.0008 + mote.phase) * 18;
    const y = mote.y + Math.cos(time * 0.0006 + mote.phase) * 14;
    const alpha = 0.25 + 0.35 * Math.abs(Math.sin(time * 0.0018 + mote.phase));
    ctx.fillStyle = `rgba(254, 243, 199, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFountain(ctx: CanvasRenderingContext2D, time: number): void {
  const cx = 600;
  const cy = 400;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.beginPath();
  ctx.arc(cx, cy + 5, 62, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.arc(cx, cy, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const waterGrad = ctx.createRadialGradient(cx - 10, cy - 10, 8, cx, cy, 48);
  waterGrad.addColorStop(0, '#7dd3fc');
  waterGrad.addColorStop(1, '#0284c7');
  ctx.fillStyle = waterGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 47, 0, Math.PI * 2);
  ctx.fill();

  const ripple1 = ((time * 0.028) % 34) + 10;
  const ripple2 = ((time * 0.028 + 17) % 34) + 10;
  for (const r of [ripple1, ripple2]) {
    const alpha = Math.max(0, 1 - (r - 10) / 34) * 0.55;
    ctx.strokeStyle = `rgba(224, 242, 254, ${alpha})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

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
  ctx.fillStyle = '#c89d72';
  roundedRect(ctx, 90, 75, 310, 200, 18);
  ctx.fill();
  ctx.strokeStyle = '#9a6f47';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(120, 76, 36, 0.2)';
  ctx.lineWidth = 1.2;
  for (let py = 95; py < 270; py += 18) {
    ctx.beginPath();
    ctx.moveTo(96, py);
    ctx.lineTo(394, py);
    ctx.stroke();
  }

  ctx.fillStyle = '#78350f';
  roundedRect(ctx, 118, 95, 175, 52, 8);
  ctx.fill();

  const stripeW = 19.4;
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#fb7185' : '#fff1f2';
    ctx.fillRect(118 + i * stripeW, 95, stripeW, 24);
  }
  ctx.strokeStyle = '#881337';
  ctx.lineWidth = 1.5;
  roundedRect(ctx, 118, 95, 175, 52, 8);
  ctx.stroke();

  for (let i = 0; i < 7; i++) {
    const glow = 0.65 + 0.35 * Math.sin(time * 0.005 + i);
    ctx.fillStyle = `rgba(254, 240, 138, ${glow})`;
    ctx.beginPath();
    ctx.arc(132 + i * 24, 121, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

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
  ctx.fillStyle = 'rgba(187, 247, 208, 0.32)';
  roundedRect(ctx, 800, 75, 310, 210, 24);
  ctx.fill();

  ctx.fillStyle = '#92400e';
  roundedRect(ctx, 912, 165, 76, 18, 5);
  ctx.fill();
  ctx.fillStyle = '#b45309';
  roundedRect(ctx, 914, 160, 72, 7, 3);
  ctx.fill();

  const trees = [
    { x: 855, y: 145, r: 34 },
    { x: 1035, y: 135, r: 36 },
    { x: 1050, y: 245, r: 31 },
  ];

  for (const tree of trees) {
    const sway = Math.sin(time * 0.002 + tree.x) * 2;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.ellipse(tree.x, tree.y + 16, tree.r * 0.9, tree.r * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#6b4226';
    roundedRect(ctx, tree.x - 7, tree.y - 4, 14, 22, 4);
    ctx.fill();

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

  ctx.fillStyle = '#c4b59b';
  ctx.beginPath();
  ctx.arc(cx, cy, 98, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d6c8b0';
  ctx.beginPath();
  ctx.arc(cx, cy, 86, 0, Math.PI * 2);
  ctx.fill();

  const flicker = 0.85 + Math.sin(time * 0.015) * 0.15;
  const glowGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 95);
  glowGrad.addColorStop(0, `rgba(251, 146, 60, ${0.42 * flicker})`);
  glowGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.fillStyle = glowGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, 95, 0, Math.PI * 2);
  ctx.fill();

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

  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    ctx.fillStyle = i % 2 === 0 ? '#64748b' : '#94a3b8';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(angle) * 26, cy + Math.sin(angle) * 26, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 14, cy - 10);
  ctx.lineTo(cx + 14, cy + 10);
  ctx.moveTo(cx + 14, cy - 10);
  ctx.lineTo(cx - 14, cy + 10);
  ctx.stroke();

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
  ctx.fillStyle = '#312e81';
  roundedRect(ctx, 800, 515, 310, 200, 18);
  ctx.fill();
  ctx.strokeStyle = '#6366f1';
  ctx.lineWidth = 3;
  ctx.stroke();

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
