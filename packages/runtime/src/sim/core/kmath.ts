// biome-ignore-all lint/correctness/noPrecisionLoss: fdlibm writes its constants with more digits than a double holds
// Mathematics that gives the same bits everywhere. Browsers may differ in Math.sin and its friends, so this uses
// only + - * /, Math.sqrt and other exact functions. Angles are degrees, clockwise, because y points down.
//
// The kernels are ported from fdlibm, which carries this notice:
//   Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
//   Permission to use, copy, modify, and distribute this software is freely granted,
//   provided that this notice is preserved.

const RADIANS = 0.017453292519943295 // pi / 180
const DEGREES = 57.29577951308232 // 180 / pi

/** c[0] + z * (c[1] + z * (c[2] + ...)) */
function poly(z: number, c: readonly number[]): number {
  let sum = c[c.length - 1] as number
  for (let i = c.length - 2; i >= 0; i--) sum = (c[i] as number) + z * sum
  return sum
}

const SIN: readonly number[] = [
  8.33333333332248946124e-3, -1.98412698298579493134e-4, 2.75573137070700676789e-6,
  -2.50507602534068634195e-8, 1.58969099521155010221e-10,
]
/** Sine for x within pi/4 of 0. */
function kernelSin(x: number): number {
  const z = x * x
  return x + z * x * (-1.66666666666666324348e-1 + z * poly(z, SIN))
}
const COS: readonly number[] = [
  4.16666666666666019037e-2, -1.38888888888741095749e-3, 2.48015872894767294178e-5,
  -2.75573143513906633035e-7, 2.0875723212981748279e-9, -1.13596475577881948265e-11,
]
/** Cosine for x within pi/4 of 0. */
function kernelCos(x: number): number {
  const z = x * x
  const half = 0.5 * z
  const w = 1 - half
  return w + (1 - w - half + z * (z * poly(z, COS)))
}

/** Degrees from 0 up to, but not including, 360. */
export function wrapDegrees(degrees: number): number {
  const rest = degrees % 360 // The remainder operator is exact.
  const wrapped = rest < 0 ? rest + 360 : rest
  return wrapped === 360 || wrapped === 0 ? 0 : wrapped
}
function quarterTurn(degrees: number): [number, number] {
  const d = wrapDegrees(degrees)
  const quarter = Math.floor((d + 45) / 90)
  return [quarter % 4, (d - quarter * 90) * RADIANS]
}
/** Multiples of 90 are exact. */
export function sin(degrees: number): number {
  if (!Number.isFinite(degrees)) return 0
  const [quarter, rest] = quarterTurn(degrees)
  const value = quarter % 2 === 0 ? kernelSin(rest) : kernelCos(rest)
  return (quarter >= 2 ? -value : value) + 0
}
export function cos(degrees: number): number {
  if (!Number.isFinite(degrees)) return 0
  const [quarter, rest] = quarterTurn(degrees)
  const value = quarter % 2 === 0 ? kernelCos(rest) : kernelSin(rest)
  return (quarter === 1 || quarter === 2 ? -value : value) + 0
}

