// How far a Copy can go. Spec 03 sections 5 and 7.
//
// All positions and edges are on the 1/1024 grid, so "stops exactly there" is exact, and a Copy resting on one tile
// does not overlap the next one.
import type { Obstacle, ObstacleSide, ReadCopy, SweepHit, SweepWorld } from '../core/index.ts'
import { areaOf, clamp, finite, onGrid } from '../core/index.ts'
import {
  copiesNear,
  type Field,
  type Found,
  fieldOf,
  keyOf,
  type Mover,
  setRoaming,
  tileAt,
  tileBox,
  tilesInside,
} from './field.ts'
import type { SweepOptions, SweepResult } from './index.ts'
import { boxAt, formOf, overlap, realmOf, type Solidity, type Triple } from './shapes.ts'
import { firstCell, lastCell, type TileLayer } from './tiles.ts'

/** The most one move can cover. Further than any scene is wide, and still exact on the grid. */
const FARTHEST = 1e9
const NOWHERE = { x0: 0, y0: 0, x1: 0, y1: 0, tall: 0, round: false } as const

/** The side of a mover that leads when it goes along an axis. */
function sideOf(axis: number, forward: boolean): ObstacleSide {
  if (axis === 0) return forward ? 0 : 180
  if (axis === 1) return forward ? 90 : 270
  return forward ? 'higher' : 'lower'
}
const moved = ({ lo, hi }: Solidity, by: Triple): Solidity => ({
  lo: [lo[0] + by[0], lo[1] + by[1], lo[2] + by[2]],
  hi: [hi[0] + by[0], hi[1] + by[1], hi[2] + by[2]],
})
const covering = (a: Solidity, b: Solidity): Solidity => ({
  lo: [Math.min(a.lo[0], b.lo[0]), Math.min(a.lo[1], b.lo[1]), Math.min(a.lo[2], b.lo[2])],
  hi: [Math.max(a.hi[0], b.hi[0]), Math.max(a.hi[1], b.hi[1]), Math.max(a.hi[2], b.hi[2])],
})

/** Everything one sweep needs to know. */
interface Journey {
  field: Field
  mover: Mover
  /** Where it is now. */
  start: Solidity
  /** Copies in the way of any part of it. */
  copies: Found[]
  /** How far it may go to the east, south, west and north before an edge. Infinity if that edge does not count. */
  edges: readonly [number, number, number, number]
  /** Does the ground at height 0 stop it? */
  ground: boolean
  ledges: boolean
  /** Shape "none": only edges and the ground count. */
  ghost: boolean
  ignored: ReadonlySet<string>
  /** Solids and tiles it is already inside, by key. */
  within: ReadonlySet<string>
  /**
   * Is the part of a top that lies beneath a box taken up by other Solids standing there? Then nobody can stand on it.
   * What the Copy already rests on is never covered: a Solid lowered on to both must not drop it into the lower one.
   */
  isCovered: (what: Obstacle, solid: Solidity, box: Solidity) => boolean
  /** A ledge that has just risen past its feet, for a box and a move down. */
  risen: (box: Solidity) => Risen | null
}
interface Risen {
  by: number
  what: Obstacle
}
interface Stop {
  what: Obstacle
  side: ObstacleSide
  time: number
}
interface Trip {
  by: Triple
  stops: Stop[]
}

/**
 * How far a Copy can go against Solids, tiles, blocks and ledges. It does not move the Copy: the caller writes the
 * result. `move` is in pixels; `dh` is upward, and flat scenes ignore it except to add it to the height.
 *
 * Coming down exactly on to the ground or a top counts as reaching it. Ending exactly beside a wall does not.
 *
 * Call it in phase 3. Between fitShapes and findContacts the Solids are kept in a grid; at any other time each call has
 * to look at every Copy first. A Solid moved without a sweep in phase 3 must have a mover, Draggable or a change of
 * height, or a velocity, or it may be missed where it now is.
 */
