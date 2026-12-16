// Diagram editing operations. Every change goes through useProject.apply so
// it is undoable. These functions read the active diagram and selection from
// the workspace store and are shared by the canvas, menus and inspector.

import { DIAGRAM_TYPE_MAP } from '../../shared/diagramTypes';
import {
  CONTAINMENT_FIELDS, childIds, cloneSubtrees, descendants, insertElements, isViewType, moveChild, ref, refId, removeElems, reorderChild, updateElem, updateMany,
  type Doc, type Elem,
} from '../model/core';
import {
  ACTIVITY_NODE_TYPES, CLASSIFIER_TYPES, EDGE_KINDS, FEATURE_OWNERS, NODE_KINDS, PACKAGE_TYPES, resolveTool, STATE_VERTEX_TYPES,
} from '../model/kinds';
import {
  addAttribute, addLiteral, addOperand, addOperation, addSlot, addViewOf, applyAttributeText, applyOperationText, createEdge, createNode,
  diagramContext, diagramViews, isEdgeView, messageY, modelOf, typeLabel, viewRect, type Rect,
} from '../model/project';
import { buildScene } from '../diagram/render';
import { parsePoints, rectContains, serializePoints, type Pt } from '../diagram/geometry';
import { BOUNDARY_SHAPES, CONTAINER_SHAPES, FIXED_SHAPES, type NodeLayout } from '../diagram/layout';
import { useProject } from '../store/projectStore';
import { useWorkspace } from '../store/workspaceStore';

const ws = () => useWorkspace.getState();
const pj = () => useProject.getState();

function fail(err: unknown) {
  ws().log((err as Error).message, 'warn');
  return null;
}

export function activeDiagram(): Elem | undefined {
  const id = ws().activeDiagramId;
  return id ? pj().doc?.elements[id] : undefined;
}

/** Selects views on the canvas (and their model elements in the explorer/inspector). */
export function selectViews(viewIds: string[]) {
  const doc = pj().doc;
  if (!doc) return;
  const models = viewIds.map((v) => refId(doc.elements[v]?.model) ?? v);
  ws().selectViews(viewIds, models.length ? [...new Set(models)] : ws().activeDiagramId ? [ws().activeDiagramId!] : []);
}

// ---- Creation ----------------------------------------------------------------------

export function createNodeAt(tool: string, at: Pt, size?: { width: number; height: number }): string | null {
  const diagram = activeDiagram();
  if (!diagram) return null;
  const { node } = resolveTool(tool, diagram._type);
  if (!node) return fail(new Error(`${tool} is not a shape tool.`));
  let created: { viewId: string; modelId: string | null } | null = null;
  try {
    pj().apply(`Create ${node.label}`, (doc) => {
      const r = createNode(doc, diagram._id, node, at, size);
      created = r;
      return r.doc;
    });
  } catch (err) {
    return fail(err);
  }
  if (!created) return null;
  const { viewId, modelId } = created as { viewId: string; modelId: string | null };
  selectViews([viewId]);
  if (modelId || node.viewType === 'UMLNoteView' || node.viewType === 'UMLTextView') {
    // Start typing the name straight away, as in other modelling tools.
    const target = node.viewType === 'UMLNoteView' || node.viewType === 'UMLTextView' ? 'text' : 'name';
    if (!FIXED_NAMELESS.has(node.tool)) ws().setInlineEdit({ viewId, target });
  }
  return viewId;
}

const FIXED_NAMELESS = new Set(['UMLInitialNode', 'UMLActivityFinalNode', 'UMLFlowFinalNode', 'UMLForkNode', 'UMLDecisionNode', 'UMLInitialState', 'UMLFinalState', 'UMLChoice', 'UMLHistoryState', 'UMLJunction', 'UMLTimeRuler', 'UMLDeepHistoryState', 'UMLForkState', 'UMLJoinState', 'UMLTerminate']);

