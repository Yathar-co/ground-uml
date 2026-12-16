// Model engine core.
//
// A document is a flat map of elements. Each element keeps the exact shape it
// has in a .mdj file, with two internal conventions:
//   * contained children (ownedElements, attributes, ownedViews, subViews,
//     end1, …) are stored as element ids (a string or string[]);
//   * references to other elements are stored as { $ref: id }, as in .mdj.
// Unknown properties are kept verbatim, so files from other tools round-trip
// without loss. All operations are immutable: they return a new Doc.

import { newId } from './ids';

export interface Ref { $ref: string }

export interface Elem {
  _id: string;
  _type: string;
  _parent: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any;
}

export interface Doc {
  rootId: string;
  elements: Record<string, Elem>;
}

/**
 * Field names that hold contained children. Extended at load time with any
 * other field found to contain nested elements, so unknown containment
 * survives a save.
 */
export const CONTAINMENT_FIELDS = new Set<string>([
  'ownedElements', 'attributes', 'operations', 'receptions', 'parameters', 'literals', 'templateParameters',
  'ownedViews', 'subViews', 'end1', 'end2', 'slots', 'ports', 'extensionPoints',
  'participants', 'messages', 'fragments', 'operands',
  'regions', 'vertices', 'transitions', 'connections', 'triggers', 'effects', 'entryActivities', 'doActivities', 'exitActivities',
  'nodes', 'edges', 'groups', 'qualifiers', 'tags', 'inputs', 'outputs',
]);

/** Containment fields that hold a single child rather than a list. */
const SINGLE_FIELDS = new Set(['end1', 'end2']);

export const ref = (id: string): Ref => ({ $ref: id });

export function refId(v: unknown): string | null {
  if (v && typeof v === 'object' && typeof (v as Ref).$ref === 'string') return (v as Ref).$ref;
  return null;
}

export function isContainmentField(key: string): boolean {
  return CONTAINMENT_FIELDS.has(key);
}

/** Ids of all direct children, across every containment field, in field order. */
export function childIds(el: Elem): string[] {
  const out: string[] = [];
  for (const key of Object.keys(el)) {
    if (!CONTAINMENT_FIELDS.has(key)) continue;
    const v = el[key];
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) for (const c of v) if (typeof c === 'string') out.push(c);
  }
  return out;
}

export function childrenIn(doc: Doc, el: Elem, field: string): Elem[] {
  const v = el[field];
  const ids = typeof v === 'string' ? [v] : Array.isArray(v) ? v : [];
  return ids.map((id: string) => doc.elements[id]).filter(Boolean);
}

export function descendants(doc: Doc, id: string): string[] {
  const out: string[] = [];
  const walk = (eid: string) => {
    const el = doc.elements[eid];
    if (!el) return;
    out.push(eid);
    childIds(el).forEach(walk);
  };
  walk(id);
  return out;
}

export function ancestorsOf(doc: Doc, id: string): Elem[] {
  const out: Elem[] = [];
  let cur = doc.elements[id]?._parent ?? null;
  while (cur) {
    const el = doc.elements[cur];
    if (!el) break;
    out.push(el);
    cur = el._parent;
  }
  return out;
}

/** Name of the parent field that contains `childId`. */
export function fieldOf(doc: Doc, childId: string): string | null {
  const child = doc.elements[childId];
  const parent = child?._parent ? doc.elements[child._parent] : undefined;
  if (!parent) return null;
  for (const key of Object.keys(parent)) {
    if (!CONTAINMENT_FIELDS.has(key)) continue;
    const v = parent[key];
    if (v === childId || (Array.isArray(v) && v.includes(childId))) return key;
  }
  return null;
}

export type NewElem = { _type: string; _id?: string } & Record<string, unknown>;

/** Adds `data` (and nothing else) as a child of `parentId` in `field`. */
export function addChild(doc: Doc, parentId: string, field: string, data: NewElem, index?: number): { doc: Doc; id: string } {
  const parent = doc.elements[parentId];
  if (!parent) throw new Error(`Parent ${parentId} not found`);
  CONTAINMENT_FIELDS.add(field);
  const id = data._id ?? newId();
  const el: Elem = { ...data, _id: id, _parent: parentId } as Elem;
  let nextParent: Elem;
  if (SINGLE_FIELDS.has(field)) {
    nextParent = { ...parent, [field]: id };
  } else {
    const list: string[] = Array.isArray(parent[field]) ? [...parent[field]] : [];
    if (index === undefined || index < 0 || index > list.length) list.push(id);
    else list.splice(index, 0, id);
    nextParent = { ...parent, [field]: list };
  }
  return { id, doc: { ...doc, elements: { ...doc.elements, [id]: el, [parentId]: nextParent } } };
}

