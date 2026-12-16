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

const MULTIPLICITY = /^(\*|\d+|\d+\.\.(\d+|\*))$/;

/** Upper bound of a multiplicity ("0..1" → 1, "*" → Infinity), or null when unspecified/invalid. */
function upperBound(m: unknown): number | null {
  const t = String(m ?? '').trim();
  if (!t || !MULTIPLICITY.test(t)) return null;
  const upper = t.includes('..') ? t.split('..')[1] : t;
  return upper === '*' ? Infinity : Number(upper);
}

type Add = (severity: Severity, el: Elem, rule: string, message: string) => void;

/** Well-formedness rules for templates, constraints, compositions, state machines and activities. */
function advancedRules(doc: Doc, add: Add) {
  const els = Object.values(doc.elements);
  const get = (v: unknown) => doc.elements[refId(v) ?? ''];
  const outgoing = new Map<string, Elem[]>(), incoming = new Map<string, Elem[]>();
  for (const el of els) {
    if (el._type !== 'UMLTransition' && el._type !== 'UMLControlFlow' && el._type !== 'UMLObjectFlow') continue;
    const s = refId(el.source), t = refId(el.target);
    if (s) outgoing.set(s, [...(outgoing.get(s) ?? []), el]);
    if (t) incoming.set(t, [...(incoming.get(t) ?? []), el]);
  }

  for (const el of els) {
    if (isViewType(el._type)) continue;
    const n = String(el.name ?? '').trim() || typeLabel(el._type, el);

    // Templates: parameter names must be distinct.
    const tps = ((el.templateParameters ?? []) as string[]).map((id) => doc.elements[id]).filter(Boolean);
    const seen = new Set<string>();
    for (const p of tps) {
      const pn = String(p.name ?? '').trim();
      if (!pn) add('error', p, 'template-parameter-name', `A template parameter of ${n} has no name.`);
      else if (seen.has(pn)) add('error', p, 'template-parameter-duplicate', `${n} has more than one template parameter named "${pn}".`);
      seen.add(pn);
    }

    switch (el._type) {
      case 'UMLConstraint':
        if (!String(el.specification ?? '').trim()) add('warning', el, 'constraint-empty', `Constraint ${el.name ?? ''} on ${doc.elements[el._parent ?? '']?.name ?? 'an element'} has no specification.`);
        break;
      case 'UMLTag':
        if (!String(el.name ?? '').trim()) add('warning', el, 'tag-name', 'A tagged value has no name.');
        break;
      case 'UMLAttribute':
        if (el.multiplicity && !MULTIPLICITY.test(String(el.multiplicity).trim())) add('warning', el, 'multiplicity', `Multiplicity "${el.multiplicity}" of ${n} is not of the form 1, 0..1, 1..*, *.`);
        if (el.isDerived && el.defaultValue) add('info', el, 'derived-default', `${n} is derived, so its default value is never used.`);
        break;
      case 'UMLOperation':
        if (el.isStatic && el.isAbstract) add('error', el, 'static-abstract', `Operation ${n} cannot be both static and abstract.`);
        break;
      case 'UMLGeneralization': {
        const parent = get(el.target);
        if (parent?.isLeaf) add('error', el, 'leaf-specialized', `${parent.name} is marked Leaf (final), so ${get(el.source)?.name ?? 'nothing'} cannot specialize it.`);
        break;
      }
      case 'UMLObject': {
        const cls = get(el.classifier);
        if (cls && (cls.isAbstract || cls._type === 'UMLInterface')) add('warning', el, 'abstract-instance', `Object ${n} is an instance of ${cls._type === 'UMLInterface' ? 'interface' : 'abstract class'} ${cls.name}.`);
        break;
      }
      case 'UMLAssociation': {
        // A part belongs to at most one whole: the whole end of a composition allows at most 1.
        for (const [whole, part] of [[el.end1, el.end2], [el.end2, el.end1]] as const) {
          const w = doc.elements[whole ?? ''], p = doc.elements[part ?? ''];
          if (w?.aggregation !== 'composite') continue;
          const ub = upperBound(w.multiplicity);
          if (ub !== null && ub > 1) add('error', el, 'composition-multiplicity', `In the composition between ${get(w.reference)?.name ?? '?'} and ${get(p?.reference)?.name ?? '?'}, the whole's multiplicity "${w.multiplicity}" allows a part to belong to several wholes; use 1 or 0..1.`);
        }
        break;
      }
      case 'UMLAssociationClassLink': {
        const a = get(el.associationSide), c = get(el.classSide);
        if (!a || a._type !== 'UMLAssociation' || !c) add('error', el, 'association-class', 'An association class link must join a class to an association.');
        break;
      }
      case 'UMLPseudostate': {
        const out = outgoing.get(el._id) ?? [], inc = incoming.get(el._id) ?? [];
        if (el.kind === 'fork' && (out.length < 2 || inc.length !== 1)) add('warning', el, 'fork-arity', `Fork ${n} should have one incoming and at least two outgoing transitions.`);
        if (el.kind === 'join' && (inc.length < 2 || out.length !== 1)) add('warning', el, 'join-arity', `Join ${n} should have at least two incoming and one outgoing transition.`);
        if (el.kind === 'initial' && out.length !== 1) add('warning', el, 'initial-outgoing', `Initial state ${String(el.name ?? '')} should have exactly one outgoing transition.`.replace('  ', ' '));
        if (el.kind === 'choice') unguarded(el, out, 'transition');
        break;
      }
      case 'UMLDecisionNode':
        unguarded(el, outgoing.get(el._id) ?? [], 'flow');
        break;
      case 'UMLRegion': {
        const vertices = ((el.vertices ?? []) as string[]).map((id) => doc.elements[id]).filter(Boolean);
        const owner = doc.elements[el._parent ?? ''];
        if (vertices.length && !vertices.some((v) => v._type === 'UMLPseudostate' && v.kind === 'initial')) {
          add('info', owner ?? el, 'region-initial', `A region of ${owner?.name ?? 'the state machine'} has states but no initial state.`);
        }
        break;
      }
    }
  }

  function unguarded(el: Elem, out: Elem[], what: string) {
    if (out.length < 2) return;
    const missing = out.filter((f) => !String(f.guard ?? '').trim());
    if (missing.length) add('warning', el, 'unguarded-branch', `${typeLabel(el._type, el)} ${String(el.name ?? '').trim()} has ${missing.length} outgoing ${what}${missing.length === 1 ? '' : 's'} without a guard; give each branch a condition (or [else]).`.replace('  ', ' '));
  }
}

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

  advancedRules(doc, add);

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
