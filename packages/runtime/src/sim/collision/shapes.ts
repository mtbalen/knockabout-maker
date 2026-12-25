// Shapes on the grid, and which Copies share a world.
import type { ObstacleSide, ReadCopy, ReadWorld } from '../core/index.ts'
import { bodyOf, layerOf, sceneOf, spaceOf } from '../core/index.ts'

/** East-west, north-south, height. Every number is on the 1/1024 grid, so sums and comparisons are exact. */
export type Triple = [number, number, number]
export interface Solidity {
  lo: Triple
  hi: Triple
}
/** A hit shape, measured from the Copy's position. */
export interface Form {
  x0: number
  y0: number
  x1: number
  y1: number
  tall: number
  round: boolean
}
const ORIGIN = { x: 0, y: 0, height: 0 } as const
/** bodyOf(), whose edges are on the grid. Without that, a Copy at size 33% could never rest exactly on a floor. */
export function formOf(world: ReadWorld, copy: ReadCopy): Form | null {
  const body = bodyOf(world, copy, ORIGIN)
  if (!body) return null
  const { x0, y0, x1, y1, z1, shape } = body
  return { x0, y0, x1, y1, tall: z1, round: shape === 'circle' }
}
export const boxAt = (form: Form, x: number, y: number, height: number): Solidity => ({
  lo: [x + form.x0, y + form.y0, height],
  hi: [x + form.x1, y + form.y1, height + form.tall],
})
/** Strict: edges that only meet do not overlap. A flat scene passes 2 axes, an isometric one 3. */
export function overlap(a: Solidity, b: Solidity, axes: 2 | 3): boolean {
  return (
    a.lo[0] < b.hi[0] &&
    b.lo[0] < a.hi[0] &&
    a.lo[1] < b.hi[1] &&
    b.lo[1] < a.hi[1] &&
    (axes === 2 || (a.lo[2] < b.hi[2] && b.lo[2] < a.hi[2]))
  )
}

/** The opposite of a side, for the other half of a contact. */
export function oppositeSide(side: ObstacleSide): ObstacleSide {
  if (side === 'higher') return 'lower'
  if (side === 'lower') return 'higher'
  return ((side + 180) % 360) as 0 | 90 | 180 | 270
}

export const isFlat = (world: ReadWorld): boolean => sceneOf(world).view.kind === 'flat'
export type Realm = 'ground' | 'fixed' | 'backdrop'
/**
 * Copies meet only in the same realm. Layers fixed to the screen are one. In a flat scene all others are another,
 * because collision ignores parallax there; in an isometric scene a backdrop is apart from the ground.
 */
export function realmOf(world: ReadWorld, copy: ReadCopy, flat = isFlat(world)): Realm {
  const layer = layerOf(world, copy)
  const space = layer ? spaceOf(layer) : 'ground'
  return flat && space === 'backdrop' ? 'ground' : space
}

// ---- Contacts: circles count as circles here. Against Solids they count as boxes.

export interface Placed {
  form: Form
  x: number
  y: number
  height: number
}
const middle = ({ form, x, y }: Placed) => ({
  x: x + (form.x0 + form.x1) / 2,
  y: y + (form.y0 + form.y1) / 2,
  r: (form.x1 - form.x0) / 2,
})
/** Do two hit shapes overlap, heights included? */
export function touches(a: Placed, b: Placed, axes: 2 | 3): boolean {
  if (!overlap(boxAt(a.form, a.x, a.y, a.height), boxAt(b.form, b.x, b.y, b.height), axes)) return false
  if (!a.form.round && !b.form.round) return true
  if (!a.form.round) return touches(b, a, axes)
  const c = middle(a)
  let [dx, dy, reach] = [0, 0, c.r]
  if (b.form.round) {
    const d = middle(b)
    dx = d.x - c.x
    dy = d.y - c.y
    reach += d.r
  } else {
    dx = Math.max(b.x + b.form.x0 - c.x, 0, c.x - b.x - b.form.x1)
    dy = Math.max(b.y + b.form.y0 - c.y, 0, c.y - b.y - b.form.y1)
  }
  return dx * dx + dy * dy < reach * reach
}
