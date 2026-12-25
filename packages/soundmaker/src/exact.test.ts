import { expect, test } from 'vitest'
import { exp2, semitones, sine, tanHalfTurn } from './exact.ts'
import { weighting } from './loudness.ts'
import { random } from './random.ts'

test('our arithmetic agrees with the real functions', () => {
  for (let x = -3; x <= 3; x += 0.0137) {
    expect(sine(x)).toBeCloseTo(Math.sin(2 * Math.PI * x), 9)
    expect(exp2(x * 5) / 2 ** (x * 5)).toBeCloseTo(1, 12)
  }
  for (let x = 0; x < 0.48; x += 0.01)
    expect(tanHalfTurn(x) / (Math.tan(Math.PI * x) || 1)).toBeCloseTo(x === 0 ? 0 : 1, 8)
  expect(semitones(12)).toBeCloseTo(2, 12)
})

test('loudness filters match the table printed in ITU-R BS.1770 for 48 kHz', () => {
  const [shelf, pass] = weighting(48000)
  const printed = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585]
  for (const [i, value] of [...shelf.b, ...shelf.a].entries())
    expect(value).toBeCloseTo(printed[i] as number, 6)
  expect(pass.a[0]).toBeCloseTo(-1.99004745483398, 6)
  expect(pass.a[1]).toBeCloseTo(0.99007225036621, 6)
})

test('random numbers repeat with the seed and stay in range', () => {
  const a = random(7, 1)
  const b = random(7, 1)
  const c = random(7, 2)
  const list = Array.from({ length: 1000 }, () => a.next())
  expect(Array.from({ length: 1000 }, () => b.next())).toEqual(list)
  expect(c.next()).not.toBe(list[0])
  expect(list.every((x) => x >= 0 && x < 1)).toBe(true)
  expect(list.reduce((x, y) => x + y) / 1000).toBeCloseTo(0.5, 1)
  for (let i = 0; i < 500; i++) {
    const hertz = a.hertz(150, 1000)
    expect(hertz).toBeGreaterThanOrEqual(150)
    expect(hertz).toBeLessThanOrEqual(1000)
  }
})
