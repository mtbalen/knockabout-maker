import { defineConfig, devices } from '@playwright/test'
import '../screen.ts'

// Play in the whole editor, as it is built: npx playwright test --config tests/play/bench.config.ts
// TEST_PORT and TEST_WORKERS as for the other browser tests.
const port = Number(process.env.TEST_PORT ?? 4183)
// Firefox has no WebGL without a window on Linux. CI sets TEST_FIREFOX_WINDOW, and gives it a display of its own.
const window = process.env.TEST_FIREFOX_WINDOW === '1'
const viewport = { width: 1280, height: 720 }

export default defineConfig({
  testDir: '.',
  testMatch: 'bench.spec.ts',
  // For a whole journey on a slow computer. Each step in it still has only its own five seconds.
  timeout: 90_000,
  forbidOnly: true,
  retries: 0,
  workers: Number(process.env.TEST_WORKERS ?? 3),
  reporter: 'list',
  outputDir: './dist/bench-results',
  use: { baseURL: `http://127.0.0.1:${port}`, viewport, actionTimeout: 10_000 },
  webServer: {
    // Building first takes a while on a busy computer.
    timeout: 240_000,
    command:
      'npx vite build --mode test --config packages/editor/vite.config.ts && npx vite preview --mode test --config packages/editor/vite.config.ts',
    cwd: '../..',
    // The editor's own configuration knows another port, so without this the page never came on GitHub.
    env: { TEST_PORT: String(port) },
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport,
        launchOptions: { args: ['--mute-audio', '--disable-audio-output'] },
      },
    },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        viewport,
        headless: !window,
        launchOptions: {
          firefoxUserPrefs: {
            'media.volume_scale': '0.0',
            ...(window ? { 'webgl.force-enabled': true } : {}),
          },
        },
      },
    },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport } },
  ],
})
