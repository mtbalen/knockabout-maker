// Pure changes to rules. Each gives a new rule or a new list, and leaves the old one alone.
import {
  type Action,
  type AnyOf,
  type Condition,
  type Id,
  isAnyOf,
  newId,
  type Param,
  type ProjectDoc,
  type Rule,
  type Rulebook,
  type RuleId,
  type Section,
} from '@knockabout/model'
import type { Book, Step } from './sentence.ts'
import { OPPOSITE } from './words.ts'

export type Row = Rulebook['items'][number]
export type Random = () => number

export const blankCondition = (random: Random): Condition => ({
  id: newId('step', random),
  test: null,
  with: {},
})
export const blankAction = (random: Random): Action => ({ id: newId('step', random), act: null, with: {} })
export const blankRule = (random: Random): Rule => ({
  kind: 'rule',
  id: newId('rule', random),
  when: [blankCondition(random)],
  do: [blankAction(random)],
})
/** Nothing has been chosen in it at all. */
export const isBlankStep = (step: Step): boolean =>
  ('test' in step ? step.test : step.act) === null &&
  Object.values(step.with).every((value) => value === null)

/** Nothing has been written in the whole rule yet. */
export const isEmptyRule = (rule: Rule): boolean =>
  !rule.otherwise &&
  !rule.loop &&
  (rule.rules ?? []).length === 0 &&
  rule.when.every((step) => !isAnyOf(step) && isBlankStep(step)) &&
  rule.do.every(isBlankStep)

export function bookOf(project: ProjectDoc, book: Book): Rulebook | undefined {
  return book === 'shared' ? project.sharedRules : project.scenes.find(({ id }) => id === book)?.rules
}
export function conditionsOf(rule: Rule): Condition[] {
  return rule.when.flatMap((each) => (isAnyOf(each) ? each.any.flat() : [each]))
}
export const stepsOf = (rule: Rule): Step[] => [...conditionsOf(rule), ...rule.do]
export function* everyRule(rows: readonly Row[]): Generator<Rule> {
  for (const row of rows) {
    if (row.kind === 'section') yield* everyRule(row.items)
    if (row.kind !== 'rule') continue
    yield row
    yield* everyRule(row.rules ?? [])
  }
}

/** Puts `change(row)` in the place of a row, at any depth. An empty list takes it out. Only what changes is new. */
export function changeRow(rows: readonly Row[], id: Id, change: (row: Row) => readonly Row[]): Row[] {
  return rows.flatMap((row): readonly Row[] => {
    if (row.id === id) return change(row)
    if (row.kind === 'section') {
      const items = changeRow(row.items, id, change) as Section['items']
      return [same(items, row.items) ? row : { ...row, items }]
    }
    if (row.kind === 'rule' && row.rules) {
      const rules = changeRow(row.rules, id, change) as Rule[]
      if (same(rules, row.rules)) return [row]
      const { rules: _, ...rest } = row
      return [rules.length > 0 ? { ...rest, rules } : rest]
    }
    return [row]
  })
}
const same = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((x, i) => x === b[i])

export function changeBook(project: ProjectDoc, book: Book, change: (rows: Row[]) => Row[]): ProjectDoc {
  if (book === 'shared') return { ...project, sharedRules: { items: change(project.sharedRules.items) } }
  return {
    ...project,
    scenes: project.scenes.map((scene) =>
      scene.id === book ? { ...scene, rules: { items: change(scene.rules.items) } } : scene,
    ),
  }
}

