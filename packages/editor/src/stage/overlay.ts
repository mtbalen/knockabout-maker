// The lines over the scene, in pixels of the canvas. The renderer draws them: it has no idea what they mean.
import type { SceneView } from '@knockabout/model'
import type { OverlayItem } from '@knockabout/runtime'
import { type Rect, type ScreenPoint, toScreen } from '@knockabout/runtime/view'
import { type PaneCamera, type Placed, patch, type Size, toPane } from './geometry.ts'

// On top of any picture, so they do not follow the theme: a white line round a dark one shows on everything.
const WHITE = '#ffffff'
const DARK = '#14231e'
const BLUE = '#1d4fc4'
const YELLOW = '#ffd23f'
const TAPE = '#ffc23d'
const OUTSIDE = '#101c189e'
export const HANDLE = 10

export type Part = 'size' | 'width' | 'height' | 'turn' | 'raise'
export interface Handle {
  part: Part
  at: ScreenPoint
}
export type Draw = (
  points: readonly ScreenPoint[],
  style: Omit<OverlayItem, 'id' | 'points' | 'closed'>,
  open?: boolean,
) => void

export function pen(
  camera: PaneCamera,
  size: Size,
): { items: OverlayItem[]; draw: Draw; on(p: ScreenPoint): ScreenPoint } {
  const items: OverlayItem[] = []
  const on = (p: ScreenPoint) => toPane(p, camera, size)
  return {
    items,
    on,
    draw(points, style, open = false) {
      items.push({ id: String(items.length), points: points.map(on), closed: !open, ...style })
    },
  }
}
const corners = ({ x0, y0, x1, y1 }: Rect): ScreenPoint[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
]
export function drawFrame(
  draw: Draw,
  rect: Rect,
  kind: 'selected' | 'hover' | 'covered' | 'choosing' | 'hidden',
) {
  const points = corners(rect)
  if (kind === 'hidden') return draw(points, { line: WHITE, width: 1, dashed: true })
  if (kind === 'hover') {
    draw(points, { line: DARK, width: 3 })
    return draw(points, { line: WHITE, width: 1.5 })
  }
  if (kind === 'choosing') {
    draw(points, { line: DARK, width: 6 })
    return draw(points, { line: YELLOW, width: 3 })
  }
  draw(points, { line: WHITE, width: 5 })
  draw(points, { line: BLUE, width: 2, dashed: kind === 'covered' })
}
/** A box pulled over empty floor. */
export function drawPulled(draw: Draw, rect: Rect) {
  draw(corners(rect), { line: WHITE, width: 3 })
  draw(corners(rect), { line: BLUE, width: 1.5, dashed: true })
}
export function drawLine(draw: Draw, view: SceneView, from: ScreenPoint, to: ScreenPoint) {
  const points = [toScreen(view, from, 0), toScreen(view, to, 0)]
  draw(points, { line: DARK, width: 3 }, true)
  draw(points, { line: YELLOW, width: 1.5 }, true)
}
export function drawCell(draw: Draw, points: readonly ScreenPoint[], kind: 'cursor' | 'covered' | 'plain') {
  if (kind === 'plain') return draw(points, { line: WHITE, width: 1 })
  if (kind === 'covered') return draw(points, { line: BLUE, width: 2 })
  draw(points, { line: DARK, width: 4 })
  draw(points, { line: YELLOW, width: 2 })
}

/** Tape round the footprint, a wire box to the solid height, and a line down from a raised Copy. */
export function drawStanding(draw: Draw, { view, box, copy }: Placed) {
  if (view.kind !== 'isometric') return
  const ground = patch(view, box, 0)
  const [base, top] = [patch(view, box, box.z0), patch(view, box, box.z1)]
  draw(ground, { line: DARK, width: 4 })
  draw(ground, { line: TAPE, width: 2 })
  // Only the sides that face us, so that the picture inside can still be seen.
  draw(top, { line: WHITE, width: 1 })
  for (const i of [1, 2, 3])
    draw([base[i] as ScreenPoint, top[i] as ScreenPoint], { line: WHITE, width: 1 }, true)
  if (box.z0 > 0) {
    const line = [toScreen(view, copy, 0), toScreen(view, copy, box.z0)]
    draw(line, { line: DARK, width: 4 }, true)
    draw(line, { line: TAPE, width: 2, dashed: true }, true)
  }
}

