import type { ReadTiles, SceneView, Tileset } from '@knockabout/model'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  type BlockItem,
  type Box,
  blockItems,
  type Camera,
  cellAt,
  cellBox,
  type DrawItem,
  drawOrder,
  type Faded,
  fadedScenery,
  fromView,
  groundDirection,
  groundPush,
  groundUnder,
  inView,
  outline,
  pickAt,
  type Rect,
  screenDirection,
  tilePicture,
  toGround,
  toScreen,
  visibleChunks,
  visibleGround,
  visibleItems,
  zoomOf,
} from './index.ts'
import { covers, stacksOf } from './order.ts'
import { hides, inside, rectsMeet, slowOrder, through } from './slow.test.ts'

const G = 32
const iso: SceneView = { kind: 'isometric', tile: { width: G, height: 20 } }
const flat: SceneView = { kind: 'flat', tile: { width: G, height: 20 } }

const item = (order: number, box: Box, more: Partial<DrawItem> = {}): DrawItem => ({
  ...{ kind: 'copy', layer: 0, space: 'ground', z: 0, shape: 'box' },
  ...{ order, box, picture: outline(iso, box) },
  ...more,
})
const at = (x0: number, y0: number, w: number, d: number, z0: number, h: number): Box => ({
  ...{ x0, y0, z0 },
  ...{ x1: x0 + w, y1: y0 + d, z1: z0 + h },
})
const orders = (items: readonly DrawItem[]) => items.map(({ order }) => order)
const int = (min: number, max: number) => fc.integer({ min, max })
/** On the 1/1024 grid of positions. */
const fine = (most: number) => int(-most * 1024, most * 1024).map((n) => n / 1024)

const share = (a: Box, b: Box) =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1 && a.z0 < b.z1 && b.z0 < a.z1
/** Leaves out boxes that share space with an earlier one, which have no right order. */
const apart = (boxes: Box[]) => {
  const kept: Box[] = []
  for (const box of boxes) if (!kept.some((other) => share(other, box))) kept.push(box)
  return kept
}
const cell = int(0, 5).map((n) => n * G)
const spot = int(0, 180)
const boxes = {
  block: fc.tuple(cell, cell, int(0, 3), int(1, 4)).map(([x, y, z, h]) => at(x, y, G, G, z * 16, h * 16)),
  scenery: fc
    .tuple(cell, cell, int(1, 4), int(1, 4), int(4, 128))
    .map(([x, y, w, d, h]) => at(x, y, w * G, d * G, 0, h)),
  copy: fc
    .tuple(spot, spot, int(8, 30), int(8, 30), fc.constantFrom(0, 0, 0, 16, 40), int(0, 48))
    .map(([x, y, w, d, z, h]) => at(x, y, w, d, z, h)),
  long: fc
    .tuple(cell, cell, int(1, 5), int(1, 5), int(0, 3), int(1, 4))
    .map(([x, y, w, d, z, h]) => at(x, y, w * G, d * G, z * 24, h * 24)),
}
const anyBox = fc.oneof(boxes.block, boxes.scenery, boxes.copy, boxes.long)

/** Everything at once: pictures larger or lower than their boxes, shared space, tiles, marks, stacks, layers. */
const messy = fc
  .array(
    fc.record({
      box: anyBox,
      kind: fc.constantFrom<DrawItem['kind']>('copy', 'copy', 'block', 'block', 'block', 'tile'),
      layer: int(0, 1),
      // Now and then a picture is so large that it is not put in the grid.
      grow: fc.tuple(
        fc.oneof({ weight: 19, arbitrary: int(0, 30) }, { weight: 1, arbitrary: fc.constant(3000) }),
        int(-20, 30),
      ),
      keepInSight: fc.boolean(),
      shadow: fc.boolean(),
      liesOnGround: fc.boolean(),
    }),
    { minLength: 1, maxLength: 40, size: 'max' },
  )
  .map((all) =>
    all.map(({ box, grow: [side, up], ...more }, i) => {
      const o = outline(iso, box)
      const picture = {
        x0: o.x0 - side,
        y0: side === 3000 ? -3000 : Math.min(o.y1 - 1, o.y0 - up),
        x1: o.x1 + side,
        y1: o.y1,
      }
      // validate() leaves no two blocks of a layer that share space.
      const shares = all.slice(0, i).some((other) => other.layer === more.layer && share(other.box, box))
      const kind = more.kind === 'block' && shares ? 'copy' : more.kind
      // Blocks go by layer, row, column and base, as blockItems() numbers them.
      const { x0, y0, z0, z1 } = box
      const place = ((((more.layer * 200 + y0) * 200 + x0) * 100 + z0) * 300 + z1) * 40 + i
      return item(kind === 'block' ? place - 1e12 : i + 1, box, { ...more, kind, picture })
    }),
  )
const shuffled = <T>(items: readonly T[]) => fc.shuffledSubarray([...items], { minLength: items.length })

