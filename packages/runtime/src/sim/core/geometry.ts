import type { Facing, Frame, Layer, Look, SceneView, Thing } from '@knockabout/model'
import {
  type Box,
  type DrawItem,
  fromView,
  inView,
  outline,
  pickAt,
  type Rect,
  type ScreenPoint,
  toGround,
  toScreen,
} from '../../view/index.ts'
import { turnBetween, wrapDegrees } from './kmath.ts'
import { clamp, finite, onGrid } from './numbers.ts'
import { type ReadCopy, type ReadWorld, sceneOf, traitOf } from './world.ts'

export const thingOf = (world: ReadWorld, copy: ReadCopy): Thing | null =>
  world.game.index.things.get(copy.thing) ?? null
export const layerOf = (world: ReadWorld, copy: ReadCopy): Layer | null =>
  world.game.index.layers.get(copy.layer)?.layer ?? null
export function lookOf(world: ReadWorld, id: string | null): Look | null {
  return id === null ? null : (world.game.index.looks.get(id)?.look ?? null)
}

/** Where a Look's picture looks while it is not turned. Several facings say it themselves. */
const facesOf = (look: Look | null): number => (look?.facings.length === 1 ? (look.faces ?? 0) : 0)
/** The turn with which a Copy's picture looks this way. */
export function turnFor(world: ReadWorld, copy: ReadCopy, way: number): number {
  const faces = facesOf(lookOf(world, copy.look))
  return faces === 0 ? way : wrapDegrees(way - faces)
}
/** Where a Copy's picture looks at this turn. */
export function wayOf(world: ReadWorld, copy: ReadCopy, turn: number): number {
  const faces = facesOf(lookOf(world, copy.look))
  return faces === 0 ? turn : wrapDegrees(turn + faces)
}

/**
 * The drawing for a direction. One that is not drawn uses the nearest that is, clockwise first; a mirrored one counts as
 * drawn. Null if the Look has no frames at all.
 */
export function drawingFor(look: Look, degrees: number): { frames: Frame[]; mirrored: boolean } | null {
  const { facings } = look
  const count = facings.length
  if (count === 0) return null
  const at = (((Math.round((degrees * count) / 360) % count) + count) % count) | 0
  for (let away = 0; away <= count / 2; away++) {
    for (const i of [at + away, at - away + count]) {
      const found = read(facings, i % count)
      if (found) return found
    }
  }
  return null
}
function read(facings: readonly Facing[], i: number): { frames: Frame[]; mirrored: boolean } | null {
  const facing = facings[i]
  if (!facing) return null
  if ('frames' in facing) return facing.frames.length > 0 ? { frames: facing.frames, mirrored: false } : null
  const other = facings[facing.mirrorOf]
  return other && 'frames' in other && other.frames.length > 0
    ? { frames: other.frames, mirrored: true }
    : null
}

/** Which ways a Copy's picture is flipped now. A flipped Copy whose drawing is mirrored too is the right way round. */
export function flipsOf(world: ReadWorld, copy: ReadCopy): { x: boolean; y: boolean } {
  const look = lookOf(world, copy.look)
  const mirrored = look !== null && drawingFor(look, copy.facing)?.mirrored === true
  return { x: copy.flipX !== mirrored, y: copy.flipY }
}
/**
 * A rectangle on the ground as its flipped picture shows it, about the position. On isometric ground the left and
 * right of the screen are not those of the ground: flipping swaps x and y, as the mirror of direction A is 90 - A.
 */
