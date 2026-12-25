// Out on one side, in on the other.

import { type Rect, viewCorner, zoomOf } from '../../view/index.ts'
import { areaOf, layerOf, type ReadWorld, raise, traitOf, viewOf } from '../core/index.ts'
import { type Copy, isOn, spaceTaken, type Trait, type World, word } from './common.ts'
import { isHeldNow } from './draggable.ts'

export function wrapCopy(world: World, copy: Copy): void {
  const trait = traitOf(copy, 'screenWrap')
  if (!trait?.on || isHeldNow(copy)) return
  const area = wrapArea(world, copy, trait)
  if (!area) return
  const direction = word(trait, 'direction')
  const body = spaceTaken(world, copy)
  const { before } = copy
  const dx = direction === 'upDown' ? 0 : across(body.x0, body.x1, area.x0, area.x1, copy.x - before.x)
  const dy = direction === 'leftRight' ? 0 : across(body.y0, body.y1, area.y0, area.y1, copy.y - before.y)
  if (dx === 0 && dy === 0) return
  copy.x += dx
  copy.y += dy
  copy.snap = true
  if (isOn(copy, 'cameraTarget')) world.cameraSnap = true
  raise(world, 'screenWrap.wraps', copy)
}
/**
 * Just outside the other edge, once it is wholly outside this one. There it is wholly outside too, so one that only
 * meets an edge goes round only if it is on its way out. Otherwise it would jump to and fro.
 */
function across(low: number, high: number, from: number, to: number, moved: number): number {
  if (low > to || (low === to && moved > 0)) return from - high
  if (high < from || (high === from && moved < 0)) return to - low
  return 0
}
/** The scene, or what the camera shows. In an isometric scene the view is no rectangle on the ground: null. */
function wrapArea(world: ReadWorld, copy: Copy, trait: Trait): Rect | null {
  const layer = layerOf(world, copy)
  if (word(trait, 'edge') !== 'view' || !layer || layer.fixed) return areaOf(world, copy)
  if (viewOf(world, layer).kind === 'isometric') return null
  const { viewSize } = world.game.project
  const { x: x0, y: y0 } = viewCorner(world.camera, viewSize, layer.parallax)
  const k = zoomOf(world.camera.zoom, layer.parallax)
  return { x0, y0, x1: x0 + viewSize.width / k, y1: y0 + viewSize.height / k }
}
