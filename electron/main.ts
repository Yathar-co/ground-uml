// GroundUML — Electron main process (desktop application shell).
//
// Responsibilities: window lifecycle and persisted bounds, the native menu,
// and the IPC surface the renderer uses. All modelling logic lives in the
// renderer; the main process stays thin.

import { app, BrowserWindow, dialog, ipcMain, shell, screen } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { IPC, type AppInfo, type FileFilter, type OpenedFile, type RecoveryData, type SaveRequest, type SaveResult } from '../shared/ipc';
import { MAX_RECENT, type MenuState } from '../shared/commands';
import { installApplicationMenu } from './menu';
import { log, logDir } from './log';

const isDev = !!process.env.GROUNDUML_DEV;
const devServerUrl = process.env.VITE_DEV_SERVER_URL;
const isMac = process.platform === 'darwin';

app.setName('GroundUML');
// Automated tests run against a throwaway profile (recent files, recovery, window state).
if (process.env.GROUNDUML_USER_DATA) app.setPath('userData', process.env.GROUNDUML_USER_DATA);

process.on('uncaughtException', (err) => log('error', 'uncaught exception', err));
process.on('unhandledRejection', (reason) => log('error', 'unhandled rejection', reason));

// ---- Persisted window bounds ----------------------------------------------

interface WindowState { x?: number; y?: number; width: number; height: number; maximized?: boolean }

const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');

function loadWindowState(): WindowState {
  const fallback: WindowState = { width: 1440, height: 900 };
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8')) as WindowState;
    if (typeof s.width !== 'number' || typeof s.height !== 'number') return fallback;
    // Discard a position that is no longer on any connected display.
    if (s.x !== undefined && s.y !== undefined) {
      const visible = screen.getAllDisplays().some(({ workArea: a }) =>
        s.x! >= a.x - 50 && s.y! >= a.y - 50 && s.x! < a.x + a.width && s.y! < a.y + a.height);
      if (!visible) { delete s.x; delete s.y; }
    }
    return s;
  } catch {
    return fallback;
  }
}

function saveWindowState(win: BrowserWindow) {
  try {
    const b = win.getNormalBounds();
    const state: WindowState = { ...b, maximized: win.isMaximized() };
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    fs.writeFileSync(stateFile(), JSON.stringify(state));
  } catch (err) {
    log('warn', 'could not persist window state', err);
  }
}

// ---- Window ----------------------------------------------------------------

let mainWindow: BrowserWindow | null = null;

