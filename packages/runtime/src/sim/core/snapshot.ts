// Rewind: spec 07 section 2. A snapshot is a plain copy of every field that world.ts does not mark 'fixed' or 'out', from world.ts.
import { type Game, WORLD_FIELDS, type World } from './world.ts'

/** Opaque. Take it between steps, and give it back only to a runtime with the same document. */
export interface StateSnapshot {
  readonly step: number
  readonly scene: string
  /** The hash of the document it belongs to. */
  readonly project: string
  /** How it came about: road.ts. Only the recording needs it. */
  readonly road: string
  /** About how much memory it takes, for keeping within a limit. */
  readonly bytes: number
  readonly state: unknown
}

const KEPT = (Object.keys(WORLD_FIELDS) as (keyof World)[]).filter((key) =>
  ['hash', 'whenSet', 'carry'].includes(WORLD_FIELDS[key].keep),
)

/** Copies plain data. Anything else in the world would escape a snapshot, so it throws. */
export function copyPlain<T>(value: T, count?: { bytes: number }): T {
  if (typeof value !== 'object' || value === null) {
    if (typeof value === 'function' || typeof value === 'symbol')
      throw new Error('The world holds plain data only.')
    // A slot, and a box for a number with a fraction. Text is shared, not copied.
    if (count) count.bytes += typeof value === 'number' && !Number.isInteger(value) ? 24 : 8
    return value
  }
  if (count) count.bytes += 40 // Its header, its list of slots, and the slot that holds it.
  if (Array.isArray(value)) {
    const out = new Array(value.length)
    for (let i = 0; i < value.length; i++) out[i] = copyPlain(value[i], count)
    return out as T
  }
  const kind = Object.getPrototypeOf(value)
  if (kind !== Object.prototype && kind !== null) throw new Error('The world holds plain data only.')
  // Spreading first gives the copy the same hidden shape as the original, which takes a fraction of the memory of
  // an object built key by key.
  const out = { ...(value as Record<string, unknown>) }
  for (const key in out) {
    const inner = out[key]
    if (typeof inner === 'object' && inner !== null) out[key] = copyPlain(inner, count)
    else copyPlain(inner, count)
  }
  return out as T
}

export function takeSnapshot(world: World, project: string, road = ''): StateSnapshot {
  const count = { bytes: 0 }
  const state: Record<string, unknown> = {}
  for (const key of KEPT) state[key] = copyPlain(world[key], count)
  return { step: world.step, scene: world.scene, project, road, bytes: count.bytes, state }
}
/** A world exactly as it was. The snapshot stays good for another time. */
export function worldFrom(snapshot: StateSnapshot, game: Game, blank: World): World {
  return { ...blank, ...copyPlain(snapshot.state as Partial<World>), game }
}
