// What the Rulebook is doing now: which rule is open, which gap is active, and what each choice leads to. None of it
// is in the project. React only draws it, so the flow of building a rule can be read here in one place.
import {
  type Action,
  type Asset,
  type Condition,
  type Id,
  indexProject,
  isAnyOf,
  JUICE_PRESETS,
  type Juice,
  juiceVolume,
  newId,
  type Param,
  type Params,
  type ProjectDoc,
  type ProjectIndex,
  type Rule,
  type RuleId,
  type ThingRef,
  type TraitType,
  thingsIn,
  type ValueDef,
} from '@knockabout/model'
import { toGround, toScreen } from '@knockabout/runtime/view'
import type { Pictures } from '../shell/ui/index.ts'
import { type Files, NO_FILES, usesOfSound } from '../sounds/trying.ts'
import { viewStart } from '../stage/view-start.ts'
import type { Bench, Edits, OpenStep } from '../state/index.ts'
import { controlsFor } from '../things/controls.ts'
import { inkOn } from '../things/ink.ts'
import { type Clip, makeClip, pasteRows, pasteSteps } from './clipboard.ts'
import { clockFor, inkIn, unseenTimer } from './clock.ts'
import * as commands from './commands.ts'
import { NEW_THING } from './everyday.ts'
import { type Filter, NO_FILTER } from './overview.ts'
import {
  type Chosen,
  certain,
  emptyGap,
  freeWordsName,
  keepWhatFits,
  NEW_VALUE,
  nextGap,
  pickContext,
  wordsThing,
} from './phrases.ts'
import {
  addStep,
  blankAction,
  blankCondition,
  blankRule,
  bookOf,
  changeStep,
  conditionsOf,
  decideForEach,
  everyRule,
  findRow,
  isBlankStep,
  locate,
  moveStep,
  numbersIn,
  opposite,
  placeOf,
  type Random,
  type Row,
  type RowPlace,
  renewRows,
  renewStep,
  rowsAt,
  type Spot,
  setOff,
  setParam,
  stepsOf,
} from './rule-edits.ts'
import { type Book, entryOf, firstPicked, groundOf, isCondition, isThingRef, type Step } from './sentence.ts'
import { keepUpToDate } from './stale.ts'
import { joinRules, putBefore, type Taken } from './taken.ts'
import { keepWhile, withWhile } from './while.ts'

/** 'rule' is for what belongs to the whole rule: its pace, its "for each" and its note. */
export type GapSpot = Spot | { kind: 'rule' }
export interface Gap {
  rule: RuleId
  spot: GapSpot
  /** 'step' is what happens or what to do; else the name of the gap in the catalogue. */
  param: string
  /** New each time, so that the editor starts afresh. */
  key: number
}
export type How = 'enter' | 'click'
export interface DeskState {
  /** The top rule that is open. */
  open: RuleId | null
  gap: Gap | null
  /** A step is being filled for the first time, so each choice leads on to the next gap. */
  flow: boolean
  /** The row that Tab comes back to. */
  current: Id | null
  focus: { name: string; key: number } | null
  editShared: boolean
  /** The scene that Play has gone to, shown in place of the bench's own. */
  follow: Id | null
  filter: Filter
  compact: boolean
  folded: ReadonlySet<Id>
  renaming: Id | null
  /** Lit from the strip of Things. */
  hint: Id | null
  /** Timers that the maker does not want on the screen. */
  noClock: ReadonlySet<string>
  unmatched: { book: Book; ids: Id[]; names: Clip['names'] } | null
  /** What was changed without a rule, so that it can be found. */
  made: { thing: Id; trait: TraitType; words: string } | null
}
export interface Target {
  book: Book
  rule: Rule
  /** The rules around it, outermost first. */
  parents: Rule[]
  side: 'when' | 'do'
  /** An empty one for a gap that is not in the project yet. */
  step: Step
}

/** What the last undo step says for a changed gap. */
const CHANGES: Partial<Record<string, string>> = {
  number: 'a number',
  any: 'a number',
  text: 'the words',
  thing: 'a Thing',
  thingType: 'a Thing',
  value: 'a Value',
  direction: 'the direction',
  scene: 'the scene',
  sound: 'the sound',
  music: 'the music',
  control: 'the key',
  look: 'the Look',
  name: 'a name',
}
const SUGGESTED: Readonly<Record<string, Juice['preset']>> = {
  'copy.remove': 'explosion',
  'value.take': 'hit',
  'copy.hop': 'jump',
  'value.add': 'pickup',
  'copy.create': 'pickup',
  'copy.createAt': 'pickup',
  'copy.createSomewhere': 'pickup',
}
const CHOICES = [1, 2, 3, 4] as const

export interface DeskTools {
  random: Random
  announce(words: string): void
  /** Gives the sound of a preset, whether the project has it or not. Null: it could not. */
  bringSound?(preset: Juice['preset']): Asset | null
  previewJuice?(juice: Juice, on: ThingRef | null): void
}
export type Desk = ReturnType<typeof createDesk>

