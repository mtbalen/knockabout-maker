// Reading, measuring and writing sound: 05 section 7. Nobody listens here; the numbers are all there is.
import { encodeWav } from '@knockabout/soundmaker'
import { StbVorbis } from 'stb-vorbis'
import { createMp3Encoder } from 'wasm-media-encoders'

export const RATE = 44_100
export interface Audio {
  rate: number
  channels: Float32Array[]
}

export async function readAudio(bytes: Uint8Array<ArrayBuffer>, name: string): Promise<Audio> {
  if (/\.wav$/i.test(name)) return readWav(bytes)
  await StbVorbis.ready
  const { sampleRate, channels } = StbVorbis.decode(bytes)
  return { rate: sampleRate, channels: channels.map((each) => Float32Array.from(each)) }
}
function fromMuLaw(byte: number): number {
  const u = ~byte & 0xff
  const size = (((u & 15) << 3) + 132) << ((u >> 4) & 7)
  return (u & 128 ? 132 - size : size - 132) / 0x8000
}
/** Sun's older kind of file, which calls itself .wav now and then. */
function readSnd(view: DataView): Audio {
  if (view.getUint32(12) !== 1) throw new Error('a .snd file that is not mu-law')
  const [from, rate, channels] = [view.getUint32(4), view.getUint32(16), view.getUint32(20)]
  const count = Math.floor((view.byteLength - from) / channels)
  return {
    rate,
    channels: Array.from({ length: channels }, (_, c) =>
      Float32Array.from({ length: count }, (_, i) => fromMuLaw(view.getUint8(from + i * channels + c))),
    ),
  }
}
function readWav(bytes: Uint8Array): Audio {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  if (view.getUint32(0) === 0x2e736e64) return readSnd(view)
  let form: { kind: number; channels: number; rate: number; bits: number } | undefined
  for (let at = 12; at + 8 <= bytes.length; ) {
    const id = String.fromCharCode(...bytes.subarray(at, at + 4))
    const size = view.getUint32(at + 4, true)
    if (id === 'fmt ') {
      const kind = view.getUint16(at + 8, true)
      form = {
        kind: kind === 0xfffe ? view.getUint16(at + 32, true) : kind,
        channels: view.getUint16(at + 10, true),
        rate: view.getUint32(at + 12, true),
        bits: view.getUint16(at + 22, true),
      }
    } else if (id === 'data' && form) {
      const { kind, channels, rate, bits } = form
      const wide = bits / 8
      const count = Math.floor(Math.min(size, bytes.length - at - 8) / wide / channels)
      const read = (where: number): number => {
        if (kind === 1 && bits === 16) return view.getInt16(where, true) / 0x8000
        if (kind === 1 && bits === 24)
          return ((view.getUint16(where, true) | (view.getInt8(where + 2) << 16)) as number) / 0x800000
        if (kind === 1 && bits === 8) return (view.getUint8(where) - 128) / 128
        if (kind === 3 && bits === 32) return view.getFloat32(where, true)
        if (kind === 7) return fromMuLaw(view.getUint8(where))
        throw new Error(`a WAV of kind ${kind} with ${bits} bits`)
      }
      return {
        rate,
        channels: Array.from({ length: channels }, (_, c) =>
          Float32Array.from({ length: count }, (_, i) => read(at + 8 + (i * channels + c) * wide)),
        ),
      }
    }
    at += 8 + size + (size & 1)
  }
  throw new Error('not a WAV that holds sound')
}

/** To another rate, by a windowed sine 32 crossings long. `wraps`: what comes before the start is the end. */
export function resampled(from: Float32Array, rate: number, wraps = false, to = RATE): Float32Array {
  if (rate === to) return from
  const step = rate / to
  const cut = Math.min(1, to / rate) * 0.97
  const reach = Math.ceil(32 / cut)
  const n = from.length
  return Float32Array.from({ length: Math.round(n / step) }, (_, i) => {
    const at = i * step
    let sum = 0
    let all = 0
    for (let j = Math.ceil(at - reach); j <= at + reach; j++) {
      const x = j - at
      const angle = Math.PI * x * cut
      const weight =
        (x === 0 ? 1 : Math.sin(angle) / angle) *
        (0.42 + 0.5 * Math.cos((Math.PI * x) / reach) + 0.08 * Math.cos((2 * Math.PI * x) / reach))
      all += weight
      const k = wraps ? ((j % n) + n) % n : j
      sum += weight * (from[k] ?? 0)
    }
    return sum / all
  })
}
export const mono = ({ channels }: Audio): Float32Array => {
  const [left = new Float32Array(), right] = channels
  return right ? left.map((x, i) => (x + (right[i] as number)) / 2) : left
}
export const decibels = (ratio: number) => 20 * Math.log10(Math.max(1e-9, ratio))
export const peakOf = (samples: Float32Array) => samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0)
export const meanPower = (samples: Float32Array) =>
  samples.length === 0 ? 0 : samples.reduce((sum, x) => sum + x * x, 0) / samples.length

