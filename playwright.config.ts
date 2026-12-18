import { defineConfig } from '@playwright/test';

const size = (name: string, width: number, height: number, touch = false) => ({
  name, use: { viewport: { width, height }, hasTouch: touch, isMobile: touch },
});

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 6,
  timeout: 20_000,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:8499', channel: 'chrome' },
  projects: [size('375', 375, 812, true), size('768', 768, 1024, true), size('1024', 1024, 800), size('1440', 1440, 900)],
  webServer: { command: 'vite build && node tests/support/e2e-server.ts', url: 'http://127.0.0.1:8499/healthz', reuseExistingServer: false },
});