describe('conversions', () => {
  it('follow the formulas, on the axes and with height', () => {
    expect(toScreen(iso, { x: 32, y: 0 }, 0)).toEqual({ x: 32, y: 16 })
    expect(toScreen(iso, { x: 0, y: 32 }, 0)).toEqual({ x: -32, y: 16 })
    expect(toScreen(iso, { x: 10, y: 10 }, 7)).toEqual({ x: 0, y: 3 })
    expect(toGround(iso, { x: 32, y: 16 }, 0)).toEqual({ x: 32, y: 0 })
    expect(toScreen(flat, { x: 3, y: 4 }, 7)).toEqual({ x: 3, y: 4 })
    expect(toGround(flat, { x: 3, y: 4 }, 7)).toEqual({ x: 3, y: 4 })
  })
  it('return exactly the same point, both ways', async () => {
    await fc.assert(
      fc.property(fine(1e6), fine(1e6), fine(1e6), (x, y, height) => {
        expect(toGround(iso, toScreen(iso, { x, y }, height), height)).toEqual({ x, y })
        expect(toScreen(iso, toGround(iso, { x, y }, height), height)).toEqual({ x, y })
      }),
      { numRuns: 2000 },
    )
  })
  it('put a pointer on the ground at a height', async () => {
    const size = { width: 640, height: 360 }
    await fc.assert(
      fc.property(fine(5000), fine(5000), fine(300), fine(5000), fine(5000), (x, y, height, cx, cy) => {
        const camera = { x: cx, y: cy, ...size }
        for (const view of [iso, flat]) {
          const pointer = inView(toScreen(view, { x, y }, height), camera, size)
          expect(groundUnder(view, pointer, camera, height)).toEqual({ x, y })
        }
        expect(groundUnder(iso, { x: 320, y: 180 }, camera)).toEqual(toGround(iso, camera, 0))
      }),
    )
  })
  it('go between the view and the picture with parallax', () => {
    const [camera, size, parallax] = [
      { x: 100, y: 80 },
      { width: 40, height: 20 },
      { x: 0.5, y: 0 },
    ]
    expect(inView({ x: 60, y: 9 }, camera, size, parallax)).toEqual({ x: 20, y: 9 })
    expect(fromView({ x: 20, y: 9 }, camera, size, parallax)).toEqual({ x: 60, y: 9 })
    expect(inView({ x: 100, y: 80 }, camera, size)).toEqual({ x: 20, y: 10 })
  })
  it('outline is the smallest rectangle around the eight corners', async () => {
    await fc.assert(
      fc.property(anyBox, (box) => {
        const { x0, y0, x1, y1, z0, z1 } = box
        const corners = [x0, x1].flatMap((x) =>
          [y0, y1].flatMap((y) => [z0, z1].map((z) => toScreen(iso, { x, y }, z))),
        )
        const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)]
        const around = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
        expect(outline(iso, box)).toEqual(around)
        expect(outline(flat, box)).toEqual({ x0, y0, x1, y1 })
      }),
    )
  })
  it('visibleGround is the smallest rectangle around the four corners of the view', async () => {
    await fc.assert(
      fc.property(fine(5000), fine(5000), int(16, 4096), int(16, 4096), (x, y, width, height) => {
        const corners = [-1, 1].flatMap((i) =>
          [-1, 1].map((j) => toGround(iso, { x: x + (i * width) / 2, y: y + (j * height) / 2 }, 0)),
        )
        const [xs, ys] = [corners.map((p) => p.x), corners.map((p) => p.y)]
        const around = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
        expect(visibleGround(iso, { x, y, width, height })).toEqual(around)
      }),
    )
    const shown = { x0: -20, y0: 10, x1: 80, y1: 60 }
    expect(visibleGround(flat, { x: 30, y: 35, width: 100, height: 50 })).toEqual(shown)
  })
})

describe('directions', () => {
  // Spec 02 section 4: the angle on the plane, and how it looks on an isometric screen.
  const table = [
    [0, 45],
    [45, 90],
    [90, 135],
    [135, 180],
    [180, 225],
    [225, 270],
    [270, 315],
    [315, 0],
  ] as const
  it.each(table)('ground %i looks like %i', (ground, screen) => {
    expect(groundDirection(iso, screen)).toBe(ground)
    expect(screenDirection(iso, ground)).toBe(screen)
    expect(groundDirection(iso, screen - 720)).toBe(ground)
    expect(screenDirection(iso, ground - 720)).toBe(screen)
    expect(groundDirection(flat, screen)).toBe(screen)
    expect(screenDirection(flat, screen)).toBe(screen)
  })
  it('a push goes the way it looks, as strongly', () => {
    const near = ({ x, y }: { x: number; y: number }) => ({
      x: Math.round(x * 1e9) / 1e9,
      y: Math.round(y * 1e9) / 1e9,
    })
    const half = near({ x: Math.SQRT1_2, y: -Math.SQRT1_2 })
    expect(near(groundPush(iso, { x: 0, y: -1 }))).toEqual({ x: half.y, y: half.y })
    expect(near(groundPush(iso, { x: 1, y: 0 }))).toEqual({ x: half.x, y: half.y })
    expect(near(groundPush(iso, { x: 0.6, y: -0.6 }))).toEqual(near({ x: 0, y: -0.6 * Math.SQRT2 }))
    expect(groundPush(flat, { x: 0.3, y: -1 })).toEqual({ x: 0.3, y: -1 })
  })
})

