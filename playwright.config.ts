import { defineConfig } from '@playwright/test';

const size = (name: string, width: number, height: number, touch = false) => ({
  name, use: { viewport: { width, height }, hasTouch: touch, isMobile: touch },
});

/** Set E2E_PORT to run several sizes side by side, each with its own server, on a build made beforehand. */
const port = process.env.E2E_PORT ?? '8499';
const build = process.env.E2E_PORT ? '' : 'vite build && ';
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 6,
  timeout: 20_000,
  reporter: 'list',
  use: { baseURL, channel: 'chrome' },
  projects: [size('375', 375, 812, true), size('768', 768, 1024, true), size('1024', 1024, 800), size('1440', 1440, 900)],
  webServer: { command: `${build}node tests/support/e2e-server.ts`, env: { E2E_PORT: port }, url: `${baseURL}/healthz`, reuseExistingServer: false },
});
