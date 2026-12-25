// The controls and the frame clock: spec 03 sections 2 and 8.
import { type ControlId, type ProjectDoc, type SceneId, usableControls } from '@knockabout/model'
import type { PlayerPreferences } from '../../api.ts'
import { controlsUsed } from '../../controls-used.ts'
import { type FillKeys, fillKeys, type Hands } from '../../key-names.ts'
import { controlBits, type InputDeviceName, type InputFrame, type SpeechReply } from '../../sim/core/input.ts'
import type { Rect, ScreenPoint } from '../../view/index.ts'
import { type Clock, type ClockHandlers, makeClock } from './clock.ts'
import {
  buttonSource,
  FORGET_AFTER,
  isDirection,
  keySource,
  makeControls,
  padSource,
  type Source,
  stickSource,
} from './controls.ts'
import { makePads, type PadLike, type PadState } from './pads.ts'
import { makePointers } from './pointers.ts'
import { coveredBy, layOut, makeFingers, NO_NEEDS, talkNeeds, touchNeeds } from './touch.ts'
import { makeTouchView, type TouchView } from './touch-view.ts'

export type { Clock, ClockHandlers } from './clock.ts'

export interface InputDevice {
  /**
   * What happened since the last call, as one frame. Called once for each step. A pointer that went down and up
   * between two calls is given as down now and up next time, or the tap would be lost.
   */
  read(): InputFrame
  /** Also when a live edit takes effect, just before a read(). Keys held stay held, on their controls' new bits. */
  setProject(project: ProjectDoc): void
  /** Touch controls show only what this scene uses. */
  setScene(scene: SceneId): void
  setPreferences(preferences: PlayerPreferences): void
  /** Lets go of everything, as when focus is lost. */
  release(): void
  destroy(): void
}

/** What the controls need from the page. Tests give a simulated one. */
export interface InputPage {
  window: EventTarget
  document: EventTarget & { readonly hidden: boolean }
  gamepads(): readonly (PadLike | null)[]
  now(): number
  /** The screen is worked by finger, so controls show before the first touch. */
  touchFirst: boolean
  touchView: typeof makeTouchView
  /** The letters on this keyboard, if the browser tells: KeyboardEvent.code to what is printed on it. */
  letters(): Promise<Iterable<[string, string]>>
}
const realPage = (): InputPage => ({
  window,
  document,
  gamepads: () => navigator.getGamepads?.() ?? [],
  now: () => performance.now(),
  touchFirst: matchMedia('(pointer: coarse)').matches,
  touchView: makeTouchView,
  async letters() {
    // Not in every browser, and refused in some frames. Then a key tells its letter when it is pressed.
    const { keyboard } = navigator as { keyboard?: { getLayoutMap?(): Promise<Map<string, string>> } }
    return (await keyboard?.getLayoutMap?.().catch(() => null)) ?? []
  },
})

const shown = new WeakMap<InputDevice, () => boolean>()
/**
 * Whether to draw the highlight that the simulation keeps in `world.highlight`: from the first direction
 * that is pressed where there is one, until a pointer is used.
 */
export const showsHighlight = (input: InputDevice): boolean => shown.get(input)?.() ?? false

const covering = new WeakMap<InputDevice, () => readonly Rect[]>()
const NOTHING: readonly Rect[] = []
/** What our controls on the screen cover, in CSS pixels of the canvas. The same list until something changes. */
export const controlsCover = (input: InputDevice): readonly Rect[] => covering.get(input)?.() ?? NOTHING

const naming = new WeakMap<InputDevice, () => FillKeys>()
const AS_WRITTEN: FillKeys = (text) => text
/** Fills in what stands for a control in words. Another function as soon as another key, button or finger is used. */
export const keyNames = (input: InputDevice): FillKeys => naming.get(input)?.() ?? AS_WRITTEN

/** What the controls ask of the game that is running. */
export interface GameNow {
  /** Is a press at this point of the view meant for something in the game, such as a Button? */
  takesPress(at: ScreenPoint): boolean
  /** Is there a highlight, seen or not? */
  hasHighlight(): boolean
  /** Does a talk hold the scene, so that nothing in it can be steered? */
  isHeld?(): boolean
}
const NO_GAME: GameNow = { takesPress: () => false, hasHighlight: () => false }

const TEXT_FIELDS =
  'input:not([type=button], [type=checkbox], [type=radio], [type=submit]), textarea, select, [contenteditable]'
const PRESSABLE = 'button, a[href], input, summary, [role=button]'
/** Does this key belong to something else on the page that has focus? */
function belongsToPage(event: KeyboardEvent): boolean {
  const target = event.target as Partial<Element> | null
  if (typeof target?.closest !== 'function') return false
  if (target.closest(TEXT_FIELDS)) return true
  return (event.code === 'Enter' || event.code === 'Space') && target.closest(PRESSABLE) !== null
}

