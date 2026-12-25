// Recipe in, samples out. Nothing here reads a clock, a browser or Math.random.
import { exp2, semitones, sine } from './exact.ts'
import { Filter, RATE } from './filter.ts'
import { CLICK, edgeOf, level, levelLoop } from './loudness.ts'
import { type Random, random } from './random.ts'
import type { Layer, Recipe, Source, Tweaks } from './recipe.ts'
import { starts } from './recipe.ts'

export interface Sound {
  /** One channel, from -1 to 1. */
  samples: Float32Array<ArrayBuffer>
  rate: number
}

/** How many samples share one setting of pitch and filter: 0.4 ms. */
const BLOCK = 16
const TINY = 1e-12

/** Partials of struck things, as [ratio to the lowest, loudness, how fast it dies compared with the lowest]. */
const RINGS: Record<Extract<Source, { kind: 'struck' }>['material'], [number, number, number][]> = {
  // A bar free at both ends rings at 1, 2.76, 5.40 and 8.93. Wood loses its upper partials almost at once.
  wood: [
    [1, 1, 1],
    [2.76, 0.5, 3],
    [5.4, 0.25, 7],
    [8.93, 0.1, 12],
  ],
  metal: [
    [1, 0.7, 1],
    [1.51, 0.6, 1.1],
    [2.34, 0.8, 1.3],
    [3.17, 0.5, 1.7],
    [4.63, 0.5, 2.1],
    [6.29, 0.35, 2.8],
    [8.07, 0.25, 3.6],
  ],
  glass: [
    [1, 1, 1],
    [2.66, 0.45, 1.6],
    [4.81, 0.3, 2.6],
    [7.52, 0.15, 4],
  ],
  // A round skin rings at the zeros of Bessel functions.
  drum: [
    [1, 1, 1],
    [1.59, 0.55, 1.8],
    [2.14, 0.4, 2.4],
    [2.3, 0.3, 2.6],
    [2.92, 0.2, 3.5],
  ],
  box: [
    [1, 1, 1],
    [1.83, 0.7, 1.3],
    [2.71, 0.6, 1.7],
    [3.88, 0.35, 2.6],
    [5.35, 0.25, 4],
  ],
}

/** Typical resonances of an adult voice: [hertz, loudness] three times. */
const MOUTHS: Record<Extract<Source, { kind: 'voice' }>['vowel'], [number, number][]> = {
  ah: [
    [740, 1],
    [1180, 0.6],
    [2550, 0.2],
  ],
  aw: [
    [590, 1],
    [900, 0.6],
    [2500, 0.12],
  ],
  oh: [
    [460, 1],
    [830, 0.45],
    [2450, 0.08],
  ],
  oo: [
    [330, 1],
    [760, 0.25],
    [2300, 0.05],
  ],
}

/** Rounds off the corner of a jump in a wave so that it does not whistle. `t` is the phase, `step` its speed. */
function corner(t: number, step: number): number {
  if (t < step) {
    const u = t / step
    return u + u - u * u - 1
  }
  if (t > 1 - step) {
    const u = (t - 1) / step
    return u * u + u + u + 1
  }
  return 0
}

/** An S-shaped ramp from exactly 0 to exactly 1. */
const ease = (u: number) => u * u * (3 - 2 * u)

const wrap = (t: number) => t - Math.floor(t)

function wave(shape: Extract<Source, { kind: 'tone' }>['shape'], t: number, step: number): number {
  switch (shape) {
    case 'round':
      return sine(t)
    case 'soft':
      return 0.8 * sine(t) + 0.3 * sine(2 * t) + 0.15 * sine(3 * t)
    case 'hollow':
      return (t < 0.5 ? 1 : -1) + corner(t, step) - corner(wrap(t + 0.5), step)
    case 'reedy':
      return (t < 0.22 ? 1.56 : -0.44) + corner(t, step) - corner(wrap(t + 0.78), step)
    case 'buzzy':
      return 2 * t - 1 - corner(t, step)
  }
}

/** Bends a 0 to 1 ramp: positive moves early, negative late. */
const bent = (u: number, bend: number) => {
  const k = exp2(-3 * bend)
  return u / (u + k * (1 - u))
}

interface Wobble {
  perSecond: number
  pitch: number
  level: number
}

interface Event {
  /** In samples. */
  start: number
  rise: number
  hold: number
  fall: number
  gain: number
  /** Semitones added to every pitch and filter in the event. */
  shift: number
}

/** The sound itself for one event, before envelope and filter. Called once for each sample, in order. */
type Voice = (i: number, ramp: number, shift: number) => number

