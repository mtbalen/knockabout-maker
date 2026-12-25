// The editor's Stage: a scene that is not running, drawn with the same code as Play.
import type { Juice, PlacementId, ProjectDoc, SceneId } from '@knockabout/model'
import { Graphics, Sprite, type Texture } from 'pixi.js'
import type { AssetSource, OverlayItem, PickHit, SceneCanvas, SceneCanvasOptions } from '../../api.ts'
import { type FillKeys, fillKeys } from '../../key-names.ts'
import { bodyOf, itemsUnder, spaceOf, viewOf } from '../../sim/core/geometry.ts'
import { noInput } from '../../sim/core/input.ts'
import { newGame, newWorld, standardPhases, stepWorld } from '../../sim/core/step.ts'
import { type Game, type ReadWorld, sceneOf } from '../../sim/core/world.ts'
import { blockItems, inView, type ScreenPoint, toScreen } from '../../view/index.ts'
import { createEffects } from './effects.ts'
import type { Showing } from './painter.ts'
import { type Entry, tilesOf } from './plan.ts'
import { createScreen, type Screen } from './screen.ts'
import { createSupply, type Supply } from './supply.ts'

type Event = Parameters<SceneCanvas['on']>[0]
const GRID = { colour: 0xffffff, alpha: 0.22 }
const TAPE = 0xffc23d
const STEP = 1000 / 60

/** A world whose Copies are placed and whose words are worked out. Nothing else happens in it. */
function placedWorld(game: Game, scene: SceneId): ReadWorld {
  const world = newWorld(game, { scene, seed: 0 })
  stepWorld(
    world,
    noInput(),
    standardPhases().filter(({ number, name }) => number === 0 || name === 'refreshTexts'),
  )
  return world
}