/** Shallow-merges `patch` into an element. Returns the same doc if nothing changed. */
export function updateElem(doc: Doc, id: string, patch: Record<string, unknown>): Doc {
  const el = doc.elements[id];
  if (!el) return doc;
  let changed = false;
  for (const [k, v] of Object.entries(patch)) {
    if (!sameValue(el[k], v)) { changed = true; break; }
  }
  if (!changed) return doc;
  return { ...doc, elements: { ...doc.elements, [id]: { ...el, ...patch } } };
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a && b && typeof a === 'object' && typeof b === 'object') return JSON.stringify(a) === JSON.stringify(b);
  return false;
}

/** Batch updates: many elements at once. */
export function updateMany(doc: Doc, patches: Record<string, Record<string, unknown>>): Doc {
  let cur = doc;
  for (const [id, patch] of Object.entries(patches)) cur = updateElem(cur, id, patch);
  return cur;
}

/** Moves a child up/down within its containment list. */
export function reorderChild(doc: Doc, childId: string, delta: number): Doc {
  const field = fieldOf(doc, childId);
  const parentId = doc.elements[childId]?._parent;
  if (!field || !parentId || SINGLE_FIELDS.has(field)) return doc;
  const list: string[] = [...doc.elements[parentId][field]];
  const i = list.indexOf(childId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return doc;
  list.splice(i, 1);
  list.splice(j, 0, childId);
  return updateElem(doc, parentId, { [field]: list });
}

/** Re-parents an element into another container field. */
export function moveChild(doc: Doc, childId: string, newParentId: string, field: string): Doc {
  const el = doc.elements[childId];
  const oldField = fieldOf(doc, childId);
  if (!el || !el._parent || !oldField) return doc;
  if (el._parent === newParentId && oldField === field) return doc;
  if (descendants(doc, childId).includes(newParentId)) return doc; // no cycles
  const oldParent = doc.elements[el._parent];
  const elements = { ...doc.elements };
  elements[oldParent._id] = SINGLE_FIELDS.has(oldField)
    ? { ...oldParent, [oldField]: null }
    : { ...oldParent, [oldField]: (oldParent[oldField] as string[]).filter((c) => c !== childId) };
  const np = elements[newParentId];
  CONTAINMENT_FIELDS.add(field);
  elements[newParentId] = { ...np, [field]: [...(Array.isArray(np[field]) ? np[field] : []), childId] };
  elements[childId] = { ...el, _parent: newParentId };
  return { ...doc, elements };
}

// ---- Removal with referential integrity ------------------------------------

const VIEW_REF_FIELDS = ['model', 'head', 'tail'];
const RELATIONSHIP_END_FIELDS = ['source', 'target', 'classSide', 'associationSide'];
const END_TYPES = /End$/; // UMLAssociationEnd, UMLLinkEnd, UMLConnectorEnd

/**
 * Removes elements and everything that depends on them:
 *  - their whole subtree;
 *  - views showing a removed element, and edge views attached to removed views;
 *  - relationships whose source/target (or association end) was removed.
 * Remaining references to removed elements are cleared.
 */
export function removeElems(doc: Doc, ids: string[]): { doc: Doc; removed: string[] } {
  const removed = new Set<string>();
  const removeTree = (id: string) => {
    if (id === doc.rootId || removed.has(id) || !doc.elements[id]) return;
    for (const d of descendants(doc, id)) removed.add(d);
  };
  ids.forEach(removeTree);
  if (!removed.size) return { doc, removed: [] };

  // Cascade until nothing new depends on removed elements.
  for (let changed = true; changed; ) {
    changed = false;
    for (const el of Object.values(doc.elements)) {
      if (removed.has(el._id)) continue;
      let dependent = false;
      for (const f of VIEW_REF_FIELDS) {
        const r = refId(el[f]);
        if (r && removed.has(r) && (f !== 'model' || isViewType(el._type))) dependent = true;
      }
      if (!dependent && !isViewType(el._type)) {
        for (const f of RELATIONSHIP_END_FIELDS) {
          const r = refId(el[f]);
          if (r && removed.has(r)) dependent = true;
        }
        if (END_TYPES.test(el._type)) {
          const r = refId(el.reference);
          if (r && removed.has(r) && el._parent) {
            const before = removed.size;
            removeTree(el._parent);
            if (removed.size !== before) changed = true;
            continue;
          }
        }
      }
      if (dependent) {
        const before = removed.size;
        removeTree(el._id);
        if (removed.size !== before) changed = true;
      }
    }
  }

  const elements: Record<string, Elem> = {};
  for (const [id, el] of Object.entries(doc.elements)) {
    if (removed.has(id)) continue;
    let next = el;
    for (const key of Object.keys(el)) {
      const v = el[key];
      if (CONTAINMENT_FIELDS.has(key)) {
        if (typeof v === 'string' && removed.has(v)) next = { ...next, [key]: null };
        else if (Array.isArray(v) && v.some((c) => typeof c === 'string' && removed.has(c))) {
          next = { ...next, [key]: v.filter((c) => !removed.has(c)) };
        }
      } else if (key !== '_parent') {
        const r = refId(v);
        if (r && removed.has(r)) {
          // A typed attribute keeps the type's name as plain text.
          next = { ...next, [key]: key === 'type' ? doc.elements[r]?.name ?? '' : null };
        } else if (Array.isArray(v) && v.some((x) => { const rr = refId(x); return rr && removed.has(rr); })) {
          next = { ...next, [key]: v.filter((x) => { const rr = refId(x); return !(rr && removed.has(rr)); }) };
        }
      }
    }
    elements[id] = next;
  }
  return { doc: { ...doc, elements }, removed: [...removed] };
}

export function isViewType(type: string): boolean {
  return /View$/.test(type);
}

export function isDiagramElem(el: Elem | undefined): boolean {
  return !!el && /Diagram$/.test(el._type);
}

/** All elements of a type (optionally limited to a subtree). */
export function elementsOfType(doc: Doc, predicate: (el: Elem) => boolean, rootId = doc.rootId): Elem[] {
  return descendants(doc, rootId).map((id) => doc.elements[id]).filter((el) => el && predicate(el));
}

/** Deep-clones subtrees with fresh ids. Returns the clones and the old→new id map. */
export function cloneSubtrees(doc: Doc, rootIds: string[]): { elements: Elem[]; idMap: Map<string, string> } {
  const idMap = new Map<string, string>();
  const all: string[] = [];
  for (const r of rootIds) for (const d of descendants(doc, r)) if (!idMap.has(d)) { idMap.set(d, newId()); all.push(d); }
  const remap = (v: unknown): unknown => {
    const r = refId(v);
    if (r) return idMap.has(r) ? { $ref: idMap.get(r) } : v;
    return v;
  };
  const elements = all.map((oldId) => {
    const el = doc.elements[oldId];
    const out: Elem = { ...el, _id: idMap.get(oldId)!, _parent: el._parent && idMap.has(el._parent) ? idMap.get(el._parent)! : el._parent };
    for (const key of Object.keys(el)) {
      if (key === '_id' || key === '_parent') continue;
      const v = el[key];
      if (CONTAINMENT_FIELDS.has(key)) {
        if (typeof v === 'string') out[key] = idMap.get(v) ?? v;
        else if (Array.isArray(v)) out[key] = v.map((c) => (typeof c === 'string' ? idMap.get(c) ?? c : c));
      } else if (Array.isArray(v)) out[key] = v.map(remap);
      else out[key] = remap(v);
    }
    return out;
  });
  return { elements, idMap };
}

/** Inserts pre-built elements (e.g. clones) and attaches the given roots to a parent field. */
export function insertElements(doc: Doc, elements: Elem[], roots: { id: string; parentId: string; field: string }[]): Doc {
  const map = { ...doc.elements };
  for (const el of elements) map[el._id] = el;
  let next: Doc = { ...doc, elements: map };
  for (const r of roots) {
    const parent = next.elements[r.parentId];
    if (!parent) continue;
    CONTAINMENT_FIELDS.add(r.field);
    const list: string[] = Array.isArray(parent[r.field]) ? [...parent[r.field]] : [];
    list.push(r.id);
    next.elements[r.parentId] = { ...parent, [r.field]: list };
    next.elements[r.id] = { ...next.elements[r.id], _parent: r.parentId };
  }
  next = { ...next, elements: { ...next.elements } };
  return next;
}
