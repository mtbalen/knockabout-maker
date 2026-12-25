// "When the cat touches the fish the cat gets bigger": a whole rule in one sentence. It is taken apart only if each part
// is certain by itself, and only one way of cutting it gives that.
import { type Action, type Condition, isAnyOf, type Rule } from '@knockabout/model'
import { certain, escaped, type Option, type PickContext, pickContext, type Side } from './phrases.ts'
import { isBlankStep } from './rule-edits.ts'
import { isThingRef } from './sentence.ts'
import { withWhile } from './while.ts'

const START = /^\s*(?:when(?:ever)?|if|every time|each time|as soon as|once)\s+/i
const TURNED = /^(.+?),? (?:when(?:ever)?|if|every time|each time|as soon as) (.+)$/i
const THEN = /\s*(?:,\s*(?:and\s+)?then\s+|\s+(?:and\s+)?then\s+|\s*(?:->|=>|→|:)\s*|,\s*)/gi
const AND = /\s*(?:,\s*(?:and\s+)?|\s+and\s+)(?:then\s+|also\s+)?/i
/** An article or a joining word at the end of a part belongs to the next one. */
const HANGING = /\b(?:the|a|an|my|and|then|to|of|is|with|so|i|you|he|she|we|they|that|who|which)$/i
const MOST_WORDS = 24

