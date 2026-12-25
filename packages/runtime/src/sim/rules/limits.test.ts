// No rule can freeze a game: spec 02 sections 7 and 11, and 03 section 10. Also what happens when a rule goes wrong.
import type { Rule } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { BUDGETS } from '../core/index.ts'
import * as actions from './actions.ts'
import {
  act,
  add,
  compare,
  create,
  each,
  f,
  type GameWords,
  type Played,
  play,
  R,
  remove,
  rule,
  set,
  when,
} from './kit.test.ts'

const crab = R('crab')
const things = { crab: { values: { v_n: 0 } }, gull: {} }
const crowd = (count: number, thing = 'crab') =>
  Array.from({ length: count }, (_, i): [string, string, object] => [`${thing}${i}`, thing, { x: i % 600 }])
const repeat = (times: number): Partial<Rule> => ({ loop: { kind: 'repeat', times } })
const after = rule([], [add(1, 'v_after')])
async function run(rules: Rule[], words: Partial<GameWords> = {}): Promise<Played> {
  const game = await play({ things, values: { v_a: 0, v_after: 0 }, rules: [...rules, after], ...words })
  game.step()
  return game
}

describe('budgets', () => {
  it('loops: half for one rule; what it did stands, and the next rule runs', async () => {
    const game = await run([rule([], [add(1, 'v_a')], repeat(1e9))])
    expect([game.value('v_a'), game.value('v_after'), game.events]).toEqual([5000, 1, ['runaway.loops']])
    expect(game.said).toMatchObject([{ code: 'runaway.loops', severity: 'error', rule: expect.any(String) }])
  })
  it('loops inside loops share the half of their top rule', async () => {
    const game = await run([
      rule([], [], {
        ...repeat(1e6),
        rules: [rule([], [], { ...repeat(1e6), rules: [rule([], [add(1, 'v_a')], repeat(1e6))] })],
      }),
    ])
    // One pass of each outer loop, and the rest inside.
    expect([game.value('v_a'), game.value('v_after')]).toEqual([4998, 1])
  })
  it('a nested rule gets no fresh half, and what sim/core spends counts with the rest', async () => {
    const inner = () => rule([], [add(1, 'v_a')], repeat(1e9))
    const game = await run([rule([], [], { rules: [inner(), inner()] })])
    expect([game.value('v_a'), game.value('v_after'), game.events]).toEqual([5000, 1, ['runaway.loops']])
    // Bringing to the front costs one test for each Copy, and sim/core spends those.
    const front = act('copy.toFront', { who: crab })
    const nested = Array.from({ length: 80 }, () => rule([], [front, add(1, 'v_a')]))
    const crowded = await run([rule([], [], { rules: nested })], { copies: crowd(40) })
    expect(crowded.events).toEqual(['runaway.tests'])
    expect(crowded.value('v_a')).toBeLessThan(BUDGETS.tests / 2 / 1600)
    expect(crowded.value('v_a')).toBeGreaterThan(50)
  })
  it('all rules together: a third one finds nothing left', async () => {
    const greedy = () => rule([], [add(1, 'v_a')], repeat(1e9))
    const game = await run([greedy(), greedy(), greedy()])
    expect([game.value('v_a'), game.value('v_after')]).toEqual([10_000, 1])
  })
  it('it is a new day in the next step', async () => {
    const game = await run([rule([], [add(1, 'v_a')], repeat(1e9))])
    game.step()
    expect(game.value('v_a')).toBe(10_000)
  })
  it('tests: comparing every Copy with every other', async () => {
    const pairs = compare(f('[t_crab.x]'), '=', f('[t_gull.x]'))
    const game = await run([rule([pairs], [add(1, 'v_a')])], {
      copies: [...crowd(400), ...crowd(400, 'gull')],
    })
    expect([game.value('v_a'), game.value('v_after'), game.events]).toEqual([0, 1, ['runaway.tests']])
  })
  it('tests: three crowds together are refused before a list of them is made', async () => {
    const sum = compare(f('[t_crab.x] + [t_gull.x]'), '=', f('[t_crab~other.x]'))
    const game = await run([rule([sum], [])], { copies: [...crowd(1500), ...crowd(1500, 'gull')] })
    expect(game.events).toEqual(['runaway.tests'])
  })
  it('formula parts: a cheap-looking sum inside "for each"', async () => {
    const game = await run([rule([], [add(f('total([t_crab.x])'), 'v_a')], each('crab'))], {
      copies: crowd(500),
    })
    expect([game.value('v_after'), game.events]).toEqual([1, ['runaway.formulaParts']])
    const spent = game.world().budget.spent.formulaParts
    expect(spent).toBeGreaterThan(99_000)
    expect(spent).toBeLessThanOrEqual(BUDGETS.formulaParts / 2)
  })
  it('formula parts: long texts are not free', async () => {
    const long = set('v_t', f('[v_t] & [v_t]'))
    const game = await run([rule([], [long], repeat(4000))], { values: { v_t: 'abcdefgh', v_after: 0 } })
    expect([(game.value('v_t') as string).length, game.value('v_after')]).toEqual([10_000, 1])
    expect(game.events).toEqual(['runaway.formulaParts'])
  })
  it('actions: counted for each Copy', async () => {
    const more = rule([], [add(1, 'v_n', crab)], repeat(100))
    const game = await run([more], { copies: crowd(500) })
    expect([game.world().budget.spent.actions, game.value('v_after')]).toEqual([25_001, 1])
    expect(game.events).toEqual(['runaway.actions'])
  })
  it('sounds and bursts: 32 for one rule', async () => {
    const game = await run([rule([], [act('effect.burst', { preset: 'confetti', at: crab })])], {
      copies: crowd(50),
    })
    expect([game.world().cues.length, game.value('v_after'), game.events]).toEqual([
      32,
      1,
      ['runaway.effects'],
    ])
  })
  it('Copies: at the limit, create does nothing and the rule carries on', async () => {
    const game = await run([rule([], [create('gull', crab), add(1, 'v_a')], repeat(1100))], {
      copies: [['c', 'crab']],
    })
    expect([game.of('gull').length, game.value('v_a'), game.value('v_after')]).toEqual([1000, 1100, 1])
  })
  it('the new one that was not made is nobody', async () => {
    const limit = rule([], [act('copy.createAt', { thing: 't_gull', x: 1, y: 1 })], repeat(1000))
    const made = rule(
      [compare(f('[t_crab.x]'), '=', 0)],
      [
        create('gull', crab),
        act('copy.moveTo', { who: R('gull', 'new'), x: 9, y: 9 }),
        add(f('picked([t_gull~new])'), 'v_a'),
        add(1, 'v_a'),
      ],
    )
    const game = await run([limit, made], { copies: [['c', 'crab', { x: 0 }]] })
    expect([game.of('gull').length, game.of('gull').some((c) => c.x === 9), game.value('v_a')]).toEqual([
      1000,
      false,
      1,
    ])
  })
  it('nested rules that loop over nothing still cost something', async () => {
    const idle = () => rule([compare(1, '=', 2)], [])
    const inner = () =>
      rule([], [], {
        ...repeat(70),
        rules: Array.from({ length: 20 }, idle),
      })
    const game = await run([rule([], [], { ...repeat(70), rules: [inner()] })])
    expect([game.value('v_after'), game.events]).toEqual([1, ['runaway.tests']])
  })
  it('a stopped rule counts as one that matched', async () => {
    const game = await run([rule([], [], repeat(1e9)), rule([], [add(1, 'v_a')], { otherwise: true })])
    expect(game.value('v_a')).toBe(0)
  })
  it('the worst rules there are take well under a second', async () => {
    const pairs = rule(
      [when('copy.isNear', { a: crab, distance: 5000, b: R('crab', 'other') })],
      [add(1, 'v_n', crab)],
      each('crab'),
    )
    const game = await play({
      things,
      copies: crowd(3000),
      values: { v_after: 0, v_a: 0 },
      rules: [pairs, { ...pairs, id: 'r_two' }, after],
    })
    const start = performance.now()
    game.step()
    expect(performance.now() - start).toBeLessThan(1000)
    expect(game.value('v_after')).toBe(1)
  })
})

