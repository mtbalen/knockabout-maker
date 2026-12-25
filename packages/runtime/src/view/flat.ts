import type { Box, Camera, DrawItem, GroundArea, GroundPoint, Rect, ScreenPoint } from './types.ts'

// Height is part of every signature, because an isometric view needs it. A flat view keeps heights but ignores them.
export const toScreen = (p: GroundPoint, _height: number): ScreenPoint => ({ x: p.x, y: p.y })
export const toGround = (s: ScreenPoint, _height: number): GroundPoint => ({ x: s.x, y: s.y })

export function visibleGround(camera: Camera): GroundArea {
  const [w, h] = [camera.width / 2, camera.height / 2]
  return { x0: camera.x - w, y0: camera.y - h, x1: camera.x + w, y1: camera.y + h }
}
export const outline = ({ x0, y0, x1, y1 }: Box): Rect => ({ x0, y0, x1, y1 })

/** By layer, then z, then order number. */
export function drawOrder<T extends DrawItem>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.layer - b.layer || a.z - b.z || a.order - b.order)
}
export function isHit({ box, shape }: DrawItem, s: ScreenPoint): boolean {
  if (shape === 'none') return false
  if (shape === 'box') return s.x >= box.x0 && s.x < box.x1 && s.y >= box.y0 && s.y < box.y1
  const r = (box.x1 - box.x0) / 2
  const dx = s.x - (box.x0 + r)
  const dy = s.y - (box.y0 + r)
  return dx * dx + dy * dy < r * r
}