export function sweep(
  world: SweepWorld,
  copy: ReadCopy,
  move: { dx: number; dy: number; dh: number },
  options: SweepOptions,
): SweepResult {
  const field = fieldOf(world)
  const form = formOf(world, copy)
  const start = boxAt(form ?? NOWHERE, copy.x, copy.y, copy.height)
  const step = (from: number, by: number) => onGrid(from + clamp(finite(by), -FARTHEST, FARTHEST)) - from
  const wanted: Triple = [step(copy.x, move.dx), step(copy.y, move.dy), step(copy.height, move.dh)]
  const still = { x: copy.x, y: copy.y, height: copy.height, hits: [], inside: [] }

  const mover = { serial: copy.serial, thing: copy.thing, realm: realmOf(world, copy, field.flat) }
  const ignored = new Set((options.ignore ?? []).map(keyOf))
  const ledges = field.flat && options.ledges !== false
  const risen = (box: Solidity) =>
    ledges && form ? risenLedge(field, mover, box, copy, wanted[1], ignored) : null
  const reach = covering(start, moved(start, wanted))
  // What it comes down exactly on to counts too.
  if (wanted[2] < 0) reach.lo[2] -= 1 / 1024
  reach.lo[1] = Math.min(
    reach.lo[1],
    start.lo[1] + (risen({ lo: reach.lo, hi: [reach.hi[0], start.hi[1], 0] })?.by ?? 0),
  )
  const ignore = (what: Obstacle) => ignored.size > 0 && ignored.has(keyOf(what))
  const copies = form ? copiesNear(world, field, mover, reach, { ledges, ignore }) : []
  // Out of budget. Standing still is the one answer that cannot be wrong.
  if (!copies) return still

  const inside = copies.filter(({ box, ledge }) => !ledge && overlap(start, box, field.axes))
  if (form) inside.push(...tilesInside(field, mover.realm, start).filter(({ what }) => !ignore(what)))
  const area = areaOf(world, copy)
  const far = (side: 0 | 90 | 180 | 270, room: number) =>
    options.edges?.includes(side) ? Math.max(0, room) : Number.POSITIVE_INFINITY
  const journey: Journey = {
    field,
    mover,
    start,
    copies,
    edges: [
      far(0, onGrid(area.x1) - start.hi[0]),
      far(90, onGrid(area.y1) - start.hi[1]),
      far(180, start.lo[0] - onGrid(area.x0)),
      far(270, start.lo[1] - onGrid(area.y0)),
    ],
    ground: !field.flat,
    ledges,
    ghost: !form,
    ignored,
    within: new Set(inside.map(({ what }) => keyOf(what))),
    isCovered: (what, solid, box) => {
      if (copy.support && keyOf(copy.support) === keyOf(what)) return false
      const top = topUnder(solid, box)
      const blocks = tilesInside(field, mover.realm, top).filter((found) => !ignore(found.what))
      return isFilled(top, [...copies.filter((found) => overlap(top, found.box, 3)), ...blocks])
    },
    risen,
  }
  // A Copy can always walk out. If it is deep inside a wall of tiles, with more on every side, they let it walk.
  const buried = inside.filter(({ copy: owner }) => owner === null)
  const walled = options.mode === 'axes' && buried.length > 0 && walledIn(journey, buried)
  const { by, stops } =
    options.mode === 'axes' ? alongAxes(journey, wanted, walled) : alongPath(journey, wanted)
  const hits: SweepHit[] = stops.map(({ what, side, time }) => ({ copy: copy.serial, what, side, time }))
  if (!options.probe) {
    world.hits.push(...(options.mode === 'path' ? hits.concat(also(journey, copy.serial, by, hits)) : hits))
    if (by[0] !== 0 || by[1] !== 0 || by[2] !== 0) setRoaming(field, copy.serial)
  }
  return {
    x: copy.x + by[0],
    y: copy.y + by[1],
    height: Math.max(0, copy.height + by[2]),
    hits: options.mode === 'path' ? hits : hits.sort((a, b) => a.time - b.time),
    inside: inside.map(({ what }) => what),
  }
}
/**
 * 'path' answers with one obstacle for each side, but a ball that meets the join of two bricks touches both. The others
 * are kept for contacts only.
 */
