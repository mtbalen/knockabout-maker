import type { ProjectDoc } from '@knockabout/model'
import { expect, it } from 'vitest'
import { filesOf, sameData } from './bytes.ts'

const A = 'a1'.repeat(32)
const B = '0'.repeat(64)
const using = (...files: string[]) => ({ assets: files.map((file) => ({ file })) }) as unknown as ProjectDoc

it('takes each file of a project once', () => {
  expect(filesOf(using(`assets/${A}.png`, `assets/${B}.webp`, `assets/${A}.png`))).toEqual([A, B])
})
it.each([
  ['too short', `assets/${A.slice(1)}.png`],
  ['too long', `assets/${A}0.png`],
  ['in capitals', `assets/${A.toUpperCase()}.png`],
  ['without an ending', `assets/${A}`],
  ['somewhere else', `${A}.png`],
])('leaves out a name that is %s', (_, file) => {
  expect(filesOf(using(file))).toEqual([])
})

// Two projects that count as the same open without a question, so a false "same" would hide somebody's work.
it.each<[unknown, unknown, boolean]>([
  [{ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }, true],
  [{ a: 1 }, { a: 2 }, false],
  [{ a: 1 }, { a: 1, b: 2 }, false],
  [{ a: 1, b: 2 }, { a: 1 }, false],
  [{ a: undefined }, { b: undefined }, false],
  [[1, 2], [2, 1], false],
  [[1], { 0: 1 }, false],
  [null, {}, false],
])('%j and %j hold the same: %s', (a, b, same) => {
  expect(sameData(a, b)).toBe(same)
})
