// Project files: open, save, import, export, recent files, auto-recovery and
// the unsaved-changes prompt. Uses the desktop bridge in the desktop app and falls
// back to file inputs, downloads and localStorage in a plain browser.

import type { FileFilter, OpenedFile, RecoveryData } from '../../shared/bridge';
import { MAX_RECENT } from '../../shared/commands';
import { insertElements, type Doc } from '../model/core';
import { allDiagrams, nearestPackage, typeLabel } from '../model/project';
import { describeDoc, readMdj, rekeyFragment, writeMdj } from '../serialization/mdj';
import { downloadFile, safeFileName } from '../export/download';
import { desktop } from '../shell/bridge';
import { useProject } from '../store/projectStore';
import { useWorkspace } from '../store/workspaceStore';

const ws = () => useWorkspace.getState();
const pj = () => useProject.getState();

const MDJ_FILTERS: FileFilter[] = [
  { name: 'StarUML Model', extensions: ['mdj'] },
  { name: 'JSON', extensions: ['json'] },
];

export const projectName = (doc: Doc | null) => String(doc?.elements[doc.rootId]?.name ?? 'Untitled');

export const baseName = (p: string | null) => (p ? p.split(/[\\/]/).pop()! : null);

// ---- Unsaved changes ------------------------------------------------------------

/**
 * Runs `proceed` once the user has dealt with unsaved changes: Save (then
 * proceed), Don't Save (proceed), or Cancel (nothing).
 */
export function guardUnsaved(action: string, proceed: () => void, cancelled?: () => void) {
  if (!pj().dirty) return proceed();
  ws().openDialog({
    kind: 'confirm',
    title: `Save changes to "${projectName(pj().doc)}"?`,
    message: `${action} will discard the changes you have not saved.`,
    confirmLabel: 'Save',
    secondaryLabel: "Don't Save",
    onConfirm: () => {
      void save().then((ok) => { if (ok) proceed(); else cancelled?.(); });
    },
    onSecondary: proceed,
    onCancel: cancelled,
  });
}

// ---- Opening --------------------------------------------------------------------------

function pickFileInBrowser(accept: string): Promise<OpenedFile | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      file.text().then((content) => resolve({ path: file.name, content }), () => resolve(null));
    };
    input.click();
  });
}

async function chooseMdj(title: string): Promise<OpenedFile | null> {
  return desktop ? desktop.openFile(MDJ_FILTERS, title) : pickFileInBrowser('.mdj,.json');
}

/** Loads project text into the editor. Returns false (and reports) on failure. */
export function loadProjectText(file: OpenedFile, opts: { dirty?: boolean; recovered?: boolean } = {}): boolean {
  let doc: Doc;
  let warnings: string[];
  try {
    ({ doc, warnings } = readMdj(file.content));
  } catch (err) {
    ws().log(`Could not open ${baseName(file.path)}: ${(err as Error).message}`, 'error');
    ws().openDialog({ kind: 'confirm', title: 'Could not open the file', message: `${baseName(file.path)}: ${(err as Error).message}`, confirmLabel: 'OK', onConfirm: () => {} });
    return false;
  }
  const root = doc.elements[doc.rootId];
  if (root._type !== 'Project') {
    // A bare model fragment opens as a project around it.
    ws().log(`${baseName(file.path)} contains a ${typeLabel(root._type)}, not a project; it was opened as one.`, 'warn');
  }
  const savePath = desktop && /\.mdj$/i.test(file.path) ? file.path : null;
  pj().load(doc, opts.recovered ? file.path || null : savePath, { dirty: opts.dirty || (!!desktop && !savePath) });
  ws().resetWorkspace();
  const diagrams = allDiagrams(doc);
  const first = diagrams.find((d) => d.defaultDiagram) ?? diagrams[0];
  if (first) {
    ws().openDiagram(first._id);
    ws().select([first._id]);
  }
  ws().log(`${opts.recovered ? 'Recovered' : 'Opened'} ${baseName(file.path) ?? projectName(doc)} (${describeDoc(doc)}).`);
  for (const w of warnings) ws().log(w, 'warn');
  void refreshRecent();
  return true;
}

export function openProject() {
  guardUnsaved('Opening another project', async () => {
    const file = await chooseMdj('Open Project');
    if (file) loadProjectText(file);
  });
}

export function openPath(path: string) {
  guardUnsaved('Opening another project', async () => {
    if (!desktop) return;
    try {
      loadProjectText(await desktop.readFile(path));
    } catch (err) {
      ws().log(`Could not open ${path}: ${(err as Error).message}`, 'error');
      void refreshRecent();
    }
  });
}

export function openRecent(index: number) {
  const path = ws().recent[index];
  if (path) openPath(path);
}

