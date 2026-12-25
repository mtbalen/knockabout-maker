import { describe, expect, test } from 'vitest'
import { createPace } from './pace.ts'

/** Plays for some seconds on a computer that needs `cost(part)` ms for each picture, shown on a screen of 60 a second. */
function computer(cost: (part: number) => number, { least = 0.5, work = 2, screen = 1000 / 60 } = {}) {
  const pace = createPace()
  let now = 0
  const parts: number[] = []
  return {
    pace,
    play(seconds: number, how: { cost?: (part: number) => number } = {}) {
      const until = now + seconds * 1000
      const from = parts.length
      while (now < until) {
        pace.picture(now, work, least)
        const part = pace.part(least)
        parts.push(part)
        now += Math.max(1, Math.ceil((how.cost ?? cost)(part) / screen - 1e-6)) * screen
      }
      return parts.slice(from)
    },
    wait(ms: number) {
      now += ms
    },
    now: () => now,
  }
}
/** Each value once for each time it began. */
const changes = (parts: number[]) => parts.filter((part, i) => part !== parts[i - 1])

describe('how finely a running game is drawn', () => {
  test('stays whole where every picture is in time, for ever', () => {
    expect(changes(computer(() => 12).play(600))).toEqual([1])
  })
  test('stays whole at 45 pictures a second or more', () => {
    expect(changes(computer(() => 22, { screen: 1 }).play(60))).toEqual([1])
  })
  test('goes down a step at a time where pixels are what takes time, within four seconds each', () => {
    const slow = computer((part) => 120 * part * part)
    expect(changes(slow.play(4))).toEqual([1, 0.75])
    expect(slow.play(8).at(-1)).toBe(0.5)
  })
  test('stops as soon as it is fast enough', () => {
    expect(
      computer((part) => 30 * part * part, { screen: 1 })
        .play(14)
        .at(-1),
    ).toBe(0.75)
  })
  test('never goes below what the letters need', () => {
    expect(new Set(computer((part) => 200 * part * part, { least: 0.7 }).play(60))).toEqual(
      new Set([1, 0.75]),
    )
    expect(changes(computer((part) => 200 * part * part, { least: 0.8 }).play(60))).toEqual([1])
  })
  test('comes up at once where the letters suddenly need it', () => {
    const slow = computer((part) => 200 * part * part)
    slow.play(12)
    expect([slow.pace.part(0.5), slow.pace.part(0.7), slow.pace.part(1)]).toEqual([0.5, 0.75, 1])
  })
  test('goes back where fewer pixels do not help, as on a screen of 30 a second, and gives up after two tries', () => {
    const parts = computer(() => 30).play(1200)
    expect(changes(parts)).toEqual([1, 0.75, 1, 0.75, 1])
    expect(parts.filter((part) => part < 1).length).toBeLessThan(120)
  })
  test('leaves a game alone that is slow by its own script', () => {
    expect(changes(computer((part) => 50 + 20 * part, { work: 75 }).play(60))).toEqual([1])
  })
  test('goes up again when there is room, and stays there', () => {
    const slow = computer((part) => 90 * part * part)
    slow.play(12)
    const parts = slow.play(60, { cost: () => 5 })
    expect(changes(parts)).toEqual([0.5, 0.75, 1])
  })
  test('a try to go up that fails comes back, and is made ever more seldom', () => {
    const parts = computer((part) => (part > 0.75 ? 40 : 10)).play(600)
    const ups = changes(parts).filter((part) => part === 1).length
    expect(ups).toBeGreaterThan(2) // The start, and some tries.
    expect(ups).toBeLessThan(8)
    // Each lasts for one judgement, at 20 pictures a second.
    const whole = parts.filter((part) => part === 1).length
    expect(whole).toBeLessThan(45 + 28 * ups)
  })
  test('hiccups, another tab and a pause of the game are not slowness', () => {
    const quick = computer(() => 12)
    for (let i = 0; i < 40; i++) {
      quick.play(1)
      quick.wait(i % 2 ? 900 : 5000)
    }
    expect(changes(quick.play(1))).toEqual([1])
    const pace = createPace()
    for (let now = 0; now < 60_000; now += 100) pace.picture(now, null, 0.5)
    expect(pace.part(0.5)).toBe(1)
  })
  test('the first pictures after a change, when much is made anew, do not count', () => {
    let [before, since] = [1, 0]
    const slow = computer((part) => {
      since = part === before ? since + 1 : 0
      before = part
      return part < 1 && since < 3 ? 400 : 60 * part * part
    })
    expect(changes(slow.play(20))[1]).toBe(0.75)
    expect(slow.play(20)).not.toContain(1)
  })
  test('another size gives fewer pixels two tries again', () => {
    const screen = computer(() => 30)
    screen.play(600)
    expect(changes(screen.play(60))).toEqual([1])
    screen.pace.reset()
    expect(changes(screen.play(600))).toEqual([1, 0.75, 1, 0.75, 1])
  })
  test('another size begins afresh', () => {
    const slow = computer((part) => 120 * part * part)
    slow.play(12)
    slow.pace.reset()
    expect(slow.pace.part(0.5)).toBe(1)
    expect(slow.play(12).at(-1)).toBe(0.5)
  })
})
