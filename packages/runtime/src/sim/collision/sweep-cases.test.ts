// Single cases of sweep(), with the numbers worked out by hand.
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BUDGETS, bodyOf, createCopy } from '../core/index.ts'
import { noInput } from '../core/input.ts'
import { nextFraction, seedStreams } from '../core/random.ts'
import type { World } from '../core/world.ts'
import { findContacts, fitShapes, type SweepOptions, sweep } from './index.ts'
import { copyAt, makeRoom, nextStep, place, type State, type TestRoom } from './testing.ts'

const SOLID = { solid: {} }
const LEDGE = { oneWayLedge: {} }
const THINGS = {
  /** 16 wide, 16 high, with its position at the top left. */
  hero: { box: [0, 0, 16, 16], tall: 16 },
  crate: { box: [0, 0, 16, 16], tall: 16, traits: SOLID },
  plank: { box: [0, 0, 48, 8], tall: 16, traits: LEDGE },
} satisfies TestRoom['things']
const room = (copies: TestRoom['copies'], more: Partial<TestRoom> = {}) =>
  makeRoom({ things: THINGS, copies, ...more })
/** Copy 0 goes. */
const go = (world: World, dx: number, dy: number, options: Partial<SweepOptions> = {}, dh = 0) =>
  sweep(world, copyAt(world, 0), { dx, dy, dh }, { mode: 'axes', ...options })
const names = (world: World, dx: number, dy: number, options: Partial<SweepOptions> = {}, dh = 0) => {
  const { hits } = go(world, dx, dy, options, dh)
  return hits.map(({ what, side, time }) => {
    const { kind } = what
    const id =
      kind === 'copy' ? what.serial : kind === 'tile' ? `${what.column},${what.row},${what.at}` : what.side
    return [kind, id, side, time]
  })
}
const BOTH = ['axes', 'path'] as const

describe('walls', () => {
  it.each(BOTH)('stop it exactly, and are named with side and time (%s)', (mode) => {
    const world = room([
      ['hero', 0, 0],
      ['crate', 40, 0],
    ])
    expect(go(world, 48, 0, { mode })).toEqual({
      x: 24,
      y: 0,
      height: 0,
      hits: [{ copy: 1, what: { kind: 'copy', serial: 2 }, side: 0, time: 0.5 }],
      inside: [],
    })
    expect(go(world, 24, 0, { mode })).toMatchObject({ x: 24, hits: [] })
    place(copyAt(world, 0), { x: 24, y: 0, height: 0 })
    expect(go(world, 1, 0, { mode })).toMatchObject({ x: 24, hits: [{ time: 0 }] })
    expect(go(world, 0, 500, { mode })).toMatchObject({ x: 24, y: 500, hits: [] })
    expect(go(world, -500, 0, { mode })).toMatchObject({ x: -476, hits: [] })
  })
  it.each(BOTH)('cannot be passed at any speed, from any side (%s)', (mode) => {
    const map = ['...', '.#.', '...']
    const from = [
      [0, 16],
      [32, 16],
      [16, 0],
      [16, 32],
    ] as const
    for (const far of [17, 1000, 1e6, 1e300, Number.MAX_VALUE]) {
      for (const [x, y] of from) {
        const world = room([['hero', x, y]], { map })
        const [dx, dy] = [Math.sign(16 - x) * far, Math.sign(16 - y) * far]
        expect(go(world, dx, dy, { mode })).toMatchObject({ x, y, hits: [{ time: 0 }] })
        const crates = room([
          ['hero', x * 9, y * 9],
          ['crate', 144, 144],
        ])
        const end = go(crates, far > 1e9 ? dx : dx * 9, far > 1e9 ? dy : dy * 9, { mode })
        expect([end.x, end.y]).toEqual([
          x === 16 ? 144 : x < 16 ? 128 : 160,
          y === 16 ? 144 : y < 16 ? 128 : 160,
        ])
      }
    }
  })
  it('treat a move that is not a number as none', () => {
    const world = room([['hero', 5, 6]])
    expect(go(world, Number.NaN, Number.POSITIVE_INFINITY)).toMatchObject({ x: 5, y: 6 })
  })
  it('are slid along by an axis mover, and stop a path mover', () => {
    const world = room([
      ['hero', 0, 0],
      ['crate', 24, 0],
    ])
    expect(go(world, 16, 8)).toMatchObject({ x: 8, y: 8 })
    expect(go(world, 16, 8, { mode: 'path' })).toMatchObject({ x: 8, y: 4, hits: [{ side: 0, time: 0.5 }] })
  })
  it('let a Copy of any size rest exactly, and stay out of them', async () => {
    const sizes = fc.integer({ min: 1, max: 20000 }).map((n) => n / 100)
    const at = fc.integer({ min: 0, max: 30 * 1024 }).map((n) => n / 1024)
    const by = fc.double({ min: -300, max: 300, noNaN: true })
    await fc.assert(
      fc.property(
        sizes,
        sizes,
        at,
        at,
        by,
        by,
        fc.constantFrom(...BOTH),
        (size, other, x, y, dx, dy, mode) => {
          const world = room(
            [
              ['hero', 100 + x, 100 + y, { size }],
              ['crate', 160, 20 + y, { size: other }],
              ['crate', 90, 170, { size: other }],
            ],
            { map: ['#'.repeat(20), ...Array(18).fill(`#${'.'.repeat(18)}#`), '#'.repeat(20)] },
          )
          const hero = copyAt(world, 0)
          const start = go(world, 0, 0)
          for (const [mx, my] of [
            [dx, dy],
            [dy, -dx],
            [-dx, dx],
          ] as const) {
            const from = go(world, 0, 0).inside
            const end = go(world, mx, my, { mode })
            expect([Number.isInteger(end.x * 1024), Number.isInteger(end.y * 1024)]).toEqual([true, true])
            place(hero, end)
            // Nothing it was outside of is around it now.
            const kept = go(world, 0, 0).inside.map((what) => JSON.stringify(what))
            expect(from.map((what) => JSON.stringify(what))).toEqual(expect.arrayContaining(kept))
          }
          if (start.inside.length === 0) {
            const body = bodyOf(world, hero)!
            expect(body.x0).toBeGreaterThanOrEqual(16 - 1 / 1024)
            expect(body.x1).toBeLessThanOrEqual(304 + 1 / 1024)
            expect(body.y0).toBeGreaterThanOrEqual(16 - 1 / 1024)
            expect(body.y1).toBeLessThanOrEqual(304 + 1 / 1024)
          }
        },
      ),
      { numRuns: 1000 },
    )
  })
})