export function createDesk(bench: Bench, tools: () => DeskTools) {
  const { project, view } = bench
  const listeners = new Set<() => void>()
  let keys = 0
  let opened: OpenStep | null = null
  /** Sections that have been here before: folded or not is the maker's affair from then on. */
  const met = new Set<Id>()
  /** Those that are new and come folded. */
  const newlyFolded = (some: readonly Row[]) =>
    some.flatMap((row) => {
      if (row.kind !== 'section' || met.has(row.id)) return []
      met.add(row.id)
      return row.collapsed ? [row.id] : []
    })
  let state: DeskState = {
    open: null,
    gap: null,
    flow: false,
    current: null,
    focus: null,
    editShared: false,
    follow: null,
    filter: NO_FILTER,
    compact: false,
    noClock: new Set(),
    folded: new Set(
      [
        project.get().committed.sharedRules,
        ...project.get().committed.scenes.map(({ rules }) => rules),
      ].flatMap(({ items }) => newlyFolded(items)),
    ),
    renaming: null,
    hint: null,
    unmatched: null,
    made: null,
  }
  const set = (change: Partial<DeskState>) => {
    state = { ...state, ...change }
    for (const listener of listeners) listener()
  }
  /** Before these rows are seen. */
  function meet(some: readonly Row[]) {
    const more = newlyFolded(some)
    if (more.length > 0) set({ folded: new Set([...state.folded, ...more]) })
  }
  const random = () => tools().random()
  const doc = (): ProjectDoc => project.get().committed
  const book = (): Book => (state.editShared ? 'shared' : (state.follow ?? view.get().scene))
  const rows = (where: Book = book()): readonly Row[] => bookOf(doc(), where)?.items ?? []
  const edits = (): Edits => (opened?.active ? opened : project)
  const focusOn = (name: string) => ({ focus: { name, key: ++keys } })
  const nameOf = (id: Id) => commands.rowName(doc(), id)
  const isBuilding = () => opened?.active === true

  const ruleById = (id: RuleId): Rule | null => locate(doc(), id)?.rule ?? null
  const topOf = (id: RuleId): RuleId => locate(doc(), id)?.top.id ?? id
  function write(rule: Rule, label: string, merge?: string, files?: Files, made?: ValueDef) {
    const found = locate(doc(), rule.id)
    if (!found) return
    edits().run(
      commands.setRule,
      { book: found.book, rule, label, ...(files ? { files } : {}), ...(made ? { made } : {}) },
      merge ? { merge } : {},
    )
  }

  // ---- Gaps

  function targetOf(gap: Gap): Target | null {
    const found = locate(doc(), gap.rule)
    if (!found) return null
    const { rule, top } = found
    const parents: Rule[] = []
    for (let at = top; at.id !== rule.id; ) {
      parents.push(at)
      const next = at.rules?.find((inner) => [...everyRule([inner])].some(({ id }) => id === rule.id))
      if (!next) break
      at = next
    }
    const spot = gap.spot
    if (spot.kind === 'rule')
      return { book: found.book, rule, parents, side: 'do', step: { id: rule.id, act: null, with: {} } }
    if (spot.kind === 'add') {
      const step =
        spot.side === 'when' ? { id: spot.id, test: null, with: {} } : { id: spot.id, act: null, with: {} }
      return { book: found.book, rule, parents, side: spot.side, step }
    }
    const step = stepsOf(rule).find(({ id }) => id === spot.id)
    return step ? { book: found.book, rule, parents, side: isCondition(step) ? 'when' : 'do', step } : null
  }
  function openGap(rule: RuleId, spot: GapSpot, param: string, flow = state.flow) {
    project.seal()
    const top = topOf(rule)
    if (state.open !== null && state.open !== top) finish(false)
    set({ open: top, current: top, gap: { rule, spot, param, key: ++keys }, flow })
  }
  const openAdd = (
    rule: RuleId,
    side: 'when' | 'do',
    more: { block?: Id; branch?: number; waits?: boolean } = {},
  ) => openGap(rule, { kind: 'add', side, id: newId('step', random), ...more }, 'step', true)

  /** The first gap that still has to be filled, conditions first. */
  function firstEmpty(rule: Rule): { step: Step; param: string } | null {
    for (const step of stepsOf(rule)) {
      const param = step.off ? null : emptyGap(step)
      if (param) return { step, param }
    }
    return null
  }
  function closeGap(focus: string | null) {
    project.seal()
    set({ gap: null, flow: false, ...(focus ? focusOn(focus) : {}) })
  }
  /** After a step is whole: on to the next one, if a rule is being written. */
  function goOn(gap: Gap, step: Step, how: How) {
    if (!state.flow) return closeGap(`step:${step.id}:${gap.param}`)
    const rule = ruleById(gap.rule)
    if (!rule) return closeGap(null)
    const empty = firstEmpty(rule)
    if (empty && isBlankStep(empty.step))
      return openGap(rule.id, { kind: 'step', id: empty.step.id }, 'step', true)
    if (!isCondition(step) && how === 'enter') return openAdd(rule.id, 'do', { waits: true })
    closeGap(`add:${isCondition(step) ? 'when' : 'do'}:${rule.id}`)
  }
  function advance(gap: Gap, step: Step, how: How, quick: boolean) {
    const next = state.flow ? nextGap(step, quick) : emptyGap(step)
    if (next && next !== gap.param) return openGap(gap.rule, { kind: 'step', id: step.id }, next)
    goOn(gap, step, how)
  }
  function writeStep(gap: Gap, target: Target, step: Step, chosen?: Extract<Chosen, { kind: 'step' }>) {
    const isNew = gap.spot.kind === 'add' || isBlankStep(target.step)
    const what = isCondition(step) ? 'a condition' : 'an action'
    const rule =
      gap.spot.kind === 'add'
        ? addStep(target.rule, gap.spot, step)
        : changeStep(target.rule, step.id, () => step)
    write(
      chosen ? withRest(rule, step, chosen) : rule,
      isNew ? `add ${what} to ${nameOf(rule.id)}` : `change ${what} in ${nameOf(rule.id)}`,
    )
  }
  /** What a choice brings to its rule besides the step: more steps straight after it, and "only when it starts". */
  function withRest(rule: Rule, step: Step, { more = [], once }: Extract<Chosen, { kind: 'step' }>): Rule {
    const own = more.map(({ word, with: params }) => ({ id: newId('step', random), word, with: params }))
    const after = <T extends { id: Id }>(list: readonly T[], added: readonly T[]) =>
      list.flatMap((each) => (each.id === step.id ? [each, ...added] : [each]))
    const next: Rule = isCondition(step)
      ? {
          ...rule,
          when: after(
            rule.when,
            own.map(({ word, ...each }) => ({ ...each, test: word })),
          ),
        }
      : {
          ...rule,
          do: after(
            rule.do,
            own.map(({ word, ...each }) => ({ ...each, act: word })),
          ),
        }
    return once && !rule.pace ? { ...next, pace: { kind: 'once' } } : next
  }

  /** A whole rule out of one sentence. Each step is read when those before it are there, as if they were typed in turn. */
  function writeBoth(id: RuleId, said: Extract<Chosen, { kind: 'both' }>, how: How) {
    asOne(`write ${nameOf(id)}`, () => {
      for (const side of ['when', 'do'] as const)
        for (const typed of said[side]) {
          const rule = ruleById(id)
          if (!rule) return
          const blank =
            side === 'when'
              ? rule.when.find((step) => !isAnyOf(step) && isBlankStep(step))
              : rule.do.find(isBlankStep)
          if (blank) openGap(id, { kind: 'step', id: blank.id }, 'step', true)
          else openAdd(id, side)
          const now = doc()
          const reading = {
            project: now,
            index: indexProject(now),
            book: book(),
            ground: groundOf(now, book()),
          }
          const context = pickContext(reading, side, rule)
          const plain = certain(context, typed)
          if (!plain) continue
          const long = side === 'do' && said.lasting ? withWhile(context, [plain]) : []
          choose((long.find(({ chosen }) => chosen.kind === 'while') ?? plain).chosen, how)
        }
    })
    // Only how it ends was said, so now it asks when.
    const open =
      said.when.length === 0 && ruleById(id)?.when.find((step) => !isAnyOf(step) && isBlankStep(step))
    if (open) openGap(id, { kind: 'step', id: open.id }, 'step', true)
  }
  /** No rule but a trait: the empty rule is as if it had never been begun, and the Thing is changed in one undo step. */
  function writeAlways({ thing, trait, settings, words }: Extract<Chosen, { kind: 'always' }>) {
    finish()
    const name = doc().things.find(({ id }) => id === thing)?.name ?? ''
    const controls = controlsFor(doc(), trait, settings.controlledBy, random)
    project.run(commands.setAlways, { thing, trait, settings, words, controls })
    set({ made: { thing, trait, words: `${name}: ${words}` } })
    tools().announce(`${name} is changed: ${words}. It needs no rule.`)
  }
  /** Hidden only as long as they touch: the condition lasts, and an "otherwise" straight below shows it again. */
  function writeWhile(id: RuleId, { say, back, who }: Extract<Chosen, { kind: 'while' }>, how: How) {
    asOne(`write ${nameOf(id)}`, () => {
      choose(say, how)
      const copies = doc().scenes.map((scene) => scene.copies.filter(({ thing }) => thing === who).length)
      edits().run(commands.setRows, {
        book: book(),
        rows: keepWhile(rows(), id, { back, who }, Math.max(0, ...copies) > 1, random),
        label: `write ${nameOf(id)}`,
        show: id,
      })
    })
  }
  function choose(chosen: Chosen, how: How) {
    const { gap } = state
    const target = gap && targetOf(gap)
    if (!gap || !target || chosen.kind === 'newValue' || chosen.kind === 'newThing') return
    if (chosen.kind === 'already') return
    if (chosen.kind === 'both') return writeBoth(gap.rule, chosen, how)
    if (chosen.kind === 'always') return writeAlways(chosen)
    if (chosen.kind === 'while') return writeWhile(gap.rule, chosen, how)
    if (chosen.kind === 'makeValue') {
      const { def, say } = chosen
      return withValue(def, chosen.of, (id) => choose(commands.swapId(say, NEW_VALUE, id), how))
    }
    if (chosen.kind === 'step' && (chosen.need || chosen.timer)) {
      const { need, timer, ...say } = chosen
      const { rule } = target
      return asOne(
        `add ${isCondition(target.step) ? 'a condition' : 'an action'} to ${nameOf(rule.id)}`,
        () => {
          choose(need?.kind === 'words' ? commands.swapId(say, NEW_THING, bringWords()) : say, how)
          if (need?.kind === 'trait') {
            const { type, settings } = need
            const controls = controlsFor(doc(), type, settings?.controlledBy, random)
            edits().run(commands.giveTrait, { ...need, controls })
          }
          if (timer) goBelow(rule.id, timer)
        },
      )
    }
    const { step } = target
    if (chosen.kind === 'juice') {
      const act = target.rule.do.find(({ id }) => id === chosen.act)
      if (act) juice.add(target.rule.id, act)
      return
    }
    if (chosen.kind === 'value') return setValue(chosen.value, how)
    if (chosen.kind === 'subject') {
      const base = isCondition(step) ? { id: step.id, test: null } : { id: step.id, act: null }
      writeStep(gap, target, { ...base, with: chosen.with, ...(step.off ? { off: true } : {}) } as Step)
      return openGap(gap.rule, { kind: 'step', id: step.id }, 'step', true)
    }
    const old = { ...(step.off ? { off: true } : {}) }
    const params = keepWhatFits(step, chosen)
    const next: Step = isCondition(step)
      ? { id: step.id, test: chosen.word, with: params, ...(chosen.not ? { not: true } : {}), ...old }
      : { id: step.id, act: chosen.word, with: params, ...old, ...(step.juice ? { juice: step.juice } : {}) }
    const filled = named(next)
    const wasWhole = emptyGap(step) === null
    writeStep(gap, target, filled, chosen)
    if (!wasWhole) set({ flow: true })
    advance(gap, filled, how, how === 'enter')
  }
  /** An empty Thing of words near the top of the screen: in this scene, or in every one for a shared rule. */
  function bringWords(): Id {
    const project = doc()
    const here = book()
    const scenes = project.scenes.filter(({ id, useSharedRules }) =>
      here === 'shared' ? useSharedRules : id === here,
    )
    const id = newId('thing', random)
    const thing = wordsThing(id, freeWordsName(project), inkOn(scenes[0]?.background ?? '#ffffff'))
    const at = scenes.flatMap((scene) => {
      const layer = scene.layers.findLast(({ fixed }) => fixed) ?? scene.layers.at(-1)
      if (!layer) return []
      // A fixed layer is measured from the screen's top left, the others from the scene's.
      const { width, height } = project.viewSize
      const start = toScreen(scene.view, viewStart(project, scene), 0)
      const { x, y } = layer.fixed
        ? { x: width / 2, y: height / 4 }
        : toGround(scene.view, { x: start.x, y: start.y - height / 4 }, 0)
      const copy = { id: newId('placement', random), thing: id, layer: layer.id, x, y, z: 100 }
      return [{ scene: scene.id, copy }]
    })
    edits().run(commands.placeWords, { thing, at })
    return id
  }
  /** The rest of what should happen goes in a rule below, for when the timer finishes. */
  function goBelow(ruleId: RuleId, timer: string) {
    const found = locate(doc(), ruleId)
    const place = found && placeOf(rows(found.book), found.top.id)
    if (!found || !place) return
    const blank = blankRule(random)
    const waits: Condition = { id: newId('step', random), test: 'timer.finishes', with: { name: timer } }
    const rule: Rule = { ...blank, when: [waits] }
    const to = { ...place, index: place.index + 1 }
    edits().run(commands.insert, { book: found.book, place: to, rows: [rule], label: 'add a rule' })
    const [first] = rule.do
    if (first) openGap(rule.id, { kind: 'step', id: first.id }, 'step', true)
  }
  /** A new question needs a name of its own, so that rules can wait for its answer. */
  function named(step: Step): Step {
    if (isCondition(step) || step.act !== 'speech.ask' || step.with.name) return step
    const used = new Set(
      [...allRules()].flatMap((rule) =>
        rule.do.flatMap((act) => (act.act === 'speech.ask' ? [act.with.name] : [])),
      ),
    )
    let n = 1
    while (used.has(`Question ${n}`)) n++
    return setParam(step, 'name', `Question ${n}`)
  }
  function* allRules(): Generator<Rule> {
    const { sharedRules, scenes } = doc()
    for (const { items } of [sharedRules, ...scenes.map(({ rules }) => rules)]) yield* everyRule(items)
  }

  function labelFor(target: Target, param: string): string {
    const kind = entryOf(target.step)?.params[param]?.kind
    return `change ${(kind && CHANGES[kind]) ?? 'a choice'} in ${nameOf(target.rule.id)}`
  }
  /**
   * Keeps what is being typed. `merge`: it is one undo step until the field is left. A sound takes a moment to be
   * stored, and by then its `gap` may be closed: it is filled all the same.
   */
  /** `made`: a new Value that the sum names. It is part of the same undo step as the typing. */
  function type(value: Param, files?: Files, gap: Gap | null = state.gap, made?: ValueDef) {
    const target = gap && targetOf(gap)
    if (!gap || !target) return
    const merge = `gap ${gap.key}`
    if (gap.spot.kind === 'rule') {
      const { rule } = target
      const label = `change how often ${nameOf(rule.id)} runs`
      if (gap.param === 'seconds' && isAmount(value))
        write({ ...rule, pace: { kind: 'atMostEvery', seconds: value } }, label, merge, files, made)
      if (gap.param === 'times' && isAmount(value))
        write({ ...rule, loop: { kind: 'repeat', times: value } }, label, merge, files, made)
      if (gap.param === 'of' && isThingRef(value))
        write({ ...rule, loop: { kind: 'each', of: value } }, label, merge)
      return
    }
    write(
      changeStep(target.rule, target.step.id, (step) => setParam(step, gap.param, value)),
      labelFor(target, gap.param),
      merge,
      files,
      made,
    )
  }
  const isAmount = (value: Param): value is number | { f: string } =>
    typeof value === 'number' || (typeof value === 'object' && value !== null && 'f' in value)
  /** `files`: what comes and goes with the value, such as a sound that it names. */
  function setValue(value: Param, how: How, files?: Files) {
    const { gap } = state
    const before = gap && targetOf(gap)
    if (!gap || !before) return
    if (gap.param === 'name' && entryOf(before.step)?.id === 'speech.ask') renameQuestion(before, value)
    else type(value, files)
    if (gap.spot.kind === 'rule') return closeGap(`rule:${gap.rule}:${gap.param}`)
    const after = targetOf(gap)
    if (after) advance(gap, after.step, how, false)
  }
  /** Both numbers of a place, clicked on the Stage. */
  function setPlace({ x, y }: { x: number; y: number }) {
    const { gap } = state
    const target = gap && targetOf(gap)
    if (!gap || !target || gap.spot.kind !== 'step') return
    const step = setParam(setParam(target.step, 'x', x), 'y', y)
    write(
      changeStep(target.rule, step.id, () => step),
      `change the place in ${nameOf(target.rule.id)}`,
    )
    advance({ ...gap, param: 'y' }, step, 'click', false)
  }
  /** Rules that wait for its answer go with it: one undo step. */
  function renameQuestion({ rule, step }: Target, value: Param) {
    const old = step.with.name
    if (old === value) return
    const others = answersTo(old).flatMap((other) => (other.id === rule.id ? [] : [other]))
    const swap = (each: Rule): Rule => ({
      ...each,
      when: each.when.map((part) =>
        isAnyOf(part) ? { ...part, any: part.any.map((all) => all.map(one)) } : one(part),
      ),
    })
    const one = (each: Condition) =>
      each.test === 'speech.answered' && each.with.name === old ? setParam(each, 'name', value) : each
    const changed = changeStep(rule, step.id, (each) => setParam(each, 'name', value))
    edits().run(commands.setRules, {
      rules: [swap(changed), ...others.map(swap)],
      label: `call the question ${String(value)}`,
    })
  }
  const answersTo = (name: Param | undefined): Rule[] =>
    typeof name !== 'string' || name === ''
      ? []
      : [...allRules()].filter((rule) =>
          conditionsOf(rule).some((each) => each.test === 'speech.answered' && each.with.name === name),
        )

  // ---- Rules

  function openRule(id: RuleId, focus: string | null = 'first') {
    const top = topOf(id)
    if (state.open === top) return
    finish(false)
    set({
      open: top,
      current: top,
      gap: null,
      flow: false,
      ...(focus ? focusOn(focus === 'first' ? `row:${top}` : focus) : {}),
    })
  }
  /** Leaves the open rule. Gaps nobody filled are dropped, unless the rule cannot do without them. */
  function finish(focus = true) {
    const { open } = state
    if (open === null) return
    project.seal()
    const found = locate(doc(), open)
    let next: Id | null = open
    if (found) {
      const tidy = tidied(found.top)
      if (tidy === null) {
        const list = rows(found.book).flatMap((row) => (row.kind === 'section' ? [row, ...row.items] : [row]))
        const at = list.findIndex(({ id }) => id === open)
        next = (list[at - 1] ?? list[at + 1])?.id ?? null
        // Nothing was ever chosen, so it is as if "+ Rule" had not been pressed.
        if (opened?.active && opened) project.undo()
        if (locate(doc(), open)) edits().run(commands.remove, { book: found.book, ids: [open] })
      } else if (tidy !== found.top) write(tidy, `tidy ${nameOf(open)}`)
    }
    opened?.close()
    opened = null
    set({
      open: null,
      gap: null,
      flow: false,
      current: next,
      ...(focus ? focusOn(next ? `row:${next}` : 'new') : {}),
    })
  }
  /**
   * Leaves the rule being added, because what it was for is done already. Without anything to do, it would stay
   * unfinished, so it is put away. Undo brings it back.
   */
  function putAway() {
    const { open } = state
    const rule = open === null ? null : ruleById(open)
    const isIdle = (each: Rule): boolean =>
      each.do.every(isBlankStep) && !each.note && (each.rules ?? []).every(isIdle)
    const isBegun = isBuilding() && rule !== null && isIdle(rule)
    finish()
    if (!isBegun || open === null || !locate(doc(), open)) return
    const words = nameOf(open)
    const list = rows().flatMap((row) => (row.kind === 'section' ? [row, ...row.items] : [row]))
    const at = list.findIndex(({ id }) => id === open)
    project.run(commands.remove, { book: book(), ids: [open], label: 'put away the begun rule' })
    const next = (list[at - 1] ?? list[at + 1])?.id ?? null
    set({ current: next, ...focusOn(next ? `row:${next}` : 'new') })
    tools().announce(`Put away ${words}, because it had nothing to do. Undo brings it back.`)
  }
  /** Without steps where nothing was chosen. Null: there is nothing else. */
  function tidied(rule: Rule): Rule | null {
    const rules = rule.rules?.flatMap((inner) => tidied(inner) ?? [])
    const isEmpty =
      stepsOf(rule).every(isBlankStep) &&
      !rules?.length &&
      !rule.note &&
      !rule.loop &&
      stepsOf(rule).length > 0
    if (isEmpty) return null
    let next = rule
    const conditions = conditionsOf(rule)
    if (conditions.some((each) => !isBlankStep(each)))
      for (const each of conditions) if (isBlankStep(each)) next = changeStep(next, each.id, () => null)
    if (rule.do.some((each) => !isBlankStep(each)) || (rules?.length ?? 0) > 0)
      for (const each of rule.do) if (isBlankStep(each)) next = changeStep(next, each.id, () => null)
    if (
      rules &&
      (rules.length !== rule.rules?.length || rules.some((inner, i) => inner !== rule.rules?.[i]))
    ) {
      const { rules: _, ...rest } = next
      next = rules.length > 0 ? { ...rest, rules } : rest
    }
    return next
  }
  /** Just below a row. A section takes it as its first; nothing chosen puts it at the end. */
  function placeBelow(id: Id | null): RowPlace {
    const list = rows()
    const row = id === null ? undefined : findRow(list, id)
    if (row?.kind === 'section') return { parent: row.id, index: 0 }
    const top = row && row.kind === 'rule' ? topOf(row.id) : id
    const place = top === null ? null : placeOf(list, top)
    return place ? { ...place, index: place.index + 1 } : { parent: null, index: list.length }
  }
  function begin(place: RowPlace, rule: Rule, first: Step | undefined, label = 'add a rule') {
    finish(false)
    set({ made: null })
    opened = project.openStep(label)
    opened.run(commands.insert, { book: book(), place, rows: [rule], label })
    if (!locate(doc(), rule.id)) {
      opened.close()
      opened = null
      return
    }
    const top = topOf(rule.id)
    set({ open: top, current: top, filter: NO_FILTER, folded: without(state.folded, place.parent) })
    if (first) openGap(rule.id, { kind: 'step', id: first.id }, emptyGap(first) ?? 'step', true)
  }
  const without = (ids: ReadonlySet<Id>, id: Id | null) => new Set([...ids].filter((each) => each !== id))
  function addRule(below: Id | null = state.open ?? state.current) {
    const rule = blankRule(random)
    begin(placeBelow(below), rule, rule.when[0] as Condition)
  }
  function addNested(parent: RuleId, otherwise: boolean) {
    const rule = ruleById(parent)
    if (!rule) return
    const inner: Rule = { ...blankRule(random), ...(otherwise ? { otherwise: true, when: [] } : {}) }
    const first = otherwise ? inner.do[0] : (inner.when[0] as Condition)
    const own = isBuilding() && state.open === topOf(parent)
    write(
      { ...rule, rules: [...(rule.rules ?? []), inner] },
      `add ${otherwise ? 'an otherwise' : 'a rule'} inside ${nameOf(parent)}`,
    )
    if (!own) project.seal()
    if (first) openGap(inner.id, { kind: 'step', id: first.id }, 'step', true)
  }
  /** Straight after a rule: "otherwise". */
  function addOtherwise(id: RuleId) {
    const place = placeOf(rows(), id)
    if (!place) return
    const rule: Rule = { ...blankRule(random), otherwise: true, when: [] }
    begin({ ...place, index: place.index + 1 }, rule, rule.do[0], `add an otherwise to ${nameOf(id)}`)
  }
  function removeRow(id: Id) {
    const list = rows().flatMap((row) => (row.kind === 'section' ? [row, ...row.items] : [row]))
    const at = list.findIndex((row) => row.id === id)
    const next = (list[at + 1] ?? list[at - 1])?.id ?? null
    const words = nameOf(id)
    if (state.open !== null) {
      const inner = state.open !== id && at < 0
      if (!inner) {
        opened?.close()
        opened = null
        set({ open: null, gap: null, flow: false })
      } else set({ gap: null })
    }
    edits().run(commands.remove, { book: book(), ids: [id] })
    if (at >= 0) set({ current: next, ...focusOn(next ? `row:${next}` : 'new') })
    tools().announce(`Deleted ${words}.`)
  }
  function duplicate(id: Id) {
    finish(false)
    const row = findRow(rows(), id)
    const place = placeOf(rows(), id)
    if (!row || !place) return
    const [copy] = renewRows([row], random) as [Row]
    project.run(commands.insert, {
      book: book(),
      place: { ...place, index: place.index + 1 },
      rows: [copy],
      label: `duplicate ${nameOf(id)}`,
    })
    set({ current: copy.id, ...focusOn(`row:${copy.id}`) })
  }
  function moveTo(id: Id, to: RowPlace) {
    const was = nameOf(id)
    project.run(commands.move, { book: book(), id, to })
    set({ current: id, folded: without(state.folded, to.parent), ...focusOn(`row:${id}`) })
    const now = nameOf(id)
    tools().announce(was === now ? `Moved ${was}.` : `${was.replace(/^r/, 'R')} is now ${now}.`)
  }
  /** One place up or down, in and out of sections as it meets them. */
  function moveBy(id: Id, by: -1 | 1) {
    const list = rows()
    const from = placeOf(list, id)
    const row = findRow(list, id)
    if (!from || !row) return
    const beside = rowsAt(list, from.parent)[from.index + by]
    const outer = from.parent === null ? undefined : findRow(list, from.parent)
    let to: RowPlace | null = null
    if (beside?.kind === 'section' && row.kind !== 'section')
      to = { parent: beside.id, index: by < 0 ? beside.items.length : 0 }
    else if (beside) to = { parent: from.parent, index: by < 0 ? from.index - 1 : from.index + 2 }
    else if (outer?.kind === 'section') {
      const at = placeOf(list, outer.id)?.index ?? 0
      to = { parent: null, index: by < 0 ? at : at + 1 }
    }
    if (to) moveTo(id, to)
    else tools().announce(by < 0 ? 'It is the first already.' : 'It is the last already.')
  }
  const turn = (id: Id, off?: boolean) => {
    const row = findRow(rows(), id)
    if (!row || row.kind === 'note') return
    const next = off ?? !row.off
    edits().run(commands.turn, { book: book(), id, off: next })
    tools().announce(
      `${nameOf(id).replace(/^\w/, (letter) => letter.toUpperCase())} is ${next ? 'off' : 'on'}.`,
    )
  }
  function toShared(id: Id) {
    finish(false)
    const from = book()
    const to: Book = from === 'shared' ? view.get().scene : 'shared'
    project.run(commands.moveToBook, { from, to, id })
    set({ current: null })
  }
  function addSection(name = '') {
    finish(false)
    const id = newId('rule', random)
    project.run(commands.insert, {
      book: book(),
      place: { parent: null, index: rows().length },
      rows: [{ kind: 'section', id, name, items: [] }],
      label: 'add a section',
    })
    set({ current: id, renaming: id })
  }
  /** Takes a heading away and leaves its rules. */
  function openSection(id: Id) {
    project.run(commands.openSection, { book: book(), id })
    set({ current: null, ...focusOn('new') })
  }
  function shareRules(scene: Id, on: boolean) {
    project.run(commands.shareRules, { scene, on })
  }
  function nameSection(id: Id, name: string) {
    project.run(commands.nameSection, { book: book(), id, name }, { merge: `name ${id}` })
  }
  function addNote(below: Id | null = state.current) {
    finish(false)
    const id = newId('rule', random)
    project.run(commands.insert, {
      book: book(),
      place: placeBelow(below),
      rows: [{ kind: 'note', id, text: '' }],
      label: 'add a comment',
    })
    set({ current: id, renaming: id })
  }

  // ---- Parts of the open rule

  function changePart(
    ruleId: RuleId,
    id: Id,
    label: string,
    change: (step: Step) => Step | null,
    focus?: string,
  ) {
    const rule = ruleById(ruleId)
    if (!rule) return
    let next = changeStep(rule, id, change)
    // An empty When would mean "always", so its gap stays instead.
    if (next.when.length === 0 && rule.when.length > 0) next = { ...next, when: [blankCondition(random)] }
    if (next.do.length === 0 && rule.do.length > 0 && !next.rules)
      next = { ...next, do: [blankAction(random)] }
    write(next, `${label} in ${nameOf(ruleId)}`)
    set({ gap: null, flow: false, ...(focus ? focusOn(focus) : {}) })
  }
  const what = (step: Step) => (isCondition(step) ? 'a condition' : 'an action')
  const part = {
    remove(rule: RuleId, step: Step) {
      changePart(
        rule,
        step.id,
        `delete ${what(step)}`,
        () => null,
        `add:${isCondition(step) ? 'when' : 'do'}:${rule}`,
      )
    },
    turn(rule: RuleId, step: Step) {
      changePart(rule, step.id, `turn ${what(step)} ${step.off ? 'on' : 'off'}`, (each) =>
        setOff(each, !each.off),
      )
    },
    move(rule: RuleId, step: Step, by: -1 | 1) {
      const now = ruleById(rule)
      if (now) write(moveStep(now, step.id, by), `move ${what(step)} in ${nameOf(rule)}`)
      set(focusOn(`part:${step.id}`))
    },
    duplicate(rule: RuleId, step: Step) {
      part.insert(rule, step.id, [step], `duplicate ${what(step)} in ${nameOf(rule)}`)
    },
    /** Below another part of the same side, or at the end. */
    insert(ruleId: RuleId, below: Id | null, steps: readonly Step[], label: string) {
      const rule = ruleById(ruleId)
      if (!rule) return
      const fresh = steps.map((step) => renewStep(step, random))
      const when = [...rule.when]
      const acts = [...rule.do]
      const at = when.findIndex(
        (each) => each.id === below || (isAnyOf(each) && each.any.flat().some(({ id }) => id === below)),
      )
      when.splice(at < 0 ? when.length : at + 1, 0, ...fresh.filter(isCondition))
      const to = acts.findIndex(({ id }) => id === below)
      acts.splice(
        to < 0 ? acts.length : to + 1,
        0,
        ...fresh.filter((each): each is Action => !isCondition(each)),
      )
      write({ ...rule, when, do: acts }, label)
      const first = fresh[0]
      if (first) set({ open: topOf(ruleId), ...focusOn(`part:${first.id}`) })
    },
    negate(rule: RuleId, step: Condition) {
      const next = opposite(step, entryOf(step)?.sentenceNot !== undefined || step.test === 'value.isYes')
      if (next) changePart(rule, step.id, 'say the opposite', () => next, `part:${step.id}`)
      else tools().announce('This one has no opposite.')
    },
    /** Turns all of "any of these" on or off. */
    turnBlock(ruleId: RuleId, id: Id) {
      const rule = ruleById(ruleId)
      if (!rule) return
      const when = rule.when.map((each) => (each.id === id ? setOff(each, !each.off) : each))
      write({ ...rule, when }, `turn conditions on or off in ${nameOf(ruleId)}`)
    },
    or: (rule: RuleId, id: Id) => openAdd(rule, 'when', { block: id }),
    /** "choose the nearest Crab to …" before anything else is done with it. */
    nearest(ruleId: RuleId, ref: ThingRef) {
      const rule = ruleById(ruleId)
      if (!rule) return
      const step: Condition = { id: newId('step', random), test: 'pick.nearest', with: { who: ref } }
      write({ ...rule, when: [...rule.when, step] }, `add a condition to ${nameOf(ruleId)}`)
      openGap(ruleId, { kind: 'step', id: step.id }, emptyGap(step) ?? 'to')
    },
  }

  // ---- The whole rule

  const whole = {
    pace(id: RuleId, pace: 'none' | 'once' | 'atMostEvery') {
      const rule = ruleById(id)
      if (!rule) return
      const { pace: _, ...rest } = rule
      const label = `change how often ${nameOf(id)} runs`
      write(
        pace === 'none'
          ? rest
          : { ...rest, pace: pace === 'once' ? { kind: 'once' } : { kind: 'atMostEvery', seconds: 1 } },
        label,
      )
      if (pace === 'atMostEvery') openGap(id, { kind: 'rule' }, 'seconds', false)
      else set({ open: topOf(id), ...focusOn(`row:${topOf(id)}`) })
    },
    loop(id: RuleId, loop: Rule['loop'] | null, ask = false) {
      const rule = ruleById(id)
      if (!rule) return
      const { loop: _, ...rest } = rule
      write(loop ? { ...rest, loop } : rest, `change how often ${nameOf(id)} runs`)
      if (loop && ask) openGap(id, { kind: 'rule' }, loop.kind === 'each' ? 'of' : 'times', false)
      else set(focusOn(`row:${topOf(id)}`))
    },
    /** Both halves of an otherwise, decided for each Copy by itself. */
    decideForEach(otherwise: RuleId) {
      const list = rows()
      const place = placeOf(list, otherwise)
      const above = place && rowsAt(list, place.parent)[place.index - 1]
      const of = above?.kind === 'rule' ? firstPicked(above) : null
      if (!of) return
      finish(false)
      const next = decideForEach(list, otherwise, of, random)
      project.run(commands.setRows, {
        book: book(),
        rows: next,
        label: `decide ${nameOf(otherwise)} for each`,
        show: otherwise,
      })
    },
    /** A text with a number in it that was written only once. */
    keepUpToDate(id: RuleId, step: Id) {
      finish(false)
      const next = keepUpToDate(rows(), id, step, random)
      if (!next) return
      project.run(commands.setRows, {
        ...{ book: book(), rows: next.rows, show: next.rule },
        label: `keep ${nameOf(id)} up to date`,
      })
      set({ current: next.rule, ...focusOn(`row:${next.rule}`) })
      tools().announce(`Now it is kept up to date, in ${nameOf(next.rule)}.`)
    },
    /** Words on the screen that show how much of a timer is left. */
    async showTime(id: Id, name: string, pictures: Pick<Pictures, 'blob'>) {
      finish(false)
      const at = book()
      const [scene] = doc().scenes.filter((each) => (at === 'shared' ? each.useSharedRules : each.id === at))
      const ink = await inkIn(doc(), scene, pictures)
      // Somebody may have pressed twice, or gone on meanwhile.
      const rule = ruleById(id)
      if (!rule || unseenTimer(doc(), rule) !== name) return
      const clock = clockFor(doc(), at, name, ink, random)
      project.run(commands.placeWords, clock)
      set(focusOn(`row:${topOf(id)}`))
      tools().announce(`${clock.thing.name} is at the top of the screen now. Drag it where you like.`)
    },
    hideTime(id: Id, name: string) {
      set({ noClock: new Set([...state.noClock, name]), ...focusOn(`row:${topOf(id)}`) })
    },
    /** The rule above removed what this one needs: this one goes first, or both become one. */
    beforeTaker(taken: Taken, how: 'move' | 'join') {
      finish(false)
      const [name, other] = [nameOf(taken.rule), nameOf(taken.by)]
      const next = (how === 'move' ? putBefore : joinRules)(rows(), taken)
      if (!next) return
      const show = how === 'move' ? taken.rule : taken.by
      project.run(commands.setRows, {
        ...{ book: book(), rows: next, show },
        label: how === 'move' ? `put ${name} before ${other}` : `add ${name} to ${other}`,
      })
      set({ current: show, ...focusOn(`row:${show}`) })
      tools().announce(
        how === 'move' ? `Now it is ${nameOf(show)}, and happens first.` : `Now ${nameOf(show)} does it all.`,
      )
    },
    note(id: Id, text: string) {
      edits().run(commands.setNote, { book: book(), id, text }, { merge: `note ${id}` })
    },
  }

  // ---- Juice

  function changeJuice(
    ...[ruleId, act, juice, label, show = true, files, merge]: [
      ...[ruleId: RuleId, act: Action, juice: Juice | null, label: string],
      ...[show?: boolean, files?: Files, merge?: string],
    ]
  ) {
    const rule = ruleById(ruleId)
    if (!rule) return
    write(
      changeStep(rule, act.id, (step) => {
        const { juice: _, ...rest } = step as Action
        return juice ? { ...rest, juice } : rest
      }),
      label,
      merge,
      files,
    )
    if (juice && show) tools().previewJuice?.(juice, landing(ruleId, { ...act, juice }))
  }
  function landing(ruleId: RuleId, act: Action): ThingRef | null {
    if (act.juice?.on) return act.juice.on
    const entry = entryOf(act)
    for (const [key, spec] of Object.entries(entry?.params ?? {})) {
      const value = act.with[key]
      if (spec.kind === 'thing' && spec.role === 'subject' && isThingRef(value)) return value
      if (spec.kind === 'thingType' && entry?.makes === key && typeof value === 'string')
        return { ref: value as ThingRef['ref'] }
    }
    const rule = ruleById(ruleId)
    return rule ? firstPicked(rule) : null
  }
  /** The sounds that came with juice, and were not in the game before. They go again when the juice does. */
  const came = new Set<Id>()
  /** What goes when this action lets go of its juice's sound: one that only came for it. */
  const letGo = (act: Action): Files => {
    const old = act.juice?.parts?.sound?.sound
    const goes = old !== undefined && came.has(old) && usesOfSound(doc(), old) === 1
    return { bring: [], drop: goes ? [old] : [] }
  }
  /** With the preset's own sound. It comes in the same step as the juice, so nothing is left to come later. */
  function withSound(act: Action, juice: Juice): { juice: Juice; files: Files } {
    const sound = tools().bringSound?.(juice.preset)
    if (!sound) return { juice, files: letGo(act) }
    if (!doc().assets.some(({ id }) => id === sound.id)) came.add(sound.id)
    const part = { sound: sound.id, volume: juiceVolume(juice.strength) }
    return {
      juice: { ...juice, parts: { ...juice.parts, sound: part } },
      files: { ...letGo(act), bring: [sound] },
    }
  }
  const juice = {
    landing,
    add(ruleId: RuleId, act: Action) {
      const rule = ruleById(ruleId)
      if (!rule) return
      const { preset, sound } = suggestJuice(project.get().checked.index, rule, act)
      const to = landing(ruleId, act)
      const has =
        Object.entries(entryOf(act)?.params ?? {}).some(
          ([, spec]) => spec.kind === 'thing' && spec.role === 'subject',
        ) || entryOf(act)?.makes
      const added: Juice = {
        preset,
        strength: 3,
        ...(!has && to ? { on: to } : {}),
        ...(sound ? {} : { parts: { sound: null } }),
      }
      const label = `add ${JUICE_PRESETS[preset].name} effect to ${nameOf(ruleId)}`
      const whole = sound ? withSound(act, added) : { juice: added, files: NO_FILES }
      changeJuice(ruleId, act, whole.juice, label, true, whole.files)
      openGap(ruleId, { kind: 'step', id: act.id }, 'juice', false)
    },
    set: (ruleId: RuleId, act: Action, next: Juice, show = true, files?: Files, merge?: string) =>
      changeJuice(ruleId, act, next, `change the effect of ${nameOf(ruleId)}`, show, files, merge),
    /** Another preset, or its sound again: with the preset's own sound. */
    setWithSound(ruleId: RuleId, act: Action, next: Juice) {
      const whole = withSound(act, next)
      juice.set(ruleId, act, whole.juice, true, whole.files)
    },
    silence: (ruleId: RuleId, act: Action, next: Juice) => juice.set(ruleId, act, next, true, letGo(act)),
    remove(ruleId: RuleId, act: Action) {
      changeJuice(ruleId, act, null, `take the effect off ${nameOf(ruleId)}`, false, letGo(act))
      closeGap(`juice:${act.id}`)
    },
    try(ruleId: RuleId, act: Action) {
      if (act.juice) tools().previewJuice?.(act.juice, landing(ruleId, act))
    },
  }

  // ---- Talking

  const talk = {
    rulesFor: (name: Param | undefined, choice: number) =>
      answersTo(name).filter((rule) =>
        conditionsOf(rule).some(
          (each) =>
            each.test === 'speech.answered' && each.with.name === name && (each.with.choice ?? 1) === choice,
        ),
      ),
    /** The rule that waits for this answer: made just below if there is none. */
    whatHappens(ruleId: RuleId, act: Action, choice: number) {
      const [known] = talk.rulesFor(act.with.name, choice)
      if (known) return goTo(known.id)
      const answered: Condition = {
        id: newId('step', random),
        test: 'speech.answered',
        with: { name: act.with.name ?? null, choice },
      }
      const rule: Rule = { ...blankRule(random), when: [answered] }
      // Below the rules that wait for its earlier choices.
      let below = topOf(ruleId)
      for (const n of CHOICES) {
        const [other] = n < choice ? talk.rulesFor(act.with.name, n) : []
        if (other && locate(doc(), other.id)?.book === book()) below = topOf(other.id)
      }
      begin(placeBelow(below), rule, rule.do[0])
    },
    addChoice(ruleId: RuleId, act: Action) {
      const free = CHOICES.find((n) => !act.with[`choice${n}`])
      if (free) openGap(ruleId, { kind: 'step', id: act.id }, `choice${free}`, false)
    },
    /** Those after it move up, and so do the rules that wait for them. */
    removeChoice(ruleId: RuleId, act: Action, choice: number) {
      const rule = ruleById(ruleId)
      if (!rule) return
      const left = CHOICES.filter((n) => n !== choice).map((n) => act.with[`choice${n}`])
      const fixed: Params = { ...act.with }
      for (const n of CHOICES) {
        const value = left[n - 1]
        if (value === undefined || value === null || value === '') delete fixed[`choice${n}`]
        else fixed[`choice${n}`] = value
      }
      const shift = (each: Condition): Condition => {
        const at = Number(each.with.choice ?? 1)
        return each.test === 'speech.answered' && each.with.name === act.with.name && at > choice
          ? setParam(each, 'choice', at - 1)
          : each
      }
      const shifted = (each: Rule): Rule => ({
        ...each,
        when: each.when.map((one) =>
          isAnyOf(one) ? { ...one, any: one.any.map((all) => all.map(shift)) } : shift(one),
        ),
      })
      const changed = shifted(changeStep(rule, act.id, (step) => ({ ...step, with: fixed })))
      const others = answersTo(act.with.name).filter((each) => each.id !== ruleId)
      edits().run(commands.setRules, {
        rules: [changed, ...others.map(shifted)],
        label: `delete a choice in ${nameOf(ruleId)}`,
      })
      set({ gap: null, flow: false })
    },
    /** Enter in a line that is said starts another by the same speaker. */
    nextLine(ruleId: RuleId, act: Action) {
      const rule = ruleById(ruleId)
      if (!rule) return
      const line: Action = {
        id: newId('step', random),
        act: 'speech.say',
        with: {
          who: act.with.who ?? null,
          text: null,
          ...(act.with.freeze ? { freeze: act.with.freeze } : {}),
        },
      }
      const at = rule.do.findIndex(({ id }) => id === act.id)
      project.seal()
      write({ ...rule, do: rule.do.toSpliced(at + 1, 0, line) }, `add an action to ${nameOf(ruleId)}`)
      openGap(ruleId, { kind: 'step', id: line.id }, 'text', true)
    },
    /** An empty line at the end of some talking is not wanted. */
    dropLine(ruleId: RuleId, act: Action) {
      const rule = ruleById(ruleId)
      if (!rule || rule.do.length < 2) return closeGap(null)
      write(
        changeStep(rule, act.id, () => null),
        `delete an action in ${nameOf(ruleId)}`,
      )
      closeGap(`add:do:${ruleId}`)
    },
  }

  function makeValue(def: ValueDef, of?: Id): Id {
    edits().run(commands.addValue, { def, ...(of === undefined ? {} : { of }) })
    return def.id
  }
  /** Everything that is done in it is one undo step, or part of the one that is open. */
  function asOne(label: string, run: () => void) {
    const own = isBuilding() ? null : project.openStep(label)
    if (own) opened = own
    run()
    if (!own) return
    own.close()
    if (opened === own) opened = null
  }
  /** Makes a Value and uses it, as one undo step. */
  function withValue(def: ValueDef, of: Id | undefined, use: (id: Id) => void) {
    const id = newId('value', random)
    asOne(`make the Value ${def.name}`, () => {
      makeValue({ ...def, id } as ValueDef, of)
      use(id)
    })
  }
  /** What a Value begins with. Typing it is one undo step. */
  function setStart(id: Id, start: number) {
    edits().run(commands.setStart, { id, start }, { merge: `start ${id}` })
  }
  function goTo(id: Id) {
    const top = topOf(id)
    const at = locate(doc(), id)?.book
    if (at && at !== book()) {
      finish(false)
      if (at !== 'shared') view.set({ scene: at })
      set({ editShared: at === 'shared' })
    }
    const place = placeOf(rows(), top)
    if (state.open !== null && state.open !== top) finish(false)
    set({
      current: top,
      filter: NO_FILTER,
      folded: without(state.folded, place?.parent ?? null),
      ...focusOn(`row:${top}`),
    })
  }

  let left: Id | null = null
  /** Shows the rules of the scene the game is in. Null: back to where the maker was. */
  function follow(scene: Id | null) {
    if (scene === state.follow) return
    if (state.follow === null) left = state.current
    set({ follow: scene, current: scene === null ? left : null })
  }
  /** The rules about a Thing, and nothing else. */
  function showAbout(id: Id) {
    finish(false)
    set({
      editShared: false,
      filter: { ...NO_FILTER, about: [{ id, changes: false }] },
      ...focusOn('first rule'),
    })
  }

  // ---- Copying

  function clipOf(id: Id): Clip | null {
    const row = findRow(rows(), id)
    if (row) return makeClip(doc(), { rows: [row] })
    for (const rule of everyRule(rows())) {
      const step = stepsOf(rule).find((each) => each.id === id)
      if (step) return makeClip(doc(), { steps: [step] })
    }
    return null
  }
  function paste(clip: Clip, below: Id | null = state.current): boolean {
    if ('steps' in clip) {
      const open =
        state.open ??
        (state.current && findRow(rows(), state.current)?.kind === 'rule' ? state.current : null)
      const fitted = open ? pasteSteps(doc(), clip, random) : null
      if (!open || !fitted) return false
      part.insert(
        open,
        null,
        fitted.what,
        `paste ${fitted.what.length === 1 ? what(fitted.what[0] as Step) : 'some steps'} into ${nameOf(open)}`,
      )
      set({ unmatched: fitted.missing.length ? { book: book(), ids: [open], names: fitted.missing } : null })
      return true
    }
    finish(false)
    const fitted = pasteRows(doc(), book(), clip, random)
    if (!fitted) return false
    let place = placeBelow(below)
    // Sections do not hold sections.
    if (place.parent !== null && fitted.what.some(({ kind }) => kind === 'section'))
      place = { parent: null, index: (placeOf(rows(), place.parent)?.index ?? 0) + 1 }
    const count = [...everyRule(fitted.what)].length
    const label = `paste ${count === 1 ? 'a rule' : `${count} rules`}`
    project.run(commands.insert, { book: book(), place, rows: fitted.what, label })
    const ids = fitted.what.map(({ id }) => id)
    const [first] = ids
    set({
      current: first ?? null,
      unmatched: fitted.missing.length ? { book: book(), ids, names: fitted.missing } : null,
      ...(first ? focusOn(`row:${first}`) : {}),
    })
    tools().announce(`Pasted ${count === 1 ? 'a rule' : `${count} rules`}.`)
    return true
  }
  function match(from: Id, to: Id) {
    const { unmatched } = state
    if (!unmatched) return
    const name = unmatched.names.find(({ id }) => id === from)?.name ?? 'a name'
    project.run(commands.matchNames, {
      book: unmatched.book,
      ids: unmatched.ids,
      from,
      to,
      label: `match ${name}`,
    })
    const names = unmatched.names.filter(({ id }) => id !== from)
    set({
      unmatched: names.length ? { ...unmatched, names } : null,
      ...focusOn(names.length ? 'unmatched' : `row:${topOf(unmatched.ids[0] ?? '')}`),
    })
  }

  // ---- When something else changes the project

  const stop = project.onCommit(({ why }) => {
    if (why === 'edit') return
    const { open, gap } = state
    if (open === null) return
    const found = locate(doc(), open)
    if (!found) {
      opened?.close()
      opened = null
      const next = rows().at(-1)?.id ?? null
      return set({
        open: null,
        gap: null,
        flow: false,
        current: next,
        ...focusOn(next ? `row:${next}` : 'new'),
      })
    }
    if (!isBuilding()) {
      if (gap && !targetOf(gap)) set({ gap: null, flow: false })
      return
    }
    // The gap that was filled last is empty again, and waits.
    for (const rule of everyRule([found.top])) {
      const empty = firstEmpty(rule)
      if (empty) return openGap(rule.id, { kind: 'step', id: empty.step.id }, empty.param, true)
    }
    openAdd(open, 'do')
  })
  const stopView = view.subscribe(() => {
    if (state.open === null || state.editShared) return
    if (!locate(doc(), state.open) || locate(doc(), state.open)?.book !== view.get().scene) finish(false)
  })

  return {
    get: () => state,
    set,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    destroy() {
      stop()
      stopView()
      opened?.close()
    },
    book,
    rows,
    doc,
    numbers: () => numbersIn(rows()),
    isBuilding,
    targetOf,
    openGap,
    openAdd,
    closeGap,
    choose,
    type,
    setValue,
    setPlace,
    openRule,
    finish,
    putAway,
    addRule,
    addNested,
    addOtherwise,
    removeRow,
    duplicate,
    moveTo,
    moveBy,
    turn,
    toShared,
    addSection,
    openSection,
    nameSection,
    shareRules,
    addNote,
    part,
    whole,
    juice,
    talk,
    makeValue,
    setStart,
    goTo,
    follow,
    meet,
    hasScene: (id: Id) => doc().scenes.some((scene) => scene.id === id),
    clipOf,
    showAbout,
    paste,
    match,
    focus: (name: string) => set(focusOn(name)),
    nameOf,
    run: edits,
  }
}

