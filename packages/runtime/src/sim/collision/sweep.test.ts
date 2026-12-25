import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { bodyOf } from '../core/index.ts'
import type { World } from '../core/world.ts'
import { sweep } from './index.ts'
import { copyAt, makeRoom, place, type State, type TestRoom } from './testing.ts'

type Vec = [number, number, number]
interface Slow {
  lo: Vec
  hi: Vec
  ledge: boolean
}
const SOLID = { solid: {} }

// ---- A slow version of the world: every tile and Copy as one long list of boxes.

const slowBox = (world: World, copy: State): { lo: Vec; hi: Vec } => {
  const { x0, y0, z0, x1, y1, z1 } = bodyOf(world, copy)!
  return { lo: [x0, y0, z0], hi: [x1, y1, z1] }
}
function everything(world: World, room: TestRoom, mover: State): Slow[] {
  const flat = room.view !== 'isometric'
  const out: Slow[] = []
  const size = room.tile ?? 16
  const tall = Math.max(1, room.tileTall ?? 16)
  const add = (column: number, row: number, at: number, ledge: boolean) => {
    if (ledge && !flat) return
    const lo: Vec = [column * size, row * size, at]
    out.push({ lo, hi: [lo[0] + size, lo[1] + size, at + tall], ledge })
  }
  room.map?.forEach((line, row) => {
    ;[...line].forEach((letter, column) => {
      if (letter !== '.') add(column, row, 0, letter === '-')
    })
  })
  for (const [column, row, at, tile] of room.blocks ?? []) add(column, row, at, tile === 1)
  for (const copy of world.copies) {
    const type = copy.traits.find(({ on, type }) => on && (type === 'solid' || type === 'oneWayLedge'))?.type
    if (copy !== mover && type && (flat || type === 'solid'))
      out.push({ ...slowBox(world, copy), ledge: type === 'oneWayLedge' })
  }
  return out
}
const meets = (a: { lo: Vec; hi: Vec }, b: { lo: Vec; hi: Vec }, axes: number) =>
  [0, 1, 2].slice(0, axes).every((i) => a.lo[i]! < b.hi[i]! && b.lo[i]! < a.hi[i]!)
const shift = ({ lo, hi }: { lo: Vec; hi: Vec }, by: Vec): { lo: Vec; hi: Vec } => ({
  lo: lo.map((n, i) => n + by[i]!) as Vec,
  hi: hi.map((n, i) => n + by[i]!) as Vec,
})
const unit = (axis: number, by: number): Vec => [0, 1, 2].map((i) => (i === axis ? by : 0)) as Vec

/** Cuts the part of a top beneath the box along every edge there is, and looks at the middle of each piece. */
function covered(box: { lo: Vec; hi: Vec }, one: Slow, all: Slow[]): boolean {
  // The ground, which is never covered.
  if (one.lo[2] < -1e5) return false
  const cuts = [0, 1].map((i) => {
    const from = Math.max(box.lo[i]!, one.lo[i]!)
    const to = Math.min(box.hi[i]!, one.hi[i]!)
    const edges = all.flatMap(({ lo, hi }) => [lo[i]!, hi[i]!]).filter((edge) => edge > from && edge < to)
    return from < to ? [...new Set([from, ...edges.sort((a, b) => a - b), to])] : []
  })
  const middles = cuts.map((line) => line.slice(1).map((edge, i) => (edge + line[i]!) / 2))
  if (middles.some((line) => line.length === 0)) return false
  const standing = all.filter(({ lo, hi, ledge }) => !ledge && lo[2] <= one.hi[2] && hi[2] > one.hi[2])
  return middles[0]!.every((x) =>
    middles[1]!.every((y) => standing.some(({ lo, hi }) => x > lo[0] && x < hi[0] && y > lo[1] && y < hi[1])),
  )
}

