// When two moving shapes first overlap. Relative motion, so a fast shot cannot skip a thin Crab.
import { clamp } from '../core/index.ts'
import { type Placed, touches } from './shapes.ts'

export interface Mover extends Placed {
  /** Where it was when the step began. */
  from: { x: number; y: number; height: number }
}
/** From when to when they overlap, ends left out. Empty if the first is not below the second. */
type Span = readonly [number, number]
const ALWAYS: Readonly<Span> = [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]
const NEVER: Readonly<Span> = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]
const both = (a: Span, b: Span): Span => [Math.max(a[0], b[0]), Math.min(a[1], b[1])]
/** The parts of a shape without hollows: the line is in it from the first part it enters to the last it leaves. */
const any = (spans: readonly Span[]): Span =>
  spans
    .filter(([enter, leave]) => enter < leave)
    .reduce((a, b) => [Math.min(a[0], b[0]), Math.max(a[1], b[1])], NEVER)

/** While p + v * t is between low and high. */
function between(p: number, v: number, low: number, high: number): Span {
  if (v === 0) return p > low && p < high ? ALWAYS : NEVER
  const [a, b] = [(low - p) / v, (high - p) / v]
  return a < b ? [a, b] : [b, a]
}
/** While (x, y) + (vx, vy) * t is nearer than r to the origin. */
function within(x: number, y: number, vx: number, vy: number, r: number): Span {
  const a = vx * vx + vy * vy
  const c = x * x + y * y - r * r
  if (a === 0) return c < 0 ? ALWAYS : NEVER
  const b = x * vx + y * vy
  const under = b * b - a * c
  if (under <= 0) return NEVER
  const root = Math.sqrt(under)
  return [(-b - root) / a, (-b + root) / a]
}

function spanOf(a: Mover, b: Mover, axes: 2 | 3): Span {
  if (b.form.round && !a.form.round) return spanOf(b, a, axes)
  // Seen from b, which stands still, a goes from (x, y) by (vx, vy).
  const [x, y] = [a.from.x - b.from.x, a.from.y - b.from.y]
  const [vx, vy] = [a.x - b.x - x, a.y - b.y - y]
  const [f, g] = [a.form, b.form]
  let span: Span
  if (!f.round) {
    span = both(between(x, vx, g.x0 - f.x1, g.x1 - f.x0), between(y, vy, g.y0 - f.y1, g.y1 - f.y0))
  } else {
    const r = (f.x1 - f.x0) / 2
    const [cx, cy] = [x + (f.x0 + f.x1) / 2, y + (f.y0 + f.y1) / 2]
    if (g.round) {
      const [ox, oy] = [(g.x0 + g.x1) / 2, (g.y0 + g.y1) / 2]
      span = within(cx - ox, cy - oy, vx, vy, r + (g.x1 - g.x0) / 2)
    } else {
      // A circle meets a box where its centre enters the box grown by r with round corners.
      const corner = (px: number, py: number) => within(cx - px, cy - py, vx, vy, r)
      span = any([
        both(between(cx, vx, g.x0 - r, g.x1 + r), between(cy, vy, g.y0, g.y1)),
        both(between(cx, vx, g.x0, g.x1), between(cy, vy, g.y0 - r, g.y1 + r)),
        corner(g.x0, g.y0),
        corner(g.x1, g.y0),
        corner(g.x0, g.y1),
        corner(g.x1, g.y1),
      ])
    }
  }
  if (axes === 2) return span
  const h = a.from.height - b.from.height
  return both(span, between(h, a.height - b.height - h, -f.tall, g.tall))
}

/**
 * When they met in this step: 0 if they overlapped already, up to 1. Null if they do not touch.
 *
 * A pair that overlapped as the step began and does not at its end has stopped touching. One that met and passed within
 * the step did touch.
 */
export function meetingTime(a: Mover, b: Mover, axes: 2 | 3): number | null {
  const start = (body: Mover) => ({ form: body.form, ...body.from })
  const did = touches(start(a), start(b), axes)
  const does = touches(a, b, axes)
  if (did) return does ? 0 : null
  const [enter, leave] = spanOf(a, b, axes)
  const met = enter < leave && enter >= 0 && enter < 1
  if (does) return met ? enter : clamp(enter < leave ? enter : 1, 0, 1)
  return met ? enter : null
}
