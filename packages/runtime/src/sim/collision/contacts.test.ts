import type { Condition, Rule } from '@knockabout/model'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BUDGETS, moveTo, removeCopy } from '../core/index.ts'
import { newGame, newWorld } from '../core/step.ts'
import type { World } from '../core/world.ts'
import { sweep } from './index.ts'
import { copyAt, makeRoom, nextStep, place, roomProject, type State, type TestRoom } from './testing.ts'

const ALL = 'copy.isTouching'
const things: TestRoom['things'] = {
  box: { box: [0, 0, 16, 16], tall: 16 },
  other: { box: [0, 0, 16, 16], tall: 16 },
  ball: { circle: [0, 0, 8], tall: 16 },
  thin: { box: [0, -50, 1, 100], tall: 16 },
  crate: { box: [0, 0, 16, 16], tall: 16, traits: { solid: {} } },
  none: {},
}
const room = (copies: TestRoom['copies'], asks: TestRoom['asks'] = [], more: Partial<TestRoom> = {}) =>
  makeRoom({ things, copies, asks, ...more })
const pairs = (list: readonly { a: number; b: number }[]) => list.map(({ a, b }) => `${a}-${b}`)
const now = ({ contacts: { began, touching, ended } }: World) => [pairs(began), pairs(touching), pairs(ended)]

// ---- The slow version: every pair, and a search for the moment the two are nearest.

type Spot = { x: number; y: number; height: number }
interface Moving {
  copy: State
  from: Spot
  to: Spot
  shape: TestRoom['things'][string]
}
function sidesAt({ copy, from, to, shape: { box, circle, tall = 0 } }: Moving, t: number) {
  const k = copy.size / 100
  const [cx, cy, r] = circle ?? [0, 0, 0]
  const [x, y, w, h] = box ?? [cx - r, cy - r, r * 2, r * 2]
  const x0 = from.x + (to.x - from.x) * t + x * k
  const y0 = from.y + (to.y - from.y) * t + y * k
  const z0 = from.height + (to.height - from.height) * t
  return { x0, y0, z0, x1: x0 + w * k, y1: y0 + h * k, z1: z0 + Math.max(1, tall * k), round: !!circle }
}
type Sides = ReturnType<typeof sidesAt>
/** How far apart two shapes are. Below 0 they overlap. */
function gap(a: Sides, b: Sides, flat: boolean): number {
  const apart = (p0: number, p1: number, q0: number, q1: number) => Math.max(q0 - p1, p0 - q1)
  const up = flat ? Number.NEGATIVE_INFINITY : apart(a.z0, a.z1, b.z0, b.z1)
  if (!a.round && !b.round) return Math.max(up, apart(a.x0, a.x1, b.x0, b.x1), apart(a.y0, a.y1, b.y0, b.y1))
  if (!a.round) return gap(b, a, flat)
  const r = (a.x1 - a.x0) / 2
  const s = b.round ? (b.x1 - b.x0) / 2 : 0
  const [cx, cy] = [a.x0 + r, a.y0 + r]
  const [qx, qy] = b.round
    ? [b.x0 + s, b.y0 + s]
    : [Math.max(b.x0, Math.min(cx, b.x1)), Math.max(b.y0, Math.min(cy, b.y1))]
  return Math.max(up, Math.hypot(cx - qx, cy - qy) - r - s)
}
/** Null is too close to call. */
function slowTouch(a: Moving, b: Moving, flat: boolean): { touch: boolean | null; first: number } {
  const at = (t: number) => gap(sidesAt(a, t), sidesAt(b, t), flat)
  const call = (n: number) => (Math.abs(n) < 0.002 ? null : n < 0)
  const [start, end] = [call(at(0)), call(at(1))]
  if (start === null || end === null) return { touch: null, first: 0 }
  if (start) return { touch: end, first: 0 }
  let nearest = 1
  if (!end) {
    // The distance falls, then rises. Close in on the lowest point.
    let [low, high] = [0, 1]
    for (let i = 0; i < 80; i++) {
      const [p, q] = [low + (high - low) / 3, high - (high - low) / 3]
      if (at(p) <= at(q)) high = q
      else low = p
    }
    nearest = low
    const touch = call(at(nearest))
    if (!touch) return { touch, first: 0 }
  }
  let [out, into] = [0, nearest]
  for (let i = 0; i < 60; i++) {
    const half = (out + into) / 2
    if (at(half) < 0) into = half
    else out = half
  }
  return { touch: true, first: into }
}

