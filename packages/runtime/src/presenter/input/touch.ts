// Controls on the screen: spec 03 section 8. What a scene needs, where it goes, and which finger holds what. No DOM.
import { type ControlId, indexProject, type ProjectDoc, type SceneId, TRAITS } from '@knockabout/model'
import { controlsUsed } from '../../controls-used.ts'
import { thingsUsed } from '../../scene-uses.ts'
import type { Rect, ScreenPoint } from '../../view/index.ts'
import { type Direction, isDirection } from './controls.ts'
import { fromStick, stickWays } from './pads.ts'

/** What is on the left. */
export type Steering = 'stick' | 'arrows' | 'none'
export interface TouchNeeds {
  steering: Steering
  /** At most three, the most important first. */
  buttons: TouchButton[]
}
export interface TouchButton {
  id: ControlId
  /** What is drawn on it. */
  label: string
  /** What a screen reader says. */
  name: string
  /** Does a press of it go on with a talk, or choose? */
  answers?: boolean
}
export const NO_NEEDS: TouchNeeds = { steering: 'none', buttons: [] }
const MOST_BUTTONS = 3
/** The names that a new control starts with, and what is drawn for one that still has it. */
const PLAIN: Readonly<Record<string, { name: string; label: string }>> = {
  action1: { name: 'Action 1', label: '1' },
  action2: { name: 'Action 2', label: '2' },
  pause: { name: 'Pause', label: 'II' },
}
/** The name its maker gave it. */
function wordsOn(role: string | undefined, given: string): { name: string; label: string } {
  const plain = PLAIN[role ?? ''] ?? { name: 'Button', label: '•' }
  const name = given.trim()
  return name === '' || name.toLowerCase() === plain.name.toLowerCase() ? plain : { name, label: name }
}
const RANK = ['action1', 'action2', undefined, 'pause']

/** Player 1's controls that this scene really uses. */
export function touchNeeds(project: ProjectDoc, sceneId: SceneId): TouchNeeds {
  const index = indexProject(project)
  const scene = index.scenes.get(sceneId)
  if (!scene) return NO_NEEDS
  const used = controlsUsed(project, sceneId)
    .map((id) => index.controls.get(id))
    .filter((control) => control?.player === 1)
    .filter((control) => control !== undefined)
  const ways = new Set(used.map(({ role }) => role).filter(isDirection))
  // A Car steers by the stick itself, whatever the project's controls are.
  const drives = [...thingsUsed(index, scene)].some((id) =>
    index.things
      .get(id)
      ?.traits.some(
        ({ type, settings }) =>
          type === 'car' &&
          (settings.controlledBy ?? TRAITS.car.settings.controlledBy?.default) === 'player1',
      ),
  )
  const sideways = !ways.has('up') && !ways.has('down')
  const buttons = used
    .filter(({ role, touch }) => !isDirection(role) && touch !== false)
    .sort((a, b) => RANK.indexOf(a.role) - RANK.indexOf(b.role))
    .slice(0, MOST_BUTTONS)
    .map(({ id, name, role }) => ({
      id,
      ...wordsOn(role, name),
      ...(role === 'action1' ? { answers: true } : {}),
    }))
  if (drives) return { steering: 'stick', buttons }
  return { steering: ways.size === 0 ? 'none' : sideways ? 'arrows' : 'stick', buttons }
}

/** While a talk holds the scene nothing can be steered, and only Action 1 does anything. */
export const talkNeeds = ({ buttons }: TouchNeeds): TouchNeeds => ({
  steering: 'none',
  buttons: buttons.filter(({ answers }) => answers),
})

/** Everything in CSS pixels, from the top left of the canvas. */
export interface TouchArea {
  width: number
  height: number
  /** The game's picture, without the bars around it. */
  view: Rect
  /** Kept clear for notches and rounded corners. */
  safe: { left: number; right: number; top: number; bottom: number }
}
export interface Circle extends ScreenPoint {
  r: number
}
export interface TouchLayout {
  /** A finger that lands here steers. */
  zone: Rect | null
  /** Where the stick or the arrows are drawn while no finger is on them. */
  rest: Circle
  buttons: (Circle & TouchButton)[]
}
/** From the middle of the stick to as far as it goes. */
export const STICK_REACH = 56
/** The two arrows, and how far each is from the middle. */
export const ARROWS = { r: STICK_REACH * 0.62, apart: STICK_REACH * 0.7 }
const BUTTON = 34
const GAP = 14
const MARGIN = 16

