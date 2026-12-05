import { defineConfig, devices } from '@playwright/test';

if (!process.env.E2E_BASE_URL || !process.env.E2E_API_ORIGIN) {
  throw new Error('Execute a suíte pelo comando npm run test:integration.');
}

export default defineConfig({
  testDir: './e2e/integration',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.E2E_BASE_URL,
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