/** Without what is quieter than -60 dB of its peak at both ends, and with 2 ms fades. */
export function trimmed(samples: Float32Array, below = -60): Float32Array {
  const least = peakOf(samples) * 10 ** (below / 20)
  let from = 0
  let to = samples.length
  while (from < to && Math.abs(samples[from] as number) < least) from++
  while (to > from && Math.abs(samples[to - 1] as number) < least) to--
  return faded(samples.slice(Math.max(0, from - 44), Math.min(samples.length, to + 88)), 0.002, 0.002)
}
export function faded(samples: Float32Array, rise: number, fall: number, rate = RATE): Float32Array {
  const [up, down] = [Math.max(1, rise * rate), Math.max(1, fall * rate)]
  const n = samples.length
  return samples.map((x, i) => x * Math.min(1, i / up) * Math.min(1, (n - 1 - i) / down))
}

/** ITU-R BS.1770, with its two gates: the loudness of a whole piece, in LUFS. */
export function loudnessOf(channels: readonly Float32Array[], rate = RATE): number {
  const biquads = weighting(rate)
  const hop = Math.round(rate / 10)
  const powers = channels.map((samples) => {
    const [a, b] = biquads
    let [x1, x2, y1, y2, z1, z2, sum] = [0, 0, 0, 0, 0, 0, 0]
    const hops: number[] = []
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i] as number
      const y = a.b[0] * x + a.b[1] * x1 + a.b[2] * x2 - a.a[0] * y1 - a.a[1] * y2
      const z = b.b[0] * y + b.b[1] * y1 + b.b[2] * y2 - b.a[0] * z1 - b.a[1] * z2
      ;[x2, x1, y2, y1, z2, z1] = [x1, x, y1, y, z1, z]
      sum += z * z
      if ((i + 1) % hop === 0) {
        hops.push(sum / hop)
        sum = 0
      }
    }
    return hops
  })
  const blocks: number[] = []
  const count = powers[0]?.length ?? 0
  for (let i = 0; i + 4 <= count; i++)
    blocks.push(
      powers.reduce((all, hops) => all + hops.slice(i, i + 4).reduce((sum, p) => sum + p, 0) / 4, 0),
    )
  const lufs = (power: number) => 10 * Math.log10(Math.max(1e-12, power)) - 0.691
  const mean = (list: readonly number[]) => list.reduce((sum, p) => sum + p, 0) / Math.max(1, list.length)
  const heard = blocks.filter((p) => lufs(p) > -70)
  const gate = lufs(mean(heard)) - 10
  return lufs(mean(heard.filter((p) => lufs(p) > gate)))
}
type Biquad = { b: [number, number, number]; a: [number, number] }
function weighting(rate: number): [Biquad, Biquad] {
  const [vh, vb] = [1.584864701130855, 1.2587209302325]
  let k = Math.tan((Math.PI * 1681.974450955533) / rate)
  let q = 0.7071752369554196
  let d = 1 + k / q + k * k
  const shelf: Biquad = {
    b: [(vh + (vb * k) / q + k * k) / d, (2 * (k * k - vh)) / d, (vh - (vb * k) / q + k * k) / d],
    a: [(2 * (k * k - 1)) / d, (1 - k / q + k * k) / d],
  }
  k = Math.tan((Math.PI * 38.13547087602444) / rate)
  q = 0.5003270373238773
  d = 1 + k / q + k * k
  return [shelf, { b: [1, -2, 1], a: [(2 * (k * k - 1)) / d, (1 - k / q + k * k) / d] }]
}
/** The loudest 400 ms, as the sound maker levels its own. Shorter sounds count with the silence after them. */
export function loudestMoment(samples: Float32Array): number {
  const long = new Float32Array(Math.max(samples.length, RATE * 0.4) + RATE * 0.4)
  long.set(samples)
  const [shelf, pass] = weighting(RATE)
  let [x1, x2, y1, y2, z1, z2] = [0, 0, 0, 0, 0, 0]
  const span = Math.round(RATE * 0.4)
  const squares = new Float64Array(long.length)
  let [sum, most] = [0, 0]
  for (let i = 0; i < long.length; i++) {
    const x = long[i] as number
    const y = shelf.b[0] * x + shelf.b[1] * x1 + shelf.b[2] * x2 - shelf.a[0] * y1 - shelf.a[1] * y2
    const z = y - 2 * y1 + y2 - pass.a[0] * z1 - pass.a[1] * z2
    ;[x2, x1, y2, y1, z2, z1] = [x1, x, y1, y, z1, z]
    squares[i] = z * z
    sum += z * z - (i >= span ? (squares[i - span] as number) : 0)
    most = Math.max(most, sum)
  }
  return 10 * Math.log10(Math.max(1e-12, most / span)) - 0.691
}