export function connectViews(tool: string, tailViewId: string, headViewId: string, y?: number): string | null {
  const diagram = activeDiagram();
  if (!diagram) return null;
  const { edge } = resolveTool(tool, diagram._type);
  if (!edge) return null;
  let viewId: string | null = null;
  let classViewId: string | undefined;
  try {
    pj().apply(`Create ${edge.label}`, (doc) => {
      const r = createEdge(doc, diagram._id, edge, tailViewId, headViewId, { y });
      viewId = r.viewId;
      classViewId = r.classViewId;
      return r.doc;
    });
  } catch (err) {
    return fail(err);
  }
  if (classViewId) {
    // An association class: name the new class straight away.
    selectViews([classViewId]);
    ws().setInlineEdit({ viewId: classViewId, target: 'name' });
  } else if (viewId) {
    selectViews([viewId]);
    if (edge.modelType === 'UMLMessage') ws().setInlineEdit({ viewId, target: 'name' });
  }
  return viewId;
}

/** Puts an existing model element on the active diagram (drag from the explorer). */
export function addExistingElement(modelId: string, at: Pt): string | null {
  const diagram = activeDiagram();
  const doc = pj().doc;
  if (!diagram || !doc) return null;
  const el = doc.elements[modelId];
  if (!el) return null;
  const overrides: Record<string, string> = { UMLCommunicationDiagram: 'UMLCommLifeline', UMLTimingDiagram: 'UMLTimingLifeline' };
  const kind = el._type === 'UMLLifeline' && overrides[diagram._type]
    ? NODE_KINDS[overrides[diagram._type]]
    : Object.values(NODE_KINDS).find((k) => k.modelType === el._type && !(k.init && 'frameKind' in k.init) && !(k.init && 'kind' in k.init && el.kind !== k.init.kind));
  if (!kind) return fail(new Error(`${typeLabel(el._type, el)} elements cannot be shown on a diagram.`));
  let viewId: string | null = null;
  pj().apply(`Add ${el.name ?? typeLabel(el._type)} to diagram`, (d) => {
    const r = addViewOf(d, diagram._id, modelId, kind.viewType, { x: at.x, y: at.y, width: kind.size[0], height: kind.size[1] });
    viewId = r.viewId;
    return r.doc;
  });
  if (viewId) selectViews([viewId]);
  return viewId;
}

// ---- Moving & resizing ------------------------------------------------------------

/** Views carried along when moving: selected nodes plus anything inside selected containers. */
export function movableSet(doc: Doc, diagramId: string, viewIds: string[]): { nodes: string[]; messages: string[] } {
  const scene = buildScene(doc, diagramId);
  const nodes = new Set<string>();
  const messages: string[] = [];
  const addWithContents = (l: NodeLayout) => {
    if (nodes.has(l.view._id)) return;
    nodes.add(l.view._id);
    for (const other of scene.nodes) {
      if (other.view._id === l.view._id) continue;
      // Ports, pins and entry/exit points on the border belong to the shape they sit on.
      if (BOUNDARY_SHAPES.has(other.shape) && l.model && other.model?._parent === l.model._id) { addWithContents(other); continue; }
      if (CONTAINER_SHAPES.has(l.shape) && rectContains(l.rect, other.rect) && other.rect.width * other.rect.height < l.rect.width * l.rect.height) addWithContents(other);
    }
  };
  for (const id of viewIds) {
    const l = scene.layouts.get(id);
    if (l) addWithContents(l);
    else if (doc.elements[id]?._type === 'UMLSeqMessageView') messages.push(id);
  }
  // Messages between moved lifelines keep their place relative to them.
  for (const v of diagramViews(doc, diagramId)) {
    if (v._type !== 'UMLSeqMessageView' || messages.includes(v._id)) continue;
    const t = refId(v.tail), h = refId(v.head);
    const tv = t ? topId(doc, t) : null, hv = h ? topId(doc, h) : null;
    if (tv && hv && nodes.has(tv) && nodes.has(hv)) messages.push(v._id);
  }
  return { nodes: [...nodes], messages };
}

function topId(doc: Doc, id: string): string {
  let v = doc.elements[id];
  while (v?._parent && isViewType(doc.elements[v._parent]?._type ?? '')) v = doc.elements[v._parent];
  return v?._id ?? id;
}

