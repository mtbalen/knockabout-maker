import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { GRID } from './pack.ts'
import { boxOf, partOf } from './trim.ts'

it('finds the box of everything that is not quite clear', async () => {
  const side = fc.integer({ min: 1, max: 9 })
  const spot = fc.record({ x: fc.nat(8), y: fc.nat(8), alpha: fc.integer({ min: 1, max: 255 }) })
  await fc.assert(
    fc.property(side, side, fc.array(spot, { maxLength: 4 }), (w, h, spots) => {
      // Colour without alpha is nothing.
      const data = new Uint8ClampedArray(w * h * 4).fill(200)
      for (let i = 3; i < data.length; i += 4) data[i] = 0
      const on = spots.filter(({ x, y }) => x < w && y < h)
      for (const { x, y, alpha } of on) data[(y * w + x) * 4 + 3] = alpha
      const [xs, ys] = [on.map(({ x }) => x), on.map(({ y }) => y)]
      const [x, y] = [Math.min(...xs), Math.min(...ys)]
      const expected = { x, y, w: Math.max(...xs) - x + 1, h: Math.max(...ys) - y + 1 }
      expect(boxOf(data, w, { x: 0, y: 0, w, h })).toEqual(
        on.length > 0 ? expected : { x: 0, y: 0, w: 1, h: 1 },
      )
    }),
  )
})
it('reads one frame out of a sheet, and nothing of its neighbours', () => {
  const data = new Uint8ClampedArray(12 * 10 * 4).fill(255)
  for (let y = 3; y < 9; y++)
    for (let x = 4; x < 9; x++) data[(y * 12 + x) * 4 + 3] = x === 6 && y > 4 && y < 7 ? 1 : 0
  expect(boxOf(data, 12, { x: 4, y: 3, w: 5, h: 6 })).toEqual({ x: 2, y: 2, w: 1, h: 2 })
})
it('packs all of the box, inside the frame, on the grid where there are smaller copies', async () => {
  const length = fc.integer({ min: 1, max: 300 })
  const share = fc.double({ min: 0, max: 0.99, noNaN: true })
  await fc.assert(
    fc.property(
      length,
      length,
      share,
      share,
      fc.constantFrom(0.25, 0.37, 0.5, 1, 4),
      fc.boolean(),
      (w, h, a, b, k, smooth) => {
        const box = { x: Math.floor(w * a), y: Math.floor(h * b), w: 1, h: 1 }
        const size = { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }
        const part = partOf({ width: w, height: h }, box, size, smooth)
        const [kx, ky] = [size.width / w, size.height / h]
        expect(part.x).toBeLessThanOrEqual(box.x * kx)
        expect(part.y).toBeLessThanOrEqual(box.y * ky)
        expect(part.x + part.w).toBeGreaterThanOrEqual(Math.min(size.width, (box.x + 1) * kx - 1e-9))
        expect(part.y + part.h).toBeGreaterThanOrEqual(Math.min(size.height, (box.y + 1) * ky - 1e-9))
        for (const n of [part.x, part.y]) expect(n).toBeGreaterThanOrEqual(0)
        expect(part.x + part.w).toBeLessThanOrEqual(size.width)
        expect(part.y + part.h).toBeLessThanOrEqual(size.height)
        if (smooth) expect([part.x % GRID, part.y % GRID]).toEqual([0, 0])
      },
    ),
  )
  expect(
    partOf({ width: 40, height: 40 }, { x: 10, y: 8, w: 20, h: 9 }, { width: 40, height: 40 }, true),
  ).toEqual({ x: 8, y: 8, w: 22, h: 9 })
  // A scaled picture keeps two for what spreads, and a pixel project keeps everything.
  const [frame, box] = [
    { width: 40, height: 40 },
    { x: 10, y: 8, w: 20, h: 9 },
  ]
  expect(partOf(frame, box, { width: 20, height: 20 }, true)).toEqual({ x: 0, y: 0, w: 17, h: 11 })
  expect(partOf(frame, box, { width: 20, height: 20 }, false)).toEqual({ x: 0, y: 0, w: 20, h: 20 })
  expect(partOf(frame, undefined, { width: 20, height: 20 }, true)).toEqual({ x: 0, y: 0, w: 20, h: 20 })
})
