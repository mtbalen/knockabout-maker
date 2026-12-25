/** Positions sit on a grid of 1/1024 px, so edges meet exactly. */
export const GRID = 1024

/** NaN and infinity become 0; so does -0. */
export const finite = (n: number): number => (Number.isFinite(n) ? n + 0 : 0)
/** The nearest point on the grid. */
export const onGrid = (n: number): number => finite(Math.round(n * GRID) / GRID)
export const clamp = (n: number, low: number, high: number): number => Math.max(low, Math.min(high, n))
/** Seconds as whole steps, at least `least`. */
export const toSteps = (seconds: number, least = 0): number =>
  Math.max(least, Math.round(finite(seconds) * 60))
