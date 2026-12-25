// Finds rules that cannot run ("unfinished") and rules that will probably surprise their maker ("warn").
import {
  ACTION_BY_ID,
  type CatalogueEntry,
  CONDITION_BY_ID,
  isTraitType,
  type ParamSpec,
  TRAITS,
} from '../catalogue/index.ts'
import type { Action, Condition, Expr, Look, Param, Rule, SceneId, ThingRef, ValueRef } from '../document.ts'
import { checkFormula, formulaMentions, TYPE_WORDS } from '../formula/check.ts'
import { parseFormula } from '../formula/parse.ts'
import { projectScope } from '../formula/scope.ts'
import type { FormulaType } from '../formula/types.ts'
import { isGroupId, isThingId } from '../ids.ts'
import { crowds, isMember, lookNamed, sharing } from '../lookups.ts'
import { copiesExist, nameOf, type ProjectIndex, thingsIn } from '../project-index.ts'
import { isAnyOf, planRule, type RulePlan, slotKey } from '../rules/slots.ts'
import { allRules, type RulePlace } from '../rules/walk.ts'
import { type AddFinding, type FindingCode, short } from './findings.ts'

/** A plan grows with the square of its steps. People stop long before this. */
const MAX_RULE_STEPS = 500

type Problem = [FindingCode, string]
type Place = SceneId | 'shared'
const plainType = (value: Exclude<Expr, { f: string }>): FormulaType =>
  typeof value === 'number' ? 'number' : typeof value === 'string' ? 'text' : 'yesNo'

/** The type of what fills a gap, or what is wrong with it. */
export function exprType(index: ProjectIndex, place: Place | 'thing', expr: Expr): FormulaType | Problem {
  if (typeof expr !== 'object') return plainType(expr)
  const parsed = parseFormula(expr.f)
  if (!parsed.ok) return ['bad-formula', parsed.error.message]
  const checked = checkFormula(parsed.tree, projectScope(index, place))
  if (checked.ok) return checked.type
  return [checked.error.code === 'missing-name' ? 'missing-reference' : 'bad-formula', checked.error.message]
}
const mentionsCopy = (expr: Expr) => {
  if (typeof expr !== 'object') return false
  const parsed = parseFormula(expr.f)
  return parsed.ok && formulaMentions(parsed.tree).length > 0
}

function wantType(index: ProjectIndex, place: Place, expr: Expr, type: FormulaType): Problem | null {
  const got = exprType(index, place, expr)
  if (Array.isArray(got)) return got
  return got === type
    ? null
    : ['bad-parameter', `This gap needs ${TYPE_WORDS[type]}, not ${TYPE_WORDS[got]}.`]
}
function refProblem(index: ProjectIndex, ref: ThingRef): Problem | null {
  return copiesExist(index, ref.ref) ? null : ['missing-reference', 'This Thing or Group is missing.']
}
/** The type of the Value, or what is wrong. */
function valueType(index: ProjectIndex, place: Place, ref: ValueRef): FormulaType | Problem {
  const value = index.values.get(ref.value)
  if (!value) return ['missing-reference', 'This Value is missing.']
  if (value.home === 'thing' || value.home === 'group') {
    if (!ref.of) return ['bad-parameter', `Say whose ${short(value.def.name)} you mean.`]
    return refProblem(index, ref.of) ?? value.def.type
  }
  if (ref.of) return ['bad-parameter', `${short(value.def.name)} does not belong to a Copy.`]
  if (value.home === 'scene' && value.owner !== place) {
    return ['bad-parameter', 'Rules can use the Values of their own scene and of the project.']
  }
  return value.def.type
}

const isExpr = (value: Param): value is Expr => typeof value !== 'object' || (value !== null && 'f' in value)
const isThing = (value: Param): value is ThingRef =>
  typeof value === 'object' && value !== null && 'ref' in value
const isValue = (value: Param): value is ValueRef =>
  typeof value === 'object' && value !== null && 'value' in value

