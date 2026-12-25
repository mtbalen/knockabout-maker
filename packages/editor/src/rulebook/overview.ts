// What each rule looks at, changes, makes and removes: for counts, marks, filters and search. Spec 04 section 4.2.
import {
  type Action,
  type Finding,
  formulaNames,
  type Id,
  isAnyOf,
  type ProjectIndex,
  parseFormula,
  type Rule,
  thingsIn,
} from '@knockabout/model'
import { copiesName } from './names.ts'
import { conditionsOf, everyRule, numbersIn, type Row } from './rule-edits.ts'
import { entryOf, held, isThingRef, isValueRef, type Step } from './sentence.ts'
import { listWords } from './words.ts'

export type Touch = 'looks' | 'changes' | 'makes' | 'removes'
const STRONGER: readonly Touch[] = ['looks', 'changes', 'makes', 'removes']
/** Things, Groups and Values a rule speaks of, and the most it does to each. Nested rules count too. */
export type Touches = ReadonlyMap<Id, Touch>

const known = new WeakMap<Rule, Touches>()
export function touchesOf(rule: Rule): Touches {
  const before = known.get(rule)
  if (before) return before
  const out = new Map<Id, Touch>()
  const add = (id: Id, touch: Touch) => {
    const was = out.get(id)
    if (!was || STRONGER.indexOf(touch) > STRONGER.indexOf(was)) out.set(id, touch)
  }
  for (const each of everyRule([rule])) {
    if (each.loop?.kind === 'each') add(each.loop.of.ref, 'looks')
    for (const step of [...conditionsOf(each), ...each.do]) {
      const entry = entryOf(step)
      const isAct = 'act' in step
      for (const key of entry ? Object.keys(entry.params) : Object.keys(step.with)) {
        const value = held(step, key)
        if (value === undefined || value === null) continue
        const spec = entry?.params[key]
        if (isThingRef(value)) {
          const beside = entry?.makes !== undefined || entry?.id === 'effect.burst' || spec?.role === 'target'
          add(value.ref, !isAct || beside ? 'looks' : entry?.id === 'copy.remove' ? 'removes' : 'changes')
        } else if (isValueRef(value)) {
          add(value.value, isAct ? 'changes' : 'looks')
          if (value.of) add(value.of.ref, isAct ? 'changes' : 'looks')
        } else if (typeof value === 'object') {
          const parsed = parseFormula(value.f)
          if (!parsed.ok) continue
          for (const { id, path } of formulaNames(parsed.tree)) {
            add(id, 'looks')
            if (path[0]?.startsWith('v_')) add(path[0], 'looks')
          }
        } else if (spec?.kind === 'thingType') add(String(value), 'makes')
      }
      if (isAct && step.juice?.on && !step.juice.off) add(step.juice.on.ref, 'looks')
    }
  }
  known.set(rule, out)
  return out
}
/** Does it speak of this Thing, by name or through a Group or a trait? Gives the most it does. */
export function touchOf(index: ProjectIndex, rule: Rule, id: Id): Touch | null {
  let most: Touch | null = null
  for (const [ref, touch] of touchesOf(rule)) {
    const same =
      ref === id ||
      (id.startsWith('t_') && /^(g|any)_/.test(ref) && thingsIn(index, ref).some((t) => t.id === id))
    if (same && (most === null || STRONGER.indexOf(touch) > STRONGER.indexOf(most))) most = touch
  }
  return most
}
/** "Looks at Mothball. Changes Message. Removes Crumb." */
export function touchWords(index: ProjectIndex, touches: Touches): string {
  const name = (id: Id) => copiesName(index, id) ?? index.values.get(id)?.def.name
  const verbs: Record<Touch, string> = {
    looks: 'Looks at',
    changes: 'Changes',
    makes: 'Makes',
    removes: 'Removes',
  }
  return STRONGER.flatMap((touch) => {
    const names = [...touches].flatMap(([id, how]) => (how === touch ? (name(id) ?? []) : []))
    return names.length > 0 ? [`${verbs[touch]} ${listWords(names)}.`] : []
  }).join(' ')
}
export function mergeTouches(rules: readonly Rule[]): Touches {
  const out = new Map<Id, Touch>()
  for (const rule of rules) {
    for (const [id, touch] of touchesOf(rule)) {
      const was = out.get(id)
      if (!was || STRONGER.indexOf(touch) > STRONGER.indexOf(was)) out.set(id, touch)
    }
  }
  return out
}

