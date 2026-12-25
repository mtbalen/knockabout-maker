// One function makes the words of a rule that are seen, searched and read aloud: spec 04 section 12. The sentences are
// the catalogue's, and which Copies are meant comes from explainRule().
import {
  ACTION_BY_ID,
  type Action,
  type AnyOf,
  type CatalogueEntry,
  CONDITION_BY_ID,
  type Condition,
  copiesExist,
  ENDING_WORDS,
  type Ending,
  explainRule,
  type FormulaNode,
  type Id,
  isAnyOf,
  isGroupId,
  isTraitType,
  JUICE_PRESETS,
  JUICE_WORDS,
  type Juice,
  onlyOne,
  type Param,
  type ParamSpec,
  type ProjectDoc,
  type ProjectIndex,
  parseFormula,
  type Rule,
  type RuleExplanation,
  type SceneId,
  type ThingRef,
  TRAITS,
  type ValueRef,
} from '@knockabout/model'
import {
  afterName,
  type CopiesContext,
  copiesName,
  copiesWords,
  eachOf,
  formulaPieces,
  MISSING,
  type Piece,
  pluralName,
  possessive,
  readsAsMany,
  textOf,
  unit,
  valueWords,
  type Word,
  type WordOf,
} from './names.ts'
import { bookOf, conditionsOf } from './rule-edits.ts'
import {
  askWords,
  directionWords,
  type Ground,
  listWords,
  optionWords,
  sideWords,
  traitName,
} from './words.ts'

export type Book = SceneId | 'shared'
export type Step = Condition | Action
export const isCondition = (step: Step): step is Condition => 'test' in step
export const wordOfStep = (step: Step): string | null => (isCondition(step) ? step.test : step.act)
export function entryOf(step: Step): CatalogueEntry | undefined {
  const id = wordOfStep(step)
  return id === null ? undefined : (isCondition(step) ? CONDITION_BY_ID : ACTION_BY_ID).get(id)
}
export const isExpr = (value: Param | undefined): value is number | boolean | string | { f: string } =>
  value !== undefined && value !== null && (typeof value !== 'object' || 'f' in value)
export const isThingRef = (value: Param | undefined): value is ThingRef =>
  typeof value === 'object' && value !== null && 'ref' in value
export const isValueRef = (value: Param | undefined): value is ValueRef =>
  typeof value === 'object' && value !== null && 'value' in value