describe('joins', () => {
  const floor = ['..........', '..........', '##########', '##########']
  it('of tiles never catch a walker, whatever its speed', () => {
    const world = room([['hero', 0, 16]], { map: floor })
    const hero = copyAt(world, 0)
    for (let i = 0; hero.x < 140; i++) {
      const end = go(world, 0.3 + (i % 7), 5)
      expect(end.hits.every(({ side }) => side === 90)).toBe(true)
      expect(end.y).toBe(16)
      expect(end.x).toBeGreaterThan(hero.x)
      place(hero, end)
    }
  })
  it('of tiles or crates do not turn a ball sideways', () => {
    const crates = Array.from({ length: 8 }, (_, i): TestRoom['copies'][number] => ['crate', i * 16, 32])
    for (const world of [room([['hero', 0, 0]], { map: floor }), room([['hero', 0, 0], ...crates])]) {
      for (let x = 20; x < 60; x += 0.25) {
        place(copyAt(world, 0), { x, y: 0, height: 0 })
        for (const dx of [32, 16, -32, 8, 3]) {
          expect(go(world, dx, 32, { mode: 'path' }).hits.map(({ side }) => side)).toEqual([90])
        }
      }
    }
  })
  it('name both tiles for a walker, but one for a ball: the one with more under it', () => {
    const world = room([['hero', 4, 10]], { map: floor })
    expect(names(world, 0, 12)).toEqual([
      ['tile', '0,2,0', 90, 0.5],
      ['tile', '1,2,0', 90, 0.5],
    ])
    expect(names(world, 0, 12, { mode: 'path' })).toEqual([['tile', '0,2,0', 90, 0.5]])
    place(copyAt(world, 0), { x: 12, y: 10, height: 0 })
    expect(names(world, 0, 12, { mode: 'path' })).toEqual([['tile', '1,2,0', 90, 0.5]])
  })
  it('of two crates: a ball names one, whichever was made first, and touches both', () => {
    for (const xs of [
      [0, 16],
      [16, 0],
    ] as const) {
      const world = room([
        ['hero', 4, 0],
        ['crate', xs[0], 32],
        ['crate', xs[1], 32],
      ])
      const [hit] = go(world, 0, 32, { mode: 'path' }).hits
      const { what } = hit!
      expect(what.kind === 'copy' && copyAt(world, what.serial - 1).x).toBe(0)
      expect(world.hits.map(({ what }) => what.kind === 'copy' && what.serial).sort()).toEqual([2, 3])
    }
  })
  it('come before the scene edge, and Copies before tiles', () => {
    const world = room(
      [
        ['hero', 0, 0],
        ['crate', 32, 0],
      ],
      { map: ['..#'], width: 32 },
    )
    expect(names(world, 32, 0, { mode: 'path', edges: [0] })).toEqual([['copy', 2, 0, 0.5]])
    expect(names(world, 32, 0, { edges: [0] }).map(([kind]) => kind)).toEqual(['copy', 'tile', 'edge'])
  })
})

describe('corners', () => {
  it('send a ball back on both axes when met exactly', () => {
    const world = room([
      ['hero', 0, 0],
      ['crate', 32, 32],
    ])
    expect(names(world, 32, 32, { mode: 'path' })).toEqual([
      ['copy', 2, 0, 0.5],
      ['copy', 2, 90, 0.5],
    ])
    expect(go(world, 32, 32, { mode: 'path' })).toMatchObject({ x: 16, y: 16 })
    // Just past, it meets one side only.
    copyAt(world, 0).x = 1 / 1024
    expect(names(world, 32, 32, { mode: 'path' }).map(([, , side]) => side)).toEqual([90])
  })
  it('of a room stop both axes', () => {
    const world = room([['hero', 16, 16]], { map: ['...', '..#', '.#.'] })
    expect(names(world, 8, 8, { mode: 'path' })).toEqual([
      ['tile', '2,1,0', 0, 0],
      ['tile', '1,2,0', 90, 0],
    ])
    expect(go(world, 8, 8)).toMatchObject({ x: 16, y: 16 })
  })
})

describe('close calls along a line', () => {
  it('a shape whose edges are off the grid still stops on it, on every side', () => {
    const more: TestRoom['things'] = { ...THINGS, odd: { box: [-7, -7, 13, 13], tall: 16 } }
    for (const [dx, dy] of [
      [99, 0],
      [0, 99],
      [-99, 0],
      [0, -99],
    ] as const) {
      const map = ['#####', '#...#', '#...#', '#...#', '#####']
      const world = room([['odd', 40, 40, { size: 33 }]], { map, things: more })
      const { x, y, hits } = go(world, dx, dy)
      expect([hits.length, Number.isInteger(x * 1024), Number.isInteger(y * 1024)]).toEqual([1, true, true])
    }
  })
  it('a corner that is only grazed does not stop it', () => {
    const world = room([
      ['hero', 0, 0],
      ['crate', 0, 32],
    ])
    expect(go(world, 32, 32, { mode: 'path' })).toMatchObject({ x: 32, y: 32, hits: [] })
    copyAt(world, 1).x = 1 / 1024
    expect(go(world, 32, 32, { mode: 'path' }).hits).toHaveLength(1)
  })
  it('rounding to the grid never ends inside a corner it has just passed', async () => {
    // It passes one corner by less than the grid, and meets a wall at any moment from then on.
    const tiny = fc.integer({ min: 1, max: 3000 })
    await fc.assert(
      fc.property(tiny, tiny, tiny, tiny, (a, b, c, d) => {
        const [dx, dy] = [20 + a / 1024, 20 + b / 1024]
        // Its bottom right corner grazes one crate, and it meets the underside of another at that moment or just after.
        const world = room([
          ['hero', 0, 40],
          ['crate', 0, 0],
          ['crate', 0, 0],
        ])
        const t = 0.1 + c / 4000
        const near = (n: number) => Math.round(n * 1024) / 1024
        const [x, y] = [near(dx * t), near(40 - dy * t)]
        place(copyAt(world, 1), { x: x + 16, y: y + 16, height: 0 })
        place(copyAt(world, 2), { x, y: y - 16 - (d % 4) / 1024, height: 0 })
        const hero = copyAt(world, 0)
        const before = go(world, 0, 0).inside
        place(hero, go(world, dx, -dy, { mode: 'path' }))
        for (const what of go(world, 0, 0).inside) expect(before).toContainEqual(what)
      }),
      { numRuns: 5000 },
    )
  })
  it('of two in the way, only the nearer is named; of two alike, the one further north-west', () => {
    for (const mode of BOTH) {
      const world = room([
        ['hero', 0, 0],
        ['crate', 60, 0],
        ['crate', 40, 0],
      ])
      expect(names(world, 96, 0, { mode })).toEqual([['copy', 3, 0, 0.25]])
      expect(world.hits.length).toBe(1)
    }
    for (const xs of [
      [0, 16],
      [16, 0],
    ] as const) {
      const world = room([
        ['hero', 8, 0],
        ['crate', xs[0], 32],
        ['crate', xs[1], 32],
      ])
      expect(names(world, 0, 32, { mode: 'path' })[0]![1]).toBe(xs[0] === 0 ? 2 : 3)
    }
  })
  it('hits come by time, not by axis', () => {
    const world = room([
      ['hero', 0, 0],
      ['crate', 32, 0],
      ['crate', 0, 20],
    ])
    expect(names(world, 32, 40).map(([, , side, time]) => [side, time])).toEqual([[0, 0.5]])
    const both = room([
      ['hero', 0, 0],
      ['crate', 32, 0],
      ['crate', 16, 20],
    ])
    expect(names(both, 32, 40).map(([, , side, time]) => [side, time])).toEqual([
      [90, 0.1],
      [0, 0.5],
    ])
  })
  it('a ledge beside the wall that stops a ball is not touched', () => {
    const world = room([
      ['hero', 0, 28],
      ['crate', 32, 24],
      ['plank', 32, 40],
    ])
    go(world, 32, 0, { mode: 'path' })
    expect(world.hits.map(({ what }) => what)).toEqual([{ kind: 'copy', serial: 2 }])
  })
})

