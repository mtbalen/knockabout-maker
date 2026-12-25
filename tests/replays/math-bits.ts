import type * as kmath from '../../packages/runtime/src/sim/core/kmath.ts'

const view = new DataView(new ArrayBuffer(8))
const bits = (n: number) => {
  view.setFloat64(0, n)
  return view.getBigUint64(0).toString(16).padStart(16, '0')
}
/** kmath's answers as bits, over a spread of arguments, one line for each function. */
/** One number for very many answers, to catch a constant that is wrong in its last digits. */
function together(n: number, f: (i: number) => number): string {
  let [a, b] = [1, 2]
  for (let i = 0; i < n; i++) {
    view.setFloat64(0, f(i))
    a = Math.imul(a ^ view.getInt32(0), 0x01000193)
    b = Math.imul(b ^ view.getInt32(4), 0x01000193) + a
  }
  return [a, b].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('')
}
export function mathBits({ sin, cos, direction, pow }: typeof kmath): Record<string, string[]> {
  const range = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => bits(f(i)))
  /** From 0 up to 1, evenly spread. */
  const spread = (i: number) => (i * 0.6180339887498949) % 1
  return {
    many: [
      together(200_000, (i) => sin(spread(i) * 360)),
      together(200_000, (i) => cos(spread(i) * 360)),
      together(200_000, (i) => direction(spread(i) * 2 - 1, spread(i * 7 + 3) * 2 - 1)),
      // High powers enlarge the smallest error.
      together(400_000, (i) => pow(0.7 + spread(i), spread(i * 5 + 1) * 1000)),
    ],
    sin: range(40, (i) => sin(i * 37.7 - 700)),
    cos: range(40, (i) => cos(i * 37.7 - 700)),
    direction: range(40, (i) => direction(i * 13.3 - 250, i * i * 0.7 - 300)),
    pow: range(40, (i) => pow(0.05 + i * 0.63, i * 0.37 - 7)),
    /** Bases near 1, where a small mistake in a constant shows. */
    powNearOne: range(400, (i) => pow(0.5 + ((i * 0.6180339887) % 1), 1 + i / 40)),
  }
}
