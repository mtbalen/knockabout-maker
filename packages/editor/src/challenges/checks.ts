// A small thing to try in a sample game, and whether it has been done. Only what the game itself can tell is ticked:
// it is read from the project, so any way of doing it counts, and Undo takes the tick away. Pure.
import {
  allRules,
  type ProjectDoc,
  type SettingData,
  TRAITS,
  type TraitType,
  type ValueData,
} from '@knockabout/model'

/** What is looked at, by the names that the sample has. */
export type Look =
  | { setting: string; of: string; trait: TraitType }
  /** The start of a Value of the game. */
  | { value: string }
  /** How many Copies of a Thing there are. */
  | { copies: string }
  | { count: 'things' | 'rules' | 'scenes' }
/** Compared with how it was when the sample was opened. */
export type Goal = { times: number } | { more: number } | { atMost: number } | { other: true }
export interface Challenge {
  /** "Make Pip jump twice as high." */
  words: string
  /** Without one there is no tick: "Give Pip a friend that you drew yourself." */
  check?: { look: Look; goal: Goal }
}
type Seen = SettingData | ValueData
/** The same, with what was there at the start, and ids for names, as somebody may rename Pip. */
export interface Kept {
  words: string
  check?: { look: Look; goal: Goal; was: Seen }
}

/** Null: there is no such thing in the game, so nothing can be told. */
export function measure(project: ProjectDoc, look: Look): Seen | null {
  if ('count' in look) return look.count === 'rules' ? allRules(project).length : project[look.count].length
  if ('value' in look) return project.values.find(({ id }) => id === look.value)?.start ?? null
  const thing = project.things.find(({ id }) => id === ('copies' in look ? look.copies : look.of))
  if (!thing) return null
  if ('copies' in look)
    return project.scenes.reduce(
      (sum, { copies }) => sum + copies.filter((copy) => copy.thing === thing.id).length,
      0,
    )
  const trait = thing.traits.find(({ type }) => type === look.trait)
  if (!trait) return null
  return (
    trait.settings[look.setting] ??
    (TRAITS[look.trait].settings[look.setting]?.default as SettingData) ??
    null
  )
}
function withIds(project: ProjectDoc, look: Look): Look {
  const idOf = (all: readonly { id: string; name: string }[], name: string) =>
    all.find((each) => each.name === name)?.id ?? ''
  if ('of' in look) return { ...look, of: idOf(project.things, look.of) }
  if ('copies' in look) return { copies: idOf(project.things, look.copies) }
  return 'value' in look ? { value: idOf(project.values, look.value) } : look
}
/** One that asks for what the game does not have loses its check, and never gets a tick that is wrong. */
export function begun(project: ProjectDoc, all: readonly Challenge[]): Kept[] {
  return all.map(({ words, check }) => {
    const look = check && withIds(project, check.look)
    const was = look ? measure(project, look) : null
    return check && look && was !== null ? { words, check: { look, goal: check.goal, was } } : { words }
  })
}
/** Null: that cannot be told. */
export function isDone(project: ProjectDoc, { check }: Kept): boolean | null {
  if (!check) return null
  const { goal, was, look } = check
  const now = measure(project, look)
  if (now === null) return false
  if ('other' in goal) return now !== was
  if (typeof now !== 'number' || typeof was !== 'number') return false
  if ('times' in goal) return goal.times >= 1 ? now >= was * goal.times && now > was : now <= was * goal.times
  return 'more' in goal ? now >= was + goal.more : now <= goal.atMost
}
