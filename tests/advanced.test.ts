// Advanced modelling: templates, property strings, constraints, tagged values,
// association classes, ball-and-socket, composite/orthogonal states,
// pseudostates, activity actions and pins, activation bars, validation rules,
// and that all of it survives a StarUML .mdj round trip.
import { describe, expect, it } from 'vitest';
import { refId, removeElems, updateElem, type Doc } from '../src/model/core';
import { EDGE_KINDS, NODE_KINDS } from '../src/model/kinds';
import { formatAttribute, formatOperation, parseAttribute, parseOperation, parseTemplateParameter, templateSignature } from '../src/model/notation';
import {
  addConstraint, addDiagram, addOperation, addRegion, addAttribute, addTag, addTemplateParameter, applyAttributeText, createEdge, createNode,
  createProject, setStateActivities, setTriggers, typeLabel, viewRect,
} from '../src/model/project';
import { validateModel } from '../src/model/validation';
import { buildScene } from '../src/diagram/render';
import { classifierLayout, shapeOf } from '../src/diagram/layout';
import { readMdj, writeMdj } from '../src/serialization/mdj';

const modelOf = (doc: Doc) => doc.elements[doc.rootId].ownedElements[0] as string;

function classDiagram() {
  const { doc, diagramId } = createProject();
  return { doc, d: diagramId };
}

function place(doc: Doc, d: string, tool: string, x: number, y: number, size?: { width: number; height: number }) {
  return createNode(doc, d, NODE_KINDS[tool], { x, y }, size);
}

describe('feature notation', () => {
  it('writes and reads attribute property strings', () => {
    const p = parseAttribute('- tags: String[*] = [] {ordered, unique}')!;
    expect(p).toMatchObject({ visibility: 'private', name: 'tags', type: 'String', multiplicity: '*', defaultValue: '[]' });
    expect(p.modifiers).toEqual({ isReadOnly: false, isOrdered: true, isUnique: true, isID: false });
    const { doc: start, d } = classDiagram();
    const cls = place(start, d, 'UMLClass', 10, 10);
    const doc = cls.doc;
    const a = addAttribute(doc, cls.modelId!, '-id: String {readOnly, id}');
    expect(formatAttribute(a.doc, a.doc.elements[a.id])).toBe('-id: String {readOnly, id}');
    // Editing the text without braces clears the modifiers again.
    const edited = applyAttributeText(a.doc, a.id, '-id: String');
    expect(edited.elements[a.id].isReadOnly).toBe(false);
  });

  it('writes and reads {query} on operations', () => {
    expect(parseOperation('+all(): T[*] {query}')!.modifiers).toEqual({ isQuery: true });
    const { doc, d } = classDiagram();
    const cls = place(doc, d, 'UMLClass', 10, 10);
    const op = addOperation(cls.doc, cls.modelId!, '+total(): Money {query}');
    expect(formatOperation(op.doc, op.doc.elements[op.id])).toBe('+total(): Money {query}');
  });
});

describe('templates, constraints and tagged values', () => {
  it('parses template parameters and shows the signature in a dashed box', () => {
    expect(parseTemplateParameter('N: Integer = 10')).toEqual({ name: 'N', type: 'Integer', defaultValue: '10' });
    expect(parseTemplateParameter('T')).toEqual({ name: 'T', type: undefined, defaultValue: undefined });
    const start = classDiagram();
    let doc = start.doc; const d = start.d;
    const cls = place(doc, d, 'UMLClass', 10, 60);
    doc = addTemplateParameter(cls.doc, cls.modelId!, 'K').doc;
    doc = addTemplateParameter(doc, cls.modelId!).doc; // next free letter
    expect(templateSignature(doc, doc.elements[cls.modelId!])).toBe('K, T');
    const layout = classifierLayout(doc, doc.elements[cls.viewId], doc.elements[cls.modelId!]);
    expect(layout.template).toBe('K, T');
  });

  it('shows constraints in braces under the name, and keeps tagged values', () => {
    const start = classDiagram();
    let doc = start.doc; const d = start.d;
    const cls = place(doc, d, 'UMLClass', 10, 10);
    doc = addConstraint(cls.doc, cls.modelId!, 'balance >= 0').doc;
    const tag = addTag(doc, cls.modelId!);
    doc = updateElem(tag.doc, tag.id, { name: 'table', value: 'accounts' });
    const layout = classifierLayout(doc, doc.elements[cls.viewId], doc.elements[cls.modelId!]);
    expect(layout.header.map((h) => h.text)).toContain('{balance >= 0}');
    expect(doc.elements[cls.modelId!].tags).toEqual([tag.id]);
  });
});

