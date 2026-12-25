import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { BUDGET, bytesOf, GRID, PADDING, PAGE, packPages, pageScale, room, TILE_PADDING } from './pack.ts'

const side = fc.integer({ min: 1, max: 900 })
it('gives every picture its own room, inside its page, on the grid', async () => {
  await fc.assert(
    fc.property(
      fc.array(fc.record({ width: side, height: side, padding: fc.constantFrom(PADDING, TILE_PADDING) }), {
        maxLength: 40,
      }),
      (sizes) => {
        const { places, pages } = packPages(sizes)
        const rooms = sizes.map(({ width, height, padding }, i) => {
          const { page, x, y } = places[i] as (typeof places)[0]
          return { page, x, y, x1: x + room(width, padding), y1: y + room(height, padding) }
        })
        rooms.forEach((a, i) => {
          const page = pages[a.page] as (typeof pages)[0]
          expect(a.x % GRID === 0 && a.y % GRID === 0 && a.x1 <= page.width && a.y1 <= page.height).toBe(true)
          expect(page.width <= PAGE && page.height <= PAGE).toBe(true)
          for (const b of rooms.slice(i + 1))
            expect(a.page !== b.page || a.x1 <= b.x || b.x1 <= a.x || a.y1 <= b.y || b.y1 <= a.y).toBe(true)
        })
      },
    ),
    { numRuns: 60 },
  )
})
it('does not waste much', () => {
  const sizes = Array.from({ length: 300 }, (_, i) => ({
    width: 40 + (i % 7) * 20,
    height: 60 + (i % 5) * 30,
    padding: PADDING,
  }))
  const { pages } = packPages(sizes)
  const used = sizes.reduce((sum, { width, height }) => sum + room(width, PADDING) * room(height, PADDING), 0)
  expect(used / pages.reduce((sum, { width, height }) => sum + width * height, 0)).toBeGreaterThan(0.85)
})
it('gives a picture too large for a page a page of its own', () => {
  const { places, pages } = packPages([
    { width: 3000, height: 20, padding: PADDING },
    { width: 10, height: 10, padding: PADDING },
  ])
  expect(places.map(({ page }) => page)).toEqual([0, 1])
  expect(pages[0]?.width).toBe(room(3000, PADDING))
})
it('keeps padding on both sides', () => {
  for (const padding of [PADDING, TILE_PADDING]) {
    expect(room(16, padding)).toBe(16 + 2 * padding)
    expect(room(17, padding)).toBe(16 + 2 * padding + GRID)
  }
})
it('counts mipmaps', () => {
  expect(bytesOf([{ width: 1024, height: 1024 }], false)).toBe(4 * 2 ** 20)
  expect(BUDGET).toBe(128 * 2 ** 20)
})
const scaleOf = (density: number, scale: number, size = 100) =>
  pageScale({ width: size, height: size }, density, 'smooth', scale)
it('halves a picture while the screen shows it at 60% or less', () => {
  expect([3, 2.41, 2.4, 1.3, 1.2, 0.5].map((scale) => scaleOf(4, scale))).toEqual([
    1, 1, 0.5, 0.5, 0.25, 0.125,
  ])
})
it('enlarges drawn pixels four times, and never makes them smaller than they are', () => {
  expect([4, 2.4, 1.2, 0.6, 0.1].map((scale) => scaleOf(1, scale))).toEqual([4, 2, 1, 1, 1])
  expect(scaleOf(1, 4, 2000)).toBe(2)
})
it('fits the largest texture that every device takes', () => {
  expect(scaleOf(4, 9, 8160)).toBe(0.5)
})
it('keeps one pixel for each unit in a pixel project', () => {
  expect(pageScale({ width: 64, height: 64 }, 1, 'pixel', 9)).toBe(1)
  expect(pageScale({ width: 64, height: 64 }, 4, 'pixel', 9)).toBe(0.25)
})