/** Where a row stands: in the Rulebook itself, or inside a section or a rule. */
export interface RowPlace {
  parent: Id | null
  index: number
}
export function placeOf(rows: readonly Row[], id: Id, parent: Id | null = null): RowPlace | null {
  for (const [index, row] of rows.entries()) {
    if (row.id === id) return { parent, index }
    const inner = row.kind === 'section' ? row.items : row.kind === 'rule' ? (row.rules ?? []) : []
    const found = placeOf(inner, id, row.id)
    if (found) return found
  }
  return null
}
export function rowsAt(rows: readonly Row[], parent: Id | null): readonly Row[] {
  if (parent === null) return rows
  const row = findRow(rows, parent)
  return row?.kind === 'section' ? row.items : row?.kind === 'rule' ? (row.rules ?? []) : []
}
export function findRow(rows: readonly Row[], id: Id): Row | undefined {
  for (const row of rows) {
    if (row.id === id) return row
    if (row.kind === 'note') continue
    const found = findRow((row.kind === 'section' ? row.items : row.rules) ?? [], id)
    if (found) return found
  }
  return undefined
}
export function insertRows(rows: readonly Row[], { parent, index }: RowPlace, added: readonly Row[]): Row[] {
  if (parent === null) return rows.toSpliced(index, 0, ...added)
  return changeRow(rows, parent, (row) => {
    if (row.kind === 'section')
      return [{ ...row, items: row.items.toSpliced(index, 0, ...(added as Rule[])) }]
    if (row.kind === 'rule')
      return [{ ...row, rules: (row.rules ?? []).toSpliced(index, 0, ...(added as Rule[])) }]
    return [row]
  })
}
/** `to` counts places as they are before the move. */
export function moveRow(rows: readonly Row[], id: Id, to: RowPlace): Row[] {
  const from = placeOf(rows, id)
  const row = findRow(rows, id)
  if (!from || !row) return [...rows]
  const index = from.parent === to.parent && from.index < to.index ? to.index - 1 : to.index
  return insertRows(
    changeRow(rows, id, () => []),
    { parent: to.parent, index },
    [row],
  )
}

// ---- Conditions and actions

export function changeStep(rule: Rule, id: Id, change: (step: Step) => Step | null): Rule {
  const one = <T extends Step>(step: T): T[] => {
    if (step.id !== id) return [step]
    const next = change(step)
    return next ? [next as T] : []
  }
  const when = rule.when.flatMap((part): (Condition | AnyOf)[] => {
    if (!isAnyOf(part)) return one(part)
    if (!part.any.flat().some((step) => step.id === id)) return [part]
    return tidyBlock({ ...part, any: part.any.map((branch) => branch.flatMap(one)) })
  })
  return { ...rule, when, do: rule.do.flatMap(one) }
}
/** A block of one branch is no choice, so its conditions stand by themselves again. */
function tidyBlock(block: AnyOf): (Condition | AnyOf)[] {
  const any = block.any.filter((branch) => branch.length > 0)
  return any.length > 1 ? [{ ...block, any }] : (any[0] ?? [])
}
export function setOff<T extends { off?: boolean }>(part: T, off: boolean): T {
  const { off: _, ...rest } = part
  return (off ? { ...rest, off: true } : rest) as T
}
export function setNot(step: Condition, not: boolean): Condition {
  const { not: _, ...rest } = step
  return not ? { ...rest, not: true } : rest
}
/** "Not" where it is allowed, and the opposite sign for comparisons. Null: it has no opposite. */
export function opposite(step: Condition, negative: boolean): Condition | null {
  if (step.test === 'value.compare') {
    const op = OPPOSITE[String(step.with.op ?? '>=')]
    return op ? { ...step, with: { ...step.with, op } } : null
  }
  if (step.test === 'pointer.isOver') return { ...step, test: 'pointer.isOverNone' }
  if (step.test === 'pointer.isOverNone') return { ...step, test: 'pointer.isOver' }
  // A moment cannot be turned round, but "is touching no" is what people mean.
  if (step.test === 'copy.touches') return { ...step, test: 'copy.isTouching', not: true }
  return negative ? setNot(step, !step.not) : null
}
export const setParam = <T extends Step>(step: T, param: string, value: Param): T => ({
  ...step,
  with: { ...step.with, [param]: value },
})

export type Spot =
  | { kind: 'step'; id: Id }
  /** A gap that is not in the document yet. `block`: a condition or "any of these" to add an "or" to. */
  /** `waits`: it opened by itself after an action, so the rule may well be finished. */
  | { kind: 'add'; side: 'when' | 'do'; block?: Id; branch?: number; waits?: boolean; id: Id }

