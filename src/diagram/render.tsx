// Pure SVG rendering of a diagram. The same components draw the interactive
// canvas and every export (SVG/PNG/PDF), with explicit colours and fonts so an
// exported file looks exactly like the editor.

import type { ReactNode } from 'react';
import { childrenIn, isViewType, refId, type Doc, type Elem } from '../model/core';
import { diagramViews, isEdgeView, messageY, modelOf, stateActivities, stateRegionBands, STATE_HEADER_H, topView } from '../model/project';
import { edgeRoute, edgeStyle, messageNumbers, type EdgeLayout, type Head } from './edges';
import { center, clipToOutline, endLabelPosition, pointAlong, polylinePath, unionRect, type Pt } from './geometry';
import {
  compartmentHeight, FONT_FAMILY, FONT_SIZE, HEADER_PAD, lifelineLabel, LINE_H, nodeLayout, objectHeader, objectRows, ROW_PAD_X, templateBox,
  type NodeLayout, type Shape,
} from './layout';
import type { Rect } from '../model/project';

export const DEFAULT_LINE = '#2b2f36';
export const DEFAULT_FILL = '#ffffff';
export const DEFAULT_TEXT = '#16191d';
export const PAPER = '#ffffff';

// States are drawn underneath too, so substates drawn inside a composite state stay visible.
const BACKGROUND_SHAPES = new Set<Shape>(['package', 'subject', 'swimlane', 'fragment', 'frame', 'state']);

export interface Scene {
  nodes: NodeLayout[];
  edges: EdgeLayout[];
  layouts: Map<string, NodeLayout>;
  bounds: Rect | null;
  /** Execution specifications (activation bars) on sequence lifelines. */
  activations: Rect[];
}

/** Lays out every view of a diagram. */
export function buildScene(doc: Doc, diagramId: string, overrides?: Map<string, Partial<Rect>>): Scene {
  const views = diagramViews(doc, diagramId);
  const layouts = new Map<string, NodeLayout>();
  const nodes: NodeLayout[] = [];
  for (const v of views) {
    if (isEdgeView(v) || !isViewType(v._type)) continue;
    let view = v;
    const o = overrides?.get(v._id);
    if (o) view = { ...v, left: o.x ?? v.left, top: o.y ?? v.top, width: o.width ?? v.width, height: o.height ?? v.height };
    const l = nodeLayout(doc, view);
    layouts.set(v._id, l);
    nodes.push(l);
  }
  // Large containers (packages, frames, swimlanes …) are drawn underneath.
  const bg = nodes.filter((n) => BACKGROUND_SHAPES.has(n.shape)).sort((a, b) => b.rect.width * b.rect.height - a.rect.width * a.rect.height);
  const fg = nodes.filter((n) => !BACKGROUND_SHAPES.has(n.shape));
  const seq = messageNumbers(views);
  const edges: EdgeLayout[] = [];
  const byView = new Map<string, EdgeLayout>();
  for (const v of views) {
    if (!isEdgeView(v) || v._type === 'UMLAssociationClassLinkView') continue;
    const pts = edgeRoute(doc, v, layouts);
    if (pts && pts.length >= 2) {
      const e = edgeStyle(doc, v, pts, seq);
      edges.push(e);
      byView.set(v._id, e);
    }
  }
  // An association class's dashed line runs from the class to the middle of its association.
  for (const v of views) {
    if (v._type !== 'UMLAssociationClassLinkView') continue;
    const cls = layouts.get(topView(doc, refId(v.tail))?._id ?? '');
    const assoc = byView.get(refId(v.head) ?? '');
    if (!cls || !assoc) continue;
    const mid = pointAlong(assoc.points, 0.5).p;
    edges.push(edgeStyle(doc, v, [clipToOutline(cls.rect, cls.outline, mid), mid], seq));
  }
  const diagram = doc.elements[diagramId];
  const activations = diagram?._type === 'UMLSequenceDiagram' && diagram.showActivation !== false ? activationBars(doc, views, layouts, edges) : [];
  const rects = [...nodes.map((n) => n.rect), ...edges.map((e) => pointsRect(e.points))];
  for (const n of nodes) {
    // Names drawn below the figure, and template boxes above the corner.
    if (n.shape === 'actor' || n.shape === 'lollipop' || n.shape === 'timeEvent') rects.push({ x: n.rect.x - 30, y: n.rect.y, width: n.rect.width + 60, height: n.rect.height + 20 });
    if (n.classifier?.template) rects.push(templateBox(n.rect, n.classifier.template));
  }
  return { nodes: [...bg, ...fg], edges, layouts, bounds: unionRect(rects), activations };
}

const BAR_W = 10;

