// A stand-in for the Rust shell (src-tauri) used by the end-to-end test. It
// answers the same commands with real files on disk, records the native menu
// the editor installs, and lets the test play the user's part in native
// dialogs, menus and window close buttons. The Rust side has its own tests
// (`npm run test:rust`); this one drives the editor exactly as the app does.

import fs from 'node:fs';
import path from 'node:path';

/** Injected into the page before it loads: the Tauri IPC and event internals. */
export const TAURI_INTERNALS_SCRIPT = `
(() => {
  const callbacks = new Map();
  const listeners = new Map();
  let next = 1;
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
    transformCallback(cb, once) {
      const id = next++;
      callbacks.set(id, (data) => { if (once) callbacks.delete(id); cb(data); });
      return id;
    },
    async invoke(cmd, args) {
      if (cmd === 'plugin:event|listen') {
        if (!listeners.has(args.event)) listeners.set(args.event, []);
        listeners.get(args.event).push(args.handler);
        return args.handler;
      }
      if (cmd === 'plugin:event|unlisten') {
        const list = listeners.get(args.event) || [];
        const i = list.indexOf(args.eventId);
        if (i >= 0) list.splice(i, 1);
        return null;
      }
      return window.__shellInvoke(cmd, args ?? {});
    },
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  window.__shellEmit = (event, payload) => {
    for (const id of [...(listeners.get(event) || [])]) callbacks.get(id)?.({ event, id, payload });
  };
})();
`;

export class FakeShell {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.grants = new Set();
    this.menu = [];
    this.edited = false;
    this.closed = false;
    this.pendingQuit = false;
    this.ready = false;
    this.clipboard = '';
    this.logs = [];
    this.calls = [];
    this.saveAnswers = [];
    this.openAnswers = [];
    this.page = null;
  }

  /** Connects the shell to a page; must be called before the page loads. */
  async attach(page) {
    this.page = page;
    await page.addInitScript(TAURI_INTERNALS_SCRIPT);
    await page.exposeBinding('__shellInvoke', (_src, cmd, args) => this.invoke(cmd, args));
  }

  emit(event, payload = null) {
    return this.page.evaluate(([e, p]) => window.__shellEmit(e, p), [event, payload]);
  }

  get recentFile() { return path.join(this.dataDir, 'recent.json'); }
  get recoveryFile() { return path.join(this.dataDir, 'recovery', 'autosave.json'); }

  readRecent() {
    try { return JSON.parse(fs.readFileSync(this.recentFile, 'utf8')); } catch { return []; }
  }
  remember(file) {
    this.grants.add(path.resolve(file));
    const list = [file, ...this.readRecent().filter((p) => p !== file)].slice(0, 10);
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.writeFileSync(this.recentFile, JSON.stringify(list));
  }
  write(file, data) {
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, file);
  }

  // ---- What the user does natively ----

  /** The next Save dialog picks this file. */
  answerSave(file) { this.saveAnswers.push(file); }
  /** The next Open dialog picks this file. */
  answerOpen(file) { this.openAnswers.push(file); }

  menuItem(id, items = this.menu) {
    for (const item of items) {
      if (item.kind === 'command' && item.id === id) return item;
      if (item.kind === 'submenu') {
        const found = this.menuItem(id, item.items);
        if (found) return found;
      }
    }
    return null;
  }
  topMenus() { return this.menu.filter((m) => m.kind === 'submenu').map((m) => m.label); }

  /** Clicks a native menu item: nothing happens when it is disabled, as in the real menu. */
  async clickMenu(id) {
    const item = this.menuItem(id);
    if (!item) throw new Error(`menu item ${id} not found`);
    if (item.enabled) await this.emit('grounduml://command', id);
    return item;
  }

  /** The window's close button. */
  async requestClose() {
    if (this.edited) await this.emit('grounduml://close-requested');
    else this.closed = true;
  }

  // ---- Commands (the same names and arguments as src-tauri/src/lib.rs) ----

  async invoke(cmd, args) {
    this.calls.push(cmd);
    switch (cmd) {
      case 'app_ready': this.ready = true; return null;
      case 'take_pending_opens': return [];
      case 'set_menu': this.menu = args.spec; return null;
      case 'set_document_edited': this.edited = args.edited; return null;
      case 'confirm_close': this.closed = true; return null;
      case 'cancel_close': this.pendingQuit = false; return null;
      case 'clipboard_read': return this.clipboard;
      case 'clipboard_write': this.clipboard = args.text; return null;
      case 'app_info': return { name: 'GroundUML', version: 'test', platform: 'test', arch: 'test', versions: {} };
      case 'open_file': {
        const file = this.openAnswers.shift();
        if (!file) return null;
        this.remember(file);
        return { path: file, content: fs.readFileSync(file, 'utf8') };
      }
      case 'read_file':
        if (!this.grants.has(path.resolve(args.path))) throw new Error('GroundUML can only open files you chose.');
        this.remember(args.path);
        return { path: args.path, content: fs.readFileSync(args.path, 'utf8') };
      case 'save_file': {
        const { req } = args;
        let target = req.path;
        if (target && !this.grants.has(path.resolve(target))) throw new Error('GroundUML can only save to files you chose.');
        if (!target) target = this.saveAnswers.shift();
        if (!target) return null;
        this.grants.add(path.resolve(target));
        this.write(target, req.base64 ? Buffer.from(req.content, 'base64') : req.content);
        if (req.remember) this.remember(target);
        return { path: target };
      }
      case 'export_pdf': {
        // The SVG → PDF conversion itself is tested in Rust (src-tauri/src/pdf.rs).
        const target = this.saveAnswers.shift();
        if (!target) return null;
        this.lastPdfSvg = args.svg;
        this.write(target, `%PDF-1.7 (converted in Rust from ${args.svg.length} bytes of SVG)`);
        return { path: target };
      }
      case 'recent': return this.readRecent().filter((p) => fs.existsSync(p)).map((p) => (this.grants.add(path.resolve(p)), p));
      case 'clear_recent': fs.rmSync(this.recentFile, { force: true }); return null;
      case 'recovery_write':
        fs.mkdirSync(path.dirname(this.recoveryFile), { recursive: true });
        this.write(this.recoveryFile, JSON.stringify(args.data));
        return null;
      case 'recovery_read':
        try {
          const d = JSON.parse(fs.readFileSync(this.recoveryFile, 'utf8'));
          if (d.filePath) this.grants.add(path.resolve(d.filePath));
          return d;
        } catch { return null; }
      case 'recovery_clear': fs.rmSync(this.recoveryFile, { force: true }); return null;
      case 'write_log': this.logs.push(`${args.level}: ${args.message}`); return null;
      case 'show_logs': return null;
      default: throw new Error(`unknown command ${cmd}`);
    }
  }
}