describe('association classes', () => {
  it('creates the association, the class and the dashed link, and removes them together', () => {
    const start = classDiagram();
    let doc = start.doc; const d = start.d;
    const a = place(doc, d, 'UMLClass', 0, 200); doc = a.doc;
    const b = place(doc, d, 'UMLClass', 400, 200); doc = b.doc;
    const made = createEdge(doc, d, EDGE_KINDS.UMLAssociationClass, a.viewId, b.viewId);
    doc = made.doc;
    expect(made.classViewId).toBeTruthy();
    const link = Object.values(doc.elements).find((e) => e._type === 'UMLAssociationClassLink')!;
    expect(refId(link.associationSide)).toBe(made.modelId);
    expect(refId(link.classSide)).toBe(refId(doc.elements[made.classViewId!].model));
    const scene = buildScene(doc, d);
    const dashed = scene.edges.find((e) => e.view._type === 'UMLAssociationClassLinkView')!;
    expect(dashed.dashed).toBe(true);
    // Deleting the association removes the link and its view, but keeps the class.
    const after = removeElems(doc, [made.modelId!]).doc;
    expect(Object.values(after.elements).some((e) => e._type === 'UMLAssociationClassLink' || e._type === 'UMLAssociationClassLinkView')).toBe(false);
    expect(after.elements[refId(doc.elements[made.classViewId!].model)!]).toBeTruthy();
  });
});

describe('ball and socket', () => {
  it('draws a realization to a ball as a plain line and a dependency as a socket', () => {
    let { doc } = createProject();
    const d = addDiagram(doc, modelOf(doc), 'UMLComponentDiagram'); doc = d.doc;
    const user = place(doc, d.id, 'UMLComponent', 0, 0); doc = user.doc;
    const provider = place(doc, d.id, 'UMLComponent', 400, 0); doc = provider.doc;
    const iface = place(doc, d.id, 'UMLInterface', 250, 20); doc = updateElem(iface.doc, iface.viewId, { stereotypeDisplay: 'icon' });
    doc = createEdge(doc, d.id, EDGE_KINDS.UMLInterfaceRealization, provider.viewId, iface.viewId).doc;
    doc = createEdge(doc, d.id, EDGE_KINDS.UMLDependency, user.viewId, iface.viewId).doc;
    const scene = buildScene(doc, d.id);
    expect(scene.layouts.get(iface.viewId)!.shape).toBe('lollipop');
    const real = scene.edges.find((e) => e.view._type === 'UMLInterfaceRealizationView')!;
    const dep = scene.edges.find((e) => e.view._type === 'UMLDependencyView')!;
    expect([real.dashed, real.headHead]).toEqual([false, 'none']);
    expect([dep.dashed, dep.headHead]).toEqual([false, 'socket']);
  });
});

describe('state machines', () => {
  function stateDiagram() {
    const { doc } = createProject();
    const d = addDiagram(doc, modelOf(doc), 'UMLStatechartDiagram');
    return { doc: d.doc, d: d.id };
  }

  it('puts states drawn inside a state into the region under the cursor', () => {
    const start = stateDiagram();
    let doc = start.doc; const d = start.d;
    const outer = place(doc, d, 'UMLState', 0, 0, { width: 400, height: 260 }); doc = outer.doc;
    doc = addRegion(doc, outer.modelId!).doc;
    doc = addRegion(doc, outer.modelId!).doc;
    const [r1, r2] = doc.elements[outer.modelId!].regions as string[];
    const top = place(doc, d, 'UMLState', 40, 60); doc = top.doc;
    const bottom = place(doc, d, 'UMLState', 40, 200); doc = bottom.doc;
    expect(doc.elements[top.modelId!]._parent).toBe(r1);
    expect(doc.elements[bottom.modelId!]._parent).toBe(r2);
  });

  it('places entry and exit points on the state border, in its connection points', () => {
    const start = stateDiagram();
    let doc = start.doc; const d = start.d;
    const st = place(doc, d, 'UMLState', 100, 100, { width: 200, height: 120 }); doc = st.doc;
    const entry = place(doc, d, 'UMLEntryPoint', 105, 150); doc = entry.doc;
    expect(doc.elements[entry.modelId!]._parent).toBe(st.modelId);
    expect(doc.elements[st.modelId!].connections).toEqual([entry.modelId]);
    const r = viewRect(doc.elements[entry.viewId]);
    expect(r.x + r.width / 2).toBe(100); // centred on the left border
  });

  it('draws fork, join, terminate and entry/exit points with their own shapes', () => {
    const start = stateDiagram();
    let doc = start.doc; const d = start.d;
    const shapes: Record<string, string> = {};
    for (const [tool, x] of [['UMLForkState', 0], ['UMLJoinState', 200], ['UMLTerminate', 400], ['UMLDeepHistoryState', 500]] as const) {
      const n = place(doc, d, tool, x, 400); doc = n.doc;
      shapes[tool] = shapeOf(doc, doc.elements[n.viewId]);
      expect(typeLabel('UMLPseudostate', doc.elements[n.modelId!])).not.toMatch(/^[a-z]/);
    }
    expect(shapes).toEqual({ UMLForkState: 'fork', UMLJoinState: 'fork', UMLTerminate: 'terminate', UMLDeepHistoryState: 'history' });
  });

  it('stores entry/do/exit behaviours', () => {
    const start = stateDiagram();
    let doc = start.doc; const d = start.d;
    const st = place(doc, d, 'UMLState', 0, 0); doc = st.doc;
    doc = setStateActivities(doc, st.modelId!, 'doActivities', 'poll; log');
    expect((doc.elements[st.modelId!].doActivities as string[]).map((id) => doc.elements[id].name)).toEqual(['poll', 'log']);
  });

  it('refuses transitions out of a terminate pseudostate', () => {
    const start = stateDiagram();
    let doc = start.doc; const d = start.d;
    const t = place(doc, d, 'UMLTerminate', 0, 0); doc = t.doc;
    const s = place(doc, d, 'UMLState', 200, 0); doc = s.doc;
    expect(() => createEdge(doc, d, EDGE_KINDS.UMLTransition, t.viewId, s.viewId)).toThrow(/terminate/);
  });
});