export async function refreshRecent() {
  if (!desktop) return;
  try {
    ws().setRecent((await desktop.getRecent()).slice(0, MAX_RECENT));
  } catch {
    /* recent files are a convenience */
  }
}

export async function clearRecent() {
  if (!desktop) return;
  await desktop.clearRecent();
  ws().setRecent([]);
}

// ---- Saving ------------------------------------------------------------------------------

/** Saves to the current file, or asks for one. Resolves true when saved. */
export async function save(saveAs = false): Promise<boolean> {
  const doc = pj().doc;
  if (!doc) return false;
  let text: string;
  try {
    text = writeMdj(doc);
  } catch (err) {
    ws().log(`Could not serialise the project: ${(err as Error).message}`, 'error');
    return false;
  }
  const name = `${safeFileName(projectName(doc), 'Untitled')}.mdj`;
  if (!desktop) {
    downloadFile(name, text, 'application/json');
    pj().markSaved(name);
    ws().log(`Downloaded ${name}.`);
    clearRecovery();
    return true;
  }
  try {
    const result = await desktop.saveFile({
      path: saveAs ? null : pj().filePath,
      defaultName: baseName(pj().filePath) ?? name,
      filters: [MDJ_FILTERS[0]],
      content: text,
      remember: true,
    });
    if (!result) return false;
    // Only mark saved if nothing changed while the file was being written.
    if (pj().doc === doc) pj().markSaved(result.path);
    else useProject.setState({ filePath: result.path, savedDoc: doc });
    ws().log(`Saved ${baseName(result.path)}.`);
    clearRecovery();
    void refreshRecent();
    return true;
  } catch (err) {
    ws().log(`Could not save: ${(err as Error).message}`, 'error');
    ws().openDialog({ kind: 'confirm', title: 'Could not save the project', message: (err as Error).message, confirmLabel: 'OK', onConfirm: () => {} });
    return false;
  }
}

// ---- Import ----------------------------------------------------------------------------------

/** Merges the elements of another .mdj file into the selected package. */
export async function importFragment() {
  const doc = pj().doc;
  if (!doc) return;
  const file = await chooseMdj('Import Model Fragment');
  if (!file) return;
  let fragment: Doc;
  try {
    fragment = readMdj(file.content).doc;
  } catch (err) {
    ws().log(`Could not import ${baseName(file.path)}: ${(err as Error).message}`, 'error');
    return;
  }
  const { elements, rootId } = rekeyFragment(fragment);
  const byId = new Map(elements.map((e) => [e._id, e]));
  const root = byId.get(rootId)!;
  const target = nearestPackage(pj().doc!, ws().selection[0] ?? null);
  // A whole project contributes its top-level elements; anything else is imported as is.
  const tops = root._type === 'Project' ? ((root.ownedElements ?? []) as string[]) : [rootId];
  const keep = elements.filter((e) => e._id !== rootId || root._type !== 'Project');
  pj().apply(`Import ${baseName(file.path)}`, (d) => insertElements(d, keep, tops.map((id) => ({ id, parentId: target, field: 'ownedElements' }))));
  ws().select(tops);
  ws().log(`Imported ${tops.length} element${tops.length === 1 ? '' : 's'} from ${baseName(file.path)}.`);
}

// ---- Export ------------------------------------------------------------------------------------

export type ExportKind = 'png' | 'svg' | 'pdf' | 'json' | 'mdj';

export function canExport(kind: ExportKind): boolean {
  const doc = pj().doc;
  if (!doc) return false;
  if (kind === 'json' || kind === 'mdj') return true;
  if (kind === 'pdf' && !desktop) return false;
  return !!ws().activeDiagramId;
}

async function writeExport(defaultName: string, filters: FileFilter[], content: string, mime: string, base64 = false): Promise<string | null> {
  if (!desktop) {
    downloadFile(defaultName, content, mime, base64);
    return defaultName;
  }
  const r = await desktop.saveFile({ path: null, defaultName, filters, content, base64 });
  return r?.path ?? null;
}

