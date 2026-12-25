import { readFileSync } from 'node:fs'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { mathBits } from '../../../../../tests/replays/math-bits.ts'
import * as kmath from './kmath.ts'

const { angle, cos, direction, distance, pow, sin, turnBetween, wrapDegrees } = kmath
const view = new DataView(new ArrayBuffer(8))
const order = (n: number) => {
  view.setFloat64(0, n)
  return view.getBigInt64(0)
}
/** How many doubles lie between two results. */
const apart = (a: number, b: number) =>
  Object.is(a, b) || (Number.isNaN(a) && Number.isNaN(b)) ? 0 : Math.abs(Number(order(a) - order(b)))

describe('kmath', () => {
  it('gives the stored bits', () => {
    const file = new URL('../../../../../tests/replays/math-bits.json', import.meta.url)
    expect(mathBits(kmath)).toEqual(JSON.parse(readFileSync(file, 'utf8')))
  })
  it('is exact at multiples of 90, however large', () => {
    for (const turn of [0, 360, -360, 3600000]) {
      expect([0, 90, 180, 270].map((d) => sin(d + turn))).toEqual([0, 1, 0, -1])
      expect([0, 90, 180, 270].map((d) => cos(d + turn))).toEqual([1, 0, -1, 0])
    }
    for (const n of [Number.NaN, Number.POSITIVE_INFINITY]) expect([sin(n), cos(n)]).toEqual([0, 0])
  })
  it('knows the eight directions exactly, clockwise from +x', () => {
    const around = [
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
      [0, -1],
      [1, -1],
    ] as const
    expect(around.map(([x, y]) => direction(x * 3, y * 3))).toEqual([0, 45, 90, 135, 180, 225, 270, 315])
    expect(direction(0, 0)).toBe(0)
    expect(angle(10, 10, 10, 0)).toBe(270)
    expect(distance(1, 1, 4, 5)).toBe(5)
    expect([turnBetween(350, 10), turnBetween(10, 350), turnBetween(0, 180)]).toEqual([20, 20, 180])
    expect([wrapDegrees(-1e-20), wrapDegrees(720), wrapDegrees(-90)]).toEqual([0, 0, 270])
  })
  it('agrees with Math to the last digit or so', async () => {
    const degrees = fc.double({ min: -1e4, max: 1e4, noNaN: true })
    await fc.assert(
      fc.property(degrees, (d) => {
        const r = ((d % 360) * Math.PI) / 180
        return Math.abs(sin(d) - Math.sin(r)) < 4e-15 && Math.abs(cos(d) - Math.cos(r)) < 4e-15
      }),
      { numRuns: 3000 },
    )
    const base = fc.oneof(fc.double({ min: 0, max: 100, noNaN: true }), fc.double({ min: 0, noNaN: true }))
    await fc.assert(
      fc.property(
        base,
        fc.double({ min: -300, max: 300, noNaN: true }),
        (x, y) => apart(pow(x, y), x ** y) <= 1,
      ),
      { numRuns: 5000 },
    )
  })
  it('has the special cases of Math.pow', () => {
    const odd = [0, -0, 1, -1, 2, -2, 0.5, -0.5, 3, -3, 1e300, 5e-324, 1 / 3, 1024, -1074, 1e20]
    const all = [...odd, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]
    for (const x of all)
      for (const y of all) expect(apart(pow(x, y), x ** y), `${x} ** ${y}`).toBeLessThanOrEqual(1)
  })
})
