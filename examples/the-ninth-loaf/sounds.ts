// Sounds that this game alone needs, as recipes for our own sound maker: the maker can open and change each of them.
import { createHash } from 'node:crypto'
import type { Asset } from '@knockabout/model'
import { encodeWav, NO_TWEAKS, type Recipe, render } from '@knockabout/soundmaker'
import type { openPack } from '../shared/parts.ts'

type Layer = Recipe['layers'][number]
const layer = (source: Layer['source'], level: number, fall: number, more: Partial<Layer> = {}): Layer => ({
  ...{ source, level, at: 0, rise: 0.004, hold: 0, fall, filter: null, wobble: null, repeat: null },
  ...more,
})
const voice = (hertz: number, glide: number, vowel: 'ah' | 'aw' | 'oh' | 'oo', toVowel = vowel) =>
  ({ kind: 'voice', vowel, toVowel, hertz, glide, people: 1 }) as const
const air = { kind: 'air' } as const
const filter = (kind: 'low' | 'band' | 'high', hertz: number, sweep = 0, focus = 0.7) => ({
  ...{ kind, hertz, sweep, focus },
})
const tone = (shape: 'round' | 'soft' | 'hollow', hertz: number, glide = 0): Layer['source'] => ({
  kind: 'tone',
  shape,
  hertz,
  glide,
  bend: 0,
  steps: [],
})
const recipe = (
  family: Recipe['family'],
  seed: number,
  layers: Layer[],
  loop: number | null = null,
): Recipe => ({
  ...{ version: 1, family, seed, loop, layers, tweaks: { ...NO_TWEAKS } },
})
/** A word or two, without the words. */
const murmur = (seed: number, hertz: number, one: 'ah' | 'aw' | 'oh', two: 'ah' | 'oh' | 'oo') =>
  recipe('jump', seed, [
    layer(voice(hertz, 2, one), 0.7, 0.09, { rise: 0.02, hold: 0.05, filter: filter('low', 2600) }),
    layer(voice(hertz * 1.08, -4, two), 0.6, 0.14, {
      at: 0.17,
      rise: 0.02,
      hold: 0.06,
      filter: filter('low', 2200),
    }),
  ])

