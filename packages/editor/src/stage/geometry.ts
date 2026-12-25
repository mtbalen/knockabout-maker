// Where a placed Copy is, before the game runs. All projection is the runtime's: @knockabout/runtime/view.
import type { CopyPlacement, Layer, Look, ProjectDoc, Scene, SceneView, Thing } from '@knockabout/model'
import {
  type Box,
  cellBox,
  type GroundPoint,
  outline,
  type Rect,
  type ScreenPoint,
  toGround,
  toScreen,
} from '@knockabout/runtime/view'
import { firstFrame } from '../shell/ui/pictures.ts'
import { viewStart } from './view-start.ts'

export const FLAT: SceneView = { kind: 'flat', tile: { width: 32, height: 32 } }
export const isGround = (layer: Layer) => !layer.fixed && layer.parallax.x === 1 && layer.parallax.y === 1
/** Fixed layers and backdrops are drawn flat in both views. */
export const viewFor = (scene: Scene, layer: Layer) => (isGround(layer) ? scene.view : FLAT)
export const layerOf = (scene: Scene, copy: Pick<CopyPlacement, 'layer'>): Layer =>
  scene.layers.find(({ id }) => id === copy.layer) ?? (scene.layers[0] as Layer)

/** The Look a Copy starts with: spec 02 section 4, "One Thing in both views". */
export function startingLook(
  scene: Scene,
  thing: Thing | undefined,
  copy: Pick<CopyPlacement, 'look'>,
): Look | undefined {
  const { looks = [] } = thing ?? {}
  const { kind } = scene.view
  return (
    looks.find(({ id }) => id === copy.look) ??
    looks.find(({ madeFor }) => madeFor === 'both' || madeFor === kind) ??
    looks[0]
  )
}

/**
 * On the Stage every layer is shown as the player sees it at the start, and moves with the scene from there. This is
 * how far a layer that does not move with the scene is shifted, on the picture. The runtime's renderer does the same.
 */
export function layerShift(project: ProjectDoc, scene: Scene, layer: Layer): ScreenPoint {
  if (isGround(layer)) return { x: 0, y: 0 }
  const { width, height } = project.viewSize
  const start = toScreen(scene.view, viewStart(project, scene), 0)
  const k = layer.fixed ? { x: 0, y: 0 } : layer.parallax
  return { x: (1 - k.x) * (start.x - width / 2), y: (1 - k.y) * (start.y - height / 2) }
}
/** What the player sees at the start, on the picture. */
export function startFrame(project: ProjectDoc, scene: Scene): Rect {
  const { width, height } = project.viewSize
  const { x, y } = toScreen(scene.view, viewStart(project, scene), 0)
  return { x0: x - width / 2, y0: y - height / 2, x1: x + width / 2, y1: y + height / 2 }
}
export const sceneOutline = ({ view, width, height }: Scene): Rect =>
  outline(view, { x0: 0, y0: 0, x1: width, y1: height, z0: 0, z1: 0 })

export interface Placed {
  copy: CopyPlacement
  layer: Layer
  view: SceneView
  shift: ScreenPoint
  /** Its footprint and height range, on its own plane. A point if it touches nothing. */
  box: Box
  round: boolean
  /** What to draw a frame around, on the picture, with the shift of its layer. */
  frame: Rect
}
export function placed(
  project: ProjectDoc,
  scene: Scene,
  copy: CopyPlacement,
  thing: Thing | undefined,
): Placed {
  const layer = layerOf(scene, copy)
  const view = viewFor(scene, layer)
  const shift = layerShift(project, scene, layer)
  const { x, y, height = 0, size = 100 } = copy
  const k = size / 100
  const look = startingLook(scene, thing, copy)
  const round = !thing?.text && look?.shape.kind === 'circle'
  const [x0, y0, x1, y1] = restBox(thing, look)
  const tall = thing?.text ? 0 : (look?.solidHeight ?? 0)
  const box = {
    ...{ x0: x + x0 * k, y0: y + y0 * k, x1: x + x1 * k, y1: y + y1 * k },
    ...{ z0: height, z1: height + tall * k },
  }
  const at = toScreen(view, copy, height)
  const drawn = firstFrame(look)
  const { density = 1 } = look ?? {}
  const picture =
    look && drawn && !thing?.text
      ? {
          x0: at.x - look.anchor.x * k,
          y0: at.y - look.anchor.y * k,
          x1: at.x + (drawn.w / density - look.anchor.x) * k,
          y1: at.y + (drawn.h / density - look.anchor.y) * k,
        }
      : outline(view, box)
  return { copy, layer, view, shift, box, round, frame: moveRect(atLeast(picture, 8), shift) }
}
function restBox(thing: Thing | undefined, look: Look | undefined): [number, number, number, number] {
  if (thing?.text) {
    const { width, height } = thing.text
    return [-width / 2, -height / 2, width / 2, height / 2]
  }
  if (!look || look.shape.kind === 'none') return [0, 0, 0, 0]
  const s = look.shape
  return s.kind === 'circle' ? [s.x - s.r, s.y - s.r, s.x + s.r, s.y + s.r] : [s.x, s.y, s.x + s.w, s.y + s.h]
}
const moveRect = (r: Rect, by: ScreenPoint): Rect => ({
  x0: r.x0 + by.x,
  y0: r.y0 + by.y,
  x1: r.x1 + by.x,
  y1: r.y1 + by.y,
})
/** Something with no picture still needs a frame to hold. */
function atLeast(r: Rect, size: number): Rect {
  const grow = (a: number, b: number): [number, number] => {
    const more = Math.max(0, size - (b - a)) / 2
    return [a - more, b + more]
  }
  const [x0, x1] = grow(r.x0, r.x1)
  const [y0, y1] = grow(r.y0, r.y1)
  return { x0, y0, x1, y1 }
}
export const around = (rects: readonly Rect[]): Rect | null =>
  rects.length === 0
    ? null
    : {
        x0: Math.min(...rects.map(({ x0 }) => x0)),
        y0: Math.min(...rects.map(({ y0 }) => y0)),
        x1: Math.max(...rects.map(({ x1 }) => x1)),
        y1: Math.max(...rects.map(({ y1 }) => y1)),
      }
