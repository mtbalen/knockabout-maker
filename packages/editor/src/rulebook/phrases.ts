// What a gap can be filled with, and the search over plain words: "bub tou cra" finds "Bubble touches Crab". Every
// sentence offered is the catalogue's, read by the same function as the rules themselves.
import {
  ACTION_BY_ID,
  type CatalogueEntry,
  CONDITION_BY_ID,
  COPY_READS,
  explainRule,
  indexProject,
  isAnyTrait,
  isTraitType,
  type MentionInfo,
  type Param,
  type ParamSpec,
  type Params,
  type ProjectDoc,
  type Rule,
  type RuleExplanation,
  type SettingData,
  type Thing,
  type ThingRef,
  TRAIT_TYPES,
  TRAITS,
  type TraitType,
  thingsIn,
  type ValueDef,
  type ValueRef,
  valueStatement,
  valuesOf,
} from '@knockabout/model'
import { pluralOf } from '../shell/ui/count.ts'
import {
  bareKey,
  cannot,
  everydayWords,
  isNever,
  type Known,
  keysOf,
  keyWords,
  mayBeValue,
  meantBy,
  NEW_THING,
  type Need,
  named as namedIn,
  notYet,
  numbered,
  plainly,
  type Say,
  sameState,
} from './everyday.ts'
import { gistOf, understood, unknownWords } from './gist.ts'
import { type Learnt, plainer } from './learner.ts'
import {
  afterName,
  copiesWords,
  eachOf,
  insideWords,
  type Piece,
  possessive,
  readsAsMany,
  textOf,
  type Word,
} from './names.ts'
import { isOpposite } from './opposite.ts'
import { absentIn, isMade } from './overview.ts'
import { ownedIn } from './owned.ts'
import { changeBook, changeRow, conditionsOf, everyRule, stepsOf } from './rule-edits.ts'
import { readSaid } from './said.ts'
import {
  describeStep,
  entryOf,
  held,
  isThingRef,
  type Reading,
  refsIn,
  type Step,
  tailGaps,
} from './sentence.ts'
import { mendings, strangeWords, type Vocabulary } from './spelling.ts'
import {
  COMPARE_WORDS,
  DIRECTIONS,
  directionWords,
  optionWords,
  SIDES,
  sideWords,
  spaced,
  traitName,
} from './words.ts'

export type Side = 'when' | 'do'
export type Chosen =
  /** What a step says, whole or with gaps. `given`: the numbers that were typed, so nobody asks for them again. */
  | {
      kind: 'step'
      word: string
      with: Params
      not?: boolean
      /** The rule runs only when it becomes true. */
      once?: boolean
      more?: Say['more']
      need?: Need
      timer?: string
    }
  /** The first half: "Bubble …". */
  | { kind: 'subject'; with: Params }
  | { kind: 'value'; value: Param }
  /** Asks for a new Value first. */
  | { kind: 'newValue' }
  /**
   * Makes the Value, and says this about it: the step, or the first half of one, holds its new id. `ask`: a number to
   * begin with, because it counts down and nobody wants to begin with none.
   */
  // `of`: the Thing it belongs to. Without one, it is the whole game's.
  | {
      kind: 'makeValue'
      def: ValueDef
      of?: string
      say: Extract<Chosen, { kind: 'step' | 'value' }>
      ask?: number
    }
  /** Puts the juice that suits it on the action before. */
  | { kind: 'juice'; act: string }
  /** A whole rule out of one sentence: what was typed for each step, to be read again when the ones before are there. */
  // `lasting`: only for as long as the condition is true.
  | { kind: 'both'; when: readonly string[]; do: readonly string[]; lasting?: boolean }
  /** No rule at all: a trait that is on from the start, with these settings. */
  | {
      kind: 'always'
      thing: string
      trait: TraitType
      settings: Record<string, SettingData>
      words: string
    }
  /** Only as long as they touch: the condition lasts, and an "otherwise" below undoes it. */
  | {
      kind: 'while'
      say: Extract<Chosen, { kind: 'step' }>
      back: 'copy.show' | 'copy.hide'
      who: string
    }
  /** Nothing can happen yet without one. */
  | { kind: 'newThing' }
  /** A trait does it: this leads to its settings. */
  | { kind: 'already'; thing: string; trait: TraitType }
export interface Option {
  key: string
  text: string
  pieces: Piece[]
  hint?: string
  chosen: Chosen
}
export interface OptionGroup {
  title: string
  options: Option[]
}
/** The step an option is read as, which is in no rule. */
const LOOSE = 'x_option'
const NOTHING: RuleExplanation = { mentions: [], actions: [], looks: [], statements: [] }

export interface PickContext {
  reading: Reading
  side: Side
  rule: Rule
  /** Words for a Thing here: "those Crabs". Conditions use the plain name. */
  mentions: MentionInfo[]
  /** The Things this rule speaks of already, in order. */
  spoken: ThingRef[]
  /** Things of which there is none when this rule runs, so that nothing can happen to them. */
  absent: ReadonlySet<string>
}
function refsOf(rule: Rule): ThingRef[] {
  const all = stepsOf(rule).flatMap(refsIn)
  return all.filter((ref, i) => all.findIndex((each) => each.ref === ref.ref && each.as === ref.as) === i)
}
/** `parents`: the rules it is nested in, whose picks it acts on. */
export function pickContext(
  reading: Reading,
  side: Side,
  rule: Rule,
  parents: readonly Rule[] = [],
): PickContext {
  const spoken = [...parents.flatMap(refsOf), ...refsOf(rule)].filter(
    (ref, i, all) => all.findIndex((each) => each.ref === ref.ref && each.as === ref.as) === i,
  )
  const absent = side === 'do' ? absentIn(rule, parents) : new Set<string>()
  for (const id of [...absent]) if (rule.do.some((step) => !step.off && isMade(step, id))) absent.delete(id)
  return {
    reading,
    side,
    rule,
    spoken,
    absent,
    mentions: side === 'do' ? wordsHere(reading, rule, spoken) : [],
  }
}
/** Asks explainRule about this rule as if it went on to speak of every Thing there is. */
function wordsHere(reading: Reading, rule: Rule, spoken: readonly ThingRef[]): MentionInfo[] {
  const { project, index, book } = reading
  const refs: ThingRef[] = [
    ...[...project.things, ...project.groups].map(({ id }) => ({ ref: id })),
    ...spoken,
  ]
  const tried: Rule = {
    ...rule,
    do: [
      ...rule.do,
      ...refs.map((ref, i) => ({ id: `${LOOSE}${i}`, act: 'copy.pointAt', with: { who: ref, target: ref } })),
    ],
  }
  const asIf = changeBook(project, book, (rows) => changeRow(rows, rule.id, () => [tried]))
  return explainRule(asIf, rule.id, index)
    .mentions.filter(({ at }) => at.step.startsWith(LOOSE))
    .map((mention) => ({ ...mention, at: { ...mention.at, step: LOOSE } }))
}
export function wordFor(context: PickContext, ref: ThingRef): { words: string; many: boolean } {
  const { reading, side, mentions, spoken } = context
  const word: Word =
    mentions.find((m) => m.ref.ref === ref.ref && m.ref.as === ref.as && m.at.param !== 'target')?.word ??
    'plain'
  const hasOther = spoken.some((each) => each.as === 'other' && each.ref === ref.ref)
  return {
    words: copiesWords(reading.index, ref, word, { side, hasOther }),
    many: readsAsMany(ref, word, { side, hasOther }),
  }
}

/** What would go on for ever, or start again 60 times a second, while the rule stays true. */
const ANEW = /^(?:speech\.(?:say|ask)|sound\.play|music\.play|effect\.burst|camera\.shake|juice\.play)$/
/** No moment and no pace: it does everything in it again and again, for as long as it is true. */
function runsOn({ rule, side }: PickContext): boolean {
  const all = conditionsOf(rule).filter(({ off }) => !off)
  return (
    side === 'do' &&
    rule.pace === undefined &&
    all.length > 0 &&
    !rule.otherwise &&
    all.every((each) => entryOf(each)?.kind === 'ongoing')
  )
}
/** A step read as it would be here, with "…" for its gaps. */
export function optionFor(context: PickContext, word: string, params: Params, not = false): Option {
  const { reading, side, rule, mentions, spoken } = context
  const step: Step =
    side === 'when'
      ? { id: LOOSE, test: word, with: params, ...(not ? { not: true } : {}) }
      : { id: LOOSE, act: word, with: params }
  const others = spoken
    .filter(({ as }) => as === 'other')
    .map((ref): MentionInfo => ({ at: { step: '', param: '' }, ref, word: 'other', because: [] }))
  const text = describeStep(reading, rule, step, { ...NOTHING, mentions: [...mentions, ...others] })
  const pieces: Piece[] = []
  for (const phrase of text.phrases) {
    if (pieces.length > 0 && !phrase.joined) pieces.push({ text: ' ' })
    pieces.push(...(phrase.state === 'empty' ? [{ text: '…' }] : phrase.pieces))
  }
  const control = reading.project.controls.find(({ id }) => id === params.control)
  const once = ANEW.test(word) && runsOn(context)
  return {
    key: `${word}${not ? '!' : ''} ${JSON.stringify(params)}`,
    text: textOf(pieces),
    pieces,
    ...(control ? keyHint(control.name, control.keys) : {}),
    ...(once ? { hint: 'once, when it becomes true' } : {}),
    chosen: {
      kind: 'step',
      word,
      with: params,
      ...(not ? { not: true } : {}),
      ...(once ? { once } : {}),
    },
  }
}
/** The same game with something more in it, to read what will be said once it is there. */
function asIf(context: PickContext, more: Partial<ProjectDoc>): PickContext {
  const project = { ...context.reading.project, ...more }
  return { ...context, reading: { ...context.reading, project, index: indexProject(project) } }
}
/** An everyday meaning, with what choosing it brings along. */
function optionOf(context: PickContext, say: Say): Option {
  const { things } = context.reading.project
  const there =
    say.need?.kind === 'words'
      ? asIf(context, { things: [...things, wordsThing(NEW_THING, freeWordsName(context.reading.project))] })
      : context
  const plain = optionFor(there, say.word, say.with, say.not)
  const { hint, once, more, need, timer } = say
  const hints = [hint, hint?.startsWith('once') ? undefined : plain.hint].filter(Boolean)
  return {
    ...plain,
    ...(hints.length > 0 ? { hint: hints.join(', ') } : {}),
    chosen: {
      ...(plain.chosen as Extract<Chosen, { kind: 'step' }>),
      ...(once ? { once } : {}),
      ...(more ? { more } : {}),
      ...(need ? { need } : {}),
      ...(timer ? { timer } : {}),
    },
  }
}
/** "Message", or "Message 2" beside another one. */
export function freeWordsName({ things }: ProjectDoc): string {
  const names = new Set(things.map(({ name }) => name))
  let n = 1
  while (names.has(n === 1 ? 'Message' : `Message ${n}`)) n++
  return n === 1 ? 'Message' : `Message ${n}`
}
export const wordsThing = (id: string, name: string, colour = '#1d2b2a'): Thing =>
  ({
    ...{ id, name, kind: 'text', looks: [], traits: [], values: [] },
    text: { content: '', size: 28, colour, align: 'centre', width: 320, height: 48 },
  }) as Thing

/**
 * What to type here, said with the maker's own Things: "Crab touches Star" for two, "the pointer presses Crab" for one.
 * It is a sentence of the catalogue, so typing it finds it.
 */
export function exampleFor(context: PickContext, typed = ''): string {
  const { reading, side, spoken } = context
  const own = [
    // What the rule speaks of already, last first: after "Crab touches Star", the Star is removed.
    ...spoken.flatMap(({ ref }) => reading.index.things.get(ref) ?? []).reverse(),
    ...thingGroups(context, (ref) => subjectOption('', { who: ref }, ref.ref))
      .filter(({ title }) => title === 'In this scene' || title === 'In your scenes')
      .flatMap(({ options }) =>
        options.flatMap(({ pieces }) => reading.index.things.get(pieces[0]?.thing ?? '') ?? []),
      ),
    ...reading.project.things,
  ]
  // Those that were typed come first: who writes about a Knight wants to read about the Knight.
  const said = tokensOf(typed)
  const isSaid = (thing: Thing) => tokensOf(thing.name).every((each) => said.includes(each))
  const all = [...new Set([...own.filter(isSaid), ...own])]
  // Words on the screen seldom touch anything.
  const [a, b] = [
    ...all.filter(({ kind }) => kind === 'picture'),
    ...all.filter(({ kind }) => kind !== 'picture'),
  ]
  const say = (word: string, params: Params) =>
    optionFor({ ...context, mentions: [], spoken: [] }, word, params).text
  if (side === 'do') return a ? say('copy.remove', { who: { ref: a.id } }) : say('game.restart', {})
  if (a && b && b.kind === 'picture') return say('copy.touches', { a: { ref: a.id }, b: { ref: b.id } })
  if (a) return say(a.kind === 'button' ? 'button.pressed' : 'pointer.presses', { who: { ref: a.id } })
  return say('scene.starts', {})
}

