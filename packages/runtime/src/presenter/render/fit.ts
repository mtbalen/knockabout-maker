// Where the view falls on the canvas, and how finely it is drawn. Pure arithmetic: spec 03 section 4, "Modes and scaling".
import type { ScreenPoint, ViewSize } from '../../view/index.ts'

const MOST_RATIO = 2
const MOST_PIXELS = 2560 * 1440
/** Mali and others refuse larger textures. Spec 03 section 4. */
const LARGEST = 4096

export interface Fit extends ViewSize {
  /** Device pixels of the canvas for each CSS pixel. Lower than the screen's where the drawing would be too large. */
  ratio: number
  /** Device pixels for each unit. */
  scale: number
  /** Where the top left of the view is, in whole device pixels. */
  left: number
  top: number
}
/**
 * The view whole and centred, on a canvas of this many CSS pixels. `part` below 1 draws it with fewer pixels than the
 * screen has, and the browser enlarges it.
 */
export function fitView(css: ViewSize, pixelRatio: number, view: ViewSize, part = 1): Fit {
  let ratio = Math.min(MOST_RATIO, pixelRatio > 0 ? pixelRatio : 1)
  const pixels = css.width * css.height * ratio * ratio
  if (pixels > MOST_PIXELS) ratio *= Math.sqrt(MOST_PIXELS / pixels)
  ratio *= part
  const width = Math.max(1, Math.floor(css.width * ratio + 1e-6))
  const height = Math.max(1, Math.floor(css.height * ratio + 1e-6))
  const scale = Math.min(width / view.width, height / view.height)
  return {
    width,
    height,
    ratio,
    scale,
    left: Math.round((width - view.width * scale) / 2),
    top: Math.round((height - view.height * scale) / 2),
  }
}
/** From CSS pixels of the canvas to pixels of the view. */
export const toView = ({ ratio, scale, left, top }: Fit, point: ScreenPoint): ScreenPoint => ({
  x: (point.x * ratio - left) / scale,
  y: (point.y * ratio - top) / scale,
})
/** Pixel art is enlarged by a whole number that covers the screen, and then reduced to fit. */
export function enlargement(scale: number, view: ViewSize): number {
  const most = Math.max(1, Math.floor(LARGEST / Math.max(view.width, view.height)))
  return Math.min(most, Math.max(1, Math.ceil(scale - 1e-6)))
}
