// The first lesson: "Make your first game", in six steps. Everything here is read from the game itself, so any way of
// doing a step counts, in any order, and Undo goes back. Pure.
import { indexProject, type ProjectDoc, type Rule, type SceneId, type Thing } from '@knockabout/model'
import { pickContext, type Side, searchPhrases } from '../rulebook/phrases.ts'
import { blankRule, conditionsOf, everyRule } from '../rulebook/rule-edits.ts'
import { groundOf, isThingRef } from '../rulebook/sentence.ts'
import { isSteered } from '../stage/steered.ts'
import { firstTraits } from '../things/fitting.ts'

export interface Facts {
  project: ProjectDoc
  scene: SceneId
  /** Whom the player steers, or will. */
  hero: Thing | undefined
  /** Somebody else with a picture and a place. */
  other: Thing | undefined
  /** A Thing with a picture that is on no Stage yet. */
  waiting: Thing | undefined
  /** "When Bob touches Star, remove Star". */
  rule: Rule | undefined
}
export const rulesOf = (project: ProjectDoc): Rule[] =>
  [...project.scenes.flatMap(({ rules }) => rules.items), ...project.sharedRules.items].flatMap((row) => [
    ...everyRule([row]),
  ])
const removesOnTouch = (rule: Rule) =>
  !rule.off &&
  conditionsOf(rule).some(
    ({ test, with: { a, b }, off }) =>
      !off && (test === 'copy.touches' || test === 'copy.isTouching') && isThingRef(a) && isThingRef(b),
  ) &&
  rule.do.some(({ act, with: { who }, off }) => !off && act === 'copy.remove' && isThingRef(who))
export const plays = (rule: Rule) =>
  !rule.off &&
  rule.do.some(
    ({ act, with: { sound }, off, juice }) =>
      !off &&
      ((act === 'sound.play' && typeof sound === 'string') || Boolean(!juice?.off && juice?.parts?.sound)),
  )

export function factsOf(project: ProjectDoc, scene: SceneId): Facts {
  const placed = new Set(project.scenes.flatMap(({ copies }) => copies.map(({ thing }) => thing)))
  const pictures = project.things.filter(({ kind }) => kind === 'picture')
  const there = pictures.filter(({ id }) => placed.has(id))
  const hero = there.find((thing) => isSteered(thing)) ?? there[0]
  return {
    ...{ project, scene, hero },
    other: there.find((thing) => thing !== hero),
    waiting: pictures.find(({ id }) => !placed.has(id)),
    rule: rulesOf(project).find(removesOnTouch),
  }
}

export const STEPS = ['somebody', 'walk', 'catch', 'rule', 'sound', 'play'] as const
export type StepId = (typeof STEPS)[number]
/** The first step that is not done yet. Its length: all are. */
export function stepOf({ hero, other, rule, project }: Facts, played: boolean): number {
  const done: Record<StepId, boolean> = {
    somebody: hero !== undefined,
    walk: hero !== undefined && isSteered(hero),
    catch: other !== undefined,
    rule: rule !== undefined,
    sound: rulesOf(project).some(plays),
    play: played,
  }
  const at = STEPS.findIndex((step) => !done[step])
  return at < 0 ? STEPS.length : at
}

/** Words to type that the Rulebook understands as they stand: its first suggestion is the right one. Else null. */
export function sayable(
  { project, scene }: Pick<Facts, 'project' | 'scene'>,
  side: Side,
  wanted: { word: string; with: Record<string, string> },
  tries: readonly string[],
): string | null {
  const reading = { project, index: indexProject(project), book: scene, ground: groundOf(project, scene) }
  const context = pickContext(
    reading,
    side,
    blankRule(() => 0.5),
  )
  const right = (typed: string) => {
    const [first] = searchPhrases(context, typed)
    if (first?.chosen.kind !== 'step' || first.chosen.word !== wanted.word) return false
    const { with: params } = first.chosen
    return Object.entries(wanted.with).every(([key, id]) => {
      const held = params[key]
      return isThingRef(held) && held.ref === id
    })
  }
  return tries.find(right) ?? null
}

