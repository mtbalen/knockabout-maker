// C3: what the editor and the page inside the Play frame say to each other. Spec 06 section 8.
//
// The editor makes a MessageChannel and gives one end to the frame, once, with `GREETING`. After that, everything goes
// through the two ports. The editor asks, and each Ask has a number that its Answer repeats. The frame also tells
// things by itself. A game file may be hostile, so the editor believes nothing: every message from the frame goes
// through `readFromPlayer`, which copies what it knows and refuses the rest.
//
// New kinds may be added at the end of either list. Rewind's (07) come in M3.
import {
  type AssetId,
  ENDINGS,
  isAnyTrait,
  isId,
  isTraitType,
  type ProjectDoc,
  type RuleId,
  type SceneId,
  type ThingId,
  type ValueData,
} from '@knockabout/model'
import type { EndInfo, Gone, SavedValues, TraceStep } from '@knockabout/runtime'

/** Sent to the frame's window with one port. The frame takes the first, from its parent, and no other. */
export const GREETING = 'knockabout.play.1'

// ---- From the editor

export type AssetFile = [AssetId, Blob]
/** What can be asked, and what the answer holds. */
export interface Asks {
  /**
   * Once, before anything else. Files that are missing here are drawn as a checkerboard. `moment`: where somebody
   * stopped, as the frame told it, or null if there is none. The frame offers to go on there, and tells new ones. Left
   * out, it does neither.
   */
  load: {
    with: { project: ProjectDoc; files: AssetFile[]; moment?: string | null }
    gives: { ok: boolean; missing: AssetId[] }
  }
  /** From the scene's starting state. Used for the first start and for every restart. */
  start: { with: StartWith; gives: null }
  pause: { with: object; gives: null }
  resume: { with: object; gives: null }
  /** Only while paused. */
  step: { with: { count: number }; gives: null }
  /** A live edit: the whole new document, and only the files that are new. It takes effect at the next step. */
  edit: { with: { project: ProjectDoc; files: AssetFile[] }; gives: { ok: boolean; needsRestart: boolean } }
  /** The rule to explain. Its entry is in every report, also when it did not fire. Null: none. */
  explain: { with: { rule: RuleId | null }; gives: null }
  /** "Pause when this fires." It holds until it has happened once. Null: no longer. */
  pauseWhen: { with: { rule: RuleId | null }; gives: null }
}
export interface StartWith {
  /** Chosen by the editor. It comes back in what the frame tells, so that news of an older run can be dropped. */
  run: number
  scene: SceneId
  seed: number
  saved: SavedValues
  paused: boolean
}
export type AskName = keyof Asks
export type Ask = { [K in AskName]: { kind: 'ask'; n: number; ask: K } & Asks[K]['with'] }[AskName]
/** A report was dealt with, so the frame may send the next. A slow editor thus gets fewer, never a queue. */
export interface Seen {
  kind: 'seen'
  report: number
}
export type ToPlayer = Ask | Seen

// ---- From the frame

/** The page is there, and can be asked to load. */
export interface Ready {
  kind: 'ready'
}
export type Answer = { kind: 'answer'; n: number } & (
  | { ok: true; gives: unknown }
  | { ok: false; why: string }
)

/**
 * Why it paused. `runaway`: a rule reached a hard limit. `rule`: the one of `pauseWhen` fired. `slow`: its steps take
 * so long that the editor would suffer. `fault`: our own engine failed. `hidden`: it goes on by itself. `card`: the
 * frame asks whether to go on where somebody stopped.
 */
