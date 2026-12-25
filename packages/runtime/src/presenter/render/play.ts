// The picture of a running game.

import {
  type AssetId,
  indexProject,
  type ProjectDoc,
  type ProjectIndex,
  type SceneId,
} from '@knockabout/model'
import { CanvasSource, Sprite, Texture } from 'pixi.js'
import type { AssetSource, PlayerPreferences, SpeechContent } from '../../api.ts'
import { speechOf } from '../../inspect.ts'
import { type FillKeys, fillKeys } from '../../key-names.ts'
import { thingsUsed } from '../../scene-uses.ts'
import type { SpeechReply } from '../../sim/core/input.ts'
import { type ReadWorld, sceneOf } from '../../sim/core/world.ts'
import type { Rect, ScreenPoint } from '../../view/index.ts'
import { createEffects } from './effects.ts'
import { type Fit, fitView, toView } from './fit.ts'
import { createPace } from './pace.ts'
import type { Showing } from './painter.ts'
import { createScreen, type Screen } from './screen.ts'
import { measureWith, type Portrait, paintSpeech, readPortrait, wordsIn } from './speech.ts'
import { choiceAt, layoutSpeech, letterSize, type SpeechLayout } from './speech-layout.ts'
import { createSupply, type Supply } from './supply.ts'
import { cameraDrawn, closestZoom } from './zoom.ts'

/** What the picture must know of the player, and the world does not say. */
export interface PlayerView {
  /**
   * Outline the Copy whose Serial is `world.highlight`, if there is one. True only while a keyboard, a gamepad or the
   * controls on the screen are in use, not a pointer.
   */
  highlight: boolean
  /**
   * Milliseconds that the steps and the drawing took since the last call, while the game runs live. Left out: it does
   * not, so the time between two calls says nothing about the computer.
   */
  work?: number | undefined
  /** What the controls on the screen cover, in CSS pixels of the canvas. The speech box keeps clear of it. */
  covered?: readonly Rect[]
  /** What the player really presses, for words that name a control. Left out, the project's own keys. */
  names?: FillKeys
}
/** What the runtime needs from a picture of a running game. */
export interface GamePicture {
  /**
   * Decodes what the project uses. Gives back those that could not be found. Called again when a live edit takes
   * effect, perhaps before the last call has finished: keep what is already decoded, and the last call wins.
   * The pictures of the scene on show are made first. Before any, those of `first`, or of the project's first.
   */
  load(project: ProjectDoc, assets: AssetSource, first?: SceneId): Promise<AssetId[]>
  /**
   * `alpha` from 0 to 1: how far to blend from each Copy's `before` to now, and from cameraBefore to camera. Do not
   * blend where `snap` or `cameraSnap` is set. Never writes to the world.
   */
  draw(world: ReadWorld, alpha: number, player: PlayerView): void
  /** Once for each step played live: bursts, shakes and juice. Never after a restore or while fast-forwarding. */
  play(world: ReadWorld): void
  /** Instead of play() for each sixtieth of a second after the game has ended: what is still in the air settles. */
  rest(world: ReadWorld): void
  setPreferences(preferences: PlayerPreferences): void
  /** From CSS pixels of the canvas to pixels of the view, letterbox included. */
  toView(point: ScreenPoint): ScreenPoint
  /**
   * What a press here says to the speech box, at a point in CSS pixels of the canvas, bars included. It must come from
   * the layout last drawn, so that what is pressed is what was seen. A question: the number of the choice there. A
   * plain line: 'continue' anywhere on the box. Else null.
   */
  speechAt(point: ScreenPoint): SpeechReply | null
  destroy(): void
}

/** How many device pixels high letters stay, if they were as high before: spec 03 section 4. */
const LETTERS = 10