export function moveDoc(doc: Doc, set: { nodes: string[]; messages: string[] }, dx: number, dy: number): Doc {
  if (!dx && !dy) return doc;
  const patches: Record<string, Record<string, unknown>> = {};
  for (const id of set.nodes) {
    const v = doc.elements[id];
    if (v) patches[id] = { left: Math.round((Number(v.left) || 0) + dx), top: Math.round((Number(v.top) || 0) + dy) };
  }
  for (const id of set.messages) {
    const v = doc.elements[id];
    if (!v) continue;
    const pts = parsePoints(v.points).map((p) => ({ x: p.x + dx, y: p.y + dy }));
    patches[id] = { points: serializePoints(pts) };
  }
  return updateMany(doc, patches);
}

export function resizeDoc(doc: Doc, viewId: string, rect: Rect): Doc {
  return updateElem(doc, viewId, { left: Math.round(rect.x), top: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) });
}

export function nudgeSelection(dx: number, dy: number) {
  const diagram = activeDiagram();
  const doc = pj().doc;
  const sel = ws().selectedViews;
  if (!diagram || !doc || !sel.length) return;
  const set = movableSet(doc, diagram._id, sel);
  pj().apply('Move', (d) => moveDoc(d, set, dx, dy), { coalesce: `nudge:${sel.join()}` });
}

// ---- Deletion ----------------------------------------------------------------------

/** Removes the selected views from the diagram. Model elements stay in the model. */
export function deleteSelectedViews() {
  const sel = ws().selectedViews;
  if (!sel.length) return;
  pj().apply('Delete from Diagram', (doc) => removeElems(doc, sel).doc);
  ws().selectViews([], ws().activeDiagramId ? [ws().activeDiagramId!] : []);
}

/** Removes the selected elements from the model, with every view of them. */
export function deleteSelectionFromModel() {
  const doc = pj().doc;
  if (!doc) return;
  const sel = ws().selectedViews.length ? ws().selectedViews : ws().selection;
  const ids = [...new Set(sel.map((id) => refId(doc.elements[id]?.model) ?? id))].filter((id) => id !== doc.rootId);
  if (!ids.length) return;
  const names = ids.map((id) => doc.elements[id]?.name).filter(Boolean);
  pj().apply(`Delete ${names.length === 1 ? names[0] : `${ids.length} elements`}`, (d) => removeElems(d, ids).doc);
  ws().selectViews([], []);
  ws().log(`Deleted ${ids.length === 1 ? `"${names[0] ?? typeLabel(doc.elements[ids[0]]._type)}"` : `${ids.length} elements`} from the model.`);
}

// ---- Clipboard -----------------------------------------------------------------------

interface ClipData { doc: Doc; viewIds: string[]; modelIds: string[] }
let clipboard: ClipData | null = null;
let pasteCount = 0;

export function hasClipboard() {
  return !!clipboard;
}

export function copySelection(): boolean {
  const doc = pj().doc;
  const diagram = activeDiagram();
  const sel = ws().selectedViews;
  if (!doc || !diagram || !sel.length) return false;
  const selected = new Set(sel);
  // Edges come along only when both of their ends are copied.
  const views = diagramViews(doc, diagram._id).filter((v) => {
    if (!isEdgeView(v)) return selected.has(v._id);
    const t = refId(v.tail), h = refId(v.head);
    return !!t && !!h && selected.has(topId(doc, t)) && selected.has(topId(doc, h));
  });
  const modelIds = [...new Set(views.map((v) => refId(v.model)).filter((m): m is string => !!m && !!doc.elements[m]))];
  clipboard = { doc, viewIds: views.map((v) => v._id), modelIds };
  pasteCount = 0;
  ws().log(`Copied ${views.length} item${views.length === 1 ? '' : 's'}.`);
  return true;
}

export function cutSelection() {
  if (copySelection()) deleteSelectionFromModel();
}

