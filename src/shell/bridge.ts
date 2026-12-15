// Access to the desktop shell. In the desktop app the Rust (Tauri) shell
// provides it; in a plain browser (dev:web) there is none, the UI still runs,
// and the menu bar is drawn inside the window instead.

import type { AppInfo, DesktopBridge } from '../../shared/bridge';
import type { Platform } from '../../shared/menu';
import { createTauriBridge, inTauri } from './tauri';

export const desktop: DesktopBridge | null = inTauri() ? createTauriBridge() : null;
export const isDesktop = !!desktop;

function detectWebMac(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
}

/** Platform for menu construction. 'web' means: draw the menu bar in-window. */
export const menuPlatform: Platform = desktop ? (desktop.platform as Platform) : 'web';

/** Whether the primary modifier is Command (macOS) rather than Control. */
export const isMacLike = desktop ? desktop.platform === 'darwin' : detectWebMac();

export async function getAppInfo(): Promise<AppInfo> {
  if (desktop) return desktop.getAppInfo();
  return {
    name: 'GroundUML',
    version: __APP_VERSION__,
    platform: 'web',
    arch: '',
    versions: {},
  };
}

/** Sends an unexpected error to the desktop app's log file (Help ▸ Show Log Files). */
export function reportError(context: string, error: unknown, extra?: string) {
  const text = error instanceof Error ? (error.stack ?? error.message) : String(error);
  desktop?.log('error', `${context}: ${text}${extra ? `\n${extra}` : ''}`);
}

if (typeof window !== 'undefined' && desktop) {
  window.addEventListener('error', (e) => reportError('Uncaught error', e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => reportError('Unhandled rejection', e.reason));
}