describe('drawing order', () => {
  it('is what the slow version gives, whatever the scene', async () => {
    const seen = { weakBreaks: 0, loops: 0 }
    await fc.assert(
      fc.property(messy, (items) => {
        const slow = slowOrder(items)
        seen.weakBreaks += slow.weakBreaks
        seen.loops += slow.loops
        expect(orders(drawOrder(iso, items))).toEqual(orders(slow.drawn))
      }),
      { numRuns: 1500 },
    )
    // Otherwise the test would prove nothing about loops.
    expect(seen.weakBreaks).toBeGreaterThan(20)
    expect(seen.loops).toBeGreaterThan(20)
  })
  it('does not depend on the order of the input, and leaves it alone', async () => {
    const twice = messy.chain((items) => fc.tuple(fc.constant(items), shuffled(items)))
    await fc.assert(
      fc.property(twice, ([items, mixed]) => {
        const before = [...mixed]
        expect(orders(drawOrder(iso, mixed))).toEqual(orders(drawOrder(iso, items)))
        expect(mixed).toEqual(before)
      }),
      { numRuns: 500 },
    )
  })

  /** Looks along lines of sight. How often is the item drawn last not the one nearest the eye? */
  function mistakes(items: readonly DrawItem[], drawn: readonly DrawItem[]) {
    let [wrong, looks] = [0, 0]
    for (const { box } of items) {
      const o = outline(iso, box)
      for (let i = 1; i < 6; i++) {
        for (let j = 1; j < 6; j++) {
          // Off the grid, so that a line of sight never runs along an edge.
          const s = { x: o.x0 + ((o.x1 - o.x0) * i) / 6.01, y: o.y0 + ((o.y1 - o.y0) * j) / 6.02 }
          const under = drawn.filter((other) => inside(other, s))
          if (under.length < 2) continue
          looks++
          const nearest = Math.max(...under.map((other) => through(other, s).leaves))
          if (through(under.at(-1) as DrawItem, s).leaves !== nearest) wrong++
        }
      }
    }
    return { wrong, looks }
  }
  const scene = (box: fc.Arbitrary<Box>) =>
    fc
      .array(box, { minLength: 2, maxLength: 40, size: 'max' })
      .map((all) => apart(all).map((b, i) => item(i + 1, b)))
  const solid = (box: fc.Arbitrary<Box>) => box.filter(({ z0, z1 }) => z1 > z0)
  it('agrees with the line of sight, always, when all stand on the ground', async () => {
    const ground = fc.oneof(
      boxes.scenery,
      solid(boxes.copy).map((b) => ({ ...b, z0: 0, z1: b.z1 - b.z0 })),
    )
    let looks = 0
    let bySum = 0
    await fc.assert(
      fc.property(scene(ground), (items) => {
        const found = mistakes(items, drawOrder(iso, items))
        looks += found.looks
        expect(found.wrong).toBe(0)
        const sum = ({ box: b }: DrawItem) => b.x0 + b.x1 + b.y0 + b.y1 + b.z0 + b.z1
        bySum += mistakes(
          items,
          [...items].sort((a, b) => sum(a) - sum(b)),
        ).wrong
      }),
      { numRuns: 400 },
    )
    expect(looks).toBeGreaterThan(10_000)
    // Sorting by centre does get these scenes wrong, so they are hard enough.
    expect(bySum).toBeGreaterThan(100)
  })
  it('agrees with the line of sight at any height, unless there is a true loop', async () => {
    let clear = 0
    await fc.assert(
      fc.property(scene(solid(anyBox)), (items) => {
        if (slowOrder(items).loops > 0) return
        clear++
        expect(mistakes(items, drawOrder(iso, items)).wrong).toBe(0)
      }),
      { numRuns: 400 },
    )
    expect(clear).toBeGreaterThan(200)
  })

  const loop = [
    item(1, { x0: 0, x1: 96, y0: 32, y1: 64, z0: 0, z1: 32 }),
    item(2, { x0: 64, x1: 96, y0: 0, y1: 32, z0: 0, z1: 96 }),
    item(3, { x0: 32, x1: 64, y0: 0, y1: 96, z0: 32, z1: 64 }),
  ]
  it('one box covers another only if it ends first, and their outlines meet', () => {
    const box = at(0, 0, 32, 32, 0, 32)
    for (const [other, answer] of [
      [at(32, 0, 32, 32, 0, 32), 1],
      [at(0, 32, 32, 32, 0, 32), 1],
      [at(0, 0, 32, 32, 32, 32), 1],
      [at(16, 16, 32, 32, 0, 32), 0], // shares space
      [at(32, -32, 32, 32, 0, 32), 0], // side by side on the screen
      [at(200, 200, 32, 32, 0, 32), 0],
    ] as const) {
      expect(covers(box, other)).toBe(answer)
      expect(covers(other, box)).toBe(answer === 0 ? 0 : -1)
    }
    // Two rugs on one crate each end where the other begins, so neither covers the other.
    expect(covers(at(0, 0, 20, 20, 32, 0), at(10, 10, 20, 20, 32, 0))).toBe(0)
  })
  it('breaks a loop at the lowest centre sum, then the lowest order number', () => {
    // Sums: 224, 288 and 288.
    expect(orders(drawOrder(iso, loop))).toEqual([1, 3, 2])
    const renumbered = loop.map((it, i) => ({ ...it, order: [9, 5, 1][i] as number }))
    expect(orders(drawOrder(iso, renumbered))).toEqual([9, 1, 5])
  })

  it('things that stay keep their order while others move, unless something passes between them', async () => {
    const still = fc.array(solid(anyBox), { minLength: 2, maxLength: 25, size: 'max' })
    const moving = fc.array(solid(boxes.copy), { minLength: 1, maxLength: 10, size: 'max' })
    const steps = fc.array(fc.tuple(int(-6, 6), int(-6, 6)), { minLength: 5, maxLength: 5 })
    let kept = 0
    await fc.assert(
      fc.property(still, moving, steps, (stay, go, moves) => {
        const things = stay.map((box, i) => item(i + 1, box))
        const movers = apart(go).map((box, i) => item(100 + i, box))
        const pairs = things.flatMap((a) =>
          things.filter((b) => a !== b && rectsMeet(a.picture, b.picture)).map((b) => [a, b] as const),
        )
        const orderOf = (drawn: readonly DrawItem[]) => {
          const place = new Map(drawn.map((it, i) => [it.order, i]))
          return pairs.map(([a, b]) => (place.get(a.order) as number) < (place.get(b.order) as number))
        }
        const alone = orderOf(drawOrder(iso, things))
        const covering = pairs.map(([a, b]) => hides(a.box, b.box) !== hides(b.box, a.box))
        if (slowOrder(things).loops > 0) return
        const calm = slowOrder(things).weakBreaks === 0
        let now = movers
        for (const [dx, dy] of moves) {
          now = now.map((it) =>
            item(
              it.order,
              at(
                it.box.x0 + dx,
                it.box.y0 + dy,
                it.box.x1 - it.box.x0,
                it.box.y1 - it.box.y0,
                it.box.z0,
                it.box.z1 - it.box.z0,
              ),
            ),
          )
          const all = [...now, ...things]
          const { loops, weakBreaks } = slowOrder(all)
          if (loops > 0) continue
          const together = orderOf(drawOrder(iso, all))
          expect(together.filter((_, i) => covering[i])).toEqual(alone.filter((_, i) => covering[i]))
          if (!calm || weakBreaks > 0) continue
          kept++
          expect(together).toEqual(alone)
        }
      }),
      { numRuns: 300 },
    )
    expect(kept).toBeGreaterThan(300)
  })
  it('a loop elsewhere, and things far away, change nothing', async () => {
    const far = loop.map((it, i) => item(500 + i, { ...it.box, x0: it.box.x0 + 5000, x1: it.box.x1 + 5000 }))
    await fc.assert(
      fc.property(messy, (items) => {
        const near = new Set(orders(items))
        const both = orders(drawOrder(iso, [...far, ...items])).filter((order) => near.has(order))
        expect(both).toEqual(orders(drawOrder(iso, items)))
      }),
      { numRuns: 300 },
    )
  })

  it('people inside an open wall of height 0 are in front of it, and people behind it are behind', () => {
    const wall = item(1, at(64, 64, 96, 96, 0, 0), { picture: { x0: -96, y0: -60, x1: 96, y1: 160 } })
    const person = (order: number, x: number, y: number) => item(order, at(x, y, 16, 16, 0, 30))
    const items = [person(2, 70, 70), person(3, 140, 140), wall, person(4, 40, 70), person(5, 70, 40)]
    const drawn = orders(drawOrder(iso, items))
    expect(drawn.indexOf(1)).toBe(2)
    expect(drawn.slice(0, 2).sort()).toEqual([4, 5])
  })
  it('a mark is on the ground only while its picture rises no more than 4 px', () => {
    const crate = item(1, at(0, 0, 32, 32, 0, 32))
    const mark = (rise: number, more: Partial<DrawItem> = {}) => {
      const box = at(33, 33, 10, 10, 0, 0)
      const o = outline(iso, box)
      return item(2, box, { picture: { ...o, y0: o.y0 - rise }, ...more })
    }
    expect(orders(drawOrder(iso, [crate, mark(4)]))).toEqual([2, 1])
    expect(orders(drawOrder(iso, [crate, mark(5)]))).toEqual([1, 2])
    expect(orders(drawOrder(iso, [crate, mark(0, { keepInSight: true })]))).toEqual([1, 2])
    const raised = item(2, at(4, 4, 10, 10, 32, 0))
    expect(orders(drawOrder(iso, [raised, crate]))).toEqual([1, 2])
    const low = { ...raised, picture: { x0: -10, y0: 4, x1: 10, y1: 14 } }
    expect(orders(drawOrder(iso, [low, crate]))).toEqual([1, 2])
  })
  it('on a layer that lies on the ground every mark is one, however high its picture rises', () => {
    const LIES = { liesOnGround: true }
    const mark = (order: number, x: number, more: Partial<DrawItem> = {}, h = 0, z = 0) => {
      const box = at(x, x, 32, 32, z, h)
      const o = outline(iso, box)
      return item(order, box, { picture: { ...o, y0: o.y0 - 11 }, ...more })
    }
    const behind = item(9, at(0, 0, 32, 32, 0, 32))
    expect(orders(drawOrder(iso, [behind, mark(1, 33)]))).toEqual([9, 1])
    expect(orders(drawOrder(iso, [behind, mark(1, 33, LIES)]))).toEqual([1, 9])
    expect(orders(drawOrder(iso, [behind, mark(1, 33, { ...LIES, keepInSight: true })]))).toEqual([1, 9])
    // Back to front, by layer first, and shadows on top.
    const shadow = item(8, at(70, 70, 8, 8, 0, 0), { shape: 'none', shadow: true })
    const snow = [mark(1, 64, LIES), mark(2, 32, LIES), mark(3, 0, { ...LIES, layer: 1 })]
    expect(orders(drawOrder(iso, [shadow, ...snow]))).toEqual([2, 1, 3, 8])
    // What has a height, or is raised, stands as ever.
    expect(orders(drawOrder(iso, [behind, mark(1, 33, LIES, 1)]))).toEqual([9, 1])
    expect(orders(drawOrder(iso, [behind, mark(1, 33, LIES, 0, 8)]))).toEqual([9, 1])
    // What is drawn on top is picked first.
    const seen = toScreen(iso, { x: 60, y: 60 }, 0)
    expect(orders(pickAt(iso, [mark(1, 33, LIES), mark(2, 40, { ...LIES, layer: 1 })], seen))).toEqual([2, 1])
    const person = item(3, at(40, 40, 8, 8, 0, 40))
    const over = toScreen(iso, { x: 44, y: 44 }, 0)
    expect(orders(pickAt(iso, [mark(1, 33, LIES), person], over))).toEqual([3, 1])
  })
  it('draws ground tiles by layer, then marks, each from north-west to south-east, then order number', () => {
    const low = (order: number, x: number, more: Partial<DrawItem> = {}) =>
      item(order, at(x, x, 32, 32, 0, 0), more)
    const items = [
      low(1, 40),
      low(2, 0),
      low(4, 20),
      low(3, 20),
      low(-1, 0, { kind: 'tile', layer: 1 }),
      low(-2, 64, { kind: 'tile' }),
      low(-3, 32, { kind: 'tile' }),
    ]
    expect(orders(drawOrder(iso, items))).toEqual([-3, -2, -1, 2, 3, 4, 1])
  })
  it('a decal in a higher layer is over a nearer one below it, and is picked first', () => {
    const above = item(1, at(0, 0, 40, 40, 0, 0), { layer: 1 })
    const below = item(2, at(20, 20, 40, 40, 0, 0), { layer: 0 })
    expect(orders(drawOrder(iso, [above, below]))).toEqual([2, 1])
    expect(orders(pickAt(iso, [above, below], toScreen(iso, { x: 30, y: 30 }, 0)))).toEqual([1, 2])
  })
  it('a shadow on the ground is over every decal, and one on a crate is sorted with the rest', () => {
    const decal = item(1, at(20, 20, 40, 40, 0, 0), { layer: 3 })
    const shadow = (order: number, x: number, z: number, layer = 0) =>
      item(order, at(x, x, 16, 16, z, 0), { shape: 'none', shadow: true, layer })
    expect(orders(drawOrder(iso, [shadow(2, 10, 0), decal]))).toEqual([1, 2])
    // Among themselves by place, not by layer.
    expect(orders(drawOrder(iso, [shadow(2, 30, 0), shadow(3, 10, 0, 2), decal]))).toEqual([1, 3, 2])
    const crate = item(4, at(0, 0, 32, 32, 0, 32))
    const owner = item(5, at(10, 10, 16, 16, 50, 30))
    expect(orders(drawOrder(iso, [owner, shadow(2, 10, 32), crate, decal]))).toEqual([1, 4, 2, 5])
    expect(orders(drawOrder(iso, [owner, crate, shadow(2, 10, 0)]))).toEqual([2, 4, 5])
  })
  it('only blocks that share a whole footprint make a stack', () => {
    // Each pair touches in height, one after the other in number.
    const person = item(1, at(33, 33, 8, 8, 32, 30))
    const base = at(0, 0, 32, 32, 0, 32)
    for (const other of [
      at(-32, 0, 64, 32, 32, 32),
      at(0, -32, 32, 64, 32, 32),
      at(0, 0, 64, 32, 32, 32),
      at(0, 0, 32, 64, 32, 32),
    ]) {
      const [a, b] = [item(-2, base, { kind: 'block' }), item(-1, other, { kind: 'block' })]
      expect(stacksOf([a, b])).toHaveLength(2)
      expect(orders(drawOrder(iso, [person, b, a]))).toEqual(orders(slowOrder([a, b, person]).drawn))
    }
    const same = item(-1, { ...base, z0: 32, z1: 40 }, { kind: 'block' })
    expect(stacksOf([item(-2, base, { kind: 'block' }), same])).toHaveLength(1)
  })
  it('copes with a huge picture and with pictures far apart', () => {
    const huge = (order: number, z: number) =>
      item(order, at(0, 0, 32, 32, z, 8), { picture: { x0: -4e5, y0: -4e5, x1: 4e5, y1: 4e5 } })
    const items = [
      huge(1, 40),
      item(2, at(0, 0, 32, 32, 0, 32)),
      huge(3, 80),
      item(4, at(-9e5, 9e5, 32, 32, 0, 9)),
    ]
    const drawn = orders(drawOrder(iso, items))
    expect(drawn.filter((order) => order !== 4)).toEqual([2, 1, 3])
    expect(orders(drawOrder(iso, [...items].reverse()))).toEqual(drawn)
  })
  it('puts backdrops behind and fixed layers in front, each drawn flat', () => {
    const box = at(0, 0, 32, 32, 0, 32)
    const items = [
      item(1, box, { space: 'fixed', layer: 9, z: 2 }),
      item(2, box, { space: 'fixed', layer: 9, z: 1 }),
      item(3, box),
      item(4, box, { space: 'backdrop', layer: 3 }),
      item(5, box, { space: 'backdrop', layer: 0 }),
    ]
    expect(orders(drawOrder(iso, items))).toEqual([5, 4, 3, 2, 1])
  })
  it('in a flat scene goes by layer, z and order number', () => {
    const box = at(0, 0, 9, 9, 0, 9)
    const items = [
      item(1, box, { layer: 1 }),
      item(2, box, { z: 5 }),
      item(4, box),
      item(3, box),
      item(5, box, { z: -1 }),
    ]
    expect(orders(drawOrder(flat, items))).toEqual([5, 3, 4, 2, 1])
  })
})

