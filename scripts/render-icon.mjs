// Renders build/icon.svg to build/icon.png (1024×1024, transparent) with
// WebKit, then `npm run icons` makes every platform's icon set from it.
//   node scripts/render-icon.mjs
import { webkit } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(import.meta.dirname, '..', 'build');
const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');
const browser = await webkit.launch();
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
await page.screenshot({ path: path.join(dir, 'icon.png'), omitBackground: true, clip: { x: 0, y: 0, width: 1024, height: 1024 } });
await browser.close();
console.log('build/icon.png written');