/** The parts of one side, each as it can be typed by itself. */
interface Half {
  typed: string[]
  options: Option[]
}
const stepOf = (option: Option, at: number) => {
  const { chosen } = option
  const say = chosen.kind === 'makeValue' ? chosen.say : chosen
  return say.kind === 'step' ? { id: `x_both${at}`, word: say.word, with: say.with, not: say.not } : null
}
/** The context after these steps, so that "it" and "those" mean what they will mean. */
function after(context: PickContext, side: Side, options: readonly Option[], on: Side): PickContext {
  const steps = options.flatMap((option, at) => stepOf(option, at) ?? [])
  const { rule } = context
  const next: Rule =
    on === 'when'
      ? {
          ...rule,
          when: steps.map(
            ({ id, word, with: params, not }) =>
              ({ id, test: word, with: params, ...(not ? { not } : {}) }) as Condition,
          ),
          do: [],
        }
      : {
          ...rule,
          do: steps.map(({ id, word, with: params }) => ({ id, act: word, with: params }) as Action),
        }
  return pickContext(context.reading, side, next)
}
function half(context: PickContext, typed: string): Half | null {
  const whole = certain(context, typed)
  if (whole) return { typed: [typed], options: [whole] }
  const parts = typed.split(AND)
  if (parts.length < 2 || parts.length > 4) return null
  const out: Half = { typed: [], options: [] }
  let here = context
  for (const part of parts) {
    // "The cat gets bigger and spins": the same cat, though "spins" alone would be about the player.
    const whoIn = (option: Option | null | undefined) =>
      option?.chosen.kind === 'step' ? Object.values(option.chosen.with).find(isThingRef) : undefined
    const who = whoIn(out.options.at(-1))
    const things = context.reading.index.things
    const name = who && things.get(who.ref)?.name
    const named = name ? `${name} ${part}` : part
    const bare = certain(here, part)
    const other = whoIn(bare)
    const isSaid =
      !other ||
      new RegExp(`\\b${escaped(things.get(other.ref)?.name ?? '')}`, 'i').test(part) ||
      /\bit\b/i.test(part)
    const text = bare && (isSaid || !certain(here, named)) ? part : certain(here, named) ? named : undefined
    const option = text && certain(here, text)
    if (!text || !option) return null
    out.typed.push(text)
    out.options.push(option)
    here = after(context, context.side, out.options, context.side)
  }
  return out
}
/** A rule out of parts that are typed one by one. Null: one of them is not certain. Without `when`, only what it does. */
export function compose(
  context: PickContext,
  whens: readonly string[],
  does: readonly string[],
  lasting = false,
): Option | null {
  const empty = { ...context.rule, when: [], do: [] }
  const read = (start: PickContext, all: readonly string[]): Option[] | null => {
    const out: Option[] = []
    for (const typed of all) {
      const option = certain(out.length > 0 ? after(start, start.side, out, start.side) : start, typed)
      if (!option) return null
      out.push(option)
    }
    return out
  }
  const asks = pickContext(context.reading, 'when', empty)
  const first = read(asks, whens)
  const then = first && after(asks, 'do', first, 'when')
  const plain = then && read(then, does)
  if (!first || !then || !plain) return null
  const long = lasting ? withWhile(then, plain).find(({ chosen }) => chosen.kind === 'while') : undefined
  if (lasting && !long) return null
  const second = long ? [long] : plain
  const joined = (options: readonly Option[], between: string) =>
    options.flatMap(({ pieces }, n) => (n > 0 ? [{ text: between }, ...pieces] : pieces))
  const pieces = [
    ...(long || first.length === 0 ? [] : [{ text: 'When ' }, ...joined(first, ' and '), { text: ', do ' }]),
    ...joined(second, ' then '),
  ]
  const text = pieces.map((piece) => piece.text).join('')
  return {
    key: `both ${text}`,
    text,
    pieces,
    ...(first.length === 0 ? { hint: 'and then say when' } : {}),
    chosen: { kind: 'both', when: whens, do: does, ...(lasting ? { lasting } : {}) },
  }
}
/** While somebody types on, the first words stay the same, so what they mean is asked only once. */
const known = new WeakMap<PickContext, Map<string, Half | null>>()
/** Both halves of a rule out of one sentence, as one choice. Null: it is no such sentence, or not certain. */
export function bothHalves(context: PickContext, typed: string): Option | null {
  const { rule, side } = context
  // Only a rule that is still empty is written in one go.
  if (
    !(rule.when.every((step) => !isAnyOf(step) && isBlankStep(step)) && rule.do.every(isBlankStep)) ||
    typed.trim().split(/\s+/).length > MOST_WORDS
  )
    return null
  const bare = typed.trim().replace(/[.!]+$/, '')
  const said = bare.replace(START, '')
  if (side === 'do' && said === bare && !TURNED.test(bare)) return null
  const asks = { ...pickContext(context.reading, 'when', { ...rule, when: [], do: [] }) }
  const conditions = known.get(context) ?? new Map<string, Half | null>()
  known.set(context, conditions)
  const turned = said === bare ? TURNED.exec(bare) : null
  const { things } = context.reading.project
  const named = (text: string) =>
    things.filter(({ name }) =>
      new RegExp(`(?<![\\p{L}\\d])${escaped(name)}(?![\\p{L}\\d])`, 'iu').test(text),
    )
  /** "Remove the fish when the cat touches it": the Fish. */
  const withName = (when: string, then: string): string => {
    const others = named(then).filter((thing) => !named(when).includes(thing))
    return turned && others[0] ? when.replace(/\b(?:it|him|her|them)\b/i, others[0].name) : when
  }
  const read = (first: string, then: string): [Half, Half] | null => {
    const when = withName(first, then)
    if (turned && /\b(?:it|him|her|them)\b/i.test(when)) return null
    // "I click | the fish it disappears" is cut too early.
    if (
      named(then).some(({ name }) =>
        new RegExp(`^(?:the |my |a )?${escaped(name)} (?:it|he|she|they) `, 'i').test(then.trim()),
      )
    )
      return null
    // "The gull makes the crab | bigger" is one Thing doing something to another: see spoken.ts.
    if (said === bare && /\b(?:makes?|gives?)\b/i.test(when)) return null
    if (HANGING.test(when) || when.trim() === '' || then.trim() === '') return null
    if (!conditions.has(when)) conditions.set(when, half(asks, when))
    const asked = conditions.get(when)
    const second = asked && half(after(asks, 'do', asked.options, 'when'), then)
    return asked && second ? [asked, second] : null
  }
  const ways: [Half, Half][] = []
  if (turned?.[1] && turned[2]) {
    const way = read(turned[2], turned[1])
    if (way) ways.push(way)
  } else {
    // Where it says so itself, and if that is nowhere, between any two words.
    const cuts = [...said.matchAll(THEN)].map((cut) => [
      said.slice(0, cut.index),
      said.slice(cut.index + cut[0].length),
    ])
    const words = said.split(/\s+/)
    const between = words
      .slice(2)
      .map((_, n) => [words.slice(0, n + 2).join(' '), words.slice(n + 2).join(' ')])
    for (const some of [cuts, between]) {
      for (const [when = '', then = ''] of some) {
        const way = read(when, then)
        if (way) ways.push(way)
      }
      if (ways.length > 0) break
    }
  }
  const textOf = (way: [Half, Half]) =>
    way.map(({ options }) => options.map(({ text }) => text).join(' and '))
  const [best] = ways
  if (!best || new Set(ways.map((way) => textOf(way).join(' → '))).size > 1) return null
  const [first, second] = best
  const joined = (options: readonly Option[], between: string) =>
    options.flatMap(({ pieces }, n) => (n > 0 ? [{ text: between }, ...pieces] : pieces))
  const [when = '', then = ''] = textOf(best)
  return {
    key: `both ${when} ${then}`,
    text: `When ${when}, do ${then}`,
    pieces: [
      { text: 'When ' },
      ...joined(first.options, ' and '),
      { text: ', do ' },
      ...joined(second.options, ' then '),
    ],
    chosen: { kind: 'both', when: first.typed, do: second.typed },
  }
}
