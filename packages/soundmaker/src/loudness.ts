// Loudness as docs/spec/05 asks: the loudest 400 ms, measured by ITU-R BS.1770, with shorter sounds padded.
import { tanHalfTurn } from './exact.ts'
import { RATE } from './filter.ts'

export const TARGET_LUFS = -16
export const CEILING = 0.7079457843841379 // -3 dBFS

interface Biquad {
  b: [number, number, number]
  a: [number, number]
}

/** The standard prints its two filters for 48 kHz only. These are the same curves for any rate. */
export function weighting(rate: number): [Biquad, Biquad] {
  const high = 1.584864701130855 // the shelf's gain, 3.99984 dB
  const middle = 1.2587209302325 // and at its corner
  let k = tanHalfTurn(1681.974450955533 / rate)
  let q = 0.7071752369554196
  let scale = 1 + k / q + k * k
  const shelf: Biquad = {
    b: [
      (high + (middle * k) / q + k * k) / scale,
      (2 * (k * k - high)) / scale,
      (high - (middle * k) / q + k * k) / scale,
    ],
    a: [(2 * (k * k - 1)) / scale, (1 - k / q + k * k) / scale],
  }
  k = tanHalfTurn(38.13547087602444 / rate)
  q = 0.5003270373238773
  scale = 1 + k / q + k * k
  return [shelf, { b: [1, -2, 1], a: [(2 * (k * k - 1)) / scale, (1 - k / q + k * k) / scale] }]
}

const WINDOW = Math.round(RATE * 0.4)
const HOP = 441

/** Mean square of the loudest 400 ms after weighting. Not in decibels, so that no logarithm is needed. */
export function loudestPower(samples: ArrayLike<number>): number {
  const [shelf, pass] = weighting(RATE)
  // Running totals at every hop.
  const hops = Math.ceil(samples.length / HOP) + WINDOW / HOP
  const totals = [0]
  let total = 0
  let x1 = 0
  let x2 = 0
  let y1 = 0
  let y2 = 0
  let z1 = 0
  let z2 = 0
  for (let hop = 0; hop < hops; hop++) {
    for (let i = hop * HOP; i < (hop + 1) * HOP; i++) {
      const x = i < samples.length ? (samples[i] as number) : 0
      const y = shelf.b[0] * x + shelf.b[1] * x1 + shelf.b[2] * x2 - shelf.a[0] * y1 - shelf.a[1] * y2
      const z = y - 2 * y1 + y2 - pass.a[0] * z1 - pass.a[1] * z2
      x2 = x1
      x1 = x
      y2 = y1
      y1 = y
      z2 = z1
      z1 = z
      total += z * z
    }
    totals.push(total)
  }
  const span = WINDOW / HOP
  let best = 0
  for (let i = span; i < totals.length; i++)
    best = Math.max(best, (totals[i] as number) - (totals[i - span] as number))
  return best / WINDOW
}

/** What -16 LUFS is as a mean square: 10 ^ ((-16 + 0.691) / 10). */
const TARGET_POWER = 0.029451

export function peak(samples: ArrayLike<number>): number {
  let most = 0
  for (let i = 0; i < samples.length; i++) most = Math.max(most, Math.abs(samples[i] as number))
  return most
}

/** Size of the largest sample in the first and last 0.2 ms, as a share of the peak. A click shows here. */
export const edgeOf = (samples: Float32Array): number =>
  Math.max(peak(samples.subarray(0, 9)), peak(samples.subarray(-9))) / peak(samples)
/** From this on it is a click. */
export const CLICK = 0.05

/** Turns a sound to the target loudness, holding peaks under the ceiling. */
export function level(samples: Float64Array): Float32Array {
  const top = peak(samples)
  const power = loudestPower(samples)
  if (!(top > 0) || !(power > 0)) return new Float32Array(samples.length)
  // Peaks may be held down by 6 dB at most. Beyond that a sound is left quieter rather than squashed.
  const most = (2 * CEILING) / top
  let gain = Math.min(most, Math.sqrt(TARGET_POWER / power))
  let out = limit(samples, gain)
  for (let i = 0; i < 2 && gain < most; i++) {
    gain = Math.min(most, gain * Math.sqrt(TARGET_POWER / loudestPower(out)))
    out = limit(samples, gain)
  }
  return Float32Array.from(out)
}

/** What -28 LUFS is as a mean square. docs/spec/05 asks for it for ambience, which must sit under everything. */
const AMBIENCE_POWER = TARGET_POWER * 0.063095734448

/** A loop gets one gain and no limiter, which would treat its two ends differently. */
export function levelLoop(samples: Float64Array): Float32Array {
  const top = peak(samples)
  const power = loudestPower(samples)
  if (!(top > 0) || !(power > 0)) return new Float32Array(samples.length)
  const gain = Math.min((CEILING * 0.99999) / top, Math.sqrt(AMBIENCE_POWER / power))
  return Float32Array.from(samples, (x) => x * gain)
}

/** Look-ahead limiter: finds the gain each peak needs, spreads it 2 ms either way, then smooths the corners. */
function limit(samples: Float64Array, gain: number): Float64Array {
  const n = samples.length
  const reach = 88
  // A hair under the ceiling, so that rounding to 32 bits cannot cross it.
  const ceiling = CEILING * 0.99999
  const need = new Float64Array(n + 2 * reach).fill(1)
  let any = false
  for (let i = 0; i < n; i++) {
    const size = Math.abs((samples[i] as number) * gain)
    if (size > ceiling) {
      any = true
      const g = ceiling / size
      for (let j = i; j <= i + 2 * reach; j++) if (g < (need[j] as number)) need[j] = g
    }
  }
  const out = new Float64Array(n)
  if (!any) {
    for (let i = 0; i < n; i++) out[i] = (samples[i] as number) * gain
    return out
  }
  // need[j] now holds the smallest gain wanted by samples j - 2*reach .. j. Averaging the 2*reach+1 entries that
  // all include sample i can therefore never leave sample i above the ceiling.
  const width = 2 * reach + 1
  let latest = -1 // the furthest entry seen so far that asks for less gain
  for (let j = 0; j < 2 * reach; j++) if ((need[j] as number) < 1) latest = j
  for (let i = 0; i < n; i++) {
    if ((need[i + 2 * reach] as number) < 1) latest = i + 2 * reach
    if (latest < i) {
      out[i] = (samples[i] as number) * gain
      continue
    }
    let sum = 0
    for (let j = i; j < i + width; j++) sum += need[j] as number
    out[i] = (samples[i] as number) * gain * Math.min(1, sum / width)
  }
  return out
}
