// Which way our ready-made pictures look, so that a Car that goes right does not stand with its nose up.
import type { CopyPlacement, ProjectDoc, Thing } from '@knockabout/model'
import { isOurs } from './ours.ts'

/** In degrees as directions are: 0 is right, 90 is down. Those seen from above are turned the way they go. */
const TURNED: Record<string, number> = { Car: 270, Rocket: 270, Arrow: 0, Laser: 0, Sword: 315 }
/** Those seen from the side would lie on their back: they are flipped instead. All others look at the player. */
const FLIPPED: Record<string, 0 | 180> = {
  ...{ Porter: 0, Gull: 0, Snail: 0, Bee: 0, Dragon: 0, Boat: 0, Fish: 180 },
}
const wrap = (degrees: number) => ((degrees % 360) + 360) % 360

/** The name of our picture that a Thing shows, if it still does. */
function pictureOf(project: ProjectDoc, thing: Thing): string | null {
  const [look] = thing.looks
  const facing = look?.facings.length === 1 ? look.facings[0] : undefined
  const image = facing && 'frames' in facing ? facing.frames[0]?.image : undefined
  const asset = project.assets.find(({ id }) => id === image)
  return asset && isOurs(asset.author) ? asset.name : null
}
/** What a Copy's picture needs so that it looks that way. Null: we do not know the picture, or it looks at the player. */
export function lookingTo(
  project: ProjectDoc,
  thing: Thing,
  direction: number,
): Pick<CopyPlacement, 'angle' | 'flipX'> | null {
  const name = pictureOf(project, thing)
  if (name === null) return null
  const drawn = TURNED[name]
  if (drawn !== undefined) return { angle: wrap(direction - drawn), flipX: false }
  const side = FLIPPED[name]
  const across = Math.cos((direction * Math.PI) / 180)
  // Straight up or down it goes on looking where it looked.
  if (side === undefined || Math.abs(across) < 0.01) return null
  return { flipX: across > 0 !== (side === 0) }
}
