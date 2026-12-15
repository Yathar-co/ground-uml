// Renders the website's pictures from the real editor:
//   site/assets/screenshot.jpg  the editor with the example project open
//   site/assets/og.png          1200×630 preview for links shared on social sites
//   node scripts/render-site-images.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root = path.resolve(import.meta.dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grounduml-site-'));
execFileSync(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--mode', 'web', '--outDir', path.join(tmp, 'app'), '--logLevel', 'error'], { cwd: root, stdio: 'inherit' });
fs.cpSync(path.join(root, 'site', 'examples'), path.join(tmp, 'examples'), { recursive: true });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.mdj': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(tmp, path.normalize(p));
  if (!file.startsWith(tmp) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const assets = path.join(root, 'site', 'assets');
fs.mkdirSync(assets, { recursive: true });

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36' });
  await page.goto(`${base}/app/?example=library`);
  await page.waitForSelector('svg.canvas .canvas-bg');
  await page.waitForTimeout(400);
  // More room for the diagram: hide the Output panel, then fit the diagram to the view.
  await page.keyboard.press('Alt+Meta+4');
  await page.waitForTimeout(200);
  await page.keyboard.press('Meta+9');
  await page.waitForTimeout(400);
  // Select the abstract class so the Properties panel has something to show.
  const label = page.locator('svg.canvas text', { hasText: /^LibraryItem$/ }).first();
  await label.click();
  await page.mouse.move(1000, 860);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(assets, 'screenshot.jpg'), type: 'jpeg', quality: 78 });

  // Social preview: the screenshot under the name and a one-line pitch.
  const shot = fs.readFileSync(path.join(assets, 'screenshot.jpg')).toString('base64');
  const icon = fs.readFileSync(path.join(root, 'build', 'icon.svg'), 'utf8');
  const og = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await og.setContent(`<html><body style="margin:0;width:1200px;height:630px;overflow:hidden;background:#0d0d0c;font-family:-apple-system,'Helvetica Neue',Arial,sans-serif;color:#f1efe8">
    <div style="position:absolute;inset:0;background-image:linear-gradient(#ffffff0c 1px,transparent 1px),linear-gradient(90deg,#ffffff0c 1px,transparent 1px);background-size:40px 40px"></div>
    <div style="position:absolute;left:64px;top:62px;display:flex;align-items:center;gap:18px">
      <div style="width:84px;height:84px">${icon.replace('<svg ', '<svg width="84" height="84" ')}</div>
      <div style="font-size:52px;font-weight:750;letter-spacing:-1.5px">GroundUML</div>
    </div>
    <div style="position:absolute;left:66px;top:168px;font-size:32px;color:#a9a69d;letter-spacing:-.3px">A fast, free UML editor that <i style="font-family:Iowan Old Style,Palatino,Georgia,serif;color:#f5b83d">keeps up with you.</i></div>
    <img src="data:image/jpeg;base64,${shot}" style="position:absolute;left:64px;top:250px;width:1072px;border-radius:14px;border:1px solid #ffffff26;box-shadow:0 30px 80px #000">
  </body></html>`);
  await og.screenshot({ path: path.join(assets, 'og.png') });
} finally {
  await browser.close();
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
for (const f of ['screenshot.jpg', 'og.png']) console.log(`site/assets/${f}: ${(fs.statSync(path.join(assets, f)).size / 1024).toFixed(0)} KB`);
