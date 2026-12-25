// Whether the player has lost sight of whom they steer. Pure.
import { type LookId, type ProjectDoc, type Thing, type ThingId, TRAITS } from '@knockabout/model'
import type { CopyInfo, Snapshot } from '@knockabout/runtime'
import { toScreen } from '@knockabout/runtime/view'

/** What a picture may have beyond its shape, such as ears. */
const MORE = 16
/** From the place of a Copy to the end of its shape, whichever way it is turned. */
function reach(thing: Thing, look: LookId | null): number {
  const shape = (thing.looks.find(({ id }) => id === look) ?? thing.looks[0])?.shape
  if (!shape || shape.kind === 'none') return MORE
  if (shape.kind === 'circle') return Math.hypot(shape.x, shape.y) + shape.r + MORE
  const [x, y] = [
    Math.max(Math.abs(shape.x), Math.abs(shape.x + shape.w)),
    Math.max(Math.abs(shape.y), Math.abs(shape.y + shape.h)),
  ]
  return Math.hypot(x, y) + MORE
}

/**
 * The first Thing that the player steers, if it stands in the scene, none that they steer can be seen, and the view
 * goes with nobody. Null for one that has fallen out of the scene: a view that follows would not help.
 */
export function outOfSight(
  project: ProjectDoc,
  { scene: id, copies, camera }: Pick<Snapshot, 'scene' | 'copies' | 'camera'>,
): ThingId | null {
  const scene = project.scenes.find((each) => each.id === id)
  if (!scene) return null
  const things = new Map(project.things.map((thing) => [thing.id, thing]))
  const placed = new Map(scene.copies.map((copy) => [copy.id, copy]))
  const ground = new Set(
    scene.layers.flatMap(({ id, fixed, parallax: { x, y } }) => (!fixed && x === 1 && y === 1 ? id : [])),
  )
  const isSteered = ({ mover, thing, placement }: CopyInfo) => {
    if (!mover) return false
    const own = placement === null ? undefined : placed.get(placement)?.traits?.[mover]?.settings
    const usual = things.get(thing)?.traits.find(({ type }) => type === mover)?.settings
    const by = own?.controlledBy ?? usual?.controlledBy ?? TRAITS[mover].settings.controlledBy?.default
    return by === 'player1' || by === 'player2'
  }
  const middle = toScreen(scene.view, camera, 0)
  const { width, height } = project.viewSize
  let lost: ThingId | null = null
  for (const copy of copies) {
    if (!ground.has(copy.layer)) continue
    if (copy.traitsOn.includes('cameraTarget')) return null
    if (!copy.visible || !isSteered(copy)) continue
    const more = reach(things.get(copy.thing) as Thing, copy.look)
    const at = toScreen(scene.view, copy, copy.height)
    const isSeen =
      Math.abs(at.x - middle.x) < width / 2 + more && Math.abs(at.y - middle.y) < height / 2 + more
    const isInside =
      copy.x > -more && copy.y > -more && copy.x < scene.width + more && copy.y < scene.height + more
    if (isSeen || !isInside) return null
    lost ??= copy.thing
  }
  return lost
}