// ---- What there is to speak of

export interface HeldValue {
  def: ValueDef
  ref: ValueRef
}
export function valuesHere({ index, book }: Reading): HeldValue[] {
  const { project } = index
  const scene = project.scenes.find(({ id }) => id === book)
  return [...project.values, ...(scene?.values ?? [])].map((def) => ({ def, ref: { value: def.id } }))
}
function valuesFor({ index }: Reading, ref: ThingRef): HeldValue[] {
  const thing = index.things.get(ref.ref)
  const defs = thing ? valuesOf(index, thing) : (index.groups.get(ref.ref)?.values ?? [])
  return defs.map((def) => ({ def, ref: { value: def.id, of: ref } }))
}
const codeOf = ({ value, of }: ValueRef) =>
  of ? `[${of.ref}${of.as ? `~${of.as}` : ''}.${value}]` : `[${value}]`

function statementOption(context: PickContext, { def, ref }: HeldValue, yes: boolean): Option {
  const said = valueStatement(def.name, yes)
  const owner = ref.of && wordFor(context, ref.of)
  const text = owner ? `${eachOf(owner.words, owner.many)} ${afterName(said)}` : said
  const mark = context.side === 'do' ? 'mark that ' : ''
  return {
    key: `${def.id} ${yes} ${ref.of?.ref ?? ''}${ref.of?.as ?? ''}`,
    text: mark + text,
    pieces: [...(mark ? [{ text: mark }] : []), { text, ...(ref.of ? { thing: ref.of.ref } : {}) }],
    chosen:
      context.side === 'do'
        ? { kind: 'step', word: 'value.set', with: { value: ref, to: yes } }
        : { kind: 'step', word: 'value.isYes', with: { value: ref }, ...(yes ? {} : { not: true }) },
  }
}
/** "Score is at least …", or "add … to Score". */
function valuePhrases(context: PickContext, held: HeldValue): Option[] {
  const { def, ref } = held
  if (def.type === 'yesNo') {
    const both = [statementOption(context, held, true), statementOption(context, held, false)]
    return context.side === 'do' ? [...both, optionFor(context, 'value.flip', { value: ref })] : both
  }
  if (context.side === 'when') {
    const signs = def.type === 'number' ? Object.keys(COMPARE_WORDS) : ['=', '!=']
    const usual = def.type === 'number' ? ['>=', '<=', '=', '>', '<', '!='] : signs
    return usual.map((op) => optionFor(context, 'value.compare', { left: { f: codeOf(ref) }, op }))
  }
  if (def.type === 'text') return [optionFor(context, 'value.set', { value: ref })]
  return ['value.add', 'value.take', 'value.set'].map((word) => optionFor(context, word, { value: ref }))
}

// ---- What fits a Thing

const TOPICS: readonly [string, RegExp][] = [
  [
    'Touching and place',
    /^copy\.(touches|isTouching|stopsTouching|isNear|isOutside|isAtEdge|isOnScreen|isMoving|noneLeft|appears)$/,
  ],
  ['Pressing', /^(pointer|button|input)\./],
  ['Create and remove', /^copy\.(create|createAt|remove|show|hide)$/],
  ['Move and aim', /^copy\.(move|send|keep|point|turn|launch|stop$|isFacing)|^pick\./],
  [
    'Looks and size',
    /^(look|text)\.|^copy\.(setProperty|changeProperty|toFront|toBack)|^(effect|juice|camera)\./,
  ],
  ['Talking', /^speech\./],
  ['Time', /^(time|timer|scene\.starts|always)|^copy\.(every|timer|startTimer|stopTimer)/],
  ['Height', /^copy\.(setHeight|changeHeight|hop|drop|isOver|isBeneath|isInAir|lands)$/],
  ['Values', /^value\./],
  ['Traits', /^trait\./],
  ['Sound', /^(sound|music)\./],
  ['Scene and game', /^(scene|game|saved|random)\b/],
]
const topicOf = (id: string) => TOPICS.find(([, ids]) => ids.test(id))?.[0] ?? 'More'
const COMMON: Record<Side, readonly string[]> = {
  when: [
    'copy.touches',
    'copy.isNear',
    'pointer.presses',
    'button.pressed',
    'copy.noneLeft',
    'copy.isOutside',
  ],
  do: ['copy.remove', 'copy.create', 'text.set', 'copy.changeProperty', 'copy.launchTowards', 'speech.say'],
}
const HEIGHT = /^copy\.(setHeight|changeHeight|hop|drop|isOver|isBeneath|isInAir|lands)$/

/** The gap that says who a step is about. */
function subjectGap(entry: CatalogueEntry): string | undefined {
  return Object.entries(entry.params).find(
    ([, spec]) => spec.kind === 'thing' && spec.role === 'subject',
  )?.[0]
}
const plays = ({ fps, facings }: Thing['looks'][number]): boolean =>
  fps > 0 && facings.some((facing) => facing && 'frames' in facing && facing.frames.length > 1)
function fitsKinds(id: string, things: readonly Thing[], ground: Reading['ground']): boolean {
  if (HEIGHT.test(id)) return ground !== 'flat'
  if (id === 'copy.toFront' || id === 'copy.toBack') return ground !== 'isometric'
  if (id === 'text.set') return things.some(({ kind }) => kind !== 'picture')
  if (id === 'button.pressed') return things.some(({ kind }) => kind === 'button')
  // One Look is enough to start again or to play faster, if it moves.
  if (id === 'look.speed') return things.some(({ looks }) => looks.some(plays))
  if (id === 'look.show') return things.some(({ looks }) => looks.length > 1 || looks.some(plays))
  if (id.startsWith('look.')) return things.some(({ looks }) => looks.length > 1)
  if (id.startsWith('trait.')) return things.some(({ traits }) => traits.length > 0)
  return true
}
const entriesOf = (side: Side) => [...(side === 'when' ? CONDITION_BY_ID : ACTION_BY_ID).values()]
/** Entries that belong to a trait start with its type. */
const traitOf = (id: string) => TRAIT_TYPES.find((type) => id.startsWith(`${type}.`))

/** What this Thing can do or have done to it: its traits' own phrases first, then the usual ones, then the rest. */
export function thingPhrases(context: PickContext, ref: ThingRef): OptionGroup[] {
  const { reading, side } = context
  const things = thingsIn(reading.index, ref.ref)
  const groups = new Map<string, Option[]>()
  const put = (title: string, option: Option) => {
    groups.set(title, [...(groups.get(title) ?? []), option])
  }
  const usual = COMMON[side].filter((id) => fitsKinds(id, things, reading.ground))
  const entries = entriesOf(side)
  for (const entry of entries) {
    const trait = traitOf(entry.id)
    const gap = subjectGap(entry)
    if (!trait || !gap || !things.some(({ traits }) => traits.some(({ type }) => type === trait))) continue
    put(`Because of ${traitName(trait)}`, optionFor(context, entry.id, { [gap]: ref }))
  }
  const values = valuesFor(reading, ref)
  for (const id of usual) {
    const entry = (side === 'when' ? CONDITION_BY_ID : ACTION_BY_ID).get(id) as CatalogueEntry
    put('Often used', optionFor(context, id, { [subjectGap(entry) as string]: ref }))
  }
  for (const value of values)
    for (const option of valuePhrases(context, value).slice(0, 3)) put('Its Values', option)
  for (const entry of entries) {
    const gap = subjectGap(entry)
    if (!gap || traitOf(entry.id) || usual.includes(entry.id)) continue
    if (!fitsKinds(entry.id, things, reading.ground)) continue
    put(topicOf(entry.id), optionFor(context, entry.id, { [gap]: ref }))
  }
  return [...groups].map(([title, options]) => ({ title, options }))
}

/** What to offer when the first half of a step is there: `with` holds a Thing, a Value or a control. */
export function subjectPhrases(context: PickContext, params: Params): OptionGroup[] {
  const [value] = Object.values(params).filter((each) => each !== null)
  if (isThingRef(value)) return thingPhrases(context, value)
  if (value && typeof value === 'object' && 'value' in value) {
    const def = context.reading.index.values.get(value.value)?.def
    return def ? [{ title: '', options: valuePhrases(context, { def, ref: value }) }] : []
  }
  if (typeof value === 'string') {
    const words = ['input.pressed', 'input.held', 'input.released']
    return [{ title: '', options: words.map((word) => optionFor(context, word, { control: value })) }]
  }
  return []
}
/** Who or what a step is about, to change what it says and keep the rest. */
export function subjectOf(step: Step): Params {
  const entry = entryOf(step)
  if (!entry) return step.with
  if (entry.id === 'value.compare') {
    const left = step.with.left
    const [, owner, as, value] =
      (left &&
        typeof left === 'object' &&
        'f' in left &&
        /^\[(?:((?:t|g|any)_[\w-]+)(?:~(other|new))?\.)?(v_[\w-]+)\]$/.exec(left.f)) ||
      []
    if (!value) return {}
    return {
      value: { value, ...(owner ? { of: { ref: owner, ...(as ? { as: as as 'other' } : {}) } } : {}) },
    }
  }
  for (const [key, spec] of Object.entries(entry.params)) {
    const value = step.with[key]
    if (value === undefined || value === null) continue
    if (spec.kind === 'thing' || spec.kind === 'value' || spec.kind === 'control') return { [key]: value }
  }
  return {}
}

/** "Action 1" says nothing about which key it is. "Left" does. */
const keyHint = (name: string, keys: readonly string[]): { hint?: string } => {
  const isPlain = keys.some((code) => bareKey(keyWords(code)) === name.toLowerCase())
  return keys.length === 0 || isPlain ? {} : { hint: keysOf(keys) }
}
const subjectOption = (words: string, params: Params, thing?: string): Option => ({
  key: `subject ${JSON.stringify(params)}`,
  text: words,
  pieces: [{ text: words, ...(thing ? { thing } : {}) }],
  chosen: { kind: 'subject', with: params },
})

