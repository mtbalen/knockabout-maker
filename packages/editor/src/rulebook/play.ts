// What Play and Rewind tell the Rulebook: which rules fired, and why one did not. The play folder fills a PlayMarks
// from the runtime's trace; the rows subscribe one by one, so that sixty steps a second do not redraw 200 rules.
import {
  type Condition,
  isGroupId,
  type ProjectDoc,
  parseFormula,
  type RuleId,
  type SceneId,
  thingsIn,
  type ValueData,
} from '@knockabout/model'
import type { Gone, Nobody, TraceStep } from '@knockabout/runtime'
import { copiesName, oneName, pluralName } from './names.ts'
import { bookOf, conditionsOf, findRow, locate, numbersIn, type Row } from './rule-edits.ts'
import { describeStepPlain, held, isThingRef, isValueRef, type Reading, type RuleText } from './sentence.ts'
import { takenFirst, tookWords } from './taken.ts'
import { counted, listWords } from './words.ts'

export interface RuleMark {
  /** While playing: it ran in the last half second. Otherwise: it ran in the very step that is shown. */
  now: boolean
  /** Whole seconds since it last ran. Null: it has not run. */
  ago: number | null
  times: number
  /** Only for the rule that was asked about. Once it has run in this Play: how things are now, if that says anything. */
  why: string | null
  /** Its actions that found nobody when it last ran. Null: each found somebody. */
  nobody?: readonly Nobody[] | null
  /** "Waiting for an answer to Toll" */
  waiting?: string
}
export type PlayPhase = 'playing' | 'paused' | 'rewound'
export interface PlayMarks {
  /** Null: nothing is being played, and `mark` says what the last run did. */
  phase(): PlayPhase | null
  /** The same object until it changes. */
  mark(rule: RuleId): RuleMark | undefined
  /** The scene the game is in, once it has taken a step. */
  scene?(): SceneId | null
  subscribe(changed: () => void): () => void
  /** The rule to explain: the one that is open or has focus. Null: none. */
  ask(rule: RuleId | null): void
}

