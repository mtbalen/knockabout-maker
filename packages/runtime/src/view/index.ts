// The only place that converts between ground and screen. Pure arithmetic: no DOM, no trigonometry.
// Frozen signatures: spec 03 section 11.
import type { SceneView } from '@knockabout/model'
import * as flat from './flat.ts'
import { of } from './kinds.ts'
import type {
  Box,
  Camera,
  DrawItem,
  Eye,
  GroundArea,
  GroundPoint,
  Rect,
  ScreenPoint,
  ViewSize,
} from './types.ts'

export { blockItems, cellAt, cellBox, tilePicture, visibleChunks, visibleItems } from './cells.ts'
export { type Faded, fadedScenery } from './fading.ts'
export type * from './types.ts'

/** Ground to picture. The camera is applied separately, by inView(). */
export function toScreen(view: SceneView, p: GroundPoint, height: number): ScreenPoint {
  return of(view).toScreen(p, height)
}
/** Picture to ground. A picture cannot say how high a point is, so the caller does. */
export function toGround(view: SceneView, s: ScreenPoint, height: number): GroundPoint {
  return of(view).toGround(s, height)
}
export function visibleGround(view: SceneView, camera: Camera): GroundArea {
  return of(view).visibleGround(camera)
}
/** The rectangle around a solid as drawn, on the picture. It does not depend on art. */
export function outline(view: SceneView, box: Box): Rect {
  return of(view).outline(box)
}
/** Back to front. The order of the input never changes the result. */
export function drawOrder<T extends DrawItem>(view: SceneView, items: readonly T[]): T[] {
  return of(view).drawOrder(items)
}
/** Everything under a point, front to back. Give the point in the items' own space: see DrawItem.space. */
export function pickAt<T extends DrawItem>(view: SceneView, items: readonly T[], s: ScreenPoint): T[] {
  const rules = items.some((item) => item.space === 'ground') ? of(view) : flat
  return rules.drawOrder(items.filter((item) => rules.isHit(item, s))).reverse()
}

const FULL = { x: 1, y: 1 }
/**
 * How much larger a layer is drawn at this zoom, in percent: 1 is its own size. What is far away grows less, by its
 * parallax, so a layer fixed to the screen never changes. Nothing grows more than the scene itself.
 */
export function zoomOf(zoom = 100, parallax = FULL): number {
  const near = Math.min(1, Math.max(0, parallax.x, parallax.y))
  return 1 + (zoom / 100 - 1) * near
}
/** The point of a layer's picture that is at the top left of the view. */
export function viewCorner(camera: Eye, size: ViewSize, parallax = FULL): ScreenPoint {
  const cut = (1 - 1 / zoomOf(camera.zoom, parallax)) / 2
  return {
    x: (camera.x - size.width / 2) * parallax.x + size.width * cut,
    y: (camera.y - size.height / 2) * parallax.y + size.height * cut,
  }
}
/** From the picture to pixels in the view. Parallax 1 moves with the scene, 0 is fixed to the screen. */
export function inView(p: ScreenPoint, camera: Eye, size: ViewSize, parallax = FULL): ScreenPoint {
  const corner = viewCorner(camera, size, parallax)
  const k = zoomOf(camera.zoom, parallax)
  return { x: (p.x - corner.x) * k, y: (p.y - corner.y) * k }
}
/** The other way. */
export function fromView(s: ScreenPoint, camera: Eye, size: ViewSize, parallax = FULL): ScreenPoint {
  const corner = viewCorner(camera, size, parallax)
  const k = zoomOf(camera.zoom, parallax)
  return { x: s.x / k + corner.x, y: s.y / k + corner.y }
}
/**
 * The point on the ground plane, raised to `height`, that is under a point of the view. Use 0 for "the pointer's
 * position", and a held Copy's own height for dragging. For ground layers.
 */
export function groundUnder(view: SceneView, s: ScreenPoint, camera: Camera, height = 0): GroundPoint {
  return toGround(view, fromView(s, camera, camera), height)
}

const TURN = 45
const wrap = (degrees: number) => ((degrees % 360) + 360) % 360
/** The direction on the ground that looks like `degrees` on the screen, by the table in spec 02 section 4. */
export function groundDirection(view: SceneView, degrees: number): number {
  return wrap(view.kind === 'flat' ? degrees : degrees - TURN)
}
/** The other way. */
export function screenDirection(view: SceneView, degrees: number): number {
  return wrap(view.kind === 'flat' ? degrees : degrees + TURN)
}
/**
 * The same for a push of arrows or a stick, keeping its strength. "Up" becomes north-west. To follow a line exactly as
 * drawn, as a Car does, use toGround() on the push instead.
 */
export function groundPush(view: SceneView, push: ScreenPoint): GroundPoint {
  if (view.kind === 'flat') return { x: push.x, y: push.y }
  const half = Math.sqrt(0.5)
  return { x: (push.x + push.y) * half, y: (push.y - push.x) * half }
}