/** Every Thing, Group and trait a gap can name, nearest to hand first. */
export function thingGroups(context: PickContext, make: (ref: ThingRef) => Option): OptionGroup[] {
  const { reading, spoken } = context
  const { project, index } = reading
  const scene = index.scenes.get(reading.book)
  const placed = new Set(
    scene
      ? scene.copies.map(({ thing }) => thing)
      : project.scenes.flatMap(({ copies }) => copies.map(({ thing }) => thing)),
  )
  const said = new Set(spoken.filter(({ as }) => !as).map(({ ref }) => ref))
  const seen = new Set<string>()
  const list = (title: string, refs: readonly ThingRef[]): OptionGroup => ({ title, options: refs.map(make) })
  const isAbsent = ({ ref, as }: ThingRef) => !as && context.absent.has(ref)
  const things = project.things.filter(({ id }) => !said.has(id))
  const traits = TRAIT_TYPES.filter((type) =>
    project.things.some((thing) => thing.traits.some((each) => each.type === type)),
  )
  return [
    list(
      'Already in this rule',
      spoken.filter(
        (ref) =>
          !isAbsent(ref) && (isAnyTrait(ref.ref) || index.things.has(ref.ref) || index.groups.has(ref.ref)),
      ),
    ),
    list(
      scene ? 'In this scene' : 'In your scenes',
      things.filter(({ id }) => placed.has(id)).map(({ id }) => ({ ref: id })),
    ),
    list(
      'Groups',
      project.groups.filter(({ id }) => !said.has(id)).map(({ id }) => ({ ref: id })),
    ),
    list(
      'Not placed yet',
      things.filter(({ id }) => !placed.has(id)).map(({ id }) => ({ ref: id })),
    ),
    list(
      'Any with a trait',
      traits.map((type) => ({ ref: `any_${type}` as const })),
    ),
    list('None left when this runs', spoken.filter(isAbsent)),
  ]
    .map(({ title, options }) => ({
      title,
      // After "create Splash", Splash by itself means the new one too.
      options: options.filter(({ text }) => !seen.has(text) && seen.add(text)),
    }))
    .filter(({ options }) => options.length > 0)
}
/** The first list, before anything has been chosen. */
export function firstGroups(context: PickContext, canMakeThing = false): OptionGroup[] {
  const { reading, side } = context
  const every = thingGroups(context, (ref) => {
    const words = wordFor(context, ref)
    return subjectOption(words.words, { who: ref }, ref.ref)
  })
  // A game's first Thing is spoken of before it is placed.
  const isPlaced = every.some(({ title }) => title === 'In this scene' || title === 'In your scenes')
  const isRare = ({ title }: OptionGroup) =>
    title === 'Any with a trait' ||
    title === 'None left when this runs' ||
    (title === 'Not placed yet' && isPlaced)
  const things = every.filter((group) => !isRare(group))
  const rare = every.filter(isRare)
  const values = valuesHere(reading).flatMap((held): Option[] =>
    held.def.type === 'yesNo'
      ? [statementOption(context, held, true), statementOption(context, held, false)]
      : [subjectOption(`${held.def.name}…`, { value: held.ref })],
  )
  // For someone who has just begun, a Value means nothing yet.
  const isBare = reading.project.things.length === 0
  const thingFirst: Option = {
    key: 'new thing',
    text: 'Add a Thing first',
    pieces: [{ text: 'Add a Thing first' }],
    chosen: { kind: 'newThing' },
  }
  const start = isBare && canMakeThing ? [{ title: '', options: [thingFirst] }] : []
  const direct = (ids: readonly string[]) => ids.map((id) => optionFor(context, id, {}))
  const newValue: Option = {
    key: 'new value',
    text: 'a new Value…',
    pieces: [{ text: 'a new Value…' }],
    chosen: { kind: 'newValue' },
  }
  const valueGroup = [{ title: 'Values', options: [...values, newValue] }]
  const [early, late] = isBare ? [[], valueGroup] : [valueGroup, []]
  const plain = entriesOf(side)
    .filter((entry) => !subjectGap(entry) && !/^(value|input)\./.test(entry.id))
    .map(({ id }) => id)
  if (side === 'when') {
    const controls = reading.project.controls.map(({ id, name, keys }) => ({
      ...subjectOption(`${name}…`, { control: id }),
      ...keyHint(name, keys),
    }))
    const isTime = (id: string) => topicOf(id) === 'Time'
    const isPress = (id: string) => topicOf(id) === 'Pressing'
    return [
      ...start,
      ...things,
      ...early,
      { title: 'Keys and buttons', options: [...controls, ...direct(plain.filter(isPress))] },
      { title: 'Time', options: direct(plain.filter(isTime)) },
      { title: 'More', options: direct(plain.filter((id) => !isTime(id) && !isPress(id))) },
      ...rare,
      ...late,
    ]
  }
  const usual = [
    ...[
      'sound.play',
      'copy.createSomewhere',
      'copy.createAt',
      'scene.go',
      'scene.restart',
      'game.end',
      'game.restart',
    ],
    'timer.start',
  ]
  return [
    ...start,
    ...things,
    ...early,
    { title: 'Sound, scenes and time', options: direct(usual) },
    { title: 'More', options: direct(plain.filter((id) => !usual.includes(id))) },
    ...rare,
    ...late,
  ]
}

// ---- One gap

/** The kind of value a gap for "any" takes, from the gaps beside it. */
export type GapType = 'number' | 'text' | 'yesNo' | 'any'
export function gapType({ index }: Reading, step: Step, param: string): GapType {
  const spec = entryOf(step)?.params[param]
  if (!spec) return 'any'
  if (spec.kind === 'number' || spec.kind === 'direction') return 'number'
  if (spec.kind === 'text' || spec.kind === 'yesNo') return spec.kind
  const typeOf = (value: Param | undefined): GapType => {
    if (typeof value === 'number') return 'number'
    if (typeof value === 'string') return 'text'
    if (typeof value === 'boolean') return 'yesNo'
    if (value && 'value' in value) return index.values.get(value.value)?.def.type ?? 'any'
    const id = value && 'f' in value ? /^\[(?:[\w~-]+\.)?(v_[\w-]+)\]$/.exec(value.f)?.[1] : undefined
    return id ? (index.values.get(id)?.def.type ?? 'any') : value ? 'number' : 'any'
  }
  switch (entryOf(step)?.id) {
    case 'value.compare':
      return param === 'right' ? typeOf(step.with.left) : 'any'
    case 'value.set':
      return typeOf(step.with.value)
    case 'copy.setProperty':
      return String(held(step, 'property')).startsWith('flip') ? 'yesNo' : 'number'
    case 'trait.set': {
      const spec = settingSpec(step)
      return spec?.type === 'number' || spec?.type === 'yesNo' ? spec.type : 'any'
    }
    default:
      return 'any'
  }
}
function settingSpec(step: Step) {
  const { trait, setting } = step.with
  if (typeof trait !== 'string' || !isTraitType(trait) || typeof setting !== 'string') return undefined
  return Object.hasOwn(TRAITS[trait].settings, setting) ? TRAITS[trait].settings[setting] : undefined
}

const valueOption = (text: string, value: Param, more: Partial<Option> = {}): Option => ({
  key: `value ${JSON.stringify(value)}`,
  text,
  pieces: [{ text }],
  chosen: { kind: 'value', value },
  ...more,
})
/** Names of timers or questions already used, so that a rule can speak of the same one. */
function namesInUse({ project }: Reading, ids: RegExp): string[] {
  const out = new Set<string>()
  for (const { items } of [project.sharedRules, ...project.scenes.map(({ rules }) => rules)]) {
    for (const rule of everyRule(items)) {
      for (const step of stepsOf(rule)) {
        const { name } = step.with
        if (ids.test(entryOf(step)?.id ?? '') && typeof name === 'string' && name) out.add(name)
      }
    }
  }
  return [...out]
}

/** Everything a gap can hold, for gaps that are filled by choosing. Null: it is filled by typing. */
export function gapGroups(context: PickContext, step: Step, param: string): OptionGroup[] | null {
  const { reading } = context
  const { project, index, ground, book } = reading
  const entry = entryOf(step)
  const spec = entry?.params[param]
  if (!entry || !spec) return null
  const one = (options: Option[], title = ''): OptionGroup[] => [{ title, options }]
  const all = (list: readonly { id: string; name: string }[]) =>
    one(list.map(({ id, name }) => valueOption(name, id)))
  switch (spec.kind) {
    case 'thing': {
      const target = spec.role === 'target'
      const first = subjectGap(entry)
      const beside = first !== param && first ? step.with[first] : undefined
      const make = (ref: ThingRef): Option => {
        // "Crab touches Crab" means another one.
        const same =
          context.side === 'when' &&
          isThingRef(beside) &&
          beside.ref === ref.ref &&
          beside.as === ref.as &&
          !ref.as
        const meant: ThingRef = same ? { ref: ref.ref, as: 'other' } : ref
        const word =
          context.mentions.find(
            (m) => m.ref.ref === ref.ref && m.ref.as === ref.as && (m.at.param === 'target') === target,
          )?.word ?? 'plain'
        const text = target
          ? copiesWords(index, meant, word, { side: 'do', target })
          : wordFor(context, meant).words
        return valueOption(text, meant, { pieces: [{ text, thing: ref.ref }] })
      }
      return thingGroups(context, make)
    }
    case 'thingType':
      return thingGroups({ ...context, spoken: [] }, (ref) => {
        const text = copiesWords(index, ref, 'plain', { side: 'when' })
        return valueOption(text, ref.ref, { pieces: [{ text, thing: ref.ref }] })
      }).filter(({ title }) => title !== 'Any with a trait')
    case 'value': {
      const wants = {
        'value.isYes': 'yesNo',
        'value.flip': 'yesNo',
        'value.add': 'number',
        'value.take': 'number',
      }[entry.id]
      const fits = ({ def }: HeldValue) => wants === undefined || def.type === wants
      const said = context.spoken.flatMap((ref) => valuesFor(reading, ref)).filter(fits)
      const rest = [...project.things, ...project.groups]
        .filter(({ id }) => !context.spoken.some(({ ref }) => ref === id))
        .flatMap(({ id }) => valuesFor(reading, { ref: id }))
        .filter(fits)
      const make = ({ def, ref }: HeldValue) => {
        const owner = ref.of && wordFor(context, ref.of)
        const text = owner ? `${possessive(owner.words, owner.many)} ${def.name}` : def.name
        return valueOption(text, ref, { pieces: [{ text, ...(ref.of ? { thing: ref.of.ref } : {}) }] })
      }
      return [
        { title: 'Values', options: valuesHere(reading).filter(fits).map(make) },
        { title: 'Of the Things in this rule', options: said.map(make) },
        { title: 'Of other Things', options: rest.map(make) },
      ].filter(({ options }) => options.length > 0)
    }
    case 'scene':
      return all(project.scenes)
    case 'control':
      return one(project.controls.map(({ id, name, keys }) => valueOption(name, id, keyHint(name, keys))))
    case 'layer':
      return all(index.scenes.get(book)?.layers ?? project.scenes.flatMap(({ layers }) => layers))
    case 'sound':
    case 'music': {
      const sorted = project.assets.filter(({ kind }) => kind === 'sound' || kind === 'music')
      return all(sorted.toSorted((a, b) => Number(b.kind === spec.kind) - Number(a.kind === spec.kind)))
    }
    case 'look': {
      const who = step.with.who
      const things = isThingRef(who) ? thingsIn(index, who.ref) : project.things
      const seen = new Set<string>()
      const looks = things
        .flatMap(({ looks }) => looks)
        .filter(({ name }) => !seen.has(name) && seen.add(name))
      return all(looks)
    }
    case 'trait': {
      const who = step.with.who
      const things = isThingRef(who) ? thingsIn(index, who.ref) : project.things
      const has = TRAIT_TYPES.filter((type) =>
        things.some(({ traits }) => traits.some((each) => each.type === type)),
      )
      return all((has.length > 0 ? has : TRAIT_TYPES).map((type) => ({ id: type, name: traitName(type) })))
    }
    case 'setting': {
      const { trait } = step.with
      const settings =
        typeof trait === 'string' && isTraitType(trait) ? Object.keys(TRAITS[trait].settings) : []
      return all(settings.map((id) => ({ id, name: spaced(id) })))
    }
    case 'option':
      return one((spec.options ?? []).map((code) => valueOption(optionWords(param, code), code)))
    case 'side':
      return one(SIDES.map((side) => valueOption(sideWords(side, ground), side)))
    case 'yesNo':
      return one([valueOption('yes', true), valueOption('no', false)])
    case 'direction':
      return one(DIRECTIONS.map((degrees) => valueOption(directionWords(degrees, ground), degrees)))
    case 'name': {
      const about = entry.id.startsWith('speech.')
        ? /^speech\./
        : entry.id.startsWith('copy.')
          ? /^copy\..*[tT]imer/
          : /^timer\./
      return one(namesInUse(reading, about).map((name) => valueOption(name, name)))
    }
    case 'any': {
      if (gapType(reading, step, param) === 'yesNo')
        return one([valueOption('yes', true), valueOption('no', false)])
      const setting = entry.id === 'trait.set' ? settingSpec(step) : undefined
      if (!setting || setting.type === 'number') return null
      const words = (setting.options ?? []).map((code) => valueOption(spaced(code), code))
      const named = {
        path: project.paths,
        control: project.controls,
        thing: [...project.things, ...project.groups],
      }[setting.type as 'path']
      return one([...words, ...(named ?? []).map(({ id, name }) => valueOption(name, id))])
    }
    default:
      return null
  }
}

// ---- What to ask next

