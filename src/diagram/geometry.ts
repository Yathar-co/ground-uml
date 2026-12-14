// Geometry for the diagram engine: shape outlines, edge clipping and routing,
// label placement and hit testing.

import type { Rect } from '../model/project';

export interface Pt { x: number; y: number }
export type Outline = 'rect' | 'ellipse' | 'diamond';

export const center = (r: Rect): Pt => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function rectContains(outer: Rect, inner: Rect): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
}

export function unionRect(rects: Rect[]): Rect | null {
  if (!rects.length) return null;
  const x1 = Math.min(...rects.map((r) => r.x)), y1 = Math.min(...rects.map((r) => r.y));
  const x2 = Math.max(...rects.map((r) => r.x + r.width)), y2 = Math.max(...rects.map((r) => r.y + r.height));
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

/** Point where the ray from the shape centre towards `toward` leaves the outline. */
export function clipToOutline(r: Rect, outline: Outline, toward: Pt): Pt {
  const c = center(r);
  const dx = toward.x - c.x, dy = toward.y - c.y;
  if (!dx && !dy) return c;
  const hw = r.width / 2, hh = r.height / 2;
  if (outline === 'ellipse') {
    const t = 1 / Math.sqrt((dx * dx) / (hw * hw || 1) + (dy * dy) / (hh * hh || 1));
    return { x: c.x + dx * t, y: c.y + dy * t };
  }
  if (outline === 'diamond') {
    const t = 1 / (Math.abs(dx) / (hw || 1) + Math.abs(dy) / (hh || 1));
    return { x: c.x + dx * t, y: c.y + dy * t };
  }
  const t = Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9));
  return { x: c.x + dx * t, y: c.y + dy * t };
}

export interface EndShape { rect: Rect; outline: Outline }

/** Straight (oblique) route between two shapes, clipped to their outlines. */
export function obliqueRoute(a: EndShape, b: EndShape): Pt[] {
  const ca = center(a.rect), cb = center(b.rect);
  return [clipToOutline(a.rect, a.outline, cb), clipToOutline(b.rect, b.outline, ca)];
}

/** Orthogonal (rectilinear) route: H-V-H or V-H-V depending on the layout. */
export function rectilinearRoute(a: EndShape, b: EndShape): Pt[] {
  const ra = a.rect, rb = b.rect;
  const ca = center(ra), cb = center(rb);
  const overlapX = Math.min(ra.x + ra.width, rb.x + rb.width) - Math.max(ra.x, rb.x);
  const overlapY = Math.min(ra.y + ra.height, rb.y + rb.height) - Math.max(ra.y, rb.y);
  if (overlapX > 10) {
    // Vertically stacked with horizontal overlap: one straight vertical segment.
    const x = (Math.max(ra.x, rb.x) + Math.min(ra.x + ra.width, rb.x + rb.width)) / 2;
    const down = cb.y > ca.y;
    return [{ x, y: down ? ra.y + ra.height : ra.y }, { x, y: down ? rb.y : rb.y + rb.height }];
  }
  if (overlapY > 10) {
    const y = (Math.max(ra.y, rb.y) + Math.min(ra.y + ra.height, rb.y + rb.height)) / 2;
    const right = cb.x > ca.x;
    return [{ x: right ? ra.x + ra.width : ra.x, y }, { x: right ? rb.x : rb.x + rb.width, y }];
  }
  const horizontal = Math.abs(cb.x - ca.x) >= Math.abs(cb.y - ca.y);
  if (horizontal) {
    const right = cb.x > ca.x;
    const sx = right ? ra.x + ra.width : ra.x, tx = right ? rb.x : rb.x + rb.width;
    const mx = (sx + tx) / 2;
    return [{ x: sx, y: ca.y }, { x: mx, y: ca.y }, { x: mx, y: cb.y }, { x: tx, y: cb.y }];
  }
  const down = cb.y > ca.y;
  const sy = down ? ra.y + ra.height : ra.y, ty = down ? rb.y : rb.y + rb.height;
  const my = (sy + ty) / 2;
  return [{ x: ca.x, y: sy }, { x: ca.x, y: my }, { x: cb.x, y: my }, { x: cb.x, y: ty }];
}

/** A loop on the top-right corner for edges from a shape to itself. */
export function selfLoopRoute(r: Rect): Pt[] {
  const x = r.x + r.width, y = r.y;
  const s = Math.min(36, Math.max(20, r.width / 3));
  return [{ x: x - s, y }, { x: x - s, y: y - s }, { x: x + s, y: y - s }, { x: x + s, y: y + s }, { x, y: y + s }];
}

export function polylinePath(points: Pt[]): string {
  return points.map((p, i) => `${i ? 'L' : 'M'}${round(p.x)} ${round(p.y)}`).join(' ');
}

const round = (n: number) => Math.round(n * 10) / 10;

export function polylineLength(points: Pt[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return len;
}

/** Point and segment direction at fraction `t` (0..1) along a polyline. */
export function pointAlong(points: Pt[], t: number): { p: Pt; angle: number } {
  const total = polylineLength(points);
  let target = total * t;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (target <= seg || i === points.length - 1) {
      const k = seg ? Math.min(1, target / seg) : 0;
      return { p: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, angle: Math.atan2(b.y - a.y, b.x - a.x) };
    }
    target -= seg;
  }
  return { p: points[0], angle: 0 };
}

/** Distance from a point to a polyline. */
export function distanceToPolyline(p: Pt, points: Pt[]): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) best = Math.min(best, distanceToSegment(p, points[i - 1], points[i]));
  return best;
}

function distanceToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Label anchor near an end of the edge, offset to one side. */
export function endLabelPosition(points: Pt[], atEnd: 'head' | 'tail', side: 1 | -1, along = 18, offset = 12): Pt {
  const [a, b] = atEnd === 'tail' ? [points[0], points[1]] : [points[points.length - 1], points[points.length - 2]];
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
  return { x: a.x + ux * along - uy * offset * side, y: a.y + uy * along + ux * offset * side };
}

export function serializePoints(points: Pt[]): string {
  return points.map((p) => `${Math.round(p.x)}:${Math.round(p.y)}`).join(';');
}

export function parsePoints(s: unknown): Pt[] {
  return String(s ?? '')
    .split(';')
    .map((pair) => pair.split(':').map(Number))
    .filter((xy) => xy.length === 2 && xy.every(Number.isFinite))
    .map(([x, y]) => ({ x, y }));
}
