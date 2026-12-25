import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { noInput } from '../core/input.ts'
import type { World } from '../core/world.ts'
import { fitShapes, sweep } from './index.ts'
import { copyAt, makeRoom, nextStep, place, type State, type TestRoom } from './testing.ts'

/** Its position is the middle of its feet. Solids stop it, because of its trait. */
const WALKS = { topDownMover: {} } as const
const things: TestRoom['things'] = {
  hero: {
    box: [-8, -16, 16, 16],
    tall: 16,
    traits: WALKS,
    looks: { wide: [-20, -16, 40, 16], high: [-8, -40, 16, 40] },
  },
  crate: { box: [0, 0, 16, 16], tall: 16, traits: { solid: {} }, looks: { long: [0, 0, 64, 16] } },
  ledge: { box: [0, 0, 16, 16], traits: { oneWayLedge: {} } },
}
const room = (copies: TestRoom['copies'], more: Partial<TestRoom> = {}) =>
  makeRoom({ things, copies, ...more })
const show = (copy: State, look: string, size = 100) => {
  copy.look = `k_${look}`
  copy.size = size
}
const seen = ({ x, y, hitLook, hitSize }: State) => [x, y, hitLook, hitSize]
/** Copy 0 changes, and a step passes. */
const change = (world: World, look: string, size?: number) => {
  show(copyAt(world, 0), look, size)
  nextStep(world)
  return seen(copyAt(world, 0))
}
const HERE = ['hero', 100, 100] as TestRoom['copies'][number]
const FITS = [100, 100, 'k_wide', 100]

