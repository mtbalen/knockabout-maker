// A recipe is plain JSON: up to four layers, each one kind of sound with its own timing, and six tweaks that
// the sliders move. It says how to make the sound and holds no samples.

export const FAMILY_IDS = [
  'jump',
  'pickup',
  'zap',
  'hit',
  'explosion',
  'footstep',
  'door',
  'splash',
  'blip',
  'power-up',
  'power-down',
  'whoosh',
  'whistle',
  'machine',
  'rain',
] as const
export type FamilyId = (typeof FAMILY_IDS)[number]

export const SHAPES = ['round', 'soft', 'hollow', 'reedy', 'buzzy'] as const
export const MATERIALS = ['wood', 'metal', 'glass', 'drum', 'box'] as const
export const VOWELS = ['ah', 'aw', 'oh', 'oo'] as const
export const FILTERS = ['low', 'band', 'high'] as const

export type Source =
  /** A steady note. `glide` is how far it slides, in semitones; `steps` plays a little tune along the way. */
  | {
      kind: 'tone'
      shape: (typeof SHAPES)[number]
      hertz: number
      glide: number
      bend: number
      steps: number[]
    }
  /** Rushing air: noise, shaped by the layer's filter. */
  | { kind: 'air' }
  /** Separate tiny snaps, scattered at random. */
  | { kind: 'crackle'; perSecond: number }
  /** Something struck once, which then rings. `ring` is in seconds. */
  | { kind: 'struck'; material: (typeof MATERIALS)[number]; hertz: number; ring: number }
  /** One or more people holding a vowel. */
  | {
      kind: 'voice'
      vowel: (typeof VOWELS)[number]
      toVowel: (typeof VOWELS)[number]
      hertz: number
      glide: number
      people: number
    }

export interface Layer {
  source: Source
  level: number
  /** Seconds. */
  at: number
  rise: number
  hold: number
  fall: number
  /** `sweep` moves the cut-off by that many semitones over the layer's length. */
  filter: { kind: (typeof FILTERS)[number]; hertz: number; sweep: number; focus: number } | null
  wobble: { perSecond: number; pitch: number; level: number } | null
  /** Plays the layer again. `quicken` below 1 closes the gaps up; `climb` is semitones each time. */
  repeat: { count: number; gap: number; quicken: number; fade: number; climb: number; uneven: number } | null
}

export interface Tweaks {
  pitch: number
  length: number
  brightness: number
  roughness: number
  wobble: number
  echo: number
}

export interface Recipe {
  /** The version of the synthesiser that this recipe was made for. */
  version: 1
  family: FamilyId
  /** Drives the noise and the small irregularities. */
  seed: number
  /**
   * Seconds in one turn of a sound that goes round and round, such as rain, or null for a sound that ends.
   * In a loop, a layer with no repeat plays all the time and ignores its timings.
   */
  loop: number | null
  layers: Layer[]
  tweaks: Tweaks
}

export const NO_TWEAKS: Readonly<Tweaks> = {
  pitch: 0,
  length: 1,
  brightness: 0,
  roughness: 0,
  wobble: 0,
  echo: 0,
}

type Range = readonly [low: number, high: number]
export const LIMITS = {
  layers: 4,
  steps: 8,
  /** Seconds before the Length tweak. */
  seconds: 4,
  /** Seconds of sound to work out, counting every repeat and every voice. Keeps the slowest recipe quick. */
  work: 40,
  loop: [1, 10],
  tone: { hertz: [30, 6000], glide: [-60, 60], bend: [-1, 1], step: [-24, 24] },
  crackle: { perSecond: [5, 3000] },
  struck: { hertz: [30, 6000], ring: [0.02, 2] },
  voice: { hertz: [60, 600], glide: [-24, 24], people: [1, 10] },
  layer: { level: [0.05, 1], at: [0, 2], rise: [0, 1.5], hold: [0, 2], fall: [0.01, 2] },
  filter: { hertz: [60, 14000], sweep: [-72, 72], focus: [0.5, 12] },
  wobble: { perSecond: [0.5, 60], pitch: [0, 12], level: [0, 1] },
  repeat: {
    count: [2, 40],
    gap: [0.01, 1],
    quicken: [0.8, 1.2],
    fade: [0.5, 1.1],
    climb: [-12, 12],
    uneven: [0, 1],
  },
  tweaks: {
    pitch: [-24, 24],
    length: [0.5, 2],
    brightness: [-1, 1],
    roughness: [0, 1],
    wobble: [0, 1],
    echo: [0, 1],
  },
} as const

