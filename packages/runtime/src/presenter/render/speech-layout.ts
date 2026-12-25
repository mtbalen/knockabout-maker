// Where everything in a speech box goes: spec 03 section 8, "Drawing" and "Size". Pure: the caller measures.
import type { Rect, ViewSize } from '../../view/index.ts'
import { type Line, wrapText } from './wrap.ts'

/** Sizes in a view 270 high. */
const BASE = { height: 270, margin: 8, padding: 8, text: 12, line: 16, name: 14, portrait: 48, row: 20 }
/** In CSS pixels. */
const LEAST = { text: 14, row: 24, touch: 44 }

export interface SpeechWords {
  speaker: string
  text: string
  /** '' where left out. */
  choices: readonly string[]
}
export interface SpeechPlace {
  view: ViewSize
  /** The whole canvas, in units from the view's top left, letterbox bars included. */
  room: Rect
  /** CSS pixels for each unit. 0 if it is not on a screen. */
  css: number
  touch: boolean
  /** What else is on the screen there, such as a stick and buttons, in units from the view's top left. */
  taken?: readonly Rect[]
}
/** Narrower than this part of the view, the box goes above what is beside it. */
const NARROW = 0.45
/** Between the box and what is beside it, in CSS pixels. */
const APART = 6
export type SpeechMeasure = (text: string, size: number, bold: boolean) => number
export interface SpeechLayout {
  box: Rect
  portrait: Rect
  name: { x: number; y: number; size: number }
  lines: { text: string; x: number; y: number }[]
  /** Size of the text, and the height of its lines. */
  size: number
  line: number
  /** Numbered from 1, as replies are. Those left out are missing. */
  choices: { number: number; rect: Rect; text: string; size: number }[]
  /** The first letter that does not fit at normal size. */
  stopsAt: number | null
}

/** How large the letters of a box are where there is room for them, in units. `css` is CSS pixels for each unit. */
export const letterSize = (view: ViewSize, css: number): number =>
  Math.max((BASE.text * view.height) / BASE.height, css > 0 ? LEAST.text / css : 0)