describe('One-way Ledges', () => {
  const over = (y: number, more: TestRoom['copies'] = []) =>
    room([['hero', 20, y], ['plank', 0, 32], ...more])
  it.each(BOTH)('stop only what comes down on them from above (%s)', (mode) => {
    expect(go(over(0), 0, 40, { mode })).toMatchObject({ y: 16, hits: [{ side: 90, time: 0.4 }] })
    expect(go(over(16), 0, 1, { mode })).toMatchObject({ y: 16 })
    expect(go(over(16.25), 0, 40, { mode })).toMatchObject({ y: 56.25, hits: [] })
    expect(go(over(50), 0, -50, { mode })).toMatchObject({ y: 0, hits: [] })
    expect(go(over(30), 0, 5, { mode }).inside).toEqual([])
    expect(go(over(0), 0, 40, { mode, ledges: false })).toMatchObject({ y: 40, hits: [] })
    expect(go(over(0), 0, 40, { mode, ignore: [{ kind: 'copy', serial: 2 }] })).toMatchObject({ y: 40 })
    const beside = room([
      ['hero', 60, 30],
      ['plank', 0, 32],
    ])
    expect(go(beside, -60, 0, { mode })).toMatchObject({ x: 0, hits: [] })
    expect(go(beside, -60, 1, { mode })).toMatchObject({ x: 0, y: 31, hits: [] })
  })
  it.each(BOTH)('can be tiles, with the next one below (%s)', (mode) => {
    const map = ['...', '...', '---', '---']
    expect(go(room([['hero', 8, 0]], { map }), 0, 99, { mode })).toMatchObject({ y: 16 })
    expect(go(room([['hero', 8, 17]], { map }), 0, 99, { mode })).toMatchObject({ y: 32 })
    expect(go(room([['hero', 8, 60]], { map }), 0, -60, { mode })).toMatchObject({ y: 0 })
    expect(go(room([['hero', 8, 0]], { map }), 0, 99, { mode, ledges: false })).toMatchObject({ y: 99 })
    const ignore = [0, 1].map((column) => ({ kind: 'tile', layer: 'l_main', column, row: 2, at: 0 }) as const)
    expect(go(room([['hero', 8, 0]], { map }), 0, 99, { mode, ignore })).toMatchObject({ y: 32 })
  })
  it.each(BOTH)('that rose past the feet in this step still carry (%s)', (mode) => {
    const world = room(
      [
        ['hero', 20, 14],
        ['plank', 0, 32, {}],
      ],
      {
        things: { ...THINGS, plank: { ...THINGS.plank, traits: { oneWayLedge: {}, pathFollower: {} } } },
      },
    )
    const seen: unknown[] = []
    nextStep(world, (w) => {
      const [hero, plank] = [copyAt(w, 0), copyAt(w, 1)]
      plank.y = 28
      seen.push(sweep(w, hero, { dx: 0, dy: 1, dh: 0 }, { mode }).y)
      seen.push(sweep(w, hero, { dx: 100, dy: 1, dh: 0 }, { mode: 'axes' }).y)
      seen.push(sweep(w, hero, { dx: 0, dy: -8, dh: 0 }, { mode }).y)
      hero.y = 17 // It was above before the step, so it still counts.
      seen.push(sweep(w, hero, { dx: 0, dy: 1, dh: 0 }, { mode }).y)
      hero.before.y = 17 // But now it was not.
      seen.push(sweep(w, hero, { dx: 0, dy: 1, dh: 0 }, { mode }).y)
    })
    expect(seen).toEqual([12, 15, 6, 12, 18])
  })
  it('that did not rise lift nobody who was pushed through them, and the highest of two wins', () => {
    const ledge = { ...THINGS.plank, traits: { oneWayLedge: {}, pathFollower: {} } }
    const world = room(
      [
        ['hero', 20, 14],
        ['plank', 0, 32],
        ['plank', 0, 34],
      ],
      { things: { ...THINGS, plank: ledge } },
    )
    const down = (w: World) => sweep(w, copyAt(w, 0), { dx: 0, dy: 1, dh: 0 }, { mode: 'axes' }).y
    nextStep(world, (w) => {
      copyAt(w, 0).y = 20
      expect(down(w)).toBe(21)
      copyAt(w, 1).y = 31
      copyAt(w, 2).y = 30
      expect(down(w)).toBe(14)
      copyAt(w, 1).y = 29
      expect(down(w)).toBe(13)
    })
  })
  it.each(BOTH)('do not lift anyone into a ceiling (%s)', (mode) => {
    const world = room(
      [
        ['hero', 20, 14],
        ['plank', 0, 32],
        ['crate', 20, -2],
      ],
      {
        things: { ...THINGS, plank: { ...THINGS.plank, traits: { oneWayLedge: {}, pathFollower: {} } } },
      },
    )
    nextStep(world, (w) => {
      copyAt(w, 1).y = 28
      expect(sweep(w, copyAt(w, 0), { dx: 0, dy: 1, dh: 0 }, { mode })).toMatchObject({
        y: 15,
        hits: [],
      })
    })
  })
})

