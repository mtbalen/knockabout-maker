// Named controls, and what holds them down. Everything that can be pressed is a source with a name: a key, a button
// of a player's gamepad, a direction of a stick, a button on the screen. A control is held while any of its sources is.
import { type Control, type ControlId, type ProjectDoc, usableControls } from '@knockabout/model'
import { controlBits } from '../../sim/core/input.ts'

export type Source = string
export type Direction = 'left' | 'right' | 'up' | 'down'
export const DIRECTIONS: readonly Direction[] = ['left', 'right', 'up', 'down']
export const keySource = (code: string): Source => `key ${code}`
export const padSource = (player: 1 | 2, name: string): Source => `pad${player} ${name}`
export const buttonSource = (control: ControlId): Source => `button ${control}`
export const stickSource = (way: Direction): Source => `stick ${way}`
const LEFT_STICK = {
  left: 'leftStickLeft',
  right: 'leftStickRight',
  up: 'leftStickUp',
  down: 'leftStickDown',
}

/** A press that nobody read for this long was meant for something else, such as the pause menu. Milliseconds. */
export const FORGET_AFTER = 1000
/** Never given to a game, so that keyboard users can always leave it. */
const RESERVED = 'Tab'

export const isDirection = (role: Control['role']): role is Direction =>
  (DIRECTIONS as readonly (string | undefined)[]).includes(role)

function sourcesOf(control: Control, keys: Readonly<Record<string, readonly string[]>>): Source[] {
  const { id, player, role } = control
  const mine = Object.hasOwn(keys, id) ? (keys[id] ?? control.keys) : control.keys
  const sources = mine.filter((code) => code !== RESERVED).map(keySource)
  sources.push(...control.gamepad.map((name) => padSource(player, name)))
  // Spec 03 section 8: directions are the D-pad and the left stick, whether or not the list names the stick.
  if (isDirection(role)) sources.push(padSource(player, LEFT_STICK[role]))
  if (player === 1) {
    sources.push(buttonSource(id))
    if (isDirection(role)) sources.push(stickSource(role))
  }
  return sources
}

export interface Controls {
  setProject(project: ProjectDoc): void
  /** Control id to keys, in place of the project's. */
  setKeys(keys: Readonly<Record<string, readonly string[]>>): void
  /** Is this source bound to a control? */
  uses(source: Source): boolean
  boundTo(source: Source): readonly ControlId[]
  down(source: Source, now: number): void
  up(source: Source): void
  /** The sources that are down and start like this. */
  downLike(start: string): Source[]
  release(): void
  /** The bits for one input frame. A press is given once. */
  read(now: number): { held: number; pressed: number }
}
export function makeControls(): Controls {
  let controls: Control[] = []
  let bits: ReadonlyMap<ControlId, number> = new Map()
  let keys: Readonly<Record<string, readonly string[]>> = {}
  let bound = new Map<Source, ControlId[]>()
  const down = new Set<Source>()
  /** Controls that went down since the last read, and when. By id, because a live edit may move their bits. */
  const pressed = new Map<ControlId, number>()

  const bind = () => {
    bound = new Map()
    for (const control of controls) {
      for (const source of new Set(sourcesOf(control, keys))) {
        bound.set(source, [...(bound.get(source) ?? []), control.id])
      }
    }
  }
  const held = () => new Set([...down].flatMap((source) => bound.get(source) ?? []))
  return {
    setProject(project) {
      controls = usableControls(project.controls)
      bits = controlBits(project.controls)
      bind()
    },
    setKeys(next) {
      keys = next
      bind()
    },
    uses: (source) => bound.has(source),
    boundTo: (source) => bound.get(source) ?? [],
    down(source, now) {
      if (down.has(source)) return
      const already = held()
      // A second key of a control that is held is not another press.
      for (const id of bound.get(source) ?? []) if (!already.has(id)) pressed.set(id, now)
      down.add(source)
    },
    up(source) {
      down.delete(source)
    },
    downLike: (start) => [...down].filter((source) => source.startsWith(start)),
    release() {
      down.clear()
      pressed.clear()
    },
    read(now) {
      const out = { held: 0, pressed: 0 }
      const holding = held()
      for (const id of holding) out.held |= bits.get(id) ?? 0
      for (const [id, at] of pressed) {
        if (holding.has(id) || now - at <= FORGET_AFTER) out.pressed |= bits.get(id) ?? 0
      }
      pressed.clear()
      return out
    },
  }
}