describe('picking', () => {
  it('finds exactly what the line of sight goes through, front to back', async () => {
    const point = fc.record({ x: int(-200, 200), y: int(-100, 250) })
    let hits = 0
    await fc.assert(
      fc.property(messy, point, fc.array(int(0, 39), { maxLength: 5 }), (items, whole, hidden) => {
        // Off the grid, so that edges do not matter here.
        const s = { x: whole.x + 0.3, y: whole.y + 0.11 }
        const all = items.map((it, i) => (hidden.includes(i) ? { ...it, shape: 'none' as const } : it))
        const lying = ({ box }: DrawItem) => box.z0 === box.z1
        const under = all.filter((it) => {
          if (it.shape === 'none') return false
          const { x, y } = toGround(iso, s, it.box.z0)
          if (lying(it)) return x > it.box.x0 && x < it.box.x1 && y > it.box.y0 && y < it.box.y1
          return inside(it, s)
        })
        const picked = pickAt(iso, all, s)
        hits += picked.length
        expect(orders(picked)).toEqual(orders(slowOrder(under).drawn).reverse())
      }),
      { numRuns: 1500 },
    )
    expect(hits).toBeGreaterThan(1000)
  })
  it('gives the nearest first, when nothing shares space', async () => {
    const point = fc.record({ x: int(-200, 200), y: int(-100, 250) })
    await fc.assert(
      fc.property(fc.array(anyBox, { maxLength: 30, size: 'max' }), point, (all, whole) => {
        const s = { x: whole.x + 0.3, y: whole.y + 0.11 }
        const items = apart(all.filter(({ z0, z1 }) => z1 > z0)).map((box, i) => item(i + 1, box))
        const depths = pickAt(iso, items, s).map((it) => through(it, s).leaves)
        expect(depths).toEqual([...depths].sort((a, b) => b - a))
      }),
      { numRuns: 1000 },
    )
  })
  it('two cells that meet never both hold a point of their edge, and one always does', () => {
    const [a, b, c] = [
      item(1, at(0, 0, 32, 32, 0, 0)),
      item(2, at(32, 0, 32, 32, 0, 0)),
      item(3, at(0, 32, 32, 32, 0, 0)),
    ]
    expect(orders(pickAt(iso, [a, b, c], toScreen(iso, { x: 32, y: 10 }, 0)))).toEqual([2])
    expect(orders(pickAt(iso, [a, b, c], toScreen(iso, { x: 10, y: 32 }, 0)))).toEqual([3])
    expect(orders(pickAt(iso, [a, b, c], toScreen(iso, { x: 0, y: 0 }, 0)))).toEqual([1])
  })
  it('tests the six sides of the solid as drawn, first edges in and last ones out', () => {
    const box = item(1, at(0, 0, 32, 32, 0, 32))
    const hit = (x: number, y: number) => pickAt(iso, [box], { x, y }).length === 1
    // Its outline runs from -32 to 32 across. The left edge is in, the right one out.
    expect([hit(-32, 0), hit(-32.01, 0), hit(31.99, 0), hit(32, 0)]).toEqual([true, false, true, false])
    // The top point is (0, -32), the bottom one (0, 32).
    expect([hit(0, -32), hit(0, -32.01), hit(0, 31.99), hit(0, 32)]).toEqual([true, false, true, false])
    // Corners of the rectangle around it are outside.
    expect([hit(-30, -30), hit(30, -30), hit(-30, 30), hit(30, 30)]).toEqual([false, false, false, false])
  })
  it('treats a circle as its box in an isometric scene only', () => {
    const round = item(1, at(0, 0, 32, 32, 0, 0), { shape: 'circle' })
    expect(pickAt(iso, [round], toScreen(iso, { x: 1, y: 1 }, 0))).toHaveLength(1)
    expect(pickAt(flat, [round], { x: 1, y: 1 })).toHaveLength(0)
    expect(pickAt(flat, [round], { x: 16, y: 1 })).toHaveLength(1)
  })
  it('asks layers fixed to the screen as flat ones, in an isometric scene too', () => {
    const button = item(1, at(10, 10, 20, 20, 0, 0), { space: 'fixed' })
    expect(pickAt(iso, [button], { x: 12, y: 29 })).toHaveLength(1)
    expect(pickAt(iso, [button], { x: 30, y: 12 })).toHaveLength(0)
  })
})

