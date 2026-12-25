import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { buildGrid, eachPair, queryGrid } from './grid.ts'

type Four = [number, number, number, number]
describe('the grid', () => {
  const span = fc.tuple(
    fc.integer({ min: -500, max: 900 }),
    fc.oneof(fc.integer({ min: 0, max: 200 }), fc.constantFrom(64, 900)),
  )
  const box = fc.tuple(span, span).map(([[x, w], [y, h]]): Four => [x, y, x + w, y + h])
  it('finds the same pairs as trying them all, once each', async () => {
    await fc.assert(
      fc.property(fc.array(box, { maxLength: 60 }), (boxes) => {
        const meet = ([a, b, c, d]: Four, [p, q, r, s]: Four) => a < r && p < c && b < s && q < d
        const slow: string[] = []
        boxes.forEach((a, i) => {
          boxes.forEach((b, j) => {
            if (i < j && (i + j) % 5 !== 0 && meet(a, b)) slow.push(`${i} ${j}`)
          })
        })
        const grid = buildGrid(Float64Array.from(boxes.flat()))
        const fast: string[] = []
        const wanted = (a: number, b: number) => (a + b) % 5 !== 0
        const tested = eachPair(grid, wanted, 1e6, (a, b) => fast.push(`${a} ${b}`))
        expect(fast.sort()).toEqual(slow.sort())
        expect(tested).toBeGreaterThanOrEqual(fast.length)
        for (const ask of boxes.slice(0, 5)) {
          const near: number[] = []
          queryGrid(grid, ...ask, (i) => near.push(i))
          const [a, b, c, d] = ask
          const all = boxes.flatMap(([p, q, r, s], i) => (a <= r && p <= c && b <= s && q <= d ? [i] : []))
          expect(near.sort((x, y) => x - y)).toEqual(all)
        }
      }),
      { numRuns: 500 },
    )
  })
  it('works very far away', () => {
    const far = [1e15, 0, 1e15 + 8, 8, 1e15 + 4, 4, 1e15 + 9, 9, -1e300, 0, 1e300, 1]
    const fast: string[] = []
    eachPair(
      buildGrid(Float64Array.from(far)),
      () => true,
      100,
      (a, b) => fast.push(`${a} ${b}`),
    )
    expect(fast.sort()).toEqual(['0 1', '0 2'])
  })
  it('stops at the limit', () => {
    const grid = buildGrid(Float64Array.from(Array.from({ length: 20 }, () => [0, 0, 8, 8]).flat()))
    let found = 0
    expect(
      eachPair(
        grid,
        () => true,
        50,
        () => found++,
      ),
    ).toBe(51)
    expect(found).toBe(50)
    expect(
      eachPair(
        grid,
        () => true,
        190,
        () => found++,
      ),
    ).toBe(190)
  })
})