/** Where pasted model elements belong in the target diagram's context. */
function ownerSlotFor(doc: Doc, diagramId: string, el: Elem): { parentId: string; field: string } | null {
  const ctx = diagramContext(doc, diagramId);
  const t = el._type;
  if (t === 'UMLLifeline') return ctx.interaction ? { parentId: ctx.interaction, field: 'participants' } : null;
  if (t === 'UMLMessage') return ctx.interaction ? { parentId: ctx.interaction, field: 'messages' } : null;
  if (t === 'UMLCombinedFragment') return ctx.interaction ? { parentId: ctx.interaction, field: 'fragments' } : null;
  if (ACTIVITY_NODE_TYPES.has(t)) return ctx.activity ? { parentId: ctx.activity, field: 'nodes' } : null;
  if (t === 'UMLControlFlow' || t === 'UMLObjectFlow') return ctx.activity ? { parentId: ctx.activity, field: 'edges' } : null;
  if (t === 'UMLActivityPartition') return ctx.activity ? { parentId: ctx.activity, field: 'groups' } : null;
  if (STATE_VERTEX_TYPES.has(t)) return ctx.region ? { parentId: ctx.region, field: 'vertices' } : null;
  if (t === 'UMLTransition') return ctx.region ? { parentId: ctx.region, field: 'transitions' } : null;
  return { parentId: ctx.pkg, field: 'ownedElements' };
}

export function paste() {
  const diagram = activeDiagram();
  const target = pj().doc;
  if (!clipboard || !diagram || !target) return;
  const src = clipboard.doc;
  pasteCount++;
  const offset = 20 * pasteCount;
  // Model elements whose owner is also copied come along as descendants.
  const modelSet = new Set(clipboard.modelIds);
  const modelRoots = clipboard.modelIds.filter((id) => !src.elements[id]._parent || !ancestorsIn(src, id, modelSet));
  const models = cloneSubtrees(src, modelRoots);
  const views = cloneSubtrees(src, clipboard.viewIds);
  const remap = (v: unknown) => {
    const r = refId(v);
    return r && models.idMap.has(r) ? ref(models.idMap.get(r)!) : r && views.idMap.has(r) ? ref(views.idMap.get(r)!) : v;
  };
  const viewEls = views.elements.map((v) => {
    const out: Elem = { ...v };
    for (const k of ['model', 'head', 'tail', 'hostEdge']) if (k in out) out[k] = remap(out[k]);
    if (clipboard!.viewIds.includes([...views.idMap.entries()].find(([, n]) => n === v._id)?.[0] ?? '')) {
      if ('left' in out) { out.left = (Number(out.left) || 0) + offset; out.top = (Number(out.top) || 0) + offset; }
      if (out._type === 'UMLSeqMessageView') out.points = serializePoints(parsePoints(out.points).map((p) => ({ x: p.x + offset, y: p.y + offset })));
    }
    return out;
  });
  // cloneSubtrees already points references inside the copied set at the copies.
  // Relationships owned by a copied element whose other end was not copied are left out.
  const newIds = new Set(models.elements.map((m) => m._id));
  const byNewId = new Map(models.elements.map((m) => [m._id, m]));
  const endsOutside = (m: Elem) => {
    const ends = [m.source, m.target, ...[m.end1, m.end2].map((e) => (typeof e === 'string' ? byNewId.get(e)?.reference : undefined))];
    return ends.some((r) => refId(r) && !newIds.has(refId(r)!));
  };
  const dropped = new Set<string>();
  for (const m of models.elements) {
    if ((m.source !== undefined || m.end1 !== undefined) && endsOutside(m) && !modelRoots.some((r) => models.idMap.get(r) === m._id)) {
      for (const d of models.elements.filter((x) => x._id === m._id || isInside(x, m._id, byNewId))) dropped.add(d._id);
    }
  }
  const modelEls = models.elements
    .filter((m) => !dropped.has(m._id))
    .map((m) => {
      const out: Elem = { ...m };
      for (const k of childFields(m)) if (Array.isArray(out[k])) out[k] = (out[k] as string[]).filter((c) => !dropped.has(c));
      return out;
    });
  try {
    pj().apply('Paste', (doc) => {
      const roots: { id: string; parentId: string; field: string }[] = [];
      const cloneOf = (old: string) => models.idMap.get(old)!;
      for (const old of modelRoots) {
        const el = src.elements[old];
        let slot: { parentId: string; field: string } | null;
        const srcRef = refId(el.source) ?? (el.end1 ? refId(src.elements[el.end1]?.reference) : null);
        if (srcRef) {
          const newSrc = models.idMap.get(srcRef) ?? (doc.elements[srcRef] ? srcRef : null);
          slot = el._type === 'UMLMessage' || el._type === 'UMLTransition' || el._type === 'UMLControlFlow' || el._type === 'UMLObjectFlow'
            ? ownerSlotFor(doc, diagram._id, el)
            : newSrc ? { parentId: newSrc, field: 'ownedElements' } : null;
        } else if (el._type === 'UMLAttribute' || el._type === 'UMLPort') {
          const owner = el._parent ? models.idMap.get(el._parent) ?? (doc.elements[el._parent] ? el._parent : null) : null;
          slot = owner ? { parentId: owner, field: 'attributes' } : null;
        } else slot = ownerSlotFor(doc, diagram._id, el);
        if (!slot) throw new Error(`Cannot paste ${typeLabel(el._type, el)} into this diagram.`);
        roots.push({ id: cloneOf(old), ...slot });
      }
      let next = insertElements(doc, modelEls, roots);
      next = insertElements(next, viewEls, views.elements.filter((v) => clipboard!.viewIds.includes(oldId(views.idMap, v._id)!)).map((v) => ({ id: v._id, parentId: diagram._id, field: 'ownedViews' })));
      return next;
    });
  } catch (err) {
    fail(err);
    return;
  }
  const newTop = clipboard.viewIds.map((id) => views.idMap.get(id)!).filter(Boolean);
  selectViews(newTop);
}

