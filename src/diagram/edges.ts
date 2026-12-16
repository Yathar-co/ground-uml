// Edge layout: routes and visual style for every kind of connector.

import { refId, type Doc, type Elem } from '../model/core';
import { messageY, modelOf, topView } from '../model/project';
import { navigability, stereotypeText, transitionLabel, visibilitySymbol } from '../model/notation';
import { center, clipToOutline, obliqueRoute, parsePoints, rectilinearRoute, selfLoopRoute, type Pt } from './geometry';
import type { NodeLayout } from './layout';

export type Head = 'none' | 'open' | 'filled' | 'triangle' | 'diamond' | 'filledDiamond' | 'cross' | 'socket';

export interface EdgeLabel { text: string; at: 'middle' | 'tail' | 'head'; side?: 1 | -1; slot?: 0 | 1 }

export interface EdgeLayout {
  view: Elem;
  model: Elem | undefined;
  points: Pt[];
  dashed: boolean;
  tailHead: Head;
  headHead: Head;
  labels: EdgeLabel[];
  /** Communication messages draw a small arrow beside the line. */
  commArrow?: { reverse: boolean };
}

export function edgeEnds(doc: Doc, view: Elem): { tail: Elem | undefined; head: Elem | undefined } {
  return { tail: topView(doc, refId(view.tail)), head: topView(doc, refId(view.head)) };
}

export function edgeRoute(doc: Doc, view: Elem, layouts: Map<string, NodeLayout>): Pt[] | null {
  const { tail, head } = edgeEnds(doc, view);
  if (!tail || !head) return null;
  const a = layouts.get(tail._id), b = layouts.get(head._id);
  if (!a || !b) return null;

  if (view._type === 'UMLSeqMessageView') {
    const stored = parsePoints(view.points);
    const y = messageY(view) ?? center(a.rect).y;
    const x1 = center(a.rect).x, x2 = center(b.rect).x;
    if (tail._id === head._id) {
      const yy = stored.length >= 4 ? stored[stored.length - 1].y : y + 22;
      return [{ x: x1, y }, { x: x1 + 36, y }, { x: x1 + 36, y: yy }, { x: x1 + 2, y: yy }];
    }
    // A create message ends at the created lifeline's head box.
    const sort = modelOf(doc, view)?.messageSort;
    if (sort === 'createMessage') {
      const hx = x2 > x1 ? b.rect.x : b.rect.x + b.rect.width;
      return [{ x: x1, y }, { x: hx, y: Math.max(y, b.rect.y + 18) }];
    }
    return [{ x: x1, y }, { x: x2 + (x2 > x1 ? -1 : 1), y }];
  }

  // Bend points stored in the file (e.g. drawn in StarUML) are kept; the ends
  // are re-attached to the shapes' outlines so moved shapes stay connected.
  const stored = parsePoints(view.points);
  if (stored.length > 2) {
    const inner = stored.slice(1, -1);
    return [clipToOutline(a.rect, a.outline, inner[0]), ...inner, clipToOutline(b.rect, b.outline, inner[inner.length - 1])];
  }
  if (tail._id === head._id) return selfLoopRoute(a.rect);
  const ea = { rect: a.rect, outline: a.outline }, eb = { rect: b.rect, outline: b.outline };
  return Number(view.lineStyle) === 0 ? rectilinearRoute(ea, eb) : obliqueRoute(ea, eb);
}

/** Sequence numbers of messages in a diagram, ordered top to bottom. */
export function messageNumbers(views: Elem[]): Map<string, number> {
  const msgs = views.filter((v) => v._type === 'UMLSeqMessageView' || v._type === 'UMLCommMessageView')
    .map((v, i) => ({ v, y: messageY(v) ?? i * 1000 }));
  msgs.sort((a, b) => a.y - b.y);
  return new Map(msgs.map((m, i) => [m.v._id, i + 1]));
}

function endLabels(doc: Doc, endId: string | undefined, at: 'tail' | 'head'): EdgeLabel[] {
  const end = endId ? doc.elements[endId] : undefined;
  if (!end) return [];
  const out: EdgeLabel[] = [];
  if (end.name) out.push({ text: `${visibilitySymbol(end.visibility)}${end.name}`, at, side: -1 });
  if (end.multiplicity) out.push({ text: String(end.multiplicity), at, side: 1 });
  return out;
}

function aggregationHead(end: Elem | undefined): Head {
  if (!end) return 'none';
  if (end.aggregation === 'composite') return 'filledDiamond';
  if (end.aggregation === 'shared') return 'diamond';
  return navigability(end.navigable) === 'navigable' ? 'open' : 'none';
}