describe('activities', () => {
  function activityDiagram() {
    const { doc } = createProject();
    const d = addDiagram(doc, modelOf(doc), 'UMLActivityDiagram');
    return { doc: d.doc, d: d.id };
  }

  it('draws signal and time-event actions with their own shapes', () => {
    const start = activityDiagram();
    let doc = start.doc; const d = start.d;
    const shapes = (['UMLSendSignalAction', 'UMLAcceptEventAction', 'UMLAcceptTimeEventAction', 'UMLDataStoreNode'] as const).map((tool, i) => {
      const n = place(doc, d, tool, i * 200, 0); doc = n.doc;
      return shapeOf(doc, doc.elements[n.viewId]);
    });
    expect(shapes).toEqual(['sendSignal', 'acceptEvent', 'timeEvent', 'dataStore']);
  });

  it('puts pins on the border of an action and only flows out of output pins', () => {
    const start = activityDiagram();
    let doc = start.doc; const d = start.d;
    const act = place(doc, d, 'UMLAction', 100, 100, { width: 140, height: 46 }); doc = act.doc;
    const out = place(doc, d, 'UMLOutputPin', 235, 120); doc = out.doc;
    const inp = place(doc, d, 'UMLInputPin', 102, 120); doc = inp.doc;
    expect(doc.elements[act.modelId!].outputs).toEqual([out.modelId]);
    expect(doc.elements[act.modelId!].inputs).toEqual([inp.modelId]);
    expect(() => place(doc, d, 'UMLInputPin', 600, 600)).toThrow(/action/);
    const store = place(doc, d, 'UMLDataStoreNode', 400, 100); doc = store.doc;
    expect(() => createEdge(doc, d, EDGE_KINDS.UMLObjectFlow, inp.viewId, store.viewId)).toThrow(/input pin/);
    expect(() => createEdge(doc, d, EDGE_KINDS.UMLObjectFlow, out.viewId, store.viewId)).not.toThrow();
  });
});

describe('sequence activation bars', () => {
  it('activates the receiver of a call until its reply, and the idle caller too', () => {
    let { doc } = createProject();
    const d = addDiagram(doc, modelOf(doc), 'UMLSequenceDiagram'); doc = d.doc;
    const a = place(doc, d.id, 'UMLLifeline', 0, 0, { width: 100, height: 400 }); doc = a.doc;
    const b = place(doc, d.id, 'UMLLifeline', 300, 0, { width: 100, height: 400 }); doc = b.doc;
    doc = createEdge(doc, d.id, EDGE_KINDS.UMLMessage, a.viewId, b.viewId, { y: 100 }).doc;
    doc = createEdge(doc, d.id, EDGE_KINDS.UMLReplyMessage, b.viewId, a.viewId, { y: 200 }).doc;
    const scene = buildScene(doc, d.id);
    expect(scene.activations).toHaveLength(2);
    const onB = scene.activations.find((r) => r.x > 300)!;
    expect([onB.y, onB.y + onB.height]).toEqual([100, 200]);
    // The call's arrow stops at the bar's edge instead of the lifeline's centre.
    const call = scene.edges.find((e) => e.model?.messageSort === 'synchCall')!;
    expect(call.points[1].x).toBe(onB.x);
    // Hidden when the diagram turns activations off.
    expect(buildScene(updateElem(doc, d.id, { showActivation: false }), d.id).activations).toHaveLength(0);
  });
});

