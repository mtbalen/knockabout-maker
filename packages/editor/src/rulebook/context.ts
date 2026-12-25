// What the parts of the Rulebook share.
import type { Asset, Finding, Id, Juice, RuleId, ThingId, ThingRef, TraitType } from '@knockabout/model'
import { createContext, type ReactNode, useCallback, useContext, useSyncExternalStore } from 'react'
import type { Desk, DeskState } from './desk.ts'
import type { TooSoon } from './overview.ts'
import type { PlayMarks } from './play.ts'
import type { Reading } from './sentence.ts'
import type { WrittenOnce } from './stale.ts'
import type { Taken } from './taken.ts'

/** Something the maker can answer by pointing at the Stage. */
export type StageQuestion =
  /** Outline every Copy of the Thing under the pointer. */
  | { kind: 'thing'; words: string; choose(thing: ThingId): void }
  | { kind: 'point'; words: string; choose(point: { x: number; y: number }): void }
  /** An arrow from the first Copy of `from`, if there is one. */
  | { kind: 'direction'; words: string; from: ThingId | null; degrees: number; choose(degrees: number): void }

/** The line of talk being written, for the real box on the Stage. Null: none. */
export interface SpeechPreview {
  who: ThingRef | null
  /** As in the project: words, or a formula. */
  text: string | { f: string }
  choices: readonly (string | { f: string })[]
  /** The box says where the words stop fitting: how many letters fit. */
  onFit?(fits: number | null): void
}

/** Everything here is optional, so the Rulebook also works alone. */
export interface RulebookProps {
  /** The Stage asks this while a gap can be filled by pointing. Null: no longer. Keep keyboard focus where it is. */
  askStage?(question: StageQuestion | null): void
  /** Outlines the Copies of these Things. An empty list: none. */
  pointOut?(things: readonly Id[]): void
  /** Plays juice on the Stage's first Copy of `on`, or on the whole picture. */
  previewJuice?(juice: Juice, on: ThingRef | null): void
  previewSpeech?(speech: SpeechPreview | null): void
  /** Gives the sound of a preset, whether the project has it or not. The rule brings it in. */
  bringSound?(preset: Juice['preset']): Asset | null
  /** Which rules fired. See play.ts. */
  play?: PlayMarks
  /** "Pause when this fires" in a rule's menu. */
  pauseWhen?(rule: RuleId): void
  /**
   * "Rules about Crab" from the Stage's menu. Each new `ask` shows the rules about that Thing and goes to the first of
   * them, also if it is there when the Rulebook appears. Null it when the Rulebook is hidden, or it is asked again.
   */
  showAbout?: { id: Id; ask: number } | null
  /**
   * Goes to where a Value's start is changed. While one Value's chip is pressed, a button by the filter says the start and
   * calls this. Without it, no button.
   */
  onValue?(id: Id): void
  /** Shows a trait of a Thing in Details, where its settings are. */
  onThing?(id: ThingId, trait: TraitType): void
  /** Opens the shell's New Thing. Offered first in a gap while the project has no Things. */
  newThing?(): void
  /** The controls that divide the bench stand at the end of the heading. */
  extra?: ReactNode
  /** Chance for new ids. For tests. */
  random?(): number
}

export interface PaneTools extends RulebookProps {
  desk: Desk
  reading: Reading
  numbers: ReadonlyMap<RuleId, number>
  findings: ReadonlyMap<Id, readonly Finding[]>
  unfinished: ReadonlySet<RuleId>
  /** Questions and answers that do not meet, and actions that never find anybody. */
  talkProblem: ReadonlyMap<Id, string>
  /** Rules that are true at once because a Value has not got its number yet. */
  early: ReadonlyMap<Id, TooSoon>
  /** Actions that write a number once which goes on changing, by the id of the action. */
  stale: ReadonlyMap<Id, WrittenOnce>
  /** Rules that never happen, because one above removes what they need. */
  taken: ReadonlyMap<Id, Taken>
  readOnly: boolean
}
/** Changes with the project. */
const Context = createContext<PaneTools | null>(null)
export const PaneProvider = Context.Provider
export function usePane(): PaneTools {
  const pane = useContext(Context)
  if (!pane) throw new Error('This belongs inside the Rulebook.')
  return pane
}
export function useDeskState<T>(desk: Desk, select: (state: DeskState) => T): T {
  return useSyncExternalStore(
    useCallback((changed) => desk.subscribe(changed), [desk]),
    () => select(desk.get()),
  )
}
