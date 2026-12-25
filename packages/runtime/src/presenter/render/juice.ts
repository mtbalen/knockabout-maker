// The limits of spec 07 section 1: what is really shown when a lot happens at once. Pure, and counted in steps.
import { isSaturatedRed, JUICE_PRESETS, JUICE_STRENGTH, type Juice, type Serial } from '@knockabout/model'

export const STEPS = 60
/** In a view 360 px high. */
const MOST_SHAKE = 12
const VIEW = 360
/** At most two beats in any second, inside the limit of three in WCAG 2.3.1. */
const BEATS = 2
const LONGEST_FLASH = 0.25
/** Squash holds its extreme for this long. */
const HOLD = 0.05
/** Landings of one preset that count as together. */
const TOGETHER = 6
const IN_FULL = 3
const IN_HALF = 5

export interface Squash {
  from: number
  steps: number
  /** Share of the size, from 0 to 1. */
  by: number
  first: 'flat' | 'tall'
}
export interface Flash {
  from: number
  steps: number
  colour: string
}
export interface Landing {
  step: number
  rule: string
  action: string
  copy: Serial | null
  juice: Juice
}
export interface BurstAsked {
  preset: string
  colour: string | null
  count: number
}

/** One push and two smaller swings back. `t` goes from 0 to 1. */
export function shakeAt(t: number): number {
  if (t <= 0 || t >= 1) return 0
  const points = [
    [0, 0],
    [0.15, 1],
    [0.45, -0.5],
    [0.75, 0.25],
    [1, 0],
  ] as const
  for (let i = 1; i < points.length; i++) {
    const [t0, y0] = points[i - 1] as readonly [number, number]
    const [t1, y1] = points[i] as readonly [number, number]
    if (t < t1) return y0 + ((y1 - y0) * (1 - Math.cos((Math.PI * (t - t0)) / (t1 - t0)))) / 2
  }
  return 0
}
/** How much wider and taller a picture is drawn. */
export function squashAt({ from, steps, by, first }: Squash, now: number): { x: number; y: number } {
  const t = (now - from) / STEPS
  const all = steps / STEPS
  if (t < 0 || t >= all) return { x: 1, y: 1 }
  const hold = Math.min(HOLD, all / 2)
  const left = t <= hold ? 0 : (t - hold) / (all - hold)
  const much = by * (1 - left) * (1 - left) * Math.cos(1.5 * Math.PI * left)
  const sign = first === 'flat' ? 1 : -1
  return { x: 1 + sign * much, y: 1 - sign * much }
}
/** How strongly a flash covers the picture: at once, then fading, so that there is one beat and no flicker. */
export function flashAt({ from, steps }: Flash, now: number): number {
  const t = (now - from) / steps
  return t < 0 || t >= 1 ? 0 : 1 - t * t
}

export interface Limits {
  /** Strength in pixels of a view 360 px high. */
  shake(strength: number, seconds: number, now: number): void
  /** Pixels of the view, along the push. */
  shakeNow(now: number, viewHeight: number): number
  /** What one landing may show, reduced motion and all limits included. */
  land(
    landing: Landing,
    now: number,
    reduced: boolean,
  ): { squash: Squash | null; flash: Flash | null; burst: BurstAsked | null }
}
export function createLimits(): Limits {
  let shaking: { from: number; steps: number; pixels: number } | null = null
  /** When each beat began, and how long its flashes last. */
  let beats: { from: number; steps: number }[] = []
  let landings: { preset: string; at: number }[] = []
  /** When each action last landed on each Copy. */
  const last = new Map<string, number>()

  const limits: Limits = {
    shake(strength, seconds, now) {
      const pixels = Math.min(MOST_SHAKE, Math.max(0, strength))
      const steps = Math.round(seconds * STEPS)
      if (pixels === 0 || steps <= 0) return
      // One in a second. Another only enlarges it, and does nothing once it is over.
      if (shaking && now - shaking.from < STEPS) shaking.pixels = Math.max(shaking.pixels, pixels)
      else shaking = { from: now, steps, pixels }
    },
    shakeNow(now, viewHeight) {
      if (!shaking) return 0
      return (shaking.pixels * viewHeight * shakeAt((now - shaking.from) / shaking.steps)) / VIEW
    },
    land({ step, rule, action, copy, juice }, now, reduced) {
      const nothing = { squash: null, flash: null, burst: null }
      const spec = JUICE_PRESETS[juice.preset]
      const { parts = {} } = juice
      if (juice.off || !spec) return nothing
      const key = `${rule}|${action}|${copy}`
      const before = last.get(key)
      last.set(key, step)
      if (last.size > 5000) for (const [name, at] of last) if (at < step - 1) last.delete(name)
      if (before === step - 1) return nothing

      landings = landings.filter(({ at }) => now - at < TOGETHER)
      const place = landings.filter(({ preset }) => preset === juice.preset).length
      landings.push({ preset: juice.preset, at: now })
      const full = place < IN_FULL
      const half = !full && place < IN_FULL + IN_HALF

      const much = JUICE_STRENGTH[juice.strength]
      const pick = <T, U>(part: T | null | undefined, usual: U) => (part === undefined ? usual : part)
      const shake = pick(parts.shake, spec.shake)
      if (shake && full && !reduced) limits.shake(shake.pixels * much, shake.seconds, now)

      const squashed = copy === null || reduced ? null : pick(parts.squash, spec.squash)
      const squash = squashed && {
        from: now,
        steps: Math.max(1, Math.round(squashed.seconds * STEPS)),
        by: Math.min(0.8, (squashed.percent * much) / 100),
        first: squashed.first,
      }

      const flashed: { colour?: string; seconds: number } | null =
        copy === null || reduced || !full ? null : pick(parts.flash, spec.flash)
      const flash = flashed && beat(flashed.colour ?? '#ffffff', flashed.seconds, now)

      const burst: { preset: string; colour?: string; count: number } | null = pick(parts.burst, spec.burst)
      const count = burst ? Math.round(burst.count * much * (half ? 0.5 : 1) * (reduced ? 1 / 3 : 1)) : 0
      return {
        squash,
        flash,
        burst:
          burst && (full || half) && count > 0
            ? { preset: burst.preset, colour: burst.colour ?? null, count }
            : null,
      }
    },
  }
  /** Flashes that begin together share a beat, and end together. A third beat in a second is dropped. */
  const beat = (colour: string, seconds: number, now: number): Flash | null => {
    const steps = Math.round(Math.min(LONGEST_FLASH, seconds) * STEPS)
    if (steps <= 0 || isSaturatedRed(colour)) return null
    beats = beats.filter(({ from }) => now - from < STEPS)
    const shared = beats.find(({ from }) => from === now)
    if (!shared && beats.length >= BEATS) return null
    if (!shared) beats.push({ from: now, steps })
    return { from: now, steps: shared?.steps ?? steps, colour }
  }
  return limits
}