/** What a press at this point of the canvas, in CSS pixels, says to the speech box that is drawn there. */
export type SpeechAt = (point: ScreenPoint) => SpeechReply | null

/**
 * The bits of the controls that can only be meant for the highlight, or are its own: a press of Action 1 that no rule
 * would hear must not seem to do nothing.
 */
function callsHighlight(project: ProjectDoc, scene: SceneId): number {
  const bits = controlBits(project.controls)
  const used = new Set(controlsUsed(project, scene))
  return usableControls(project.controls)
    .filter(({ id, role }) => isDirection(role) || (role === 'action1' && !used.has(id)))
    .reduce((all, { id }) => all | (bits.get(id) ?? 0), 0)
}

export function createInput(
  canvas: HTMLCanvasElement,
  toView: (point: ScreenPoint) => ScreenPoint,
  speechAt?: SpeechAt,
  game?: GameNow,
): InputDevice {
  return makeInput(canvas, toView, realPage(), speechAt, game)
}
export function makeInput(
  canvas: HTMLCanvasElement,
  toView: (point: ScreenPoint) => ScreenPoint,
  page: InputPage,
  speechAt: SpeechAt = () => null,
  game: GameNow = NO_GAME,
): InputDevice {
  let project: ProjectDoc | null = null
  let scene: SceneId | null = null
  /** All that this scene uses, and what of it is on the screen now. */
  let all = NO_NEEDS
  let needs = NO_NEEDS
  let isHeld = false
  let covers = NOTHING
  /** The highlight is seen. */
  let framed = false
  /** The controls that show it: the directions, and Action 1 where no rule listens to it. */
  let showsIt = 0
  /** Where the mouse was last, in the window. */
  let mouse: ScreenPoint | null = null
  let touching = page.touchFirst
  /** What was pressed last, by anybody. A mouse that is only moved is not pressed. */
  let device: InputDeviceName = page.touchFirst ? 'touch' : 'keyboard'
  const hands: Record<1 | 2, Hands> = { 1: page.touchFirst ? 'touch' : 'keyboard', 2: 'keyboard' }
  const used = new Map<ControlId, string>()
  const letters = new Map<string, string>()
  let keysOf: PlayerPreferences['keys'] = {}
  let names: FillKeys | null = null
  const setHands = (player: 1 | 2, next: Hands) => {
    if (hands[player] === next) return
    hands[player] = next
    names = null
  }
  /** The first answer since the last step. */
  let answer: { reply: SpeechReply; at: number } | null = null
  /** The window has lost focus. Another program may be using the gamepad now. */
  let away = false
  const size = () => project?.viewSize ?? { width: 0, height: 0 }
  const controls = makeControls()
  const pads = makePads(page.gamepads)
  const pointers = makePointers(size)
  const fingers = makeFingers()
  const touchView: TouchView = page.touchView(canvas, size, toView)

  // ---- Controls on the screen

  const showing = () => touching && (needs.steering !== 'none' || needs.buttons.length > 0)
  const layout = () => layOut(touchView.measure(), needs)
  const redraw = () => {
    if (!showing()) {
      covers = NOTHING
      touchView.show(null)
      return
    }
    const { steering } = needs
    const at = layout()
    const now = coveredBy(at, steering)
    if (JSON.stringify(now) !== JSON.stringify(covers)) covers = now
    touchView.show({ layout: at, steering, state: fingers.state() })
  }
  const follow = (start: string, wanted: ReadonlySet<Source>) => {
    for (const source of controls.downLike(start)) if (!wanted.has(source)) controls.up(source)
    for (const source of wanted) controls.down(source, page.now())
  }
  const fingersChanged = () => {
    const { ways, buttons } = fingers.state()
    follow('stick ', new Set([...ways].map(stickSource)))
    follow('button ', new Set([...buttons].map(buttonSource)))
    redraw()
  }
  /** What this key says of the keyboard and of whoever sits at it. */
  const learn = ({ code, key }: KeyboardEvent, ids: readonly ControlId[]) => {
    const letter = String(key).toLowerCase()
    // A letter or a sign that stands on the key itself. Digits have other signs above them, and on some keyboards below.
    if (/^Key[A-Z]$/.test(code) && letter.length === 1 && letter !== ' ' && letters.get(code) !== letter) {
      letters.set(code, letter)
      names = null
    }
    for (const id of ids) {
      if (used.get(id) !== code) names = null
      used.set(id, code)
      const control = project?.controls.find((each) => each.id === id)
      if (control) setHands(control.player, 'keyboard')
    }
  }
  const setTouching = (next: boolean) => {
    if (touching === next) return
    touching = next
    redraw()
  }
  const findNeeds = () => {
    all = project && scene !== null ? touchNeeds(project, scene) : NO_NEEDS
    showsIt = project && scene !== null ? callsHighlight(project, scene) : 0
    choose()
  }
  const choose = () => {
    needs = isHeld ? talkNeeds(all) : all
    names = null
    fingers.keepOnly(needs)
    fingersChanged()
  }

  // ---- Keys

  const systemKeys = [
    ['ctrlKey', 'Control'],
    ['altKey', 'Alt'],
    ['metaKey', 'Meta'],
  ] as const
  const onKeyDown = (event: Event) => {
    const key = event as KeyboardEvent
    away = false
    const source = keySource(key.code)
    if (!controls.uses(source) || belongsToPage(key)) return
    // Ctrl+R is the browser's, unless the game itself uses Ctrl. Ctrl+Enter is always the editor's.
    if (key.code === 'Enter' && (key.ctrlKey || key.metaKey)) return
    for (const [held, name] of systemKeys) {
      if (!key[held] || key.code.startsWith(name)) continue
      if (!controls.uses(keySource(`${name}Left`)) && !controls.uses(keySource(`${name}Right`))) return
    }
    key.preventDefault()
    if (key.repeat) return
    controls.down(source, page.now())
    device = 'keyboard'
    learn(key, controls.boundTo(source))
    setTouching(false)
  }
  const onKeyUp = (event: Event) => {
    const { code } = event as KeyboardEvent
    controls.up(keySource(code))
    // A Mac does not tell us about keys that were let go while Command was down.
    if (code.startsWith('Meta')) for (const source of controls.downLike('key ')) controls.up(source)
  }

  // ---- Mouse and fingers

  const placeOf = (event: PointerEvent): ScreenPoint => {
    const rect = canvas.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }
  const report = (event: PointerEvent, down: boolean) => {
    const at = toView(placeOf(event))
    const hovers = event.pointerType !== 'touch'
    pointers.report({ id: event.pointerId, down, at, hovers, now: page.now() })
  }
  const onPointerDown = (event: Event) => {
    const pointer = event as PointerEvent
    away = false
    const touch = pointer.pointerType === 'touch'
    const wasShowing = showing()
    const reply = pointer.buttons & 1 ? speechAt(placeOf(pointer)) : null
    if (touch) {
      pointers.forgetHovering()
      setTouching(true)
      device = 'touch'
      setHands(1, 'touch')
      // Only what the player could see can have been meant. A choice, a Button or anything else to press may lie where a
      // finger would steer, and then it is that. Our own buttons are drawn on top of it.
      const taken = reply !== null || game.takesPress(toView(placeOf(pointer)))
      const steering = taken ? 'none' : needs.steering
      if (wasShowing && fingers.land(pointer.pointerId, placeOf(pointer), layout(), steering)) {
        capture(pointer.pointerId)
        fingersChanged()
        return
      }
    } else if (pointer.buttons & 1) {
      setTouching(false)
      device = 'mouse'
      // Whoever has a mouse has a keyboard beside it.
      if (hands[1] === 'touch') setHands(1, 'keyboard')
    }
    framed = false
    if (reply) answer ??= { reply, at: page.now() }
    if (pointer.buttons & 1) capture(pointer.pointerId)
    report(pointer, (pointer.buttons & 1) !== 0)
  }
  /** So that a drag that leaves the canvas is still ours. */
  const capture = (id: number) => {
    try {
      canvas.setPointerCapture(id)
    } catch {
      // It has already gone.
    }
  }
  const onPointerMove = (event: Event) => {
    const pointer = event as PointerEvent
    if (fingers.move(pointer.pointerId, placeOf(pointer), layout)) {
      fingersChanged()
      return
    }
    // Browsers say that a mouse moves when only the page under it has changed.
    const moved = pointer.clientX !== mouse?.x || pointer.clientY !== mouse?.y
    if (moved || pointer.buttons !== 0) framed = false
    mouse = { x: pointer.clientX, y: pointer.clientY }
    report(pointer, (pointer.buttons & 1) !== 0)
  }
  const onPointerUp = (event: Event) => {
    const pointer = event as PointerEvent
    if (fingers.lift(pointer.pointerId)) fingersChanged()
    else report(pointer, (pointer.buttons & 1) !== 0)
  }
  const onPointerCancel = (event: Event) => {
    const { pointerId } = event as PointerEvent
    if (fingers.lift(pointerId)) fingersChanged()
    else pointers.cancel(pointerId, page.now())
  }
  const onPointerLeave = (event: Event) => {
    const pointer = event as PointerEvent
    if (pointer.pointerType === 'touch' || pointer.buttons & 1) return
    pointers.report({
      id: pointer.pointerId,
      down: false,
      at: { x: -1, y: -1 },
      hovers: true,
      now: page.now(),
    })
  }
  const refuse = (event: Event) => event.preventDefault()

  // ---- Losing focus

  const release = () => {
    answer = null
    controls.release()
    pointers.release()
    pads.release()
    fingers.release()
    fingersChanged()
  }
  const onBlur = () => {
    away = true
    release()
  }
  const onFocus = () => {
    away = false
  }
  const onVisibility = () => {
    if (page.document.hidden) release()
  }

  const listeners: [EventTarget, string, (event: Event) => void][] = [
    [page.window, 'keydown', onKeyDown],
    [page.window, 'keyup', onKeyUp],
    [page.window, 'blur', onBlur],
    [page.window, 'focus', onFocus],
    [page.document, 'visibilitychange', onVisibility],
    [canvas, 'pointerdown', onPointerDown],
    [canvas, 'pointermove', onPointerMove],
    [canvas, 'pointerup', onPointerUp],
    [canvas, 'pointercancel', onPointerCancel],
    [canvas, 'pointerleave', onPointerLeave],
    [canvas, 'contextmenu', refuse],
  ]
  for (const [target, name, handler] of listeners) target.addEventListener(name, handler)
  // A finger on the game never scrolls or zooms the page, or selects anything.
  const style = { touchAction: 'none', userSelect: 'none', webkitUserSelect: 'none' }
  const before = Object.fromEntries(
    Object.keys(style).map((name) => [name, canvas.style[name as keyof typeof style] ?? '']),
  )
  Object.assign(canvas.style, style)
  touchView.onResize(redraw)

  const readPads = (): [PadState, PadState] => {
    // What another program is being told does not count here, now or later.
    if (away) pads.release()
    const states = pads.read()
    states.forEach(({ down }, i) => {
      const player = (i + 1) as 1 | 2
      follow(`pad${player} `, new Set([...down].map((name) => padSource(player, name))))
      if (down.size === 0) return
      setTouching(false)
      device = 'gamepad'
      setHands(player, 'gamepad')
    })
    return states
  }
  const input: InputDevice = {
    read() {
      const nowHeld = game.isHeld?.() === true
      if (nowHeld !== isHeld) {
        isHeld = nowHeld
        choose()
      }
      const [one, two] = readPads()
      const now = page.now()
      const thumb = fingers.state()
      const said = answer && now - answer.at <= FORGET_AFTER ? answer.reply : null
      answer = null
      const { held, pressed } = controls.read(now)
      const unseen = !framed
      // This frame still goes without it, so that the press that shows it neither moves it nor presses anything.
      // Whoever steers with a finger can press with one.
      if (unseen && !touching && (pressed & showsIt) !== 0 && game.hasHighlight()) framed = true
      // Two sticks for one player: opposite directions cancel.
      const axis = (n: number) => Math.round(Math.max(-1, Math.min(1, n)) * 127) + 0
      return {
        held,
        pressed,
        axes: [axis(one.x + thumb.x), axis(one.y + thumb.y), axis(two.x), axis(two.y)],
        pointers: pointers.read(now),
        reply: said,
        ...(unseen ? { unseen } : {}),
        ...(device === 'keyboard' ? {} : { device }),
      }
    },
    setProject(next) {
      project = next
      controls.setProject(next)
      names = null
      findNeeds()
    },
    setScene(next) {
      scene = next
      findNeeds()
    },
    setPreferences({ keys, swapGamepads }) {
      controls.setKeys(keys)
      keysOf = keys
      names = null
      pads.setSwap(swapGamepads)
    },
    release,
    destroy() {
      for (const [target, name, handler] of listeners) target.removeEventListener(name, handler)
      Object.assign(canvas.style, before)
      touchView.destroy()
    },
  }
  shown.set(input, () => framed)
  covering.set(input, () => covers)
  naming.set(input, () => {
    if (!project) return AS_WRITTEN
    // The buttons of the scene, also while a talk has put them away.
    names ??= fillKeys(project, {
      ...{ hands, used, letters, keys: keysOf, steering: all.steering },
      buttons: new Map(all.buttons.map(({ id, name }) => [id, name])),
    })
    return names
  })
  page.letters().then(
    (found) => {
      for (const [code, letter] of found) if (/^Key[A-Z]$/.test(code)) letters.set(code, letter)
      names = null
    },
    () => {},
  )
  return input
}

export const createClock = (handlers: ClockHandlers): Clock =>
  makeClock(handlers, {
    request: (frame) => requestAnimationFrame(frame),
    cancel: (id) => cancelAnimationFrame(id),
    document,
  })
