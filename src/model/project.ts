// Project-level model operations: projects, diagrams and their behavioural
// contexts, creating model elements together with their views, connections,
// and editing features (attributes, operations, literals …).
//
// Every function is pure: (doc, …) -> new doc.

import { DIAGRAM_TYPE_MAP, isDiagramType } from '../../shared/diagramTypes';
import {
  addChild, ancestorsOf, childIds, childrenIn, descendants, isViewType, ref, refId, removeElems, updateElem,
  type Doc, type Elem,
} from './core';
import { newId } from './ids';
import {
  ACTION_TYPES, connectionError, CLASSIFIER_TYPES, FEATURE_OWNERS, PACKAGE_TYPES, type EdgeKind, type NodeKind,
} from './kinds';
import { ATTRIBUTE_MODIFIERS, OPERATION_MODIFIERS, parseAttribute, parseOperation, parseTemplateParameter, type ParsedParameter } from './notation';

export const PROJECT_TYPE = 'Project';
export const MODEL_TYPE = 'UMLModel';

const TYPE_LABELS: Record<string, string> = {
  Project: 'Project', UMLModel: 'Model', UMLPackage: 'Package', UMLAttribute: 'Attribute', UMLOperation: 'Operation',
  UMLParameter: 'Parameter', UMLEnumerationLiteral: 'Literal', UMLInterfaceRealization: 'Realization',
  UMLStatechartDiagram: 'State Machine Diagram', UMLPseudostate: 'Pseudostate', UMLActivityPartition: 'Partition',
  UMLAssociationEnd: 'Association End', UMLInteractionOperand: 'Operand', UMLUseCaseSubject: 'Subject',
  UMLNoteView: 'Note', UMLTextView: 'Text', UMLNoteLinkView: 'Note Link', UMLTimeRulerView: 'Time Ruler',
  UMLTemplateParameter: 'Template Parameter', UMLConstraint: 'Constraint', UMLTag: 'Tagged Value', UMLAssociationClassLink: 'Association Class Link',
  UMLInputPin: 'Input Pin', UMLOutputPin: 'Output Pin', UMLCentralBufferNode: 'Central Buffer', UMLDataStoreNode: 'Data Store',
};

const PSEUDOSTATE_LABELS: Record<string, string> = {
  initial: 'Initial State', choice: 'Choice', junction: 'Junction', shallowHistory: 'History', deepHistory: 'Deep History',
  fork: 'Fork', join: 'Join', entryPoint: 'Entry Point', exitPoint: 'Exit Point', terminate: 'Terminate',
};
const ACTION_LABELS: Record<string, string> = {
  sendSignal: 'Send Signal Action', acceptSignal: 'Accept Event Action', acceptEvent: 'Accept Event Action', timeEvent: 'Accept Time Event Action', structured: 'Structured Activity',
};

