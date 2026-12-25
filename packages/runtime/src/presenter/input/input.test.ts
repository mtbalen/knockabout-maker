import type { Control, ProjectDoc } from '@knockabout/model'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { beach, rule, when } from '../../../../model/src/testing.ts'
import { controlBits, type InputFrame, newInputState, nextInput, tidyFrame } from '../../sim/core/input.ts'
import {
  type GameNow,
  type InputDevice,
  keyNames,
  makeInput,
  type SpeechAt,
  showsHighlight,
} from './index.ts'
import { fakePad, fakePage, press } from './testing.ts'

const control = (id: string, player: 1 | 2, role: Control['role'], keys: string[], gamepad: string[] = []) =>
  ({ id, name: id.slice(2), player, ...(role ? { role } : {}), keys, gamepad }) as Control
const CONTROLS: Control[] = [
  control('i_left', 1, 'left', ['ArrowLeft', 'KeyA'], ['dpadLeft']),
  control('i_right', 1, 'right', ['ArrowRight', 'KeyD'], ['dpadRight']),
  control('i_up', 1, 'up', ['ArrowUp', 'KeyW'], ['dpadUp']),
  control('i_down', 1, 'down', ['ArrowDown', 'KeyS'], ['dpadDown']),
  control('i_jump', 1, 'action1', ['Space', 'KeyZ'], ['south']),
  control('i_dash', 1, 'action2', ['KeyX', 'ShiftLeft'], ['west', 'rightTrigger']),
  control('i_left2', 2, 'left', ['KeyJ'], ['dpadLeft']),
  control('i_jump2', 2, 'action1', ['Enter'], ['south']),
]
const ALL_USED = CONTROLS.map(({ id }, i) =>
  rule(`r_${i}`, [when(`x_${i}`, 'input.pressed', { control: id })], []),
)
const project = (controls = CONTROLS, rules = ALL_USED): ProjectDoc => ({ ...beach(rules), controls })
/** The canvas shows the 640 x 360 view at half size, with bars of 40 CSS pixels at the sides. */
const AREA = { width: 400, height: 180, view: { x0: 40, y0: 0, x1: 360, y1: 180 } }
const toView = ({ x, y }: { x: number; y: number }) => ({ x: (x - 40) * 2, y: y * 2 })

function game(doc = project(), touchFirst = false, speechAt?: SpeechAt, now?: GameNow) {
  const page = fakePage(AREA, touchFirst)
  const input = makeInput(page.canvas, toView, page.page, speechAt, now)
  input.setProject(doc)
  input.setScene('s_beach')
  const bits = () => controlBits(doc.controls)
  const names = (mask: number, now = bits()) =>
    [...now].filter(([, bit]) => mask & bit).map(([id]) => id.slice(2))
  const read = () => {
    const frame = input.read()
    // What the simulation gets is what we meant.
    expect(tidyFrame(frame)).toEqual(frame)
    return { ...frame, held: names(frame.held), pressed: names(frame.pressed) }
  }
  return { ...page, input, read }
}

