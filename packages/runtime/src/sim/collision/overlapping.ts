// What a Copy lies on, for Draggable.
import { type GroupId, type ThingId, thingsIn } from '@knockabout/model'
import type { ReadCopy, ReadWorld } from '../core/index.ts'
import { type Form, formOf, isFlat, realmOf, touches } from './shapes.ts'

/**
 * The living Copies of a Thing or Group that a Copy overlaps where both are now, lowest serial first. Heights count, as
 * in contacts. Edges that only meet do not overlap, and a Copy never overlaps itself. Draggable asks this at the end of
 * phase 3, before contacts exist.
 */
export function overlapping(world: ReadWorld, copy: ReadCopy, ref: ThingId | GroupId): ReadCopy[] {
  const things = new Set(thingsIn(world.game.index, ref).map((thing) => thing.id))
  const form = formOf(world, copy)
  if (!form || things.size === 0) return []
  const flat = isFlat(world)
  const realm = realmOf(world, copy, flat)
  const placed = (form: Form, { x, y, height }: ReadCopy) => ({ form, x, y, height })
  const here = placed(form, copy)
  return world.copies.filter((other) => {
    if (other.serial === copy.serial || other.removed || !things.has(other.thing)) return false
    if (realmOf(world, other, flat) !== realm) return false
    const shape = formOf(world, other)
    return shape !== null && touches(here, placed(shape, other), flat ? 2 : 3)
  })
}
