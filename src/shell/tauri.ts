// The desktop bridge on the Rust/Tauri shell (src-tauri). Every call is a Rust
// command; native events (menu clicks, files opened from the OS, close
// requests) arrive as Tauri events.

import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { COMMANDS, type MenuState } from '../../shared/commands';
import { buildMenuTemplate, type MenuNode } from '../../shared/menu';
import type { DesktopBridge, DesktopPlatform, OpenedFile, RecoveryData, SaveResult } from '../../shared/bridge';

const EVENTS = {
  command: 'grounduml://command',
  openPath: 'grounduml://open-path',
  closeRequested: 'grounduml://close-requested',
} as const;

/** The menu tree in the form the Rust side installs (see src-tauri/src/menu.rs). */
type MenuSpec =
  | { kind: 'separator' }
  | { kind: 'command'; id: string; label: string; accelerator?: string; enabled: boolean; checked?: boolean }
  | { kind: 'role'; role: string; label: string }
  | { kind: 'submenu'; label: string; items: MenuSpec[] };

function resolveMenu(nodes: MenuNode[], state: MenuState): MenuSpec[] {
  return nodes.map((node): MenuSpec => {
    switch (node.kind) {
      case 'separator':
        return { kind: 'separator' };
      case 'role':
        return { kind: 'role', role: node.role, label: node.label };
      case 'submenu':
        return { kind: 'submenu', label: node.label, items: resolveMenu(node.items, state) };
      case 'command': {
        const def = COMMANDS[node.command];
        if (!def) throw new Error(`Menu references unknown command ${node.command}`);
        return {
          kind: 'command',
          id: def.id,
          label: node.label ?? state.labels?.[def.id] ?? def.label,
          // Keys such as Delete and the arrows must keep working in text
          // fields, so those shortcuts stay with the editor's own key handling.
          accelerator: def.displayOnly ? undefined : def.accelerator,
          enabled: !def.pending && state.enabled[def.id] !== false,
          checked: def.checkbox ? !!state.checked[def.id] : undefined,
        };
      }
    }
  });
}

/** Subscribes now and returns a synchronous unsubscribe, as the bridge contract expects. */
function on<T>(event: string, handler: (payload: T) => void): () => void {
  let off: UnlistenFn | null = null;
  let cancelled = false;
  void listen<T>(event, (e) => handler(e.payload)).then((fn) => {
    if (cancelled) fn();
    else off = fn;
  });
  return () => {
    cancelled = true;
    off?.();
  };
}

function detectPlatform(): DesktopPlatform {
  const ua = navigator.userAgent;
  if (/Mac/.test(ua)) return 'darwin';
  if (/Win/.test(ua)) return 'win32';
  return 'linux';
}

/** Text-field editing for menu commands (the web view has no native Edit menu wired to it). */
async function textAction(action: string) {
  const el = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
  if (!el) return;
  const selected = () => {
    if ('selectionStart' in el && el.selectionStart !== null && el.selectionEnd !== null) return el.value.slice(el.selectionStart, el.selectionEnd);
    return window.getSelection()?.toString() ?? '';
  };
  switch (action) {
    case 'copy':
    case 'cut': {
      const text = selected();
      if (!text) return;
      await invoke('clipboard_write', { text });
      if (action === 'cut') document.execCommand('delete');
      return;
    }
    case 'paste': {
      const text = await invoke<string>('clipboard_read');
      if (text) document.execCommand('insertText', false, text);
      return;
    }
    case 'selectAll':
      if ('select' in el) el.select();
      else document.execCommand('selectAll');
      return;
    default:
      document.execCommand(action);
  }
}

export function createTauriBridge(): DesktopBridge {
  const platform = detectPlatform();
  let menuKey = '';
  return {
    isDesktop: true,
    platform,
    ready: () => void invoke('app_ready'),
    onCommand: (l) => on<string>(EVENTS.command, l),
    onOpenPath: (l) => {
      const off = on<string>(EVENTS.openPath, l);
      void invoke<string[]>('take_pending_opens').then((paths) => paths.forEach(l));
      return off;
    },
    onCloseRequested: (l) => on<null>(EVENTS.closeRequested, () => l()),
    setMenuState: (state) => {
      const spec = resolveMenu(buildMenuTemplate(platform, { recent: state.recent }), state);
      const key = JSON.stringify(spec);
      if (key === menuKey) return;
      menuKey = key;
      void invoke('set_menu', { spec });
    },
    setDocumentEdited: (edited) => void invoke('set_document_edited', { edited }),
    confirmClose: () => void invoke('confirm_close'),
    cancelClose: () => void invoke('cancel_close'),
    textAction: (action) => void textAction(action),
    getAppInfo: () => invoke('app_info'),
    openFile: (filters, title) => invoke<OpenedFile | null>('open_file', { filters, title }),
    readFile: (path) => invoke<OpenedFile>('read_file', { path }),
    saveFile: (req) => invoke<SaveResult | null>('save_file', { req }),
    exportPdf: (svg, defaultName) => invoke<SaveResult | null>('export_pdf', { svg, defaultName }),
    getRecent: () => invoke<string[]>('recent'),
    clearRecent: () => invoke('clear_recent'),
    writeRecovery: (data) => invoke('recovery_write', { data }),
    readRecovery: () => invoke<RecoveryData | null>('recovery_read'),
    clearRecovery: () => invoke('recovery_clear'),
    log: (level, message) => void invoke('write_log', { level, message }).catch(() => {}),
    showLogs: () => invoke('show_logs'),
  };
}

/** True inside the GroundUML desktop app (the Tauri runtime injects this). */
export function inTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}