/** The gaps of a step in the order its sentence has them. */
function gapsInOrder(step: Step): [string, ParamSpec][] {
  const entry = entryOf(step)
  if (!entry) return []
  const sentence =
    (entry.sentenceMover && step.with.trait ? entry.sentenceMover : entry.sentence) + entry.sentence
  return [...new Set([...sentence.matchAll(/\[(\w+)\]/g)].map((match) => match[1] as string))].flatMap(
    (key) => {
      const spec = entry.params[key]
      return spec ? [[key, spec]] : []
    },
  )
}
export function emptyGap(step: Step): string | null {
  if (!entryOf(step)) return 'step'
  for (const [key, spec] of gapsInOrder(step)) {
    const value = held(step, key)
    if (!spec.optional && (value === undefined || value === null)) return key
  }
  if (entryOf(step)?.id === 'speech.ask' && ![1, 2, 3, 4].some((n) => step.with[`choice${n}`]))
    return 'choice1'
  return null
}
/** The next gap to open after one was filled: an empty one, else a number nobody has looked at yet. */
export function nextGap(step: Step, quick: boolean): string | null {
  const empty = emptyGap(step)
  if (empty || quick) return empty
  const tail = tailGaps(step)
  for (const [key, spec] of gapsInOrder(step)) {
    if (
      (spec.kind === 'number' || spec.kind === 'direction') &&
      step.with[key] === undefined &&
      !tail.includes(key)
    )
      return key
  }
  return null
}
/** Another thing to say with the same Things and numbers, as far as they fit: spec 04 section 4.5. */
export function keepWhatFits(step: Step, chosen: Extract<Chosen, { kind: 'step' }>): Params {
  const from = entryOf(step)
  const to = ('test' in step ? CONDITION_BY_ID : ACTION_BY_ID).get(chosen.word)
  if (!from || !to) return chosen.with
  const out: Params = { ...chosen.with }
  const used = new Set<string>(Object.keys(chosen.with))
  const old = Object.entries(from.params).filter(
    ([key]) => step.with[key] !== undefined && step.with[key] !== null,
  )
  const taken = new Set(
    old
      .filter(([key]) => JSON.stringify(Object.values(chosen.with)).includes(JSON.stringify(step.with[key])))
      .map(([key]) => key),
  )
  for (const [key, spec] of Object.entries(to.params)) {
    if (used.has(key)) continue
    const same = old.find(([name, was]) => name === key && was.kind === spec.kind && !taken.has(name))
    const alike =
      same ??
      old.find(
        ([name, was]) =>
          was.kind === spec.kind &&
          !taken.has(name) &&
          (spec.kind === 'thing' || spec.kind === 'value' || spec.kind === 'text' || spec.kind === 'name'),
      )
    if (!alike) continue
    taken.add(alike[0])
    out[key] = step.with[alike[0]] as Param
  }
  return out
}

// ---- Search