describe('contacts against every pair, one by one', () => {
  const kinds = ['box', 'ball', 'thin', 'none', 'other'] as const
  const spot = fc.record({
    x: fc.integer({ min: -100, max: 300 }),
    y: fc.integer({ min: -100, max: 300 }),
    height: fc.integer({ min: 0, max: 40 }),
  })
  const mover = fc.record({
    kind: fc.constantFrom(...kinds),
    from: spot,
    to: spot,
    later: spot,
    stays: fc.boolean(),
    size: fc.constantFrom(50, 100, 100, 130, 900),
    layer: fc.constantFrom('l_main', 'l_main', 'l_main', 'l_other', 'l_hud', 'l_far'),
  })
  it.each(['flat', 'isometric'] as const)('in a %s scene', async (view) => {
    const flat = view === 'flat'
    const realm = (layer: string) => (layer === 'l_hud' ? 2 : layer === 'l_far' && !flat ? 1 : 0)
    await fc.assert(
      fc.property(fc.array(mover, { minLength: 2, maxLength: 24 }), fc.boolean(), (movers, few) => {
        const list = movers.map((m) => (m.stays ? { ...m, to: m.from, later: m.from } : m))
        const world = room(
          list.map(({ kind, from, size, layer }) => [
            kind,
            from.x,
            from.y,
            { height: from.height, size, layer },
          ]),
          few ? [[ALL, 't_ball', 't_box']] : [[ALL, 'g_all', 'g_all']],
          { view, groups: { all: [...kinds] } },
        )
        let was = pairs(world.contacts.touching)
        const legs = [
          ['from', 'to'],
          ['to', 'later'],
        ] as const
        for (const [start, stop] of legs) {
          nextStep(world, (w) => {
            w.copies.forEach((copy, i) => {
              place(copy, list[i]![stop])
            })
          })
          const found = new Map(world.contacts.touching.map((c) => [`${c.a}-${c.b}`, c]))
          const moving = list.map(
            (m, i): Moving => ({
              copy: copyAt(world, i),
              from: m[start],
              to: m[stop],
              shape: things[m.kind]!,
            }),
          )
          for (let i = 0; i < list.length; i++) {
            for (let j = i + 1; j < list.length; j++) {
              const [a, b] = [list[i]!, list[j]!]
              const contact = found.get(`${i + 1}-${j + 1}`)
              found.delete(`${i + 1}-${j + 1}`)
              const asked = !few || [a.kind, b.kind].sort().join() === 'ball,box'
              const never =
                !asked || a.kind === 'none' || b.kind === 'none' || realm(a.layer) !== realm(b.layer)
              const { touch, first } = never
                ? { touch: false, first: 0 }
                : slowTouch(moving[i]!, moving[j]!, flat)
              if (touch === null) continue
              expect([i, j, contact !== undefined]).toEqual([i, j, touch])
              if (!contact) continue
              // Edges are rounded to 1/1024 px, and the slowest here go 1 px a step.
              expect(Math.abs(contact.time - first)).toBeLessThan(0.02)
              expect(contact.side).toBe(null)
            }
          }
          expect(found.size).toBe(0)
          // Began and ended are the differences, in order.
          const is = pairs(world.contacts.touching)
          expect(pairs(world.contacts.began)).toEqual(is.filter((pair) => !was.includes(pair)))
          expect(pairs(world.contacts.ended)).toEqual(was.filter((pair) => !is.includes(pair)))
          const order = world.contacts.touching.map(({ a, b }) => a * 1000 + b)
          expect(order).toEqual([...order].sort((a, b) => a - b))
          was = is
        }
      }),
      { numRuns: 400 },
    )
  })
})

