import { useEffect, useRef } from 'react';
import type { AvatarId } from '@shared/avatars';
import { drawAvatarSprite } from '../world/drawAvatar';

interface AvatarPortraitProps {
  avatarId: AvatarId;
  size?: number;
  className?: string;
}

export function AvatarPortrait({
  avatarId,
  size = 56,
  className = '',
}: AvatarPortraitProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    drawAvatarSprite(ctx, {
      x: size / 2,
      y: size * 0.66,
      avatarId,
      facing: 'down',
      walkPhase: 0,
      isMoving: false,
      time: 0,
      scale: size / 56,
    });
  }, [avatarId, size]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      className={className}
      aria-hidden="true"
    />
  );
}
