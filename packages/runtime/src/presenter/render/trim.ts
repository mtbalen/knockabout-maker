// The clear edges of a frame, which take no room on a page: spec 03 section 4. Only the drawing knows of them. Anchors, shapes, `fill`
// and the project go by the whole frame.
import type { AssetId, Frame } from '@knockabout/model'
import { GRID, type Size } from './pack.ts'

export interface Box {
  x: number
  y: number
  w: number
  h: number
}
/** The part of each frame that is not clear, in picture pixels from the top left of the frame. */
export type Boxes = ReadonlyMap<string, Box>
export const boxKey = ({ image, x, y, w, h }: Frame): string => [image, x, y, w, h].join()

/** Scaled pictures may spread this far beyond their last pixel. */
const SPILL = 2

/**
 * What is left of a part of a picture without rows and columns whose alpha is 0, from the top left of that part. One with nothing on it
 * keeps one clear pixel. `across` is how wide the whole picture is.
 */
export function boxOf(data: Uint8ClampedArray, across: number, { x, y, w, h }: Box): Box {
  const clear = (from: number, count: number, step: number) => {
    for (let i = 0, at = from * 4 + 3; i < count; i++, at += step * 4) if (data[at] !== 0) return false
    return true
  }
  const row = (n: number) => clear((y + n) * across + x, w, 1)
  let top = 0
  while (top < h && row(top)) top++
  if (top === h) return { x: 0, y: 0, w: 1, h: 1 }
  let bottom = h
  while (row(bottom - 1)) bottom--
  const column = (n: number) => clear((y + top) * across + x + n, bottom - top, across)
  let left = 0
  while (column(left)) left++
  let right = w
  while (column(right - 1)) right--
  return { x: left, y: top, w: right - left, h: bottom - top }
}

/**
 * The part of a frame that goes on a page, in page pixels. `size` is the whole frame there. Its left and top stay on the grid, so that the
 * smaller copies of a page come out as they would from the whole frame.
 */
export function partOf(frame: Size, box: Box | undefined, size: Size, smooth: boolean): Box {
  // Drawn pixels have hard edges. Where one falls on the middle of a screen pixel, a smaller picture could choose the other side.
  if (!box || !smooth) return { x: 0, y: 0, w: size.width, h: size.height }
  const along = (from: number, length: number, all: number, onPage: number): [number, number] => {
    const k = onPage / all
    const more = Number.isInteger(k) ? 0 : SPILL
    const start = Math.floor(Math.max(0, Math.floor(from * k) - more) / GRID) * GRID
    return [start, Math.min(onPage, Math.ceil((from + length) * k) + more) - start]
  }
  const [x, w] = along(box.x, box.w, frame.width, size.width)
  const [y, h] = along(box.y, box.h, frame.height, size.height)
  return { x, y, w, h }
}

/** Canvases beyond this many pixels stay empty on some devices, and an empty one would trim everything away. */
const LARGEST_READ = 4096 * 4096

/** Finds the boxes of frames of one picture. A frame that cannot be read counts as full. */
export function readBoxes(bitmap: ImageBitmap, frames: readonly Frame[], found: Map<string, Box>): void {
  // Once for the whole picture, because each reading is slow in WebKit.
  const all = {
    x: Math.max(0, Math.min(...frames.map(({ x }) => x))),
    y: Math.max(0, Math.min(...frames.map(({ y }) => y))),
    x1: Math.min(bitmap.width, Math.max(...frames.map(({ x, w }) => x + w))),
    y1: Math.min(bitmap.height, Math.max(...frames.map(({ y, h }) => y + h))),
  }
  const [wide, high] = [all.x1 - all.x, all.y1 - all.y]
  if (!(wide > 0 && high > 0 && wide * high <= LARGEST_READ)) return
  const canvas = document.createElement('canvas')
  Object.assign(canvas, { width: wide, height: high })
  try {
    const pen = canvas.getContext('2d', { willReadFrequently: true })
    if (!pen) return
    pen.drawImage(bitmap, -all.x, -all.y)
    const { data } = pen.getImageData(0, 0, wide, high)
    for (const frame of frames) {
      const { x, y, w, h } = frame
      const inside =
        [x, y, w, h].every(Number.isInteger) && x >= 0 && y >= 0 && x + w <= all.x1 && y + h <= all.y1
      if (inside) found.set(boxKey(frame), boxOf(data, wide, { x: x - all.x, y: y - all.y, w, h }))
    }
  } catch {
    // They are packed whole.
  } finally {
    canvas.width = 0
  }
}

/** The frames of each picture. */
export function byImage(frames: Iterable<Frame>): Map<AssetId, Frame[]> {
  const all = new Map<AssetId, Frame[]>()
  for (const frame of frames) {
    const list = all.get(frame.image) ?? []
    all.set(frame.image, list)
    list.push(frame)
  }
  return all
}
