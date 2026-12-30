import { defineConfig, devices } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// The tests run their own API and UI on ports of their own, so they always
// exercise the checked-out code (the API does not reload on change) and never
// touch the dev servers on 3000 and 5173.
const API_PORT = process.env.AVE_TEST_API_PORT ?? '3100';
const UI_PORT = process.env.AVE_TEST_UI_PORT ?? '5174';

export default defineConfig({
  testDir: '.',
  outputDir: './results',
  globalSetup: './global-setup.mjs',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: 'list',
  // The first page of a run waits for Vite to compile it, which takes longer than the default 5 s.
  expect: { timeout: 15000 },
  use: {
    baseURL: `http://localhost:${UI_PORT}`,
    trace: 'on-first-retry',
    video: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: `cd ../src/server && PORT=${API_PORT} node index.js`,
      url: `http://localhost:${API_PORT}/api/health`,
      reuseExistingServer: false,
      stdout: 'pipe',
      stderr: 'pipe',
    },
    {
      command: `cd ../src/ui && AVE_API_URL=http://localhost:${API_PORT} npx vite dev --port ${UI_PORT} --strictPort`,
      url: `http://localhost:${UI_PORT}`,
      reuseExistingServer: false,
      stdout: 'pipe',
      stderr: 'pipe',
    },
  ],
});
