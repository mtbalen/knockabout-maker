// Changing the shape a Look touches with, and its anchor. Pure.
import type { Look } from '@knockabout/model'

export type Touch = Pick<Look, 'shape' | 'anchor'>
export type Part = 'whole' | 'nw' | 'ne' | 'sw' | 'se' | 'round' | 'anchor'
/** One part moved by whole units. The shape stays where it is on the drawing when the anchor moves. */
export function movedPart({ shape, anchor }: Touch, part: Part, dx: number, dy: number): Touch {
  if (part === 'anchor') {
    const next = { x: anchor.x + dx, y: anchor.y + dy }
    return shape.kind === 'none'
      ? { shape, anchor: next }
      : { shape: { ...shape, x: shape.x - dx, y: shape.y - dy }, anchor: next }
  }
  if (shape.kind === 'none') return { shape, anchor }
  if (part === 'whole') return { shape: { ...shape, x: shape.x + dx, y: shape.y + dy }, anchor }
  if (shape.kind === 'circle') return { shape: { ...shape, r: Math.max(1, shape.r + dx) }, anchor }
  const [west, north] = [part === 'nw' || part === 'sw', part === 'nw' || part === 'ne']
  const w = Math.max(1, shape.w + (west ? -dx : dx))
  const h = Math.max(1, shape.h + (north ? -dy : dy))
  return {
    shape: {
      ...shape,
      ...{ x: west ? shape.x + shape.w - w : shape.x, y: north ? shape.y + shape.h - h : shape.y, w, h },
    },
    anchor,
  }
}
