// IPC contract between the Electron main process and the renderer.
// The preload script exposes `window.groundUML` implementing `DesktopBridge`.

import type { MenuState } from './commands';

export const IPC = {
  /** main -> renderer: a menu item (or OS-level action) triggered a command. */
  command: 'grounduml:command',
  /** main -> renderer: open this file (Finder double-click, argv, second instance). */
  openPath: 'grounduml:open-path',
  /** main -> renderer: the window wants to close; the renderer decides. */
  closeRequested: 'grounduml:close-requested',
  /** renderer -> main: enabled/checked state for menu items. */
  menuState: 'grounduml:menu-state',
  /** renderer -> main: marks the document as edited (macOS close-button dot). */
  documentEdited: 'grounduml:document-edited',
  /** renderer -> main: proceed with closing the window. */
  confirmClose: 'grounduml:confirm-close',
  /** renderer -> main: native text-editing action on the focused field. */
  textAction: 'grounduml:text-action',
  /** renderer -> main (invoke): application/runtime information. */
  appInfo: 'grounduml:app-info',
  openDialog: 'grounduml:open-dialog',
  readFile: 'grounduml:read-file',
  saveFile: 'grounduml:save-file',
  exportPdf: 'grounduml:export-pdf',
  recent: 'grounduml:recent',
  clearRecent: 'grounduml:clear-recent',
  recoveryWrite: 'grounduml:recovery-write',
  recoveryRead: 'grounduml:recovery-read',
  recoveryClear: 'grounduml:recovery-clear',
  /** renderer -> main: write a line to the app log. */
  log: 'grounduml:log',
  showLogs: 'grounduml:show-logs',
} as const;

export interface AppInfo {
  name: string;
  version: string;
  platform: string;
  arch: string;
  versions: { electron: string; chrome: string; node: string };
}

export interface FileFilter { name: string; extensions: string[] }

export interface OpenedFile { path: string; content: string }

export interface SaveRequest {
  /** Write here without asking; null shows a Save dialog. */
  path: string | null;
  defaultName: string;
  filters: FileFilter[];
  /** Text content, or base64 when `base64` is set. */
  content: string;
  base64?: boolean;
  /** Remember the file in Open Recent. */
  remember?: boolean;
}

export interface SaveResult { path: string }

export interface RecoveryData { content: string; filePath: string | null; savedAt: number; name: string }

export interface DesktopBridge {
  readonly isDesktop: true;
  readonly platform: NodeJS.Platform;
  onCommand(listener: (commandId: string) => void): () => void;
  onOpenPath(listener: (path: string) => void): () => void;
  onCloseRequested(listener: () => void): () => void;
  setMenuState(state: MenuState): void;
  setDocumentEdited(edited: boolean): void;
  confirmClose(): void;
  textAction(action: string): void;
  getAppInfo(): Promise<AppInfo>;
  /** Shows an Open dialog and reads the chosen file. */
  openFile(filters: FileFilter[], title?: string): Promise<OpenedFile | null>;
  readFile(path: string): Promise<OpenedFile>;
  /** Writes atomically; shows a Save dialog when no path is given. Null when cancelled. */
  saveFile(req: SaveRequest): Promise<SaveResult | null>;
  /** Renders standalone SVG markup to a PDF page and saves it. */
  exportPdf(svg: string, width: number, height: number, defaultName: string): Promise<SaveResult | null>;
  getRecent(): Promise<string[]>;
  clearRecent(): Promise<void>;
  writeRecovery(data: RecoveryData): Promise<void>;
  readRecovery(): Promise<RecoveryData | null>;
  clearRecovery(): Promise<void>;
  /** Appends to the app's log file (for diagnosing problems on users' machines). */
  log(level: 'info' | 'warn' | 'error', message: string): void;
  /** Opens the folder that holds the log files. */
  showLogs(): Promise<void>;
}