/** The Things, Groups and traits a step speaks of, in order. */
export function refsIn(step: Step): ThingRef[] {
  return Object.entries(step.with).flatMap(([key, value]): ThingRef[] => {
    const makes = entryOf(step)?.makes === key && !step.off && typeof value === 'string'
    if (makes) return [{ ref: value, as: 'new' }]
    if (isThingRef(value)) return [value]
    if (isValueRef(value)) return value.of ? [value.of] : []
    if (typeof value !== 'object' || value === null || !('f' in value)) return []
    return [...value.f.matchAll(/\[((?:t|g|any)_[\w-]+)(?:~(other|new))?/g)].map(([, ref = '', as]) => ({
      ref,
      ...(as ? { as: as as 'other' } : {}),
    }))
  })
}
/** What a gap holds: its own, or what it means when absent. */
export function held(step: Step, param: string): Param | undefined {
  const own = step.with[param]
  return own === undefined ? entryOf(step)?.params[param]?.default : own
}

/** What a rule is read against. Made once for each document and Rulebook. */
export interface Reading {
  project: ProjectDoc
  index: ProjectIndex
  book: Book
  ground: Ground
  /** Names of what was deleted, as far as we know them. */
  gone?: ReadonlyMap<Id, string>
}
export function groundOf(project: ProjectDoc, book: Book): Ground {
  if (book !== 'shared') return project.scenes.find(({ id }) => id === book)?.view.kind ?? 'flat'
  const kinds = new Set(project.scenes.filter((scene) => scene.useSharedRules).map(({ view }) => view.kind))
  return kinds.size === 2 ? 'both' : ([...kinds][0] ?? 'flat')
}

export interface Phrase {
  /** The gap it fills. 'step' is the words that say what happens. Null: words that only join. */
  gap: string | null
  pieces: Piece[]
  /** No space before it. */
  joined?: boolean
  /** An empty gap, or one whose name is no longer there. */
  state?: 'empty' | 'missing'
}
export interface ChoiceText {
  number: 1 | 2 | 3 | 4
  text: string
}
export interface StepText {
  id: Id
  side: 'when' | 'do'
  off: boolean
  phrases: Phrase[]
  /** The end of a sentence that still says what it says by itself. Shown on request. */
  tail: Phrase[]
  text: string
  /** Actions that work: "once", "for each Crab". */
  often?: { text: string; many: boolean; because: string }
  juice?: { text: string; preset: string }
  choices?: ChoiceText[]
  /** "No sound chosen yet": the rule runs, and this line is silent. */
  silent?: string
}
export interface BlockText {
  id: Id
  off: boolean
  branches: StepText[][]
}
export interface RuleText {
  id: Id
  off: boolean
  /** How the When side begins, if not with "When". */
  opening: string | null
  when: (StepText | BlockText)[]
  pace: string | null
  loop: string | null
  do: StepText[]
  rules: RuleText[]
  note: string | null
  /** All of it, for search and screen readers. */
  text: string
}
export const isBlock = (part: StepText | BlockText): part is BlockText => 'branches' in part

export function joinPhrases(phrases: readonly Phrase[]): string {
  return phrases.reduce((text, { pieces, joined }) => {
    const more = textOf(pieces)
    return text === '' || joined || more === '' ? text + more : `${text} ${more}`
  }, '')
}

/** Where a sentence may stop, because the rest is what anyone would expect. */
const TAILS: Readonly<Record<string, string>> = {
  'copy.create': ', moved by',
  'copy.createAt': ' on layer',
  'copy.moveToCopy': ', [ahead]',
  'sound.play': ' at volume',
  'speech.say': ', [freeze]',
  'look.show': ', [start]',
  'copy.isOutside': ' [side]',
  'copy.isAtEdge': ' [side]',
}

/** The sentence without the part that may be left unsaid, if it has one. */
export function shortSentence(id: string, sentence: string): string | null {
  const at = sentence.indexOf(TAILS[id] ?? ' ')
  return TAILS[id] === undefined || at < 0 ? null : sentence.slice(0, at)
}
/** The gaps in the part of a sentence that may be left unsaid. */
export function tailGaps(step: Step): string[] {
  const entry = entryOf(step)
  const at = entry ? entry.sentence.indexOf(TAILS[entry.id] ?? ' ') : -1
  if (!entry || TAILS[entry.id] === undefined || at < 0) return []
  return [...entry.sentence.slice(at).matchAll(/\[(\w+)\]/g)].map((match) => match[1] as string)
}

/** One word can stand for several mentions of a step, because explainRule lists each different one once. */
function wordIn(explained: RuleExplanation, step: Id, ref: ThingRef, param?: string): Word {
  const same = explained.mentions.filter(
    (m) => m.at.step === step && m.ref.ref === ref.ref && m.ref.as === ref.as,
  )
  return (same.find((m) => m.at.param === param) ?? same[0])?.word ?? 'plain'
}

/** The words for anything a gap can hold. */
export function paramPieces(
  { index, ground }: Reading,
  key: string,
  spec: ParamSpec,
  value: Param,
  wordOf: WordOf,
): Piece[] | 'missing' {
  const named = (name: string | undefined): Piece[] | 'missing' =>
    name === undefined ? 'missing' : [{ text: name }]
  if (isThingRef(value)) {
    if (!copiesExist(index, value.ref)) return 'missing'
    return [{ text: wordOf(value).words, thing: value.ref }]
  }
  if (isValueRef(value)) {
    const text = valueWords(index, value, wordOf)
    if (text === undefined || (value.of && !copiesExist(index, value.of.ref))) return 'missing'
    return [{ text, ...(value.of ? { thing: value.of.ref } : {}) }]
  }
  if (!isExpr(value)) return 'missing'
  if (typeof value === 'object') {
    const pieces =
      spec.kind === 'text' ? wordsWithNames(index, value.f, wordOf) : formulaPieces(index, value.f, wordOf)
    return pieces.some(({ text }) => text.includes(MISSING)) ? 'missing' : pieces
  }
  switch (spec.kind) {
    case 'direction':
      return [{ text: typeof value === 'number' ? directionWords(value, ground) : String(value) }]
    case 'side':
      return [{ text: sideWords(value, ground) }]
    case 'option':
      return [{ text: optionWords(key, String(value)) }]
    case 'thingType':
      return copiesExist(index, String(value))
        ? [{ text: copiesName(index, String(value)) ?? MISSING, thing: String(value) }]
        : 'missing'
    case 'scene':
      return named(index.scenes.get(String(value))?.name)
    case 'look':
      return named(index.looks.get(String(value))?.look.name)
    case 'layer':
      return named(index.layers.get(String(value))?.layer.name)
    case 'sound':
    case 'music':
      return named(index.assets.get(String(value))?.name)
    case 'control':
      return named(index.controls.get(String(value))?.name)
    case 'trait':
      return named(isTraitType(String(value)) ? traitName(String(value)) : undefined)
    case 'setting':
    case 'name':
      return [{ text: spec.kind === 'setting' ? optionWords(key, String(value)) : String(value) }]
    default:
      if (typeof value === 'string') return [{ text: `“${value}”` }]
      return [{ text: typeof value === 'boolean' ? (value ? 'yes' : 'no') : String(value) }]
  }
}
/** The parts of `"Score " & [v_score]`, left to right. */
export function joinedParts(tree: FormulaNode): FormulaNode[] {
  return tree.kind === 'binary' && tree.op === '&'
    ? [...joinedParts(tree.left), ...joinedParts(tree.right)]
    : [tree]
}
/** Words with names in them: “All eaten! Score [Score]”. */
function wordsWithNames(index: ProjectIndex, source: string, wordOf: WordOf): Piece[] {
  const parsed = parseFormula(source)
  if (!parsed.ok) return formulaPieces(index, source, wordOf)
  const inner = joinedParts(parsed.tree).flatMap((part): Piece[] => {
    if (part.kind === 'text') return part.value === '' ? [] : [{ text: part.value }]
    const pieces = formulaPieces(index, source.slice(part.at, part.end), wordOf)
    return [{ text: textOf(pieces), chip: true }]
  })
  return [{ text: '“' }, ...inner, { text: '”' }]
}

export function describeStep(reading: Reading, rule: Rule, step: Step, explained: RuleExplanation): StepText {
  const { index } = reading
  const side = isCondition(step) ? 'when' : 'do'
  const entry = entryOf(step)
  const hasOther = explained.mentions.some((m) => m.ref.as === 'other')
  const wordFor =
    (param: string, target: boolean): WordOf =>
    (ref) => {
      const word = wordIn(explained, step.id, ref, param)
      const context: CopiesContext = {
        side,
        target,
        hasOther: hasOther && explained.mentions.some((m) => m.ref.as === 'other' && m.ref.ref === ref.ref),
      }
      const lost = copiesExist(index, ref.ref)
        ? null
        : (reading.gone?.get(ref.ref) ?? 'a Thing that was deleted')
      return { words: lost ?? copiesWords(index, ref, word, context), many: readsAsMany(ref, word, context) }
    }
  const done = (phrases: Phrase[], tail: Phrase[] = [], more: Partial<StepText> = {}): StepText => ({
    id: step.id,
    side,
    off: step.off === true,
    phrases,
    tail,
    text: joinPhrases(phrases),
    ...more,
  })
  const ask = side === 'when' ? 'what has to happen?' : 'what happens?'
  if (!entry) {
    // Only part of it has been chosen: "Bubble …".
    const [[key, chosen] = []] = Object.entries(step.with).filter(([, value]) => value !== null)
    const word = wordOfStep(step)
    if (word !== null)
      return done([
        { gap: 'step', pieces: [{ text: `${word}, which this version does not know` }], state: 'missing' },
      ])
    if (key === undefined || chosen === undefined)
      return done([{ gap: 'step', pieces: [{ text: ask }], state: 'empty' }])
    const spec: ParamSpec = {
      kind: isThingRef(chosen)
        ? 'thing'
        : isValueRef(chosen)
          ? 'value'
          : key === 'control'
            ? 'control'
            : 'any',
    }
    const pieces = paramPieces(reading, key, spec, chosen, wordFor(key, false))
    return done([
      {
        gap: 'subject',
        pieces: pieces === 'missing' ? [{ text: MISSING }] : pieces,
        ...(pieces === 'missing' ? { state: 'missing' as const } : {}),
      },
      {
        gap: 'step',
        pieces: [{ text: side === 'when' ? 'does what?' : 'what happens to it?' }],
        state: 'empty',
      },
    ])
  }

  const statement = explained.statements.find((each) => each.step === step.id)
  if (statement) {
    const { of } = statement.value
    let text = statement.text
    let lost = false
    if (of) {
      const { words, many } = wordFor('value', false)(of)
      text = `${eachOf(words, many)} ${afterName(text)}`
      lost = !copiesExist(index, of.ref)
    }
    const [before = '', after = ''] = statement.sentence.split('[value]')
    return withOften(
      done([
        ...(before.trim() ? [{ gap: 'step', pieces: [{ text: before.trim() }] }] : []),
        {
          gap: 'statement',
          pieces: [{ text, ...(of ? { thing: of.ref } : {}) }],
          ...(lost ? { state: 'missing' as const } : {}),
        },
        ...(after.trim() ? [{ gap: null, pieces: [{ text: after.trim() }] }] : []),
      ]),
    )
  }

  const isMover =
    entry.sentenceMover !== undefined &&
    isTraitType(String(step.with.trait)) &&
    TRAITS[step.with.trait as 'solid'].mover
  let sentence = isMover ? (entry.sentenceMover as string) : entry.sentence
  if (isCondition(step) && step.not && entry.sentenceNot) sentence = entry.sentenceNot
  // Groups are named in the plural: "there are no Baddies left".
  if (entry.id === 'copy.noneLeft' && isThingRef(step.with.who) && isGroupId(step.with.who.ref))
    sentence = sentence.replace('there is a ', 'there are ').replace('there is no ', 'there are no ')
  const phraseFor = (param: string): Phrase => {
    const spec = entry.params[param] as ParamSpec
    const value = held(step, param)
    if (value === null || value === undefined || (value === '' && spec.kind === 'name')) {
      return {
        gap: param,
        pieces: [{ text: spec.optional ? usualWords(step) : askWords(spec.kind) }],
        ...(spec.optional ? {} : { state: 'empty' as const }),
      }
    }
    const pieces = paramPieces(reading, param, spec, value, wordFor(param, spec.role === 'target'))
    if (pieces === 'missing')
      return { gap: param, pieces: [{ text: lostName(reading, spec, value) }], state: 'missing' }
    return { gap: param, pieces }
  }
  /** Splits "set [who]'s height to [height]" into its phrases. */
  const phrasesOf = (part: string): Phrase[] => {
    const out: Phrase[] = []
    let first = true
    for (const [, words = '', param] of part.matchAll(/([^[]+)|\[(\w+)\]/g)) {
      if (param) {
        const phrase = phraseFor(param)
        const before = out.at(-1)
        const [start] = phrase.pieces
        // "touching no other Crab", "there is an Apple"
        if (before && start && !phrase.state) {
          const words = textOf(before.pieces)
          if (/ (?:no|any|a)$/.test(words))
            phrase.pieces[0] = { ...start, text: start.text.replace(/^the /, '') }
          if (/ a$/.test(words) && /^(?!uni|use|eu|one\b)[aeiou]/i.test(phrase.pieces[0]?.text ?? ''))
            before.pieces = [{ text: `${words}n` }]
        }
        out.push(before && textOf(before.pieces).endsWith('(') ? { ...phrase, joined: true } : phrase)
        continue
      }
      let rest = words
      const last = out.at(-1)
      if (last && rest.startsWith("'s")) {
        const ref = last.gap === null ? undefined : step.with[last.gap]
        const many = isThingRef(ref) && wordFor(last.gap as string, false)(ref).many
        last.pieces = last.pieces.map((piece, i) =>
          i === last.pieces.length - 1 ? { ...piece, text: possessive(piece.text, many) } : piece,
        )
        rest = rest.slice(2)
      }
      const text = unit(last ? textOf(last.pieces) : '', rest.trim())
      if (text === '') continue
      out.push({
        gap: first ? 'step' : null,
        pieces: [{ text }],
        ...(/^[,.%]/.test(text) ? { joined: true } : {}),
      })
      first = false
    }
    return out
  }
  if (entry.id === 'value.compare') sentence = '[left] [op] [right]'

  let tail = ''
  const cut = TAILS[entry.id]
  if (cut) {
    const at = sentence.indexOf(cut)
    const gaps = [...sentence.slice(at).matchAll(/\[(\w+)\]/g)].map((match) => match[1] as string)
    const usual = (gap: string) => {
      const value = step.with[gap]
      const spec = entry.params[gap]
      return value === undefined || (value === null ? spec?.optional === true : value === spec?.default)
    }
    if (at > 0 && gaps.every(usual)) {
      tail = sentence.slice(at)
      sentence = sentence.slice(0, at)
    }
  }
  if (entry.id === 'speech.ask') {
    const choices = ([1, 2, 3, 4] as const).flatMap((number) => {
      const value = step.with[`choice${number}`]
      return isExpr(value) && value !== '' ? [{ number, text: choiceText(index, value) }] : []
    })
    const phrases = speaks(phrasesOf('[who] asks [text]'))
    const ends = [...phrasesOf('called [name]'), ...phrasesOf('[freeze]')]
    const all = choices.map(({ number, text }) => `${number} ${text}`).join(', ')
    const step_ = done(phrases, ends, { choices })
    step_.text = `${step_.text} with choices ${all || 'still to write'}, ${joinPhrases(ends.slice(0, 2))}, ${joinPhrases(ends.slice(2))}`
    return withOften(step_)
  }
  let phrases = phrasesOf(sentence)
  if (entry.id === 'speech.say') phrases = speaks(phrases)
  if (entry.id === 'speech.answered') {
    const words = answerWords(reading, step.with.name, step.with.choice)
    if (words) phrases.push({ gap: null, pieces: [{ text: `(${words})` }] })
  }
  return withOften(done(phrases, tail ? phrasesOf(tail.replace(/^, /, ' ')) : []))

  /** "each of those Millers says" */
  function speaks(phrases: Phrase[]): Phrase[] {
    const who = step.with.who
    const first = phrases[0]
    if (!first || !isThingRef(who) || first.state) return phrases
    const { words, many } = wordFor('who', false)(who)
    return [{ ...first, pieces: [{ text: eachOf(words, many), thing: who.ref }] }, ...phrases.slice(1)]
  }
  function withOften(text: StepText): StepText {
    const info = explained.actions.find(({ act }) => act === step.id)
    if (!info || isCondition(step)) return text
    const often = oftenWords(reading, rule, step.id, info.runsPer, explained)
    if (often) text.often = often
    const heard = Object.entries(entryOf(step)?.params ?? {}).find(([, { kind }]) =>
      /^(?:sound|music)$/.test(kind),
    )
    if (heard && (step.with[heard[0]] ?? null) === null) text.silent = `No ${heard[1].kind} chosen yet`
    if (step.juice) text.juice = juiceText(reading, step.juice, info.juiceOn, explained)
    return text
  }
}
/** What an optional gap means while nothing is in it. The game's own words are said as they will be seen. */
const usualWords = (step: Step): string =>
  entryOf(step)?.id === 'game.end'
    ? `“${ENDING_WORDS[held(step, 'result') as Ending] ?? ENDING_WORDS.won}”`
    : 'the usual one'
/** "Crab", in a gap that is marked, or what we can say without a name. */
function lostName({ gone, index }: Reading, spec: ParamSpec, value: Param): string {
  const thing = isThingRef(value) ? value.ref : spec.kind === 'thingType' ? String(value) : null
  if (thing !== null) return gone?.get(thing) ?? 'a Thing that was deleted'
  if (!isValueRef(value)) return missingWords(spec)
  const name = index.values.get(value.value)?.def.name ?? gone?.get(value.value)
  const owner = value.of && (copiesName(index, value.of.ref) ?? gone?.get(value.of.ref))
  return name ? (owner ? `${possessive(owner, false)} ${name}` : name) : 'a Value that was deleted'
}
function missingWords(spec: ParamSpec): string {
  const what: Partial<Record<ParamSpec['kind'], string>> = {
    scene: 'a missing scene',
    look: 'a missing Look',
    layer: 'a missing layer',
    sound: 'a missing sound',
    music: 'missing music',
    control: 'a missing control',
  }
  return what[spec.kind] ?? MISSING
}
function choiceText(index: ProjectIndex, value: Param): string {
  const plain: WordOf = (ref) => ({ words: copiesWords(index, ref, 'plain', { side: 'when' }), many: false })
  if (typeof value === 'object' && value && 'f' in value)
    return textOf(wordsWithNames(index, value.f, plain).slice(1, -1))
  return String(value)
}

/** Every question of a project, by name. The first of each name, in the order the rules run. */
const questions = new WeakMap<ProjectIndex, Map<string, Action>>()
export function questionsIn(index: ProjectIndex): ReadonlyMap<string, Action> {
  const known = questions.get(index)
  if (known) return known
  const out = new Map<string, Action>()
  const visit = (rules: readonly { kind: string }[]) => {
    for (const row of rules as (Rule | { kind: 'section'; items: Rule[] })[]) {
      if (row.kind === 'section') visit(row.items)
      if (row.kind !== 'rule') continue
      for (const act of row.do) {
        const name = act.act === 'speech.ask' ? act.with.name : undefined
        if (typeof name === 'string' && name !== '' && !out.has(name)) out.set(name, act)
      }
      visit(row.rules ?? [])
    }
  }
  for (const { items } of [index.project.sharedRules, ...index.project.scenes.map(({ rules }) => rules)])
    visit(items)
  questions.set(index, out)
  return out
}
export function answerWords(
  { index }: Reading,
  name: Param | undefined,
  choice: Param | undefined,
): string | null {
  const question = typeof name === 'string' ? questionsIn(index).get(name) : undefined
  const value = question?.with[`choice${choice ?? 1}`]
  return isExpr(value) && value !== '' ? choiceText(index, value) : null
}

export function becauseWords(
  rule: Rule,
  reading: Reading,
  because: readonly Id[],
  explained: RuleExplanation,
): string {
  const texts = because.flatMap((id) => {
    if (id === rule.id) return []
    const step = [
      ...rule.when.flatMap((each) => (isAnyOf(each) ? each.any.flat() : [each])),
      ...rule.do,
    ].find((each) => each.id === id)
    return step ? [`“${describeStepPlain(reading, rule, step, explained)}”`] : ['the rule above']
  })
  return listWords([...new Set(texts)])
}
/** Without how often it runs, which would go round in circles. */
export const describeStepPlain = (
  reading: Reading,
  rule: Rule,
  step: Step,
  explained = explainRule(reading.project, rule.id, reading.index),
): string => describeStep(reading, rule, step, { ...explained, actions: [] }).text

/** Runs in every step for as long as its conditions are true. A nested rule runs when the one around it does. */
function isOngoing({ project, book }: Reading, rule: Rule): boolean {
  const kinds = conditionsOf(rule).flatMap(({ off, test }) =>
    off || test === null ? [] : [CONDITION_BY_ID.get(test)?.kind],
  )
  if (rule.pace || kinds.length === 0 || kinds.includes('moment')) return false
  const rows = bookOf(project, book)?.items ?? []
  return rows.some((row) => (row.kind === 'section' ? row.items : [row]).some(({ id }) => id === rule.id))
}
function oftenWords(
  reading: Reading,
  rule: Rule,
  act: Id,
  runsPer: ThingRef[],
  explained: RuleExplanation,
): StepText['often'] {
  // "Once" would be wrong beside "This runs 60 times a second".
  if (runsPer.length === 0 && isOngoing(reading, rule)) return undefined
  if (runsPer.length === 0) {
    return {
      text: 'once',
      many: false,
      because:
        'Runs once, however many Copies were picked, because it does not speak of any that could be several.',
    }
  }
  const { index } = reading
  const words = runsPer.map((ref) => ({ ref, word: wordIn(explained, act, ref) }))
  const name = ({ ref, as }: ThingRef) => {
    const base = copiesName(index, ref) ?? reading.gone?.get(ref) ?? 'Thing that was deleted'
    if (as) return `${as} ${base}`
    return isGroupId(ref) ? `${runsPer.length > 1 ? 'one ' : ''}of the ${base}` : base
  }
  const loose = words.length === 1 && words[0]?.word === 'every'
  const names = listWords(runsPer.map(name))
  const mention = explained.mentions.find((m) => m.at.step === act && m.because.length > 0)
  const why = mention ? becauseWords(rule, reading, mention.because, explained) : ''
  return {
    text: `for ${loose ? 'every' : 'each'} ${names}`,
    many: true,
    because: loose
      ? `Nothing in this rule picks ${names}, so this happens to every one.`
      : `Runs once for each ${names}${why ? ` picked by ${why}` : ''}.`,
  }
}
export function juiceText(
  { index, book }: Reading,
  juice: Juice,
  on: ThingRef | 'screen' | undefined,
  explained?: RuleExplanation,
): { text: string; preset: string } {
  const preset = JUICE_PRESETS[juice.preset].name
  const strength = JUICE_WORDS[juice.strength]
  const adjusted = juice.parts && Object.keys(juice.parts).some((key) => key !== 'sound') ? ' (adjusted)' : ''
  let landing = ''
  if (juice.on && on && on !== 'screen') {
    const known = explained?.mentions.some((m) => m.ref.ref === juice.on?.ref)
    const word = onlyOne(index, juice.on.ref, book) ? 'only' : known ? 'those' : 'every'
    landing = ` on ${copiesWords(index, juice.on, word, { side: 'do' })}`
  }
  return {
    preset,
    text: `with ${strength ? `${strength} ` : ''}${preset} effect${adjusted}${landing}${juice.off ? ', turned off' : ''}`,
  }
}

/** The Thing the When side of a rule picked first, for "otherwise, if no Crab matched". */
export function firstPicked(rule: Rule): ThingRef | null {
  for (const step of rule.when) {
    if (isAnyOf(step) || step.off || step.not || !entryOf(step)?.picks) continue
    for (const key of Object.keys(entryOf(step)?.params ?? {})) {
      const value = held(step, key)
      if (isThingRef(value)) return value
      if (isValueRef(value) && value.of) return value.of
      if (typeof value === 'object' && value !== null && 'f' in value) {
        const [, id, as] = /\[((?:t|g|any)_[\w-]+)(?:~(other|new))?\./.exec(value.f) ?? []
        if (id) return { ref: id, ...(as ? { as: as as 'other' } : {}) }
      }
    }
  }
  return null
}

function describeRule(reading: Reading, rule: Rule, above: Rule | null, nested: boolean): RuleText {
  const { project, index } = reading
  const explained = explainRule(project, rule.id, index)
  const step = (each: Step) => describeStep(reading, rule, each, explained)
  const when = rule.when.map((part): StepText | BlockText =>
    isAnyOf(part)
      ? { id: part.id, off: part.off === true, branches: (part as AnyOf).any.map((all) => all.map(step)) }
      : step(part),
  )
  const plain: WordOf = (ref) => ({ words: copiesWords(index, ref, 'plain', { side: 'when' }), many: false })
  const amount = (value: Param) => {
    const pieces = paramPieces(reading, '', { kind: 'number' }, value, plain)
    return pieces === 'missing' ? MISSING : textOf(pieces)
  }
  let loop: string | null = null
  if (rule.loop?.kind === 'repeat')
    loop = `repeat ${amount(rule.loop.times)} ${unit(amount(rule.loop.times), 'times')}`
  if (rule.loop?.kind === 'each') {
    const { of } = rule.loop
    const word = explained.mentions.find((m) => m.at.step === rule.id)?.word
    const words = `${word === 'those' ? 'those' : 'the'} ${of.as ? `${of.as} ` : ''}${pluralName(index, of.ref)}`
    loop = `for each of ${copiesExist(index, of.ref) ? words : 'the missing Things'}, one at a time`
  }
  const pace = !rule.pace
    ? null
    : rule.pace.kind === 'once'
      ? 'only when it starts'
      : `at most every ${amount(rule.pace.seconds)} ${unit(amount(rule.pace.seconds), 'seconds')}`
  let opening: string | null = nested ? 'then, when' : null
  if (rule.otherwise) {
    const picked = above ? firstPicked(above) : null
    const name = picked && copiesName(index, picked.ref)
    opening = name ? `otherwise, if no ${name} matched` : 'otherwise'
    if (rule.when.length > 0) opening += name ? ', and when' : ', when'
  } else if (nested && rule.when.length === 0) opening = 'then'
  const rules = (rule.rules ?? []).map((inner, i, all) =>
    describeRule(reading, inner, all[i - 1] ?? null, true),
  )
  const out: RuleText = {
    id: rule.id,
    off: rule.off === true,
    opening,
    when,
    pace,
    loop,
    do: rule.do.map(step),
    rules,
    note: rule.note ?? null,
    text: '',
  }
  out.text = ruleWords(out)
  return out
}
const partWords = (part: StepText | BlockText): string =>
  isBlock(part)
    ? `any of these: ${part.branches.map((all) => all.map(({ text }) => text).join(' and ')).join(', or ')}${part.off ? ' (turned off)' : ''}`
    : `${part.text}${part.off ? ' (turned off)' : ''}`
export function actionWords(act: StepText): string {
  const juice = act.juice ? `, ${act.juice.text}` : ''
  return `${act.text}${juice}${act.often ? `, ${act.often.text}` : ''}${act.off ? ' (turned off)' : ''}${act.silent ? ` (${act.silent})` : ''}`
}
export function whenWords(rule: RuleText): string {
  const conditions = rule.when.map(partWords).join(' and ')
  const start = rule.opening ?? 'When'
  const all = rule.when.length === 0 ? (rule.opening ?? 'Always') : `${start} ${conditions}`
  return `${all}${rule.pace ? `, but ${rule.pace}` : ''}`
}
/** "When Bubble touches Crab, do remove those Crabs, for each Crab; then add 10 to Score, once" */
function ruleWords(rule: RuleText): string {
  const acts = rule.do.map(actionWords).join('; then ')
  const loop = rule.loop ? `, ${rule.loop}` : ''
  const inner = rule.rules.map(({ text }) => `; ${text}`).join('')
  return `${whenWords(rule)}${loop}${acts ? `, do ${acts}` : ''}${inner}`
}

/**
 * Reads rules, and remembers what it read. A rule is read again only when it changes, or when something it may speak
 * of does, so an edit redraws one rule.
 */
export function createReader(): {
  read(reading: Reading, rule: Rule, above: Rule | null): RuleText
} {
  let signs: unknown[] = []
  let known = new WeakMap<Rule, { above: Rule | null; text: RuleText }>()
  let last: ProjectIndex | null = null
  let lastBook: Book | null = null
  return {
    read(reading, rule, above) {
      if (reading.index !== last || reading.book !== lastBook) {
        last = reading.index
        lastBook = reading.book
        const next = signsOf(reading)
        if (next.some((sign, i) => sign !== signs[i]) || next.length !== signs.length) known = new WeakMap()
        signs = next
      }
      const follows = rule.otherwise ? above : null
      const found = known.get(rule)
      if (found && found.above === follows) return found.text
      const text = describeRule(reading, rule, above, false)
      known.set(rule, { above: follows, text })
      return text
    },
  }
}
/** Everything outside a rule that its words depend on. */
function signsOf(reading: Reading): unknown[] {
  const { project, index, book, ground } = reading
  const probe = project.things.map(({ id }) => id)
  return [
    book,
    ground,
    reading.gone,
    project.things,
    project.groups,
    project.values,
    project.controls,
    project.assets,
    project.scenes.map(({ id, name }) => `${id} ${name}`).join('\n'),
    project.scenes.find(({ id }) => id === book)?.values,
    project.scenes.find(({ id }) => id === book)?.layers,
    probe.filter((id) => onlyOne(index, id, book)).join(' '),
    [...questionsIn(index)].map(([name, act]) => JSON.stringify([name, act.with])).join('\n'),
  ]
}
