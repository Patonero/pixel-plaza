import { describe, expect, it } from 'vitest';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  cameraOffset,
  clampCameraAxis,
  clampZoom,
  screenToWorldAxis,
  worldToScreenAxis,
} from '../client/world/camera.js';

describe('camera math', () => {
  it('clamps zoom and rejects junk values', () => {
    expect(clampZoom(0.1)).toBe(MIN_ZOOM);
    expect(clampZoom(9)).toBe(MAX_ZOOM);
    expect(clampZoom(Number.NaN)).toBe(1);
    expect(clampZoom(1.2)).toBe(1.2);
    expect(clampZoom(0.75 * 1.1 ** 3)).toBe(1);
  });

  it('round-trips screen and world points at 0.75, 1 and 1.5', () => {
    for (const zoom of [0.75, 1, 1.5]) {
      const off = cameraOffset(1280, 700, zoom);
      for (const w of [0, 333.5, 1200, 2399]) {
        expect(screenToWorldAxis(worldToScreenAxis(w, off, zoom), off, zoom)).toBeCloseTo(w, 9);
      }
      // Camera point sits at the view center (within rounding)
      expect(Math.abs(worldToScreenAxis(700, off, zoom) - 640)).toBeLessThanOrEqual(0.5);
    }
  });

  it('matches the legacy unzoomed offset', () => {
    expect(cameraOffset(1280, 600, 1)).toBe(40);
    expect(screenToWorldAxis(1095, 40, 1)).toBe(1055);
  });

  it('clamps the camera inside the room and centers small rooms', () => {
    // 1280px view, 2400 room, zoom 1: half-view 640
    expect(clampCameraAxis(100, 1280, 2400, 1)).toBe(640);
    expect(clampCameraAxis(2300, 1280, 2400, 1)).toBe(1760);
    expect(clampCameraAxis(1000, 1280, 2400, 1)).toBe(1000);
    // Zoomed in shows less world, so the camera can go further toward the edge
    expect(clampCameraAxis(100, 1280, 2400, 1.5)).toBeCloseTo(1280 / 1.5 / 2, 9);
    // View larger than the room: center it
    expect(clampCameraAxis(100, 1280, 1200, 1)).toBe(600);
    expect(clampCameraAxis(100, 800, 800, 0.75)).toBe(400);
  });

  it('supports asymmetric HUD overscroll padding on large and small rooms', () => {
    // Large room: allows camera to scroll past top (56px) and bottom (165px) edges
    expect(clampCameraAxis(0, 720, 1600, 1, 56, 165)).toBe(360 - 56);
    expect(clampCameraAxis(1600, 720, 1600, 1, 56, 165)).toBe(1600 - 360 + 165);
    // Zoom-scaled padding at 1.5x
    expect(clampCameraAxis(1600, 720, 1600, 1.5, 56, 165)).toBeCloseTo(
      1600 - 720 / 1.5 / 2 + 165 / 1.5,
      9
    );
    // Small room fitting inside the safe area (500 + 56 + 165 = 721 < 800): centers in safe area
    expect(clampCameraAxis(400, 800, 500, 1, 56, 165)).toBeCloseTo(250 + (165 - 56) / 2, 9);
  });
});