/** When each repeat starts, in seconds from the start of the sound, before any unevenness. */
export function starts(layer: Layer): number[] {
  const times = [layer.at]
  if (layer.repeat) {
    let gap = layer.repeat.gap
    let at = layer.at
    for (let i = 1; i < layer.repeat.count; i++) {
      at += gap
      gap *= layer.repeat.quicken
      times.push(at)
    }
  }
  return times
}

const eventSeconds = (layer: Layer) => layer.rise + layer.hold + layer.fall

export function layerSeconds(layer: Layer): number {
  return (starts(layer).at(-1) as number) + eventSeconds(layer)
}

function work(layers: readonly Layer[]): number {
  let total = 0
  for (const layer of layers) {
    const cost = layer.source.kind === 'voice' ? layer.source.people : layer.source.kind === 'struck' ? 4 : 1
    total += eventSeconds(layer) * cost * (layer.repeat?.count ?? 1)
  }
  return total
}

export type Parsed = { ok: true; recipe: Recipe } | { ok: false; problems: string[] }

/** Checks a recipe from a project file. Unknown fields, wrong types and numbers out of range are all refused. */
export function parseRecipe(input: unknown): Parsed {
  const problems: string[] = []

  const object = (value: unknown, path: string, keys: readonly string[]): Record<string, unknown> => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      problems.push(`${path} should be an object`)
      return {}
    }
    for (const key of Object.keys(value))
      if (!keys.includes(key)) problems.push(`${path}.${key} is not known`)
    return value as Record<string, unknown>
  }
  const number = (value: unknown, path: string, [low, high]: Range, whole = false): number => {
    if (typeof value === 'number' && value >= low && value <= high && (!whole || Number.isInteger(value)))
      return value
    problems.push(`${path} should be ${whole ? 'a whole number' : 'a number'} from ${low} to ${high}`)
    return low
  }
  const word = <T extends string>(value: unknown, path: string, from: readonly T[]): T => {
    if (from.includes(value as T)) return value as T
    problems.push(`${path} should be one of ${from.join(', ')}`)
    return from[0] as T
  }
  const list = (value: unknown, path: string, low: number, high: number): unknown[] => {
    if (Array.isArray(value) && value.length >= low && value.length <= high) return value
    problems.push(`${path} should be a list of ${low} to ${high}`)
    return []
  }

  const source = (value: unknown, path: string): Source => {
    const kind = (value as { kind?: unknown } | null)?.kind
    switch (kind) {
      case 'tone': {
        const o = object(value, path, ['kind', 'shape', 'hertz', 'glide', 'bend', 'steps'])
        return {
          kind,
          shape: word(o.shape, `${path}.shape`, SHAPES),
          hertz: number(o.hertz, `${path}.hertz`, LIMITS.tone.hertz),
          glide: number(o.glide, `${path}.glide`, LIMITS.tone.glide),
          bend: number(o.bend, `${path}.bend`, LIMITS.tone.bend),
          steps: list(o.steps, `${path}.steps`, 0, LIMITS.steps).map((s, i) =>
            number(s, `${path}.steps[${i}]`, LIMITS.tone.step),
          ),
        }
      }
      case 'air':
        object(value, path, ['kind'])
        return { kind }
      case 'crackle': {
        const o = object(value, path, ['kind', 'perSecond'])
        return { kind, perSecond: number(o.perSecond, `${path}.perSecond`, LIMITS.crackle.perSecond) }
      }
      case 'struck': {
        const o = object(value, path, ['kind', 'material', 'hertz', 'ring'])
        return {
          kind,
          material: word(o.material, `${path}.material`, MATERIALS),
          hertz: number(o.hertz, `${path}.hertz`, LIMITS.struck.hertz),
          ring: number(o.ring, `${path}.ring`, LIMITS.struck.ring),
        }
      }
      case 'voice': {
        const o = object(value, path, ['kind', 'vowel', 'toVowel', 'hertz', 'glide', 'people'])
        return {
          kind,
          vowel: word(o.vowel, `${path}.vowel`, VOWELS),
          toVowel: word(o.toVowel, `${path}.toVowel`, VOWELS),
          hertz: number(o.hertz, `${path}.hertz`, LIMITS.voice.hertz),
          glide: number(o.glide, `${path}.glide`, LIMITS.voice.glide),
          people: number(o.people, `${path}.people`, LIMITS.voice.people, true),
        }
      }
      default:
        problems.push(`${path}.kind is not known`)
        return { kind: 'air' }
    }
  }

  const layer = (value: unknown, path: string): Layer => {
    const o = object(value, path, [
      'source',
      'level',
      'at',
      'rise',
      'hold',
      'fall',
      'filter',
      'wobble',
      'repeat',
    ])
    let filter: Layer['filter'] = null
    if (o.filter !== null) {
      const p = `${path}.filter`
      const f = object(o.filter, p, ['kind', 'hertz', 'sweep', 'focus'])
      filter = {
        kind: word(f.kind, `${p}.kind`, FILTERS),
        hertz: number(f.hertz, `${p}.hertz`, LIMITS.filter.hertz),
        sweep: number(f.sweep, `${p}.sweep`, LIMITS.filter.sweep),
        focus: number(f.focus, `${p}.focus`, LIMITS.filter.focus),
      }
    }
    let wobble: Layer['wobble'] = null
    if (o.wobble !== null) {
      const p = `${path}.wobble`
      const w = object(o.wobble, p, ['perSecond', 'pitch', 'level'])
      wobble = {
        perSecond: number(w.perSecond, `${p}.perSecond`, LIMITS.wobble.perSecond),
        pitch: number(w.pitch, `${p}.pitch`, LIMITS.wobble.pitch),
        level: number(w.level, `${p}.level`, LIMITS.wobble.level),
      }
    }
    let repeat: Layer['repeat'] = null
    if (o.repeat !== null) {
      const p = `${path}.repeat`
      const r = object(o.repeat, p, ['count', 'gap', 'quicken', 'fade', 'climb', 'uneven'])
      repeat = {
        count: number(r.count, `${p}.count`, LIMITS.repeat.count, true),
        gap: number(r.gap, `${p}.gap`, LIMITS.repeat.gap),
        quicken: number(r.quicken, `${p}.quicken`, LIMITS.repeat.quicken),
        fade: number(r.fade, `${p}.fade`, LIMITS.repeat.fade),
        climb: number(r.climb, `${p}.climb`, LIMITS.repeat.climb),
        uneven: number(r.uneven, `${p}.uneven`, LIMITS.repeat.uneven),
      }
    }
    return {
      source: source(o.source, `${path}.source`),
      level: number(o.level, `${path}.level`, LIMITS.layer.level),
      at: number(o.at, `${path}.at`, LIMITS.layer.at),
      rise: number(o.rise, `${path}.rise`, LIMITS.layer.rise),
      hold: number(o.hold, `${path}.hold`, LIMITS.layer.hold),
      fall: number(o.fall, `${path}.fall`, LIMITS.layer.fall),
      filter,
      wobble,
      repeat,
    }
  }

  const o = object(input, 'recipe', ['version', 'family', 'seed', 'loop', 'layers', 'tweaks'])
  if (o.version !== 1) problems.push('recipe.version should be 1')
  const t = object(o.tweaks, 'recipe.tweaks', Object.keys(LIMITS.tweaks))
  const tweak = (key: keyof Tweaks) => number(t[key], `recipe.tweaks.${key}`, LIMITS.tweaks[key])
  const recipe: Recipe = {
    version: 1,
    family: word(o.family, 'recipe.family', FAMILY_IDS),
    seed: number(o.seed, 'recipe.seed', [0, 4294967295], true),
    loop: o.loop === null ? null : number(o.loop, 'recipe.loop', LIMITS.loop),
    layers: list(o.layers, 'recipe.layers', 1, LIMITS.layers).map((l, i) => layer(l, `recipe.layers[${i}]`)),
    tweaks: {
      pitch: tweak('pitch'),
      length: tweak('length'),
      brightness: tweak('brightness'),
      roughness: tweak('roughness'),
      wobble: tweak('wobble'),
      echo: tweak('echo'),
    },
  }
  if (problems.length === 0) {
    for (const l of recipe.layers)
      if (layerSeconds(l) > LIMITS.seconds) problems.push(`the sound is over ${LIMITS.seconds} seconds`)
    if (work(recipe.layers) > LIMITS.work) problems.push('the sound has too many repeats or voices')
  }
  return problems.length === 0 ? { ok: true, recipe } : { ok: false, problems }
}

