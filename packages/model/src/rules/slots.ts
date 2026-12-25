// Which Copies each mention in a rule stands for. Spec 02 section 6, "Finding a slot". This is static: it needs
// the rule, not a running game, because whether a slot has been narrowed never depends on what happens in play.
import { ACTION_BY_ID, type CatalogueEntry, CONDITION_BY_ID } from '../catalogue/index.ts'
import type {
  Action,
  AnyOf,
  Condition,
  Expr,
  Id,
  Param,
  Rule,
  RuleId,
  ThingId,
  ThingRef,
} from '../document.ts'
import { formulaMentions, pickedMentions } from '../formula/check.ts'
import { parseFormula } from '../formula/parse.ts'
import type { FormulaNode } from '../formula/types.ts'
import { isGroupId, isThingId } from '../ids.ts'
import { isMember } from '../lookups.ts'
import type { ProjectIndex } from '../project-index.ts'

/** 't_crab', 't_crab~other', 'g_baddies~new' */
export type SlotKey = string
export const slotKey = (ref: ThingRef): SlotKey => (ref.as ? `${ref.ref}~${ref.as}` : ref.ref)

export type PickWord = 'those' | 'every' | 'other' | 'new' | 'first' | 'nearest'
export type MentionUse = 'condition' | 'subject' | 'formula' | 'target' | 'loop' | 'juice'
interface RawMention {
  param: string
  ref: ThingRef
  use: MentionUse
}
export interface Mention extends RawMention {
  /** The gap: a key of the step's "with". '' for a rule's loop, 'juice' for the "on" of juice. */
  param: string
  /** The slot that answers it before this step runs. Null: nothing has narrowed it, so it means every living Copy. */
  slot: SlotKey | null
  /** Found through a Group's slot: only its Copies of this Thing count. */
  only?: ThingId
  word: PickWord
  /** Conditions and actions that narrowed it, or the rule id for its loop. */
  because: Id[]
}
/** Where to find the Copies of a mention. `only`: through a Group's slot, so just those of this Thing. */
export interface FoundSlot {
  key: SlotKey
  only?: ThingId
}
/** What picked() counts, by slotKey() of its mention. Null: nothing has narrowed it, so it counts every living Copy. */
export type PickedSlots = ReadonlyMap<SlotKey, FoundSlot | null>
export interface StepPlan {
  id: Id
  entry: CatalogueEntry
  /** In the order of the catalogue's params, each different mention once. */
  mentions: Mention[]
  /** Conditions: slots this step opens and narrows, in order. */
  opens: SlotKey[]
  /** Actions: the mentions that multiply its runs, one for each slot. Empty means once. */
  runsPer: Mention[]
  /** Actions that create: the slot they fill. */
  makes?: SlotKey
  /** For picked() in its formulas. */
  picked: PickedSlots
  /** Where the juice lands, if the action has any that is on. It never changes how often the action runs. */
  juiceOn?: Mention | 'new' | 'screen'
}
export interface RulePlan {
  id: RuleId
  /** Conditions, those inside "any of", and actions. Steps that are off or unknown are absent. */
  steps: ReadonlyMap<Id, StepPlan>
  /** For each "any of": the slots that stay narrowed after it, in order. */
  keeps: ReadonlyMap<Id, SlotKey[]>
  /** Mentions that would have meant the Copies an "any of" picked, had every one of its branches picked them. */
  lost: readonly LostPick[]
  loop: Mention | null
  /** The Copies read by the count of a "repeat", each once. Empty for any other rule. */
  times: Mention[]
  /** For picked() in the count of a "repeat" and in the pace. */
  picked: PickedSlots
  /** Slots narrowed by the When side, those of the parent included. */
  narrowed: SlotKey[]
  /** Did this rule's own When side open any slot? */
  opensAny: boolean
  nested: ReadonlyMap<RuleId, RulePlan>
}

export interface LostPick {
  /** The condition or action. Absent for the rule's own loop and pace. */
  step?: Id
  ref: ThingRef
  /** What it means instead. 'counted' is inside picked(). */
  word: PickWord | 'counted'
}

interface Slot {
  key: SlotKey
  ref: ThingRef
  because: Id[]
}
type Slots = readonly Slot[]

function findSlot(index: ProjectIndex, ref: ThingRef, slots: Slots, taken: readonly SlotKey[] = []) {
  const free = (key: SlotKey) => (taken.includes(key) ? undefined : slots.find((slot) => slot.key === key))
  const exact = free(slotKey(ref))
  if (exact) return { slot: exact }
  if (ref.as) return undefined
  const made = free(`${ref.ref}~new`)
  if (made) return { slot: made }
  if (!isThingId(ref.ref)) return undefined
  const group = slots.find(
    ({ key, ref: g }) => !g.as && isGroupId(g.ref) && !taken.includes(key) && isMember(index, g.ref, ref.ref),
  )
  return group ? { slot: group, only: ref.ref } : undefined
}

