// Spec 03 section 7. Ground x runs down-right, y down-left, height straight up. Only + - and halving, so positions on
// the 1/1024 grid convert exactly both ways.
import type { Box, Camera, DrawItem, GroundArea, GroundPoint, Rect, ScreenPoint } from './types.ts'

export { drawOrder } from './order.ts'

export const toScreen = (p: GroundPoint, height: number): ScreenPoint => ({
  x: p.x - p.y,
  y: (p.x + p.y) / 2 - height,
})
export const toGround = (s: ScreenPoint, height: number): GroundPoint => ({
  x: s.y + height + s.x / 2,
  y: s.y + height - s.x / 2,
})

/** The view is a diamond on the ground. This is the rectangle around it. */
export function visibleGround({ x, y, width, height }: Camera): GroundArea {
  const reach = height / 2 + width / 4
  const middle = toGround({ x, y }, 0)
  return { x0: middle.x - reach, y0: middle.y - reach, x1: middle.x + reach, y1: middle.y + reach }
}
export const outline = ({ x0, y0, z0, x1, y1, z1 }: Box): Rect => ({
  x0: x0 - y1,
  y0: (x0 + y0) / 2 - z1,
  x1: x1 - y0,
  y1: (x1 + y1) / 2 - z0,
})

/**
 * Inside the solid as drawn: a hexagon, bounded by its ranges of x - y, x - z and y - z. Every point of a line of
 * sight has the same three. A circle is tested as its box. The first edge counts and the last does not, as in a flat view.
 */
export function isHit({ box: b, shape }: DrawItem, s: ScreenPoint): boolean {
  if (shape === 'none') return false
  const { x, y } = toGround(s, 0)
  return (
    s.x >= b.x0 - b.y1 &&
    s.x < b.x1 - b.y0 &&
    x >= b.x0 - b.z1 &&
    x < b.x1 - b.z0 &&
    y >= b.y0 - b.z1 &&
    y < b.y1 - b.z0
  )
}