function voice(source: Source, length: number, rand: Random, stretch: number): Voice {
  switch (source.kind) {
    case 'tone': {
      let phase = 0
      let step = 0
      const count = source.steps.length
      return (i, u, shift) => {
        if (i % BLOCK === 0) {
          const tune = count > 0 ? (source.steps[Math.min(count - 1, Math.floor(u * count))] as number) : 0
          const pitch = source.hertz * semitones(shift + tune + source.glide * bent(u, source.bend))
          step = Math.min(0.4, Math.max(10, pitch) / RATE)
        }
        phase = wrap(phase + step)
        return wave(source.shape, phase, step)
      }
    }
    case 'air': {
      // Even noise is mostly shrill. Real air fades towards the top, so soften it from about 6 kHz.
      let soft = 0
      return () => {
        soft += 0.55 * (rand.next() * 2 - 1 - soft)
        return soft
      }
    }
    case 'crackle': {
      const chance = source.perSecond / RATE
      // Always at least one snap, just after the start, where the envelope has opened.
      return (i) =>
        i === 60 || rand.next() < chance ? (0.3 + 0.7 * rand.next()) * (rand.next() < 0.5 ? -1 : 1) : 0
    }
    case 'struck': {
      const parts = RINGS[source.material].map(([ratio, gain, damping], n) => ({
        hertz: source.hertz * ratio * (n === 0 ? 1 : rand.between(0.985, 1.015)),
        gain: gain * rand.between(0.8, 1.2),
        // Falls by 60 dB over the ring time.
        keep: exp2((-9.966 * damping) / (source.ring * stretch * RATE)),
        phase: 0,
        step: 0,
      }))
      return (i, _u, shift) => {
        let sum = 0
        for (const part of parts) {
          if (i % BLOCK === 0) part.step = (part.hertz * semitones(shift)) / RATE
          // The lowest partial always sounds, however high it is pushed. The rest drop out above hearing.
          if (part === parts[0]) part.step = Math.min(0.4, part.step)
          part.gain *= part.keep
          if (part.step > 0.42) continue
          part.phase = wrap(part.phase + part.step)
          sum += part.gain * sine(part.phase)
        }
        return sum
      }
    }
    case 'voice': {
      const from = MOUTHS[source.vowel]
      const to = MOUTHS[source.toVowel]
      // Heads of different sizes, or a crowd sounds like one person copied. People are dealt out among them.
      const heads = Array.from({ length: Math.min(4, source.people) }, () => {
        const size = rand.between(0.88, 1.14)
        let soft = 0
        return {
          sum: 0,
          // A real voice loses its upper overtones faster than a plain buzz does.
          soften: (x: number) => {
            soft += 0.11 * (x - soft)
            return soft
          },
          mouth: from.map(([hertz, gain], n) => {
            const [end, endGain] = to[n] as [number, number]
            return {
              hertz: hertz * size,
              end: end * size,
              gain,
              endGain,
              filter: new Filter('band', hertz * size, 6),
            }
          }),
        }
      })
      const crowd = Array.from({ length: source.people }, (_, n) => ({
        tune: n === 0 ? 0 : rand.between(-5, 5),
        glide: source.glide * rand.between(0.6, 1.4),
        late: n === 0 ? 0 : rand.between(0, 0.16) * length,
        gain: n === 0 ? 1 : rand.between(0.5, 1),
        drift: rand.between(3, 6),
        shaky: 0,
        phase: rand.next(),
        step: 0,
      }))
      return (i, u, shift) => {
        for (const head of heads) head.sum = (rand.next() - 0.5) * 0.25
        crowd.forEach((person, n) => {
          if (i % BLOCK === 0) {
            // No voice is steady: a slow waver, and small random slips.
            person.shaky = person.shaky * 0.98 + rand.between(-0.05, 0.05)
            const waver = 0.25 * sine(wrap((i / RATE) * person.drift + n * 0.37)) + person.shaky
            // Up a little, then away down, as people do when they are let down.
            const line = person.glide * u * u - 0.35 * person.glide * u * (1 - u)
            person.step = Math.min(0.1, (source.hertz * semitones(shift + person.tune + waver + line)) / RATE)
          }
          person.phase = wrap(person.phase + person.step)
          if (i < person.late) return
          const head = heads[n % heads.length] as (typeof heads)[number]
          head.sum +=
            wave('buzzy', person.phase, person.step) * person.gain * Math.min(1, (i - person.late) / 3000)
        })
        let out = 0
        for (const head of heads) {
          const x = head.soften(head.sum)
          for (const part of head.mouth) {
            if (i % BLOCK === 0)
              part.filter.tune((part.hertz + (part.end - part.hertz) * u) * semitones(shift * 0.5), 6)
            out += part.filter.next(x) * (part.gain + (part.endGain - part.gain) * u)
          }
        }
        return out
      }
    }
  }
}