function flipped<R extends Rect>(r: R, flipX: boolean, flipY: boolean, flat: boolean): R {
  let { x0, y0, x1, y1 } = r
  if (flipX) {
    if (flat) [x0, x1] = [-x1, -x0]
    else [x0, y0, x1, y1] = [y0, x0, y1, x1]
  }
  if (flipY) {
    if (flat) [y0, y1] = [-y1, -y0]
    else [x0, y0, x1, y1] = [-y1, -x1, -y0, -x0]
  }
  return { ...r, x0, y0, x1, y1 }
}
/** The hit shape at rest: its box from the anchor, before scaling and flipping. Null touches nothing. */
function restShape(world: ReadWorld, copy: ReadCopy): (Rect & { round: boolean; tall: number }) | null {
  const thing = thingOf(world, copy)
  if (thing?.text) {
    const { width, height } = thing.text
    return { x0: -width / 2, y0: -height / 2, x1: width / 2, y1: height / 2, round: false, tall: 0 }
  }
  const look = lookOf(world, copy.hitLook)
  if (!look || look.shape.kind === 'none') return null
  const s = look.shape
  if (s.kind === 'circle') {
    const { x, y, r } = s
    return { x0: x - r, y0: y - r, x1: x + r, y1: y + r, round: true, tall: look.solidHeight }
  }
  return { x0: s.x, y0: s.y, x1: s.x + s.w, y1: s.y + s.h, round: false, tall: look.solidHeight }
}
export interface Body extends Box {
  shape: 'box' | 'circle'
}
/**
 * The space a Copy takes up: footprint and height range. A circle is given as its bounding box. Null for a shape of
 * "none". In a flat scene the height range means nothing: compare footprints only.
 * It is the way round that the picture is, or was when that last fitted.
 * Its edges are on the 1/1024 grid from its position, at any size, so that touching, drawing and picking agree.
 * It is at least 1 high, or a puddle could never be touched. For drawing, `least` is 0: a puddle lies under everybody.
 */
export function bodyOf(
  world: ReadWorld,
  copy: ReadCopy,
  at: { x: number; y: number; height: number } = copy,
  least = 1,
): Body | null {
  let shape = restShape(world, copy)
  if (!shape) return null
  const { hitFlipX, hitFlipY } = copy
  // The box of words lies evenly about the position, and stays so.
  if ((hitFlipX || hitFlipY) && !thingOf(world, copy)?.text) {
    const layer = layerOf(world, copy)
    shape = flipped(shape, hitFlipX, hitFlipY, !layer || viewOf(world, layer).kind === 'flat')
  }
  const k = copy.hitSize / 100
  return {
    x0: at.x + onGrid(shape.x0 * k),
    y0: at.y + onGrid(shape.y0 * k),
    x1: at.x + onGrid(shape.x1 * k),
    y1: at.y + onGrid(shape.y1 * k),
    z0: at.height,
    z1: at.height + onGrid(Math.max(least, shape.tall * k)),
    shape: shape.round ? 'circle' : 'box',
  }
}

/** The rectangle that "the scene" means for a Copy: the ground, or the view for a layer fixed to the screen. */
export function areaOf(world: ReadWorld, copy: ReadCopy): Rect {
  const { width, height } = layerOf(world, copy)?.fixed ? world.game.project.viewSize : sceneOf(world)
  return { x0: 0, y0: 0, x1: width, y1: height }
}
/** Wholly outside on this side, or on any. Only touching the edge from outside counts as outside. */
export function isOutside(body: Rect, area: Rect, side: 'any' | 0 | 90 | 180 | 270 = 'any', by = 0): boolean {
  const out = {
    0: body.x0 >= area.x1 + by,
    90: body.y0 >= area.y1 + by,
    180: body.x1 <= area.x0 - by,
    270: body.y1 <= area.y0 - by,
  }
  return side === 'any' ? out[0] || out[90] || out[180] || out[270] : out[side]
}

/** The Copies that the camera follows, first to last. */
export function cameraTargets(world: ReadWorld): ReadCopy[] {
  return world.copies.filter((copy) => {
    const layer = layerOf(world, copy)
    return !copy.removed && traitOf(copy, 'cameraTarget')?.on && layer && spaceOf(layer) === 'ground'
  })
}
/** The nearest place for the camera that shows nothing beyond a flat scene. One smaller than the view is centred. */
export function insideScene(world: ReadWorld, at: ScreenPoint, zoom: number): ScreenPoint {
  const { width, height } = sceneOf(world)
  const { viewSize } = world.game.project
  const within = (n: number, view: number, scene: number) =>
    scene <= view ? scene / 2 : clamp(n, view / 2, scene - view / 2)
  const k = zoom / 100
  return { x: within(at.x, viewSize.width / k, width), y: within(at.y, viewSize.height / k, height) }
}

