// Fails on any dependency whose licence is not on the list. Shipped code: permissive only.
import { readFileSync } from 'node:fs'

const PERMISSIVE = new Set([
  'MIT',
  'ISC',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'MIT OR Apache-2.0',
])
/** Build tools only, never shipped. Vite needs lightningcss, tools/shelf draws SVG with resvg; see docs/decisions.md. */
const DEV_EXCEPTIONS: [RegExp, string][] = [
  [/^lightningcss(-|$)/, 'MPL-2.0'],
  [/^@resvg\/resvg-wasm$/, 'MPL-2.0'],
]

interface Entry {
  license?: string
  dev?: boolean
  devOptional?: boolean
  link?: boolean
}
const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8')) as {
  packages: Record<string, Entry>
}
const problems: string[] = []
let count = 0
for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path.includes('node_modules/') || entry.link) continue
  count++
  const name = path.slice(path.lastIndexOf('node_modules/') + 13)
  const licence = entry.license ?? 'none stated'
  if (PERMISSIVE.has(licence)) continue
  const dev = entry.dev === true || entry.devOptional === true
  if (dev && DEV_EXCEPTIONS.some(([names, allowed]) => names.test(name) && allowed === licence)) continue
  problems.push(`${name}: ${licence}`)
}
if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log(`licences: ok (${count} packages)`)
