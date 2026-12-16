// Layout of node views: which shape a view draws, the text it contains, and
// the size it needs. Rendering, hit testing, edge routing and export all use
// the same layout, so what you see is what is saved and exported.

import { refId, type Doc, type Elem } from '../model/core';
import { constraintTexts, formatAttribute, formatOperation, stereotypeText, templateSignature, typeName } from '../model/notation';
import { modelOf, stateActivities, STATE_HEADER_H, viewRect, type Rect } from '../model/project';
import type { Outline } from './geometry';

export const FONT_FAMILY = "'Helvetica Neue', Helvetica, Arial, sans-serif";
export const FONT_SIZE = 13;
export const LINE_H = 17;
const PAD_X = 8;
const PAD_Y = 5;

let ctx: CanvasRenderingContext2D | null | undefined;
const widthCache = new Map<string, number>();

/** Text width in px for the diagram font (canvas measurement, cached). */
export function textWidth(text: string, bold = false, size = FONT_SIZE): number {
  const key = `${bold ? 'b' : 'n'}${size}:${text}`;
  const hit = widthCache.get(key);
  if (hit !== undefined) return hit;
  if (ctx === undefined) {
    try {
      ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
    } catch {
      ctx = null;
    }
  }
  let w: number;
  if (ctx) {
    ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT_FAMILY}`;
    w = ctx.measureText(text).width;
  } else {
    w = text.length * size * (bold ? 0.6 : 0.55);
  }
  if (widthCache.size > 5000) widthCache.clear();
  widthCache.set(key, w);
  return w;
}

export type Shape =
  | 'classifier' | 'object' | 'package' | 'component' | 'artifact' | 'node3d' | 'port' | 'part' | 'collaboration'
  | 'actor' | 'useCase' | 'subject' | 'note' | 'text'
  | 'lifeline' | 'commLifeline' | 'fragment' | 'timingLifeline' | 'timeRuler' | 'frame'
  | 'initial' | 'final' | 'flowFinal' | 'action' | 'decision' | 'fork' | 'objectNode' | 'swimlane'
  | 'state' | 'finalState' | 'history' | 'junction' | 'choice' | 'generic'
  | 'lollipop' | 'pin' | 'entryPoint' | 'exitPoint' | 'terminate' | 'sendSignal' | 'acceptEvent' | 'timeEvent' | 'dataStore';

const VIEW_SHAPES: Record<string, Shape> = {
  UMLClassView: 'classifier', UMLInterfaceView: 'classifier', UMLEnumerationView: 'classifier', UMLDataTypeView: 'classifier',
  UMLPrimitiveTypeView: 'classifier', UMLSignalView: 'classifier',
  UMLObjectView: 'object', UMLPackageView: 'package', UMLModelView: 'package', UMLSubsystemView: 'package',
  UMLComponentView: 'component', UMLArtifactView: 'artifact', UMLNodeView: 'node3d', UMLNodeInstanceView: 'node3d',
  UMLPortView: 'port', UMLPartView: 'part', UMLCollaborationView: 'collaboration',
  UMLActorView: 'actor', UMLUseCaseView: 'useCase', UMLUseCaseSubjectView: 'subject',
  UMLNoteView: 'note', UMLTextView: 'text',
  UMLSeqLifelineView: 'lifeline', UMLCommLifelineView: 'commLifeline', UMLCombinedFragmentView: 'fragment',
  UMLTimingLifelineView: 'timingLifeline', UMLTimeRulerView: 'timeRuler', UMLFrameView: 'frame',
  UMLObjectNodeView: 'objectNode', UMLSwimlaneView: 'swimlane',
  UMLStateView: 'state', UMLFinalStateView: 'finalState',
  UMLInputPinView: 'pin', UMLOutputPinView: 'pin', UMLCentralBufferNodeView: 'dataStore', UMLDataStoreNodeView: 'dataStore',
};

export function shapeOf(doc: Doc, view: Elem): Shape {
  const m = modelOf(doc, view);
  if (view._type === 'UMLControlNodeView') {
    switch (m?._type) {
      case 'UMLInitialNode': return 'initial';
      case 'UMLActivityFinalNode': return 'final';
      case 'UMLFlowFinalNode': return 'flowFinal';
      case 'UMLDecisionNode': case 'UMLMergeNode': return 'decision';
      default: return 'fork';
    }
  }
  if (view._type === 'UMLPseudostateView') {
    switch (m?.kind) {
      case 'initial': return 'initial';
      case 'choice': return 'choice';
      case 'junction': return 'junction';
      case 'terminate': return 'terminate';
      case 'fork': case 'join': return 'fork';
      case 'entryPoint': return 'entryPoint';
      case 'exitPoint': return 'exitPoint';
      default: return 'history';
    }
  }
  if (view._type === 'UMLActionView') {
    if (m?.frameKind) return 'frame';
    switch (m?.kind) {
      case 'sendSignal': return 'sendSignal';
      case 'acceptSignal': case 'acceptEvent': return 'acceptEvent';
      case 'timeEvent': return 'timeEvent';
      default: return 'action';
    }
  }
  // An interface can be drawn as a "ball" (provided interface notation).
  if (view._type === 'UMLInterfaceView' && view.stereotypeDisplay === 'icon') return 'lollipop';
  return VIEW_SHAPES[view._type] ?? 'generic';
}

export function outlineOf(shape: Shape): Outline {
  switch (shape) {
    case 'useCase': case 'initial': case 'final': case 'flowFinal': case 'finalState': case 'history': case 'junction': case 'collaboration':
    case 'lollipop': case 'entryPoint': case 'exitPoint':
      return 'ellipse';
    case 'decision': case 'choice':
      return 'diamond';
    default:
      return 'rect';
  }
}

/** Shapes drawn beneath others and that carry their contents when moved. */
export const CONTAINER_SHAPES = new Set<Shape>(['package', 'subject', 'swimlane', 'fragment', 'frame', 'node3d', 'component', 'classifier', 'timingLifeline', 'state', 'action', 'sendSignal', 'acceptEvent']);
/** Shapes that may never be resized. */
export const FIXED_SHAPES = new Set<Shape>(['initial', 'final', 'flowFinal', 'finalState', 'history', 'junction', 'port', 'decision', 'choice', 'lollipop', 'pin', 'entryPoint', 'exitPoint', 'terminate', 'timeEvent']);
/** Small shapes that sit on their owner's border and move with it. */
export const BOUNDARY_SHAPES = new Set<Shape>(['port', 'pin', 'entryPoint', 'exitPoint']);
/** Size of a provided-interface ball. */
export const LOLLIPOP = 24;

// ---- Classifier compartments ---------------------------------------------------

export interface TextRow { id?: string; text: string; bold?: boolean; italic?: boolean; underline?: boolean; kind?: 'attribute' | 'operation' | 'literal' | 'slot' }
export interface Compartment { kind: 'attributes' | 'operations' | 'literals' | 'slots'; rows: TextRow[] }
export interface ClassifierLayout {
  header: TextRow[];
  compartments: Compartment[];
  minWidth: number;
  minHeight: number;
  /** Template parameters, drawn in a dashed box on the top-right corner. */
  template?: string;
}

/** The dashed template-parameter box of a classifier drawn at `r`. */
export function templateBox(r: Rect, sig: string): Rect {
  const w = Math.ceil(textWidth(sig) + 14), h = LINE_H + 6;
  return { x: r.x + r.width - Math.min(w, r.width) * 0.75, y: r.y - h / 2 - 2, width: w, height: h };
}

const DEFAULT_STEREOTYPE: Record<string, string> = {
  UMLInterface: 'interface', UMLEnumeration: 'enumeration', UMLDataType: 'dataType', UMLPrimitiveType: 'primitive', UMLSignal: 'signal',
};

export function classifierLayout(doc: Doc, view: Elem, m: Elem | undefined): ClassifierLayout {
  const header: TextRow[] = [];
  const st = stereotypeText(m, m ? DEFAULT_STEREOTYPE[m._type] : undefined);
  if (st) header.push({ text: st });
  header.push({ text: m?.name || '(unnamed)', bold: true, italic: !!m?.isAbstract });
  for (const c of constraintTexts(doc, m)) header.push({ text: c, italic: true });
  const template = templateSignature(doc, m) || undefined;
  const compartments: Compartment[] = [];
  const els = (field: string) => ((m?.[field] ?? []) as string[]).map((id) => doc.elements[id]).filter(Boolean);
  if (m?._type === 'UMLEnumeration') {
    compartments.push({ kind: 'literals', rows: els('literals').map((l) => ({ id: l._id, text: l.name ?? '', kind: 'literal' })) });
  }
  if (!view.suppressAttributes) {
    const attrs = els('attributes').filter((a) => a._type === 'UMLAttribute');
    if (m?._type !== 'UMLEnumeration' || attrs.length) {
      compartments.push({ kind: 'attributes', rows: attrs.map((a) => ({ id: a._id, text: formatAttribute(doc, a, view.showVisibility !== false), underline: !!a.isStatic, kind: 'attribute' })) });
    }
  }
  if (!view.suppressOperations) {
    const ops = els('operations');
    if (m?._type !== 'UMLEnumeration' || ops.length) {
      compartments.push({ kind: 'operations', rows: ops.map((o) => ({ id: o._id, text: formatOperation(doc, o, view.showVisibility !== false), underline: !!o.isStatic, italic: !!o.isAbstract, kind: 'operation' })) });
    }
  }
  const allRows = [...header, ...compartments.flatMap((c) => c.rows)];
  const minWidth = Math.max(80, ...allRows.map((r) => textWidth(r.text, r.bold) + PAD_X * 2 + 4), template ? textWidth(template) + 40 : 0);
  // The template box overlaps the top edge; leave room so it does not cover the name.
  const minHeight = header.length * LINE_H + PAD_Y * 2 + (template ? 8 : 0) + compartments.reduce((h, c) => h + compartmentHeight(c), 0);
  return { header, compartments, minWidth: Math.ceil(minWidth), minHeight: Math.ceil(minHeight), template };
}

export function compartmentHeight(c: Compartment): number {
  return (c.rows.length ? c.rows.length * LINE_H : 8) + PAD_Y * 2;
}

export const HEADER_PAD = PAD_Y;
export const ROW_PAD_X = PAD_X;

export function objectHeader(doc: Doc, m: Elem | undefined): string {
  const cls = m ? typeName(doc, m.classifier) : '';
  return `${m?.name ?? ''}${cls ? ` : ${cls}` : ''}`;
}

export function objectRows(doc: Doc, m: Elem | undefined): TextRow[] {
  return ((m?.slots ?? []) as string[]).map((id) => doc.elements[id]).filter(Boolean)
    .map((s) => ({ id: s._id, text: `${s.name ?? ''} = ${s.value ?? ''}`, kind: 'slot' as const }));
}

// ---- Node layout -------------------------------------------------------------------

export interface NodeLayout {
  view: Elem;
  model: Elem | undefined;
  shape: Shape;
  outline: Outline;
  /** The rectangle actually drawn (stored size grown to fit the contents). */
  rect: Rect;
  classifier?: ClassifierLayout;
}

/** Minimum content size for shapes with text. */
function minSize(doc: Doc, shape: Shape, view: Elem, m: Elem | undefined, cl?: ClassifierLayout): { w: number; h: number } {
  const name = m?.name ?? '';
  switch (shape) {
    case 'classifier': return { w: cl!.minWidth, h: cl!.minHeight };
    case 'object': {
      const rows = objectRows(doc, m);
      return { w: Math.max(80, textWidth(objectHeader(doc, m), true) + 20, ...rows.map((r) => textWidth(r.text) + 20)), h: LINE_H + 12 + (rows.length ? rows.length * LINE_H + 10 : 0) };
    }
    case 'useCase': return { w: Math.max(100, textWidth(name) + 40), h: 50 };
    case 'state': {
      const acts = stateActivities(doc, m);
      return { w: Math.max(60, textWidth(name, true) + 24, ...acts.map((a) => textWidth(a) + 20)), h: Math.max(44, STATE_HEADER_H + (acts.length ? acts.length * LINE_H + 10 : 16)) };
    }
    case 'action': case 'objectNode': case 'commLifeline':
      return { w: Math.max(60, textWidth(name, shape !== 'action') + 24), h: 34 };
    case 'sendSignal': case 'acceptEvent':
      return { w: Math.max(80, textWidth(name) + 44), h: 40 };
    case 'dataStore':
      return { w: Math.max(90, textWidth(name, true) + 24, textWidth(m?._type === 'UMLDataStoreNode' ? '«datastore»' : '«centralBuffer»') + 20), h: 46 };
    case 'component': case 'artifact': case 'node3d': case 'collaboration':
      return { w: Math.max(100, textWidth(name, true) + 50), h: 50 };
    case 'package': return { w: Math.max(80, textWidth(name, true) + 30), h: 60 };
    case 'lifeline': return { w: Math.max(80, textWidth(lifelineLabel(doc, m), true) + 20), h: 120 };
    case 'note': {
      const lines = String(view.text ?? '').split('\n');
      return { w: Math.max(60, ...lines.map((l) => textWidth(l) + 28)), h: Math.max(36, lines.length * LINE_H + 16) };
    }
    case 'text': {
      const lines = String(view.text ?? '').split('\n');
      return { w: Math.max(20, ...lines.map((l) => textWidth(l) + 8)), h: Math.max(LINE_H, lines.length * LINE_H + 4) };
    }
    default: return { w: 8, h: 8 };
  }
}

export function lifelineLabel(doc: Doc, m: Elem | undefined): string {
  if (!m) return '';
  const r = refId(m.represent);
  const type = r ? typeName(doc, doc.elements[r]?.type) : '';
  return `${m.name ?? ''}${type ? ` : ${type}` : ''}`;
}

export function nodeLayout(doc: Doc, view: Elem): NodeLayout {
  const model = modelOf(doc, view);
  const shape = shapeOf(doc, view);
  const base = viewRect(view);
  if (shape === 'lollipop') {
    // Fixed-size ball centred where the interface box was.
    const rect = { x: base.x + base.width / 2 - LOLLIPOP / 2, y: base.y, width: LOLLIPOP, height: LOLLIPOP };
    return { view, model, shape, outline: 'ellipse', rect };
  }
  const cl = shape === 'classifier' ? classifierLayout(doc, view, model) : undefined;
  const min = minSize(doc, shape, view, model, cl);
  const rect = { x: base.x, y: base.y, width: Math.max(base.width, min.w), height: Math.max(base.height, min.h) };
  return { view, model, shape, outline: outlineOf(shape), rect, classifier: cl };
}

// ---- Text regions (for in-place editing) ------------------------------------------

export interface TextRegion {
  target: 'name' | 'text' | 'row';
  rowId?: string;
  /** Diagram coordinates of the editable area. */
  x: number; y: number; width: number; height: number;
  multiline?: boolean;
  align?: 'left' | 'center';
}

/** Editable text regions of a node, top to bottom. */
export function textRegions(doc: Doc, l: NodeLayout): TextRegion[] {
  const r = l.rect;
  const cx = r.x + 4, w = r.width - 8;
  switch (l.shape) {
    case 'classifier': {
      const cl = l.classifier!;
      const out: TextRegion[] = [];
      const nameIdx = cl.header.findIndex((h) => h.bold);
      out.push({ target: 'name', x: cx, y: r.y + HEADER_PAD + nameIdx * LINE_H, width: w, height: LINE_H, align: 'center' });
      let y = r.y + HEADER_PAD * 2 + cl.header.length * LINE_H;
      for (const c of cl.compartments) {
        c.rows.forEach((row, i) => out.push({ target: 'row', rowId: row.id, x: cx, y: y + HEADER_PAD + i * LINE_H, width: w, height: LINE_H }));
        y += compartmentHeight(c);
      }
      return out;
    }
    case 'object': {
      const rows = objectRows(doc, l.model);
      return [
        { target: 'name', x: cx, y: r.y + 6, width: w, height: LINE_H, align: 'center' },
        ...rows.map((row, i) => ({ target: 'row' as const, rowId: row.id, x: cx, y: r.y + 33 + i * LINE_H, width: w, height: LINE_H })),
      ];
    }
    case 'note':
      return [{ target: 'text', x: r.x + 4, y: r.y + 6, width: r.width - 16, height: Math.max(LINE_H, r.height - 10), multiline: true }];
    case 'text':
      return [{ target: 'text', x: r.x, y: r.y, width: Math.max(80, r.width), height: Math.max(LINE_H, r.height), multiline: true }];
    case 'actor': case 'lollipop': case 'timeEvent':
      return [{ target: 'name', x: r.x - 40, y: r.y + r.height + 3, width: r.width + 80, height: LINE_H, align: 'center' }];
    case 'state':
      return [{ target: 'name', x: cx, y: r.y + 5, width: w, height: LINE_H, align: 'center' }];
    case 'dataStore':
      return [{ target: 'name', x: cx, y: r.y + r.height / 2 + 1, width: w, height: LINE_H, align: 'center' }];
    case 'package': case 'subject': case 'swimlane': case 'fragment': case 'frame':
      return l.model ? [{ target: 'name', x: r.x + 4, y: r.y + 2, width: Math.max(120, r.width * 0.6), height: LINE_H, align: 'left' }] : [];
    case 'lifeline':
      return [{ target: 'name', x: cx, y: r.y + (l.model?.isActor ? 42 : 12), width: w, height: LINE_H, align: 'center' }];
    case 'timingLifeline':
      return [{ target: 'name', x: r.x + 2, y: r.y + 4, width: 120, height: LINE_H }];
    default:
      if (!l.model || FIXED_SHAPES.has(l.shape)) return l.model && FIXED_SHAPES.has(l.shape) ? [{ target: 'name', x: r.x + r.width + 4, y: r.y - LINE_H, width: 120, height: LINE_H }] : [];
      return [{ target: 'name', x: cx, y: r.y + r.height / 2 - LINE_H / 2, width: w, height: LINE_H, align: 'center' }];
  }
}

/** The editable region under a diagram point (or the node's primary region). */
export function regionAt(doc: Doc, l: NodeLayout, p: { x: number; y: number }): TextRegion | undefined {
  const regions = textRegions(doc, l);
  return regions.find((t) => p.y >= t.y - 2 && p.y <= t.y + t.height + 2 && p.x >= t.x - 4 && p.x <= t.x + t.width + 4) ?? regions[0];
}
