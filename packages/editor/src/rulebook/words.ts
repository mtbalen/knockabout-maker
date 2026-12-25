// Words for what the catalogue stores as codes: operators, properties, directions. The sentences themselves always
// come from the catalogue, and the small words for picks from explainRule().
import { type ParamKind, type SceneView, TRAITS, type TraitType } from '@knockabout/model'

/** A scene's kind. Shared rules run in both, so their words say both. */
export type Ground = SceneView['kind'] | 'both'

/** Spec 02 section 9, value.compare. */
export const COMPARE_WORDS: Readonly<Record<string, string>> = {
  '=': 'is',
  '!=': 'is not',
  '<': 'is below',
  '<=': 'is at most',
  '>': 'is above',
  '>=': 'is at least',
}
export const OPPOSITE: Readonly<Record<string, string>> = {
  '=': '!=',
  '!=': '=',
  '<': '>=',
  '>=': '<',
  '>': '<=',
  '<=': '>',
}
const PROPERTY_WORDS: Readonly<Record<string, string>> = {
  z: 'drawing order',
  speedX: 'speed across',
  speedY: 'speed down',
  flipX: 'flipped left to right',
  flipY: 'flipped upside down',
  solidHeight: 'solid height',
  homeX: 'starting x',
  homeY: 'starting y',
  look: "Look's name",
}
const OPTION_WORDS: Readonly<Record<string, string>> = {
  sceneWaits: 'scene waits',
  sceneCarriesOn: 'scene carries on',
  theScene: 'the scene',
  theView: 'the view',
  away: 'away from',
  neither: 'neither won nor lost',
  unlessShown: 'unless it already shows',
}
/** 'jumpHeight' reads "jump height". */
export const spaced = (code: string): string =>
  code.replace(/([a-z])([A-Z0-9])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`)

export const propertyWords = (code: string): string => PROPERTY_WORDS[code] ?? spaced(code)
export const traitName = (type: string): string =>
  Object.hasOwn(TRAITS, type) ? TRAITS[type as TraitType].name : type

export function optionWords(param: string, code: string): string {
  if (param === 'op') return COMPARE_WORDS[code] ?? code
  if (param === 'property') return propertyWords(code)
  return OPTION_WORDS[code] ?? spaced(code)
}

const FLAT = ['right', 'down-right', 'down', 'down-left', 'left', 'up-left', 'up', 'up-right']
const COMPASS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east']
/** Spec 04 section 4.8. Each is a multiple of 45 degrees, clockwise from the right. */
export const DIRECTIONS = [0, 45, 90, 135, 180, 225, 270, 315] as const
export function directionWords(degrees: number, ground: Ground): string {
  const turn = ((degrees % 360) + 360) % 360
  const at = DIRECTIONS.indexOf(turn as 0)
  if (at < 0) return `${degrees} degrees`
  if (ground === 'flat') return FLAT[at] as string
  if (ground === 'isometric') return COMPASS[at] as string
  return `${COMPASS[at]} (${FLAT[at]} in flat scenes)`
}
export const SIDES = ['any', 0, 90, 180, 270] as const
export function sideWords(side: unknown, ground: Ground): string {
  if (side === 'any') return 'on any side'
  if (typeof side !== 'number') return 'on some side'
  if (ground !== 'both') {
    const word = directionWords(side, ground)
    if (ground === 'isometric') return `on the ${word}`
    return word === 'up' ? 'at the top' : word === 'down' ? 'at the bottom' : `on the ${word}`
  }
  return `on the ${directionWords(side, 'isometric')} (${sideWords(side, 'flat')} in flat scenes)`
}

/** What an empty gap asks. */
const ASKS: Readonly<Record<ParamKind, string>> = {
  number: 'how many?',
  text: 'which words?',
  yesNo: 'yes or no?',
  any: 'what?',
  thing: 'which Thing?',
  thingType: 'which Thing?',
  value: 'which Value?',
  scene: 'which scene?',
  look: 'which Look?',
  layer: 'which layer?',
  sound: 'which sound?',
  music: 'which music?',
  control: 'which key or button?',
  trait: 'which trait?',
  setting: 'which setting?',
  option: 'which one?',
  direction: 'which way?',
  side: 'which side?',
  name: 'what is it called?',
}
export const askWords = (kind: ParamKind): string => ASKS[kind]

/** "a, b and c" */
export function listWords(words: readonly string[], last = 'and'): string {
  if (words.length < 2) return words[0] ?? ''
  return `${words.slice(0, -1).join(', ')} ${last} ${words.at(-1)}`
}
export const counted = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`
