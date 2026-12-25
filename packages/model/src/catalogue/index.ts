import { ACTIONS } from './actions.ts'
import { CONDITIONS } from './conditions.ts'
import { TRAIT_TYPES, TRAITS } from './traits.ts'
import type { CatalogueEntry } from './types.ts'

export { ACTIONS, BURSTS, ENDING_WORDS, ENDINGS, type Ending } from './actions.ts'
export { CONDITIONS } from './conditions.ts'
export * from './juice.ts'
export { isTraitType, TRAIT_TYPES, TRAITS } from './traits.ts'
export type * from './types.ts'

const byId = (entries: readonly CatalogueEntry[]) => new Map(entries.map((entry) => [entry.id, entry]))
const all = TRAIT_TYPES.map((type) => TRAITS[type])
/** Every condition, those of traits included, by id. */
export const CONDITION_BY_ID: ReadonlyMap<string, CatalogueEntry> = byId([
  ...CONDITIONS,
  ...all.flatMap((trait) => trait.conditions),
])
/** Every action, those of traits included, by id. */
export const ACTION_BY_ID: ReadonlyMap<string, CatalogueEntry> = byId([
  ...ACTIONS,
  ...all.flatMap((trait) => trait.actions),
])
