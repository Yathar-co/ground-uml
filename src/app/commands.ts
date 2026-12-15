// Command handlers. Every menu item, toolbar button and shortcut dispatches a
// command id through `runCommand`, so behaviour is defined once.

import {
  ADD_DIAGRAM_PREFIX, ALIGN_PREFIX, COMMANDS, EXPORT_PREFIX, FILL_PREFIX, GRID_SIZES, GRID_SIZE_PREFIX, LINE_PREFIX, RECENT_PREFIX,
  type MenuState,
} from '../../shared/commands';
import { DIAGRAM_TYPE_MAP } from '../../shared/diagramTypes';
import { DEFAULT_VIEWPORT, stepZoom, zoomAt, type Viewport } from '../diagram/viewport';
import { buildScene } from '../diagram/render';
import { descendants, isViewType, refId, removeElems, updateMany } from '../model/core';
import { addDiagram as addDiagramToDoc, canDelete, diagramOwnerFor, isEdgeView, typeLabel } from '../model/project';
import { validateModel } from '../model/validation';
import { DOWNLOAD_URL } from '../../shared/links';
import { desktop, isDesktop } from '../shell/bridge';
import { useProject } from '../store/projectStore';
import { useWorkspace, type PanelKey } from '../store/workspaceStore';
import { isTextEditingTarget } from './textFocus';
import {
  addExistingElement, addFeature, align, canArrange, copySelection, cutSelection, deleteSelectedViews, deleteSelectionFromModel,
  distribute, duplicateSelection, featureKindsFor, hasClipboard, paste, reorderViews, sameSize, selectAllInDiagram, styleSelection,
  type AlignKind, type FeatureKind,
} from './editing';
import {
  canExport, clearRecent, exportAs, forgetWebFile, guardUnsaved, importFragment, openProject, openRecent, save, type ExportKind,
} from './files';

const ws = () => useWorkspace.getState();
const pj = () => useProject.getState();

export function newProject() {
  guardUnsaved('Creating a new project', () => {
    const { diagramId } = pj().newProject();
    forgetWebFile();
    ws().resetWorkspace();
    ws().openDiagram(diagramId);
    ws().select([diagramId]);
    ws().log('Created a new project.');
  });
}

function closeProject() {
  guardUnsaved('Closing the project', () => {
    pj().closeProject();
    ws().resetWorkspace();
    ws().log('Project closed.');
  });
}

export function addDiagram(type: string) {
  const doc = pj().doc;
  if (!doc) return;
  const def = DIAGRAM_TYPE_MAP[type];
  try {
    const owner = diagramOwnerFor(doc, ws().selection[0] ?? null, type);
    let id = '';
    pj().apply(`Add ${def.label}`, (d) => {
      const r = addDiagramToDoc(d, owner, type);
      id = r.id;
      return r.doc;
    });
    ws().openDiagram(id);
    ws().select([id]);
    ws().log(`Added ${def.label} "${pj().doc!.elements[id].name}".`);
  } catch (err) {
    ws().log(`Could not add ${def?.label ?? type}: ${(err as Error).message}`, 'error');
  }
}

/** Deletes a model element (and everything it owns). Undoable, so no confirmation is needed. */
export function deleteElement(id: string) {
  const doc = pj().doc;
  if (!doc || !canDelete(doc, id)) return;
  const el = doc.elements[id];
  const owned = descendants(doc, id).filter((d) => !isViewType(doc.elements[d]?._type ?? '')).length - 1;
  pj().apply(`Delete ${el.name ?? typeLabel(el._type)}`, (d) => removeElems(d, [id]).doc);
  ws().prune(pj().doc);
  ws().log(`Deleted ${typeLabel(el._type, el)} "${el.name ?? ''}"${owned > 0 ? ` and ${owned} owned element${owned === 1 ? '' : 's'}` : ''}. Use Undo to restore.`);
}

function zoomActive(fn: (zoom: number) => number) {
  const { activeDiagramId: id, viewports, canvasSize } = ws();
  if (!id) return;
  const vp = viewports[id] ?? DEFAULT_VIEWPORT;
  const center = { x: canvasSize.width / 2, y: canvasSize.height / 2 };
  ws().setViewport(id, zoomAt(vp, fn(vp.zoom), center));
}

