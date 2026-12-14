import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { refId, type Doc } from '../src/model/core';
import { EDGE_KINDS, NODE_KINDS } from '../src/model/kinds';
import { addAttribute, addDiagram, addOperation, createEdge, createNode, createProject } from '../src/model/project';
import { MdjFormatError, nest, prepareForExport, readMdj, writeMdj } from '../src/serialization/mdj';

/** Real StarUML files used for compatibility checks (not shipped; see README). */
const SAMPLES = process.env.GROUNDUML_MDJ_SAMPLES;

function sampleProject(): Doc {
  const { doc, diagramId } = createProject();
  let cur = doc;
  const a = createNode(cur, diagramId, NODE_KINDS.UMLClass, { x: 20, y: 20 }); cur = a.doc;
  const b = createNode(cur, diagramId, NODE_KINDS.UMLInterface, { x: 300, y: 20 }); cur = b.doc;
  const e = createNode(cur, diagramId, NODE_KINDS.UMLEnumeration, { x: 20, y: 200 }); cur = e.doc;
  cur = addAttribute(cur, a.modelId!, '- name: String').doc;
  cur = addOperation(cur, a.modelId!, '+ run(times: Integer): Boolean').doc;
  cur = createEdge(cur, diagramId, EDGE_KINDS.UMLInterfaceRealization, a.viewId, b.viewId).doc;
  cur = createEdge(cur, diagramId, EDGE_KINDS.UMLComposition, a.viewId, e.viewId).doc;
  cur = createNode(cur, diagramId, NODE_KINDS.UMLNote, { x: 400, y: 200 }).doc;
  const model = cur.elements[cur.rootId].ownedElements[0];
  const seq = addDiagram(cur, model, 'UMLSequenceDiagram'); cur = seq.doc;
  const l1 = createNode(cur, seq.id, NODE_KINDS.UMLLifeline, { x: 0, y: 0 }); cur = l1.doc;
  const l2 = createNode(cur, seq.id, NODE_KINDS.UMLLifeline, { x: 200, y: 0 }); cur = l2.doc;
  cur = createEdge(cur, seq.id, EDGE_KINDS.UMLMessage, l1.viewId, l2.viewId, { y: 100 }).doc;
  const stm = addDiagram(cur, model, 'UMLStatechartDiagram'); cur = stm.doc;
  const s0 = createNode(cur, stm.id, NODE_KINDS.UMLInitialState, { x: 0, y: 0 }); cur = s0.doc;
  const s1 = createNode(cur, stm.id, NODE_KINDS.UMLState, { x: 100, y: 0 }); cur = s1.doc;
  cur = createEdge(cur, stm.id, EDGE_KINDS.UMLTransition, s0.viewId, s1.viewId).doc;
  return cur;
}

/** Every object in a JSON tree, with its _parent check. */
function walk(node: unknown, visit: (o: Record<string, unknown>, parentId: string | null) => void, parentId: string | null = null) {
  if (Array.isArray(node)) { for (const n of node) walk(n, visit, parentId); return; }
  if (!node || typeof node !== 'object') return;
  const o = node as Record<string, unknown>;
  if (typeof o._type === 'string') visit(o, parentId);
  const id = typeof o._id === 'string' ? o._id : parentId;
  for (const [k, v] of Object.entries(o)) if (k !== '_parent') walk(v, visit, typeof o._type === 'string' ? id : parentId);
}