describe('keys', () => {
  it('go by their place on the keyboard, whatever letter is on them', () => {
    const { key, read } = game()
    key('keydown', 'KeyW', { key: 'z' })
    expect(read()).toMatchObject({ held: ['up'], pressed: ['up'] })
    expect(read()).toMatchObject({ held: ['up'], pressed: [] })
    key('keyup', 'KeyW', { key: 'z' })
    expect(read()).toMatchObject({ held: [], pressed: [] })
  })
  it('are pressed once even if they came and went between two steps', () => {
    const { key, read } = game()
    key('keydown', 'Space')
    key('keyup', 'Space')
    expect(read()).toMatchObject({ held: [], pressed: ['jump'] })
    expect(read()).toMatchObject({ held: [], pressed: [] })
  })
  it('are pressed again if they were let go and pressed between two steps', () => {
    const { key, read } = game()
    key('keydown', 'Space')
    read()
    key('keyup', 'Space')
    key('keydown', 'Space')
    expect(read()).toMatchObject({ held: ['jump'], pressed: ['jump'] })
  })
  it('hold a control until the last of its keys is up, and press it once', () => {
    const { key, read } = game()
    key('keydown', 'Space')
    read()
    key('keydown', 'KeyZ')
    expect(read()).toMatchObject({ held: ['jump'], pressed: [] })
    key('keyup', 'Space')
    expect(read().held).toEqual(['jump'])
    key('keyup', 'KeyZ')
    expect(read().held).toEqual([])
  })
  it('do not press again by repeating, but still do not scroll the page', () => {
    const { key, read } = game()
    expect(key('keydown', 'ArrowDown').defaultPrevented).toBe(true)
    read()
    key('keyup', 'ArrowDown')
    expect(key('keydown', 'ArrowDown', { repeat: true }).defaultPrevented).toBe(true)
    expect(read().held).toEqual([])
  })
  it('that no control uses are left to the browser, and so are its shortcuts', () => {
    const { key, read } = game()
    for (const [code, more] of [
      ['KeyQ', {}],
      ['Tab', {}],
      ['KeyA', { ctrlKey: true }],
      ['KeyA', { metaKey: true }],
      ['KeyA', { altKey: true }],
      ['Enter', { metaKey: true }],
      ['Enter', { ctrlKey: true }],
    ] as const) {
      expect(key('keydown', code, more).defaultPrevented, code).toBe(false)
      expect(read().held).toEqual([])
    }
    expect(key('keydown', 'KeyA', { shiftKey: true }).defaultPrevented).toBe(true)
  })
  it('work together with Ctrl when the game uses Ctrl itself', () => {
    const own = [...CONTROLS, control('i_fire', 1, undefined, ['ControlLeft'])]
    const { key, read } = game(project(own))
    key('keydown', 'ControlLeft', { ctrlKey: true })
    key('keydown', 'KeyA', { ctrlKey: true })
    key('keydown', 'Enter', { ctrlKey: true })
    expect(read().held).toEqual(['left', 'fire'])
  })
  it('never include Tab, even if a project or a player asks for it', () => {
    const { key, read, input } = game(project([control('i_jump', 1, 'action1', ['Tab', 'Space'])]))
    expect(key('keydown', 'Tab').defaultPrevented).toBe(false)
    input.setPreferences({ ...PREFERENCES, keys: { i_jump: ['Tab'] } })
    expect(key('keydown', 'Tab').defaultPrevented).toBe(false)
    expect(read().held).toEqual([])
  })
  it('go to a page button or text field that has focus, not to the game', () => {
    const { page, key, read } = game()
    const focused = (matching: string[]) => ({
      target: {
        closest: (selector: string) => (matching.some((part) => selector.includes(part)) ? {} : null),
      },
    })
    // An event's own target is read-only, so it is put over it.
    const keyOn = (code: string, target: object) => {
      const event = Object.assign(new Event('keydown', { cancelable: true }), { code, repeat: false })
      Object.defineProperty(event, 'target', { value: target })
      page.window.dispatchEvent(event)
      return event.defaultPrevented
    }
    const button = focused(['button,']).target
    expect(keyOn('Space', button)).toBe(false)
    expect(keyOn('Enter', button)).toBe(false)
    expect(keyOn('ArrowLeft', button)).toBe(true)
    expect(keyOn('KeyA', focused(['textarea']).target)).toBe(false)
    expect(read().held).toEqual(['left'])
    // Letting go always counts.
    key('keyup', 'ArrowLeft')
    expect(read().held).toEqual([])
  })
  it('are let go when Command is, because a Mac does not say when they were', () => {
    const { key, read } = game()
    key('keydown', 'KeyA')
    key('keydown', 'MetaLeft', { metaKey: true })
    key('keyup', 'MetaLeft')
    expect(read().held).toEqual([])
  })
  it('can be changed by the player, for the controls they name only', () => {
    const { key, read, input } = game()
    input.setPreferences({ ...PREFERENCES, keys: { i_jump: ['KeyP'] } })
    for (const code of ['KeyP', 'KeyA']) key('keydown', code)
    expect(read().held).toEqual(['left', 'jump'])
    key('keyup', 'KeyP')
    key('keydown', 'Space')
    expect(read().held).toEqual(['left'])
  })
  it('serve two players at once', () => {
    const { key, read } = game()
    for (const code of ['KeyA', 'KeyJ', 'Space', 'Enter']) key('keydown', code)
    expect(read().held).toEqual(['left', 'jump', 'left2', 'jump2'])
  })
  it('stay held through a live edit, on their controls’ new bits, and a waiting press moves too', () => {
    const { key, input } = game()
    key('keydown', 'KeyA')
    input.read()
    key('keydown', 'Space')
    key('keyup', 'Space')
    const next = project([...CONTROLS].reverse())
    input.setProject(next)
    const bits = controlBits(next.controls)
    expect(input.read()).toMatchObject({ held: bits.get('i_left'), pressed: bits.get('i_jump') })
  })
  it('pressed while nothing was running are forgotten, unless still held', () => {
    const { key, read, clock } = game()
    key('keydown', 'Space')
    key('keyup', 'Space')
    key('keydown', 'KeyA')
    clock.now += 5000
    expect(read()).toMatchObject({ held: ['left'], pressed: ['left'] })
    key('keydown', 'Space')
    key('keyup', 'Space')
    clock.now += 400 // A long stall is not a pause.
    expect(read().pressed).toEqual(['jump'])
  })
})
const PREFERENCES = {
  reducedMotion: 'device',
  volume: { master: 100, music: 100, effects: 100 },
  keys: {},
  swapGamepads: false,
} as const

