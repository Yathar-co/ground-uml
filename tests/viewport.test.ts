import { describe, expect, it } from 'vitest';
import { clampZoom, MAX_ZOOM, MIN_ZOOM, modelToScreen, panBy, rectFromPoints, screenToModel, snap, stepZoom, zoomAt } from '../src/diagram/viewport';

describe('viewport math', () => {
  const vp = { x: 40, y: -20, zoom: 1.5 };

  it('round-trips screen and model coordinates', () => {
    const p = { x: 123.4, y: 56.7 };
    const back = modelToScreen(vp, screenToModel(vp, p));
    expect(back.x).toBeCloseTo(p.x);
    expect(back.y).toBeCloseTo(p.y);
  });

  it('keeps the anchor point fixed while zooming', () => {
    const anchor = { x: 300, y: 200 };
    const before = screenToModel(vp, anchor);
    const next = zoomAt(vp, 3, anchor);
    const after = screenToModel(next, anchor);
    expect(next.zoom).toBe(3);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('clamps zoom to the supported range', () => {
    expect(clampZoom(100)).toBe(MAX_ZOOM);
    expect(clampZoom(0)).toBe(MIN_ZOOM);
    expect(zoomAt(vp, 50, { x: 0, y: 0 }).zoom).toBe(MAX_ZOOM);
  });

  it('steps through preset zoom levels', () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1, -1)).toBe(0.9);
    expect(stepZoom(1.1, 1)).toBe(1.25);
    expect(stepZoom(1.1, -1)).toBe(1);
    expect(stepZoom(MAX_ZOOM, 1)).toBe(MAX_ZOOM);
    expect(stepZoom(MIN_ZOOM, -1)).toBe(MIN_ZOOM);
  });

  it('pans, snaps and normalizes rectangles', () => {
    expect(panBy(vp, 10, -5)).toEqual({ x: 50, y: -25, zoom: 1.5 });
    expect(snap(14, 10)).toBe(10);
    expect(snap(15, 10)).toBe(20);
    expect(snap(-14, 10)).toBe(-10);
    expect(rectFromPoints({ x: 10, y: 50 }, { x: 4, y: 20 })).toEqual({ x: 4, y: 20, width: 6, height: 30 });
  });
});