export function layOut(area: TouchArea, needs: TouchNeeds): TouchLayout {
  const { width, height, view, safe } = area
  const room = { x0: safe.left, y0: safe.top, x1: width - safe.right, y1: height - safe.bottom }
  const need = 2 * (BUTTON + GAP / 2)
  const bars = {
    bottom: room.y1 - view.y1,
    right: room.x1 - view.x1,
    left: view.x0 - room.x0,
  }
  // An upright phone: everything in the bar below. Otherwise each side in its own bar, if it is wide enough.
  const below = bars.bottom >= 2 * STICK_REACH + 2 * MARGIN
  const zone: Rect = below
    ? { x0: room.x0, y0: view.y1, x1: room.x0 + (room.x1 - room.x0) * 0.45, y1: room.y1 }
    : bars.left >= 2 * STICK_REACH + MARGIN
      ? { x0: room.x0, y0: room.y0, x1: view.x0, y1: room.y1 }
      : {
          x0: room.x0,
          y0: room.y0 + (room.y1 - room.y0) * 0.25,
          x1: room.x0 + (room.x1 - room.x0) * 0.4,
          y1: room.y1,
        }
  const rest: Circle = below
    ? {
        x: Math.min((zone.x0 + zone.x1) / 2, zone.x0 + MARGIN + 1.5 * STICK_REACH),
        y: (zone.y0 + zone.y1) / 2,
        r: STICK_REACH,
      }
    : {
        x: Math.min((zone.x0 + zone.x1) / 2, zone.x0 + MARGIN + STICK_REACH),
        y: zone.y1 - MARGIN - STICK_REACH,
        r: STICK_REACH,
      }
  const last = { x: room.x1 - MARGIN - BUTTON, y: below ? rest.y : room.y1 - MARGIN - BUTTON }
  const inBar = !below && bars.right >= need
  if (inBar) last.x = (view.x1 + room.x1) / 2
  const next = 2 * BUTTON + GAP
  // The third stays out of the picture too.
  if (below && needs.buttons.length > 2)
    last.y = Math.min(room.y1 - MARGIN - BUTTON, Math.max(last.y, view.y1 + BUTTON + next * 0.87))
  // In a bar, one above the other. Otherwise the second is beside the first, and the third above them.
  const places = inBar
    ? [0, 1, 2].map((i) => ({ x: last.x, y: last.y - i * next }))
    : [last, { x: last.x - next, y: last.y }, { x: last.x - next / 2, y: last.y - next * 0.87 }]
  return {
    zone: needs.steering === 'none' ? null : zone,
    rest,
    buttons: needs.buttons.map((button, i) => ({ ...button, ...(places[i] as ScreenPoint), r: BUTTON })),
  }
}

/** What the controls cover while no finger is on them: a stick that a thumb has moved is there for a moment only. */
export function coveredBy({ rest, buttons }: TouchLayout, steering: Steering): Rect[] {
  const across = steering === 'arrows' ? ARROWS.apart + ARROWS.r : STICK_REACH
  const high = steering === 'arrows' ? ARROWS.r : STICK_REACH
  const square = ({ x, y }: ScreenPoint, w: number, h: number) => ({
    x0: x - w,
    y0: y - h,
    x1: x + w,
    y1: y + h,
  })
  return [
    ...(steering === 'none' ? [] : [square(rest, across, high)]),
    ...buttons.map((button) => square(button, button.r, button.r)),
  ]
}

type Finger =
  | { kind: 'stick'; base: ScreenPoint; at: ScreenPoint }
  | { kind: 'arrows'; side: 'left' | 'right' }
  | { kind: 'button'; id: ControlId }
