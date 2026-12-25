// Measurements for checking sounds that nobody has listened to. For tests and reports, not for making sound.
import { sine } from './exact.ts'
import { RATE } from './filter.ts'
import { edgeOf, loudestPower, peak } from './loudness.ts'

export interface Measures {
  seconds: number
  /** dBFS. */
  peak: number
  /** The loudest 400 ms, LUFS. */
  loudness: number
  /** Where the energy balances, in hertz: over the whole sound, and in its first and last thirds. */
  centre: number
  centreStart: number
  centreEnd: number
  /** Size of the largest sample in the first and last 0.2 ms, as a share of the peak. A click shows here. */
  edge: number
}

/** Power at each frequency, in steps of RATE / 2048, averaged over the sound. */
export function spectrum(samples: Float32Array): Float64Array {
  const size = 2048
  const power = new Float64Array(size / 2)
  for (let from = 0; from === 0 || from + size / 2 < samples.length; from += size / 2) {
    const re = new Float64Array(size)
    const im = new Float64Array(size)
    for (let i = 0; i < size; i++) {
      let j = 0
      for (let bit = 1, back = size >> 1; bit < size; bit <<= 1, back >>= 1) if (i & bit) j |= back
      re[j] = (samples[from + i] ?? 0) * (0.5 - 0.5 * sine(i / size + 0.25))
    }
    for (let half = 1; half < size; half *= 2) {
      for (let k = 0; k < half; k++) {
        const c = sine(k / (2 * half) + 0.25)
        const s = -sine(k / (2 * half))
        for (let a = k; a < size; a += 2 * half) {
          const b = a + half
          const x = (re[b] as number) * c - (im[b] as number) * s
          const y = (re[b] as number) * s + (im[b] as number) * c
          re[b] = (re[a] as number) - x
          im[b] = (im[a] as number) - y
          re[a] = (re[a] as number) + x
          im[a] = (im[a] as number) + y
        }
      }
    }
    for (let i = 0; i < size / 2; i++)
      power[i] = (power[i] as number) + (re[i] as number) ** 2 + (im[i] as number) ** 2
  }
  return power
}

function centre(samples: Float32Array): number {
  let sum = 0
  let weighted = 0
  spectrum(samples).forEach((p, i) => {
    sum += p
    weighted += p * i
  })
  return sum > 0 ? ((weighted / sum) * RATE) / 2048 : 0
}

export function measure(samples: Float32Array): Measures {
  const third = Math.floor(samples.length / 3)
  const top = peak(samples)
  return {
    seconds: samples.length / RATE,
    peak: 20 * Math.log10(top),
    loudness: 10 * Math.log10(loudestPower(samples)) - 0.691,
    centre: centre(samples),
    centreStart: centre(samples.subarray(0, third)),
    centreEnd: centre(samples.subarray(-third)),
    edge: edgeOf(samples),
  }
}