function paramProblem(
  index: ProjectIndex,
  place: Place,
  spec: ParamSpec,
  value: Param,
  given: Readonly<Record<string, Param>>,
): Problem | null {
  const wrong = (what: string): Problem => ['bad-parameter', `This gap needs ${what}.`]
  const missing = (found: unknown, what: string): Problem | null =>
    found ? null : ['missing-reference', `This ${what} is missing.`]
  if (spec.kind === 'thing') return isThing(value) ? refProblem(index, value) : wrong('a Thing or Group')
  if (spec.kind === 'value') {
    if (!isValue(value)) return wrong('a Value')
    const type = valueType(index, place, value)
    return Array.isArray(type) ? type : null
  }
  if (!isExpr(value)) return wrong('a plain value')
  switch (spec.kind) {
    case 'number':
    case 'direction':
    case 'text':
    case 'yesNo':
    case 'any': {
      if (spec.noCopies && mentionsCopy(value)) return ['bad-parameter', 'This gap cannot read from a Copy.']
      if (spec.kind === 'any') {
        const type = exprType(index, place, value)
        return Array.isArray(type) ? type : null
      }
      return wantType(index, place, value, spec.kind === 'direction' ? 'number' : spec.kind)
    }
    case 'side':
      return value === 'any' || value === 0 || value === 90 || value === 180 || value === 270
        ? null
        : wrong('a side')
    default:
  }
  if (typeof value !== 'string') return wrong('a name')
  switch (spec.kind) {
    case 'thingType':
      if (!isThingId(value) && !isGroupId(value)) return wrong('a Thing or Group')
      return missing(copiesExist(index, value), 'Thing')
    case 'scene':
      return missing(index.scenes.get(value), 'scene')
    case 'layer': {
      // A missing layer is not an error: the Thing's usual one is used. Another scene's layer counts as missing.
      return null
    }
    case 'sound':
    case 'music': {
      // Missing sounds are silent, so they do not stop the rule. A picture in a sound gap is a mistake.
      const asset = index.assets.get(value)
      return !asset || asset.kind === 'sound' || asset.kind === 'music' ? null : wrong(spec.kind)
    }
    case 'control':
      return missing(index.controls.get(value), 'control')
    case 'look': {
      const who = given.who
      const look = index.looks.get(value)
      if (!look) return missing(false, 'Look')
      if (!who || !isThing(who)) return null
      if (who.ref === look.thing) return null
      if (!isGroupId(who.ref))
        return ['bad-parameter', `That Look belongs to ${short(nameOf(index, look.thing))}.`]
      return sharing(index, who.ref, look.look).count > 0
        ? null
        : [
            'bad-parameter',
            `Nothing in ${short(nameOf(index, who.ref))} has a Look called ${short(look.look.name)}.`,
          ]
    }
    case 'trait':
      return isTraitType(value) ? null : ['unknown-word', `There is no trait called ${short(value)}.`]
    case 'setting': {
      const trait = given.trait
      if (typeof trait !== 'string' || !isTraitType(trait)) return null
      return Object.hasOwn(TRAITS[trait].settings, value)
        ? null
        : ['unknown-word', `${TRAITS[trait].name} has no setting called ${short(value)}.`]
    }
    case 'option':
      return spec.options?.includes(value)
        ? null
        : ['unknown-word', `“${short(value)}” is not one of the choices.`]
    case 'name':
      return value === '' ? ['gap', 'A name is missing.'] : null
    default:
      return null
  }
}

/** Checks that depend on two gaps at once. */
function pairProblem(
  index: ProjectIndex,
  place: Place,
  id: string,
  given: Record<string, Param>,
): Problem | null {
  const type = (key: string) => {
    const value = given[key]
    return value !== undefined && value !== null && isExpr(value) ? exprType(index, place, value) : null
  }
  const value = given.value
  const held = value && isValue(value) ? valueType(index, place, value) : null
  const needs = (type: FormulaType, what: string): Problem | null =>
    typeof held === 'string' && held !== type
      ? ['bad-parameter', `This needs a Value that holds ${what}.`]
      : null
  switch (id) {
    case 'value.compare': {
      const [left, right] = [type('left'), type('right')]
      if (typeof left !== 'string' || typeof right !== 'string') return null
      if (left !== right)
        return ['bad-parameter', `${TYPE_WORDS[left]} cannot be compared with ${TYPE_WORDS[right]}.`]
      const order = given.op !== '=' && given.op !== '!='
      return order && left !== 'number' ? ['bad-parameter', 'Only numbers can be above or below.'] : null
    }
    case 'value.isYes':
    case 'value.flip':
      return needs('yesNo', 'yes or no')
    case 'value.add':
    case 'value.take':
      return needs('number', 'a number')
    case 'value.set': {
      const to = type('to')
      return typeof held === 'string' && typeof to === 'string' && held !== to
        ? ['bad-parameter', `That Value holds ${TYPE_WORDS[held]}, not ${TYPE_WORDS[to]}.`]
        : null
    }
    case 'copy.setProperty': {
      const wanted = given.property === 'flipX' || given.property === 'flipY' ? 'yesNo' : 'number'
      const to = type('to')
      return typeof to === 'string' && to !== wanted
        ? ['bad-parameter', `This needs ${TYPE_WORDS[wanted]}.`]
        : null
    }
    case 'trait.set': {
      const { trait, setting, to } = given
      if (typeof trait !== 'string' || !isTraitType(trait) || typeof setting !== 'string') return null
      const spec = Object.hasOwn(TRAITS[trait].settings, setting)
        ? TRAITS[trait].settings[setting]
        : undefined
      if (!spec || to === undefined || to === null) return null
      if (typeof to === 'string' && spec.type !== 'yesNo') {
        if (spec.options?.includes(to)) return null
        if (spec.type === 'option' || spec.type === 'number')
          return ['unknown-word', `“${short(to)}” is not one of the choices.`]
        const found =
          spec.type === 'path'
            ? index.paths.has(to)
            : spec.type === 'control'
              ? index.controls.has(to)
              : copiesExist(index, to)
        return found ? null : ['missing-reference', `This ${spec.type} is missing.`]
      }
      const wanted = spec.type === 'number' || spec.type === 'yesNo' ? spec.type : 'text'
      const got = type('to')
      return typeof got === 'string' && got !== wanted
        ? ['bad-parameter', `This needs ${TYPE_WORDS[wanted]}.`]
        : null
    }
    case 'speech.ask':
      return ['choice1', 'choice2', 'choice3', 'choice4'].some((key) => {
        const choice = given[key]
        return choice !== undefined && choice !== null && choice !== ''
      })
        ? null
        : ['gap', 'A question needs at least one choice.']
    default:
      return null
  }
}

