import { createHash } from 'node:crypto'
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { RATE } from './filter.ts'
import { encodeWav, FAMILY_IDS, moreLikeThis, NO_TWEAKS, newSound, parseRecipe, render } from './index.ts'
import { CEILING } from './loudness.ts'
import { measure } from './measure.ts'
import {
  FILTERS,
  type Layer,
  LIMITS,
  MATERIALS,
  type Recipe,
  SHAPES,
  type Source,
  tidyLayer,
  VOWELS,
} from './recipe.ts'

const from = ([min, max]: readonly [number, number]) =>
  fc.oneof(
    { weight: 6, arbitrary: fc.double({ min, max, noNaN: true }) },
    { weight: 1, arbitrary: fc.constantFrom(min, max) },
  )
const whole = ([min, max]: readonly [number, number]) => fc.integer({ min, max })
const seed = fc.integer({ min: 0, max: 4294967295 })

const source: fc.Arbitrary<Source> = fc.oneof(
  fc.record({
    kind: fc.constant('tone' as const),
    shape: fc.constantFrom(...SHAPES),
    hertz: from(LIMITS.tone.hertz),
    glide: from(LIMITS.tone.glide),
    bend: from(LIMITS.tone.bend),
    steps: fc.array(from(LIMITS.tone.step), { maxLength: LIMITS.steps }),
  }),
  fc.constant({ kind: 'air' as const }),
  fc.record({ kind: fc.constant('crackle' as const), perSecond: from(LIMITS.crackle.perSecond) }),
  fc.record({
    kind: fc.constant('struck' as const),
    material: fc.constantFrom(...MATERIALS),
    hertz: from(LIMITS.struck.hertz),
    ring: from(LIMITS.struck.ring),
  }),
  fc.record({
    kind: fc.constant('voice' as const),
    vowel: fc.constantFrom(...VOWELS),
    toVowel: fc.constantFrom(...VOWELS),
    hertz: from(LIMITS.voice.hertz),
    glide: from(LIMITS.voice.glide),
    people: whole(LIMITS.voice.people),
  }),
)
const layer: fc.Arbitrary<Layer> = fc
  .record({
    source,
    level: from(LIMITS.layer.level),
    at: from(LIMITS.layer.at),
    rise: from(LIMITS.layer.rise),
    hold: from(LIMITS.layer.hold),
    fall: from(LIMITS.layer.fall),
    filter: fc.option(
      fc.record({
        kind: fc.constantFrom(...FILTERS),
        hertz: from(LIMITS.filter.hertz),
        sweep: from(LIMITS.filter.sweep),
        focus: from(LIMITS.filter.focus),
      }),
    ),
    wobble: fc.option(
      fc.record({
        perSecond: from(LIMITS.wobble.perSecond),
        pitch: from(LIMITS.wobble.pitch),
        level: from(LIMITS.wobble.level),
      }),
    ),
    repeat: fc.option(
      fc.record({
        count: whole(LIMITS.repeat.count),
        gap: from(LIMITS.repeat.gap),
        quicken: from(LIMITS.repeat.quicken),
        fade: from(LIMITS.repeat.fade),
        climb: from(LIMITS.repeat.climb),
        uneven: from(LIMITS.repeat.uneven),
      }),
    ),
  })
  .map(tidyLayer)
const t = LIMITS.tweaks
const recipe: fc.Arbitrary<Recipe> = fc.record({
  version: fc.constant(1 as const),
  family: fc.constantFrom(...FAMILY_IDS),
  seed,
  loop: fc.option(from(LIMITS.loop), { freq: 5 }),
  layers: fc.array(layer, { minLength: 1, maxLength: LIMITS.layers }),
  tweaks: fc.record({
    pitch: from(t.pitch),
    length: from(t.length),
    brightness: from(t.brightness),
    roughness: from(t.roughness),
    wobble: from(t.wobble),
    echo: from(t.echo),
  }),
})

