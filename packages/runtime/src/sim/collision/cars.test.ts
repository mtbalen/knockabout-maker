import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BUDGETS, bodyOf } from '../core/index.ts'
import { copyAt, makeRoom, nextStep, type TestRoom } from './testing.ts'

const round = { circle: [0, 0, 10] as [number, number, number], tall: 16 }
const things: TestRoom['things'] = {
  car: { ...round, traits: { car: {} } },
  heavy: { ...round, traits: { car: { weight: 220 } } },
  light: { ...round, traits: { car: { weight: 80 } } },
  calm: { ...round, traits: { car: { bumpsCars: false } } },
  long: { box: [-30, -5, 60, 10], tall: 16, traits: { car: {} } },
  walker: { ...round, traits: { topDownMover: {} } },
  wall: { box: [0, -50, 16, 100], tall: 16, traits: { solid: {} } },
}
const asks: TestRoom['asks'] = [
  ['copy.touches', 'any_car', 'any_car'],
  ['copy.touches', 'any_car', 'any_solid'],
]
const run = (copies: TestRoom['copies'], speeds: [number, number][] = [], more: Partial<TestRoom> = {}) => {
  const world = makeRoom({ things, copies, asks, ...more })
  // In phase 3, because phase 2 decides velocities. They stay where they are until they are parted.
  nextStep(world, () => {
    speeds.forEach(([vx, vy], i) => {
      Object.assign(copyAt(world, i), { vx, vy })
    })
  })
  return world
}
const at = (world: ReturnType<typeof run>) => world.copies.map(({ x, y }) => [x, y])

