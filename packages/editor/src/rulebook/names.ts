// Names of Things, Values and everything else a gap can hold, as a rule says them.
import {
  formulaNames,
  isAnyTrait,
  isGroupId,
  isTraitType,
  type MentionInfo,
  type NameNode,
  type ProjectIndex,
  parseFormula,
  type ThingRef,
  traitOfAny,
  type ValueRef,
} from '@knockabout/model'
import { pluralOf } from '../shell/ui/count.ts'
import { propertyWords, spaced, traitName } from './words.ts'

/** A part of a phrase. */
export interface Piece {
  text: string
  /** Draw this Thing's portrait before it. */
  thing?: string
  /** A name put into some words, drawn as a chip. */
  chip?: boolean
}
export const textOf = (pieces: readonly Piece[]): string => pieces.map((piece) => piece.text).join('')
export type Word = MentionInfo['word'] | 'plain'

export const MISSING = 'something missing'
/** 'Crab', 'Baddies' or 'anything Solid'. Undefined if it is no longer there. */
export function copiesName(index: ProjectIndex, ref: string): string | undefined {
  if (isAnyTrait(ref)) {
    const type = traitOfAny(ref)
    return isTraitType(type) ? `anything ${traitName(type)}` : undefined
  }
  return (index.things.get(ref) ?? index.groups.get(ref))?.name
}
export function pluralName(index: ProjectIndex, ref: string): string {
  const thing = index.things.get(ref)
  if (thing) return pluralOf(thing)
  if (isAnyTrait(ref)) return `${traitName(traitOfAny(ref))} things`
  return copiesName(index, ref) ?? MISSING
}
export const oneName = (index: ProjectIndex, ref: string) =>
  isAnyTrait(ref) ? `${traitName(traitOfAny(ref))} thing` : (copiesName(index, ref) ?? MISSING)

/** Does this read as several? Then its possessive is a bare apostrophe, and it cannot be followed by "is". */
export function readsAsMany(ref: ThingRef, word: Word, { side, target, hasOther }: CopiesContext): boolean {
  if (ref.as || target) return false
  if (side === 'do' && word === 'those') return !hasOther
  return isGroupId(ref.ref) && (side === 'when' || word === 'every' || word === 'plain')
}

export interface CopiesContext {
  /** 'when': conditions choose Copies, so they use the plain name. */
  side: 'when' | 'do'
  target?: boolean
  /** The rule also speaks of the other one, so "those" becomes "that". */
  hasOther?: boolean
}
/** Spec 04 section 4.6: "those Crabs", "every Crab", "the other Crab". Groups are already plural. */
export function copiesWords(index: ProjectIndex, ref: ThingRef, word: Word, context: CopiesContext): string {
  const { ref: id, as } = ref
  const plain = copiesName(index, id) ?? MISSING
  if (as) return `the ${as} ${oneName(index, id)}`
  if (context.side === 'when' || word === 'plain' || word === 'only') return plain
  const group = isGroupId(id)
  const many = pluralName(index, id)
  switch (word) {
    case 'those':
      if (context.target) return `the nearest of those ${many}`
      return context.hasOther ? `that ${oneName(index, id)}` : `those ${many}`
    case 'every':
      return group ? `all ${many}` : isAnyTrait(id) ? plain : `every ${plain}`
    case 'nearest':
      return group ? `the nearest of the ${many}` : `the nearest ${oneName(index, id)}`
    case 'first':
      return group ? `the first of the ${many}` : `the first ${oneName(index, id)}`
    default:
      return `the ${word} ${oneName(index, id)}`
  }
}
/** Before a verb for one: "each of those Millers says". */
export const eachOf = (words: string, many: boolean): string =>
  many ? `each of ${words.replace(/^all /, 'the ')}` : words
export const possessive = (words: string, many: boolean): string =>
  many && words.endsWith('s') ? `${words}'` : `${words}'s`

/** "Has dew" after a name: "Moss has dew". */
export const afterName = (statement: string): string =>
  statement.replace(/^(?:Is|Are|Was|Were|Has|Have|Can|Cannot|Will|Does|Do|Should|Must)\b/, (word) =>
    word.toLowerCase(),
  )
/** "seconds", or "second" after 1. */
export const unit = (count: string, words: string): string =>
  count === '1' ? words.replace(/^(second|degree|time)s\b/, '$1') : words

export type WordOf = (ref: ThingRef) => { words: string; many: boolean }

const GAME_WORDS: Readonly<Record<string, string>> = {
  'scene.time': 'time in this scene',
  'scene.width': 'scene width',
  'scene.height': 'scene height',
  'pointer.x': 'pointer x',
  'pointer.y': 'pointer y',
  'camera.x': 'camera x',
  'camera.y': 'camera y',
  'camera.zoom': 'camera zoom',
  'speech.choice': 'last answer',
  'loop.index': 'turn number',
}
export const GAME_NAMES = Object.entries(GAME_WORDS)
/** What comes after "Crab's": a Value, a property or a trait's number. */
export function insideWords(index: ProjectIndex, path: readonly string[]): string | undefined {
  const [first, second] = path
  if (first === undefined) return undefined
  if (isTraitType(first)) return second === undefined ? undefined : `${traitName(first)} ${spaced(second)}`
  if (first.startsWith('v_')) return index.values.get(first)?.def.name
  return propertyWords(first)
}
/** A name in a formula, as words. Undefined: it is missing. */
export function nameWords(index: ProjectIndex, node: NameNode, wordOf: WordOf): string | undefined {
  const { id, path } = node
  if (id.startsWith('v_')) return index.values.get(id)?.def.name
  if (GAME_WORDS[`${id}.${path[0]}`]) return GAME_WORDS[`${id}.${path[0]}`]
  if (copiesName(index, id) === undefined) return undefined
  const { words, many } = wordOf({ ref: id, ...(node.as ? { as: node.as } : {}) })
  if (path.length === 0) return words
  const inside = insideWords(index, path)
  return inside && `${possessive(words, many)} ${inside}`
}

export function valueWords(index: ProjectIndex, ref: ValueRef, wordOf: WordOf): string | undefined {
  const name = index.values.get(ref.value)?.def.name
  if (name === undefined) return undefined
  if (!ref.of) return name
  const { words, many } = wordOf(ref.of)
  return `${possessive(words, many)} ${name}`
}

/** A formula with its names as words: `[v_score] / 2` reads "Score / 2". */
export function formulaPieces(index: ProjectIndex, source: string, wordOf: WordOf): Piece[] {
  const parsed = parseFormula(source)
  if (!parsed.ok) return [{ text: source.replace(/\[([^\]]*)\]/g, (_, id) => looseName(index, id)) }]
  const out: Piece[] = []
  let at = 0
  for (const name of formulaNames(parsed.tree)) {
    if (name.at > at) out.push({ text: source.slice(at, name.at) })
    out.push({ text: nameWords(index, name, wordOf) ?? MISSING, chip: true })
    at = name.end
  }
  if (at < source.length) out.push({ text: source.slice(at) })
  return out
}
/** For a formula that cannot be read: the best we can do for one name. */
function looseName(index: ProjectIndex, inner: string): string {
  const parsed = parseFormula(`[${inner}]`)
  const plain: WordOf = (ref) => ({ words: copiesWords(index, ref, 'plain', { side: 'when' }), many: false })
  if (!parsed.ok || parsed.tree.kind !== 'name') return inner
  return nameWords(index, parsed.tree, plain) ?? MISSING
}
