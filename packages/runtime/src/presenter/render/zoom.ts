// How the game's own camera is drawn. No PixiJS.
import type { Action, ProjectDoc } from '@knockabout/model'
import { ZOOM } from '../../sim/core/change.ts'
import { cameraTargets, insideScene } from '../../sim/core/geometry.ts'
import { type ReadWorld, sceneOf, traitOf, zoomNow } from '../../sim/core/world.ts'
import type { ScreenPoint } from '../../view/index.ts'

export interface CameraDrawn {
  at: ScreenPoint
  zoom: number
  zooming: { least: number; end: number }
}
/** Between the last step and this one. With less motion, a zoom on its way is drawn as it will end. */
export function cameraDrawn(world: ReadWorld, alpha: number, reduced: boolean): CameraDrawn {
  const { camera, cameraBefore } = world
  const t = world.cameraSnap ? 1 : alpha
  const mix = (a: number, b: number) => a + (b - a) * t
  const at = { x: mix(cameraBefore.x, camera.x), y: mix(cameraBefore.y, camera.y) }
  const [before, now] = [cameraBefore.zoom ?? 100, zoomNow(world)]
  const end = camera.glide?.to ?? now
  const zooming = { least: Math.min(before, now, end), end }
  if (!reduced) return { at, zoom: mix(before, now), zooming }
  const first = cameraTargets(world)[0]
  const inside = first && traitOf(first, 'cameraTarget')?.settings.keepInside === true
  const held = camera.glide && inside && sceneOf(world).view.kind === 'flat'
  return { at: held ? insideScene(world, at, end) : at, zoom: end, zooming }
}

/** The closest that its rules may zoom, as a share of full size and at least 1, so that pictures stay sharp. */
export function closestZoom(project: ProjectDoc): number {
  let most = 100
  const look = (part: unknown): void => {
    if (typeof part !== 'object' || part === null) return
    if ('act' in part && part.act === 'camera.zoom') {
      const { zoom } = (part as Action).with
      // A formula could come to anything.
      most = Math.max(most, typeof zoom === 'number' ? Math.min(zoom, ZOOM.most) : ZOOM.most)
    }
    for (const inner of Object.values(part)) look(inner)
  }
  look(project)
  return most / 100
}