const tileset: Tileset = {
  ...{ id: 'u_1', name: '', image: 'a_1', view: 'isometric', tileWidth: 256, tileHeight: 384 },
  ...{ margin: 0, spacing: 0, density: 4 },
  tiles: [16, 32, 0].map((height) => ({ shape: 'full', height })),
}
const tilesOf = (blocks: ReadTiles['blocks']): ReadTiles => ({
  ...{ tileset, columns: 8, rows: 8, cells: new Uint16Array(64), blocks },
})

describe('tiles and blocks', () => {
  it('a cell is square on isometric ground, and holds its own points', () => {
    expect(cellBox(iso, 2, 3, 5, 7)).toEqual(at(64, 96, 32, 32, 5, 7))
    expect(cellBox(flat, 2, 3)).toEqual(at(64, 60, 32, 20, 0, 0))
    expect(cellAt(iso, { x: 64, y: 95.9 })).toEqual({ column: 2, row: 2 })
    expect(cellAt(iso, { x: 63.9, y: 96 })).toEqual({ column: 1, row: 3 })
    expect(cellAt(flat, { x: -0.1, y: 40 })).toEqual({ column: -1, row: 2 })
  })
  it('a picture stands on the lowest point of its base, and density does not move it', () => {
    // Cell 1, 0 is a diamond from x 0 to 64 whose lowest point is (32, 48).
    const picture = { x0: 0, y0: -48 - 10, x1: 64, y1: 48 - 10 }
    expect(tilePicture(iso, tileset, 1, 0, 10)).toEqual(picture)
    const { density: _, ...plain } = { ...tileset, tileWidth: 64, tileHeight: 96 }
    expect(tilePicture(iso, plain, 1, 0, 10)).toEqual(picture)
    expect(tilePicture(flat, plain, 1, 2, 10)).toEqual({ x0: 32, y0: 40, x1: 96, y1: 136 })
  })
  it('gives each block its box, and numbers below every Copy by layer, row, column and base', () => {
    const [low, high] = [0, 1].map((layer) =>
      blockItems(
        iso,
        tilesOf([
          [1, 0, 0, 1],
          [1, 0, 16, 2],
          [0, 1, 40, 2],
        ]),
        layer,
      ),
    ) as [BlockItem[], BlockItem[]]
    expect(low.map(({ box }) => box)).toEqual([
      at(32, 0, 32, 32, 0, 16),
      at(32, 0, 32, 32, 16, 32),
      at(0, 32, 32, 32, 40, 32),
    ])
    expect(low[1]).toMatchObject({
      kind: 'block',
      column: 1,
      row: 0,
      at: 16,
      layer: 0,
      space: 'ground',
      shape: 'box',
    })
    const numbers = [...low, ...high].map(({ order }) => order)
    expect(numbers).toEqual([...new Set(numbers)].sort((a, b) => a - b))
    expect(Math.max(...numbers)).toBeLessThan(1)
    expect(high[0]?.layer).toBe(1)
  })
  it('gives the same list again until something changes', () => {
    const tiles = tilesOf([[1, 0, 0, 1]])
    const first = blockItems(iso, tiles, 0)
    expect(blockItems({ ...iso }, { ...tiles }, 0)).toBe(first)
    expect(blockItems(iso, tiles, 1)[0]?.layer).toBe(1)
    const taller = { ...tileset, tiles: [{ shape: 'full' as const, height: 99 }] }
    expect(blockItems(iso, { ...tiles, tileset: taller }, 1)[0]?.box.z1).toBe(99)
    const wide: SceneView = { kind: 'isometric', tile: { width: 64, height: 20 } }
    expect(blockItems(wide, tiles, 0)[0]?.box.x1).toBe(128)
    expect(blockItems(flat, tiles, 0)[0]?.box.y1).toBe(20)
    expect(blockItems({ kind: 'flat', tile: { width: 32, height: 50 } }, tiles, 0)[0]?.box.y1).toBe(50)
    expect(blockItems(iso, tilesOf([]), 0)).toEqual([])
  })
  it('in a flat scene shows only the highest of a cell, behind the Copies of its layer', () => {
    const items = blockItems(
      flat,
      tilesOf([
        [1, 0, 0, 1],
        [1, 0, 16, 2],
        [2, 0, 0, 1],
        [2, 1, 0, 1],
      ]),
      0,
    )
    expect(items.map(({ column, row, at: base }) => [column, row, base])).toEqual([
      [1, 0, 16],
      [2, 0, 0],
      [2, 1, 0],
    ])
    const copy = item(1, at(32, 0, 32, 20, 0, 5), { z: -3 })
    expect(pickAt<DrawItem>(flat, [copy, ...items], { x: 40, y: 5 }).map(({ kind }) => kind)).toEqual([
      'copy',
      'block',
    ])
  })
  it('a Copy passes in front of, behind, over, on and under blocks', () => {
    const items = blockItems(
      iso,
      tilesOf([
        [2, 2, 0, 1],
        [2, 2, 16, 1],
        [2, 2, 80, 2],
      ]),
      0,
    )
    const copy = (x: number, y: number, z: number) => item(1, at(x, y, 10, 10, z, 30))
    const placeOf = (one: DrawItem) => orders(drawOrder<DrawItem>(iso, [one, ...items].reverse())).indexOf(1)
    expect(placeOf(copy(75, 40, 0))).toBe(0)
    expect(placeOf(copy(40, 75, 0))).toBe(0)
    expect(placeOf(copy(75, 97, 0))).toBeGreaterThanOrEqual(2) // the bridge is far above it
    expect(placeOf(copy(75, 75, 32))).toBe(2) // on the lower stack, under the bridge
    expect(placeOf(copy(75, 75, 112))).toBe(3)
  })
  it('a point on the front of a stack finds the block there', () => {
    const items = blockItems(
      iso,
      tilesOf([
        [2, 2, 0, 1],
        [2, 2, 16, 1],
        [2, 2, 80, 2],
      ]),
      0,
    )
    const picked = (x: number, y: number, z: number) =>
      pickAt(iso, items, toScreen(iso, { x, y }, z)).map((it) => it.at)
    expect(picked(95.9, 95.9, 3)).toEqual([0])
    expect(picked(95.9, 95.9, 20)).toEqual([16, 0])
    expect(picked(95.9, 95.9, 75)).toEqual([])
    expect(picked(80, 80, 112)).toEqual([80])
  })
})

