// The speech box, drawn on a 2D canvas: spec 04 section 4.9 for its look.
import type { ProjectIndex, ThingId } from '@knockabout/model'
import type { SpeechContent, SpeechPicture } from '../../api.ts'
import type { ViewSize } from '../../view/index.ts'
import { drawingFor } from './frames.ts'
import { fillWords, type KeyFont, widthOf } from './key-caps.ts'
import { layoutSpeech, type SpeechLayout, type SpeechMeasure, type SpeechPlace } from './speech-layout.ts'
import { PLAIN_FONT } from './words.ts'

const BOX = '#14231e'
const WORDS = '#ffffff'
const CHOSEN = '#ffc23d'
type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

const fontOf = (size: number, bold: boolean) => `${bold ? '600 ' : ''}${size}px ${PLAIN_FONT}`
const howOf = (size: number, bold = false): KeyFont => ({ size, font: (at) => fontOf(at, bold) })
export function measureWith(pen: Pen): SpeechMeasure {
  return (text, size, bold) => {
    pen.font = fontOf(size, bold)
    return widthOf(pen, text, howOf(size, bold))
  }
}
export interface Portrait {
  image: ImageBitmap
  /** Drawn pixels keep their hard edges. */
  hard: boolean
  mirrored: boolean
}
/** `pen` must be scaled so that one of its units is one unit of the view. */
export function paintSpeech(
  pen: Pen,
  layout: SpeechLayout,
  { speaker, highlight }: Pick<SpeechContent, 'speaker' | 'highlight'>,
  portrait: Portrait | null,
): void {
  const { box, name, lines, size, line, choices } = layout
  const k = size / 12
  const round = (x: number, y: number, w: number, h: number, r: number) => {
    pen.beginPath()
    pen.roundRect(x, y, w, h, r)
  }
  round(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0, 4 * k)
  pen.fillStyle = BOX
  pen.fill()
  if (portrait) {
    const { x0, y0, x1, y1 } = layout.portrait
    const { image, hard, mirrored } = portrait
    const fit = Math.min((x1 - x0) / image.width, (y1 - y0) / image.height)
    const [w, h] = [image.width * fit, image.height * fit]
    pen.save()
    pen.translate((x0 + x1) / 2, (y0 + y1) / 2)
    if (mirrored) pen.scale(-1, 1)
    pen.imageSmoothingEnabled = !hard
    pen.imageSmoothingQuality = 'high'
    pen.drawImage(image, -w / 2, -h / 2, w, h)
    pen.restore()
  }
  pen.fillStyle = WORDS
  pen.textBaseline = 'middle'
  pen.textAlign = 'left'
  pen.font = fontOf(name.size * 0.9, true)
  pen.fillText(speaker, name.x, name.y + name.size / 2)
  pen.font = fontOf(size, false)
  for (const { text, x, y } of lines)
    fillWords(pen, text, { x, y: y + line / 2, middle: y + line / 2 }, howOf(size))
  for (const { number, rect, text, size: own } of choices) {
    const { x0, y0, x1, y1 } = rect
    const middle = (y0 + y1) / 2
    pen.fillStyle = WORDS
    pen.font = fontOf(own, false)
    fillWords(pen, text, { x: x0 + 1.75 * size, y: middle, middle }, howOf(own))
    if (number !== highlight) continue
    // An outline and a pointer, so that it does not depend on seeing colour.
    round(x0 + k, y0 + k, x1 - x0 - 2 * k, y1 - y0 - 2 * k, 3 * k)
    pen.strokeStyle = CHOSEN
    pen.lineWidth = 1.5 * k
    pen.stroke()
    pen.beginPath()
    pen.moveTo(x0 + 0.6 * size, middle - 0.35 * size)
    pen.lineTo(x0 + 1.2 * size, middle)
    pen.lineTo(x0 + 0.6 * size, middle + 0.35 * size)
    pen.fillStyle = CHOSEN
    pen.fill()
  }
}
export const wordsIn = ({ speaker, text, choices }: SpeechContent) => ({ speaker, text, choices })

/** The first frame of the speaker's first Look, turned towards the viewer if that is drawn. Null if there is none. */
export async function readPortrait(
  index: ProjectIndex,
  thing: ThingId | null,
  files: ReadonlyMap<string, Blob>,
): Promise<Portrait | null> {
  const look = thing === null ? undefined : index.things.get(thing)?.looks[0]
  if (!look) return null
  const front = Math.round(look.facings.length / 4) % Math.max(1, look.facings.length)
  const towards = look.facings[front]
  // Not drawn towards the viewer: the first that is drawn at all.
  const first = look.facings.findIndex((facing) => facing && 'frames' in facing && facing.frames.length > 0)
  const degrees = ((towards ? front : Math.max(0, first)) * 360) / look.facings.length
  const drawing = drawingFor(look, degrees)
  const frame = drawing?.frames[0]
  const file = frame && files.get(frame.image)
  if (!drawing || !frame || !file) return null
  try {
    const image = await createImageBitmap(file, frame.x, frame.y, frame.w, frame.h)
    const hard = index.project.picture === 'pixel' || (look.density ?? 1) === 1
    return { image, hard, mirrored: drawing.mirrored }
  } catch {
    return null
  }
}

/** Pixels for each unit in the editor's preview: the density of our own art, unless that is more than any screen. */
const PREVIEW = 4
const WIDEST = 2560
export async function drawSpeech(content: SpeechContent, view: ViewSize): Promise<SpeechPicture> {
  const k = Math.min(PREVIEW, WIDEST / Math.max(view.width, view.height))
  const canvas = new OffscreenCanvas(Math.round(view.width * k), Math.round(view.height * k))
  const pen = canvas.getContext('2d')
  if (!pen) throw new Error('This browser cannot draw off screen.')
  const place: SpeechPlace = {
    view,
    room: { x0: 0, y0: 0, x1: view.width, y1: view.height },
    css: 0,
    touch: false,
  }
  const layout = layoutSpeech(wordsIn(content), place, measureWith(pen))
  pen.scale(k, k)
  paintSpeech(pen, layout, content, null)
  return { picture: await createImageBitmap(canvas), stopsAt: layout.stopsAt }
}