describe('losing focus', () => {
  it.each(['blur', 'hide', 'release'] as const)('lets go of everything: %s', (how) => {
    const all = game(project(), true)
    const pad = fakePad(0)
    all.pads[0] = pad
    press(pad, 0)
    pad.axes[0] = 1
    all.key('keydown', 'KeyA')
    all.mouse('pointerdown', { x: 200, y: 50 }, 1)
    all.key('keydown', 'Space')
    all.touch('pointerdown', 7, { x: 60, y: 150 })
    all.read()
    all.key('keydown', 'KeyX')
    if (how === 'blur') all.blur()
    if (how === 'hide') all.hide(true)
    if (how === 'release') all.input.release()
    const nothing = { held: [], pressed: [], axes: [0, 0, 0, 0], pointers: [] }
    expect(all.read()).toMatchObject(nothing)
    all.focus()
    all.hide(false)
    // Still down, as far as the devices know. They count again only once let go.
    all.key('keydown', 'KeyA', { repeat: true })
    all.mouse('pointermove', { x: 210, y: 50 }, 1)
    all.touch('pointermove', 7, { x: 90, y: 150 })
    expect(all.read()).toMatchObject(nothing)
    press(pad, 0, false)
    pad.axes[0] = 0
    all.mouse('pointerup', { x: 210, y: 50 }, 0)
    all.touch('pointerup', 7, { x: 90, y: 150 })
    all.key('keyup', 'KeyA')
    all.read()
    press(pad, 0)
    pad.axes[0] = 1
    all.key('keydown', 'KeyA')
    all.mouse('pointerdown', { x: 200, y: 50 }, 1)
    expect(all.read()).toMatchObject({
      held: ['left', 'right', 'jump'],
      axes: [127, 0, 0, 0],
      pointers: [{ state: 'down' }],
    })
  })
  it('stops listening to gamepads until the window has focus again', () => {
    const { pads, blur, focus, read } = game()
    const pad = fakePad(0)
    pads[0] = pad
    blur()
    read()
    press(pad, 0)
    expect(read().held).toEqual([])
    focus()
    expect(read().held).toEqual([])
    press(pad, 0, false)
    read()
    press(pad, 0)
    expect(read().held).toEqual(['jump'])
  })
})