describe('height, in an isometric scene', () => {
  const iso = (copies: TestRoom['copies'], more: Partial<TestRoom> = {}) =>
    room(copies, { view: 'isometric', ...more })
  it.each(BOTH)('lets things pass over and under (%s)', (mode) => {
    const at = (height: number) =>
      go(
        iso([
          ['hero', 0, 0, { height }],
          ['crate', 40, 0, { height: 32 }],
        ]),
        100,
        0,
        { mode },
      ).x
    expect([0, 16, 16.25, 32, 47.75, 48].map(at)).toEqual([100, 100, 24, 24, 24, 100])
    const blocks: TestRoom['blocks'] = [
      [3, 0, 32, 1],
      [3, 0, 80, 1],
    ].map(([c, r, h]) => [c!, r!, h!, 0])
    const under = (height: number) => go(iso([['hero', 0, 0, { height }]], { blocks }), 100, 0, { mode }).x
    expect([0, 16, 17, 47, 48, 64, 65].map(under)).toEqual([100, 100, 32, 32, 100, 100, 32])
  })
  it.each(BOTH)('is ignored in a flat one, but kept (%s)', (mode) => {
    const world = room([
      ['hero', 0, 0, { height: 100 }],
      ['crate', 40, 0],
    ])
    expect(go(world, 100, 0, { mode }, -30)).toMatchObject({ x: 24, height: 70 })
    expect(go(world, 0, 0, { mode }, -300)).toMatchObject({ height: 0, hits: [] })
    const blocks: TestRoom['blocks'] = [[3, 0, 64, 0]]
    expect(go(room([['hero', 0, 0]], { blocks }), 100, 0, { mode })).toMatchObject({ x: 32 })
  })
  it.each(BOTH)('lands on tops, on blocks and on the ground, exactly or not (%s)', (mode) => {
    const world = iso(
      [
        ['hero', 0, 0, { height: 40 }],
        ['crate', 8, 0],
      ],
      { blocks: [[6, 0, 0, 0]] },
    )
    const down = (dh: number) => names(world, 0, 0, { mode }, dh)
    expect(down(-23)).toEqual([])
    expect(down(-24)).toEqual([['copy', 2, 'lower', 1]])
    expect(down(-48)).toEqual([['copy', 2, 'lower', 0.5]])
    expect(go(world, 0, 0, { mode }, -48).height).toBe(16)
    copyAt(world, 0).x = 90
    expect(down(-24)).toEqual([['tile', '6,0,0', 'lower', 1]])
    copyAt(world, 0).x = 200
    expect(down(-40)).toEqual([['edge', 'lower', 'lower', 1]])
    expect(down(-80)).toEqual([['edge', 'lower', 'lower', 0.5]])
    expect(down(-39)).toEqual([])
    copyAt(world, 0).height = 0
    expect(down(-1)).toEqual([['edge', 'lower', 'lower', 0]])
    expect(down(1)).toEqual([])
  })
  it.each(BOTH)('stops a rising head (%s)', (mode) => {
    const world = iso([
      ['hero', 0, 0],
      ['crate', 8, 0, { height: 40 }],
    ])
    expect(names(world, 0, 0, { mode }, 48)).toEqual([['copy', 2, 'higher', 0.5]])
    expect(go(world, 0, 0, { mode }, 24)).toMatchObject({ height: 24, hits: [] })
  })
  it('gives a shape with no height one pixel, and ledges and backdrops nothing', () => {
    const flatCrate = { ...THINGS, crate: { ...THINGS.crate, tall: 0 } }
    const over = (height: number, more: Partial<TestRoom> = {}) =>
      go(
        iso(
          [
            ['hero', 0, 0, { height }],
            ['crate', 40, 0],
          ],
          { things: flatCrate, ...more },
        ),
        100,
        0,
      ).x
    expect([0, 0.5, 1].map((height) => over(height))).toEqual([24, 24, 100])
    expect(
      go(
        iso(
          [
            ['hero', 0, 0, { height: 40 }],
            ['plank', 0, 0],
          ],
          { map: ['--'] },
        ),
        0,
        0,
        {},
        -40,
      ).hits,
    ).toHaveLength(1)
    expect(go(iso([['hero', 0, 0]], { map: ['..#'], tileTall: 0 }), 100, 0).x).toBe(16)
  })
  it('takes the axes in turn: a hop on to a crate is walked into first', () => {
    const world = iso([
      ['hero', 0, 0, { height: 10 }],
      ['crate', 20, 0],
    ])
    expect(go(world, 10, 0, {}, 10)).toMatchObject({ x: 4, height: 20 })
  })
})

describe('already inside', () => {
  it.each(BOTH)('a Solid does not stop it, others do (%s)', (mode) => {
    const world = room([
      ['hero', 0, 0],
      ['crate', 8, 0],
      ['crate', 40, 0],
    ])
    expect(go(world, 100, 0, { mode })).toMatchObject({ x: 24, inside: [{ kind: 'copy', serial: 2 }] })
    expect(go(world, -100, 0, { mode })).toMatchObject({ x: -100, hits: [] })
    place(copyAt(world, 0), { x: -8, y: 0, height: 0 })
    expect(go(world, 100, 0, { mode })).toMatchObject({ x: -8, inside: [] })
  })
  it('it can always walk out of a thick wall of tiles, but a shot meets the next one', () => {
    const map = Array(7).fill('#######')
    const world = room([['hero', 40, 40]], { map })
    expect(go(world, 200, 0)).toMatchObject({ x: 240, hits: [] })
    expect(go(world, 200, 0, { mode: 'path' })).toMatchObject({ x: 48 })
    expect(go(world, 0, 0).inside).toHaveLength(4)
    // With a way out, the rest of the wall holds.
    const shallow = room([['hero', 33, 1]], { map: ['.......', ...map] })
    expect(go(shallow, 200, 0)).toMatchObject({ x: 48 })
    expect(go(shallow, 0, -50)).toMatchObject({ y: -49 })
  })
})