const isHeard = ({ kind }: ParamSpec) => kind === 'sound' || kind === 'music'
function stepProblems(
  index: ProjectIndex,
  place: Place,
  entry: CatalogueEntry,
  params: Readonly<Record<string, Param>>,
): Problem[] {
  const out: Problem[] = []
  const given: Record<string, Param> = {}
  for (const [key, spec] of Object.entries(entry.params)) {
    const value = params[key] === undefined ? spec.default : params[key]
    if (value === undefined || value === null) {
      // No sound yet is silence, as a missing one is. checkOne() says so.
      if (!spec.optional && !isHeard(spec)) out.push(['gap', `A gap is empty: ${short(key)}.`])
      continue
    }
    given[key] = value
  }
  for (const [key, value] of Object.entries(given)) {
    const problem = paramProblem(index, place, entry.params[key] as ParamSpec, value, given)
    if (problem) out.push(problem)
  }
  for (const key of Object.keys(params)) {
    if (!Object.hasOwn(entry.params, key))
      out.push(['unknown-word', `This version does not know “${short(key)}” here.`])
  }
  const pair = out.length === 0 ? pairProblem(index, place, entry.id, given) : null
  return pair ? [...out, pair] : out
}

const HEIGHT_WORDS = new Set([
  'copy.setHeight',
  'copy.changeHeight',
  'copy.hop',
  'copy.drop',
  'copy.isOver',
  'copy.isBeneath',
  'copy.isInAir',
  'copy.lands',
])
const NEEDS_PACE = new Set([
  ...['value.add', 'value.take', 'copy.create', 'copy.createAt', 'copy.createSomewhere', 'sound.play'],
])

const conditionsOf = (rule: Rule): Condition[] =>
  rule.when.filter((c) => !c.off).flatMap((c) => (isAnyOf(c) ? c.any.flat().filter((x) => !x.off) : [c]))

/** The conditions and actions of a rule and of those inside it. */
function countSteps(rule: Rule): number {
  let count = rule.do.length
  for (const step of rule.when) count += isAnyOf(step) ? step.any.reduce((n, all) => n + all.length, 1) : 1
  for (const inner of rule.rules ?? []) count += countSteps(inner)
  return count
}

