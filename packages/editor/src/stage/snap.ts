import type { GroundPoint, Rect } from '@knockabout/runtime/view'

export interface SnapOptions {
  on: boolean
  /** The size of a cell on the plane. */
  cell: { width: number; height: number }
  /** Parts of a cell: 2 gives corners and centres, 4 gives quarters as well. */
  parts: 1 | 2 | 4
  /** How near an edge must be to attract, on the plane. */
  reach: number
}
export interface Snapped extends GroundPoint {
  /** The lines that attracted it. */
  lines: { across?: number; down?: number }
}
/** Whole numbers when nothing attracts: nobody wants X 211.63. */
const round = (n: number) => Math.round(n) || 0
export const toGrid = (n: number, step: number) => Math.round(n / step) * step || 0

/**
 * Where a Copy goes. `box` is its outline as if it stood at `at`; `others` are what its edges may meet, the scene's
 * included. An edge wins over the grid only if it is nearer.
 */
export function snap(
  at: GroundPoint,
  box: Rect,
  others: readonly Rect[],
  { on, cell, parts, reach }: SnapOptions,
): Snapped {
  if (!on) return { x: round(at.x), y: round(at.y), lines: {} }
  const one = (value: number, low: number, high: number, step: number, edges: number[]) => {
    const grid = toGrid(value, step)
    let best = { to: grid, off: Math.abs(grid - value), line: undefined as number | undefined }
    for (const edge of edges) {
      for (const mine of low === high ? [low] : [low, high]) {
        const off = Math.abs(edge - mine)
        if (off <= reach && off < best.off) best = { to: value + edge - mine, off, line: edge }
      }
    }
    return best
  }
  const across = others.flatMap(({ x0, x1 }) => [x0, x1])
  const down = others.flatMap(({ y0, y1 }) => [y0, y1])
  const x = one(at.x, box.x0, box.x1, cell.width / parts, across)
  const y = one(at.y, box.y0, box.y1, cell.height / parts, down)
  return {
    x: x.to,
    y: y.to,
    lines: {
      ...(x.line === undefined ? {} : { across: x.line }),
      ...(y.line === undefined ? {} : { down: y.line }),
    },
  }
}