describe('a new Look or size', () => {
  it('is taken at once where there is room, edges meeting included', () => {
    expect(change(room([HERE]), 'wide')).toEqual(FITS)
    expect(change(room([HERE, ['crate', 120, 84], ['crate', 64, 84]]), 'wide')).toEqual(FITS)
    expect(change(room([HERE, ['ledge', 110, 84]]), 'wide')).toEqual(FITS)
    const map = ['#', '.', '.', '.', '.', '.', '#'].map((c) => c.repeat(12))
    expect(change(room([['hero', 100, 96]], { map }), 'high')).toEqual([100, 96, 'k_high', 100])
  })
  it('pushes it out the shortest way', () => {
    expect(change(room([HERE, ['crate', 110, 84]]), 'wide')).toEqual([90, 100, 'k_wide', 100])
    expect(change(room([HERE, ['crate', 74, 84]]), 'wide')).toEqual([110, 100, 'k_wide', 100])
    const map = [...Array(6).fill('.'.repeat(12)), '.'.repeat(4) + '#'.repeat(4), '.'.repeat(12)]
    // Its head meets a tile that ends at 112, 38 above its feet at 150.
    expect(change(room([['hero', 100, 150]], { map }), 'high')).toEqual([100, 152, 'k_high', 100])
  })
  it('looks past the next obstacle, but no further than its own size', () => {
    const two = room([HERE, ['crate', 110, 84], ['crate', 60, 84]])
    expect(change(two, 'wide')).toEqual([100, 84, 'k_wide', 100])
    // Above and below are closed too, so it stays as it was, and only its picture changes.
    const shut: TestRoom['copies'] = [
      ['crate', 110, 84],
      ['crate', 60, 84],
      ['crate', 92, 60],
      ['crate', 92, 104],
    ]
    const world = room([HERE, ...shut])
    expect(change(world, 'wide')).toEqual([100, 100, 'k_hero', 100])
    expect(copyAt(world, 0).look).toBe('k_wide')
    nextStep(world)
    expect(seen(copyAt(world, 0))).toEqual([100, 100, 'k_hero', 100])
    copyAt(world, 1).x = 140
    nextStep(world)
    expect(seen(copyAt(world, 0))).toEqual(FITS)
  })
  it('never carries it through a wall', () => {
    // It grows to the right. The far side of the thin wall is nearer, but it is the wrong side.
    const world = makeRoom({
      things: {
        hero: { box: [0, 0, 8, 8], traits: WALKS, looks: { long: [0, 0, 60, 8] } },
        wall: { box: [0, -500, 2, 1000], traits: { solid: {} } },
      },
      copies: [
        ['hero', 0, 0],
        ['wall', 10, 0],
      ],
    })
    expect(change(world, 'long')).toEqual([-50, 0, 'k_long', 100])
  })
  it('counts size too, and tiles', () => {
    const map = ['..........', '......#...', '..........']
    const grow = (x: number, size: number) =>
      change(
        makeRoom({
          things: { hero: { box: [0, 0, 16, 16], traits: WALKS } },
          map,
          copies: [['hero', x, 16]],
        }),
        'hero',
        size,
      )
    expect(grow(78, 150)).toEqual([72, 16, 'k_hero', 150])
    // 16.16 is 16548 / 1024 on the grid.
    expect(grow(80, 101)).toEqual([96 - 16548 / 1024, 16, 'k_hero', 101])
  })
  it('does not free it from a Solid it was already inside', () => {
    expect(change(room([HERE, ['crate', 95, 90]]), 'wide')).toEqual(FITS)
  })
  it('counts height in an isometric scene', () => {
    const copies: TestRoom['copies'] = [HERE, ['crate', 110, 84, { height: 16 }]]
    expect(change(room(copies, { view: 'isometric' }), 'wide')).toEqual(FITS)
    expect(change(room(copies), 'wide')[0]).toBe(90)
  })
  it('leaves Path Followers where they are, and passes Solids that do not affect it', () => {
    const copies: TestRoom['copies'] = [HERE, ['crate', 110, 84]]
    const patrol = { ...things, hero: { ...things.hero, traits: { pathFollower: {} } } }
    expect(change(room(copies, { things: patrol }), 'wide')).toEqual(FITS)
    const picky = { ...things, crate: { ...things.crate, traits: { solid: { affects: 't_ledge' } } } }
    expect(change(room(copies, { things: picky }), 'wide')).toEqual(FITS)
  })
  it('of a Solid is what others meet in the same step', () => {
    const world = room([
      ['crate', 0, 0],
      ['hero', 200, 16],
      ['hero', 74, 16],
    ])
    show(copyAt(world, 0), 'long')
    show(copyAt(world, 2), 'wide')
    let x = 0
    nextStep(world, (w) => {
      x = sweep(w, copyAt(w, 1), { dx: -199, dy: 0, dh: 0 }, { mode: 'axes' }).x
    })
    expect(x).toBe(72)
    // The third grew after the crate did, and was pushed clear of its new shape.
    expect(copyAt(world, 2).x).toBe(84)
  })
  it('of a Copy that had no shape is fitted too, and it may lose its shape again', () => {
    const ghost: TestRoom['things'] = { ...things, hero: { traits: WALKS, looks: { body: [0, 0, 16, 16] } } }
    const world = room([HERE, ['crate', 104, 100]], { things: ghost })
    expect(change(world, 'body')).toEqual([88, 100, 'k_body', 100])
    expect(change(world, 'hero')).toEqual([88, 100, 'k_hero', 100])
    // In the middle of a large one, every way out is longer than itself.
    const deep = room([HERE, ['crate', 76, 76, { size: 400 }]], { things: ghost })
    expect(change(deep, 'body')).toEqual([100, 100, 'k_hero', 100])
  })
  it('of a Solid moves its edges for all that follow', () => {
    const more = {
      ...things,
      crate: { ...things.crate, looks: { left: [-64, 0, 80, 16] } },
    } as TestRoom['things']
    const world = room(
      [
        ['crate', 200, 0],
        ['hero', 125, 16],
      ],
      { things: more },
    )
    copyAt(world, 0).vx = 1 // So that it is not in the grid.
    show(copyAt(world, 0), 'left')
    show(copyAt(world, 1), 'wide')
    nextStep(world)
    // The crate now starts at 136, and the wide hero would reach 145.
    expect(seen(copyAt(world, 1))).toEqual([116, 16, 'k_wide', 100])
  })
  it('starts each step with no hits', () => {
    const world = room([HERE])
    world.hits = [{ copy: 1, what: { kind: 'edge', side: 0 }, side: 0, time: 0 }]
    nextStep(world)
    expect(world.hits).toEqual([])
  })
})