export function createGamePicture(canvas: HTMLCanvasElement): GamePicture {
  let screen: Screen | null = null
  let supply: Supply | null = null
  const effects = createEffects()
  let gone = false
  let loading = 0
  let project: ProjectDoc | null = null
  let last: { world: ReadWorld; alpha: number; player: PlayerView } | null = null
  let motion: PlayerPreferences['reducedMotion'] = 'device'
  let touch = false

  // ---- How large

  let css: { width: number; height: number } | null = null
  let fit: Fit | null = null
  let ratio = 0
  let part = 1
  let sized = ''
  let wiped = true
  const pace = createPace()
  const watcher = new ResizeObserver(() => {
    css = null
    redraw()
  })
  watcher.observe(canvas)
  const touched = (e: PointerEvent) => {
    touch = e.pointerType === 'touch'
  }
  canvas.addEventListener('pointerdown', touched)

  const measure = ({ viewSize }: ProjectDoc): Fit => {
    if (fit && css && ratio === devicePixelRatio && part === pace.part(least)) return fit
    // One that is not on the page yet has no size, so it gets that of the view.
    css =
      canvas.clientWidth > 0 ? { width: canvas.clientWidth, height: canvas.clientHeight } : { ...viewSize }
    // Browsers tell of a size when they first see a canvas, and an edit measures it again: only another one is news.
    const size = [css.width, css.height, devicePixelRatio].join()
    if (size !== sized) pace.reset()
    sized = size
    ratio = devicePixelRatio
    part = pace.part(least)
    fit = fitView(css, ratio, viewSize, part)
    if (canvas.width !== fit.width || canvas.height !== fit.height) {
      const laidOut = canvas.clientWidth
      wiped = true
      if (screen) screen.resize(fit.width, fit.height)
      else Object.assign(canvas, { width: fit.width, height: fit.height })
      // Without a size in its style, a canvas grows with its pixels. Then the size it had is written down.
      if (laidOut > 0 && canvas.clientWidth !== laidOut)
        Object.assign(canvas.style, { width: `${css.width}px`, height: `${css.height}px` })
    }
    // Pictures and letters are kept as fine as the screen, so nothing is made again when `part` changes.
    supply?.setScale(fit.scale / part)
    return fit
  }

  /** The least part of the full resolution at which every letter of this scene can still be read. */
  let least = 1
  let leastFor = ''
  let lettersOf: ProjectIndex | null = null
  const measureLetters = ({ scene, game: { index, project } }: ReadWorld) => {
    if (!css) return
    const whole = fitView(css, devicePixelRatio, project.viewSize)
    const doc = index.scenes.get(scene)
    const key = [scene, whole.scale].join()
    if (!doc || (key === leastFor && index === lettersOf)) return
    leastFor = key
    lettersOf = index
    const sizes = [letterSize(project.viewSize, whole.scale / whole.ratio)]
    for (const id of thingsUsed(index, doc)) {
      const text = index.things.get(id)?.text
      if (text) sizes.push(text.size)
    }
    // A pixel project keeps at least one device pixel for each of its own.
    const need = Math.max(project.picture === 'pixel' ? 1 : 0, LETTERS / Math.min(...sizes))
    least = Math.min(1, need / whole.scale)
  }

  // ---- The speech box

  let box: { key: string; sprite: Sprite; content: SpeechContent; layout: SpeechLayout } | null = null
  const portraits = new Map<string, Portrait | null | 'coming'>()
  const forgetPortraits = () => {
    for (const portrait of portraits.values())
      if (portrait !== null && portrait !== 'coming') portrait.image.close()
    portraits.clear()
  }
  const closeBox = () => {
    box?.sprite.texture.destroy(true)
    box?.sprite.destroy()
    box = null
  }
  const portraitOf = (index: ProjectIndex, thing: string | null): Portrait | null => {
    const files = supply?.files?.images
    if (thing === null || !files) return null
    const known = portraits.get(thing)
    if (known !== undefined) return known === 'coming' ? null : known
    portraits.set(thing, 'coming')
    readPortrait(index, thing, files).then(
      (portrait) => {
        if (portraits.get(thing) !== 'coming') return portrait?.image.close()
        portraits.set(thing, portrait)
        redraw()
      },
      () => portraits.set(thing, null),
    )
    return null
  }
  let plain: { project: ProjectDoc; names: FillKeys } | null = null
  const namesFor = (project: ProjectDoc): FillKeys => {
    if (last?.player.names) return last.player.names
    if (plain?.project !== project) plain = { project, names: fillKeys(project) }
    return plain.names
  }
  const drawBox = (world: ReadWorld, now: Screen, at: Fit) => {
    const said = speechOf(world)
    if (!said) return closeBox()
    const names = namesFor(world.game.project)
    const content = { ...said, text: names(said.text), choices: said.choices.map((each) => names(each)) }
    const { viewSize } = world.game.project
    const portrait = portraitOf(world.game.index, content.thing)
    const covered = last?.player.covered ?? []
    const key = JSON.stringify([content, at, touch, portrait !== null, covered])
    if (box?.key === key) return
    closeBox()
    const { scale, left, top, width, height } = at
    const sheet = document.createElement('canvas')
    const pen = sheet.getContext('2d') as CanvasRenderingContext2D
    const room = {
      x0: -left / scale,
      y0: -top / scale,
      x1: (width - left) / scale,
      y1: (height - top) / scale,
    }
    const taken = covered.map(({ x0, y0, x1, y1 }) => {
      const [from, to] = [toView(at, { x: x0, y: y0 }), toView(at, { x: x1, y: y1 })]
      return { x0: from.x, y0: from.y, x1: to.x, y1: to.y }
    })
    const place = { view: viewSize, room, css: scale / at.ratio, touch, taken }
    const layout = layoutSpeech(wordsIn(content), place, measureWith(pen))
    const [x0, y0] = [Math.floor(left + layout.box.x0 * scale), Math.floor(top + layout.box.y0 * scale)]
    sheet.width = Math.ceil(left + layout.box.x1 * scale) - x0
    sheet.height = Math.ceil(top + layout.box.y1 * scale) - y0
    pen.setTransform(scale, 0, 0, scale, left - x0, top - y0)
    paintSpeech(pen, layout, content, portrait)
    const source = new CanvasSource({ resource: sheet, scaleMode: 'linear', autoGarbageCollect: false })
    const sprite = new Sprite(new Texture({ source }))
    sprite.position.set(x0, y0)
    now.top.addChild(sprite)
    box = { key, sprite, content, layout }
  }

  // ---- Starting, and losing the graphics card

  const redraw = () => {
    if (last) show(last.world, last.alpha, last.player)
  }
  /**
   * There is something new to draw. Not for a world of the project before: drawing it would make the pictures of that project again. A
   * running game that was edited knows the project it is edited to.
   */
  const supplied = () => {
    const game = last?.world.game
    if (game && (game.project === project || game.latest?.project === project)) redraw()
  }
  const starting = createScreen(
    canvas,
    effects,
    { antialias: false },
    {
      lost() {},
      restored() {
        closeBox()
        screen?.forget()
        supply?.forget()
        redraw()
      },
    },
  ).then((made) => {
    if (gone) return made.destroy()
    screen = made
    supply = createSupply(made, supplied, closestZoom)
  })
  starting.catch(() => {}) // load() tells.

  const isReduced = () =>
    motion === 'on' || (motion === 'device' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  const showingOf = (world: ReadWorld, alpha: number, at: Fit) => {
    return {
      alpha,
      ...cameraDrawn(world, alpha, isReduced()),
      textScale: supply?.textScale ?? at.scale,
      shake: isReduced() ? { x: 0, y: 0 } : effects.shake(alpha),
      highlight: last?.player.highlight === true,
      names: namesFor(world.game.project),
    } satisfies Omit<Showing, 'world' | 'camera' | 'scale'> & { at: ScreenPoint }
  }
  const frameOf = ({ left, top, scale }: Fit, { viewSize: { width, height } }: ProjectDoc) => ({
    ...{ left, top, scale, width: width * scale, height: height * scale },
  })

  const show: GamePicture['draw'] = (world, alpha, player) => {
    last = { world, alpha, player }
    if (!screen || !supply || screen.engine.isLost()) return
    const doc = world.game.project
    measureLetters(world)
    const at = measure(doc)
    if (effects.jump(world)) fade(world, at, true)
    // A scene whose pictures are not ready yet leaves the old picture up, unless a new size has wiped it.
    if (!supply.ready(world.game.index, world.scene)) {
      if (wiped) screen.blank(doc.barColour)
      wiped = false
      return
    }
    wiped = false
    drawBox(world, screen, at)
    screen.show(world, frameOf(at, doc), doc.viewSize, doc.barColour, showingOf(world, alpha, at))
    supply.ahead(world.game.index, world.scene)
  }

  const picture: GamePicture = {
    async load(next, assets, first) {
      const mine = ++loading
      await starting
      if (!screen || !supply) return []
      effects.setView(next.viewSize.height)
      project = next
      css = null
      measure(next)
      if (!(await supply.read(next, assets))) return supply.files?.missing ?? []
      forgetPortraits()
      if (mine !== loading) return supply.files?.missing ?? []
      const index = indexProject(next)
      const wanted = last?.world.scene ?? first
      const scene: SceneId = wanted && index.scenes.has(wanted) ? wanted : next.firstScene
      const bad = await supply.make(index, scene)
      return [...new Set([...(supply.files?.missing ?? []), ...bad])]
    },
    draw(world, alpha, player) {
      const isNew = last?.world.scene !== world.scene
      pace.picture(performance.now(), isNew ? null : (player.work ?? null), least)
      show(world, alpha, player)
    },
    play(world) {
      effects.play(world, isReduced())
      if (screen && project) fade(world, measure(world.game.project))
    },
    rest(world) {
      effects.rest()
      if (screen && project) fade(world, measure(world.game.project))
    },
    setPreferences({ reducedMotion }) {
      motion = reducedMotion
      redraw()
    },
    toView(point) {
      if (fit) return toView(fit, point)
      return point
    },
    speechAt(point) {
      if (!box || !fit) return null
      const { content, layout } = box
      const at = toView(fit, point)
      const { x0, y0, x1, y1 } = layout.box
      if (content.choices.length > 0) {
        const choice = choiceAt(layout, at) as 1 | 2 | 3 | 4 | null
        return choice && { box: content.box, reply: choice }
      }
      const on = at.x >= x0 && at.x < x1 && at.y >= y0 && at.y < y1
      return on ? { box: content.box, reply: 'continue' } : null
    },
    destroy() {
      if (gone) return
      gone = true
      last = null
      watcher.disconnect()
      canvas.removeEventListener('pointerdown', touched)
      closeBox()
      forgetPortraits()
      supply?.destroy()
      screen?.destroy()
      screen = null
    },
  }
  /** Works out this step's order, and from it what scenery fades. */
  const fade = (world: ReadWorld, at: Fit, atOnce = false) => {
    const { view } = sceneOf(world)
    if (view.kind === 'flat' || !screen) return
    const { at: middle, ...how } = showingOf(world, 1, at)
    const camera = { ...middle, ...world.game.project.viewSize }
    effects.fade(view, screen.painter.plan({ ...how, world, camera, scale: at.scale }), atOnce)
  }
  return picture
}
