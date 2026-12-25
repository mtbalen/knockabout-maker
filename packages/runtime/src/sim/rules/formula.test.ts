// Formulas: spec 02 section 11.

import type { ValueData } from '@knockabout/model'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { launch, moveTo, numberText, setHeight, turnTo } from '../core/index.ts'
import { act, compare, f, type GameWords, play, R, rule, set, V, when } from './kit.test.ts'
import { pad, round, slice, textNumber } from './words.ts'

/** What a formula gives, with the warnings it caused. */
async function work(formula: string, start: ValueData = 0, words: Partial<GameWords> = {}) {
  const game = await play({
    things: {},
    ...words,
    values: { v_out: start, ...words.values },
    rules: [rule([], [set('v_out', f(formula))])],
  })
  game.step()
  return { is: game.value('v_out'), said: game.said.map(({ code }) => code) }
}
const value = async (formula: string, start: ValueData = -99) => (await work(formula, start)).is

describe('numbers', () => {
  it.each<[string, number]>([
    ['1 + 2 * 3 - 4 / 2', 5],
    ['(1 + 2) * 3', 9],
    ['-2 - -3', 1],
    ['abs(-3)', 3],
    ['min(3, 1, 2)', 1],
    ['max(3, 5, 2)', 5],
    ['clamp(9, 0, 5)', 5],
    ['clamp(-9, 5, 0)', 0],
    ['clamp(3, 5, 0)', 3],
    ['round(2.5)', 3],
    ['round(-2.5)', -3],
    ['round(1.255, 1)', 1.3],
    ['round(1250, -2)', 1300],
    ['floor(-1.5)', -2],
    ['ceil(-1.5)', -1],
    ['mod(7, 3)', 1],
    ['mod(-7, 3)', 2],
    ['mod(7, -3)', -2],
    ['mod(-6, 3)', 0],
    ['sqrt(16)', 4],
    ['pow(2, 10)', 1024],
    ['sign(-4)', -1],
    ['lerp(10, 20, 0.25)', 12.5],
    ['sin(90)', 1],
    ['cos(180)', -1],
    ['angle(0, 0, 0, 5)', 90],
    ['distance(1, 1, 4, 5)', 5],
    ['if(1 < 2, 10, 20)', 10],
    ['if(1 > 2, 10, 20)', 20],
    ['number("12.5")', 12.5],
    ['number(" -3 ")', -3],
    ['number("cat")', 0],
    ['number("1e5")', 0],
    ['length("abc")', 3],
    ['length("🦀")', 1],
    ['sign(0)', 0],
    ['sign(4)', 1],
    ['[scene.width]', 640],
    ['[scene.height]', 360],
    ['[scene.width] + [scene.height]', 1000],
    ['[camera.x] - [camera.y]', 140],
    ['[loop.index]', 0],
    ['timeLeft("Tide")', 0],
  ])('%s = %s', async (formula, expected) => {
    expect(await value(formula)).toBeCloseTo(expected, 9)
  })
  it.each(['1 / 0', 'mod(1, 0)', 'sqrt(-1)', '0 / 0', 'pow(10, 400)', 'pow(10, 200) * pow(10, 200)'])(
    '%s is 0, with a warning',
    async (formula) => {
      expect(await work(formula, 5)).toEqual({ is: 0, said: ['notFinite'] })
    },
  )
  it('never gives minus zero', async () => {
    expect(Object.is(await value('0 * -1'), 0)).toBe(true)
    expect(Object.is(await value('-0'), 0)).toBe(true)
    expect(Object.is(await value('round(-0.2)'), 0)).toBe(true)
  })
})