export type PauseReason = 'asked' | 'hidden' | 'runaway' | 'rule' | 'slow' | 'fault' | 'card'
export interface StateTold {
  kind: 'state'
  run: number
  running: boolean
  why: PauseReason | null
  rule: RuleId | null
  /** Of a runaway: `runaway.loops` and so on. */
  code: string | null
}
/** At most ten a second while running, and one after every pause and single step. */
export interface Report {
  kind: 'report'
  run: number
  report: number
  step: number
  scene: SceneId
  copies: number
  /** Project and scene Values by id. Long texts are cut. */
  values: Record<string, ValueData>
  /**
   * Every step since the last report, oldest first, for `createMarks().add()`. Only rules that fired, and the rule to
   * explain. `picked` is left empty. When there are too many steps, the oldest are missing.
   */
  trace: TraceStep[]
  /** Somebody whom the player steers has been out of the view for two seconds, and the view follows nobody. */
  lost: ThingId | null
  /** Problems since the last report, each once. */
  troubles: { code: string; rule: RuleId | null }[]
  /** All saved Values, if one has changed since the last report. The editor keeps them. */
  saved: SavedValues | null
}
export interface SoundTold {
  kind: 'sound'
  /** The browser waits for a click inside the frame. */
  blocked: boolean
}
/** Keys that the frame has and the editor wants. `out`: Escape. `stop`: Ctrl or Cmd+Enter. `again`: "Play again". */
export interface KeyTold {
  kind: 'key'
  key: 'out' | 'stop' | 'again'
}
/** The game has ended, with its words as in the panel. Null: a new run has begun since. A last Report comes too. */
export interface EndedTold {
  kind: 'ended'
  run: number
  end: EndInfo | null
}
/** Where somebody would go on, to be kept as it is. Null: there is nothing to go on with any more. */
export interface MomentTold {
  kind: 'moment'
  run: number
  text: string | null
}
export type FromPlayer = Ready | Answer | StateTold | Report | SoundTold | KeyTold | EndedTold | MomentTold

/** What an honest frame never passes. */
export const LIMITS = {
  /** Messages at once. */
  burst: 200,
  /** Messages in a second, for long. It reports ten times a second, and says little else unasked. */
  perSecond: 40,
  /** More that each question of ours allows: the answer, and the news that it brings. */
  perAsk: 5,
  /** What it takes from the burst to say again what it said last. An honest frame has no reason to. */
  noNews: 20,
  steps: 600,
  /** In all steps of one report. The frame leaves out the oldest steps. */
  entries: 20_000,
  troubles: 50,
  values: 20_000,
  /** Letters of a text in `values`, in why a rule did not run, and in how the game ended. */
  shown: 200,
  /** Letters of a saved text: the longest that a rule can make. */
  text: 10_000,
  savedLetters: 1_000_000,
  /** Letters of a moment. Our largest game has half of it. */
  moment: 1_000_000,
  missing: 20_000,
} as const

// ---- Reading what came from the frame

type Bag = Record<string, unknown>
class Refused extends Error {}
const refuse = (): never => {
  throw new Refused()
}
const bag = (from: unknown): Bag =>
  typeof from === 'object' && from !== null && !Array.isArray(from) ? (from as Bag) : refuse()
const list = (from: unknown, most: number): unknown[] =>
  Array.isArray(from) && from.length <= most ? from : refuse()
const whole = (from: unknown, least = 0): number =>
  Number.isSafeInteger(from) && (from as number) >= least ? (from as number) : refuse()
const yesNo = (from: unknown): boolean => (typeof from === 'boolean' ? from : refuse())
const words = (from: unknown, most: number): string =>
  typeof from === 'string' && from.length <= most ? from : refuse()
const one = <T extends string>(from: unknown, of: readonly T[]): T =>
  of.includes(from as T) ? (from as T) : refuse()
type Kind = Parameters<typeof isId>[1]
const id = (from: unknown, kind: Kind): string => {
  const text = words(from, 40)
  return isId(text, kind) ? text : refuse()
}
const orNull = <T>(from: unknown, read: (from: unknown) => T): T | null => (from === null ? null : read(from))
const code = (from: unknown): string => {
  const text = words(from, 40)
  return /^[a-zA-Z.]+$/.test(text) ? text : refuse()
}
const value = (from: unknown, letters: number): ValueData => {
  if (typeof from === 'number') return Number.isFinite(from) ? from : refuse()
  return typeof from === 'boolean' ? from : words(from, letters)
}
/** By name. No name can be `__proto__`, because each must have the form of an id, or of an argument. */
const table = (from: unknown, name: (key: string) => string, letters: number): Record<string, ValueData> => {
  const entries = Object.entries(bag(from))
  if (entries.length > LIMITS.values) refuse()
  return Object.fromEntries(entries.map(([key, held]) => [name(key), value(held, letters)]))
}
const valueId = (key: string) => id(key, 'value')
/** A fact about a condition: a gap of it, or how many Copies there are of what it names, `t_crab` or `t_crab~other`. */
const fact = (key: string) => {
  const [of = '', as, ...rest] = key.split('~')
  if (as === undefined && /^[a-zA-Z]{1,20}$/.test(of)) return key
  const isCopies = isId(of, 'thing') || isId(of, 'group') || (isAnyTrait(of) && isTraitType(of.slice(4)))
  return isCopies && [undefined, 'other', 'new'].includes(as) && rest.length === 0 ? key : refuse()
}
/** `t_star`, `t_star~other`: whom an action looked for. */
const who = (from: unknown) => {
  const key = words(from, 80)
  return /_/.test(key) ? fact(key) : refuse()
}
const rule = (from: unknown) => id(from, 'rule')