/** Where the handles of one selected Copy are, in pixels of the canvas. */
export function handlesOf(
  it: Placed,
  hasText: boolean,
  canTurn: boolean,
  on: (p: ScreenPoint) => ScreenPoint,
): Handle[] {
  const { x0, y0, x1, y1 } = it.frame
  const [a, b] = [on({ x: x0, y: y0 }), on({ x: x1, y: y1 })]
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  const handles: Handle[] = [{ part: 'size', at: { x: b.x, y: b.y } }]
  if (hasText)
    handles.push(
      { part: 'width', at: { x: b.x, y: middle.y } },
      { part: 'height', at: { x: middle.x, y: b.y } },
    )
  if (canTurn) handles.push({ part: 'turn', at: { x: middle.x, y: a.y - 22 } })
  if (it.view.kind === 'isometric') handles.push({ part: 'raise', at: { x: middle.x, y: a.y - 22 } })
  return handles
}
export function drawHandles(items: OverlayItem[], handles: readonly Handle[]) {
  const half = HANDLE / 2
  for (const { part, at } of handles) {
    const { x, y } = at
    const points =
      part === 'turn' || part === 'raise'
        ? [
            { x, y: y - half - 1 },
            { x: x + half + 1, y },
            { x, y: y + half + 1 },
            { x: x - half - 1, y },
          ]
        : corners({ x0: x - half, y0: y - half, x1: x + half, y1: y + half })
    items.push({
      id: `handle ${part}`,
      points,
      closed: true,
      fill: part === 'raise' ? TAPE : WHITE,
      line: BLUE,
      width: 2,
    })
  }
}
/** The place that would be chosen: a cross whose middle is free. */
export function drawPlace(items: OverlayItem[], { x, y }: ScreenPoint) {
  const arms = [
    [x - 16, y, x - 4, y],
    [x + 4, y, x + 16, y],
    [x, y - 16, x, y - 4],
    [x, y + 4, x, y + 16],
  ] as const
  for (const [line, width] of [
    [DARK, 6],
    [YELLOW, 3],
  ] as const)
    for (const [ax, ay, bx, by] of arms)
      items.push({
        id: `place ${items.length}`,
        points: [
          { x: ax, y: ay },
          { x: bx, y: by },
        ],
        ...{ closed: false, line, width },
      })
}
/** An arrow along the ground, from `from` to `to`, in pixels of the canvas. */
export function drawArrow(items: OverlayItem[], from: ScreenPoint, to: ScreenPoint) {
  const turn = Math.atan2(to.y - from.y, to.x - from.x)
  const barb = (side: number) => ({
    x: to.x - 14 * Math.cos(turn + side),
    y: to.y - 14 * Math.sin(turn + side),
  })
  for (const [line, width] of [
    [DARK, 7],
    [YELLOW, 3.5],
  ] as const) {
    items.push({ id: `arrow ${items.length}`, points: [from, to], closed: false, line, width })
    items.push({
      id: `arrow ${items.length}`,
      points: [barb(0.6), to, barb(-0.6)],
      ...{ closed: false, line, width },
    })
  }
}
/** A path, from point to point on the pane. The ends say what happens there: round again, there and back, or stop. */
export function drawPath(
  items: OverlayItem[],
  points: readonly ScreenPoint[],
  atEnd: 'backAndForth' | 'loop' | 'stop',
  isFaint = false,
) {
  const [first, last] = [points[0], points.at(-1)]
  if (!first || !last || points.length < 2) return
  const line = (some: readonly ScreenPoint[], dashed = false) => {
    if (isFaint) {
      items.push({ id: `path ${items.length}`, ...part(some), line: WHITE, width: 1.5, dashed })
      return
    }
    items.push({ id: `path ${items.length}`, ...part(some), line: DARK, width: 6 })
    items.push({ id: `path ${items.length}`, ...part(some), line: TAPE, width: 3, dashed })
  }
  const part = (some: readonly ScreenPoint[]) => ({ points: [...some], closed: false })
  line(points)
  if (atEnd === 'loop' && points.length > 2) line([last, first], true)
  if (isFaint) return
  const barb = (from: ScreenPoint, to: ScreenPoint) => {
    const far = Math.hypot(to.x - from.x, to.y - from.y)
    if (far < 44) return
    // Beside the point, whose number would cover it.
    const tip = { x: to.x - ((to.x - from.x) * 15) / far, y: to.y - ((to.y - from.y) * 15) / far }
    const turn = Math.atan2(to.y - from.y, to.x - from.x)
    const wing = (side: number) => ({
      x: tip.x - 11 * Math.cos(turn + side),
      y: tip.y - 11 * Math.sin(turn + side),
    })
    line([wing(0.65), tip, wing(-0.65)])
  }
  const round = atEnd === 'loop' ? [...points, first] : points
  for (let i = 1; i < round.length; i++) barb(round[i - 1] as ScreenPoint, round[i] as ScreenPoint)
  if (atEnd === 'backAndForth') barb(points[1] as ScreenPoint, first)
}
/** Where the next leg would go. */
export function drawNext(items: OverlayItem[], from: ScreenPoint, to: ScreenPoint) {
  items.push({ id: 'next under', points: [from, to], closed: false, line: DARK, width: 4 })
  items.push({ id: 'next', points: [from, to], closed: false, line: WHITE, width: 2, dashed: true })
}
export function drawCamera(draw: Draw, rect: Rect) {
  draw(corners(rect), { line: DARK, width: 3 })
  draw(corners(rect), { line: WHITE, width: 1.5, dashed: true })
}
/** The scene ends here: what lies beyond is dimmed, such as the rest of a row of tiles that does not fit. */
export function drawOutside(items: OverlayItem[], { x0, y0, x1, y1 }: Rect, size: Size) {
  const [left, right] = [Math.max(0, x0), Math.min(size.width, x1)]
  const [top, bottom] = [Math.max(0, y0), Math.min(size.height, y1)]
  const sides: Rect[] = [
    { x0: 0, y0: 0, x1: size.width, y1: top },
    { x0: 0, y0: bottom, x1: size.width, y1: size.height },
    { x0: 0, y0: top, x1: left, y1: bottom },
    { x0: right, y0: top, x1: size.width, y1: bottom },
  ]
  for (const side of sides)
    if (side.x1 > side.x0 && side.y1 > side.y0)
      items.push({ id: `outside ${items.length}`, points: corners(side), closed: true, fill: OUTSIDE })
}
export function drawGroundEdge(draw: Draw, points: readonly ScreenPoint[]) {
  draw(points, { line: DARK, width: 4 })
  draw(points, { line: WHITE, width: 2 })
}