function treeOf(param: Param | undefined): FormulaNode | null {
  if (typeof param !== 'object' || param === null || !('f' in param)) return null
  const parsed = parseFormula(param.f)
  return parsed.ok ? parsed.tree : null
}
function mentionsInExpr(expr: Expr): ThingRef[] {
  const tree = treeOf(expr)
  return tree ? formulaMentions(tree) : []
}
/** What went back to "every", and the list of those who use it after all. */
interface Losses {
  /** From the rules around this one too. */
  dropped: Slots
  lost: LostPick[]
}
function noteLoss(index: ProjectIndex, losses: Losses, ref: ThingRef, word: LostPick['word'], step?: Id) {
  if (findSlot(index, ref, losses.dropped)) losses.lost.push({ ...(step ? { step } : {}), ref, word })
}
function pickedIn(
  index: ProjectIndex,
  params: readonly (Param | undefined)[],
  slots: Slots,
  losses: Losses,
  step?: Id,
): PickedSlots {
  const out = new Map<SlotKey, FoundSlot | null>()
  for (const param of params) {
    const tree = treeOf(param)
    for (const ref of tree ? pickedMentions(tree) : []) {
      const found = findSlot(index, ref, slots)
      const only = found?.only ? { only: found.only } : {}
      if (!found) noteLoss(index, losses, ref, 'counted', step)
      out.set(slotKey(ref), found ? { key: found.slot.key, ...only } : null)
    }
  }
  return out
}

function rawMentions(entry: CatalogueEntry, params: Readonly<Record<string, Param>>): RawMention[] {
  const out: RawMention[] = []
  const add = (param: string, ref: ThingRef, use: MentionUse) => {
    const same = out.some(
      (m) => slotKey(m.ref) === slotKey(ref) && (m.use === 'target') === (use === 'target'),
    )
    if (!same) out.push({ param, ref, use: entry.side === 'when' ? 'condition' : use })
  }
  for (const [param, spec] of Object.entries(entry.params)) {
    const given = params[param] === undefined ? spec.default : params[param]
    if (given === undefined || given === null || typeof given !== 'object') continue
    if ('ref' in given) add(param, given, spec.role === 'target' ? 'target' : 'subject')
    else if ('value' in given) {
      if (given.of) add(param, given.of, 'subject')
    } else for (const ref of mentionsInExpr(given)) add(param, ref, 'formula')
  }
  return out
}

const NOT_NARROWED: Record<MentionUse, PickWord> = {
  condition: 'every',
  subject: 'every',
  formula: 'first',
  target: 'nearest',
  loop: 'every',
  juice: 'every',
}

function resolve(index: ProjectIndex, raw: RawMention[], slots: Slots, losses: Losses, step?: Id): Mention[] {
  // Two different mentions in one condition never share a slot. One that has a slot of its own keeps it, wherever it
  // stands: in "Crab touches Baddies", Crab may not take the slot of Baddies.
  const own = raw.map(({ ref }) => slotKey(ref)).filter((key) => slots.some((slot) => slot.key === key))
  const taken = [...own]
  return raw.map((mention) => {
    const { ref, use } = mention
    const others = own.includes(slotKey(ref)) ? [] : taken
    const found = findSlot(index, ref, slots, use === 'condition' ? others : [])
    if (found) taken.push(found.slot.key)
    else noteLoss(index, losses, ref, NOT_NARROWED[use], step)
    const narrowed: PickWord = found?.slot.ref.as === 'new' ? 'new' : 'those'
    return {
      ...mention,
      slot: found?.slot.key ?? null,
      ...(found?.only ? { only: found.only } : {}),
      word: ref.as ?? (found ? narrowed : NOT_NARROWED[use]),
      because: found ? [...found.slot.because] : [],
    }
  })
}

function planCondition(
  index: ProjectIndex,
  condition: Condition,
  slots: Slots,
  losses: Losses,
): [StepPlan | null, Slots] {
  const entry = condition.off || condition.test === null ? undefined : CONDITION_BY_ID.get(condition.test)
  if (!entry) return [null, slots]
  const mentions = resolve(index, rawMentions(entry, condition.with), slots, losses, condition.id)
  const picked = pickedIn(index, Object.values(condition.with), slots, losses, condition.id)
  const plan: StepPlan = { id: condition.id, entry, mentions, opens: [], runsPer: [], picked }
  if (!entry.picks) return [plan, slots]
  // "Not" narrows the first Thing mentioned and leaves the others alone.
  const narrowing = condition.not ? mentions.slice(0, 1) : mentions
  let next = [...slots]
  for (const mention of narrowing) {
    if (mention.slot === null) {
      const key = slotKey(mention.ref)
      plan.opens.push(key)
      next.push({ key, ref: mention.ref, because: [condition.id] })
    } else {
      next = next.map((slot) =>
        slot.key === mention.slot ? { ...slot, because: [...slot.because, condition.id] } : slot,
      )
    }
  }
  return [plan, next]
}