/** Creeps along one axis after another in quarters of a pixel, and stops before the first new overlap. */
function creep(world: World, room: TestRoom, mover: State, move: Vec): Vec {
  const axes = room.view === 'isometric' ? 3 : 2
  const all = everything(world, room, mover)
  const start = slowBox(world, mover)
  const by: Vec = [0, 0, 0]
  for (let axis = 0; axis < axes; axis++) {
    const step = Math.sign(move[axis]!) / 4
    const begun = shift(start, by)
    const skip = all.filter((one) => !one.ledge && meets(begun, one, axes))
    for (let left = Math.abs(move[axis]!) * 4; left > 0; left--) {
      const next = shift(shift(start, by), unit(axis, step))
      const stopped = all.some((one) => {
        if (skip.includes(one) || !meets(next, one, axes)) return false
        if (axis === 2 && step < 0 && covered(next, one, all)) {
          skip.push(one)
          return false
        }
        return !one.ledge || (axis === 1 && step > 0 && begun.hi[1] <= one.lo[1])
      })
      if (stopped || next.lo[2] < 0) break
      by[axis] = by[axis]! + step
    }
  }
  if (axes === 2) by[2] = Math.max(-mover.height, move[2]) + 0
  return by
}

// ---- Random rooms on quarters of a pixel

const quarter = (low: number, high: number) => fc.integer({ min: low * 4, max: high * 4 }).map((n) => n / 4)
const box = fc.tuple(quarter(-12, 0), quarter(-12, 0), quarter(1, 24), quarter(1, 24))
/** Many of the numbers are multiples of 8, so that edges often meet exactly. */
const spot = (high: number) =>
  fc.oneof(
    quarter(0, high),
    fc.integer({ min: 0, max: high / 8 }).map((n) => n * 8),
  )
const roomOf = (view: 'flat' | 'isometric'): fc.Arbitrary<TestRoom> =>
  fc
    .record({
      map: fc.array(
        fc
          .array(fc.constantFrom('.', '.', '.', '.', '#', '-'), { minLength: 10, maxLength: 10 })
          .map((row) => row.join('')),
        { minLength: 8, maxLength: 8 },
      ),
      blocks: fc.uniqueArray(
        fc.tuple(fc.nat(9), fc.nat(7), fc.constantFrom(16, 24, 40), fc.constantFrom(0, 0, 1)) as fc.Arbitrary<
          [number, number, number, number]
        >,
        { maxLength: view === 'flat' ? 3 : 14, selector: ([c, r]) => c * 100 + r },
      ),
      mover: box,
      moverTall: quarter(0, 20),
      solids: fc.array(fc.tuple(fc.nat(2), spot(160), spot(128), spot(48)), { maxLength: 9 }),
      shapes: fc.tuple(box, box, box),
      tall: fc.tuple(quarter(0, 20), quarter(0, 20), quarter(0, 20)),
      at: fc.tuple(spot(160), spot(128), spot(48)),
    })
    .map(({ map, blocks, mover, moverTall, solids, shapes, tall, at }) => ({
      view,
      map,
      blocks,
      things: {
        mover: { box: mover, tall: moverTall },
        s0: { box: shapes[0], tall: tall[0], traits: SOLID },
        s1: { box: shapes[1], tall: tall[1], traits: SOLID },
        s2: { box: shapes[2], tall: tall[2], traits: { oneWayLedge: {} } },
      },
      copies: [
        ['mover', at[0], at[1], { height: at[2] }],
        ...solids.map(([kind, x, y, height]): TestRoom['copies'][number] => [`s${kind}`, x, y, { height }]),
      ],
    }))
const moveBy = fc.tuple(
  fc.oneof(quarter(-60, 60), fc.constant(0)),
  fc.oneof(quarter(-60, 60), fc.constant(0)),
  fc.oneof(quarter(-30, 30), fc.constant(0)),
)
const runs = (numRuns: number) => ({ numRuns })
const VIEWS = ['flat', 'isometric'] as const

