// sim and view must give the same bits in every browser, and hide nothing outside the world state. This reads the
// text of each file, because a linter that looks for calls misses `const { sin } = Math`.
import { globSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/** All that is exact in every engine. */
const EXACT = 'abs|ceil|clz32|floor|fround|imul|max|min|round|sign|sqrt|trunc|PI'
const BANNED: [RegExp, string][] = [
  [
    new RegExp(`\\bMath\\b(?!\\s*\\.\\s*(?:${EXACT})\\b)`),
    'Use sim/core/kmath.ts, or chance(). Only exact parts of Math, by name.',
  ],
  [/\*\*/, 'Browsers may differ here. Use pow() from sim/core/kmath.ts.'],
  [
    /\b(?:Date|performance|Temporal|crypto|globalThis|setTimeout|queueMicrotask)\b/,
    'The simulation knows only its steps.',
  ],
  [/\bIntl\b|\btoLocale\w*|\blocaleCompare\b/, 'This depends on the language of the device.'],
]
/** Biome puts every statement of a module at the left margin, and closes it there. */
const STATEMENT = /^(?:export )?(?:const|let|var)\b.*(?:\n(?:[ \t].*|[)\]}].*|))*/gm
const STATIC =
  /^[ \t]+(?:(?:public|private|protected|override|accessor)[ \t]+)*static[ \t]+(?!(?:async[ \t]+|get[ \t]+)?\*?#?\w+[ \t]*[(<])/gm
const STATE = 'State belongs in the world, or snapshots miss it.'
const GROWS =
  'This can change, so it is state. Put it in the world, or in a WeakMap keyed by world.game. A fixed table needs `as const` or a type that starts with Readonly.'

/** Looked at by hand. `bits` is written just before each reading, so nothing stays in it. */
const ALLOWED: Readonly<Record<string, readonly string[]>> = {
  'packages/runtime/src/sim/core/hash.ts': ['bits'],
  'packages/runtime/src/sim/core/kmath.ts': ['bits'],
  // Never written. V: add `as const` there, and take this line out.
  'packages/runtime/src/view/index.ts': ['FULL'],
}

/** What a module-level statement could remember from one step to the next. */
function moduleState(statement: string): string | null {
  if (/^(?:export )?(?:let|var)\b/.test(statement)) return STATE
  const [, type = '', value = ''] =
    /^(?:export )?const [^=:]+?(?::((?:=>|[^=])*))?\s=\s*([\s\S]*)$/.exec(statement) ?? []
  if (/^\s*(?:Readonly|readonly\b)/.test(type)) return null
  if (/\bas const\b[^\n]*\s*$/.test(value)) return null
  // A list, an object or something made. A WeakMap holds only what can be worked out again.
  return /^(?:\[|\{|new (?!WeakMap\b)|(?:Array|Object)\b|Object\.create\b|structuredClone\b)/.test(value)
    ? GROWS
    : null
}
/** Comments and plain text become spaces, line by line, so that places stay right. */
const codeOnly = (source: string) =>
  source.replace(/\/\/.*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, (text) =>
    text.replace(/[^\n]/g, ' '),
  )

/** The model is pure too, but its fixed tables may stay at module level. */
export function determinismProblems(
  source: string,
  tables = false,
  allowed: readonly string[] = [],
): string[] {
  const code = codeOnly(source)
  const problems: string[] = []
  const lineOf = (at: number) => code.slice(0, at).split('\n').length
  for (const [pattern, why] of BANNED) {
    for (const { index } of code.matchAll(new RegExp(pattern, 'g'))) problems.push(`${lineOf(index)}: ${why}`)
  }
  if (tables) return problems
  for (const { 0: statement, index } of code.matchAll(STATEMENT)) {
    const [, name = ''] = /^(?:export )?const (\w+)/.exec(statement) ?? []
    const why = allowed.includes(name) ? null : moduleState(statement)
    if (why) problems.push(`${lineOf(index)}: ${why}`)
  }
  for (const { index } of code.matchAll(STATIC)) problems.push(`${lineOf(index)}: ${STATE}`)
  return problems
}

if (import.meta.main) {
  const root = resolve(import.meta.dirname, '..')
  const files = globSync('{packages/model/src,packages/runtime/src/sim,packages/runtime/src/view}/**/*.ts', {
    cwd: root,
  }).filter((f) => !f.endsWith('.test.ts'))
  const all = files.flatMap((file) =>
    determinismProblems(
      readFileSync(join(root, file), 'utf8'),
      file.startsWith('packages/model'),
      ALLOWED[file.replaceAll('\\', '/')],
    ).map((problem) => `${file}:${problem}`),
  )
  for (const problem of all) console.error(problem)
  if (all.length > 0 || files.length === 0) process.exit(1)
  console.log(`determinism: ok (${files.length} files)`)
}