/** Zooms and scrolls so the whole diagram is visible. */
export function zoomToFit() {
  const { activeDiagramId: id, canvasSize } = ws();
  const doc = pj().doc;
  if (!id || !doc) return;
  const b = buildScene(doc, id).bounds;
  if (!b) {
    ws().setViewport(id, DEFAULT_VIEWPORT);
    return;
  }
  const pad = 40;
  const zoom = Math.min(2, Math.max(0.1, Math.min((canvasSize.width - pad * 2) / Math.max(1, b.width), (canvasSize.height - pad * 2) / Math.max(1, b.height))));
  const vp: Viewport = {
    zoom,
    x: canvasSize.width / 2 - (b.x + b.width / 2) * zoom,
    y: canvasSize.height / 2 - (b.y + b.height / 2) * zoom,
  };
  ws().setViewport(id, vp);
}

export function runValidation() {
  const doc = pj().doc;
  if (!doc) return;
  const issues = validateModel(doc);
  ws().setValidation(issues);
  ws().setBottomTab('validation');
  if (!ws().layout.visible.bottom) ws().togglePanel('bottom');
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warning').length;
  ws().log(
    `Validation finished: ${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}.`,
    errors ? 'error' : warnings ? 'warn' : 'info',
  );
}

export function undo() {
  const label = pj().undo();
  if (label) {
    ws().prune(pj().doc);
    ws().setInlineEdit(null);
    ws().log(`Undo: ${label}`);
  }
}

export function redo() {
  const label = pj().redo();
  if (label) {
    ws().prune(pj().doc);
    ws().setInlineEdit(null);
    ws().log(`Redo: ${label}`);
  }
}

function startRename() {
  const doc = pj().doc;
  const id = ws().selection[0];
  if (!doc || !id || !doc.elements[id]) return;
  // On the canvas, rename in place; otherwise in the explorer.
  const view = ws().selectedViews.find((v) => refId(doc.elements[v]?.model) === id);
  if (view && !isEdgeView(doc.elements[view])) {
    ws().setInlineEdit({ viewId: view, target: 'name' });
    return;
  }
  if (!ws().layout.visible.explorer) ws().togglePanel('explorer');
  ws().setRenaming(id);
}

/** Selected views of the active diagram that are edges / nodes. */
function selectedViewElems() {
  const doc = pj().doc;
  return doc ? ws().selectedViews.map((id) => doc.elements[id]).filter(Boolean) : [];
}

function toggleViewFlag(flag: 'showVisibility' | 'suppressAttributes' | 'suppressOperations') {
  const views = selectedViewElems().filter((v) => supportsCompartments(v._type));
  if (!views.length) return;
  const on = !isFlagOn(flag);
  const patches = Object.fromEntries(views.map((v) => [v._id, { [flag]: on }]));
  pj().apply('Format', (d) => updateMany(d, patches));
}

const COMPARTMENT_VIEWS = new Set(['UMLClassView', 'UMLInterfaceView', 'UMLEnumerationView', 'UMLDataTypeView', 'UMLSignalView', 'UMLPrimitiveTypeView']);
const supportsCompartments = (t: string) => COMPARTMENT_VIEWS.has(t);

function isFlagOn(flag: 'showVisibility' | 'suppressAttributes' | 'suppressOperations'): boolean {
  const views = selectedViewElems().filter((v) => supportsCompartments(v._type));
  if (!views.length) return false;
  return flag === 'showVisibility' ? views.every((v) => v.showVisibility !== false) : views.every((v) => !!v[flag]);
}

/** Edit commands that act on the focused text field instead of the diagram. */
const TEXT_EDIT_COMMANDS = new Set(['edit.undo', 'edit.redo', 'edit.cut', 'edit.copy', 'edit.paste', 'edit.selectAll', 'edit.delete']);

/** While a text field has focus, edit commands act on the text. */
function textOrDiagram(action: string, diagramAction: () => void) {
  if (typeof document !== 'undefined' && isTextEditingTarget(document.activeElement)) {
    if (desktop) desktop.textAction(action);
    else document.execCommand(action);
    return;
  }
  diagramAction();
}

const PANEL_COMMANDS: Record<string, PanelKey> = {
  'window.toggleExplorer': 'explorer',
  'window.toggleToolbox': 'toolbox',
  'window.toggleInspector': 'inspector',
  'window.toggleBottomPanel': 'bottom',
  'window.toggleStatusBar': 'statusBar',
};

