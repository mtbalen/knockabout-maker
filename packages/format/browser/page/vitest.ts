// Stands in for Vitest inside a browser. It has only what this package's tests use, and an unknown matcher
// is an error, not a pass. The spec checks that it can fail.
type Work = () => unknown
interface Case {
  name: string
  work: Work
}
const cases: Case[] = []
const before: Work[] = []
/** How many of the cases are rows of a `test.each`. */
let rowsOfEach = 0
let group = ''

export function describe(name: string, work: () => void): void {
  const outer = group
  group = `${outer}${name} > `
  work()
  group = outer
}
export function test(name: string, work: Work): void {
  cases.push({ name: group + name, work })
}
/** One case for each row; `%s` in the name stands for the row's first value. */
test.each =
  <Row extends readonly unknown[]>(rows: readonly Row[]) =>
  (name: string, work: (...row: Row) => unknown): void => {
    rowsOfEach += rows.length
    for (const row of rows) test(name.replace('%s', String(row[0])), () => work(...row))
  }
export function beforeAll(work: Work): void {
  before.push(work)
}

function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Object.prototype.toString.call(a) !== Object.prototype.toString.call(b)) return false
  if (a instanceof Map && b instanceof Map)
    return a.size === b.size && [...a].every(([key, value]) => b.has(key) && same(value, b.get(key)))
  if (Array.isArray(a) || ArrayBuffer.isView(a)) {
    const [x, y] = [a as unknown as ArrayLike<unknown>, b as unknown as ArrayLike<unknown>]
    if (x.length !== y.length) return false
    for (let i = 0; i < x.length; i++) if (!same(x[i], y[i])) return false
    return true
  }
  const known = (value: object) => Object.entries(value).filter(([, inner]) => inner !== undefined)
  const [x, y] = [known(a), new Map(known(b))]
  return x.length === y.size && x.every(([key, value]) => y.has(key) && same(value, y.get(key)))
}
/** Whether `a` has all that `b` has; what it has beyond that does not matter. */
function holds(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return same(a, b)
  if (Array.isArray(b))
    return Array.isArray(a) && a.length === b.length && b.every((value, i) => holds(a[i], value))
  return Object.entries(b).every(
    ([key, value]) => key in a && holds((a as Record<string, unknown>)[key], value),
  )
}
const show = (value: unknown) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return String(text).slice(0, 300)
}
export function expect(seen: unknown) {
  const matchers = (wanted: boolean) => {
    const check = (passed: boolean, word: string, other: unknown) => {
      if (passed !== wanted)
        throw new Error(`expected ${show(seen)} ${wanted ? '' : 'not '}${word} ${show(other)}`)
    }
    return {
      toBe: (other: unknown) => check(Object.is(seen, other), 'to be', other),
      toEqual: (other: unknown) => check(same(seen, other), 'to equal', other),
      toMatchObject: (other: object) => check(holds(seen, other), 'to have', other),
      toHaveLength: (other: number) =>
        check((seen as ArrayLike<unknown>).length === other, 'to have the length', other),
      toMatch: (other: RegExp) =>
        check(typeof seen === 'string' && other.test(seen), 'to match', String(other)),
      toBeLessThan: (other: number) => check((seen as number) < other, 'to be less than', other),
    }
  }
  return { ...matchers(true), not: matchers(false) }
}

export async function run(): Promise<{ passed: number; failed: string[]; rows: number }> {
  const failed: string[] = []
  for (const work of before) await work()
  for (const { name, work } of cases) {
    try {
      await work()
    } catch (error) {
      failed.push(`${name}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return { passed: cases.length - failed.length, failed, rows: rowsOfEach }
}