/** Nothing to show on the screen, so every finger is a pointer. */
const NO_CONTROLS = project(CONTROLS, [])
describe('mouse and fingers', () => {
  const at = (x: number, y: number) => ({ x: (x - 40) * 32, y: y * 32 })
  it('gives places in sixteenths of a pixel of the view', () => {
    const { mouse, read } = game()
    mouse('pointermove', { x: 40.25, y: 10.3 }, 0)
    expect(read().pointers).toEqual([{ id: 1, state: 'hover', x: 8, y: 330 }])
  })
  it('gives a tap shorter than a step as down, then up, then hovering or gone', () => {
    const { mouse, touch, read } = game()
    mouse('pointerdown', { x: 100, y: 50 }, 1)
    mouse('pointerup', { x: 101, y: 50 }, 0)
    expect(read().pointers).toEqual([{ id: 1, state: 'down', ...at(100, 50) }])
    expect(read().pointers).toEqual([{ id: 1, state: 'up', ...at(101, 50) }])
    expect(read().pointers).toEqual([{ id: 1, state: 'hover', ...at(101, 50) }])
    mouse('pointerleave', { x: 500, y: 50 }, 0)
    touch('pointerdown', 9, { x: 200, y: 50 })
    touch('pointerup', 9, { x: 200, y: 50 })
    expect(read().pointers).toEqual([{ id: 9, state: 'down', ...at(200, 50) }])
    expect(read().pointers).toEqual([{ id: 9, state: 'up', ...at(200, 50) }])
    expect(read().pointers).toEqual([])
  })
  it('loses no press of a double click between two steps', () => {
    const { mouse, input } = game()
    let state = newInputState()
    let presses = 0
    for (let i = 0; i < 2; i++) {
      mouse('pointerdown', { x: 100, y: 50 }, 1)
      mouse('pointerup', { x: 100, y: 50 }, 0)
    }
    for (let i = 0; i < 6; i++) {
      state = nextInput(state, input.read())
      if (state.pointer.pressed) presses++
    }
    expect(presses).toBe(2)
  })
  it('presses where it went down, though it moved before the step', () => {
    const { mouse, read } = game()
    mouse('pointerdown', { x: 100, y: 50 }, 1)
    for (const x of [110, 120, 130]) mouse('pointermove', { x, y: 50 }, 1)
    expect(read().pointers).toMatchObject([{ state: 'down', ...at(100, 50) }])
    expect(read().pointers).toMatchObject([{ state: 'down', ...at(130, 50) }])
  })
  it('ignores a press that begins in the bars, until it has been let go', () => {
    const { mouse, read } = game()
    mouse('pointerdown', { x: 20, y: 50 }, 1)
    mouse('pointermove', { x: 100, y: 50 }, 1)
    expect(read().pointers).toEqual([])
    mouse('pointerup', { x: 100, y: 50 }, 0)
    mouse('pointerdown', { x: 100, y: 50 }, 1)
    expect(read().pointers).toMatchObject([{ state: 'down' }])
    // The far edge is outside.
    const other = game()
    other.mouse('pointerdown', { x: 360, y: 50 }, 1)
    expect(other.read().pointers).toEqual([])
  })
  it('holds a drag at the edge of the view, and captures it', () => {
    const { mouse, read, captured } = game()
    mouse('pointerdown', { x: 100, y: 50 }, 1)
    read()
    mouse('pointermove', { x: -900, y: 900 }, 1)
    mouse('pointerleave', { x: -900, y: 900 }, 1)
    expect(read().pointers).toEqual([{ id: 1, state: 'down', x: 0, y: 360 * 16 }])
    expect(captured).toEqual([1])
    mouse('pointerup', { x: -900, y: 900 }, 0)
    expect(read().pointers).toMatchObject([{ state: 'up' }])
    expect(read().pointers).toEqual([])
  })
  it('counts only the first button of a mouse, also when another went down before it', () => {
    const { mouse, read, menu } = game()
    mouse('pointerdown', { x: 100, y: 50 }, 2)
    expect(read().pointers).toMatchObject([{ state: 'hover' }])
    mouse('pointermove', { x: 100, y: 50 }, 3)
    expect(read().pointers).toMatchObject([{ state: 'down' }])
    mouse('pointermove', { x: 100, y: 50 }, 2)
    expect(read().pointers).toMatchObject([{ state: 'up' }])
    expect(menu().defaultPrevented).toBe(true)
  })
  it('keeps fingers in the order they landed, and five at most', () => {
    const { touch, read, input } = game(NO_CONTROLS)
    for (const id of [31, 12, 25, 14, 13, 6]) touch('pointerdown', id, { x: 100 + id, y: 50 })
    expect(read().pointers.map(({ id }) => id)).toEqual([31, 12, 25, 14, 13])
    let state = nextInput(newInputState(), input.read())
    expect(state.pointer.id).toBe(31)
    touch('pointerup', 31, { x: 131, y: 50 })
    state = nextInput(state, input.read())
    expect(state.pointer).toMatchObject({ released: true })
    state = nextInput(state, input.read())
    expect(state.pointer.id).toBe(12)
  })
  it('lets go where it was when the browser takes a finger away', () => {
    const { touch, read } = game()
    touch('pointerdown', 4, { x: 100, y: 50 })
    read()
    touch('pointercancel', 4, { x: 0, y: 0 })
    expect(read().pointers).toEqual([{ id: 4, state: 'up', ...at(100, 50) }])
    expect(read().pointers).toEqual([])
  })
  it('forgets where the mouse was when a finger lands', () => {
    const { mouse, touch, read } = game()
    mouse('pointermove', { x: 300, y: 50 }, 0)
    read()
    touch('pointerdown', 4, { x: 100, y: 50 })
    touch('pointerup', 4, { x: 100, y: 50 })
    expect(read().pointers.map(({ id }) => id)).toEqual([4])
    read()
    expect(read().pointers).toEqual([])
  })
  it('forgets taps made while nothing was running', () => {
    const { mouse, read, clock } = game()
    mouse('pointerdown', { x: 100, y: 50 }, 1)
    mouse('pointerup', { x: 100, y: 50 }, 0)
    clock.now += 5000
    expect(read().pointers.some(({ state }) => state === 'down')).toBe(false)
  })
  it('loses no press and leaves nothing held, whatever happens in whatever order', async () => {
    const event = fc.oneof(
      fc.record({ kind: fc.constantFrom('down', 'up'), id: fc.integer({ min: 1, max: 4 }) }),
      fc.record({ kind: fc.constant('step'), id: fc.constant(0) }),
    )
    await fc.assert(
      fc.property(fc.array(event, { maxLength: 60 }), (events) => {
        const { touch, input } = game(NO_CONTROLS)
        const down = new Set<number>()
        let landed = 0
        let seen = 0
        let state = newInputState()
        const step = () => {
          state = nextInput(state, input.read())
          seen += state.pointers.filter((pointer) => pointer.pressed).length
        }
        for (const { kind, id } of events) {
          if (kind === 'step') step()
          else if (kind === 'down' && !down.has(id)) {
            down.add(id)
            landed++
            touch('pointerdown', id, { x: 100, y: 50 })
          } else if (kind === 'up' && down.delete(id)) touch('pointerup', id, { x: 100, y: 50 })
        }
        for (const id of down) touch('pointerup', id, { x: 100, y: 50 })
        for (let i = 0; i < 130; i++) step()
        expect(seen).toBe(landed)
        expect(state.pointers).toEqual([])
      }),
    )
  })
})