export const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1

/** The corners of a flat patch at some height, on the picture: a rectangle, or a diamond. */
export const patch = (view: SceneView, r: Rect, height = 0): ScreenPoint[] => [
  toScreen(view, { x: r.x0, y: r.y0 }, height),
  toScreen(view, { x: r.x1, y: r.y0 }, height),
  toScreen(view, { x: r.x1, y: r.y1 }, height),
  toScreen(view, { x: r.x0, y: r.y1 }, height),
]
export const cellPatch = (view: SceneView, column: number, row: number, height = 0): ScreenPoint[] =>
  patch(view, cellBox(view, column, row), height)

// ---- The camera of the pane

export interface PaneCamera {
  zoom: number
  /** The point of the picture at the centre of the pane. */
  x: number
  y: number
}
export interface Size {
  width: number
  height: number
}
export const ZOOM = { least: 0.25, most: 8 } as const
const STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8]
export const toPane = (p: ScreenPoint, camera: PaneCamera, size: Size): ScreenPoint => ({
  x: (p.x - camera.x) * camera.zoom + size.width / 2,
  y: (p.y - camera.y) * camera.zoom + size.height / 2,
})
export const fromPane = (p: ScreenPoint, camera: PaneCamera, size: Size): ScreenPoint => ({
  x: (p.x - size.width / 2) / camera.zoom + camera.x,
  y: (p.y - size.height / 2) / camera.zoom + camera.y,
})
/** Fits a part of the picture, with a little floor round it. */
export function fit(part: Rect, size: Size, room = 12): PaneCamera {
  const across = (size.width - 2 * room) / Math.max(1, part.x1 - part.x0)
  const down = (size.height - 2 * room) / Math.max(1, part.y1 - part.y0)
  const zoom = Math.min(ZOOM.most, Math.max(0.02, Math.min(across, down)))
  return { zoom, x: (part.x0 + part.x1) / 2, y: (part.y0 + part.y1) / 2 }
}
/** Keeps what is under `at`, a point of the pane, where it is. */
export function zoomAt(
  camera: PaneCamera,
  size: Size,
  zoom: number,
  at: ScreenPoint,
  pixel = false,
): PaneCamera {
  const inside = Math.min(ZOOM.most, Math.max(ZOOM.least, zoom))
  const next = pixel && inside > 1 ? Math.round(inside) : inside
  const p = fromPane(at, camera, size)
  return {
    zoom: next,
    x: p.x - (at.x - size.width / 2) / next,
    y: p.y - (at.y - size.height / 2) / next,
  }
}
export function nextZoom(zoom: number, way: 1 | -1, pixel = false): number {
  const steps = pixel ? STEPS.filter((step) => step <= 1 || Number.isInteger(step)) : STEPS
  const near = 0.005
  const next =
    way === 1 ? steps.find((step) => step > zoom + near) : steps.findLast((step) => step < zoom - near)
  return next ?? (way === 1 ? ZOOM.most : ZOOM.least)
}

/** From a point on the picture to the plane of a layer. */
export const onLayer = (
  project: ProjectDoc,
  scene: Scene,
  layer: Layer,
  p: ScreenPoint,
  height = 0,
): GroundPoint => {
  const shift = layerShift(project, scene, layer)
  return toGround(viewFor(scene, layer), { x: p.x - shift.x, y: p.y - shift.y }, isGround(layer) ? height : 0)
}