describe('a turn or a flip', () => {
  /** Reaches 10 px behind it and 40 px before it. */
  const swords: TestRoom['things'] = {
    ...things,
    sword: {
      box: [-10, -5, 50, 10],
      tall: 16,
      traits: WALKS,
      looks: { longer: [-10, -5, 60, 10], beside: [20, -5, 20, 10] },
    },
    post: { box: [0, -20, 2, 40], tall: 16, traits: { solid: {} } },
  }
  const at = (copies: TestRoom['copies'], more: Partial<TestRoom> = {}) =>
    makeRoom({ things: swords, copies: [['sword', 100, 100], ...copies], ...more })
  const flips = ({ x, y, hitFlipX, hitFlipY }: State) => [x, y, hitFlipX, hitFlipY]
  const flip = (world: World, x: boolean, y = false) => {
    Object.assign(copyAt(world, 0), { flipX: x, flipY: y })
    nextStep(world)
    return flips(copyAt(world, 0))
  }
  it('is taken at once where there is room, edges meeting included', () => {
    expect(flip(at([]), true, true)).toEqual([100, 100, true, true])
    expect(flip(at([['post', 58, 100]]), true)).toEqual([100, 100, true, false])
  })
  it('never moves it. Without room it keeps its old side until there is some', () => {
    const world = at([['post', 59, 100]])
    for (let i = 0; i < 3; i++) expect(flip(world, true)).toEqual([100, 100, false, false])
    // It is stopped as it is, not as it looks.
    expect(sweep(world, copyAt(world, 0), { dx: -99, dy: 0, dh: 0 }, { mode: 'axes' }).x).toBe(71)
    copyAt(world, 0).x = 101
    nextStep(world)
    expect(flips(copyAt(world, 0))).toEqual([101, 100, true, false])
    // Turned back before there was room, it is as it was.
    copyAt(world, 0).x = 99
    expect(flip(world, false)).toEqual([99, 100, false, false])
  })
  it('upside down alone is the same', () => {
    // 90 to 100 high becomes 100 to 110.
    const high = {
      ...swords,
      sword: { box: [-10, -10, 50, 10], tall: 16, traits: WALKS },
    } as TestRoom['things']
    expect(flip(at([['crate', 90, 110]], { things: high }), false, true)).toEqual([100, 100, false, true])
    expect(flip(at([['crate', 90, 109]], { things: high }), false, true)).toEqual([100, 100, false, false])
  })
  it('counts tiles, and in an isometric scene what lies along the other axis', () => {
    // Turned, it covers 60 to 110: from x 48 to 64 is in its way, and from 32 to 48 is not.
    for (const [row, fits] of [
      ['...#......', false],
      ['..#.......', true],
    ] as const) {
      const map = [...Array(6).fill('..........'), row]
      expect(flip(at([], { map }), true)).toEqual([100, 100, fits, false])
    }
    // The mirror of along x is along y: 90 to 140, where a crate stands from 120.
    const iso = (x: number, y: number) => flip(at([['crate', x, y]], { view: 'isometric' }), true)
    expect(iso(96, 120)).toEqual([100, 100, false, false])
    expect(iso(66, 96)).toEqual([100, 100, true, false])
    // Within both reaches together, and in neither: a turn does not sweep the corner.
    expect(iso(110, 110)).toEqual([100, 100, true, false])
  })
  it('does not pass a thin wall to get to the other side', () => {
    const beside = (x: number) => {
      const world = at([['post', x, 100]])
      show(copyAt(world, 0), 'beside')
      nextStep(world)
      return flip(world, true)
    }
    // From 120..140 to 60..80.
    for (const x of [79, 90, 118]) expect(beside(x)).toEqual([100, 100, false, false])
    for (const x of [58, 140]) expect(beside(x)).toEqual([100, 100, true, false])
    // And back.
    const world = at([])
    show(copyAt(world, 0), 'beside')
    flip(world, true)
    const post = copyAt(at([['post', 90, 100]]), 1)
    world.copies.push(post)
    expect(flip(world, false)).toEqual([100, 100, true, false])
    post.x = 141
    expect(flip(world, false)).toEqual([100, 100, false, false])
  })
  it('in the same step as a new Look does not add to its push', () => {
    // Its old side takes the longer Look, though the other side has no room.
    const world = at([['post', 60, 100]])
    show(copyAt(world, 0), 'longer')
    expect(flip(world, true)).toEqual([100, 100, false, false])
    expect(copyAt(world, 0).hitLook).toBe('k_longer')
    // A tall Look has no room in a passage 16 high, and the turn has.
    const map = [...Array(5).fill('.'), '#', '.', '#'].map((c) => c.repeat(20))
    const looks = { tall: [-10, -20, 50, 40] } as NonNullable<TestRoom['things'][string]['looks']>
    const passage = makeRoom({
      things: { ...swords, sword: { ...swords.sword, looks } },
      map,
      copies: [['sword', 100, 104]],
    })
    show(copyAt(passage, 0), 'tall')
    expect(flip(passage, true)).toEqual([100, 104, true, false])
    expect(copyAt(passage, 0).hitLook).toBe('k_sword')
    // Both fit together, where the Look alone would be pushed.
    const open = at([['post', 145, 100]])
    show(copyAt(open, 0), 'longer')
    expect(flip(open, true)).toEqual([100, 100, true, false])
    expect(copyAt(open, 0).hitLook).toBe('k_longer')
  })
  it('of a Solid is what others meet in the same step', () => {
    const gate = {
      ...swords,
      gate: { box: [0, 0, 64, 16], tall: 16, traits: { solid: {} } },
    } as TestRoom['things']
    const world = makeRoom({
      things: gate,
      copies: [
        ['gate', 200, 0],
        ['hero', 100, 16],
      ],
    })
    copyAt(world, 0).flipX = true
    let x = 0
    nextStep(world, (w) => {
      x = sweep(w, copyAt(w, 1), { dx: 99, dy: 0, dh: 0 }, { mode: 'axes' }).x
    })
    expect(x).toBe(128)
  })
  it('of a Path Follower is always taken', () => {
    const patrol = { ...swords, sword: { ...swords.sword, traits: { pathFollower: {} } } }
    expect(flip(at([['post', 80, 100]], { things: patrol }), true)).toEqual([100, 100, true, false])
  })
  it('or a new Look is taken at once, where it is, by a Copy that nothing stops', () => {
    const walls: TestRoom['copies'] = [
      ['post', 59, 100],
      ['post', 145, 100],
    ]
    const turned = (traits: NonNullable<TestRoom['things'][string]['traits']>, off = false) => {
      const world = at(walls, { things: { ...swords, sword: { ...swords.sword, traits } } })
      const copy = copyAt(world, 0)
      if (off) for (const trait of copy.traits) trait.on = false
      // Only shapes, and no moving.
      const still = () => nextStep(world, () => {})
      copy.flipX = true
      still()
      const turn = copy.hitFlipX
      Object.assign(copy, { flipX: false, look: 'k_longer' })
      still()
      return [copy.x, copy.y, turn, copy.hitFlipX, copy.hitLook]
    }
    const free = [100, 100, true, false, 'k_longer']
    expect(turned({})).toEqual(free)
    expect(turned({ cameraTarget: {}, screenWrap: {} })).toEqual(free)
    expect(turned({ fades: {}, oneWayLedge: {} })).toEqual(free)
    expect(turned({ pathFollower: {} })).toEqual(free)
    // A lift goes through Solids while it is on its path.
    expect(turned({ pathFollower: {}, solid: {} })).toEqual(free)
    expect(turned({ pathFollower: {}, solid: {} }, true)[2]).toBe(false)
    // It is pushed out by 5: 90 to 150 must be clear of 145.
    const kept = [95, 100, false, false, 'k_longer']
    const movers = ['platformWalker', 'topDownMover', 'projectile', 'bouncer', 'chaser', 'car'] as const
    for (const type of [...movers, 'draggable', 'solid'] as const) {
      expect([type, ...turned({ [type]: {} })]).toEqual([type, ...kept])
      // It may be switched on again while it is there.
      expect([type, ...turned({ [type]: {} }, true)]).toEqual([type, ...kept])
    }
  })
  it('never moves anyone or puts them in a wall, however often they turn', async () => {
    const letter = fc.constantFrom('.', '.', '.', '.', '#')
    const map = fc.array(
      fc.array(letter, { minLength: 9, maxLength: 9 }).map((r) => r.join('')),
      {
        minLength: 9,
        maxLength: 9,
      },
    )
    const step = fc.record({
      ...{ flipX: fc.boolean(), flipY: fc.boolean() },
      ...{ dx: fc.integer({ min: -9, max: 9 }), dy: fc.integer({ min: -9, max: 9 }) },
    })
    const box = fc.tuple(...[-14, -14, 1, 1].map((min) => fc.integer({ min, max: min + 20 })))
    const plan = { minLength: 5, maxLength: 40 }
    await fc.assert(
      fc.property(
        map,
        box,
        fc.array(step, plan),
        fc.constantFrom('flat', 'isometric'),
        (rows, b, steps, view) => {
          const hero = { box: b as [number, number, number, number], tall: 16, traits: WALKS }
          const world = makeRoom({ view, map: rows, things: { hero }, copies: [['hero', 72, 72]] })
          const copy = copyAt(world, 0)
          const inside = () =>
            sweep(world, copy, { dx: 0, dy: 0, dh: 0 }, { mode: 'axes', probe: true }).inside
          fc.pre(inside().length === 0)
          for (const { flipX, flipY, dx, dy } of steps) {
            const before = [copy.x, copy.y]
            Object.assign(copy, { flipX, flipY })
            fitShapes(world, noInput())
            expect([copy.x, copy.y]).toEqual(before)
            expect(inside()).toEqual([])
            place(copy, sweep(world, copy, { dx, dy, dh: 0 }, { mode: 'axes' }))
          }
        },
      ),
      { numRuns: 300 },
    )
  })
})
