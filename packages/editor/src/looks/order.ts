// The order in which frames show, one entry for each beat. As in the game: presenter/render/frames.ts.
import type { Frame, Look } from '@knockabout/model'

export function orderOf(frames: readonly Pick<Frame, 'hold'>[], repeats: Look['repeats']): number[] {
  const all = frames.map((_, i) => i)
  const order = repeats === 'backAndForth' ? [...all, ...all.slice(1, -1).reverse()] : all
  const beats = order.flatMap((i) => Array.from({ length: Math.max(1, frames[i]?.hold ?? 1) }, () => i))
  // Once: the last one stays a while, and then the small picture begins again.
  return repeats === 'once' ? [...beats, ...Array.from({ length: 8 }, () => all.length - 1)] : beats
}