function events(layer: Layer, tweaks: Tweaks, rand: Random): Event[] {
  const samples = (seconds: number) => Math.round(seconds * tweaks.length * RATE)
  const repeat = layer.repeat
  let gain = 1
  return starts(layer).map((at, n) => {
    const stray = repeat && n > 0 ? repeat.uneven : 0
    const event: Event = {
      start: Math.max(0, samples(at + (repeat?.gap ?? 0) * stray * rand.between(-0.45, 0.45))),
      // Never faster than a millisecond, or the start of a repeat would click.
      rise: Math.max(44, samples(layer.rise)),
      hold: samples(layer.hold * (1 + stray * rand.between(-0.4, 0.4))),
      fall: Math.max(88, samples(layer.fall * (1 + stray * rand.between(-0.4, 0.4)))),
      gain: gain * (1 - stray * rand.between(0, 0.6)),
      shift: tweaks.pitch + n * (repeat?.climb ?? 0) + stray * rand.between(-3, 3),
    }
    gain *= repeat?.fade ?? 1
    return event
  })
}

function renderEvent(out: Float64Array, layer: Layer, event: Event, tweaks: Tweaks, rand: Random): void {
  const { start, rise, hold, fall } = event
  const length = rise + hold + fall
  const play = voice(layer.source, length, rand, tweaks.length)
  const f = layer.filter
  const filter = f && new Filter(f.kind, f.hertz, f.focus)
  const shakes: Wobble[] = []
  if (layer.wobble) shakes.push(layer.wobble)
  if (tweaks.wobble > 0) shakes.push({ perSecond: 7, pitch: 2 * tweaks.wobble, level: 0.6 * tweaks.wobble })

  let shift = event.shift
  let shake = 1
  for (let i = 0; i < length; i++) {
    const u = i / length
    if (i % BLOCK === 0) {
      shift = event.shift
      for (const w of shakes) shift += w.pitch * sine(wrap(((start + i) / RATE) * w.perSecond))
      if (filter && f) filter.tune(f.hertz * semitones(shift + f.sweep * u), f.focus)
    }
    // Loudness is worked out every sample, because a stepped one buzzes.
    shake = 1
    for (const w of shakes)
      shake *= 1 - w.level * (0.5 - 0.5 * sine(wrap(((start + i) / RATE) * w.perSecond)))
    let envelope = 1
    if (i < rise) {
      envelope = ease(i / rise)
    } else if (i >= rise + hold) {
      const r = 1 - (i - rise - hold) / fall
      envelope = r * r
    }
    let x = play(i, u, shift)
    if (filter) x = filter.next(x)
    // In a loop, whatever runs past the end comes round to the start.
    const to = (start + i) % out.length
    out[to] = (out[to] as number) + x * envelope * shake * event.gain
  }
}

/** The loudest 50 ms, as a root mean square. */
function strength(samples: Float64Array): number {
  const width = Math.min(2205, samples.length)
  let sum = 0
  let best = 0
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i] as number
    sum += x * x
    if (i >= width) {
      const old = samples[i - width] as number
      sum -= old * old
    }
    if (sum > best) best = sum
  }
  return Math.sqrt(best / width)
}

/** The sliders that act on the whole sound: rough, bright, echo. */
function finish(mix: Float64Array, tweaks: Tweaks, loops: boolean): Float64Array {
  let top = 0
  for (const x of mix) top = Math.max(top, Math.abs(x))
  const scale = top > 0 ? 1 / top : 0

  const rough = tweaks.roughness
  const push = 1 + 14 * rough * rough
  const bright = tweaks.brightness
  const dull = bright < 0 ? new Filter('low', 14000 * exp2(5 * bright), 0.7) : null
  const edge = bright > 0 ? new Filter('high', 1800, 0.7) : null

  const delay = Math.round(0.13 * RATE)
  const tail = tweaks.echo > 0 ? delay * 6 : 0
  const line = new Float64Array(delay)
  const soften = new Filter('low', 3000, 0.6)
  const rumble = new Filter('high', 25, 0.7)

  // A loop goes round twice and keeps the second turn, so that filters and echoes run on across the join.
  const out = new Float64Array(loops ? mix.length * 2 : mix.length + tail)
  for (let i = 0; i < out.length; i++) {
    let x = i < mix.length || loops ? (mix[i % mix.length] as number) * scale : 0
    if (rough > 0) {
      const hard = (x * push) / (1 + Math.abs(x * push))
      x += (hard * (1 + 1 / push) - x) * Math.min(1, rough * 2)
    }
    if (dull) x = dull.next(x)
    if (edge) {
      // The cube adds the third overtone, so that even a pure note has something to brighten.
      x += bright * 1.2 * edge.next(x + 6 * x * x * x)
    }
    if (tail > 0) {
      const slot = i % delay
      const back = line[slot] as number
      line[slot] = x * 0.7 + soften.next(back) * 0.55
      x += back * 0.7 * tweaks.echo
    }
    out[i] = rumble.next(x)
  }
  return loops ? out.slice(mix.length) : out
}

