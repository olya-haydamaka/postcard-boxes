import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

/**
 * The README's screenshots (`npm run screenshots`): e2e/screenshots.ts against the same production build and server
 * as the end-to-end tests, in Chromium at twice the pixel density. Run it after a change the pictures show.
 */
export default defineConfig({
  ...base,
  testMatch: 'screenshots.ts',
  retries: 0,
  projects: [{ name: 'screenshots', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 } }],
});
