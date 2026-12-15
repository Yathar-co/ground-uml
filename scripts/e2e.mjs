// End-to-end test: runs the built editor (dist/) in the engine of each
// desktop web view (WebKit: macOS and Linux; Chromium: Windows' WebView2),
// connected to a stand-in for the Rust shell (see
// e2e-shell.mjs), and drives it like a user: native menus, toolbox, canvas
// editing, inspector, undo, clipboard, save/open (.mdj), export, recovery
// after a crash, and the close prompt. Run `vite build` first.
//
//   node scripts/e2e.mjs [screenshot-dir]
//   GROUNDUML_E2E_BROWSER=chromium node scripts/e2e.mjs   (default: webkit)
//
// Set GROUNDUML_MDJ_SAMPLES to a folder of StarUML .mdj files to also open
// one of them and check that it renders.

import { chromium, webkit } from 'playwright-core';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { FakeShell } from './e2e-shell.mjs';

const root = path.resolve(import.meta.dirname, '..', 'dist');
const shotDir = process.argv[2] ?? fs.mkdtempSync(path.join(os.tmpdir(), 'grounduml-e2e-'));
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'grounduml-profile-'));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'grounduml-files-'));
fs.mkdirSync(shotDir, { recursive: true });
if (!fs.existsSync(path.join(root, 'index.html'))) {
  console.error('dist/ is missing: run `vite build` first.');
  process.exit(1);
}

let failures = 0;
const check = (cond, msg) => {
  console.log(`${cond ? '  ✓' : '  ✗'} ${msg}`);
  if (!cond) failures++;
};

// Serves dist/ the way the app's custom protocol does.
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.join(root, rel);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const engine = process.env.GROUNDUML_E2E_BROWSER === 'chromium' ? chromium : webkit;
console.log(`Engine: ${engine.name()}`);
const browser = await engine.launch();
const errors = [];
/** Starts the app: a new window and a fresh shell process over the same profile. */
async function launch() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const shell = new FakeShell(userData);
  await shell.attach(page);
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector('.app', { timeout: 15000 });
  return { page, shell };
}