function createMainWindow() {
  const state = loadWindowState();
  const win = new BrowserWindow({
    x: state.x,
    y: state.y,
    width: state.width,
    height: state.height,
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: 'GroundUML',
    backgroundColor: '#ecedef',
    // On macOS the toolbar doubles as the title bar (unified toolbar style).
    ...(isMac ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 14, y: 15 } } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  mainWindow = win;
  if (state.maximized) win.maximize();

  win.once('ready-to-show', () => win.show());
  win.on('close', (event) => {
    // Unsaved changes: let the renderer ask Save / Don't Save / Cancel.
    if (edited.get(win.id) && !forceClose.has(win.id) && !win.webContents.isCrashed()) {
      event.preventDefault();
      pendingQuit = quitting;
      quitting = false;
      win.webContents.send(IPC.closeRequested);
      return;
    }
    saveWindowState(win);
  });
  win.on('closed', () => { if (mainWindow === win) mainWindow = null; });
  win.webContents.on('did-finish-load', () => {
    log('info', 'window loaded');
    // Trackpad pinch arrives in the page as ctrl+wheel (canvas zoom) instead of
    // magnifying the whole UI. Needs a live frame, so it is set after each load.
    win.webContents.setVisualZoomLevelLimits(1, 1).catch((err) => log('warn', 'zoom limits', err));
    for (const p of pendingOpen.splice(0)) win.webContents.send(IPC.openPath, p);
  });

  // A crashed or hung renderer: unsaved work is already in the recovery file,
  // and a reload offers it back.
  win.webContents.on('render-process-gone', (_e, details) => {
    log('error', 'renderer gone', details);
    if (details.reason === 'clean-exit' || win.isDestroyed()) return;
    edited.delete(win.id);
    void dialog.showMessageBox(win, {
      type: 'error',
      message: 'GroundUML stopped unexpectedly.',
      detail: 'Your unsaved changes were kept and will be offered for recovery when the window reloads.',
      buttons: ['Reload'],
    }).then(() => { if (!win.isDestroyed()) win.reload(); });
  });
  win.on('unresponsive', () => {
    log('warn', 'window unresponsive');
    void dialog.showMessageBox(win, {
      type: 'warning',
      message: 'GroundUML is not responding.',
      detail: 'You can wait for it to finish, or reload the window. Unsaved changes are offered for recovery after a reload.',
      buttons: ['Wait', 'Reload'],
      defaultId: 0,
      cancelId: 0,
    }).then(({ response }) => {
      if (response === 1 && !win.isDestroyed()) { edited.delete(win.id); win.webContents.forcefullyCrashRenderer(); win.reload(); }
    });
  });

  // Never navigate the app window away; open external links in the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());
  win.webContents.on('will-navigate', (event, url) => {
    if (devServerUrl && url.startsWith(devServerUrl)) return;
    event.preventDefault();
  });


  if (devServerUrl) void win.loadURL(devServerUrl);
  else void win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  return win;
}

// ---- Files -------------------------------------------------------------------

const edited = new Map<number, boolean>();
const forceClose = new Set<number>();
let quitting = false;
let pendingQuit = false;
const pendingOpen: string[] = [];

const recentFile = () => path.join(app.getPath('userData'), 'recent.json');
const recoveryFile = () => path.join(app.getPath('userData'), 'recovery', 'autosave.json');

function readRecent(): string[] {
  try {
    const list = JSON.parse(fs.readFileSync(recentFile(), 'utf8'));
    return Array.isArray(list) ? list.filter((p) => typeof p === 'string').slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function writeRecent(list: string[]) {
  try {
    fs.mkdirSync(path.dirname(recentFile()), { recursive: true });
    fs.writeFileSync(recentFile(), JSON.stringify(list.slice(0, MAX_RECENT)));
  } catch (err) {
    log('warn', 'could not store recent files', err);
  }
}

// The renderer may only read or overwrite files the user chose: through an
// Open/Save dialog, Open Recent, the OS (Finder, Dock, command line) or the
// recovery file. A compromised renderer cannot reach arbitrary paths.
const granted = new Set<string>();
const grant = (file: string) => { granted.add(path.resolve(file)); return file; };
const isGranted = (file: unknown): file is string => typeof file === 'string' && granted.has(path.resolve(file));

/** Largest file GroundUML will open; protects against picking a huge unrelated file. */
const MAX_OPEN_BYTES = 200 * 1024 * 1024;

function rememberRecent(file: string) {
  grant(file);
  writeRecent([file, ...readRecent().filter((p) => p !== file)]);
  if (isMac) app.addRecentDocument(file);
}

/** Writes via a temporary file and rename so a crash never leaves a half-written file. */
function writeAtomic(file: string, data: string | Buffer) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, data);
  try {
    fs.renameSync(tmp, file);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

function readText(file: string): OpenedFile {
  const size = fs.statSync(file).size;
  if (size > MAX_OPEN_BYTES) throw new Error(`The file is too large to open (${Math.round(size / 1048576)} MB).`);
  const content = fs.readFileSync(file, 'utf8');
  return { path: file, content };
}

function ownerWindow(e: Electron.IpcMainInvokeEvent) {
  return BrowserWindow.fromWebContents(e.sender) ?? undefined;
}

function svgPage(svg: string, width: number, height: number) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:"><style>@page{size:${width}px ${height}px;margin:0}html,body{margin:0;padding:0;background:#fff}svg{display:block}</style></head><body>${svg}</body></html>`;
}

async function renderPdf(svg: string, width: number, height: number): Promise<Buffer> {
  const win = new BrowserWindow({ show: false, width: Math.ceil(width), height: Math.ceil(height), webPreferences: { javascript: false, sandbox: true } });
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(svgPage(svg, width, height))}`);
    return await win.webContents.printToPDF({
      printBackground: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      // Inches at 96 px per inch.
      pageSize: { width: Math.max(1, width / 96), height: Math.max(1, height / 96) },
      preferCSSPageSize: true,
    });
  } finally {
    win.destroy();
  }
}

async function chooseSavePath(e: Electron.IpcMainInvokeEvent, defaultName: string, filters: FileFilter[]) {
  const opts = { defaultPath: path.join(app.getPath('documents'), defaultName), filters };
  const win = ownerWindow(e);
  const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
  return r.canceled || !r.filePath ? null : grant(r.filePath);
}

// ---- IPC -------------------------------------------------------------------

/** IPC is only accepted from the app's own page, never from other frames or origins. */
function trusted(e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) {
  const url = e.senderFrame?.url ?? '';
  const ok = devServerUrl ? url.startsWith(devServerUrl) : url.startsWith('file://') && url.includes('/dist/index.html');
  if (!ok) log('warn', 'rejected IPC from', url || '(unknown frame)');
  return ok;
}

const isStr = (v: unknown, max = Infinity): v is string => typeof v === 'string' && v.length <= max;
const isFilters = (v: unknown): v is FileFilter[] =>
  Array.isArray(v) && v.length < 20 && v.every((f) => f && isStr(f.name, 200) && Array.isArray(f.extensions) && f.extensions.every((x: unknown) => isStr(x, 20)));
const MAX_CONTENT = 512 * 1024 * 1024;

function guard<A extends unknown[], R>(name: string, fn: (e: Electron.IpcMainInvokeEvent, ...args: A) => R) {
  return async (e: Electron.IpcMainInvokeEvent, ...args: A) => {
    if (!trusted(e)) throw new Error('Request refused.');
    try {
      return await fn(e, ...args);
    } catch (err) {
      log('error', `${name} failed`, err);
      throw err;
    }
  };
}

function registerIpc() {
  ipcMain.on(IPC.menuState, (e, state: MenuState) => {
    if (trusted(e) && state && typeof state === 'object') installApplicationMenu(state, isDev);
  });
  ipcMain.on(IPC.log, (e, level: unknown, message: unknown) => {
    if (!trusted(e) || !isStr(message)) return;
    log(level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'info', '[renderer]', message.slice(0, 20000));
  });
  ipcMain.on(IPC.documentEdited, (e, isEdited: boolean) => {
    if (!trusted(e)) return;
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return;
    edited.set(win.id, !!isEdited);
    win.setDocumentEdited(!!isEdited);
  });
  ipcMain.on(IPC.confirmClose, (e) => {
    if (!trusted(e)) return;
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return;
    forceClose.add(win.id);
    win.close();
    if (pendingQuit) app.quit();
  });
  const TEXT_ACTIONS = new Set(['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll', 'delete']);
  ipcMain.on(IPC.textAction, (e, action: string) => {
    if (!trusted(e) || !TEXT_ACTIONS.has(action)) return;
    (e.sender as unknown as Record<string, () => void>)[action]();
  });

  ipcMain.handle(IPC.openDialog, guard('open', async (e, filters: unknown, title?: unknown) => {
    if (!isFilters(filters)) throw new Error('Invalid request.');
    const win = ownerWindow(e);
    const opts = { title: isStr(title, 200) ? title : undefined, properties: ['openFile' as const], filters };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (r.canceled || !r.filePaths[0]) return null;
    const file = readText(grant(r.filePaths[0]));
    rememberRecent(file.path);
    return file;
  }));
  ipcMain.handle(IPC.readFile, guard('read', (_e, file: unknown) => {
    if (!isGranted(file)) throw new Error('GroundUML can only open files you chose.');
    const r = readText(file);
    rememberRecent(file);
    return r;
  }));
  ipcMain.handle(IPC.saveFile, guard('save', async (e, req: SaveRequest): Promise<SaveResult | null> => {
    if (!req || !isStr(req.content, MAX_CONTENT) || !isStr(req.defaultName, 260) || !isFilters(req.filters)) throw new Error('Invalid request.');
    if (req.path !== null && !isGranted(req.path)) throw new Error('GroundUML can only save to files you chose.');
    const target = req.path ?? (await chooseSavePath(e, path.basename(req.defaultName), req.filters));
    if (!target) return null;
    writeAtomic(target, req.base64 ? Buffer.from(req.content, 'base64') : req.content);
    if (req.remember) rememberRecent(target);
    log('info', 'saved', target);
    return { path: target };
  }));
  ipcMain.handle(IPC.exportPdf, guard('export pdf', async (e, svg: unknown, width: unknown, height: unknown, defaultName: unknown) => {
    const dims = [width, height].every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0 && n < 100000);
    if (!isStr(svg, MAX_CONTENT) || !dims || !isStr(defaultName, 260)) throw new Error('Invalid request.');
    const target = await chooseSavePath(e, path.basename(defaultName), [{ name: 'PDF Document', extensions: ['pdf'] }]);
    if (!target) return null;
    writeAtomic(target, await renderPdf(svg, width as number, height as number));
    return { path: target };
  }));
  ipcMain.handle(IPC.recent, guard('recent', () => readRecent().filter((p) => fs.existsSync(p)).map(grant)));
  ipcMain.handle(IPC.clearRecent, guard('clear recent', () => {
    writeRecent([]);
    if (isMac) app.clearRecentDocuments();
  }));
  ipcMain.handle(IPC.recoveryWrite, guard('recovery write', (_e, data: RecoveryData) => {
    if (!data || !isStr(data.content, MAX_CONTENT)) throw new Error('Invalid request.');
    const safe: RecoveryData = {
      content: data.content,
      filePath: isStr(data.filePath, 4096) ? data.filePath : null,
      savedAt: typeof data.savedAt === 'number' ? data.savedAt : Date.now(),
      name: isStr(data.name, 500) ? data.name : 'Untitled',
    };
    fs.mkdirSync(path.dirname(recoveryFile()), { recursive: true });
    writeAtomic(recoveryFile(), JSON.stringify(safe));
  }));
  ipcMain.handle(IPC.recoveryRead, guard('recovery read', (): RecoveryData | null => {
    try {
      const d = JSON.parse(fs.readFileSync(recoveryFile(), 'utf8')) as RecoveryData;
      if (typeof d.content !== 'string') return null;
      if (isStr(d.filePath)) grant(d.filePath);
      return d;
    } catch {
      return null;
    }
  }));
  ipcMain.handle(IPC.recoveryClear, guard('recovery clear', () => fs.rmSync(recoveryFile(), { force: true })));
  ipcMain.handle(IPC.showLogs, guard('show logs', async () => {
    fs.mkdirSync(logDir(), { recursive: true });
    await shell.openPath(logDir());
  }));
  ipcMain.handle(IPC.appInfo, guard('app info', (): AppInfo => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    versions: {
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
    },
  })));
}

// ---- App lifecycle ---------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  const openPath = (file: string) => {
    grant(file);
    if (mainWindow && !mainWindow.webContents.isLoading()) mainWindow.webContents.send(IPC.openPath, file);
    else pendingOpen.push(file);
  };
  const mdjArg = (argv: string[]) => argv.slice(1).find((a) => /\.mdj$/i.test(a) && fs.existsSync(a));

  // macOS: files opened from Finder or dropped on the Dock icon.
  app.on('open-file', (event, file) => {
    event.preventDefault();
    openPath(file);
    if (app.isReady() && !mainWindow) createMainWindow();
  });

  app.on('second-instance', (_e, argv) => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    const file = mdjArg(argv);
    if (file) openPath(path.resolve(file));
  });

  app.on('before-quit', () => { quitting = true; });
  const initial = mdjArg(process.argv);
  if (initial) pendingOpen.push(grant(path.resolve(initial)));

  app.whenReady().then(() => {
    log('info', `GroundUML ${app.getVersion()} starting (Electron ${process.versions.electron}, ${process.platform}-${process.arch})`);
    registerIpc();
    installApplicationMenu(undefined, isDev);
    createMainWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (!isMac) app.quit();
  });
}
