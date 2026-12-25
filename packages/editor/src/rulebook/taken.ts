// "Crab touches Star: remove Star" above "Crab touches Star: end the game". What a rule removes is gone at once for every
// rule below it (02 section 5), so the second one never happens. Finds such rules, and puts them right.
import {
  type Condition,
  type Id,
  isAnyOf,
  type Param,
  type Params,
  type ProjectIndex,
  type Rule,
  type RuleId,
  thingsIn,
} from '@knockabout/model'
import { oneName } from './names.ts'
import { changeRow, moveRow, numbersIn, placeOf, type Row, rowsAt } from './rule-edits.ts'
import { isThingRef, isValueRef } from './sentence.ts'

export interface Taken {
  /** The rule that never happens. */
  rule: RuleId
  /** The one above it that removes what it needs. */
  by: RuleId
  /** What is removed, as the lower rule calls it. */
  ref: string
  /** Putting it above the other makes both happen. */
  canMove: boolean
  /** Both have the same When, so one rule can do it all. */
  canJoin: boolean
}

/** Known once for the whole step, so no rule in between changes them. */
const STEADY = /^(?:copy\.(?:touches|isTouching|stopsTouching|lands)$|input\.|pointer\.)/
/** Actions that change nothing a condition asks about, except by removing. */
const HARMLESS = /^(?:sound|music|speech|text|camera|juice|game|scene)\.|^copy\.remove$/
/** Luck is tried anew, and when the nearest is gone, another one is the nearest. */
const AGAIN = /^(?:random\.chance|pick\.nearest)$/
/** True because there is nobody. */
const NOBODY = /^(?:copy\.noneLeft|pointer\.isOverNone)$/
/** Which of the two is first makes no difference. */
const EITHER = /^copy\.(?:touches|isTouching|stopsTouching|isNear)$/

const isOn = ({ off }: { off?: boolean }) => !off
/** All that has to be true. Null: there is an "any of" in it. */
function testsOf(rule: Rule): Condition[] | null {
  const on = rule.when.filter(isOn)
  return on.some(isAnyOf) ? null : (on as Condition[])
}
const nothingBut = (index: ProjectIndex, some: string, all: string) => {
  const inside = new Set(thingsIn(index, all).map(({ id }) => id))
  const things = thingsIn(index, some)
  return things.length > 0 && things.every(({ id }) => inside.has(id))
}
const meet = (index: ProjectIndex, a: string, b: string) => {
  const others = new Set(thingsIn(index, b).map(({ id }) => id))
  return thingsIn(index, a).some(({ id }) => others.has(id))
}
const sameParam = (index: ProjectIndex, narrow: Param | undefined, wide: Param | undefined) =>
  isThingRef(narrow) && isThingRef(wide)
    ? narrow.as === wide.as && nothingBut(index, narrow.ref, wide.ref)
    : JSON.stringify(narrow ?? null) === JSON.stringify(wide ?? null)
const sameParams = (index: ProjectIndex, narrow: Params, wide: Params) =>
  [...new Set([...Object.keys(narrow), ...Object.keys(wide)])].every((key) =>
    sameParam(index, narrow[key], wide[key]),
  )
/** Whenever `narrow` is true, `wide` is as well, for the same Copies. */
function implies(index: ProjectIndex, narrow: Condition, wide: Condition, isAlone: boolean): boolean {
  if (!narrow.not !== !wide.not) return false
  // "None" of fewer things says less, not more.
  if (narrow.not && JSON.stringify(narrow.with) !== JSON.stringify(wide.with)) return false
  const isSame = narrow.test === wide.test
  const isMoment = narrow.test === 'copy.touches' && wide.test === 'copy.isTouching'
  // Whoever is touching began to, and was removed then.
  const isLater = isAlone && narrow.test === 'copy.isTouching' && wide.test === 'copy.touches'
  if (!isSame && (narrow.not || !(isMoment || isLater))) return false
  if (sameParams(index, narrow.with, wide.with)) return true
  const { a, b } = narrow.with
  const hasOther = [a, b].some((who) => isThingRef(who) && who.as)
  if (!narrow.test || !EITHER.test(narrow.test) || hasOther || a === undefined || b === undefined)
    return false
  return sameParams(index, { ...narrow.with, a: b, b: a }, wide.with)
}

