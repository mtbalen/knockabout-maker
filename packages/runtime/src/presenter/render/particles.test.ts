import { expect, it } from 'vitest'
import { createParticles, PRESETS } from './particles.ts'

const AT = { x: 0, y: 0, layer: 'l' }
it('keeps at most 500, of which 300 from juice, and drops the oldest', () => {
  const some = createParticles(360)
  for (let i = 0; i < 20; i++) some.burst('puff', { ...AT, x: i }, { count: 40, juice: true })
  expect(some.alive.length).toBe(300)
  expect(Math.min(...some.alive.map((p) => p.beforeX))).toBeGreaterThan(5)
  for (let i = 0; i < 20; i++) some.burst('puff', AT, { count: 40 })
  expect(some.alive.length).toBe(500)
  some.burst('puff', AT, { count: 1_000_000 })
  expect(some.alive.length).toBe(500)
})
it('gives a third for less motion, and the colour asked for', () => {
  const some = createParticles(360)
  some.burst('confetti', AT, { share: 1 / 3, colour: '#123456' })
  expect(some.alive.length).toBe(Math.round((PRESETS.confetti?.count ?? 0) / 3))
  expect(new Set(some.alive.map((p) => p.colour))).toEqual(new Set(['#123456']))
})
it('scales with the view, so that a burst is the same share of any screen', () => {
  const reach = (height: number) => {
    const some = createParticles(height)
    some.burst('spark', AT, { count: 50 })
    for (let i = 0; i < 8; i++) some.step()
    return Math.max(...some.alive.map((p) => Math.hypot(p.x, p.y)))
  }
  expect(reach(720) / reach(360)).toBeCloseTo(2)
})
it('starts round the edge of what it comes from, and is larger from larger things', () => {
  const from = (around: number, preset = 'stars') => {
    const some = createParticles(360)
    some.burst(preset, { ...AT, around }, { count: 200 })
    const sizes = some.alive.map(({ size }) => size)
    const starts = some.alive.map((p) => Math.hypot(p.x, p.y))
    return { least: Math.min(...starts), most: Math.max(...starts), size: Math.max(...sizes) }
  }
  expect(from(0)).toMatchObject({ least: 0, most: 0 })
  expect(from(40).least).toBeCloseTo(28)
  expect(from(40).most).toBeCloseTo(28)
  // Smoke fills it.
  expect(from(40, 'puff').least).toBeLessThan(10)
  expect(from(40, 'puff').most).toBeLessThan(28.01)
  // Small things have the usual size, and there is an end to it.
  expect(from(5).size).toBe(from(0).size)
  expect(from(80).size / from(5).size).toBeCloseTo(2)
  expect(from(5000).size / from(5).size).toBeCloseTo(2.5)
})
it('smoke slows down, sideways too', () => {
  const some = createParticles(360)
  some.burst('puff', AT, { count: 50 })
  const speed = () => some.alive.reduce((sum, p) => sum + Math.abs(p.x - p.beforeX), 0) / some.alive.length
  some.step()
  const first = speed()
  for (let i = 0; i < 19; i++) some.step()
  expect(some.alive.length).toBe(50)
  // It keeps 0.08 of its speed each second.
  expect(speed() / first).toBeCloseTo(0.08 ** (19 / 60))
})
it('dust starts along the ground', () => {
  const some = createParticles(360)
  some.burst('dust', { ...AT, y: 7, around: 40 }, { count: 50 })
  expect(new Set(some.alive.map(({ y }) => y))).toEqual(new Set([7]))
  expect(Math.max(...some.alive.map(({ x }) => x))).toBeGreaterThan(20)
})
it('all are gone within two seconds, and an unknown burst is nothing', () => {
  const some = createParticles(360)
  for (const name of [...Object.keys(PRESETS), 'constructor', 'nothing']) some.burst(name, AT)
  expect(some.alive.length).toBeGreaterThan(50)
  for (let i = 0; i < 120; i++) some.step()
  expect(some.alive.length).toBe(0)
})
