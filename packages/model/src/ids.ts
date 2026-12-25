import type { AnyTrait, Id, TraitType } from './document.ts'

export const ID_PREFIXES = {
  project: 'p',
  scene: 's',
  layer: 'l',
  thing: 't',
  look: 'k',
  value: 'v',
  group: 'g',
  placement: 'c',
  rule: 'r', // also sections and notes
  step: 'x', // conditions and actions
  asset: 'a',
  control: 'i',
  tileset: 'u',
  path: 'h',
} as const
export type IdKind = keyof typeof ID_PREFIXES

const FORM = /^[a-z]_[A-Za-z0-9_-]{1,32}$/

export function isId(text: string, kind?: IdKind): boolean {
  return FORM.test(text) && (kind === undefined || text.startsWith(`${ID_PREFIXES[kind]}_`))
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789'

/** A new id. The caller supplies chance (0 up to 1), so this package has no hidden randomness. */
export function newId(kind: IdKind, random: () => number): Id {
  let id = `${ID_PREFIXES[kind]}_`
  for (let i = 0; i < 10; i++) id += LETTERS[Math.floor(random() * LETTERS.length)]
  return id
}

export function isThingId(ref: string): boolean {
  return ref.startsWith('t_')
}
export function isGroupId(ref: string): boolean {
  return ref.startsWith('g_')
}
export function isAnyTrait(ref: string): ref is AnyTrait {
  return ref.startsWith('any_')
}
export function traitOfAny(ref: AnyTrait): TraitType {
  return ref.slice(4) as TraitType
}
/** Does this name stand for Copies, rather than a Value or something like [scene.time]? */
export function namesCopies(id: string): boolean {
  return isThingId(id) || isGroupId(id) || isAnyTrait(id)
}
