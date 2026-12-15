// Declarative menu structure. The Electron main process turns it into the
// native application menu; in a plain browser (development) the renderer draws
// it as an in-window menu bar. Both read the same tree, so they never drift.

import {
  ADD_DIAGRAM_PREFIX, ALIGN_PREFIX, ALIGNMENTS, EXPORT_FORMATS, EXPORT_PREFIX, FILL_PREFIX, GRID_SIZES, GRID_SIZE_PREFIX, LINE_COLORS,
  LINE_PREFIX, RECENT_PREFIX, STYLE_COLORS,
} from './commands';
import { DIAGRAM_TYPES } from './diagramTypes';

/** Electron menu roles we use (native OS behaviour, e.g. text-field clipboard). */
export type MenuRole =
  | 'about' | 'services' | 'hide' | 'hideOthers' | 'unhide' | 'quit'
  | 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'delete' | 'selectAll'
  | 'minimize' | 'zoom' | 'togglefullscreen' | 'front' | 'toggleDevTools' | 'reload';

export type MenuNode =
  | { kind: 'separator' }
  | { kind: 'command'; command: string; label?: string }
  | { kind: 'role'; role: MenuRole; label: string; accelerator?: string }
  | { kind: 'submenu'; label: string; items: MenuNode[] };

export type Platform = 'darwin' | 'win32' | 'linux' | 'web';

const sep: MenuNode = { kind: 'separator' };
const cmd = (command: string, label?: string): MenuNode => ({ kind: 'command', command, label });
const role = (r: MenuRole, label: string, accelerator?: string): MenuNode => ({ kind: 'role', role: r, label, accelerator });

