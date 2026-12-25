// Every sentence a maker can see. For a twelve-year-old: what happened, where the work stands, what to do.
export const REFUSALS = {
  'not-ours': 'This is not a Knockabout game.',
  damaged: 'This file is damaged and cannot be opened. Nothing else has changed.',
  newer: 'This game was made with a newer Knockabout. Update, then open it again.',
  'too-big': 'This game is bigger than Knockabout can open safely. Nothing else has changed.',
  locked: 'This file is locked with a password. Knockabout games never are, so it was not opened.',
  unsafe: 'Something inside this file is not safe, so it was not opened. Nothing else has changed.',
  'cannot-save':
    'Something in this game is broken, so it could not be saved as a file. Undo your last change and try again.',
  'too-big-to-save':
    'This game is too big for one file. Take out some large pictures or long sounds, then save again.',
  'pack-damaged': 'The pack did not arrive in one piece. Try downloading it again.',
  'pack-newer': 'This needs a newer Knockabout. Update, then try again.',
  'pack-withdrawn': 'We no longer offer this pack.',
  'list-damaged': 'The list of packs could not be read. Try again later.',
} as const
export type RefusalCode = keyof typeof REFUSALS

export interface Refused {
  ok: false
  code: RefusalCode
  /** For the maker. */
  message: string
  /** For us, in a bug report. Never show it. */
  detail: string
}

/** Thrown inside this package and turned into `Refused` at its edge. */
export class Refusal extends Error {
  readonly code: RefusalCode
  constructor(code: RefusalCode, detail: string) {
    super(detail)
    this.code = code
  }
}
/** `otherwise` stands for anything unexpected and, if `keep` is given, for any code not in it. */
export function refused(error: unknown, otherwise: RefusalCode, keep?: readonly RefusalCode[]): Refused {
  const known = error instanceof Refusal && (keep?.includes(error.code) ?? true)
  const code = known ? error.code : otherwise
  const detail = error instanceof Refusal ? error.message : `unexpected: ${String(error)}`
  return { ok: false, code, message: REFUSALS[code], detail }
}

/** Names come from strangers' files, so they are cut short and lose anything that could garble a sentence. */
export function showName(name: string): string {
  const plain = name.replace(/[\p{C}\p{Z}]+/gu, ' ').trim()
  const letters = Array.from(plain)
  if (letters.length === 0) return 'Something without a name'
  return letters.length > 40 ? `${letters.slice(0, 39).join('')}…` : plain
}