const ATAN_HIGH: readonly number[] = [
  4.63647609000806093515e-1, 7.85398163397448278999e-1, 9.82793723247329054082e-1, 1.5707963267948965,
]
const ATAN_LOW: readonly number[] = [
  2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17,
  6.12323399573676603587e-17,
]
const ATAN_ODD: readonly number[] = [
  3.33333333333329318027e-1, 1.42857142725034663711e-1, 9.09088713343650656196e-2, 6.66107313738753120669e-2,
  4.97687799461593236017e-2, 1.62858201153657823623e-2,
]
const ATAN_EVEN: readonly number[] = [
  -1.99999999998764832476e-1, -1.1111110405462355788e-1, -7.69187620504482999495e-2,
  -5.83357013379057348645e-2, -3.6531572744216915527e-2,
]
/** Arctangent of x from 0 to 1, in radians. */
function atan(x: number): number {
  let id = -1
  let t = x
  if (x >= 0.6875) {
    id = 1
    t = (x - 1) / (x + 1)
  } else if (x >= 0.4375) {
    id = 0
    t = (2 * x - 1) / (2 + x)
  }
  const z = t * t
  const w = z * z
  const sum = z * poly(w, ATAN_ODD) + w * poly(w, ATAN_EVEN)
  if (id < 0) return t - t * sum
  return (ATAN_HIGH[id] as number) - (t * sum - (ATAN_LOW[id] as number) - t)
}
/** The direction of (x, y): 0 along +x, 90 along +y. Multiples of 45 are exact. (0, 0) gives 0. */
export function direction(x: number, y: number): number {
  const across = Math.abs(x)
  const down = Math.abs(y)
  if (across === 0 && down === 0) return 0
  let d = 45
  if (across > down) d = atan(down / across) * DEGREES
  else if (down > across) d = 90 - atan(across / down) * DEGREES
  if (x < 0) d = 180 - d
  if (y < 0) d = 360 - d
  return wrapDegrees(d)
}
export function angle(x1: number, y1: number, x2: number, y2: number): number {
  return direction(x2 - x1, y2 - y1)
}
export function distance(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1
  const dy = y2 - y1
  return Math.sqrt(dx * dx + dy * dy)
}
/** The smaller turn between two directions, 0 to 180. */
export function turnBetween(a: number, b: number): number {
  const d = wrapDegrees(a - b)
  return d > 180 ? 360 - d : d
}

// The bits of a double, for pow. DataView fixes the byte order.
const bits = new DataView(new ArrayBuffer(8))
const highWord = (x: number) => {
  bits.setFloat64(0, x)
  return bits.getInt32(0)
}
const withHigh = (x: number, high: number) => {
  bits.setFloat64(0, x)
  bits.setInt32(0, high)
  return bits.getFloat64(0)
}
/** Clears the low word. */
const chop = (x: number) => {
  bits.setFloat64(0, x)
  bits.setUint32(4, 0)
  return bits.getFloat64(0)
}
const TWO53 = 9007199254740992

type Parity = 'fraction' | 'odd' | 'even'
function parity(y: number): Parity {
  if (Math.abs(y) >= TWO53) return 'even'
  if (Math.floor(y) !== y) return 'fraction'
  return Math.abs(y % 2) === 1 ? 'odd' : 'even'
}
/** x to the power y, with the special cases of Math.pow. A negative x with a fractional y gives NaN. */
export function pow(x: number, y: number): number {
  if (y === 0) return 1
  if (Number.isNaN(x) || Number.isNaN(y)) return Number.NaN
  const size = Math.abs(x)
  if (!Number.isFinite(y)) {
    if (size === 1) return Number.NaN
    return size > 1 === y > 0 ? Number.POSITIVE_INFINITY : 0
  }
  if (y === 1) return x
  if (y === -1) return 1 / x
  if (y === 2) return x * x
  if (y === 0.5 && x > 0) return Math.sqrt(x)
  const kind = parity(y)
  const negative = x < 0 || Object.is(x, -0)
  if (x < 0 && kind === 'fraction' && x !== Number.NEGATIVE_INFINITY) return Number.NaN
  let value: number
  if (size === 1) value = 1
  else if (size === 0 || size === Number.POSITIVE_INFINITY) value = y < 0 ? 1 / size : size
  else value = powPositive(size, y)
  return negative && kind === 'odd' ? -value : value
}