describe('the visible part', () => {
  /** Does a solid, as drawn, meet the view when both are seen exactly, and not as the rectangles around them? */
  const inSight = (view: SceneView, b: Box, v: Rect) => {
    if (!rectsMeet(outline(view, b), v)) return false
    if (view.kind === 'flat') return true
    // The slanting sides, along which x - z or y - z stay the same.
    const corners = [v.x0, v.x1].flatMap((x) => [v.y0, v.y1].map((y) => toGround(view, { x, y }, 0)))
    const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)]
    const across = Math.max(...xs) > b.x0 - b.z1 && Math.min(...xs) < b.x1 - b.z0
    return across && Math.max(...ys) > b.y0 - b.z1 && Math.min(...ys) < b.y1 - b.z0
  }
  const cameras = fc.record({
    x: int(-900, 900),
    y: int(-100, 1000),
    width: int(16, 700),
    height: int(16, 400),
  })
  const seen = (c: Camera): Rect => ({
    ...{ x0: c.x - c.width / 2, y0: c.y - c.height / 2 },
    ...{ x1: c.x + c.width / 2, y1: c.y + c.height / 2 },
  })
  it('has every cell with something in view, in chunks that do not overlap, and none that is far away', async () => {
    const maps = fc.record({ columns: int(1, 40), rows: int(1, 40) })
    const tall = fc.constantFrom(0, 32, 200)
    await fc.assert(
      fc.property(
        fc.constantFrom(iso, flat),
        cameras,
        maps,
        tall,
        int(1, 17),
        (view, camera, map, tallest, size) => {
          const chunks = visibleChunks(view, camera, map, tallest, size)
          const held = new Map<string, number>()
          for (const { column0, row0, column1, row1 } of chunks) {
            expect(column1).toBeGreaterThan(column0)
            expect(row1).toBeGreaterThan(row0)
            const corners = { ...cellBox(view, column0, row0), z1: view.kind === 'flat' ? 0 : tallest }
            const last = cellBox(view, column1 - 1, row1 - 1)
            const o = outline(view, { ...corners, x1: last.x1, y1: last.y1 })
            expect(rectsMeet({ x0: o.x0 - 1, y0: o.y0 - 1, x1: o.x1 + 1, y1: o.y1 + 1 }, seen(camera))).toBe(
              true,
            )
            for (let r = row0; r < row1; r++)
              for (let c = column0; c < column1; c++) held.set(`${c},${r}`, (held.get(`${c},${r}`) ?? 0) + 1)
          }
          expect([...held.values()].every((times) => times === 1)).toBe(true)
          for (let row = 0; row < map.rows; row++) {
            for (let column = 0; column < map.columns; column++) {
              const v = seen(camera)
              const near = { x0: v.x0 - 1, y0: v.y0 - 1, x1: v.x1 + 1, y1: v.y1 + 1 }
              const box = cellBox(view, column, row, 0, tallest)
              if (inSight(view, box, near)) expect(held.has(`${column},${row}`)).toBe(true)
            }
          }
          for (const key of held.keys()) {
            const [column, row] = key.split(',').map(Number) as [number, number]
            expect(column < map.columns && row < map.rows).toBe(true)
          }
        },
      ),
      { numRuns: 300 },
    )
  })
  it('is cut into 16 by 16 cells, or 32 by 32 in a flat scene, and is a small part of a large scene', () => {
    const camera = { x: 0, y: 5000, width: 640, height: 360 }
    const chunks = visibleChunks(iso, camera, { columns: 500, rows: 500 }, 64)
    expect(chunks[0]).toMatchObject({ column0: expect.any(Number) })
    expect(chunks.every((c) => c.column1 - c.column0 <= 16 && c.row1 - c.row0 <= 16)).toBe(true)
    expect(chunks.some((c) => c.column1 - c.column0 === 16)).toBe(true)
    expect(chunks.length).toBeLessThan(12)
    const wide = visibleChunks(flat, { ...camera, x: 5000 }, { columns: 500, rows: 500 })
    expect(wide.some((c) => c.column1 - c.column0 === 32 && c.row1 - c.row0 === 32)).toBe(true)
  })
  it('keeps what meets the view, and stacks whole', async () => {
    await fc.assert(
      fc.property(messy, cameras, (items, camera) => {
        const kept = new Set(orders(visibleItems(items, camera)))
        const drawn = drawOrder(iso, items)
        for (const it of items) if (rectsMeet(it.picture, seen(camera))) expect(kept.has(it.order)).toBe(true)
        for (const it of items) {
          if (it.kind !== 'block') expect(kept.has(it.order)).toBe(rectsMeet(it.picture, seen(camera)))
        }
        // In the same order as in the whole scene, unless a loop runs in and out of the view.
        const all = slowOrder(items)
        if (all.loops > 0 || all.weakBreaks > 0) return
        const shown = drawOrder(iso, visibleItems(items, camera))
        const place = new Map(drawn.map((it, i) => [it.order, i]))
        shown.forEach((a, i) => {
          for (const b of shown.slice(i + 1))
            if (rectsMeet(a.picture, b.picture))
              expect(place.get(a.order)).toBeLessThan(place.get(b.order) as number)
        })
      }),
      { numRuns: 400 },
    )
    const tower = blockItems(
      iso,
      tilesOf([
        [0, 0, 0, 2],
        [0, 0, 32, 2],
        [0, 0, 64, 2],
        [0, 0, 200, 2],
      ]),
      0,
    )
    const low = visibleItems(tower, { x: 0, y: 30, width: 20, height: 4 })
    expect(low.map((it) => it.at)).toEqual([0, 32, 64])
  })
})