/** What the fingers on controls are doing. */
export interface TouchState {
  /** From -1 to 1. */
  x: number
  y: number
  ways: ReadonlySet<Direction>
  buttons: ReadonlySet<ControlId>
  /** The stick where the finger put it. */
  stick: { base: ScreenPoint; at: ScreenPoint } | null
}
export interface TouchFingers {
  /** True if the finger landed on a control. It then belongs to it until it lifts, wherever it slides. */
  land(id: number, at: ScreenPoint, layout: TouchLayout, steering: Steering): boolean
  /** True if the finger belongs to a control. */
  move(id: number, at: ScreenPoint, layout: () => TouchLayout): boolean
  lift(id: number): boolean
  release(): void
  /** Lets go of controls that a new scene does not show. */
  keepOnly(needs: TouchNeeds): void
  state(): TouchState
}
const isIn = (rect: Rect, { x, y }: ScreenPoint) => x >= rect.x0 && x < rect.x1 && y >= rect.y0 && y < rect.y1

export function makeFingers(): TouchFingers {
  const fingers = new Map<number, Finger>()
  /** Fingers whose control has gone. They are still not the pointer. */
  const idle = new Set<number>()
  let ways = new Set<Direction>()

  const sideOf = (at: ScreenPoint, layout: TouchLayout) => (at.x < layout.rest.x ? 'left' : 'right')
  const push = (finger: Finger & { kind: 'stick' }) => {
    const { base, at } = finger
    return fromStick((at.x - base.x) / STICK_REACH, (at.y - base.y) / STICK_REACH)
  }
  const update = () => {
    const next = new Set<Direction>()
    for (const finger of fingers.values()) {
      if (finger.kind === 'arrows') next.add(finger.side)
      if (finger.kind !== 'stick') continue
      const { x, y } = push(finger)
      const was = (way: string) => ways.has(way.toLowerCase() as Direction)
      for (const way of stickWays(x, y, was)) next.add(way.toLowerCase() as Direction)
    }
    ways = next
  }
  return {
    land(id, at, layout, steering) {
      idle.delete(id)
      // A little more than what is drawn, because thumbs miss.
      const button = layout.buttons.find(({ x, y, r }) => Math.hypot(at.x - x, at.y - y) <= r + GAP / 2)
      const steered = [...fingers.values()].some(({ kind }) => kind !== 'button')
      if (button) fingers.set(id, { kind: 'button', id: button.id })
      else if (!layout.zone || steered || steering === 'none' || !isIn(layout.zone, at)) return false
      else if (steering === 'arrows') fingers.set(id, { kind: 'arrows', side: sideOf(at, layout) })
      else fingers.set(id, { kind: 'stick', base: at, at })
      update()
      return true
    },
    move(id, at, layout) {
      const finger = fingers.get(id)
      if (!finger) return idle.has(id)
      // The two arrows are one control: a thumb rocks between them.
      if (finger.kind === 'arrows') finger.side = sideOf(at, layout())
      if (finger.kind === 'stick') {
        finger.at = at
        // The base is pulled along, so that turning back acts at once.
        const [dx, dy] = [at.x - finger.base.x, at.y - finger.base.y]
        const over = 1 - STICK_REACH / Math.max(STICK_REACH, Math.hypot(dx, dy))
        finger.base = { x: finger.base.x + dx * over, y: finger.base.y + dy * over }
      }
      update()
      return true
    },
    lift(id) {
      const mine = fingers.delete(id)
      update()
      return idle.delete(id) || mine
    },
    release() {
      for (const id of fingers.keys()) idle.add(id)
      fingers.clear()
      update()
    },
    keepOnly({ steering, buttons }) {
      for (const [id, finger] of fingers) {
        const kept =
          finger.kind === 'button'
            ? buttons.some((button) => button.id === finger.id)
            : finger.kind === steering
        if (kept) continue
        fingers.delete(id)
        idle.add(id)
      }
      update()
    },
    state() {
      const all = [...fingers.values()]
      const stick = all.find((finger) => finger.kind === 'stick')
      return {
        ...(stick ? push(stick) : { x: 0, y: 0 }),
        ways,
        buttons: new Set(all.flatMap((finger) => (finger.kind === 'button' ? [finger.id] : []))),
        stick: stick ? { base: stick.base, at: stick.at } : null,
      }
    },
  }
}
