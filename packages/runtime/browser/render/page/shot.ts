// Draws a world and reads the pixels back.
import type { ProjectDoc } from '@knockabout/model'
import type { AssetSource, PlayerPreferences } from '../../../src/api.ts'
import { createGamePicture, type GamePicture } from '../../../src/presenter/render/index.ts'
import { noInput } from '../../../src/sim/core/input.ts'
import { newGame, newWorld, standardPhases, stepWorld } from '../../../src/sim/core/step.ts'
import type { CopyState, World } from '../../../src/sim/core/world.ts'
import { sourceOf } from './art.ts'

export type Rgb = [number, number, number]
export interface Shot {
  width: number
  height: number
  at(x: number, y: number): Rgb
  data: Uint8ClampedArray
}
/** What is on a canvas now. Call it in the same task as the drawing. */
export function read(canvas: HTMLCanvasElement): Shot {
  const copy = document.createElement('canvas')
  Object.assign(copy, { width: canvas.width, height: canvas.height })
  const pen = copy.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
  pen.drawImage(canvas, 0, 0)
  const { width, height } = canvas
  const { data } = pen.getImageData(0, 0, width, height)
  return {
    width,
    height,
    data,
    at: (x, y) => {
      const i = (Math.floor(y) * width + Math.floor(x)) * 4
      return [data[i] ?? -1, data[i + 1] ?? -1, data[i + 2] ?? -1]
    },
  }
}
export function newCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.style.cssText = `display:block;width:${width}px;height:${height}px`
  document.body.append(canvas)
  return canvas
}
export function worldOf(doc: ProjectDoc): World {
  const world = newWorld(newGame(doc), { seed: 1 })
  // Only the core's own phases, so that nothing moves by itself.
  stepWorld(world, noInput(), corePhases)
  return world
}
const CORE = ['changeScene', 'beginStep', 'takeInput', 'dropRemoved', 'fadeGhosts', 'markOnScreen']
export const corePhases = standardPhases().filter(({ name }) => CORE.includes(name))

export interface Game {
  canvas: HTMLCanvasElement
  picture: GamePicture
  world: World
  missing: string[]
  /** The Copy placed with this id. */
  copy(id: string): CopyState
  /** `change` puts cues in the world that this step gave. */
  step(count?: number, change?: (world: World) => void): void
  draw(alpha?: number, highlight?: boolean): Shot
  prefer(motion: PlayerPreferences['reducedMotion']): void
  end(): void
}
const open = new Set<() => void>()
/** A scene on a canvas of this many CSS pixels, one unit to a pixel unless the size says otherwise. */
export async function play(
  doc: ProjectDoc,
  files: Record<string, Blob> | AssetSource,
  { width = doc.viewSize.width, height = doc.viewSize.height } = {},
): Promise<Game> {
  const canvas = newCanvas(width, height)
  const picture = createGamePicture(canvas)
  const assets =
    'get' in files && typeof files.get === 'function'
      ? (files as AssetSource)
      : sourceOf(files as Record<string, Blob>)
  const missing = await picture.load(doc, assets)
  const game: Game = {
    ...{ canvas, picture, missing },
    world: worldOf(doc),
    copy: (id) => game.world.copies.find(({ placement }) => placement === id) as CopyState,
    step(count = 1, change) {
      for (let i = 0; i < count; i++) {
        stepWorld(game.world, noInput(), corePhases)
        change?.(game.world)
        picture.play(game.world)
      }
    },
    draw(alpha = 1, highlight = true) {
      picture.draw(game.world, alpha, { highlight })
      return read(canvas)
    },
    prefer: (reducedMotion) =>
      picture.setPreferences({
        ...{ reducedMotion, keys: {}, swapGamepads: false },
        volume: { master: 1, music: 1, effects: 1 },
      }),
    end() {
      open.delete(game.end)
      picture.destroy()
      canvas.remove()
    },
  }
  open.add(game.end)
  picture.play(game.world)
  return game
}
/** Browsers allow few WebGL contexts at once. */
export function endAll(): void {
  for (const end of [...open]) end()
}

// ---- Saying what is wrong

export const RED: Rgb = [255, 0, 0]
export const GREEN: Rgb = [0, 200, 0]
export const BLUE: Rgb = [0, 0, 255]
export const WHITE: Rgb = [255, 255, 255]
export const BLACK: Rgb = [0, 0, 0]
/** The background of the tests: unlike any other colour in them. */
export const BACK: Rgb = [32, 64, 96]
export const css = ([r, g, b]: Rgb): string =>
  `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`
export const far = (a: Rgb, b: Rgb): number =>
  Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]))

export function is(what: string, got: unknown, wanted: unknown): void {
  const [a, b] = [JSON.stringify(got), JSON.stringify(wanted)]
  if (a !== b) throw new Error(`${what}: ${a}, not ${b}`)
}
export function near(what: string, got: number, wanted: number, by: number): void {
  if (!(Math.abs(got - wanted) <= by)) throw new Error(`${what}: ${got}, not ${wanted} within ${by}`)
}
export function ok(what: string, yes: boolean): void {
  if (!yes) throw new Error(what)
}
/** The colour of one pixel, given in pixels of the canvas. */
export function shows(shot: Shot, x: number, y: number, colour: Rgb, what = '', by = 3): void {
  const got = shot.at(x, y)
  if (far(got, colour) > by) throw new Error(`${what} at ${x}, ${y}: ${css(got)}, not ${css(colour)}`)
}
/** The smallest rectangle holding every pixel near a colour, or null. */
export function bounds(shot: Shot, colour: Rgb, by = 60): [number, number, number, number] | null {
  let [x0, y0, x1, y1] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, -1, -1]
  for (let y = 0; y < shot.height; y++) {
    for (let x = 0; x < shot.width; x++) {
      if (far(shot.at(x, y), colour) > by) continue
      x0 = Math.min(x0, x)
      y0 = Math.min(y0, y)
      x1 = Math.max(x1, x + 1)
      y1 = Math.max(y1, y + 1)
    }
  }
  return x1 < 0 ? null : [x0, y0, x1, y1]
}
export const count = (shot: Shot, colour: Rgb, by = 60): number => {
  let n = 0
  for (let y = 0; y < shot.height; y++)
    for (let x = 0; x < shot.width; x++) if (far(shot.at(x, y), colour) <= by) n++
  return n
}
export const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