const FEATURE_COMMANDS: Record<string, FeatureKind> = {
  'model.addAttribute': 'attribute',
  'model.addOperation': 'operation',
  'model.addLiteral': 'literal',
  'model.addSlot': 'slot',
  'model.addOperand': 'operand',
};

const handlers: Record<string, () => void> = {
  'file.newProject': newProject,
  'file.openProject': openProject,
  'file.save': () => void save(false),
  'file.saveAs': () => void save(true),
  'file.import': () => void importFragment(),
  'file.clearRecent': () => void clearRecent(),
  'file.closeProject': closeProject,

  'edit.undo': () => textOrDiagram('undo', undo),
  'edit.redo': () => textOrDiagram('redo', redo),
  'edit.cut': () => textOrDiagram('cut', cutSelection),
  'edit.copy': () => textOrDiagram('copy', () => void copySelection()),
  'edit.paste': () => textOrDiagram('paste', paste),
  'edit.duplicate': duplicateSelection,
  'edit.delete': () => textOrDiagram('delete', () => {
    if (ws().selectedViews.length) deleteSelectedViews();
    else {
      const id = ws().selection[0];
      if (id) deleteElement(id);
    }
  }),
  'edit.deleteFromModel': () => textOrDiagram('delete', () => {
    if (ws().selectedViews.length) deleteSelectionFromModel();
    else {
      const id = ws().selection[0];
      if (id) deleteElement(id);
    }
  }),
  'edit.selectAll': () => textOrDiagram('selectAll', selectAllInDiagram),

  'model.rename': startRename,
  'model.delete': () => {
    if (ws().selectedViews.length) deleteSelectionFromModel();
    else {
      const id = ws().selection[0];
      if (id) deleteElement(id);
    }
  },
  'model.showInDiagram': () => {
    const id = ws().selection[0];
    const { canvasSize, activeDiagramId, viewports } = ws();
    if (!id || !activeDiagramId) return;
    const vp = viewports[activeDiagramId] ?? DEFAULT_VIEWPORT;
    addExistingElement(id, { x: Math.round((canvasSize.width / 2 - vp.x) / vp.zoom - 60), y: Math.round((canvasSize.height / 2 - vp.y) / vp.zoom - 30) });
  },

  'diagram.zoomIn': () => zoomActive((z) => stepZoom(z, 1)),
  'diagram.zoomOut': () => zoomActive((z) => stepZoom(z, -1)),
  'diagram.zoomReset': () => zoomActive(() => 1),
  'diagram.zoomFit': zoomToFit,
  'diagram.scrollToOrigin': () => {
    const id = ws().activeDiagramId;
    if (id) ws().setViewport(id, { ...DEFAULT_VIEWPORT, zoom: ws().viewports[id]?.zoom ?? 1 });
  },
  'diagram.rename': () => {
    const id = ws().activeDiagramId;
    if (!id) return;
    ws().select([id]);
    if (!ws().layout.visible.explorer) ws().togglePanel('explorer');
    ws().setRenaming(id);
  },
  'diagram.closeTab': () => {
    const id = ws().activeDiagramId;
    if (id) ws().closeDiagram(id);
  },
  'diagram.nextTab': () => ws().activateTab(1),
  'diagram.prevTab': () => ws().activateTab(-1),

  'format.showGrid': () => ws().setGrid({ visible: !ws().grid.visible }),
  'format.snapToGrid': () => ws().setGrid({ snap: !ws().grid.snap }),
  'format.distributeH': () => distribute('horizontal'),
  'format.distributeV': () => distribute('vertical'),
  'format.sameWidth': () => sameSize('width'),
  'format.sameHeight': () => sameSize('height'),
  'format.sameSize': () => sameSize('both'),
  'format.bringToFront': () => reorderViews('front'),
  'format.sendToBack': () => reorderViews('back'),
  'format.lineRectilinear': () => styleSelection({ lineStyle: 0 }, 'Line Style'),
  'format.lineOblique': () => styleSelection({ lineStyle: 1 }, 'Line Style'),
  'format.resetStyle': () => styleSelection({ fillColor: undefined, lineColor: undefined, fontColor: undefined }, 'Reset Style'),
  'format.showVisibility': () => toggleViewFlag('showVisibility'),
  'format.suppressAttributes': () => toggleViewFlag('suppressAttributes'),
  'format.suppressOperations': () => toggleViewFlag('suppressOperations'),

  'tools.select': () => ws().setTool('select'),
  'tools.hand': () => ws().setTool('hand'),
  'tools.validate': runValidation,
  'tools.clearOutput': () => ws().clearOutput(),

  'window.resetLayout': () => ws().resetLayout(),

  'help.shortcuts': () => ws().openDialog({ kind: 'shortcuts' }),
  'help.about': () => ws().openDialog({ kind: 'about' }),
  'help.showLogs': () => void desktop?.showLogs(),
  'help.download': () => void window.open(DOWNLOAD_URL, '_blank', 'noopener,noreferrer'),
};

