// Reads a sentence as the Rulebook writes it: the catalogue's own words in their order, with anything in the gaps that
// a gap can hold. phrases.ts asks this first, because what somebody copies from a rule needs no guess.
import {
  ACTION_BY_ID,
  type CatalogueEntry,
  CONDITION_BY_ID,
  COPY_READS,
  isAnyTrait,
  isGroupId,
  type Param,
  type Params,
  type ThingRef,
  TRAIT_TYPES,
  TRAITS,
  thingsIn,
  type ValueDef,
  valueStatement,
  valuesOf,
} from '@knockabout/model'
import { readFormula, readWords } from './formula-text.ts'
import { copiesWords, eachOf, insideWords, oneName, pluralName, possessive } from './names.ts'
import { gapGroups, gapType, type PickContext, valuesHere } from './phrases.ts'
import { isThingRef, type Step, shortSentence } from './sentence.ts'
import { COMPARE_WORDS, directionWords } from './words.ts'

export interface Said {
  word: string
  with: Params
  not?: boolean
}
export interface SaidResult {
  found: Said[]
  /** A sentence that fits but for this name, in a gap for a number: "fuel" in "set Torch's size to fuel". */
  missing: string | null
}
interface Way {
  entry: CatalogueEntry
  /** Words and gaps in turn: `words` are looked for, `gap` is filled. */
  parts: ({ words: RegExp } | { gap: string })[]
  preset: Params
  not: boolean
}
const LETTER = '[\\p{L}\\p{N}]'
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** The words between two gaps, however many spaces there are, and "1 second" as well as "2 seconds". */
function looked(words: string): RegExp {
  const source = words
    .trim()
    .split(/\s+/)
    .map((word) => {
      if (word === "'s") return "(?:'s|')?"
      if (word === 'a') return 'an?'
      if (/^(?:seconds|degrees)$/.test(word)) return `${word}?`
      return escaped(word)
    })
    .join('\\s+')
  const ends = /[\p{L}\p{N}]$/u.test(words.trim()) ? `(?!${LETTER})` : ''
  return new RegExp(`\\s*${source.replace(/^\(\?:'s\|'\)\?\\s\+/, "(?:'s|')?\\s+")}${ends}`, 'iuy')
}
function partsOf(sentence: string): Way['parts'] {
  return [...sentence.matchAll(/([^[]+)|\[(\w+)\]/g)].flatMap(([, words, gap]): Way['parts'] => {
    if (gap) return [{ gap }]
    return words?.trim() ? [{ words: looked(words.replace(/^'s/, "'s ").replace(/ +/g, ' ')) }] : []
  })
}
const known: Partial<Record<'when' | 'do', Way[]>> = {}
function waysOf(side: 'when' | 'do'): Way[] {
  const before = known[side]
  if (before) return before
  const out: Way[] = []
  for (const entry of (side === 'when' ? CONDITION_BY_ID : ACTION_BY_ID).values()) {
    const add = (sentence: string | undefined, not = false, preset: Params = {}) => {
      if (sentence === undefined) return
      const short = shortSentence(entry.id, sentence)
      for (const each of short === null ? [sentence] : [sentence, short])
        out.push({ entry, parts: partsOf(each), preset, not })
    }
    if (entry.id === 'value.compare') {
      for (const [op, words] of Object.entries(COMPARE_WORDS)) add(`[left] ${words} [right]`, false, { op })
      continue
    }
    if (entry.id === 'speech.ask') {
      add('[who] asks [text] with choices [choices], called [name], [freeze]')
      add('[who] asks [text] with choices [choices], called [name]')
      continue
    }
    if (entry.id === 'copy.noneLeft') {
      add('there are no [who] left')
      add('there are [who]', true)
    }
    add(entry.sentence)
    add(entry.sentenceMover)
    add(entry.sentenceNot, true)
  }
  known[side] = out
  return out
}

/** Every way to speak of these Copies, small letters, longest first. */
function waysToSay({ reading: { index } }: PickContext, ref: ThingRef): string[] {
  const { ref: id, as } = ref
  const one = oneName(index, id)
  const plain = copiesWords(index, { ref: id }, 'plain', { side: 'when' })
  const all = as
    ? [`the ${as} ${one}`, `${as} ${one}`, ...(as === 'other' ? [`another ${one}`] : [])]
    : [plain, one, `the ${one}`, `a ${one}`, `an ${one}`, `that ${one}`, `each ${one}`, `any ${one}`]
  if (!as) {
    all.push(pluralName(index, id), `the ${pluralName(index, id)}`, `all ${pluralName(index, id)}`)
    for (const word of ['those', 'every', 'nearest', 'first'] as const) {
      for (const target of [false, true]) {
        const words = copiesWords(index, ref, word, { side: 'do', target })
        all.push(words, eachOf(words, true))
      }
    }
  }
  return [...new Set(all.map((words) => words.toLowerCase()))].sort((a, b) => b.length - a.length)
}
interface Names {
  /** Who can be spoken of, with all the ways to do so. */
  who: { ref: ThingRef; ways: string[] }[]
  values: { def: ValueDef; value: Param; ways: string[] }[]
}
function namesIn(context: PickContext): Names {
  const { project } = context.reading
  const made = context.spoken.filter(({ as }) => as === 'new')
  const traits = TRAIT_TYPES.filter((type) =>
    project.things.some((thing) => thing.traits.some((each) => each.type === type)),
  )
  const refs: ThingRef[] = [
    ...[...project.things, ...project.groups].flatMap(({ id }): ThingRef[] => [
      { ref: id },
      { ref: id, as: 'other' },
    ]),
    ...made,
    ...traits.map((type): ThingRef => ({ ref: `any_${type}` })),
  ]
  const who = refs.map((ref) => ({ ref, ways: waysToSay(context, ref) }))
  const values: Names['values'] = valuesHere(context.reading).map(({ def, ref }) => ({
    def,
    value: ref,
    ways: [def.name.toLowerCase(), `the ${def.name.toLowerCase()}`],
  }))
  for (const { ref, ways } of who) {
    for (const def of ownValues(context, ref)) {
      const name = def.name.toLowerCase()
      values.push({
        def,
        value: { value: def.id, of: ref },
        ways: ways.flatMap((way) => [
          `${way}'s ${name}`,
          `${way}' ${name}`,
          `${way} ${name}`,
          `${name} of ${way}`,
          `the ${name} of ${way}`,
        ]),
      })
    }
  }
  return { who, values }
}
function ownValues({ reading: { index } }: PickContext, { ref }: ThingRef): readonly ValueDef[] {
  if (isAnyTrait(ref)) return []
  const thing = index.things.get(ref)
  return thing ? valuesOf(index, thing) : (index.groups.get(ref)?.values ?? [])
}
const isWordAt = (text: string, at: number) => new RegExp(LETTER, 'u').test(text[at] ?? '')

/**
 * Writes the names in a sum as the formula reader knows them: "those Torches' fuel", "torch fuel" and "fuel of torch"
 * are all "[Torch's Fuel]". `owners`: whose Value a bare "fuel" may be, nearest first.
 */
function plainNames(context: PickContext, names: Names, text: string, owners: readonly ThingRef[]): string {
  const { reading } = context
  const { index } = reading
  let out = ''
  let at = 0
  const lower = text.toLowerCase()
  const near = names.who.filter(({ ways }) => ways.some((way) => lower.includes(way)))
  const code = (ref: ThingRef, inner: string) => {
    const base = ref.as
      ? `the ${ref.as} ${oneName(index, ref.ref)}`
      : copiesWords(index, ref, 'plain', { side: 'when' })
    return `[${possessive(base, !ref.as && isGroupId(ref.ref))} ${inner}]`
  }
  const insides = (ref: ThingRef): string[] => [
    ...ownValues(context, ref).map(({ name }) => name),
    ...Object.keys(COPY_READS).map((path) => insideWords(index, [path]) ?? path),
    ...thingsIn(index, ref.ref).flatMap(({ traits }) =>
      traits.flatMap(({ type }) =>
        Object.keys({ ...TRAITS[type].settings, ...TRAITS[type].readings }).flatMap(
          (key) => insideWords(index, [type, key]) ?? [],
        ),
      ),
    ),
  ]
  const globals = new Set(valuesHere(reading).map(({ def }) => def.name.toLowerCase()))
  const bare = owners.flatMap((ref) =>
    ownValues(context, ref)
      .filter(({ name }) => !globals.has(name.toLowerCase()))
      .map(({ name }) => ({ ref, name })),
  )
  const nameAt = (): { length: number; code: string } | null => {
    let best: { length: number; code: string } | null = null
    const keep = (end: number, ref: ThingRef, inner: string) => {
      if (isWordAt(lower, end) || (best && best.length >= end - at)) return
      best = { length: end - at, code: code(ref, inner) }
    }
    for (const { ref, ways } of near) {
      const inner = insides(ref)
      for (const way of ways) {
        if (lower.startsWith(way, at)) {
          const gap = /^(?:'s|')? /.exec(lower.slice(at + way.length))?.[0]
          if (gap)
            for (const name of inner)
              if (lower.startsWith(name.toLowerCase(), at + way.length + gap.length))
                keep(at + way.length + gap.length + name.length, ref, name)
        }
        for (const name of inner)
          if (lower.startsWith(`${name.toLowerCase()} of ${way}`, at))
            keep(at + name.length + 4 + way.length, ref, name)
      }
    }
    if (best) return best
    for (const { ref, name } of bare)
      if (lower.startsWith(name.toLowerCase(), at)) keep(at + name.length, ref, name)
    return best
  }
  while (at < text.length) {
    const char = text[at] as string
    const skip = char === '"' || char === '“' ? /^["“][^"”]*["”]?/ : char === '[' ? /^\[[^\]]*\]?/ : null
    const passed = skip?.exec(text.slice(at))?.[0]
    if (passed) {
      out += passed
      at += passed.length
      continue
    }
    const name = at === 0 || !isWordAt(text, at - 1) ? nameAt() : null
    out += name?.code ?? char
    at += name?.length ?? 1
  }
  return out
}

/** What a sentence of this side says, best first. Nothing, if it is not one of the catalogue's. */
export function readSaid(context: PickContext, typed: string): SaidResult {
  const text = typed
    .trim()
    .replaceAll('’', "'")
    .replace(/\s+/g, ' ')
    .replace(/^(?:when|do|then|and) /i, '')
    .replace(/\.$/, '')
  const out: Said[] = []
  const result: SaidResult = { found: out, missing: null }
  if (text.length < 4) return result
  const { side, spoken, reading } = context
  const { index } = reading
  const lower = text.toLowerCase()
  const names = namesIn(context)
  const seen = new Set<string>()
  const keep = (said: Said) => {
    const key = JSON.stringify(said)
    if (!seen.has(key) && seen.add(key)) out.push(said)
  }

  // "Supper is not over", "Torch has a flame", "mark that Supper is over"
  const statement = lower.replace(/^mark that /, '')
  for (const { def, value } of names.values) {
    if (def.type !== 'yesNo' || typeof value !== 'object' || !value || !('value' in value)) continue
    const owner = value.of && names.who.find(({ ref }) => ref === value.of)
    for (const yes of [true, false]) {
      const said = valueStatement(def.name, yes).toLowerCase()
      const fits = owner ? owner.ways.some((way) => statement === `${way} ${said}`) : statement === said
      if (!fits) continue
      if (side === 'do') keep({ word: 'value.set', with: { value, to: yes } })
      else keep({ word: 'value.isYes', with: { value }, ...(yes ? {} : { not: true }) })
    }
  }

  for (const { entry, parts, preset, not } of waysOf(side)) {
    const asStep = (params: Params): Step =>
      (side === 'when'
        ? { id: '', test: entry.id, with: params }
        : { id: '', act: entry.id, with: params }) as Step
    const finish = (params: Params) => {
      const done: Params = {}
      for (const [key, value] of Object.entries(params)) {
        if (entry.params[key]?.kind !== 'look') {
          done[key] = value
          continue
        }
        const { who } = params
        const things = isThingRef(who) ? thingsIn(index, who.ref) : reading.project.things
        const look = things.flatMap(({ looks }) => looks).find(({ name }) => name.toLowerCase() === value)
        if (!look) return
        done[key] = look.id
      }
      // "the other Crab" beside no Crab at all is somebody nobody spoke of.
      const refs = Object.values(done).filter(isThingRef)
      const isLost = refs.some(
        ({ ref, as }) =>
          as === 'other' &&
          !refs.some((each) => each.ref === ref && !each.as) &&
          !spoken.some((each) => each.ref === ref),
      )
      if (!isLost) keep({ word: entry.id, with: done, ...(not ? { not: true } : {}) })
    }
    const visit = (n: number, at: number, params: Params): void => {
      if (out.length >= 12) return
      const part = parts[n]
      if (!part) {
        if (at >= text.length) finish(params)
        return
      }
      if ('words' in part) {
        part.words.lastIndex = at
        const found = part.words.exec(text)
        if (found) visit(n + 1, at + found[0].length, params)
        return
      }
      const { gap } = part
      const spec = entry.params[gap]
      while (text[at] === ' ') at++
      const go = (end: number, value: Param) => {
        if (!isWordAt(text, end) || !isWordAt(text, end - 1)) visit(n + 1, end, { ...params, [gap]: value })
      }
      /** Up to each place where the next words are, or to the end. */
      const ends = (): number[] => {
        const next = parts[n + 1]
        if (!next) return [text.length]
        if (!('words' in next)) return []
        const all: number[] = []
        for (let end = at + 1; end < text.length; end++) {
          next.words.lastIndex = end
          if (next.words.test(text)) all.push(end)
        }
        // "'s" may be left out, so "Torch size" ends before "size" only.
        return all
      }
      const upTo = (read: (words: string) => Param | undefined) => {
        for (const end of ends()) {
          const value = read(text.slice(at, end).trim())
          if (value !== undefined) visit(n + 1, end, { ...params, [gap]: value })
        }
      }
      if (gap === 'choices') {
        for (const end of ends()) {
          const all = [...text.slice(at, end).matchAll(/(?:^|, )([1-4]) (.*?)(?=, [1-4] |$)/g)]
          if (all.length > 0)
            visit(n + 1, end, {
              ...params,
              ...Object.fromEntries(all.map(([, i, w = '']) => [`choice${i}`, w])),
            })
        }
        return
      }
      if (!spec) return
      if (spec.kind === 'thing' || spec.kind === 'thingType') {
        for (const { ref, ways } of names.who) {
          if (spec.kind === 'thingType' && (ref.as || isAnyTrait(ref.ref) || isGroupId(ref.ref))) continue
          for (const way of ways) {
            if (!lower.startsWith(way, at)) continue
            const twice = Object.values(params).some(
              (each) => isThingRef(each) && each.ref === ref.ref && !each.as,
            )
            if (spec.kind === 'thingType') go(at + way.length, ref.ref)
            else go(at + way.length, twice && !ref.as ? { ref: ref.ref, as: 'other' } : ref)
          }
        }
        return
      }
      if (spec.kind === 'value') {
        for (const { ways, value } of names.values)
          for (const way of ways) if (lower.startsWith(way, at)) go(at + way.length, value)
        return
      }
      if (spec.kind === 'look') {
        const all = new Set(
          reading.project.things.flatMap(({ looks }) => looks.map(({ name }) => name.toLowerCase())),
        )
        for (const name of all) if (lower.startsWith(name, at)) go(at + name.length, name)
        return
      }
      if (spec.kind === 'text') {
        const quoted = /^(?:“[^”]*”|"[^"]*")/.exec(text.slice(at))?.[0]
        if (!quoted) return
        const read = readWords(reading, quoted.slice(1, -1))
        if (read.ok) visit(n + 1, at + quoted.length, { ...params, [gap]: read.value })
        return
      }
      if (spec.kind === 'name') {
        upTo((words) => {
          const name = words.replace(/^["“]|["”]$/g, '')
          if (name === '' || /["“”]/.test(name)) return undefined
          const [there] = (gapGroups(context, asStep(params), gap) ?? []).flatMap(({ options }) =>
            options.filter(({ text: own }) => own.toLowerCase() === name.toLowerCase()),
          )
          return there?.text ?? name.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase())
        })
        return
      }
      const step = asStep(params)
      const choices = gapGroups(context, step, gap)
      for (const { options } of choices ?? [])
        for (const { text: words, chosen } of options) {
          if (chosen.kind !== 'value' || words === '') continue
          for (const way of [words.toLowerCase(), `the ${words.toLowerCase()}`])
            if (lower.startsWith(way, at)) go(at + way.length, chosen.value)
        }
      if (choices && spec.kind !== 'direction') return
      const wants = gapType(reading, step, gap)
      const owners = [
        ...Object.values(params).filter(isThingRef),
        ...Object.values(params).flatMap((each) =>
          each && typeof each === 'object' && 'value' in each && each.of ? [each.of] : [],
        ),
        ...spoken,
        ...reading.project.things.map(({ id }): ThingRef => ({ ref: id })),
      ]
      upTo((words) => {
        const degrees = spec.kind === 'direction' && /^(-?[\d.]+) degrees?$/.exec(words)
        if (degrees && directionWords(Number(degrees[1]), 'flat').endsWith('degrees'))
          return Number(degrees[1])
        const plain = plainNames(context, names, words, owners)
        const read = readFormula(reading, plain, wants)
        if (read.ok) {
          const isOwn = typeof read.value === 'object' && /\[(?:t|g|any)_/.test(read.value.f)
          if (spec.noCopies && isOwn) return undefined
          // Words in quotes are no number of somebody.
          return gap === 'left' && typeof read.value !== 'object' ? undefined : read.value
        }
        const isLast = n === parts.length - 1
        if (isLast && n > 0 && /^[\p{L} ]+$/u.test(words) && read.missing) result.missing ??= words
        return undefined
      })
    }
    visit(0, 0, preset)
  }
  return result
}
