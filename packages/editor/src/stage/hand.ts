// What the pointer and the keys do on the Stage. No React and no canvas here: it is told what is under the pointer.
import {
  type CopyPlacement,
  decodeCells,
  type Layer,
  newId,
  type Scene,
  type SceneId,
  type Thing,
  type Tileset,
} from '@knockabout/model'
import type { PickHit } from '@knockabout/runtime'
import {
  cellAt,
  cellBox,
  type GroundPoint,
  type Rect,
  type ScreenPoint,
  toScreen,
} from '@knockabout/runtime/view'
import { countOf } from '../shell/ui/count.ts'
import { createLocal, type Local } from '../shell/ui/local.ts'
import type { Bench, Drag } from '../state/index.ts'
import { changeText } from '../things/commands.ts'
import { inkIsOpen, inkOver, type Pixels } from '../things/ink.ts'
import { freeName } from '../things/make.ts'
import { fitted, isLong, opening, resizedTo } from './along.ts'
import {
  changeCopies,
  deleteCopies,
  gridOf,
  moveCopies,
  paintTiles,
  placeCopies,
  repaint,
  sceneIn,
  stackBlocks,
  takeOffBlock,
  tilesBehind,
  whichCopies,
} from './commands.ts'
import {
  fit,
  fromPane,
  isGround,
  layerOf,
  nextZoom,
  onLayer,
  overlaps,
  type PaneCamera,
  type Placed,
  placed,
  type Size,
  sceneOutline,
  startFrame,
  toPane,
  viewFor,
  zoomAt,
} from './geometry.ts'
import { acrossLayers, insideScreen, isCounter, layerFor, withLayer } from './on-screen.ts'
import { onAnother } from './outside.ts'
import type { Handle, Part } from './overlay.ts'
import { HANDLE, handlesOf } from './overlay.ts'
import { createPaths, pathing, type Walker } from './paths.ts'
import { snap } from './snap.ts'
import {
  brush,
  type Cell,
  cellKey,
  isPainted,
  lineOf,
  ONE_EMPTY,
  type Painted,
  rectangleOf,
  regionOf,
  same,
  tiled,
  topOf,
  wallOf,
} from './tiles.ts'
import { isBlockTool, type Tools } from './tools.ts'
import { copyNames, placeWords, readingOrder, type Way, wayWords } from './words.ts'
import { writing } from './writing.ts'

export interface HandState {
  /** Of the pane, in CSS pixels. */
  size: Size
  /** The Copy under the pointer. */
  hover: string | null
  /** Where the Thing in hand would stand after a click, in the pane. */
  ghost: Rect | null
  /** The row that is pointed at in a list of what is here. */
  pointed: string | null
  /** The box being pulled, on the picture. */
  pulled: Rect | null
  /** Edges that attracted, on the plane of a layer. */
  lines: { across?: number; down?: number; layer: string } | null
  cell: Cell | null
  /** The keyboard's own cell. */
  cursor: Cell | null
  /** Where a keyboard rectangle began. */
  from: Cell | null
  /** "35 Snow", beside the pointer. */
  count: string | null
  at: ScreenPoint
  lifted: boolean
  panning: boolean
  /** Over a point of a path, or over the plus of a leg. */
  onPath: boolean
  /** More than a thousand: asked first. */
  asking: { scene: SceneId; copies: CopyPlacement[]; words: string } | null
}
const IDLE: HandState = {
  size: { width: 720, height: 420 },
  ...{
    hover: null,
    ghost: null,
    pointed: null,
    pulled: null,
    lines: null,
    cell: null,
    cursor: null,
    from: null,
    count: null,
  },
  ...{ at: { x: 0, y: 0 }, lifted: false, panning: false, onPath: false, asking: null },
}
export interface Keys {
  shift: boolean
  alt: boolean
}
export interface HandOptions {
  bench: Bench
  tools: Local<Tools>
  pick(at: ScreenPoint): PickHit[]
  /** The scene as it is now, without marks and without what is being placed. Gives the pixels of a box of the pane. */
  look?(): Promise<((box: Rect) => Pixels) | null>
  random(): number
  announce(words: string): void
  tell(words: string, more?: { actions: readonly { words: string; run(): void }[] }): void
}
interface Doing {
  move(at: ScreenPoint, keys: Keys): void
  end(at: ScreenPoint, keys: Keys): void
  cancel(): void
}
export const MANY = 1000
/** How near the pointer must be to a point of a path, in pixels of the pane. */
const GRIP = 12
const HEIGHT_STEP = 8
let clipboard: readonly CopyPlacement[] = []

/** Where new Copies and tiles go: the chosen layer, or the nearest one that moves with the scene. */
export function currentLayer(scene: Scene, chosen: string | null): Layer {
  const { layers } = scene
  return (
    layers.find(({ id }) => id === chosen) ??
    layers.find((layer) => isGround(layer) && !layer.editor?.locked) ??
    (layers[0] as Layer)
  )
}

const idle: Doing = { move() {}, end() {}, cancel() {} }

