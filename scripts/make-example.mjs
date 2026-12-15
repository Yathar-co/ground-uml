// Builds site/examples/library.mdj, the example project offered on the
// website ("Try the example"), using the editor's own model code so the file
// is exactly what GroundUML itself would save.
//   node scripts/make-example.mjs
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

  let { doc, diagramId } = P.createProject('Library System');
  doc = C.updateElem(doc, diagramId, { name: 'Domain Model' });
  const views = {};
  const node = (key, tool, name, x, y, members = {}, patch = {}) => {
    const made = P.createNode(doc, diagramId, K.NODE_KINDS[tool], { x, y });
    doc = made.doc;
    doc = C.updateElem(doc, made.modelId, { name, ...patch });
    for (const a of members.attrs ?? []) doc = P.addAttribute(doc, made.modelId, a).doc;
    for (const o of members.ops ?? []) doc = P.addOperation(doc, made.modelId, o).doc;
    for (const l of members.literals ?? []) doc = P.addLiteral(doc, made.modelId, l).doc;
    views[key] = made.viewId;
  };
  const edge = (tool, from, to, patch = {}) => {
    const made = P.createEdge(doc, diagramId, K.EDGE_KINDS[tool], views[from], views[to]);
    doc = made.doc;
    if (Object.keys(patch).length && made.modelId) doc = C.updateElem(doc, made.modelId, patch);
  };

  node('borrowable', 'UMLInterface', 'Borrowable', 420, 40, { ops: ['+checkOut(member: Member): Loan', '+checkIn(): void'] });
  node('item', 'UMLClass', 'LibraryItem', 380, 220, { attrs: ['#id: String', '#title: String', '#year: Integer'], ops: ['+isAvailable(): Boolean'] }, { isAbstract: true });
  node('book', 'UMLClass', 'Book', 220, 470, { attrs: ['-isbn: String', '-author: String', '-pages: Integer'] });
  node('dvd', 'UMLClass', 'DVD', 560, 470, { attrs: ['-director: String', '-minutes: Integer'] });
  node('library', 'UMLClass', 'Library', 40, 220, { attrs: ['-name: String', '-address: String'], ops: ['+search(query: String): LibraryItem[*]', '+register(m: Member): void'] });
  node('member', 'UMLClass', 'Member', 820, 40, { attrs: ['-memberId: String', '-name: String', '-email: String'], ops: ['+activeLoans(): Loan[*]'] });
  node('loan', 'UMLClass', 'Loan', 820, 260, { attrs: ['-borrowedOn: Date', '-dueOn: Date', '-status: LoanStatus'], ops: ['+isOverdue(): Boolean', '+renew(days: Integer): void'] });
  node('status', 'UMLEnumeration', 'LoanStatus', 860, 500, { literals: ['ACTIVE', 'RETURNED', 'OVERDUE'] });

  edge('UMLInterfaceRealization', 'item', 'borrowable');
  edge('UMLGeneralization', 'book', 'item');
  edge('UMLGeneralization', 'dvd', 'item');
  edge('UMLComposition', 'library', 'item', { name: 'holds' });
  edge('UMLAssociation', 'member', 'loan', { name: 'borrows' });
  edge('UMLDirectedAssociation', 'loan', 'item');
  edge('UMLDependency', 'loan', 'status');

  const text = M.writeMdj(doc);
  M.readMdj(text); // must read back
  const out = path.join(root, 'site', 'examples', 'library.mdj');
  fs.writeFileSync(out, text);
  console.log(`${path.relative(root, out)} written (${M.describeDoc(doc)})`);
} finally {
  await vite.close();
}
