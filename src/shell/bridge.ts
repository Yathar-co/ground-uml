// Access to the desktop shell. In Electron the preload script provides
// `window.groundUML`; in a plain browser (dev:web) a minimal shim is used so the
// UI still runs, with the menu bar drawn inside the window instead.

import type { AppInfo, DesktopBridge } from '../../shared/ipc';
import type { Platform } from '../../shared/menu';

declare global {
  interface Window { groundUML?: DesktopBridge }
}

export const desktop: DesktopBridge | null = typeof window !== 'undefined' ? window.groundUML ?? null : null;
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
    versions: { electron: '—', chrome: navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1] ?? '—', node: '—' },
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