describe.each(VIEWS)('per-axis sweeps in a %s scene', (view) => {
  it('end where a creeping box ends', async () => {
    await fc.assert(
      fc.property(roomOf(view), moveBy, (room, move) => {
        const world = makeRoom(room)
        const mover = copyAt(world, 0)
        const end = sweep(world, mover, { dx: move[0], dy: move[1], dh: move[2] }, { mode: 'axes' })
        // One buried in tiles may walk through them: a case of its own, below.
        fc.pre(end.inside.every(({ kind }) => kind === 'copy'))
        const by = creep(world, room, mover, move)
        expect([end.x - mover.x, end.y - mover.y, end.height - mover.height]).toEqual(by)
        // Blocked on an axis exactly when something is named for it. Landing may also be named at the very end.
        const sides = new Set(end.hits.map(({ side }) => side))
        const short = [0, 1, 2].slice(0, view === 'flat' ? 2 : 3).filter((i) => by[i] !== move[i])
        const names = [
          [0, 180],
          [90, 270],
          ['higher', 'lower'],
        ] as const
        for (const i of short) expect(names[i]!.some((side) => sides.has(side))).toBe(true)
        for (const { side, time } of end.hits) {
          expect(time).toBeGreaterThanOrEqual(0)
          expect(time).toBeLessThanOrEqual(1)
          if (side !== 'lower')
            expect(short.some((i) => (names[i] as readonly unknown[]).includes(side))).toBe(true)
        }
        if (view === 'flat' || move[2] >= 0) return
        place(mover, end)
        const under = shift(slowBox(world, mover), [0, 0, -0.25])
        const was = { lo: under.lo, hi: [under.hi[0], under.hi[1], under.lo[2] + 0.25] as Vec }
        const around = everything(world, room, mover)
        const stands =
          under.lo[2] < 0 ||
          around.some((o) => o.hi[2] === under.lo[2] + 0.25 && meets(was, o, 3) && !covered(was, o, around))
        expect(sides.has('lower')).toBe(stands)
      }),
      runs(1500),
    )
  })
  it('do not depend on the order in which Copies were made', async () => {
    await fc.assert(
      fc.property(roomOf(view), moveBy, fc.constantFrom('axes', 'path'), (room, move, mode) => {
        const go = (copies: TestRoom['copies'], i: number) => {
          const world = makeRoom({ ...room, copies })
          const end = sweep(world, copyAt(world, i), { dx: move[0], dy: move[1], dh: move[2] }, { mode })
          return {
            ...end,
            hits: end.hits.map(({ side, time }) => [side, time]).sort(),
            inside: end.inside.length,
          }
        }
        const back = [...room.copies].reverse()
        expect(go(back, back.length - 1)).toEqual(go(room.copies, 0))
      }),
      runs(500),
    )
  })
})

// ---- The straight line, in exact fractions

