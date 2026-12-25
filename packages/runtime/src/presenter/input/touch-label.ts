// The words on a round button: as large as they fit, on one line or two. No DOM: the width of words is asked for.

/** The width of some words, in CSS pixels, at this size of letter. */
export type Measure = (words: string, size: number) => number
export interface FittedLabel {
  lines: string[]
  /** Of the letters, in CSS pixels. */
  size: number
}
const LARGEST = 22
/** Smaller cannot be read on a phone at arm's length. */
export const SMALLEST = 12
export const LINE = 1.15
/** The ring that is drawn, and a little air. */
const EDGE = 5

/** The words that one line and two lines can hold. Two are broken at the space that leaves them most alike. */
function ways(label: string, width: (words: string) => number): string[][] {
  const words = label.split(' ')
  const pairs = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
  const longest = (lines: string[]) => Math.max(...lines.map(width))
  const best = pairs.sort((a, b) => longest(a) - longest(b))[0]
  return best ? [[label], best] : [[label]]
}
/** How wide lines may be in the circle: the outer corners of the first and the last must be inside it. */
const roomFor = (count: number, size: number, r: number) =>
  2 * Math.sqrt(Math.max(0, (r - EDGE) ** 2 - ((count * size * LINE) / 2) ** 2))

export function fitLabel(name: string, r: number, measure: Measure): FittedLabel {
  const label = name.trim().replace(/\s+/g, ' ')
  for (let size = LARGEST; size >= SMALLEST; size--) {
    const width = (words: string) => measure(words, size)
    const fits = (lines: string[]) => lines.every((line) => width(line) <= roomFor(lines.length, size, r))
    const lines = ways(label, width).find(fits)
    if (lines) return { lines, size }
  }
  // Too long at any size: as much of the beginning as fits. Whole letters, not halves of a pair.
  const letters = [...label]
  while (letters.length > 1) {
    letters.pop()
    const cut = `${letters.join('').trimEnd()}…`
    if (measure(cut, SMALLEST) <= roomFor(1, SMALLEST, r)) return { lines: [cut], size: SMALLEST }
  }
  return { lines: [label.slice(0, 1)], size: SMALLEST }
}