describe('Cars', () => {
  it('that overlap part, the light one further, whichever was made first (09, test 7)', () => {
    const world = run([
      ['heavy', 100, 100],
      ['light', 115, 100],
    ])
    // 5 px of overlap: 80/300 and 220/300 of it.
    expect(copyAt(world, 0).x).toBeCloseTo(100 - (5 * 80) / 300, 2)
    expect(copyAt(world, 1).x).toBeCloseTo(115 + (5 * 220) / 300, 2)
    expect(
      at(
        run([
          ['light', 115, 100],
          ['heavy', 100, 100],
        ]),
      ).reverse(),
    ).toEqual(at(world))
    const mirrored = run([
      ['light', 85, 100],
      ['heavy', 100, 100],
    ])
    expect(copyAt(mirrored, 0).x).toBeCloseTo(200 - copyAt(world, 1).x, 2)
  })
  it('in the same place part along x (09, test 8)', () => {
    expect(
      at(
        run([
          ['car', 100, 100],
          ['car', 100, 100],
        ]),
      ),
    ).toEqual([
      [90, 100],
      [110, 100],
    ])
  })
  it('count as touching in that step, though they no longer overlap', () => {
    const world = run([
      ['car', 100, 100],
      ['car', 112, 100],
      ['car', 200, 100],
    ])
    expect(world.parted).toEqual([{ a: 1, b: 2 }])
    expect(world.contacts.touching).toEqual([{ a: 1, b: 2, time: 1, side: null }])
    expect(world.budget.spent.pairsTested).toBeGreaterThan(1)
    nextStep(world, () => {})
    expect([world.parted, world.contacts.touching, world.contacts.ended.length]).toEqual([[], [], 1])
  })
  it('exchange speed only when closing, by weight', () => {
    const hit = run(
      [
        ['heavy', 100, 100],
        ['light', 115, 100],
      ],
      [
        [100, 7],
        [-50, 0],
      ],
    )
    // They close at 150: k = 1.25 * 150 / 300 = 0.625.
    expect([copyAt(hit, 0).vx, copyAt(hit, 1).vx]).toEqual([100 - 0.625 * 80, -50 + 0.625 * 220])
    expect([copyAt(hit, 0).vy, copyAt(hit, 1).vy]).toEqual([7, 0])
    const apart = run(
      [
        ['car', 100, 100],
        ['car', 115, 100],
      ],
      [
        [-10, 0],
        [10, 0],
      ],
    )
    expect([copyAt(apart, 0).vx, copyAt(apart, 1).vx]).toEqual([-10, 10])
    expect(at(apart)).toEqual([
      [97.5, 100],
      [117.5, 100],
    ])
  })
  it('are never pushed into a wall, and touch it (09, test 9)', () => {
    const world = run([
      ['car', 104, 100],
      ['car', 118, 100],
      ['wall', 129, 100],
    ])
    expect(at(world).slice(0, 2)).toEqual([
      [101, 100],
      [119, 100],
    ])
    expect(world.contacts.touching.map(({ a, b, side }) => [a, b, side])).toEqual([
      [1, 2, null],
      [2, 3, 0],
    ])
  })
  it('do not bump other movers, Cars that will not, Cars on another kind of layer, or over their heads', () => {
    const stays = (copies: TestRoom['copies'], more?: Partial<TestRoom>) => {
      const world = run(copies, [], more)
      expect(at(world)).toEqual(copies.map(([, x, y]) => [x, y]))
      expect(world.parted).toEqual([])
    }
    stays([
      ['car', 100, 100],
      ['walker', 105, 100],
    ])
    stays([
      ['car', 100, 100],
      ['calm', 105, 100],
    ])
    stays([
      ['car', 100, 100],
      ['car', 105, 100, { layer: 'l_hud' }],
    ])
    stays([
      ['car', 100, 100],
      ['car', 114.25, 114.25],
    ])
    stays([
      ['long', 100, 100],
      ['long', 150, 100],
    ]) // Their ends overlap, but not the circles in the middle.
    const over: TestRoom['copies'] = [
      ['car', 100, 100],
      ['car', 105, 100, { height: 16 }],
    ]
    stays(over, { view: 'isometric' })
    expect(at(run(over))).toEqual([
      [92.5, 100],
      [112.5, 100],
    ])
  })
  it('spend the budget, stop with it, and pass over what is removed', () => {
    const world = makeRoom({
      things,
      copies: [
        ['car', 100, 100],
        ['car', 105, 100],
      ],
    })
    nextStep(world, () => {})
    expect([world.budget.spent.pairsTested, world.parted.length]).toEqual([1, 1])
    const spent = makeRoom({
      things,
      copies: [
        ['car', 100, 100],
        ['car', 105, 100],
      ],
    })
    nextStep(spent, (w) => {
      w.budget.spent.pairsTested = BUDGETS.pairsTested
    })
    expect(at(spent)).toEqual([
      [100, 100],
      [105, 100],
    ])
    expect(spent.diagnostics.map(({ code }) => code)).toEqual(['runaway.pairsTested'])
    const gone = makeRoom({
      things,
      copies: [
        ['car', 100, 100],
        ['car', 105, 100],
      ],
    })
    nextStep(gone, (w) => {
      copyAt(w, 1).removed = true
    })
    expect(at(gone)).toEqual([[100, 100]])
  })
  it('are taken in order of serial, each pair once, from where the last push left them', () => {
    const world = run([
      ['car', 100, 100],
      ['car', 110, 100],
      ['car', 120, 100],
    ])
    // 1 and 2 part to 95 and 115. Then 2 and 3 are 5 apart, so each goes 7.5.
    expect(at(world)).toEqual([
      [95, 100],
      [107.5, 100],
      [127.5, 100],
    ])
    expect(world.parted).toEqual([
      { a: 1, b: 2 },
      { a: 2, b: 3 },
    ])
  })
  it('in a crowd among walls never end inside one', async () => {
    const spot = fc.tuple(fc.integer({ min: 26, max: 150 }), fc.integer({ min: 26, max: 90 }))
    await fc.assert(
      fc.property(fc.array(spot, { minLength: 2, maxLength: 20 }), (spots) => {
        const map = ['###########', ...Array(6).fill('#.........#'), '###########']
        const world = makeRoom({ things, map, copies: spots.map(([x, y]) => ['car', x, y]) })
        for (let i = 0; i < 30; i++) nextStep(world, () => {})
        for (const copy of world.copies) {
          const { x0, y0, x1, y1 } = bodyOf(world, copy)!
          expect(x0 >= 16 && y0 >= 16 && x1 <= 160 && y1 <= 112).toBe(true)
        }
      }),
      { numRuns: 100 },
    )
  })
})