function readSaved(from: unknown): SavedValues {
  const saved = table(from, valueId, LIMITS.text)
  let letters = 0
  for (const held of Object.values(saved)) if (typeof held === 'string') letters += held.length
  return letters <= LIMITS.savedLetters ? saved : refuse()
}
function readTrace(from: unknown): TraceStep[] {
  let entries = 0
  let last = -1
  return list(from, LIMITS.steps).map((each) => {
    const { step, scene, rules, gone, anew } = bag(each)
    if (whole(step) <= last) refuse()
    last = step as number
    const read = list(rules, LIMITS.entries).map((entry) => {
      const { rule: which, fired, failed, nobody } = bag(entry)
      /** The rule itself, if no condition or action of it was to blame. */
      const partOf = (part: unknown) => (isId(words(part, 40), 'rule') ? (part as string) : id(part, 'step'))
      return {
        ...{ rule: rule(which), fired: yesNo(fired), picked: [] },
        failed: orNull(failed, (it) => {
          const { step: part, values, count } = bag(it)
          return { step: partOf(part), values: table(values, fact, LIMITS.shown), count: whole(count) }
        }),
        ...(nobody === undefined
          ? {}
          : {
              nobody: list(nobody, LIMITS.entries).map((each) => {
                const it = bag(each)
                entries++
                return { step: partOf(it.step), who: who(it.who), why: one(it.why, MISSED) }
              }),
            }),
      }
    })
    entries += read.length
    const went = gone === undefined ? [] : list(gone, LIMITS.entries).map(readGone)
    entries += went.length
    if (entries > LIMITS.entries) refuse()
    return {
      ...{ step: last, scene: id(scene, 'scene'), rules: read },
      ...(went.length > 0 ? { gone: went } : {}),
      ...(anew !== undefined && yesNo(anew) ? { anew: true as const } : {}),
    }
  })
}
function readGone(from: unknown): Gone {
  const { thing, why, rule: by, seconds } = bag(from)
  const gone = { thing: id(thing, 'thing'), why: one(why, ENDS) }
  if (gone.why === 'rule') return { ...gone, rule: rule(by) }
  if (gone.why !== 'time') return gone
  const lasted = value(seconds, 0)
  return typeof lasted === 'number' ? { ...gone, seconds: lasted } : refuse()
}
const ENDS = ['rule', 'time', 'solid', 'outside'] as const
const MISSED = ['none', 'gone', 'apart'] as const
const REASONS = [
  'asked',
  'hidden',
  'runaway',
  'rule',
  'slow',
  'fault',
  'card',
] as const satisfies PauseReason[]
const READERS: { [K in FromPlayer['kind']]: (from: Bag) => FromPlayer } = {
  ready: () => ({ kind: 'ready' }),
  answer: ({ n, ok, gives, why }) =>
    yesNo(ok)
      ? { kind: 'answer', n: whole(n, 1), ok: true, gives }
      : { kind: 'answer', n: whole(n, 1), ok: false, why: words(why, 500) },
  state: (from) => ({
    ...{ kind: 'state', run: whole(from.run), running: yesNo(from.running) },
    why: orNull(from.why, (it) => one(it, REASONS)),
    ...{ rule: orNull(from.rule, rule), code: orNull(from.code, code) },
  }),
  report: (from) => ({
    ...{ kind: 'report', run: whole(from.run), report: whole(from.report, 1), step: whole(from.step, -1) },
    ...{ scene: id(from.scene, 'scene'), copies: whole(from.copies) },
    values: table(from.values, valueId, LIMITS.shown),
    trace: readTrace(from.trace),
    lost: orNull(from.lost, (it) => id(it, 'thing')),
    troubles: list(from.troubles, LIMITS.troubles).map((each) => {
      const { code: what, rule: whose } = bag(each)
      return { code: code(what), rule: orNull(whose, rule) }
    }),
    saved: orNull(from.saved, readSaved),
  }),
  sound: ({ blocked }) => ({ kind: 'sound', blocked: yesNo(blocked) }),
  key: ({ key }) => ({ kind: 'key', key: one(key, ['out', 'stop', 'again']) }),
  moment: ({ run, text }) => ({
    ...{ kind: 'moment', run: whole(run) },
    text: orNull(text, (it) => words(it, LIMITS.moment)),
  }),
  ended: ({ run, end }) => ({
    ...{ kind: 'ended', run: whole(run) },
    end: orNull(end, (it) => {
      const { result, words: said, score } = bag(it)
      return {
        ...{ result: one(result, ENDINGS), words: words(said, LIMITS.shown) },
        score: orNull(score, (its) => {
          const { name, text } = bag(its)
          return { name: words(name, LIMITS.shown), text: words(text, LIMITS.shown) }
        }),
      }
    }),
  }),
}
/** Null: an honest frame would not have sent this, so stop the game. */
export function readFromPlayer(data: unknown): FromPlayer | null {
  try {
    const from = bag(data)
    const kind = one(from.kind, Object.keys(READERS) as FromPlayer['kind'][])
    return READERS[kind](from)
  } catch (fault) {
    if (fault instanceof Refused) return null
    throw fault
  }
}