describe('fading what hides a Copy', () => {
  const hero = (x: number, y: number, order = 1) =>
    item(order, at(x, y, 16, 16, 0, 32), { keepInSight: true })
  const fadedBy = (items: DrawItem[], before?: Faded) => fadedScenery(iso, drawOrder(iso, items), before)
  const crates = () =>
    blockItems(
      iso,
      tilesOf([
        [2, 2, 0, 2],
        [2, 2, 32, 2],
        [2, 2, 200, 2],
        [6, 6, 0, 2],
      ]),
      0,
    )
  it('fades a whole stack that covers its centre, and nothing else', () => {
    const all = crates()
    const faded = fadedBy([hero(48, 48), ...all])
    expect([...faded.keys()].sort((a, b) => a - b)).toEqual(orders(all.slice(0, 2)))
    expect(faded.get(all[0]?.order as number)).toEqual([1])
  })
  it('fades a stack drawn after another stack, and not the block of another layer above it', () => {
    const all = blockItems(
      iso,
      tilesOf([
        [0, 0, 0, 1],
        [0, 0, 16, 1],
        [0, 0, 32, 1],
        [2, 2, 0, 2],
        [2, 2, 32, 2],
      ]),
      0,
    )
    const above = blockItems(iso, tilesOf([[2, 2, 64, 1]]), 1)
    expect([...fadedBy([hero(48, 48), ...all, ...above]).keys()]).toEqual(orders(all.slice(3)))
  })
  it('leaves scenery that is behind, or that covers only its edge, or for a Copy not on the list', () => {
    expect(fadedBy([hero(97, 97), ...crates()]).size).toBe(0)
    expect(fadedBy([{ ...hero(48, 48), keepInSight: false }, ...crates()]).size).toBe(0)
    // Its centre is on the screen at (0, 40). This picture stops just short of it, or just reaches it.
    const board = (x0: number, y0: number, x1 = 60) =>
      item(5, at(80, 80, 32, 32, 0, 160), { mayFade: true, picture: { x0, y0, x1, y1: 112 } })
    expect(toScreen(iso, { x: 56, y: 56 }, 16)).toEqual({ x: 0, y: 40 })
    expect(fadedBy([hero(48, 48), board(-10, 41)]).size).toBe(0)
    expect(fadedBy([hero(48, 48), board(1, 20)]).size).toBe(0)
    expect(fadedBy([hero(48, 48), board(-10, 20, 0)]).size).toBe(0)
    expect(fadedBy([hero(48, 48), board(-10, 40)]).size).toBe(1)
  })
  it('fades a Copy only if it may, and never itself', () => {
    const wall = item(5, at(64, 64, 32, 32, 0, 64), { mayFade: true })
    expect([...fadedBy([hero(48, 48), wall])]).toEqual([[5, [1]]])
    expect(fadedBy([hero(48, 48), { ...wall, mayFade: false }]).size).toBe(0)
    expect(fadedBy([{ ...hero(48, 48), mayFade: true }]).size).toBe(0)
  })
  it('two Copies behind one stack fade it once, and each is noted', () => {
    const all = crates()
    const faded = fadedBy([hero(48, 48), hero(40, 56, 2), ...all])
    expect(faded.size).toBe(2)
    expect([...(faded.get(all[0]?.order as number) ?? [])].sort()).toEqual([1, 2])
  })
  it('brings it back only when the pictures no longer overlap', () => {
    const all = crates()
    const first = fadedBy([hero(48, 48), ...all])
    // Its head still shows above the edge. It would not have faded for this alone.
    const beside = [hero(30, 64), ...all]
    expect(fadedBy(beside).size).toBe(0)
    const second = fadedBy(beside, first)
    expect(second.size).toBe(2)
    expect(fadedBy([hero(0, 200), ...all], second).size).toBe(0)
    expect(fadedBy(beside, fadedBy([hero(0, 200), ...all], second)).size).toBe(0)
  })
  it('does not stay faded for another Copy that it never hid', () => {
    const all = crates()
    const first = fadedBy([hero(48, 48), hero(97, 97, 2), ...all])
    expect(first.size).toBe(2)
    expect(fadedBy([hero(0, 200), hero(97, 97, 2), ...all], first).size).toBe(0)
  })
  it('does nothing in a flat scene', () => {
    expect(fadedScenery(flat, drawOrder(iso, [hero(48, 48), ...crates()])).size).toBe(0)
  })
})

