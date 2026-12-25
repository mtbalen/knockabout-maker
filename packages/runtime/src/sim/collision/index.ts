// Grids, sweeps and contacts: spec 03 sections 5 and 7. What the rest of the simulation may call.
import type { Obstacle, SweepHit } from '../core/index.ts'

export { partCars } from './cars.ts'
export { findContacts } from './contacts.ts'
export { fitShapes } from './fit.ts'
export { overlapping } from './overlapping.ts'
export { type Room, roomFor } from './room.ts'
export { oppositeSide } from './shapes.ts'
export { sweep } from './sweep.ts'

export interface SweepOptions {
  /**
   * 'axes': east-west, then north-south, then height, stopping each axis alone and sliding along what it meets.
   * 'path': along the straight line, stopping at the first thing hit. Ask again for the rest of the move.
   */
  mode: 'axes' | 'path'
  /** Edges of the scene, or of the view on a fixed layer, that stop it. The ground at height 0 always does. */
  edges?: readonly (0 | 90 | 180 | 270)[]
  /** One-way ledges stop it when it comes down on them. Default true; false drops through all of them. */
  ledges?: boolean
  /** Never stopped by these: a ledge being dropped through, or the lift that is pushing it. */
  ignore?: readonly Obstacle[]
  /** Only asks. Nothing is written to world.hits, so no contact comes of it. */
  probe?: boolean
}
export interface SweepResult {
  /** Where it ends, on the 1/1024 grid. */
  x: number
  y: number
  height: number
  /**
   * What stopped it, by time. In 'axes' mode, everything it met at the same moment: a walker on a join of two tiles gets
   * both. In 'path' mode, one entry, or one for each axis at a corner.
   */
  hits: SweepHit[]
  /** Solids it was already inside. They never stop it until the two have separated. */
  inside: Obstacle[]
}
