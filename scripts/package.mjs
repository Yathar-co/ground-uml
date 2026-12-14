// Packages GroundUML with electron-builder: `node scripts/package.mjs [--mac|--win|--linux] [more builder args]`.
//
// macOS: when no Developer ID certificate is available, the app is ad-hoc
// signed instead of left unsigned. Flipping Electron's security fuses edits the
// binary, and an Apple-silicon Mac refuses to start a binary whose signature
// no longer matches, so "unsigned" would mean "does not launch".
import { execFileSync, spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const forMac = args.includes('--mac') || (!args.some((a) => ['--win', '--linux'].includes(a)) && process.platform === 'darwin');

function hasDeveloperId() {
  if (process.env.CSC_LINK || process.env.CSC_NAME) return true;
  if (process.platform !== 'darwin' || process.env.CSC_IDENTITY_AUTO_DISCOVERY === 'false') return false;
  try {
    return execFileSync('security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' }).includes('Developer ID Application');
  } catch {
    return false;
  }
}

const extra = [];
if (forMac && !hasDeveloperId()) {
  console.log('No Developer ID certificate found: the macOS app will be ad-hoc signed (runs on this Mac; not notarized).');
  extra.push('--config.mac.identity=-', '--config.mac.hardenedRuntime=false');
}

const r = spawnSync('npx', ['electron-builder', ...args, ...extra], { stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(r.status ?? 1);
