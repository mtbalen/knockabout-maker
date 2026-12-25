import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BUDGETS, newBudget, takeBudget } from './budget.ts'
import { nearestFacing } from './geometry.ts'
import { hashData } from './hash.ts'
import { type InputFrame, newInputState, nextInput, noInput, tidyFrame } from './input.ts'
import { onGrid } from './numbers.ts'
import { nextFraction, nextWord, type Stream, seedStreams } from './random.ts'
import { addFrame, cutLog, framesOf, newLog, toReplay } from './replay.ts'
import { copyPlain } from './snapshot.ts'

describe('random streams', () => {
  it('match the published output of the reference C code', () => {
    // As given in the tests of the Rust crate rand_xoshiro, made there with version 1.1 of the C code.
    const s: Stream = [1, 2, 3, 4]
    const reference = [
      11520, 0, 5927040, 70819200, 2031721883, 1637235492, 1287239034, 3734860849, 3729100597, 4258142804,
    ]
    expect(reference.map(() => nextWord(s))).toEqual(reference)
  })
  it('come from the seed in this way, for good', () => {
    expect(seedStreams(12345)).toEqual({
      rules: [3283241497, 613117429, 2940958500, 516375437],
      traits: [3419379077, 2271415404, 1843856441, 3763538745],
      visuals: [695851150, 2330452746, 1640497272, 419868400],
    })
  })
  it('stay from 0 up to 1', () => {
    const s: Stream = [0xffffffff, 0xffffffff, 7, 0x80000000]
    const drawn = Array.from({ length: 1000 }, () => nextFraction(s))
    expect(drawn.every((n) => n >= 0 && n < 1)).toBe(true)
    expect(new Set(drawn).size).toBeGreaterThan(990)
  })
})

describe('numbers', () => {
  it('sit on the grid, without -0, NaN or infinity', () => {
    expect([0.1, -0, -0.0001, Number.NaN, Number.POSITIVE_INFINITY].map(onGrid)).toEqual([
      102 / 1024,
      0,
      0,
      0,
      0,
    ])
  })
})

describe('budgets', () => {
  it('give one rule half, and all rules together the whole', () => {
    const budget = newBudget()
    const half = BUDGETS.loops / 2
    expect(takeBudget(budget, 'loops', half, true)).toBe(true)
    expect(takeBudget(budget, 'loops', 1, true)).toBe(false)
    budget.byRule.loops = 0
    expect(takeBudget(budget, 'loops', half, true)).toBe(true)
    budget.byRule.loops = 0
    expect(takeBudget(budget, 'loops', 1, true)).toBe(false)
    expect(budget.spent.loops).toBe(BUDGETS.loops)
  })
})

describe('hash', () => {
  it('is this, for good', () => {
    expect([0, 'Crab', [1.5, true, null], { a: -1 }].map(hashData)).toEqual([
      '8246e7fd681d2333',
      'e7d9bafc0b39c19f',
      '9a5e2fbf97f7c849',
      'eec4ae891039705f',
    ])
  })
  it('tells kinds, orders and lengths apart, but not the order of keys', () => {
    const all = [
      0,
      1,
      '1',
      true,
      false,
      null,
      '',
      [],
      [0],
      [0, 0],
      [[0]],
      {},
      { a: 1 },
      { a: 1, b: 1 },
      'ab',
      'ba',
    ]
    expect(new Set(all.map(hashData)).size).toBe(all.length)
    expect(hashData({ a: 1, b: 2 })).toBe(hashData({ b: 2, a: 1 }))
    expect(hashData(-0)).toBe(hashData(0))
  })
})

describe('input', () => {
  const frame = (more: Partial<InputFrame>): InputFrame => ({ ...noInput(), ...more })
  it('works out pressed, held and released, and never loses a quick tap', () => {
    let state = newInputState()
    const seen = [{ held: 1 }, { held: 1 }, {}, { pressed: 2 }, {}, { held: 1 }, { held: 1, pressed: 1 }].map(
      (f) => {
        state = nextInput(state, frame(f))
        return [state.pressed, state.held, state.released]
      },
    )
    expect(seen).toEqual([
      [1, 1, 0],
      [0, 1, 0],
      [0, 0, 1],
      [2, 2, 0],
      [0, 0, 2],
      [1, 1, 0],
      [1, 1, 0],
    ])
  })
  it('follows the first pointer that is down until it lifts', () => {
    const at = (id: number, state: 'down' | 'up' | 'hover', x: number) => ({ id, state, x: x * 16, y: 0 })
    let state = newInputState()
    const next = (...pointers: InputFrame['pointers']) => {
      state = nextInput(state, frame({ pointers }))
      const { id, held, pressed, released, x } = state.pointer
      return [id, held, pressed, released, x]
    }
    expect(next(at(1, 'hover', 5))).toEqual([1, false, false, false, 5])
    expect(next(at(1, 'hover', 5), at(2, 'down', 9))).toEqual([2, true, true, false, 9])
    expect(next(at(1, 'down', 5), at(2, 'down', 10))).toEqual([2, true, false, false, 10])
    expect(next(at(1, 'down', 5), at(2, 'up', 11))).toEqual([2, false, false, true, 11])
    expect(next(at(1, 'down', 5))).toEqual([1, true, true, false, 5])
    expect(next()).toEqual([null, false, false, true, 5])
  })
  it('says for each finger when it went down', () => {
    const at = (id: number, state: 'down' | 'up' | 'hover') => ({ id, state, x: 0, y: 0 })
    let state = newInputState()
    const next = (...pointers: InputFrame['pointers']) => {
      state = nextInput(state, frame({ pointers }))
      return state.pointers.map(({ id, pressed }) => `${id}${pressed ? '!' : ''}`).join(' ')
    }
    const seen = [
      next(at(1, 'down')),
      next(at(1, 'down'), at(2, 'down')),
      next(at(1, 'down'), at(2, 'down')),
      next(at(1, 'down'), at(2, 'up')),
      next(at(1, 'hover'), at(2, 'down')),
      next(at(2, 'down')),
      next(at(1, 'down'), at(2, 'down')),
    ]
    expect(seen).toEqual(['1!', '1 2!', '1 2', '1 2', '1 2!', '2', '1! 2'])
  })
  it('keeps the reply', () => {
    const reply = { box: 4, reply: 2 as const }
    expect(tidyFrame({ reply }).reply).toEqual(reply)
    expect(nextInput(newInputState(), frame({ reply })).reply).toEqual(reply)
  })
  it('is tidied into whole numbers that survive JSON', () => {
    const wild = {
      held: 0x80000000,
      axes: [1e9, -0.4, Number.NaN, 2],
      pointers: [{ id: 1, state: 'down', x: 1.5, y: 1 }],
    }
    const tidy = tidyFrame(wild as Partial<InputFrame>)
    expect(tidy.axes).toEqual([127, 0, 0, 2])
    expect(tidy.held).toBe(-0x80000000)
    expect(JSON.parse(JSON.stringify(tidy))).toEqual(tidy)
  })
})