/** The box lies along the bottom of the view, between what is there already, and nothing it holds is covered. */
export function layoutSpeech(words: SpeechWords, place: SpeechPlace, measure: SpeechMeasure): SpeechLayout {
  const { view, room, css, taken = [] } = place
  const gap = css > 0 ? APART / css : 0
  const around = taken.map(({ x0, y0, x1, y1 }) => ({
    x0: x0 - gap,
    y0: y0 - gap,
    x1: x1 + gap,
    y1: y1 + gap,
  }))
  // What is under the view, as on a phone held upright, only keeps the box out of that bar.
  const under = around.filter(({ y0, y1 }) => (y0 + y1) / 2 >= view.height)
  const beside = around.filter((rect) => !under.includes(rect))
  const free = { ...room, x0: 0, x1: view.width, y1: Math.min(room.y1, ...under.map(({ y0 }) => y0)) }
  const within = (space: Rect) => layoutIn(words, { ...place, room: space }, measure)
  const covered = ({ box }: SpeechLayout) =>
    beside.filter(({ x0, y0, x1, y1 }) => x0 < box.x1 && x1 > box.x0 && y0 < box.y1 && y1 > box.y0)
  const plain = within(free)
  let layout = plain
  // A narrower box is a higher one, which may meet the next button.
  for (let tries = 0; tries <= beside.length; tries++) {
    const met = covered(layout)
    if (met.length === 0) return layout
    for (const { x0, x1 } of met) {
      if ((x0 + x1) / 2 < view.width / 2) free.x0 = Math.max(free.x0, x1)
      else free.x1 = Math.min(free.x1, x0)
    }
    if (free.x1 - free.x0 < NARROW * view.width) break
    layout = within(free)
  }
  const above = within({ ...room, x0: 0, x1: view.width, y1: Math.min(...beside.map(({ y0 }) => y0)) })
  return covered(above).length === 0 && above.stopsAt === null ? above : plain
}
/** `room` is what the box may use: from side to side always, and up and down where the view is too small. */
function layoutIn(words: SpeechWords, place: SpeechPlace, measure: SpeechMeasure): SpeechLayout {
  const { view, room, css, touch } = place
  const k = view.height / BASE.height
  const margin = BASE.margin * k
  const padding = BASE.padding * k
  const least = (px: number) => (css > 0 ? px / css : 0)
  const text = letterSize(view, css)
  const usualRow = Math.max(BASE.row * k, least(touch ? LEAST.touch : LEAST.row))
  const smallRow = Math.max(BASE.row * k, least(LEAST.row))
  const choices = words.choices.flatMap((choice, i) =>
    choice === '' ? [] : [{ number: i + 1, text: choice }],
  )

  const inView: Rect = {
    x0: Math.max(margin, room.x0),
    y0: margin,
    x1: Math.min(view.width - margin, room.x1),
    y1: Math.min(view.height, room.y1) - margin,
  }
  const inRoom: Rect = { ...inView, y0: room.y0 + margin, y1: room.y1 - margin }
  const x0 = inView.x0 + padding
  const x1 = inView.x1 - padding
  const portrait = BASE.portrait * k
  const textX = x0 + portrait + padding

  interface Try {
    size: number
    row: number
    columns: number
    within: Rect
  }
  const wrap = (size: number): Line[] =>
    words.text === ''
      ? []
      : wrapText(words.text, Math.max(size, x1 - textX), (part) => measure(part, size, false))
  const heights = ({ size, row, columns }: Try, count: number) => {
    const line = (size * BASE.line) / BASE.text
    const name = (size * BASE.name) / BASE.text
    const upper = Math.max(portrait, name + count * line)
    return { line, name, upper, all: 2 * padding + upper + Math.ceil(choices.length / columns) * row }
  }
  const first = { size: text, row: usualRow, columns: 1, within: inView }
  // In this order: two columns, the letterbox bars, smaller rows. Then the words shrink.
  const tries: Try[] = [first]
  if (choices.length > 1) tries.push({ ...first, columns: 2 })
  const columns = choices.length > 1 ? 2 : 1
  tries.push({ ...first, columns, within: inRoom }, { ...first, columns, within: inRoom, row: smallRow })
  const lines = wrap(text)
  const fits = (attempt: Try, count: number) =>
    heights(attempt, count).all <= attempt.within.y1 - attempt.within.y0 + 1e-6
  let use = tries.find((attempt) => fits(attempt, lines.length))
  let drawn = lines
  let stopsAt: number | null = null
  if (!use) {
    const last = tries.at(-1) as Try
    const { line, name } = heights(last, 0)
    const space =
      last.within.y1 - last.within.y0 - heights({ ...last }, 0).all + Math.max(portrait, name) - name
    stopsAt = lines[Math.max(0, Math.floor(space / line + 1e-6))]?.at ?? null
    let size = text
    do {
      size *= 0.94
      drawn = wrap(size)
      use = { ...last, size, row: Math.min(last.row, (size / text) * last.row) }
    } while (!fits(use, drawn.length) && size > text / 20)
  }

  const { size, row, within } = use
  const { line, name, upper, all } = heights(use, drawn.length)
  const box = { ...within, y0: within.y1 - all }
  const top = box.y0 + padding
  const under = top + upper
  const down = Math.ceil(choices.length / use.columns)
  const wide = (x1 - x0) / use.columns
  return {
    box,
    portrait: { x0, y0: top, x1: x0 + portrait, y1: top + portrait },
    name: { x: textX, y: top, size: name },
    lines: drawn.map(({ text: words }, i) => ({ text: words, x: textX, y: top + name + i * line })),
    size,
    line,
    choices: choices.map((choice, i) => {
      const column = Math.floor(i / down)
      const left = x0 + column * wide
      const y0 = under + (i % down) * row
      const rect = { x0: left, y0, x1: left + wide, y1: y0 + row }
      // The words are shrunk rather than cut.
      const space = wide - 2.5 * size
      const needs = measure(choice.text, size, false)
      return { ...choice, rect, size: needs > space ? (size * space) / needs : size }
    }),
    stopsAt,
  }
}
/** The choice under a point of the view. */
export const choiceAt = ({ choices }: SpeechLayout, { x, y }: { x: number; y: number }): number | null =>
  choices.find(({ rect: r }) => x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1)?.number ?? null
