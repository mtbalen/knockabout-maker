// "When the scene starts, make Sign read Score & [Score]" writes the Score once, and then it never changes. Finds such
// lines, and writes them so that they are kept up to date.
import {
  type Action,
  type Condition,
  formulaNames,
  type Id,
  isAnyOf,
  newId,
  type ProjectIndex,
  parseFormula,
  type Rule,
  type RuleId,
  thingsIn,
} from '@knockabout/model'
import { copiesName, GAME_NAMES, pluralName } from './names.ts'
import { touchesOf } from './overview.ts'
import { changeRow, insertRows, placeOf, type Random, type Row, rowsAt } from './rule-edits.ts'
import { entryOf, isThingRef, isValueRef } from './sentence.ts'
import { listWords } from './words.ts'

/** A rule with those it is nested in, the outermost first. */
type Chain = readonly Rule[]
export interface WrittenOnce {
  rule: RuleId
  words: string
}

const ENDING = /^(?:game\.|scene\.(?:go|next|restart)$)/
/** "When Score is at least 10, only when it starts" is the news of a moment, and tells how things were then. */
const NEWS = /^(?:value\.|copy\.noneLeft$)/
const MOVING = /^(?:x|y|speed|speedX|speedY|height|age)$/

const isOn = ({ off }: { off?: boolean }) => !off
const atStart = (chain: Chain) =>
  chain.some(({ when }) => when.some((each) => !isAnyOf(each) && !each.off && each.test === 'scene.starts'))
/** All that has to be true, besides the start of the scene. Null: it is not as simple as that. */
function whileTrue(chain: Chain): Condition[] | null {
  const out: Condition[] = []
  for (const { when, loop, otherwise, pace } of chain) {
    if (loop || otherwise || pace?.kind === 'atMostEvery') return null
    for (const each of when.filter(isOn)) {
      if (isAnyOf(each)) return null
      if (each.test === 'scene.starts') continue
      // Another moment, or luck, which would be tried again and again.
      if (entryOf(each)?.kind !== 'ongoing' || each.test === 'random.chance') return null
      out.push(each)
    }
  }
  return out
}
function runsOnce(chain: Chain): boolean {
  const all = whileTrue(chain)
  if (!all || chain.some((rule) => rule.do.some(({ act, off }) => !off && act && ENDING.test(act))))
    return false
  return (
    atStart(chain) || (chain.some(({ pace }) => pace) && !all.some(({ test }) => test && NEWS.test(test)))
  )
}

function chainsOf(rows: readonly Row[], above: Chain = []): Chain[] {
  return rows.flatMap((row): Chain[] => {
    if (row.kind === 'note' || row.off) return []
    if (row.kind === 'section') return chainsOf(row.items)
    const chain = [...above, row]
    return [chain, ...chainsOf(row.rules ?? [], chain)]
  })
}

/** Lines that write a number once which goes on changing, by the id of the action. */
export function writtenOnce(index: ProjectIndex): ReadonlyMap<Id, WrittenOnce> {
  const out = new Map<Id, WrittenOnce>()
  const { sharedRules, scenes } = index.project
  for (const scene of scenes) {
    const chains = chainsOf([...(scene.useSharedRules ? sharedRules.items : []), ...scene.rules.items])
    const candidates = chains.filter(runsOnce)
    if (candidates.length === 0) continue
    const here = new Set<string>(scene.copies.map(({ thing }) => thing))
    const members = (ref: string) => [...thingsIn(index, ref)].map(({ id }) => id)
    for (const [rule] of chains)
      for (const [ref, how] of touchesOf(rule as Rule))
        if (how === 'makes') for (const id of members(ref)) here.add(id)
    // What happens in this scene after its start.
    const later = chains.filter(
      (chain) =>
        !atStart(chain) &&
        chain.every(({ when }) =>
          when.every(
            (each) =>
              isAnyOf(each) ||
              each.off ||
              each.test === 'copy.noneLeft' ||
              Object.values(each.with).every(
                (value) => !isThingRef(value) || members(value.ref).some((id) => here.has(id)),
              ),
          ),
        ),
    )
    /** Values, and Things whose number changes, with the rules that change them. */
    const changed = new Map<string, Set<RuleId>>()
    /** Written again by another rule: then someone has thought of it. */
    const written = new Map<string, Set<RuleId>>()
    const note = (by: Map<string, Set<RuleId>>, ids: readonly string[], rule: RuleId) => {
      for (const id of ids) by.set(id, (by.get(id) ?? new Set()).add(rule))
    }
    for (const rule of later.map((chain) => chain.at(-1) as Rule)) {
      for (const { act, with: params } of rule.do.filter(isOn)) {
        if (act?.startsWith('value.') && isValueRef(params.value))
          note(changed, [params.value.value], rule.id)
        if (act === 'copy.remove' && isThingRef(params.who)) note(changed, members(params.who.ref), rule.id)
        if (act && isMaking(act) && typeof params.thing === 'string')
          note(changed, members(params.thing), rule.id)
        if (act === 'text.set' && isThingRef(params.who)) note(written, members(params.who.ref), rule.id)
      }
    }
    for (const chain of candidates) {
      const rule = chain.at(-1) as Rule
      // What this rule does itself comes with a new text.
      const byOthers = (by: Map<string, Set<RuleId>>) => (id: string) =>
        [...(by.get(id) ?? [])].some((other) => other !== rule.id)
      for (const step of rule.do.filter(isOn)) {
        const { who, text } = step.with
        if (step.act !== 'text.set' || !isThingRef(who) || who.as) continue
        if (typeof text !== 'object' || text === null || !('f' in text)) continue
        if (members(who.ref).some(byOthers(written))) continue
        const names = changingIn(index, text.f, byOthers(changed))
        const name = copiesName(index, who.ref)
        if (names.length === 0 || !name) continue
        out.set(step.id, {
          rule: rule.id,
          words: `This is written only once, so ${name} will not change when ${together(names)}.`,
        })
      }
    }
  }
  return out
}
const isMaking = (act: string) => entryOf({ id: 'x_any', act, with: {} })?.makes !== undefined