for (const [cmd, panel] of Object.entries(PANEL_COMMANDS)) handlers[cmd] = () => ws().togglePanel(panel);
for (const [cmd, kind] of Object.entries(FEATURE_COMMANDS)) handlers[cmd] = () => void addFeature(kind);
for (const type of Object.keys(DIAGRAM_TYPE_MAP)) handlers[ADD_DIAGRAM_PREFIX + type] = () => addDiagram(type);
for (const n of GRID_SIZES) handlers[GRID_SIZE_PREFIX + n] = () => ws().setGrid({ size: n });
for (const id of Object.keys(COMMANDS)) {
  if (id.startsWith(ALIGN_PREFIX)) handlers[id] = () => align(id.slice(ALIGN_PREFIX.length) as AlignKind);
  else if (id.startsWith(FILL_PREFIX)) {
    const c = id.slice(FILL_PREFIX.length);
    handlers[id] = () => styleSelection({ fillColor: c === 'default' ? undefined : c }, 'Fill Color');
  } else if (id.startsWith(LINE_PREFIX)) {
    const c = id.slice(LINE_PREFIX.length);
    handlers[id] = () => styleSelection({ lineColor: c === 'default' ? undefined : c }, 'Line Color');
  } else if (id.startsWith(EXPORT_PREFIX)) handlers[id] = () => void exportAs(id.slice(EXPORT_PREFIX.length) as ExportKind);
  else if (id.startsWith(RECENT_PREFIX)) handlers[id] = () => openRecent(Number(id.slice(RECENT_PREFIX.length)));
}

export function hasHandler(id: string): boolean {
  return id in handlers;
}

export function runCommand(id: string) {
  const def = COMMANDS[id];
  if (!def) {
    ws().log(`Unknown command "${id}".`, 'error');
    return;
  }
  // Text editing actions stay available while typing even when the diagram action is not.
  const textFocused = !!def.textAction && typeof document !== 'undefined' && isTextEditingTarget(document.activeElement);
  if (def.pending || (!textFocused && !isEnabled(id))) return;
  try {
    handlers[id]?.();
  } catch (err) {
    console.error(err);
    ws().log(`Command "${def.label}" failed: ${(err as Error).message}`, 'error');
  }
}

// ---- Menu state --------------------------------------------------------------

