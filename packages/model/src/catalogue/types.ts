import type { Param, SettingData, TraitType } from '../document.ts'

export type ParamKind =
  | 'number'
  | 'text'
  | 'yesNo'
  | 'any'
  | 'thing'
  | 'thingType'
  | 'value'
  | 'scene'
  | 'look'
  | 'layer'
  | 'sound'
  | 'music'
  | 'control'
  | 'trait'
  | 'setting'
  | 'option'
  | 'direction'
  | 'side'
  | 'name'

export interface ParamSpec {
  kind: ParamKind
  /** For 'thing' only. A subject multiplies runs; a target is the nearest one and never does. */
  role?: 'subject' | 'target'
  /** What the gap means when its key is absent. An explicit null is always an unfilled gap. */
  default?: Param
  /** May be absent or null without leaving the rule unfinished. */
  optional?: boolean
  options?: readonly string[]
  /** The formula may not mention a Copy. */
  noCopies?: boolean
}
export interface CatalogueEntry {
  id: string
  side: 'when' | 'do'
  /** Conditions only. */
  kind?: 'moment' | 'ongoing'
  /** '[a] touches [b]'. Each [word] is a key of params. */
  sentence: string
  /** Present only if "not" is allowed. */
  sentenceNot?: string
  /** trait.on only: the wording when the trait is a mover. */
  sentenceMover?: string
  /**
   * The wording when the Value is a yes/no one that is told to be, or asked whether it is, plainly yes or no. Its
   * [value] shows valueStatement() instead of the name: 'mark that [value]' reads "mark that Supper is not over".
   */
  statement?: string
  params: Readonly<Record<string, ParamSpec>>
  /** Conditions only. Does it narrow the slots it mentions, those in its formulas included? */
  picks?: boolean
  /** The param naming the Thing created. */
  makes?: string
  /** Synonyms for search. */
  words: readonly string[]
}

export type SettingType = 'number' | 'yesNo' | 'option' | 'thing' | 'path' | 'control'
export interface SettingSpec {
  type: SettingType
  default: SettingData
  min?: number
  max?: number
  /** For 'option', all it can be. For other types, words allowed besides, such as 'random'. */
  options?: readonly string[]
}
/** The definition of a trait. A document's own record of one is a TraitAttachment. */
export interface TraitSpec {
  type: TraitType
  name: string
  mover: boolean
  /** In any other view it rests. */
  views: readonly ('flat' | 'isometric')[]
  settings: Readonly<Record<string, SettingSpec>>
  readings: Readonly<Record<string, 'number' | 'text' | 'yesNo'>>
  conditions: readonly CatalogueEntry[]
  actions: readonly CatalogueEntry[]
}
