// Converts the shared declarative menu tree into popup MenuEntry items for the
// in-window menu bar (browser mode) and for toolbar/context menus.

import { ADD_DIAGRAM_PREFIX, COMMANDS } from '../../shared/commands';
import { DIAGRAM_TYPES } from '../../shared/diagramTypes';
import type { MenuNode, MenuRole } from '../../shared/menu';
import { isChecked, isEnabled, runCommand } from '../app/commands';
import { formatAccelerator } from '../app/keymap';
import type { MenuEntry } from './MenuList';

// Text-editing roles map to execCommand on the focused field in browser mode.
const EDIT_ROLES: Partial<Record<MenuRole, string>> = {
  undo: 'undo', redo: 'redo', cut: 'cut', copy: 'copy', paste: 'paste', delete: 'delete', selectAll: 'selectAll',
};

export function toMenuEntries(nodes: MenuNode[]): MenuEntry[] {
  const out: MenuEntry[] = [];
  for (const n of nodes) {
    if (n.kind === 'separator') {
      if (out.length && out[out.length - 1].kind !== 'separator') out.push({ kind: 'separator' });
    } else if (n.kind === 'submenu') {
      out.push({ kind: 'submenu', label: n.label, items: toMenuEntries(n.items) });
    } else if (n.kind === 'command') {
      const def = COMMANDS[n.command];
      out.push({
        kind: 'item',
        label: n.label ?? def.label,
        accelerator: formatAccelerator(def.accelerator),
        checked: def.checkbox ? isChecked(def.id) : undefined,
        disabled: !isEnabled(def.id),
        title: def.pending,
        onSelect: () => runCommand(def.id),
      });
    } else if (EDIT_ROLES[n.role]) {
      const exec = EDIT_ROLES[n.role]!;
      out.push({
        kind: 'item',
        label: n.label,
        accelerator: formatAccelerator(n.accelerator),
        // Browsers refuse script-initiated paste; the shortcut still works.
        disabled: n.role === 'paste',
        title: n.role === 'paste' ? 'Use the keyboard shortcut to paste in the browser.' : undefined,
        onSelect: () => document.execCommand(exec),
      });
    }
  }
  if (out[out.length - 1]?.kind === 'separator') out.pop();
  return out;
}

/** "Add Diagram" entries grouped into structural and behavioural kinds. */
export function addDiagramEntries(enabled: boolean): MenuEntry[] {
  const item = (d: (typeof DIAGRAM_TYPES)[number]): MenuEntry => ({
    kind: 'item', label: d.label, icon: d.icon, disabled: !enabled,
    onSelect: () => runCommand(ADD_DIAGRAM_PREFIX + d.type),
  });
  return [
    ...DIAGRAM_TYPES.filter((d) => d.category === 'structural').map(item),
    { kind: 'separator' },
    ...DIAGRAM_TYPES.filter((d) => d.category === 'behavioral').map(item),
  ];
}