function isInside(el: Elem, ancestorId: string, byId: Map<string, Elem>): boolean {
  let cur = el._parent ? byId.get(el._parent) : undefined;
  while (cur) {
    if (cur._id === ancestorId) return true;
    cur = cur._parent ? byId.get(cur._parent) : undefined;
  }
  return false;
}

function childFields(el: Elem): string[] {
  return Object.keys(el).filter((k) => CONTAINMENT_FIELDS.has(k));
}

function oldId(map: Map<string, string>, newId: string): string | undefined {
  for (const [o, n] of map) if (n === newId) return o;
  return undefined;
}

function ancestorsIn(doc: Doc, id: string, set: Set<string>): boolean {
  let cur = doc.elements[id]?._parent;
  while (cur) {
    if (set.has(cur)) return true;
    cur = doc.elements[cur]?._parent ?? null;
  }
  return false;
}

export function duplicateSelection() {
  const saved = clipboard;
  if (copySelection()) paste();
  clipboard = saved ?? clipboard;
}

export function selectAllInDiagram() {
  const diagram = activeDiagram();
  const doc = pj().doc;
  if (!diagram || !doc) return;
  selectViews(diagramViews(doc, diagram._id).map((v) => v._id));
}

// ---- Arrange ---------------------------------------------------------------------------

export type AlignKind = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

function selectedNodeLayouts(): NodeLayout[] {
  const doc = pj().doc, diagram = activeDiagram();
  if (!doc || !diagram) return [];
  const scene = buildScene(doc, diagram._id);
  return ws().selectedViews.map((id) => scene.layouts.get(id)).filter((l): l is NodeLayout => !!l);
}

export function canArrange(min = 2) {
  return selectedNodeLayouts().length >= min;
}

export function align(kind: AlignKind) {
  const ls = selectedNodeLayouts();
  if (ls.length < 2) return;
  const xs = ls.map((l) => l.rect);
  const left = Math.min(...xs.map((r) => r.x)), right = Math.max(...xs.map((r) => r.x + r.width));
  const top = Math.min(...xs.map((r) => r.y)), bottom = Math.max(...xs.map((r) => r.y + r.height));
  const patches: Record<string, Record<string, unknown>> = {};
  for (const l of ls) {
    const r = l.rect;
    const x = kind === 'left' ? left : kind === 'right' ? right - r.width : kind === 'center' ? (left + right) / 2 - r.width / 2 : r.x;
    const y = kind === 'top' ? top : kind === 'bottom' ? bottom - r.height : kind === 'middle' ? (top + bottom) / 2 - r.height / 2 : r.y;
    patches[l.view._id] = { left: Math.round(x), top: Math.round(y) };
  }
  pj().apply(`Align ${kind}`, (d) => updateMany(d, patches));
}

