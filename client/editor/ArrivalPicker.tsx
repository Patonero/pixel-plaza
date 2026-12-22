import { useEffect, useRef } from 'react';
import { getRoomSize } from '@shared/world';
import { drawRoomGround } from '../world/drawPlaza';
import { fitRoom, toWorld } from './mapGeometry';

/** Portal arrival picker (#251): the target room's ground; a click sets where players land. */
export function ArrivalPicker({ roomId, x, y, onPick, onClose }: { roomId: string; x: number; y: number; onPick: (x: number, y: number) => void; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { width, height } = getRoomSize(roomId);
  const cam = () => fitRoom(width, height, ref.current?.clientWidth ?? 1, ref.current?.clientHeight ?? 1);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let raf = 0;
    const frame = (time: number) => {
      raf = requestAnimationFrame(frame);
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      const c = cam();
      const s = c.zoom * dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#020617';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(s, 0, 0, s, -c.x * s, -c.y * s);
      drawRoomGround(ctx, time, roomId);
      ctx.strokeStyle = '#ffffff';
      ctx.fillStyle = '#a78bfa';
      ctx.lineWidth = 2 / c.zoom;
      ctx.beginPath();
      ctx.arc(x, y, 10 / c.zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };
    raf = requestAnimationFrame(frame);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
    };
  });

  return (
    <div className="absolute inset-0 z-10 flex flex-col bg-slate-950 p-3" role="dialog" aria-label="Pick arrival">
      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="font-extrabold">{roomId}</span>
        <button type="button" onClick={onClose} className="cursor-pointer rounded-lg px-2 py-1 text-slate-300 hover:bg-white/10">Cancel</button>
      </div>
      <canvas
        ref={ref}
        aria-label="Arrival canvas"
        className="block min-h-0 flex-1 cursor-crosshair"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const w = toWorld(cam(), e.clientX - r.left, e.clientY - r.top);
          onPick(Math.round(w.x), Math.round(w.y));
        }}
      />
    </div>
  );
}
