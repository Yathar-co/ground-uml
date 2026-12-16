// Native StarUML .mdj serialization.
//
// An .mdj file is one JSON tree: the Project element with nested children,
// each child carrying `_parent: {$ref}`, and every cross-reference written as
// `{$ref: id}`. Reading flattens the tree into a Doc, keeping every property
// (including ones GroundUML does not use) so foreign files round-trip.
//
// Writing nests the Doc back into a tree. Views created by GroundUML are
// completed with the sub-views StarUML expects (name compartments, labels,
// attribute/operation compartments, a lifeline's line part …), and
// compartments are synchronised with the model's attributes and operations.

import { CONTAINMENT_FIELDS, refId, ref, type Doc, type Elem } from '../model/core';
import { newId } from '../model/ids';
import { formatAttribute, formatOperation, formatTemplateParameter } from '../model/notation';

export class MdjFormatError extends Error {}

const SINGLE_CHILD_FIELDS = new Set(['end1', 'end2']);

/** Fields that are always lists of children in the UML metamodel (captured before files add their own). */
const LIST_FIELDS = new Set([...CONTAINMENT_FIELDS].filter((f) => !SINGLE_CHILD_FIELDS.has(f)));

/** Fields that look like a child but are references in StarUML's metamodel. */
const NEVER_CONTAINMENT = new Set(['_parent', 'model', 'head', 'tail', 'hostEdge', 'containerView', 'type', 'reference', 'source', 'target', 'classifier', 'represent']);

function isElementObject(v: unknown): v is Record<string, unknown> & { _type: string } {
  return !!v && typeof v === 'object' && !Array.isArray(v) && typeof (v as Record<string, unknown>)._type === 'string';
}

export interface ReadResult {
  doc: Doc;
  warnings: string[];
}

/** Parses .mdj text into a Doc. Throws MdjFormatError on malformed input. */
export function readMdj(text: string): ReadResult {
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new MdjFormatError(`The file is not valid JSON: ${(err as Error).message}`);
  }
  if (!isElementObject(json)) throw new MdjFormatError('The file does not contain a model (no top-level "_type").');
  return flatten(json);
}

/** Flattens an element tree (a whole project or a fragment). */
export function flatten(rootObj: Record<string, unknown> & { _type: string }): ReadResult {
  const elements: Record<string, Elem> = {};
  const warnings: string[] = [];
  const renamed = new Map<string, string>();

  const visit = (obj: Record<string, unknown>, parentId: string | null): string => {
    let id = typeof obj._id === 'string' && obj._id ? obj._id : newId();
    if (elements[id]) {
      const fresh = newId();
      warnings.push(`Duplicate element id ${id} was replaced.`);
      renamed.set(id, fresh);
      id = fresh;
    }
    const el: Elem = { _type: obj._type as string, _id: id, _parent: parentId };
    elements[id] = el;
    for (const [key, value] of Object.entries(obj)) {
      if (key === '_type' || key === '_id' || key === '_parent') continue;
      if (!NEVER_CONTAINMENT.has(key) && Array.isArray(value) && value.length > 0 && value.some(isElementObject)) {
        CONTAINMENT_FIELDS.add(key);
        const children = value.filter(isElementObject);
        if (children.length < value.length) warnings.push(`Ignored ${value.length - children.length} invalid entr${value.length - children.length === 1 ? 'y' : 'ies'} in "${key}" of ${obj._type}.`);
        el[key] = children.map((child) => visit(child, id));
      } else if (LIST_FIELDS.has(key) && !Array.isArray(value) && !isElementObject(value)) {
        // A damaged list (e.g. "attributes": 7) would break every reader of it.
        warnings.push(`Ignored an invalid "${key}" value of ${obj._type}.`);
        el[key] = [];
      } else if (LIST_FIELDS.has(key) && Array.isArray(value) && value.length > 0 && !value.some(isElementObject)) {
        warnings.push(`Ignored ${value.length} invalid entr${value.length === 1 ? 'y' : 'ies'} in "${key}" of ${obj._type}.`);
        el[key] = [];
      } else if (!NEVER_CONTAINMENT.has(key) && isElementObject(value) && (SINGLE_CHILD_FIELDS.has(key) || typeof value._id === 'string')) {
        CONTAINMENT_FIELDS.add(key);
        el[key] = visit(value, id);
      } else if (Array.isArray(value) && value.length === 0 && CONTAINMENT_FIELDS.has(key)) {
        el[key] = [];
      } else {
        el[key] = clone(value);
      }
    }
    return id;
  };
  const rootId = visit(rootObj, null);

  // Point references at renamed duplicates (best effort: the first keeps the id).
  if (renamed.size) warnings.push('References to duplicated ids point to the first element with that id.');

  // Report references that do not resolve; they are kept so nothing is lost.
  let dangling = 0;
  for (const el of Object.values(elements)) {
    for (const [k, v] of Object.entries(el)) {
      if (k === '_parent') continue;
      const r = refId(v);
      if (r && !elements[r]) dangling++;
      if (Array.isArray(v)) for (const x of v) if (refId(x) && !elements[refId(x)!]) dangling++;
    }
  }
  if (dangling) warnings.push(`${dangling} reference${dangling === 1 ? '' : 's'} point to elements that are not in the file.`);
  return { doc: { rootId, elements }, warnings };
}

