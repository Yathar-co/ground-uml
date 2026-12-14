// Small file logger for the main process. Writes to <userData>/logs/main.log
// and keeps one rotated copy, so problems on users' machines can be diagnosed
// (Help ▸ Show Logs) without a debugger.

import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { inspect } from 'node:util';

const MAX_BYTES = 1024 * 1024;

export type LogLevel = 'info' | 'warn' | 'error';

export const logDir = () => path.join(app.getPath('userData'), 'logs');
const logFile = () => path.join(logDir(), 'main.log');

function format(parts: unknown[]) {
  return parts.map((p) => (typeof p === 'string' ? p : p instanceof Error ? (p.stack ?? p.message) : inspect(p, { depth: 4 }))).join(' ');
}

export function log(level: LogLevel, ...parts: unknown[]) {
  const line = `${new Date().toISOString()} [${level}] ${format(parts)}\n`;
  (level === 'error' ? console.error : level === 'warn' ? console.warn : console.log)(line.trimEnd());
  try {
    fs.mkdirSync(logDir(), { recursive: true });
    const file = logFile();
    if (fs.existsSync(file) && fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, `${file}.1`);
    fs.appendFileSync(file, line);
  } catch {
    // Logging must never take the app down.
  }
}
