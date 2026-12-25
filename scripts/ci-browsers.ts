// The browser tests of one browser, one suite after another, for .github/workflows/check.yml:
// node scripts/ci-browsers.ts <chromium|firefox|webkit> <editor|rest>
// Every suite runs even if one before it failed. The failures are listed once more at the end, and on the run's page.
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

// The editor's own suite takes about as long as all the others together.
const HALVES: Record<string, Record<string, string>> = {
  editor: { shell: 'tests/shell/playwright.config.ts' },
  rest: {
    replays: 'playwright.config.ts',
    format: 'packages/format/playwright.config.ts',
    store: 'tests/store/playwright.config.ts',
    input: 'packages/runtime/browser/input/playwright.config.ts',
    render: 'packages/runtime/browser/render/playwright.config.ts',
    rulebook: 'tests/rulebook/playwright.config.ts',
    play: 'tests/play/playwright.config.ts',
    bench: 'tests/play/bench.config.ts',
    export: 'tests/export/playwright.config.ts',
    looks: 'tests/looks/playwright.config.ts',
  },
}

interface Suite {
  suites?: Suite[]
  specs?: {
    title: string
    file: string
    line: number
    ok: boolean
    tests: { results: { error?: { message?: string } }[] }[]
  }[]
}
interface Report {
  config: { rootDir: string }
  suites: Suite[]
  stats: { expected: number; unexpected: number; flaky: number; skipped: number }
}

const [browser = '', half = ''] = process.argv.slice(2)
const suites = HALVES[half]
if (!['chromium', 'firefox', 'webkit'].includes(browser) || !suites) {
  console.error('node scripts/ci-browsers.ts <chromium|firefox|webkit> <editor|rest>')
  process.exit(2)
}
const root = fileURLToPath(new URL('..', import.meta.url))
const results = join(root, 'test-results')
rmSync(results, { recursive: true, force: true })
mkdirSync(results, { recursive: true })

const summary = (text: string) => {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`)
}
// biome-ignore lint/suspicious/noControlCharactersInRegex: Playwright colours its messages.
const plain = (text: string) => text.replace(/\u001b\[[0-9;]*m/g, '')

const failures: string[] = []
const times: string[] = []

function collect(suite: Suite, rootDir: string, into: string[]): void {
  for (const spec of suite.specs ?? []) {
    if (spec.ok) continue
    const message = spec.tests.flatMap((test) => test.results).find((result) => result.error)?.error?.message
    const why = plain(message ?? '')
      .split('\n')
      .filter((line) => line.trim())
      .slice(0, 2)
      .join(' ')
    into.push(`${relative(root, join(rootDir, spec.file))}:${spec.line} ${spec.title}: ${why}`)
  }
  for (const inner of suite.suites ?? []) collect(inner, rootDir, into)
}

summary(`| ${browser}, ${half} | passed | failed | skipped | seconds |\n| --- | --- | --- | --- | --- |`)
for (const [name, config] of Object.entries(suites)) {
  const file = join(results, `${name}.json`)
  const start = Date.now()
  console.log(`\n=== ${name} (${config})`)
  const { status } = spawnSync(
    'npx',
    [
      'playwright',
      'test',
      '--config=tests/ci.config.ts',
      `--project=${browser}`,
      '--reporter=list,json',
      `--output=${join(results, name)}`,
    ],
    {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: file, CI_SUITE: config },
    },
  )
  const seconds = Math.round((Date.now() - start) / 1000)
  const report = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Report) : null
  const failed: string[] = []
  for (const suite of report?.suites ?? []) collect(suite, report?.config.rootDir ?? root, failed)
  // For example when its page did not build. Never let that pass for "nothing failed".
  if (status !== 0 && failed.length === 0) failed.push(`${config}: the suite itself failed, see the log`)
  failures.push(...failed)
  times.push(`${name}: ${seconds} s, ${failed.length} failed`)
  const { expected = 0, skipped = 0 } = report?.stats ?? {}
  summary(`| ${name} | ${expected} | ${failed.length} | ${skipped} | ${seconds} |`)
}

console.log(`\n=== ${browser}, ${half}\n${times.join('\n')}`)
if (failures.length > 0) {
  console.log(`\n${failures.length} failed:\n${failures.join('\n')}`)
  summary(
    `\n${failures.length} failed:\n\n${failures.map((line) => `- ${line.replace(/[<>|`]/g, ' ')}`).join('\n')}`,
  )
  process.exit(1)
}
console.log('\nNothing failed.')