export const RECIPES = {
  river: [
    'River',
    recipe(
      'rain',
      41,
      [
        layer(air, 0.9, 1, { filter: filter('low', 260), wobble: { perSecond: 0.5, pitch: 0, level: 0.25 } }),
        layer(air, 0.34, 1, {
          filter: filter('band', 620),
          wobble: { perSecond: 0.9, pitch: 0, level: 0.35 },
        }),
        layer(air, 0.1, 1, {
          filter: filter('band', 1900),
          wobble: { perSecond: 1.3, pitch: 0, level: 0.5 },
        }),
      ],
      8,
    ),
  ],
  bark: [
    'Bark',
    recipe('hit', 42, [
      layer(voice(330, -9, 'ah', 'oh'), 0.9, 0.09, {
        ...{ rise: 0.012, hold: 0.03, filter: filter('low', 2400) },
        repeat: { count: 2, gap: 0.2, quicken: 1, fade: 0.9, climb: 1, uneven: 0 },
      }),
      layer(air, 0.3, 0.06, {
        filter: filter('band', 900),
        repeat: { count: 2, gap: 0.2, quicken: 1, fade: 0.9, climb: 0, uneven: 0 },
      }),
    ]),
  ],
  swing: [
    'Swing',
    recipe('whoosh', 43, [
      layer(air, 0.8, 0.16, { rise: 0.07, filter: filter('band', 500, 18, 1.4) }),
      layer({ kind: 'struck', material: 'metal', hertz: 900, ring: 0.08 }, 0.16, 0.1, { at: 0.12 }),
    ]),
  ],
  shriek: [
    'Murk flees',
    recipe('power-down', 44, [
      layer(tone('hollow', 1150, -16), 0.4, 0.3, {
        rise: 0.02,
        wobble: { perSecond: 22, pitch: 1.2, level: 0.3 },
      }),
      layer(air, 0.5, 0.35, { filter: filter('band', 2600, -20, 1.6) }),
    ]),
  ],
  notice: [
    'Murk notices',
    recipe('whoosh', 45, [
      layer(air, 0.5, 0.35, { rise: 0.25, filter: filter('band', 700, 14, 5) }),
      layer(tone('round', 210, 5), 0.3, 0.3, { rise: 0.2, wobble: { perSecond: 7, pitch: 0.6, level: 0.3 } }),
    ]),
  ],
  hen: [
    'Hen',
    recipe('jump', 59, [
      layer(voice(520, 5, 'aw', 'ah'), 0.5, 0.06, {
        filter: filter('band', 1500),
        repeat: { count: 3, gap: 0.11, quicken: 1, fade: 1, climb: 1.5, uneven: 0.3 },
      }),
    ]),
  ],
  windup: [
    'Murk about to dart',
    recipe('whoosh', 57, [
      layer(tone('hollow', 300, 14), 0.4, 0.12, {
        rise: 0.45,
        wobble: { perSecond: 18, pitch: 0.8, level: 0.4 },
      }),
    ]),
  ],
  firefly: [
    'Firefly',
    recipe('jump', 58, [
      layer(tone('round', 1320, 3), 0.3, 0.25),
      layer(tone('round', 1980, 0), 0.18, 0.3, { at: 0.08 }),
    ]),
  ],
  toll: [
    'The bell',
    recipe('hit', 46, [
      layer({ kind: 'struck', material: 'metal', hertz: 262, ring: 2 }, 0.9, 1.9),
      layer(tone('round', 131), 0.5, 1.9),
      layer(tone('round', 314), 0.22, 1.2),
      layer({ kind: 'struck', material: 'wood', hertz: 420, ring: 0.05 }, 0.3, 0.05),
    ]),
  ],
  groan: [
    'The wheel slips',
    recipe('machine', 47, [
      layer({ kind: 'struck', material: 'wood', hertz: 120, ring: 0.2 }, 0.6, 0.1, {
        repeat: { count: 14, gap: 0.045, quicken: 1.03, fade: 0.97, climb: -0.25, uneven: 0.4 },
      }),
      layer(air, 0.4, 0.5, { rise: 0.1, filter: filter('low', 420) }),
    ]),
  ],
  step: [
    'Step',
    recipe('footstep', 48, [
      layer(air, 0.5, 0.05, { filter: filter('low', 900, -8) }),
      layer(tone('round', 110, -8), 0.35, 0.05),
    ]),
  ],
  bram: ['Bram, a word', murmur(51, 118, 'oh', 'ah')],
  orla: ['Orla, a word', murmur(52, 205, 'aw', 'oo')],
  pip: ['Pip, a word', murmur(53, 370, 'ah', 'oh')],
  ansel: ['Ansel, a word', murmur(54, 96, 'aw', 'oh')],
  dot: ['Dot, a word', murmur(55, 232, 'oh', 'oo')],
  wilf: ['Wilf, a word', murmur(56, 140, 'aw', 'ah')],
} as const satisfies Record<string, readonly [string, Recipe]>
export type Made = keyof typeof RECIPES

/** Gives back its id. A sound is added to the pack the first time it is asked for. */
export function madeSound({ assets, files }: ReturnType<typeof openPack>, name: Made): string {
  const id = `a_loaf_${name}`
  if (assets.some((asset) => asset.id === id)) return id
  const [words, made] = RECIPES[name]
  const { samples, rate } = render(made)
  const bytes = encodeWav(samples, rate)
  const file = `assets/${createHash('sha256').update(bytes).digest('hex')}.wav`
  files.set(file, bytes)
  const asset: Asset = {
    ...{ id, name: words, kind: 'sound', file, bytes: bytes.length, seconds: samples.length / rate },
    ...{ author: 'Knockabout contributors', sourceUrl: '', licence: 'CC0-1.0', origin: 'made' },
    recipe: JSON.stringify(made),
  }
  assets.push(asset)
  return id
}
