import type { Param } from '../document.ts'
import type { CatalogueEntry, ParamSpec } from './types.ts'

type Params = Record<string, ParamSpec>
export const who: ParamSpec = { kind: 'thing', role: 'subject' }
export const target: ParamSpec = { kind: 'thing', role: 'target' }
export const num = (value: Param): ParamSpec => ({ kind: 'number', default: value })
export const option = (options: readonly string[], value = options[0] as string): ParamSpec => ({
  kind: 'option',
  options,
  default: value,
})
export const name: ParamSpec = { kind: 'name' }

const words = (text: string) => (text === '' ? [] : text.split(', '))
/** Conditions narrow what they mention, unless wrapped in picksNothing(). */
const narrows = (params: Params) =>
  Object.values(params).some((p) => p.kind === 'thing' || p.kind === 'value' || p.kind === 'any')

/** A condition true for one step. */
export const moment = (id: string, sentence: string, params: Params, synonyms: string): CatalogueEntry => ({
  id,
  side: 'when',
  kind: 'moment',
  sentence,
  params,
  picks: narrows(params),
  words: words(synonyms),
})

/** A condition true for as long as it lasts. A null sentenceNot means "not" is not allowed. */
export const ongoing = (
  id: string,
  sentence: string,
  sentenceNot: string | null,
  params: Params,
  synonyms: string,
): CatalogueEntry => ({
  id,
  side: 'when',
  kind: 'ongoing',
  sentence,
  ...(sentenceNot === null ? {} : { sentenceNot }),
  params,
  picks: narrows(params),
  words: words(synonyms),
})
export const picksNothing = (entry: CatalogueEntry): CatalogueEntry => ({ ...entry, picks: false })

export const action = (id: string, sentence: string, params: Params, synonyms: string): CatalogueEntry => ({
  id,
  side: 'do',
  sentence,
  params,
  words: words(synonyms),
})
/** Adds the wording for a yes/no Value. */
export const reads = (statement: string, entry: CatalogueEntry): CatalogueEntry => ({ ...entry, statement })