describe('text Things', () => {
  it('out of budget, the words stay as they were', async () => {
    const parts = f('"n" & total([t_crab.x])')
    const game = await play({
      things: { ...things, sign: { text: parts } },
      copies: [...crowd(2000), ...crowd(150, 'sign')],
    })
    game.step()
    const shown = game.of('sign').map((c) => c.shownText)
    expect(shown[0]).toMatch(/^n\d+$/)
    expect(shown.at(-1)).toBe('')
    expect(game.said.length).toBeGreaterThan(0)
  })
})

describe('a rule that throws', () => {
  // Nothing a maker can write should do this. So the fault is put in by hand.
  const broken = async (times: number) => {
    const { ACTION_DEFS } = actions
    const real = ACTION_DEFS['camera.shake']
    let left = times
    const table = ACTION_DEFS as Record<string, actions.ActionDef>
    table['camera.shake'] = (...args) => {
      if (left-- > 0) throw new Error('A fault of ours')
      return real?.(...args) ?? false
    }
    const shake = act('camera.shake', { strength: 1, seconds: 1 })
    const game = await play({
      things,
      values: { v_a: 0, v_after: 0 },
      rules: [rule([], [add(1, 'v_a'), shake]), after],
    })
    game.step()
    if (real) table['camera.shake'] = real
    return game
  }
  it('is reported, and the next rule runs', async () => {
    const game = await broken(1)
    expect([game.value('v_a'), game.value('v_after')]).toEqual([1, 1])
    expect(game.said).toMatchObject([
      { code: 'ruleFailed', severity: 'error', rule: expect.stringMatching(/^r_/) },
    ])
    // It did well after that, so nothing is held against it.
    game.step()
    expect([game.value('v_a'), game.world().failures]).toEqual([2, {}])
  })
  it('three steps running, it is switched off', async () => {
    const game = await broken(99)
    game.steps(5)
    expect([game.value('v_a'), game.value('v_after')]).toEqual([3, 6])
    expect(game.said.map(({ code }) => code)).toEqual([
      'ruleFailed',
      'ruleFailed',
      'ruleFailed',
      'ruleSwitchedOff',
    ])
  })
})