describe('gamepads', () => {
  it('are given out in the order they first press a button', () => {
    const { pads, read } = game()
    const [a, b, c] = [fakePad(0), fakePad(1), fakePad(2)]
    pads.splice(0, 3, a, b, c)
    a.axes[0] = 1 // A stick that is pushed, or worn, is not a button.
    expect(read()).toMatchObject({ held: [], axes: [0, 0, 0, 0] })
    press(b, 0)
    expect(read()).toMatchObject({ held: ['jump'], pressed: ['jump'] })
    press(a, 14)
    expect(read()).toMatchObject({ held: ['jump', 'left2'], axes: [0, 0, 127, 0] })
    press(c, 0)
    press(b, 0, false)
    expect(read()).toMatchObject({ held: ['left2'], pressed: [] })
  })
  it('may be swapped', () => {
    const { pads, read, input } = game()
    pads[0] = fakePad(0)
    press(pads[0] as ReturnType<typeof fakePad>, 0)
    input.setPreferences({ ...PREFERENCES, swapGamepads: true })
    expect(read().held).toEqual(['jump2'])
  })
  it('let go when they are pulled out, and the other player keeps theirs', () => {
    const { pads, read } = game()
    const [a, b] = [fakePad(0), fakePad(1)]
    pads.splice(0, 2, a, b)
    press(a, 0)
    read()
    press(b, 0)
    expect(read().held).toEqual(['jump', 'jump2'])
    pads[0] = null
    expect(read().held).toEqual(['jump2'])
    // A new one takes the free place.
    const c = fakePad(0, 'Another')
    pads[0] = c
    expect(read().held).toEqual(['jump2'])
    press(c, 0)
    expect(read()).toMatchObject({ held: ['jump', 'jump2'], pressed: ['jump'] })
  })
  it('come in place of a pad with the same number without its presses', () => {
    const { pads, read } = game()
    pads[0] = fakePad(0, 'First')
    press(pads[0] as ReturnType<typeof fakePad>, 0)
    read()
    pads[0] = fakePad(0, 'Second')
    expect(read().held).toEqual([])
  })
  it('of an unknown layout, or not allowed at all, are left alone', () => {
    const { pads, read, page } = game()
    const pad = { ...fakePad(0), mapping: '' }
    press(pad, 0)
    pads[0] = pad
    expect(read().held).toEqual([])
    page.gamepads = () => {
      throw new DOMException('Not allowed', 'SecurityError')
    }
    const input = makeInput(fakePage(AREA).canvas, toView, page)
    expect(input.read().held).toBe(0)
  })
  it('have a dead zone of 0.2, and go evenly from there to 127, never past it', () => {
    const { pads, read } = game()
    const pad = fakePad(0)
    pads[0] = pad
    press(pad, 5)
    const push = (x: number, y: number) => {
      pad.axes = [x, y, 0, 0]
      return read().axes.slice(0, 2)
    }
    expect(push(0.2, 0)).toEqual([0, 0])
    expect(push(0.14, 0.13)).toEqual([0, 0])
    expect(push(0.68, 0)).toEqual([76, 0])
    expect(push(0, -1)).toEqual([0, -127])
    expect(push(1, 1)).toEqual([90, 90])
    expect(push(Number.NaN, 1)).toEqual([0, 127])
  })
  it('press directions with the stick too, steadily at the borders', () => {
    const { pads, read } = game()
    const pad = fakePad(0)
    pads[0] = pad
    press(pad, 5)
    const push = (x: number, y: number) => {
      pad.axes = [x, y, 0, 0]
      return read()
    }
    expect(push(-0.5, 0).held).toEqual([])
    expect(push(-0.7, 0)).toMatchObject({ held: ['left'], pressed: ['left'] })
    expect(push(-0.55, 0).held).toEqual(['left'])
    expect(push(-0.4, 0).held).toEqual([])
    expect(push(0.7, -0.7).held).toEqual(['right', 'up'])
    expect(push(1, -0.35).held).toEqual(['right', 'up'])
    expect(push(1, -0.25).held).toEqual(['right'])
    expect(push(1, -0.35)).toMatchObject({ held: ['right'], pressed: [] })
  })
  it('press triggers from halfway', () => {
    const { pads, read } = game()
    const pad = fakePad(0)
    pads[0] = pad
    pad.buttons[7] = { pressed: true, value: 0.2 }
    expect(read().held).toEqual([])
    pad.buttons[7] = { pressed: true, value: 0.6 }
    expect(read().held).toEqual(['dash'])
  })
  it('name every button as spec 03 does', () => {
    const names =
      'south east west north leftShoulder rightShoulder leftTrigger rightTrigger select start leftStickPress rightStickPress dpadUp dpadDown dpadLeft dpadRight'
    names.split(' ').forEach((name, i) => {
      const { pads, read } = game(project([control('i_it', 1, undefined, [], [name])]))
      pads[0] = fakePad(0)
      press(pads[0] as ReturnType<typeof fakePad>, i)
      expect(read().held, name).toEqual(['it'])
    })
    for (const [i, way] of ['Right', 'Down'].entries()) {
      const { pads, read } = game(project([control('i_it', 1, undefined, [], [`rightStick${way}`])]))
      const pad = fakePad(0)
      pads[0] = pad
      press(pad, 0)
      pad.axes[2 + i] = 1
      expect(read().held).toEqual(['it'])
    }
  })
})

