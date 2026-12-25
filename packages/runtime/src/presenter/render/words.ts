// Text, drawn at the resolution of the screen: spec 03 section 4. Each different text is one small texture.
import type { AssetId, Thing } from '@knockabout/model'
import { CanvasSource, Texture } from 'pixi.js'
import type { Engine } from './engine.ts'
import { fillWords, type KeyFont, widthOf } from './key-caps.ts'
import type { Piece } from './pictures.ts'
import { wrapText } from './wrap.ts'

export const PLAIN_FONT = 'system-ui, "Segoe UI", Roboto, sans-serif'
const LINE = 1.25
const LARGEST = 4096
/** Pictures of text not shown for this many drawings are dropped. */
const KEEP = 30

type Style = NonNullable<Thing['text']>
export interface Words {
  /**
   * The words in their box, as a piece measured from the middle of the box. `density` is pixels for each unit. `hard`
   * leaves out softened edges, for pixel projects.
   */
  piece(style: Style, text: string, density: number, hard: boolean): Piece | null
  /** The CSS name of a font of the project, or of the plain one. */
  family(font: AssetId | undefined): string
  /** Loads the fonts of a project. Gives back those that could not be read. */
  setFonts(files: ReadonlyMap<AssetId, Blob>): Promise<AssetId[]>
  /** Call once for each drawing. */
  tidy(): void
  forget(): void
  destroy(): void
}

let fonts = 0
export function createWords(engine: Engine): Words {
  const loaded = new Map<AssetId, { file: Blob; face: FontFace }>()
  const made = new Map<string, { piece: Piece; used: number }>()
  let drawing = 0
  const probe = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D
  const drop = (key: string) => {
    made.get(key)?.piece.texture.destroy(true)
    made.delete(key)
  }
  const make = (style: Style, text: string, density: number, hard: boolean): Piece | null => {
    const { size, colour, align, width, height } = style
    const family = words.family(style.font)
    const how: KeyFont = { size, font: (at) => `${at}px ${family}` }
    const font = how.font(size)
    probe.font = font
    const lines = wrapText(text, width, (part) => widthOf(probe, part, how))
    const widest = Math.max(width, ...lines.map((line) => widthOf(probe, line.text, how)))
    const tall = lines.length * size * LINE
    // In the middle of the box. If there are too many lines, they start at its top and run out below.
    const top = tall <= height ? (height - tall) / 2 : 0
    const around = Math.ceil(size * 0.4)
    const [w, h] = [widest + 2 * around, Math.max(height, tall) + 2 * around]
    const k = Math.min(density, (LARGEST - 1) / Math.max(w, h))
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(w * k)
    canvas.height = Math.ceil(h * k)
    const pen = canvas.getContext('2d')
    if (!pen) return null
    pen.scale(k, k)
    pen.font = font
    pen.fillStyle = colour
    pen.textBaseline = 'alphabetic'
    // The box is centred on the canvas from side to side, so long lines run out on both sides alike.
    const left = (w - width) / 2
    pen.textAlign = align === 'centre' ? 'center' : align
    const x = left + (align === 'left' ? 0 : align === 'right' ? width : width / 2)
    const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = pen.measureText('x')
    lines.forEach((line, i) => {
      const high = around + top + i * size * LINE
      const exact = high + (size * LINE + up - down) / 2
      const y = hard ? Math.round(exact) : Math.round(exact * k) / k
      fillWords(pen, line.text, { x, y, middle: high + (size * LINE) / 2 }, how)
    })
    if (hard) harden(pen, canvas)
    const source = new CanvasSource({
      resource: canvas,
      scaleMode: hard ? 'nearest' : 'linear',
      autoGarbageCollect: false,
    })
    engine.renderer.texture.initSource(source)
    const [wide, high] = [canvas.width / k, canvas.height / k]
    canvas.width = 0
    const [x0, y0] = [-width / 2 - left, -height / 2 - around]
    return {
      texture: new Texture({ source }),
      x0,
      y0,
      x1: x0 + wide,
      y1: y0 + high,
      width: wide,
      height: high,
    }
  }
  const words: Words = {
    piece(style, text, density, hard) {
      if (text === '' || !(density > 0)) return null
      const { font, size, colour, align, width, height } = style
      const key = [font, size, colour, align, width, height, density, hard, text].join('|')
      let found = made.get(key)
      if (!found) {
        const piece = make(style, text, density, hard)
        if (!piece) return null
        found = { piece, used: drawing }
        made.set(key, found)
      }
      found.used = drawing
      return found.piece
    },
    family(font) {
      const mine = font === undefined ? undefined : loaded.get(font)
      return mine ? `"${mine.face.family}", ${PLAIN_FONT}` : PLAIN_FONT
    },
    async setFonts(files) {
      const bad: AssetId[] = []
      await Promise.all(
        [...files].map(async ([id, file]) => {
          if (loaded.get(id)?.file === file) return
          try {
            const face = new FontFace(`knockabout-${++fonts}`, await file.arrayBuffer())
            await face.load()
            const old = loaded.get(id)
            if (old) document.fonts.delete(old.face)
            document.fonts.add(face)
            loaded.set(id, { file, face })
          } catch {
            bad.push(id)
          }
        }),
      )
      words.forget() // Text drawn before its font arrived used another.
      return bad
    },
    tidy() {
      drawing++
      for (const [key, { used }] of made) if (drawing - used > KEEP) drop(key)
    },
    forget() {
      for (const key of [...made.keys()]) drop(key)
    },
    destroy() {
      words.forget()
      for (const { face } of loaded.values()) document.fonts.delete(face)
      loaded.clear()
    },
  }
  return words
}
/** Every pixel is either drawn or not. */
function harden(pen: CanvasRenderingContext2D, { width, height }: HTMLCanvasElement): void {
  const picture = pen.getImageData(0, 0, width, height)
  for (let i = 3; i < picture.data.length; i += 4)
    picture.data[i] = (picture.data[i] as number) >= 128 ? 255 : 0
  pen.putImageData(picture, 0, 0)
}
