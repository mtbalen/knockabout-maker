// JavaScript promises exact results only for + - * / and Math.sqrt. Math.sin, Math.pow and the rest may differ
// between browsers. Everything that reaches a sample goes through these instead, so a recipe gives the same
// samples everywhere.

const TAU = 6.283185307179586

/** Sine of an angle given in turns: 0.25 is a quarter turn. */
export function sine(turns: number): number {
  let t = turns - Math.floor(turns + 0.5)
  if (t > 0.25) t = 0.5 - t
  else if (t < -0.25) t = -0.5 - t
  const x = t * TAU
  const y = x * x
  // Taylor series to x^15. The error is below 1e-11 on a quarter turn.
  return (
    x *
    (1 +
      y *
        (-1 / 6 +
          y *
            (1 / 120 +
              y *
                (-1 / 5040 +
                  y * (1 / 362880 + y * (-1 / 39916800 + y * (1 / 6227020800 + y * (-1 / 1307674368000))))))))
  )
}

/** Tangent of half a turn times `x`, for 0 <= x < 0.5. Filters use it. */
export function tanHalfTurn(x: number): number {
  return sine(x / 2) / sine(x / 2 + 0.25)
}

/** Two to the power x. */
export function exp2(x: number): number {
  const whole = Math.floor(x)
  const y = (x - whole) * Math.LN2
  let term = 1
  let sum = 1
  for (let i = 1; i <= 14; i++) {
    term = (term * y) / i
    sum += term
  }
  const step = whole < 0 ? 0.5 : 2
  for (let i = Math.min(Math.abs(whole), 1000); i > 0; i--) sum *= step
  return sum
}

/** Frequency ratio of a number of semitones. */
export function semitones(n: number): number {
  return exp2(n / 12)
}