function clone<T>(v: T): T {
  return v === undefined ? v : JSON.parse(JSON.stringify(v));
}

// ---- Writing ------------------------------------------------------------------------

/** Serialises a Doc as .mdj text (tab-indented, like StarUML). */
export function writeMdj(doc: Doc, rootId = doc.rootId): string {
  const prepared = prepareForExport(doc);
  return JSON.stringify(nest(prepared, rootId), null, '\t');
}

/** The nested JSON tree of an element. */
export function nest(doc: Doc, id: string, withParent = true): Record<string, unknown> {
  const el = doc.elements[id];
  if (!el) throw new Error(`Missing element ${id}`);
  const out: Record<string, unknown> = { _type: el._type, _id: el._id };
  if (withParent && el._parent) out._parent = ref(el._parent);
  for (const [key, value] of Object.entries(el)) {
    if (key === '_type' || key === '_id' || key === '_parent') continue;
    if (CONTAINMENT_FIELDS.has(key)) {
      if (typeof value === 'string') {
        if (doc.elements[value]) out[key] = nest(doc, value);
      } else if (Array.isArray(value)) {
        out[key] = value.filter((c) => typeof c === 'string' && doc.elements[c]).map((c: string) => nest(doc, c));
      } else if (value !== undefined) out[key] = value;
    } else if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

// ---- StarUML sub-views ----------------------------------------------------------------

const CLASSIFIER_VIEWS = new Set([
  'UMLClassView', 'UMLInterfaceView', 'UMLDataTypeView', 'UMLPrimitiveTypeView', 'UMLSignalView', 'UMLEnumerationView',
  'UMLActorView', 'UMLUseCaseView', 'UMLComponentView', 'UMLNodeView', 'UMLArtifactView', 'UMLCollaborationView',
]);
const NAME_ONLY_VIEWS = new Set(['UMLPackageView', 'UMLModelView', 'UMLSubsystemView', 'UMLActionView', 'UMLObjectNodeView', 'UMLCommLifelineView', 'UMLPartView', 'UMLUseCaseSubjectView', 'UMLCentralBufferNodeView', 'UMLDataStoreNodeView']);
const NODE_LABEL_VIEWS = new Set(['UMLPseudostateView', 'UMLFinalStateView', 'UMLPortView', 'UMLInputPinView', 'UMLOutputPinView']);
const ASSOCIATION_LIKE_EDGES = new Set(['UMLAssociationView', 'UMLLinkView', 'UMLConnectorView', 'UMLCommunicationPathView']);
const LABELLED_EDGES = new Set([
  'UMLGeneralizationView', 'UMLDependencyView', 'UMLRealizationView', 'UMLInterfaceRealizationView', 'UMLComponentRealizationView',
  'UMLAbstractionView', 'UMLDeploymentView', 'UMLIncludeView', 'UMLExtendView', 'UMLControlFlowView', 'UMLObjectFlowView', 'UMLTransitionView',
  'UMLSeqMessageView', 'UMLCommMessageView', 'UMLTimingMessageView',
]);

interface Builder {
  doc: Doc;
  add(parentId: string, data: Record<string, unknown>): string;
}

function makeBuilder(doc: Doc): Builder {
  const b: Builder = {
    doc,
    add(parentId, data) {
      const id = newId();
      const el: Elem = { _type: String(data._type), _id: id, _parent: parentId, ...data } as Elem;
      el._id = id;
      el._parent = parentId;
      // The builder works on a private copy of the element map, so it mutates it.
      b.doc.elements[id] = el;
      const parent = b.doc.elements[parentId];
      b.doc.elements[parentId] = { ...parent, subViews: [...(parent.subViews ?? []), id] };
      return id;
    },
  };
  return b;
}

const FONT = 'Arial;13;0';

function rectOf(v: Elem) {
  return { left: Number(v.left) || 0, top: Number(v.top) || 0, width: Number(v.width) || 0, height: Number(v.height) || 0 };
}

function setField(b: Builder, id: string, patch: Record<string, unknown>) {
  b.doc.elements[id] = { ...b.doc.elements[id], ...patch };
}

function addNameCompartment(b: Builder, view: Elem) {
  const r = rectOf(view);
  const model = view.model;
  const nc = b.add(view._id, { _type: 'UMLNameCompartmentView', ...(model ? { model } : {}), font: FONT, left: r.left, top: r.top, width: r.width, height: 25 });
  const label = (text: string, bold: boolean, visible: boolean) =>
    b.add(nc, { _type: 'LabelView', ...(visible ? {} : { visible: false }), font: bold ? 'Arial;13;1' : FONT, left: r.left + 5, top: r.top + 5, width: Math.max(0, r.width - 10), height: 13, text });
  const name = String(b.doc.elements[refId(model) ?? '']?.name ?? '');
  setField(b, nc, {
    stereotypeLabel: ref(label('', false, false)),
    nameLabel: ref(label(name, true, true)),
    namespaceLabel: ref(label('', false, false)),
    propertyLabel: ref(label('', false, false)),
  });
  setField(b, view._id, { nameCompartment: ref(nc) });
}

function addCompartment(b: Builder, view: Elem, field: string, type: string) {
  const r = rectOf(view);
  const id = b.add(view._id, { _type: type, ...(view.model ? { model: view.model } : {}), font: FONT, left: r.left, top: r.top, width: r.width, height: 10 });
  setField(b, view._id, { [field]: ref(id) });
}

function addEdgeLabels(b: Builder, view: Elem, names: [string, number][]) {
  const patch: Record<string, unknown> = {};
  for (const [field, position] of names) {
    patch[field] = ref(b.add(view._id, {
      _type: 'EdgeLabelView', ...(view.model ? { model: view.model } : {}), font: FONT, left: 0, top: 0, width: 0, height: 13,
      alpha: position === 1 ? Math.PI / 2 : Math.PI / 6, distance: position === 1 ? 15 : 30, hostEdge: ref(view._id), edgePosition: position,
    }));
  }
  setField(b, view._id, patch);
}

function addNodeLabels(b: Builder, view: Elem) {
  const patch: Record<string, unknown> = {};
  for (const field of ['nameLabel', 'stereotypeLabel', 'propertyLabel']) {
    patch[field] = ref(b.add(view._id, { _type: 'NodeLabelView', ...(view.model ? { model: view.model } : {}), font: FONT, left: 0, top: 0, width: 0, height: 13, visible: false }));
  }
  setField(b, view._id, patch);
}

/** Adds the StarUML sub-views a GroundUML-created view is missing. */
function completeView(b: Builder, view: Elem) {
  const t = view._type;
  const hasSub = (field: string) => !!refId(view[field]) && !!b.doc.elements[refId(view[field])!];
  if (CLASSIFIER_VIEWS.has(t) || t === 'UMLObjectView') {
    if (!hasSub('nameCompartment')) addNameCompartment(b, view);
    if (t === 'UMLObjectView') {
      if (!hasSub('slotCompartment')) addCompartment(b, view, 'slotCompartment', 'UMLSlotCompartmentView');
      return;
    }
    if (!hasSub('attributeCompartment')) addCompartment(b, view, 'attributeCompartment', 'UMLAttributeCompartmentView');
    if (!hasSub('operationCompartment')) addCompartment(b, view, 'operationCompartment', 'UMLOperationCompartmentView');
    if (!hasSub('receptionCompartment')) addCompartment(b, view, 'receptionCompartment', 'UMLReceptionCompartmentView');
    if (!hasSub('templateParameterCompartment')) addCompartment(b, view, 'templateParameterCompartment', 'UMLTemplateParameterCompartmentView');
    if (t === 'UMLEnumerationView' && !hasSub('enumerationLiteralCompartment')) addCompartment(b, view, 'enumerationLiteralCompartment', 'UMLEnumerationLiteralCompartmentView');
    if (t === 'UMLUseCaseView' && !hasSub('extensionPointCompartment')) addCompartment(b, view, 'extensionPointCompartment', 'UMLExtensionPointCompartmentView');
  } else if (NAME_ONLY_VIEWS.has(t)) {
    if (!hasSub('nameCompartment')) addNameCompartment(b, view);
  } else if (t === 'UMLStateView') {
    if (!hasSub('nameCompartment')) addNameCompartment(b, view);
    if (!hasSub('internalActivityCompartment')) addCompartment(b, view, 'internalActivityCompartment', 'UMLInternalActivityCompartmentView');
    if (!hasSub('internalTransitionCompartment')) addCompartment(b, view, 'internalTransitionCompartment', 'UMLInternalTransitionCompartmentView');
    if (!hasSub('decompositionCompartment')) addCompartment(b, view, 'decompositionCompartment', 'UMLDecompositionCompartmentView');
  } else if (t === 'UMLSeqLifelineView') {
    if (!hasSub('nameCompartment')) addNameCompartment(b, view);
    if (!hasSub('linePart')) {
      const r = rectOf(view);
      const lp = b.add(view._id, { _type: 'UMLLinePartView', ...(view.model ? { model: view.model } : {}), font: FONT, left: r.left + r.width / 2, top: r.top + 40, width: 1, height: Math.max(0, r.height - 40) });
      setField(b, view._id, { linePart: ref(lp) });
    }
  } else if (NODE_LABEL_VIEWS.has(t)) {
    if (!hasSub('nameLabel')) addNodeLabels(b, view);
  } else if (t === 'UMLSwimlaneView' || t === 'UMLCombinedFragmentView' || t === 'UMLFrameView') {
    if (!hasSub('nameLabel')) {
      const r = rectOf(view);
      const name = String(b.doc.elements[refId(view.model) ?? '']?.name ?? '');
      setField(b, view._id, { nameLabel: ref(b.add(view._id, { _type: 'LabelView', font: 'Arial;13;1', left: r.left + 5, top: r.top + 5, width: Math.max(0, r.width - 10), height: 13, text: name })) });
      if (t !== 'UMLSwimlaneView') setField(b, view._id, { frameTypeLabel: ref(b.add(view._id, { _type: 'LabelView', font: 'Arial;13;1', left: r.left + 5, top: r.top + 5, width: 30, height: 13, text: '' })) });
    }
  } else if (ASSOCIATION_LIKE_EDGES.has(t)) {
    if (!hasSub('nameLabel')) {
      addEdgeLabels(b, view, [
        ['nameLabel', 1], ['stereotypeLabel', 1], ['propertyLabel', 1],
        ['tailRoleNameLabel', 2], ['tailPropertyLabel', 2], ['tailMultiplicityLabel', 2],
        ['headRoleNameLabel', 0], ['headPropertyLabel', 0], ['headMultiplicityLabel', 0],
      ]);
      if (t === 'UMLAssociationView') {
        for (const f of ['tailQualifiersCompartment', 'headQualifiersCompartment']) {
          setField(b, view._id, { [f]: ref(b.add(view._id, { _type: 'UMLQualifierCompartmentView', ...(view.model ? { model: view.model } : {}), font: FONT, left: 0, top: 0, width: 10, height: 10 })) });
        }
      }
    }
  } else if (LABELLED_EDGES.has(t)) {
    if (!hasSub('nameLabel')) addEdgeLabels(b, view, [['nameLabel', 1], ['stereotypeLabel', 1], ['propertyLabel', 1]]);
  }
}

const FEATURE_COMPARTMENTS: [string, string, string, (doc: Doc, f: Elem) => string][] = [
  ['attributeCompartment', 'attributes', 'UMLAttributeView', (doc, f) => formatAttribute(doc, f, true)],
  ['operationCompartment', 'operations', 'UMLOperationView', (doc, f) => formatOperation(doc, f, true)],
  ['enumerationLiteralCompartment', 'literals', 'UMLEnumerationLiteralView', (_d, f) => String(f.name ?? '')],
  ['templateParameterCompartment', 'templateParameters', 'UMLTemplateParameterView', (doc, f) => formatTemplateParameter(doc, f)],
  ['slotCompartment', 'slots', 'UMLSlotView', (_d, f) => `${f.name ?? ''} = ${f.value ?? ''}`],
];

/** Keeps compartment sub-views in step with the model's features. */
function syncCompartments(b: Builder, view: Elem) {
  const model = b.doc.elements[refId(view.model) ?? ''];
  if (!model) return;
  for (const [field, featureField, viewType, text] of FEATURE_COMPARTMENTS) {
    const compId = refId(b.doc.elements[view._id][field]);
    const comp = compId ? b.doc.elements[compId] : undefined;
    if (!comp) continue;
    const features = ((model[featureField] ?? []) as string[]).filter((id) => b.doc.elements[id]);
    const existing = new Map<string, string>();
    for (const sid of (comp.subViews ?? []) as string[]) {
      const s = b.doc.elements[sid];
      const m = refId(s?.model);
      if (m && s._type === viewType) existing.set(m, sid);
    }
    const subViews: string[] = [];
    const r = rectOf(comp);
    features.forEach((fid, i) => {
      const label = text(b.doc, b.doc.elements[fid]);
      let sid = existing.get(fid);
      if (sid) {
        setField(b, sid, { text: label });
      } else {
        sid = newId();
        b.doc.elements[sid] = { _type: viewType, _id: sid, _parent: comp._id, model: ref(fid), font: FONT, left: r.left + 5, top: r.top + 5 + i * 15, width: Math.max(0, r.width - 10), height: 13, text: label, horizontalAlignment: 0 };
      }
      subViews.push(sid);
    });
    // Sub-views for removed features are dropped.
    const keep = new Set(subViews);
    const others = ((comp.subViews ?? []) as string[]).filter((sid) => !keep.has(sid) && !(b.doc.elements[sid]?._type === viewType));
    for (const sid of (comp.subViews ?? []) as string[]) if (!keep.has(sid) && b.doc.elements[sid]?._type === viewType) delete b.doc.elements[sid];
    setField(b, comp._id, { subViews: [...subViews, ...others] });
  }
}

/** A copy of the document with StarUML-compatible view structure. */
export function prepareForExport(doc: Doc): Doc {
  const b = makeBuilder({ rootId: doc.rootId, elements: { ...doc.elements } });
  const views = Object.values(doc.elements).filter((e) => isTopLevelView(doc, e));
  for (const v of views) {
    completeView(b, b.doc.elements[v._id]);
    syncCompartments(b, b.doc.elements[v._id]);
  }
  // Sequence messages connect lifelines' line parts in StarUML.
  for (const v of views) {
    if (v._type !== 'UMLSeqMessageView') continue;
    const patch: Record<string, unknown> = {};
    for (const end of ['head', 'tail']) {
      const target = b.doc.elements[refId(v[end]) ?? ''];
      if (target?._type === 'UMLSeqLifelineView') {
        const lp = refId(b.doc.elements[target._id].linePart);
        if (lp) patch[end] = ref(lp);
      }
    }
    if (Object.keys(patch).length) setField(b, v._id, patch);
  }
  return b.doc;
}

function isTopLevelView(doc: Doc, el: Elem): boolean {
  if (!/View$/.test(el._type)) return false;
  const parent = el._parent ? doc.elements[el._parent] : undefined;
  return !!parent && !/View$/.test(parent._type);
}

// ---- Fragments (import) ------------------------------------------------------------------

/**
 * Elements of a model fragment re-keyed with fresh ids so they can be merged
 * into an open project without clashing. Returns the root's new id.
 */
export function rekeyFragment(fragment: Doc): { elements: Elem[]; rootId: string } {
  const map = new Map<string, string>();
  for (const id of Object.keys(fragment.elements)) map.set(id, newId());
  const remap = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(remap);
    const r = refId(v);
    if (r) return map.has(r) ? ref(map.get(r)!) : v;
    return v;
  };
  const elements = Object.values(fragment.elements).map((el) => {
    const out: Elem = { ...el, _id: map.get(el._id)!, _parent: el._parent ? map.get(el._parent) ?? null : null };
    for (const [k, v] of Object.entries(el)) {
      if (k === '_id' || k === '_parent' || k === '_type') continue;
      if (CONTAINMENT_FIELDS.has(k)) out[k] = typeof v === 'string' ? map.get(v) ?? v : Array.isArray(v) ? v.map((c) => (typeof c === 'string' ? map.get(c) ?? c : c)) : v;
      else out[k] = remap(v);
    }
    return out;
  });
  return { elements, rootId: map.get(fragment.rootId)! };
}

/** Summary used in the Output panel after opening a file. */
export function describeDoc(doc: Doc): string {
  let elements = 0, views = 0, diagrams = 0;
  for (const el of Object.values(doc.elements)) {
    if (/Diagram$/.test(el._type)) diagrams++;
    else if (/View$/.test(el._type)) views++;
    else elements++;
  }
  return `${elements} element${elements === 1 ? '' : 's'}, ${diagrams} diagram${diagrams === 1 ? '' : 's'}, ${views} view${views === 1 ? '' : 's'}`;
}

