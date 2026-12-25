import { type Control, type ControlId, usableControls } from '@knockabout/model'

/** View position in 1/16 px, whole numbers. */
export interface PointerFrame {
  id: number
  state: 'hover' | 'down' | 'up'
  x: number
  y: number
}
export interface SpeechReply {
  box: number
  reply: 'continue' | 1 | 2 | 3 | 4
}
/** As the condition `input.device` names them. */
export type OtherDevice = 'gamepad' | 'touch' | 'mouse'
export type InputDeviceName = 'keyboard' | OtherDevice
const OTHERS: readonly unknown[] = ['gamepad', 'touch', 'mouse'] satisfies OtherDevice[]
const isOther = (from: unknown): from is OtherDevice => OTHERS.includes(from)

/** Everything the outside world tells one step. Live play and replays use the same rounded numbers. */
export interface InputFrame {
  /** One bit for each control held. See controlBits(). */
  held: number
  /** Controls that went down since the last step, even if they are up again. */
  pressed: number
  /** Whole numbers from -127 to 127: player 1 across and down, then player 2. */
  axes: [number, number, number, number]
  /** At most 5. */
  pointers: PointerFrame[]
  reply: SpeechReply | null
  /**
   * The player sees no highlight, so Action 1 presses nothing through it, and a direction does not move it. Left out,
   * never false: recordings from before there was such a thing go as they always did.
   */
  unseen?: true
  /** What the player pressed last. Left out for the keyboard, so that old recordings go as they always did. */
  device?: OtherDevice
}
export const noInput = (): InputFrame => ({
  held: 0,
  pressed: 0,
  axes: [0, 0, 0, 0],
  pointers: [],
  reply: null,
})

export interface PointerState extends PointerFrame {
  /** It went down in this step. */
  pressed: boolean
}
/** What the simulation keeps from one step to the next. */
export interface InputState {
  held: number
  pressed: number
  released: number
  axes: [number, number, number, number]
  /** Every finger, for Draggables: each holds one Copy. One that is gone from the list has let go. */
  pointers: PointerState[]
  /** "The pointer" in rules: the first that went down and is still down, else the one that hovers. In view pixels. */
  pointer: { id: number | null; held: boolean; pressed: boolean; released: boolean; x: number; y: number }
  reply: SpeechReply | null
  /** Both as in the frame. Only there when it is so, because all of this is in the hash. */
  unseen?: true
  device?: OtherDevice
}
export const newInputState = (): InputState => ({
  held: 0,
  pressed: 0,
  released: 0,
  axes: [0, 0, 0, 0],
  pointers: [],
  pointer: { id: null, held: false, pressed: false, released: false, x: 0, y: 0 },
  reply: null,
})

/** The bit of each usable control: its place in the project's list, leaving out those beyond a player's 16. */
export function controlBits(controls: readonly Control[]): Map<ControlId, number> {
  return new Map(usableControls(controls).map((control, i) => [control.id, (1 << i) | 0]))
}

const whole = (n: number, most: number) =>
  Number.isFinite(n) ? Math.max(-most, Math.min(most, Math.round(n))) + 0 : 0
/** Whole numbers within range, so that a frame survives JSON unchanged. */
export function tidyFrame(frame: Partial<InputFrame>): InputFrame {
  const axis = (i: number) => whole(frame.axes?.[i] ?? 0, 127)
  return {
    held: (frame.held ?? 0) | 0,
    pressed: (frame.pressed ?? 0) | 0,
    axes: [axis(0), axis(1), axis(2), axis(3)],
    pointers: (frame.pointers ?? []).slice(0, 5).map(({ id, state, x, y }) => ({
      id: whole(id, 0x7fffffff),
      state,
      x: whole(x, 1e6),
      y: whole(y, 1e6),
    })),
    reply: frame.reply ? { box: frame.reply.box, reply: frame.reply.reply } : null,
    ...(frame.unseen ? { unseen: true } : {}),
    ...(isOther(frame.device) ? { device: frame.device } : {}),
  }
}

export function nextInput(before: InputState, frame: InputFrame): InputState {
  // A press and release between two steps counts as held for one step.
  const held = frame.held | frame.pressed
  const wasDown = (id: number) => before.pointers.some((p) => p.id === id && p.state === 'down')
  const pointers = frame.pointers.map((pointer) => ({
    ...pointer,
    pressed: pointer.state === 'down' && !wasDown(pointer.id),
  }))
  const was = before.pointer
  const now = was.held
    ? pointers.find((pointer) => pointer.id === was.id)
    : (pointers.find((pointer) => pointer.state === 'down') ?? pointers[0])
  const down = now?.state === 'down'
  return {
    held,
    pressed: held & (~before.held | frame.pressed),
    released: before.held & ~held,
    axes: [...frame.axes],
    pointers,
    pointer: {
      id: now?.id ?? null,
      held: down,
      pressed: !was.held && down,
      released: was.held && !down, // also when it vanished without an 'up'
      x: now ? now.x / 16 : was.x,
      y: now ? now.y / 16 : was.y,
    },
    reply: frame.reply,
    ...(frame.unseen ? { unseen: true } : {}),
    ...(isOther(frame.device) ? { device: frame.device } : {}),
  }
}