type Fraction = readonly [bigint, bigint]
const less = (a: Fraction, b: Fraction) => a[0] * b[1] < b[0] * a[1]
const same = (a: Fraction, b: Fraction) => a[0] * b[1] === b[0] * a[1]
/** The earliest moment at which the box is about to overlap something, over every obstacle there is. */
function firstMeeting(start: { lo: Vec; hi: Vec }, all: Slow[], move: Vec, axes: number) {
  let first: Fraction = [2n, 1n]
  let corners: { on: boolean[]; one: Slow }[] = []
  /** Those with a covered top, which it falls into. */
  const sunk: Slow[] = []
  for (const one of all) {
    let enter: Fraction = [-1000000n, 1n]
    let leave: Fraction = [1000000n, 1n]
    const enters: (Fraction | null)[] = []
    let apart = false
    for (let i = 0; i < axes; i++) {
      const by = BigInt(move[i]! * 4)
      const q = (n: number) => BigInt(n * 4)
      if (by === 0n) {
        if (start.lo[i]! >= one.hi[i]! || one.lo[i]! >= start.hi[i]!) apart = true
        enters.push(null)
        continue
      }
      const to = by > 0n ? q(one.lo[i]! - start.hi[i]!) : q(start.lo[i]! - one.hi[i]!)
      const past = by > 0n ? q(one.hi[i]! - start.lo[i]!) : q(start.hi[i]! - one.lo[i]!)
      const [a, b]: Fraction[] = [
        [to, by > 0n ? by : -by],
        [past, by > 0n ? by : -by],
      ]
      enters.push(a!)
      if (less(enter, a!)) enter = a!
      if (less(b!, leave)) leave = b!
    }
    if (apart || less(enter, [0n, 1n]) || !less(enter, leave)) continue
    const on = enters.map((e) => e !== null && same(e, enter))
    const lands = move[2] < 0 && on[2] && !on[0] && !on[1]
    if (less([1n, 1n], enter) || (same(enter, [1n, 1n]) && !lands)) continue
    if (one.ledge && !(move[1] > 0 && on[1])) continue
    if (axes === 3 && move[2] < 0 && on[2]) {
      const by = move.map((n) => Math.round((n * 1024 * Number(enter[0])) / Number(enter[1])) / 1024)
      if (covered(shift(start, [by[0]!, by[1]!, 0]), one, all)) {
        sunk.push(one)
        continue
      }
    }
    if (less(first, enter)) continue
    if (less(enter, first)) corners = []
    first = enter
    corners.push({ on: one.ledge ? [false, true] : on, one })
  }
  // Squarely met: a tiny move on that axis alone would overlap it.
  const count = (on: boolean[]) => on.filter(Boolean).length
  const square = [0, 1, 2].map((i) => corners.some(({ on }) => on[i] && count(on) === 1))
  const kept = corners.filter(({ on }) => count(on) === 1 || !on.some((yes, i) => yes && square[i]))
  return { first, sunk, axes: [0, 1, 2].map((i) => kept.some(({ on }) => on[i])) }
}
describe.each(VIEWS)('sweeps along the line in a %s scene', (view) => {
  it('meet what exact fractions say, when they say', async () => {
    await fc.assert(
      fc.property(roomOf(view), moveBy, (room, move) => {
        const world = makeRoom(room)
        const mover = copyAt(world, 0)
        const axes = view === 'flat' ? 2 : 3
        const all = everything(world, room, mover)
        if (view === 'isometric') all.push({ lo: [-1e6, -1e6, -1e6], hi: [1e6, 1e6, 0], ledge: false })
        const slow = firstMeeting(slowBox(world, mover), all, move, axes)
        const end = sweep(world, mover, { dx: move[0], dy: move[1], dh: move[2] }, { mode: 'path' })
        const time = Math.min(1, Number(slow.first[0]) / Number(slow.first[1]))
        const names = [
          [0, 180],
          [90, 270],
          ['higher', 'lower'],
        ] as const
        const on = names.map((pair) =>
          end.hits.some(({ side }) => (pair as readonly unknown[]).includes(side)),
        )
        expect(on).toEqual(slow.axes)
        for (const hit of end.hits) expect(hit.time).toBe(time)
        const ended = [end.x - mover.x, end.y - mover.y, end.height - mover.height]
        for (let i = 0; i < axes; i++) {
          expect(Math.abs(ended[i]! - move[i]! * time)).toBeLessThanOrEqual(1.5 / 1024)
        }
        // Never inside anything it was not inside before, but for what has a covered top.
        const was = slowBox(world, mover)
        place(mover, end)
        const now = slowBox(world, mover)
        for (const one of all)
          if (!one.ledge && !slow.sunk.includes(one) && !meets(was, one, axes))
            expect(meets(now, one, axes)).toBe(false)
      }),
      runs(3000),
    )
  })
})