describe('what counts', () => {
  it.each(BOTH)('edges asked for, exactly, even when already past (%s)', (mode) => {
    const world = room([['hero', 600, 20]])
    expect(go(world, 100, 0, { mode })).toMatchObject({ x: 700, hits: [] })
    expect(names(world, 48, 0, { mode, edges: [0] })).toEqual([['edge', 0, 0, 0.5]])
    expect(names(world, 48, 0, { mode, edges: [90, 180, 270] })).toEqual([])
    expect(go(world, 24, 0, { mode, edges: [0] })).toMatchObject({ x: 624, hits: [] })
    expect(names(world, 0, -40, { mode, edges: [270] })).toEqual([['edge', 270, 270, 0.5]])
    expect(go(world, 0, 1000, { mode, edges: [90] })).toMatchObject({ y: 344 })
    expect(go(world, -1200, 0, { mode, edges: [180] })).toMatchObject({
      x: 0,
      hits: [{ time: 0.5, side: 180 }],
    })
    copyAt(world, 0).x = 650
    expect(go(world, 5, 0, { mode, edges: [0] })).toMatchObject({ x: 650, hits: [{ time: 0 }] })
    expect(go(world, -5, 0, { mode, edges: [0] })).toMatchObject({ x: 645, hits: [] })
  })
  it('on a fixed layer the edges are those of the view, and only its own kind is met', () => {
    const copies: TestRoom['copies'] = [
      ['hero', 0, 0, { layer: 'l_hud' }],
      ['crate', 40, 0],
      ['crate', 80, 0, { layer: 'l_hud' }],
    ]
    const world = room(copies, { width: 2000, map: ['..#..'] })
    expect(go(world, 1000, 0)).toMatchObject({ x: 64 })
    copyAt(world, 0).y = 100
    expect(go(world, 1000, 0, { edges: [0] })).toMatchObject({ x: 624 })
    expect(go(room([['hero', 0, 0, { layer: 'l_hud' }]], { map: ['..#'], mapOn: 'l_hud' }), 50, 0).x).toBe(16)
    expect(go(room([['hero', 0, 0]], { map: ['..#'], mapOn: 'l_hud' }), 50, 0).x).toBe(50)
  })
  it('layers with parallax stop nothing; in a flat scene Copies on them are stopped', () => {
    const far = { layer: 'l_far' }
    expect(
      go(
        room([
          ['hero', 0, 0],
          ['crate', 40, 0, far],
        ]),
        90,
        0,
      ).x,
    ).toBe(90)
    expect(go(room([['hero', 0, 0]], { map: ['..#'], mapOn: 'l_far' }), 90, 0).x).toBe(90)
    expect(
      go(
        room([
          ['hero', 0, 0, far],
          ['crate', 40, 0],
        ]),
        90,
        0,
      ).x,
    ).toBe(24)
    expect(
      go(
        room(
          [
            ['hero', 0, 0, far],
            ['crate', 40, 0],
          ],
          { view: 'isometric' },
        ),
        90,
        0,
      ).x,
    ).toBe(90)
    expect(
      go(
        room([
          ['hero', 0, 0, { layer: 'l_other' }],
          ['crate', 40, 0],
        ]),
        90,
        0,
      ).x,
    ).toBe(24)
  })
  it('a Solid that affects one Group stops only its members, and one switched off stops nobody', () => {
    const things = { ...THINGS, crate: { ...THINGS.crate, traits: { solid: { affects: 'g_team' } } } }
    const x = (team: string[], change?: (crate: State) => void) => {
      const world = room(
        [
          ['hero', 0, 0],
          ['crate', 40, 0],
        ],
        { things, groups: { team } },
      )
      change?.(copyAt(world, 1))
      return go(world, 90, 0).x
    }
    expect([x(['hero']), x(['plank'])]).toEqual([24, 90])
    const off = (crate: State) => {
      crate.traits[0]!.on = false
    }
    const gone = (crate: State) => {
      crate.removed = true
    }
    const hidden = (crate: State) => {
      crate.visible = false
    }
    expect([x(['hero'], off), x(['hero'], gone), x(['hero'], hidden)]).toEqual([90, 90, 24])
  })
  it('a shape of none meets edges and the ground, and nothing else', () => {
    const things = { ...THINGS, hero: { tall: 0 } }
    const world = room(
      [
        ['hero', 0, 5, { height: 9 }],
        ['crate', 40, 0],
      ],
      { things, view: 'isometric', map: ['.#'] },
    )
    for (const mode of BOTH) {
      expect(go(world, 90, 0, { mode })).toMatchObject({ x: 90, inside: [] })
      expect(go(world, 700, 0, { mode, edges: [0] })).toMatchObject({ x: 640 })
      expect(go(world, 0, 0, { mode }, -18)).toMatchObject({
        height: 0,
        hits: [{ side: 'lower', time: 0.5 }],
      })
    }
  })
  it('a probe leaves no trace; a real sweep adds its hits', () => {
    const world = room([
      ['hero', 0, 0],
      ['crate', 24, 0],
    ])
    go(world, 50, 0, { probe: true })
    expect(world.hits).toEqual([])
    go(world, 50, 0)
    go(world, 50, 0, { mode: 'path' })
    expect(world.hits.map(({ what }) => what)).toEqual([
      { kind: 'copy', serial: 2 },
      { kind: 'copy', serial: 2 },
    ])
  })
  it('tiles that are not square have the height of the scene when flat, and the width on isometric ground', () => {
    const map = ['.', '.', '#']
    const y = (more: Partial<TestRoom>, layer = 'l_main') =>
      go(room([['hero', 0, 0, { layer }]], { map, tile: 32, tileHigh: 20, mapOn: layer, ...more }), 0, 500).y
    expect([y({}), y({ view: 'isometric' })]).toEqual([24, 48])
    expect([y({}, 'l_hud'), y({ view: 'isometric' }, 'l_hud')]).toEqual([24, 24])
    expect(y({ view: 'isometric' }, 'l_far')).toBe(500)
  })
  it.each(BOTH)('hits on tiles name the base of the block (%s)', (mode) => {
    // Bases 0 (the cell itself), 24.5 and 64, each 16 high.
    const map = ['...#', '....']
    const blocks: TestRoom['blocks'] = [
      [3, 0, 24.5, 0],
      [3, 0, 64, 0],
    ]
    const iso = (height: number) => room([['hero', 0, 0, { height }]], { view: 'isometric', map, blocks })
    const side = (height: number) => names(iso(height), 99, 0, { mode })
    expect([0, 20, 64, 45].map((height) => side(height).map(([, id]) => id))).toEqual([
      ['3,0,0'],
      ['3,0,24.5'],
      ['3,0,64'],
      [],
    ])
    // From above, from below, and inside.
    const over = room([['hero', 48, 0, { height: 90 }]], { view: 'isometric', map, blocks })
    expect(names(over, 0, 0, { mode }, -99)).toEqual([['tile', '3,0,64', 'lower', 10 / 99]])
    place(copyAt(over, 0), { x: 48, y: 0, height: 45 })
    expect(names(over, 0, 0, { mode }, 6)).toEqual([['tile', '3,0,64', 'higher', 0.5]])
    place(copyAt(over, 0), { x: 48, y: 0, height: 20 })
    expect(go(over, 0, 0, { mode }).inside).toEqual([
      { kind: 'tile', layer: 'l_main', column: 3, row: 0, at: 24.5 },
    ])
    // Only the one that is named is ignored.
    const ignore = [{ kind: 'tile', layer: 'l_main', column: 3, row: 0, at: 0 }] as const
    expect(names(iso(0), 99, 0, { mode, ignore })).toEqual([])
    expect(names(iso(20), 99, 0, { mode, ignore })).toHaveLength(1)
    // In a flat scene heights do not count, so a raised ledge is met on its row, by its own base.
    const flat = room([['hero', 48, -20]], { map: ['....', '....'], blocks: [[3, 1, 24, 1]] })
    expect(names(flat, 0, 40, { mode })).toEqual([['tile', '3,1,24', 90, 0.5]])
  })
  it('blocks outside the map, and tiles to ignore, are not there', () => {
    const world = room([['hero', 0, 16]], {
      map: ['....', '....'],
      blocks: [
        [5, 0, 0, 0],
        [0, 5, 0, 0],
        [-3, 1, 0, 0],
      ],
    })
    expect(go(world, 90, 0)).toMatchObject({ x: 90 })
    const inside = room([['hero', 4, 0]], { map: ['#'] })
    const ignore = [{ kind: 'tile', layer: 'l_main', column: 0, row: 0, at: 0 }] as const
    expect([go(inside, 0, 0).inside.length, go(inside, 0, 0, { ignore }).inside.length]).toEqual([1, 0])
  })
  it('without budget it stays where it is, and says so', () => {
    const world = room([
      ['hero', 0, 0],
      ['crate', 24, 0],
    ])
    world.budget.spent.pairsTested = BUDGETS.pairsTested
    expect(go(world, 50, 3)).toMatchObject({ x: 0, y: 0, hits: [] })
    expect(world.diagnostics.map(({ code }) => code)).toEqual(['runaway.pairsTested'])
  })
})

