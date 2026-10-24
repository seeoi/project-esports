// Electron 45+ no longer downloads its binary on install, so do it here.
// CI sets ELECTRON_SKIP_BINARY_DOWNLOAD=1 because checks don't need it.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const installer = 'node_modules/electron/install.js';
if (process.env.ELECTRON_SKIP_BINARY_DOWNLOAD === '1') {
  console.log('[install-electron] skipped (ELECTRON_SKIP_BINARY_DOWNLOAD=1)');
} else if (existsSync(installer)) {
  execFileSync(process.execPath, [installer], { stdio: 'inherit' });
}
