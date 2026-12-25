// The canvas: the background, the scene, the bars round it, and what lies on top. Play and the Stage each have one.
import type { Colour } from '@knockabout/model'
import { Container, RenderTexture, Sprite, Texture } from 'pixi.js'
import type { ReadWorld } from '../../sim/core/world.ts'
import { sceneOf } from '../../sim/core/world.ts'
import { type ScreenPoint, type ViewSize, zoomOf } from '../../view/index.ts'
import type { Effects } from './effects.ts'
import { type ContextEvents, type Engine, startEngine } from './engine.ts'
import { enlargement } from './fit.ts'
import { createPainter, type Painter, type Showing } from './painter.ts'
import { createPictures, type PictureStore } from './pictures.ts'
import { createWords, type Words } from './words.ts'

export const colourOf = (colour: Colour): number => Number.parseInt(colour.slice(1), 16)

/** Where the view lies on the canvas, in device pixels. */
export interface Frame extends ViewSize {
  left: number
  top: number
  scale: number
}
export interface Screen {
  engine: Engine
  pictures: PictureStore
  words: Words
  painter: Painter
  /** Above everything and never shaken, in device pixels of the canvas. */
  top: Container
  resize(width: number, height: number): void
  /** `seen` is how much of the scene the view holds, in units. */
  show(
    world: ReadWorld,
    frame: Frame,
    seen: ViewSize,
    bars: Colour,
    how: Omit<Showing, 'world' | 'camera' | 'scale'> & { at: ScreenPoint },
  ): void
  /** Only bars. */
  blank(bars: Colour): void
  forget(): void
  destroy(): void
}

const LARGEST = 4096
const plain = () => new Sprite(Texture.WHITE)
const cover = (sprite: Sprite, x: number, y: number, width: number, height: number) => {
  sprite.position.set(x, y)
  sprite.scale.set(Math.max(0, width) / Texture.WHITE.width, Math.max(0, height) / Texture.WHITE.height)
}