function also(journey: Journey, serial: number, by: Triple, hits: readonly SweepHit[]): SweepHit[] {
  const out: SweepHit[] = []
  if (hits.length === 0) return out
  const end = moved(journey.start, by)
  for (const { side, time, what } of hits) {
    const axis = side === 0 || side === 180 ? 0 : side === 90 || side === 270 ? 1 : 2
    const forward = side === 0 || side === 90 || side === 'higher'
    for (const found of journey.copies) {
      if (journey.within.has(keyOf(found.what)) || keyOf(found.what) === keyOf(what)) continue
      if (found.ledge && side !== 90) continue
      const meets = forward ? found.box.lo[axis] === end.hi[axis] : found.box.hi[axis] === end.lo[axis]
      if (meets && overlapsAcross(end, found.box, axis, journey.field.axes))
        out.push({ copy: serial, what: found.what, side, time })
    }
  }
  return out
}

/** The part of a Solid's top that is beneath a box, one step of the grid high. */
const topUnder = ({ lo, hi }: Solidity, box: Solidity): Solidity => ({
  lo: [Math.max(lo[0], box.lo[0]), Math.max(lo[1], box.lo[1]), hi[2]],
  hi: [Math.min(hi[0], box.hi[0]), Math.min(hi[1], box.hi[1]), hi[2] + 1 / 1024],
})
/** Do these cover all of it, seen from above? What one leaves free, in up to four pieces, is for the next. */
function isFilled(part: Solidity, [first, ...others]: readonly Found[]): boolean {
  const [[x0, y0, z0], [x1, y1, z1]] = [part.lo, part.hi]
  if (x0 >= x1 || y0 >= y1) return true
  if (!first) return false
  const [left, right] = [first.box.lo[0], first.box.hi[0]].map((x) => clamp(x, x0, x1)) as [number, number]
  const [back, front] = [first.box.lo[1], first.box.hi[1]].map((y) => clamp(y, y0, y1)) as [number, number]
  const pieces: Solidity[] = [
    { lo: [x0, y0, z0], hi: [left, y1, z1] },
    { lo: [right, y0, z0], hi: [x1, y1, z1] },
    { lo: [left, y0, z0], hi: [right, back, z1] },
    { lo: [left, front, z0], hi: [right, y1, z1] },
  ]
  return pieces.every((piece) => isFilled(piece, others))
}

/** Do they overlap on every axis but this one? */
function overlapsAcross(a: Solidity, b: Solidity, axis: number, axes: 2 | 3): boolean {
  for (let i = 0; i < axes; i++) {
    if (i !== axis && (a.lo[i]! >= b.hi[i]! || b.lo[i]! >= a.hi[i]!)) return false
  }
  return true
}

/**
 * A ledge that moved up this step may have passed a mover's feet. The mover was above it before the step, and has come
 * down on it relative to it, so it belongs on top. Null, or how far up that is.
 */
function risenLedge(
  field: Field,
  mover: Mover,
  { lo, hi }: Solidity,
  copy: ReadCopy,
  dy: number,
  ignored: ReadonlySet<string>,
): Risen | null {
  let best: Risen | null = null
  const feet = hi[1] - copy.y
  for (const { copy: ledge, form, what, ledge: isLedge, realm } of field.roaming) {
    if (!isLedge || ledge.y >= ledge.before.y || ledge.serial === mover.serial || realm !== mover.realm)
      continue
    const top = ledge.y + form.y0
    if (copy.before.y + feet > ledge.before.y + form.y0) continue
    if (hi[1] <= top || hi[1] + dy <= top) continue
    if (ledge.x + form.x0 >= hi[0] || ledge.x + form.x1 <= lo[0] || ignored.has(keyOf(what))) continue
    if (!best || top - hi[1] < best.by) best = { by: top - hi[1], what }
  }
  return best
}

