// Contract between the editor (web view) and the native shell (Rust, see
// src-tauri). The editor only talks to the shell through this interface.

import type { MenuState } from './commands';

export interface AppInfo {
  name: string;
  version: string;
  platform: string;
  arch: string;
  /** Versions of the native shell and the system web view. */
  versions: { tauri?: string; webview?: string };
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

export type DesktopPlatform = 'darwin' | 'win32' | 'linux';

export interface DesktopBridge {
  readonly isDesktop: true;
  readonly platform: DesktopPlatform;
  /** The first frame is drawn: the shell shows the window. */
  ready(): void;
  onCommand(listener: (commandId: string) => void): () => void;
  /** Files opened through the OS (Finder, Explorer, command line), including any that arrived before the call. */
  onOpenPath(listener: (path: string) => void): () => void;
  onCloseRequested(listener: () => void): () => void;
  setMenuState(state: MenuState): void;
  setDocumentEdited(edited: boolean): void;
  /** Close (or quit) after the unsaved-changes prompt was answered. */
  confirmClose(): void;
  /** The unsaved-changes prompt was cancelled. */
  cancelClose(): void;
  /** A native text-editing action (copy, paste, …) on the focused text field. */
  textAction(action: string): void;
  getAppInfo(): Promise<AppInfo>;
  /** Shows an Open dialog and reads the chosen file. */
  openFile(filters: FileFilter[], title?: string): Promise<OpenedFile | null>;
  readFile(path: string): Promise<OpenedFile>;
  /** Writes atomically; shows a Save dialog when no path is given. Null when cancelled. */
  saveFile(req: SaveRequest): Promise<SaveResult | null>;
  /** Converts standalone SVG markup to a PDF page and saves it. */
  exportPdf(svg: string, defaultName: string): Promise<SaveResult | null>;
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
