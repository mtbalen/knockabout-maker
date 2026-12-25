import { defineConfig, devices } from '@playwright/test'

// The store in real browser storage: npx playwright test --config tests/store/playwright.config.ts
// Set TEST_PORT to run the browser tests of several checkouts at once.
const port = Number(process.env.TEST_PORT ?? 4180)

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  forbidOnly: true,
  retries: 0,
  // Only to end a test that hangs. No test may depend on how fast the computer is.
  timeout: 120_000,
  expect: { timeout: 60_000 },
  // Several checkouts are often tested at once on one computer.
  workers: Number(process.env.TEST_WORKERS ?? 3),
  reporter: 'list',
  use: { baseURL: `http://127.0.0.1:${port}` },
  webServer: {
    // Building first takes a while on a busy computer.
    timeout: 240_000,
    command:
      'npx vite build --config tests/store/vite.config.ts && npx vite preview --config tests/store/vite.config.ts',
    cwd: '../..',
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
})