export function distribute(axis: 'horizontal' | 'vertical') {
  const ls = selectedNodeLayouts();
  if (ls.length < 3) return;
  const horiz = axis === 'horizontal';
  const sorted = [...ls].sort((a, b) => (horiz ? a.rect.x - b.rect.x : a.rect.y - b.rect.y));
  const first = sorted[0].rect, last = sorted[sorted.length - 1].rect;
  const span = horiz ? last.x + last.width - first.x : last.y + last.height - first.y;
  const total = sorted.reduce((s, l) => s + (horiz ? l.rect.width : l.rect.height), 0);
  const gap = (span - total) / (sorted.length - 1);
  let pos = horiz ? first.x : first.y;
  const patches: Record<string, Record<string, unknown>> = {};
  for (const l of sorted) {
    patches[l.view._id] = horiz ? { left: Math.round(pos) } : { top: Math.round(pos) };
    pos += (horiz ? l.rect.width : l.rect.height) + gap;
  }
  pj().apply(`Distribute ${axis}ly`, (d) => updateMany(d, patches));
}

export function sameSize(dim: 'width' | 'height' | 'both') {
  const ls = selectedNodeLayouts().filter((l) => !FIXED_SHAPES.has(l.shape));
  if (ls.length < 2) return;
  const ref0 = ls[0].rect;
  const patches: Record<string, Record<string, unknown>> = {};
  for (const l of ls.slice(1)) {
    patches[l.view._id] = { ...(dim !== 'height' ? { width: Math.round(ref0.width) } : {}), ...(dim !== 'width' ? { height: Math.round(ref0.height) } : {}) };
  }
  pj().apply('Make same size', (d) => updateMany(d, patches));
}

export function reorderViews(where: 'front' | 'back') {
  const diagram = activeDiagram();
  const sel = new Set(ws().selectedViews);
  if (!diagram || !sel.size) return;
  pj().apply(where === 'front' ? 'Bring to Front' : 'Send to Back', (doc) => {
    const list: string[] = doc.elements[diagram._id].ownedViews ?? [];
    const picked = list.filter((id) => sel.has(id)), rest = list.filter((id) => !sel.has(id));
    return updateElem(doc, diagram._id, { ownedViews: where === 'front' ? [...rest, ...picked] : [...picked, ...rest] });
  });
}

/** Applies a style patch (fillColor, lineColor, fontColor, lineStyle …) to the selected views. */
export function styleSelection(patch: Record<string, unknown>, label = 'Format') {
  const doc = pj().doc;
  const sel = ws().selectedViews;
  if (!doc || !sel.length) return;
  const patches: Record<string, Record<string, unknown>> = {};
  for (const id of sel) {
    const v = doc.elements[id];
    if (!v) continue;
    const applicable = Object.fromEntries(Object.entries(patch).filter(([k]) => k !== 'lineStyle' || isEdgeView(v)));
    // `undefined` resets to the default style.
    patches[id] = applicable;
  }
  pj().apply(label, (d) => {
    let next = updateMany(d, patches);
    for (const [id, p] of Object.entries(patches)) {
      const el = next.elements[id];
      const cleaned = { ...el };
      let changed = false;
      for (const [k, v] of Object.entries(p)) if (v === undefined) { delete cleaned[k]; changed = true; }
      if (changed) next = { ...next, elements: { ...next.elements, [id]: cleaned } };
    }
    return next;
  });
}

// ---- Features ---------------------------------------------------------------------------

export type FeatureKind = 'attribute' | 'operation' | 'literal' | 'slot' | 'operand';

/** Which features the element can take. */
export function featureKindsFor(el: Elem | undefined): FeatureKind[] {
  if (!el) return [];
  const out: FeatureKind[] = [];
  if (el._type === 'UMLEnumeration') out.push('literal');
  if (FEATURE_OWNERS.has(el._type) && el._type !== 'UMLActor' && el._type !== 'UMLUseCase') out.push('attribute', 'operation');
  if (el._type === 'UMLObject') out.push('slot');
  if (el._type === 'UMLCombinedFragment') out.push('operand');
  return out;
}

