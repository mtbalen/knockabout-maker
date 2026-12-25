import { expect, it } from 'vitest'
import { enlargement, fitView, toView } from './fit.ts'

const VIEW = { width: 640, height: 360 }
it('shows the whole view, centred on whole pixels', () => {
  expect(fitView({ width: 1000, height: 360 }, 1, VIEW)).toMatchObject({
    scale: 1,
    left: 180,
    top: 0,
    width: 1000,
  })
  expect(fitView({ width: 640, height: 501 }, 1, VIEW)).toMatchObject({
    scale: 1,
    left: 0,
    top: 71,
    height: 501,
  })
})
it('uses at most two device pixels for each CSS pixel, and at most 2560 x 1440 in all', () => {
  expect(fitView(VIEW, 3, VIEW)).toMatchObject({ width: 1280, height: 720, ratio: 2, scale: 2 })
  const large = fitView({ width: 2560, height: 1440 }, 2, VIEW)
  expect(large).toMatchObject({ width: 2560, height: 1440, ratio: 1 })
  const tall = fitView({ width: 1200, height: 3000 }, 2, VIEW)
  expect(tall.width * tall.height).toBeLessThanOrEqual(2560 * 1440)
  expect(tall.width * tall.height).toBeGreaterThan(2560 * 1440 * 0.99)
})
it('survives a canvas without a size and a ratio that makes no sense', () => {
  for (const ratio of [0, -1, Number.NaN]) expect(fitView({ width: 0, height: 0 }, ratio, VIEW).width).toBe(1)
})
it('turns CSS pixels into pixels of the view, beyond its edges too', () => {
  const fit = fitView({ width: 1000, height: 360 }, 2, VIEW)
  expect(toView(fit, { x: 180, y: 0 })).toEqual({ x: 0, y: 0 })
  expect(toView(fit, { x: 820, y: 360 })).toEqual({ x: 640, y: 360 })
  expect(toView(fit, { x: 80, y: 180 })).toEqual({ x: -100, y: 180 })
})
it('enlarges drawn pixels by a whole number that covers the screen', () => {
  expect([1, 1.01, 2, 2.5, 3.0000000001].map((scale) => enlargement(scale, VIEW))).toEqual([1, 2, 2, 3, 3])
  expect(enlargement(9, VIEW)).toBe(6) // No texture is wider than 4096.
})