describe('controls on the screen', () => {
  const stick = { x: 60, y: 120 }
  /** Where button 1 and 2 are drawn. */
  const places = (all: ReturnType<typeof game>) => all.shown()?.layout.buttons ?? []
  it('show at once where fingers rule, and otherwise after the first touch, which is not theirs', () => {
    expect(game(project(), true).shown()).not.toBeNull()
    const all = game()
    expect(all.shown()).toBeNull()
    all.touch('pointerdown', 1, stick)
    expect(all.shown()).not.toBeNull()
    expect(all.read()).toMatchObject({ axes: [0, 0, 0, 0], pointers: [{ id: 1, state: 'down' }] })
  })
  it('hide when a key, a gamepad or a mouse button is used', () => {
    const uses = [
      (all: ReturnType<typeof game>) => all.key('keydown', 'KeyA'),
      (all: ReturnType<typeof game>) => {
        all.pads[0] = fakePad(0)
        press(all.pads[0] as ReturnType<typeof fakePad>, 1)
        all.read()
      },
      (all: ReturnType<typeof game>) => all.mouse('pointerdown', { x: 200, y: 50 }, 1),
    ]
    for (const use of uses) {
      const all = game(project(), true)
      use(all)
      expect(all.shown()).toBeNull()
      all.touch('pointerdown', 5, { x: 200, y: 50 })
      expect(all.shown()).not.toBeNull()
    }
  })
  it('steer from wherever the thumb lands, while another finger is the pointer', () => {
    const all = game(project(), true)
    all.touch('pointerdown', 1, stick)
    expect(all.read()).toMatchObject({ axes: [0, 0, 0, 0], held: [], pointers: [] })
    all.touch('pointermove', 1, { x: stick.x + 56, y: stick.y })
    all.touch('pointerdown', 2, { x: 250, y: 40 })
    expect(all.read()).toMatchObject({
      axes: [127, 0, 0, 0],
      held: ['right'],
      pressed: ['right'],
      pointers: [{ id: 2, state: 'down' }],
    })
    // Far away over the game it is still the stick.
    all.touch('pointermove', 1, { x: 300, y: stick.y })
    expect(all.read().pointers.map(({ id }) => id)).toEqual([2])
    // The base came along, so a small move back turns.
    all.touch('pointermove', 1, { x: 200, y: stick.y })
    expect(all.read()).toMatchObject({ axes: [-90, 0, 0, 0].map(() => expect.any(Number)), held: ['left'] })
    all.touch('pointerup', 1, { x: 200, y: stick.y })
    expect(all.read()).toMatchObject({ axes: [0, 0, 0, 0], held: [] })
  })
  it('press buttons, more than one at once, and lose no tap', () => {
    const all = game(project(), true)
    const [one, two] = places(all)
    expect([one?.id, two?.id]).toEqual(['i_jump', 'i_dash'])
    if (!one || !two) return
    all.touch('pointerdown', 1, one)
    all.touch('pointerdown', 2, two)
    all.touch('pointerup', 2, two)
    expect(all.read()).toMatchObject({ held: ['jump'], pressed: ['jump', 'dash'], pointers: [] })
    // It belongs to that button until it lifts, wherever it slides.
    all.touch('pointermove', 1, { x: 200, y: 20 })
    expect(all.read()).toMatchObject({ held: ['jump'], pressed: [], pointers: [] })
    all.touch('pointercancel', 1, { x: 200, y: 20 })
    expect(all.read().held).toEqual([])
  })
  it('add nothing to the edge of the stick, and cancel a gamepad pushed the other way', () => {
    const all = game(project(), true)
    const pad = fakePad(0)
    all.pads[0] = pad
    press(pad, 5)
    all.read()
    all.touch('pointerdown', 9, { x: 250, y: 40 }) // The pad hid the controls.
    press(pad, 5, false)
    all.read()
    all.touch('pointerdown', 1, stick)
    all.touch('pointermove', 1, { x: stick.x + 56, y: stick.y })
    pad.axes[0] = 1
    expect(all.read().axes[0]).toBe(127)
    pad.axes[0] = -1
    expect(all.read().axes[0]).toBe(0)
  })
  it('let go of what a new scene does not use', () => {
    const all = game(project(), true)
    all.touch('pointerdown', 1, places(all)[0] ?? stick)
    all.read()
    all.input.setProject(project(CONTROLS, []))
    expect(all.shown()).toBeNull()
    all.touch('pointermove', 1, { x: 200, y: 50 })
    expect(all.read()).toMatchObject({ held: [], pointers: [] })
  })
})