const FILLERS = new Set([
  'the',
  'a',
  'an',
  'to',
  'of',
  'with',
  'and',
  'then',
  'when',
  'do',
  'at',
  'for',
  'is',
  'it',
  'by',
  'from',
  'on',
  'in',
  'that',
  'if',
  // "Crab touches the other Crab"
  'other',
])
interface Named {
  tokens: string[]
  value: Param
}
interface Template {
  word: string
  not: boolean
  literals: string[]
  synonyms: string[]
  gaps: [string, ParamSpec][]
  preset: Params
  rank: number
}
export const tokensOf = (text: string): string[] =>
  (text.replace(/[“”]/g, '"').match(/"[^"]*"?|[^\s"]+/g) ?? [])
    .flatMap((token) =>
      token.startsWith('"')
        ? [token]
        : token
            .toLowerCase()
            .replace(/^['’(]+|[…,;:.!?)]+$/g, '')
            // "the scene's edge", "those Crabs' size", "25%"
            .replace(/['’]s?$/, '')
            .replace(/^(-?\d+(?:\.\d+)?)%$/, '$1 %')
            .split(' '),
    )
    .filter(Boolean)
/** "hits" finds "hit", and "bub" finds "Bubble". */
const begins = (word: string, token: string) =>
  word.startsWith(token) ||
  (word.length > 2 && ['s', 'es', 'ing', 'ed'].includes(token.slice(word.length)) && token.startsWith(word))
const wordsIn = (text: string) =>
  text
    .toLowerCase()
    .replace(/\[\w+\]/g, ' ')
    .match(/[\p{L}\p{N}%-]+/gu) ?? []

const templates: Partial<Record<Side, Template[]>> = {}
function templatesOf(side: Side): Template[] {
  const known = templates[side]
  if (known) return known
  const out: Template[] = []
  for (const entry of entriesOf(side)) {
    const rank = COMMON[side].includes(entry.id) ? 0.4 : traitOf(entry.id) ? -0.2 : 0
    const add = (sentence: string, not: boolean, preset: Params = {}) => {
      const gaps = [...sentence.matchAll(/\[(\w+)\]/g)].flatMap(([, key = '']): [string, ParamSpec][] => {
        const spec = entry.params[key]
        return spec && preset[key] === undefined ? [[key, spec]] : []
      })
      out.push({
        word: entry.id,
        not,
        literals: wordsIn(sentence),
        synonyms: [...entry.words.flatMap(wordsIn), ...wordsIn(spaced(entry.id.split('.')[1] ?? ''))],
        gaps,
        preset,
        rank,
      })
    }
    if (entry.id === 'value.compare') {
      for (const [op, words] of Object.entries(COMPARE_WORDS)) add(`[left] ${words} [right]`, false, { op })
      continue
    }
    if (entry.id === 'value.isYes') continue
    add(entry.sentence, false)
    if (entry.sentenceMover) add(entry.sentenceMover, false)
    if (entry.sentenceNot) add(entry.sentenceNot, true)
  }
  templates[side] = out
  return out
}

function nameTables(context: PickContext) {
  const { reading } = context
  const { project } = reading
  const named = (list: readonly { id: string; name: string }[]): Named[] =>
    list.map(({ id, name }) => ({ tokens: wordsIn(name), value: id }))
  const anyone = [...project.things, ...project.groups].map(({ id }): ThingRef => ({ ref: id }))
  const refs = [...context.spoken, ...anyone].filter(
    (ref, i, all) => all.findIndex((each) => each.ref === ref.ref && each.as === ref.as) === i,
  )
  const nameOfRef = ({ ref, as }: ThingRef) => {
    const thing = reading.index.things.get(ref)
    const plain = copiesWords(reading.index, { ref }, 'plain', { side: 'when' })
    return [...(as ? [as] : []), ...wordsIn(plain), ...wordsIn(thing ? pluralOf(thing) : '')]
  }
  const things: Named[] = refs.map((ref) => ({ tokens: nameOfRef(ref), value: ref }))
  const owners = refs.filter(
    ({ as, ref }) => !as || context.spoken.some((each) => each.ref === ref && each.as === as),
  )
  const values = [...valuesHere(reading), ...owners.flatMap((ref) => valuesFor(reading, ref))]
  const valueNames = values.map((held) => ({
    held,
    tokens: [...(held.ref.of ? nameOfRef(held.ref.of) : []), ...wordsIn(held.def.name)],
  }))
  return { reading, things, values: valueNames, named }
}
type Tables = ReturnType<typeof nameTables>

/** Names that could go in a gap. */
function namesForGap(tables: Tables, word: string, key: string, spec: ParamSpec, filled: Params): Named[] {
  const { project, ground, index } = tables.reading
  const coded = (codes: readonly string[], words: (code: string) => string): Named[] =>
    codes.map((code) => ({ tokens: wordsIn(words(code)), value: code }))
  switch (spec.kind) {
    case 'thing':
      return tables.things
    case 'thingType':
      return tables.things.flatMap(({ tokens, value }) =>
        isThingRef(value) && !value.as ? [{ tokens, value: value.ref }] : [],
      )
    case 'value': {
      const wants = word === 'value.flip' ? 'yesNo' : word === 'value.set' ? null : 'number'
      return tables.values
        .filter(({ held }) => (wants ? held.def.type === wants : held.def.type !== 'yesNo'))
        .map(({ held, tokens }) => ({ tokens, value: held.ref }))
    }
    case 'number':
    case 'any':
      if (
        spec.kind === 'number'
          ? word !== 'value.add' && word !== 'value.take'
          : word !== 'value.compare' && word !== 'value.set'
      )
        return []
      return tables.values
        .filter(({ held }) => held.def.type === 'number' || (held.def.type === 'text' && spec.kind === 'any'))
        .map(({ held, tokens }) => ({ tokens, value: { f: codeOf(held.ref) } }))
    case 'control':
      return tables.named(project.controls)
    case 'scene':
      return tables.named(project.scenes)
    case 'sound':
    case 'music':
      return tables.named(project.assets.filter(({ kind }) => kind === spec.kind))
    case 'look': {
      const who = filled.who
      const things = isThingRef(who) ? thingsIn(index, who.ref) : project.things
      return tables.named(things.flatMap(({ looks }) => looks))
    }
    case 'trait':
      return coded(TRAIT_TYPES, traitName)
    case 'option':
      return coded(spec.options ?? [], (code) => optionWords(key, code))
    case 'side':
      return SIDES.map((side) => ({ tokens: wordsIn(sideWords(side, ground)), value: side }))
    case 'direction':
      return DIRECTIONS.map((degrees) => ({
        tokens: wordsIn(directionWords(degrees, ground)),
        value: degrees,
      }))
    case 'name':
      return namesInUse(tables.reading, word.startsWith('speech.') ? /^speech\./ : /[tT]imer/).map(
        (name) => ({ tokens: wordsIn(name), value: name }),
      )
    default:
      return []
  }
}
interface Found {
  with: Params
  score: number
}
/** All the ways the typed words can be read as this phrase. */
function readAs(template: Template, tokens: readonly string[], tables: Tables): Found[] {
  const out: Found[] = []
  const names = new Map<string, Named[]>()
  const visit = (at: number, filled: Params, used: ReadonlySet<number>, score: number) => {
    if (out.length >= 24) return
    const token = tokens[at]
    if (token === undefined) {
      out.push({ with: filled, score })
      return
    }
    const open = template.gaps.filter(([key]) => filled[key] === undefined)
    if (/^-?\d+(\.\d+)?$/.test(token)) {
      const gap = open.find(
        ([key, { kind }]) => kind === 'number' || kind === 'direction' || (kind === 'any' && key !== 'left'),
      )
      if (gap) visit(at + 1, { ...filled, [gap[0]]: Number(token) }, used, score + 3)
      // "Scene 2"
      if (gap) return
    }
    if (token.startsWith('"')) {
      const gap = open.find(([, { kind }]) => kind === 'text' || kind === 'name')
      if (gap) visit(at + 1, { ...filled, [gap[0]]: token.replaceAll('"', '') }, used, score + 3)
      return
    }
    let read = false
    const literal = template.literals.findIndex((word, i) => !used.has(i) && begins(word, token))
    if (literal >= 0) {
      read = true
      const whole = template.literals[literal] === token ? 1 : 0
      const early = literal === 0 ? 0.5 : 0
      visit(
        at + 1,
        filled,
        new Set([...used, literal]),
        score + (FILLERS.has(token) ? 0.6 : 3 + whole + early),
      )
    }
    // Only the first empty gap of each kind, so that names are taken in the order of the sentence.
    const kinds = new Set<string>()
    for (const [key, spec] of open) {
      if (kinds.has(spec.kind)) continue
      kinds.add(spec.kind)
      const list =
        names.get(`${key} ${JSON.stringify(filled.who ?? '')}`) ??
        namesForGap(tables, template.word, key, spec, filled)
      names.set(`${key} ${JSON.stringify(filled.who ?? '')}`, list)
      for (const { tokens: parts, value } of list) {
        if (
          token.length < 2 &&
          parts[0]?.length !== 1 &&
          tokens.length > 1 &&
          at < tokens.length - 1 &&
          !parts[0]?.startsWith(token)
        )
          continue
        let taken = 0
        let exact = 0
        let left = parts
        while (at + taken < tokens.length) {
          const next = tokens[at + taken] as string
          const match = left.findIndex((part) => begins(part, next))
          if (match < 0) break
          if (left[match] === next) exact++
          left = left.toSpliced(match, 1)
          taken++
        }
        if (taken === 0) continue
        // "on the right" is not meant by "the".
        if (left.length > 0 && tokens.slice(at, at + taken).every((t) => FILLERS.has(t))) continue
        const other = isThingRef(value) && template.gaps.some(([k]) => k !== key && sameRef(filled[k], value))
        const meant: Param = other && isThingRef(value) && !value.as ? { ref: value.ref, as: 'other' } : value
        // Someone who meant "the new Splash" or "the other Crab" says so.
        const said =
          isThingRef(value) && value.as && !tokens.slice(at, at + taken).some((t) => value.as?.startsWith(t))
            ? -1.5
            : 0
        read = true
        visit(
          at + taken,
          { ...filled, [key]: meant },
          used,
          score + 3 * taken + exact + said - left.length * 0.05 - (key === open[0]?.[0] ? 0 : 0.5),
        )
      }
    }
    if (!read || literal < 0) {
      if (template.synonyms.some((word) => begins(word, token))) {
        visit(at + 1, filled, used, score + (template.synonyms.includes(token) ? 2.5 : 1.5))
      } else if (!read && FILLERS.has(token)) visit(at + 1, filled, used, score)
      else if (!read && /^(?:timer|called)$/.test(tokens[at - 1] ?? '')) {
        // "start the timer bell"
        const gap = open.find(([, { kind }]) => kind === 'name')
        if (gap) visit(at + 1, { ...filled, [gap[0]]: valueName(token) }, used, score + 1)
      }
    }
  }
  visit(0, template.preset, new Set(), template.rank)
  return out
}
const sameRef = (a: Param | undefined, b: ThingRef) => isThingRef(a) && a.ref === b.ref && a.as === b.as

const HOW_MANY = 40
/** Without capitals, signs and gaps. */
const bare = (text: string) => tokensOf(text).join(' ')
/** The very phrases of the lists, for someone who types what they saw there. */
function asShown(context: PickContext, typed: string): Option[] {
  const wanted = bare(typed)
  const tokens = wanted.split(' ')
  if (tokens.length < 2) return []
  const tables = nameTables(context)
  const named = tables.things.flatMap(({ tokens: name, value }) =>
    isThingRef(value) && !value.as && name.some((part) => tokens.includes(part)) ? [value] : [],
  )
  const shown = [
    ...firstGroups(context),
    ...named.slice(0, 3).flatMap((ref) => thingPhrases(context, ref)),
    ...tables.values
      .filter(({ held, tokens: name }) => !held.ref.of && name.every((part) => tokens.includes(part)))
      .map(({ held }) => ({ title: '', options: valuePhrases(context, held) })),
  ].flatMap(({ options }) => options)
  return shown.filter(
    ({ text, chosen }) =>
      chosen.kind === 'step' && bare(text) === wanted && (!text.startsWith('…') || typed.includes('…')),
  )
}
const words: Partial<Record<Side, ReadonlySet<string>>> = {}
/** All that can be meant by a word here: names, and what the catalogue and everyday sayings are made of. */
function vocabularyOf(context: PickContext): Vocabulary {
  const { reading, side } = context
  const { things, groups, values, controls, scenes, assets } = reading.project
  const named = [...groups, ...controls, ...scenes, ...assets, ...things.flatMap(({ looks }) => looks)]
  words[side] ??= new Set([
    ...templatesOf(side).flatMap(({ literals, synonyms }) => [...literals, ...synonyms]),
    ...everydayWords(side),
    ...FILLERS,
    'life',
    'points',
  ])
  return {
    names: new Set(
      [
        ...named.map(({ name }) => name),
        ...things.flatMap((thing) => [thing.name, pluralOf(thing), ...thing.values.map(({ name }) => name)]),
        ...[...values, ...scenes.flatMap((scene) => scene.values)].map(({ name }) => name),
        ...groups.flatMap((group) => group.values.map(({ name }) => name)),
      ].flatMap(wordsIn),
    ),
    words: words[side] as ReadonlySet<string>,
  }
}
const isThere = ({ chosen }: Option) => chosen.kind !== 'makeValue'
/** Has the best answer room for every word, also for those that nobody knows? "say helo" has; "crba explodes" has not. */
function saysAll(best: Option | undefined, typed: string, vocabulary: Vocabulary): boolean {
  if (!best || !isThere(best)) return false
  const strange = strangeWords(typed, vocabulary)
  // Words to show, or a Thing: "show staar".
  if (strange.length > 0 && best.chosen.kind === 'step' && best.chosen.word === 'text.set') {
    if (/^\s*(?:show|display)\s+\S+\s*$/i.test(typed)) return false
  }
  const said = tokensOf(best.text.replace(/["“”]/g, ' '))
  return strange.every((word) =>
    said.some((each) => (word.length < 3 ? each === word : each.startsWith(word))),
  )
}
/** Whole phrases for what was typed. The best is first. Only when nothing is found as it stands may it be misspelt. */
export function searchPhrases(context: PickContext, typed: string, subject?: Params): Option[] {
  const all = search(context, inOwnWords(context, typed), subject)
  // The opposite of what was typed is no answer, nor is anything that came after it.
  const found = all[0] && isOpposite(typed, all[0]) ? [] : all.filter((each) => !isOpposite(typed, each))
  // "Move bat left a bit": it may walk with the arrow keys already, but that is not what was asked.
  const [best, next] = found
  // "Start again" may mean either.
  if (
    best?.chosen.kind === 'step' &&
    best.chosen.word === 'scene.restart' &&
    !next &&
    !/\b(?:scene|level|room)\b/i.test(typed)
  )
    return [best, ...readPhrases(context, 'restart the game').slice(0, 1)]
  return best?.chosen.kind === 'already' && next && /\b(?:bit|little|slightly|steps?|\d+)\b/i.test(typed)
    ? [...found.slice(1), best]
    : found
}
/** "Write in the message the words well done" and "msg says well done": Message says well done. */
function inOwnWords({ reading, side }: PickContext, asTyped: string): string {
  // "Close 2 the bat", "back 2 the start"
  const typed = asTyped.replace(/\b(close|near|next|back|goes|go|over) 2 (?=\p{L})/giu, '$1 to ')
  if (side !== 'do') return typed
  const texts = reading.project.things.filter(({ kind }) => kind === 'text').map(({ name }) => name)
  const all = texts.map(escaped).join('|')
  if (all === '') return typed
  const short = texts.find((name) => /^message$/i.test(name))
  const text = short ? typed.replace(/^(\s*(?:the |my )?)msg\b/i, `$1${short}`) : typed
  const into = new RegExp(
    `^\\s*(?:please )?(?:write|put|print|say|show) (?:in|on|into|to) (?:the |my )?(${all}) (?:(?:that|saying|the words?|the text) )*(\\S.*)$`,
    'iu',
  ).exec(text)
  return into ? `${into[1]} says ${into[2]}` : text
}
function search(context: PickContext, asTyped: string, subject?: Params): Option[] {
  if (isNever(asTyped) || asksForScene(context, asTyped)) return []
  const vocabulary = vocabularyOf(context)
  const typed = numbered(asTyped, vocabulary.names)
  const plain = readPhrases(context, typed, subject)
  const isSure = saysAll(plain[0], typed, vocabulary) && !isLoose(plain[0], typed)
  if (isSure || cannot(typed, knownIn(context))) return plain
  const known = { ...namesIn(context), isPlain: false }
  const clumsy = (text: string) => (subject || typed.includes('…') ? [] : plainer(text, known))
  const spelt = mendings(typed, vocabulary)
  let begun: Option[] | null = null
  // Grammar first, then spelling, then both.
  const bareNames = withoutKinds(context, typed)
  const short = bareNames === typed ? [] : [bareNames, ...clumsy(bareNames)]
  for (const meant of [...short, ...clumsy(typed), ...spelt, ...spelt.slice(0, 3).flatMap(clumsy)]) {
    const found = readPhrases(context, meant, subject).filter(isThere)
    if (found.length === 0 || (spelt.includes(meant) && isLoose(found[0], meant))) continue
    // Something that says it all is better than half a sentence.
    if (!spelt.includes(meant) && found[0]?.text.includes('…')) {
      begun ??= found
      continue
    }
    const seen = new Set(found.map(({ text }) => text))
    const rest = isLoose(plain[0], typed) ? [] : plain.filter(({ text }) => !seen.has(text))
    return [...found, ...rest].slice(0, HOW_MANY)
  }
  // Every word accounted for, whatever the build of the sentence.
  const whole =
    subject || typed.includes('…') || !(!plain[0] || !isThere(plain[0]) || isLoose(plain[0], typed))
      ? null
      : understood(typed, known)
  const read = whole ? readPhrases(context, whole).filter(({ text }) => !text.includes('…')) : []
  if (read.length > 0) return read
  if (plain.length === 0 && begun) return begun
  // "3 stars" is nothing that Star could do by 3.
  return /^\s*\d+ \w+\s*$/.test(typed) && isLoose(plain[0], typed) ? [] : plain
}
/** The one thing that this says, with nothing missing and nobody left out. Null: it may be something else, or only a part. */
export function certain(context: PickContext, typed: string): Option | null {
  const [best] = searchPhrases(context, typed)
  if (!best || best.text.includes('…') || (best.chosen.kind !== 'step' && best.chosen.kind !== 'makeValue'))
    return null
  if (best.chosen.kind === 'makeValue' && best.chosen.say.kind !== 'step') return null
  // "Cat touches fish the cat" speaks of three.
  const words = typed.replace(/["“].*|\b(?:says?|writes?|reads?)\b.*/i, '')
  const { index, project } = context.reading
  const said = (text: string, thing: Thing): number => {
    const names = [pluralOf(thing), thing.name].map(escaped).join('|')
    return [...text.matchAll(new RegExp(`(?<![\\p{L}\\d])(?:${names})(?![\\p{L}\\d])`, 'giu'))].length
  }
  const inside = (thing: Thing) => best.pieces.filter((piece) => piece.thing === thing.id).length
  const isAll = project.things.every(
    (thing) => said(words, thing) <= Math.max(inside(thing), said(best.text, thing)),
  )
  return isAll && index ? best : null
}
/** "The value Lives" is Lives, and "the group Enemies" is Enemies: what kind it is need not be said. */
function withoutKinds({ reading }: PickContext, typed: string): string {
  const { things, groups, values, scenes, assets, controls } = reading.project
  const looks = things.flatMap((thing) => thing.looks)
  const own = [...things, ...groups].flatMap((each) => each.values)
  const kinds: [string, readonly { name: string }[]][] = [
    ['thing|object|character|picture|button|text|words|sign', things],
    ['group|team', groups],
    ['value|number|counter|variable|score', [...values, ...scenes.flatMap((scene) => scene.values), ...own]],
    ['scene|level|room|screen', scenes],
    ['sound|noise|music|song|tune', assets],
    ['look|picture|animation', looks],
    ['key|control|button', controls],
  ]
  return kinds.reduce((text, [words, named]) => {
    for (const { name } of named) {
      const found = new RegExp(
        `\\b(?:the |my |a )?(?:${words})(?: (?:called|named))? (?=["“']?${escaped(name)}\\b)`,
        'gi',
      )
      text = text.replace(found, '')
    }
    return text
  }, typed)
}
export const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** How many of the nearest are shown. */
const FEW = 3
/**
 * The phrases that come nearest to what nobody can read as a whole: first what its words point to, and then what the
 * Things that it names often do. They are no answer, so they are shown apart and never taken by themselves.
 */
export function nearestPhrases(context: PickContext, asTyped: string): Option[] {
  // "Close to my crab but it doesn't have to bump him": what comes after "but" only says what is not meant.
  const [, first] = /^(.+?\S),? (?:but|and) (?=.*\b(?:not|never|\w+n['’]?t)\b)/i.exec(asTyped) ?? []
  const typed = first && first.trim().split(/\s+/).length > 2 ? first : asTyped
  const known = namesIn(context)
  const out = new Map<string, Option>()
  const add = (say: string) => {
    // What a Trait does already is no answer to a word that nobody knows.
    const option =
      out.size < FEW ? readPhrases(context, say).find(({ chosen }) => chosen.kind !== 'already') : undefined
    if (
      option &&
      option.chosen.kind !== 'makeValue' &&
      !option.text.includes('…') &&
      !isOpposite(typed, option)
    )
      out.set(option.text, option)
  }
  const gist = gistOf(typed, known)
  for (const { say } of gist) add(say)
  if (out.size > 0 || TURNS.test(typed)) return [...out.values()]
  const words = tokensOf(typed)
  const one = context.reading.project.things.find(
    ({ name, kind }) => kind === 'picture' && tokensOf(name).every((token) => words.includes(token)),
  )
  if (!one) return [...out.values()]
  const other = known.hunter(one)?.name
  const usual =
    context.side === 'when'
      ? [
          ...(other ? [`${one.name} touches ${other}`] : []),
          `the pointer presses ${one.name}`,
          `${one.name} leaves the screen`,
        ]
      : [`remove ${one.name}`, `hide ${one.name}`, `launch ${one.name}`]
  usual.forEach(add)
  return [...out.values()]
}
/** What often happens would say the opposite. */
const TURNS =
  /\b(?:not|no|never|none|nobody|nothing|without|unless|except|\w+n['’]t|dont|doesnt|isnt|cant)\b/i
/** "Put one apple more" is no message, though it could be read as one. Nor is "bat gets me" about Message. */
function isLoose(best: Option | undefined, typed: string): boolean {
  if (best?.chosen.kind !== 'step') return false
  const { word } = best.chosen
  // "Bat follows me" is not about Message, and "I get all the apples" is more than one.
  if (
    /\bme\b/i.test(typed) &&
    /\bMe\p{L}/u.test(`${best.text} ${best.hint ?? ''}`) &&
    !/\bme\p{L}{3}/iu.test(typed)
  )
    return true
  if (/\b(?:all|every) (?:the |of )?\p{L}+/iu.test(typed) && word === 'copy.touches') return true
  if (/^(?:…|point …)/.test(best.text)) return true
  if (/^\s*\+?\d+ \w+\s*$/.test(typed) && !word.startsWith('value.')) return true
  // "Points zero" and "far of the bat"
  if (/\b(?:zero|0)$/i.test(typed.trim()) && /^(?:value\.add|value\.take|copy\.isFacing)$/.test(word))
    return true
  // "Make sound Pop play"
  if (
    word === 'sound.play' &&
    best.text.includes('…') &&
    !/^\s*(?:play|make)?(?: an?| the)? ?sounds?\s*$/i.test(typed)
  )
    return true
  // "Show the hidden apple" is about the Apple, which is there to be shown.
  if (word === 'text.set' && /^\s*show (?:the |my )?hid/i.test(typed) && !/["“]/.test(typed)) return true
  // Say on the screen words "Be careful"
  if (word === 'speech.say' && /^say\b.*\b(?:screen|words?|text)\b.*["“]/i.test(typed)) return true
  if (/\bfar\b/i.test(typed) && word.startsWith('pick.')) return true
  if (word !== 'text.set' && word !== 'speech.say') return false
  // "Make appear the message"
  if (/^\s*(?:please )?make (?:to )?(?:dis)?appear\b/i.test(typed)) return true
  // "Say to the player hello"
  if (/\b(?:say|says|tell|tells|speak|write) (?:to )?(?:me|him|her|them|(?:the )?player)\b/i.test(typed))
    return true
  return !/\b(?:says?|writes?|text|words?|message|show|prints?|display|asks?|signs?|labels?)\b|["“]/i.test(
    typed,
  )
}
const namesIn = (context: PickContext): Learnt => {
  const { things } = context.reading.project
  const names = (kind: string) => things.filter((each) => each.kind === kind).map(({ name }) => name)
  return {
    ...knownIn(context),
    pictures: names('picture'),
    buttons: names('button'),
    texts: names('text'),
    values: valuesHere(context.reading).map(({ def }) => def.name),
  }
}
function readPhrases(context: PickContext, typed: string, subject?: Params): Option[] {
  const found = readings(context, typed, subject)
  const names = wholeNames(context.reading, typed)
  if (names.length === 0) return found
  const has = ({ text }: Option) => Number(names.some((name) => text.includes(name)))
  return found.sort((a, b) => has(b) - has(a))
}
function readings(context: PickContext, typed: string, subject?: Params): Option[] {
  const [about] = Object.values(subject ?? {})
  const whole = isThingRef(about) ? `${wordFor({ ...context, mentions: [] }, about).words} ${typed}` : typed
  const said =
    subject && !isThingRef(about)
      ? []
      : ([saidOptions(context, whole), ownedOptions(context, whole)].find((each) => each.length > 0) ?? [])
  if (said.length === 0) return guessPhrases(context, typed, subject)
  const isNew = said[0]?.chosen.kind === 'makeValue'
  const rest = guessPhrases(context, typed, subject).filter(
    ({ text, chosen }) => (!isNew || chosen.kind === 'makeValue') && !said.some((each) => each.text === text),
  )
  return withoutOddOnes([...said, ...rest], typed).slice(0, HOW_MANY)
}
/** "Berries eaten" is that Value of the game, and not the "eaten" of a Berry: Values whose whole name is there. */
const wholeNames = (reading: Reading, typed: string): string[] =>
  valuesHere(reading)
    .map(({ def }) => def.name)
    .filter(
      (name) =>
        /\s/.test(name.trim()) &&
        new RegExp(`(?<![\\p{L}\\d])${escaped(name)}(?![\\p{L}\\d])`, 'iu').test(typed),
    )
/** Typed as the Rulebook says it, there is nothing to interpret. */
function saidOptions(context: PickContext, typed: string): Option[] {
  const seen = new Set<string>()
  const wanted = bare(typed)
  return readSaid(context, typed)
    .found.filter(({ word, with: params }) => {
      const { ground } = context.reading
      return sensible(context, { word }, params) && fitsKinds(word, context.reading.project.things, ground)
    })
    .map(({ word, with: params, not }) => {
      const { value, to } = params
      const isStatement =
        typeof to !== 'boolean' && word !== 'value.isYes'
          ? undefined
          : value &&
            typeof value === 'object' &&
            'value' in value &&
            context.reading.index.values.get(value.value)
      return isStatement && typeof value === 'object' && value && 'value' in value
        ? statementOption(
            context,
            { def: isStatement.def, ref: value },
            word === 'value.isYes' ? !not : to === true,
          )
        : optionFor(context, word, params, not)
    })
    .filter(({ text }) => !seen.has(text) && seen.add(text))
    .sort((a, b) => Number(bare(b.text) === wanted) - Number(bare(a.text) === wanted))
}
/** "torch loses 1 fuel": the Torch's own Fuel. If it has none yet, choosing this makes it. */
function ownedOptions(context: PickContext, typed: string): Option[] {
  const { reading } = context
  const { project, index } = reading
  const [owned] = ownedIn(project.things, context.side, typed)
  if (!owned || wholeNames(reading, typed).length > 0) return []
  const { thing, say } = owned
  const there = valuesOf(index, thing).find(({ name }) => name.toLowerCase() === owned.name)
  if (there) return there.type === 'number' ? saidOptions(context, say(there.name)) : []
  // "Crab loses a life" is about the game's Lives, and "torch size" about its size.
  const game = knownIn(context).value(owned.name)
  if (project.values.some(({ name }) => name === game)) return saidOptions(context, say(game as string, true))
  const isTaken = ownWords(reading, thing).includes(owned.name)
  if (isTaken && owned.by !== null)
    return saidOptions(context, `change ${thing.name}'s ${owned.name} by ${owned.by}`)
  const name = valueName(owned.name)
  if (
    isTaken ||
    !owned.isCounted ||
    name === '' ||
    owned.name.split(' ').length > 3 ||
    !mayBeValue(owned.name)
  )
    return []
  const def = newValueDef(name)
  const things = project.things.map((each) =>
    each.id === thing.id ? { ...each, values: [...each.values, def] } : each,
  )
  return saidOptions(asIf(context, { things }), say(name)).flatMap((option): Option[] =>
    option.chosen.kind === 'step'
      ? [
          {
            ...option,
            key: `make ${option.key}`,
            hint: `and give ${thing.name} its own Value ${name}`,
            chosen: {
              kind: 'makeValue',
              def,
              of: thing.id,
              say: option.chosen,
              ...asked(startFor(name, option.chosen.word, option.chosen.with)),
            },
          },
        ]
      : [],
  )
}
/** "torch fuel" where a Value is wanted, and the Torch has none of that name: whose it would be, and its name. */
export function newOwned({ reading }: PickContext, typed: string): { thing: Thing; name: string } | null {
  const [owned] = ownedIn(reading.project.things, 'do', `add 1 to ${typed}`)
  if (!owned || !mayBeValue(owned.name) || ownWords(reading, owned.thing).includes(owned.name)) return null
  const isThere = valuesOf(reading.index, owned.thing).some(({ name }) => name.toLowerCase() === owned.name)
  return isThere ? null : { thing: owned.thing, name: valueName(owned.name) }
}
/** What a Thing has without any Value: "size", "x", "speed across". Also the whole name of the piece: "speed". */
function ownWords({ index }: Reading, thing: Thing): string[] {
  const paths = [
    ...Object.keys(COPY_READS).map((path) => [path]),
    ...thing.traits.flatMap(({ type }) =>
      Object.keys({ ...TRAITS[type].settings, ...TRAITS[type].readings }).map((key) => [type, key]),
    ),
  ]
  const all = paths.map((path) => (insideWords(index, path) ?? path.at(-1) ?? '').toLowerCase())
  return [
    ...all,
    ...all.flatMap((words) => words.split(' ')),
    'speed',
    // Drawing order, as others call it.
    'z',
    'depth',
    'text',
    'look',
    'picture',
    'place',
    'position',
  ]
}
function guessPhrases(context: PickContext, typed: string, subject?: Params): Option[] {
  const plain = searchWords(context, typed, subject)
  // Typed as the Rulebook says it, there is nothing to interpret.
  // "Time is up" lacks whose time it is, so it may mean the timer.
  if (plain[0] && bare(plain[0].text) === bare(typed) && !plain[0].text.startsWith('…'))
    return withoutOddOnes(plain, typed)
  // "move Crab to" may go on as "move Crab to 100, 40", which asks nothing more. With its "…" it is the other one.
  const goesOn =
    !typed.includes('…') &&
    !plain[0]?.text.startsWith('…') &&
    plain[0] &&
    bare(plain[0].text).startsWith(bare(typed))
  const exact = subject || goesOn ? [] : asShown(context, typed)
  if (exact.length > 0) {
    const rest = plain.filter(({ text }) => !exact.some((each) => each.text === text))
    return [...exact, ...rest].slice(0, HOW_MANY)
  }
  const [about] = Object.values(subject ?? {})
  const whole =
    `${isThingRef(about) ? wordFor({ ...context, mentions: [] }, about).words : ''} ${typed}`.trim()
  // A phrase that is whole needs no other reading.
  const isPlain = plain[0] !== undefined && !plain[0].text.includes('…')
  const known = { ...knownIn(context), isPlain }
  const meant = meantBy(whole, known)
  const out: Option[] = []
  for (const each of meant) {
    if (typeof each === 'string') {
      out.push(...(newValueFor(context, each) ?? searchWords(context, each).slice(0, 3)))
      continue
    }
    if ('already' in each) {
      const { thing, already, words } = each
      const pieces: Piece[] = [{ text: thing.name, thing: thing.id }, { text: ` ${words}` }]
      const hint = `${traitName(already)}: see its settings`
      out.push({
        key: `already ${thing.id}`,
        text: textOf(pieces),
        pieces,
        hint,
        chosen: { kind: 'already', thing: thing.id, trait: already },
      })
      continue
    }
    const entry = (context.side === 'when' ? CONDITION_BY_ID : ACTION_BY_ID).get(each.word)
    if (entry && (each.need || fits(context, each.word, each.with))) out.push(optionOf(context, each))
  }
  const no = denied(context, whole)
  if (no && !(plain[0]?.chosen.kind === 'step' && plain[0].chosen.not && isPlain)) out.unshift(...no)
  const first = newValueFor(context, whole) ?? []
  // Nothing but half sentences for something that cannot be done: better to say why.
  if (out.length + first.length === 0 && !isPlain && cannot(whole, known)) return []
  const said = namedIn(whole, known)
  const more = plain.length === 0 && said !== whole ? searchWords(context, said) : plain
  const seen = new Set<string>()
  const all = [...out, ...first, ...more].filter(({ text }) => !seen.has(text) && seen.add(text))
  return withoutOddOnes(all, typed).slice(0, HOW_MANY)
}
/** What holds for as long as the other happens: that can be denied, and a moment cannot. */
const LASTING: Readonly<Record<string, string>> = {
  'copy.touches': 'copy.isTouching',
  'input.pressed': 'input.held',
  'pointer.pressed': 'pointer.held',
}
/** "Add another level" is no number, unless the game counts levels. */
const asksForScene = ({ reading, side }: PickContext, typed: string): boolean => {
  const [, what] =
    /^(?:please )?(?:add|make|build|create)(?: (?:an?|another|new))+ (scene|level|room)s?$/i.exec(
      typed.trim(),
    ) ?? []
  return (
    side === 'do' &&
    !!what &&
    !valuesHere(reading).some(({ def }) => def.name.trim().toLowerCase() === what.toLowerCase())
  )
}
/** "crab is not touching star": the same without "not", turned round. */
function denied(context: PickContext, typed: string): Option[] | null {
  const said = plainly(typed.replaceAll('’', "'"))
  const twice = /^(?:the )?(.+?) (?:is|are) not (\p{L}+)$/iu.exec(said)
  if (context.side === 'when' && twice) {
    // "The door is not closed" is "Door is open".
    const state = knownIn(context).statement(twice[1] ?? '', twice[2] ?? '', true)
    if (state) return readPhrases(context, state).slice(0, 1)
  }
  const yes = said
    .replace(/\b(?:has|have) not (touched|hit|reached)\b/i, 'is touching')
    .replace(/\b(is|are|has|have) not\b/i, '$1')
    .replace(/\b(?:does|do) not\b ?/i, '')
  if (context.side !== 'when' || yes === said || / (?:not|no|than|above|below) /i.test(` ${yes} `))
    return null
  const [option] = readPhrases(context, yes)
  if (option?.chosen.kind !== 'step' || option.chosen.not || option.text.includes('…')) return null
  const { word: first, with: params } = option.chosen
  const word = LASTING[first] ?? first
  // A yes/no Value has its own words for no.
  if (first === 'value.isYes') return null
  return CONDITION_BY_ID.get(word)?.sentenceNot ? [optionFor(context, word, params, true)] : null
}
/** "add 1 to Score" says all that was typed, so "create Score counter at Crab, moved by 1" is not a second guess. */
function withoutOddOnes(options: Option[], typed: string): Option[] {
  const [best] = options
  const say = best?.chosen.kind === 'makeValue' ? best.chosen.say : best?.chosen
  // Who types "game over" has not won.
  if (say?.kind === 'step' && say.word === 'game.end')
    return options.filter(({ chosen }, i) => i === 0 || chosen.kind !== 'step' || chosen.word !== 'game.end')
  if (say?.kind !== 'step' || !/^value\.(?:add|take|set)$/.test(say.word)) return options
  const verb = tokensOf(typed)[0] ?? ''
  return options.filter(
    ({ text, chosen }) =>
      chosen.kind !== 'step' || /^value\./.test(chosen.word) || tokensOf(text)[0] === verb,
  )
}
/** What to say above the nearest phrases: that it cannot be done yet, or which words nobody here knows. */
export function whyNear(context: PickContext, typed: string): string | null {
  const why = notYet(typed)
  if (why) return why
  const words = [...new Set(unknownWords(typed, namesIn(context)))].slice(0, 3).map((word) => `“${word}”`)
  if (words.length === 0) return null
  const all = words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`
  return `The Rulebook does not know ${all}.`
}
/** What to say when nothing was found: why it cannot be done, if that is known. */
export function whyNothing(context: PickContext, typed: string): string | null {
  const known = knownIn(context)
  const why = cannot(typed, known)
  if (why) return why
  const { missing } = readSaid(context, typed)
  if (missing)
    return `Nothing here is called “${missing}”. Type a number, or the name of a Value, such as ${
      exampleValue(context) ?? 'Score'
    }.`
  const [about] = context.reading.project.things
  if (!about) return null
  // A phrase that a trait brings: "Crab jumps".
  const tables = nameTables(context)
  for (const template of templatesOf(context.side)) {
    const trait = traitOf(template.word)
    if (!trait) continue
    for (const { with: params } of readAs(template, tokensOf(typed), tables)) {
      const { who } = params
      if (!isThingRef(who)) continue
      return `${copiesWords(context.reading.index, who, 'plain', { side: 'when' })} can do that with the trait ${traitName(trait)}. Add it in Details.`
    }
  }
  return null
}
/** "Score", or "Torch's Fuel". */
function exampleValue(context: PickContext): string | undefined {
  const { reading, spoken } = context
  const all = [...spoken, ...reading.project.things.map(({ id }): ThingRef => ({ ref: id }))]
  const held = [...valuesHere(reading), ...all.flatMap((ref) => valuesFor(reading, ref))]
  const one = held.find(({ def }) => def.type === 'number')
  if (!one) return undefined
  const { of } = one.ref
  return of ? `${copiesWords(reading.index, of, 'plain', { side: 'when' })}'s ${one.def.name}` : one.def.name
}
const fits = (context: PickContext, word: string, params: Params): boolean => {
  const { index, ground, project } = context.reading
  const who = params.who ?? params.a
  return fitsKinds(word, isThingRef(who) ? thingsIn(index, who.ref) : project.things, ground)
}
/** Its words come from a Value, or a rule writes one there. A message would wipe it out. */
function showsValue(project: ProjectDoc, thing: Thing): boolean {
  const holds = (value: unknown) => /\bv_/.test(JSON.stringify(value ?? null))
  if (holds(thing.text?.content)) return true
  if (project.scenes.some(({ copies }) => copies.some((copy) => copy.thing === thing.id && holds(copy.text))))
    return true
  return [project.sharedRules, ...project.scenes.map(({ rules }) => rules)].some(({ items }) =>
    [...everyRule(items)].some((rule) =>
      rule.do.some(
        ({ act, with: { who, text } }) =>
          act === 'text.set' && isThingRef(who) && who.ref === thing.id && holds(text),
      ),
    ),
  )
}
export function knownIn(context: PickContext): Known {
  const { reading, side, rule, spoken, absent } = context
  const { project, index, book } = reading
  const rules = () =>
    [project.sharedRules, ...project.scenes.map((scene) => scene.rules)].flatMap(({ items }) => [
      ...everyRule(items),
    ])
  const touching = (each: Rule) =>
    conditionsOf(each).flatMap(({ test, off, with: { a, b } }) =>
      !off && /^copy\.(?:touches|isTouching)$/.test(test ?? '') ? [[a, b]] : [],
    )
  const placed = new Set(index.scenes.get(book)?.copies.map(({ thing }) => thing))
  const same = (name: string, typed: string) => {
    const [parts, tokens] = [wordsIn(name), tokensOf(typed).filter((token) => !FILLERS.has(token))]
    return tokens.length > 0 && allMatch(parts, tokens) !== null
  }
  const numbers = valuesHere(reading).filter(({ def }) => def.type === 'number')
  const { things, controls } = project
  const usual = [
    ...spoken.filter(({ ref, as }) => !as && !absent.has(ref) && index.things.has(ref)),
    ...things.filter(({ id }) => placed.has(id) && !absent.has(id)).map(({ id }) => ({ ref: id })),
    ...things.filter(({ id }) => !absent.has(id)).map(({ id }) => ({ ref: id })),
  ]
  const isPicture = ({ ref }: ThingRef) => index.things.get(ref)?.kind === 'picture'
  const words = things.find((each) => each.kind === 'text' && !showsValue(project, each))
  const main = usual.find(isPicture) ?? usual[0] ?? null
  const isPlayed = ({ traits }: Thing) =>
    traits.some(({ settings }) => settings.controlledBy !== 'rules' && settings.controlledBy !== 'patrol') &&
    traits.some(({ type }) => /^(?:platformWalker|topDownMover|car)$/.test(type))
  const thingOf = (ref: ThingRef | null | undefined) => (ref ? index.things.get(ref.ref) : undefined)
  const player =
    things.find((each) => isPlayed(each) && !absent.has(each.id)) ??
    things.find(({ name }) => /^(?:player|hero)$/i.test(name)) ??
    thingOf(main)
  const it = [...spoken, ...usual]
    .filter((ref: ThingRef) => (ref.as === 'new' || !absent.has(ref.ref)) && isPicture(ref))
    .map(thingOf)
  const others = it.filter((each) => each && each.id !== player?.id)
  const spokenOf = new Set(spoken.map(({ ref }) => ref as string))
  const timers = new Set(namesInUse(reading, /[tT]imer/).map((name) => name.toLowerCase()))
  let n = 1
  while (timers.has(n === 1 ? 'wait' : `wait ${n}`)) n++
  return {
    player,
    it: others.findLast((each) => each && spokenOf.has(each.id)) ?? it[0],
    hunter: (target) => others.find((each) => each !== target) ?? it.find((each) => each !== target),
    sound: (name) => project.assets.find((each) => each.kind === 'sound' && same(each.name, name))?.id,
    music(name) {
      const all = project.assets.filter(({ kind }) => kind === 'music')
      return name === '' && all.length === 1 ? all[0]?.id : all.find((each) => same(each.name, name))?.id
    },
    start(name) {
      const asked = this.value(name)
      const def = numbers.find((each) => each.def.name === asked)?.def
      if (typeof def?.start === 'number') return def.start
      // "Crab's health", or "health" that only one Thing has.
      const [, owner, own = name] = /^(.+?)(?:'s|’s) (.+)$/.exec(name) ?? []
      const holders = things.filter(
        (each) =>
          (!owner || same(each.name, owner)) &&
          each.values.some((value) => value.type === 'number' && same(value.name, own)),
      )
      const start = holders.length === 1 && holders[0]?.values.find((value) => same(value.name, own))?.start
      return typeof start === 'number' ? start : undefined
    },
    statement(about, state, isNot = false) {
      for (const { def } of valuesHere(reading)) {
        if (def.type !== 'yesNo') continue
        const own = def.name.trim().split(/\s+/)
        const says = sameState(state, own.at(-1) ?? '')
        const isAbout = same(own.slice(0, -1).join(' '), about)
        if (says !== null && isAbout)
          return valueStatement(def.name, (says !== isNot) !== /\bnot\b/i.test(def.name))
      }
      return undefined
    },
    look: ({ looks }, name) => looks.find((each) => same(each.name, name))?.id,
    scene: index.scenes.get(book)?.name ?? '',
    hasLooks: things.some(({ looks }) => looks.length > 1),
    isAnimated: things.some(({ looks }) =>
      looks.some(({ facings }) => facings.some((each) => each && 'frames' in each && each.frames.length > 1)),
    ),
    isZoomed: rules().some((each) =>
      each.do.some(({ act, off, with: { zoom } }) => !off && act === 'camera.zoom' && !(Number(zoom) <= 100)),
    ),
    played: things.find(isPlayed),
    arrows(player) {
      const with_ = (role: string) =>
        controls.find((each) => each.role === role && each.player === (player === 'player2' ? 2 : 1))?.keys ??
        []
      const [left, right] = [with_('left'), with_('right')]
      if (left.includes('ArrowLeft') || left.length === 0 || right.length === 0) return 'the arrow keys'
      return `${keysOf(left)} and ${keysOf(right)}`
    },
    isSideOn:
      reading.ground === 'flat' &&
      things.some(({ traits }) => traits.some(({ type }) => type === 'platformWalker')),
    isTouch: touching(rule).length > 0,
    isLoose(thing) {
      const isIt = (ref: Param | undefined) =>
        isThingRef(ref) && [...thingsIn(index, ref.ref)].some(({ id }) => id === thing.id)
      const does = (each: Rule, word: RegExp) =>
        each.do.some(({ act, off, with: { who } }) => !off && act && word.test(act) && isIt(who))
      if (
        thing.traits.some(({ type }) => type === 'projectile') ||
        rules().some((each) => does(each, /^copy\.launch/))
      )
        return false
      const meets = (each: Rule) => touching(each).filter((pair) => pair.some(isIt))
      if (meets(rule).length > 0) return true
      const isPlayer = (ref: Param | undefined) =>
        isThingRef(ref) &&
        [...thingsIn(index, ref.ref)].some((each) => isPlayed(each) && each.id !== thing.id)
      return rules().some(
        (each) => meets(each).some((pair) => pair.some(isPlayer)) && does(each, /^copy\.remove$/),
      )
    },
    beside: (thing) => spoken.find(({ ref }) => ref !== thing.id && !absent.has(ref)),
    isRemoved: (thing) =>
      [project.sharedRules, ...project.scenes.map(({ rules }) => rules)].some(({ items }) =>
        [...everyRule(items)].some((rule) =>
          rule.do.some(
            ({ act, off, with: { who } }) =>
              act === 'copy.remove' && !off && isThingRef(who) && who.ref === thing.id,
          ),
        ),
      ),
    timer: n === 1 ? 'Wait' : `Wait ${n}`,
    side,
    isFlat: reading.ground === 'flat',
    valueId: (name) => numbers.find(({ def }) => same(def.name, name))?.def.id,
    thing: (name) =>
      things.find((each) => each.name.toLowerCase() === name.toLowerCase()) ??
      // "score" is the Value of that name, and not half of "Score counter".
      (numbers.some(({ def }) => def.name.toLowerCase() === name.toLowerCase().replace(/^(?:the|my) /, ''))
        ? undefined
        : things.find((each) => same(`${each.name} ${pluralOf(each)}`, name))),
    value(name) {
      const asked = name.toLowerCase().replace(/^(?:my|the|your|player's) /, '')
      const one = numbers.find(({ def }) => same(def.name, asked))
      const alike = /^points?$/.test(asked) ? 'score' : /^(?:life|lives)$/.test(asked) ? 'lives' : null
      const found = one ?? (alike && numbers.find(({ def }) => same(def.name, alike)))
      return found ? found.def.name : alike === 'lives' ? 'Lives' : alike === 'score' ? 'Score' : undefined
    },
    control(typed) {
      const key = bareKey(typed)
      const named = controls.find(({ name }) => name.toLowerCase() === typed.toLowerCase())
      const byKey = controls.find(({ keys }) => keys.some((code) => bareKey(keyWords(code)) === key))
      const byName = controls.find(({ name }) => name.toLowerCase() === key)
      const jump = /^(?:jump|action|fire)$/.test(key) && controls.find(({ role }) => role === 'action1')
      return (named ?? byName ?? byKey ?? (jump || undefined))?.id
    },
    main,
    text: words ? { ref: words.id } : null,
  }
}

/** The id a Value has until it is made. */
export const NEW_VALUE = 'v_new'
/** "Make a Value called Score": a name for it, as someone would write it. */
export const valueName = (typed: string): string =>
  typed
    .trim()
    .replace(/^(?:my|the|your|a|an) /i, '')
    .replace(/["“”[\]]/g, '')
    .replace(/^\p{Ll}/u, (letter) => letter.toUpperCase())
    .slice(0, 60)
export const newValueDef = (name: string, type: ValueDef['type'] = 'number'): ValueDef =>
  ({ id: NEW_VALUE, name, type, start: type === 'number' ? 0 : type === 'text' ? '' : false }) as ValueDef
const asked = (ask: number | null) => (ask === null ? {} : { ask })
const STARTS: readonly [RegExp, number][] = [
  [/\b(?:lives|life|hearts?|tries|try|goes|chances?|turns?)\b/i, 3],
  [/\b(?:health|hp|energy|fuel|stamina|power|shields?|oxygen|air|food|petrol|battery)\b/i, 100],
  [/\b(?:time|seconds|countdown|clock)\b/i, 60],
  [/\b(?:ammo|bullets?|arrows?|bombs?|shots?|moves?|left)\b/i, 10],
]
/** What a new Value could begin with, if it counts down. Null: with none, like a score. */
export function startFor(name: string, word: string, params: Params = {}): number | null {
  const usual = STARTS.find(([names]) => names.test(name))?.[1]
  if (word === 'value.set' && typeof params.to === 'number' && usual !== undefined) return params.to
  if (usual !== undefined) return usual
  if (word === 'value.take') return 10
  const isDown = word === 'value.compare' && /^(?:=|<=?)$/.test(String(params.op)) && params.right === 0
  return isDown ? 10 : null
}
/** "How many lives at the start?" */
export const startWords = (name: string): string =>
  /[^s]s$/i.test(name)
    ? `How many ${name.toLowerCase()} at the start?`
    : `How much ${name.toLowerCase()} at the start?`
/** Is there anything called this already? */
export function isNamed({ project, index }: Reading, typed: string): boolean {
  const name = typed.trim().toLowerCase()
  return (
    [...index.values.values()].some(({ def }) => def.name.toLowerCase() === name) ||
    [...project.things, ...project.groups, ...project.controls].some(
      (each) => each.name.toLowerCase() === name,
    )
  )
}
/** "add 1 to score" in a game without a Score: the same search in a game that has one. */
function newValueFor(context: PickContext, typed: string): Option[] | null {
  const pattern =
    context.side === 'do'
      ? /^(?:add -?[\d.]+ to|take -?[\d.]+ from|set) (.+?)(?: to (-?[\d.]+))?$/i
      : /^(.+?) is (?:not |above |below |at least |at most )?(-?[\d.]+)$/i
  const found = pattern.exec(typed.trim())
  // "take 1 from from lives" is what is left of "take from lives".
  const typedName = found?.[1]?.replace(/^(?:(?:from|to|of|the|by|my|your|a|an) )+/i, '')
  if (!typedName || (context.side === 'do' && /^set/i.test(typed) && found?.[2] === undefined)) return null
  if (/['’]|\d/.test(typedName) || typedName.split(' ').length > 3 || !mayBeValue(typedName)) return null
  const [owned] = ownedIn(context.reading.project.things, context.side, typed)
  if (owned && ownWords(context.reading, owned.thing).includes(owned.name)) return null
  const known = knownIn(context)
  if (known.thing(typedName) || known.control(typedName)) return null
  const name = valueName(typedName)
  // Half a name of one that is there means that one.
  if (name === '' || context.reading.index.values.size > 0) {
    const tables = nameTables(context)
    if (name === '' || tables.values.some(({ tokens }) => allMatch(tokens, tokensOf(typedName)) !== null))
      return null
  }
  const there = asIf(context, { values: [...context.reading.project.values, newValueDef(name)] })
  return searchWords(there, typed)
    .filter(({ chosen }) => JSON.stringify(chosen).includes(NEW_VALUE))
    .slice(0, 1)
    .flatMap((option): Option[] =>
      option.chosen.kind === 'step'
        ? [
            {
              ...option,
              key: `make ${option.key}`,
              hint: `and make a Value called ${name}`,
              chosen: {
                kind: 'makeValue',
                def: newValueDef(name),
                say: option.chosen,
                ...asked(startFor(name, option.chosen.word, option.chosen.with)),
              },
            },
          ]
        : [],
    )
}
function searchWords(context: PickContext, typed: string, subject?: Params): Option[] {
  const tokens = tokensOf(typed)
  if (tokens.length === 0) return []
  const { reading, side } = context
  const tables = nameTables(context)
  const found = new Map<string, { option: () => Option; score: number }>()
  const keep = (key: string, score: number, option: () => Option) => {
    const before = found.get(key)
    if (!before || before.score < score) found.set(key, { option, score })
  }
  const [about] = Object.values(subject ?? {}).filter((value) => value !== null)
  if (!about) {
    for (const { tokens: parts, value } of tables.things) {
      const score = allMatch(parts, tokens)
      if (score === null || !isThingRef(value)) continue
      keep(`subject ${JSON.stringify(value)}`, score + 1.2, () => {
        const { words } = wordFor(context, value)
        return subjectOption(`${words}…`, { who: value }, value.ref)
      })
    }
  }
  for (const { held, tokens: parts } of tables.values) {
    if (
      about &&
      JSON.stringify(about) !== JSON.stringify(held.ref) &&
      !(isThingRef(about) && held.ref.of && sameRef(about, held.ref.of))
    )
      continue
    if (held.def.type === 'yesNo') {
      for (const yes of [true, false]) {
        const said = wordsIn(valueStatement(held.def.name, yes))
        const score = allMatch(
          [...parts, ...said, yes ? 'yes' : 'not', yes ? 'true' : 'no', 'mark', 'that', 'set'],
          tokens,
        )
        if (score !== null)
          keep(`${JSON.stringify(held.ref)} ${yes}`, score + (yes ? 5 : 4.9), () =>
            statementOption(context, held, yes),
          )
      }
      continue
    }
    const score = about ? null : allMatch(parts, tokens)
    if (score === null) continue
    const words = held.ref.of ? wordFor(context, held.ref.of) : null
    const name = words ? `${possessive(words.words, words.many)} ${held.def.name}` : held.def.name
    keep(`subject ${JSON.stringify(held.ref)}`, score + (held.ref.of ? 0.5 : 1), () =>
      subjectOption(`${name}…`, { value: held.ref }, held.ref.of?.ref),
    )
  }
  for (const template of templatesOf(side)) {
    if (!fitsKinds(template.word, reading.project.things, reading.ground)) continue
    let from = template
    if (about) {
      const gap = template.gaps.find(([, spec]) => gapTakes(spec, about))
      if (!gap) continue
      const value: Param =
        gap[1].kind === 'any' && typeof about === 'object' && 'value' in about ? { f: codeOf(about) } : about
      from = { ...template, preset: { ...template.preset, [gap[0]]: value } }
    }
    for (const { with: params, score } of readAs(from, tokens, tables)) {
      if (!sensible(context, template, params)) continue
      const offer = (filled: Params, more: number) => {
        const gaps = template.gaps.filter(
          ([key, spec]) => filled[key] === undefined && spec.default === undefined && !spec.optional,
        )
        keep(
          `${template.word} ${template.not} ${JSON.stringify(filled)}`,
          score + more - gaps.length * 1.2 - (template.not ? 0.5 : 0),
          () => optionFor(context, template.word, filled, template.not),
        )
      }
      offer(params, 0)
      // "remove" in a rule about Crabs most likely means those.
      const open = template.gaps.find(
        ([key, { kind, role }]) => !params[key] && kind === 'thing' && role === 'subject',
      )
      if (side === 'when' || !open) continue
      // Nothing can happen to a Star when there is none left.
      const here = context.spoken.filter(({ ref, as }) => as || !context.absent.has(ref))
      const { main } = here.length === 0 && context.absent.size > 0 ? knownIn(context) : { main: null }
      ;[...here.slice(0, 4), ...(main ? [main] : [])].forEach((ref, i) => {
        const filled = { ...params, [open[0]]: ref }
        if (sensible(context, template, filled)) offer(filled, -0.1 * (i + 1))
      })
    }
  }
  const seen = new Set<string>()
  const out: Option[] = []
  for (const { option } of [...found.values()].sort((a, b) => b.score - a.score)) {
    const made = option()
    if (seen.has(made.text)) continue
    seen.add(made.text)
    out.push(made)
    if (out.length === HOW_MANY) break
  }
  return out
}
function gapTakes(spec: ParamSpec, about: Param): boolean {
  if (isThingRef(about)) return spec.kind === 'thing' && spec.role === 'subject'
  if (typeof about === 'string') return spec.kind === 'control'
  return spec.kind === 'value' || spec.kind === 'any'
}
/** All that was typed is in these words: a score, or null. */
function allMatch(parts: readonly string[], tokens: readonly string[]): number | null {
  let left = [...parts]
  let score = 0
  for (const token of tokens) {
    const at = left.findIndex((part) => begins(part, token))
    if (at < 0) {
      if (FILLERS.has(token)) continue
      return null
    }
    score += FILLERS.has(token) ? 0.6 : left[at] === token ? 4 : 3
    left = left.toSpliced(at, 1)
  }
  return score > 0 ? score : null
}
/** Leaves out what could never work: a trait the Thing has not got, words on a picture. */
function sensible({ reading }: PickContext, { word }: Pick<Template, 'word'>, params: Params): boolean {
  const { index, ground } = reading
  const who = params.who ?? params.a ?? params.at
  const things = isThingRef(who) ? thingsIn(index, who.ref) : null
  if (things && !fitsKinds(word, things, ground)) return false
  const trait =
    traitOf(word) ??
    (word.startsWith('trait.') && typeof params.trait === 'string' ? params.trait : undefined)
  if (things && trait && !things.some(({ traits }) => traits.some(({ type }) => type === trait))) return false
  if (word === 'trait.on' && typeof params.trait === 'string' && !isTraitType(params.trait)) return false
  if (traitOf(word) && !index.project.things.some(({ traits }) => traits.some(({ type }) => type === trait)))
    return false
  return true
}
/** The same, but if there is none, those that hold what may have been meant. */
export function filterOrMend(groups: readonly OptionGroup[], typed: string): OptionGroup[] {
  const found = filterGroups(groups, typed)
  if (found.length > 0) return found
  const names = new Set(groups.flatMap(({ options }) => options.flatMap(({ text }) => wordsIn(text))))
  for (const meant of mendings(typed, { names, words: new Set() })) {
    const near = filterGroups(groups, meant)
    if (near.length > 0) return near
  }
  return []
}
/** Options whose words hold all that was typed. */
export function filterGroups(groups: readonly OptionGroup[], typed: string): OptionGroup[] {
  const tokens = tokensOf(typed)
  if (tokens.length === 0) return groups.filter(({ options }) => options.length > 0)
  return groups
    .map(({ title, options }) => ({
      title,
      // People who make games say juice.
      options: options.filter(
        ({ text, chosen }) =>
          allMatch(wordsIn(chosen.kind === 'juice' ? `${text} juice` : text), tokens) !== null,
      ),
    }))
    .filter(({ options }) => options.length > 0)
}
