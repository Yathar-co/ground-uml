// Keyboard shortcuts.
//
// In Electron, the native menu owns all accelerators (they appear in the menu
// and fire even when it is closed), so this module only handles keys that are
// not menu items (tool letters, Escape). In a plain browser it also matches
// the menu accelerators itself.

import { COMMANDS } from '../../shared/commands';
import { isDesktop, isMacLike } from '../shell/bridge';
import { useWorkspace } from '../store/workspaceStore';
import { runCommand } from './commands';
import { isTextEditingTarget } from './textFocus';
import { nudgeSelection } from './editing';

/** Focus is in a list/tree that uses the arrow keys itself. */
function isInsideTree(target: EventTarget | null): boolean {
  return !!(target as HTMLElement | null)?.closest?.('[role="tree"], [role="menu"], [role="listbox"], select, button');
}

interface ParsedAccel { code: string; primary: boolean; ctrl: boolean; meta: boolean; alt: boolean; shift: boolean }

const KEY_CODES: Record<string, string> = {
  '=': 'Equal', '+': 'Equal', '-': 'Minus', "'": 'Quote', '/': 'Slash', ',': 'Comma', '.': 'Period',
  Tab: 'Tab', Delete: 'Delete', Backspace: 'Backspace', Escape: 'Escape', Space: 'Space', Enter: 'Enter',
};

export function parseAccelerator(accel: string): ParsedAccel {
  // "CmdOrCtrl+Shift+=" — the key itself may be "+" so split carefully.
  const parts = accel.split(/\+(?!$)/);
  const key = parts.pop()!;
  const mods = new Set(parts.map((p) => p.toLowerCase()));
  let code = KEY_CODES[key] ?? key;
  if (/^[A-Za-z]$/.test(key)) code = `Key${key.toUpperCase()}`;
  else if (/^\d$/.test(key)) code = `Digit${key}`;
  return {
    code,
    primary: mods.has('cmdorctrl') || mods.has('commandorcontrol'),
    ctrl: mods.has('ctrl') || mods.has('control'),
    meta: mods.has('cmd') || mods.has('command') || mods.has('meta'),
    alt: mods.has('alt') || mods.has('option'),
    shift: mods.has('shift'),
  };
}

export function matchesAccelerator(e: KeyboardEvent, accel: string, mac = isMacLike): boolean {
  const a = parseAccelerator(accel);
  const wantMeta = a.meta || (a.primary && mac);
  const wantCtrl = a.ctrl || (a.primary && !mac);
  return e.code === a.code && e.metaKey === wantMeta && e.ctrlKey === wantCtrl && e.altKey === a.alt && e.shiftKey === a.shift;
}

/** Human-readable accelerator: "⇧⌘S" on macOS, "Ctrl+Shift+S" elsewhere. */
export function formatAccelerator(accel: string | undefined, mac = isMacLike): string {
  if (!accel) return '';
  const parts = accel.split(/\+(?!$)/);
  const key = parts.pop()!;
  const mods = parts.map((p) => p.toLowerCase());
  const has = (...names: string[]) => names.some((n) => mods.includes(n));
  const primary = has('cmdorctrl', 'commandorcontrol');
  if (mac) {
    return (
      (has('ctrl', 'control') ? '⌃' : '') + (has('alt', 'option') ? '⌥' : '') + (has('shift') ? '⇧' : '') +
      (has('cmd', 'command', 'meta') || primary ? '⌘' : '') + (key === 'Tab' ? '⇥' : key.toUpperCase())
    );
  }
  const out: string[] = [];
  if (has('ctrl', 'control') || primary) out.push('Ctrl');
  if (has('alt', 'option')) out.push('Alt');
  if (has('shift')) out.push('Shift');
  out.push(key.length === 1 ? key.toUpperCase() : key);
  return out.join('+');
}

export { isTextEditingTarget };

/** Single-key shortcuts that are not menu items. Shown in the shortcut reference. */
export const PLAIN_SHORTCUTS: { keys: string; label: string }[] = [
  { keys: 'V', label: 'Selection tool' },
  { keys: 'H', label: 'Hand (pan) tool' },
  { keys: 'Esc', label: 'Cancel / return to Selection tool' },
  { keys: 'Space + drag', label: 'Pan the canvas' },
  { keys: 'Middle-drag', label: 'Pan the canvas' },
  { keys: 'Scroll / two-finger swipe', label: 'Pan the canvas' },
  { keys: `${isMacLike ? '⌘' : 'Ctrl'} + scroll / pinch`, label: 'Zoom around the pointer' },
  { keys: 'Double-click tool', label: 'Keep tool active after use' },
  { keys: 'Double-click shape', label: 'Edit name, attribute or note text in place' },
  { keys: 'Enter', label: 'Edit the selected shape in place' },
  { keys: 'Arrow keys', label: 'Nudge selection (Shift: 10 px)' },
  { keys: 'Shift / ⌘ + click', label: 'Add to or remove from selection' },
  { keys: 'Drag on empty canvas', label: 'Marquee selection' },
];

export function installKeyboard(): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing) return;
    const editing = isTextEditingTarget(e.target);

    if (useWorkspace.getState().dialog) return; // dialogs handle their own keys

    // Accelerators the OS menu does not own (all of them in a browser).
    for (const def of Object.values(COMMANDS)) {
      if (isDesktop && !def.displayOnly) continue;
      if (!def.accelerator || !matchesAccelerator(e, def.accelerator)) continue;
      // Plain keys like F2 and Delete belong to text fields while typing.
      const hasModifier = e.metaKey || e.ctrlKey || e.altKey;
      if (editing && (!hasModifier || def.displayOnly)) return;
      e.preventDefault();
      runCommand(def.id);
      return;
    }

    // Delete and Backspace both delete, on every platform (laptop keyboards
    // often have only one of them). With Cmd/Ctrl they delete from the model.
    if (!editing && (e.key === 'Delete' || e.key === 'Backspace') && !e.altKey && !e.shiftKey && !isInsideTree(e.target)) {
      e.preventDefault();
      runCommand(e.metaKey || e.ctrlKey ? 'edit.deleteFromModel' : 'edit.delete');
      return;
    }

    if (editing || e.metaKey || e.ctrlKey || e.altKey) return;
    const ws = useWorkspace.getState();
    if (e.key === 'Escape') {
      if (ws.activeTool !== 'select') ws.setTool('select');
      else if (ws.selectedViews.length) ws.selectViews([], ws.activeDiagramId ? [ws.activeDiagramId] : []);
      return;
    }
    if (!ws.activeDiagramId) return;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (arrows[e.key] && ws.selectedViews.length && !isInsideTree(e.target)) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      nudgeSelection(arrows[e.key][0] * step, arrows[e.key][1] * step);
      return;
    }
    if (e.key === 'Enter' && ws.selectedViews.length === 1 && !isInsideTree(e.target)) {
      e.preventDefault();
      runCommand('model.rename');
      return;
    }
    if (e.key === 'v' || e.key === 'V') ws.setTool('select');
    else if (e.key === 'h' || e.key === 'H') ws.setTool('hand');
  };
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
