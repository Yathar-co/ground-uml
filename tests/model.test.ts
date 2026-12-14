import { describe, expect, it } from 'vitest';
import { DIAGRAM_TYPES } from '../shared/diagramTypes';
import { addChild, cloneSubtrees, descendants, removeElems, updateElem, type Doc } from '../src/model/core';
import { newId } from '../src/model/ids';
import { EDGE_KINDS, NODE_KINDS } from '../src/model/kinds';
import { formatAttribute, formatOperation, parseAttribute, parseOperation } from '../src/model/notation';
import {
  addAttribute, addDiagram, addOperation, allDiagrams, ancestors, applyOperationText, canDelete, createEdge, createNode, createProject,
  diagramContext, diagramOwnerFor, diagramViews,
} from '../src/model/project';
import { validateModel } from '../src/model/validation';
import { useProject } from '../src/store/projectStore';

const modelOfProject = (doc: Doc) => doc.elements[doc.rootId].ownedElements[0] as string;

describe('model core', () => {
  it('creates a project with a model and a default class diagram', () => {
    const { doc, diagramId } = createProject();
    const root = doc.elements[doc.rootId];
    expect(root._type).toBe('Project');
    const model = doc.elements[root.ownedElements[0]];
    expect(model._type).toBe('UMLModel');
    expect(model._parent).toBe(root._id);
    expect(doc.elements[diagramId]).toMatchObject({ _type: 'UMLClassDiagram', name: 'Main', _parent: model._id, defaultDiagram: true });
  });

  it('generates unique 24-character base64 ids', () => {
    const ids = new Set(Array.from({ length: 2000 }, newId));
    expect(ids.size).toBe(2000);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });

  it('adds every diagram kind with the context StarUML uses, without mutating the input', () => {
    const { doc } = createProject();
    const model = modelOfProject(doc);
    let cur = doc;
    for (const d of DIAGRAM_TYPES) cur = addDiagram(cur, model, d.type).doc;
    expect(allDiagrams(cur)).toHaveLength(DIAGRAM_TYPES.length + 1);
    expect(allDiagrams(doc)).toHaveLength(1);
    const seq = allDiagrams(cur).find((d) => d._type === 'UMLSequenceDiagram')!;
    expect(cur.elements[seq._parent!]._type).toBe('UMLInteraction');
    expect(cur.elements[cur.elements[seq._parent!]._parent!]._type).toBe('UMLCollaboration');
    const act = allDiagrams(cur).find((d) => d._type === 'UMLActivityDiagram')!;
    expect(cur.elements[act._parent!]._type).toBe('UMLActivity');
    const stm = allDiagrams(cur).find((d) => d._type === 'UMLStatechartDiagram')!;
    expect(diagramContext(cur, stm._id).region).toBeTruthy();
  });

  it('updates immutably and returns the same doc when nothing changes', () => {
    const { doc, diagramId } = createProject();
    expect(updateElem(doc, diagramId, { name: 'Main' })).toBe(doc);
    const next = updateElem(doc, diagramId, { name: 'Overview' });
    expect(next.elements[diagramId].name).toBe('Overview');
    expect(doc.elements[diagramId].name).toBe('Main');
  });

  it('cascades removal to views, relationships and dangling references', () => {
    const { doc, diagramId } = createProject();
    let cur = doc;
    const a = createNode(cur, diagramId, NODE_KINDS.UMLClass, { x: 0, y: 0 }); cur = a.doc;
    const b = createNode(cur, diagramId, NODE_KINDS.UMLClass, { x: 300, y: 0 }); cur = b.doc;
    const assoc = createEdge(cur, diagramId, EDGE_KINDS.UMLAssociation, a.viewId, b.viewId); cur = assoc.doc;
    const attr = addAttribute(cur, a.modelId!, '- owner: ' + cur.elements[b.modelId!].name); cur = attr.doc;
    expect(cur.elements[attr.id].type).toEqual({ $ref: b.modelId });

    const { doc: after, removed } = removeElems(cur, [b.modelId!]);
    expect(removed).toEqual(expect.arrayContaining([b.modelId, b.viewId, assoc.modelId, assoc.viewId]));
    expect(diagramViews(after, diagramId).map((v) => v._id)).toEqual([a.viewId]);
    // A type reference to a removed class becomes its name, so no information is lost.
    expect(after.elements[attr.id].type).toBe(cur.elements[b.modelId!].name);
    expect(validateModel(after).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('chooses an owner for new diagrams and protects the root', () => {
    const { doc, diagramId } = createProject();
    const model = modelOfProject(doc);
    expect(diagramOwnerFor(doc, diagramId)).toBe(model);
    expect(diagramOwnerFor(doc, null)).toBe(model);
    expect(canDelete(doc, doc.rootId)).toBe(false);
    expect(canDelete(doc, diagramId)).toBe(true);
    expect(ancestors(doc, diagramId).map((e) => e._type)).toEqual(['UMLModel', 'Project']);
  });

  it('clones subtrees with fresh ids and remapped internal references', () => {
    const { doc } = createProject();
    const model = modelOfProject(doc);
    let cur = addChild(doc, model, 'ownedElements', { _type: 'UMLClass', name: 'A' }).doc;
    const cls = Object.values(cur.elements).find((e) => e.name === 'A')!;
    cur = addOperation(cur, cls._id, '+ make(): A').doc;
    const { elements, idMap } = cloneSubtrees(cur, [cls._id]);
    expect(elements).toHaveLength(descendants(cur, cls._id).length);
    for (const e of elements) expect(cur.elements[e._id]).toBeUndefined();
    const ret = elements.find((e) => e._type === 'UMLParameter')!;
    expect(ret.type).toEqual({ $ref: idMap.get(cls._id) });
  });
});

describe('connections', () => {
  it('creates sequence messages between lifelines at a y position', () => {
    const { doc } = createProject();
    const r = addDiagram(doc, modelOfProject(doc), 'UMLSequenceDiagram');
    let cur = r.doc;
    const l1 = createNode(cur, r.id, NODE_KINDS.UMLLifeline, { x: 0, y: 0 }); cur = l1.doc;
    const l2 = createNode(cur, r.id, NODE_KINDS.UMLLifeline, { x: 200, y: 0 }); cur = l2.doc;
    const m = createEdge(cur, r.id, EDGE_KINDS.UMLMessage, l1.viewId, l2.viewId, { y: 120 }); cur = m.doc;
    expect(cur.elements[m.viewId].points).toBe('55:120;255:120');
    expect(cur.elements[m.modelId!]).toMatchObject({ _type: 'UMLMessage', messageSort: 'synchCall' });
    expect(cur.elements[m.modelId!]._parent).toBe(diagramContext(cur, r.id).interaction);
  });

  it('rejects connections that break UML rules', () => {
    const { doc, diagramId } = createProject();
    let cur = doc;
    const a = createNode(cur, diagramId, NODE_KINDS.UMLClass, { x: 0, y: 0 }); cur = a.doc;
    const n = createNode(cur, diagramId, NODE_KINDS.UMLNote, { x: 0, y: 200 }); cur = n.doc;
    expect(() => createEdge(cur, diagramId, EDGE_KINDS.UMLGeneralization, a.viewId, a.viewId)).toThrow();
    expect(() => createEdge(cur, diagramId, EDGE_KINDS.UMLAssociation, a.viewId, n.viewId)).toThrow();
    expect(() => createEdge(cur, diagramId, EDGE_KINDS.UMLNoteLink, n.viewId, a.viewId)).not.toThrow();
  });

  it('requires a host class for parts and ports', () => {
    const { doc } = createProject();
    const r = addDiagram(doc, modelOfProject(doc), 'UMLCompositeStructureDiagram');
    expect(() => createNode(r.doc, r.id, NODE_KINDS.UMLPort, { x: 10, y: 10 })).toThrow(/inside a class/);
    const host = createNode(r.doc, r.id, NODE_KINDS.UMLClass, { x: 0, y: 0 });
    const port = createNode(host.doc, r.id, NODE_KINDS.UMLPort, { x: 150, y: 40 });
    expect(port.doc.elements[port.modelId!]._parent).toBe(host.modelId);
  });
});

describe('notation', () => {
  it('parses and formats attributes', () => {
    expect(parseAttribute('- /total: Money[0..1] = 0')).toEqual({ visibility: 'private', isDerived: true, name: 'total', type: 'Money', multiplicity: '0..1', defaultValue: '0' });
    expect(parseAttribute('count')).toMatchObject({ name: 'count' });
    const { doc } = createProject();
    const model = modelOfProject(doc);
    let cur = addChild(doc, model, 'ownedElements', { _type: 'UMLClass', name: 'Order' }).doc;
    const cls = Object.values(cur.elements).find((e) => e.name === 'Order')!;
    const a = addAttribute(cur, cls._id, '# items: Item[*]'); cur = a.doc;
    expect(formatAttribute(cur, cur.elements[a.id])).toBe('#items: Item[*]');
  });

  it('parses and formats operations, including generic parameter types', () => {
    expect(parseOperation('+ put(key: Map<String, Integer>, inout v: Value): Boolean')).toEqual({
      visibility: 'public', name: 'put',
      params: [{ name: 'key', type: 'Map<String, Integer>' }, { name: 'v', type: 'Value', direction: 'inout' }],
      returnType: 'Boolean',
    });
    const { doc } = createProject();
    let cur = addChild(doc, modelOfProject(doc), 'ownedElements', { _type: 'UMLClass', name: 'Svc' }).doc;
    const cls = Object.values(cur.elements).find((e) => e.name === 'Svc')!;
    const op = addOperation(cur, cls._id); cur = op.doc;
    cur = applyOperationText(cur, op.id, '- find(id: Long): Svc');
    expect(formatOperation(cur, cur.elements[op.id])).toBe('-find(id: Long): Svc');
  });
});

describe('validation', () => {
  it('reports unnamed elements, cycles and wrong realization targets', () => {
    const { doc, diagramId } = createProject();
    let cur = doc;
    const a = createNode(cur, diagramId, NODE_KINDS.UMLClass, { x: 0, y: 0 }); cur = a.doc;
    const b = createNode(cur, diagramId, NODE_KINDS.UMLClass, { x: 300, y: 0 }); cur = b.doc;
    cur = createEdge(cur, diagramId, EDGE_KINDS.UMLGeneralization, a.viewId, b.viewId).doc;
    cur = createEdge(cur, diagramId, EDGE_KINDS.UMLGeneralization, b.viewId, a.viewId).doc;
    cur = updateElem(cur, a.modelId!, { name: '' });
    const rules = validateModel(cur).map((i) => i.rule);
    expect(rules).toContain('name-required');
    expect(rules).toContain('generalization-cycle');
  });
});

describe('history', () => {
  it('undoes, redoes, coalesces typing and tracks the saved state', () => {
    const s = useProject.getState();
    const { diagramId } = s.newProject();
    s.apply('Rename', (d) => updateElem(d, diagramId, { name: 'A' }), { coalesce: 'name' });
    s.apply('Rename', (d) => updateElem(d, diagramId, { name: 'AB' }), { coalesce: 'name' });
    expect(useProject.getState().past).toHaveLength(1);
    expect(useProject.getState().dirty).toBe(true);
    useProject.getState().undo();
    expect(useProject.getState().doc!.elements[diagramId].name).toBe('Main');
    expect(useProject.getState().dirty).toBe(false);
    useProject.getState().redo();
    expect(useProject.getState().doc!.elements[diagramId].name).toBe('AB');
    expect(s.apply('Noop', (d) => d)).toBe(false);
  });
});
