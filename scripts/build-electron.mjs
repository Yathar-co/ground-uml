// Bundles the Electron main and preload processes (TypeScript -> CommonJS).
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';

export async function buildElectron({ dev = false } = {}) {
  const common = {
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
    sourcemap: dev ? 'inline' : false,
    logLevel: 'warning',
    define: { 'process.env.GROUNDUML_DEV': JSON.stringify(dev ? '1' : '') },
  };
  await Promise.all([
    build({ ...common, entryPoints: ['electron/main.ts'], outfile: 'dist-electron/main.cjs' }),
    build({ ...common, entryPoints: ['electron/preload.ts'], outfile: 'dist-electron/preload.cjs' }),
  ]);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await buildElectron();
  console.log('Electron main/preload bundled to dist-electron/');
}
