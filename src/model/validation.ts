// Model validation. Each rule reports issues tied to an element; the
// Validation panel lists them and selects the element on click.

import { isDiagramType } from '../../shared/diagramTypes';
import { childIds, isViewType, refId, type Doc, type Elem } from './core';
import { CLASSIFIER_TYPES, PACKAGE_TYPES, STATE_VERTEX_TYPES } from './kinds';
import { allDiagrams, displayName, typeLabel } from './project';

export type Severity = 'error' | 'warning' | 'info';

export interface ValidationIssue {
  severity: Severity;
  elementId: string;
  message: string;
  rule: string;
}

/** Element types that must be named. */
const NAMED = new Set([
  ...CLASSIFIER_TYPES, ...PACKAGE_TYPES, 'UMLAttribute', 'UMLOperation', 'UMLEnumerationLiteral', 'UMLLifeline', 'UMLState', 'UMLAction',
  'UMLActivity', 'UMLStateMachine', 'UMLInteraction', 'UMLCollaboration', 'UMLObject', 'UMLPort',
]);

export function validateModel(doc: Doc): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (severity: Severity, el: Elem, rule: string, message: string) => issues.push({ severity, elementId: el._id, rule, message });
  const name = (el: Elem) => displayName(doc, el);

  for (const el of Object.values(doc.elements)) {
    if (isViewType(el._type)) {
      // Views must point at existing elements.
      for (const f of ['model', 'head', 'tail']) {
        const r = refId(el[f]);
        if (r && !doc.elements[r]) add('error', el, 'dangling-view', `A ${typeLabel(el._type)} refers to a missing element.`);
      }
      continue;
    }
    const isNamed = NAMED.has(el._type) || isDiagramType(el._type);
    if (isNamed && !String(el.name ?? '').trim()) {
      add('error', el, 'name-required', `${typeLabel(el._type, el)} has no name.`);
    }

    // Structural integrity: parent/child links must agree.
    for (const cid of childIds(el)) {
      const child = doc.elements[cid];
      if (!child) add('error', el, 'dangling-child', `${name(el)} references a missing child element.`);
      else if (child._parent !== el._id) add('error', child, 'parent-mismatch', `${name(child)} has an inconsistent parent link.`);
    }

    // Sibling diagrams with the same name are ambiguous.
    const seenDiagrams = new Map<string, string>();
    for (const cid of childIds(el)) {
      const c = doc.elements[cid];
      if (!c || !isDiagramType(c._type) || !String(c.name ?? '').trim()) continue;
      const key = String(c.name).trim().toLowerCase();
      if (seenDiagrams.has(key)) add('warning', c, 'duplicate-diagram-name', `Diagram name "${c.name}" is used more than once in ${name(el)}.`);
      else seenDiagrams.set(key, c._id);
    }

    if (CLASSIFIER_TYPES.has(el._type)) {
      const attrs = ((el.attributes ?? []) as string[]).map((id) => doc.elements[id]).filter(Boolean);
      const seen = new Set<string>();
      for (const a of attrs) {
        const n = String(a.name ?? '').trim();
        if (n && seen.has(n)) add('warning', a, 'duplicate-attribute', `${el.name} has more than one attribute named "${n}".`);
        seen.add(n);
      }
      const ops = ((el.operations ?? []) as string[]).map((id) => doc.elements[id]).filter(Boolean);
      if (!el.isAbstract && el._type === 'UMLClass' && ops.some((o) => o.isAbstract)) {
        add('warning', el, 'abstract-operation', `${el.name} declares abstract operations but is not abstract.`);
      }
      if (el._type === 'UMLInterface' && attrs.some((a) => a.visibility && a.visibility !== 'public')) {
        add('warning', el, 'interface-visibility', `Interface ${el.name} has non-public attributes.`);
      }
    }

    // Relationships must have both ends.
    if ('source' in el || 'target' in el) {
      const s = refId(el.source), t = refId(el.target);
      if (!s || !doc.elements[s] || !t || !doc.elements[t]) add('error', el, 'relationship-ends', `${typeLabel(el._type)} is missing its source or target.`);
    }
    if (/End$/.test(el._type)) {
      const r = refId(el.reference);
      if (!r || !doc.elements[r]) add('error', el._parent ? doc.elements[el._parent] ?? el : el, 'association-end', `${typeLabel(doc.elements[el._parent ?? '']?._type ?? el._type)} has an end without a classifier.`);
      if (el.multiplicity && !/^(\*|\d+|\d+\.\.(\d+|\*))$/.test(String(el.multiplicity).trim())) {
        add('warning', doc.elements[el._parent ?? ''] ?? el, 'multiplicity', `Multiplicity "${el.multiplicity}" is not of the form 1, 0..1, 1..*, *.`);
      }
    }

    if (el._type === 'UMLInterfaceRealization') {
      const t = doc.elements[refId(el.target) ?? ''];
      if (t && t._type !== 'UMLInterface') add('error', el, 'realization-target', `Realization target ${t.name} is not an interface.`);
    }
    if (el._type === 'UMLTransition') {
      const s = doc.elements[refId(el.source) ?? ''];
      if (s && !STATE_VERTEX_TYPES.has(s._type)) add('error', el, 'transition-source', 'Transition source is not a state.');
    }
  }

  // Generalization cycles.
  const parents = new Map<string, string[]>();
  for (const el of Object.values(doc.elements)) {
    if (el._type !== 'UMLGeneralization') continue;
    const s = refId(el.source), t = refId(el.target);
    if (s && t) parents.set(s, [...(parents.get(s) ?? []), t]);
  }
  const reported = new Set<string>();
  for (const start of parents.keys()) {
    const stack = [...(parents.get(start) ?? [])];
    const seen = new Set<string>();
    while (stack.length) {
      const cur = stack.pop()!;
      if (cur === start) {
        if (!reported.has(start) && doc.elements[start]) {
          reported.add(start);
          add('error', doc.elements[start], 'generalization-cycle', `${doc.elements[start].name} inherits from itself through a generalization cycle.`);
        }
        break;
      }
      if (seen.has(cur)) continue;
      seen.add(cur);
      stack.push(...(parents.get(cur) ?? []));
    }
  }

  if (allDiagrams(doc).length === 0) {
    add('info', doc.elements[doc.rootId], 'no-diagrams', 'The project has no diagrams. Use Model ▸ Add Diagram to create one.');
  }

  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => order[a.severity] - order[b.severity]);
}
