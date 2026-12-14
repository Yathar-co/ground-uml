// Viewport math for the diagram canvas.
//
// A viewport maps diagram (model) coordinates to screen coordinates:
//   screen = model * zoom + (x, y)
// where (x, y) is the screen position of the diagram origin.

export interface Viewport { x: number; y: number; zoom: number }
export interface Point { x: number; y: number }

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;
export const ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
export const DEFAULT_VIEWPORT: Viewport = { x: 40, y: 40, zoom: 1 };

export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

export function screenToModel(vp: Viewport, p: Point): Point {
  return { x: (p.x - vp.x) / vp.zoom, y: (p.y - vp.y) / vp.zoom };
}

export function modelToScreen(vp: Viewport, p: Point): Point {
  return { x: p.x * vp.zoom + vp.x, y: p.y * vp.zoom + vp.y };
}

/** Sets the zoom so that the model point under `anchor` (screen) stays put. */
export function zoomAt(vp: Viewport, zoom: number, anchor: Point): Viewport {
  const z = clampZoom(zoom);
  const m = screenToModel(vp, anchor);
  return { zoom: z, x: anchor.x - m.x * z, y: anchor.y - m.y * z };
}

/** Next preset zoom level above/below the current one. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const eps = 1e-6;
  if (direction > 0) return ZOOM_STEPS.find((s) => s > zoom + eps) ?? MAX_ZOOM;
  return [...ZOOM_STEPS].reverse().find((s) => s < zoom - eps) ?? MIN_ZOOM;
}

export function panBy(vp: Viewport, dx: number, dy: number): Viewport {
  return { ...vp, x: vp.x + dx, y: vp.y + dy };
}

export function snap(value: number, grid: number): number {
  return Math.round(value / grid) * grid;
}

export function formatZoom(zoom: number): string {
  return `${Math.round(zoom * 100)}%`;
}

/** Normalized rectangle from two corner points. */
export function rectFromPoints(a: Point, b: Point) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}