/** True when the edge ends at an interface drawn as a ball. */
function endsAtBall(doc: Doc, view: Elem): boolean {
  const head = topView(doc, refId(view.head));
  return head?._type === 'UMLInterfaceView' && head.stereotypeDisplay === 'icon';
}

export function edgeStyle(doc: Doc, view: Elem, points: Pt[], seq: Map<string, number>): EdgeLayout {
  const m = modelOf(doc, view);
  const base: EdgeLayout = { view, model: m, points, dashed: false, tailHead: 'none', headHead: 'none', labels: [] };
  const name = m?.name ? String(m.name) : '';
  const st = stereotypeText(m);
  const mid = (text: string, slot: 0 | 1 = 0): EdgeLabel => ({ text, at: 'middle', slot });
  const withName = (labels: EdgeLabel[]) => [...labels, ...(st ? [mid(st, 1)] : []), ...(name ? [mid(name)] : [])];

  switch (view._type) {
    case 'UMLAssociationView': {
      const e1 = m?.end1 ? doc.elements[m.end1] : undefined, e2 = m?.end2 ? doc.elements[m.end2] : undefined;
      return { ...base, tailHead: aggregationHead(e1), headHead: aggregationHead(e2), labels: withName([...endLabels(doc, m?.end1, 'tail'), ...endLabels(doc, m?.end2, 'head')]) };
    }
    case 'UMLLinkView': case 'UMLConnectorView': case 'UMLCommunicationPathView':
      return { ...base, labels: withName([...endLabels(doc, m?.end1, 'tail'), ...endLabels(doc, m?.end2, 'head')]) };
    case 'UMLGeneralizationView':
      return { ...base, headHead: 'triangle', labels: withName([]) };
    case 'UMLInterfaceRealizationView': case 'UMLRealizationView': case 'UMLComponentRealizationView':
      // Provided interface: a plain line to the ball (lollipop).
      if (endsAtBall(doc, view)) return { ...base, labels: withName([]) };
      return { ...base, dashed: true, headHead: 'triangle', labels: withName([]) };
    case 'UMLDependencyView': case 'UMLAbstractionView': case 'UMLDeploymentView':
      // Required interface: a socket cupping the ball.
      if (view._type === 'UMLDependencyView' && endsAtBall(doc, view)) {
        const n = points.length, a = points[n - 2], b = points[n - 1];
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const pts = [...points.slice(0, -1), { x: b.x - ((b.x - a.x) / len) * 4, y: b.y - ((b.y - a.y) / len) * 4 }];
        return { ...base, points: pts, headHead: 'socket', labels: withName([]) };
      }
      return { ...base, dashed: true, headHead: 'open', labels: withName([]) };
    case 'UMLAssociationClassLinkView':
      return { ...base, dashed: true };
    case 'UMLIncludeView':
      return { ...base, dashed: true, headHead: 'open', labels: [mid('«include»', 1), ...(name ? [mid(name)] : [])] };
    case 'UMLExtendView':
      return { ...base, dashed: true, headHead: 'open', labels: [mid('«extend»', 1), ...(name ? [mid(name)] : [])] };
    case 'UMLControlFlowView': case 'UMLObjectFlowView': {
      const guard = m?.guard ? `[${m.guard}]` : '';
      return { ...base, headHead: 'open', labels: [guard, name].filter(Boolean).map((t, i) => mid(t, i as 0 | 1)) };
    }
    case 'UMLTransitionView': {
      const label = m ? transitionLabel(doc, m) : '';
      return { ...base, headHead: 'open', labels: label ? [mid(label)] : [] };
    }
    case 'UMLSeqMessageView': case 'UMLCommMessageView': case 'UMLTimingMessageView': {
      const sort = m?.messageSort ?? 'synchCall';
      const n = seq.get(view._id);
      const args = m?.arguments ? `(${m.arguments})` : '';
      const text = `${n !== undefined && view._type !== 'UMLTimingMessageView' ? `${n}: ` : ''}${name}${args}`;
      const labels = [mid(text)];
      if (sort === 'createMessage') labels.push(mid('«create»', 1));
      if (view._type === 'UMLCommMessageView') {
        return { ...base, labels, commArrow: { reverse: sort === 'reply' } };
      }
      return {
        ...base,
        dashed: sort === 'reply' || sort === 'createMessage',
        headHead: sort === 'synchCall' ? 'filled' : sort === 'deleteMessage' ? 'cross' : 'open',
        labels,
      };
    }
    case 'UMLNoteLinkView':
      return { ...base, dashed: true };
    default:
      return { ...base, labels: name ? [mid(name)] : [] };
  }
}
