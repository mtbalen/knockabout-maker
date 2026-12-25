// How free a place is, for "somewhere in the scene": spec 02 section 10.
import type { ReadCopy, ReadWorld } from '../core/index.ts'
import { layerOf, spaceOf, traitOf } from '../core/index.ts'
import { tilesInside } from './field.ts'
import { boxAt, type Form, formOf, isFlat, overlap, realmOf, type Solidity } from './shapes.ts'
import { tilesOf } from './tiles.ts'

export interface Room {
  /** Its hit shape from its position. One without a shape is a point. */
  form: Form
  /** How many Copies each question looks at. */
  size: number
  /** 0 where it is free. The more it lies in something, the higher; in a Solid far more than on anybody else. */
  crowding(x: number, y: number, height: number): number
}
const POINT: Readonly<Form> = { x0: 0, y0: 0, x1: 0, y1: 0, tall: 1, round: false }
const SOLID = 1000

/**
 * What a Copy should not be put on: anything Solid, whomever it stops; Copies of its own Thing; and those in `avoid`,
 * removed or not. Everybody counts as a box. Looks at every Copy once, so the caller pays for that many.
 */
export function roomFor(world: ReadWorld, copy: ReadCopy, avoid: ReadonlySet<number>): Room {
  const flat = isFlat(world)
  const axes = flat ? 2 : 3
  const form = formOf(world, copy) ?? POINT
  const realm = realmOf(world, copy, flat)
  const solids: Solidity[] = []
  const others: Solidity[] = []
  for (const other of world.copies) {
    const wanted = avoid.has(other.serial)
    if (other.removed && !wanted) continue
    const solid = !other.removed && traitOf(other, 'solid')?.on === true && other !== copy
    if (!solid && !wanted && (other.thing !== copy.thing || other === copy)) continue
    const layer = layerOf(world, other)
    // Drawn elsewhere than it stands.
    if (!layer || spaceOf(layer) === 'backdrop' || realmOf(world, other, flat) !== realm) continue
    const shape = formOf(world, other)
    if (shape) (solid ? solids : others).push(boxAt(shape, other.x, other.y, other.height))
  }
  const field = { tiles: tilesOf(world), axes } as const
  return {
    form,
    size: solids.length + others.length,
    crowding(x, y, height) {
      const box = boxAt(form, x, y, height)
      let sum = 0
      for (const { box: tile } of tilesInside(field, realm, box)) sum += shared(box, tile) * SOLID
      for (const solid of solids) if (overlap(box, solid, axes)) sum += shared(box, solid) * SOLID
      // Nor right beneath somebody who is in the air.
      for (const other of others) if (overlap(box, other, 2)) sum += shared(box, other)
      return sum
    },
  }
}
/** The ground that two boxes share, and a little more, because a point has none. */
const shared = (a: Solidity, b: Solidity): number =>
  1 +
  (Math.min(a.hi[0], b.hi[0]) - Math.max(a.lo[0], b.lo[0])) *
    (Math.min(a.hi[1], b.hi[1]) - Math.max(a.lo[1], b.lo[1]))
