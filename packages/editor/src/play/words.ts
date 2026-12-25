// What the Play pane says. Say what happened, and what to do.
import type { ProjectDoc, RuleId, ValueData } from '@knockabout/model'
import type { PlayState } from './session.ts'

/** "rule 4", as the Rulebook counts: nested rules have no number of their own. */
export function ruleName(project: ProjectDoc, id: RuleId): string {
  for (const book of [project.sharedRules, ...project.scenes.map(({ rules }) => rules)]) {
    let number = 0
    let found: number | null = null
    const holds = (rule: { id: RuleId; rules?: readonly unknown[] }): boolean =>
      rule.id === id || (rule.rules ?? []).some((each) => holds(each as { id: RuleId }))
    const visit = (items: typeof book.items) => {
      for (const item of items) {
        if (item.kind === 'section') visit(item.items)
        else if (item.kind === 'rule') {
          number++
          if (holds(item)) found ??= number
        }
      }
    }
    visit(book.items)
    if (found !== null) return `Rule ${found}`
  }
  return 'A rule'
}
const RUNAWAY: Record<string, string> = {
  loops: 'repeated too many times in one step',
  tests: 'had too much to compare in one step',
  formulaParts: 'had too much to work out in one step',
  actions: 'did too much in one step',
  effects: 'asked for too many sounds and effects in one step',
  copies: 'made too many Copies',
  speech: 'asked for too much talk at once',
}
/** Why the game stands still. Null: nothing has to be said, because the maker paused it. */
export function pauseWords(state: PlayState, project: ProjectDoc): string | null {
  const rule = state.rule === null ? null : ruleName(project, state.rule)
  switch (state.why) {
    case 'runaway': {
      const did = RUNAWAY[state.code?.replace('runaway.', '') ?? '']
      if (!did) return 'Paused: too many Copies touch each other. Fewer, or smaller ones, will help.'
      return `Paused: ${rule ?? 'the game'} ${did}.${rule ? ' Change it, then carry on.' : ''}`
    }
    case 'rule':
      return `Paused, because ${rule ?? 'the rule'} fired.`
    case 'slow':
      return 'Paused: each step takes so long that Knockabout itself became slow. Fewer Copies or rules will help.'
    case 'fault':
      return 'Paused: something went wrong in Knockabout, not in your game. Restart to try again.'
    case 'odd':
    case 'flood':
    case 'moved':
      return 'This game was stopped, because it did something that no game should. Your project has not been changed.'
    case 'failed':
      return 'This game could not start. Your project has not been changed.'
    default:
      return null
  }
}
/** "0:14.20": minutes, seconds and hundredths of the time played. */
export function timeWords(step: number): string {
  const hundredths = Math.floor((Math.max(0, step) * 100) / 60)
  const two = (count: number) => String(count).padStart(2, '0')
  return `${Math.floor(hundredths / 6000)}:${two(Math.floor(hundredths / 100) % 60)}.${two(hundredths % 100)}`
}
const shown = (value: ValueData) =>
  typeof value === 'number' ? String(Math.round(value * 100) / 100) : String(value)
/** The Values under the picture, project first, then the scene's. A yes or no has no short words there. */
export function valuesShown(project: ProjectDoc, values: PlayState['values'], most = 4) {
  return [...project.values, ...project.scenes.flatMap((scene) => scene.values)]
    .flatMap(({ id, name }) => {
      const value = Object.hasOwn(values, id) ? values[id] : undefined
      return value === undefined || typeof value === 'boolean' ? [] : [{ id, name, value: shown(value) }]
    })
    .slice(0, most)
}