export async function exportAs(kind: ExportKind) {
  const doc = pj().doc;
  if (!doc || !canExport(kind)) return;
  try {
    // The exporter (with React's static renderer) loads on first use.
    const { diagramSvg, modelJson, svgToPngBase64 } = await import('../export/exporter');
    let saved: string | null = null;
    if (kind === 'json') {
      saved = await writeExport(`${safeFileName(projectName(doc), 'model')}.json`, [{ name: 'JSON', extensions: ['json'] }], modelJson(doc), 'application/json');
    } else if (kind === 'mdj') {
      saved = await writeExport(`${safeFileName(projectName(doc), 'model')} copy.mdj`, [MDJ_FILTERS[0]], writeMdj(doc), 'application/json');
    } else {
      const diagramId = ws().activeDiagramId!;
      const name = safeFileName(String(doc.elements[diagramId]?.name ?? 'diagram'));
      const image = diagramSvg(doc, diagramId);
      if (!image) {
        ws().log('The diagram is empty; there is nothing to export.', 'warn');
        return;
      }
      if (kind === 'svg') {
        saved = await writeExport(`${name}.svg`, [{ name: 'SVG Image', extensions: ['svg'] }], `<?xml version="1.0" encoding="UTF-8"?>\n${image.svg}`, 'image/svg+xml');
      } else if (kind === 'png') {
        const png = await svgToPngBase64(image, 2);
        saved = await writeExport(`${name}.png`, [{ name: 'PNG Image', extensions: ['png'] }], png, 'image/png', true);
      } else if (desktop) {
        saved = (await desktop.exportPdf(image.svg, `${name}.pdf`))?.path ?? null;
      }
    }
    if (saved) ws().log(`Exported ${baseName(saved)}.`);
  } catch (err) {
    ws().log(`Export failed: ${(err as Error).message}`, 'error');
  }
}

// ---- Auto-recovery -----------------------------------------------------------------------------

const RECOVERY_KEY = 'grounduml.recovery';
const RECOVERY_DELAY = 2500;
let recoveryTimer: ReturnType<typeof setTimeout> | null = null;

async function writeRecovery(data: RecoveryData) {
  if (desktop) await desktop.writeRecovery(data);
  else localStorage.setItem(RECOVERY_KEY, JSON.stringify(data));
}

export function clearRecovery() {
  if (recoveryTimer) clearTimeout(recoveryTimer);
  recoveryTimer = null;
  if (desktop) void desktop.clearRecovery().catch(() => {});
  else localStorage.removeItem(RECOVERY_KEY);
}

async function readRecovery(): Promise<RecoveryData | null> {
  try {
    if (desktop) return await desktop.readRecovery();
    const raw = localStorage.getItem(RECOVERY_KEY);
    return raw ? (JSON.parse(raw) as RecoveryData) : null;
  } catch {
    return null;
  }
}

/** Writes a recovery copy shortly after each change while there are unsaved edits. */
export function installAutoRecovery(): () => void {
  return useProject.subscribe((s, prev) => {
    if (s.doc === prev.doc && s.dirty === prev.dirty) return;
    if (!s.doc || !s.dirty) {
      if (prev.dirty) clearRecovery();
      return;
    }
    if (recoveryTimer) clearTimeout(recoveryTimer);
    recoveryTimer = setTimeout(() => {
      recoveryTimer = null;
      const { doc, filePath, dirty } = pj();
      if (!doc || !dirty) return;
      try {
        void writeRecovery({ content: writeMdj(doc), filePath, savedAt: Date.now(), name: projectName(doc) }).catch((err) =>
          ws().log(`Auto-recovery could not be written: ${(err as Error).message}`, 'warn'));
      } catch (err) {
        ws().log(`Auto-recovery could not be written: ${(err as Error).message}`, 'warn');
      }
    }, RECOVERY_DELAY);
  });
}

/** Offers to restore work left unsaved by a crash or forced quit. Resolves true if restored. */
export async function offerRecovery(): Promise<boolean> {
  const data = await readRecovery();
  if (!data?.content) return false;
  return new Promise((resolve) => {
    const when = new Date(data.savedAt).toLocaleString();
    ws().openDialog({
      kind: 'confirm',
      title: 'Recover unsaved changes?',
      message: `GroundUML found unsaved changes to "${data.name}"${data.filePath ? ` (${baseName(data.filePath)})` : ''} from ${when}.`,
      confirmLabel: 'Recover',
      secondaryLabel: 'Discard',
      onConfirm: () => resolve(loadProjectText({ path: data.filePath ?? '', content: data.content }, { dirty: true, recovered: true })),
      onSecondary: () => {
        clearRecovery();
        resolve(false);
      },
      onCancel: () => resolve(false),
    });
  });
}

// ---- Window close ------------------------------------------------------------------------------

export function installCloseHandler(): () => void {
  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (!desktop && pj().dirty) e.preventDefault();
  };
  window.addEventListener('beforeunload', onBeforeUnload);
  const off = desktop?.onCloseRequested(() => {
    guardUnsaved('Closing the window', () => {
      clearRecovery();
      desktop!.confirmClose();
    }, () => desktop!.cancelClose());
  });
  const offOpen = desktop?.onOpenPath((path) => openPath(path));
  return () => {
    window.removeEventListener('beforeunload', onBeforeUnload);
    off?.();
    offOpen?.();
  };
}