export type Hand = ReturnType<typeof createHand>
export function createHand({ bench, tools, pick, look: lookAt, random, announce, tell }: HandOptions) {
  const state = createLocal<HandState>(IDLE)
  const { project, view } = bench
  let doing: Doing | null = null
  const size = () => state.get().size

  const paths = createPaths({ bench, tools, random, announce, tell })

  // ---- What there is now
  const doc = () => project.get().project
  const scene = () => sceneIn(doc(), view.get().scene) ?? (doc().scenes[0] as Scene)
  const layer = () => currentLayer(scene(), view.get().layer)
  const thingOf = (copy: Pick<CopyPlacement, 'thing'>) => doc().things.find(({ id }) => id === copy.thing)
  const where = (copy: CopyPlacement) => placed(doc(), scene(), copy, thingOf(copy))
  const camera = (): PaneCamera => view.get().cameras[scene().id] ?? fit(sceneOutline(scene()), size())
  const onPicture = (at: ScreenPoint) => fromPane(at, camera(), size())
  const ids = (): readonly string[] => {
    const { selection } = view.get()
    return selection.kind === 'copies' && selection.scene === scene().id ? selection.ids : []
  }
  const selected = () => {
    const wanted = new Set(ids())
    return scene().copies.filter(({ id }) => wanted.has(id))
  }
  /** The Thing in hand: chosen in the strip, to be placed. */
  const inHand = (): Thing | undefined => {
    const { selection } = view.get()
    return selection.kind === 'things' && selection.ids.length === 1
      ? doc().things.find(({ id }) => id === selection.ids[0])
      : undefined
  }
  const select = (next: readonly string[]) =>
    view.set({
      selection: next.length > 0 ? { kind: 'copies', scene: scene().id, ids: next } : { kind: 'nothing' },
    })
  const shut = ({ editor, name }: Layer): string | null =>
    editor?.locked ? `${name} is locked.` : editor?.hidden ? `${name} is hidden.` : null
  const canUse = (on: Layer) => {
    const why = shut(on)
    if (why) tell(`${why} Choose another layer, or change that in Layers.`)
    return !why
  }
  const placeAgain = (copies: readonly CopyPlacement[]) =>
    copies.length === 1 && copies[0]
      ? announce(`${copyNames(doc(), scene()).get(copies[0].id)}, ${placeWords(scene(), copies[0])}`)
      : announce(`${whichCopies(doc(), copies)} moved`)

  /** Copies at a point, front to back. Those that start invisible are not drawn, but can still be held. */
  function copiesAt(at: ScreenPoint): CopyPlacement[] {
    const { copies, layers } = scene()
    const open = new Set(layers.filter((each) => !shut(each)).map(({ id }) => id))
    const p = onPicture(at)
    const found = pick(at).flatMap((hit) => (hit.kind === 'copy' ? (hit.placement ?? []) : []))
    const unseen = copies
      .filter((copy) => copy.visible === false && !found.includes(copy.id) && holds(where(copy).frame, p))
      .map(({ id }) => id)
    return [...found, ...unseen].flatMap(
      (id) => copies.find((copy) => copy.id === id && open.has(copy.layer)) ?? [],
    )
  }
  const blockAt = (at: ScreenPoint) => {
    const on = layer().id
    return pick(at).find((hit) => hit.kind === 'block' && hit.layer === on) as
      | Extract<PickHit, { kind: 'block' }>
      | undefined
  }
  const cellOf = (at: ScreenPoint): Cell => {
    const on = layer()
    return cellAt(viewFor(scene(), on), onLayer(doc(), scene(), on, onPicture(at), raised()))
  }
  /** The Height box is for isometric scenes. */
  const raised = () => (scene().view.kind === 'isometric' && isGround(layer()) ? tools.get().height : 0)
  const handles = (): Handle[] => {
    const [copy, ...others] = selected()
    if (!copy || others.length > 0 || tools.get().tool !== 'select') return []
    const it = where(copy)
    return handlesOf(it, Boolean(thingOf(copy)?.text), it.view.kind === 'flat', (p) =>
      toPane(p, camera(), size()),
    )
  }
  const handleAt = (at: ScreenPoint) =>
    handles().find((handle) => Math.hypot(handle.at.x - at.x, handle.at.y - at.y) <= HANDLE + 2)

  // ---- Snapping
  const cellSize = (on: Layer) => {
    const { tile } = scene().view
    return viewFor(scene(), on).kind === 'isometric' ? { width: tile.width, height: tile.width } : tile
  }
  /** Snaps the box of `it`, moved to `to`, against everything else on its layer. */
  function nearest(it: Placed, to: GroundPoint, others: readonly Rect[], alt: boolean) {
    const { snap: on, parts } = tools.get()
    const [dx, dy] = [to.x - it.copy.x, to.y - it.copy.y]
    const { x0, y0, x1, y1 } = it.box
    const box = { x0: x0 + dx, y0: y0 + dy, x1: x1 + dx, y1: y1 + dy }
    const options = { on: on && !alt, cell: cellSize(it.layer), parts, reach: 6 / camera().zoom }
    return snap(to, box, others, options)
  }
  /** The same, and it shows what it snapped to. */
  function snapped(it: Placed, to: GroundPoint, others: readonly Rect[], alt: boolean) {
    const { x, y, lines } = nearest(it, to, others, alt)
    const near = lines.across !== undefined || lines.down !== undefined
    state.set({ lines: near ? { ...lines, layer: it.layer.id } : null })
    return { x, y }
  }
  const boxesOf = (on: Layer, but: ReadonlySet<string>): Rect[] => {
    const { copies, width, height } = scene()
    const rest = copies
      .filter((copy) => copy.layer === on.id && !but.has(copy.id))
      .map((copy) => where(copy).box)
    return isGround(on) ? [...rest, { x0: 0, y0: 0, x1: width, y1: height }] : rest
  }

  // ---- Dragging
  const quiet = () => state.set({ pulled: null, lines: null, count: null, panning: false })
  function dragging<A>(drag: Drag<A>, show: (at: ScreenPoint, keys: Keys) => void, done?: () => void): Doing {
    return {
      move(at, keys) {
        if (drag.active) show(at, keys)
      },
      end(at, keys) {
        if (drag.active) show(at, keys)
        const result = drag.active ? drag.commit() : 'unchanged'
        quiet()
        if (result === 'changed') done?.()
      },
      cancel() {
        drag.cancel()
        quiet()
      },
    }
  }
  /** Moves the selection. The Copy that was grabbed is the one that snaps. */
  function moving(grabbed: CopyPlacement, start: ScreenPoint): Doing {
    const [chosen, now, it] = [ids(), scene().id, where(grabbed)]
    const { height = 0 } = grabbed
    const others = boxesOf(it.layer, new Set(chosen))
    const from = onLayer(doc(), scene(), it.layer, onPicture(start), height)
    const drag = project.drag(moveCopies)
    let far = false
    return dragging(
      drag,
      (at, { alt }) => {
        // A hand that shakes on a click moves nothing.
        if (!far && Math.hypot(at.x - start.x, at.y - start.y) < 3) return
        far = true
        const p = onLayer(doc(), scene(), it.layer, onPicture(at), height)
        const { x, y } = snapped(
          it,
          { x: grabbed.x + p.x - from.x, y: grabbed.y + p.y - from.y },
          others,
          alt,
        )
        drag.preview({ scene: now, ids: chosen, dx: x - grabbed.x, dy: y - grabbed.y })
      },
      () => placeAgain(selected()),
    )
  }
  /** The part of the pane beside the picture belongs to no layer on the screen: a counter there would never be seen. */
  const kept = (thing: Thing, on: Layer, place: GroundPoint): GroundPoint =>
    on.fixed && isCounter(thing) ? insideScreen(doc(), thing, place) : place
  // ---- The colour of new words: by what is under them where they are placed first
  let seen: ((box: Rect) => Pixels) | null = null
  /** Null: there is nothing to wait for. */
  function see(thing: Thing): Promise<void> | null {
    seen = null
    if (!lookAt || !inkIsOpen(project.get().committed, thing)) return null
    return lookAt().then((now) => {
      seen = now
    })
  }
  function inkAt(thing: Thing, to: Scene, copy: CopyPlacement) {
    if (!seen || !thing.text) return undefined
    const { frame } = placed(doc(), to, copy, thing)
    // Its box is wider than most words, and they are in the middle.
    const inset = (frame.x1 - frame.x0) / 5
    const [a, b] = [
      toPane({ x: frame.x0 + inset, y: frame.y0 }, camera(), size()),
      toPane({ x: frame.x1 - inset, y: frame.y1 }, camera(), size()),
    ]
    const colour = inkOver(seen({ x0: a.x, y0: a.y, x1: b.x, y1: b.y }))
    return colour === null ? undefined : { thing: thing.id, colour }
  }
  function sayIfOnTop(at: string, id: string) {
    const words = onAnother(doc(), at, id)
    if (words) tell(words, { actions: [{ words: 'Undo', run: () => void project.undo() }] })
  }
  function placing(thing: Thing, start: ScreenPoint, keys: Keys, hasSeen = false): Doing {
    const on = layerFor(scene(), thing, layer(), random)
    const [now, height] = [scene().id, isGround(on) ? raised() : 0]
    if (!canUse(on)) return idle
    const copy: CopyPlacement = {
      ...{ id: newId('placement', random), thing: thing.id, layer: on.id, x: 0, y: 0 },
      ...(height > 0 ? { height } : {}),
    }
    const others = boxesOf(on, new Set())
    if (!hasSeen) void see(thing)
    const drag = project.drag(placeCopies)
    const doingIt = dragging(
      drag,
      (at, { alt }) => {
        const to = onLayer(doc(), scene(), on, onPicture(at), height)
        const place = snapped(placed(doc(), withLayer(scene(), on), copy, thing), to, others, alt)
        const made = { ...copy, ...kept(thing, on, place) }
        const ink = inkAt(thing, withLayer(scene(), on), made)
        drag.preview({ scene: now, copies: [made], layer: on, ink })
      },
      () => {
        const made = scene().copies.find(({ id }) => id === copy.id)
        if (made) announce(`${copyNames(doc(), scene()).get(copy.id)} added, ${placeWords(scene(), made)}`)
        sayIfOnTop(now, copy.id)
      },
    )
    doingIt.move(start, keys)
    return doingIt
  }
  function shaping(copy: CopyPlacement, part: Part, start: ScreenPoint): Doing {
    const it = where(copy)
    const now = { scene: scene().id, ids: [copy.id] }
    const shown = (at: ScreenPoint) => {
      const p = onPicture(at)
      return { x: p.x - it.shift.x, y: p.y - it.shift.y }
    }
    const anchor = toScreen(it.view, copy, copy.height ?? 0)
    const from = shown(start)
    const usual = { size: copy.size ?? 100, angle: copy.angle ?? 0, height: copy.height ?? 0 }
    if (part === 'width' || part === 'height') {
      const drag = project.drag(changeText)
      return dragging(drag, (at) => {
        const p = shown(at)
        const half = part === 'width' ? p.x - anchor.x : p.y - anchor.y
        const length = Math.max(8, Math.round((Math.abs(half) * 2 * 100) / usual.size))
        drag.preview({ id: copy.thing, set: { [part]: length } })
      })
    }
    const drag = project.drag(changeCopies)
    const steps = () => tools.get().snap
    return dragging(
      drag,
      (at, { alt }) => {
        const p = shown(at)
        const fine = alt || !steps()
        if (part === 'size') {
          const reach = Math.max(4, Math.hypot(from.x - anchor.x, from.y - anchor.y))
          const next = (usual.size * Math.hypot(p.x - anchor.x, p.y - anchor.y)) / reach
          const size = Math.min(1000, Math.max(5, fine ? Math.round(next) : Math.round(next / 5) * 5))
          drag.preview({ ...now, what: 'size', set: { size } })
        } else if (part === 'turn') {
          const turned = (Math.atan2(p.x - anchor.x, anchor.y - p.y) * 180) / Math.PI
          const angle = fine ? Math.round(turned) : Math.round(turned / 15) * 15
          drag.preview({ ...now, what: 'angle', set: { angle: (angle + 360) % 360 } })
        } else {
          const step = fine ? 1 : HEIGHT_STEP
          const height = Math.max(0, Math.round((usual.height + from.y - p.y) / step) * step)
          drag.preview({ ...now, what: 'height', set: { height } })
        }
      },
      () => placeAgain(selected()),
    )
  }
  function pulling(start: ScreenPoint, add: boolean): Doing {
    const a = onPicture(start)
    const before = add ? ids() : []
    return {
      move(at) {
        const b = onPicture(at)
        const pulled = {
          ...{ x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y) },
          ...{ x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) },
        }
        state.set({ pulled })
        const found = open().filter((copy) => overlaps(where(copy).frame, pulled))
        select([...new Set([...before, ...found.map(({ id }) => id)])])
      },
      end() {
        quiet()
        if (ids().length > 0) announce(`${whichCopies(doc(), selected())} selected`)
      },
      cancel() {
        quiet()
        select(before)
      },
    }
  }
  function panning(start: ScreenPoint): Doing {
    const first = camera()
    state.set({ panning: true })
    return {
      move(at) {
        const { zoom } = first
        look({ zoom, x: first.x - (at.x - start.x) / zoom, y: first.y - (at.y - start.y) / zoom })
      },
      end: quiet,
      cancel: quiet,
    }
  }

  // ---- Paths
  const onPane = (now: Walker, p: GroundPoint) => toPane(paths.seen(now, p), camera(), size())
  /** The places of the plus signs, on the pane: in the middle of each leg that is long enough to show one. */
  function pluses(now: Walker): { after: number; at: ScreenPoint }[] {
    const points = paths.round(now).map((p) => onPane(now, p))
    return points.slice(1).flatMap((b, after) => {
      const a = points[after] as ScreenPoint
      if (Math.hypot(b.x - a.x, b.y - a.y) < 4 * GRIP) return []
      return [{ after, at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }]
    })
  }
  const isNear = (a: ScreenPoint, b: ScreenPoint) => Math.hypot(a.x - b.x, a.y - b.y) <= GRIP
  function pathAt(now: Walker, at: ScreenPoint): { point: number } | { after: number } | null {
    // The first point is the Copy itself, which is dragged as ever. Of two in one place, the later one.
    const point = now.points.findLastIndex((p, i) => i > 0 && isNear(onPane(now, p), at))
    if (point > 0) return { point }
    const plus = pluses(now).find((each) => isNear(each.at, at))
    return plus ? { after: plus.after } : null
  }
  const offsetAt = (now: Walker, at: ScreenPoint): GroundPoint => {
    const { x, y } = onLayer(doc(), now.scene, now.it.layer, onPicture(at), 0)
    return { x: x - now.copy.x, y: y - now.copy.y }
  }
  const pathReach = () => 8 / camera().zoom
  /** Null: the press is not about the path. */
  function holdPath(at: ScreenPoint): Doing | null {
    const now = paths.open()
    if (!now) return null
    const hit = pathAt(now, at)
    if (!hit && !paths.isDrawing(now)) {
      pathing.set({ point: null })
      return null
    }
    if (!canUse(now.it.layer)) return idle
    const [i, adds] =
      hit && 'point' in hit ? [hit.point, false] : [(hit ? hit.after : now.points.length - 1) + 1, true]
    const before = now.points[i - 1] as GroundPoint
    const after = now.points[adds ? i : i + 1]
    const near = after ? [before, after] : [before]
    const drag = adds ? paths.adding(now, i - 1) : paths.moving(now, i)
    pathing.set({ next: null, ...(adds ? {} : { point: i }) })
    let far = adds
    let last: GroundPoint | null = null
    const show = (to: ScreenPoint, { alt }: Keys) => {
      if (!far && Math.hypot(to.x - at.x, to.y - at.y) < 3) return
      far = true
      const p = offsetAt(now, to)
      last = alt
        ? { x: Math.round(p.x) || 0, y: Math.round(p.y) || 0 }
        : paths.snapped(now, p, near, pathReach())
      drag.show(last)
    }
    if (adds) show(at, { shift: false, alt: false })
    return {
      move: show,
      end(to, keys) {
        show(to, keys)
        // A second click in the same place adds nothing.
        const same = last && before.x === last.x && before.y === last.y
        if (!last || (adds && same)) drag.cancel()
        else drag.end()
      },
      cancel: drag.cancel,
    }
  }
  function pathMove(at: ScreenPoint, { alt }: Keys) {
    const now = paths.open()
    const hit = now && !doing ? pathAt(now, at) : null
    state.set({ onPath: hit !== null })
    if (!now || !paths.isDrawing(now) || doing) return
    const near = [now.points.at(-1) as GroundPoint]
    const p = offsetAt(now, at)
    pathing.set({ next: hit ? null : alt ? p : paths.snapped(now, p, near, pathReach()) })
  }

  // ---- Tiles, and Fill with a Thing
  const tilesetInHand = (): Tileset | undefined => {
    const { tilesets } = doc()
    const kind = viewFor(scene(), layer()).kind
    const on = layer().tiles?.tileset
    const { tileset } = tools.get()
    return (
      tilesets.find(({ id, view: made }) => id === tileset && made === kind) ??
      tilesets.find(({ id }) => id === on) ??
      tilesets.find((each) => each.view === kind)
    )
  }
  /**
   * The tiles for a stroke. A layer holds one set of tiles, so another set does not paint over it, which would throw away
   * what is there, but says so with two ways on. The eraser and "Take off" use what the layer has.
   */
  function tilesetForStroke(): Tileset | null {
    const { tilesets } = doc()
    const { tool, stamp } = tools.get()
    const [on, set] = [layer(), tilesetInHand()]
    const has = tilesets.find(({ id }) => id === on.tiles?.tileset)
    if (has && (tool === 'eraser' || tool === 'takeOff')) return has
    if (!set) {
      tell('There are no tiles here yet. Choose Plain tiles, or bring in your own.')
      return null
    }
    if (!has || has.id === set.id || !isPainted(on.tiles)) return set
    mixed(on, has, set, stamp.tiles.find((each) => each > 0) ?? 1)
    return null
  }
  function mixed(on: Layer, has: Tileset, set: Tileset, tile: number) {
    const at = scene().id
    const over = {
      words: 'Paint over them',
      run() {
        const { tiles: _, editor: __, ...rest } = on
        // Locked, or it would be the first free layer when the game is opened again, and new Things would go behind.
        const behind: Layer = {
          ...rest,
          editor: { locked: true },
          ...{ id: newId('layer', random), name: freeName(scene().layers, has.name) },
        }
        project.run(tilesBehind, { scene: at, layer: on.id, behind })
        view.set({ layer: on.id })
        tell(
          `Go on: ${set.name} goes over them. The old ones are on a locked layer of their own now, ${behind.name}.`,
        )
      },
    }
    const all = {
      words: `Repaint with tile ${tile}`,
      run: () => void project.run(repaint, { scene: at, layer: on.id, tileset: set.id, tile }),
    }
    // Blocks of another height would float or sink.
    const actions = on.tiles?.blocks?.length ? [over] : [over, all]
    tell(`${on.name} is painted with ${has.name}. A layer holds one set.`, { actions })
  }
  /** One Copy in each cell that does not hold one of these yet. The ids stay while the stroke goes on. */
  function filler(thing: Thing) {
    const made = new Map<string, CopyPlacement>()
    const [on, plane, height] = [layer(), viewFor(scene(), layer()), raised()]
    const here = scene().copies.filter((copy) => copy.thing === thing.id && copy.layer === on.id)
    const taken = new Set(here.map((copy) => cellKey(cellAt(plane, copy))))
    return (cells: readonly Cell[]): CopyPlacement[] =>
      cells.flatMap((cell) => {
        const key = cellKey(cell)
        if (taken.has(key)) return []
        const { x0, x1, y0, y1 } = cellBox(plane, cell.column, cell.row)
        const copy = made.get(key) ?? {
          ...{ id: newId('placement', random), thing: thing.id, layer: on.id },
          ...{ x: (x0 + x1) / 2, y: (y0 + y1) / 2 },
          ...(height > 0 ? { height } : {}),
        }
        made.set(key, copy)
        return [copy]
      })
  }
  const inGrid = (cells: readonly Cell[]) => {
    const { columns, rows } = gridOf(scene())
    return cells.filter(({ column, row }) => column >= 0 && row >= 0 && column < columns && row < rows)
  }
  const regionAt = (cell: Cell): Cell[] => {
    const grid = gridOf(scene())
    const { tiles } = layer()
    const cells =
      tiles && tiles.columns === grid.columns && tiles.rows === grid.rows ? decodeCells(tiles.cells) : null
    return regionOf(cells ?? new Uint16Array(grid.columns * grid.rows), grid, cell)
  }
  /** Adds Copies of a Thing, in one step, or asks if there are very many. */
  function addMany(thing: Thing, copies: CopyPlacement[]) {
    if (copies.length === 0) return announce(`Every square there has ${thing.name} already`)
    const args = { scene: scene().id, copies }
    if (copies.length > MANY) return state.set({ asking: { ...args, words: countOf(copies.length, thing) } })
    project.run(placeCopies, { ...args, words: 'add' })
    announce(`${countOf(copies.length, thing)} added`)
  }
  function painting(start: ScreenPoint): Doing {
    const { tool, stamp } = tools.get()
    const on = layer()
    if (!canUse(on)) return idle
    const [first, grid, thing] = [cellOf(start), gridOf(scene()), inHand()]
    const fills = thing && tool !== 'eraser' && !isBlockTool(tool)
    const cells = new Map([[cellKey(first), first]])
    let last = first
    const covers = (at: ScreenPoint): Cell[] => {
      const cell = cellOf(at)
      if (tool === 'rectangle') return rectangleOf(first, cell, grid)
      if (tool === 'fill') return regionAt(first)
      if (tool === 'stack') return wallOf(first, cell)
      for (const each of lineOf(last, cell)) cells.set(cellKey(each), each)
      last = cell
      return [...cells.values()]
    }
    if (fills) {
      const fill = filler(thing)
      const drag = project.drag(placeCopies)
      let copies: CopyPlacement[] = []
      const show = (at: ScreenPoint) => {
        copies = fill(inGrid(covers(at)))
        state.set({ count: countOf(copies.length, thing), at })
        if (copies.length > 0 && copies.length <= MANY)
          drag.preview({ scene: scene().id, copies, words: 'add' })
      }
      show(start)
      return {
        move: show,
        end(at) {
          show(at)
          drag.cancel()
          quiet()
          addMany(thing, copies)
        },
        cancel() {
          drag.cancel()
          quiet()
        },
      }
    }
    const set = tilesetForStroke()
    if (!set) return idle
    const to = { scene: scene().id, layer: on.id, tileset: set.id }
    if (tool === 'takeOff') {
      const block = blockAt(start)
      if (!block) return idle
      const { column, row, at } = block
      project.run(takeOffBlock, { ...to, cell: { column, row }, at, drop: tools.get().drop })
      announce(`Block taken off. ${cellWords({ column, row })}`)
      return idle
    }
    if (tool === 'stack') {
      const tile = stamp.tiles.find((each) => each > 0) ?? 1
      const block = blockAt(start)
      const base = tools.get().height
      const begin = block && base === 0 ? { column: block.column, row: block.row } : first
      const drag = project.drag(stackBlocks)
      const it = dragging(drag, (at) => {
        const end = cellOf(at)
        // The pointer is on the block's face, so count from where it went down.
        const goal = {
          column: begin.column + end.column - first.column,
          row: begin.row + end.row - first.row,
        }
        const args = { ...to, cells: inGrid(wallOf(begin, goal)), tile, ...(base > 0 ? { at: base } : {}) }
        drag.preview(args)
      })
      it.move(start, { shift: false, alt: false })
      return it
    }
    const using = tool === 'eraser' ? ONE_EMPTY : stamp
    const drag = project.drag(paintTiles)
    const it = dragging(drag, (at) => {
      const over = covers(at)
      const painted: Painted[] =
        tool === 'brush' || tool === 'eraser' ? brush(over, using, grid) : tiled(inGrid(over), using)
      if (painted.length > 0) drag.preview({ ...to, painted })
    })
    it.move(start, { shift: false, alt: false })
    return it
  }
  const tileAt = ({ column, row }: Cell): number => {
    const { tiles } = layer()
    if (!tiles || column < 0 || row < 0 || column >= tiles.columns || row >= tiles.rows) return 0
    return decodeCells(tiles.cells)?.[row * tiles.columns + column] ?? 0
  }
  function drop(cell: Cell) {
    const tile = tileAt(cell)
    if (tile === 0) return tell('There is no tile there.')
    tools.set({
      tool: 'brush',
      stamp: { ...ONE_EMPTY, tiles: [tile] },
      tileset: layer().tiles?.tileset ?? null,
    })
    announce('Tile picked. Brush.')
  }

  // ---- Words for the cell under the cursor
  function cellWords({ column, row }: Cell): string {
    const { tiles } = layer()
    const set = doc().tilesets.find(({ id }) => id === tiles?.tileset)
    const at = `Column ${column + 1}, row ${row + 1}.`
    const tile = tileAt({ column, row })
    const plane = viewFor(scene(), layer())
    const names = copyNames(doc(), scene())
    const here = scene().copies.filter(
      (copy) => copy.layer === layer().id && same(cellAt(plane, copy), { column, row }),
    )
    const blocks = (tiles?.blocks ?? []).filter(([c, r]) => c === column && r === row).length
    const parts = [
      at,
      tile > 0 && `Tile ${tile}${set?.tiles[tile - 1]?.shape === 'full' ? ', Solid' : ''}.`,
      blocks > 0 &&
        set &&
        tiles &&
        `${blocks} ${blocks === 1 ? 'block' : 'blocks'}, top at ${topOf(tiles, set, { column, row })}.`,
      here.length > 0 && `${here.map(({ id }) => names.get(id)).join(', ')}.`,
    ]
    const said = parts.filter(Boolean)
    return said.length === 1 ? `${at} Empty.` : said.join(' ')
  }

  // ---- The camera
  const look = (next: PaneCamera) => view.set({ cameras: { ...view.get().cameras, [scene().id]: next } })
  const isPixel = () => doc().picture === 'pixel'
  function zoomTo(zoom: number, at: ScreenPoint = { x: size().width / 2, y: size().height / 2 }) {
    look(zoomAt(camera(), size(), zoom, at, isPixel()))
  }
  /** A long scene opens where its view starts. After that the camera stays where one left it. */
  let arrived: string | null = null
  let measured = false
  function arrive() {
    const now = scene()
    if (!measured || arrived === now.id) return
    arrived = now.id
    if (!view.get().cameras[now.id] && isLong(doc(), now)) look(opening(doc(), now, size()))
  }
  function resize(next: Size) {
    const was = size()
    state.set({ size: next })
    if (measured && (was.width !== next.width || was.height !== next.height)) {
      const { cameras } = view.get()
      const kept = Object.entries(cameras).map(([id, camera]) => {
        const it = sceneIn(doc(), id)
        return [id, it && isLong(doc(), it) ? resizedTo(doc(), it, camera, was, next) : camera]
      })
      view.set({ cameras: Object.fromEntries(kept) })
    }
    measured = true
    arrive()
  }
  function fitScene() {
    // Without a camera, a long scene would open anew.
    if (isLong(doc(), scene())) return look(fitted(scene(), size()))
    const { [scene().id]: _, ...cameras } = view.get().cameras
    view.set({ cameras })
  }
  /** Brings a Copy into view, if it is outside. */
  function reveal(copies: readonly CopyPlacement[]) {
    const [copy] = copies
    if (!copy) return
    const { x0, y0, x1, y1 } = where(copy).frame
    const middle = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }
    const at = toPane(middle, camera(), size())
    if (at.x < 0 || at.y < 0 || at.x > size().width || at.y > size().height) look({ ...camera(), ...middle })
  }

  // ---- Choosing
  const open = () => {
    const usable = new Set(
      scene()
        .layers.filter((each) => !shut(each))
        .map(({ id }) => id),
    )
    return scene().copies.filter((copy) => usable.has(copy.layer))
  }
  function choose(copy: CopyPlacement, add = false) {
    const now = ids()
    const next = !add
      ? [copy.id]
      : now.includes(copy.id)
        ? now.filter((id) => id !== copy.id)
        : [...now, copy.id]
    select(next)
    reveal([copy])
    const [only] = next
    announce(
      next.length === 1 && only === copy.id
        ? `${copyNames(doc(), scene()).get(copy.id)}, ${placeWords(scene(), copy)}`
        : `${next.length} selected`,
    )
  }
  /** The one before or after, in reading order. */
  function step(way: 1 | -1, add: boolean) {
    const list = readingOrder(open())
    if (list.length === 0) return announce('There is nothing on this scene yet')
    const now = ids()
    const last = list.findIndex(({ id }) => id === now.at(-1))
    const next = list[last < 0 ? (way === 1 ? 0 : list.length - 1) : (last + way + list.length) % list.length]
    if (!next) return
    if (add && !now.includes(next.id)) return choose(next, true)
    choose(next)
  }
  /** `B`: whatever is behind the one selected. */
  function behind() {
    const [copy] = selected()
    if (!copy) return tell('Select something first. B then chooses what is behind it.')
    const { x0, y0, x1, y1 } = where(copy).frame
    const pile = copiesAt(toPane({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, camera(), size()))
    const next = pile[(pile.findIndex(({ id }) => id === copy.id) + 1) % Math.max(1, pile.length)]
    if (!next || next.id === copy.id) return announce('Nothing is behind it')
    choose(next)
  }

  // ---- Edits of the selection
  const chosen = () => ({ scene: scene().id, ids: ids() })
  const free = () => {
    const stuck = selected()
      .map((copy) => shut(layerOf(scene(), copy)))
      .find(Boolean)
    if (stuck) tell(`${stuck} Change that in Layers first.`)
    return !stuck && ids().length > 0
  }
  function nudge(way: Way, large: boolean) {
    const [copy] = selected()
    if (!copy || !free()) return
    const cell = cellSize(layerOf(scene(), copy))
    const { parts } = tools.get()
    const [across, down] = large ? [cell.width / parts, cell.height / parts] : [1, 1]
    const dx = way === 'left' ? -across : way === 'right' ? across : 0
    const dy = way === 'up' ? -down : way === 'down' ? down : 0
    project.run(moveCopies, { ...chosen(), dx, dy }, { merge: `nudge ${ids().join()}` })
    const [now] = selected()
    const first =
      ids().length === 1 && now ? copyNames(doc(), scene()).get(now.id) : whichCopies(doc(), selected())
    if (now) announce(`${first}, ${placeWords(scene(), now)}, ${wayWords(scene(), way)}`)
  }
  function raise(way: 1 | -1, large: boolean) {
    if (!free()) return
    project.run(
      moveCopies,
      { ...chosen(), dx: 0, dy: 0, dh: way * (large ? scene().view.tile.width : HEIGHT_STEP) },
      { merge: `raise ${ids().join()}` },
    )
    placeAgain(selected())
  }
  function remove() {
    const copies = selected()
    if (!free()) return
    const words = whichCopies(doc(), copies)
    project.run(deleteCopies, chosen())
    announce(`${words} deleted`)
  }
  function addCopies(copies: readonly CopyPlacement[], words: 'duplicate' | 'paste') {
    const { tile } = scene().view
    const made = copies.map((copy) => ({
      ...copy,
      ...{ id: newId('placement', random), x: copy.x + tile.width / 2, y: copy.y + tile.width / 2 },
    }))
    if (made.length === 0) return
    project.run(placeCopies, { scene: scene().id, copies: made, words })
    select(made.map(({ id }) => id))
    announce(`${whichCopies(doc(), made)} added`)
  }
  /** Rests each on the highest thing under it. */
  function putOnTop() {
    if (!free()) return
    const chosenIds = new Set(ids())
    const each = Object.fromEntries(
      selected().map((copy) => {
        const it = where(copy)
        const under = scene()
          .copies.filter((other) => !chosenIds.has(other.id) && other.layer === copy.layer)
          .map((other) => where(other).box)
          .filter((box) => overlaps(box, it.box) && box.z1 > box.z0)
        return [copy.id, { height: Math.max(0, ...under.map(({ z1 }) => z1), blocksUnder(it)) }]
      }),
    )
    project.run(changeCopies, { ...chosen(), what: 'height', each })
    placeAgain(selected())
  }
  function blocksUnder({ box, layer: on, view: plane }: Placed): number {
    const set = doc().tilesets.find(({ id }) => id === on.tiles?.tileset)
    if (!on.tiles || !set) return 0
    // An edge that only meets the next cell does not stand on it.
    const near = 0.001
    const a = cellAt(plane, { x: box.x0, y: box.y0 })
    const b = cellAt(plane, { x: Math.max(box.x0, box.x1 - near), y: Math.max(box.y0, box.y1 - near) })
    const tiles = on.tiles
    return Math.max(0, ...rectangleOf(a, b, tiles).map((cell) => topOf(tiles, set, cell)))
  }

  // ---- "Pick up", then click to drop: no dragging needed
  let carried: Doing | null = null
  function pickUp() {
    const [copy] = selected()
    if (!copy || !free()) return
    const it = where(copy)
    const { x, y } = toScreen(it.view, copy, copy.height ?? 0)
    carried = moving(copy, toPane({ x: x + it.shift.x, y: y + it.shift.y }, camera(), size()))
    state.set({ lifted: true })
    announce('Picked up. Click where it goes, or press Esc.')
  }
  function letGo(at: ScreenPoint | null, keys: Keys = { shift: false, alt: false }) {
    const held = carried
    carried = null
    state.set({ lifted: false })
    if (at) held?.end(at, keys)
    else held?.cancel()
  }

  // ---- The keyboard's cell
  function moveCursor(way: Way, large: boolean) {
    const { columns, rows } = gridOf(scene())
    const now = state.get().cursor ?? middleCell()
    if (large && !state.get().from) state.set({ from: now })
    if (!large) state.set({ from: null })
    const column = now.column + (way === 'right' ? 1 : way === 'left' ? -1 : 0)
    const row = now.row + (way === 'down' ? 1 : way === 'up' ? -1 : 0)
    const cursor = {
      ...{ column: Math.min(columns - 1, Math.max(0, column)), row: Math.min(rows - 1, Math.max(0, row)) },
    }
    state.set({ cursor })
    announce(cellWords(cursor))
  }
  const middleCell = (): Cell => {
    const { columns, rows } = gridOf(scene())
    const { viewSize } = doc()
    // A fixed layer lies on the screen of the game, whatever part of the scene we look at.
    const { column, row } = isGround(layer())
      ? cellOf({ x: size().width / 2, y: size().height / 2 })
      : cellAt(viewFor(scene(), layer()), { x: viewSize.width / 2, y: viewSize.height / 2 })
    return { column: Math.min(columns - 1, Math.max(0, column)), row: Math.min(rows - 1, Math.max(0, row)) }
  }
  /** Space paints one cell; Enter fills the rectangle pulled out with Shift and the arrows. */
  function applyCursor() {
    const { cursor, from } = state.get()
    const cell = cursor ?? middleCell()
    const on = layer()
    if (!canUse(on)) return
    state.set({ cursor: cell, from: null })
    const { tool, stamp, height, drop: falls } = tools.get()
    if (tool === 'dropper') return drop(cell)
    const cells = from ? rectangleOf(from, cell, gridOf(scene())) : tool === 'fill' ? regionAt(cell) : [cell]
    const thing = inHand()
    if (thing && tool !== 'eraser' && !isBlockTool(tool)) return addMany(thing, filler(thing)(cells))
    const set = tilesetForStroke()
    if (!set) return
    const to = { scene: scene().id, layer: on.id, tileset: set.id }
    if (tool === 'takeOff') {
      const top = (on.tiles?.blocks ?? []).filter(([c, r]) => c === cell.column && r === cell.row).at(-1)
      if (!top) return announce('There is no block there')
      project.run(takeOffBlock, { ...to, cell, at: top[2], drop: falls })
    } else if (tool === 'stack') {
      const tile = stamp.tiles.find((each) => each > 0) ?? 1
      project.run(stackBlocks, { ...to, cells, tile, ...(height > 0 ? { at: height } : {}) })
    } else project.run(paintTiles, { ...to, painted: tiled(cells, tool === 'eraser' ? ONE_EMPTY : stamp) })
    announce(cells.length === 1 ? cellWords(cell) : `${cells.length} squares changed`)
  }
  /** With a Thing in hand and no tile tool: puts one at the cursor. */
  function placeAtCursor() {
    const thing = inHand()
    if (thing) planAtCursor()?.(thing.id)
  }

  // ---- Placing a Thing that is still being made: where and on what is settled by the click, whatever is shown later
  type Plan = (thing: string) => void
  function plan(find: (to: Scene, thing: Thing, copy: CopyPlacement, on: Layer) => GroundPoint): Plan | null {
    const [chosen, now, raise] = [layer(), scene().id, raised()]
    const known = inHand()
    if (!canUse(known ? layerFor(scene(), known, chosen, random) : chosen)) return null
    const run = (id: string) => {
      const [from, thing] = [sceneIn(doc(), now), doc().things.find((each) => each.id === id)]
      if (!thing || !from?.layers.some((each) => each.id === chosen.id)) return
      const on = layerFor(from, thing, chosen, random)
      const [to, height] = [withLayer(from, on), isGround(on) ? raise : 0]
      const copy: CopyPlacement = {
        ...{ id: newId('placement', random), thing: id, layer: on.id, x: 0, y: 0 },
        ...(height > 0 ? { height } : {}),
      }
      const placing = { ...copy, ...kept(thing, on, find(to, thing, copy, on)) }
      // Another scene may be on the Stage by now, and then nothing is known of what is there.
      const ink = scene().id === now ? inkAt(thing, to, placing) : undefined
      project.run(placeCopies, { scene: now, copies: [placing], layer: on, ink })
      const [after, made] = [
        sceneIn(doc(), now),
        sceneIn(doc(), now)?.copies.find((each) => each.id === copy.id),
      ]
      if (after && made) announce(`${copyNames(doc(), after).get(copy.id)} added, ${placeWords(after, made)}`)
      sayIfOnTop(now, copy.id)
    }
    return (id) => {
      const thing = doc().things.find((each) => each.id === id)
      const first = thing && see(thing)
      if (first) void first.then(() => run(id))
      else run(id)
    }
  }
  /** Where the Thing in hand would stand if one clicked here: its frame in the pane. Null if a click places nothing. */
  function ghostAt(at: ScreenPoint, { alt }: Keys): Rect | null {
    const thing = inHand()
    if (!thing || doing || carried || tools.get().tool !== 'select') return null
    const on = layerFor(scene(), thing, layer(), random)
    if (shut(on)) return null
    const to = withLayer(scene(), on)
    const height = isGround(on) ? raised() : 0
    const copy: CopyPlacement = { id: '', thing: thing.id, layer: on.id, x: 0, y: 0, height }
    const point = onLayer(doc(), to, on, onPicture(at), height)
    const { x, y } = nearest(placed(doc(), to, copy, thing), point, boxesOf(on, new Set()), alt)
    const { frame } = placed(doc(), to, { ...copy, ...kept(thing, on, { x, y }) }, thing)
    const [a, b] = [
      toPane({ x: frame.x0, y: frame.y0 }, camera(), size()),
      toPane({ x: frame.x1, y: frame.y1 }, camera(), size()),
    ]
    return { x0: a.x, y0: a.y, x1: b.x, y1: b.y }
  }
  function planAt(at: ScreenPoint, { alt }: Keys): Plan | null {
    const p = onPicture(at)
    return plan((to, thing, copy, on) => {
      const others = to.id === scene().id ? boxesOf(on, new Set()) : []
      const point = onLayer(doc(), to, on, p, copy.height ?? 0)
      const place = snapped(placed(doc(), to, copy, thing), point, others, alt)
      quiet()
      return place
    })
  }
  function planAtCursor(): Plan | null {
    const cell = state.get().cursor ?? middleCell()
    const from = layer()
    const { x0, x1, y0, y1 } = cellBox(viewFor(scene(), from), cell.column, cell.row)
    state.set({ cursor: cell })
    return plan((to, _, __, on) => acrossLayers(doc(), to, { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, from, on))
  }

  return {
    ...{ state, scene, layer, camera, handles, copiesAt, cellOf, cellWords, tilesetInHand, inHand },
    ...{ paths, pluses, onPane, placed: where },
    ...{
      select,
      choose,
      step,
      behind,
      reveal,
      look,
      zoomTo,
      fitScene,
      arrive,
      resize,
      nudge,
      raise,
      remove,
      putOnTop,
      pickUp,
    },
    ...{ moveCursor, applyCursor, placeAtCursor, planAt, planAtCursor, middleCell },
    /** Opens the words of a Copy for typing in place. False: it has none. */
    write(id: string): boolean {
      const copy = scene().copies.find((each) => each.id === id)
      const on = copy && scene().layers.find((each) => each.id === copy.layer)
      if (!copy || !on || !thingOf(copy)?.text) return false
      if (canUse(on)) {
        select([id])
        writing.set({ copy: id })
      }
      return true
    },
    /** Is something in hand that a key or click acts on? */
    selectedIds: ids,
    /** Is the pointer in the middle of something? Then a second finger must not start another. */
    busy: () => doing !== null,
    down(at: ScreenPoint, keys: Keys, pan: boolean) {
      this.cancelDrag()
      state.set({ ghost: null })
      if (pan) doing = panning(at)
      else if (carried) return letGo(at, keys)
      else if (tools.get().tool === 'dropper') return drop(cellOf(at))
      else if (tools.get().tool !== 'select') doing = painting(at)
      else {
        const held = inHand()
        // Whoever clicks the Snail that is there means that one, and not a second one on top of it.
        const thing = held && copiesAt(at)[0]?.thing === held.id ? undefined : held
        doing = held ? null : holdPath(at)
        if (doing) {
          if (doing === idle) doing = null
          return
        }
        const [only] = selected()
        const handle = handleAt(at)
        if (thing) doing = placing(thing, at, keys)
        else if (handle && only) {
          if (free()) doing = shaping(only, handle.part, at)
        } else {
          // What is selected can be dragged from under something else.
          const pile = copiesAt(at)
          const top = pile.find(({ id }) => ids().includes(id) && !keys.shift) ?? pile[0]
          if (!top) {
            if (!keys.shift) select([])
            doing = pulling(at, keys.shift)
          } else if (keys.shift) choose(top, true)
          else {
            const already = ids().includes(top.id)
            if (!already) choose(top)
            const drag = moving(top, at)
            // A click on one of several keeps that one.
            const alone = already && ids().length > 1
            doing = {
              ...drag,
              end(to, last) {
                drag.end(to, last)
                if (alone && Math.hypot(to.x - at.x, to.y - at.y) < 3) choose(top)
              },
            }
          }
        }
      }
      if (doing === idle) doing = null
    },
    move(at: ScreenPoint, keys: Keys) {
      if (doing) doing.move(at, keys)
      else if (carried) carried.move(at, keys)
      pathMove(at, keys)
      const cell = cellOf(at)
      const now = state.get()
      state.set({
        at,
        ghost: ghostAt(at, keys),
        ...(same(cell, now.cell) ? {} : { cell }),
        hover:
          doing || carried || tools.get().tool !== 'select' || inHand() || now.onPath || pathing.get().drawing
            ? null
            : (copiesAt(at)[0]?.id ?? null),
      })
    },
    up(at: ScreenPoint, keys: Keys) {
      doing?.end(at, keys)
      doing = null
    },
    leave() {
      if (doing) return
      state.set({ hover: null, ghost: null, cell: null, onPath: false })
      pathing.set({ next: null })
    },
    cancelDrag() {
      doing?.cancel()
      doing = null
    },
    /** Esc: the innermost thing. False if there was nothing to finish. */
    escape(): boolean {
      const { selection } = view.get()
      if (doing) this.cancelDrag()
      else if (carried) letGo(null)
      else if (paths.finish()) return true
      else if (pathing.get().point !== null && paths.open()) pathing.set({ point: null })
      else if (state.get().from) state.set({ from: null })
      else if (tools.get().tool !== 'select') {
        tools.set({ tool: 'select' })
        state.set({ cursor: null })
        announce('Select')
      } else if (selection.kind !== 'nothing') {
        view.set({ selection: { kind: 'nothing' } })
        state.set({ cursor: null })
        announce('Nothing selected')
      } else return false
      return true
    },
    zoomStep: (way: 1 | -1) => zoomTo(nextZoom(camera().zoom, way, isPixel())),
    fitFrame: () => look(fit(startFrame(doc(), scene()), size())),
    /** Drops a Thing dragged from the strip. */
    dropThing(thing: Thing, at: ScreenPoint, keys: Keys) {
      const first = see(thing)
      const drop = () => placing(thing, at, keys, true).end(at, keys)
      if (first) void first.then(drop)
      else drop()
    },
    answer(add: boolean) {
      const { asking } = state.get()
      state.set({ asking: null })
      if (!add || !asking) return
      const { words, ...args } = asking
      project.run(placeCopies, { ...args, words: 'add' })
      announce(`${words} added`)
    },
    selectAll() {
      select(open().map(({ id }) => id))
      announce(`${ids().length} selected`)
    },
    selectEvery(thing: string) {
      select(open().flatMap((copy) => (copy.thing === thing ? copy.id : [])))
      announce(`${ids().length} selected`)
    },
    copy() {
      clipboard = selected()
      if (clipboard.length > 0) announce(`${whichCopies(doc(), clipboard)} on the clipboard`)
    },
    cut() {
      this.copy()
      remove()
    },
    paste() {
      const known = new Set(doc().things.map(({ id }) => id))
      const layers = new Set(scene().layers.map(({ id }) => id))
      if (!canUse(layer())) return
      const own = clipboard.filter(({ thing }) => known.has(thing))
      if (own.length === 0) return tell('There is nothing on the clipboard for this scene.')
      addCopies(
        own.map((each) => (layers.has(each.layer) ? each : { ...each, layer: layer().id })),
        'paste',
      )
    },
    duplicate() {
      if (free()) addCopies(selected(), 'duplicate')
    },
  }
}
const holds = (r: Rect, p: ScreenPoint) => p.x >= r.x0 && p.x < r.x1 && p.y >= r.y0 && p.y < r.y1
