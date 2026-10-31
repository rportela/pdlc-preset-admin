import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';

// PDLC-59: the same scenarios against the URL of any implementation of kit/reference-app.
const url = process.env.REFERENCE_APP_URL?.trim();
if (!url) {
  process.stderr.write('REFERENCE_APP_URL is required\n');
  process.exit(1);
}

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  // The scenarios share one list of items; none creates items between two responses it compares.
  workers: 1,
  fullyParallel: false,
  // Playwright resolves relative paths from this folder; the report path is relative to where the command runs.
  reporter: [['list'], ['junit', { outputFile: resolve(process.cwd(), process.env.REFERENCE_APP_REPORT || 'reference-app-junit.xml') }]],
  use: { baseURL: url, browserName: 'chromium' },
});