/** "When there is no Star left": until the rule makes a new one. */
export function absentIn(rule: Rule, parents: readonly Rule[] = []): Set<string> {
  const out = new Set<string>()
  for (const { when } of [...parents, rule]) {
    for (const each of when) {
      if (isAnyOf(each) || each.off || each.not || each.test !== 'copy.noneLeft') continue
      if (isThingRef(each.with.who)) out.add(each.with.who.ref)
    }
  }
  return out
}
export const isMade = (step: Step, id: string): boolean =>
  entryOf(step)?.makes !== undefined && step.with.thing === id

/** Actions of a rule that can never find anybody: "burst confetti at every Star" once there is no Star left. */
export function nobodyThere(index: ProjectIndex): ReadonlyMap<Id, string> {
  const out = new Map<Id, string>()
  const visit = (rule: Rule, parents: readonly Rule[]) => {
    const absent = absentIn(rule, parents)
    for (const step of rule.do) {
      if (step.off || absent.size === 0) continue
      for (const id of [...absent]) if (isMade(step, id)) absent.delete(id)
      const who = Object.keys(entryOf(step)?.params ?? {}).map((key) => step.with[key])
      const nobody = who.find((value) => isThingRef(value) && !value.as && absent.has(value.ref))
      if (!isThingRef(nobody) || out.has(rule.id)) continue
      const name = copiesName(index, nobody.ref)
      if (name) out.set(rule.id, `There is no ${name} left when this runs, so this does nothing to ${name}.`)
    }
    for (const inner of rule.rules ?? []) visit(inner, [...parents, rule])
  }
  const { sharedRules, scenes } = index.project
  for (const { items } of [sharedRules, ...scenes.map(({ rules }) => rules)])
    for (const row of items)
      for (const rule of row.kind === 'section' ? row.items : [row]) if (rule.kind === 'rule') visit(rule, [])
  return out
}

/** A rule that is true at once, only because a Value has not been given its number yet. */
export interface TooSoon {
  words: string
  value: Id
  name: string
  /** What it should start at instead. */
  start: number
}
const COMPARE: Readonly<Record<string, (a: number, b: number) => boolean>> = {
  '=': (a, b) => a === b,
  '!=': (a, b) => a !== b,
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
}
/**
 * "Lives is 0" is true in the first step if Lives starts at 0, also when a later rule sets it to 3: rules run from top
 * to bottom. `usual`: what a Value of this name would begin with.
 */
export function tooSoon(index: ProjectIndex, usual: (name: string) => number): ReadonlyMap<Id, TooSoon> {
  const out = new Map<Id, TooSoon>()
  const { project } = index
  const topRules = ({ items }: { items: readonly Row[] }) =>
    items
      .flatMap((row) => (row.kind === 'section' ? (row.off ? [] : row.items) : [row]))
      .filter((row): row is Rule => row.kind === 'rule' && !row.off)
  const isTaken = (id: Id) =>
    [project.sharedRules, ...project.scenes.map(({ rules }) => rules)].some(({ items }) =>
      [...everyRule(items)].some((rule) =>
        rule.do.some(
          ({ act, off, with: { value } }) =>
            act === 'value.take' && !off && isValueRef(value) && value.value === id,
        ),
      ),
    )
  for (const scene of project.scenes) {
    const shared = scene.useSharedRules ? topRules(project.sharedRules) : []
    const list = [...shared, ...topRules(scene.rules)]
    const own = topRules(scene.rules)
    list.forEach((rule, at) => {
      const conditions = rule.when.flatMap((each) => (isAnyOf(each) || !each.off ? [each] : []))
      const tests = conditions.map((each) => {
        if (isAnyOf(each) || each.test !== 'value.compare') return null
        const { left, right } = each.with
        const id =
          typeof left === 'object' && left && 'f' in left ? /^\[(v_[\w-]+)\]$/.exec(left.f)?.[1] : undefined
        const def = id === undefined ? undefined : index.values.get(id)?.def
        const compare = COMPARE[String(held(each, 'op'))]
        if (!def || typeof def.start !== 'number' || typeof right !== 'number' || !compare) return null
        return { def, now: def.start, holds: (n: number) => compare(n, right) }
      })
      if (out.has(rule.id) || tests.length === 0 || rule.otherwise) return
      // All of it has to be true from the beginning, as far as anyone can tell.
      if (!tests.every((test) => test?.holds(test.now))) return
      for (const test of tests) {
        if (!test) continue
        const { def, holds } = test
        const sets = list.flatMap((other, i) => {
          const [first, ...others] = other.when
          if (!first || others.length > 0 || isAnyOf(first) || first.off || first.test !== 'scene.starts')
            return []
          return other.do.flatMap(({ act, off, with: { value, to } }) =>
            act === 'value.set' &&
            !off &&
            isValueRef(value) &&
            value.value === def.id &&
            typeof to === 'number'
              ? [{ at: i, to, rule: other }]
              : [],
          )
        })
        if (sets.some((set) => set.at < at)) continue
        const later = sets.find((set) => !holds(set.to))
        const start = later?.to ?? usual(def.name)
        if (!later && (!isTaken(def.id) || holds(start))) continue
        const number = later && own.includes(later.rule) ? later.rule : null
        const which = number ? `Rule ${numberOf(scene.rules.items, number.id)}` : 'A later rule'
        out.set(rule.id, {
          words: `${def.name} starts at ${def.start}, so this is true as soon as the game starts.${
            later
              ? ` ${which} sets it to ${later.to}, but rules run from top to bottom, so that comes too late.`
              : ''
          }`,
          ...{ value: def.id, name: def.name, start },
        })
        return
      }
    })
  }
  return out
}
const numberOf = (rows: readonly Row[], id: Id): number => numbersIn(rows).get(id) ?? 0