export function typeLabel(type: string, el?: Elem): string {
  if (type === 'UMLPseudostate' && el?.kind) {
    const k = String(el.kind);
    return PSEUDOSTATE_LABELS[k] ?? k[0].toUpperCase() + k.slice(1);
  }
  if (type === 'UMLAction' && el?.frameKind) return el.frameKind === 'ref' ? 'Interaction Use' : 'Interaction';
  if (type === 'UMLAction' && el?.kind && ACTION_LABELS[String(el.kind)]) return ACTION_LABELS[String(el.kind)];
  return DIAGRAM_TYPE_MAP[type]?.label ?? TYPE_LABELS[type] ?? type.replace(/^UML/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
}

/** Name for display: the element's name, or a description for unnamed relationships. */
export function displayName(doc: Doc, el: Elem): string {
  const name = typeof el.name === 'string' ? el.name.trim() : '';
  if (name) return name;
  const s = refId(el.source), t = refId(el.target);
  const e1 = el.end1 ? refId(doc.elements[el.end1]?.reference) : null;
  const e2 = el.end2 ? refId(doc.elements[el.end2]?.reference) : null;
  const a = s ?? e1, b = t ?? e2;
  if (a && b) return `(${typeLabel(el._type)}) ${doc.elements[a]?.name ?? '?'} → ${doc.elements[b]?.name ?? '?'}`;
  if (el._type === 'UMLNoteView' || el._type === 'UMLTextView') return String(el.text ?? '').split('\n')[0] || typeLabel(el._type);
  return `(${typeLabel(el._type, el)})`;
}

// ---- Projects & diagrams -----------------------------------------------------

export function createProject(name = 'Untitled'): { doc: Doc; diagramId: string } {
  const projectId = newId();
  let doc: Doc = { rootId: projectId, elements: { [projectId]: { _id: projectId, _type: PROJECT_TYPE, _parent: null, name, ownedElements: [] } } };
  const model = addChild(doc, projectId, 'ownedElements', { _type: MODEL_TYPE, name: 'Model', ownedElements: [] });
  doc = model.doc;
  const diagram = addChild(doc, model.id, 'ownedElements', { _type: 'UMLClassDiagram', name: 'Main', defaultDiagram: true, ownedViews: [] });
  return { doc: diagram.doc, diagramId: diagram.id };
}

export function getElement(doc: Doc, id: string | null | undefined): Elem | undefined {
  return id ? doc.elements[id] : undefined;
}

/** Children shown in the Model Explorer (no views or association ends). */
export function explorerChildren(doc: Doc, el: Elem): Elem[] {
  return childIds(el)
    .map((id) => doc.elements[id])
    .filter((c) => c && !isViewType(c._type) && !/End$/.test(c._type));
}

export function ancestors(doc: Doc, id: string): Elem[] {
  return ancestorsOf(doc, id);
}

export function canOwnDiagrams(type: string): boolean {
  return PACKAGE_TYPES.has(type) || type === 'UMLCollaboration' || type === 'UMLInteraction' || type === 'UMLActivity' || type === 'UMLStateMachine' || CLASSIFIER_TYPES.has(type);
}

const INTERACTION_DIAGRAMS = new Set(['UMLSequenceDiagram', 'UMLCommunicationDiagram', 'UMLTimingDiagram']);
const ACTIVITY_DIAGRAMS = new Set(['UMLActivityDiagram', 'UMLInteractionOverviewDiagram']);

/** Nearest package (model/package) at or above `id`. */
export function nearestPackage(doc: Doc, id: string | null): string {
  if (id && doc.elements[id] && PACKAGE_TYPES.has(doc.elements[id]._type)) return id;
  if (id) {
    const p = ancestorsOf(doc, id).find((a) => PACKAGE_TYPES.has(a._type));
    if (p) return p._id;
  }
  const first = childrenIn(doc, doc.elements[doc.rootId], 'ownedElements').find((c) => PACKAGE_TYPES.has(c._type));
  if (first) return first._id;
  throw new Error('The project has no model to hold elements.');
}

/** Where a new diagram of `type` should go, given the selected element. */
export function diagramOwnerFor(doc: Doc, selectedId: string | null, type = 'UMLClassDiagram'): string {
  const sel = selectedId ? doc.elements[selectedId] : undefined;
  if (sel) {
    const candidates = [sel, ...ancestorsOf(doc, sel._id)];
    for (const c of candidates) {
      if (INTERACTION_DIAGRAMS.has(type) && (c._type === 'UMLInteraction' || c._type === 'UMLCollaboration')) return c._id;
      if (ACTIVITY_DIAGRAMS.has(type) && c._type === 'UMLActivity') return c._id;
      if (type === 'UMLStatechartDiagram' && c._type === 'UMLStateMachine') return c._id;
      if (PACKAGE_TYPES.has(c._type)) return c._id;
    }
  }
  return nearestPackage(doc, null);
}

/** "ClassDiagram1", "ClassDiagram2", … unique among the parent's children. */
export function uniqueChildName(doc: Doc, parentId: string, base: string): string {
  const parent = doc.elements[parentId];
  const taken = new Set(parent ? childIds(parent).map((c) => doc.elements[c]?.name) : []);
  for (let i = 1; ; i++) {
    const candidate = `${base}${i}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/**
 * Adds a diagram. Behavioural diagrams get the context StarUML uses:
 * sequence/communication/timing → Collaboration ▸ Interaction,
 * activity/interaction overview → Activity, state machine → StateMachine ▸ Region.
 */
export function addDiagram(doc: Doc, ownerId: string, diagramType: string): { doc: Doc; id: string } {
  if (!isDiagramType(diagramType)) throw new Error(`Unknown diagram type ${diagramType}`);
  let owner = doc.elements[ownerId];
  if (!owner) throw new Error('Owner not found.');
  let cur = doc;
  const def = DIAGRAM_TYPE_MAP[diagramType];

  if (INTERACTION_DIAGRAMS.has(diagramType) && owner._type !== 'UMLInteraction') {
    if (owner._type !== 'UMLCollaboration') {
      const pkg = nearestPackage(cur, owner._id);
      const c = addChild(cur, pkg, 'ownedElements', { _type: 'UMLCollaboration', name: uniqueChildName(cur, pkg, 'Collaboration'), attributes: [], ownedElements: [] });
      cur = c.doc;
      owner = cur.elements[c.id];
    }
    const i = addChild(cur, owner._id, 'ownedElements', { _type: 'UMLInteraction', name: uniqueChildName(cur, owner._id, 'Interaction'), participants: [], messages: [], fragments: [], ownedElements: [] });
    cur = i.doc;
    owner = cur.elements[i.id];
  } else if (ACTIVITY_DIAGRAMS.has(diagramType) && owner._type !== 'UMLActivity') {
    const pkg = nearestPackage(cur, owner._id);
    const a = addChild(cur, pkg, 'ownedElements', { _type: 'UMLActivity', name: uniqueChildName(cur, pkg, 'Activity'), nodes: [], edges: [], groups: [], ownedElements: [] });
    cur = a.doc;
    owner = cur.elements[a.id];
  } else if (diagramType === 'UMLStatechartDiagram' && owner._type !== 'UMLStateMachine') {
    const pkg = nearestPackage(cur, owner._id);
    const sm = addChild(cur, pkg, 'ownedElements', { _type: 'UMLStateMachine', name: uniqueChildName(cur, pkg, 'StateMachine'), regions: [], ownedElements: [] });
    cur = addChild(sm.doc, sm.id, 'regions', { _type: 'UMLRegion', vertices: [], transitions: [] }).doc;
    owner = cur.elements[sm.id];
  } else if (!canOwnDiagrams(owner._type)) {
    throw new Error('Diagrams can only be added to a model, package or behaviour.');
  }

  const extra = diagramType === 'UMLSequenceDiagram' ? { showSequenceNumber: true, showSignature: true, showActivation: true } : {};
  const name = uniqueChildName(cur, owner._id, def.defaultName);
  return addChild(cur, owner._id, 'ownedElements', { _type: diagramType, name, visible: true, defaultDiagram: false, ownedViews: [], ...extra });
}

export function canDelete(doc: Doc, id: string): boolean {
  return !!doc.elements[id] && id !== doc.rootId;
}

export function removeElement(doc: Doc, id: string) {
  return removeElems(doc, [id]);
}

export function allDiagrams(doc: Doc, rootId = doc.rootId): Elem[] {
  return descendants(doc, rootId).map((id) => doc.elements[id]).filter((el) => el && isDiagramType(el._type));
}

// ---- Diagram context & ownership ------------------------------------------------

export interface DiagramContext {
  diagram: Elem;
  pkg: string;
  interaction?: string;
  activity?: string;
  region?: string;
}

export function diagramContext(doc: Doc, diagramId: string): DiagramContext {
  const diagram = doc.elements[diagramId];
  const chain = [diagram, ...ancestorsOf(doc, diagramId)];
  const interaction = chain.find((c) => c._type === 'UMLInteraction')?._id;
  const activity = chain.find((c) => c._type === 'UMLActivity')?._id;
  const sm = chain.find((c) => c._type === 'UMLStateMachine');
  const region = sm ? (sm.regions as string[] | undefined)?.[0] : undefined;
  return { diagram, pkg: nearestPackage(doc, diagramId), interaction, activity, region };
}

/** Ensures the behavioural container a slot needs exists, creating it if a file lacks it. */
function ensureContainer(doc: Doc, ctx: DiagramContext, slot: string): { doc: Doc; parentId: string; field: string } {
  switch (slot) {
    case 'participants': case 'messages': case 'fragments': {
      if (ctx.interaction) return { doc, parentId: ctx.interaction, field: slot };
      const i = addChild(doc, ctx.pkg, 'ownedElements', { _type: 'UMLInteraction', name: uniqueChildName(doc, ctx.pkg, 'Interaction'), participants: [], messages: [], fragments: [] });
      ctx.interaction = i.id;
      return { doc: i.doc, parentId: i.id, field: slot };
    }
    case 'nodes': case 'edges': case 'groups': {
      if (ctx.activity) return { doc, parentId: ctx.activity, field: slot };
      const a = addChild(doc, ctx.pkg, 'ownedElements', { _type: 'UMLActivity', name: uniqueChildName(doc, ctx.pkg, 'Activity'), nodes: [], edges: [], groups: [] });
      ctx.activity = a.id;
      return { doc: a.doc, parentId: a.id, field: slot };
    }
    case 'vertices': case 'transitions': {
      if (ctx.region) return { doc, parentId: ctx.region, field: slot };
      const sm = addChild(doc, ctx.pkg, 'ownedElements', { _type: 'UMLStateMachine', name: uniqueChildName(doc, ctx.pkg, 'StateMachine'), regions: [] });
      const r = addChild(sm.doc, sm.id, 'regions', { _type: 'UMLRegion', vertices: [], transitions: [] });
      ctx.region = r.id;
      return { doc: r.doc, parentId: r.id, field: slot };
    }
    default:
      return { doc, parentId: ctx.pkg, field: 'ownedElements' };
  }
}

// ---- Views -------------------------------------------------------------------

export function diagramViews(doc: Doc, diagramId: string): Elem[] {
  return childrenIn(doc, doc.elements[diagramId], 'ownedViews');
}

/** The model element a view shows, if any. */
export function modelOf(doc: Doc, view: Elem | undefined): Elem | undefined {
  const r = view ? refId(view.model) : null;
  return r ? doc.elements[r] : undefined;
}

/** For a sub-view (e.g. a lifeline's line part), the top-level view on the diagram. */
export function topView(doc: Doc, viewId: string | null): Elem | undefined {
  let v = viewId ? doc.elements[viewId] : undefined;
  while (v && v._parent && isViewType(doc.elements[v._parent]?._type ?? '')) v = doc.elements[v._parent];
  return v;
}

export function viewsOfModel(doc: Doc, modelId: string, diagramId?: string): Elem[] {
  const pool = diagramId ? diagramViews(doc, diagramId) : Object.values(doc.elements).filter((e) => isViewType(e._type));
  return pool.filter((v) => refId(v.model) === modelId);
}

export function isEdgeView(v: Elem): boolean {
  return v.head !== undefined && v.tail !== undefined;
}

export interface Rect { x: number; y: number; width: number; height: number }

export function viewRect(v: Elem): Rect {
  return { x: Number(v.left) || 0, y: Number(v.top) || 0, width: Number(v.width) || 0, height: Number(v.height) || 0 };
}

const contains = (outer: Rect, p: { x: number; y: number }) => p.x >= outer.x && p.x <= outer.x + outer.width && p.y >= outer.y && p.y <= outer.y + outer.height;

/** Top-most node view at a diagram point whose model satisfies `accept`. */
export function nodeViewAt(doc: Doc, diagramId: string, p: { x: number; y: number }, accept: (v: Elem, m: Elem | undefined) => boolean): Elem | undefined {
  const views = diagramViews(doc, diagramId).filter((v) => !isEdgeView(v));
  for (let i = views.length - 1; i >= 0; i--) {
    const v = views[i];
    if (contains(viewRect(v), p) && accept(v, modelOf(doc, v))) return v;
  }
  return undefined;
}

export interface CreatedNode { doc: Doc; viewId: string; modelId: string | null }

/** Top-left of a small shape centred on the nearest side of `r` (ports, pins, entry/exit points). */
export function onBoundary(r: Rect, at: { x: number; y: number }, width: number, height: number): { left: number; top: number } {
  const d = [at.x - r.x, r.x + r.width - at.x, at.y - r.y, r.y + r.height - at.y];
  const side = d.indexOf(Math.min(...d));
  const left = side === 0 ? r.x - width / 2 : side === 1 ? r.x + r.width - width / 2 : Math.min(Math.max(at.x - width / 2, r.x), r.x + r.width - width);
  const top = side === 2 ? r.y - height / 2 : side === 3 ? r.y + r.height - height / 2 : Math.min(Math.max(at.y - height / 2, r.y), r.y + r.height - height);
  return { left, top };
}

// ---- Composite states ------------------------------------------------------------------

export const STATE_HEADER_H = 28;

/** Text of a state's internal activities: "entry / …", "do / …", "exit / …". */
export function stateActivities(doc: Doc, m: Elem | undefined): string[] {
  const list = (field: string, label: string) => ((m?.[field] ?? []) as string[]).map((id) => `${label} / ${doc.elements[id]?.name ?? ''}`);
  return [...list('entryActivities', 'entry'), ...list('doActivities', 'do'), ...list('exitActivities', 'exit')];
}

/** The body of a state below its name and activities, split into one band per region. */
export function stateRegionBands(doc: Doc, m: Elem | undefined, r: Rect): Rect[] {
  const acts = stateActivities(doc, m).length;
  const top = r.y + STATE_HEADER_H + (acts ? acts * 17 + 8 : 0);
  const n = Math.max(1, ((m?.regions ?? []) as string[]).length);
  const h = Math.max(0, r.y + r.height - top) / n;
  return Array.from({ length: n }, (_, i) => ({ x: r.x, y: top + i * h, width: r.width, height: h }));
}

/** The region of a state at height `y` (created when the state has none yet). */
export function regionAt(doc: Doc, stateId: string, rect: Rect, y: number): { doc: Doc; regionId: string } {
  const st = doc.elements[stateId];
  const regions = (st.regions ?? []) as string[];
  if (!regions.length) {
    const r = addChild(doc, stateId, 'regions', { _type: 'UMLRegion', vertices: [], transitions: [] });
    return { doc: r.doc, regionId: r.id };
  }
  const bands = stateRegionBands(doc, st, rect);
  const i = bands.findIndex((b) => y >= b.y && y < b.y + b.height);
  return { doc, regionId: regions[i < 0 ? (y < bands[0].y ? 0 : regions.length - 1) : i] };
}

/** Adds an orthogonal region to a state. */
export function addRegion(doc: Doc, stateId: string) {
  return addChild(doc, stateId, 'regions', { _type: 'UMLRegion', name: '', vertices: [], transitions: [] });
}

/** Sets a state's entry / do / exit behaviours from "a; b" text. */
export function setStateActivities(doc: Doc, stateId: string, field: 'entryActivities' | 'doActivities' | 'exitActivities', text: string): Doc {
  const existing = (doc.elements[stateId]?.[field] ?? []) as string[];
  let cur = removeElems(doc, existing).doc;
  for (const name of text.split(';').map((s) => s.trim()).filter(Boolean)) {
    cur = addChild(cur, stateId, field, { _type: 'UMLOpaqueBehavior', name }).doc;
  }
  return cur;
}

/** Creates a model element (if the kind has one) and its view on a diagram. */
export function createNode(doc: Doc, diagramId: string, kind: NodeKind, at: { x: number; y: number }, size?: { width: number; height: number }): CreatedNode {
  const ctx = diagramContext(doc, diagramId);
  let cur = doc;
  let modelId: string | null = null;
  let left = at.x, top = at.y;
  const width = size?.width ?? kind.size[0], height = size?.height ?? kind.size[1];

  if (kind.modelType) {
    let parentId: string, field: string;
    if (kind.owner === 'package') {
      // Dropped inside a package view: the element joins that package.
      const pkgView = nodeViewAt(cur, diagramId, at, (_v, m) => !!m && PACKAGE_TYPES.has(m._type));
      parentId = pkgView ? refId(pkgView.model)! : ctx.pkg;
      field = 'ownedElements';
    } else if (kind.owner === 'classifierAttr') {
      const hostView = nodeViewAt(cur, diagramId, at, (_v, m) => !!m && FEATURE_OWNERS.has(m._type));
      if (!hostView) throw new Error(`Place a ${kind.label} inside a class, component or collaboration.`);
      parentId = refId(hostView.model)!;
      field = 'attributes';
      // Ports sit on the boundary of their owner.
      if (kind.tool === 'UMLPort') ({ left, top } = onBoundary(viewRect(hostView), at, width, height));
    } else if (kind.owner === 'actionPin') {
      const hostView = nodeViewAt(cur, diagramId, at, (_v, m) => !!m && ACTION_TYPES.has(m._type) && !m.frameKind);
      if (!hostView) throw new Error(`Place a ${kind.label} on the edge of an action.`);
      parentId = refId(hostView.model)!;
      field = kind.modelType === 'UMLOutputPin' ? 'outputs' : 'inputs';
      ({ left, top } = onBoundary(viewRect(hostView), at, width, height));
    } else if (kind.owner === 'vertices' && nodeViewAt(cur, diagramId, at, (_v, m) => m?._type === 'UMLState')) {
      // Drawn inside a state: it becomes a substate of the region under the cursor.
      const stateView = nodeViewAt(cur, diagramId, at, (_v, m) => m?._type === 'UMLState')!;
      const r = regionAt(cur, refId(stateView.model)!, viewRect(stateView), at.y);
      cur = r.doc;
      parentId = r.regionId;
      field = 'vertices';
      if (kind.init?.kind === 'entryPoint' || kind.init?.kind === 'exitPoint') {
        // Entry and exit points sit on the state's border, in its connection points.
        parentId = refId(stateView.model)!;
        field = 'connections';
        ({ left, top } = onBoundary(viewRect(stateView), at, width, height));
      }
    } else {
      const c = ensureContainer(cur, ctx, kind.owner);
      cur = c.doc;
      parentId = c.parentId;
      field = c.field;
    }
    const base = kind.baseName ?? kind.modelType.replace(/^UML/, '');
    const created = addChild(cur, parentId, field, { _type: kind.modelType, name: uniqueChildName(cur, parentId, base), ...structuredClone(kind.init ?? {}) });
    cur = created.doc;
    modelId = created.id;
    if (kind.modelType === 'UMLCombinedFragment') {
      cur = addChild(cur, modelId, 'operands', { _type: 'UMLInteractionOperand', name: 'Operand1', guard: '' }).doc;
    }
  }

  const view = addChild(cur, diagramId, 'ownedViews', {
    _type: kind.viewType,
    ...(modelId ? { model: ref(modelId) } : {}),
    left: Math.round(left), top: Math.round(top), width, height,
    ...structuredClone(kind.viewInit ?? {}),
  });
  return { doc: view.doc, viewId: view.id, modelId };
}

/** Adds a view of an existing model element (drag from the explorer). */
export function addViewOf(doc: Doc, diagramId: string, modelId: string, viewType: string, rect: Rect): { doc: Doc; viewId: string } {
  const v = addChild(doc, diagramId, 'ownedViews', { _type: viewType, model: ref(modelId), left: Math.round(rect.x), top: Math.round(rect.y), width: rect.width, height: rect.height });
  return { doc: v.doc, viewId: v.id };
}

export interface CreatedEdge { doc: Doc; viewId: string; modelId: string | null; classViewId?: string }

/** Connects two views with a relationship of `kind` (tail = source, head = target). */
export function createEdge(doc: Doc, diagramId: string, kind: EdgeKind, tailViewId: string, headViewId: string, opts: { y?: number } = {}): CreatedEdge {
  const tailView = doc.elements[tailViewId], headView = doc.elements[headViewId];
  const src = modelOf(doc, tailView) ?? null, tgt = modelOf(doc, headView) ?? null;
  const err = connectionError(kind, src, tgt, tailView, headView);
  if (err) throw new Error(err);

  let cur = doc;
  let modelId: string | null = null;
  if (kind.modelType && src && tgt) {
    const ctx = diagramContext(cur, diagramId);
    let parentId: string, field: string;
    if (kind.owner === 'source') { parentId = src._id; field = 'ownedElements'; }
    else { const c = ensureContainer(cur, ctx, kind.owner); cur = c.doc; parentId = c.parentId; field = c.field; }
    const name = kind.modelType === 'UMLMessage' ? uniqueChildName(cur, parentId, 'Message') : '';
    const data: Record<string, unknown> = { _type: kind.modelType, name, ...structuredClone(kind.init ?? {}) };
    if (!kind.ends) { data.source = ref(src._id); data.target = ref(tgt._id); }
    const created = addChild(cur, parentId, field, data as { _type: string });
    cur = created.doc;
    modelId = created.id;
    if (kind.ends) {
      cur = addChild(cur, modelId, 'end1', { _type: kind.ends, reference: ref(src._id), name: '', multiplicity: '', ...(kind.end1 ?? {}) }).doc;
      cur = addChild(cur, modelId, 'end2', { _type: kind.ends, reference: ref(tgt._id), name: '', multiplicity: '', ...(kind.end2 ?? {}) }).doc;
    }
  }

  const viewData: Record<string, unknown> = {
    _type: kind.viewType, tail: ref(tailViewId), head: ref(headViewId), lineStyle: 1, points: '', ...(kind.viewInit ?? {}),
  };
  if (modelId) viewData.model = ref(modelId);
  if (kind.viewType === 'UMLSeqMessageView') {
    const tr = viewRect(tailView), hr = viewRect(headView);
    const y = Math.round(opts.y ?? nextMessageY(cur, diagramId, tr));
    viewData.lineStyle = 0;
    viewData.points = `${tr.x + tr.width / 2}:${y};${hr.x + hr.width / 2}:${y}`;
  }
  const v = addChild(cur, diagramId, 'ownedViews', viewData as { _type: string });
  if (kind.associationClass && modelId) {
    const ac = attachAssociationClass(v.doc, diagramId, modelId, v.id, viewRect(tailView), viewRect(headView));
    return { doc: ac.doc, viewId: v.id, modelId, classViewId: ac.classViewId };
  }
  return { doc: v.doc, viewId: v.id, modelId };
}

/**
 * Makes an association an association class: adds a class with the same
 * meaning, placed above the line's midpoint, and the dashed link between them
 * (StarUML's UMLAssociationClassLink).
 */
export function attachAssociationClass(doc: Doc, diagramId: string, associationId: string, associationViewId: string, a: Rect, b: Rect): { doc: Doc; classId: string; classViewId: string } {
  const pkg = nearestPackage(doc, associationId);
  const cls = addChild(doc, pkg, 'ownedElements', { _type: 'UMLClass', name: uniqueChildName(doc, pkg, 'AssociationClass'), visibility: 'public', isAbstract: false, isLeaf: false, attributes: [], operations: [], ownedElements: [] });
  const link = addChild(cls.doc, cls.id, 'ownedElements', { _type: 'UMLAssociationClassLink', classSide: ref(cls.id), associationSide: ref(associationId) });
  const mx = (a.x + a.width / 2 + b.x + b.width / 2) / 2, my = (a.y + a.height / 2 + b.y + b.height / 2) / 2;
  const cv = addChild(link.doc, diagramId, 'ownedViews', { _type: 'UMLClassView', model: ref(cls.id), left: Math.round(mx - 80), top: Math.round(my - 150), width: 160, height: 70 });
  const lv = addChild(cv.doc, diagramId, 'ownedViews', { _type: 'UMLAssociationClassLinkView', model: ref(link.id), tail: ref(cv.id), head: ref(associationViewId), lineStyle: 1, points: '' });
  return { doc: lv.doc, classId: cls.id, classViewId: cv.id };
}

function nextMessageY(doc: Doc, diagramId: string, lifeline: Rect): number {
  const ys = diagramViews(doc, diagramId).filter((v) => v._type === 'UMLSeqMessageView').map((v) => messageY(v) ?? 0);
  return Math.max(lifeline.y + 70, ...ys.map((y) => y + 40));
}

/** The y coordinate of a sequence message, from its stored points. */
export function messageY(view: Elem): number | null {
  const first = String(view.points ?? '').split(';')[0];
  const y = Number(first.split(':')[1]);
  return Number.isFinite(y) && first.includes(':') ? y : null;
}

// ---- Features --------------------------------------------------------------------

/** Resolves a typed type name to a reference when exactly one classifier has that name. */
export function resolveType(doc: Doc, text: string | undefined): unknown {
  const t = (text ?? '').trim();
  if (!t) return '';
  const matches = Object.values(doc.elements).filter((e) => CLASSIFIER_TYPES.has(e._type) && e.name === t);
  return matches.length === 1 ? ref(matches[0]._id) : t;
}

export function addAttribute(doc: Doc, ownerId: string, text = ''): { doc: Doc; id: string } {
  const parsed = parseAttribute(text);
  const name = parsed?.name ?? uniqueChildName(doc, ownerId, 'attribute');
  return addChild(doc, ownerId, 'attributes', {
    _type: 'UMLAttribute', name, visibility: parsed?.visibility ?? 'public', type: resolveType(doc, parsed?.type),
    multiplicity: parsed?.multiplicity ?? '', defaultValue: parsed?.defaultValue ?? '', isStatic: false, isReadOnly: false, isDerived: !!parsed?.isDerived,
    ...(parsed?.modifiers ?? {}),
  });
}

export function addOperation(doc: Doc, ownerId: string, text = ''): { doc: Doc; id: string } {
  const parsed = parseOperation(text);
  const name = parsed?.name ?? uniqueChildName(doc, ownerId, 'operation');
  const op = addChild(doc, ownerId, 'operations', {
    _type: 'UMLOperation', name, visibility: parsed?.visibility ?? 'public', isStatic: false, isAbstract: false, isQuery: false, parameters: [],
    ...(parsed?.modifiers ?? {}),
  });
  return { doc: parsed ? setParameters(op.doc, op.id, parsed.params, parsed.returnType) : op.doc, id: op.id };
}

export function addLiteral(doc: Doc, enumId: string, name?: string) {
  return addChild(doc, enumId, 'literals', { _type: 'UMLEnumerationLiteral', name: name || uniqueChildName(doc, enumId, 'literal') });
}

export function addSlot(doc: Doc, objectId: string) {
  return addChild(doc, objectId, 'slots', { _type: 'UMLSlot', name: uniqueChildName(doc, objectId, 'slot'), value: '' });
}

export function addOperand(doc: Doc, fragmentId: string) {
  return addChild(doc, fragmentId, 'operands', { _type: 'UMLInteractionOperand', name: uniqueChildName(doc, fragmentId, 'Operand'), guard: '' });
}

/** Adds a template parameter ("T", "T: Type", "T = Default") to a classifier. */
export function addTemplateParameter(doc: Doc, ownerId: string, text = '') {
  const p = parseTemplateParameter(text);
  const taken = new Set(((doc.elements[ownerId]?.templateParameters ?? []) as string[]).map((id) => doc.elements[id]?.name));
  const name = p?.name ?? ['T', 'U', 'V', 'K', 'E'].find((n) => !taken.has(n)) ?? uniqueChildName(doc, ownerId, 'T');
  return addChild(doc, ownerId, 'templateParameters', { _type: 'UMLTemplateParameter', name, parameterType: resolveType(doc, p?.type), defaultValue: p?.defaultValue ?? '' });
}

/** Applies "T: Type = Default" text to a template parameter. */
export function applyTemplateParameterText(doc: Doc, id: string, text: string): Doc {
  const p = parseTemplateParameter(text);
  if (!p) throw new Error('Enter a template parameter like "T" or "T: Comparable".');
  return updateElem(doc, id, { name: p.name, parameterType: resolveType(doc, p.type), defaultValue: p.defaultValue ?? '' });
}

/** Adds a constraint ("{…}", e.g. OCL) owned by an element. */
export function addConstraint(doc: Doc, ownerId: string, specification = '') {
  return addChild(doc, ownerId, 'ownedElements', { _type: 'UMLConstraint', name: uniqueChildName(doc, ownerId, 'Constraint'), specification });
}

/** Adds a tagged value to an element. */
export function addTag(doc: Doc, ownerId: string) {
  return addChild(doc, ownerId, 'tags', { _type: 'UMLTag', name: uniqueChildName(doc, ownerId, 'tag'), kind: 'string', value: '' });
}

export function addParameter(doc: Doc, opId: string) {
  const op = doc.elements[opId];
  const params = ((op.parameters ?? []) as string[]);
  const retIndex = params.findIndex((p) => doc.elements[p]?.direction === 'return');
  return addChild(doc, opId, 'parameters', { _type: 'UMLParameter', name: uniqueChildName(doc, opId, 'param'), type: '', direction: 'in' }, retIndex >= 0 ? retIndex : undefined);
}

/** Replaces an operation's parameters (and return type). */
export function setParameters(doc: Doc, opId: string, params: ParsedParameter[], returnType?: string): Doc {
  const existing = (doc.elements[opId]?.parameters ?? []) as string[];
  let cur = removeElems(doc, existing).doc;
  for (const p of params) {
    cur = addChild(cur, opId, 'parameters', { _type: 'UMLParameter', name: p.name, type: resolveType(cur, p.type), direction: p.direction ?? 'in', defaultValue: p.defaultValue ?? '' }).doc;
  }
  if (returnType) cur = addChild(cur, opId, 'parameters', { _type: 'UMLParameter', name: '', type: resolveType(cur, returnType), direction: 'return' }).doc;
  return cur;
}

export function setReturnType(doc: Doc, opId: string, type: string): Doc {
  const params = ((doc.elements[opId]?.parameters ?? []) as string[]).map((p) => doc.elements[p]);
  const ret = params.find((p) => p?.direction === 'return');
  if (!type.trim()) return ret ? removeElems(doc, [ret._id]).doc : doc;
  if (ret) return updateElem(doc, ret._id, { type: resolveType(doc, type) });
  return addChild(doc, opId, 'parameters', { _type: 'UMLParameter', name: '', type: resolveType(doc, type), direction: 'return' }).doc;
}

/** Applies "+ name: Type[mult] = value" text to an attribute. */
/** Text without a property string turns every modifier off. */
const clearFlags = (mods: readonly (readonly [string, string])[]) => Object.fromEntries(mods.map(([k]) => [k, false]));

export function applyAttributeText(doc: Doc, attrId: string, text: string): Doc {
  const p = parseAttribute(text);
  if (!p) throw new Error('Enter an attribute like "- name: Type".');
  return updateElem(doc, attrId, {
    name: p.name, ...(p.visibility ? { visibility: p.visibility } : {}), type: resolveType(doc, p.type),
    multiplicity: p.multiplicity ?? '', defaultValue: p.defaultValue ?? '', isDerived: !!p.isDerived, ...(p.modifiers ?? clearFlags(ATTRIBUTE_MODIFIERS)),
  });
}

/** Applies "+ name(params): Type" text to an operation. */
export function applyOperationText(doc: Doc, opId: string, text: string): Doc {
  const p = parseOperation(text);
  if (!p) throw new Error('Enter an operation like "+ name(arg: Type): Result".');
  const cur = updateElem(doc, opId, { name: p.name, ...(p.visibility ? { visibility: p.visibility } : {}), ...(p.modifiers ?? clearFlags(OPERATION_MODIFIERS)) });
  return setParameters(cur, opId, p.params, p.returnType);
}

/** Sets a transition's triggers from comma-separated event names. */
export function setTriggers(doc: Doc, transitionId: string, text: string): Doc {
  const existing = (doc.elements[transitionId]?.triggers ?? []) as string[];
  let cur = removeElems(doc, existing).doc;
  for (const name of text.split(',').map((s) => s.trim()).filter(Boolean)) {
    cur = addChild(cur, transitionId, 'triggers', { _type: 'UMLEvent', name, kind: 'anyReceive' }).doc;
  }
  return cur;
}

export function setEffect(doc: Doc, transitionId: string, text: string): Doc {
  const existing = (doc.elements[transitionId]?.effects ?? []) as string[];
  let cur = removeElems(doc, existing).doc;
  if (text.trim()) cur = addChild(cur, transitionId, 'effects', { _type: 'UMLOpaqueBehavior', name: text.trim() }).doc;
  return cur;
}

/** Classifiers available as attribute/parameter types. */
export function classifierChoices(doc: Doc): Elem[] {
  return Object.values(doc.elements).filter((e) => CLASSIFIER_TYPES.has(e._type) && e._type !== 'UMLUseCaseSubject').sort((a, b) => String(a.name).localeCompare(String(b.name)));
}