// ---- One axis after another

function alongAxes(journey: Journey, wanted: Triple, walled: boolean): Trip {
  const by: Triple = [0, 0, 0]
  const stops: Stop[] = []
  let box = journey.start
  for (const axis of [0, 1, 2] as const) {
    if (axis === 2 && journey.field.flat) {
      by[2] = wanted[2]
      break
    }
    const risen = axis === 1 ? journey.risen(box) : null
    if (risen && stopAlong(journey, box, 1, risen.by, walled).stops.length === 0) {
      by[1] = risen.by
      stops.push({ what: risen.what, side: 90, time: 0 })
      continue
    }
    if (wanted[axis] === 0) continue
    const stop = stopAlong(journey, box, axis, wanted[axis], walled)
    by[axis] = stop.distance
    stops.push(...stop.stops)
    const step: Triple = [0, 0, 0]
    step[axis] = stop.distance
    box = moved(box, step)
  }
  return { by, stops }
}
/** The nearest blocking edge ahead on one axis, and everything that has an edge just there. */
function stopAlong(
  journey: Journey,
  box: Solidity,
  axis: 0 | 1 | 2,
  distance: number,
  walled: boolean,
): { distance: number; stops: Stop[] } {
  const { field, copies, ghost, ignored } = journey
  const forward = distance > 0
  const length = Math.abs(distance)
  // Coming down exactly on to something is landing. Coming up exactly to a wall is not hitting it.
  const lands = axis === 2 && !forward
  let near = Number.POSITIVE_INFINITY
  let met: Obstacle[] = []
  const consider = (gap: number, what: () => Obstacle, solid?: () => Solidity) => {
    if (gap < 0 || gap > near || gap > length || (gap === length && !lands)) return
    if (lands && solid && journey.isCovered(what(), solid(), box)) return
    if (gap < near) met = []
    near = gap
    met.push(what())
  }
  for (const { what, box: other, ledge } of copies) {
    if (ledge && !(axis === 1 && forward)) continue
    if (!overlapsAcross(box, other, axis, field.axes)) continue
    const gap = forward ? other.lo[axis] - box.hi[axis] : box.lo[axis] - other.hi[axis]
    consider(
      gap,
      () => what,
      () => other,
    )
  }
  if (!ghost && !(walled && axis < 2)) {
    for (const layer of field.tiles) {
      if (layer.realm !== journey.mover.realm) continue
      const offer = (column: number, row: number, i: number, gap: number) => {
        const what = tileAt(layer.id, column, row, layer.at[i]!)
        if (ignored.size > 0 && ignored.has(keyOf(what))) return
        consider(
          gap,
          () => what,
          () => tileBox(layer, column, row, i),
        )
      }
      if (axis === 2) blocksAbove(layer, box, forward, offer)
      else tilesAhead(layer, box, axis, distance, journey, offer, () => near)
    }
  }
  if (axis < 2) {
    const side = (forward ? 0 : 2) + axis
    consider(journey.edges[side]!, () => ({ kind: 'edge', side: sideOf(axis, forward) }))
  } else if (!forward && journey.ground) consider(box.lo[2], () => ({ kind: 'edge', side: 'lower' }))
  if (met.length === 0) return { distance, stops: [] }
  const time = near / length
  const side = sideOf(axis, forward)
  return { distance: forward ? near : -near + 0, stops: met.map((what) => ({ what, side, time })) }
}
/** Cells whose near edge is still ahead, line by line, until a line has stopped the mover. */
function tilesAhead(
  layer: TileLayer,
  box: Solidity,
  axis: 0 | 1,
  distance: number,
  { field, ledges }: Journey,
  offer: (column: number, row: number, i: number, gap: number) => void,
  nearest: () => number,
): void {
  const across = axis === 0 ? 1 : 0
  const count = [layer.columns, layer.rows] as const
  const from = firstCell(box.lo[across], layer.size[across])
  const to = lastCell(box.hi[across], layer.size[across], count[across])
  const size = layer.size[axis]
  const forward = distance > 0
  const lead = forward ? box.hi[axis] : box.lo[axis]
  let line = forward
    ? Math.max(0, Math.ceil(lead / size))
    : Math.min(count[axis], Math.floor(lead / size)) - 1
  const last = forward ? lastCell(lead + distance, size, count[axis]) : firstCell(lead + distance, size)
  for (; forward ? line <= last : line >= last; line += forward ? 1 : -1) {
    const gap = forward ? line * size - lead : lead - (line + 1) * size
    if (gap > nearest()) return
    for (let other = from; other <= to; other++) {
      const [column, row] = axis === 0 ? [line, other] : [other, line]
      const cell = row * layer.columns + column
      for (let i = layer.start[cell]!; i < layer.start[cell + 1]!; i++) {
        if (layer.ledge[i] === 1 ? !(ledges && axis === 1 && forward) : false) continue
        if (!field.flat && (layer.bottom[i]! >= box.hi[2] || layer.top[i]! <= box.lo[2])) continue
        offer(column, row, i, gap)
      }
    }
  }
}
function blocksAbove(
  layer: TileLayer,
  box: Solidity,
  upward: boolean,
  offer: (column: number, row: number, i: number, gap: number) => void,
): void {
  const lastRow = lastCell(box.hi[1], layer.size[1], layer.rows)
  const lastColumn = lastCell(box.hi[0], layer.size[0], layer.columns)
  for (let row = firstCell(box.lo[1], layer.size[1]); row <= lastRow; row++) {
    for (let column = firstCell(box.lo[0], layer.size[0]); column <= lastColumn; column++) {
      const cell = row * layer.columns + column
      for (let i = layer.start[cell]!; i < layer.start[cell + 1]!; i++) {
        offer(column, row, i, upward ? layer.bottom[i]! - box.hi[2] : box.lo[2] - layer.top[i]!)
      }
    }
  }
}
/** Are there more tiles beyond the ones it is inside, on all four sides? */
function walledIn({ field, mover, start }: Journey, buried: readonly Found[]): boolean {
  return ([0, 1] as const).every((axis) => {
    const past = Math.max(...buried.map(({ box }) => box.hi[axis] - start.lo[axis]))
    const back = Math.min(...buried.map(({ box }) => box.lo[axis] - start.hi[axis]))
    return [past, back].every((by) => {
      const beside = moved(start, axis === 0 ? [by, 0, 0] : [0, by, 0])
      return tilesInside(field, mover.realm, beside).length > 0
    })
  })
}

