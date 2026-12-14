// Robustness: large models stay fast, and damaged or hand-edited files never
// crash the reader, renderer, validator or writer.

import { describe, expect, it } from 'vitest';
import type { Doc } from '../src/model/core';
import { EDGE_KINDS, NODE_KINDS } from '../src/model/kinds';
import { addAttribute, addDiagram, addOperation, allDiagrams, createEdge, createNode, createProject } from '../src/model/project';
import { validateModel } from '../src/model/validation';
import { buildScene } from '../src/diagram/render';
import { MdjFormatError, prepareForExport, readMdj, writeMdj } from '../src/serialization/mdj';

function timed<T>(fn: () => T): [T, number] {
  const t = performance.now();
  const r = fn();
  return [r, performance.now() - t];
}

/** A class diagram with `n` classes (4 attributes, 2 operations each) chained by associations. */
function largeProject(n: number): Doc {
  const { doc, diagramId } = createProject('Large');
  let cur = doc;
  const views: string[] = [];
  for (let i = 0; i < n; i++) {
    const c = createNode(cur, diagramId, NODE_KINDS.UMLClass, { x: (i % 40) * 220, y: Math.floor(i / 40) * 200 });
    cur = c.doc;
    views.push(c.viewId);
    for (let a = 0; a < 4; a++) cur = addAttribute(cur, c.modelId!, `- field${a}: String`).doc;
    for (let o = 0; o < 2; o++) cur = addOperation(cur, c.modelId!, `+ op${o}(x: Integer): Boolean`).doc;
  }
  for (let i = 1; i < n; i++) cur = createEdge(cur, diagramId, EDGE_KINDS.UMLAssociation, views[i - 1], views[i]).doc;
  return cur;
}

/** Exercises everything that touches a loaded document. */
function useEverywhere(doc: Doc) {
  for (const d of allDiagrams(doc)) buildScene(doc, d._id);
  validateModel(doc);
  readMdj(writeMdj(prepareForExport(doc)));
}

describe('large models', () => {
  const N = 600;
  const doc = largeProject(N);

  it(`saves, opens, draws and validates ${N} classes with ${N - 1} associations quickly`, () => {
    const elements = Object.keys(doc.elements).length;
    expect(elements).toBeGreaterThan(N * 10);
    const [text, writeMs] = timed(() => writeMdj(prepareForExport(doc)));
    const [{ doc: loaded }, readMs] = timed(() => readMdj(text));
    const diagram = allDiagrams(loaded)[0]._id;
    const [scene, drawMs] = timed(() => buildScene(loaded, diagram));
    const [, validateMs] = timed(() => validateModel(loaded));
    expect(scene.nodes.length).toBe(N);
    expect(scene.edges.length).toBe(N - 1);
    // Generous limits so slow CI machines pass; typical numbers are far lower.
    expect(writeMs, 'save').toBeLessThan(5000);
    expect(readMs, 'open').toBeLessThan(5000);
    expect(drawMs, 'draw').toBeLessThan(5000);
    expect(validateMs, 'validate').toBeLessThan(5000);
  });
});

