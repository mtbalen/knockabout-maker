// Mouse and fingers, as the simulation sees them: spec 03 section 8. Browser events come at any time; steps take one
// change of each pointer at a time, so a tap shorter than a step is still a press and then a release.
import type { PointerFrame } from '../../sim/core/input.ts'
import type { ScreenPoint, ViewSize } from '../../view/index.ts'
import { FORGET_AFTER } from './controls.ts'

export interface PointerReport {
  id: number
  /** The first button, or a finger. */
  down: boolean
  /** In pixels of the view. It may be outside. */
  at: ScreenPoint
  /** It stays when it lets go. */
  hovers: boolean
  now: number
}
interface Change {
  kind: 'press' | 'move' | 'lift' | 'hover' | 'gone'
  at: ScreenPoint
  now: number
}
interface Known {
  id: number
  hovers: boolean
  /** As last read. Null until then. */
  state: PointerFrame['state'] | null
  at: ScreenPoint
  changes: Change[]
  /** The order in which they went down. */
  landed: number
}
/** The most in one input frame. */
const MOST = 5

export interface Pointers {
  report(report: PointerReport): void
  /** The browser took it away, as when a finger becomes a system gesture. It lets go where it was. */
  cancel(id: number, now: number): void
  /** Drops those that only hover, because the player has touched the screen instead. */
  forgetHovering(): void
  release(): void
  read(now: number): PointerFrame[]
}
export function makePointers(sizeOf: () => ViewSize): Pointers {
  const known = new Map<number, Known>()
  /** Pressed outside the view, or held when everything was let go. They count again once they are up. */
  const ignored = new Set<number>()
  let landings = 0

  const isDown = (pointer: Known): boolean => {
    const kind = pointer.changes.at(-1)?.kind
    return kind ? kind === 'press' || kind === 'move' : pointer.state === 'down'
  }
  const queue = (pointer: Known, change: Change) => {
    const last = pointer.changes.at(-1)
    // Only the newest place matters between presses.
    if (last?.kind === 'move' || last?.kind === 'hover' || last?.kind === 'gone') pointer.changes.pop()
    pointer.changes.push(change)
  }
  const inside = ({ x, y }: ScreenPoint) => {
    const { width, height } = sizeOf()
    return x >= 0 && y >= 0 && x < width && y < height
  }
  const atEdge = ({ x, y }: ScreenPoint): ScreenPoint => {
    const { width, height } = sizeOf()
    return { x: Math.min(width, Math.max(0, x)), y: Math.min(height, Math.max(0, y)) }
  }
  /** Presses that came and went long ago, while no steps ran. */
  const dropOld = (pointer: Known, now: number) => {
    for (;;) {
      if (pointer.changes[0]?.kind !== 'press') return
      const end = pointer.changes.findIndex(({ kind }) => kind === 'lift')
      const lift = pointer.changes[end]
      if (!lift || now - lift.now <= FORGET_AFTER) return
      pointer.changes.splice(0, end + 1)
    }
  }
  const advance = (pointer: Known, now: number) => {
    dropOld(pointer, now)
    const change = pointer.changes.shift()
    if (!change) {
      if (pointer.state === 'up') pointer.state = pointer.hovers ? 'hover' : null
      return
    }
    pointer.at = change.at
    if (change.kind === 'press') pointer.landed = ++landings
    const states = { press: 'down', move: 'down', lift: 'up', hover: 'hover', gone: null } as const
    pointer.state = states[change.kind]
  }
  return {
    report({ id, down, at, hovers, now }) {
      if (ignored.has(id)) {
        if (down) return
        ignored.delete(id)
      }
      const pointer: Known = known.get(id) ?? { id, hovers, state: null, at, changes: [], landed: 0 }
      const was = isDown(pointer)
      if (down && !was && !inside(at)) {
        ignored.add(id)
        if (known.has(id)) queue(pointer, { kind: 'gone', at: atEdge(at), now })
        return
      }
      known.set(id, pointer)
      if (down) queue(pointer, { kind: was ? 'move' : 'press', at: atEdge(at), now })
      else if (was) {
        queue(pointer, { kind: 'lift', at: atEdge(at), now })
        // Firefox does not say that a mouse has left when it lets go outside.
        if (hovers && !inside(at)) queue(pointer, { kind: 'gone', at: atEdge(at), now })
      } else if (hovers) queue(pointer, { kind: inside(at) ? 'hover' : 'gone', at: atEdge(at), now })
    },
    cancel(id, now) {
      ignored.delete(id)
      const pointer = known.get(id)
      if (!pointer || !isDown(pointer)) return
      queue(pointer, { kind: 'lift', at: pointer.changes.at(-1)?.at ?? pointer.at, now })
    },
    forgetHovering() {
      for (const pointer of known.values()) if (!isDown(pointer) && pointer.hovers) known.delete(pointer.id)
    },
    release() {
      for (const pointer of known.values()) if (isDown(pointer)) ignored.add(pointer.id)
      known.clear()
    },
    read(now) {
      for (const pointer of known.values()) {
        advance(pointer, now)
        if (pointer.state === null && pointer.changes.length === 0) known.delete(pointer.id)
      }
      const order = (pointer: Known) =>
        pointer.state === 'hover' ? Number.POSITIVE_INFINITY : pointer.landed
      return [...known.values()]
        .filter((pointer) => pointer.state !== null)
        .sort((a, b) => (order(a) === order(b) ? a.id - b.id : order(a) - order(b)))
        .slice(0, MOST)
        .map(({ id, state, at }) => ({
          id,
          state: state as PointerFrame['state'],
          x: Math.round(at.x * 16),
          y: Math.round(at.y * 16),
        }))
    },
  }
}
