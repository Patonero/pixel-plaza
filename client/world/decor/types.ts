import type { DecorKind, DecorParams } from '@shared/decor';

/** Bounds relative to the decor's (x, y), for the editor's hit test and outline. */
export interface DecorBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The draw half of a decor kind (#253). `draw` runs in the cached static layer, or every frame when `animated`:
 * it must not allocate (no arrays, objects or template strings per call).
 */
export interface DecorDraw<K extends DecorKind = DecorKind> {
  kind: K;
  label: string;
  animated: boolean;
  bounds(p: DecorParams<K>): DecorBox;
  draw(ctx: CanvasRenderingContext2D, x: number, y: number, p: DecorParams<K>, time: number): void;
}
