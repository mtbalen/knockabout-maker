// xoshiro128** seeded through SplitMix32, as docs/spec/03 uses. Both reference versions are public domain.

import { exp2 } from './exact.ts'

export interface Random {
  /** 0 up to, not including, 1. */
  next(): number
  between(low: number, high: number): number
  /** Even across octaves, so 100 to 200 is as likely as 1000 to 2000. */
  hertz(low: number, high: number): number
  whole(low: number, high: number): number
  chance(p: number): boolean
  pick<T>(from: readonly [T, ...T[]]): T
  seed(): number
}

export function random(...seeds: number[]): Random {
  let mix = 0x6b6e6f63
  const split = () => {
    mix = (mix + 0x9e3779b9) | 0
    let z = mix
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b)
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35)
    return (z ^ (z >>> 16)) >>> 0
  }
  for (const seed of seeds) mix = (split() ^ seed) | 0
  let a = split()
  let b = split()
  let c = split()
  let d = split() | 1

  const word = () => {
    const x = Math.imul(b, 5)
    const result = Math.imul((x << 7) | (x >>> 25), 9) >>> 0
    const t = b << 9
    c ^= a
    d ^= b
    b ^= c
    a ^= d
    c ^= t
    d = (d << 11) | (d >>> 21)
    return result
  }
  const next = () => word() / 4294967296
  const between = (low: number, high: number) => low + (high - low) * next()
  return {
    next,
    between,
    hertz(low, high) {
      // Doubles from `low` as often as it fits, then covers the part-octave left over.
      let octaves = 0
      let top = low
      while (top * 2 <= high) {
        top *= 2
        octaves++
      }
      const rest = high / top - 1
      const x = next() * (octaves + rest)
      return x < octaves ? low * exp2(x) : top * (1 + x - octaves)
    },
    whole: (low, high) => low + Math.floor(next() * (high - low + 1)),
    chance: (p) => next() < p,
    pick: (from) => from[Math.floor(next() * from.length)] as (typeof from)[0],
    seed: word,
  }
}