/** What every sound must be, however strange its recipe. */
function sound(r: Recipe) {
  // In the message itself, because a shortened log may lose what fast-check says about its seed.
  const told = JSON.stringify(r)
  const { samples } = render(r)
  expect(samples.every(Number.isFinite), told).toBe(true)
  const m = measure(samples)
  expect(m.peak, told).toBeLessThanOrEqual(20 * Math.log10(CEILING) + 1e-6)
  if (r.loop !== null) {
    // -28 LUFS, or as near as the peak limit allows.
    expect(m.loudness > -28.5 || m.peak > -3.1, `${m.loudness} LUFS, peak ${m.peak}: ${told}`).toBe(true)
    expect(m.loudness, told).toBeLessThan(-27.5)
    expect(samples.length, told).toBe(Math.round(r.loop * r.tweaks.length * RATE))
    return { samples, m }
  }
  // Heard: either at the target loudness, or as loud as the peak limit allows.
  expect(m.loudness > -17 || m.peak > -4.5, `${m.loudness} LUFS, peak ${m.peak}: ${told}`).toBe(true)
  expect(m.loudness, told).toBeLessThan(-15.5)
  // No click: both ends are zero and stay near it for 0.2 ms.
  expect(Math.abs(samples[0] as number), told).toBe(0)
  expect(Math.abs(samples.at(-1) as number), told).toBe(0)
  expect(m.edge, told).toBeLessThan(0.05)
  expect(m.seconds, told).toBeGreaterThanOrEqual(0.01)
  expect(m.seconds, told).toBeLessThan(LIMITS.seconds * 2 + 2)
  return { samples, m }
}

const DRONE: Recipe = {
  version: 1,
  family: 'door',
  seed: 1065911617,
  loop: null,
  layers: [
    {
      source: { kind: 'struck', material: 'wood', hertz: 111, ring: 0.02 },
      level: 0.1702,
      at: 0,
      rise: 0,
      hold: 0,
      fall: 2,
      filter: { kind: 'high', hertz: 14000, sweep: 0, focus: 1.91 },
      wobble: null,
      repeat: null,
    },
    {
      source: { kind: 'tone', shape: 'reedy', hertz: 39.65, glide: 0, bend: 0, steps: [0, 0, 0] },
      level: 0.119,
      at: 0,
      rise: 0,
      hold: 0,
      fall: 0.2956,
      filter: null,
      wobble: { perSecond: 48.48, pitch: 0, level: 0 },
      repeat: { count: 5, gap: 1, quicken: 0.8752, fade: 0.5781, climb: 0, uneven: 0 },
    },
  ],
  tweaks: { pitch: 0, length: 0.79, brightness: 0, roughness: 0, wobble: 0, echo: 0 },
}
const THUD: Recipe = {
  version: 1,
  family: 'jump',
  seed: 0,
  loop: null,
  layers: [
    {
      source: { kind: 'struck', material: 'wood', hertz: 30, ring: 0.02 },
      level: 0.05,
      at: 0,
      rise: 0,
      hold: 0,
      fall: 0.01,
      filter: { kind: 'high', hertz: 14000, sweep: 0, focus: 0.5 },
      wobble: null,
      repeat: { count: 2, gap: 0.01, quicken: 0.8, fade: 0.5, climb: 0, uneven: 0 },
    },
    {
      source: { kind: 'tone', shape: 'round', hertz: 30, glide: 0, bend: 0, steps: [] },
      level: 0.05,
      at: 0,
      rise: 0,
      hold: 0,
      fall: 0.01,
      filter: null,
      wobble: null,
      repeat: null,
    },
  ],
  tweaks: { pitch: 0, length: 0.5, brightness: 0, roughness: 0, wobble: 0, echo: 0 },
}

