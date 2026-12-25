// A scene much longer than the screen: how it opens, and going along it. At Fit it would be a thin stripe.
import type { ProjectDoc, Scene } from '@knockabout/model'
import { type GroundPoint, outline, toGround, toScreen } from '@knockabout/runtime/view'
import { fit, type PaneCamera, type Size, sceneOutline, startFrame, ZOOM } from './geometry.ts'
import { viewStart } from './view-start.ts'

/** Fit would show it less than half as large as it opens. */
const MUCH = 2
const ROOM = 12

export interface Way {
  /** The long side, on the ground. */
  axis: 'x' | 'y'
  long: number
  short: number
}
export const wayOfScene = ({ width, height }: Scene): Way =>
  width >= height ? { axis: 'x', long: width, short: height } : { axis: 'y', long: height, short: width }
export const groundAt = ({ axis }: Way, along: number, across: number): GroundPoint =>
  axis === 'x' ? { x: along, y: across } : { x: across, y: along }

export const fitted = (scene: Scene, size: Size) => fit(sceneOutline(scene), size, ROOM)

/** At which its short side fills the pane, but never closer than the view of the game. */
function openingZoom(project: ProjectDoc, scene: Scene, size: Size, room = ROOM): number {
  const { axis, short } = wayOfScene(scene)
  const side = Math.max(1, short)
  const across = scene.view.kind === 'flat' ? (axis === 'x' ? size.height : size.width) - 2 * room : 0
  const fills =
    scene.view.kind === 'flat'
      ? Math.min(ZOOM.most, across / side)
      : fit(outline(scene.view, { x0: 0, y0: 0, x1: side, y1: side, z0: 0, z1: 0 }), size, room).zoom
  return Math.min(fills, fit(startFrame(project, scene), size, room).zoom)
}
/** Whether it is much longer than the screen of the game. The size of the pane does not count, so nothing flips as that changes. */
export function isLong(project: ProjectDoc, scene: Scene): boolean {
  const { viewSize } = project
  return openingZoom(project, scene, viewSize, 0) > MUCH * fit(sceneOutline(scene), viewSize, 0).zoom
}

/** How much of the long side the pane shows, from its middle to one end. */
export function halfSeen(scene: Scene, zoom: number, size: Size): number {
  const { axis } = wayOfScene(scene)
  const one = axis === 'x' ? { x: 1, y: 0 } : { x: 0, y: 1 }
  const [from, to] = [toScreen(scene.view, { x: 0, y: 0 }, 0), toScreen(scene.view, one, 0)]
  const reach = (seen: number, step: number) =>
    Math.abs(step) < 1e-9 ? Number.POSITIVE_INFINITY : seen / 2 / Math.abs(step)
  return Math.min(reach(size.width, to.x - from.x), reach(size.height, to.y - from.y)) / zoom
}
/** Where on the long side the middle of the pane is. */
export function alongOf(scene: Scene, camera: PaneCamera): number {
  const { axis } = wayOfScene(scene)
  return toGround(scene.view, camera, 0)[axis]
}
/** Goes there, and no further than the ends. What lies across stays as it is. */
export function goAlong(scene: Scene, camera: PaneCamera, size: Size, along: number): PaneCamera {
  const way = wayOfScene(scene)
  const half = halfSeen(scene, camera.zoom, size) - ROOM / camera.zoom
  const at = half * 2 >= way.long ? way.long / 2 : Math.min(way.long - half, Math.max(half, along))
  const now = toGround(scene.view, camera, 0)
  const { x, y } = toScreen(scene.view, groundAt(way, at, way.axis === 'x' ? now.y : now.x), 0)
  return { zoom: camera.zoom, x, y }
}

/** Large, with the short side filling the pane: where the view of the game starts, or at another place along it. */
export function opening(
  project: ProjectDoc,
  scene: Scene,
  size: Size,
  along = viewStart(project, scene)[wayOfScene(scene).axis],
): PaneCamera {
  const way = wayOfScene(scene)
  const middle = toScreen(scene.view, groundAt(way, along, way.short / 2), 0)
  return goAlong(scene, { zoom: openingZoom(project, scene, size), ...middle }, size, along)
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b))
export const isFitted = (scene: Scene, camera: PaneCamera, size: Size): boolean => {
  const whole = fitted(scene, size)
  return near(camera.zoom, whole.zoom) && near(camera.x, whole.x) && near(camera.y, whole.y)
}
/** The pane has another size: what was fitted, or filled the pane, does so again. */
export function resizedTo(
  project: ProjectDoc,
  scene: Scene,
  camera: PaneCamera,
  was: Size,
  size: Size,
): PaneCamera {
  if (isFitted(scene, camera, was)) return fitted(scene, size)
  if (!near(camera.zoom, openingZoom(project, scene, was))) return camera
  return goAlong(scene, { ...camera, zoom: openingZoom(project, scene, size) }, size, alongOf(scene, camera))
}