export function addStep(rule: Rule, spot: Extract<Spot, { kind: 'add' }>, step: Step): Rule {
  if ('act' in step) return { ...rule, do: [...rule.do, step] }
  if (spot.block === undefined) return { ...rule, when: [...rule.when, step] }
  const when = rule.when.map((part): Condition | AnyOf => {
    if (part.id !== spot.block) return part
    // The first "or…" beside a condition makes the block.
    if (!isAnyOf(part)) return { id: `${step.id}_any`, any: [[part], [step]] }
    const branch = spot.branch ?? part.any.length
    return branch >= part.any.length
      ? { ...part, any: [...part.any, [step]] }
      : { ...part, any: part.any.map((all, i) => (i === branch ? [...all, step] : all)) }
  })
  return { ...rule, when }
}
export function moveStep(rule: Rule, id: Id, by: -1 | 1): Rule {
  const swap = <T extends { id: Id }>(list: readonly T[]): T[] | null => {
    const at = list.findIndex((each) => each.id === id)
    const to = at + by
    if (at < 0 || to < 0 || to >= list.length) return null
    return list.with(at, list[to] as T).with(to, list[at] as T)
  }
  const acts = swap(rule.do)
  if (acts) return { ...rule, do: acts }
  const whens = swap(rule.when)
  if (whens) return { ...rule, when: whens }
  return {
    ...rule,
    when: rule.when.map((part) =>
      isAnyOf(part) ? { ...part, any: part.any.map((all) => swap(all) ?? all) } : part,
    ),
  }
}

// ---- Fresh copies

/** The same rows with new ids, for duplicates and pasting. */
export function renewRows(rows: readonly Row[], random: Random): Row[] {
  return rows.map((row): Row => {
    if (row.kind === 'note') return { ...row, id: newId('rule', random) }
    if (row.kind === 'section')
      return { ...row, id: newId('rule', random), items: renewRows(row.items, random) as Section['items'] }
    return renewRule(row, random)
  })
}
function renewRule(rule: Rule, random: Random): Rule {
  return {
    ...rule,
    id: newId('rule', random),
    when: rule.when.map((part) =>
      isAnyOf(part)
        ? {
            ...part,
            id: newId('step', random),
            any: part.any.map((all) => all.map((each) => renewStep(each, random))),
          }
        : renewStep(part, random),
    ),
    do: rule.do.map((each) => renewStep(each, random)),
    ...(rule.rules ? { rules: rule.rules.map((inner) => renewRule(inner, random)) } : {}),
  }
}
export const renewStep = <T extends Step>(step: T, random: Random): T => ({
  ...step,
  id: newId('step', random),
})

/** Numbers of the top rules, as the maker sees them. Nested rules have none. */
export function numbersIn(rows: readonly Row[]): Map<RuleId, number> {
  const out = new Map<RuleId, number>()
  const visit = (list: readonly Row[]) => {
    for (const row of list) {
      if (row.kind === 'section') visit(row.items)
      if (row.kind === 'rule') out.set(row.id, out.size + 1)
    }
  }
  visit(rows)
  return out
}
/** A rule by id, with the Rulebook it is in and the top rule it belongs to. */
export function locate(project: ProjectDoc, id: RuleId): { book: Book; rule: Rule; top: Rule } | null {
  const books: Book[] = ['shared', ...project.scenes.map((scene) => scene.id)]
  for (const book of books) {
    const rows = (bookOf(project, book)?.items ?? []).flatMap((row) =>
      row.kind === 'section' ? row.items : [row],
    )
    for (const row of rows) {
      if (row.kind !== 'rule') continue
      for (const rule of everyRule([row])) if (rule.id === id) return { book, rule, top: row }
    }
  }
  return null
}

/** Puts a rule and the "otherwise" after it inside "for each Crab", so that it is decided for each: 04 section 4.7. */
export function decideForEach(
  rows: readonly Row[],
  otherwise: RuleId,
  of: { ref: string },
  random: Random,
): Row[] {
  const place = placeOf(rows, otherwise)
  if (!place || place.index === 0) return [...rows]
  const pair = rowsAt(rows, place.parent).slice(place.index - 1, place.index + 1) as [Rule, Rule]
  const wrapped: Rule = {
    kind: 'rule',
    id: newId('rule', random),
    when: [],
    loop: { kind: 'each', of: { ref: of.ref } },
    do: [],
    rules: pair,
  }
  return changeRow(
    changeRow(rows, otherwise, () => []),
    pair[0].id,
    () => [wrapped],
  )
}
