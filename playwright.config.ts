import { defineConfig, devices } from '@playwright/test'
import './tests/screen.ts'

// Set TEST_PORT to run the browser tests of several checkouts at once.
const port = Number(process.env.TEST_PORT ?? 4179)

// Firefox has no WebGL without a window on Linux. CI sets TEST_FIREFOX_WINDOW, and gives it a display of its own.
const window = process.env.TEST_FIREFOX_WINDOW === '1'
const firefox = {
  headless: !window,
  launchOptions: { firefoxUserPrefs: window ? { 'webgl.force-enabled': true } : {} },
}

export default defineConfig({
  testDir: 'tests/browser',
  testMatch: '**/*.spec.ts',
  forbidOnly: true,
  retries: 0,
  // Every replay is played in one test, and CI is slow.
  timeout: 120_000,
  // Several checkouts are often tested at once on one computer.
  workers: Number(process.env.TEST_WORKERS ?? 3),
  reporter: 'list',
  use: { baseURL: `http://127.0.0.1:${port}` },
  webServer: {
    // Building first takes a while on a busy computer.
    timeout: 240_000,
    command:
      'vite build --config tests/browser/vite.config.ts && vite preview --config tests/browser/vite.config.ts',
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], ...firefox } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
})