/** `*words*` are to be typed as they stand, or are on a button. */
export interface Says {
  id: string
  words: string
  /** Something else says it already. */
  quiet?: boolean
}
export function wordsOf(step: StepId, facts: Facts, drawing: boolean): Says {
  const { hero, other, waiting, project, scene } = facts
  const place = waiting && {
    id: `${step} place`,
    words: `Click the Stage where ${waiting.name} should be.`,
    quiet: true,
  }
  const name = hero?.name ?? 'the hero'
  const there = other?.name ?? 'the other'
  switch (step) {
    case 'somebody':
      if (drawing)
        return {
          id: 'somebody draw',
          words:
            'Draw somebody. If they have legs, *Make it walk* moves them. Then press *Done*, and click the Stage.',
        }
      return place ?? { id: step, words: 'Draw somebody, or take one of ours. Press *+ New*.' }
    case 'walk': {
      const at = project.scenes.find(({ id }) => id === scene)
      const [first] = hero && at && hero.traits.length === 0 ? firstTraits(project, at, hero) : []
      return {
        id: step,
        words: `Click ${name}. Then press ${first ? `*${first.words}*` : '*+ Trait*, and choose *Top-down Mover*,'} in Details.`,
      }
    }
    case 'catch':
      return (
        place ?? { id: step, words: `Give ${name} something to catch. Press *+ New*, and take the Star.` }
      )
    case 'rule': {
      const [a, b] = [name.toLowerCase(), there.toLowerCase()]
      const touch =
        hero &&
        other &&
        sayable(facts, 'when', { word: 'copy.touches', with: { a: hero.id, b: other.id } }, [
          `${a} touches ${b}`,
          `${name} touches ${there}`,
        ])
      const remove =
        other &&
        sayable(facts, 'do', { word: 'copy.remove', with: { who: other.id } }, [
          `remove ${b}`,
          `remove ${there}`,
        ])
      return {
        id: step,
        words:
          touch && remove
            ? `Press *+ Rule* and type: *${touch}*. Press Enter, and type: *${remove}*. Enter again.`
            : `Press *+ Rule*. Choose ${name}, then “touches”, then ${there}. After that, choose “remove”.`,
      }
    }
    case 'sound':
      return {
        id: step,
        words:
          'Now it should be heard. Open the rule, press *+ then* and type: *play sound*. Press Enter, and take *Pick up*.',
      }
    case 'play':
      return { id: step, words: `Press *Play*. Take ${name} to ${there} with the arrow keys.` }
  }
}

/** What may come after the lesson. */
export const NEXT = {
  score: {
    button: 'Add a score',
    words:
      'In your rule, press *+ then* and type: *add 1 to score*. *+ New* has a Score counter that shows it.',
  },
  lose: {
    button: 'Make it possible to lose',
    words:
      'Add somebody to keep away from, and a rule for touching them: *lose a life*. The Rulebook asks how many lives there are. Then one more rule: *lives are 0*, *you lose*.',
  },
} as const
export type NextId = keyof typeof NEXT

/** What the lesson points at: the first of these that is on the page. */
export function targetsOf(step: StepId, { hero, waiting, rule }: Facts): string[] {
  const thing = hero && `[data-pane="things"] [data-thing="${hero.id}"]`
  switch (step) {
    case 'somebody':
    case 'catch':
      if (waiting) return ['.look-editor .pane-head .button.main', '.stage .floor']
      return [
        step === 'catch' ? '.new-things [data-picture="Star"]' : '.new-things .ways .button',
        '.new-thing',
      ]
    case 'walk':
      return [
        '.details [data-first-trait="steered"]',
        '.details .add-trait-button',
        ...(thing ? [thing] : []),
      ]
    case 'rule':
      return ['.rulebook .rb-field', '.rulebook [data-focus="new"]']
    case 'sound':
      return rule
        ? [`add:do:${rule.id}`, `row:${rule.id}`].map((id) => `.rulebook [data-focus="${id}"]`)
        : ['.rulebook [data-focus="new"]']
    case 'play':
      return ['.top-bar .button.play']
  }
}