export function isEnabled(id: string): boolean {
  const def = COMMANDS[id];
  if (!def || def.pending) return false;
  const { doc, past, future } = pj();
  const s = ws();
  const hasDiagram = !!s.activeDiagramId;
  const sel = s.selection[0];
  const views = s.selectedViews;
  if (id.startsWith(ADD_DIAGRAM_PREFIX)) return !!doc;
  if (id.startsWith(ALIGN_PREFIX)) return canArrange(2);
  if (id.startsWith(FILL_PREFIX)) return views.length > 0;
  if (id.startsWith(LINE_PREFIX)) return views.length > 0;
  if (id.startsWith(EXPORT_PREFIX)) return canExport(id.slice(EXPORT_PREFIX.length) as ExportKind);
  if (id.startsWith(RECENT_PREFIX)) return isDesktop && Number(id.slice(RECENT_PREFIX.length)) < s.recent.length;
  if (id in FEATURE_COMMANDS) return !!doc && featureKindsFor(sel ? doc.elements[sel] : undefined).includes(FEATURE_COMMANDS[id]);
  // In a text field the Edit commands act on the text (see textOrDiagram).
  if (TEXT_EDIT_COMMANDS.has(id) && typeof document !== 'undefined' && isTextEditingTarget(document.activeElement)) return true;
  switch (id) {
    case 'file.closeProject':
    case 'file.save':
    case 'file.saveAs':
    case 'file.import':
    case 'tools.validate':
      return !!doc;
    case 'help.showLogs':
      return isDesktop;
    case 'file.clearRecent':
      return isDesktop && s.recent.length > 0;
    case 'edit.undo':
      return past.length > 0;
    case 'edit.redo':
      return future.length > 0;
    case 'edit.cut':
    case 'edit.copy':
    case 'edit.duplicate':
    case 'edit.delete':
    case 'format.bringToFront':
    case 'format.sendToBack':
    case 'format.resetStyle':
      return hasDiagram && views.length > 0 || (id === 'edit.delete' && !!doc && !!sel && canDelete(doc, sel));
    case 'edit.deleteFromModel':
      return !!doc && (views.some((v) => refId(doc.elements[v]?.model)) || (!views.length && !!sel && canDelete(doc, sel)));
    case 'edit.paste':
      return hasDiagram && hasClipboard();
    case 'edit.selectAll':
      return hasDiagram;
    case 'format.lineRectilinear':
    case 'format.lineOblique':
      return selectedViewElems().some(isEdgeView);
    case 'format.showVisibility':
    case 'format.suppressAttributes':
    case 'format.suppressOperations':
      return selectedViewElems().some((v) => supportsCompartments(v._type));
    case 'format.distributeH':
    case 'format.distributeV':
      return canArrange(3);
    case 'format.sameWidth':
    case 'format.sameHeight':
    case 'format.sameSize':
      return canArrange(2);
    case 'model.rename':
      return !!doc && !!sel && !!doc.elements[sel];
    case 'model.delete':
      return !!doc && (views.some((v) => refId(doc.elements[v]?.model)) || (!views.length && !!sel && canDelete(doc, sel)));
    case 'model.showInDiagram': {
      const el = doc && sel ? doc.elements[sel] : undefined;
      return hasDiagram && !!el && !isViewType(el._type) && !/Diagram$/.test(el._type) && el._id !== doc!.rootId && !views.length;
    }
    case 'diagram.zoomIn':
    case 'diagram.zoomOut':
    case 'diagram.zoomReset':
    case 'diagram.zoomFit':
    case 'diagram.scrollToOrigin':
    case 'diagram.closeTab':
    case 'diagram.rename':
    case 'tools.select':
    case 'tools.hand':
      return hasDiagram;
    case 'diagram.nextTab':
    case 'diagram.prevTab':
      return s.openTabs.length > 1;
    case 'tools.clearOutput':
      return s.output.length > 0;
    default:
      return true;
  }
}

export function isChecked(id: string): boolean {
  const s = ws();
  if (id in PANEL_COMMANDS) return s.layout.visible[PANEL_COMMANDS[id]];
  if (id.startsWith(GRID_SIZE_PREFIX)) return s.grid.size === Number(id.slice(GRID_SIZE_PREFIX.length));
  switch (id) {
    case 'format.showGrid': return s.grid.visible;
    case 'format.snapToGrid': return s.grid.snap;
    case 'format.lineRectilinear': return lineStyleIs(0);
    case 'format.lineOblique': return lineStyleIs(1);
    case 'format.showVisibility':
    case 'format.suppressAttributes':
    case 'format.suppressOperations':
      return isFlagOn(id.slice('format.'.length) as 'showVisibility');
    default: return false;
  }
}

function lineStyleIs(style: number): boolean {
  const edges = selectedViewElems().filter(isEdgeView);
  return edges.length > 0 && edges.every((e) => Number(e.lineStyle ?? 1) === style);
}

export function computeMenuState(): MenuState {
  const enabled: Record<string, boolean> = {};
  const checked: Record<string, boolean> = {};
  for (const def of Object.values(COMMANDS)) {
    enabled[def.id] = isEnabled(def.id);
    if (def.checkbox) checked[def.id] = isChecked(def.id);
  }
  const undoLabel = pj().past[pj().past.length - 1]?.label;
  const redoLabel = pj().future[0]?.label;
  const labels: Record<string, string> = {};
  if (undoLabel) labels['edit.undo'] = `Undo ${undoLabel}`;
  if (redoLabel) labels['edit.redo'] = `Redo ${redoLabel}`;
  return { enabled, checked, labels, recent: ws().recent };
}
