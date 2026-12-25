import { defineConfig, devices } from '@playwright/test'
import '../screen.ts'

// The Play pane on a page of its own, with a small stand-in for the shell: see page/main.tsx.
// TEST_PORT and TEST_WORKERS as for the other browser tests.
const port = Number(process.env.TEST_PORT ?? 4182)
// Firefox has no WebGL without a window on Linux. CI sets TEST_FIREFOX_WINDOW, and gives it a display of its own.
const window = process.env.TEST_FIREFOX_WINDOW === '1'
const viewport = { width: 1280, height: 720 }

export default defineConfig({
  testDir: '.',
  testMatch: 'play.spec.ts',
  // For a whole journey on a slow computer. Each step in it still has only its own five seconds.
  timeout: 90_000,
  forbidOnly: true,
  retries: 0,
  workers: Number(process.env.TEST_WORKERS ?? 3),
  reporter: 'list',
  outputDir: './dist/results',
  use: { baseURL: `http://127.0.0.1:${port}`, viewport, actionTimeout: 10_000 },
  webServer: {
    // Building first takes a while on a busy computer.
    timeout: 240_000,
    command:
      'npx vite build --config tests/play/vite.config.ts && npx vite preview --config tests/play/vite.config.ts',
    cwd: '../..',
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