describe('Solids that move within the step', () => {
  const things: TestRoom['things'] = {
    ...THINGS,
    lift: { box: [0, 0, 48, 8], tall: 8, traits: { solid: {}, pathFollower: {} } },
  }
  it('are met where they are now, not where they were', () => {
    const world = room(
      [
        ['hero', 0, 0],
        ['lift', 300, 0],
        ['crate', 200, 100],
      ],
      { things },
    )
    const seen: number[] = []
    nextStep(world, (w) => {
      const [hero, lift, crate] = [0, 1, 2].map((i) => copyAt(w, i)) as [State, State, State]
      const look = (x: number, y: number) => {
        place(hero, { x, y, height: 0 })
        seen.push(sweep(w, hero, { dx: 280, dy: 0, dh: 0 }, { mode: 'axes' }).x)
      }
      look(0, 0)
      lift.x = 100
      look(0, 0)
      // A crate has no mover. It is pushed with a sweep, as 03 says.
      look(0, 100)
      place(crate, sweep(w, crate, { dx: -80, dy: 0, dh: 0 }, { mode: 'axes' }))
      look(0, 100)
      look(0, 0)
    })
    expect(seen).toEqual([280, 84, 184, 104, 84])
  })
  it('may be moved without a sweep if they fall, rest, rise, have a speed, a mover or Draggable', () => {
    const reasons: [string, (crate: State) => void][] = [
      ['crate', (crate) => Object.assign(crate, { falling: true })],
      ['crate', (crate) => Object.assign(crate, { support: { kind: 'edge', side: 'lower' } })],
      ['crate', (crate) => Object.assign(crate, { heightMove: { from: 0, to: 9, k: 0, n: 9 } })],
      ['crate', (crate) => Object.assign(crate, { vx: 5 })],
      ['crate', (crate) => Object.assign(crate, { vy: 5 })],
      ['crate', (crate) => Object.assign(crate, { movedBy: 'topDownMover' })],
      ['lift', () => {}],
      ['held', () => {}],
      ['pushed', () => {}],
    ]
    const more: TestRoom['things'] = {
      ...things,
      held: { ...THINGS.crate, traits: { solid: {}, draggable: {} } },
      pushed: { ...THINGS.crate, traits: { solid: {}, topDownMover: {} } },
    }
    for (const [thing, change] of reasons) {
      const world = room(
        [
          ['hero', 0, 0],
          [thing, 500, 200],
        ],
        { things: more },
      )
      nextStep(
        world,
        (w) => {
          place(copyAt(w, 1), { x: 100, y: 0, height: 0 })
          expect([thing, go(w, 300, 0).x]).toEqual([thing, 84])
        },
        (w) => change(copyAt(w, 1)),
      )
    }
  })
  it('that left their place without a word no longer block it', () => {
    const world = room([
      ['hero', 0, 0],
      ['crate', 100, 0],
    ])
    nextStep(world, (w) => {
      copyAt(w, 1).x = 200
      expect(go(w, 150, 0).x).toBe(150)
      // Its new place alone is asked about now.
      place(copyAt(w, 0), { x: 150, y: 0, height: 0 })
      expect(go(w, 100, 0).x).toBe(184)
      place(copyAt(w, 0), { x: 0, y: 0, height: 0 })
    })
    // Between steps, each sweep looks afresh.
    copyAt(world, 1).x = 50
    expect(go(world, 300, 0).x).toBe(34)
    fitShapes(world, noInput())
    world.step++
    copyAt(world, 1).x = 70
    expect(go(world, 300, 0).x).toBe(54)
  })
  it('that were made after the contacts, or in a step that broke off, are met', () => {
    const world = room([['hero', 0, 0]])
    const make = (x: number) => {
      const crate = createCopy(world, 't_crate', 'l_main', { x, y: 0, height: 0 })
      expect(go(world, 300, 0).x).toBe(x - 16)
      return crate
    }
    fitShapes(world, noInput())
    findContacts(world, noInput())
    make(200)
    fitShapes(world, noInput())
    world.step++
    make(100)
  })
  /** Spec 03, "Moving platforms", as sim/traits would do it. */
  function moveLift(world: World, lift: State, dx: number, dy: number): void {
    const others = world.copies.filter((copy) => copy.traits.length === 0)
    const top = lift.y
    const riders = others.filter((o) => o.y + 16 === top && o.x < lift.x + 48 && o.x + 16 > lift.x)
    const ignore = [{ kind: 'copy', serial: lift.serial }] as const
    for (const [mx, my] of [
      [dx, 0],
      [0, dy],
    ] as const) {
      lift.x += mx
      lift.y += my
      for (const rider of riders) {
        place(rider, sweep(world, rider, { dx: mx, dy: my, dh: 0 }, { mode: 'axes', ignore }))
      }
      for (const other of others) {
        const overlaps = () =>
          sweep(world, other, { dx: 0, dy: 0, dh: 0 }, { mode: 'axes', probe: true }).inside
        if (!overlaps().some((what) => what.kind === 'copy' && what.serial === lift.serial)) continue
        const push = {
          dx: mx > 0 ? lift.x + 48 - other.x : mx < 0 ? lift.x - other.x - 16 : 0,
          dy: my > 0 ? lift.y + 8 - other.y : my < 0 ? lift.y - other.y - 16 : 0,
          dh: 0,
        }
        const end = sweep(world, other, push, { mode: 'axes', ignore })
        if (end.hits.length > 0) other.squashed = true
        else place(other, end)
      }
    }
  }
  it('carry a rider for 10,000 steps without drifting', () => {
    const world = room(
      [
        ['hero', 116, 84],
        ['lift', 100, 100],
      ],
      { things },
    )
    for (let i = 0; i < 10_000; i++) {
      const t = i % 200
      const [dx, dy] = t < 100 ? [0.75, -0.5] : [-0.75, 0.5]
      nextStep(world, (w) => {
        moveLift(w, copyAt(w, 1), dx, dy)
        const hero = copyAt(w, 0)
        const end = sweep(w, hero, { dx: 0, dy: 1 / 6, dh: 0 }, { mode: 'axes' })
        expect(end.hits).toHaveLength(1)
        place(hero, end)
      })
    }
    expect([copyAt(world, 0), copyAt(world, 1)].map(({ x, y }) => [x, y])).toEqual([
      [116, 84],
      [100, 100],
    ])
  })
  it('push what is in the way, and squash what cannot go; it can then walk out', () => {
    const world = room(
      [
        ['hero', 150, 101],
        ['lift', 100, 100],
        ['crate', 180, 100],
      ],
      { things },
    )
    const [hero, lift] = [copyAt(world, 0), copyAt(world, 1)]
    const xs: number[] = []
    for (let i = 0; i < 6; i++) {
      nextStep(world, (w) => moveLift(w, lift, 4, 0))
      xs.push(hero.x)
      if (hero.squashed) break
    }
    expect([xs, hero.squashed]).toEqual([[152, 156, 160, 164, 164], true])
    expect(sweep(world, hero, { dx: -200, dy: 0, dh: 0 }, { mode: 'axes' })).toMatchObject({
      x: -36,
      hits: [],
    })
    expect(sweep(world, hero, { dx: 9, dy: 0, dh: 0 }, { mode: 'axes' })).toMatchObject({ x: 164 })
  })
})