const LOG: readonly number[] = [
  5.99999999999994648725e-1, 4.28571428578550184252e-1, 3.33333329818377432918e-1, 2.72728123808534006489e-1,
  2.30660745775561754067e-1, 2.06975017800338417784e-1,
]
const EXP: readonly number[] = [
  1.66666666666666019037e-1, -2.77777777770155933842e-3, 6.61375632143793436117e-5, -1.6533902205465251539e-6,
  4.13813679705723846039e-8,
]
/** The logarithm of base to base 2, in two parts: the first with a clear low word. */
function log2(base: number): [number, number] {
  let ax = base
  let n = 0
  if (highWord(ax) < 0x00100000) {
    ax *= TWO53
    n = -53
  }
  let ix = highWord(ax)
  n += (ix >> 20) - 0x3ff
  const j = ix & 0x000fffff
  ix = j | 0x3ff00000
  const near15 = j > 0x3988e && j < 0xbb67a
  if (j >= 0xbb67a) {
    n += 1
    ix -= 0x00100000
  }
  ax = withHigh(ax, ix)
  const bp = near15 ? 1.5 : 1
  const u = ax - bp
  const v = 1 / (ax + bp)
  const ss = u * v
  const sHigh = chop(ss)
  let tHigh = withHigh(0, ((ix >> 1) | 0x20000000) + 0x00080000 + (near15 ? 0x00040000 : 0))
  let tLow = ax - (tHigh - bp)
  const sLow = v * (u - sHigh * tHigh - sHigh * tLow)
  const square = ss * ss
  const r = square * square * poly(square, LOG) + sLow * (sHigh + ss)
  const s2 = sHigh * sHigh
  tHigh = chop(3 + s2 + r)
  tLow = r - (tHigh - 3 - s2)
  const a = sHigh * tHigh
  const b = sLow * tHigh + tLow * ss
  const pHigh = chop(a + b)
  const pLow = b - (pHigh - a)
  const zHigh = 9.61796700954437255859e-1 * pHigh
  const zLow =
    -7.02846165095275826516e-9 * pHigh +
    pLow * 9.61796693925975554329e-1 +
    (near15 ? 1.35003920212974897128e-8 : 0)
  const shift = near15 ? 5.84962487220764160156e-1 : 0
  const t1 = chop(zHigh + zLow + shift + n)
  return [t1, zLow - (t1 - n - shift - zHigh)]
}
function powPositive(base: number, y: number): number {
  const huge = y > 0 ? base > 1 : base < 1
  // Beyond this, the answer is infinite or 0 for any base but 1.
  if (Math.abs(y) > 1.8446744073709552e19) return huge ? Number.POSITIVE_INFINITY : 0
  const [t1, t2] = log2(base)
  const y1 = chop(y)
  const low = (y - y1) * t1 + y * t2
  const high = y1 * t1
  const z = low + high
  if (z >= 1024 && (z > 1024 || low + 8.0085662595372944372e-17 > z - high)) return Number.POSITIVE_INFINITY
  if (z <= -1075 && (z < -1075 || low <= z - high)) return 0
  return twoTo(low, high)
}
/** 2 to the power (low + high). */
function twoTo(low: number, high: number): number {
  // fdlibm finds the nearest whole number by its bits. This is the same number: halves go away from zero.
  const z = low + high
  const n = Math.abs(z) > 0.5 ? (z < 0 ? -Math.floor(-z + 0.5) : Math.floor(z + 0.5)) : 0
  const rest = high - n
  const t = chop(low + rest)
  const u = t * 6.93147182464599609375e-1
  const v = (low - (t - rest)) * 6.93147180559945286227e-1 + t * -1.90465429995776804525e-9
  const sum = u + v
  const w = v - (sum - u)
  const q = sum * sum
  const c = sum - q * poly(q, EXP)
  const r = (sum * c) / (c - 2) - (w + sum * w)
  const value = 1 - (r - sum)
  const raised = (highWord(value) >> 20) + n
  if (raised > 0) return withHigh(value, highWord(value) + n * 0x00100000)
  // The answer is subnormal. Two steps, so that only the last one rounds.
  return withHigh(value, highWord(value) + (n + 128) * 0x00100000) * 2.938735877055719e-39
}
