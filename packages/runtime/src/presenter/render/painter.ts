// Puts a world on the screen, for Play and the Stage alike. It reads the world and never writes to it.
import type { Expr, Layer } from '@knockabout/model'
import { Container, Texture } from 'pixi.js'
import type { FillKeys } from '../../key-names.ts'
import { bodyOf, layerOf, lookOf, thingOf } from '../../sim/core/geometry.ts'
import { findCopy, type ReadCopy, type ReadWorld, sceneOf } from '../../sim/core/world.ts'
import {
  type Camera,
  outline,
  type ScreenPoint,
  tilePicture,
  toScreen,
  viewCorner,
  zoomOf,
} from '../../view/index.ts'
import { fillPiece } from './cuts.ts'
import type { Effects } from './effects.ts'
import type { Engine } from './engine.ts'
import { drawingFor, frameAt } from './frames.ts'
import { createLowBlocks } from './low.ts'
import { createMarks, MARK_SIDE } from './marks.ts'
import type { PictureStore, Piece } from './pictures.ts'
import { type Entry, type Group, groupsOf, keepsInSight, planGroup, tilesOf } from './plan.ts'
import { type Look2D, Slots } from './slots.ts'
import { createTileLayer, type TileLayer } from './tiles.ts'
import type { Words } from './words.ts'

const RADIANS = Math.PI / 180
const HIGHLIGHT = 2
const UPRIGHT = { anchorX: 0, anchorY: 0, scaleX: 1, scaleY: 1, turn: 0 }