/** Which world a layer belongs to. Copies in different worlds never meet: spec 03 section 5. */
export function spaceOf(layer: Layer): DrawItem['space'] {
  if (layer.fixed) return 'fixed'
  return layer.parallax.x === 1 && layer.parallax.y === 1 ? 'ground' : 'backdrop'
}
/** Fixed layers and backdrops are flat in both views, with the scene's own tile size. */
export function viewOf(world: ReadWorld, layer: Layer): SceneView {
  const { view } = sceneOf(world)
  return spaceOf(layer) === 'ground' || view.kind === 'flat' ? view : { kind: 'flat', tile: view.tile }
}
const still = { x: 0, y: 0 } as const
const parallaxOf = (layer: Layer) => (layer.fixed ? still : layer.parallax)

/** Where its picture falls, before the camera. It uses the first frame drawn, which is enough to sort and to cull. */
export function pictureOf(world: ReadWorld, copy: ReadCopy, body: Box | null): Rect {
  const layer = layerOf(world, copy) as Layer
  const at = toScreen(viewOf(world, layer), copy, copy.height)
  const look = lookOf(world, copy.look)
  const frame = look?.facings.flatMap((facing) => (facing && 'frames' in facing ? facing.frames : []))[0]
  if (!look || !frame)
    return body ? outline(viewOf(world, layer), body) : { x0: at.x, y0: at.y, x1: at.x, y1: at.y }
  const k = copy.size / 100
  const [x0, y0] = [at.x - look.anchor.x * k, at.y - look.anchor.y * k]
  // The anchor is in units, the frame in picture pixels.
  const { density = 1 } = look
  return { x0, y0, x1: x0 + (frame.w / density) * k, y1: y0 + (frame.h / density) * k }
}
/** What stands for a body where a Look has the shape "none". */
const anchorOf = ({ x, y, height }: ReadCopy): Box => ({ x0: x, y0: y, x1: x, y1: y, z0: height, z1: height })
export type CopyItem = DrawItem & { copy: ReadCopy }
export function drawItemOf(world: ReadWorld, copy: ReadCopy): CopyItem {
  const layer = layerOf(world, copy) as Layer
  const body = bodyOf(world, copy, copy, 0)
  return {
    kind: 'copy',
    order: copy.serial,
    layer: world.game.index.layers.get(copy.layer)?.order ?? 0,
    space: spaceOf(layer),
    z: copy.z,
    box: body ?? anchorOf(copy),
    shape: body?.shape ?? 'none',
    picture: pictureOf(world, copy, body),
    ...(layer.liesOnGround ? { liesOnGround: true } : {}),
    copy,
  }
}

/** The smallest rectangle on a Copy's ground with all that the view shows of it. In an isometric scene it has more. */
export function seenArea(world: ReadWorld, copy: ReadCopy): Rect {
  const layer = layerOf(world, copy) as Layer
  const { width, height } = world.game.project.viewSize
  const [a, b, c, d] = [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ].map(([x = 0, y = 0]) => {
    const at = fromView({ x, y }, world.camera, { width, height }, parallaxOf(layer))
    return toGround(viewOf(world, layer), at, 0)
  }) as [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint]
  return {
    x0: Math.min(a.x, b.x, c.x, d.x),
    y0: Math.min(a.y, b.y, c.y, d.y),
    x1: Math.max(a.x, b.x, c.x, d.x),
    y1: Math.max(a.y, b.y, c.y, d.y),
  }
}
/** Would its footprint be wholly in view, on the ground at this place? */
export function isWhollySeen(world: ReadWorld, copy: ReadCopy, at: Rect & { x: number; y: number }): boolean {
  const layer = layerOf(world, copy) as Layer
  const { width, height } = world.game.project.viewSize
  const { x, y } = at
  const box = { x0: x + at.x0, y0: y + at.y0, x1: x + at.x1, y1: y + at.y1, z0: 0, z1: 0 }
  const o = outline(viewOf(world, layer), box)
  const a = inView({ x: o.x0, y: o.y0 }, world.camera, { width, height }, parallaxOf(layer))
  const b = inView({ x: o.x1, y: o.y1 }, world.camera, { width, height }, parallaxOf(layer))
  // The camera need not be on the grid, so a hair's breadth is let go.
  return a.x > -0.01 && a.y > -0.01 && b.x < width + 0.01 && b.y < height + 0.01
}

