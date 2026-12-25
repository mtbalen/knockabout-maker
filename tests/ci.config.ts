import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { PlaywrightTestConfig } from '@playwright/test'

// One of the other configurations, as scripts/ci-browsers.ts runs it on GitHub: CI_SUITE is its path. It adds what
// tells later why a test failed. No snapshots in the trace: Playwright takes them with scripts inside the page, which
// count as a touch of the player and call JSON.stringify, so tests about those fail. docs/decisions/shell.md.
const path = resolve(process.env.CI_SUITE ?? '')
const suite = (await import(pathToFileURL(path).href)).default as PlaywrightTestConfig
const from = (folder: string | undefined) => resolve(dirname(path), folder ?? '.')
const server = suite.webServer

const config: PlaywrightTestConfig = {
  ...suite,
  testDir: from(suite.testDir),
  ...(server && !Array.isArray(server) && { webServer: { ...server, cwd: from(server.cwd) } }),
  use: {
    ...suite.use,
    screenshot: 'only-on-failure',
    trace: { mode: 'retain-on-failure', snapshots: false, screenshots: false },
  },
}
export default config
