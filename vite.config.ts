import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };

// Editor UI build. The native shell is the Rust crate in src-tauri, which
// also sets the Content-Security-Policy (src-tauri/tauri.conf.json).
export default defineConfig({
  plugins: [react()],
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: 5183, strictPort: true },
  // Tauri's dev server expects a fixed port and clear terminal output.
  clearScreen: false,
  build: { outDir: 'dist', emptyOutDir: true },
});
