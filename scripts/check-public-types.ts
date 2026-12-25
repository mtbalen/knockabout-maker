// No PixiJS type may be reachable from a public entry point of the runtime: spec 03 section 11. Reads the
// declarations that `tsc -b` writes, and follows every import from the entry points.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = join(root, 'packages/runtime/dist')
const entries = ['index', 'view/index', 'history/index']
const queue = entries.map((entry) => join(dist, `${entry}.d.ts`))
const seen = new Set(queue)
const problems: string[] = []

for (const file of queue) {
  if (!existsSync(file)) {
    problems.push(`${relative(root, file)} is missing. Run tsc -b first.`)
    continue
  }
  const source = readFileSync(file, 'utf8')
  for (const [, wanted = ''] of source.matchAll(/(?:from|import\()\s*['"]([^'"]+)['"]/g)) {
    if (/^(pixi\.js|@pixi\/)/.test(wanted))
      problems.push(`${relative(root, file)} shows a type from ${wanted}`)
    if (!wanted.startsWith('.')) continue
    const next = join(dirname(file), wanted.replace(/\.ts$/, '.d.ts'))
    if (!seen.has(next)) {
      seen.add(next)
      queue.push(next)
    }
  }
}
if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log(`public types: ok (${seen.size} files)`)
