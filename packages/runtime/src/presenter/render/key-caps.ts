// Words with keys and buttons in them: key-names.ts marks what is one. A cap is as high as a line and in the colour of the
// words, so that it can be read wherever they can. Words without any are measured and drawn as they always were.
import { PAD_PLACES } from '../../key-names.ts'

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
const HAS_KEY = /[\uE000\uE001]/
const PARTS = /\uE000([^\uE000\uE001]*)\uE001/
/** Of the size of the letters. */
const CAP = { letters: 0.78, side: 0.32, high: 1.12, round: 0.22, line: 0.075, apart: 0.08 }
const PLACES: Readonly<Record<string, readonly [number, number]>> = {
  [PAD_PLACES.south]: [0, 1],
  [PAD_PLACES.east]: [1, 0],
  [PAD_PLACES.west]: [-1, 0],
  [PAD_PLACES.north]: [0, -1],
}

/** `size` is that of the letters. The pen has this font, and gets it back. */
export interface KeyFont {
  size: number
  font(size: number): string
}
/** Every second part, from the second on, is a key. */
const split = (text: string): string[] => text.split(PARTS).map((part) => part.replace(/[\uE000\uE001]/g, ''))
const capWidth = (pen: Pen, label: string, { size, font }: KeyFont): number => {
  if (Object.hasOwn(PLACES, label)) return size * CAP.high
  pen.font = font(size * CAP.letters)
  return Math.max(size * CAP.high, pen.measureText(label).width + 2 * CAP.side * size)
}
export function widthOf(pen: Pen, text: string, how: KeyFont): number {
  if (!HAS_KEY.test(text)) return pen.measureText(text).width
  const widths = split(text).map((part, i) => {
    if (i % 2 === 1) return capWidth(pen, part, how) + 2 * CAP.apart * how.size
    pen.font = how.font(how.size)
    return pen.measureText(part).width
  })
  pen.font = how.font(how.size)
  return widths.reduce((sum, width) => sum + width, 0)
}
/** As fillText() with the pen's own alignment. `middle` is the middle of the line, where a cap goes. */
export function fillWords(
  pen: Pen,
  text: string,
  { x, y, middle }: { x: number; y: number; middle: number },
  how: KeyFont,
): void {
  if (!HAS_KEY.test(text)) {
    pen.fillText(text, x, y)
    return
  }
  const { size, font } = how
  const { textAlign, textBaseline } = pen
  const whole = widthOf(pen, text, how)
  let at = textAlign === 'center' ? x - whole / 2 : textAlign === 'right' ? x - whole : x
  split(text).forEach((part, i) => {
    if (i % 2 === 0) {
      Object.assign(pen, { textAlign: 'left', textBaseline, font: font(size) })
      pen.fillText(part, at, y)
      at += pen.measureText(part).width
      return
    }
    const wide = capWidth(pen, part, how)
    drawCap(pen, part, { x: at + CAP.apart * size, middle, wide }, how)
    at += wide + 2 * CAP.apart * size
  })
  Object.assign(pen, { textAlign, textBaseline, font: font(size) })
}
function drawCap(
  pen: Pen,
  label: string,
  { x, middle, wide }: { x: number; middle: number; wide: number },
  { size, font }: KeyFont,
): void {
  const high = size * CAP.high
  const line = size * CAP.line
  pen.strokeStyle = pen.fillStyle
  pen.lineWidth = line
  const place = PLACES[label]
  if (place) {
    // Four round buttons, and the one that is meant is full.
    for (const [dx, dy] of Object.values(PLACES)) {
      pen.beginPath()
      pen.arc(x + wide / 2 + dx * size * 0.33, middle + dy * size * 0.33, size * 0.17, 0, 2 * Math.PI)
      if (dx === place[0] && dy === place[1]) pen.fill()
      pen.stroke()
    }
    return
  }
  pen.beginPath()
  pen.roundRect(x + line / 2, middle - high / 2 + line / 2, wide - line, high - line, size * CAP.round)
  pen.stroke()
  Object.assign(pen, { textAlign: 'center', textBaseline: 'middle', font: font(size * CAP.letters) })
  pen.fillText(label, x + wide / 2, middle + size * 0.03)
}