describe('yes, no and text', () => {
  it.each<[string, boolean]>([
    ['yes and no', false],
    ['yes or no', true],
    ['not no', true],
    ['not yes', false],
    ['1 = 1', true],
    ['1 != 1', false],
    ['2 <= 2', true],
    ['2 < 2', false],
    ['2 > 2', false],
    ['2 >= 2', true],
    ['2 >= 3', false],
    ['3 > 2', true],
    ['"a" = "A"', false],
    ['contains("seaside", "side")', true],
    ['contains("seaside", "Side")', false],
  ])('%s is %s', async (formula, expected) => {
    expect(await value(formula, !expected)).toBe(expected)
  })
  it.each<[string, string]>([
    ['"a" & 1.5 & yes & no', 'a1.5yesno'],
    ['"" & 1 / 3', '0.333'],
    ['"" & 0.0004', '0'],
    ['"" & -0.0004', '0'],
    ['"" & 1000000 * 1000000 * 1000000 * 1000000', '999999999999999983222784'],
    ['upper("abç")', 'ABç'],
    ['lower("ABÇ")', 'abÇ'],
    ['slice("abcdef", 2, 3)', 'bcd'],
    ['slice("abc", 3, 9)', 'c'],
    ['slice("abc", 9, 2)', ''],
    ['slice("abc", 0, 2)', 'a'],
    ['pad(7, 3)', '007'],
    ['pad(-7.5, 3)', '-007.5'],
    ['pad(1234, 3)', '1234'],
  ])('%s is "%s"', async (formula, expected) => {
    expect(await value(formula, 'x')).toBe(expected)
  })
  it('letters are whole characters, emoji too', () => {
    expect(slice('🦀🐚🌊', 2, 1)).toBe('🐚')
  })
  it('numbers as text and back', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: -1_000_000_000, max: 1_000_000_000 }), (thousandths) => {
        const n = thousandths / 1000
        const text = numberText(n)
        expect(text).toMatch(/^-?\d+(\.\d{0,2}[1-9])?$/)
        expect(textNumber(text)).toBeCloseTo(n, 9)
      }),
    )
    expect(numberText(Number.NaN)).toBe('0')
    expect([pad(5, -1), pad(5, 1e9).length, round(0.5, 0), round(1e300, 5)]).toEqual(['5', 100, 1, 1e300])
  })
  it('works out only the parts it needs', async () => {
    expect(await work('if(yes, 1, 1 / 0)')).toEqual({ is: 1, said: [] })
    expect(await work('if(no, 1 / 0, 2)')).toEqual({ is: 2, said: [] })
    expect(await work('no and 1 / 0 = 0', true)).toEqual({ is: false, said: [] })
    expect(await work('yes or 1 / 0 = 0', false)).toEqual({ is: true, said: [] })
    expect(await work('yes and 1 / 0 = 0', false)).toEqual({ is: true, said: ['notFinite'] })
    expect(await work('no or 1 / 0 = 0', false)).toEqual({ is: true, said: ['notFinite'] })
  })
})

describe('chance', () => {
  const many = async (formula: string) => {
    const game = await play({
      things: {},
      values: { v_out: 0 },
      rules: [rule([], [set('v_out', f(formula))])],
    })
    return Array.from({ length: 300 }, () => {
      game.step()
      return game.value('v_out') as number
    })
  }
  it('random has any number, whole or not', async () => {
    const drawn = await many('random(5, 2)')
    expect(Math.min(...drawn)).toBeGreaterThanOrEqual(2)
    expect(Math.min(...drawn)).toBeLessThan(2.1)
    expect(Math.max(...drawn)).toBeLessThan(5)
    expect(Math.max(...drawn)).toBeGreaterThan(4.9)
    expect(drawn.some((n) => !Number.isInteger(n))).toBe(true)
  })
  it('randomWhole has both ends, and nothing else', async () => {
    expect([...new Set(await many('randomWhole(1, 4)'))].sort()).toEqual([1, 2, 3, 4])
    expect([...new Set(await many('randomWhole(4.5, 1.5)'))].sort()).toEqual([2, 3, 4])
    expect([...new Set(await many('randomWhole(1.2, 1.8)'))]).toEqual([1])
  })
})