let { page, shell } = await launch();
try {
  await page.waitForSelector('.app .canvas', { timeout: 15000 });
  const clickMenu = (id) => shell.clickMenu(id);
  const menuItem = async (id) => shell.menuItem(id);
  const answerSave = async (file) => shell.answerSave(file);
  const answerOpen = async (file) => shell.answerOpen(file);
  const settle = (ms = 150) => page.waitForTimeout(ms);
  const nodes = () => page.locator('.diagram-content > g.node[data-view-id]');
  const edges = () => page.locator('.edge-hits path');
  const lastLog = async () => (await page.locator('.log-row .log-text').last().textContent())?.trim() ?? '';
  const canvasBox = async () => page.locator('svg.canvas').boundingBox();
  const tool = (label) => page.click(`.tool[aria-label="${label}"]`);
  const typeInline = async (text) => {
    await page.waitForSelector('.inline-editor');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
    await settle();
  };
  const viewBox = async (text) => page.locator('.diagram-content > g.node[data-view-id]', { hasText: text }).first().boundingBox();

  console.log('Shell');
  check((await page.title()) === 'Untitled — GroundUML', `window title is "${await page.title()}"`);
  await page.waitForFunction(() => true).then(() => settle(300));
  check(shell.ready, 'the window tells the shell it is ready to be shown');
  const topMenus = shell.topMenus();
  const expected = ['File', 'Edit', 'Format', 'Model', 'Diagram', 'Tools', 'Window', 'Help'];
  check(expected.every((m) => topMenus.includes(m)), `native menus: ${topMenus.join(', ')}`);
  for (const sel of ['.toolbar', 'aside[aria-label="Model Explorer"]', 'aside[aria-label="Toolbox"]', 'aside[aria-label="Properties"]', '.bottom-panel', '.statusbar']) {
    check(await page.isVisible(sel), `${sel} visible`);
  }
  check((await page.locator('.tree-row').count()) === 3, 'explorer shows Project ▸ Model ▸ Main');
  check((await menuItem('file.save'))?.enabled === true, 'File ▸ Save is enabled');
  check((await menuItem('edit.undo'))?.enabled === false, 'Edit ▸ Undo is disabled with no history');

  console.log('Creating elements');
  let box = await canvasBox();
  await tool('Class');
  await page.mouse.click(box.x + 120, box.y + 100);
  await typeInline('Customer');
  check((await nodes().count()) === 1, 'clicking the canvas with the Class tool creates a class');
  check(await page.isVisible('.tree-label:text-is("Customer")'), 'the class appears in the explorer with its typed name');
  check(await page.isVisible('.tool.active[aria-label="Select"]'), 'the tool returns to Select after one use');

  await page.dragAndDrop('.tool[aria-label="Class"]', 'svg.canvas', { targetPosition: { x: 460, y: 110 } });
  await typeInline('Order');
  check((await nodes().count()) === 2, 'dragging the Class tool onto the canvas creates a class');

  await tool('Interface');
  await page.mouse.click(box.x + 460, box.y + 340);
  await typeInline('Billable');

  console.log('Features and in-place editing');
  await page.locator('.diagram-content > g.node[data-view-id]', { hasText: 'Order' }).click();
  await clickMenu('model.addAttribute');
  await typeInline('- id: Long');
  check((await page.textContent('.diagram-content')).includes('-id: Long'), 'Model ▸ Add Attribute + inline text "- id: Long"');
  await clickMenu('model.addOperation');
  await typeInline('+ total(tax: Real): Money');
  check((await page.textContent('.diagram-content')).includes('+total(tax: Real): Money'), 'operation with parameters and return type');
  await page.click('aside[aria-label="Properties"] [aria-label="Add attribute"]');
  await settle();
  await page.keyboard.press('Escape');
  const attrNames = page.locator('aside[aria-label="Properties"] input[aria-label="Attribute name"]');
  check((await attrNames.count()) === 2, 'inspector lists the class attributes');
  await attrNames.nth(1).fill('placedAt');
  await settle();
  check((await page.textContent('.diagram-content')).includes('placedAt'), 'renaming an attribute in the inspector updates the canvas');
  const orderBox = await viewBox('Order');
  await page.mouse.dblclick(orderBox.x + orderBox.width / 2, orderBox.y + 14);
  await typeInline('PurchaseOrder');
  check(await page.isVisible('.tree-label:text-is("PurchaseOrder")'), 'double-click the class name to rename it in place');

  console.log('Text fields and the Edit menu');
  const nameField = page.locator('aside[aria-label="Properties"] input').first();
  await nameField.click();
  await page.keyboard.press('ControlOrMeta+a');
  await clickMenu('edit.copy');
  await settle();
  check(shell.clipboard === 'PurchaseOrder', `Edit ▸ Copy in a text field copies its text ("${shell.clipboard}")`);
  shell.clipboard = 'Draft';
  await nameField.evaluate((el) => el.setSelectionRange(el.value.length, el.value.length));
  await clickMenu('edit.paste');
  await settle();
  check((await nameField.inputValue()) === 'PurchaseOrderDraft', `Edit ▸ Paste inserts at the caret ("${await nameField.inputValue()}")`);
  await nameField.fill('PurchaseOrder');
  await nameField.press('Enter');
  await page.keyboard.press('Escape');
  await settle();
  check((await nodes().count()) === 3, 'copying text does not touch the diagram');

  console.log('Connecting');
  const c = await viewBox('Customer');
  const o = await viewBox('PurchaseOrder');
  const b = await viewBox('Billable');
  const drag = async (from, to) => {
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
    await settle();
  };
  await tool('Association');
  await drag(c, o);
  check((await edges().count()) === 1, 'Association tool connects Customer → PurchaseOrder');
  await tool('Realization');
  await drag(o, b);
  check((await edges().count()) === 2, 'PurchaseOrder realizes Billable');
  await tool('Realization');
  await drag(c, o);
  check((await edges().count()) === 2 && /interface/i.test(await lastLog()), `invalid realization rejected: "${await lastLog()}"`);
  await page.keyboard.press('Escape');

  console.log('Moving, resizing, undo and redo');
  const before = await viewBox('Customer');
  await page.mouse.move(before.x + before.width / 2, before.y + before.height - 8);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 40, before.y + before.height - 8 + 160, { steps: 6 });
  await page.mouse.up();
  await settle();
  const moved = await viewBox('Customer');
  check(Math.abs(moved.y - before.y - 160) < 12, `dragging moves the class (Δy ${Math.round(moved.y - before.y)})`);
  check((await menuItem('edit.undo'))?.label === 'Undo Move', `Edit menu shows "${(await menuItem('edit.undo'))?.label}"`);
  await clickMenu('edit.undo');
  await settle();
  check(Math.abs((await viewBox('Customer')).y - before.y) < 2, 'Undo puts it back');
  await clickMenu('edit.redo');
  await settle();
  check(Math.abs((await viewBox('Customer')).y - moved.y) < 2, 'Redo moves it again');

  await page.locator('.diagram-content > g.node[data-view-id]', { hasText: 'Customer' }).click();
  const se = page.locator('.sel-handle[data-handle="se"]');
  const hb = await se.boundingBox();
  const w0 = (await viewBox('Customer')).width;
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.mouse.move(hb.x + 80, hb.y + 40, { steps: 5 });
  await page.mouse.up();
  await settle();
  check((await viewBox('Customer')).width > w0 + 50, 'dragging a handle resizes');

  console.log('Clipboard, selection and arrange');
  await clickMenu('edit.copy');
  await clickMenu('edit.paste');
  await settle();
  const pastedNodes = await nodes().count(), pastedTree = await page.locator('.tree-label:text-is("Customer")').count();
  check(pastedNodes === 4 && pastedTree === 2, `Copy + Paste duplicates the class in the model (${pastedNodes} shapes, ${pastedTree} in explorer)`);
  await page.keyboard.press('Backspace');
  await settle();
  check((await nodes().count()) === 3, `Delete removes the pasted view from the diagram (${await nodes().count()})`);
  await clickMenu('edit.selectAll');
  await settle();
  check((await page.locator('.sel-outline').count()) === 3, 'Select All selects every shape');
  await clickMenu('format.align:top');
  await settle();
  const tops = await Promise.all(['Customer', 'PurchaseOrder', 'Billable'].map(async (n) => Math.round((await viewBox(n)).y)));
  check(new Set(tops).size === 1, `Format ▸ Align ▸ Top (${tops.join(', ')})`);
  await clickMenu('format.fill:#d6e6ff');
  await settle();
  check((await page.locator('.diagram-content rect[fill="#d6e6ff"]').count()) >= 3, 'Format ▸ Fill Color applies to the selection');
  await clickMenu('edit.undo');
  await clickMenu('edit.undo');
  await settle();
  await page.mouse.click(box.x + 20, box.y + box.height - 20);
  await page.screenshot({ path: path.join(shotDir, 'class-diagram.png') });

  console.log('Other diagram kinds');
  await clickMenu('model.addDiagram:UMLSequenceDiagram');
  await settle();
  box = await canvasBox();
  await tool('Lifeline');
  await page.mouse.click(box.x + 80, box.y + 40);
  await typeInline('client: Customer');
  await tool('Lifeline');
  await page.mouse.click(box.x + 320, box.y + 40);
  await typeInline('server');
  await tool('Message');
  await page.mouse.move(box.x + 135, box.y + 140);
  await page.mouse.down();
  await page.mouse.move(box.x + 375, box.y + 142, { steps: 6 });
  await page.mouse.up();
  await typeInline('placeOrder');
  check((await page.textContent('.diagram-content')).includes('1: placeOrder'), 'sequence message between lifelines, numbered');
  await page.screenshot({ path: path.join(shotDir, 'sequence-diagram.png') });

  await clickMenu('model.addDiagram:UMLStatechartDiagram');
  await settle();
  box = await canvasBox();
  await tool('Initial State');
  await page.mouse.click(box.x + 60, box.y + 80);
  await page.keyboard.press('Escape');
  await tool('State');
  await page.mouse.click(box.x + 180, box.y + 60);
  await typeInline('Open');
  await tool('Transition');
  await drag(await page.locator('.diagram-content > g.node[data-view-id]').first().boundingBox(), await viewBox('Open'));
  check((await edges().count()) === 1, 'state machine transition from the initial state');

  console.log('Saving and opening .mdj');
  const mdj = path.join(work, 'Shop.mdj');
  await answerSave(mdj);
  await clickMenu('file.save');
  await page.waitForFunction(() => !document.querySelector('.sb-doc')?.textContent?.includes('Modified'), null, { timeout: 5000 }).catch(() => {});
  check(fs.existsSync(mdj), 'File ▸ Save writes the .mdj file');
  const saved = JSON.parse(fs.readFileSync(mdj, 'utf8'));
  check(saved._type === 'Project' && saved.ownedElements[0]._type === 'UMLModel', 'the file is a StarUML-style project tree');
  check(/"_parent": \{\s*"\$ref"/.test(fs.readFileSync(mdj, 'utf8')), 'elements carry _parent references');
  check(!(await page.textContent('.sb-doc')).includes('Modified'), 'status returns to saved');

  console.log('Export');
  await page.click('.tab:has-text("Main")');
  await settle();
  for (const [kind, ext, magic] of [['svg', 'svg', '<?xml'], ['png', 'png', '\x89PNG'], ['pdf', 'pdf', '%PDF'], ['json', 'json', '{']]) {
    // PDF: the editor hands the diagram's SVG to Rust, which converts it.
    const file = path.join(work, `export.${ext}`);
    await answerSave(file);
    await clickMenu(`file.export:${kind}`);
    await page.waitForFunction((f) => [...document.querySelectorAll('.log-row .log-text')].some((l) => l.textContent.includes(f)), path.basename(file), { timeout: 10000 }).catch(() => {});
    const ok = fs.existsSync(file) && fs.readFileSync(file).subarray(0, magic.length).toString('latin1') === magic;
    check(ok, `Export ${kind.toUpperCase()} (${fs.existsSync(file) ? fs.statSync(file).size : 0} bytes)`);
  }
  const svgText = fs.readFileSync(path.join(work, 'export.svg'), 'utf8');
  check(svgText.includes('Customer') && svgText.includes('PurchaseOrder'), 'the SVG contains the diagram');
  check(shell.lastPdfSvg?.includes('PurchaseOrder') && shell.lastPdfSvg.startsWith('<'), 'PDF export sends the diagram as SVG to the Rust converter');

  console.log('Unsaved changes, open, recent files');
  await page.locator('.tree-label:text-is("Billable")').click();
  await clickMenu('model.rename');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Payable');
  await page.keyboard.press('Enter');
  await settle();
  await clickMenu('file.newProject');
  check(await page.isVisible('.modal:has-text("Save changes")'), 'New Project asks to save changes');
  await page.click('.modal button:has-text("Don\'t Save")');
  await settle();
  check((await page.locator('.tree-row').count()) === 3, 'Don\'t Save → fresh project');
  await answerOpen(mdj);
  await clickMenu('file.openProject');
  await page.waitForSelector('.tree-label:text-is("Customer")', { timeout: 5000 }).catch(() => {});
  check(await page.isVisible('.tree-label:text-is("Customer")'), 'File ▸ Open loads the saved project');
  check((await nodes().count()) === 3 && (await edges().count()) === 2, `its class diagram renders the same shapes and connectors (${await nodes().count()}, ${await edges().count()})`);
  check((await page.locator('.tree-label:text-is("Billable")').count()) === 1, 'the unsaved rename was discarded');
  check((await menuItem('file.openRecent:0'))?.label?.endsWith('Shop.mdj'), 'File ▸ Open Recent lists the file');

  if (process.env.GROUNDUML_MDJ_SAMPLES) {
    const sample = fs.readdirSync(process.env.GROUNDUML_MDJ_SAMPLES).filter((f) => f.endsWith('.mdj')).sort()[0];
    await answerOpen(path.join(process.env.GROUNDUML_MDJ_SAMPLES, sample));
    await clickMenu('file.openProject');
    await settle(600);
    check((await nodes().count()) > 0, `StarUML file ${sample} renders ${await nodes().count()} shapes`);
    await clickMenu('diagram.zoomFit');
    await settle();
    await page.screenshot({ path: path.join(shotDir, 'staruml-sample.png') });
    await answerOpen(mdj);
    await clickMenu('file.openProject');
    await settle(400);
  }

  console.log('Validation, panels, dialogs');
  await clickMenu('tools.validate');
  await settle();
  check(await page.isVisible('.bottom-panel'), 'validation results shown');
  await clickMenu('window.toggleInspector');
  await settle();
  check(!(await page.isVisible('aside[aria-label="Properties"]')), 'Window ▸ Properties hides the inspector');
  await clickMenu('window.resetLayout');
  await settle();
  check(await page.isVisible('aside[aria-label="Properties"]'), 'Reset Layout restores panels');
  await clickMenu('help.shortcuts');
  check(await page.isVisible('.shortcuts'), 'Keyboard Shortcuts dialog');
  await page.keyboard.press('Escape');

  console.log('Auto-recovery after a crash');
  await page.locator('.tree-label:text-is("Customer")').first().click();
  await clickMenu('model.rename');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Client');
  await page.keyboard.press('Enter');
  const recovery = shell.recoveryFile;
  for (let i = 0; i < 40 && !fs.existsSync(recovery); i++) await settle(100);
  check(fs.existsSync(recovery), 'unsaved changes are written to the recovery file');
  check(errors.length === 0, `no renderer errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  // A crash: the window disappears without any cleanup, then the app starts again.
  await page.close({ runBeforeUnload: false });
  ({ page, shell } = await launch());
  await page.waitForSelector('.modal:has-text("Recover")', { timeout: 15000 }).catch(() => {});
  check(await page.isVisible('.modal:has-text("Recover")'), 'on the next launch GroundUML offers to recover');
  await page.click('.modal .btn.primary');
  await page.waitForSelector('.tree-label:text-is("Client")', { timeout: 5000 }).catch(() => {});
  check(await page.isVisible('.tree-label:text-is("Client")'), 'the recovered project has the unsaved rename');
  check((await page.textContent('.sb-doc')).includes('Modified'), 'and is marked as modified');
  await page.screenshot({ path: path.join(shotDir, 'recovered.png') });

  console.log('Close with unsaved changes');
  await shell.requestClose();
  await page.waitForSelector('.modal:has-text("Save changes")', { timeout: 5000 }).catch(() => {});
  check(await page.isVisible('.modal:has-text("Save changes")'), 'closing the window asks to save');
  await page.click('.modal button:has-text("Cancel")');
  await settle();
  check(!shell.closed && shell.calls.includes('cancel_close'), 'Cancel keeps the window open');
  await shell.requestClose();
  await page.click('.modal button:has-text("Don\'t Save")');
  await settle();
  check(shell.closed, 'Don\'t Save closes the window');
  check(!fs.existsSync(recovery), 'and removes the recovery file');
  const logged = shell.logs.filter((l) => l.startsWith('error'));
  check(logged.length === 0, `nothing was written to the error log${logged.length ? `: ${logged.join(' | ')}` : ''}`);

  check(errors.length === 0, `no renderer errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
} catch (err) {
  failures++;
  console.error(err);
} finally {
  await browser.close();
  server.close();
}

console.log(`\nScreenshots in ${shotDir}`);
console.log(failures ? `${failures} check(s) failed` : 'All end-to-end checks passed');
process.exit(failures ? 1 : 0);