/**
 * Activation bars worked out from the messages: a synchronous call activates
 * the receiver until its reply (and the caller, if it was idle); an
 * asynchronous message gives the receiver a short activation. Message ends
 * are moved to the edge of the bar they meet.
 */
function activationBars(doc: Doc, views: Elem[], layouts: Map<string, NodeLayout>, edges: EdgeLayout[]): Rect[] {
  interface Bar { lifeline: string; start: number; end?: number; depth: number; caller?: Bar }
  const msgs = views.filter((v) => v._type === 'UMLSeqMessageView')
    .map((v) => ({ v, y: messageY(v) ?? 0, sort: String(modelOf(doc, v)?.messageSort ?? 'synchCall'), from: topView(doc, refId(v.tail))?._id ?? '', to: topView(doc, refId(v.head))?._id ?? '' }))
    .filter((m) => layouts.get(m.from)?.shape === 'lifeline' && layouts.get(m.to)?.shape === 'lifeline')
    .sort((a, b) => a.y - b.y);
  if (!msgs.length) return [];
  const open = new Map<string, Bar[]>();
  const bars: Bar[] = [];
  const stack = (id: string) => { if (!open.has(id)) open.set(id, []); return open.get(id)!; };
  const push = (lifeline: string, start: number, caller?: Bar) => {
    const s = stack(lifeline);
    const bar: Bar = { lifeline, start, depth: s.length, caller };
    s.push(bar);
    bars.push(bar);
    return bar;
  };
  const lastY = msgs[msgs.length - 1].y;
  for (const m of msgs) {
    if (m.sort === 'synchCall') {
      let caller: Bar | undefined;
      if (!stack(m.from).length) caller = push(m.from, m.y - 6);
      if (m.from !== m.to || stack(m.to).length) push(m.to, m.y, caller);
      else push(m.to, m.y + 4, caller);
    } else if (m.sort === 'reply') {
      const s = stack(m.from);
      const bar = s.pop();
      if (bar) {
        bar.end = m.y;
        if (bar.caller && bar.caller.end === undefined) {
          const cs = stack(bar.caller.lifeline);
          if (cs[cs.length - 1] === bar.caller) { cs.pop(); bar.caller.end = m.y + 6; }
        }
      }
    } else if (m.sort === 'asynchCall' || m.sort === 'asynchSignal') {
      const b = push(m.to, m.y);
      stack(m.to).pop();
      b.end = m.y + 26;
    }
  }
  for (const b of bars) if (b.end === undefined) b.end = Math.max(b.start + 26, lastY + 20);

  const rects = bars.map((b) => {
    const l = layouts.get(b.lifeline)!;
    const cx = l.rect.x + l.rect.width / 2;
    return { lifeline: b.lifeline, depth: b.depth, rect: { x: cx - BAR_W / 2 + b.depth * (BAR_W / 2), y: b.start, width: BAR_W, height: Math.max(8, b.end! - b.start) } };
  });
  // Messages meet the outside edge of the deepest bar they touch.
  for (const e of edges) {
    if (e.view._type !== 'UMLSeqMessageView') continue;
    if (e.points.length === 4) {
      // A message to self loops out from the right edge of the bar.
      const lifeline = topView(doc, refId(e.view.tail))?._id ?? '';
      const ys = [e.points[0].y, e.points[3].y];
      const at = (y: number) => rects.filter((r) => r.lifeline === lifeline && y >= r.rect.y - 1 && y <= r.rect.y + r.rect.height + 1).sort((a, b) => b.depth - a.depth)[0];
      const [from, to] = ys.map(at);
      const cx = e.points[0].x;
      e.points = e.points.map((p, i) => ({ x: i === 0 && from ? from.rect.x + from.rect.width : i === 3 && to ? to.rect.x + to.rect.width : p.x + (from ? from.rect.x + from.rect.width - cx : 0), y: p.y }));
      continue;
    }
    if (e.points.length !== 2) continue;
    const ends: [number, string][] = [[0, topView(doc, refId(e.view.tail))?._id ?? ''], [1, topView(doc, refId(e.view.head))?._id ?? '']];
    for (const [i, lifeline] of ends) {
      const p = e.points[i], other = e.points[1 - i];
      const hit = rects.filter((r) => r.lifeline === lifeline && p.y >= r.rect.y - 1 && p.y <= r.rect.y + r.rect.height + 1).sort((a, b) => b.depth - a.depth)[0];
      if (!hit) continue;
      e.points[i] = { x: other.x > p.x ? hit.rect.x + hit.rect.width : hit.rect.x, y: p.y };
    }
  }
  return rects.map((r) => r.rect);
}