/** Does its outline meet the view? This does not depend on art. A shape of "none" uses its anchor. */
export function isInView(world: ReadWorld, copy: ReadCopy): boolean {
  const layer = layerOf(world, copy)
  if (!layer) return false
  const size = world.game.project.viewSize
  // The box that drawItemOf() gives. This is asked of every Copy in every step, so its picture is not worked out.
  const o = outline(viewOf(world, layer), bodyOf(world, copy, copy, 0) ?? anchorOf(copy))
  const a = inView({ x: o.x0, y: o.y0 }, world.camera, size, parallaxOf(layer))
  const b = inView({ x: o.x1, y: o.y1 }, world.camera, size, parallaxOf(layer))
  return b.x > 0 && b.y > 0 && a.x < size.width && a.y < size.height
}

/** Visible Copies under a point of the view, front to back. */
export const copiesUnder = (world: ReadWorld, point: ScreenPoint): ReadCopy[] =>
  itemsUnder(world, point, () => []).flatMap((item) => ('copy' in item ? [item.copy] : []))

/**
 * Visible Copies under a point of the view, and what `more` gives for each layer, front to back. Fixed layers come first in an isometric scene, because
 * they are drawn over the ground; in a flat scene layers simply go front to back.
 */
export function itemsUnder<T extends DrawItem>(
  world: ReadWorld,
  point: ScreenPoint,
  more: (layer: Layer) => T[],
): (T | CopyItem)[] {
  const scene = sceneOf(world)
  const size = world.game.project.viewSize
  const byLayer = new Map<string, ReadCopy[]>()
  for (const copy of world.copies) {
    if (copy.removed || !copy.visible) continue
    const list = byLayer.get(copy.layer)
    if (list) list.push(copy)
    else byLayer.set(copy.layer, [copy])
  }
  // Ground layers of an isometric scene are one sorted space. Every other layer is asked alone.
  const groups: Layer[][] = []
  let ground: Layer[] | null = null
  for (const layer of [...scene.layers].reverse()) {
    if (!layer.visible) continue
    if (scene.view.kind === 'flat' || spaceOf(layer) !== 'ground') groups.push([layer])
    else if (ground) ground.push(layer)
    else {
      ground = [layer]
      groups.push(ground)
    }
  }
  if (scene.view.kind === 'isometric') groups.sort((a, b) => Number(b[0]?.fixed) - Number(a[0]?.fixed))
  return groups.flatMap((layers) => {
    const first = layers[0] as Layer
    const at = fromView(point, world.camera, size, parallaxOf(first))
    const items = layers.flatMap((layer): (T | CopyItem)[] => [
      ...more(layer),
      ...(byLayer.get(layer.id) ?? []).map((copy) => drawItemOf(world, copy)),
    ])
    return pickAt(viewOf(world, first), items, at)
  })
}

// ---- Facing

export type FacingStep = 22.5 | 45 | 90
/** Four facings are quarters. One or eight are eighths. Sixteen are half of those. */
export function facingStep(look: Look | null): FacingStep {
  if (look?.facings.length === 4) return 90
  return look?.facings.length === 16 ? 22.5 : 45
}
/** How much nearer a new facing must be while a Copy moves, so that it does not flicker. Degrees. */
export const facingMargin = (step: FacingStep): number => (step === 22.5 ? 2.5 : 5)
/**
 * The facing nearest to a direction. It keeps `now` unless another is nearer by at least `margin` degrees. On an
 * exact tie it keeps `now` if that is one of the two, else it takes the clockwise one.
 */
export function nearestFacing(step: FacingStep, degrees: number, now: number, margin = 0): number {
  const d = wrapDegrees(finite(degrees))
  // Halves go up, which is clockwise.
  const near = (Math.floor(d / step + 0.5) * step) % 360
  if (near === now) return now
  if (now % step !== 0) return near
  const gain = turnBetween(d, now) - turnBetween(d, near)
  return gain <= 0 || gain < margin ? now : near
}
