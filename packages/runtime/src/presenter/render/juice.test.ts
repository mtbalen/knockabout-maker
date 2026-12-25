import type { Juice } from '@knockabout/model'
import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { createLimits, flashAt, shakeAt, squashAt } from './juice.ts'

const FLASH: Juice = { preset: 'hit', strength: 3, parts: { flash: { colour: '#ffffff', seconds: 1 } } }
const HIT: Juice = { preset: 'hit', strength: 3 }
let n = 0
const at = (step: number, juice: Juice, copy: number | null = 1, action = `${n++}`) => ({
  ...{ step, rule: 'r', action, copy, juice },
})

it('shakes once, with two smaller swings back', () => {
  const all = Array.from({ length: 1001 }, (_, i) => shakeAt(i / 1000))
  const turns = all.filter(
    (y, i) =>
      i > 0 &&
      i < 1000 &&
      Math.abs(y) > Math.abs(all[i - 1] as number) &&
      Math.abs(y) >= Math.abs(all[i + 1] as number),
  )
  expect(turns.map((y) => Math.round(y * 100) / 100)).toEqual([1, -0.5, 0.25])
  expect([shakeAt(0), shakeAt(1), shakeAt(-1), shakeAt(2)]).toEqual([0, 0, 0, 0])
})
it('never shakes further than 12 px in a view 360 high, nor twice in a second', async () => {
  const shakes = fc.array(
    fc.record({
      gap: fc.integer({ min: 0, max: 40 }),
      much: fc.integer({ min: 0, max: 50 }),
      long: fc.double({ min: 0.05, max: 2, noNaN: true }),
    }),
    { maxLength: 30 },
  )
  await fc.assert(
    fc.property(shakes, (list) => {
      const limits = createLimits()
      let now = 0
      const starts: number[] = []
      let still = true
      for (const { gap, much, long } of list) {
        limits.shake(much, long, now)
        for (let i = 0; i <= gap; i++, now++) {
          const far = limits.shakeNow(now + 0.5, 360)
          expect(Math.abs(far)).toBeLessThanOrEqual(12)
          if (still && far > 0.01) starts.push(now)
          still = Math.abs(far) < 1e-9
        }
      }
      starts.forEach((start, i) => {
        if (i > 1) expect(start - (starts[i - 2] as number)).toBeGreaterThanOrEqual(59)
      })
    }),
  )
})
it('lets a second shake enlarge the first, and scales with the view', () => {
  const limits = createLimits()
  limits.shake(4, 0.5, 0)
  limits.shake(10, 0.5, 2)
  limits.shake(1, 0.5, 3)
  expect(limits.shakeNow(4.5, 360)).toBeCloseTo(10)
  expect(limits.shakeNow(4.5, 180)).toBeCloseTo(5)
  limits.shake(10, 0.5, 40) // The first is over, and its second is not.
  expect(limits.shakeNow(45, 360)).toBe(0)
})
it('squashes about its anchor and comes back', () => {
  const flat = { from: 10, steps: 30, by: 0.2, first: 'flat' as const }
  expect(squashAt(flat, 10)).toEqual({ x: 1.2, y: 0.8 })
  expect(squashAt({ ...flat, first: 'tall' }, 10)).toEqual({ x: 0.8, y: 1.2 })
  expect([squashAt(flat, 9), squashAt(flat, 40)]).toEqual([
    { x: 1, y: 1 },
    { x: 1, y: 1 },
  ])
  expect(squashAt(flat, 39.9).x).toBeCloseTo(1, 2)
})
it('fades a flash without a second beat', () => {
  const flash = { from: 5, steps: 10, colour: '#ffffff' }
  const all = Array.from({ length: 12 }, (_, i) => flashAt(flash, 4 + i))
  expect(all.slice(0, 2)).toEqual([0, 1])
  for (let i = 2; i < all.length; i++) expect(all[i]).toBeLessThanOrEqual(all[i - 1] as number)
  expect(all[11]).toBe(0)
})
it('allows two beats of flashes in any second, each over within a quarter', async () => {
  await fc.assert(
    fc.property(fc.array(fc.integer({ min: 0, max: 25 }), { maxLength: 60 }), (gaps) => {
      const limits = createLimits()
      const beats: number[] = []
      let now = 0
      for (const gap of gaps) {
        now += gap
        const { flash } = limits.land(at(now, FLASH, n), now, false)
        if (!flash) continue
        expect(flash.steps).toBeLessThanOrEqual(15)
        if (beats.at(-1) !== now) beats.push(now)
      }
      beats.forEach((beat, i) => {
        if (i > 1) expect(beat - (beats[i - 2] as number)).toBeGreaterThanOrEqual(60)
      })
    }),
  )
})
it('lets flashes that begin together share a beat and an end', () => {
  const limits = createLimits()
  const short: Juice = {
    preset: 'pickup',
    strength: 3,
    parts: { flash: { colour: '#ffffff', seconds: 0.1 } },
  }
  const [a, b] = [limits.land(at(1, short), 1, false), limits.land(at(1, FLASH), 1, false)]
  expect([a.flash?.steps, b.flash?.steps]).toEqual([6, 6])
  expect(limits.land(at(2, FLASH), 2, false).flash).not.toBeNull()
  expect(limits.land(at(3, FLASH), 3, false).flash).toBeNull()
})
it('refuses a red flash without using up a beat', () => {
  const limits = createLimits()
  const red: Juice = { preset: 'hit', strength: 3, parts: { flash: { colour: '#ff0000', seconds: 0.1 } } }
  for (let i = 0; i < 3; i++) expect(limits.land(at(i, red), i, false).flash).toBeNull()
  expect(limits.land(at(20, FLASH), 20, false).flash).not.toBeNull()
})
it('plays three together in full, five at half, and then only squash', () => {
  const limits = createLimits()
  const all = Array.from({ length: 10 }, (_, i) => limits.land(at(1, HIT, i), 1, false))
  expect(all.map(({ burst }) => burst?.count ?? 0)).toEqual([6, 6, 6, 3, 3, 3, 3, 3, 0, 0])
  expect(all.every(({ squash }) => squash !== null)).toBe(true)
  expect(all.filter(({ flash }) => flash).length).toBe(3)
  expect(limits.land(at(1, { ...HIT, preset: 'pickup' }), 1, false).burst?.count).toBe(5) // Counted apart.
  expect(limits.land(at(7, HIT), 7, false).burst?.count).toBe(6) // A tenth of a second later.
})
it('plays an action that lands every step only the first time', () => {
  const limits = createLimits()
  const land = (step: number, copy = 1) =>
    limits.land(at(step, HIT, copy, 'same'), step, false).squash !== null
  expect([1, 2, 3, 5, 6].map((step) => land(step))).toEqual([true, false, false, true, false])
  expect(land(6, 2)).toBe(true) // Another Copy.
})
it('multiplies by strength, and keeps the time', () => {
  const of = (strength: Juice['strength']) =>
    createLimits().land(at(1, { preset: 'explosion', strength }), 1, false)
  expect([1, 2, 3, 4, 5].map((s) => of(s as Juice['strength']).burst?.count)).toEqual([10, 17, 24, 34, 48])
  expect(of(5).squash).toMatchObject({ by: 0.6, steps: 9, first: 'flat' })
  expect(of(1).squash?.by).toBeCloseTo(0.12)
})
it('leaves out what is switched off, and with less motion all but a third of the burst', () => {
  const limits = createLimits()
  expect(limits.land(at(1, { ...HIT, off: true }), 1, false)).toEqual({
    squash: null,
    flash: null,
    burst: null,
  })
  const { squash, flash, burst } = limits.land(at(2, { preset: 'explosion', strength: 3 }), 2, true)
  expect([squash, flash, burst?.count]).toEqual([null, null, 8])
  expect(limits.shakeNow(5, 360)).toBe(0)
})
it('on the screen there is nothing to squash or flash', () => {
  const { squash, flash, burst } = createLimits().land(at(1, HIT, null), 1, false)
  expect([squash, flash, burst?.count]).toEqual([null, null, 6])
})
