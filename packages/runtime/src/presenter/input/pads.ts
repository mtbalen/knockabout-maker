// Gamepads: spec 03 section 8. The browser says only what is down now, so this is asked before every step.

/** In the order of the browser's standard layout. */
const BUTTONS = [
  'south',
  'east',
  'west',
  'north',
  'leftShoulder',
  'rightShoulder',
  'leftTrigger',
  'rightTrigger',
  'select',
  'start',
  'leftStickPress',
  'rightStickPress',
  'dpadUp',
  'dpadDown',
  'dpadLeft',
  'dpadRight',
] as const

/** The parts of the browser's Gamepad that we read. */
export interface PadLike {
  readonly id: string
  readonly index: number
  readonly connected: boolean
  readonly mapping: string
  readonly axes: readonly number[]
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[]
}
export interface PadState {
  /** Buttons and stick directions that are down, by the names of spec 03. */
  down: ReadonlySet<string>
  /** The left stick, from -1 to 1. */
  x: number
  y: number
}
const RESTING: PadState = { down: new Set(), x: 0, y: 0 }

const DEAD = 0.2
/** Nothing inside the dead zone, then evenly from 0 to 1. Never longer than 1, whichever way it points. */
export function fromStick(x: number, y: number): { x: number; y: number } {
  const [a, b] = [Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0]
  const long = Math.hypot(a, b)
  if (long <= DEAD) return { x: 0, y: 0 }
  const k = Math.min(1, (long - DEAD) / (1 - DEAD)) / long
  return { x: a * k, y: b * k }
}
/**
 * The directions a stick presses: one, or two on a diagonal. A direction that is down needs a little less to stay
 * down, so a thumb that trembles on the border does not press it again and again.
 */
export function stickWays(x: number, y: number, isDown: (way: 'Left' | 'Right' | 'Up' | 'Down') => boolean) {
  const long = Math.hypot(x, y)
  const parts = [
    ['Left', -x],
    ['Right', x],
    ['Up', -y],
    ['Down', y],
  ] as const
  return parts
    .filter(([way, part]) => {
      const was = isDown(way)
      return long >= (was ? 0.4 : 0.5) && part >= long * (was ? 0.3 : 0.383)
    })
    .map(([way]) => way)
}

export interface Pads {
  /** Player 1's and Player 2's. */
  read(): [PadState, PadState]
  /** What is down now counts only once it has been let go. */
  release(): void
  setSwap(swap: boolean): void
}
/** `list` may throw: a frame without permission for gamepads does. */
export function makePads(list: () => readonly (PadLike | null)[]): Pads {
  let swap = false
  /** Which gamepad is the first player's and which the second's, by name. */
  const slots: [string | null, string | null] = [null, null]
  const before = new Map<string, ReadonlySet<string>>()
  /** Held when everything was let go. */
  const stale = new Map<string, Set<string>>()

  const nameOf = (pad: PadLike) => `${pad.index} ${pad.id}`
  const present = (): PadLike[] => {
    try {
      return list().filter((pad): pad is PadLike => !!pad?.connected && pad.mapping === 'standard')
    } catch {
      return []
    }
  }
  const look = (pad: PadLike): PadState => {
    const down = new Set<string>()
    BUTTONS.forEach((name, i) => {
      const button = pad.buttons[i]
      if (button && (button.value >= 0.5 || (button.pressed && button.value === 0))) down.add(name)
    })
    const was = before.get(nameOf(pad))
    const left = fromStick(pad.axes[0] ?? 0, pad.axes[1] ?? 0)
    const right = fromStick(pad.axes[2] ?? 0, pad.axes[3] ?? 0)
    for (const [stick, at] of [
      ['leftStick', left],
      ['rightStick', right],
    ] as const) {
      for (const way of stickWays(at.x, at.y, (w) => was?.has(stick + w) ?? false)) down.add(stick + way)
    }
    // More than a worn stick that never quite rests.
    if (Math.hypot(left.x, left.y) > 0.25) down.add('leftStick')
    return { down, ...left }
  }
  /** Leaves out what has been down since release(). */
  const fresh = (pad: PadLike): PadState => {
    const state = look(pad)
    const old = stale.get(nameOf(pad))
    for (const name of old ?? []) if (!state.down.has(name)) old?.delete(name)
    // The stick is one thing: it has to come back to the middle.
    const stuck = old?.has('leftStick') ?? false
    const down = [...state.down].filter(
      (name) => !old?.has(name) && !(stuck && /^leftStick(?!Press)/.test(name)),
    )
    before.set(nameOf(pad), new Set(down))
    return { down: new Set(down), x: stuck ? 0 : state.x, y: stuck ? 0 : state.y }
  }
  return {
    read() {
      const pads = present()
      const states = new Map(pads.map((pad) => [nameOf(pad), fresh(pad)]))
      for (const known of [before, stale]) {
        for (const name of known.keys()) if (!states.has(name)) known.delete(name)
      }
      slots.forEach((name, i) => {
        if (name !== null && !states.has(name)) slots[i] = null
      })
      // Given out in the order they first press a button.
      for (const [name, { down }] of states) {
        const free = slots.indexOf(null)
        if (free < 0) break
        const pressing = BUTTONS.some((button) => down.has(button))
        if (pressing && !slots.includes(name)) slots[free] = name
      }
      const [first, second] = slots.map((name) => states.get(name ?? '') ?? RESTING) as [PadState, PadState]
      return swap ? [second, first] : [first, second]
    },
    release() {
      for (const pad of present()) stale.set(nameOf(pad), new Set(look(pad).down))
    },
    setSwap(next) {
      swap = next
    },
  }
}
