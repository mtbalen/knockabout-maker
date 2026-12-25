import type { Id } from '../document.ts'

export type FindingLevel = 'refuse' | 'repair' | 'unfinished' | 'warn'
export type FindingCode =
  // refuse
  | 'not-json'
  | 'no-format'
  | 'newer-format'
  | 'wrong-shape'
  | 'unknown-field'
  | 'over-limit'
  // Any level: there are more of this level than are listed.
  | 'more'
  // repair
  | 'duplicate-id'
  | 'out-of-range'
  | 'not-finite'
  | 'wrong-type'
  | 'no-scenes'
  | 'no-layers'
  | 'no-first-scene'
  | 'no-text-box'
  | 'two-movers'
  | 'two-of-a-trait'
  | 'missing-layer'
  | 'blocks-overlap'
  | 'bad-mirror'
  | 'too-many'
  // unfinished
  | 'gap'
  | 'unknown-word'
  | 'missing-reference'
  | 'bad-formula'
  | 'bad-parameter'
  | 'not-on-moment'
  | 'nested-too-deep'
  | 'otherwise-first'
  | 'nothing-new'
  | 'no-juice'
  // warn
  | 'bad-file-name'
  | 'bad-path'
  | 'bad-tiles'
  | 'red-flash'
  | 'no-touch-buttons'
  | 'faces-of-many'
  | 'no-pace'
  | 'no-sound'
  | 'dropped-pick'
  | 'two-moments'
  | 'otherwise-whole-rule'
  | 'first-of-many'
  | 'never-matches'
  | 'no-height-here'
  | 'rests-here'
  | 'look-does-not-fit'
  | 'look-of-one'
  | 'density-in-pixels'
  | 'uneven-tiles'
  | 'same-name'
  | 'no-licence-text'

export interface Finding {
  level: FindingLevel
  code: FindingCode
  /** Where in the document: ['scenes', 0, 'name']. Paths of repairs and later describe the returned project. */
  path: (string | number)[]
  /** Plain English. The editor may word it better from the code. */
  message: string
  /** The rule it leaves unfinished or warns about. */
  rule?: Id
  /** The condition or action, if one is to blame. */
  step?: Id
}

/** Names and words from the file are shortened in messages, so that a long one used often costs nothing. */
export const short = (text: unknown): string => {
  const all = String(text)
  return all.length > 60 ? `${all.slice(0, 59)}…` : all
}

export function showPath(path: readonly (string | number)[]): string {
  return path.reduce<string>((text, part) => {
    if (typeof part === 'number') return `${text}[${part}]`
    return text ? `${text}.${short(part)}` : short(part)
  }, '')
}

/** Findings kept for each level. Nobody reads more, and a hostile file could ask for millions. */
export const MAX_FINDINGS = 1_000
export type AddFinding = (finding: Finding) => void
export class Findings {
  readonly list: Finding[] = []
  /** Every rule left unfinished, those whose findings are not listed included. */
  readonly unfinished = new Set<Id>()
  readonly #counts = new Map<FindingLevel, number>()

  readonly add: AddFinding = (finding) => {
    const { level, rule } = finding
    if (level === 'unfinished' && rule) this.unfinished.add(rule)
    const count = (this.#counts.get(level) ?? 0) + 1
    this.#counts.set(level, count)
    if (count <= MAX_FINDINGS) this.list.push(finding)
    if (count === MAX_FINDINGS + 1) {
      const message = `There is more like this. These are the first ${MAX_FINDINGS}.`
      this.list.push({ level, code: 'more', path: [], message })
    }
  }
}