const STEPS = 60
/** A batch holds several steps, and a touch fires in only one of them. So the bar outlasts it: 04 section 5. */
const LIT = 30
/** Turns traces into marks. Give it each batch from `readTrace`. */
export function createMarks(reading: () => Reading): PlayMarks & {
  add(steps: readonly TraceStep[]): void
  setPhase(phase: PlayPhase | null): void
  clear(): void
  asked(): RuleId | null
} {
  const listeners = new Set<() => void>()
  const marks = new Map<RuleId, RuleMark>()
  const last = new Map<RuleId, number>()
  /** Why the last Copy of a Thing went, and in which step. */
  const went = new Map<string, { step: number; gone: Gone }>()
  let phase: PlayPhase | null = null
  let asked: RuleId | null = null
  let shown = 0
  let scene: SceneId | null = null
  const tell = () => {
    for (const listener of listeners) listener()
  }
  const put = (rule: RuleId, change: Partial<RuleMark>) => {
    const was = marks.get(rule) ?? { now: false, ago: null, times: 0, why: null }
    const next = { ...was, ...change }
    if ((Object.keys(next) as (keyof RuleMark)[]).some((key) => next[key] !== was[key])) marks.set(rule, next)
  }
  const date = () => {
    for (const [rule, step] of last) {
      const since = shown - step
      put(rule, { now: phase === 'playing' ? since < LIT : since === 0, ago: Math.floor(since / STEPS) })
    }
  }
  /** The rule above that removed what this one needs, if it was seen to run. */
  const tookFrom = (rule: RuleId): string | null => {
    const { project, index } = reading()
    const { items } = locateBook(project, rule)
    const taken = takenFirst(index, items, (id) => id !== rule && !last.has(id)).get(rule)
    return taken ? tookWords(index, items, taken, last.get(taken.by) === shown) : null
  }
  /** For a Thing or Group of which there are none. */
  const wentWhy = (rule: RuleId, ref: string): string => {
    const { index, project } = reading()
    const all = thingsIn(index, ref).flatMap(({ id }) => went.get(id) ?? [])
    // A rewound game may stand before it.
    if (all.some(({ step }) => step > shown)) return ''
    const latest = Math.max(...all.map(({ step }) => step))
    const words = new Set(
      all.filter(({ step }) => step === latest).map(({ gone }) => goneWords(project, rule, gone)),
    )
    return words.size === 1 ? ([...words][0] ?? '') : ''
  }
  return {
    phase: () => phase,
    mark: (rule) => marks.get(rule),
    scene: () => scene,
    asked: () => asked,
    ask(rule) {
      asked = rule
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    add(steps) {
      const newest = steps.at(-1)
      if (!newest) return
      const times = new Map<RuleId, number>()
      const nobody = new Map<RuleId, readonly Nobody[] | null>()
      for (const { step, rules, gone, anew } of steps) {
        if (anew) went.clear()
        for (const each of gone ?? []) went.set(each.thing, { step, gone: each })
        for (const { rule, fired, nobody: found } of rules) {
          if (!fired) continue
          nobody.set(rule, found ?? null)
          times.set(rule, (times.get(rule) ?? 0) + 1)
          last.set(rule, step)
        }
      }
      for (const [rule, more] of times)
        put(rule, { times: (marks.get(rule)?.times ?? 0) + more, nobody: nobody.get(rule) ?? null })
      shown = newest.step
      scene = newest.scene
      date()
      for (const entry of newest.rules) {
        if (entry.rule !== asked) continue
        const why = entry.fired
          ? null
          : entry.failed
            ? whyWords(
                reading(),
                entry.rule,
                entry.failed,
                last.has(entry.rule),
                tookFrom(entry.rule),
                (ref) => wentWhy(entry.rule, ref),
              )
            : null
        put(entry.rule, { why })
      }
      tell()
    },
    setPhase(next) {
      phase = next
      date()
      tell()
    },
    clear() {
      marks.clear()
      last.clear()
      went.clear()
      scene = null
      tell()
    },
  }
}

const said = (value: ValueData): string =>
  typeof value === 'string'
    ? `“${value}”`
    : typeof value === 'boolean'
      ? value
        ? 'yes'
        : 'no'
      : String(Math.round(value * 100) / 100)

/** Nobody needs hundredths of a pixel. What is above nothing is not said to be nothing. */
const whole = (pixels: number): number => (pixels > 0 ? Math.max(1, Math.round(pixels)) : Math.round(pixels))

/** Reasons that are not a condition: `WhyNot` in the runtime's rules/trace.ts. */
const REASONS: Readonly<Record<string, string>> = {
  off: 'It is off.',
  unfinished: 'It is unfinished.',
  broken: 'Something in it could not be read.',
  chain: 'The rule before it is off or unfinished.',
  otherwise: 'The rule before it ran.',
  allOff: 'All of its conditions are off.',
  pace: 'It matched, but has to wait before it runs again.',
  budget: 'It had too much to do in one step, so it was stopped.',
  failed: 'It went wrong three times in a row, so it rests until something is changed.',
}
const locateBook = (project: ProjectDoc, id: RuleId): { items: readonly Row[] } => {
  const found = locate(project, id)
  return (found && bookOf(project, found.book)) ?? { items: [] }
}
function whyOff({ project }: Reading, id: RuleId): string {
  const { items } = locateBook(project, id)
  const section = items.find((row) => row.kind === 'section' && row.off && findRow([row], id))
  return section?.kind === 'section' ? `The section ${section.name} is off.` : 'It is off.'
}
/** "The Crab is outside the scene.": it explains more than how far away it is. */
function outside(
  index: Reading['index'],
  { with: given }: Condition,
  counts: readonly { ref: string; count: number }[],
  which: ValueData | undefined,
): string {
  const name = (key: 'a' | 'b') => {
    const who = given[key]
    if (!isThingRef(who)) return 'other one'
    const count = counts.find(({ ref }) => ref === who.ref)?.count
    return `${count === 1 ? '' : 'nearest '}${oneName(index, who.ref)}`
  }
  if (which === 'a' || which === 'b') return `The ${name(which)} is outside the scene.`
  if (which !== 'both') return ''
  return name('a') === name('b')
    ? 'Both are outside the scene.'
    : `The ${name('a')} and the ${name('b')} are outside the scene.`
}

/** "The last one was gone after its 10 seconds." */
function goneWords(project: ProjectDoc, asked: RuleId, { why, rule, seconds }: Gone): string {
  if (why === 'time') return ` The last one was gone after its ${counted(seconds ?? 0, 'second')}.`
  if (why === 'outside') return ' The last one left the scene.'
  if (why === 'solid') return ' The last one hit something, and was gone.'
  if (rule === asked) return ' This rule removed the last one.'
  const found = rule && locate(project, rule)
  if (!found) return ''
  const number = numbersIn(bookOf(project, found.book)?.items ?? []).get(found.top.id)
  const isShared = found.book === 'shared' && locate(project, asked)?.book !== 'shared'
  return ` ${isShared ? 'Shared rule' : 'Rule'} ${number} removed the last one.`
}
/** "There were 3 Bubbles and 5 Crabs. The nearest two were 40 apart.", or the same as it is now. */
function aboutCopies(
  { index }: Reading,
  step: Condition,
  values: Record<string, ValueData>,
  hasRun: boolean,
  went: (ref: string) => string,
): string {
  // "touches no Crab" fails because of the ones that do, so how many there are explains nothing.
  if (step.not) return ''
  const [was, were, there] = hasRun ? ['is', 'are', 'Now there'] : ['was', 'were', 'There']
  const counts = Object.entries(values).flatMap(([key, count]) => {
    const [ref = '', as] = key.split('~')
    return !as && typeof count === 'number' && copiesName(index, ref) !== undefined ? [{ ref, count }] : []
  })
  const none = counts.find(({ count }) => count === 0)
  if (none)
    return `${there} ${were} no ${pluralName(index, none.ref)}${hasRun ? ' left' : ''}.${went(none.ref)}`
  const words = listWords(
    counts.map(({ ref, count }) => counted(count, oneName(index, ref), pluralName(index, ref))),
  )
  if (!words) return ''
  const far = values.apart ?? values.by
  const out = outside(index, step, counts, values.outside)
  const apart = out
    ? ` ${out}`
    : typeof far !== 'number'
      ? ''
      : values.missed === 'heights'
        ? ` One ${was} over the other, but ${whole(far)} too high.`
        : values.missed === 'nothing'
          ? step.test === 'copy.touches'
            ? ` They ${hasRun ? 'are still touching' : 'were touching already'}.`
            : ''
          : ` The nearest two ${were} ${whole(far)} apart.`
  return `${there} ${counts[0]?.count === 1 ? was : were} ${words}.${apart}`
}

/**
 * "Did not run: “Score is at least 100” was not true. Score was 40." A rule that has run in this Play worked, so then it
 * says only how things are now: "Now Score is 40."
 */
export function whyWords(
  reading: Reading,
  id: RuleId,
  failed: { step: string; values: Record<string, ValueData>; count: number },
  hasRun = false,
  took: string | null = null,
  went: (ref: string) => string = () => '',
): string {
  const { why } = failed.values
  const nothing = hasRun ? '' : 'Did not run.'
  if (failed.step === id) {
    const reason = why === 'off' ? whyOff(reading, id) : REASONS[String(why)]
    return [nothing, reason].filter(Boolean).join(' ')
  }
  const rule = locate(reading.project, id)?.rule
  const step = rule && conditionsOf(rule).find((each) => each.id === failed.step)
  if (!rule || !step) return nothing
  const is = hasRun ? 'is' : 'was'
  const values = Object.entries(failed.values).flatMap(([key, value]) => {
    const given = held(step, key)
    // "100 was 100" helps nobody.
    if (typeof given !== 'object' || given === null) return []
    if (isValueRef(given)) return [`${nameIn(reading, given.value)} ${is} ${said(value)}`]
    if (!('f' in given)) return []
    const parsed = parseFormula(given.f)
    const name =
      parsed.ok && parsed.tree.kind === 'name' ? nameIn(reading, given.f.match(/v_[\w-]+/)?.[0] ?? '') : null
    return [`${name ?? 'it'} ${is} ${said(value)}`]
  })
  const { seconds } = failed.values
  const it = hasRun ? 'Now it' : 'It'
  const tail =
    values.length > 0
      ? `${hasRun ? `Now ${listWords(values)}` : sentence(listWords(values))}.`
      : step.test?.startsWith('timer.') && typeof seconds === 'number'
        ? seconds > 0
          ? `${it} ${hasRun ? 'has' : 'had'} ${counted(Math.round(seconds * 10) / 10, 'second')} left.`
          : `${it} ${is} not running.`
        : aboutCopies(reading, step, failed.values, hasRun, went)
  if (hasRun) return tail
  // How many there were, and how far apart, is of no use when they did meet.
  if (took) return `Did not run: “${describeStepPlain(reading, rule, step)}” was not true. ${took}`
  return `Did not run: “${describeStepPlain(reading, rule, step)}” was not true.${tail && ` ${tail}`}`
}
/** "there was no Star", "every Star was gone already": why an action of a rule that ran did nothing. */
export function nobodyWords({ index }: Reading, { who, why }: Omit<Nobody, 'step'>): string {
  const [ref = '', as] = who.split('~')
  // A Group is named in the plural.
  const isMany = isGroupId(ref)
  const name = `${as === 'other' ? 'other ' : as === 'new' ? 'new ' : ''}${oneName(index, ref)}`
  if (why === 'gone') return isMany ? `the ${name} were gone already` : `every ${name} was gone already`
  if (why === 'apart') return `no ${name} ${isMany ? 'were' : 'was'} on a layer that can be reached`
  return isMany ? `there were no ${name}` : `there was no ${name}`
}
/** "Remove Star: there was no Star." for each such action, for whoever hears the rule read. */
export function nobodyIn(reading: Reading, rule: RuleText, { nobody }: RuleMark): string[] {
  return rule.do.flatMap(({ id, text }) => {
    const found = nobody?.find(({ step }) => step === id)
    return found ? [`${sentence(text)}: ${nobodyWords(reading, found)}.`] : []
  })
}
/** "Ran once, 2 seconds ago." */
export function ranWords({ times, ago, now }: RuleMark): string {
  if (times === 0) return 'Has not run yet.'
  const often = times === 1 ? 'Ran once' : `Ran ${times} times`
  if (ago === null) return `${often}.`
  return `${often}, ${times > 1 ? 'last ' : ''}${now ? 'just now' : agoWords(ago)}.`
}
const sentence = (text: string) => text.replace(/^\w/, (letter) => letter.toUpperCase())
const nameIn = ({ index }: Reading, value: string): string => index.values.get(value)?.def.name ?? 'it'

/** "just now", "3 seconds ago" */
export function agoWords(ago: number): string {
  if (ago < 1) return 'just now'
  if (ago < 60) return `${counted(Math.floor(ago), 'second')} ago`
  return `${counted(Math.floor(ago / 60), 'minute')} ago`
}