function pointsRect(points: Pt[]): Rect {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

// ---- Text ------------------------------------------------------------------------

interface TProps { x: number; y: number; children: ReactNode; anchor?: 'start' | 'middle' | 'end'; bold?: boolean; italic?: boolean; underline?: boolean; fill?: string; size?: number; halo?: boolean }

function T({ x, y, children, anchor = 'start', bold, italic, underline, fill = DEFAULT_TEXT, size = FONT_SIZE, halo }: TProps) {
  return (
    <text
      x={x} y={y} textAnchor={anchor} fill={fill} fontFamily={FONT_FAMILY} fontSize={size}
      fontWeight={bold ? 700 : 400} fontStyle={italic ? 'italic' : 'normal'} textDecoration={underline ? 'underline' : undefined}
      dominantBaseline="central"
      {...(halo ? { stroke: PAPER, strokeWidth: 4, strokeLinejoin: 'round' as const, paintOrder: 'stroke' } : {})}
    >
      {children}
    </text>
  );
}

const colors = (v: Elem) => ({
  line: (v.lineColor as string) || DEFAULT_LINE,
  fill: (v.fillColor as string) || DEFAULT_FILL,
  text: (v.fontColor as string) || DEFAULT_TEXT,
});

// ---- Nodes ---------------------------------------------------------------------------

function stickFigure(cx: number, top: number, h: number, line: string, fill: string) {
  const head = h * 0.13;
  const neck = top + head * 2;
  const hip = top + h * 0.58;
  return (
    <g stroke={line} strokeWidth={1.3} fill="none">
      <circle cx={cx} cy={top + head} r={head} fill={fill} />
      <path d={`M${cx} ${neck}V${hip}M${cx - h * 0.25} ${top + h * 0.33}H${cx + h * 0.25}M${cx} ${hip}L${cx - h * 0.22} ${top + h}M${cx} ${hip}L${cx + h * 0.22} ${top + h}`} />
    </g>
  );
}

function tabFrame(r: Rect, label: string, line: string, fill: string, text: string) {
  const w = Math.max(36, label.length * 7.5 + 16);
  return (
    <>
      <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} stroke={line} />
      <path d={`M${r.x} ${r.y + 20}H${r.x + w - 8}L${r.x + w} ${r.y + 12}V${r.y}`} fill="none" stroke={line} />
      <T x={r.x + 6} y={r.y + 10} bold fill={text}>{label}</T>
    </>
  );
}

function multiline(x: number, y: number, text: string, color: string, anchor: 'start' | 'middle' = 'start') {
  return String(text).split('\n').map((line, i) => (
    <T key={i} x={x} y={y + i * LINE_H} anchor={anchor} fill={color}>{line || ' '}</T>
  ));
}

