import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

// A screen of its own for each Firefox. By address, because it lies outside this project of TypeScript.
await import(new URL('../../../../tests/screen.ts', import.meta.url).href)

// Set TEST_PORT to run the browser tests of several checkouts at once.
const port = Number(process.env.TEST_PORT ?? 4191)
const vite = (command: string) => `vite ${command} --config packages/runtime/browser/render/vite.config.ts`

// Firefox has no WebGL without a window on Linux. CI sets TEST_FIREFOX_WINDOW, and gives it a display of its own.
const window = process.env.TEST_FIREFOX_WINDOW === '1'
const firefox = {
  headless: !window,
  launchOptions: { firefoxUserPrefs: window ? { 'webgl.force-enabled': true } : {} },
}

// npx playwright test --config packages/runtime/browser/render/playwright.config.ts
export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  forbidOnly: true,
  retries: 0,
  timeout: 120_000,
  reporter: 'list',
  outputDir: '../../dist/browser-render-results',
  use: { baseURL: `http://127.0.0.1:${port}` },
  webServer: {
    // Building first takes a while on a busy computer.
    timeout: 240_000,
    command: `${vite('build')} && ${vite('preview')}`,
    cwd: fileURLToPath(new URL('../../../..', import.meta.url)),
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], deviceScaleFactor: 1 } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], deviceScaleFactor: 1, ...firefox } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], deviceScaleFactor: 1 } },
  ],
})