const PLAYED = ['platformWalker', 'topDownMover', 'car'] as const
/** What moves by itself or stands in the way is not picked up. */
const ACTS = new Set([...PLAYED, 'chaser', 'projectile', 'bouncer', 'pathFollower', 'solid'])
/** "Crab touches Star, remove Star": something the player picks up, not something that blows up. */
function isPickup(index: ProjectIndex, rule: Rule, act: Action): boolean {
  const { who } = act.with
  if (act.act !== 'copy.remove' || !isThingRef(who)) return false
  const traits = (ref: ThingRef) => thingsIn(index, ref.ref).flatMap((thing) => thing.traits)
  if (traits(who).some(({ type }) => ACTS.has(type))) return false
  return conditionsOf(rule).some(({ test, off, not, with: { a, b } }) => {
    if (off || not || (test !== 'copy.touches' && test !== 'copy.isTouching')) return false
    if (!isThingRef(a) || !isThingRef(b) || a.ref === b.ref) return false
    const other = a.ref === who.ref ? b : b.ref === who.ref ? a : null
    if (!other) return false
    const its = traits(other)
    // Somebody who has just begun has given nobody a trait yet.
    if (its.length === 0) return traits(who).length === 0
    return its.some(
      ({ type, settings }) =>
        (PLAYED as readonly string[]).includes(type) && settings.controlledBy !== 'rules',
    )
  })
}
/** Spec 07 section 1. If the rule already plays a sound, the preset's own starts off. */
export function suggestJuice(
  index: ProjectIndex,
  rule: Rule,
  act: Action,
): { preset: Juice['preset']; sound: boolean } {
  const plays = rule.do.some((each) => !each.off && each.act === 'sound.play')
  const preset = isPickup(index, rule, act) ? 'pickup' : (SUGGESTED[act.act ?? ''] ?? 'hit')
  return { preset, sound: !plays }
}
/** The one action of a rule that juice would suit best: one with a place in the scene, if there is one. */
export function bestForJuice(rule: Rule): Action | null {
  if (rule.do.some(({ juice }) => juice)) return null
  const all = rule.do.filter(
    (act) => !act.off && Object.hasOwn(SUGGESTED, act.act ?? '') && emptyGap(act) === null,
  )
  return all.find(({ act }) => act?.startsWith('copy.')) ?? all[0] ?? null
}