describe('any valid recipe', () => {
  test('is never broken, clipped, silent or clicking', { timeout: 300_000 }, async () => {
    await fc.assert(
      fc.property(recipe, (r) => {
        expect(parseRecipe(r)).toEqual({ ok: true, recipe: r })
        sound(r)
      }),
      { numRuns: 120 },
    )
  })

  test('is heard even when pushed above hearing', () => {
    const struck: Layer = {
      source: { kind: 'struck', material: 'wood', hertz: 6000, ring: 0.5 },
      level: 1,
      at: 0,
      rise: 0,
      hold: 0,
      fall: 0.3,
      filter: null,
      wobble: null,
      repeat: null,
    }
    sound({ ...newSound('hit', 1), layers: [struck], tweaks: { ...NO_TWEAKS, pitch: 24 } })
  })

  // Found by chance, once in about 1100 sounds. The first moment was louder than the rest, and cut off by the fade it
  // stayed as a snap.
  test.each([
    ['a low drone', DRONE, 100],
    ['a thud of 11 ms', THUD, 20],
  ])('a hard start is no click: %s', (_, r, soonest) => {
    expect(parseRecipe(r)).toEqual({ ok: true, recipe: r })
    const { samples } = sound(r)
    // How long it takes to reach half its peak, in samples.
    const half = 10 ** (measure(samples).peak / 20) / 2
    expect(samples.findIndex((x) => Math.abs(x) >= half)).toBeGreaterThanOrEqual(soonest)
  })

  test('gives the same samples again, and survives being saved', { timeout: 60_000 }, async () => {
    await fc.assert(
      fc.property(recipe, (r) => {
        const saved = parseRecipe(JSON.parse(JSON.stringify(r)))
        if (!saved.ok) throw new Error(saved.problems.join())
        expect(
          Buffer.compare(
            Buffer.from(render(r).samples.buffer),
            Buffer.from(render(saved.recipe).samples.buffer),
          ),
        ).toBe(0)
      }),
      { numRuns: 15 },
    )
  })

  test('has relatives that are also valid', { timeout: 120_000 }, async () => {
    await fc.assert(
      fc.property(recipe, seed, fc.double({ min: 0, max: 1, noNaN: true }), (r, s, amount) => {
        const next = moreLikeThis(r, s, amount)
        expect(parseRecipe(next)).toEqual({ ok: true, recipe: next })
        expect(next.tweaks).toEqual(r.tweaks)
      }),
      { numRuns: 500 },
    )
  })
})

describe.each(FAMILY_IDS)('%s', (family) => {
  test('makes valid, sound, varied sounds of a sensible length', { timeout: 60_000 }, () => {
    const seen = new Set<string>()
    for (let s = 0; s < 40; s++) {
      const r = newSound(family, s)
      expect(parseRecipe(r)).toEqual({ ok: true, recipe: r })
      expect(newSound(family, s)).toEqual(r)
      const { samples, m } = sound(r)
      expect(m.seconds).toBeGreaterThan(0.03)
      expect(m.seconds).toBeLessThan(family === 'rain' ? 10 : 2)
      seen.add(createHash('sha256').update(samples).digest('hex'))
      sound(moreLikeThis(r, s))
    }
    expect(seen.size).toBe(40)
  })
})

describe('families do what their names say', () => {
  const all = (family: (typeof FAMILY_IDS)[number]) =>
    Array.from({ length: 30 }, (_, s) => measure(render(newSound(family, s)).samples))
  const share = (list: ReturnType<typeof all>, is: (m: ReturnType<typeof measure>) => boolean) =>
    list.filter(is).length / list.length
  const middle = (list: ReturnType<typeof all>, key: 'seconds' | 'centre') =>
    list.map((m) => m[key]).sort((a, b) => a - b)[15] as number

  test('jumps and power-ups rise; explosions and power-downs sink', () => {
    expect(share(all('jump'), (m) => m.centreEnd > m.centreStart)).toBeGreaterThan(0.7)
    expect(share(all('power-up'), (m) => m.centreEnd > m.centreStart)).toBeGreaterThan(0.9)
    expect(share(all('explosion'), (m) => m.centreEnd < m.centreStart)).toBeGreaterThan(0.9)
    expect(share(all('power-down'), (m) => m.centreEnd < m.centreStart)).toBeGreaterThan(0.9)
  })
  test('blips and footsteps are short, explosions long, hits lower than pick-ups', () => {
    expect(middle(all('blip'), 'seconds')).toBeLessThan(0.15)
    expect(middle(all('footstep'), 'seconds')).toBeLessThan(0.25)
    expect(middle(all('explosion'), 'seconds')).toBeGreaterThan(0.3)
    expect(middle(all('hit'), 'centre')).toBeLessThan(middle(all('pickup'), 'centre'))
  })
})

