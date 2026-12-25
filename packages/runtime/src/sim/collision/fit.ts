// A new Look, size or side must not leave a Copy inside a wall: spec 03 section 5, "Shapes".
import type { TraitType } from '@knockabout/model'
import type { InputFrame, WorldFor } from '../core/index.ts'
import { flipsOf, moveTo, traitOf } from '../core/index.ts'
import { copiesNear, type Found, fieldOf, keepField, keyOf, reshape, tilesInside } from './field.ts'
import { boxAt, type Form, formOf, overlap, realmOf, type Solidity, type Triple } from './shapes.ts'
import { sweep } from './sweep.ts'

type World = WorldFor<'collision'>
type Copy = World['copies'][number]

/**
 * Phase 3, before anything moves. A new Look or size: pushes the Copy out of Solids along the shortest free direction,
 * up to its own size. A turn or a flip never moves it. What does not fit is not taken: the Copy keeps its old hit
 * shape, and this is tried again each step. A Copy that nothing stops takes any shape at once, where it is.
 */
export function fitShapes(world: World, _input: InputFrame): void {
  world.hits = []
  keepField(world)
  const changed = world.copies.flatMap((copy) => {
    const wanted = wantedShape(world, copy)
    return same(copy, wanted) ? [] : [{ copy, wanted }]
  })
  for (const { copy, wanted } of changed) fit(world, copy, wanted)
  // Only for speed: back into the grid with those that changed.
  if (changed.length > 0) keepField(world)
}

/** What a hit shape is made from. */
type Shape = Pick<Copy, 'hitLook' | 'hitSize' | 'hitFlipX' | 'hitFlipY'>
const shapeNow = ({ hitLook, hitSize, hitFlipX, hitFlipY }: Shape): Shape => ({
  hitLook,
  hitSize,
  hitFlipX,
  hitFlipY,
})
function wantedShape(world: World, copy: Copy): Shape {
  const { x, y } = flipsOf(world, copy)
  return { hitLook: copy.look, hitSize: copy.size, hitFlipX: x, hitFlipY: y }
}
const sameFlips = (a: Shape, b: Shape) => a.hitFlipX === b.hitFlipX && a.hitFlipY === b.hitFlipY
const same = (a: Shape, b: Shape) => a.hitLook === b.hitLook && a.hitSize === b.hitSize && sameFlips(a, b)

function fit(world: World, copy: Copy, wanted: Shape): void {
  const now = shapeNow(copy)
  const { hitFlipX, hitFlipY } = now
  // All at once where there is room. Else the Look and size, pushed if need be, or the turn alone.
  const choices = [
    wanted,
    { ...wanted, hitFlipX, hitFlipY },
    { ...wanted, hitLook: now.hitLook, hitSize: now.hitSize },
  ]
  for (const shape of choices) if (!same(shape, now) && take(world, copy, now, shape)) return
}
/** The traits that Solids stop, on or off, and Solid itself. */
const STOPPED: readonly TraitType[] = [
  ...(['platformWalker', 'topDownMover', 'projectile', 'bouncer', 'chaser', 'car'] as const),
  ...(['draggable', 'solid'] as const),
]
/** Nothing stops a sword or a hit zone, nor a Path Follower on its way, so they may lie inside a wall. */
const isStopped = (copy: Copy): boolean =>
  !traitOf(copy, 'pathFollower')?.on && copy.traits.some(({ type }) => STOPPED.includes(type))
/** Gives it this shape, if there is room, or if it needs none. */
function take(world: World, copy: Copy, now: Shape, shape: Shape): boolean {
  const old = formOf(world, copy)
  Object.assign(copy, shape)
  const form = formOf(world, copy)
  if (form && isStopped(copy)) {
    Object.assign(copy, now)
    const push = room(world, copy, old, form, !sameFlips(now, shape))
    if (!push) return false
    Object.assign(copy, shape)
    if (push.dx !== 0 || push.dy !== 0) moveTo(world, copy, copy.x + push.dx, copy.y + push.dy)
  }
  // The next Copy to be fitted must meet this one as it is now.
  reshape(world, copy, form)
  return true
}

const WAYS = [
  { axis: 1, way: -1 },
  { axis: 1, way: 1 },
  { axis: 0, way: -1 },
  { axis: 0, way: 1 },
] as const
/** The shortest push that frees the new shape. Null if there is none, or if it turns and does not fit where it is. */
function room(world: World, copy: Copy, old: Form | null, form: Form, turns: boolean) {
  const field = fieldOf(world)
  const mover = { serial: copy.serial, thing: copy.thing, realm: realmOf(world, copy, field.flat) }
  const at = (shape: Form, dx: number, dy: number) => boxAt(shape, copy.x + dx, copy.y + dy, copy.height)
  const inTheWay = (box: Solidity): Found[] | null => {
    const near = copiesNear(world, field, mover, box, { ledges: false, ignore: () => false })
    return near?.concat(tilesInside(field, mover.realm, box)) ?? null
  }
  // What the old shape was inside already does not count: it is free to leave that anyway.
  const before = new Set(old ? inTheWay(at(old, 0, 0))?.map(({ what }) => keyOf(what)) : [])
  const news = (box: Solidity) => inTheWay(box)?.filter(({ what }) => !before.has(keyOf(what))) ?? null
  const now = news(turns && old ? pathOfTurn(at(old, 0, 0), at(form, 0, 0)) : at(form, 0, 0))
  if (!now) return null
  if (now.length === 0) return { dx: 0, dy: 0 }
  if (turns) return null

  let best: { dx: number; dy: number } | null = null
  let shortest = Number.POSITIVE_INFINITY
  for (const { axis, way } of WAYS) {
    const most = axis === 0 ? form.x1 - form.x0 : form.y1 - form.y0
    const box = at(form, 0, 0)
    const by = Math.max(
      ...now.map(({ box: other }) =>
        way > 0 ? other.hi[axis] - box.lo[axis] : box.hi[axis] - other.lo[axis],
      ),
    )
    if (by > most || by >= shortest) continue
    // If this meets another obstacle, going on past that one as well would take more than its own size.
    const push = axis === 0 ? { dx: by * way, dy: 0 } : { dx: 0, dy: by * way }
    if (news(at(form, push.dx, push.dy))?.length !== 0) continue
    // Could the old shape have gone there? If not, the push would carry it through a wall.
    const go = { mode: 'axes', ledges: false, probe: true } as const
    if (old && sweep(world, copy, { ...push, dh: 0 }, go).hits.length > 0) continue
    best = push
    shortest = by
  }
  return best
}

/** A shape beside the position lands wholly on the other side: then all between counts, or it would pass a thin wall. */
function pathOfTurn(old: Solidity, form: Solidity): Solidity {
  if (overlap(old, form, 2)) return form
  const both = (pick: (a: number, b: number) => number, a: Triple, b: Triple): Triple => [
    pick(a[0], b[0]),
    pick(a[1], b[1]),
    pick(a[2], b[2]),
  ]
  return { lo: both(Math.min, old.lo, form.lo), hi: both(Math.max, old.hi, form.hi) }
}
