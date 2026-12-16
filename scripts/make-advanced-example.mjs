// Builds site/examples/advanced.mdj, an example that uses GroundUML's advanced
// modelling: a generic class, an association class, constraints, tagged
// values, ball-and-socket interfaces, an orthogonal composite state with
// fork/join, signal and time-event actions with pins, and a sequence diagram
// with activation bars. Made with the editor's own model code.
//   node scripts/make-advanced-example.mjs
import { createServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const vite = await createServer({ root, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
try {
  const P = await vite.ssrLoadModule('/src/model/project.ts');
  const K = await vite.ssrLoadModule('/src/model/kinds.ts');
  const C = await vite.ssrLoadModule('/src/model/core.ts');
  const M = await vite.ssrLoadModule('/src/serialization/mdj.ts');
  const V = await vite.ssrLoadModule('/src/model/validation.ts');

  let { doc, diagramId: classDiagram } = P.createProject('Online Store');
  doc = C.updateElem(doc, classDiagram, { name: 'Catalog (class diagram)' });
  const modelId = doc.elements[classDiagram]._parent;
  const views = {}, models = {};

  const node = (diagram, key, tool, name, x, y, { size, attrs = [], ops = [], patch = {}, viewPatch = {} } = {}) => {
    const made = P.createNode(doc, diagram, K.NODE_KINDS[tool], { x, y }, size);
    doc = made.doc;
    if (made.modelId) {
      if (name !== null) doc = C.updateElem(doc, made.modelId, { name, ...patch });
      for (const a of attrs) doc = P.addAttribute(doc, made.modelId, a).doc;
      for (const o of ops) doc = P.addOperation(doc, made.modelId, o).doc;
    }
    if (Object.keys(viewPatch).length) doc = C.updateElem(doc, made.viewId, viewPatch);
    views[key] = made.viewId;
    models[key] = made.modelId;
    return made;
  };
  const edge = (diagram, tool, from, to, { patch = {}, y } = {}) => {
    const made = P.createEdge(doc, diagram, K.EDGE_KINDS[tool], views[from], views[to], { y });
    doc = made.doc;
    if (made.modelId && Object.keys(patch).length) doc = C.updateElem(doc, made.modelId, patch);
    return made;
  };
  const diagram = (type, name) => {
    const d = P.addDiagram(doc, modelId, type);
    doc = C.updateElem(d.doc, d.id, { name });
    return d.id;
  };

  // ---- Class diagram: generics, association class, constraints, tagged values
  node(classDiagram, 'entity', 'UMLInterface', 'Entity', 60, 40, { ops: ['+id(): String {query}'] });
  node(classDiagram, 'repo', 'UMLClass', 'Repository', 40, 220, {
    ops: ['+find(id: String): T', '+save(item: T): void', '+all(): T[*] {query}'],
    patch: { isAbstract: true },
  });
  doc = P.addTemplateParameter(doc, models.repo, 'T: Entity').doc;
  node(classDiagram, 'money', 'UMLPrimitiveType', 'Money', 330, 40);
  node(classDiagram, 'customer', 'UMLClass', 'Customer', 330, 160, { attrs: ['-email: String {id}', '-name: String'] });
  node(classDiagram, 'order', 'UMLClass', 'Order', 330, 380, { attrs: ['-number: String {readOnly, id}', '-placedOn: Date', '-/total: Money'] });
  doc = P.addConstraint(doc, models.order, 'total >= 0').doc;
  node(classDiagram, 'product', 'UMLClass', 'Product', 760, 380, { attrs: ['-sku: String {id}', '-price: Money', '-tags: String[*] {ordered, unique}'] });
  {
    const t = P.addTag(doc, models.product);
    doc = C.updateElem(t.doc, t.id, { name: 'table', value: 'products' });
  }
  doc = C.updateElem(doc, models.product, { stereotype: 'entity' });
  node(classDiagram, 'placed', 'UMLSignal', 'OrderPlaced', 760, 160, { attrs: ['+orderNumber: String'] });
  edge(classDiagram, 'UMLInterfaceRealization', 'customer', 'entity');
  edge(classDiagram, 'UMLAssociation', 'customer', 'order', { patch: { name: 'places' } });
  const line = edge(classDiagram, 'UMLAssociationClass', 'order', 'product');
  {
    const assoc = doc.elements[line.modelId];
    doc = C.updateElem(doc, assoc.end1, { multiplicity: '*' });
    doc = C.updateElem(doc, assoc.end2, { multiplicity: '1..*' });
    const clsId = C.refId(doc.elements[line.classViewId].model);
    doc = C.updateElem(doc, clsId, { name: 'OrderLine' });
    doc = P.addAttribute(doc, clsId, '-quantity: Integer').doc;
    doc = P.addAttribute(doc, clsId, '-unitPrice: Money').doc;
    doc = C.updateElem(doc, line.classViewId, { left: 545, top: 230 });
  }

  // ---- Component diagram: ball and socket
  const comp = diagram('UMLComponentDiagram', 'Services (ball and socket)');
  node(comp, 'orderSvc', 'UMLComponent', 'OrderService', 40, 80, { size: { width: 190, height: 90 } });
  node(comp, 'paySvc', 'UMLComponent', 'PaymentService', 480, 80, { size: { width: 190, height: 90 } });
  node(comp, 'gateway', 'UMLInterface', 'PaymentGateway', 330, 113, { viewPatch: { stereotypeDisplay: 'icon' } });
  edge(comp, 'UMLInterfaceRealization', 'paySvc', 'gateway');
  edge(comp, 'UMLDependency', 'orderSvc', 'gateway');

  // ---- State machine: composite, orthogonal regions, fork/join, history, terminate
  const sm = diagram('UMLStatechartDiagram', 'Order lifecycle (state machine)');
  node(sm, 'init', 'UMLInitialState', null, 40, 150);
  node(sm, 'pending', 'UMLState', 'Pending', 100, 130, { size: { width: 120, height: 60 } });
  doc = P.setStateActivities(doc, models.pending, 'entryActivities', 'reserveStock');
  node(sm, 'fork', 'UMLForkState', null, 262, 100, { size: { width: 8, height: 120 } });
  node(sm, 'processing', 'UMLState', 'Processing', 300, 40, { size: { width: 440, height: 260 } });
  doc = P.addRegion(doc, models.processing).doc;
  doc = P.addRegion(doc, models.processing).doc;
  node(sm, 'authorizing', 'UMLState', 'Authorizing', 330, 90, { size: { width: 130, height: 50 } });
  node(sm, 'paid', 'UMLState', 'Paid', 560, 90, { size: { width: 120, height: 50 } });
  node(sm, 'packing', 'UMLState', 'Packing', 330, 220, { size: { width: 130, height: 50 } });
  doc = P.setStateActivities(doc, models.packing, 'doActivities', 'pickItems');
  node(sm, 'shipped', 'UMLState', 'Shipped', 560, 220, { size: { width: 120, height: 50 } });
  node(sm, 'join', 'UMLJoinState', null, 780, 100, { size: { width: 8, height: 120 } });
  node(sm, 'delivered', 'UMLState', 'Delivered', 830, 130, { size: { width: 120, height: 60 } });
  node(sm, 'final', 'UMLFinalState', null, 1000, 147);
  node(sm, 'cancelled', 'UMLState', 'Cancelled', 100, 330, { size: { width: 120, height: 50 } });
  node(sm, 'end', 'UMLTerminate', null, 150, 430);
  const tr = (from, to, triggers = '', guard = '') => {
    const t = edge(sm, 'UMLTransition', from, to);
    if (triggers) doc = P.setTriggers(doc, t.modelId, triggers);
    if (guard) doc = C.updateElem(doc, t.modelId, { guard });
  };
  tr('init', 'pending');
  tr('pending', 'fork', 'confirm');
  tr('fork', 'authorizing');
  tr('fork', 'packing');
  tr('authorizing', 'paid', 'approved');
  tr('packing', 'shipped', 'dispatched');
  tr('paid', 'join');
  tr('shipped', 'join');
  tr('join', 'delivered');
  tr('delivered', 'final');
  tr('pending', 'cancelled', 'cancel', 'not paid');
  tr('cancelled', 'end');

  // ---- Activity: signals, time event, pins, data store, guarded decision
  const act = diagram('UMLActivityDiagram', 'Checkout (activity)');
  node(act, 'start', 'UMLInitialNode', null, 40, 64);
  node(act, 'validate', 'UMLAction', 'Validate cart', 100, 50, { size: { width: 140, height: 46 } });
  node(act, 'request', 'UMLSendSignalAction', 'Request payment', 290, 50, { size: { width: 160, height: 46 } });
  node(act, 'confirmed', 'UMLAcceptEventAction', 'Payment result', 500, 50, { size: { width: 160, height: 46 } });
  node(act, 'decision', 'UMLDecisionNode', null, 712, 55);
  node(act, 'ship', 'UMLAction', 'Ship order', 820, 50, { size: { width: 140, height: 46 } });
  node(act, 'orderOut', 'UMLOutputPin', 'order', 952, 65);
  node(act, 'store', 'UMLDataStoreNode', 'Orders', 1010, 150, { size: { width: 130, height: 50 } });
  node(act, 'timeout', 'UMLAcceptTimeEventAction', 'after 24 h', 560, 170);
  node(act, 'cancel', 'UMLAction', 'Cancel order', 700, 175, { size: { width: 140, height: 46 } });
  node(act, 'done', 'UMLActivityFinalNode', null, 1060, 60);
  node(act, 'flowEnd', 'UMLFlowFinalNode', null, 900, 186);
  const flow = (from, to, guard = '', tool = 'UMLControlFlow') => edge(act, tool, from, to, { patch: guard ? { guard } : {} });
  flow('start', 'validate');
  flow('validate', 'request');
  flow('request', 'confirmed');
  flow('confirmed', 'decision');
  flow('decision', 'ship', 'approved');
  flow('decision', 'cancel', 'else');
  flow('orderOut', 'store', '', 'UMLObjectFlow');
  flow('ship', 'done');
  flow('timeout', 'cancel');
  flow('cancel', 'flowEnd');

  // ---- Sequence: synchronous calls and replies give activation bars
  const seq = diagram('UMLSequenceDiagram', 'Place order (sequence)');
  node(seq, 'buyer', 'UMLActorLifeline', 'buyer', 40, 40, { size: { width: 110, height: 360 } });
  node(seq, 'svc', 'UMLLifeline', 'orders', 240, 40, { size: { width: 130, height: 360 } });
  node(seq, 'gw', 'UMLLifeline', 'gateway', 460, 40, { size: { width: 130, height: 360 } });
  const msg = (tool, from, to, name, y, args = '') => edge(seq, tool, from, to, { y, patch: { name, ...(args ? { arguments: args } : {}) } });
  msg('UMLMessage', 'buyer', 'svc', 'placeOrder', 130, 'cart');
  msg('UMLMessage', 'svc', 'gw', 'authorize', 170, 'amount');
  msg('UMLReplyMessage', 'gw', 'svc', 'approved', 220);
  msg('UMLAsyncMessage', 'svc', 'svc', 'publish', 250, 'OrderPlaced');
  msg('UMLReplyMessage', 'svc', 'buyer', 'order', 320);

  const issues = V.validateModel(doc).filter((i) => i.severity !== 'info');
  if (issues.length) console.warn('Validation:', issues.map((i) => `${i.severity}: ${i.message}`).join('\n  '));
  const text = M.writeMdj(doc);
  M.readMdj(text); // must read back
  const out = path.join(root, 'site', 'examples', 'advanced.mdj');
  fs.writeFileSync(out, text);
  console.log(`${path.relative(root, out)} written (${M.describeDoc(doc)})`);
} finally {
  await vite.close();
}