const nothing = (from: unknown): null => (from === null ? null : refuse())
const GIVES: { [K in AskName]: (from: unknown) => Asks[K]['gives'] } = {
  load(from) {
    const { ok, missing } = bag(from)
    return { ok: yesNo(ok), missing: list(missing, LIMITS.missing).map((each) => id(each, 'asset')) }
  },
  edit(from) {
    const { ok, needsRestart } = bag(from)
    return { ok: yesNo(ok), needsRestart: yesNo(needsRestart) }
  },
  ...{ start: nothing, pause: nothing, resume: nothing, step: nothing, explain: nothing, pauseWhen: nothing },
}
/** What an answer to this question holds. Undefined: not that, so stop the game. */
export function readGives<K extends AskName>(ask: K, gives: unknown): Asks[K]['gives'] | undefined {
  try {
    return GIVES[ask](gives)
  } catch (fault) {
    if (fault instanceof Refused) return undefined
    throw fault
  }
}

// ---- Reading what came from the editor

const ASKS: { [K in AskName]: (from: Bag) => boolean } = {
  load: ({ project, files, moment }) =>
    isDocument(project) &&
    areFiles(files) &&
    (moment === undefined || moment === null || typeof moment === 'string'),
  start: ({ run, scene, seed, saved, paused }) =>
    [run, seed].every(Number.isSafeInteger) &&
    typeof scene === 'string' &&
    typeof saved === 'object' &&
    saved !== null &&
    typeof paused === 'boolean',
  ...{ pause: () => true, resume: () => true },
  step: ({ count }) => Number.isInteger(count) && (count as number) >= 1 && (count as number) <= 600,
  edit: ({ project, files }) => isDocument(project) && areFiles(files),
  explain: ({ rule: which }) => which === null || typeof which === 'string',
  pauseWhen: ({ rule: which }) => which === null || typeof which === 'string',
}
const isDocument = (from: unknown) => typeof from === 'object' && from !== null
const areFiles = (from: unknown) =>
  Array.isArray(from) &&
  from.every((each) => Array.isArray(each) && typeof each[0] === 'string' && each[1] instanceof Blob)
/** The editor is ours, so this only guards against our own mistakes. The runtime validates the document. */
export function readFromEditor(data: unknown): ToPlayer | null {
  if (typeof data !== 'object' || data === null) return null
  const from = data as Bag
  if (from.kind === 'seen') return Number.isSafeInteger(from.report) ? (from as unknown as Seen) : null
  if (from.kind !== 'ask' || !Number.isSafeInteger(from.n)) return null
  const check = Object.hasOwn(ASKS, String(from.ask)) ? ASKS[from.ask as AskName] : null
  return check?.(from) ? (from as unknown as Ask) : null
}
