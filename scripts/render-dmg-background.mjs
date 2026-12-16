// Renders build/dmg-background.svg into the macOS install window background:
// build/dmg-background.png (660x400) and build/dmg-background@2x.png, combined
// into build/dmg-background.tiff so Retina screens get the sharp version.
//   node scripts/render-dmg-background.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { webkit } from 'playwright-core';

const dir = path.resolve(import.meta.dirname, '..', 'build');
const svg = fs.readFileSync(path.join(dir, 'dmg-background.svg'), 'utf8');
const browser = await webkit.launch();
for (const scale of [1, 2]) {
  const page = await browser.newPage({ viewport: { width: 660, height: 400 }, deviceScaleFactor: scale });
  await page.setContent(`<body style="margin:0;background:#0f0f0e">${svg}</body>`);
  await page.evaluate(() => globalThis.document.fonts.ready);
  const name = scale === 1 ? 'dmg-background.png' : 'dmg-background@2x.png';
  await page.screenshot({ path: path.join(dir, name), clip: { x: 0, y: 0, width: 660, height: 400 } });
  await page.close();
}
await browser.close();
if (process.platform === 'darwin') {
  execFileSync('tiffutil', ['-cathidpicheck', path.join(dir, 'dmg-background.png'), path.join(dir, 'dmg-background@2x.png'), '-out', path.join(dir, 'dmg-background.tiff')], { stdio: 'ignore' });
}
console.log('build/dmg-background.{png,@2x.png,tiff} written');
