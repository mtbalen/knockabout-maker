import { defineConfig, devices } from '@playwright/test'

// Set TEST_PORT to run the browser tests of several checkouts at once.
const port = Number(process.env.TEST_PORT ?? 4187)

// `npm run test:browsers -w @knockabout/format`. It builds this package's unit tests into one page and runs
// all of them in each engine, so nothing is tested only in Node.
const build = 'vite build --config browser/vite.config.ts'
export default defineConfig({
  testDir: 'browser',
  testMatch: '**/*.spec.ts',
  forbidOnly: true,
  retries: 0,
  // Several checkouts are often tested at once on one computer.
  workers: Number(process.env.TEST_WORKERS ?? 3),
  reporter: 'list',
  outputDir: 'dist/browser-results',
  use: { baseURL: `http://127.0.0.1:${port}` },
  webServer: {
    // Building first takes a while on a busy computer.
    timeout: 240_000,
    command: `${build} && vite preview --config browser/vite.config.ts`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
})
