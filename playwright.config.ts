import { defineConfig, devices } from '@playwright/test';

const viewport = { width: 1440, height: 900 };

/** Point the suite at an already running server instead, e.g. the Vite dev server: E2E_BASE_URL=http://127.0.0.1:5173 */
const external = process.env.E2E_BASE_URL;

/**
 * End-to-end tests run against the production build served by `wrangler dev`, which applies apps/web/public/_headers,
 * so the CSP is exercised too (as in postcard-fronts). `npm run e2e` builds first. Port 8788, so the sibling's 8787
 * can run at the same time.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: external ?? 'http://127.0.0.1:8788',
    acceptDownloads: true,
    viewport,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport }, grep: /@smoke/ },
    // on Linux a headless Firefox has no WebGL, which the 3D view needs: there it opens a window (CI: under xvfb)
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport, headless: process.platform !== 'linux' }, grep: /@smoke/ },
  ],
  webServer: external
    ? undefined
    : {
        command: 'npx wrangler dev --port 8788 --ip 127.0.0.1',
        url: 'http://127.0.0.1:8788',
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        env: { WRANGLER_SEND_METRICS: 'false' },
      },
});
