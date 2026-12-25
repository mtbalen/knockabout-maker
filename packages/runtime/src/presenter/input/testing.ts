// A simulated page for tests: time, animation frames, keys, pointers and gamepads. Nothing here is shipped.
import type { ScreenPoint } from '../../view/index.ts'
import type { FramePage } from './clock.ts'
import type { InputPage } from './index.ts'
import type { PadLike } from './pads.ts'
import type { TouchArea } from './touch.ts'
import type { TouchView } from './touch-view.ts'

class FakeDocument extends EventTarget {
  hidden = false
}
/** Animation frames that come when the test says. */
export function fakeFrames() {
  const document = new FakeDocument()
  let next = 1
  let time = 0
  const waiting = new Map<number, (now: number) => void>()
  const page: FramePage = {
    document,
    request(frame) {
      waiting.set(next, frame)
      return next++
    },
    cancel: (id) => void waiting.delete(id),
  }
  return {
    page,
    document,
    waiting,
    /** One frame, this much later. */
    frame(ms: number) {
      time += ms
      const [first] = waiting
      if (!first || document.hidden) return
      waiting.delete(first[0])
      first[1](time)
    },
    setHidden(hidden: boolean) {
      document.hidden = hidden
      document.dispatchEvent(new Event('visibilitychange'))
    },
  }
}

export interface FakePad extends PadLike {
  axes: number[]
  buttons: { pressed: boolean; value: number }[]
}
export function fakePad(index: number, id = `Pad ${index}`): FakePad {
  return {
    id,
    index,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  }
}
export function press(pad: FakePad, button: number, down = true): void {
  pad.buttons[button] = { pressed: down, value: down ? 1 : 0 }
}

/** A canvas of this many CSS pixels at (10, 20) in the window. */
export function fakePage(area: Omit<TouchArea, 'safe'> & { safe?: TouchArea['safe'] }, touchFirst = false) {
  const window = new EventTarget()
  const document = new FakeDocument()
  const captured: number[] = []
  const canvas = Object.assign(new EventTarget(), {
    style: { touchAction: 'manipulation' } as Record<string, string>,
    getBoundingClientRect: () => ({ left: 10, top: 20, width: area.width, height: area.height }),
    setPointerCapture: (id: number) => void captured.push(id),
  })
  const pads: (PadLike | null)[] = [null, null, null, null]
  const clock = { now: 5000 }
  let shown: Parameters<TouchView['show']>[0] = null
  const page: InputPage = {
    window,
    document,
    gamepads: () => pads,
    now: () => clock.now,
    letters: async () => [],
    touchFirst,
    touchView: () => ({
      measure: () => ({ safe: { left: 0, right: 0, top: 0, bottom: 0 }, ...area }),
      show: (what) => {
        shown = what
      },
      onResize() {},
      destroy() {},
    }),
  }
  const send = (target: EventTarget, name: string, more: object) => {
    const event = Object.assign(new Event(name, { cancelable: true }), more)
    target.dispatchEvent(event)
    return event
  }
  const plain = { ctrlKey: false, altKey: false, metaKey: false, repeat: false }
  const at = ({ x, y }: ScreenPoint) => ({ clientX: x + 10, clientY: y + 20 })
  const mouse = { pointerId: 1, pointerType: 'mouse' }
  return {
    page,
    canvas: canvas as unknown as HTMLCanvasElement,
    style: canvas.style,
    window,
    document,
    pads,
    clock,
    captured,
    shown: () => shown,
    key: (name: 'keydown' | 'keyup', code: string, more: object = {}) =>
      send(window, name, { ...plain, code, ...more }),
    blur: () => send(window, 'blur', {}),
    focus: () => send(window, 'focus', {}),
    hide(hidden: boolean) {
      document.hidden = hidden
      send(document, 'visibilitychange', {})
    },
    mouse: (name: string, point: ScreenPoint, buttons: number) =>
      send(canvas, name, { ...mouse, ...at(point), buttons }),
    touch: (name: string, id: number, point: ScreenPoint) =>
      send(canvas, name, {
        pointerId: id,
        pointerType: 'touch',
        ...at(point),
        buttons: name === 'pointerup' ? 0 : 1,
      }),
    menu: () => send(canvas, 'contextmenu', {}),
  }
}
