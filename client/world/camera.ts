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

/** Keeps the camera inside the room; centers the room when the view is larger than it */
export function clampCameraAxis(cam: number, view: number, roomSize: number, zoom: number): number {
  const half = view / zoom / 2;
  return half * 2 < roomSize ? Math.max(half, Math.min(roomSize - half, cam)) : roomSize / 2;
}