export function createSceneView(canvas: HTMLCanvasElement, assets: AssetSource): SceneCanvas {
  let screen: Screen | null = null
  let supply: Supply | null = null
  let gone = false
  let game: Game | null = null
  let world: ReadWorld | null = null
  let options: SceneCanvasOptions = {}
  let hidden: ReadonlySet<string> = new Set()
  let camera = { x: 0, y: 0, zoom: 1 }
  let size = { width: canvas.clientWidth || canvas.width, height: canvas.clientHeight || canvas.height }
  let ratio = 1
  let items: OverlayItem[] = []
  const effects = createEffects()
  const lines = new Graphics()
  let labels: Sprite[] = []
  const handlers = new Map<Event, Set<() => void>>()
  const tell = (event: Event) => {
    for (const handler of [...(handlers.get(event) ?? [])]) handler()
  }

  const centre = (): ScreenPoint => (world ? toScreen(sceneOf(world).view, camera, 0) : camera)
  /** The top left of the game's view as the scene starts, on the picture. */
  const startOf = (now: ReadWorld): ScreenPoint => {
    const { view, cameraStart } = sceneOf(now)
    const { width, height } = now.game.project.viewSize
    const { x, y } = toScreen(view, cameraStart, 0)
    return { x: x - width / 2, y: y - height / 2 }
  }
  const seen = () => ({ width: size.width / camera.zoom, height: size.height / camera.zoom })

  // Several changes in a row are drawn once, before the browser shows the page again.
  let asked = false
  const redraw = () => {
    if (asked || gone) return
    asked = true
    queueMicrotask(() => {
      asked = false
      draw()
    })
  }
  /** With the project's own keys: nobody is playing. */
  let named: { project: ProjectDoc; names: FillKeys } | null = null
  const namesFor = (project: ProjectDoc): FillKeys => {
    if (named?.project.controls !== project.controls) named = { project, names: fillKeys(project) }
    return named.names
  }
  const draw = () => {
    if (gone || !screen || !supply || !world || screen.engine.isLost()) return
    const { index } = world.game
    screen.resize(Math.max(1, Math.round(size.width * ratio)), Math.max(1, Math.round(size.height * ratio)))
    const scale = ratio * camera.zoom
    supply.setScale(scale)
    const { background } = sceneOf(world)
    const isReady = supply.ready(index, world.scene)
    if (!isReady) return screen.blank(background)
    const at = centre()
    const showing: Omit<Showing, 'world' | 'camera' | 'scale'> = {
      ...{ alpha: 1, textScale: supply.textScale, shake: { x: 0, y: 0 }, highlight: false, hidden },
      names: namesFor(world.game.project),
      ...{ lowWalls: options.lowWalls ?? false, start: startOf(world) },
    }
    showFading({ ...showing, world, camera: { ...at, ...seen() }, scale })
    drawLines(world, screen)
    const { width, height } = screen.engine.renderer
    screen.show(world, { left: 0, top: 0, scale, width, height }, seen(), background, { ...showing, at })
  }
  /** "Show me": all that would be faded at the start, or only what hides the Copies named. */
  const showFading = (showing: Showing) => {
    const { showFading: which } = options
    if (!screen) return
    const { view } = sceneOf(showing.world)
    if (which === undefined || view.kind === 'flat') return effects.fade(view, [], true)
    const entries = screen.painter.plan(showing).map((entry): Entry => {
      const named = which === 'all' || (entry.is === 'copy' && which.includes(entry.copy.placement ?? ''))
      return named ? entry : { ...entry, keepInSight: false }
    })
    effects.fade(view, entries, true)
  }

  // ---- Lines over the scene

  const drawLines = (now: ReadWorld, on: Screen) => {
    lines.clear()
    for (const label of labels) label.destroy()
    labels = []
    if (options.grid) drawGrid(now)
    if (options.footprints) drawFootprints(now)
    for (const item of items) drawItem(item, on)
  }
  /** From a point of the ground to device pixels. */
  const onCanvas = (now: ReadWorld, x: number, y: number, height = 0): ScreenPoint => {
    const p = inView(toScreen(sceneOf(now).view, { x, y }, height), centre(), seen())
    return { x: p.x * camera.zoom * ratio, y: p.y * camera.zoom * ratio }
  }
  const drawGrid = (now: ReadWorld) => {
    const { view, width, height } = sceneOf(now)
    const [across, down] = [view.tile.width, view.kind === 'flat' ? view.tile.height : view.tile.width]
    // Closer than this it would be a grey sheet.
    if (Math.min(across, down) * camera.zoom < 4) return
    const line = (x0: number, y0: number, x1: number, y1: number) => {
      const [a, b] = [onCanvas(now, x0, y0), onCanvas(now, x1, y1)]
      lines.moveTo(a.x, a.y).lineTo(b.x, b.y)
    }
    for (let x = 0; x <= width; x += across) line(x, 0, x, height)
    for (let y = 0; y <= height; y += down) line(0, y, width, y)
    lines.stroke({ width: ratio, color: GRID.colour, alpha: GRID.alpha })
  }
  const drawFootprints = (now: ReadWorld) => {
    for (const copy of now.copies) {
      const layer = now.game.index.layers.get(copy.layer)?.layer
      const body = bodyOf(now, copy)
      if (!layer || !body || hidden.has(layer.id) || spaceOf(layer) !== 'ground') continue
      if (body.shape === 'circle' && sceneOf(now).view.kind === 'flat') {
        const r = ((body.x1 - body.x0) / 2) * camera.zoom * ratio
        const at = onCanvas(now, (body.x0 + body.x1) / 2, (body.y0 + body.y1) / 2)
        lines.circle(at.x, at.y, r)
        continue
      }
      const corners = [
        [body.x0, body.y0],
        [body.x1, body.y0],
        [body.x1, body.y1],
        [body.x0, body.y1],
      ] as const
      lines.poly(corners.map(([x, y]) => onCanvas(now, x, y)))
    }
    lines.stroke({ width: 1.5 * ratio, color: TAPE })
  }
  const drawItem = ({ points, closed, line, fill, width = 1, dashed, label }: OverlayItem, on: Screen) => {
    const at = points.map(({ x, y }) => ({ x: x * ratio, y: y * ratio }))
    if (at.length === 0) return
    if (fill && at.length > 2) lines.poly(at).fill({ color: fill })
    if (line && at.length > 1) {
      const path = closed ? [...at, at[0] as ScreenPoint] : at
      if (dashed) dash(path, 4 * ratio)
      else if (closed) lines.poly(at)
      else {
        const [first, ...rest] = at as [ScreenPoint, ...ScreenPoint[]]
        lines.moveTo(first.x, first.y)
        for (const { x, y } of rest) lines.lineTo(x, y)
      }
      lines.stroke({ width: width * ratio, color: line })
    }
    if (label) {
      const colour = line ?? '#ffffff'
      const style = { content: '', size: 12, colour, align: 'left', width: 1000, height: 15 } as const
      const piece = on.words.piece(style, label, ratio, false)
      if (!piece) return
      const sprite = new Sprite(piece.texture as Texture)
      const [first] = at as [ScreenPoint]
      const top = Math.min(...at.map(({ y }) => y))
      const left = first.x + (piece.x0 + 500) * ratio
      sprite.position.set(Math.round(left), Math.round(top - 11 * ratio + piece.y0 * ratio))
      labels.push(sprite)
      on.top.addChild(sprite)
    }
  }
  const dash = (path: readonly ScreenPoint[], length: number) => {
    let far = 0
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1] as ScreenPoint, path[i] as ScreenPoint]
      const all = Math.hypot(b.x - a.x, b.y - a.y)
      for (let from = 0; from < all; ) {
        const left = length - (far % length)
        const to = Math.min(all, from + left)
        if (Math.floor(far / length + 1e-6) % 2 === 0) {
          lines.moveTo(a.x + ((b.x - a.x) * from) / all, a.y + ((b.y - a.y) * from) / all)
          lines.lineTo(a.x + ((b.x - a.x) * to) / all, a.y + ((b.y - a.y) * to) / all)
        }
        far += to - from
        from = to
      }
    }
  }

  // ---- Previews of juice

  let running = 0
  let since = 0
  const run = (time: number) => {
    running = 0
    if (gone) return
    since = Math.min(since + time - before, 4 * STEP)
    before = time
    for (; since >= STEP; since -= STEP) effects.tick()
    draw()
    if (effects.busy) running = requestAnimationFrame(run)
  }
  let before = 0

  createScreen(
    canvas,
    effects,
    { antialias: true },
    {
      lost: () => tell('contextLost'),
      restored() {
        screen?.forget()
        supply?.forget()
        load()
        tell('contextRestored')
      },
    },
  ).then(
    (made) => {
      if (gone) return made.destroy()
      screen = made
      made.top.addChild(lines)
      supply = createSupply(made, redraw)
      if (game) load()
    },
    (fault: unknown) => console.error(fault),
  )
  let loads = 0
  /**
   * Reads the files and makes the pictures. `assetsReady` follows once they are on the canvas, for whatever the project has become by
   * then: an edit that changes no picture starts no reading of its own.
   */
  const load = () => {
    const now = game
    if (!now || !supply) return
    const mine = supply
    const turn = ++loads
    const work = async () => {
      if (!(await mine.read(now.project, assets))) return
      while (world && !gone && turn === loads) {
        const { game: latest, scene } = world
        await mine.make(latest.index, scene)
        if (world?.game === latest && world.scene === scene) break
      }
      if (gone || turn !== loads) return
      draw()
      tell('assetsReady')
    }
    work().catch(console.error)
  }

  let known: { assets: unknown; things: unknown; tilesets: unknown; scene: string } | null = null
  return {
    update(project: ProjectDoc, sceneId, next = {}) {
      options = next
      hidden = new Set(next.hiddenLayers)
      const changed = game?.project !== project
      if (changed) game = newGame(project)
      if (changed || world?.scene !== sceneId) world = placedWorld(game as Game, sceneId)
      effects.setView(project.viewSize.height)
      const { assets: files, things, tilesets } = project
      const isNew =
        !known ||
        known.assets !== files ||
        known.things !== things ||
        known.tilesets !== tilesets ||
        known.scene !== sceneId
      known = { assets: files, things, tilesets, scene: sceneId }
      if (isNew) load()
      redraw()
    },
    setCamera(next) {
      camera = { ...next, zoom: next.zoom > 0 ? next.zoom : 1 }
      redraw()
    },
    resize(width, height, pixelRatio) {
      size = { width, height }
      ratio = pixelRatio > 0 ? pixelRatio : 1
      redraw()
    },
    pick(point): PickHit[] {
      if (!world) return []
      const { index, project } = world.game
      const { viewSize } = project
      const { layers } = sceneOf(world)
      const [at, all] = [centre(), seen()]
      // itemsUnder() asks about the game's own view, so the camera goes where the scene starts and the point moves.
      const start = startOf(world)
      const moved = { x: start.x + viewSize.width / 2, y: start.y + viewSize.height / 2 }
      const looked: ReadWorld = {
        ...world,
        camera: moved,
        copies: world.copies.filter((copy) => !hidden.has(copy.layer)),
      }
      const under = {
        x: point.x / camera.zoom + at.x - all.width / 2 - start.x,
        y: point.y / camera.zoom + at.y - all.height / 2 - start.y,
      }
      const found = itemsUnder(looked, under, (layer) => {
        const tiles = hidden.has(layer.id) ? null : tilesOf(index, layer)
        return tiles ? blockItems(viewOf(looked, layer), tiles, index.layers.get(layer.id)?.order ?? 0) : []
      })
      return found.map((item): PickHit => {
        if ('copy' in item) {
          const { placement } = item.copy
          return { kind: 'copy', ...(placement === null ? {} : { placement }) }
        }
        const { column, row, at: base } = item
        return { kind: 'block', layer: layers[item.layer]?.id ?? '', column, row, at: base }
      })
    },
    setOverlay(next) {
      items = next
      redraw()
    },
    playJuice(juice: Juice, at?: PlacementId) {
      if (!world) return
      const copy = at === undefined ? null : (world.copies.find(({ placement }) => placement === at) ?? null)
      if (at !== undefined && !copy) return
      const view = { ...world, camera: centre() }
      effects.preview(view, copy, juice, matchMedia('(prefers-reduced-motion: reduce)').matches)
      if (running === 0) {
        before = performance.now()
        since = STEP
        running = requestAnimationFrame(run)
      }
    },
    on(event, handler) {
      const set = handlers.get(event) ?? new Set()
      handlers.set(event, set)
      set.add(handler)
      return () => {
        set.delete(handler)
      }
    },
    destroy() {
      if (gone) return
      gone = true
      cancelAnimationFrame(running)
      handlers.clear()
      supply?.destroy()
      screen?.destroy()
      screen = null
      world = null
    },
  }
}