export interface Showing {
  world: ReadWorld
  alpha: number
  /** The point of the picture in the middle, and how much of it is seen, in units. */
  camera: Camera
  /** Texture pixels for each unit. */
  scale: number
  /** How close the game's own camera is, in percent. It is on top of `camera` and `scale`, and layers differ: zoomOf(). */
  zoom?: number
  /** The furthest out it may be drawn before the next step, and where a zoom on its way will end. */
  zooming?: { least: number; end: number }
  /** The same for text, which waits until the size is steady. */
  textScale: number
  /** Moves everything but the background, in units. */
  shake: ScreenPoint
  hidden?: ReadonlySet<string>
  lowWalls?: boolean
  /**
   * On the Stage: the point of the picture at the top left of the game's view as its scene starts. Every layer is drawn
   * as it looks then, and all move together, so that a score stays inside the frame of the game's view.
   */
  start?: ScreenPoint
  /** Fills in what stands for a control in words. */
  names: FillKeys
  /** Draw a frame round the Copy chosen by keyboard or gamepad. */
  highlight: boolean
}
interface Drawn {
  group: Group
  root: Container
  tiles: Map<string, TileLayer>
  slots: Slots
  entries: Entry[]
}
export interface Painter {
  container: Container
  /** Works out this step's order. draw() does it itself when the step is a new one. */
  plan(showing: Showing): readonly Entry[]
  draw(showing: Showing): void
  /** Before textures are thrown away. */
  clear(): void
  destroy(): void
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** The short way round. */
const mixAngle = (a: number, b: number, t: number) => a + (((((b - a) % 360) + 540) % 360) - 180) * t
const STILL = { x: 0, y: 0 }
/** Pixels drawn for each unit in a pixel project. At 100 % one, however large the picture that is drawn. */
const pixelsFor = ({ scale }: Showing, zoom: number) => (zoom === 1 ? 1 : scale * zoom)
const nearest = (n: number) => Math.floor(n + 0.5)

export function createPainter(
  engine: Engine,
  pictures: PictureStore,
  words: Words,
  effects: Effects,
): Painter {
  const container = new Container()
  let marks = createMarks(engine)
  const lowBlocks = createLowBlocks(engine)
  let version = -1
  let groups: Drawn[] = []
  let built: { layers: readonly Layer[]; kind: string } | null = null
  let planned: { world: ReadWorld; step: number; key: string; layers: unknown } | null = null

  const drop = () => {
    for (const { root, tiles, slots } of groups) {
      for (const layer of tiles.values()) layer.destroy()
      slots.destroy()
      root.destroy()
    }
    groups = []
    built = null
    planned = null
  }
  const build = (world: ReadWorld) => {
    const { layers, view } = sceneOf(world)
    if (built?.layers === layers && built.kind === view.kind) return
    drop()
    built = { layers, kind: view.kind }
    groups = groupsOf(world).map((group) => {
      const [root, slots] = [new Container(), new Slots()]
      container.addChild(root)
      return { group, root, slots, tiles: new Map(), entries: [] }
    })
  }

  const plan = (showing: Showing): readonly Entry[] => {
    const { world, camera, hidden } = showing
    build(world)
    const out = zoomOf(showing.zooming?.least)
    // Only ground is left out by place, and it zooms in full.
    const widest = { ...camera, width: camera.width / out, height: camera.height / out }
    const sight = keepsInSight(world.game.index, sceneOf(world))
    for (const drawn of groups) {
      const layers = hidden ? drawn.group.layers.filter(({ id }) => !hidden.has(id)) : drawn.group.layers
      drawn.entries = planGroup(world, { ...drawn.group, layers }, widest, {
        remnants: effects.remnants(world),
        sight,
      })
    }
    planned = { world, step: world.step, key: keyOf(showing), layers: sceneOf(world).layers }
    return groups.filter(({ group }) => group.sorted).flatMap(({ entries }) => entries)
  }
  const keyOf = ({ camera, hidden }: Showing) => [camera.width, camera.height, ...(hidden ?? [])].join()

  const painter: Painter = {
    container,
    plan,
    draw(showing) {
      const { world, alpha, camera, scale, shake, hidden } = showing
      const { step } = world
      // Between two steps the order stands. A drawing at the very end of a step may follow a change made while paused.
      if (
        !planned ||
        planned.world !== world ||
        planned.step !== step ||
        planned.key !== keyOf(showing) ||
        planned.layers !== sceneOf(world).layers ||
        alpha >= 1
      )
        plan(showing)
      if (version !== pictures.version) lowBlocks.clear()
      version = pictures.version
      const pixel = world.game.project.picture === 'pixel'
      for (const { group, root, slots, tiles, entries } of groups) {
        const first = group.layers[0] as Layer
        const pull = first.fixed ? { x: 0, y: 0 } : first.parallax
        // The point of the picture at the view's top left.
        const { start } = showing
        const k = zoomOf(showing.zoom, pull)
        const at = start
          ? {
              x: camera.x - camera.width / 2 - (1 - pull.x) * start.x,
              y: camera.y - camera.height / 2 - (1 - pull.y) * start.y,
            }
          : viewCorner({ x: camera.x, y: camera.y, zoom: showing.zoom ?? 100 }, camera, pull)
        // A shake is as far on the screen at any zoom.
        const corner = { x: at.x - shake.x / k, y: at.y - shake.y / k }
        // In a pixel project each thing is put on a whole pixel after the camera has moved it.
        const grid = pixel ? pixelsFor(showing, k) : 0
        const origin = pixel
          ? { x: nearest(-corner.x * grid) / grid, y: nearest(-corner.y * grid) / grid }
          : { x: -corner.x, y: -corner.y }
        root.scale.set(scale * k)
        const seen: Camera = {
          x: corner.x + camera.width / k / 2,
          y: corner.y + camera.height / k / 2,
          width: camera.width / k,
          height: camera.height / k,
        }
        for (const layer of group.layers) {
          const map = tilesOf(world.game.index, layer)
          let ground = tiles.get(layer.id)
          const shown = map && layer.visible && !hidden?.has(layer.id)
          if (ground) ground.container.visible = !!shown
          if (!map || !shown) continue
          if (!ground) {
            ground = createTileLayer(pictures)
            tiles.set(layer.id, ground)
            root.addChildAt(ground.container, tiles.size - 1)
          }
          ground.container.position.set(origin.x, origin.y)
          ground.container.alpha = layer.opacity / 100
          ground.update(group.view, map, seen)
        }
        if (slots.container.parent !== root) root.addChild(slots.container)
        slots.begin()
        const brush: Brush = { showing, group, slots, corner, pixel, seen, zoom: k }
        for (const entry of entries) drawEntry(brush, entry)
        drawParticles(brush)
        drawHighlight(brush)
        slots.end()
      }
      words.tidy()
    },
    clear() {
      drop()
      lowBlocks.clear()
      marks.destroy()
      marks = createMarks(engine)
    },
    destroy() {
      drop()
      lowBlocks.clear()
      marks.destroy()
      container.destroy()
    },
  }

  interface Brush {
    showing: Showing
    group: Group
    slots: Slots
    /** The point of the picture at the view's top left. */
    corner: ScreenPoint
    pixel: boolean
    seen: Camera
    /** How much larger this group is drawn: 1 is its own size. */
    zoom: number
  }

  const drawEntry = (brush: Brush, entry: Entry) => {
    if (entry.is === 'copy')
      drawCopy(brush, entry.copy, entry.still, entry.share * effects.sceneryLeft(entry.order))
    else if (entry.is === 'shadow') drawShadow(brush, entry.copy, entry.under)
    else {
      const { block, tiles, tile, order } = entry
      const whole = pictures.tile(tiles.tileset, tile, 'block')
      if (!whole) return
      const { view } = brush.group
      const at = tilePicture(view, tiles.tileset, block.column, block.row, block.at)
      const opacity =
        (brush.group.layers.find((layer) => tilesOf(brush.showing.world.game.index, layer) === tiles)
          ?.opacity ?? 100) / 100
      const alpha = opacity * effects.sceneryLeft(order)
      // A block cut down keeps its top, brought down to where it stands.
      const height = tiles.tileset.tiles[tile - 1]?.height ?? 0
      const piece = brush.showing.lowWalls ? lowBlocks.low(whole, height) : whole
      const pose = { ...UPRIGHT, x: at.x0, y: at.y1 - piece.height }
      stamp(brush, piece, pose, alpha, 0xffffff)
    }
  }

  interface Pose {
    /** Where the anchor is, on the picture. */
    x: number
    y: number
    /** From the top left of the frame, in units. */
    anchorX: number
    anchorY: number
    scaleX: number
    scaleY: number
    turn: number
  }
  const put: Look2D = {
    ...{ texture: Texture.EMPTY, x: 0, y: 0, pivotX: 0, pivotY: 0, scaleX: 1, scaleY: 1, turn: 0 },
    ...{ alpha: 1, tint: 0xffffff },
  }
  const stamp = (
    { slots, corner, pixel, showing, seen, zoom }: Brush,
    piece: Piece,
    pose: Pose,
    alpha: number,
    tint: number,
    how: { silhouette?: boolean; onPixels?: boolean } = {},
  ) => {
    const wide = piece.x1 - piece.x0
    const high = piece.y1 - piece.y0
    const { scaleX, scaleY, turn } = pose
    // Outside the view altogether? The circle round the anchor that holds the picture is enough to tell.
    const rx =
      Math.max(Math.abs(piece.x0 - pose.anchorX), Math.abs(piece.x1 - pose.anchorX)) * Math.abs(scaleX)
    const ry =
      Math.max(Math.abs(piece.y0 - pose.anchorY), Math.abs(piece.y1 - pose.anchorY)) * Math.abs(scaleY)
    const reach = turn === 0 ? { x: rx, y: ry } : { x: rx + ry, y: rx + ry }
    if (Math.abs(pose.x - seen.x) > seen.width / 2 + reach.x) return
    if (Math.abs(pose.y - seen.y) > seen.height / 2 + reach.y) return
    const { frame } = piece.texture
    let x = pose.x - corner.x
    let y = pose.y - corner.y
    if (pixel || how.onPixels) {
      // Whole pixels for the corner of the picture, which need not be its anchor.
      const k = pixel ? pixelsFor(showing, zoom) : showing.scale * zoom
      const offX = turn === 0 ? (scaleX < 0 ? piece.x1 : piece.x0) - pose.anchorX : 0
      const offY = turn === 0 ? (scaleY < 0 ? piece.y1 : piece.y0) - pose.anchorY : 0
      x = nearest((x + offX * scaleX) * k) / k - offX * scaleX
      y = nearest((y + offY * scaleY) * k) / k - offY * scaleY
    }
    put.texture = piece.texture
    put.x = x
    put.y = y
    put.pivotX = (pose.anchorX - piece.x0) / wide
    put.pivotY = (pose.anchorY - piece.y0) / high
    put.scaleX = (scaleX * wide) / frame.width
    put.scaleY = (scaleY * high) / frame.height
    put.turn = turn
    put.alpha = alpha
    put.tint = tint
    slots.draw(put, how.silhouette)
  }

  const drawCopy = (brush: Brush, copy: ReadCopy, still: boolean, share: number) => {
    const { showing, group, pixel } = brush
    const { world } = showing
    const { before } = copy
    // A picture that only fades stays where it was left.
    const t = still || copy.snap ? 1 : showing.alpha
    const layer = layerOf(world, copy)
    const size = mix(before.size, copy.size, t) / 100
    const alpha = ((mix(before.opacity, copy.opacity, t) / 100) * (layer?.opacity ?? 100) * share) / 100
    if (size <= 0 || alpha <= 0) return
    const at = toScreen(
      group.view,
      { x: mix(before.x, copy.x, t), y: mix(before.y, copy.y, t) },
      mix(before.height, copy.height, t),
    )
    const squash = effects.squash(copy.serial, t)
    const flash = effects.flash(copy.serial, t)
    const [scaleX, scaleY] = [
      size * squash.x * (copy.flipX ? -1 : 1),
      size * squash.y * (copy.flipY ? -1 : 1),
    ]
    const thing = thingOf(world, copy)
    const look = lookOf(world, copy.look)
    const drawing = look && drawingFor(look, copy.facing)
    let turn = 0
    if (group.view.kind === 'flat') {
      if (!look || look.facings.length === 1) turn = mixAngle(before.angle, copy.angle, t) * RADIANS
    } else if (look?.facings.length === 1) {
      const flies = copy.traits.some(({ type, on }) => on && type === 'projectile')
      if (flies) {
        const way = copy.direction * RADIANS
        const to = toScreen(group.view, { x: Math.cos(way), y: Math.sin(way) }, 0)
        turn = Math.atan2(to.y, to.x) - (look.faces ?? 0) * RADIANS
      }
    }
    if (look && drawing) {
      const frame = frameAt(drawing.frames, look, copy.lookStep)
      const whole = pictures.frame(frame, look.density ?? 1)
      if (!whole) pictures.missed(look)
      const fill = mix(before.fill, copy.fill, t)
      const piece = whole && fill < 100 ? fillPiece(whole, look.fillFrom ?? 'bottom', fill / 100) : whole
      if (piece) {
        const pose = {
          ...{ x: at.x, y: at.y, anchorX: look.anchor.x, anchorY: look.anchor.y },
          ...{ scaleX: drawing.mirrored ? -scaleX : scaleX, scaleY, turn },
        }
        stamp(brush, piece, pose, alpha, 0xffffff)
        if (flash) stamp(brush, piece, pose, alpha * flash.much, flash.colour, { silhouette: true })
      }
    }
    if (thing?.text) {
      const text = showing.names(wordsOf(copy, thing.text.content))
      // Text is made for where a zoom ends, in whole sizes, so that it is not made again in every step of one.
      const closer = Math.max(
        1,
        Math.ceil(zoomOf(showing.zooming?.end, layer?.fixed ? STILL : layer?.parallax)),
      )
      const density = pixel ? 1 : showing.textScale * size * closer
      const piece = words.piece(thing.text, text, density, pixel)
      if (piece) {
        const moving = !still && (before.x !== copy.x || before.y !== copy.y)
        const onPixels = !!layer?.fixed && !moving && turn === 0
        const pose = { x: at.x, y: at.y, anchorX: 0, anchorY: 0, scaleX, scaleY, turn }
        stamp(brush, piece, pose, alpha, 0xffffff, { onPixels })
        if (flash) stamp(brush, piece, pose, alpha * flash.much, flash.colour, { silhouette: true, onPixels })
      }
    }
  }

  /** From 35% on the ground to 15%, and to half its size, at 160 above what is under it. */
  const drawShadow = (brush: Brush, copy: ReadCopy, under: number) => {
    const { showing, group } = brush
    const { before } = copy
    const t = copy.snap ? 1 : showing.alpha
    const body = bodyOf(showing.world, copy)
    if (!body) return
    const entry = outline(group.view, { ...body, z0: under, z1: under })
    const height = mix(before.height, copy.height, t)
    const far = Math.min(1, Math.max(0, height - under) / 160)
    const shift = toScreen(
      group.view,
      { x: (before.x - copy.x) * (1 - t), y: (before.y - copy.y) * (1 - t) },
      0,
    )
    // The ellipse that fits in the footprint as drawn. The mark fades out a little beyond its outline.
    const fit = (Math.SQRT1_2 * (1 - far / 2) * MARK_SIDE) / 52
    const opacity = (layerOf(showing.world, copy)?.opacity ?? 100) / 100
    const size = mix(before.opacity, copy.opacity, t) / 100
    mark(brush, 'shadow', {
      ...{ x: (entry.x0 + entry.x1) / 2 + shift.x, y: (entry.y0 + entry.y1) / 2 + shift.y },
      ...{ width: (entry.x1 - entry.x0) * fit, height: (entry.y1 - entry.y0) * fit, turn: 0 },
      ...{ alpha: (0.35 - 0.2 * far) * opacity * size, tint: 0x000000 },
    })
  }
  const mark = (
    brush: Brush,
    name: keyof typeof marks.textures,
    at: { x: number; y: number; width: number; height: number; turn: number; alpha: number; tint: number },
  ) => {
    const half = MARK_SIDE / 2
    const texture = marks.textures[name]
    const piece = { texture, x0: 0, y0: 0, x1: MARK_SIDE, y1: MARK_SIDE, width: MARK_SIDE, height: MARK_SIDE }
    const pose = { x: at.x, y: at.y, anchorX: half, anchorY: half, turn: at.turn }
    const scale = { scaleX: at.width / MARK_SIDE, scaleY: at.height / MARK_SIDE }
    stamp({ ...brush, pixel: false }, piece, { ...pose, ...scale }, at.alpha, at.tint)
  }
  const drawParticles = (brush: Brush) => {
    const { showing, group } = brush
    const last = group.layers.map((layer) => layer.id)
    for (const p of effects.particles.alive) {
      if (!last.includes(p.layer)) continue
      const old = (p.age + showing.alpha - 1) / p.life
      const size = p.size * mix(1, p.grow, Math.max(0, old))
      mark(brush, p.shape, {
        ...{ x: mix(p.beforeX, p.x, showing.alpha), y: mix(p.beforeY, p.y, showing.alpha) },
        ...{ width: size, height: size, turn: p.angle, alpha: 1 - Math.max(0, old) ** 3 },
        tint: Number.parseInt(p.colour.slice(1), 16),
      })
    }
  }

  /** Two lines, one light and one dark, so that it shows on anything. */
  const drawHighlight = (brush: Brush) => {
    const { showing, group } = brush
    const { world } = showing
    if (!showing.highlight || world.highlight === null) return
    const copy = findCopy(world, world.highlight)
    if (!copy?.visible || !group.layers.some((layer) => layer.id === copy.layer)) return
    const body = bodyOf(world, copy)
    if (!body) return
    const o = outline(group.view, body)
    for (const [by, colour] of [
      [HIGHLIGHT * 2, 0x14231e],
      [HIGHLIGHT, 0xffffff],
    ] as const) {
      const [x0, y0, x1, y1] = [o.x0 - by, o.y0 - by, o.x1 + by, o.y1 + by]
      bar(brush, x0, y0, x1 - x0, HIGHLIGHT, colour)
      bar(brush, x0, y1 - HIGHLIGHT, x1 - x0, HIGHLIGHT, colour)
      bar(brush, x0, y0, HIGHLIGHT, y1 - y0, colour)
      bar(brush, x1 - HIGHLIGHT, y0, HIGHLIGHT, y1 - y0, colour)
    }
  }
  const bar = (brush: Brush, x: number, y: number, width: number, height: number, tint: number) => {
    const piece = { texture: Texture.WHITE, x0: 0, y0: 0, x1: width, y1: height, width, height }
    stamp(brush, piece, { ...UPRIGHT, x, y }, 1, tint)
  }
  return painter
}
/** What is written on a Copy. Before its first step nothing is worked out yet, but plain words need no working out. */
export function wordsOf(copy: ReadCopy, own: Expr): string {
  if (copy.shownText !== '') return copy.shownText
  const said = copy.text ?? own
  return typeof said === 'object' ? '' : String(said)
}