describe('zoom', () => {
  const size = { width: 640, height: 360 }
  const some = fc.double({ min: -2000, max: 2000, noNaN: true })
  const point = fc.record({ x: some, y: some })
  const pull = fc.record({ x: fc.constantFrom(0, 0.25, 1, 2), y: fc.constantFrom(0, 0.5, 1) })
  it('goes to the view and back, at any zoom and parallax', async () => {
    await fc.assert(
      fc.property(point, point, fc.integer({ min: 25, max: 400 }), pull, (p, eye, zoom, parallax) => {
        const back = fromView(inView(p, { ...eye, zoom }, size, parallax), { ...eye, zoom }, size, parallax)
        expect(back.x).toBeCloseTo(p.x, 6)
        expect(back.y).toBeCloseTo(p.y, 6)
      }),
    )
  })
  // -0 counts as 0.
  const plain = ({ x, y }: { x: number; y: number }) => ({ x: x + 0, y: y + 0 })
  it('is exactly the sum it always was at 100', async () => {
    await fc.assert(
      fc.property(point, point, pull, (p, eye, k) => {
        const wanted = plain({ x: p.x - (eye.x - 320) * k.x, y: p.y - (eye.y - 180) * k.y })
        expect(plain(inView(p, eye, size, k))).toEqual(wanted)
        expect(plain(inView(p, { ...eye, zoom: 100 }, size, k))).toEqual(wanted)
        expect(plain(fromView(p, eye, size, k))).toEqual(
          plain({
            x: p.x + (eye.x - 320) * k.x,
            y: p.y + (eye.y - 180) * k.y,
          }),
        )
      }),
    )
  })
  it('keeps the middle where it is, and grows by parallax, never beyond the scene itself', () => {
    expect(inView({ x: 500, y: 90 }, { x: 500, y: 90, zoom: 400 }, size)).toEqual({ x: 320, y: 180 })
    const grows = (zoom: number, x: number, y = 0) => zoomOf(zoom, { x, y })
    expect([grows(200, 1), grows(200, 0.5), grows(200, 0), grows(200, 3), grows(200, -1)]).toEqual([
      2, 1.5, 1, 2, 1,
    ])
    expect([grows(50, 1), grows(50, 0.5), grows(50, 0.2, 1), grows(25, 2)]).toEqual([0.5, 0.75, 0.5, 0.25])
  })
})