export function NodeShape({ doc, layout }: { doc: Doc; layout: NodeLayout }) {
  const { view, model: m, shape, rect: r } = layout;
  const { line, fill, text } = colors(view);
  const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  const name = m?.name ?? '';
  const st = (m?.stereotype as string) ? `«${m!.stereotype}»` : '';

  switch (shape) {
    case 'classifier': {
      const cl = layout.classifier!;
      let y = r.y + HEADER_PAD + LINE_H / 2;
      const out: ReactNode[] = [<rect key="box" x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} stroke={line} />];
      cl.header.forEach((row, i) => out.push(<T key={`h${i}`} x={cx} y={y + i * LINE_H} anchor="middle" bold={row.bold} italic={row.italic} fill={text}>{row.text}</T>));
      y = r.y + HEADER_PAD * 2 + cl.header.length * LINE_H;
      cl.compartments.forEach((c, ci) => {
        out.push(<line key={`s${ci}`} x1={r.x} x2={r.x + r.width} y1={y} y2={y} stroke={line} />);
        c.rows.forEach((row, ri) => out.push(
          <T key={`r${ci}-${ri}`} x={r.x + ROW_PAD_X} y={y + HEADER_PAD + LINE_H / 2 + ri * LINE_H} underline={row.underline} italic={row.italic} fill={text}>{row.text}</T>,
        ));
        y += compartmentHeight(c);
      });
      if (cl.template) {
        const b = templateBox(r, cl.template);
        out.push(<rect key="tpl" x={b.x} y={b.y} width={b.width} height={b.height} fill={fill} stroke={line} strokeDasharray="4 3" />);
        out.push(<T key="tplt" x={b.x + 7} y={b.y + b.height / 2} italic fill={text}>{cl.template}</T>);
      }
      return <g>{out}</g>;
    }
    case 'lollipop':
      return (
        <g>
          <circle cx={cx} cy={cy} r={r.width / 2} fill={fill} stroke={line} strokeWidth={1.4} />
          <T x={cx} y={r.y + r.height + 12} anchor="middle" fill={text}>{name}</T>
        </g>
      );
    case 'pin':
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} stroke={line} />
          {m?._type === 'UMLOutputPin'
            ? <path d={`M${r.x + 4} ${cy - 3}l4 3-4 3`} fill="none" stroke={line} />
            : <path d={`M${r.x + 5} ${cy - 3}l4 3-4 3`} fill="none" stroke={line} strokeOpacity={0.45} />}
          {name && <T x={r.x + r.width + 4} y={r.y - 6} fill={text} size={11}>{name}</T>}
        </g>
      );
    case 'entryPoint':
      return (
        <g>
          <circle cx={cx} cy={cy} r={r.width / 2} fill={fill} stroke={line} strokeWidth={1.3} />
          {name && <T x={r.x + r.width + 4} y={r.y - 6} fill={text} size={11}>{name}</T>}
        </g>
      );
    case 'exitPoint': {
      const k = r.width / 2 * 0.62;
      return (
        <g stroke={line}>
          <circle cx={cx} cy={cy} r={r.width / 2} fill={fill} strokeWidth={1.3} />
          <path d={`M${cx - k} ${cy - k}L${cx + k} ${cy + k}M${cx + k} ${cy - k}L${cx - k} ${cy + k}`} />
          {name && <T x={r.x + r.width + 4} y={r.y - 6} fill={text} size={11}>{name}</T>}
        </g>
      );
    }
    case 'terminate':
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill="transparent" />
          <path d={`M${r.x} ${r.y}L${r.x + r.width} ${r.y + r.height}M${r.x + r.width} ${r.y}L${r.x} ${r.y + r.height}`} stroke={line} strokeWidth={2} />
        </g>
      );
    case 'sendSignal': {
      const tip = Math.min(18, r.height / 2);
      return (
        <g>
          <path d={`M${r.x} ${r.y}H${r.x + r.width - tip}L${r.x + r.width} ${cy}L${r.x + r.width - tip} ${r.y + r.height}H${r.x}Z`} fill={fill} stroke={line} />
          <T x={r.x + (r.width - tip) / 2} y={cy} anchor="middle" fill={text}>{name}</T>
        </g>
      );
    }
    case 'acceptEvent': {
      const notch = Math.min(18, r.height / 2);
      return (
        <g>
          <path d={`M${r.x} ${r.y}H${r.x + r.width}V${r.y + r.height}H${r.x}L${r.x + notch} ${cy}Z`} fill={fill} stroke={line} />
          <T x={r.x + (r.width + notch) / 2} y={cy} anchor="middle" fill={text}>{name}</T>
        </g>
      );
    }
    case 'timeEvent':
      return (
        <g>
          <path d={`M${r.x} ${r.y}H${r.x + r.width}L${r.x} ${r.y + r.height}H${r.x + r.width}Z`} fill={fill} stroke={line} />
          <T x={cx} y={r.y + r.height + 12} anchor="middle" fill={text}>{name}</T>
        </g>
      );
    case 'dataStore':
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} stroke={line} />
          <T x={cx} y={r.y + 14} anchor="middle" fill={text}>{m?._type === 'UMLDataStoreNode' ? '«datastore»' : '«centralBuffer»'}</T>
          <T x={cx} y={r.y + r.height / 2 + 9} anchor="middle" bold fill={text}>{name}</T>
        </g>
      );
    case 'object': {
      const rows = objectRows(doc, m);
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} stroke={line} />
          <T x={cx} y={r.y + 14} anchor="middle" bold underline fill={text}>{objectHeader(doc, m)}</T>
          {rows.length > 0 && <line x1={r.x} x2={r.x + r.width} y1={r.y + 28} y2={r.y + 28} stroke={line} />}
          {rows.map((row, i) => <T key={i} x={r.x + ROW_PAD_X} y={r.y + 28 + 5 + LINE_H / 2 + i * LINE_H} fill={text}>{row.text}</T>)}
        </g>
      );
    }
    case 'package': {
      const tabW = Math.min(r.width * 0.6, Math.max(60, name.length * 8 + 20));
      return (
        <g>
          <rect x={r.x} y={r.y} width={tabW} height={20} fill={fill} stroke={line} />
          <rect x={r.x} y={r.y + 20} width={r.width} height={r.height - 20} fill={fill} stroke={line} />
          <T x={r.x + 8} y={r.y + 10} bold fill={text}>{name}</T>
          {st && <T x={cx} y={r.y + 34} anchor="middle" fill={text}>{st}</T>}
        </g>
      );
    }
    case 'component':
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} stroke={line} />
          <g stroke={line} fill={fill}>
            <rect x={r.x + r.width - 26} y={r.y + 8} width={16} height={20} />
            <rect x={r.x + r.width - 30} y={r.y + 11} width={8} height={4} />
            <rect x={r.x + r.width - 30} y={r.y + 20} width={8} height={4} />
          </g>
          <T x={cx} y={r.y + 18} anchor="middle" fill={text}>{st || '«component»'}</T>
          <T x={cx} y={r.y + 36} anchor="middle" bold fill={text}>{name}</T>
        </g>
      );
    case 'artifact':
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} stroke={line} />
          <path d={`M${r.x + r.width - 24} ${r.y + 7}h9l5 5v14h-14z M${r.x + r.width - 15} ${r.y + 7}v5h5`} fill={fill} stroke={line} />
          <T x={cx} y={r.y + 18} anchor="middle" fill={text}>{st || '«artifact»'}</T>
          <T x={cx} y={r.y + 36} anchor="middle" bold fill={text}>{name}</T>
        </g>
      );
    case 'node3d': {
      const d = 12;
      return (
        <g stroke={line}>
          <path d={`M${r.x} ${r.y + d}l${d} ${-d}h${r.width - d}v${r.height - d}l${-d} ${d}`} fill={fill} />
          <path d={`M${r.x + r.width - d} ${r.y + d}l${d} ${-d}`} fill="none" />
          <rect x={r.x} y={r.y + d} width={r.width - d} height={r.height - d} fill={fill} />
          {st && <T x={r.x + (r.width - d) / 2} y={r.y + d + 14} anchor="middle" fill={text}>{st}</T>}
          <T x={r.x + (r.width - d) / 2} y={r.y + d + (st ? 32 : 16)} anchor="middle" bold fill={text}>{name}</T>
        </g>
      );
    }
    case 'port':
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} stroke={line} />
          {name && <T x={r.x + r.width + 4} y={r.y - 6} fill={text} size={11}>{name}</T>}
        </g>
      );
    case 'part': {
      const type = m ? (typeof m.type === 'string' ? m.type : doc.elements[m.type?.$ref]?.name ?? '') : '';
      const label = `${name}${type ? ` : ${type}` : ''}${m?.multiplicity ? ` [${m.multiplicity}]` : ''}`;
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} stroke={line} />
          <T x={cx} y={cy} anchor="middle" fill={text}>{label}</T>
        </g>
      );
    }
    case 'collaboration':
      return (
        <g>
          <ellipse cx={cx} cy={cy} rx={r.width / 2} ry={r.height / 2} fill={fill} stroke={line} strokeDasharray="6 4" />
          <T x={cx} y={cy} anchor="middle" bold fill={text}>{name}</T>
        </g>
      );
    case 'actor':
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill="transparent" stroke="none" />
          {stickFigure(cx, r.y + 2, r.height - 4, line, fill)}
          <T x={cx} y={r.y + r.height + 12} anchor="middle" bold fill={text}>{name}</T>
        </g>
      );
    case 'useCase':
      return (
        <g>
          <ellipse cx={cx} cy={cy} rx={r.width / 2} ry={r.height / 2} fill={fill} stroke={line} />
          {st && <T x={cx} y={cy - 9} anchor="middle" fill={text}>{st}</T>}
          <T x={cx} y={st ? cy + 8 : cy} anchor="middle" fill={text} italic={!!m?.isAbstract}>{name}</T>
        </g>
      );
    case 'subject':
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} stroke={line} />
          <T x={cx} y={r.y + 16} anchor="middle" bold fill={text}>{name}</T>
        </g>
      );
    case 'note': {
      const f = (view.fillColor as string) || '#fffbe5';
      return (
        <g>
          <path d={`M${r.x} ${r.y}H${r.x + r.width - 12}L${r.x + r.width} ${r.y + 12}V${r.y + r.height}H${r.x}Z`} fill={f} stroke={line} />
          <path d={`M${r.x + r.width - 12} ${r.y}V${r.y + 12}H${r.x + r.width}`} fill="none" stroke={line} />
          {multiline(r.x + 8, r.y + 8 + LINE_H / 2, String(view.text ?? ''), text)}
        </g>
      );
    }
    case 'text':
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill="transparent" />
          {multiline(r.x + 4, r.y + 2 + LINE_H / 2, String(view.text ?? ''), text)}
        </g>
      );
    case 'lifeline': {
      const actor = !!m?.isActor;
      const headH = actor ? 60 : 40;
      const label = lifelineLabel(doc, m);
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill="transparent" />
          {actor ? (
            <>
              {stickFigure(cx, r.y, 40, line, fill)}
              <T x={cx} y={r.y + 50} anchor="middle" bold fill={text}>{label}</T>
            </>
          ) : (
            <>
              <rect x={r.x} y={r.y} width={r.width} height={headH} fill={fill} stroke={line} />
              <T x={cx} y={r.y + headH / 2} anchor="middle" bold fill={text}>{label}</T>
            </>
          )}
          <line x1={cx} x2={cx} y1={r.y + headH} y2={r.y + r.height} stroke={line} strokeDasharray="6 4" />
        </g>
      );
    }
    case 'commLifeline': {
      const label = lifelineLabel(doc, m);
      if (m?.isActor) {
        return (
          <g>
            <rect x={r.x} y={r.y} width={r.width} height={r.height} fill="transparent" />
            {stickFigure(cx, r.y - 44, 40, line, fill)}
            <T x={cx} y={cy} anchor="middle" bold fill={text}>{label}</T>
          </g>
        );
      }
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} stroke={line} />
          <T x={cx} y={cy} anchor="middle" bold fill={text}>{label}</T>
        </g>
      );
    }
    case 'fragment': {
      const ops = m ? childrenIn(doc, m, 'operands') : [];
      const label = String(m?.interactionOperator ?? 'alt');
      const bodyTop = r.y + 22;
      const h = (r.height - 22) / Math.max(1, ops.length);
      return (
        <g>
          {tabFrame(r, label, line, fill === DEFAULT_FILL ? 'transparent' : fill, text)}
          {ops.map((op, i) => (
            <g key={op._id}>
              {i > 0 && <line x1={r.x} x2={r.x + r.width} y1={bodyTop + h * i} y2={bodyTop + h * i} stroke={line} strokeDasharray="6 4" />}
              {op.guard && <T x={r.x + 10} y={bodyTop + h * i + (i === 0 ? 6 : 12)} fill={text}>[{op.guard}]</T>}
            </g>
          ))}
        </g>
      );
    }
    case 'frame': {
      const ref = m?.frameKind === 'ref';
      return (
        <g>
          {tabFrame(r, ref ? 'ref' : 'sd', line, fill, text)}
          {ref ? <T x={cx} y={cy + 8} anchor="middle" fill={text}>{name}</T> : <T x={r.x + 38} y={r.y + 10} fill={text}>{name}</T>}
        </g>
      );
    }
    case 'timingLifeline': return <TimingLifeline r={r} m={m} line={line} fill={fill} text={text} />;
    case 'timeRuler': {
      const step = Math.max(10, Number(view.tickSpacing) || 40);
      const ticks: ReactNode[] = [];
      for (let x = 0, i = 0; x <= r.width; x += step, i++) {
        ticks.push(<line key={`l${i}`} x1={r.x + x} x2={r.x + x} y1={r.y + 4} y2={r.y + (i % 5 === 0 ? 14 : 10)} stroke={line} />);
        if (i % 5 === 0) ticks.push(<T key={`t${i}`} x={r.x + x} y={r.y + 24} anchor="middle" size={10} fill={text}>{`${i * step}${view.unit ?? ''}`}</T>);
      }
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill="transparent" />
          <line x1={r.x} x2={r.x + r.width} y1={r.y + 4} y2={r.y + 4} stroke={line} />
          {ticks}
        </g>
      );
    }
    case 'initial':
      return <circle cx={cx} cy={cy} r={r.width / 2} fill={(view.fillColor as string) || line} stroke={line} />;
    case 'final': case 'finalState':
      return (
        <g>
          <circle cx={cx} cy={cy} r={r.width / 2} fill={fill} stroke={line} />
          <circle cx={cx} cy={cy} r={r.width / 2 - 5} fill={line} />
        </g>
      );
    case 'flowFinal': {
      const k = r.width / 2 * 0.7;
      return (
        <g stroke={line}>
          <circle cx={cx} cy={cy} r={r.width / 2} fill={fill} />
          <path d={`M${cx - k} ${cy - k}L${cx + k} ${cy + k}M${cx + k} ${cy - k}L${cx - k} ${cy + k}`} />
        </g>
      );
    }
    case 'action':
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} rx={10} fill={fill} stroke={line} />
          <T x={cx} y={cy} anchor="middle" fill={text}>{name}</T>
        </g>
      );
    case 'decision': case 'choice':
      return (
        <g>
          <polygon points={`${cx},${r.y} ${r.x + r.width},${cy} ${cx},${r.y + r.height} ${r.x},${cy}`} fill={fill} stroke={line} />
          {shape === 'decision' && name && !/^Decision\d+$/.test(name) && <T x={r.x + r.width + 4} y={r.y - 4} fill={text} size={11}>{name}</T>}
        </g>
      );
    case 'fork':
      return <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={line} stroke={line} />;
    case 'objectNode':
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} stroke={line} />
          <T x={cx} y={cy} anchor="middle" fill={text}>{name}</T>
        </g>
      );
    case 'swimlane':
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} stroke={line} />
          <line x1={r.x} x2={r.x + r.width} y1={r.y + 26} y2={r.y + 26} stroke={line} />
          <T x={cx} y={r.y + 13} anchor="middle" bold fill={text}>{name}</T>
        </g>
      );
    case 'state': {
      const acts = stateActivities(doc, m);
      const bands = stateRegionBands(doc, m, r);
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} rx={12} fill={fill} stroke={line} />
          <T x={cx} y={r.y + 14} anchor="middle" bold fill={text}>{name}</T>
          <line x1={r.x} x2={r.x + r.width} y1={r.y + STATE_HEADER_H} y2={r.y + STATE_HEADER_H} stroke={line} />
          {acts.map((a, i) => <T key={i} x={r.x + 8} y={r.y + STATE_HEADER_H + 4 + LINE_H / 2 + i * LINE_H} fill={text}>{a}</T>)}
          {/* Orthogonal regions are separated by dashed lines. */}
          {bands.slice(1).map((b, i) => <line key={`rg${i}`} x1={r.x} x2={r.x + r.width} y1={b.y} y2={b.y} stroke={line} strokeDasharray="6 4" />)}
        </g>
      );
    }
    case 'history':
      return (
        <g>
          <circle cx={cx} cy={cy} r={r.width / 2} fill={fill} stroke={line} />
          <T x={cx} y={cy + 1} anchor="middle" bold fill={text} size={12}>{m?.kind === 'deepHistory' ? 'H*' : 'H'}</T>
        </g>
      );
    case 'junction':
      return <circle cx={cx} cy={cy} r={r.width / 2} fill={line} />;
    default:
      return (
        <g>
          <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} stroke={line} strokeDasharray="4 3" />
          <T x={cx} y={cy} anchor="middle" fill={text}>{name || view._type.replace(/^UML|View$/g, '')}</T>
        </g>
      );
  }
}