describe('damaged files', () => {
  /** A small valid project as plain JSON, to be damaged by each case. */
  function baseJson(): Record<string, unknown> {
    const { doc, diagramId } = createProject();
    let cur = doc;
    const a = createNode(cur, diagramId, NODE_KINDS.UMLClass, { x: 0, y: 0 }); cur = a.doc;
    const b = createNode(cur, diagramId, NODE_KINDS.UMLClass, { x: 300, y: 0 }); cur = b.doc;
    cur = addAttribute(cur, a.modelId!, '+ x: Integer').doc;
    cur = createEdge(cur, diagramId, EDGE_KINDS.UMLGeneralization, a.viewId, b.viewId).doc;
    const model = cur.elements[cur.rootId].ownedElements[0];
    const seq = addDiagram(cur, model, 'UMLSequenceDiagram'); cur = seq.doc;
    const l1 = createNode(cur, seq.id, NODE_KINDS.UMLLifeline, { x: 0, y: 0 }); cur = l1.doc;
    const l2 = createNode(cur, seq.id, NODE_KINDS.UMLLifeline, { x: 200, y: 0 }); cur = l2.doc;
    cur = createEdge(cur, seq.id, EDGE_KINDS.UMLMessage, l1.viewId, l2.viewId, { y: 100 }).doc;
    return JSON.parse(writeMdj(prepareForExport(cur)));
  }

  /** Every object with a _type in the tree. */
  function all(json: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
    if (Array.isArray(json)) json.forEach((x) => all(x, out));
    else if (json && typeof json === 'object') {
      const o = json as Record<string, unknown>;
      if (typeof o._type === 'string') out.push(o);
      Object.values(o).forEach((v) => all(v, out));
    }
    return out;
  }
  const each = (json: unknown, pred: (o: Record<string, unknown>) => boolean, fn: (o: Record<string, unknown>) => void) =>
    all(json).filter(pred).forEach(fn);
  const isView = (o: Record<string, unknown>) => String(o._type).endsWith('View');

  const cases: [string, (j: Record<string, unknown>) => void][] = [
    ['views whose model is missing', (j) => each(j, isView, (o) => { o.model = { $ref: 'missing' }; })],
    ['edges with missing ends', (j) => each(j, (o) => 'head' in o, (o) => { o.head = { $ref: 'gone' }; delete o.tail; })],
    ['non-numeric geometry', (j) => each(j, isView, (o) => { o.left = 'abc'; o.top = null; o.width = -50; o.height = NaN; })],
    ['garbage points', (j) => each(j, (o) => 'points' in o, (o) => { o.points = '1:2;x;;:5;NaN:NaN'; })],
    ['scalar where a list is expected', (j) => each(j, (o) => Array.isArray(o.ownedElements), (o) => { o.attributes = 'oops'; o.operations = 7; })],
    ['children lists holding junk', (j) => each(j, (o) => Array.isArray(o.ownedViews), (o) => { (o.ownedViews as unknown[]).push(null, 3, 'x', { noType: true }); })],
    ['references to the wrong kind of element', (j) => each(j, (o) => 'source' in o || 'type' in o, (o) => { o.source = { $ref: j._id as string }; o.type = { $ref: j._id as string }; })],
    ['names and text of the wrong type', (j) => each(j, () => true, (o) => { if ('name' in o) o.name = 42; if ('text' in o) o.text = { a: 1 }; })],
    ['unknown element types', (j) => each(j, isView, (o) => { o._type = 'VendorThingView'; })],
    ['duplicate ids', (j) => { const els = all(j); els[3]._id = els[2]._id; els[6]._id = els[5]._id; }],
    ['missing ids', (j) => each(j, (o) => o._type === 'UMLClass', (o) => { delete o._id; })],
    ['self-referencing generalization', (j) => each(j, (o) => o._type === 'UMLGeneralization', (o) => { o.target = o.source; })],
    ['enormous sizes and coordinates', (j) => each(j, isView, (o) => { o.left = 1e12; o.width = 1e15; })],
  ];

  for (const [name, damage] of cases) {
    it(`survives ${name}`, () => {
      const json = baseJson();
      damage(json);
      const { doc } = readMdj(JSON.stringify(json));
      expect(() => useEverywhere(doc)).not.toThrow();
    });
  }

  it('reports non-model files with a readable error', () => {
    for (const text of ['', '{', 'null', '42', '"text"', '{"name":"no type"}', '[]']) {
      expect(() => readMdj(text), JSON.stringify(text)).toThrow(MdjFormatError);
    }
  });

  it('opens a file whose root is a bare model element (fragment)', () => {
    const { doc } = readMdj(JSON.stringify({ _type: 'UMLClass', _id: 'C', name: 'Solo' }));
    expect(doc.elements[doc.rootId].name).toBe('Solo');
    expect(() => useEverywhere(doc)).not.toThrow();
  });

  it('keeps every element of a damaged file when saving it again', () => {
    const json = baseJson();
    each(json, isView, (o) => { o.model = { $ref: 'missing' }; });
    const { doc } = readMdj(JSON.stringify(json));
    const again = readMdj(writeMdj(doc)).doc;
    expect(Object.keys(again.elements).length).toBe(Object.keys(doc.elements).length);
  });
});

