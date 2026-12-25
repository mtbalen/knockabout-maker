// Breaking text into lines. Pure: the caller measures.
export type Measure = (text: string) => number
export interface Line {
  text: string
  /** Where it begins in the whole text. */
  at: number
}
/** Breaks at spaces, and inside a word only if the word alone is too wide. Keeps the maker's own line ends. */
export function wrapText(text: string, width: number, measure: Measure): Line[] {
  const lines: Line[] = []
  let start = 0
  for (const part of text.split('\n')) {
    wrapPart(part, start, width, measure, lines)
    start += part.length + 1
  }
  return lines
}
function wrapPart(part: string, start: number, width: number, measure: Measure, lines: Line[]): void {
  let from = 0
  while (from < part.length) {
    let to = fits(part, from, width, measure)
    if (to < part.length) {
      const space = part.lastIndexOf(' ', to)
      if (space > from) to = space
    }
    lines.push({ text: part.slice(from, to).trimEnd(), at: start + from })
    from = to
    // Spaces at a break belong to neither line.
    while (part[from] === ' ') from++
  }
  if (part.length === 0) lines.push({ text: '', at: start })
}
/** The end of the longest piece from `from` that fits. Always at least one letter, and never half of one. */
function fits(part: string, from: number, width: number, measure: Measure): number {
  if (measure(part.slice(from)) <= width) return part.length
  let low = from + 1
  let high = part.length
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (measure(part.slice(from, middle)) <= width) low = middle
    else high = middle - 1
  }
  const code = part.charCodeAt(low)
  if (code >= 0xdc00 && code <= 0xdfff) low += low - 1 > from ? -1 : 1
  return low
}