export interface Seam {
  /** The jump between the last sample and the first, against the largest steps around them. Above 1 it may click. */
  jump: number
  /** How much louder or quieter it goes on, in dB, from the last to the first quarter of a second. */
  level: number
  /** Near-silence before the join, in seconds. */
  gap: number
  /** How much its sound changes at the join, against how much it changes from beat to beat anyway. */
  colour: number
}
export function seamOf(channels: readonly Float32Array[], rate = RATE): Seam {
  const mixed = mono({ rate, channels: [...channels] })
  const n = mixed.length
  const step = (i: number) => Math.abs((mixed[(i + 1) % n] as number) - (mixed[i % n] as number))
  let around = 1e-6
  for (let i = 1; i < 0.02 * rate; i++) around = Math.max(around, step(n - 1 - i), step(i))
  const quarter = Math.round(rate / 4)
  const power = (from: number) => meanPower(mixed.subarray(from, from + quarter))
  const least = peakOf(mixed) * 10 ** (-45 / 20)
  let end = n
  while (end > 0 && Math.abs(mixed[end - 1] as number) < least) end--
  const parts = 40
  const change = (at: number) => distance(bands(mixed, at - quarter, quarter), bands(mixed, at, quarter))
  const usual = Array.from({ length: parts }, (_, i) =>
    change(Math.floor(quarter + ((i + 0.5) / parts) * (n - 2 * quarter))),
  ).sort((a, b) => a - b)
  return {
    jump: step(n - 1) / around,
    level: 10 * Math.log10((power(0) + 1e-9) / (power(n - quarter) + 1e-9)),
    gap: (n - end) / rate,
    colour:
      distance(bands(mixed, n - quarter, quarter), bands(mixed, 0, quarter)) /
      (usual[parts * 0.75] as number),
  }
}
/** Power in twelve bands of an octave or less, in decibels. */
function bands(samples: Float32Array, from: number, length: number): number[] {
  const size = 4096
  const at = Math.max(0, from + Math.floor((length - size) / 2))
  const [re, im] = [new Float64Array(size), new Float64Array(size)]
  for (let i = 0; i < size; i++)
    re[i] = (samples[at + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))
  fft(re, im)
  return Array.from({ length: 12 }, (_, b) => {
    let sum = 1e-9
    for (let k = Math.floor(4 * 1.7 ** b); k < Math.min(size / 2, Math.floor(4 * 1.7 ** (b + 1))); k++)
      sum += (re[k] as number) ** 2 + (im[k] as number) ** 2
    return Math.max(-40, 10 * Math.log10(sum))
  })
}
const distance = (a: readonly number[], b: readonly number[]) =>
  Math.sqrt(a.reduce((sum, x, i) => sum + (x - (b[i] as number)) ** 2, 0) / a.length)
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j] as number, re[i] as number]
      ;[im[i], im[j]] = [im[j] as number, im[i] as number]
    }
  }
  for (let size = 2; size <= n; size *= 2)
    for (let k = 0; k < size / 2; k++) {
      const [c, s] = [Math.cos((2 * Math.PI * k) / size), -Math.sin((2 * Math.PI * k) / size)]
      for (let a = k; a < n; a += size) {
        const b = a + size / 2
        const x = (re[b] as number) * c - (im[b] as number) * s
        const y = (re[b] as number) * s + (im[b] as number) * c
        re[b] = (re[a] as number) - x
        im[b] = (im[a] as number) - y
        re[a] = (re[a] as number) + x
        im[a] = (im[a] as number) + y
      }
    }
}

/** Where the pitch or colour of a short sound lies, second by second. For finding near doubles. */
export function shapeOf(samples: Float32Array): number[] {
  const parts = 6
  const wide = Math.max(4096, Math.floor(samples.length / parts))
  const own = Array.from({ length: parts }, (_, i) => bands(samples, i * wide, wide))
  const top = Math.max(...own.flat())
  return [...own.flat().map((x) => Math.max(-50, x - top)), 20 * Math.log2(samples.length / RATE)]
}
export const unlike = distance

export const wavOf = (samples: Float32Array): Uint8Array<ArrayBuffer> => encodeWav(samples, RATE)

/** 05 section 7: what is before the start and after the end, so that a small shift does not matter. Seconds. */
export const WRAP = 0.25
/** A loop as MP3, with its end before its start and its start after its end. */
export async function mp3Of(channels: readonly Float32Array[], kbits: 96 | 128, wraps: boolean) {
  const around = wraps ? Math.round(WRAP * RATE) : 0
  const laid = channels.map((samples) => {
    const n = samples.length
    return Float32Array.from({ length: n + 2 * around }, (_, i) => samples[(i - around + n) % n] as number)
  })
  const encoder = await createMp3Encoder()
  encoder.configure({
    sampleRate: RATE,
    channels: laid.length as 1 | 2,
    bitrate: kbits,
    outputSampleRate: RATE,
  })
  const parts: Uint8Array[] = []
  const block = 1152 * 40
  for (let at = 0; at < (laid[0]?.length ?? 0); at += block)
    parts.push(encoder.encode(laid.map((each) => each.subarray(at, at + block)) as never).slice())
  parts.push(encoder.finalize().slice())
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    bytes.set(part, at)
    at += part.length
  }
  const seconds = (channels[0]?.length ?? 0) / RATE
  return { bytes, ...(wraps ? { loopStart: WRAP, loopEnd: WRAP + seconds } : {}) }
}
