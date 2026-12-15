// Command catalogue shared by the Electron main process (native menu) and the
// renderer (command handlers, keyboard shortcuts, in-window menu bar).
//
// A command is identified by a string id. Its label and accelerator live here
// so the native menu, the web menu bar and the shortcut reference all agree.

import { DIAGRAM_TYPES } from './diagramTypes';

export interface CommandDef {
  id: string;
  label: string;
  /** Electron accelerator syntax, e.g. "CmdOrCtrl+Shift+S". */
  accelerator?: string;
  /** Rendered as a checkbox item; its state comes from MenuState.checked. */
  checkbox?: boolean;
  /**
   * When set, the feature lands in a later milestone and the command is always
   * disabled. The value is shown as the reason in tooltips.
   */
  pending?: string;
  /**
   * The accelerator is shown in menus but handled by the renderer instead of
   * being registered with the OS (keys like Delete that text fields need).
   */
  displayOnly?: boolean;
  /**
   * While a text field has focus, the command performs the native text
   * action of this name instead (undo, cut, copy, paste, selectAll …).
   */
  textAction?: 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'selectAll' | 'delete';
}

export const ADD_DIAGRAM_PREFIX = 'model.addDiagram:';
export const GRID_SIZE_PREFIX = 'format.gridSize:';
export const GRID_SIZES = [5, 10, 16, 20] as const;
export const ALIGN_PREFIX = 'format.align:';
export const FILL_PREFIX = 'format.fill:';
export const LINE_PREFIX = 'format.line:';
export const EXPORT_PREFIX = 'file.export:';
export const RECENT_PREFIX = 'file.openRecent:';
export const MAX_RECENT = 10;

export const ALIGNMENTS = [
  ['left', 'Align Left'], ['center', 'Align Center'], ['right', 'Align Right'],
  ['top', 'Align Top'], ['middle', 'Align Middle'], ['bottom', 'Align Bottom'],
] as const;

/** Fill and line colour palette for the Format menu (value '' resets to default). */
export const STYLE_COLORS = [
  ['', 'Default'], ['#ffffff', 'White'], ['#fff6c2', 'Yellow'], ['#ffe0c2', 'Orange'], ['#ffd0d0', 'Red'],
  ['#e5d9ff', 'Purple'], ['#d6e6ff', 'Blue'], ['#d4f0dc', 'Green'], ['#e8e8e8', 'Grey'],
] as const;
export const LINE_COLORS = [
  ['', 'Default'], ['#2b2f36', 'Black'], ['#c0392b', 'Red'], ['#d4820b', 'Orange'], ['#1f7a3a', 'Green'], ['#1d5fbf', 'Blue'], ['#7a3db8', 'Purple'], ['#7d8590', 'Grey'],
] as const;

export const EXPORT_FORMATS = [
  ['png', 'Diagram as PNG…'], ['svg', 'Diagram as SVG…'], ['pdf', 'Diagram as PDF…'], ['json', 'Model as JSON…'], ['mdj', 'Project Copy as MDJ…'],
] as const;

const mac = typeof process !== 'undefined' && process.platform === 'darwin'
  || typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

