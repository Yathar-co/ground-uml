// Builds the native application menu from the shared declarative template.

import { BrowserWindow, Menu, type MenuItemConstructorOptions } from 'electron';
import { COMMANDS, type MenuState } from '../shared/commands';
import { buildMenuTemplate, type MenuNode, type Platform } from '../shared/menu';
import { IPC } from '../shared/ipc';

const EMPTY_STATE: MenuState = { enabled: {}, checked: {} };

function sendCommand(commandId: string) {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  win?.webContents.send(IPC.command, commandId);
}

function toElectron(node: MenuNode, state: MenuState): MenuItemConstructorOptions {
  switch (node.kind) {
    case 'separator':
      return { type: 'separator' };
    case 'role':
      return { role: node.role, label: node.label, ...(node.accelerator ? { accelerator: node.accelerator } : {}) };
    case 'submenu':
      return { label: node.label, submenu: node.items.map((n) => toElectron(n, state)) };
    case 'command': {
      const def = COMMANDS[node.command];
      if (!def) throw new Error(`Menu references unknown command ${node.command}`);
      const enabled = !def.pending && state.enabled[def.id] !== false;
      return {
        id: def.id,
        label: node.label ?? state.labels?.[def.id] ?? def.label,
        accelerator: def.accelerator,
        ...(def.displayOnly ? { registerAccelerator: false } : {}),
        type: def.checkbox ? 'checkbox' : 'normal',
        checked: def.checkbox ? !!state.checked[def.id] : undefined,
        enabled,
        // Checkbox items flip their own state on click; the renderer is the
        // source of truth and pushes the real state back right after.
        click: () => sendCommand(def.id),
      };
    }
  }
}

let lastStateKey = '';

export function installApplicationMenu(state: MenuState = EMPTY_STATE, dev = false) {
  const key = JSON.stringify(state);
  if (key === lastStateKey && Menu.getApplicationMenu()) return;
  lastStateKey = key;
  const template = buildMenuTemplate(process.platform as Platform, { dev, recent: state.recent }).map((n) => toElectron(n, state));
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
