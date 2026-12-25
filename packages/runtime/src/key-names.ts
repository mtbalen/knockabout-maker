// "Press {key:Action 1}": what stands for a control in words is filled in with what the player really has to press, as
// the words are drawn. The simulation never sees it, so nothing here can change a game: docs/decisions/key-names.md.
import { type Control, type ControlId, type ProjectDoc, usableControls } from '@knockabout/model'

/** Round a name that is to be drawn as a key or a button. Private letters of Unicode, which no font has. */
export const KEY_ON = '\uE000'
export const KEY_OFF = '\uE001'
/** The four round buttons of a gamepad, drawn as a place among four and not as anybody's letter. */
export const PAD_PLACES = { south: '\uE010', east: '\uE011', west: '\uE012', north: '\uE013' } as const

export type Hands = 'keyboard' | 'gamepad' | 'touch'
/** What is known of the player beyond the project. */
export interface PlayerKeys {
  /** What each player used last. */
  hands: Readonly<Record<1 | 2, Hands>>
  /** The key each control was last pressed with. */
  used: ReadonlyMap<ControlId, string>
  /** KeyboardEvent.code to the letter on the player's own keyboard. */
  letters: ReadonlyMap<string, string>
  /** Control id to keys, in place of the project's. */
  keys: Readonly<Record<string, readonly string[]>>
  /** What is on the screen for a finger: a word for each control's button, and what steers. */
  buttons: ReadonlyMap<ControlId, string>
  steering: 'stick' | 'arrows' | 'none'
}
export const NOBODY_YET: PlayerKeys = {
  hands: { 1: 'keyboard', 2: 'keyboard' },
  ...{ used: new Map(), letters: new Map(), keys: {}, buttons: new Map(), steering: 'none' },
}
/** `spoken` gives plain words, for screen readers and for a page around the game. */
export type FillKeys = (text: string, spoken?: boolean) => string

const KEYS: Readonly<Record<string, string>> = {
  ...{ ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc' },
  ...{ ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl' },
  ...{ AltLeft: 'Alt', AltRight: 'Alt', MetaLeft: 'Cmd', MetaRight: 'Cmd', NumpadEnter: 'Enter' },
  ...{ Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", Minus: '-', Equal: '=' },
  ...{ BracketLeft: '[', BracketRight: ']', Backslash: '\\', Backquote: '`' },
}
const SPOKEN_KEYS: Readonly<Record<string, string>> = {
  ...{ ArrowLeft: 'Left arrow', ArrowRight: 'Right arrow', ArrowUp: 'Up arrow', ArrowDown: 'Down arrow' },
  ...{ Escape: 'Escape', Comma: 'Comma', Period: 'Full stop' },
}
const PAD: Readonly<Record<string, readonly [drawn: string, spoken: string]>> = {
  south: [PAD_PLACES.south, 'the bottom button'],
  east: [PAD_PLACES.east, 'the right button'],
  west: [PAD_PLACES.west, 'the left button'],
  north: [PAD_PLACES.north, 'the top button'],
  leftShoulder: ['L1', 'the left shoulder button'],
  rightShoulder: ['R1', 'the right shoulder button'],
  leftTrigger: ['L2', 'the left trigger'],
  rightTrigger: ['R2', 'the right trigger'],
  leftStickPress: ['L3', 'the left stick, pressed'],
  rightStickPress: ['R3', 'the right stick, pressed'],
  select: ['Select', 'Select'],
  start: ['Start', 'Start'],
  ...{ dpadUp: ['↑', 'Up on the pad'], dpadDown: ['↓', 'Down on the pad'] },
  ...{ dpadLeft: ['←', 'Left on the pad'], dpadRight: ['→', 'Right on the pad'] },
}
const WAYS = ['up', 'left', 'down', 'right'] as const
const MOVE = /^move([12]?)$/
const PLACE = /\{(key:)?([^{}\n]{1,80})\}/g

/** One name: as it is drawn, and as it is said. */
type Name = readonly [drawn: string, spoken: string]

export function fillKeys(
  { controls }: Pick<ProjectDoc, 'controls'>,
  player: PlayerKeys = NOBODY_YET,
): FillKeys {
  const usable = usableControls(controls)
  const codesOf = ({ id, keys }: Control) =>
    Object.hasOwn(player.keys, id) ? (player.keys[id] ?? keys) : keys
  const keyOf = (code: string): Name => {
    const own = player.letters.get(code)
    const drawn = own?.toUpperCase() ?? KEYS[code] ?? code.replace(/^(Key|Digit|Numpad)(?=.)/, '')
    return [drawn, own ? drawn : (SPOKEN_KEYS[code] ?? drawn)]
  }
  const nameOf = (control: Control): Name | null => {
    const hands = player.hands[control.player]
    if (hands === 'touch') {
      const words = player.buttons.get(control.id) ?? control.name
      return [words, words]
    }
    if (hands === 'gamepad') {
      const [button] = control.gamepad
      if (button !== undefined) return PAD[button] ?? [button, button]
    }
    const codes = codesOf(control)
    const last = player.used.get(control.id)
    const code = last !== undefined && codes.includes(last) ? last : codes[0]
    return code === undefined ? null : keyOf(code)
  }
  /** All that one walks with, as one name: the arrows, W A S D, or the stick. */
  const movesOf = (who: 1 | 2): Name | null => {
    const ways = WAYS.flatMap((way) => {
      const control = usable.find(({ player, role }) => player === who && role === way)
      return control ? [control] : []
    })
    if (ways.length === 0) return null
    const hands = player.hands[who]
    if (hands === 'gamepad') return ['Stick', 'the left stick']
    if (hands === 'touch')
      return player.steering === 'arrows' ? ['← →', 'the arrows'] : ['Stick', 'the stick']
    // The set that was used last: many games take the arrows and letters alike.
    const sets = ways.map((control) => codesOf(control).indexOf(player.used.get(control.id) ?? ''))
    const set = Math.max(0, ...sets)
    const codes = ways.flatMap((control) => codesOf(control)[set] ?? codesOf(control)[0] ?? [])
    if (codes.length === 0) return null
    const names = codes.map(keyOf)
    const arrows = codes.every((code) => code.startsWith('Arrow'))
    return [
      names.map(([drawn]) => drawn).join(arrows ? '' : ' '),
      arrows ? 'the arrow keys' : names.map(([, spoken]) => spoken).join(', '),
    ]
  }
  const find = (what: string): Name | null => {
    const wanted = what.trim()
    const move = MOVE.exec(wanted)
    if (move) return movesOf(move[1] === '2' ? 2 : 1)
    const lower = wanted.toLowerCase()
    const control =
      usable.find(({ id }) => id === wanted) ?? usable.find(({ name }) => name.trim().toLowerCase() === lower)
    return control ? nameOf(control) : null
  }
  return (text, spoken = false) => {
    if (!text.includes('{')) return text
    return text.replace(PLACE, (whole, asKey: string | undefined, what: string) => {
      const name = find(what)
      if (!name) return whole
      const [drawn, said] = name
      if (spoken) return said
      // Never broken over two lines.
      if (asKey) return `${KEY_ON}${drawn.replaceAll(' ', '\u00A0')}${KEY_OFF}`
      return /[\uE010-\uE013]/.test(drawn) ? said : drawn
    })
  }
}
