import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

// Plays a finished game with real keys and pointers. Make the game first. A game's own browser/playwright.config.ts says
// `export default gameTests(join(import.meta.dirname, '..'))`.
// CHROME=1 adds the Chrome that is installed on this computer, without a window. TEST_PORT is as for the other tests.
// PICTURES=<folder> keeps pictures and recordings.
const port = Number(process.env.TEST_PORT ?? 4193)
const chromium = {
  ...devices['Desktop Chrome'],
  launchOptions: { args: ['--mute-audio', '--disable-audio-output'] },
}
const firefoxUserPrefs = { 'media.volume_scale': '0.0' }

export const gameTests = (here: string) =>
  defineConfig({
    testDir: join(here, 'browser'),
    testMatch: '**/*.spec.ts',
    timeout: 330_000,
    forbidOnly: true,
    retries: 0,
    // One at a time, because it measures how long a frame takes.
    workers: 1,
    reporter: 'list',
    outputDir: join(here, 'dist/browser-results'),
    use: { baseURL: `http://127.0.0.1:${port}`, headless: true, viewport: { width: 1280, height: 720 } },
    webServer: {
      command: `vite preview --config ${join(here, 'vite.config.ts')}`,
      url: `http://127.0.0.1:${port}`,
      reuseExistingServer: false,
    },
    projects: [
      { name: 'chromium', use: chromium },
      { name: 'firefox', use: { ...devices['Desktop Firefox'], launchOptions: { firefoxUserPrefs } } },
      { name: 'webkit', use: devices['Desktop Safari'] },
      ...(process.env.CHROME ? [{ name: 'chrome', use: { ...chromium, channel: 'chrome' } }] : []),
    ].map(({ name, use }) => ({ name, use: { ...use, viewport: { width: 1280, height: 720 } } })),
  })