/** Brings a layer inside the limits after its numbers have been changed, and rounds them to keep files short. */
export function tidyLayer(layer: Layer): Layer {
  const within = (value: number, [low, high]: Range) => {
    const size = Math.abs(value)
    const places = size >= 100 ? 1 : size >= 1 ? 100 : 10000
    return Math.min(high, Math.max(low, Math.round(value * places) / places))
  }
  const s = layer.source
  let source: Source
  switch (s.kind) {
    case 'tone':
      source = {
        ...s,
        hertz: within(s.hertz, LIMITS.tone.hertz),
        glide: within(s.glide, LIMITS.tone.glide),
        bend: within(s.bend, LIMITS.tone.bend),
        steps: s.steps.slice(0, LIMITS.steps).map((n) => within(n, LIMITS.tone.step)),
      }
      break
    case 'air':
      source = s
      break
    case 'crackle':
      source = { ...s, perSecond: within(s.perSecond, LIMITS.crackle.perSecond) }
      break
    case 'struck':
      source = { ...s, hertz: within(s.hertz, LIMITS.struck.hertz), ring: within(s.ring, LIMITS.struck.ring) }
      break
    case 'voice':
      source = {
        ...s,
        hertz: within(s.hertz, LIMITS.voice.hertz),
        glide: within(s.glide, LIMITS.voice.glide),
        people: Math.round(within(s.people, LIMITS.voice.people)),
      }
  }
  const tidy: Layer = {
    source,
    level: within(layer.level, LIMITS.layer.level),
    at: within(layer.at, LIMITS.layer.at),
    rise: within(layer.rise, LIMITS.layer.rise),
    hold: within(layer.hold, LIMITS.layer.hold),
    fall: within(layer.fall, LIMITS.layer.fall),
    filter: layer.filter && {
      kind: layer.filter.kind,
      hertz: within(layer.filter.hertz, LIMITS.filter.hertz),
      sweep: within(layer.filter.sweep, LIMITS.filter.sweep),
      focus: within(layer.filter.focus, LIMITS.filter.focus),
    },
    wobble: layer.wobble && {
      perSecond: within(layer.wobble.perSecond, LIMITS.wobble.perSecond),
      pitch: within(layer.wobble.pitch, LIMITS.wobble.pitch),
      level: within(layer.wobble.level, LIMITS.wobble.level),
    },
    repeat: layer.repeat && {
      count: Math.round(within(layer.repeat.count, LIMITS.repeat.count)),
      gap: within(layer.repeat.gap, LIMITS.repeat.gap),
      quicken: within(layer.repeat.quicken, LIMITS.repeat.quicken),
      fade: within(layer.repeat.fade, LIMITS.repeat.fade),
      climb: within(layer.repeat.climb, LIMITS.repeat.climb),
      uneven: within(layer.repeat.uneven, LIMITS.repeat.uneven),
    },
  }
  return shorten(tidy)
}

/** Drops repeats, then the hold, then the start and the ends, until the layer fits its share of the limits. */
function shorten(layer: Layer): Layer {
  const fits = (l: Layer) => layerSeconds(l) <= LIMITS.seconds && work([l]) <= LIMITS.work / LIMITS.layers
  let l = layer
  while (!fits(l)) {
    if (l.repeat) l = { ...l, repeat: l.repeat.count > 2 ? { ...l.repeat, count: l.repeat.count - 1 } : null }
    else if (l.source.kind === 'voice' && l.source.people > 1)
      l = { ...l, source: { ...l.source, people: l.source.people - 1 } }
    else l = { ...l, at: l.at / 2, rise: l.rise / 2, hold: l.hold / 2, fall: Math.max(0.01, l.fall / 2) }
  }
  return l
}