describe('advanced validation', () => {
  it('reports final classes being specialized, bad compositions, unguarded branches and static abstract operations', () => {
    const start = classDiagram();
    let doc = start.doc; const d = start.d;
    const base = place(doc, d, 'UMLClass', 0, 0); doc = updateElem(base.doc, base.modelId!, { isLeaf: true, name: 'Base' });
    const sub = place(doc, d, 'UMLClass', 0, 300); doc = sub.doc;
    doc = createEdge(doc, d, EDGE_KINDS.UMLGeneralization, sub.viewId, base.viewId).doc;
    const comp = createEdge(doc, d, EDGE_KINDS.UMLComposition, sub.viewId, base.viewId);
    doc = updateElem(comp.doc, comp.doc.elements[comp.modelId!].end2, { multiplicity: '0..*' });
    const op = addOperation(doc, base.modelId!, '+make(): Base'); doc = updateElem(op.doc, op.id, { isStatic: true, isAbstract: true });
    const rules = validateModel(doc).map((i) => i.rule);
    expect(rules).toEqual(expect.arrayContaining(['leaf-specialized', 'composition-multiplicity', 'static-abstract']));
  });

  it('flags decisions with unguarded branches and forks without branches', () => {
    let { doc } = createProject();
    const d = addDiagram(doc, modelOf(doc), 'UMLActivityDiagram'); doc = d.doc;
    const dec = place(doc, d.id, 'UMLDecisionNode', 0, 0); doc = dec.doc;
    const x = place(doc, d.id, 'UMLAction', 200, -100); doc = x.doc;
    const y = place(doc, d.id, 'UMLAction', 200, 100); doc = y.doc;
    doc = createEdge(doc, d.id, EDGE_KINDS.UMLControlFlow, dec.viewId, x.viewId).doc;
    doc = createEdge(doc, d.id, EDGE_KINDS.UMLControlFlow, dec.viewId, y.viewId).doc;
    expect(validateModel(doc).some((i) => i.rule === 'unguarded-branch')).toBe(true);

    const sm = addDiagram(doc, modelOf(doc), 'UMLStatechartDiagram'); doc = sm.doc;
    const fork = place(doc, sm.id, 'UMLForkState', 0, 0); doc = fork.doc;
    const s1 = place(doc, sm.id, 'UMLState', 200, 0); doc = s1.doc;
    const t = createEdge(doc, sm.id, EDGE_KINDS.UMLTransition, fork.viewId, s1.viewId); doc = setTriggers(t.doc, t.modelId!, 'go');
    expect(validateModel(doc).some((i) => i.rule === 'fork-arity')).toBe(true);
  });
});

describe('.mdj round trip', () => {
  it('keeps every advanced element and property', () => {
    const start = classDiagram();
    let doc = start.doc; const d = start.d;
    const a = place(doc, d, 'UMLClass', 0, 200); doc = a.doc;
    const b = place(doc, d, 'UMLClass', 400, 200); doc = b.doc;
    doc = addTemplateParameter(doc, a.modelId!, 'T: Comparable').doc;
    doc = addConstraint(doc, a.modelId!, 'size >= 0').doc;
    doc = addTag(doc, a.modelId!).doc;
    doc = addAttribute(doc, a.modelId!, '-items: T[*] {ordered}').doc;
    doc = createEdge(doc, d, EDGE_KINDS.UMLAssociationClass, a.viewId, b.viewId).doc;
    const back = readMdj(writeMdj(doc)).doc;
    const types = (dd: Doc) => Object.values(dd.elements).filter((e) => !/View$/.test(e._type)).map((e) => e._type).sort();
    expect(types(back)).toEqual(types(doc));
    const cls = back.elements[a.modelId!];
    expect(templateSignature(back, cls)).toBe('T: Comparable');
    const items = (cls.attributes as string[]).map((id) => back.elements[id]).find((x) => x.name === 'items')!;
    expect(items.isOrdered).toBe(true);
    expect(buildScene(back, d).edges.some((e) => e.view._type === 'UMLAssociationClassLinkView')).toBe(true);
  });
});
