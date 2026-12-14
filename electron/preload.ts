// Preload: exposes a narrow, typed bridge to the renderer. The renderer never
// gets direct access to Node or ipcRenderer.

import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC, type DesktopBridge } from '../shared/ipc';

function listen<T>(channel: string, listener: (value: T) => void) {
  const handler = (_e: IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => { ipcRenderer.removeListener(channel, handler); };
}

const bridge: DesktopBridge = {
  isDesktop: true,
  platform: process.platform,
  onCommand: (l) => listen(IPC.command, l),
  onOpenPath: (l) => listen(IPC.openPath, l),
  onCloseRequested: (l) => listen(IPC.closeRequested, () => l()),
  setMenuState: (state) => ipcRenderer.send(IPC.menuState, state),
  setDocumentEdited: (edited) => ipcRenderer.send(IPC.documentEdited, edited),
  confirmClose: () => ipcRenderer.send(IPC.confirmClose),
  textAction: (action) => ipcRenderer.send(IPC.textAction, action),
  getAppInfo: () => ipcRenderer.invoke(IPC.appInfo),
  openFile: (filters, title) => ipcRenderer.invoke(IPC.openDialog, filters, title),
  readFile: (path) => ipcRenderer.invoke(IPC.readFile, path),
  saveFile: (req) => ipcRenderer.invoke(IPC.saveFile, req),
  exportPdf: (svg, width, height, defaultName) => ipcRenderer.invoke(IPC.exportPdf, svg, width, height, defaultName),
  getRecent: () => ipcRenderer.invoke(IPC.recent),
  clearRecent: () => ipcRenderer.invoke(IPC.clearRecent),
  writeRecovery: (data) => ipcRenderer.invoke(IPC.recoveryWrite, data),
  readRecovery: () => ipcRenderer.invoke(IPC.recoveryRead),
  clearRecovery: () => ipcRenderer.invoke(IPC.recoveryClear),
  log: (level, message) => ipcRenderer.send(IPC.log, level, message),
  showLogs: () => ipcRenderer.invoke(IPC.showLogs),
};

contextBridge.exposeInMainWorld('groundUML', bridge);