describe('a press on the speech box', () => {
  const yes = { box: 3, reply: 1 } as const
  const drawn: SpeechAt = ({ x, y }) => (x < 200 && y > 60 ? yes : null)
  it('wins over the stick, but not over a button', () => {
    const { touch, read, shown } = game(project(), true, drawn)
    touch('pointerdown', 1, { x: 60, y: 120 })
    expect(read()).toMatchObject({ reply: yes, axes: [0, 0, 0, 0], pointers: [{ id: 1, state: 'down' }] })
    expect(shown()?.state.stick).toBeNull()
    touch('pointerup', 1, { x: 60, y: 120 })
    // Beside the box a finger steers as ever.
    touch('pointerdown', 2, { x: 60, y: 55 })
    expect(read().reply).toBeNull()
    expect(shown()?.state.stick).not.toBeNull()
    const [button] = shown()?.layout.buttons ?? []
    if (!button) throw new Error('no button')
    const all = game(project(), true, () => yes)
    all.touch('pointerdown', 1, button)
    expect(all.read().reply).toBeNull()
  })
  it('is given once, and the first of two', () => {
    let choice: 1 | 2 = 1
    const { mouse, read } = game(project(), false, () => ({ box: 3, reply: choice }))
    mouse('pointermove', { x: 100, y: 100 }, 0)
    expect(read().reply).toBeNull()
    mouse('pointerdown', { x: 100, y: 100 }, 1)
    mouse('pointerup', { x: 100, y: 100 }, 0)
    choice = 2
    mouse('pointerdown', { x: 100, y: 100 }, 1)
    expect(read().reply).toEqual({ box: 3, reply: 1 })
    expect(read().reply).toBeNull()
  })
  it('is forgotten after a second in which no step ran, and when everything is let go', () => {
    const { mouse, read, clock, blur } = game(project(), false, drawn)
    const click = () => {
      mouse('pointerdown', { x: 100, y: 100 }, 1)
      mouse('pointerup', { x: 100, y: 100 }, 0)
    }
    click()
    clock.now += 1001
    expect(read().reply).toBeNull()
    click()
    blur()
    expect(read().reply).toBeNull()
    click()
    clock.now += 1000
    expect(read().reply).toEqual(yes)
  })
})

describe('a press on something of the game', () => {
  const button: GameNow = { takesPress: ({ x, y }) => x < 200 && y > 200, hasHighlight: () => true }
  const start = (now = button) => game(project(), true, undefined, now)
  it('wins over the stick, but not over our own buttons', () => {
    const { touch, read, shown } = start()
    touch('pointerdown', 1, { x: 60, y: 120 })
    expect(shown()?.state.stick).toBeNull()
    expect(read()).toMatchObject({
      axes: [0, 0, 0, 0],
      pointers: [{ id: 1, state: 'down', x: 640, y: 3840 }],
    })
    touch('pointerup', 1, { x: 60, y: 120 })
    expect(read().pointers).toMatchObject([{ id: 1, state: 'up' }])
    const all = start({ ...button, takesPress: () => true })
    all.touch('pointerdown', 1, all.shown()?.layout.buttons[0] ?? { x: 0, y: 0 })
    expect(all.read()).toMatchObject({ held: ['jump'], pointers: [] })
  })
  it('leaves the rest of the zone to the stick, whose finger stays its own over a Button', () => {
    const { touch, read } = start()
    touch('pointerdown', 1, { x: 60, y: 60 })
    touch('pointermove', 1, { x: 60, y: 150 })
    expect(read()).toMatchObject({ axes: [0, 127, 0, 0], held: ['down'], pointers: [] })
    // A second finger presses it meanwhile.
    touch('pointerdown', 2, { x: 100, y: 120 })
    expect(read()).toMatchObject({ held: ['down'], pointers: [{ id: 2, state: 'down' }] })
    touch('pointerup', 1, { x: 60, y: 150 })
    expect(read()).toMatchObject({ held: [], pointers: [{ id: 2, state: 'down' }] })
  })
  it('stays a pointer wherever it slides, and another finger may steer', () => {
    const { touch, read } = start()
    touch('pointerdown', 1, { x: 60, y: 120 })
    touch('pointermove', 1, { x: 60, y: 60 })
    touch('pointerdown', 2, { x: 90, y: 60 })
    touch('pointermove', 2, { x: 170, y: 60 })
    expect(read()).toMatchObject({ held: ['right'], pointers: [{ id: 1, state: 'down' }] })
  })
})
describe('the highlight', () => {
  const withOne = (more: Partial<GameNow> = {}, doc = project()) =>
    game(doc, true, undefined, { takesPress: () => false, hasHighlight: () => true, ...more })
  const shows = ({ input }: { input: InputDevice }) => showsHighlight(input)
  it('is seen from the first direction until a pointer is used, and that press goes without it', () => {
    const all = withOne()
    expect([shows(all), all.read().unseen]).toEqual([false, true])
    all.key('keydown', 'Space')
    expect([all.read().unseen, shows(all)]).toEqual([true, false])
    all.key('keydown', 'KeyA')
    expect([all.read().unseen, shows(all)]).toEqual([true, true])
    expect(all.read()).not.toHaveProperty('unseen')
    all.mouse('pointermove', { x: 100, y: 50 }, 0)
    expect([all.read().unseen, shows(all)]).toEqual([true, false])
    all.pads[0] = fakePad(0)
    press(all.pads[0] as ReturnType<typeof fakePad>, 12)
    all.read()
    expect(shows(all)).toBe(true)
    // A mouse that lies still says so when the page changes under it.
    all.mouse('pointermove', { x: 100, y: 50 }, 0)
    expect(shows(all)).toBe(true)
    all.touch('pointerdown', 1, { x: 250, y: 40 })
    expect(shows(all)).toBe(false)
  })
  it('is shown by a gamepad’s stick, but never by a finger on ours, which hides it', () => {
    const all = withOne()
    all.touch('pointerdown', 1, { x: 60, y: 120 })
    all.touch('pointermove', 1, { x: 160, y: 120 })
    expect(all.read()).toMatchObject({ held: ['right'], unseen: true })
    expect(shows(all)).toBe(false)
    all.touch('pointerup', 1, { x: 160, y: 120 })
    const pad = fakePad(0)
    all.pads[0] = pad
    press(pad, 0)
    all.read()
    press(pad, 0, false)
    pad.axes[1] = 1
    all.read()
    expect(shows(all)).toBe(true)
    pad.axes[1] = 0
    all.read()
    all.touch('pointerdown', 2, { x: 60, y: 120 })
    expect(shows(all)).toBe(false)
  })
  it('is not brought up by steering where there is none', () => {
    let one = false
    const all = withOne({ hasHighlight: () => one })
    all.key('keydown', 'KeyA')
    all.read()
    one = true
    all.read()
    expect(shows(all)).toBe(false)
    all.key('keyup', 'KeyA')
    all.key('keydown', 'KeyA')
    all.read()
    expect(shows(all)).toBe(true)
  })
  it('is shown by Action 1 too where no rule listens to it, and that press goes without it', () => {
    const all = withOne({}, project(CONTROLS, ALL_USED.slice(0, 4)))
    all.key('keydown', 'KeyX')
    all.read()
    expect(shows(all)).toBe(false)
    all.key('keydown', 'Space')
    expect(all.read()).toMatchObject({ pressed: ['jump'], unseen: true })
    expect(shows(all)).toBe(true)
  })
})
describe('leaving', () => {
  it('stops listening and gives the canvas back as it was', () => {
    const all = game()
    expect(all.style.touchAction).toBe('none')
    all.input.destroy()
    expect(all.style.touchAction).toBe('manipulation')
    all.key('keydown', 'KeyA')
    all.mouse('pointerdown', { x: 100, y: 50 }, 1)
    const frame: InputFrame = (all.input as InputDevice).read()
    expect(frame).toMatchObject({ held: 0, pointers: [] })
  })
})