describe('a top that is covered', () => {
  // Two crates in one square, from 32 to 48 across: tops at 16 and 32.
  const stack: TestRoom['blocks'] = [
    [2, 0, 0, 0],
    [2, 0, 16, 0],
  ]
  const iso = (copies: TestRoom['copies'], more: Partial<TestRoom> = {}) =>
    room(copies, { view: 'isometric', ...more })
  const fall = (world: World, dh: number, mode: SweepOptions['mode'], dx = 0) => {
    const { height, hits } = go(world, dx, 0, { mode }, dh)
    return [height, hits.map(({ what, side }) => [what.kind, side])]
  }
  const FLOOR = [0, [['edge', 'lower']]]
  it.each(BOTH)('does not stop a fall, which goes on to the ground (%s)', (mode) => {
    // It reaches 3 into the stack, inside the upper crate.
    expect(fall(iso([['hero', 19, 0, { height: 18 }]], { blocks: stack }), -40, mode)).toEqual(FLOOR)
    expect(fall(iso([['hero', 19, 0, { height: 16 }]], { blocks: stack }), -1, mode)).toEqual([15, []])
    // Beside it, over it, and in a stack of one, all is as before.
    expect(fall(iso([['hero', 16, 0, { height: 18 }]], { blocks: stack }), -40, mode)).toEqual(FLOOR)
    const top = [['tile', 'lower']]
    expect(fall(iso([['hero', 19, 0, { height: 40 }]], { blocks: stack }), -40, mode)).toEqual([32, top])
    expect(fall(iso([['hero', 19, 0, { height: 18 }]], { blocks: [[2, 0, 0, 0]] }), -40, mode)).toEqual([
      16,
      top,
    ])
  })
  it.each(BOTH)('in one fast fall, none of a high stack counts (%s)', (mode) => {
    const high = [0, 1, 2, 3, 4].map((n): [number, number, number, number] => [2, 0, n * 16, 0])
    expect(fall(iso([['hero', 19, 0, { height: 70 }]], { blocks: high }), -500, mode)).toEqual(FLOOR)
  })
  it.each(BOTH)('is one with something directly on it, and not one with a gap above (%s)', (mode) => {
    const gap: TestRoom['blocks'] = [
      [2, 0, 0, 0],
      [2, 0, 17, 0],
    ]
    expect(fall(iso([['hero', 19, 0, { height: 18 }]], { blocks: gap }), -40, mode)[0]).toBe(16)
  })
  it.each(BOTH)(
    'may be covered by Copies, by several together, and by what is ignored it is not (%s)',
    (mode) => {
      // A slab 48 wide and 16 high. The hero stands at 8 to 24 on it.
      const things = { ...THINGS, slab: { ...THINGS.crate, box: [0, 0, 48, 16] } } as TestRoom['things']
      const on = (crates: number[], more: Partial<TestRoom> = {}) =>
        iso(
          [
            ['hero', 8, 0, { height: 17 }],
            ['slab', 0, 0],
            ...crates.map((x): TestRoom['copies'][number] => ['crate', x, 0, { height: 16 }]),
          ],
          { things, ...more },
        )
      expect(fall(on([0]), -40, mode)[0]).toBe(16)
      expect(fall(on([9]), -40, mode)[0]).toBe(16)
      expect(fall(on([0, 16]), -40, mode)).toEqual(FLOOR)
      expect(fall(on([8]), -40, mode)).toEqual(FLOOR)
      // Half by a Copy and half by a block.
      expect(fall(on([0], { blocks: [[1, 0, 16, 0]] }), -40, mode)).toEqual(FLOOR)
      const ignore = [{ kind: 'copy', serial: 3 }] as const
      expect(go(on([8]), 0, 0, { mode, ignore }, -40).height).toBe(16)
      const tile = [{ kind: 'tile', layer: 'l_main', column: 2, row: 0, at: 16 }] as const
      const stacked = iso([['hero', 19, 0, { height: 17 }]], { blocks: stack })
      expect(go(stacked, 0, 0, { mode, ignore: tile }, -40).height).toBe(16)
    },
  )
  it('still stops a mover from the side', () => {
    for (const mode of BOTH) {
      const world = iso([['hero', 0, 0, { height: 4 }]], { blocks: stack })
      expect(go(world, 90, 0, { mode }, -1).x).toBe(16)
    }
  })
  it('is judged where a slanted fall reaches it', () => {
    // From inside the upper crate of one stack to the free top of the next, 16 further on.
    const blocks: TestRoom['blocks'] = [...stack!, [3, 0, 0, 0], [4, 0, 0, 0]]
    const world = iso([['hero', 40, 0, { height: 20 }]], { blocks })
    expect(fall(world, -8, 'path', 40)).toEqual([16, [['tile', 'lower']]])
  })
  it('is still a ceiling from below, and a corner', () => {
    const above = stack!.map(([c, r, at, tile]): [number, number, number, number] => [c, r, at + 40, tile])
    for (const mode of BOTH) {
      expect(fall(iso([['hero', 19, 0]], { blocks: above }), 90, mode)).toEqual([24, [['tile', 'higher']]])
    }
    // 8 to go to its side and 4 to its top, at the same moment.
    const end = go(
      iso([['hero', 8, 0, { height: 20 }]], { blocks: [[2, 0, 0, 0]] }),
      16,
      0,
      { mode: 'path' },
      -8,
    )
    expect([end.x, end.height]).toEqual([16, 16])
  })
  it('is judged where the fall ends, not where it begins, and without rounding', () => {
    // A slab from 0 to 48, with a crate on its first 16.
    const things = { ...THINGS, slab: { ...THINGS.crate, box: [0, 0, 48, 16] } } as TestRoom['things']
    const from = (x: number, height: number) =>
      iso(
        [
          ['hero', x, 0, { height }],
          ['slab', 0, 0],
          ['crate', 0, 0, { height: 16 }],
        ],
        { things },
      )
    expect(fall(from(8, 20), -8, 'path', -16)).toEqual([12, []])
    expect(fall(from(0, 20), -8, 'path', 16)[0]).toBe(16)
    // A third of a pixel is not on the grid: it ends at 341 / 1024, exactly under the crate.
    const world = iso(
      [
        ['hero', 0, 0, { height: 17 }],
        ['slab', 0, 0],
        ['crate', 341 / 1024, 0, { height: 16 }],
      ],
      { things },
    )
    expect(fall(world, -3, 'path', 1)).toEqual([14, []])
  })
  it('keeps what already rests on it', () => {
    const world = iso([['hero', 19, 0, { height: 16 }]], { blocks: stack })
    copyAt(world, 0).support = { kind: 'tile', layer: 'l_main', column: 2, row: 0, at: 0 }
    expect(fall(world, -1, 'axes')).toEqual([16, [['tile', 'lower']]])
  })
  it('never holds anyone, and a free one always does: against looking at each pixel', async () => {
    const at = (max: number) => fc.integer({ min: 0, max })
    const block = fc.tuple(at(3), at(3), fc.constantFrom(0, 16, 16, 32, 40), fc.constant(0))
    const crate = fc.tuple(at(50), at(50), fc.constantFrom(0, 16, 20, 32))
    await fc.assert(
      fc.property(
        fc.uniqueArray(block, { maxLength: 24, selector: String }),
        fc.array(crate, { maxLength: 5 }),
        fc.tuple(at(50), at(50), at(70)),
        fc.constantFrom(...BOTH),
        (blocks, crates, [x, y, height], mode) => {
          const world = iso(
            [
              ['hero', x, y, { height }],
              ...crates.map(([cx, cy, h]): TestRoom['copies'][number] => ['crate', cx, cy, { height: h }]),
            ],
            { blocks: blocks as [number, number, number, number][] },
          )
          const solids = [...blocks.map(([c, w, h]) => [c * 16, w * 16, h] as const), ...crates]
          let best = 0
          for (let px = x; px < x + 16; px++) {
            for (let py = y; py < y + 16; py++) {
              const here = solids.filter(([a, b]) => px >= a && px < a + 16 && py >= b && py < b + 16)
              for (const [, , low] of here) {
                const top = low + 16
                const free = !here.some(([, , other]) => other <= top && other + 16 > top)
                if (free && top <= height) best = Math.max(best, top)
              }
            }
          }
          expect(go(world, 0, 0, { mode }, -99).height).toBe(best)
        },
      ),
      { numRuns: 1500 },
    )
  })
})

