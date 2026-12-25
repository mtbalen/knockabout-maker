import { ACTION_BY_ID, type CatalogueEntry, CONDITION_BY_ID } from '../catalogue/index.ts'
import type { Id, Param, ProjectDoc, Rule, RuleId, ThingId, ThingRef, ValueRef } from '../document.ts'
import { isGroupId, isThingId } from '../ids.ts'
import { indexProject, lookFor, type ProjectIndex, thingsIn } from '../project-index.ts'
import { onlyOne } from './only-one.ts'
import { isAnyOf, type PickWord, planRule, type RulePlan } from './slots.ts'
import { valueStatement } from './statement.ts'
import { findRule } from './walk.ts'

export interface MentionInfo {
  /** Condition or action id, and gap. For the rule's own loop: the rule id and ''. */
  at: { step: Id; param: string }
  ref: ThingRef
  /** 'only': there can be just one Copy, so the plain name is enough. It wins over all words but 'other' and 'new'. */
  word: PickWord | 'only'
  because: Id[]
}
export interface ActionInfo {
  act: Id
  /** Empty means "once". Things of which there can be only one are left out. */
  runsPer: ThingRef[]
  /** Where its juice lands, if it has any. */
  juiceOn?: ThingRef | 'screen'
}
/** A step about a yes/no Value that reads as a statement: "Supper is not over", "mark that Supper is over". */
export interface StatementInfo {
  step: Id
  /** The template: '[value]' or 'mark that [value]'. */
  sentence: string
  /** What goes in it. If the Value belongs to a Copy, its Thing's word goes first: "those Crabs" + "is asleep". */
  text: string
  value: ValueRef
  yes: boolean
}
/** A Look mentioned by a step. */
export interface LookInfo {
  step: Id
  name: string
  /** For a Group: each Copy uses its own Thing's Look of this name. These are the Things that have one. */
  matches?: ThingId[]
}
export interface RuleExplanation {
  mentions: MentionInfo[]
  actions: ActionInfo[]
  looks: LookInfo[]
  statements: StatementInfo[]
}

const conditionsIn = (rule: Rule) => rule.when.flatMap((step) => (isAnyOf(step) ? step.any.flat() : [step]))

function looksIn(index: ProjectIndex, rule: Rule): LookInfo[] {
  const out: LookInfo[] = []
  const add = (step: Id, entry: CatalogueEntry | undefined, { who, look }: Record<string, Param>) => {
    const name = typeof look === 'string' ? index.looks.get(look)?.look.name : undefined
    if (entry?.params.look?.kind !== 'look' || typeof look !== 'string' || name === undefined) return
    const group =
      typeof who === 'object' && who !== null && 'ref' in who && isGroupId(who.ref) ? who.ref : null
    const members = group ? thingsIn(index, group).filter((thing) => lookFor(index, thing.id, look)) : []
    out.push({ step, name, ...(group ? { matches: members.map((thing) => thing.id) } : {}) })
  }
  for (const { id, test, with: params } of conditionsIn(rule))
    add(id, CONDITION_BY_ID.get(test ?? ''), params)
  for (const { id, act, with: params } of rule.do) add(id, ACTION_BY_ID.get(act ?? ''), params)
  return out
}
function statementsIn(index: ProjectIndex, rule: Rule): StatementInfo[] {
  const conditions = conditionsIn(rule)
  const out: StatementInfo[] = []
  const add = (
    step: Id,
    entry: CatalogueEntry | undefined,
    value: Param | undefined,
    yes: Param | undefined,
  ) => {
    if (!entry?.statement || typeof value !== 'object' || value === null || !('value' in value)) return
    const def = index.values.get(value.value)?.def
    if (def?.type !== 'yesNo' || typeof yes !== 'boolean') return
    out.push({ step, sentence: entry.statement, text: valueStatement(def.name, yes), value, yes })
  }
  for (const { id, test, with: params, not } of conditions) {
    add(id, CONDITION_BY_ID.get(test ?? ''), params.value, not !== true)
  }
  for (const { id, act, with: params } of rule.do)
    add(id, ACTION_BY_ID.get(act ?? ''), params.value, params.to)
  return out
}

function planOf(plan: RulePlan, id: RuleId): RulePlan | undefined {
  if (plan.id === id) return plan
  for (const inner of plan.nested.values()) {
    const found = planOf(inner, id)
    if (found) return found
  }
  return undefined
}

/** Which Copies each word of a rule means, for the editor. Pass an index if you have one. An unknown id gives nothing. */
export function explainRule(project: ProjectDoc, ruleId: RuleId, index?: ProjectIndex): RuleExplanation {
  const place = findRule(project, ruleId)
  const known = index ?? indexProject(project)
  const plan = place && planOf(planRule(known, place.top), ruleId)
  if (!plan) return { mentions: [], actions: [], looks: [], statements: [] }
  const single = ({ ref, as }: ThingRef) => !as && isThingId(ref) && onlyOne(known, ref, place.book)
  const mentions: MentionInfo[] = []
  const actions: ActionInfo[] = []
  if (plan.loop) {
    const { ref, word, because } = plan.loop
    mentions.push({ at: { step: plan.id, param: '' }, ref, word: single(ref) ? 'only' : word, because })
  }
  for (const step of plan.steps.values()) {
    for (const { param, ref, word, because } of step.mentions) {
      mentions.push({ at: { step: step.id, param }, ref, word: single(ref) ? 'only' : word, because })
    }
    if (step.entry.side !== 'do') continue
    const info: ActionInfo = {
      act: step.id,
      runsPer: step.runsPer.map((m) => m.ref).filter((ref) => !single(ref)),
    }
    if (step.juiceOn === 'new') {
      const [ref] = (step.makes ?? '').split('~')
      if (ref) info.juiceOn = { ref, as: 'new' }
    } else if (step.juiceOn) info.juiceOn = step.juiceOn === 'screen' ? 'screen' : step.juiceOn.ref
    actions.push(info)
  }
  return { mentions, actions, looks: looksIn(known, place.rule), statements: statementsIn(known, place.rule) }
}
