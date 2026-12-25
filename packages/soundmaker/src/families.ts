// How each family button invents a sound. A family is a few different ideas; each idea leaves room to vary.
// A saved recipe holds the finished layers, so changing an idea here never alters a sound already made.
import { type Random, random } from './random.ts'
import {
  type FAMILY_IDS,
  type FamilyId,
  type Layer,
  type MATERIALS,
  NO_TWEAKS,
  type Recipe,
  type Source,
  tidyLayer,
} from './recipe.ts'

type Tone = Extract<Source, { kind: 'tone' }>
type Voice = Extract<Source, { kind: 'voice' }>

const tone = (shape: Tone['shape'], hertz: number, glide = 0, more: Partial<Tone> = {}): Tone => ({
  kind: 'tone',
  shape,
  hertz,
  glide,
  bend: 0,
  steps: [],
  ...more,
})
const air: Source = { kind: 'air' }
const crackle = (perSecond: number): Source => ({ kind: 'crackle', perSecond })
const struck = (material: (typeof MATERIALS)[number], hertz: number, ring: number): Source => ({
  kind: 'struck',
  material,
  hertz,
  ring,
})
const voices = (
  vowel: Voice['vowel'],
  toVowel: Voice['vowel'],
  hertz: number,
  glide: number,
  people: number,
): Voice => ({
  kind: 'voice',
  vowel,
  toVowel,
  hertz,
  glide,
  people,
})

const low = (hertz: number, sweep = 0, focus = 0.7) => ({ kind: 'low' as const, hertz, sweep, focus })
const band = (hertz: number, sweep = 0, focus = 2) => ({ kind: 'band' as const, hertz, sweep, focus })
const high = (hertz: number, sweep = 0, focus = 0.7) => ({ kind: 'high' as const, hertz, sweep, focus })
const again = (count: number, gap: number, more: Partial<NonNullable<Layer['repeat']>> = {}) => ({
  count,
  gap,
  quicken: 1,
  fade: 1,
  climb: 0,
  uneven: 0,
  ...more,
})

/** One layer. Anything left out is off. */
function layer(source: Source, level: number, fall: number, more: Partial<Layer> = {}): Layer {
  return { source, level, at: 0, rise: 0, hold: 0, fall, filter: null, wobble: null, repeat: null, ...more }
}

export type Idea = (r: Random) => Layer[]
type Ideas = readonly [Idea, ...Idea[]]

