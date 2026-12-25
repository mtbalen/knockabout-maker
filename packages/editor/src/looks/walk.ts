// "Make it walk": a second picture that leans and lifts a little, so that something moves at once. Pure.
import { solidPart } from '../things/make.ts'
import { blank, cut, laid, type Point, type Raster } from './raster.ts'

/** Turned round a point and moved. Smooth pictures are mixed from the four nearest pixels. */
export function turned(base: Raster, degrees: number, round: Point, by: Point): Raster {
  const { width, height, data } = base
  const out = blank(width, height)
  const turn = (-degrees * Math.PI) / 180
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [dx, dy] = [x + 0.5 - round.x - by.x, y + 0.5 - round.y - by.y]
      const [fx, fy] = [round.x + dx * c - dy * s - 0.5, round.y + dx * s + dy * c - 0.5]
      const [x0, y0] = [Math.floor(fx), Math.floor(fy)]
      const sum = [0, 0, 0, 0]
      for (const [px, py, share] of [
        [x0, y0, (1 - fx + x0) * (1 - fy + y0)],
        [x0 + 1, y0, (fx - x0) * (1 - fy + y0)],
        [x0, y0 + 1, (1 - fx + x0) * (fy - y0)],
        [x0 + 1, y0 + 1, (fx - x0) * (fy - y0)],
      ] as const) {
        if (px < 0 || py < 0 || px >= width || py >= height) continue
        const from = (py * width + px) * 4
        const alpha = (data[from + 3] as number) * share
        for (let k = 0; k < 3; k++) sum[k] = (sum[k] as number) + (data[from + k] as number) * alpha
        sum[3] = (sum[3] as number) + alpha
      }
      const alpha = sum[3] as number
      if (alpha > 0)
        out.data.set([...sum.slice(0, 3).map((part) => part / alpha), alpha], (y * width + x) * 4)
    }
  }
  return out
}
/** Drawn pixels would blur when turned, so they only lift. What would go over the edge of the paper is moved back. */
export function stepOf(base: Raster, density: number, feet: Point): Raster {
  if (density === 1) return turned(base, 0, feet, { x: 0, y: -Math.min(2, solidPart(base).y) })
  const room = Math.ceil(Math.max(base.width, base.height) / 5)
  const wide = laid(blank(base.width + 2 * room, base.height + 2 * room), base, { x: room, y: room })
  const step = turned(wide, 7, { x: feet.x + room, y: feet.y + room }, { x: 0, y: -1.5 * density })
  const { x, y, w, h } = solidPart(step)
  const back = (from: number, size: number, paper: number) =>
    size > paper ? 0 : Math.min(0, from - room) + Math.max(0, from + size - room - paper)
  return cut(step, {
    ...{ x: room + back(x, w, base.width), y: room + back(y, h, base.height) },
    ...{ w: base.width, h: base.height },
  })
}
