import { defineConfig, devices } from '@playwright/test'
import '../screen.ts'

// The Share sheet in the editor as it is built, and the games it makes, opened from a folder and from a web host.
// npx playwright test --config tests/export/playwright.config.ts. TEST_PORT and TEST_WORKERS as for the others.
const port = Number(process.env.TEST_PORT ?? 4370)

// Firefox has no WebGL without a window on Linux. CI sets TEST_FIREFOX_WINDOW, and gives it a display of its own.
const window = process.env.TEST_FIREFOX_WINDOW === '1'
const firefox = {
  headless: !window,
  launchOptions: { firefoxUserPrefs: window ? { 'webgl.force-enabled': true } : {} },
}

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  outputDir: './dist/results',
  forbidOnly: true,
  retries: 0,
  // For a whole journey on a slow computer. Each step in it still has only its own five seconds.
  timeout: 90_000,
  workers: Number(process.env.TEST_WORKERS ?? 2),
  reporter: 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, viewport: { width: 1280, height: 720 } },
  webServer: {
    // Building first takes a while on a busy computer.
    timeout: 240_000,
    command: `npx vite build --config packages/editor/vite.config.ts && npx vite preview --config packages/editor/vite.config.ts --port ${port}`,
    cwd: '../..',
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } } },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 720 }, ...firefox },
    },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 720 } } },
  ],
})
