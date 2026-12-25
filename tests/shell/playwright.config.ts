import { defineConfig, devices } from '@playwright/test'
import '../screen.ts'

// The editor as it is built, with its content policy: npx playwright test --config tests/shell/playwright.config.ts
// It runs tests/shell, tests/stage and tests/things. TEST_PORT and TEST_WORKERS as for the other browser tests.
const port = Number(process.env.TEST_PORT ?? 4181)

// Firefox has no WebGL without a window on Linux. CI sets TEST_FIREFOX_WINDOW, and gives it a display of its own.
const window = process.env.TEST_FIREFOX_WINDOW === '1'
const firefox = {
  headless: !window,
  launchOptions: { firefoxUserPrefs: window ? { 'webgl.force-enabled': true } : {} },
}

export default defineConfig({
  testDir: '..',
  testMatch: ['shell/**/*.spec.ts', 'stage/**/*.spec.ts', 'things/**/*.spec.ts', 'offline/**/*.spec.ts'],
  forbidOnly: true,
  retries: 0,
  // For a whole journey on a slow computer. Each step in it still has only its own five seconds.
  timeout: 90_000,
  workers: Number(process.env.TEST_WORKERS ?? 3),
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 1280, height: 720 },
    screenshot: 'only-on-failure',
    // Only tests/offline is about it. The others would each store the whole editor.
    serviceWorkers: 'block',
  },
  webServer: {
    // Building first takes a while on a busy computer.
    timeout: 240_000,
    command:
      'node tests/shell/sample.ts && npx vite build --mode test --config packages/editor/vite.config.ts && npx vite preview --mode test --config packages/editor/vite.config.ts',
    cwd: '../..',
    env: {
      KNOCKABOUT_SAMPLES: ['small-supper', 'six-loose-bolts', 'the-ninth-loaf']
        .map((name) => `tests/dist/${name}.knock`)
        .join(':'),
    },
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