const FAMILIES: Record<(typeof FAMILY_IDS)[number], { name: string; loop?: number; ideas: Ideas }> = {
  jump: {
    name: 'Jump',
    ideas: [
      // A springy rising note.
      (r) => [
        layer(
          tone(r.pick(['soft', 'hollow', 'reedy']), r.hertz(170, 380), r.between(9, 20), {
            bend: r.between(-0.2, 0.6),
          }),
          0.8,
          r.between(0.13, 0.24),
          {
            hold: r.between(0.02, 0.07),
            filter: low(r.hertz(1800, 4500)),
          },
        ),
      ],
      // A push of air under a soft note.
      (r) => [
        layer(tone('round', r.hertz(220, 420), r.between(7, 14)), 0.8, r.between(0.15, 0.28), { rise: 0.01 }),
        layer(air, 0.3, r.between(0.08, 0.15), { filter: band(r.hertz(700, 1500), r.between(10, 24), 1.2) }),
      ],
      // A boing.
      (r) => [
        layer(tone('soft', r.hertz(140, 260), r.between(5, 12), { bend: 0.5 }), 0.8, r.between(0.25, 0.4), {
          wobble: { perSecond: r.between(16, 26), pitch: r.between(1.5, 4), level: 0.2 },
        }),
      ],
    ],
  },
  pickup: {
    name: 'Pick-up',
    ideas: [
      // Two or three bright notes, going up.
      (r) => [
        layer(
          tone(r.pick(['round', 'soft', 'hollow']), r.hertz(620, 1150), 0, {
            steps: r.pick([
              [0, 7],
              [0, 5],
              [0, 4, 9],
              [0, 12],
              [0, 3, 10],
            ]),
          }),
          0.7,
          r.between(0.16, 0.3),
          {
            hold: r.between(0.05, 0.1),
            filter: low(r.hertz(4000, 9000)),
          },
        ),
      ],
      // A small glass chime.
      (r) => [
        layer(struck('glass', r.hertz(900, 1900), r.between(0.3, 0.6)), 0.8, r.between(0.25, 0.45), {
          repeat: again(r.whole(2, 3), r.between(0.05, 0.09), { climb: r.pick([4, 5, 7]), fade: 1.05 }),
        }),
      ],
      // A tiny pop with a ring.
      (r) => [
        layer(tone('round', r.hertz(500, 900), r.between(12, 20), { bend: 0.4 }), 0.7, r.between(0.07, 0.12)),
        layer(struck('metal', r.hertz(1100, 2100), r.between(0.2, 0.4)), 0.35, r.between(0.2, 0.32), {
          at: 0.05,
        }),
      ],
    ],
  },
  zap: {
    name: 'Zap',
    ideas: [
      // A falling note.
      (r) => [
        layer(
          tone(r.pick(['buzzy', 'reedy', 'hollow']), r.hertz(1000, 2800), -r.between(22, 42), {
            bend: r.between(0, 0.7),
          }),
          0.8,
          r.between(0.12, 0.28),
          {
            filter: low(r.hertz(3500, 9000), -r.between(0, 18), r.between(0.7, 2.5)),
          },
        ),
      ],
      // Electric: a rough buzz and sparks.
      (r) => [
        layer(tone('buzzy', r.hertz(130, 340), -r.between(0, 10)), 0.6, r.between(0.12, 0.26), {
          hold: r.between(0.03, 0.1),
          filter: band(r.hertz(1400, 3000), r.between(-12, 12), 1.5),
          wobble: { perSecond: r.between(35, 60), pitch: r.between(3, 9), level: 0.6 },
        }),
        layer(crackle(r.between(250, 900)), 0.25, r.between(0.12, 0.25), {
          filter: high(r.hertz(2500, 5000)),
        }),
      ],
      // A thin beam with a hard front.
      (r) => [
        layer(
          tone('round', r.hertz(1800, 3600), -r.between(24, 40), { bend: 0.8 }),
          0.8,
          r.between(0.15, 0.3),
        ),
        layer(air, 0.3, r.between(0.03, 0.06), { filter: high(2500) }),
      ],
    ],
  },
  hit: {
    name: 'Hit',
    ideas: [
      // A dull thump with a slap on the front.
      (r) => [
        layer(tone('round', r.hertz(130, 260), -r.between(12, 24), { bend: 0.6 }), 0.9, r.between(0.1, 0.2)),
        layer(air, 0.6, r.between(0.04, 0.09), { filter: low(r.hertz(1500, 4000), -r.between(6, 24)) }),
      ],
      // Something solid.
      (r) => [
        layer(
          struck(r.pick(['wood', 'box', 'drum']), r.hertz(150, 420), r.between(0.1, 0.25)),
          0.9,
          r.between(0.1, 0.2),
        ),
        layer(air, 0.4, r.between(0.02, 0.05), { filter: band(r.hertz(1200, 3000), 0, 0.9) }),
      ],
      // A metal clang.
      (r) => [
        layer(struck('metal', r.hertz(260, 720), r.between(0.3, 0.6)), 0.9, r.between(0.25, 0.45)),
        layer(air, 0.35, 0.03, { filter: high(1800) }),
      ],
    ],
  },
  explosion: {
    name: 'Explosion',
    ideas: [
      // A bang that darkens as it dies, with falling bits.
      (r) => [
        layer(air, 0.9, r.between(0.6, 1.3), {
          hold: r.between(0.03, 0.1),
          filter: low(r.hertz(2200, 5500), -r.between(30, 50)),
        }),
        layer(tone('round', r.hertz(80, 130), -r.between(10, 18), { bend: 0.4 }), 0.6, r.between(0.35, 0.7)),
        layer(crackle(r.between(30, 90)), 0.25, r.between(0.4, 0.9), {
          at: r.between(0.08, 0.2),
          filter: band(r.hertz(700, 1800), 0, 1),
        }),
      ],
      // A small pop of a blast.
      (r) => [
        layer(air, 0.9, r.between(0.25, 0.5), { filter: low(r.hertz(1200, 3000), -r.between(18, 36), 1.2) }),
        layer(tone('soft', r.hertz(130, 220), -r.between(18, 28), { bend: 0.5 }), 0.6, r.between(0.2, 0.35)),
      ],
    ],
  },
  footstep: {
    name: 'Footstep',
    ideas: [
      // A shoe on a floor: heel, then toe.
      (r) => {
        const toe = r.between(0.05, 0.09)
        return [
          layer(struck(r.pick(['box', 'wood']), r.hertz(110, 220), 0.08), 0.8, 0.07, {
            repeat: again(2, toe, { fade: 0.6, climb: r.between(1, 4) }),
          }),
          layer(air, 0.35, 0.04, {
            filter: band(r.hertz(900, 2200), 0, 0.9),
            repeat: again(2, toe, { fade: 0.7 }),
          }),
        ]
      },
      // Gravel or snow.
      (r) => [
        layer(crackle(r.between(350, 1100)), 0.8, r.between(0.09, 0.17), {
          rise: 0.015,
          filter: band(r.hertz(1400, 3600), -6, 0.8),
        }),
        layer(tone('round', r.hertz(80, 130), -10), 0.4, 0.07),
      ],
      // Grass or carpet.
      (r) => [
        layer(air, 0.8, r.between(0.08, 0.14), { rise: 0.02, filter: band(r.hertz(400, 1300), -8, 0.8) }),
        layer(tone('round', r.hertz(75, 120), -8), 0.4, 0.08),
      ],
    ],
  },
  door: {
    name: 'Door',
    ideas: [
      // A creak, then the latch.
      (r) => {
        const creak = r.between(0.35, 0.7)
        return [
          layer(struck('wood', r.hertz(320, 650), 0.04), 0.5, 0.035, {
            filter: band(r.hertz(700, 1500), r.between(4, 14), 3),
            repeat: again(Math.round(creak / 0.024), 0.024, { climb: r.between(0.1, 0.35), uneven: 0.35 }),
          }),
          layer(struck('box', r.hertz(100, 170), 0.2), 0.95, 0.18, { at: creak + 0.06 }),
          layer(struck('metal', r.hertz(900, 1700), 0.06), 0.3, 0.05, { at: creak + 0.09 }),
        ]
      },
      // Pulled shut.
      (r) => [
        layer(struck('box', r.hertz(80, 140), r.between(0.2, 0.35)), 0.95, r.between(0.2, 0.32), { at: 0.1 }),
        layer(air, 0.3, 0.05, { rise: 0.09, filter: band(r.hertz(400, 900), 8, 1) }),
        layer(struck('metal', r.hertz(700, 1500), 0.08), 0.35, 0.07, {
          at: r.between(0.14, 0.18),
          repeat: again(2, 0.05, { fade: 0.6 }),
        }),
      ],
      // A sliding door.
      (r) => {
        const slide = r.between(0.3, 0.5)
        return [
          layer(air, 0.45, 0.08, {
            rise: 0.08,
            hold: slide,
            filter: band(r.hertz(900, 2000), r.between(3, 9), 1.2),
          }),
          layer(struck('box', r.hertz(120, 220), 0.12), 0.9, 0.12, { at: slide + 0.12 }),
        ]
      },
    ],
  },
  splash: {
    name: 'Splash',
    ideas: [
      // A slap, a spray, then drops.
      (r) => [
        layer(air, 0.8, r.between(0.3, 0.55), {
          rise: 0.008,
          filter: band(r.hertz(900, 1800), r.between(4, 14), 0.7),
        }),
        layer(tone('round', r.hertz(180, 320), r.between(-14, -6)), 0.45, r.between(0.08, 0.14)),
        layer(tone('round', r.hertz(500, 900), r.between(6, 12), { bend: -0.3 }), 0.4, 0.045, {
          at: r.between(0.1, 0.16),
          repeat: again(r.whole(4, 8), r.between(0.04, 0.07), { fade: 0.85, uneven: 1, quicken: 1.08 }),
        }),
      ],
      // A plop.
      (r) => [
        layer(
          tone('round', r.hertz(230, 420), r.between(10, 18), { bend: -0.5 }),
          0.9,
          r.between(0.1, 0.16),
          { rise: 0.01 },
        ),
        layer(air, 0.35, r.between(0.15, 0.3), {
          at: 0.03,
          rise: 0.02,
          filter: band(r.hertz(1300, 2600), 6, 0.8),
        }),
      ],
    ],
  },
  blip: {
    name: 'Blip',
    ideas: [
      (r) => [
        layer(
          tone(r.pick(['round', 'soft', 'hollow', 'reedy']), r.hertz(380, 1300)),
          0.7,
          r.between(0.03, 0.07),
          {
            hold: r.between(0.02, 0.05),
            filter: low(r.hertz(2500, 7000)),
          },
        ),
      ],
      (r) => [
        layer(tone('soft', r.hertz(450, 1000), 0, { steps: [0, r.pick([-5, 3, 5, 7])] }), 0.7, 0.05, {
          hold: r.between(0.04, 0.08),
        }),
      ],
      (r) => [
        layer(
          struck(r.pick(['wood', 'glass']), r.hertz(600, 1500), r.between(0.06, 0.15)),
          0.8,
          r.between(0.06, 0.12),
        ),
      ],
    ],
  },
  'power-up': {
    name: 'Power up',
    ideas: [
      // A climbing tune.
      (r) => [
        layer(
          tone(r.pick(['soft', 'hollow', 'reedy']), r.hertz(260, 480), 0, {
            steps: r.pick([
              [0, 4, 7, 12],
              [0, 5, 7, 12, 17],
              [0, 2, 7, 9, 14],
              [0, 7, 5, 12],
              [0, 3, 7, 10, 15],
            ]),
          }),
          0.7,
          r.between(0.2, 0.35),
          { hold: r.between(0.3, 0.5), filter: low(r.hertz(2500, 6000)) },
        ),
      ],
      // A long rise that shimmers.
      (r) => [
        layer(tone('soft', r.hertz(200, 380), r.between(16, 28)), 0.7, r.between(0.15, 0.25), {
          rise: 0.04,
          hold: r.between(0.35, 0.6),
          wobble: { perSecond: r.between(9, 18), pitch: r.between(0.4, 1.4), level: 0.4 },
        }),
        layer(struck('glass', r.hertz(1200, 2000), 0.4), 0.3, 0.35, { at: r.between(0.45, 0.65) }),
      ],
    ],
  },
  'power-down': {
    name: 'Power down',
    ideas: [
      // A motor running out.
      (r) => [
        layer(
          tone(r.pick(['buzzy', 'reedy']), r.hertz(280, 560), -r.between(24, 38), {
            bend: r.between(-0.5, 0.2),
          }),
          0.7,
          r.between(0.3, 0.6),
          {
            hold: r.between(0.2, 0.4),
            filter: low(r.hertz(1500, 3500), -r.between(10, 28)),
            wobble: { perSecond: r.between(8, 16), pitch: r.between(0.3, 1.2), level: 0.3 },
          },
        ),
      ],
      // A sinking tune.
      (r) => [
        layer(
          tone(r.pick(['soft', 'hollow']), r.hertz(420, 700), 0, {
            steps: r.pick([
              [0, -3, -7, -12],
              [0, -1, -5, -8],
              [0, -5, -7, -14],
            ]),
          }),
          0.7,
          r.between(0.2, 0.35),
          {
            hold: r.between(0.3, 0.45),
            filter: low(r.hertz(1800, 4000)),
          },
        ),
      ],
    ],
  },
  whoosh: {
    name: 'Whoosh',
    ideas: [
      // Something passing.
      (r) => {
        const near = r.between(0.1, 0.25)
        return [
          layer(air, 0.8, r.between(0.15, 0.35), {
            rise: near,
            filter: band(r.hertz(500, 1300), r.between(8, 22), r.between(1.2, 3)),
          }),
          layer(air, 0.35, r.between(0.15, 0.3), { rise: near * 0.8, filter: low(r.hertz(350, 700)) }),
        ]
      },
      // A swing: quick, and falling away.
      (r) => [
        layer(air, 0.8, r.between(0.12, 0.22), {
          rise: r.between(0.04, 0.09),
          filter: band(r.hertz(1800, 3600), -r.between(12, 26), r.between(1.5, 3.5)),
        }),
      ],
    ],
  },
  whistle: {
    name: 'Whistle',
    ideas: [
      // A whistle with a ball in it.
      (r) => [
        layer(tone('round', r.hertz(2100, 2900), r.between(-0.5, 0.5)), 0.8, 0.06, {
          rise: 0.015,
          hold: r.between(0.2, 0.6),
          wobble: { perSecond: r.between(26, 42), pitch: r.between(0.5, 1.3), level: r.between(0.4, 0.75) },
        }),
        layer(air, 0.15, 0.06, {
          rise: 0.01,
          hold: r.between(0.2, 0.5),
          filter: band(r.hertz(2300, 3300), 0, 3),
        }),
      ],
      // Lips: a sliding note.
      (r) => [
        layer(
          tone('round', r.hertz(900, 1700), r.pick([1, -1]) * r.between(5, 14), {
            bend: r.between(-0.6, 0.6),
          }),
          0.8,
          r.between(0.1, 0.2),
          {
            rise: 0.03,
            hold: r.between(0.15, 0.4),
            wobble: { perSecond: r.between(5, 7), pitch: 0.25, level: 0.1 },
          },
        ),
        layer(air, 0.1, 0.1, { rise: 0.02, hold: 0.2, filter: band(r.hertz(1500, 2500), 0, 2) }),
      ],
    ],
  },
  machine: {
    name: 'Machine',
    ideas: [
      // A ratchet.
      (r) => [
        layer(struck('metal', r.hertz(420, 1000), 0.06), 0.8, 0.05, {
          repeat: again(r.whole(6, 14), r.between(0.045, 0.09), {
            quicken: r.between(0.95, 1.04),
            uneven: 0.12,
          }),
        }),
        layer(tone('buzzy', r.hertz(60, 110)), 0.3, 0.1, {
          rise: 0.05,
          hold: r.between(0.3, 0.6),
          filter: low(600),
        }),
      ],
      // A motor turning over.
      (r) => [
        layer(tone('buzzy', r.hertz(55, 120), r.between(-2, 5)), 0.7, 0.15, {
          rise: 0.08,
          hold: r.between(0.4, 0.8),
          filter: low(r.hertz(600, 1500), 0, 1.5),
          wobble: { perSecond: r.between(12, 28), pitch: 0.4, level: r.between(0.4, 0.8) },
        }),
        layer(air, 0.2, 0.15, {
          rise: 0.08,
          hold: r.between(0.4, 0.7),
          filter: band(r.hertz(1500, 3500), 0, 1.5),
        }),
      ],
      // A press: hiss, then clank.
      (r) => [
        layer(air, 0.4, 0.12, { rise: 0.02, hold: r.between(0.12, 0.25), filter: high(r.hertz(2500, 4500)) }),
        layer(struck('metal', r.hertz(180, 380), r.between(0.25, 0.45)), 0.9, 0.3, {
          at: r.between(0.28, 0.38),
        }),
        layer(tone('round', 90, -12), 0.6, 0.12, { at: 0.3 }),
      ],
    ],
  },
  rain: {
    name: 'Rain',
    loop: 6,
    ideas: [
      // Rain falling all around: a soft wash, a patter in it, and nearer drops now and then.
      (r) => [
        layer(air, r.between(0.5, 0.8), 1, { filter: band(r.hertz(1600, 3200), 0, 0.5) }),
        layer(crackle(r.between(150, 500)), r.between(0.3, 0.6), 1, {
          filter: band(r.hertz(1800, 3600), 0, 0.8),
        }),
        layer(tone('round', r.hertz(700, 1300), 5), r.between(0.1, 0.25), 0.03, {
          repeat: again(r.whole(16, 32), 0.18, { uneven: 1 }),
        }),
      ],
    ],
  },
}