// ---- Along the straight line

interface Meeting {
  what: Obstacle
  box: Solidity | null
  /** Which axes it is met on. Two or three at once are its corner. */
  on: readonly [boolean, boolean, boolean]
}
/** The slab method: when the mover's box enters and leaves the other on each axis. */
function alongPath(journey: Journey, wanted: Triple): Trip {
  const { field, start, copies, ghost } = journey
  const risen = journey.risen(start)
  if (risen && stopAlong(journey, start, 1, risen.by, false).stops.length === 0) {
    const by: Triple = [0, risen.by, wanted[2]]
    return { by, stops: [{ what: risen.what, side: 90, time: 0 }] }
  }
  const { axes } = field
  let first = Number.POSITIVE_INFINITY
  let met: Meeting[] = []
  const offer = (time: number, meeting: Meeting) => {
    if (time > first) return
    if (time < first) met = []
    first = time
    met.push(meeting)
  }
  const consider = (what: () => Obstacle, box: Solidity, ledge: boolean) => {
    let enter = Number.NEGATIVE_INFINITY
    let leave = Number.POSITIVE_INFINITY
    const enters: Triple = [enter, enter, enter]
    for (let i = 0; i < axes; i++) {
      const by = wanted[i]!
      if (by === 0) {
        if (start.lo[i]! >= box.hi[i]! || box.lo[i]! >= start.hi[i]!) return
        continue
      }
      const [to, past] =
        by > 0
          ? [box.lo[i]! - start.hi[i]!, box.hi[i]! - start.lo[i]!]
          : [box.hi[i]! - start.lo[i]!, box.lo[i]! - start.hi[i]!]
      enters[i] = to / by
      enter = Math.max(enter, to / by)
      leave = Math.min(leave, past / by)
    }
    // Below 0 it is behind, or already around the mover.
    if (enter < 0 || enter >= leave || enter > first) return
    if (enter >= 1 && !(enter === 1 && wanted[2] < 0 && axes === 3 && landsOnly(enters))) return
    if (axes === 3 && wanted[2] < 0 && enters[2] === enter) {
      // On the grid, as it will end: rounding must not leave a sliver of the top free.
      const there = moved(start, [onGrid(wanted[0] * enter), onGrid(wanted[1] * enter), 0])
      // At its corner there is no part beneath, and it stops the mover as any corner does.
      if (overlapsAcross(there, box, 2, 3) && journey.isCovered(what(), box, there)) return
    }
    if (ledge) {
      if (wanted[1] <= 0 || enters[1] !== enter) return
      offer(enter, { what: what(), box, on: [false, true, false] })
    } else {
      offer(enter, { what: what(), box, on: [enters[0] === enter, enters[1] === enter, enters[2] === enter] })
    }
  }
  if (!ghost) {
    for (const { what, box, ledge } of copies) consider(() => what, box, ledge)
    for (const layer of field.tiles) {
      if (layer.realm === journey.mover.realm) tilesAlong(layer, journey, wanted, consider, () => first)
    }
  }
  journey.edges.forEach((room, side) => {
    const axis = side % 2
    const by = side < 2 ? wanted[axis]! : -wanted[axis]!
    if (by <= 0 || room >= by) return
    const what: Obstacle = { kind: 'edge', side: sideOf(axis, side < 2) }
    offer(room / by, { what, box: null, on: [axis === 0, axis === 1, false] })
  })
  if (journey.ground && wanted[2] < 0 && start.lo[2] <= -wanted[2]) {
    offer(start.lo[2] / -wanted[2], {
      what: { kind: 'edge', side: 'lower' },
      box: null,
      on: [false, false, true],
    })
  }

  // Adding 0 turns -0 into 0.
  const time = Math.min(1, first) + 0
  const stops = met.length > 0 ? facesOf(met, start, wanted, time) : []
  // All edges are on the grid too, so rounding cannot put it inside a corner that it passed.
  const by: Triple = [0, 0, 0]
  for (let i = 0; i < 3; i++) by[i] = i < axes ? onGrid(wanted[i]! * time) : wanted[i]!
  for (const { axis, room } of stops) by[axis] = room
  return { by, stops }
}
const landsOnly = (enters: Triple): boolean => enters[2] === 1 && enters[0] < 1 && enters[1] < 1