describe('input log', () => {
  it('is cut clean: nothing of the part forgotten stays', () => {
    const log = newLog({ runtime: '0', project: '', seed: 1, scene: 's_a', saved: {} }, '')
    for (let i = 0; i < 130; i++) {
      addFrame(log, tidyFrame({ held: i }), '')
      if ((i + 1) % 60 === 0) log.hashes.push(`after ${i}`)
    }
    cutLog(log, 119)
    expect([log.steps, log.hashes, log.changes.at(-1)]).toEqual([
      119,
      ['after 59'],
      { step: 118, change: { held: 118 } },
    ])
    expect(log.last).toEqual(tidyFrame({ held: 118 }))
    cutLog(log, 60)
    expect(log.hashes).toEqual(['after 59'])
    cutLog(log, 59)
    expect(log.hashes).toEqual([])
  })
  it('a replay may be long, but not absurd or damaged, and costs only its changes', () => {
    const day = 24 * 60 * 60 * 60
    const long = framesOf({
      steps: day,
      changes: [
        [7, { held: 1 }],
        [day - 8, { held: 2 }],
      ],
    })
    expect([0, 6, 7, day - 2, day - 1].map((step) => long.at(step)?.held)).toEqual([0, 0, 1, 1, 2])
    const damaged: [unknown, unknown][] = [
      [3e8, []],
      [Number.NaN, []],
      [-1, []],
      [1.5, []],
      ['9', []],
      [9, null],
      [9, [null]],
      [9, [[1]]],
      [9, [[-1, {}]]],
      [9, [[0.5, {}]]],
      [9, [[9, {}]]],
      [
        9,
        [
          [1, {}],
          [0, {}],
        ],
      ],
      [9, [[1, { pointers: 3 }]]],
    ]
    for (const [steps, changes] of damaged) {
      expect(() => framesOf({ steps, changes } as Parameters<typeof framesOf>[0])).toThrow('damaged')
    }
  })
  const frames = fc.array(
    fc.record<Partial<InputFrame>>(
      {
        held: fc.integer({ min: 0, max: 3 }),
        pressed: fc.integer({ min: 0, max: 1 }),
        axes: fc.constantFrom([0, 0, 0, 0], [9, 0, 0, -9]),
        reply: fc.constantFrom(null, { box: 1, reply: 2 as const }),
      },
      { requiredKeys: [] },
    ),
    { maxLength: 30 },
  )
  const start = { runtime: '0', project: '', seed: 1, scene: 's_a', saved: {} }
  it('gives back the frames it was given, also when cut and carried on', async () => {
    await fc.assert(
      fc.property(frames, frames, fc.nat(30), (before, after, at) => {
        const [one, two] = [before.map(tidyFrame), after.map(tidyFrame)]
        const log = newLog(start, '')
        for (const f of one) addFrame(log, f, '')
        cutLog(log, at)
        for (const f of two) addFrame(log, f, '')
        const replay = JSON.parse(JSON.stringify(toReplay(log, '')))
        const frames = framesOf(replay)
        const all = Array.from({ length: frames.steps }, (_, step) => frames.at(step))
        expect(all).toEqual([...one.slice(0, at), ...two])
        expect([frames.at(-1), frames.at(frames.steps)]).toEqual([null, null])
      }),
      { numRuns: 2000 },
    )
  })
})

describe('snapshots', () => {
  it('refuse anything but plain data', () => {
    for (const odd of [new Map(), new Date(), () => 0, [new Set()], { a: Symbol('x') }]) {
      expect(() => copyPlain(odd)).toThrow('plain data')
    }
  })
})

describe('nearest facing', () => {
  it('spec 02 example 29: moving by (1, 1)', () => {
    expect([0, 90, 180].map((was) => nearestFacing(90, 45, was))).toEqual([0, 90, 90])
    expect(nearestFacing(45, 45, 0)).toBe(45)
  })
  it('changes only when the new one is 5 degrees nearer', () => {
    // Between 0 and 45, the middle is 22.5. At 25 the gain is exactly 5.
    expect([24.9, 25, 26].map((d) => nearestFacing(45, d, 0, 5))).toEqual([0, 45, 45])
    expect(nearestFacing(45, 359, 0, 5)).toBe(0)
    expect(nearestFacing(90, 200, 45, 5)).toBe(180)
  })
})
