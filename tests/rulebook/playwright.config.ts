import { defineConfig, devices } from '@playwright/test'
import '../screen.ts'

// npx playwright test --config tests/rulebook/playwright.config.ts
// TEST_PORT and TEST_WORKERS as for the other browser tests.
const port = Number(process.env.TEST_PORT ?? 4180)
const viewport = { width: 1280, height: 720 }

// Firefox gets a window where CI asks for one, as in tests/shell.
const window = process.env.TEST_FIREFOX_WINDOW === '1'

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  forbidOnly: true,
  retries: 0,
  // For a whole journey on a slow computer. Each step in it still has only its own five seconds.
  timeout: 90_000,
  workers: Number(process.env.TEST_WORKERS ?? 3),
  reporter: 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, viewport, actionTimeout: 10_000 },
  webServer: {
    // Building first takes a while on a busy computer.
    timeout: 240_000,
    command:
      'npx vite build --config tests/rulebook/vite.config.ts && npx vite preview --config tests/rulebook/vite.config.ts',
    cwd: '../..',
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport, headless: !window } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport } },
  ],
})
