import type { Control } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { fillKeys, KEY_OFF, KEY_ON, NOBODY_YET, PAD_PLACES, type PlayerKeys } from './key-names.ts'

const control = (
  id: string,
  name: string,
  role: Control['role'],
  keys: string[],
  more: Partial<Control> = {},
) => ({ id, name, player: 1, ...(role ? { role } : {}), keys, gamepad: [], ...more }) as Control
const CONTROLS = [
  control('i_left', 'Left', 'left', ['ArrowLeft', 'KeyA']),
  control('i_right', 'Right', 'right', ['ArrowRight', 'KeyD']),
  control('i_up', 'Up', 'up', ['ArrowUp', 'KeyW']),
  control('i_down', 'Down', 'down', ['ArrowDown', 'KeyS']),
  control('i_jump', 'Action 1', 'action1', ['Space', 'KeyZ'], { gamepad: ['south'] }),
  control('i_three', 'Receiver 3', undefined, ['Digit3'], { gamepad: ['leftShoulder'] }),
  control('i_none', 'Nothing', undefined, []),
  control('i_jump2', 'Second jump', 'action1', ['Enter'], { player: 2, gamepad: ['east'] }),
]
const names = (player: Partial<PlayerKeys> = {}, controls = CONTROLS) =>
  fillKeys({ controls }, { ...NOBODY_YET, ...player })
const cap = (label: string) => `${KEY_ON}${label}${KEY_OFF}`
const pad = { hands: { 1: 'gamepad', 2: 'gamepad' } } as const
const finger = { hands: { 1: 'touch', 2: 'keyboard' } } as const

describe('words that name a control', () => {
  it('get its first key, by id or by name, as a cap or as plain words', () => {
    const fill = names()
    expect(fill('Press {key:i_jump}!')).toBe(`Press ${cap('Space')}!`)
    expect(fill('Press {key: action 1 }, {Receiver 3}')).toBe(`Press ${cap('Space')}, 3`)
  })
  it('get the key that was used last, as long as it is still one of its keys', () => {
    expect(names({ used: new Map([['i_jump', 'KeyZ']]) })('{i_jump}')).toBe('Z')
    expect(names({ used: new Map([['i_jump', 'KeyQ']]) })('{i_jump}')).toBe('Space')
  })
  it('get the keys the player chose', () => {
    expect(names({ keys: { i_jump: ['KeyP'] } })('{i_jump} {i_three}')).toBe('P 3')
    expect(names({ keys: { i_jump: [] } })('{i_jump}')).toBe('{i_jump}')
  })
  it('get the letter that is on the player’s own keyboard', () => {
    const letters = new Map([['KeyZ', 'w']])
    expect(names({ letters, used: new Map([['i_jump', 'KeyZ']]) })('{i_jump}')).toBe('W')
  })
  it('get the button of a gamepad, drawn as a place and said in words', () => {
    const fill = names(pad)
    expect(fill('{key:i_jump} {key:i_three} {key:i_jump2}')).toBe(
      `${cap(PAD_PLACES.south)} ${cap('L1')} ${cap(PAD_PLACES.east)}`,
    )
    expect(fill('{i_jump}')).toBe('the bottom button')
    expect(fill('{key:i_jump}', true)).toBe('the bottom button')
  })
  it('get what is on the round button on a touch screen, for the player who touches', () => {
    const fill = names({ ...finger, buttons: new Map([['i_jump', 'Jump']]) })
    expect(fill('{i_jump}, {i_three}, {i_jump2}')).toBe('Jump, Receiver 3, Enter')
  })
  it('never break in the middle of a cap', () => {
    const fill = names({ ...finger, buttons: new Map([['i_jump', 'Jump up']]) })
    expect(fill('{key:i_jump}')).toBe(cap('Jump\u00A0up'))
    expect(fill('{key:i_jump}', true)).toBe('Jump up')
  })
  it('stay as they are written where nothing fits', () => {
    const fill = names()
    for (const text of [
      'no braces',
      '{key:nobody}',
      '{i_none}',
      '{',
      '{}',
      '{a\nb}',
      '{key:}',
      '{key:move2}',
    ])
      expect(fill(text)).toBe(text)
  })
  it('name all of walking at once, as the set used last', () => {
    expect(names()('{key:move}')).toBe(cap('↑←↓→'))
    expect(names()('{key:move}', true)).toBe('the arrow keys')
    expect(names({ used: new Map([['i_left', 'KeyA']]) })('{move1}')).toBe('W A S D')
    expect(names(pad)('{move}', true)).toBe('the left stick')
    expect(names({ ...finger, steering: 'arrows' })('{move}', true)).toBe('the arrows')
    expect(names({ ...finger, steering: 'stick' })('{move}')).toBe('Stick')
  })
})
