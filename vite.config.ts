import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import pkg from './package.json' with { type: 'json' };

// Strict Content-Security-Policy for packaged builds. In development the React
// Fast Refresh preamble is an inline script, so the policy is only injected on build.
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:";
function cspPlugin(): Plugin {
  return {
    name: 'grounduml-csp',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  };
}

// Renderer build. The Electron main/preload processes are bundled separately
// by scripts/build-electron.mjs (esbuild), so Vite only sees the UI.
export default defineConfig({
  plugins: [react(), cspPlugin()],
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: 5183, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: true },
});
