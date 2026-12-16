// Builds the website into _site/ for GitHub Pages or Netlify:
//   _site/*.html      pages from site/*.html, with the shared parts filled in
//   _site/app/        the editor, browser version (vite --mode web)
//   _site/examples/   example projects opened with app/?example=<name>
//   node scripts/build-site.mjs
//
// The public address used in canonical links, social previews and the sitemap
// is SITE_URL if set, else Netlify's URL (set automatically on Netlify builds),
// else the GitHub Pages address. Its path (/ground-uml/ on GitHub Pages, / on
// Netlify) is also used for the 404 page's links.
//
// Page templates may contain:
//   <!--#head title="…" description="…" path="…"-->   the shared <head> contents
//   <!--#header-->  <!--#footer-->                      the shared header and footer
//   <!--#shortcuts-->                                   the keyboard shortcut tables
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { createServer } from 'vite';

const root = path.resolve(import.meta.dirname, '..');
const src = path.join(root, 'site');
const out = path.join(root, '_site');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const partial = (name) => fs.readFileSync(path.join(src, 'partials', `${name}.html`), 'utf8').replace(/\s+$/, '');
const site = new URL(process.env.SITE_URL || process.env.URL || 'https://yathar-co.github.io/ground-uml/');
if (!site.pathname.endsWith('/')) site.pathname += '/';
const siteUrl = site.href; // always ends with '/'
const base = site.pathname;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

fs.rmSync(out, { recursive: true, force: true });
execFileSync(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--mode', 'web', '--outDir', path.join(out, 'app')], { cwd: root, stdio: 'inherit' });

// Static files (everything except templates and partials).
fs.cpSync(src, out, { recursive: true, filter: (f) => !f.includes(`${path.sep}partials`) && !(f.endsWith('.html') && path.dirname(f) === src) });
fs.writeFileSync(path.join(out, '.nojekyll'), '');

// Cache-busting keys from file contents, so any CSS/JS change reaches visitors at once.
const hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(src, f))).digest('hex').slice(0, 10);
const assetKeys = { cssHash: hash('styles.css'), jsHash: hash('site.js') };

const shortcuts = await shortcutTables();
const pages = fs.readdirSync(src).filter((f) => f.endsWith('.html'));
for (const page of pages) {
  let html = fs.readFileSync(path.join(src, page), 'utf8');
  html = html.replace(/<!--#head (.*?)-->/, (_, attrs) => {
    const vars = Object.fromEntries([...attrs.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
    vars.version = pkg.version;
    Object.assign(vars, assetKeys);
    vars.site = siteUrl;
    return partial('head').replace(/\{\{(\w+)\}\}/g, (__, k) => esc(vars[k] ?? ''));
  });
  html = html.replace('<!--#header-->', partial('header')).replace('<!--#footer-->', partial('footer')).replace('<!--#shortcuts-->', shortcuts);
  html = html.replaceAll('https://yathar-co.github.io/ground-uml/', siteUrl);
  if (page === '404.html') html = html.replaceAll('/ground-uml/', base);
  const left = html.match(/<!--#\w+/);
  if (left) throw new Error(`${page}: unknown include ${left[0]}`);
  fs.writeFileSync(path.join(out, page), html);
}

fs.writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.filter((p) => p !== '404.html').map((p) => `  <url><loc>${siteUrl}${p === 'index.html' ? '' : p}</loc></url>`).join('\n')}
  <url><loc>${siteUrl}app/</loc></url>
</urlset>
`);

for (const f of ['index.html', 'features.html', 'docs.html', 'download.html', 'faq.html', '404.html', 'styles.css', 'site.js', 'assets/screenshot.jpg', 'assets/og.png', 'examples/library.mdj', 'examples/advanced.mdj', 'app/index.html', 'app/sw.js', 'app/manifest.webmanifest']) {
  if (!fs.existsSync(path.join(out, f))) throw new Error(`Website build is missing ${f}`);
}
console.log(`Website built in ${path.relative(root, out)}/ (${pages.length} pages) for ${siteUrl}`);

/** Keyboard shortcut tables from the editor's own command list (shared/commands.ts). */
async function shortcutTables() {
  const vite = await createServer({ root, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { COMMANDS } = await vite.ssrLoadModule('/shared/commands.ts');
    // Shortcuts that differ on macOS; the page shows the right one for the visitor.
    const MAC = { 'edit.redo': 'CmdOrCtrl+Shift+Z', 'edit.delete': 'Backspace', 'edit.deleteFromModel': 'CmdOrCtrl+Backspace' };
    const PC = { 'edit.redo': 'CmdOrCtrl+Y', 'edit.delete': 'Delete', 'edit.deleteFromModel': 'CmdOrCtrl+Delete' };
    const GROUPS = [['file', 'Files'], ['edit', 'Editing'], ['model', 'Model'], ['diagram', 'Diagram & view'], ['format', 'Layout'], ['tools', 'Tools'], ['window', 'Panels'], ['help', 'Help']];
    const rows = Object.values(COMMANDS).filter((c) => c.accelerator && !c.id.includes(':'));
    const tables = GROUPS.map(([prefix, title]) => {
      const cmds = rows.filter((c) => c.id.startsWith(`${prefix}.`));
      if (!cmds.length) return '';
      return `          <div class="shortcut-group spot reveal">
            <h3>${title}</h3>
            <dl>
${cmds.map((c) => `              <div><dt>${esc(c.label.replace(/…$/, ''))}</dt><dd><kbd data-key="${esc(PC[c.id] ?? c.accelerator)}" data-mac="${esc(MAC[c.id] ?? c.accelerator)}"></kbd></dd></div>`).join('\n')}
            </dl>
          </div>`;
    }).filter(Boolean);
    return `          <div class="shortcuts">\n${tables.join('\n')}\n          </div>`;
  } finally {
    await vite.close();
  }
}