describe('a long random walk', () => {
  it('of many never ends inside a wall, flat or not, on axes or along lines', async () => {
    const letter = fc.constantFrom('.', '.', '.', '#', '-')
    const map = fc.array(
      fc.array(letter, { minLength: 12, maxLength: 12 }).map((r) => r.join('')),
      { minLength: 12, maxLength: 12 },
    )
    await fc.assert(
      fc.property(
        map,
        fc.nat(),
        fc.constantFrom('flat', 'isometric'),
        fc.constantFrom(33, 100, 71.7),
        (rows, seed, view, size) => {
          const { rules: random } = seedStreams(seed)
          const world = room(
            Array.from({ length: 14 }, (_, i): TestRoom['copies'][number] => [
              i < 8 ? 'hero' : 'crate',
              (i * 37) % 180,
              (i * 61) % 180,
              { size, height: view === 'flat' ? 0 : (i * 7) % 30 },
            ]),
            {
              map: rows,
              view,
              blocks:
                view === 'flat'
                  ? []
                  : [
                      [3, 3, 24, 0],
                      [6, 6, 20, 0],
                    ],
            },
          )
          const next = () => nextFraction(random) * 2 - 1
          for (let step = 0; step < 40; step++) {
            nextStep(world, (w) => {
              w.copies.slice(0, 8).forEach((copy, i) => {
                const inside = (from: State) =>
                  sweep(w, from, { dx: 0, dy: 0, dh: 0 }, { mode: 'axes', probe: true }).inside
                const before = inside(copy).map((what) => JSON.stringify(what))
                const fast = step % 10 === 0 ? 5000 : 9
                const move = { dx: next() * fast, dy: next() * fast, dh: next() * 9 }
                place(copy, sweep(w, copy, move, { mode: i % 2 ? 'axes' : 'path', edges: [0, 90, 180, 270] }))
                for (const what of inside(copy)) {
                  if (before.length === 0) expect(before).toContain(JSON.stringify(what))
                }
              })
            })
          }
        },
      ),
      { numRuns: 60 },
    )
  })
})
