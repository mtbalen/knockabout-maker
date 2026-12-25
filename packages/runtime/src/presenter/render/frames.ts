// Which drawing of a Look is showing. Pure.
import type { Frame, Look, SceneView, Tileset } from '@knockabout/model'

export { drawingFor } from '../../sim/core/geometry.ts'

const beatsOf = (frame: Frame) => Math.max(1, frame.hold ?? 1)
/** `steps` is how long the Look has been showing. */
export function frameAt(
  frames: readonly Frame[],
  { fps, repeats }: Pick<Look, 'fps' | 'repeats'>,
  steps: number,
): Frame {
  const first = frames[0] as Frame
  if (frames.length === 1 || !(fps > 0)) return first
  // There and back shows the first and last once in each round.
  const order = repeats === 'backAndForth' ? [...frames, ...frames.slice(1, -1).reverse()] : frames
  let round = 0
  for (const frame of order) round += beatsOf(frame)
  let beat = Math.floor((Math.max(0, steps) * fps) / 60 + 1e-9)
  beat = repeats === 'once' ? Math.min(beat, round - 1) : beat % round
  for (const frame of order) {
    beat -= beatsOf(frame)
    if (beat < 0) return frame
  }
  return first
}

/**
 * 02 section 4: a `full` tile in the ground of an isometric scene stands from 0 up to its height, just as a block does. Copies walk over the
 * others, so those are only ever ground.
 */
export function standsUp(view: SceneView, tileset: Tileset, tile: number): boolean {
  const { shape, height } = tileset.tiles[tile - 1] ?? { shape: 'open', height: 0 }
  return view.kind === 'isometric' && shape === 'full' && height > 0
}