/** What `first` takes from `rule`, which stands below it. Null: nothing, or not always. */
function takes(index: ProjectIndex, first: Rule, between: readonly Rule[], rule: Rule): string | null {
  if (first.pace || first.otherwise || rule.otherwise) return null
  const wide = testsOf(first)
  if (!wide) return null
  const narrow = rule.when.filter(isOn).filter((each): each is Condition => !isAnyOf(each))
  const pairs = wide.map((each) => ({
    wide: each,
    narrow: narrow.find((other) => implies(index, other, each, wide.length === 1)),
  }))
  if (pairs.some(({ narrow: found }) => !found)) return null
  // "There is no Star left" may come true through what is removed.
  if (wide.some(({ test, not }) => !test || not || AGAIN.test(test) || NOBODY.test(test))) return null
  // "For each Gull" goes through nobody, unless one was picked.
  const { loop } = first
  if (
    loop &&
    !(loop.kind === 'each' && !loop.of.as && wide.some((each) => refsOf(each).includes(loop.of.ref)))
  )
    return null
  const isSteady = wide.every(({ test }) => STEADY.test(test ?? ''))
  if (!isSteady && !between.every(isHarmless)) return null
  for (const { act, off, with: params } of first.do) {
    const { who } = params
    if (off || act !== 'copy.remove' || !isThingRef(who) || who.as) continue
    const isAbout = (each: Condition) => refsOf(each).some((ref) => meet(index, ref, who.ref))
    const isPicked = wide.some(isAbout)
    // One that is picked goes alone. If none is, all of them go.
    const asking = isPicked
      ? pairs.flatMap((pair) => (pair.narrow && isAbout(pair.wide) ? [pair.narrow] : []))
      : narrow
    for (const each of asking) {
      if (each.not || NOBODY.test(each.test ?? '')) continue
      const ref = refsOf(each).find((id) => nothingBut(index, id, who.ref))
      if (ref) return ref
    }
  }
  return null
}
/** The Things and Groups that a condition picks from, "Star's Health" too. `count([Star])` picks nobody. */
const refsOf = ({ with: params }: Condition): string[] =>
  Object.values(params).flatMap((value): string[] => {
    if (isThingRef(value)) return value.as === 'new' ? [] : [value.ref]
    if (isValueRef(value)) return value.of && value.of.as !== 'new' ? [value.of.ref] : []
    if (typeof value !== 'object' || value === null || !('f' in value)) return []
    return [...value.f.matchAll(/\[([tg]_[\w-]+)\./g)].map(([, id = '']) => id)
  })
const isHarmless = (rule: Rule): boolean =>
  rule.do.every(({ act, off }) => off || !act || HARMLESS.test(act)) && (rule.rules ?? []).every(isHarmless)

/** Rules that stand in the same place, in the order in which they run: sections make no difference. */
function* lists(rows: readonly Row[]): Generator<Rule[]> {
  const here = rows.flatMap((row): Rule[] =>
    row.kind === 'section'
      ? row.off
        ? []
        : row.items.filter((each) => each.kind === 'rule')
      : row.kind === 'rule'
        ? [row]
        : [],
  )
  yield here
  for (const rule of here) if (!rule.off) yield* lists(rule.rules ?? [])
}

/** The rules of a Rulebook that never happen, because of one above. `skips`: is it passed over in Play? */
export function takenFirst(
  index: ProjectIndex,
  rows: readonly Row[],
  skips: (rule: RuleId) => boolean,
): ReadonlyMap<RuleId, Taken> {
  const out = new Map<RuleId, Taken>()
  for (const list of lists(rows)) {
    for (const [at, rule] of list.entries()) {
      if (rule.off || skips(rule.id)) continue
      for (const [i, first] of list.slice(0, at).entries()) {
        if (first.off || skips(first.id)) continue
        const ref = takes(index, first, list.slice(i + 1, at).filter(isOn), rule)
        if (!ref) continue
        // An "otherwise" belongs to the rule before it.
        const isAlone = !list[at + 1]?.otherwise
        out.set(rule.id, {
          ...{ rule: rule.id, by: first.id, ref },
          canMove: isAlone && takes(index, rule, [], first) === null,
          canJoin: isAlone && isSameWhen(index, first, rule),
        })
        break
      }
    }
  }
  return out
}
function isSameWhen(index: ProjectIndex, first: Rule, rule: Rule): boolean {
  if (first.loop || rule.loop || rule.pace || rule.note || (rule.rules ?? []).length > 0) return false
  const [a, b] = [first.when, rule.when]
  if ([...a, ...b].some((each) => isAnyOf(each) || each.off) || a.length !== b.length) return false
  const all = (some: Rule['when'], others: Rule['when']) =>
    (some as Condition[]).every((each) =>
      (others as Condition[]).some((other) => each.test === other.test && implies(index, each, other, false)),
    )
  return all(a, b) && all(b, a)
}

/** "Rule 1", or what an inner rule is called, which has no number. */
export const nameOfTaker = (rows: readonly Row[], { by }: Taken): string => {
  const number = numbersIn(rows).get(by)
  return number === undefined ? 'the inner rule above' : `Rule ${number}`
}
const capital = (text: string) => text.replace(/^\p{L}/u, (letter) => letter.toUpperCase())
export const takenWords = (index: ProjectIndex, rows: readonly Row[], taken: Taken): string =>
  `${capital(nameOfTaker(rows, taken))} removes the ${oneName(index, taken.ref)} first, so this never happens.`
/** For Play: it was seen to happen. */
export const tookWords = (index: ProjectIndex, rows: readonly Row[], taken: Taken, isNow: boolean): string =>
  `${capital(nameOfTaker(rows, taken))} ${isNow ? 'had just removed' : 'removed'} the ${oneName(index, taken.ref)}${isNow ? '' : ' first'}.`

/** Puts the rule right above the one that takes from it. */
export function putBefore(rows: readonly Row[], { rule, by }: Taken): Row[] | null {
  const to = placeOf(rows, by)
  return to && moveRow(rows, rule, to)
}
/** Puts what it does into the other rule, before anything is removed there. */
export function joinRules(rows: readonly Row[], { rule, by }: Taken): Row[] | null {
  const from = placeOf(rows, rule)
  const row = from && rowsAt(rows, from.parent)[from.index]
  if (row?.kind !== 'rule') return null
  return changeRow(
    changeRow(rows, rule, () => []),
    by as Id,
    (first) => {
      if (first.kind !== 'rule') return [first]
      const at = first.do.findIndex(({ act, off }) => act === 'copy.remove' && !off)
      return [{ ...first, do: first.do.toSpliced(at < 0 ? first.do.length : at, 0, ...row.do) }]
    },
  )
}