function TimingLifeline({ r, m, line, fill, text }: { r: Rect; m: Elem | undefined; line: string; fill: string; text: string }) {
  const states = String(m?.timingStates ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
  const nameW = 26, stateW = Math.max(60, ...states.map((s) => s.length * 7 + 14));
  const area = { x: r.x + nameW + stateW, y: r.y + 8, w: r.width - nameW - stateW - 8, h: r.height - 16 };
  const rowH = area.h / Math.max(1, states.length);
  const rowY = (s: string) => area.y + rowH * (states.indexOf(s) + 0.5);
  const events = String(m?.timingTimeline ?? '').split('\n')
    .map((l) => l.trim().match(/^(-?\d+(?:\.\d+)?)\s+(.+)$/)).filter((x): x is RegExpMatchArray => !!x)
    .map((x) => ({ t: Number(x[1]), s: x[2].trim() })).filter((e) => states.includes(e.s)).sort((a, b) => a.t - b.t);
  let d = '';
  events.forEach((ev, i) => {
    const x = area.x + Math.min(area.w, Math.max(0, ev.t));
    const y = rowY(ev.s);
    d += i === 0 ? `M${x} ${y}` : `H${x}V${y}`;
  });
  if (events.length) d += `H${area.x + area.w}`;
  return (
    <g>
      <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={fill} stroke={line} />
      <line x1={r.x + nameW} x2={r.x + nameW} y1={r.y} y2={r.y + r.height} stroke={line} />
      <text x={r.x + nameW / 2} y={r.y + r.height / 2} transform={`rotate(-90 ${r.x + nameW / 2} ${r.y + r.height / 2})`} textAnchor="middle" dominantBaseline="central" fontFamily={FONT_FAMILY} fontSize={FONT_SIZE} fontWeight={700} fill={text}>{m?.name ?? ''}</text>
      {states.map((s) => (
        <g key={s}>
          <T x={r.x + nameW + 6} y={rowY(s)} fill={text}>{s}</T>
          <line x1={area.x} x2={area.x + area.w} y1={rowY(s)} y2={rowY(s)} stroke="#d5d9de" strokeDasharray="2 3" />
        </g>
      ))}
      {d && <path d={d} fill="none" stroke={line} strokeWidth={2} />}
    </g>
  );
}

// ---- Edges -----------------------------------------------------------------------------

function headShape(kind: Head, tip: Pt, angle: number, line: string): ReactNode {
  if (kind === 'none') return null;
  const rot = (dx: number, dy: number) => ({
    x: tip.x + dx * Math.cos(angle) - dy * Math.sin(angle),
    y: tip.y + dx * Math.sin(angle) + dy * Math.cos(angle),
  });
  const pts = (list: [number, number][]) => list.map(([dx, dy]) => { const p = rot(dx, dy); return `${p.x},${p.y}`; }).join(' ');
  switch (kind) {
    case 'open': return <polyline points={pts([[-11, -6], [0, 0], [-11, 6]])} fill="none" stroke={line} />;
    case 'filled': return <polygon points={pts([[-11, -5.5], [0, 0], [-11, 5.5]])} fill={line} stroke={line} />;
    case 'triangle': return <polygon points={pts([[-15, -8], [0, 0], [-15, 8]])} fill={PAPER} stroke={line} />;
    case 'diamond': return <polygon points={pts([[0, 0], [-9, -5.5], [-18, 0], [-9, 5.5]])} fill={PAPER} stroke={line} />;
    case 'filledDiamond': return <polygon points={pts([[0, 0], [-9, -5.5], [-18, 0], [-9, 5.5]])} fill={line} stroke={line} />;
    case 'socket': {
      // A half circle around the ball: the line stops 4 px short of the ball
      // (see edges.ts), and the ball's centre lies 16 px further on.
      const a = rot(16, -16), b = rot(16, 16);
      return <path d={`M${a.x} ${a.y}A16 16 0 0 0 ${b.x} ${b.y}`} fill="none" stroke={line} strokeWidth={1.4} />;
    }
    case 'cross': {
      const a = rot(-6, -6), b = rot(6, 6), c = rot(-6, 6), d = rot(6, -6);
      return (
        <g stroke={line} strokeWidth={1.6}>
          <polygon points={pts([[-11, -5.5], [0, 0], [-11, 5.5]])} fill={line} />
          <path d={`M${a.x} ${a.y}L${b.x} ${b.y}M${c.x} ${c.y}L${d.x} ${d.y}`} />
        </g>
      );
    }
  }
}

export function EdgeShape({ layout }: { layout: EdgeLayout }) {
  const { view, points, dashed, tailHead, headHead, labels, commArrow } = layout;
  const line = (view.lineColor as string) || DEFAULT_LINE;
  const text = (view.fontColor as string) || DEFAULT_TEXT;
  const n = points.length;
  const headAngle = Math.atan2(points[n - 1].y - points[n - 2].y, points[n - 1].x - points[n - 2].x);
  const tailAngle = Math.atan2(points[0].y - points[1].y, points[0].x - points[1].x);
  const horizontal = Math.abs(Math.sin(pointAlong(points, 0.5).angle)) < 0.3;

  const labelNodes = labels.map((l, i) => {
    let p: Pt;
    let anchor: 'start' | 'middle' | 'end' = 'middle';
    if (l.at === 'middle') {
      const { p: m, angle } = pointAlong(points, 0.5);
      const off = 11 + (l.slot ?? 0) * 15;
      p = horizontal ? { x: m.x, y: m.y - off } : { x: m.x + Math.abs(Math.sin(angle)) * off * 0.9 + 4, y: m.y - (l.slot ?? 0) * 15 };
      if (!horizontal) anchor = 'start';
    } else {
      p = endLabelPosition(points, l.at, l.side ?? 1, 20, 12);
    }
    return <T key={i} x={p.x} y={p.y} anchor={anchor} fill={text} halo size={12}>{l.text}</T>;
  });

  let arrow: ReactNode = null;
  if (commArrow) {
    const { p, angle } = pointAlong(points, 0.5);
    const a = commArrow.reverse ? angle + Math.PI : angle;
    const nx = -Math.sin(angle) * 10, ny = Math.cos(angle) * 10;
    const s = { x: p.x + nx - Math.cos(a) * 14, y: p.y + ny - Math.sin(a) * 14 };
    const e = { x: p.x + nx + Math.cos(a) * 14, y: p.y + ny + Math.sin(a) * 14 };
    arrow = (
      <g>
        <line x1={s.x} y1={s.y} x2={e.x} y2={e.y} stroke={line} strokeDasharray={commArrow.reverse ? '4 3' : undefined} />
        {headShape(commArrow.reverse ? 'open' : 'filled', e, a, line)}
      </g>
    );
  }

  return (
    <g>
      <path d={polylinePath(points)} fill="none" stroke={line} strokeWidth={1.2} strokeDasharray={dashed ? '6 4' : undefined} strokeLinejoin="round" />
      {headShape(tailHead, points[0], tailAngle, line)}
      {headShape(headHead, points[n - 1], headAngle, line)}
      {arrow}
      {labelNodes}
    </g>
  );
}

/** The full drawing of a diagram (no editing overlays). */
export function DiagramDrawing({ doc, scene }: { doc: Doc; scene: Scene }) {
  return (
    <>
      {scene.nodes.map((n) => <g key={n.view._id} className="node" data-view-id={n.view._id}><NodeShape doc={doc} layout={n} /></g>)}
      {scene.activations.map((a, i) => <rect key={`act${i}`} className="activation" x={a.x} y={a.y} width={a.width} height={a.height} fill={DEFAULT_FILL} stroke={DEFAULT_LINE} />)}
      {scene.edges.map((e) => <g key={e.view._id} className="edge" data-view-id={e.view._id}><EdgeShape layout={e} /></g>)}
    </>
  );
}

export const centerOf = center;
