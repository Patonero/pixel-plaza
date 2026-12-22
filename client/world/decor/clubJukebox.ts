import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Vintage arched jukebox. Decor only: playing music is a `jukebox` prop. */
export const clubJukebox: DecorDraw<'club-jukebox'> = {
  kind: 'club-jukebox',
  label: 'Jukebox',
  bounds: () => ({ x: -26, y: -30, width: 52, height: 62 }),
  draw(ctx, x, y) {
    ctx.fillStyle = 'rgba(15, 9, 6, 0.36)';
    ctx.beginPath();
    ctx.ellipse(x, y + 22, 26, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Mahogany arched Wurlitzer body
    ctx.fillStyle = '#5c2d16';
    ctx.beginPath();
    ctx.moveTo(x - 22, y + 20);
    ctx.lineTo(x - 22, y - 8);
    ctx.arc(x, y - 8, 22, Math.PI, 0, false);
    ctx.lineTo(x + 22, y + 20);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#29150b';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Glowing golden tube arch border
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(x - 17, y + 15);
    ctx.lineTo(x - 17, y - 8);
    ctx.arc(x, y - 8, 17, Math.PI, 0, false);
    ctx.lineTo(x + 17, y + 15);
    ctx.stroke();

    // Vinyl window
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(x, y - 8, 11, Math.PI, 0, false);
    ctx.lineTo(x + 11, y - 1);
    ctx.lineTo(x - 11, y - 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(x, y - 6, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Chrome speaker grille slats
    ctx.fillStyle = '#d97706';
    roundRectPath(ctx, x - 13, y + 2, 26, 14, 3);
    ctx.fill();
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 1.4;
    for (let gx = -8; gx <= 8; gx += 4) {
      ctx.beginPath();
      ctx.moveTo(x + gx, y + 4);
      ctx.lineTo(x + gx, y + 14);
      ctx.stroke();
    }
  },
};
