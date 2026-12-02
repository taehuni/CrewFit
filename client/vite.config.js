import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildServiceWorker, cacheableAssets, PWA_SHELL } from './src/shared/pwaWorker.js';

// Emits /sw.js for production builds only, with this build's hashed assets as
// the cache allowlist. The version changes whenever assets or shell files change,
// so browsers detect an update and old caches are removed on activation.
function crewfitPwa() {
  let publicDir = '';
  return {
    name: 'crewfit-pwa',
    apply: 'build',
    configResolved(config) { publicDir = config.publicDir; },
    generateBundle(_options, bundle) {
      const assets = cacheableAssets(Object.keys(bundle));
      const hash = createHash('sha256').update(JSON.stringify(assets)).update(buildServiceWorker({ version: 'template', assets }));
      for (const path of PWA_SHELL) {
        try { hash.update(readFileSync(join(publicDir, path))); }
        catch { this.error(`PWA shell file is missing: public${path}`); }
      }
      const version = hash.digest('hex').slice(0, 16);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: buildServiceWorker({ version, assets }) });
    },
  };
}

// /api 요청은 개발 중 Express(4000)로 프록시.
export default defineConfig({
  plugins: [react(), crewfitPwa()],
  server: {
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
});
