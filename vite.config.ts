import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Generates sw.js at build time with a precache list of every built file,
 * so the app keeps working with no signal once it has been opened once.
 * (A packaged native app won't need this: its files ship inside the app.)
 */
function offlineServiceWorker(): Plugin {
  const publicFiles = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      return statSync(p).isDirectory() ? publicFiles(p) : [relative('public', p)];
    });

  return {
    name: 'lightwall-offline-sw',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = [
        './',
        'index.html',
        ...Object.keys(bundle).filter((f) => f !== 'index.html').filter((f) => !f.endsWith('.map')),
        ...publicFiles('public'),
      ].map((f) => (f === './' ? f : './' + f.replace(/\\/g, '/')));
      const version = createHash('sha1').update(files.join('|')).digest('hex').slice(0, 10);
      const source = `// generated at build time
const CACHE = 'lightwall-${version}';
const FILES = ${JSON.stringify(files)};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
// Cache first, refresh in the background: at a venue with bad signal the
// page opens instantly from the cache instead of hanging on the network.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const key = req.mode === 'navigate' ? './' : req;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(key, { ignoreSearch: true });
      const fresh = fetch(req).then((res) => {
        if (res.ok && req.mode !== 'navigate') cache.put(req, res.clone());
        return res;
      });
      if (hit) { fresh.catch(() => {}); return hit; }
      return fresh;
    })
  );
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  // Relative paths: works from any folder on a web host and inside a
  // Capacitor (native app) web view without changes.
  base: './',
  plugins: [offlineServiceWorker()],
  build: { target: 'es2020' },
  test: { include: ['tests/**/*.test.ts'] },
});