describe('contacts', () => {
  const pair: TestRoom['asks'] = [['copy.touches', 't_box', 't_other']]
  it('begin, last and end; removal ends them without a word', () => {
    const world = room(
      [
        ['box', 0, 0],
        ['other', 40, 0],
        ['other', 0, 40],
      ],
      pair,
    )
    const go = (x: number, y = 0) => {
      nextStep(world, (w) => place(copyAt(w, 0), { x, y, height: 0 }))
      return now(world)
    }
    expect(go(0)).toEqual([[], [], []])
    expect(go(30)).toEqual([['1-2'], ['1-2'], []])
    expect(go(35)).toEqual([[], ['1-2'], []])
    expect(go(24)).toEqual([[], [], ['1-2']])
    expect(go(24)).toEqual([[], [], []])
    expect(go(30)).toEqual([['1-2'], ['1-2'], []])
    removeCopy(world, copyAt(world, 1))
    expect(go(0, 30)).toEqual([['1-3'], ['1-3'], []])
    // Removed in the same step, after the list was made and before it leaves.
    nextStep(world, (w) => removeCopy(w, copyAt(w, 1)))
    expect(now(world)).toEqual([[], [], []])
  })
  it('are found in the first step of a scene. A Copy placed by a rule jumps over what lies between', () => {
    const world = room(
      [
        ['box', 0, 0],
        ['other', 8, 0],
        ['other', 99, 0],
      ],
      pair,
    )
    expect(now(world)).toEqual([['1-2'], ['1-2'], []])
    moveTo(world, copyAt(world, 0), 200, 0)
    nextStep(world)
    expect(now(world)).toEqual([[], [], ['1-2']])
  })
  it('do not reach across a wrap', () => {
    const world = room(
      [
        ['box', 0, 0],
        ['thin', 300, 0],
      ],
      [['copy.touches', 't_box', 't_thin']],
    )
    const jump = (x: number, snap: boolean) => {
      nextStep(world, (w) => {
        copyAt(w, 0).x = x
        copyAt(w, 0).snap = snap
      })
      return pairs(world.contacts.began)
    }
    expect(jump(600, true)).toEqual([])
    expect(jump(0, false)).toEqual(['1-2'])
  })
  it('count heights, and one pixel for what has none (02, example 26)', () => {
    const scenery: TestRoom['things'] = {
      shadow: { box: [-8, -8, 16, 16], tall: 40 },
      scenery: { box: [-32, -8, 64, 16], tall: 16 },
      puddle: { box: [-32, -8, 64, 16], tall: 0 },
    }
    const touches = (height: number, view: 'flat' | 'isometric', what = 'scenery', at = 48) =>
      makeRoom({
        view,
        things: scenery,
        copies: [
          ['shadow', 100, 100, { height }],
          [what, 104, 100, { height: at }],
        ],
        asks: [[ALL, 't_shadow', `t_${what}`]],
      }).contacts.touching.length
    expect([0, 8, 10, 63, 64].map((h) => touches(h, 'isometric'))).toEqual([0, 0, 1, 1, 0])
    expect([0, 8, 10, 63, 64].map((h) => touches(h, 'flat'))).toEqual([1, 1, 1, 1, 1])
    expect([0, 0.5, 1].map((h) => touches(h, 'isometric', 'puddle', 0))).toEqual([1, 1, 0])
  })
  it('of a hop leave and return when they should (02, example 27)', () => {
    const world = makeRoom({
      view: 'isometric',
      things: {
        shadow: { box: [-8, -8, 16, 16], tall: 40 },
        cable: { box: [-100, -4, 200, 8], tall: 6 },
      },
      copies: [
        ['shadow', 100, 100],
        ['cable', 100, 100],
      ],
      asks: [['copy.touches', 't_shadow', 't_cable']],
    })
    const touching = [0]
    for (let k = 1; k <= 26; k++) {
      const t = Math.min(k, 24) / 60
      nextStep(world, (w) => {
        copyAt(w, 0).height = Math.max(0, 240 * t - 600 * t * t)
      })
      if (world.contacts.touching.length > 0) touching.push(k)
    }
    expect(touching).toEqual([0, 1, 23, 24, 25, 26])
  })
  const solid: TestRoom['asks'] = [[ALL, 't_box', 't_crate']]
  it('with a Solid come from the sweep, with the side of the lower serial', () => {
    const run = (copies: TestRoom['copies'], hero: number, dx: number, dh = 0) => {
      const world = room(copies, solid, { view: 'isometric' })
      nextStep(world, (w) => {
        const copy = copyAt(w, hero)
        place(copy, sweep(w, copy, { dx, dy: 0, dh }, { mode: 'axes' }))
      })
      return world.contacts.touching
    }
    const near: TestRoom['copies'] = [
      ['box', 0, 0],
      ['crate', 20, 0],
    ]
    expect(run(near, 0, 8)).toEqual([{ a: 1, b: 2, time: 0.5, side: 0 }])
    expect(run([...near].reverse(), 1, 8)).toEqual([{ a: 1, b: 2, time: 0.5, side: 180 }])
    expect(run(near, 0, 4)).toEqual([])
    const above: TestRoom['copies'] = [
      ['box', 0, 0, { height: 24 }],
      ['crate', 0, 0],
    ]
    expect(run(above, 0, 0, -8)).toEqual([{ a: 1, b: 2, time: 1, side: 'lower' }])
    expect(run([...above].reverse(), 1, 0, -8)).toMatchObject([{ side: 'higher' }])
    expect(
      run(
        [
          ['box', 0, 0],
          ['box', 20, 0],
          ['crate', 90, 0],
        ],
        0,
        200,
      ),
    ).toMatchObject([{ a: 1, b: 3 }])
  })
  it('keep the earliest of several hits with one Solid', () => {
    const world = room(
      [
        ['box', 0, 0],
        ['crate', 20, 0],
      ],
      solid,
    )
    nextStep(world, (w) => {
      const what = { kind: 'copy', serial: 2 } as const
      w.hits.push({ copy: 1, what, side: 90, time: 0.75 }, { copy: 1, what, side: 90, time: 0.25 })
      w.hits.push({ copy: 1, what, side: 0, time: 0.25 }, { copy: 1, what, side: 180, time: 0.5 })
      w.hits.push({ copy: 1, what: { kind: 'edge', side: 0 }, side: 0, time: 0 })
    })
    expect(world.contacts.touching).toEqual([{ a: 1, b: 2, time: 0.25, side: 0 }])
    nextStep(world, (w) => {
      const what = { kind: 'copy', serial: 2 } as const
      w.hits.push({ copy: 1, what, side: 0, time: 0.5 }, { copy: 1, what, side: 180, time: 0.125 })
    })
    expect(world.contacts.touching).toEqual([{ a: 1, b: 2, time: 0.125, side: 180 }])
  })
  it('with a Solid are kept only if a rule asks about that pair', () => {
    const asks: TestRoom['asks'] = [
      [ALL, 't_box', 't_other'],
      [ALL, 't_ball', 't_crate'],
    ]
    const world = room(
      [
        ['box', 0, 0],
        ['crate', 20, 0],
      ],
      asks,
    )
    nextStep(world, (w) => sweep(w, copyAt(w, 0), { dx: 9, dy: 0, dh: 0 }, { mode: 'axes' }))
    expect([world.hits.length, world.contacts.touching]).toEqual([1, []])
  })
  it('get their side even if the two overlap as well', () => {
    const world = room(
      [
        ['box', 0, 0],
        ['crate', 8, 0],
      ],
      solid,
    )
    expect(world.contacts.touching).toEqual([{ a: 1, b: 2, time: 0, side: null }])
    nextStep(world, (w) => w.hits.push({ copy: 2, what: { kind: 'copy', serial: 1 }, side: 90, time: 0.5 }))
    expect(world.contacts.touching).toEqual([{ a: 1, b: 2, time: 0, side: 270 }])
  })
  it('last while one rests on a Solid in an isometric scene, and no longer', () => {
    const world = room(
      [
        ['crate', 0, 0],
        ['box', 40, 4, { height: 16 }],
      ],
      solid,
      { view: 'isometric' },
    )
    const touches = (change?: (hero: State) => void) => {
      nextStep(world, (w) => change?.(copyAt(w, 1)))
      return world.contacts.touching.map(({ side }) => side)
    }
    // Moved to where the top is level, it goes on hovering: ranges that only meet do not touch.
    expect(touches((hero) => place(hero, { x: 4, y: 4, height: 16 }))).toEqual([])
    expect(touches()).toEqual([])
    const rest = (hero: State) => {
      hero.support = { kind: 'copy', serial: 1 }
    }
    expect(touches(rest)).toEqual(['higher'])
    expect(touches()).toEqual(['higher'])
    expect(touches((hero) => place(hero, { x: 16, y: 4, height: 16 }))).toEqual([])
    expect(touches((hero) => place(hero, { x: 4, y: 4, height: 17 }))).toEqual([])
    // Placed there, it rests from the start.
    const placed = room(
      [
        ['crate', 0, 0],
        ['box', 4, 4, { height: 16 }],
      ],
      solid,
      { view: 'isometric' },
    )
    expect(placed.contacts.touching.map(({ side }) => side)).toEqual(['higher'])
    const flat = room(
      [
        ['crate', 0, 0],
        ['box', 4, 4, { height: 16 }],
      ],
      solid,
    )
    nextStep(flat, (w) => rest(copyAt(w, 1)))
    expect(flat.contacts.touching).toMatchObject([{ side: null }])
  })
  it('are looked for only between Things that a rule of this scene asks about', () => {
    const copies: TestRoom['copies'] = [
      ['box', 0, 0],
      ['other', 1, 0],
      ['ball', 8, 8],
      ['crate', 3, 0],
    ]
    const asked = (asks: TestRoom['asks'], more: Partial<TestRoom> = {}) => now(room(copies, asks, more))[1]
    expect(asked([])).toEqual([])
    expect(asked([['copy.stopsTouching', 't_other', 't_box']])).toEqual(['1-2'])
    expect(asked([[ALL, 't_box', 't_box']])).toEqual([])
    const two: TestRoom['asks'] = [
      [ALL, 't_box', 'any_solid'],
      ['copy.touches', 't_ball', 'g_two'],
    ]
    expect(asked(two, { groups: { two: ['other', 'crate'] } })).toEqual(['1-4', '2-3', '3-4'])
    expect(asked([['copy.isNear', 't_box', 't_other']])).toEqual([])
    expect(asked([[ALL, 't_box', 't_missing']])).toEqual([])
  })
  it('are looked for by rules in any place: shared, nested, in a section, in "any of"', () => {
    const rule = (id: string, more: Partial<Rule>): Rule => ({ kind: 'rule', id, when: [], do: [], ...more })
    const ask = (b: `t_${string}`): Condition => ({
      id: 'x_a',
      test: ALL,
      with: { a: { ref: 't_box' }, b: { ref: b } },
    })
    const copies: TestRoom['copies'] = [
      ['box', 0, 0],
      ['other', 1, 0],
      ['ball', 8, 8],
      ['crate', 3, 0],
    ]
    const touching = (shared: boolean) => {
      const project = roomProject({ things, copies })
      const scene = project.scenes[0]!
      scene.useSharedRules = shared
      project.sharedRules.items = [rule('r_1', { when: [ask('t_other')] })]
      const either = rule('r_5', { when: [{ id: 'x_b', any: [[], [ask('t_crate')]] }] })
      scene.rules.items = [
        rule('r_2', { rules: [rule('r_3', { when: [ask('t_ball')] })] }),
        { kind: 'section', id: 'r_4', name: 'S', items: [either] },
      ]
      const world = newWorld(newGame(project), { seed: 1 })
      nextStep(world)
      return pairs(world.contacts.touching)
    }
    expect(touching(true)).toEqual(['1-2', '1-3', '1-4'])
    expect(touching(false)).toEqual(['1-3', '1-4'])
  })
  it('stop at the budget, and say so', () => {
    const crowd = (count: number) => {
      const copies = Array.from({ length: count }, (): TestRoom['copies'][number] => ['box', 5, 5])
      const { contacts, diagnostics } = room(copies, [[ALL, 't_box', 't_box']])
      // The rule that asks may reach its own budget too. That is not collision's to report.
      const codes = diagnostics.map(({ code }) => code).filter((code) => code.startsWith('runaway.pairs'))
      return [contacts.touching.length, codes]
    }
    expect(crowd(300)).toEqual([(300 * 299) / 2, []])
    expect(crowd(330)).toEqual([BUDGETS.pairsReported, ['runaway.pairsReported']])
    expect(crowd(1100)[1]).toContain('runaway.pairsTested')
  })
})