/** "Score does", "Score and Lives do" */
const together = (said: readonly string[]) =>
  said.length > 1 && said.every((each) => each.endsWith(' does'))
    ? `${listWords(said.map((each) => each.replace(/ does$/, '')))} do`
    : listWords(said)
/** What changes while the scene is played, of all that a text names. */
function changingIn(index: ProjectIndex, formula: string, isChanged: (id: string) => boolean): string[] {
  const parsed = parseFormula(formula)
  // A number drawn by chance would be drawn again 60 times a second.
  if (!parsed.ok || /\brandom(?:Whole)?\(/.test(formula)) return []
  const names = formulaNames(parsed.tree)
  if (names.some(({ as, id }) => as || id === 'loop')) return []
  const said = names.flatMap(({ id, path: [first] }): string[] => {
    const value = id.startsWith('v_') ? id : first?.startsWith('v_') ? first : null
    if (value) return isChanged(value) ? [`${index.values.get(value)?.def.name} does`] : []
    const game = GAME_NAMES.find(([key]) => key === `${id}.${first}`)
    if (game) return /^(?:scene\.time|pointer\.)/.test(game[0]) ? [`the ${game[1]} does`] : []
    const name = copiesName(index, id) ?? ''
    if (first === undefined)
      return [...thingsIn(index, id)].some((thing) => isChanged(thing.id))
        ? [`the number of ${pluralName(index, id)} does`]
        : []
    return MOVING.test(first) && name ? [`${name} moves`] : []
  })
  return [...new Set(said.filter(Boolean))]
}

/** The line in a rule that goes on running: the rule itself if it does nothing else, or a new one beside it. */
export function keepUpToDate(
  rows: readonly Row[],
  ruleId: RuleId,
  stepId: Id,
  random: Random,
): { rows: Row[]; rule: RuleId } | null {
  const chain = chainsOf(rows).find((each) => each.at(-1)?.id === ruleId)
  const [top] = chain ?? []
  const rule = chain?.at(-1)
  const step = rule?.do.find(({ id }) => id === stepId)
  const all = chain && whileTrue(chain)
  if (!chain || !top || !rule || !step || !all) return null
  const { juice: _, ...line } = step
  const when: Condition[] =
    all.length > 0 ? [...all] : [{ id: newId('step', random), test: 'always', with: {} }]
  if (rule.do.length === 1 && !rule.rules?.length && chain.length === 1) {
    const { pace: _, ...rest } = rule
    return {
      rows: changeRow(rows, ruleId, () => [{ ...rest, when, do: [line] }]),
      rule: ruleId,
    }
  }
  const made: Rule = {
    ...{ kind: 'rule', id: newId('rule', random), do: [line as Action] },
    // The rule it leaves keeps its own conditions.
    when: when.map((each) => ({ ...each, id: newId('step', random) })),
  }
  const place = placeOf(rows, top.id)
  if (!place) return null
  // An "otherwise" belongs to the rule right above it.
  const next = rowsAt(rows, place.parent)[place.index + 1]
  const index = next?.kind === 'rule' && next.otherwise ? place.index : place.index + 1
  let without = changeRow(rows, ruleId, (row) => [
    { ...(row as Rule), do: (row as Rule).do.filter(({ id }) => id !== stepId) },
  ])
  // Rules that have nothing left to do go.
  for (const { id } of [...chain].reverse()) {
    without = changeRow(without, id, (row) =>
      row.kind === 'rule' && row.do.length === 0 && !row.rules?.length ? [] : [row],
    )
  }
  const isGone = placeOf(without, top.id) === null
  return {
    rows: insertRows(without, { parent: place.parent, index: isGone ? place.index : index }, [made]),
    rule: made.id,
  }
}
