// npm hoists packages, so an undeclared import can work by accident. This compares every import with the
// package.json that owns the file, and checks the folder walls inside the runtime a second time.
import { globSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const IMPORT =
  /(?:^|[\s;}])(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|(?:^|[\s;}(=])import\s*\(?\s*['"]([^'"]+)['"]/g
const CODE = /\b(?:eval\s*\(|new\s+Function\b|Function\s*\()/

/** folder (from the repo root) -> folders of ours it may import by relative path */
const WALLS: [string, string[]][] = [
  ['packages/model/src', ['packages/model/src']],
  ['packages/runtime/src/view', ['packages/runtime/src/view']],
  ['packages/runtime/src/sim', ['packages/runtime/src/sim', 'packages/runtime/src/view']],
  ['packages/runtime/src', ['packages/runtime/src']],
]
/** Simulation folders meet through sim/core only. Traits may also call sweep() and overlapping(), and rules roomFor(). Collision needs no view. */
const SIM = 'packages/runtime/src/sim/'
const SIM_MAY: Record<string, string[]> = {
  core: ['core', 'rules', 'collision', 'traits', 'view'],
  rules: ['rules', 'core', 'collision', 'view'],
  collision: ['collision', 'core'],
  traits: ['traits', 'core', 'collision', 'view'],
}

const problems: string[] = []
const inside = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`)

for (const manifest of globSync(['packages/*/package.json', 'tools/*/package.json'], { cwd: root })) {
  const folder = dirname(manifest)
  const pkg = JSON.parse(readFileSync(join(root, manifest), 'utf8')) as Record<string, Record<string, string>>
  // Tools run in Node and are never shipped, so all that they need is for development.
  const isTool = manifest.startsWith('tools')
  const declared = new Set(
    Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies, ...(isTool ? pkg.devDependencies : {}) }),
  )
  for (const file of globSync(`${folder}/src/**/*.{ts,tsx}`, { cwd: root })) {
    const path = file.split(sep).join('/')
    const test = /\.test\.tsx?$/.test(path)
    const source = readFileSync(join(root, file), 'utf8')
    if (CODE.test(source.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')))
      problems.push(`${path}: builds code from text`)
    for (const match of source.matchAll(IMPORT)) {
      const wanted = (match[1] ?? match[2]) as string
      if (wanted.startsWith('.')) {
        const target = relative(root, resolve(root, dirname(file), wanted))
          .split(sep)
          .join('/')
        const wall = WALLS.find(([from]) => inside(path, from))
        if (wall && !test && !wall[1].some((to) => inside(target, to)))
          problems.push(`${path}: may not import ${wanted}`)
        const view = inside(target, 'packages/runtime/src/view')
        if (!test && path.startsWith(SIM) && (view || target.startsWith(SIM))) {
          const from = path.slice(SIM.length).split('/')[0] as string
          const to = view ? 'view' : (target.slice(SIM.length).split('/')[0] as string)
          if (SIM_MAY[from] && !SIM_MAY[from].includes(to))
            problems.push(`${path}: sim/${from} may not import ${view ? to : `sim/${to}`}`)
        }
        continue
      }
      if (test && (wanted === 'vitest' || wanted === 'fast-check' || wanted.startsWith('node:'))) continue
      if (isTool && wanted.startsWith('node:')) continue
      const name = wanted
        .split('/')
        .slice(0, wanted.startsWith('@') ? 2 : 1)
        .join('/')
      if (!declared.has(name) && name !== (pkg.name as unknown))
        problems.push(`${path}: ${name} is not in ${manifest}`)
      if (/^(pixi\.js|@pixi)/.test(wanted) && !path.includes('/presenter/render/'))
        problems.push(`${path}: only presenter/render may import PixiJS`)
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log('imports: ok')