function planAction(
  index: ProjectIndex,
  act: Action,
  slots: Slots,
  losses: Losses,
): [StepPlan | null, Slots] {
  const entry = act.off || act.act === null ? undefined : ACTION_BY_ID.get(act.act)
  if (!entry) return [null, slots]
  const mentions = resolve(index, rawMentions(entry, act.with), slots, losses, act.id)
  const runsPer: Mention[] = []
  for (const mention of mentions) {
    // A formula about Copies nobody narrowed reads the first one, so it adds no runs.
    const counts = mention.use === 'subject' || (mention.use === 'formula' && mention.slot !== null)
    const key = mention.slot ?? slotKey(mention.ref)
    if (counts && !runsPer.some((m) => (m.slot ?? slotKey(m.ref)) === key)) runsPer.push(mention)
  }
  const picked = pickedIn(index, Object.values(act.with), slots, losses, act.id)
  const plan: StepPlan = { id: act.id, entry, mentions, opens: [], runsPer, picked }
  if (act.juice && !act.juice.off) {
    const subject = mentions.find((m) => m.use === 'subject')
    const on = act.juice.on
    const elsewhere = !entry.makes && !subject
    const landing =
      elsewhere && on && resolve(index, [{ param: 'juice', ref: on, use: 'juice' }], slots, losses, act.id)[0]
    plan.juiceOn = entry.makes ? 'new' : subject || landing || 'screen'
  }
  const made = entry.makes ? act.with[entry.makes] : undefined
  if (typeof made !== 'string') return [plan, slots]
  const ref: ThingRef = { ref: made, as: 'new' }
  const key = slotKey(ref)
  plan.makes = key
  return [plan, [...slots.filter((slot) => slot.key !== key), { key, ref, because: [act.id] }]]
}

export const isAnyOf = (step: Condition | AnyOf): step is AnyOf => 'any' in step
const together = (...lists: Id[][]) => [...new Set(lists.flat())]

function plan(index: ProjectIndex, rule: Rule, before: Slots, around: Slots): RulePlan {
  const steps = new Map<Id, StepPlan>()
  const keeps = new Map<Id, SlotKey[]>()
  const losses: Losses = { dropped: around, lost: [] }
  let slots = before
  for (const step of rule.when) {
    if (step.off) continue
    if (!isAnyOf(step)) {
      const [planned, next] = planCondition(index, step, slots, losses)
      if (planned) steps.set(step.id, planned)
      slots = next
      continue
    }
    // Each branch starts from what was picked before the block.
    const start = slots
    const ends = step.any.map((branch) => {
      let inside = start
      for (const condition of branch) {
        const [planned, next] = planCondition(index, condition, inside, losses)
        if (planned) steps.set(condition.id, planned)
        inside = next
      }
      return inside
    })
    const kept: Slot[] = start.map((slot) => ({
      ...slot,
      because: together(
        slot.because,
        ...ends.map((end) => end.find((s) => s.key === slot.key)?.because ?? []),
      ),
    }))
    const opened = new Map<SlotKey, Slot[]>()
    for (const slot of ends.flat()) {
      if (!start.some((s) => s.key === slot.key))
        opened.set(slot.key, [...(opened.get(slot.key) ?? []), slot])
    }
    for (const found of opened.values()) {
      if (found.length < ends.length) losses.dropped = [...losses.dropped, found[0] as Slot]
      else kept.push({ ...(found[0] as Slot), because: together(...found.map((s) => s.because)) })
    }
    slots = kept
    keeps.set(
      step.id,
      kept.map((slot) => slot.key),
    )
  }
  const narrowed = slots.map((slot) => slot.key)
  const opensAny = slots.length > before.length
  const count = rule.loop?.kind === 'repeat' ? rule.loop.times : undefined
  const every = rule.pace?.kind === 'atMostEvery' ? rule.pace.seconds : undefined
  const picked = pickedIn(index, [count, every], slots, losses)
  const read = new Map(mentionsInExpr(count ?? 0).map((ref) => [slotKey(ref), ref]))
  const times = resolve(
    index,
    [...read.values()].map((ref) => ({ param: '', ref, use: 'formula' })),
    slots,
    losses,
  )
  let loop: Mention | null = null
  if (rule.loop?.kind === 'each') {
    loop = resolve(index, [{ param: '', ref: rule.loop.of, use: 'loop' }], slots, losses)[0] as Mention
    // Inside "for each Crab", Crab means that one, even if nothing had narrowed it.
    if (loop.slot === null) slots = [...slots, { key: slotKey(loop.ref), ref: loop.ref, because: [rule.id] }]
  }
  for (const act of rule.do) {
    const [planned, next] = planAction(index, act, slots, losses)
    if (planned) steps.set(act.id, planned)
    slots = next
  }
  const nested = new Map(
    (rule.rules ?? []).map((inner) => [inner.id, plan(index, inner, slots, losses.dropped)]),
  )
  return { id: rule.id, steps, keeps, lost: losses.lost, loop, times, picked, narrowed, opensAny, nested }
}

/** The slot analysis of a top rule and everything nested in it. The runtime runs rules from this. */
export function planRule(index: ProjectIndex, rule: Rule): RulePlan {
  return plan(index, rule, [], [])
}
