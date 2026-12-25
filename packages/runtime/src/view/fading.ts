// Scenery that hides chosen Copies: spec 03 section 7, "Seeing what is hidden". For pictures only.
import type { SceneView } from '@knockabout/model'
import { toScreen } from './isometric.ts'
import { meets, pictureOf, stacksOf } from './order.ts'
import type { DrawItem } from './types.ts'

/** What fades, by order number, and the order numbers of the Copies it hid. */
export type Faded = ReadonlyMap<number, readonly number[]>

/**
 * Which scenery should be faded now. `drawn` comes from drawOrder() for the ground layers, with `keepInSight` and `mayFade` set on its
 * Copies. `before` is the last answer: scenery comes back only once its picture and that of the Copy it hid no longer
 * overlap. A stack fades whole, so each of its blocks is in the answer.
 */
export function fadedScenery(view: SceneView, drawn: readonly DrawItem[], before: Faded = new Map()): Faded {
  const faded = new Map<number, readonly number[]>()
  if (view.kind === 'flat') return faded
  const watched: { copy: DrawItem; place: number; x: number; y: number }[] = []
  drawn.forEach((copy, place) => {
    if (!copy.keepInSight) return
    const { x0, y0, z0, x1, y1, z1 } = copy.box
    const centre = toScreen({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, (z0 + z1) / 2)
    watched.push({ copy, place, ...centre })
  })
  if (watched.length === 0) return faded
  let place = 0
  for (const parts of stacksOf(drawn)) {
    const first = parts[0] as DrawItem
    const here = place
    place += parts.length
    if (first.kind !== 'block' && !first.mayFade) continue
    const picture = pictureOf(parts)
    const hid = before.get(first.order)
    const hides = watched.filter(({ copy, place: behind, x, y }) => {
      if (!meets(copy.picture, picture)) return false
      if (hid?.includes(copy.order)) return true
      return behind < here && x >= picture.x0 && x < picture.x1 && y >= picture.y0 && y < picture.y1
    })
    if (hides.length === 0) continue
    const orders = hides.map(({ copy }) => copy.order)
    for (const { order } of parts) faded.set(order, orders)
  }
  return faded
}