/** Cuts silence below -60 dB from both ends, then fades the ends to exactly zero. */
function trim(samples: Float64Array, fadeIn: number): Float64Array {
  let top = 0
  for (const x of samples) top = Math.max(top, Math.abs(x))
  const quiet = top / 1000
  let first = 0
  let last = samples.length - 1
  while (first < last && Math.abs(samples[first] as number) <= quiet) first++
  while (last > first && Math.abs(samples[last] as number) <= quiet) last--
  first = Math.max(0, first - 44)
  const out = new Float64Array(Math.max(441, last - first + 1))
  for (let i = first; i <= last; i++) out[i - first] = samples[i] as number

  const fadeOut = 353
  for (let i = 0; i < fadeIn; i++) out[i] = (out[i] as number) * ease(i / fadeIn)
  for (let i = 0; i < fadeOut; i++) {
    const at = out.length - 1 - i
    out[at] = (out[at] as number) * ease(i / fadeOut)
  }
  return out
}

/**
 * The sound at its loudness, with ends that do not click. 2 ms of fading in are enough, except for a low note with a
 * hard start: its first moment is louder than all the rest. Then the fade is as long as it needs to be.
 */
function whole(done: Float64Array): Float32Array {
  let out = level(trim(done, FADE))
  for (let fade = FADE * 2; edgeOf(out) >= CLICK && fade < out.length; fade *= 2)
    out = level(trim(done, fade))
  return out
}
/** 2 ms. */
const FADE = 88

/** Half a second in which a loop's steady layers fade in over their own ends, at equal power. */
const JOIN = RATE / 2

/** Makes the sound. The same recipe always gives the same samples. Expects a recipe that parseRecipe accepts. */
export function render(recipe: Recipe): Sound {
  const { tweaks } = recipe
  const loops = recipe.loop !== null
  const turn = Math.round((recipe.loop ?? 0) * tweaks.length * RATE)
  let mix = new Float64Array(turn)
  recipe.layers.forEach((layer, n) => {
    let samples: Float64Array
    if (loops && !layer.repeat) {
      samples = new Float64Array(turn)
      const long = new Float64Array(turn + JOIN)
      const event = { start: 0, rise: 0, hold: long.length, fall: 0, gain: 1, shift: tweaks.pitch }
      renderEvent(long, layer, event, tweaks, random(recipe.seed, n, 0))
      for (let i = 0; i < turn; i++) samples[i] = long[i] as number
      for (let i = 0; i < JOIN; i++) {
        const u = i / JOIN
        samples[i] = (long[i] as number) * Math.sqrt(u) + (long[turn + i] as number) * Math.sqrt(1 - u)
      }
    } else {
      const list = events(layer, tweaks, random(recipe.seed, n))
      samples = new Float64Array(
        loops ? turn : Math.max(...list.map((e) => e.start + e.rise + e.hold + e.fall)),
      )
      list.forEach((event, i) => {
        renderEvent(samples, layer, event, tweaks, random(recipe.seed, n, i))
      })
    }
    // Every layer is brought to one strength first, so that `level` means the same for a hiss and a thud.
    const size = strength(samples)
    if (!(size > TINY)) return
    const gain = layer.level / size
    if (samples.length > mix.length) {
      const longer = new Float64Array(samples.length)
      longer.set(mix)
      mix = longer
    }
    for (let i = 0; i < samples.length; i++) mix[i] = (mix[i] as number) + (samples[i] as number) * gain
  })
  const done = finish(mix, tweaks, loops)
  return { samples: (loops ? levelLoop(done) : whole(done)) as Float32Array<ArrayBuffer>, rate: RATE }
}
