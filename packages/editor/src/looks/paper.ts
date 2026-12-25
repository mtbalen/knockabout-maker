// How large the paper is, and how much larger it could be. Pure.
import { type Box, blank, laid, type Raster } from './raster.ts'

/** A drawing may be this many units wide and high. */
export const LARGEST = 512

/** The drawing stays in the middle. */
export const onPaper = (raster: Raster, width: number, height: number): Raster =>
  laid(blank(width, height), raster, {
    x: Math.floor((width - raster.width) / 2),
    y: Math.floor((height - raster.height) / 2),
  })

/**
 * The paper on which a stroke that reaches this far has room, in pixels. Null: it has room already, but for less than
 * a unit, or the paper cannot grow. It grows on both sides, so the middle stays the middle, and to no more than twice
 * its size, because a hand may slip far away.
 */
export function roomFor(
  { width, height }: Pick<Raster, 'width' | 'height'>,
  reach: Box,
  density: number,
): { width: number; height: number } | null {
  const grown = (size: number, from: number, to: number) => {
    const over = Math.max(-from, to - size)
    if (over < density) return size
    const step = 8 * density
    const most = Math.min(size, LARGEST * density - size)
    return size + 2 * Math.floor(Math.max(0, Math.min(Math.ceil((over + density) / step) * step, most / 2)))
  }
  const next = {
    width: grown(width, reach.x, reach.x + reach.w),
    height: grown(height, reach.y, reach.y + reach.h),
  }
  return next.width === width && next.height === height ? null : next
}
