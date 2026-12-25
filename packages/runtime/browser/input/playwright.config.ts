import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

// A screen of its own for each Firefox. By address, because it lies outside this project of TypeScript.
await import(new URL('../../../../tests/screen.ts', import.meta.url).href)

// Real keys, pointers, frames and sound in each engine: the clock, the controls and the mixer.
// npx playwright test --config packages/runtime/browser/input/playwright.config.ts
// Set TEST_PORT to run the browser tests of several checkouts at once.
const port = Number(process.env.TEST_PORT ?? 4192)
const vite = fileURLToPath(new URL('./vite.config.ts', import.meta.url))

// Firefox has no WebGL without a window on Linux. CI sets TEST_FIREFOX_WINDOW, and gives it a display of its own.
const window = process.env.TEST_FIREFOX_WINDOW === '1'

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  forbidOnly: true,
  retries: 0,
  // Several checkouts are often tested at once on one computer.
  workers: Number(process.env.TEST_WORKERS ?? 3),
  reporter: 'list',
  outputDir: '../../dist/browser-input-results',
  use: { baseURL: `http://127.0.0.1:${port}`, headless: true },
  webServer: {
    // Building first takes a while on a busy computer.
    timeout: 240_000,
    command: `vite build --config ${vite} && vite preview --config ${vite}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  },
  // Every sound that could reach a loudspeaker is made of silence. This is a second lock on the same door.
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        hasTouch: true,
        launchOptions: {
          args: [
            '--mute-audio',
            '--disable-audio-output',
            '--autoplay-policy=document-user-activation-required',
          ],
        },
      },
    },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        hasTouch: true,
        headless: !window,
        launchOptions: {
          firefoxUserPrefs: { 'media.volume_scale': '0.0', ...(window && { 'webgl.force-enabled': true }) },
        },
      },
    },
    { name: 'webkit', use: { ...devices['Desktop Safari'], hasTouch: true } },
  ],
})
