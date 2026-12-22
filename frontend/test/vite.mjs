import { createServer } from 'vite';

// These tests only load SSR modules. A browser dependency scan can outlive
// the test server and race the next test on a clean checkout.
export function createTestServer() {
  return createServer({
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    logLevel: 'error',
  });
}