describe('sliders', () => {
  const base = newSound('whistle', 2)
  const at = (tweaks: Partial<Recipe['tweaks']>, r = base) =>
    measure(render({ ...r, tweaks: { ...NO_TWEAKS, ...tweaks } }).samples)
  const plain = at({})
  test('each moves the sound the way its name says', () => {
    expect(at({ pitch: 12 }).centre).toBeGreaterThan(plain.centre * 1.8)
    expect(at({ pitch: -12 }).centre).toBeLessThan(plain.centre * 0.6)
    expect(at({ length: 2 }).seconds).toBeGreaterThan(plain.seconds * 1.8)
    expect(at({ length: 0.5 }).seconds).toBeLessThan(plain.seconds * 0.6)
    expect(at({ echo: 1 }).seconds).toBeGreaterThan(plain.seconds + 0.3)
    for (const family of FAMILY_IDS) {
      const r = newSound(family, 3)
      const usual = at({}, r).centre
      expect(at({ brightness: 1 }, r).centre, family).toBeGreaterThan(usual * 1.05)
      expect(at({ brightness: -1 }, r).centre, family).toBeLessThan(usual)
    }
  })
  test('each changes every family', () => {
    for (const family of FAMILY_IDS) {
      const r = newSound(family, 5)
      const usual = render(r).samples
      for (const tweak of [{ roughness: 0.5 }, { wobble: 0.5 }, { echo: 0.5 }, { pitch: 3 }]) {
        expect(render({ ...r, tweaks: { ...NO_TWEAKS, ...tweak } }).samples).not.toEqual(usual)
      }
    }
  })
})

test('a loop joins without a click or a dip', () => {
  for (let s = 0; s < 12; s++) {
    const { samples } = render(newSound('rain', s))
    const n = samples.length
    // The step across the join is no larger than the steps the rain takes all the time.
    const steps = Array.from({ length: n }, (_, i) =>
      Math.abs((samples[(i + 1) % n] as number) - (samples[i] as number)),
    )
    const join = steps[n - 1] as number
    expect(join).toBeLessThan([...steps].sort((a, b) => a - b)[Math.floor(n * 0.9995)] as number)
    // Nor does the loudness sag around it, compared with the whole.
    const power = (from: number, length: number) => {
      let sum = 0
      for (let i = 0; i < length; i++) sum += (samples[(from + i + n) % n] as number) ** 2
      return sum / length
    }
    for (const at of [-RATE / 2, 0, RATE / 4]) {
      const ratio = power(at, RATE / 2) / power(0, n)
      expect(ratio).toBeGreaterThan(0.6)
      expect(ratio).toBeLessThan(1.6)
    }
  }
})

test('recipes from a hostile file are refused, with reasons', async () => {
  const good = newSound('door', 1)
  const first = good.layers[0] as Layer
  const bad: [unknown, RegExp][] = [
    [null, /should be an object/],
    [{ ...good, version: 2 }, /version/],
    [{ ...good, extra: 1 }, /extra is not known/],
    [{ ...good, seed: -1 }, /seed/],
    [{ ...good, layers: [] }, /layers/],
    [{ ...good, layers: Array(5).fill(first) }, /layers/],
    [{ ...good, layers: [{ ...first, level: Number.NaN }] }, /level/],
    [{ ...good, layers: [{ ...first, source: { kind: 'file' } }] }, /kind/],
    [{ ...good, layers: [{ ...first, at: 2, hold: 2, fall: 2 }] }, /over 4 seconds/],
    [
      {
        ...good,
        layers: [
          {
            ...first,
            fall: 2,
            source: { kind: 'voice', vowel: 'ah', toVowel: 'oo', hertz: 100, glide: 0, people: 10 },
            repeat: { count: 40, gap: 0.01, quicken: 1, fade: 1, climb: 0, uneven: 0 },
          },
        ],
      },
      /too many/,
    ],
  ]
  for (const [input, why] of bad) {
    const result = parseRecipe(input)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.problems.join('\n')).toMatch(why)
  }
  await fc.assert(fc.property(fc.anything(), (x) => !parseRecipe(x).ok))
})

test('WAV files have a correct header and the same samples', () => {
  const { samples, rate } = render(newSound('zap', 4))
  const file = Buffer.from(encodeWav(samples, rate))
  expect(file.toString('latin1', 0, 4) + file.toString('latin1', 8, 16)).toBe('RIFFWAVEfmt ')
  expect(file.readUInt32LE(4)).toBe(file.length - 8)
  expect([
    file.readUInt16LE(20),
    file.readUInt16LE(22),
    file.readUInt32LE(24),
    file.readUInt16LE(34),
  ]).toEqual([1, 1, 44100, 16])
  expect(file.readUInt32LE(40)).toBe(samples.length * 2)
  for (let i = 0; i < samples.length; i++)
    expect(Math.abs(file.readInt16LE(44 + i * 2) / 32767 - (samples[i] as number))).toBeLessThan(2e-5)
})