describe('what the player is using', () => {
  const pads = [
    control('i_jump', 1, 'action1', ['Space', 'KeyZ'], ['south']),
    control('i_left', 1, 'left', ['ArrowLeft'], ['dpadLeft']),
  ]
  it('is the keyboard at first, and then left out of the frame', () => {
    const { key, read } = game()
    expect(read()).not.toHaveProperty('device')
    key('keydown', 'Space')
    expect(read()).not.toHaveProperty('device')
  })
  it('is a finger at first on a telephone', () => {
    expect(game(project(), true).read().device).toBe('touch')
  })
  it('changes at a press and not when a mouse is only moved', () => {
    const { page, pads: plugged, mouse, touch, key, read, input } = game(project(pads, []))
    const spot = { x: 200, y: 90 }
    expect(page.touchFirst).toBe(false)
    mouse('pointermove', spot, 0)
    expect(read()).not.toHaveProperty('device')
    mouse('pointerdown', spot, 1)
    mouse('pointerup', spot, 0)
    expect(read().device).toBe('mouse')
    const pad = fakePad(0)
    plugged[0] = pad
    expect(read().device).toBe('mouse')
    press(pad, 0)
    expect(read().device).toBe('gamepad')
    expect(keyNames(input)('{i_jump}')).toBe('the bottom button')
    press(pad, 0, false)
    expect(read().device).toBe('gamepad')
    touch('pointerdown', 7, spot)
    expect(read().device).toBe('touch')
    touch('pointerup', 7, spot)
    expect(keyNames(input)('{i_jump}')).toBe('jump')
    // Whoever takes the mouse again has the keyboard beside it.
    mouse('pointerdown', spot, 1)
    mouse('pointerup', spot, 0)
    expect(keyNames(input)('{i_jump}')).toBe('Space')
    key('keydown', 'KeyZ', { key: 'y' })
    expect(read()).not.toHaveProperty('device')
    // The key they used, with the letter that is on it.
    expect(keyNames(input)('{i_jump}')).toBe('Y')
    // Another key, another function: words are drawn anew only then.
    const same = keyNames(input)
    key('keyup', 'KeyZ')
    read()
    expect(keyNames(input)).toBe(same)
  })
  it('names the keys that the player chose, and the letters the browser knows', async () => {
    const page = fakePage(AREA)
    page.page.letters = async () => [
      ['KeyQ', 'a'],
      ['Digit1', '&'],
    ]
    const input = makeInput(page.canvas, toView, page.page)
    input.setProject(project(pads, []))
    input.setPreferences({ ...PREFERENCES, keys: { i_jump: ['KeyQ'], i_left: ['Digit1'] } })
    await Promise.resolve()
    await new Promise((done) => setTimeout(done))
    expect(keyNames(input)('{i_jump} {i_left}')).toBe('A 1')
  })
})