describe('reading Copies', () => {
  const crab = R('crab')
  const words: GameWords = {
    things: {
      crab: {
        values: { v_n: 0, v_name: 'x', v_on: false },
        size: [20, 10],
        tall: 30,
        traits: { bouncer: { speed: 150, avoidFlatAngles: true }, pathFollower: { on: false } },
      },
      gull: {},
      sign: { text: 'Hello' },
    },
    copies: [
      ['c1', 'crab', { x: 30, y: 40, height: 7, values: { v_n: 3, v_name: 'Ann', v_on: true } }],
      ['c2', 'crab', { x: 90, y: 40, values: { v_n: 8 } }],
      ['s', 'sign'],
    ],
  }
  async function read(formula: string, start: ValueData = -99) {
    const game = await play({
      ...words,
      values: { v_out: start },
      rules: [rule([], [set('v_out', f(formula))])],
    })
    game.step()
    game.step({
      before: (world) => {
        const [c] = world.copies
        if (!c) return
        moveTo(world, c, 35, 45)
        setHeight(world, c, 7)
        launch(world, c, 0, 0)
        turnTo(world, c, 90)
        Object.assign(c, {
          vx: 3,
          vy: 4,
          size: 200,
          hitSize: 200,
          opacity: 50,
          fill: 25,
          z: 6,
          flipX: true,
          direction: 33,
        })
        const path = c.traits.find((trait) => trait.type === 'pathFollower')
        if (path) Object.assign(path, { readings: { progress: 40 } })
      },
    })
    return game.value('v_out')
  }
  it.each<[string, ValueData]>([
    ['x', 35],
    ['y', 45],
    ['height', 7],
    ['angle', 90],
    ['size', 200],
    ['opacity', 50],
    ['fill', 25],
    ['z', 6],
    ['speedX', 3],
    ['speedY', 4],
    ['speed', 5],
    ['direction', 33],
    ['homeX', 30],
    ['homeY', 40],
    ['width', 40],
    ['depth', 20],
    ['solidHeight', 60],
    ['age', 1 / 60],
    ['flipX', true],
    ['flipY', false],
    ['visible', true],
    ['look', 'Usual'],
    ['v_n', 3],
    ['v_name', 'Ann'],
    ['v_on', true],
    ['bouncer.speed', 150],
    ['bouncer.avoidFlatAngles', true],
    // The trait is off, so what it last said does not count.
    ['pathFollower.progress', 0],
  ])('%s', async (name, expected) => {
    const start = { number: -99, string: 'none', boolean: !expected }[typeof expected as 'number'] ?? 0
    expect(await read(`[t_crab.${name}]`, start as ValueData)).toBe(expected)
  })
  it.each<[string, number]>([
    ['count([t_crab])', 2],
    ['count([t_gull])', 0],
    ['total([t_crab.v_n])', 11],
    ['average([t_crab.v_n])', 5.5],
    ['highest([t_crab.v_n])', 8],
    ['lowest([t_crab.v_n])', 3],
    ['total([t_gull.x]) + average([t_gull.x]) + highest([t_gull.x]) + lowest([t_gull.x])', 0],
  ])('%s = %s', async (formula, expected) => expect(await read(formula)).toBe(expected))
  it('words of a text Thing', async () => {
    expect(await read('[t_sign.text]', '')).toBe('Hello')
    expect(await read('[t_crab.text]', 'none')).toBe('')
  })
  it('nobody to read: a blank, and a warning', async () => {
    for (const [name, start, blank] of [
      ['x', 5, 0],
      ['look', 'x', ''],
      ['visible', true, false],
    ] as const) {
      const got = await work(`[t_gull.${name}]`, start, { things: words.things })
      expect(got).toEqual({ is: blank, said: ['noCopy'] })
    }
  })
  it('a Copy without the Value or trait: a blank', async () => {
    const game = await play({
      things: { crab: { traits: { bouncer: { speed: 9 } } }, gull: {} },
      groups: { g_all: { things: ['crab', 'gull'] } },
      copies: [
        ['g', 'gull'],
        ['c', 'crab'],
      ],
      values: { v_a: 5, v_b: 5 },
      rules: [
        rule([], [set('v_a', f('[g_all.bouncer.speed]')), set('v_b', f('total([g_all.bouncer.speed])'))]),
      ],
      unfinished: true,
    })
    game.step()
    expect([game.value('v_a'), game.value('v_b')]).toEqual([0, 9])
  })
  it('count and picked never add runs, and picked follows the rule so far', async () => {
    const game = await play({
      ...words,
      values: { v_a: 0, v_b: 0, v_c: 0 },
      rules: [
        rule(
          [compare(f('[t_crab.v_n]'), '>', 5)],
          [
            act('value.add', { amount: f('count([t_crab])'), value: V('v_a') }),
            act('value.add', { amount: f('picked([t_crab])'), value: V('v_b') }),
            act('copy.create', { thing: 't_gull', at: crab }),
            act('value.add', { amount: f('picked([t_gull~new]) + 10 * picked([t_gull])'), value: V('v_c') }),
          ],
        ),
      ],
    })
    game.step()
    expect(['v_a', 'v_b', 'v_c'].map(game.value)).toEqual([2, 1, 11])
  })
  it('the pointer keeps its last place on the plane', async () => {
    const game = await play({
      things: {},
      values: { v_a: 0, v_b: 0 },
      edit: (project) => {
        for (const scene of project.scenes)
          Object.assign(scene, { width: 2000, cameraStart: { x: 1000, y: 180 } })
      },
      rules: [rule([], [set('v_a', f('[pointer.x]')), set('v_b', f('[pointer.y]'))])],
    })
    game.step({ pointer: { x: 10, y: 20 } })
    expect([game.value('v_a'), game.value('v_b')]).toEqual([690, 20])
    game.step()
    expect([game.value('v_a'), game.value('v_b')]).toEqual([690, 20])
  })
  it('scene time, and the time left on a timer', async () => {
    const game = await play({
      things: {},
      values: { v_a: 0, v_b: 0 },
      rules: [
        rule([compare(f('[scene.time]'), '=', 0)], [act('timer.start', { name: 'Tide', seconds: 1 })]),
        rule([], [set('v_a', f('[scene.time]')), set('v_b', f('timeLeft("Tide")'))]),
      ],
    })
    game.steps(31)
    expect([game.value('v_a'), game.value('v_b')]).toEqual([0.5, 0.5])
  })
})