export function familyName(id: FamilyId): string {
  return FAMILIES[id].name
}

export function fromIdea(family: FamilyId, seed: number, idea: Idea, loop: number | null = null): Recipe {
  const r = random(seed, 0x1dea)
  const layers = idea(r).map(tidyLayer)
  return { version: 1, family, seed: seed >>> 0, loop, layers, tweaks: { ...NO_TWEAKS } }
}

/** A new sound from a family. The same seed gives the same sound. */
export function newSound(family: FamilyId, seed: number): Recipe {
  const { ideas, loop } = FAMILIES[family]
  return fromIdea(family, seed, random(seed, 0xfa).pick(ideas), loop ?? null)
}

/**
 * "More like this": keeps the plan of the sound and nudges its numbers. The sliders stay where they are.
 * `amount` runs from 0, nearly the same, to 1, a distant cousin.
 */
export function moreLikeThis(recipe: Recipe, seed: number, amount = 0.4): Recipe {
  const r = random(seed, 0xc0051)
  // One shift for the whole sound, so that layers stay in tune with each other, and a small one for each.
  const together = r.between(-6, 6) * amount
  const pace = 1 + r.between(-0.45, 0.45) * amount
  const near = (value: number, spread = 0.5) => value * (1 + r.between(-spread, spread) * amount)
  const pitched = (hertz: number) => hertz * (1 + (together + r.between(-1, 1) * amount) / 14)
  const layers = recipe.layers.map((l): Layer => {
    let source = l.source
    if (source.kind === 'tone') {
      source = {
        ...source,
        hertz: pitched(source.hertz),
        glide: near(source.glide, 0.6),
        bend: source.bend + r.between(-0.5, 0.5) * amount,
        steps:
          r.chance(amount * 0.6) && source.steps.length > 1
            ? source.steps.map((s, i) => (i === 0 ? s : s + r.pick([-2, 0, 0, 2])))
            : source.steps,
      }
      if (r.chance(amount * 0.3)) source.shape = r.pick(['round', 'soft', 'hollow', 'reedy'])
    } else if (source.kind === 'struck') {
      source = { ...source, hertz: pitched(source.hertz), ring: near(source.ring) }
    } else if (source.kind === 'voice') {
      source = { ...source, hertz: pitched(source.hertz), glide: near(source.glide, 0.6) }
    } else if (source.kind === 'crackle') {
      source = { ...source, perSecond: near(source.perSecond, 0.7) }
    }
    return tidyLayer({
      source,
      level: near(l.level),
      at: l.at * pace,
      rise: near(l.rise * pace, 0.3),
      hold: near(l.hold * pace, 0.3),
      fall: near(l.fall * pace, 0.3),
      filter: l.filter && {
        ...l.filter,
        hertz: near(pitched(l.filter.hertz)),
        sweep: near(l.filter.sweep, 0.6),
        focus: near(l.filter.focus),
      },
      wobble: l.wobble && {
        perSecond: near(l.wobble.perSecond),
        pitch: near(l.wobble.pitch, 0.7),
        level: near(l.wobble.level),
      },
      repeat: l.repeat && {
        ...l.repeat,
        count: near(l.repeat.count, 0.4),
        gap: l.repeat.gap * pace,
        climb: near(l.repeat.climb),
        uneven: near(l.repeat.uneven),
      },
    })
  })
  return { ...recipe, seed: r.seed(), layers }
}

export const make = { tone, air, crackle, struck, voices, low, band, high, again, layer }
