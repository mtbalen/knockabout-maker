// The state hash: 64 bits, from MurmurHash3 x86-32 (Austin Appleby, public domain) run with two seeds.
import {
  COPY_FIELDS,
  type CopyState,
  TRAIT_FIELDS,
  type TraitState,
  WORLD_FIELDS,
  type World,
} from './world.ts'

const bits = new DataView(new ArrayBuffer(8))

/** Takes 32-bit words. Nothing is kept between hashes. */
export class Hasher {
  private a: number
  private b: number
  private words = 0
  constructor(first = 0x4b6e6f63, second = 0x6b61626f) {
    this.a = first | 0
    this.b = second | 0
  }
  word(w: number): void {
    let k = Math.imul(w, 0xcc9e2d51)
    k = Math.imul((k << 15) | (k >>> 17), 0x1b873593)
    let { a, b } = this
    a ^= k
    b ^= k
    this.a = (Math.imul((a << 13) | (a >>> 19), 5) + 0xe6546b64) | 0
    this.b = (Math.imul((b << 13) | (b >>> 19), 5) + 0xe6546b64) | 0
    this.words++
  }
  /** Eight bytes, little-endian. -0 counts as 0, and every NaN is the same. */
  number(n: number): void {
    bits.setFloat64(0, n + 0, true)
    if (Number.isNaN(n)) bits.setUint32(4, 0x7ff80000, true)
    this.word(bits.getInt32(0, true))
    this.word(bits.getInt32(4, true))
  }
  text(s: string): void {
    this.word(s.length)
    for (let i = 0; i < s.length; i += 2) {
      this.word(s.charCodeAt(i) | ((i + 1 < s.length ? s.charCodeAt(i + 1) : 0) << 16))
    }
  }
  /** Any plain data. A tag comes first, so that 1, '1', [1] and yes all differ. Keys go in code unit order. */
  data(value: unknown): void {
    if (typeof value === 'number') {
      this.word(1)
      this.number(value)
    } else if (typeof value === 'string') {
      this.word(2)
      this.text(value)
    } else if (typeof value === 'boolean') this.word(value ? 4 : 3)
    else if (value === null || value === undefined) this.word(5)
    else if (Array.isArray(value)) {
      this.word(6)
      this.word(value.length)
      for (const item of value) this.data(item)
    } else {
      const keys = Object.keys(value as object).sort()
      this.word(7)
      this.word(keys.length)
      for (const key of keys) {
        this.text(key)
        this.data((value as Record<string, unknown>)[key])
      }
    }
  }
  digest(): string {
    const end = (h: number) => {
      let x = h ^ (this.words * 4)
      x = Math.imul(x ^ (x >>> 16), 0x85ebca6b)
      x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35)
      return ((x ^ (x >>> 16)) >>> 0).toString(16).padStart(8, '0')
    }
    return end(this.a) + end(this.b)
  }
}
/** For anything plain, such as a whole project. */
export function hashData(value: unknown): string {
  const hasher = new Hasher()
  hasher.data(value)
  return hasher.digest()
}

const hashed = <K extends string>(table: Record<K, { keep: string }>) =>
  (Object.keys(table) as K[]).filter((key) => table[key].keep === 'hash' || table[key].keep === 'whenSet')
const WORLD_KEYS = hashed(WORLD_FIELDS)
const COPY_KEYS = hashed(COPY_FIELDS)
const TRAIT_KEYS = hashed(TRAIT_FIELDS)

/** Every field marked 'hash' in world.ts, in the order of its tables, and those marked 'whenSet' that are set. */
export function hashWorld(world: World): string {
  const hasher = new Hasher()
  const addTrait = (trait: TraitState) => {
    for (const key of TRAIT_KEYS) hasher.data(trait[key])
  }
  const addCopy = (copy: CopyState) => {
    for (const key of COPY_KEYS) {
      if (COPY_FIELDS[key].keep === 'whenSet') {
        // With its name, or one of them could pass for another.
        const value = copy[key]
        if (value !== null && value !== false) hasher.data([key, value])
      } else if (key !== 'traits') hasher.data(copy[key])
      else {
        hasher.word(copy.traits.length)
        copy.traits.forEach(addTrait)
      }
    }
  }
  for (const key of WORLD_KEYS) {
    if (WORLD_FIELDS[key].keep === 'whenSet') {
      if (world[key] !== null) hasher.data([key, world[key]])
    } else if (key !== 'copies') hasher.data(world[key])
    else {
      hasher.word(world.copies.length)
      world.copies.forEach(addCopy)
    }
  }
  return hasher.digest()
}

/** The first hashed field that differs, such as 'copies[3].x: 10 / 12'. Null if there is none. */
export function firstDifference(a: World, b: World): string | null {
  const compare = (x: unknown, y: unknown, path: string): string | null => {
    if (typeof x !== 'object' || typeof y !== 'object' || x === null || y === null) {
      return Object.is(x, y) || (x === 0 && y === 0) ? null : `${path}: ${String(x)} / ${String(y)}`
    }
    const fields = path === '' ? WORLD_KEYS : /^copies\[\d+\]$/.test(path) ? COPY_KEYS : null
    const inTrait = /^copies\[\d+\]\.traits\[\d+\]$/.test(path)
    const keys =
      fields ?? (inTrait ? TRAIT_KEYS : [...new Set([...Object.keys(x), ...Object.keys(y)])].sort())
    for (const key of keys) {
      const at = Array.isArray(x) ? `${path}[${key}]` : path === '' ? key : `${path}.${key}`
      const found = compare((x as Record<string, unknown>)[key], (y as Record<string, unknown>)[key], at)
      if (found) return found
    }
    return null
  }
  return compare(a, b, '')
}