describe("timeLeft of a Copy's own timer", () => {
  const nap = (seconds: ReturnType<typeof f>) =>
    rule([when('scene.starts')], [act('copy.startTimer', { who: R('crab'), name: 'Nap', seconds })])
  const words = (...rules: ReturnType<typeof rule>[]) => ({
    things: { crab: { values: { v_long: 1, v_left: -1 } }, gull: {} },
    copies: [
      ['a', 'crab', { values: { v_long: 1 } }],
      ['b', 'crab', { values: { v_long: 2 } }],
    ] as [string, string, object][],
    values: { v_n: -1 },
    rules: [nap(f('[t_crab.v_long]')), ...rules],
  })
  const lefts = (game: Awaited<ReturnType<typeof play>>) =>
    ['a', 'b'].map((name) => game.copy(name).values.v_left)

  it('is read from each Copy, in seconds, and 0 once it has finished', async () => {
    const copyLeft = act('value.set', {
      value: V('v_left', R('crab')),
      to: f('timeLeft("Nap", [t_crab])'),
    })
    const game = await play(words(rule([], [copyLeft])))
    game.steps(1)
    expect(lefts(game)).toEqual([1, 2])
    game.steps(30)
    expect(lefts(game)).toEqual([0.5, 1.5])
    game.steps(40)
    expect(lefts(game)).toEqual([0, 50 / 60])
  })
  it("is not the scene's timer of that name, nor the other way round", async () => {
    const start = act('timer.start', { name: 'Nap', seconds: 9 })
    const game = await play(
      words(
        rule([when('scene.starts')], [start]),
        rule([], [set('v_n', f('timeLeft("Nap") * 100 + timeLeft("Nap", [t_crab])'))]),
      ),
    )
    game.steps(1)
    expect(game.value('v_n')).toBe(901)
  })
  it('picks in a condition, like anything read from a Copy', async () => {
    const short = compare(f('timeLeft("Nap", [t_crab])'), '<', 1.5)
    const game = await play(words(rule([short], [act('copy.remove', { who: R('crab') })])))
    game.steps(2)
    expect(game.names()).toBe('b')
  })
  it('with no Copy to read it is 0, with a warning', async () => {
    const game = await play(words(rule([], [set('v_n', f('timeLeft("Nap", [t_gull])'))])))
    game.steps(1)
    expect(game.value('v_n')).toBe(0)
    expect(game.said.map(({ code }) => code)).toContain('noCopy')
  })
})