export async function createScreen(
  canvas: HTMLCanvasElement,
  effects: Effects,
  options: { antialias: boolean },
  events: ContextEvents,
): Promise<Screen> {
  const engine = await startEngine(canvas, options, events)
  const { renderer } = engine
  const pictures = createPictures(engine)
  const words = createWords(engine)
  const painter = createPainter(engine, pictures, words, effects)
  const root = new Container()
  const background = plain()
  const scene = new Container()
  const bars = [plain(), plain(), plain(), plain()]
  const top = new Container()
  scene.addChild(painter.container)
  root.addChild(background, scene, ...bars, top)
  // For pixel projects: the view at its own size, then enlarged by a whole number.
  let small: { texture: RenderTexture; sprite: Sprite } | null = null
  let large: { texture: RenderTexture; sprite: Sprite } | null = null
  // Enlarging has a sprite of its own. One that was shown in the scene before is not drawn when it is then drawn by itself.
  const enlarging = new Container()
  const enlarged = new Sprite()
  enlarging.addChild(enlarged)
  const sized = (old: typeof small, width: number, height: number, scaleMode: 'nearest' | 'linear') => {
    if (old && old.texture.width === width && old.texture.height === height) return old
    const made = {
      texture: RenderTexture.create({ width, height, resolution: 1, scaleMode, autoGarbageCollect: false }),
      sprite: old?.sprite ?? new Sprite(),
    }
    made.sprite.texture = made.texture
    old?.texture.destroy(true)
    return made
  }
  const letGo = () => {
    for (const buffer of [small, large]) {
      buffer?.sprite.destroy()
      buffer?.texture.destroy(true)
    }
    small = null
    large = null
    enlarged.texture = Texture.EMPTY
  }

  const drawBars = (frame: Frame, colour: Colour) => {
    const { width, height } = renderer
    const [right, bottom] = [frame.left + frame.width, frame.top + frame.height]
    const [left, up, down, across] = bars as [Sprite, Sprite, Sprite, Sprite]
    cover(up, 0, 0, width, frame.top)
    cover(down, 0, bottom, width, height - bottom)
    cover(left, 0, 0, frame.left, height)
    cover(across, right, 0, width - right, height)
    for (const bar of bars) {
      bar.tint = colourOf(colour)
      bar.visible = true
    }
  }
  /**
   * Draws the scene by itself at one pixel for each unit, and leaves an enlarged picture of it in the root. If `fine`,
   * the scene is drawn enlarged already.
   */
  const drawPixels = (frame: Frame, seen: ViewSize, colour: Colour, fine: boolean) => {
    const { width, height } = seen
    const times = enlargement(frame.scale, seen)
    if (fine) {
      large = sized(large, width * times, height * times, 'linear')
      scene.removeChild(painter.container)
      painter.container.position.set(0, 0)
      renderer.render({
        container: painter.container,
        target: large.texture,
        clearColor: colour,
        clear: true,
      })
      return showPixels(large.sprite, frame, width)
    }
    small = sized(small, width, height, 'nearest')
    scene.removeChild(painter.container)
    painter.container.position.set(0, 0)
    renderer.render({ container: painter.container, target: small.texture, clearColor: colour, clear: true })
    let shown = small.sprite
    if (Math.abs(times - frame.scale) > 1e-6) {
      large = sized(large, width * times, height * times, 'linear')
      enlarged.texture = small.texture
      enlarged.scale.set(times)
      renderer.render({ container: enlarging, target: large.texture, clear: true })
      shown = large.sprite
    }
    showPixels(shown, frame, width)
  }
  const showPixels = (shown: Sprite, frame: Frame, width: number) => {
    scene.removeChildren()
    scene.addChild(shown)
    shown.position.set(frame.left, frame.top)
    shown.scale.set((width * frame.scale) / shown.texture.width)
  }

  return {
    engine,
    pictures,
    words,
    painter,
    top,
    resize(width, height) {
      if (renderer.width !== width || renderer.height !== height) renderer.resize(width, height, 1)
    },
    show(world, frame, seen, barColour, { at, ...how }) {
      const { background: colour } = sceneOf(world)
      const pixels =
        world.game.project.picture === 'pixel' &&
        frame.scale >= 1 &&
        Math.max(seen.width, seen.height) <= LARGEST
      // A picture pixel two or three pixels wide is still even. One of a pixel and a half is not, unless drawn finer.
      const fine = !sceneOf(world).layers.every(({ fixed, parallax }) =>
        Number.isInteger(fixed ? 1 : zoomOf(how.zoom, parallax)),
      )
      const scale = !pixels ? frame.scale : fine ? enlargement(frame.scale, seen) : 1
      painter.draw({ ...how, world, camera: { ...at, ...seen }, scale })
      drawBars(frame, barColour)
      // Where the view fills the canvas, clearing it in the colour of the scene costs less than painting it over.
      const isFull =
        frame.left <= 0 && frame.top <= 0 && frame.width >= renderer.width && frame.height >= renderer.height
      cover(background, frame.left, frame.top, frame.width, frame.height)
      background.tint = colourOf(colour)
      background.visible = !isFull
      scene.visible = true
      if (pixels) drawPixels(frame, seen, colour, fine)
      else {
        if (painter.container.parent !== scene) {
          scene.removeChildren()
          scene.addChild(painter.container)
        }
        painter.container.position.set(frame.left, frame.top)
      }
      renderer.render({ container: root, clear: true, clearColor: isFull ? colour : barColour })
      engine.tidy()
    },
    blank(barColour) {
      scene.visible = false
      background.visible = false
      for (const bar of bars) bar.visible = false
      renderer.render({ container: root, clear: true, clearColor: barColour })
    },
    forget() {
      letGo()
      painter.clear()
      pictures.forget()
      words.forget()
    },
    destroy() {
      letGo()
      painter.destroy()
      pictures.destroy()
      words.destroy()
      if (!root.destroyed) root.destroy({ children: true })
      enlarging.destroy({ children: true })
      engine.destroy()
    },
  }
}