/**
 * What stopped it, one obstacle for each axis.
 *
 * An obstacle met by its corner counts only if no other is met squarely on one of the same axes. The second tile of a
 * floor is met by its corner at the very moment the mover lands on the first. It is not a wall.
 */
function facesOf(met: readonly Meeting[], start: Solidity, wanted: Triple, time: number) {
  const squarely = [0, 1, 2].map((axis) => met.some(({ on }) => on[axis] && on.filter(Boolean).length === 1))
  const counts = met.filter(
    ({ on }) => on.filter(Boolean).length === 1 || !on.some((yes, axis) => yes && squarely[axis]),
  )
  const out: (Stop & { axis: 0 | 1 | 2; room: number })[] = []
  for (const axis of [0, 1, 2] as const) {
    const all = counts.filter(({ on }) => on[axis])
    if (all.length === 0) continue
    const forward = wanted[axis] > 0
    // The one it meets with the most of its side, so that the order of creation decides only between equals.
    let best = all[0]!
    for (const next of all.slice(1)) if (before(next, best, axis, start, wanted, time)) best = next
    const { what, box } = best
    const edge = box && (forward ? box.lo[axis] - start.hi[axis] : box.hi[axis] - start.lo[axis])
    const room = edge ?? Math.round(wanted[axis] * time * 1024) / 1024
    out.push({ what, side: sideOf(axis, forward), time, axis, room: room + 0 })
  }
  return out
}
/** Is `a` the better answer than `b`? Copies before tiles before edges, then the longer shared side, then place. */
function before(
  a: Meeting,
  b: Meeting,
  axis: number,
  start: Solidity,
  wanted: Triple,
  time: number,
): boolean {
  const kinds = ['copy', 'tile', 'edge']
  const rank = kinds.indexOf(a.what.kind) - kinds.indexOf(b.what.kind)
  if (rank !== 0 || !a.box || !b.box) return rank < 0
  const shared = (box: Solidity) => {
    let area = 1
    for (let i = 0; i < 3; i++) {
      if (i === axis) continue
      const by = wanted[i]! * time
      area *= Math.max(0, Math.min(box.hi[i]!, start.hi[i]! + by) - Math.max(box.lo[i]!, start.lo[i]! + by))
    }
    return area
  }
  const more = shared(a.box) - shared(b.box)
  if (more !== 0) return more > 0
  for (let i = 0; i < 3; i++) if (a.box.lo[i] !== b.box.lo[i]) return a.box.lo[i]! < b.box.lo[i]!
  return a.what.kind === 'copy' && b.what.kind === 'copy' && a.what.serial < b.what.serial
}

