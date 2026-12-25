// A live edit: spec 03 section 11, "Hot replace".
import { type Action, allRules, isAnyOf, type Rule } from '@knockabout/model'
import type { Game } from '../core/index.ts'
import type { World } from './run.ts'

/**
 * A live edit has just replaced world.game. Rules that are the same keep what "once", "at most every" and "every"
 * remember, and the timers they start. Every rule gets a fresh chance if it had failed.
 */
export function rulesReplaced(world: World, before: Game): void {
  // A nested rule depends on the picks of those around it, so it is the same only if its whole top rule is.
  const old = new Map(allRules(before.project).map(({ rule, top }) => [rule.id, JSON.stringify(top)]))
  const kept = new Set<string>()
  const started = new Set<string>()
  const wasStarted = new Set<string>()
  for (const { rule, top } of allRules(world.game.project)) {
    if (old.get(rule.id) !== JSON.stringify(top)) continue
    kept.add(rule.id)
    for (const step of rule.when) {
      for (const condition of isAnyOf(step) ? step.any.flat() : [step]) kept.add(condition.id)
    }
    for (const name of timersOf(rule)) started.add(name)
  }
  for (const { rule } of allRules(before.project)) for (const name of timersOf(rule)) wasStarted.add(name)
  world.failures = {}
  world.pace = Object.fromEntries(Object.entries(world.pace).filter(([id]) => kept.has(id)))
  const stays = (kind: string) => (timer: { name: string }) => {
    const name = `${kind} ${timer.name}`
    return started.has(name) || !wasStarted.has(name)
  }
  world.timers = world.timers.filter(stays('timer.start'))
  for (const copy of world.copies) copy.timers = copy.timers.filter(stays('copy.startTimer'))
}
const timersOf = (rule: Rule): string[] =>
  rule.do.flatMap(({ act, with: { name } }: Action) =>
    (act === 'timer.start' || act === 'copy.startTimer') && typeof name === 'string'
      ? [`${act} ${name}`]
      : [],
  )
