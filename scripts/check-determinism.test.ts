import { expect, it } from 'vitest'
import { determinismProblems } from './check-determinism.ts'

it.each([
  'const a = Math.sin(1)',
  'const { sin } = Math',
  'const M = Math',
  "const a = Math['sin'](1)",
  'const a = Math.random()',
  'let a = 2 ** 3',
  '  a **= 2',
  '  const now = Date.now()',
  '  const now = new Date()',
  '  const now = performance.now()',
  '  names.sort((a, b) => a.localeCompare(b))',
  '  const text = n.toLocaleString()',
  '  const text = new Intl.NumberFormat().format(n)',
  'const seen = new Map<number, number>()',
  'export const seen: Map<number, number> = new Map()',
  'const seen =\n  new Set()',
  'const list: number[] = []',
  'const cache: Record<string, number> = {}',
  'let count = 0',
  'const count = { n: 0 }',
  'export const count: { n: number } = {\n  n: 0,\n}',
  'const list = [1, 2]',
  'const list: number[] = [\n  1,\n]',
  'const list = Array(3).fill(0)',
  'const seen = new Counter()',
  'const count = { n: 0 } satisfies Counts',
  'class A {\n  static count = 0\n}',
  'class A {\n  private static readonly #seen: number[] = []\n}',
  'class A {\n  static {\n    count()\n  }\n}',
  'export let count = 0',
])('refuses %s', (source) => {
  expect(determinismProblems(source).length).toBeGreaterThan(0)
})
it.each([
  'const a = Math.floor(1) + Math.PI + Math.sqrt(2)',
  '// Math.sin and Date.now() are banned',
  "const words = 'Math ** Date'",
  'const LIST = [1, 2] as const',
  'const TABLE = {\n  a: 1,\n} as const satisfies Table',
  'const TABLE: Readonly<Record<string, number>> = { a: 1 }',
  'const LIST: readonly number[] = [1]',
  'const half = (n: number) => ({ n: n / 2 })',
  'class A {\n  static make() {}\n  static async #two<T>(a: T) {}\n  count = 0\n}',
  'const compiled = new WeakMap<Game, Rules>()',
  "const KINDS: ReadonlySet<string> = new Set(['a'])",
  'function f() {\n  let a = 0\n  const seen = new Map()\n  const list = []\n}',
])('allows %s', (source) => {
  expect(determinismProblems(source)).toEqual([])
})
it('lets a named constant through, and no other', () => {
  const source = 'const bits = new DataView(room)\nconst more = new DataView(room)'
  expect(determinismProblems(source, false, ['bits'])).toEqual([expect.stringMatching(/^2: /)])
})