export function buildMenuTemplate(platform: Platform, opts: { dev?: boolean; recent?: string[] } = {}): MenuNode[] {
  const mac = platform === 'darwin';
  const native = platform !== 'web';

  const addDiagram: MenuNode = {
    kind: 'submenu',
    label: 'Add Diagram',
    items: [
      ...DIAGRAM_TYPES.filter((d) => d.category === 'structural').map((d) => cmd(ADD_DIAGRAM_PREFIX + d.type)),
      sep,
      ...DIAGRAM_TYPES.filter((d) => d.category === 'behavioral').map((d) => cmd(ADD_DIAGRAM_PREFIX + d.type)),
    ],
  };

  const menus: MenuNode[] = [];

  if (mac) {
    menus.push({
      kind: 'submenu',
      label: 'GroundUML',
      items: [
        cmd('help.about'), sep,
        role('services', 'Services'), sep,
        role('hide', 'Hide GroundUML'), role('hideOthers', 'Hide Others'), role('unhide', 'Show All'), sep,
        role('quit', 'Quit GroundUML'),
      ],
    });
  }

  menus.push({
    kind: 'submenu',
    label: 'File',
    items: [
      cmd('file.newProject'), cmd('file.openProject'),
      {
        kind: 'submenu',
        label: 'Open Recent',
        items: [
          ...(opts.recent ?? []).map((path, i) => cmd(RECENT_PREFIX + i, path)),
          ...(opts.recent?.length ? [sep] : []),
          cmd('file.clearRecent'),
        ],
      },
      sep,
      cmd('file.save'), cmd('file.saveAs'), sep,
      cmd('file.import'),
      { kind: 'submenu', label: 'Export', items: EXPORT_FORMATS.map(([k]) => cmd(EXPORT_PREFIX + k)) },
      sep,
      cmd('file.closeProject'),
      ...(native && !mac ? [sep, role('quit', 'Exit', 'Ctrl+Q')] : []),
    ],
  });

  // Edit commands act on the diagram; while a text field has focus they
  // perform the native text action instead (see textAction in commands.ts).
  menus.push({
    kind: 'submenu',
    label: 'Edit',
    items: [
      cmd('edit.undo'), cmd('edit.redo'), sep,
      cmd('edit.cut'), cmd('edit.copy'), cmd('edit.paste'), cmd('edit.duplicate'), sep,
      cmd('edit.delete'), cmd('edit.deleteFromModel'), sep,
      cmd('edit.selectAll'),
    ],
  });

  menus.push({
    kind: 'submenu',
    label: 'Format',
    items: [
      { kind: 'submenu', label: 'Fill Color', items: STYLE_COLORS.map(([c]) => cmd(FILL_PREFIX + (c || 'default'))) },
      { kind: 'submenu', label: 'Line Color', items: LINE_COLORS.map(([c]) => cmd(LINE_PREFIX + (c || 'default'))) },
      { kind: 'submenu', label: 'Line Style', items: [cmd('format.lineRectilinear'), cmd('format.lineOblique')] },
      cmd('format.resetStyle'), sep,
      cmd('format.showVisibility'), cmd('format.suppressAttributes'), cmd('format.suppressOperations'), sep,
      { kind: 'submenu', label: 'Align', items: [...ALIGNMENTS.slice(0, 3).map(([k]) => cmd(ALIGN_PREFIX + k)), sep, ...ALIGNMENTS.slice(3).map(([k]) => cmd(ALIGN_PREFIX + k)), sep, cmd('format.distributeH'), cmd('format.distributeV')] },
      { kind: 'submenu', label: 'Make Same Size', items: [cmd('format.sameWidth'), cmd('format.sameHeight'), cmd('format.sameSize')] },
      cmd('format.bringToFront'), cmd('format.sendToBack'), sep,
      cmd('format.showGrid'), cmd('format.snapToGrid'),
      { kind: 'submenu', label: 'Grid Size', items: GRID_SIZES.map((n) => cmd(GRID_SIZE_PREFIX + n)) },
    ],
  });

  menus.push({
    kind: 'submenu',
    label: 'Model',
    items: [
      addDiagram, sep,
      cmd('model.addAttribute'), cmd('model.addOperation'), cmd('model.addLiteral'), cmd('model.addSlot'), cmd('model.addOperand'), sep,
      cmd('model.showInDiagram'), sep,
      cmd('model.rename'), cmd('model.delete'),
    ],
  });

  menus.push({
    kind: 'submenu',
    label: 'Diagram',
    items: [
      cmd('diagram.zoomIn'), cmd('diagram.zoomOut'), cmd('diagram.zoomReset'), cmd('diagram.zoomFit'), cmd('diagram.scrollToOrigin'), sep,
      cmd('diagram.nextTab'), cmd('diagram.prevTab'), sep,
      cmd('diagram.rename'), cmd('diagram.closeTab'),
    ],
  });

  menus.push({
    kind: 'submenu',
    label: 'Tools',
    items: [cmd('tools.select'), cmd('tools.hand'), sep, cmd('tools.validate'), cmd('tools.clearOutput')],
  });

  menus.push({
    kind: 'submenu',
    label: 'Window',
    items: [
      cmd('window.toggleExplorer'), cmd('window.toggleToolbox'), cmd('window.toggleInspector'),
      cmd('window.toggleBottomPanel'), cmd('window.toggleStatusBar'), sep,
      cmd('window.resetLayout'),
      ...(native
        ? [
            sep,
            role('minimize', 'Minimize', 'CmdOrCtrl+M'),
            ...(mac ? [role('zoom', 'Zoom')] : []),
            role('togglefullscreen', 'Toggle Full Screen', mac ? 'Ctrl+Cmd+F' : 'F11'),
            ...(opts.dev ? [sep, role('reload', 'Reload', 'CmdOrCtrl+R'), role('toggleDevTools', 'Toggle Developer Tools', 'Alt+CmdOrCtrl+I')] : []),
            ...(mac ? [sep, role('front', 'Bring All to Front')] : []),
          ]
        : []),
    ],
  });

  menus.push({
    kind: 'submenu',
    label: 'Help',
    items: [cmd('help.shortcuts'), ...(platform === 'web' ? [sep, cmd('help.download')] : [sep, cmd('help.showLogs')]), ...(mac ? [] : [sep, cmd('help.about')])],
  });

  return menus;
}

/** Every command id referenced anywhere in a menu tree. */
export function collectMenuCommands(nodes: MenuNode[]): string[] {
  const out: string[] = [];
  const walk = (list: MenuNode[]) => {
    for (const n of list) {
      if (n.kind === 'command') out.push(n.command);
      else if (n.kind === 'submenu') walk(n.items);
    }
  };
  walk(nodes);
  return out;
}