export function addFeature(kind: FeatureKind, elementId?: string): string | null {
  const doc = pj().doc;
  if (!doc) return null;
  const target = elementId ?? ws().selection[0];
  const el = target ? doc.elements[target] : undefined;
  if (!el || !featureKindsFor(el).includes(kind)) return null;
  let id: string | null = null;
  pj().apply(`Add ${kind}`, (d) => {
    const r = kind === 'attribute' ? addAttribute(d, el._id) : kind === 'operation' ? addOperation(d, el._id) : kind === 'literal' ? addLiteral(d, el._id) : kind === 'slot' ? addSlot(d, el._id) : addOperand(d, el._id);
    id = r.id;
    return r.doc;
  });
  // Edit the new row in place when the element is on the active diagram.
  const view = ws().selectedViews.find((v) => refId(pj().doc!.elements[v]?.model) === el._id);
  if (id && view && kind !== 'operand') ws().setInlineEdit({ viewId: view, target: 'row', rowId: id });
  return id;
}

export function moveFeature(id: string, delta: number) {
  pj().apply('Reorder', (d) => reorderChild(d, id, delta));
}

/** Commits text typed in the canvas in-place editor. */
export function commitInlineText(viewId: string, target: 'name' | 'text' | 'row', text: string, rowId?: string) {
  const doc = pj().doc;
  const view = doc?.elements[viewId];
  if (!doc || !view) return;
  try {
    if (target === 'text') {
      pj().apply('Edit text', (d) => updateElem(d, viewId, { text }));
    } else if (target === 'row' && rowId) {
      const row = doc.elements[rowId];
      if (!row) return;
      if (!text.trim()) return;
      if (row._type === 'UMLAttribute') pj().apply('Edit attribute', (d) => applyAttributeText(d, rowId, text));
      else if (row._type === 'UMLOperation') pj().apply('Edit operation', (d) => applyOperationText(d, rowId, text));
      else if (row._type === 'UMLSlot') {
        const [name, ...rest] = text.split('=');
        pj().apply('Edit slot', (d) => updateElem(d, rowId, { name: name.trim(), value: rest.join('=').trim() }));
      } else pj().apply('Rename', (d) => updateElem(d, rowId, { name: text.trim() }));
    } else {
      const m = modelOf(doc, view);
      if (!m) return;
      // "name : Type" on objects sets the classifier too.
      if (m._type === 'UMLObject' && text.includes(':')) {
        const [n, t] = text.split(':').map((s) => s.trim());
        const cls = Object.values(doc.elements).find((e) => CLASSIFIER_TYPES.has(e._type) && e.name === t);
        pj().apply('Rename', (d) => updateElem(d, m._id, { name: n, ...(cls ? { classifier: ref(cls._id) } : {}) }));
      } else pj().apply('Rename', (d) => updateElem(d, m._id, { name: text.trim() }));
    }
  } catch (err) {
    fail(err);
  }
}

/** Element ids owned (directly) by a package-like element, for the explorer drag target. */
export function moveElementTo(elementId: string, newOwnerId: string) {
  const doc = pj().doc;
  if (!doc) return;
  const el = doc.elements[elementId], owner = doc.elements[newOwnerId];
  if (!el || !owner || !PACKAGE_TYPES.has(owner._type) || descendants(doc, elementId).includes(newOwnerId)) return;
  if (el._parent === newOwnerId) return;
  if (!childIds(doc.elements[el._parent ?? ''] ?? el).includes(elementId)) return;
  pj().apply(`Move ${el.name ?? typeLabel(el._type)}`, (d) => moveChild(d, elementId, newOwnerId, 'ownedElements'));
}

export const diagramLabel = (type: string) => DIAGRAM_TYPE_MAP[type]?.label ?? type;
export const edgeKindLabel = (tool: string) => EDGE_KINDS[tool]?.label ?? tool;
export { messageY, viewRect };