export type RuleState = 'off' | 'unfinished' | 'fired'
export interface Filter {
  /** All of these. */
  about: readonly { id: Id; changes: boolean }[]
  states: readonly RuleState[]
  words: string
}
export const NO_FILTER: Filter = { about: [], states: [], words: '' }
export const isFiltering = ({ about, states, words }: Filter): boolean =>
  about.length > 0 || states.length > 0 || words.trim() !== ''

export interface FilterFacts {
  index: ProjectIndex
  /** Everything a rule says. */
  textOf(rule: Rule): string
  isUnfinished(rule: Rule): boolean
  hasFired(rule: Rule): boolean
}
export function passes(
  filter: Filter,
  rule: Rule,
  sectionName: string,
  sectionOff: boolean,
  facts: FilterFacts,
): boolean {
  for (const { id, changes } of filter.about) {
    const touch = touchOf(facts.index, rule, id)
    if (touch === null || (changes && touch === 'looks')) return false
  }
  for (const state of filter.states) {
    if (state === 'off' && !rule.off && !sectionOff) return false
    if (state === 'unfinished' && !facts.isUnfinished(rule)) return false
    if (state === 'fired' && !facts.hasFired(rule)) return false
  }
  const words = filter.words.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const all = `${facts.textOf(rule)} ${sectionName}`.toLowerCase()
  return words.every((word) => all.includes(word))
}

/** Findings of one level for each rule. Lists that say the same are the same object, so that rows are not redrawn. */
export function createFindingLists(): (findings: readonly Finding[]) => ReadonlyMap<Id, readonly Finding[]> {
  let last = new Map<Id, readonly Finding[]>()
  let lastFrom: readonly Finding[] | null = null
  return (findings) => {
    if (findings === lastFrom) return last
    lastFrom = findings
    const next = new Map<Id, Finding[]>()
    for (const finding of findings) {
      if (finding.rule) next.set(finding.rule, [...(next.get(finding.rule) ?? []), finding])
    }
    const say = (list: readonly Finding[] | undefined) =>
      list?.map(({ level, code, message, step }) => `${level} ${code} ${step} ${message}`).join('\n')
    last = new Map(
      [...next].map(([id, list]) => [id, say(last.get(id)) === say(list) ? (last.get(id) ?? list) : list]),
    )
    return last
  }
}
export const isRule = (row: Row): row is Rule => row.kind === 'rule'

/** What the checks of the model do not look for: questions and answers that do not meet. Spec 04 section 4.9. */
export function talkProblems(index: ProjectIndex): ReadonlyMap<Id, string> {
  const out = new Map<Id, string>()
  const { sharedRules, scenes } = index.project
  const rules = [sharedRules, ...scenes.map(({ rules }) => rules)].flatMap(({ items }) => [
    ...everyRule(items),
  ])
  const choices = (act: Action) =>
    JSON.stringify([1, 2, 3, 4].map((n) => act.with[`choice${n}`] ?? '').filter((each) => each !== ''))
  const asked = new Map<string, string>()
  for (const rule of rules) {
    for (const act of rule.do) {
      const { name } = act.with
      if (act.act !== 'speech.ask' || typeof name !== 'string' || name === '') continue
      const first = asked.get(name)
      if (first === undefined) asked.set(name, choices(act))
      else if (first !== choices(act))
        out.set(rule.id, `Another question is called ${name} too, but its choices are different.`)
    }
  }
  for (const rule of rules) {
    for (const each of conditionsOf(rule)) {
      const { name, choice = 1 } = each.with
      if (each.test !== 'speech.answered' || each.off || typeof name !== 'string' || name === '') continue
      const known = asked.get(name)
      if (known === undefined) out.set(rule.id, `No question is called ${name}, so this never happens.`)
      else if (typeof choice === 'number' && choice > (JSON.parse(known) as unknown[]).length)
        out.set(rule.id, `${name} has no choice ${choice}, so this never happens.`)
    }
  }
  return out
}