/** Tiles near the line, in the order it comes to them. */
function tilesAlong(
  layer: TileLayer,
  { start, ignored, ledges }: Journey,
  wanted: Triple,
  consider: (what: () => Obstacle, box: Solidity, ledge: boolean) => void,
  first: () => number,
): void {
  const [dx, dy] = wanted
  const [w, h] = layer.size
  const [x0, x1] = [Math.min(start.lo[0], start.lo[0] + dx), Math.max(start.hi[0], start.hi[0] + dx)]
  const [from, to] = [firstCell(x0, w), lastCell(x1, w, layer.columns)]
  // One more row on each side: at the moment of the first hit, the others met then are only just reached.
  const spare = dy === 0 ? 0 : 1
  for (let n = 0; n <= to - from; n++) {
    const column = dx < 0 ? to - n : from + n
    let [enter, leave] = [0, 1]
    if (dx !== 0) {
      const [left, right] = [column * w, (column + 1) * w]
      enter = Math.max(0, (dx > 0 ? left - start.hi[0] : right - start.lo[0]) / dx)
      leave = Math.min(1, (dx > 0 ? right - start.lo[0] : left - start.hi[0]) / dx)
    }
    if (enter > first() || enter > 1) return
    leave = Math.min(leave, first())
    const [y0, y1] = dy < 0 ? [leave, enter] : [enter, leave]
    const top = Math.max(0, Math.floor((start.lo[1] + dy * y0) / h) - spare)
    const bottom = Math.min(layer.rows - 1, Math.ceil((start.hi[1] + dy * y1) / h) - 1 + spare)
    for (let m = 0; m <= bottom - top; m++) {
      const row = dy < 0 ? bottom - m : top + m
      const reached = dy === 0 ? 0 : (dy > 0 ? row * h - start.hi[1] : (row + 1) * h - start.lo[1]) / dy
      if (reached > first()) break
      const cell = row * layer.columns + column
      for (let i = layer.start[cell]!; i < layer.start[cell + 1]!; i++) {
        const isLedge = layer.ledge[i] === 1
        if (isLedge && !ledges) continue
        const what = () => tileAt(layer.id, column, row, layer.at[i]!)
        if (ignored.size > 0 && ignored.has(keyOf(what()))) continue
        consider(what, tileBox(layer, column, row, i), isLedge)
      }
    }
  }
}