describe('MDJ serialization', () => {
  it('writes a nested StarUML tree with _parent references and resolvable $refs', () => {
    const doc = sampleProject();
    const json = JSON.parse(writeMdj(doc));
    expect(json._type).toBe('Project');
    expect(json._parent).toBeUndefined();
    const ids = new Set<string>();
    walk(json, (o) => ids.add(o._id as string));
    walk(json, (o, parentId) => {
      if (parentId) expect(o._parent, `${o._type}`).toEqual({ $ref: parentId });
      for (const [k, v] of Object.entries(o)) {
        const r = refId(v);
        if (r && k !== '_parent') expect(ids.has(r), `${o._type}.${k}`).toBe(true);
      }
    });
  });

  it('adds the sub-views StarUML expects to views created in GroundUML', () => {
    const prepared = prepareForExport(sampleProject());
    const views = Object.values(prepared.elements);
    const cls = views.find((v) => v._type === 'UMLClassView')!;
    for (const f of ['nameCompartment', 'attributeCompartment', 'operationCompartment', 'receptionCompartment', 'templateParameterCompartment']) {
      expect(prepared.elements[refId(cls[f])!], f).toBeDefined();
    }
    const attrComp = prepared.elements[refId(cls.attributeCompartment)!];
    expect(attrComp.subViews.map((id: string) => prepared.elements[id].text)).toEqual(['-name: String']);
    const enumView = views.find((v) => v._type === 'UMLEnumerationView')!;
    expect(prepared.elements[refId(enumView.enumerationLiteralCompartment)!]).toBeDefined();
    const assoc = views.find((v) => v._type === 'UMLAssociationView')!;
    expect(prepared.elements[refId(assoc.tailMultiplicityLabel)!]._type).toBe('EdgeLabelView');
    // Sequence messages connect the lifelines' line parts.
    const msg = views.find((v) => v._type === 'UMLSeqMessageView')!;
    expect(prepared.elements[refId(msg.head)!]._type).toBe('UMLLinePartView');
    expect(prepared.elements[refId(msg.tail)!]._type).toBe('UMLLinePartView');
  });

  it('round-trips its own files without losing elements or properties', () => {
    const doc = sampleProject();
    const text = writeMdj(doc);
    const back = readMdj(text);
    expect(back.warnings).toEqual([]);
    for (const [id, el] of Object.entries(doc.elements)) {
      const r = back.doc.elements[id];
      expect(r, el._type).toBeDefined();
      for (const [k, v] of Object.entries(el)) {
        if (k === 'head' || k === 'tail' || k === 'subViews') continue; // re-pointed to line parts / completed
        expect(r[k], `${el._type}.${k}`).toEqual(v);
      }
    }
    // Writing what was read gives the same text: the format is stable.
    expect(writeMdj(back.doc)).toBe(writeMdj(readMdj(writeMdj(back.doc)).doc));
  });

  it('keeps unknown properties and element types', () => {
    const text = JSON.stringify({
      _type: 'Project', _id: 'P', name: 'X', customFlag: { nested: [1, 2] },
      ownedElements: [{ _type: 'VendorThing', _id: 'V', _parent: { $ref: 'P' }, widgets: [{ _type: 'VendorWidget', _id: 'W', _parent: { $ref: 'V' }, size: 3 }] }],
    });
    const { doc } = readMdj(`\uFEFF${text}`);
    expect(doc.elements.W._parent).toBe('V');
    const out = JSON.parse(writeMdj(doc));
    expect(out.customFlag).toEqual({ nested: [1, 2] });
    expect(out.ownedElements[0].widgets[0]).toEqual({ _type: 'VendorWidget', _id: 'W', _parent: { $ref: 'V' }, size: 3 });
  });

  it('rejects files that are not models', () => {
    expect(() => readMdj('not json')).toThrow(MdjFormatError);
    expect(() => readMdj('[1,2]')).toThrow(/no top-level/);
  });

  describe.skipIf(!SAMPLES)('StarUML compatibility (GROUNDUML_MDJ_SAMPLES)', () => {
    const files = SAMPLES ? fs.readdirSync(SAMPLES).filter((f) => f.endsWith('.mdj')) : [];
    for (const f of files) {
      it(`round-trips ${f}`, () => {
        const original = JSON.parse(fs.readFileSync(path.join(SAMPLES!, f), 'utf8').replace(/^\uFEFF/, ''));
        const { doc } = readMdj(JSON.stringify(original));
        // Re-nesting without export preparation reproduces the original tree exactly.
        expect(nest(doc, doc.rootId)).toEqual(original);
        // A full save keeps every original element.
        const saved = JSON.parse(writeMdj(doc));
        const before = new Set<string>(), after = new Set<string>();
        walk(original, (o) => before.add(o._id as string));
        walk(saved, (o) => after.add(o._id as string));
        for (const id of before) expect(after.has(id), id).toBe(true);
      });
    }
  });
});