describe('rules that may not run', () => {
  it('off, unfinished, and what follows them with "otherwise"', async () => {
    const one = (more: Partial<Rule>, amount: number) => rule([], [add(amount, 'v_a')], more)
    const other = { otherwise: true }
    const no = compare(1, '=', 2)
    const game = await run(
      [
        one({ off: true }, 1),
        one(other, 2),
        rule([], [remove(R('gone'))]),
        one(other, 4),
        // Nothing is above it.
        rule([no], []),
        one({ ...other, off: true }, 8),
        one(other, 16),
        one({ rules: [one({ off: true }, 32), one(other, 64), one({}, 128)] }, 256),
      ],
      { unfinished: true },
    )
    expect(game.value('v_a')).toBe(16 + 128 + 256)
  })
  it('an action or condition that is off is left out', async () => {
    const no = { ...compare(1, '=', 2), off: true }
    const game = await run([
      rule([no, compare(1, '=', 1)], [add(1, 'v_a'), { ...add(10, 'v_a'), off: true }]),
    ])
    expect(game.value('v_a')).toBe(1)
  })
  it('a section starts a new list, and can be switched off', async () => {
    const no = () => rule([compare(1, '=', 2)], [])
    const other = (amount: number) => rule([], [add(amount, 'v_a')], { otherwise: true })
    const section = (items: Rule[], off = false) => ({
      kind: 'section' as const,
      id: `r_part${items[0]?.id}`,
      name: 'Part',
      items,
      ...(off ? { off } : {}),
    })
    const game = await play({
      things,
      unfinished: true,
      values: { v_a: 0 },
      rules: [
        no(),
        section([other(1), no(), other(2)]),
        other(4),
        section([rule([], [add(8, 'v_a')])], true),
      ],
    })
    game.step()
    expect(game.value('v_a')).toBe(2)
  })
  it('of a chain of "otherwise", the first that matches, and no more', async () => {
    const one = (n: number, matches: boolean, more: Partial<Rule> = { otherwise: true }) =>
      rule([compare(matches ? 1 : 2, '=', 1)], [add(n, 'v_a')], more)
    const game = await run([one(1, false, {}), one(2, false), one(4, true), one(8, true), one(16, false)])
    expect(game.value('v_a')).toBe(4)
  })
  it('a rule held back by its pace has matched all the same', async () => {
    const game = await run([
      rule([], [add(1, 'v_a')], { pace: { kind: 'once' } }),
      rule([], [add(100, 'v_a')], { otherwise: true }),
    ])
    game.steps(3)
    expect(game.value('v_a')).toBe(1)
  })
})
