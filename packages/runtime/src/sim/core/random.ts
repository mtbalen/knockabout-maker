// xoshiro128** by David Blackman and Sebastiano Vigna, public domain: https://prng.di.unimi.it/xoshiro128starstar.c
// Seeded through SplitMix32. Only 32-bit integers, so every engine agrees.

/** The four words of a generator, each from 0 to 2^32 - 1. Plain data, so snapshots copy it. */
export type Stream = [number, number, number, number]

const rotate = (x: number, k: number) => (x << k) | (x >>> (32 - k))

/** Three independent streams from one seed. */
export function seedStreams(seed: number): { rules: Stream; traits: Stream; visuals: Stream } {
  let state = seed | 0
  const next = () => {
    state = (state + 0x9e3779b9) | 0
    let z = state
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad)
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97)
    return (z ^ (z >>> 15)) >>> 0
  }
  const stream = (): Stream => [next(), next(), next(), next()]
  return { rules: stream(), traits: stream(), visuals: stream() }
}

/** The next whole number from 0 to 2^32 - 1. Moves the stream on. */
export function nextWord(s: Stream): number {
  const result = Math.imul(rotate(Math.imul(s[1], 5), 7), 9) >>> 0
  const t = s[1] << 9
  s[2] ^= s[0]
  s[3] ^= s[1]
  s[1] ^= s[2]
  s[0] ^= s[3]
  s[2] ^= t
  s[3] = rotate(s[3], 11)
  s[0] >>>= 0
  s[1] >>>= 0
  s[2] >>>= 0
  s[3] >>>= 0
  return result
}
/** From 0 up to, but not including, 1. */
export const nextFraction = (s: Stream): number => nextWord(s) / 4294967296
