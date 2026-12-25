// "Torch loses 1 fuel", "set fuel of torch to 5", "torch fuel is 0": a number that a Thing has for itself, in the ways
// people say it. phrases.ts turns each into the Rulebook's own sentence, whether the Value is there or has to be made.
import type { Thing } from '@knockabout/model'
import { pluralOf } from '../shell/ui/count.ts'
import type { Side } from './phrases.ts'

export interface Owned {
  thing: Thing
  /** As it was typed: "fuel". */
  name: string
  /** "torch loses 5 fuel" is about a number for sure, "crab gets a hat" and "crab gets bigger" may not be. */
  isCounted: boolean
  /** Added or taken away: 5, or -5. */
  by: number | null
  /** What the Rulebook would write, given the Value's own name: "take 1 from Torch's Fuel". */
  /** `isGame`: the Value is the whole game's. */
  say(name: string, isGame?: boolean): string
}
const N = '(-?[\\d.]+)'
const ONE = '(-?[\\d.]+|an?|one)'
const MORE = 'gains?|gets?|wins?'
const LESS = 'loses?|uses?(?: up)?|burns?'
/** T: the Thing. V: the Value, with or without "the" before it. */
type Way = [string, (found: Record<string, string>, held: string) => string]
const amount = (typed: string | undefined): string =>
  /^(?:an?|one)?$/.test(typed ?? '') ? '1' : (typed as string)
const change = (sign: 'add' | 'take') => (found: Record<string, string>, held: string) =>
  `${sign} ${amount(found.n)} ${sign === 'add' ? 'to' : 'from'} ${held}`
const more = change('add')
const less = change('take')
const HELD = "(?:T(?:'s|')? V|(?:the )?V of T)"
const DO: readonly Way[] = [
  [`T (?:${LESS}) (?:N )?V`, less],
  [`T (?:${MORE}) (?:N )?V`, more],
  ['(?:take|remove|subtract) (?:N )?V from T', less],
  ['(?:add|give) (?:N )?V to T', more],
  ['give T (?:N )?V', more],
  [`(?:take|subtract) (?:N )?from ${HELD}`, less],
  [`add (?:N )?to ${HELD}`, more],
  [`(?:reduce|lower|decrease) ${HELD}(?: by N)?`, less],
  [`(?:raise|increase) ${HELD}(?: by N)?`, more],
  [`${HELD} goes down(?: by N)?`, less],
  [`${HELD} goes up(?: by N)?`, more],
  [`set ${HELD} to N`, ({ n }, held) => `set ${held} to ${n}`],
]
const HOW = '(?<how>not|above|below|at least|at most|more than|less than|over|under)'
const HOW_WORDS: Readonly<Record<string, string>> = {
  'more than': 'above ',
  over: 'above ',
  'less than': 'below ',
  under: 'below ',
}
const compared = ({ how, n }: Record<string, string>, held: string) =>
  `${held} is ${how ? (HOW_WORDS[how] ?? `${how} `) : ''}${n}`
const WHEN: readonly Way[] = [
  [`${HELD} (?:is|reaches|gets to) (?:${HOW} )?N`, compared],
  [`T has (?:${HOW} )?N V`, compared],
  ['T (?:has no|runs out of|is out of) V(?: left)?', (_, held) => `${held} is 0`],
]
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Who has what, longest names first, so that a Red Fish is not a Fish. */
export function ownedIn(things: readonly Thing[], side: Side, typed: string): Owned[] {
  const text = typed.trim().toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ')
  const called = things
    .flatMap((thing) =>
      [...new Set([thing.name, pluralOf(thing)])].map((name) => ({ thing, name: name.toLowerCase() })),
    )
    .filter(({ name }) => text.includes(name))
    .sort((a, b) => b.name.length - a.name.length)
  for (const { thing, name } of called)
    for (const [way, say] of side === 'do' ? DO : WHEN) {
      // Either half of HELD may hold the Value's name, so each has a group of its own.
      let count = 0
      const source = way
        .replace(
          /\bN\b/g,
          side === 'do' && !way.startsWith('set') ? `(?<n>${ONE.slice(1)}` : `(?<n>${N.slice(1)}`,
        )
        .replace(/\bV\b/g, () => `(?<v${count++}>[\\p{L} ]+?)`)
        .replace(/\bT\b/g, `(?:(?:the|an?|every|each|that|those|this|my) )?${escaped(name)}`)
      const groups = new RegExp(`^${source}$`, 'u').exec(text)?.groups
      const value = groups?.v0 ?? groups?.v1
      if (!groups || !value) continue
      return [
        {
          thing,
          name: value.replace(/^(?:(?:the|its|their|of|some) )+/, ''),
          isCounted: side === 'when' || say === less || /^-?\.?\d/.test(groups.n ?? ''),
          by: say === more ? Number(amount(groups.n)) : say === less ? -Number(amount(groups.n)) : null,
          say: (own, isGame) =>
            say(groups as Record<string, string>, isGame ? own : `${thing.name}'s ${own}`),
        },
      ]
    }
  return []
}
