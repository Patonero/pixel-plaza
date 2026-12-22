// Pure camera math: screen = offset + world * zoom

export const MIN_ZOOM = 0.75;
export const MAX_ZOOM = 1.5;
export const ZOOM_STORAGE_KEY = 'pp_zoom';

export function clampZoom(zoom: number): number {
  // Detent at 1x so wheel/key steps can return to pixel-exact rendering
  if (!Number.isFinite(zoom) || Math.abs(zoom - 1) < 0.03) return 1;
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}

/** Screen-pixel translation that puts world point (camX, camY) at the view center */
export function cameraOffset(view: number, cam: number, zoom: number): number {
  return Math.round(view / 2 - cam * zoom);
}

export function screenToWorldAxis(screen: number, offset: number, zoom: number): number {
  return (screen - offset) / zoom;
}

export function worldToScreenAxis(world: number, offset: number, zoom: number): number {
  return offset + world * zoom;
}

/** Keeps the camera inside the room (plus optional screen-px HUD overscroll padding); centers small rooms inside the safe area */
export function clampCameraAxis(
  cam: number,
  view: number,
  roomSize: number,
  zoom: number,
  padMinPx = 0,
  padMaxPx = 0
): number {
  const half = view / zoom / 2;
  const min = half - padMinPx / zoom;
  const max = roomSize - half + padMaxPx / zoom;
  return min < max ? Math.max(min, Math.min(max, cam)) : (min + max) / 2;
}
