import { useEffect, useRef } from 'react';
import { DECOR_KINDS, type DecorKind } from '@shared/decor';
import { DECOR_DRAW, decorBounds } from '../world/decor';

const SIZE = 32;

/** Add-menu thumbnail (#253): the kind's own draw, default params, scaled into a square. */
export function DecorThumb({ kind }: { kind: DecorKind }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const params = DECOR_KINDS[kind].defaults;
    const b = decorBounds(kind, params);
    const s = (Math.min(SIZE / b.width, SIZE / b.height) * 0.9) * dpr;
    ctx.setTransform(s, 0, 0, s, (SIZE * dpr) / 2 - (b.x + b.width / 2) * s, (SIZE * dpr) / 2 - (b.y + b.height / 2) * s);
    (DECOR_DRAW[kind].draw as (c: CanvasRenderingContext2D, x: number, y: number, p: unknown, t: number) => void)(ctx, 0, 0, params, 0);
  }, [kind]);
  const px = Math.round(SIZE * (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1));
  return <canvas ref={ref} width={px} height={px} style={{ width: SIZE, height: SIZE }} className="shrink-0 rounded bg-black/30" aria-hidden />;
}