export function checkRules(index: ProjectIndex, add: AddFinding): void {
  const { project } = index
  const places = allRules(project)
  /** The plans of one top rule. All of them at once could fill the memory. */
  const plans = new Map<string, RulePlan>()
  const opensAny = new Map<string, boolean>()
  const keepPlan = (plan: RulePlan) => {
    plans.set(plan.id, plan)
    opensAny.set(plan.id, plan.opensAny)
    for (const inner of plan.nested.values()) keepPlan(inner)
  }
  const makers = places.flatMap(({ rule }) =>
    rule.do.flatMap(({ act, off, with: { thing } }) =>
      !off && act?.startsWith('copy.create') && typeof thing === 'string' ? [thing] : [],
    ),
  )
  const crowd = crowds(index, makers)
  for (const place of places) {
    const { rule, path, level } = place
    if (level === 0) {
      plans.clear()
      if (countSteps(rule) <= MAX_RULE_STEPS) keepPlan(planRule(index, rule))
      else {
        const message = `This rule holds more than ${MAX_RULE_STEPS} conditions and actions, so it is not run.`
        add({ level: 'unfinished', code: 'over-limit', path, message, rule: rule.id })
      }
    }
    const plan = plans.get(rule.id)
    if (plan) checkOne(place, plan)
  }

  function checkOne({ book, path, rule, level, above }: RulePlace, plan: RulePlan) {
    const tell = (level: 'unfinished' | 'warn', code: FindingCode, message: string, step?: string) => {
      add({ level, code, path, message, rule: rule.id, ...(step ? { step } : {}) })
    }
    const unfinished = (code: FindingCode, message: string, step?: string) =>
      tell('unfinished', code, message, step)
    const warn = (code: FindingCode, message: string, step?: string) => tell('warn', code, message, step)
    if (rule.off) return
    const warnLookOfOne = (step: Condition | Action) => {
      const word = 'test' in step ? step.test : step.act
      const entry = CONDITION_BY_ID.get(word ?? '') ?? ACTION_BY_ID.get(word ?? '')
      const message = entry?.params.look?.kind === 'look' ? onlyMemberWith(step.with) : null
      if (message) warn('look-of-one', message, step.id)
    }

    if (level > 2) unfinished('nested-too-deep', 'Rules nest at most two levels below a top rule.')
    if (rule.otherwise && !above)
      unfinished('otherwise-first', 'There is no rule above for this “otherwise” to follow.')

    const conditions = conditionsOf(rule)
    const actions = rule.do.filter((a) => !a.off)
    const check = (step: Condition | Action, word: string | null, entry: CatalogueEntry | undefined) => {
      if (word === null) return unfinished('gap', 'Nothing has been chosen here yet.', step.id)
      if (!entry)
        return unfinished('unknown-word', `This version of Knockabout does not know “${word}”.`, step.id)
      for (const [code, message] of stepProblems(index, book, entry, step.with))
        unfinished(code, message, step.id)
      const planned = plan.steps.get(step.id)
      if (planned?.mentions.some((m) => m.ref.as === 'new' && m.slot === null)) {
        unfinished('nothing-new', 'Nothing new has been made at this point in the rule.', step.id)
      }
    }
    for (const condition of conditions) {
      const entry = condition.test === null ? undefined : CONDITION_BY_ID.get(condition.test)
      check(condition, condition.test, entry)
      if (condition.not && entry && entry.sentenceNot === undefined) {
        unfinished('not-on-moment', '“Not” cannot be used with this condition.', condition.id)
      }
    }
    for (const act of actions) {
      check(act, act.act, act.act === null ? undefined : ACTION_BY_ID.get(act.act))
      const heard = Object.entries(ACTION_BY_ID.get(act.act ?? '')?.params ?? {}).find(([, spec]) =>
        isHeard(spec),
      )
      if (heard && (act.with[heard[0]] ?? null) === null)
        warn('no-sound', `No ${heard[1].kind} chosen yet.`, act.id)
      if (act.act === 'juice.play' && !act.juice)
        unfinished('no-juice', 'Choose what kind of effect.', act.id)
      const on = act.juice && !act.juice.off ? act.juice.on : undefined
      if (on && !copiesExist(index, on.ref))
        unfinished('missing-reference', 'The Thing for this effect is missing.', act.id)
    }
    const number = (expr: Expr, copies: boolean) => {
      const problem: Problem | null =
        !copies && mentionsCopy(expr)
          ? ['bad-parameter', 'This gap cannot read from a Copy.']
          : wantType(index, book, expr, 'number')
      if (problem) unfinished(...problem)
    }
    if (rule.pace?.kind === 'atMostEvery') number(rule.pace.seconds, false)
    if (rule.loop?.kind === 'repeat') number(rule.loop.times, true)
    if (rule.loop?.kind === 'each') {
      const problem = refProblem(index, rule.loop.of)
      if (problem) unfinished(...problem)
    }

    // Warnings
    const kinds = conditions.map((c) => (c.test === null ? undefined : CONDITION_BY_ID.get(c.test)?.kind))
    const joined = rule.when.filter(
      (c) => !c.off && !isAnyOf(c) && c.test !== null && CONDITION_BY_ID.get(c.test)?.kind === 'moment',
    )
    if (joined.length > 1) {
      warn(
        'two-moments',
        'Both of these last one step, so they must happen in the very same step.',
        joined[1]?.id,
      )
    }
    if (level === 0 && !rule.pace && kinds.length > 0 && !kinds.includes('moment')) {
      const busy = actions.find((a) => (a.juice && !a.juice.off) || NEEDS_PACE.has(a.act ?? ''))
      if (busy)
        warn(
          'no-pace',
          'This runs 60 times a second for as long as it is true. Give the rule a pace.',
          busy.id,
        )
    }
    if (rule.otherwise && above && opensAny.get(above.id)) {
      warn('otherwise-whole-rule', 'This is decided once for the whole rule above, not for each Copy.')
    }
    for (const { step, ref, word } of plan.lost) {
      if (!copiesExist(index, ref.ref)) continue
      const name = short(nameOf(index, ref.ref))
      const means = {
        ...{ every: 'this means every one', nearest: 'this means the nearest of all' },
        ...{ first: 'this reads the first of all', counted: 'this counts every one' },
      }
      const now = word in means ? means[word as keyof typeof means] : means.every
      const way = `Pick ${name} before “any of”, or in every part of it.`
      warn('dropped-pick', `Only some parts of “any of” pick ${name}, so ${now}. ${way}`, step)
    }
    const scene = index.scenes.get(book)
    for (const step of plan.steps.values()) {
      for (const mention of step.mentions) {
        const { ref } = mention
        if (plan.lost.some((lost) => lost.step === step.id && slotKey(lost.ref) === slotKey(ref))) continue
        if (mention.word === 'first' && crowd(ref.ref) > 1) {
          const name = short(nameOf(index, ref.ref))
          warn('first-of-many', `There is more than one ${name}. This reads the first.`, step.id)
        }
      }
      if (scene?.view.kind === 'flat' && HEIGHT_WORDS.has(step.entry.id)) {
        warn('no-height-here', 'Height does nothing in a flat scene.', step.id)
      }
    }
    for (const act of actions) {
      const trait = act.act === 'trait.on' ? act.with.trait : undefined
      if (
        scene &&
        typeof trait === 'string' &&
        isTraitType(trait) &&
        !TRAITS[trait].views.includes(scene.view.kind)
      ) {
        warn('rests-here', `${TRAITS[trait].name} rests in this kind of scene.`, act.id)
      }
      const { look, who } = act.with
      if (scene && act.act === 'look.show' && typeof look === 'string' && who && isThing(who)) {
        const misfit = misfits(who.ref, look, scene.view.kind)
        if (misfit)
          warn('look-does-not-fit', `${short(misfit.name)} is drawn for the other kind of scene.`, act.id)
      }
      warnLookOfOne(act)
    }
    for (const condition of conditions) {
      warnLookOfOne(condition)
      const entry = condition.test === null ? undefined : CONDITION_BY_ID.get(condition.test)
      if (!entry?.picks || condition.not) continue
      const empty = plan.steps
        .get(condition.id)
        ?.mentions.find(
          (m) => copiesExist(index, m.ref.ref) && !m.ref.ref.startsWith('any_') && crowd(m.ref.ref) === 0,
        )
      if (empty)
        warn(
          'never-matches',
          `No ${short(nameOf(index, empty.ref.ref))} is ever placed or created.`,
          condition.id,
        )
    }
  }

  /** For a Group, Looks match by name. The maker probably expects more than one member to have it. */
  function onlyMemberWith(params: Condition['with']): string | null {
    const { who, look } = params
    if (!who || !isThing(who) || !isGroupId(who.ref) || typeof look !== 'string') return null
    const wanted = index.looks.get(look)?.look
    if (!wanted) return null
    const { count, first } = sharing(index, who.ref, wanted)
    if (thingsIn(index, who.ref).length < 2 || count !== 1 || !first) return null
    return `In ${short(nameOf(index, who.ref))}, only ${short(first.name)} has a Look called ${short(wanted.name)}.`
  }

  /** The Look, if some Copy meant here would show one drawn for the other kind of scene. They all share its name. */
  function misfits(ref: string, look: string, kind: 'flat' | 'isometric'): Look | null {
    const wanted = index.looks.get(look)
    if (!wanted) return null
    const other = kind === 'flat' ? 'isometric' : 'flat'
    let count = sharing(index, ref, wanted.look).only[other]
    // Its own Thing shows this very Look, even if an earlier one has the same name.
    if (isMember(index, ref, wanted.thing)) {
      if (lookNamed(index, wanted.thing, wanted.look.name)?.madeFor === other) count--
      if (wanted.look.madeFor === other) count++
    }
    return count > 0 ? wanted.look : null
  }
}
