// SHA-256 worked out here and now (FIPS 180-4). The browser's own only answers later, and between a choice and its
// answer anything can happen: the maker leaves, or types the next letter. For a sound, that wait is not worth it.

/** The first 32 bits of the fractions of the roots of the first primes. */
const fraction = (n: number) => ((n - Math.floor(n)) * 2 ** 32) | 0
const PRIMES: number[] = []
for (let n = 2; PRIMES.length < 64; n++) if (PRIMES.every((prime) => n % prime !== 0)) PRIMES.push(n)
const K = Int32Array.from(PRIMES, (prime) => fraction(Math.cbrt(prime)))
const START = PRIMES.slice(0, 8).map((prime) => fraction(Math.sqrt(prime)))

const turn = (x: number, by: number) => (x >>> by) | (x << (32 - by))

/** The same as `sha256`, at once: 64 lower-case hex digits. For up to a few megabytes. */
export function sha256Now(bytes: Uint8Array): string {
  const whole = bytes.length - (bytes.length % 64)
  // The rest, a 1 bit, noughts, and the length in bits.
  const rest = bytes.length - whole
  const end = new Uint8Array(rest < 56 ? 64 : 128)
  end.set(bytes.subarray(whole))
  end[rest] = 0x80
  const size = new DataView(end.buffer)
  size.setUint32(end.length - 8, Math.floor(bytes.length / 2 ** 29))
  size.setUint32(end.length - 4, (bytes.length * 8) >>> 0)

  const state = Int32Array.from(START)
  const w = new Int32Array(64)
  const add = (from: Uint8Array, upTo: number) => {
    const view = new DataView(from.buffer, from.byteOffset, from.byteLength)
    for (let at = 0; at < upTo; at += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getInt32(at + i * 4)
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15] as number
        const y = w[i - 2] as number
        const s0 = turn(x, 7) ^ turn(x, 18) ^ (x >>> 3)
        const s1 = turn(y, 17) ^ turn(y, 19) ^ (y >>> 10)
        w[i] = (w[i - 16] as number) + s0 + (w[i - 7] as number) + s1
      }
      let [a, b, c, d, e, f, g, h] = state as unknown as [
        ...[number, number, number, number],
        ...[number, number, number, number],
      ]
      for (let i = 0; i < 64; i++) {
        const s1 = turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)
        const one = (h + s1 + ((e & f) ^ (~e & g)) + (K[i] as number) + (w[i] as number)) | 0
        const s0 = turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)
        const two = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0
        h = g
        g = f
        f = e
        e = (d + one) | 0
        d = c
        c = b
        b = a
        a = (one + two) | 0
      }
      for (const [i, value] of [a, b, c, d, e, f, g, h].entries()) state[i] = (state[i] as number) + value
    }
  }
  add(bytes, whole)
  add(end, end.length)
  return Array.from(state, (word) => (word >>> 0).toString(16).padStart(8, '0')).join('')
}