const defs: CommandDef[] = [
  // File
  { id: 'file.newProject', label: 'New Project', accelerator: 'CmdOrCtrl+N' },
  { id: 'file.openProject', label: 'Open…', accelerator: 'CmdOrCtrl+O' },
  { id: 'file.clearRecent', label: 'Clear Recent' },
  { id: 'file.save', label: 'Save', accelerator: 'CmdOrCtrl+S' },
  { id: 'file.saveAs', label: 'Save As…', accelerator: 'CmdOrCtrl+Shift+S' },
  { id: 'file.import', label: 'Import Model Fragment (.mdj)…' },
  { id: 'file.closeProject', label: 'Close Project', accelerator: 'CmdOrCtrl+Shift+W' },

  // Edit
  { id: 'edit.undo', label: 'Undo', accelerator: 'CmdOrCtrl+Z', textAction: 'undo' },
  { id: 'edit.redo', label: 'Redo', accelerator: mac ? 'CmdOrCtrl+Shift+Z' : 'CmdOrCtrl+Y', textAction: 'redo' },
  { id: 'edit.cut', label: 'Cut', accelerator: 'CmdOrCtrl+X', textAction: 'cut' },
  { id: 'edit.copy', label: 'Copy', accelerator: 'CmdOrCtrl+C', textAction: 'copy' },
  { id: 'edit.paste', label: 'Paste', accelerator: 'CmdOrCtrl+V', textAction: 'paste' },
  { id: 'edit.duplicate', label: 'Duplicate', accelerator: 'CmdOrCtrl+D' },
  { id: 'edit.delete', label: 'Delete from Diagram', accelerator: mac ? 'Backspace' : 'Delete', displayOnly: true },
  { id: 'edit.deleteFromModel', label: 'Delete from Model', accelerator: mac ? 'CmdOrCtrl+Backspace' : 'CmdOrCtrl+Delete', displayOnly: true },
  { id: 'edit.selectAll', label: 'Select All', accelerator: 'CmdOrCtrl+A', textAction: 'selectAll' },

  // Model
  { id: 'model.rename', label: 'Rename', accelerator: 'F2' },
  { id: 'model.addAttribute', label: 'Add Attribute', accelerator: 'CmdOrCtrl+Alt+A' },
  { id: 'model.addOperation', label: 'Add Operation', accelerator: 'CmdOrCtrl+Alt+O' },
  { id: 'model.addLiteral', label: 'Add Enumeration Literal', accelerator: 'CmdOrCtrl+Alt+L' },
  { id: 'model.addSlot', label: 'Add Slot' },
  { id: 'model.addOperand', label: 'Add Operand' },
  { id: 'model.showInDiagram', label: 'Add Selected Element to Diagram' },
  { id: 'model.delete', label: 'Delete from Model…' },

  // Diagram
  { id: 'diagram.zoomIn', label: 'Zoom In', accelerator: 'CmdOrCtrl+=' },
  { id: 'diagram.zoomOut', label: 'Zoom Out', accelerator: 'CmdOrCtrl+-' },
  { id: 'diagram.zoomReset', label: 'Actual Size', accelerator: 'CmdOrCtrl+0' },
  { id: 'diagram.zoomFit', label: 'Zoom to Fit', accelerator: 'CmdOrCtrl+9' },
  { id: 'diagram.scrollToOrigin', label: 'Scroll to Origin', accelerator: 'CmdOrCtrl+Shift+H' },
  { id: 'diagram.rename', label: 'Rename Diagram' },
  { id: 'diagram.closeTab', label: 'Close Diagram', accelerator: 'CmdOrCtrl+W' },
  { id: 'diagram.nextTab', label: 'Next Diagram', accelerator: 'Ctrl+Tab' },
  { id: 'diagram.prevTab', label: 'Previous Diagram', accelerator: 'Ctrl+Shift+Tab' },

  // Format
  { id: 'format.showGrid', label: 'Show Grid', accelerator: "CmdOrCtrl+'", checkbox: true },
  { id: 'format.snapToGrid', label: 'Snap to Grid', accelerator: "CmdOrCtrl+Shift+'", checkbox: true },
  { id: 'format.distributeH', label: 'Distribute Horizontally' },
  { id: 'format.distributeV', label: 'Distribute Vertically' },
  { id: 'format.sameWidth', label: 'Same Width' },
  { id: 'format.sameHeight', label: 'Same Height' },
  { id: 'format.sameSize', label: 'Same Size' },
  { id: 'format.bringToFront', label: 'Bring to Front', accelerator: 'CmdOrCtrl+Shift+]' },
  { id: 'format.sendToBack', label: 'Send to Back', accelerator: 'CmdOrCtrl+Shift+[' },
  { id: 'format.lineRectilinear', label: 'Rectilinear', checkbox: true },
  { id: 'format.lineOblique', label: 'Oblique', checkbox: true },
  { id: 'format.resetStyle', label: 'Reset Style' },
  { id: 'format.showVisibility', label: 'Show Visibility', checkbox: true },
  { id: 'format.suppressAttributes', label: 'Hide Attributes', checkbox: true },
  { id: 'format.suppressOperations', label: 'Hide Operations', checkbox: true },

  // Tools
  { id: 'tools.select', label: 'Selection Tool' },
  { id: 'tools.hand', label: 'Hand Tool' },
  { id: 'tools.validate', label: 'Validate Model', accelerator: 'F9' },
  { id: 'tools.clearOutput', label: 'Clear Output' },

  // Window
  { id: 'window.toggleExplorer', label: 'Model Explorer', accelerator: 'Alt+CmdOrCtrl+1', checkbox: true },
  { id: 'window.toggleToolbox', label: 'Toolbox', accelerator: 'Alt+CmdOrCtrl+2', checkbox: true },
  { id: 'window.toggleInspector', label: 'Properties', accelerator: 'Alt+CmdOrCtrl+3', checkbox: true },
  { id: 'window.toggleBottomPanel', label: 'Output Panel', accelerator: 'Alt+CmdOrCtrl+4', checkbox: true },
  { id: 'window.toggleStatusBar', label: 'Status Bar', checkbox: true },
  { id: 'window.resetLayout', label: 'Reset Layout' },

  // Help
  { id: 'help.shortcuts', label: 'Keyboard Shortcuts', accelerator: 'CmdOrCtrl+/' },
  { id: 'help.about', label: 'About GroundUML' },
  { id: 'help.showLogs', label: 'Show Log Files' },
  { id: 'help.download', label: 'Download Desktop App…' },

  // Parametrised commands
  ...DIAGRAM_TYPES.map((d) => ({ id: ADD_DIAGRAM_PREFIX + d.type, label: d.label })),
  ...GRID_SIZES.map((n) => ({ id: GRID_SIZE_PREFIX + n, label: `${n} px`, checkbox: true })),
  ...ALIGNMENTS.map(([k, label]) => ({ id: ALIGN_PREFIX + k, label })),
  ...STYLE_COLORS.map(([c, label]) => ({ id: FILL_PREFIX + (c || 'default'), label })),
  ...LINE_COLORS.map(([c, label]) => ({ id: LINE_PREFIX + (c || 'default'), label })),
  ...EXPORT_FORMATS.map(([k, label]) => ({ id: EXPORT_PREFIX + k, label })),
  ...Array.from({ length: MAX_RECENT }, (_, i) => ({ id: RECENT_PREFIX + i, label: `Recent ${i + 1}` })),
];

export const COMMANDS: Record<string, CommandDef> = Object.fromEntries(defs.map((d) => [d.id, d]));

export function getCommand(id: string): CommandDef {
  const def = COMMANDS[id];
  if (!def) throw new Error(`Unknown command: ${id}`);
  return def;
}

/** State the renderer reports to the menu so items enable/check correctly. */
export interface MenuState {
  enabled: Record<string, boolean>;
  checked: Record<string, boolean>;
  /** Labels for dynamic items (recent files). */
  labels?: Record<string, string>;
  /** Paths of recently opened projects, most recent first. */
  recent?: string[];
}
