// The sounds that docs/spec/05-assets.md section 14 lists as synthesised for the shipped games. Each is three
// takes on one idea. They are ordinary recipes: the sound maker can open and change them.
import { fromIdea, type Idea, make } from './families.ts'
import type { FamilyId, Layer, Recipe } from './recipe.ts'

const { tone, air, crackle, struck, voices, low, band, high, again, layer } = make

interface GameSound {
  id: string
  game: string
  name: string
  about: string
  family: FamilyId
  loop?: number
  idea: Idea
}

/** Two notes a little apart, which beat against each other, fluttered by the ball inside. */
function whistle(r: Parameters<Idea>[0], hold: number): Layer[] {
  const hertz = r.hertz(2350, 2750)
  const wobble = { perSecond: r.between(30, 40), pitch: r.between(0.4, 0.8), level: r.between(0.45, 0.65) }
  const shape = { rise: 0.018, hold, wobble }
  return [
    layer(tone('round', hertz, 0), 0.8, 0.07, shape),
    layer(tone('round', hertz * r.between(1.05, 1.09), 0), 0.5, 0.06, shape),
    layer(air, 0.16, 0.07, { rise: 0.01, hold, filter: band(hertz * 1.2, 0, 1.5) }),
  ]
}

export const GAME_SOUNDS: readonly GameSound[] = [
  {
    id: 'shutter',
    game: 'Six Loose Bolts',
    name: 'Shutter',
    about: 'A metal shutter rattles up and stops',
    family: 'machine',
    idea: (r) => [
      layer(struck('metal', r.hertz(300, 480), 0.1), 0.8, 0.07, {
        repeat: again(r.whole(15, 19), r.between(0.05, 0.06), { quicken: 0.985, uneven: 0.3, climb: 0.15 }),
      }),
      layer(air, 0.3, 0.1, { rise: 0.08, hold: 0.75, filter: band(r.hertz(900, 1600), 7, 1.2) }),
      layer(struck('metal', r.hertz(130, 200), 0.5), 0.95, 0.4, { at: 0.92 }),
    ],
  },
  {
    id: 'baler-grind',
    game: 'Six Loose Bolts',
    name: 'Grind (the Baler)',
    about: 'Heavy metal teeth turning',
    family: 'machine',
    idea: (r) => [
      layer(tone('buzzy', r.hertz(52, 74), 4), 0.7, 0.25, {
        rise: 0.1,
        hold: 0.75,
        filter: low(r.hertz(700, 1100), 6, 1.5),
        wobble: { perSecond: r.between(13, 19), pitch: 0.8, level: 0.7 },
      }),
      layer(crackle(r.between(260, 420)), 0.55, 0.25, {
        rise: 0.08,
        hold: 0.75,
        filter: band(r.hertz(1100, 1900), 0, 1.6),
      }),
      layer(struck('metal', r.hertz(210, 320), 0.12), 0.45, 0.1, {
        repeat: again(r.whole(7, 9), 0.12, { uneven: 0.3 }),
      }),
    ],
  },
  {
    id: 'hiss',
    game: 'Six Loose Bolts',
    name: 'Hiss',
    about: 'A valve snaps open and steam rushes out as the Baler opens',
    family: 'machine',
    idea: (r) => [
      layer(air, 0.8, r.between(0.6, 0.9), {
        rise: 0.01,
        hold: r.between(0.12, 0.3),
        filter: band(r.hertz(4200, 6200), -r.between(6, 12), 0.6),
      }),
      layer(air, 0.45, r.between(0.15, 0.25), { filter: band(r.hertz(1300, 2300), -10, 1.2) }),
      layer(struck('metal', r.hertz(600, 1000), 0.05), 0.35, 0.04),
    ],
  },
  {
    id: 'charge',
    game: 'Six Loose Bolts',
    name: 'Charge',
    about: 'A cell tops up the battery',
    family: 'power-up',
    idea: (r) => [
      layer(tone('soft', r.hertz(210, 290), r.between(19, 24), { bend: -0.2 }), 0.7, 0.18, {
        rise: 0.03,
        hold: r.between(0.4, 0.55),
        wobble: { perSecond: r.between(18, 26), pitch: 0.5, level: 0.45 },
      }),
      layer(struck('glass', r.hertz(1000, 1500), 0.5), 0.45, 0.4, { at: r.between(0.5, 0.58) }),
    ],
  },
  {
    id: 'splash',
    game: 'Puddle Cup',
    name: 'Splash',
    about: 'The ball slaps into a puddle, throws up spray, and drops fall back',
    family: 'splash',
    idea: (r) => {
      const fallback = r.between(0.13, 0.19)
      return [
        layer(tone('round', r.hertz(170, 250), -r.between(7, 12)), 0.5, 0.09),
        layer(air, 0.8, r.between(0.26, 0.42), {
          rise: 0.012,
          filter: band(r.hertz(900, 1500), r.between(7, 13), 0.7),
        }),
        // Bubbles in water ring briefly and rise in pitch.
        layer(tone('round', r.hertz(620, 950), r.between(6, 11), { bend: -0.3 }), 0.4, 0.04, {
          at: fallback,
          repeat: again(r.whole(6, 10), 0.042, { fade: 0.9, uneven: 1, quicken: 1.09 }),
        }),
        layer(crackle(r.between(120, 240)), 0.25, 0.25, {
          at: fallback * 0.7,
          rise: 0.05,
          filter: band(r.hertz(2600, 4000), 0, 2),
        }),
      ]
    },
  },
  {
    id: 'groan',
    game: 'Puddle Cup',
    name: 'Groan',
    about: 'A small crowd goes "ohhh", let down',
    family: 'power-down',
    idea: (r) => [
      layer(voices('aw', 'oo', r.between(125, 150), -r.between(5, 8), 9), 0.8, 0.75, {
        rise: r.between(0.12, 0.2),
        hold: r.between(0.45, 0.65),
      }),
      layer(voices('oh', 'oo', r.between(215, 260), -r.between(4, 7), 7), 0.5, 0.7, {
        at: r.between(0.04, 0.1),
        rise: 0.18,
        hold: r.between(0.4, 0.55),
      }),
      layer(air, 0.12, 0.8, { rise: 0.25, hold: 0.5, filter: band(700, -6, 0.8) }),
    ],
  },
  {
    id: 'rain',
    game: 'Puddle Cup',
    name: 'Rain',
    about: 'Steady soft rain on grass, going round every 8 seconds',
    family: 'rain',
    loop: 8,
    idea: (r) => [
      layer(air, 0.8, 1, { filter: band(r.hertz(1700, 2700), 0, 0.5) }),
      layer(air, 0.3, 1, { filter: low(r.hertz(350, 600)) }),
      layer(crackle(r.between(220, 480)), r.between(0.35, 0.55), 1, {
        filter: band(r.hertz(2000, 3400), 0, 0.8),
      }),
      layer(tone('round', r.hertz(800, 1250), 5), r.between(0.08, 0.16), 0.03, {
        repeat: again(r.whole(26, 36), 0.23, { uneven: 1 }),
      }),
    ],
  },
  {
    id: 'whistle-short',
    game: 'Puddle Cup',
    name: 'Whistle, short',
    about: "One pip on a referee's whistle",
    family: 'whistle',
    idea: (r) => whistle(r, r.between(0.16, 0.24)),
  },
  {
    id: 'whistle-long',
    game: 'Puddle Cup',
    name: 'Whistle, long',
    about: "A long blast on a referee's whistle",
    family: 'whistle',
    idea: (r) => whistle(r, r.between(0.85, 1.1)),
  },
  {
    id: 'door',
    game: 'The Ninth Loaf',
    name: 'Door',
    about: 'A wooden door creaks, shuts, and latches',
    family: 'door',
    idea: (r) => {
      // A creak is a hinge that sticks and slips, dozens of times a second.
      const count = r.whole(28, 38)
      const gap = r.between(0.013, 0.019)
      const shut = count * gap + r.between(0.05, 0.12)
      return [
        layer(struck('wood', r.hertz(330, 520), 0.05), 0.4, 0.04, {
          filter: band(r.hertz(800, 1400), r.between(-4, 8), 3),
          repeat: again(count, gap, { climb: r.between(0.05, 0.18), uneven: 0.25 }),
        }),
        layer(struck('box', r.hertz(80, 120), 0.35), 0.95, 0.3, { at: shut }),
        layer(air, 0.45, 0.06, { at: shut, filter: low(r.hertz(900, 1600), -12) }),
        layer(struck('metal', r.hertz(900, 1500), 0.08), 0.28, 0.07, {
          at: shut + 0.05,
          repeat: again(2, r.between(0.05, 0.08), { fade: 0.7, climb: -3 }),
        }),
      ]
    },
  },
  {
    id: 'clunk',
    game: 'The Ninth Loaf',
    name: 'Clunk',
    about: 'A gear drops onto its peg',
    family: 'hit',
    idea: (r) => [
      layer(struck('box', r.hertz(130, 200), 0.4), 0.9, 0.35),
      layer(struck('metal', r.hertz(420, 640), 0.35), 0.4, 0.3, { at: 0.012 }),
      layer(air, 0.3, 0.02, { filter: band(1800, 0, 0.9) }),
    ],
  },
  {
    id: 'scrape',
    game: 'The Ninth Loaf',
    name: 'Scrape',
    about: 'A gear that does not fit slides off',
    family: 'machine',
    idea: (r) => [
      layer(crackle(r.between(900, 1500)), 0.8, 0.12, {
        rise: 0.05,
        hold: r.between(0.2, 0.32),
        filter: band(r.hertz(1500, 2300), r.between(-9, 9), 2.5),
        wobble: { perSecond: r.between(18, 30), pitch: 1.5, level: 0.4 },
      }),
      layer(struck('metal', r.hertz(700, 1000), 0.05), 0.3, 0.04, {
        repeat: again(r.whole(8, 12), 0.03, { uneven: 0.6 }),
      }),
    ],
  },
  {
    id: 'gate-grind',
    game: 'The Ninth Loaf',
    name: 'Grind (the sluice gate)',
    about: 'Wooden gears turn and a stone gate rises',
    family: 'machine',
    idea: (r) => [
      layer(struck('wood', r.hertz(170, 260), 0.09), 0.7, 0.08, {
        repeat: again(r.whole(9, 12), r.between(0.1, 0.12), { uneven: 0.2 }),
      }),
      layer(crackle(r.between(180, 320)), 0.6, 0.3, {
        rise: 0.15,
        hold: 0.8,
        filter: low(r.hertz(480, 800), 3),
      }),
      layer(air, 0.3, 0.3, { rise: 0.2, hold: 0.75, filter: low(r.hertz(200, 320)) }),
    ],
  },
  {
    id: 'bun-munch',
    game: 'The Ninth Loaf',
    name: 'Munch (a bun)',
    about: 'A crusty bite, then two softer chews',
    family: 'footstep',
    idea: (r) => {
      const chew = r.between(0.2, 0.26)
      return [
        // The crust breaking.
        layer(crackle(r.between(900, 1500)), 0.7, 0.09, {
          rise: 0.02,
          filter: band(r.hertz(1300, 2100), -10, 0.9),
          repeat: again(3, chew, { fade: 0.65, uneven: 0.1, climb: -2 }),
        }),
        // The soft middle, heard from inside the mouth.
        layer(air, 0.6, 0.1, {
          rise: 0.03,
          filter: low(r.hertz(420, 650), -6),
          repeat: again(3, chew, { fade: 0.95, uneven: 0.1 }),
        }),
        // Lips and tongue.
        layer(tone('round', r.hertz(260, 380), 9, { bend: -0.4 }), 0.3, 0.03, {
          at: 0.13,
          repeat: again(3, chew, { uneven: 0.2 }),
        }),
      ]
    },
  },
  {
    id: 'moth-munch',
    game: 'Moth Supper',
    name: 'Munch (wool)',
    about: 'Tiny quick nibbles',
    family: 'footstep',
    idea: (r) => {
      const count = r.whole(5, 7)
      const gap = r.between(0.075, 0.095)
      return [
        layer(crackle(r.between(1300, 2000)), 0.8, 0.035, {
          rise: 0.012,
          filter: band(r.hertz(1900, 2900), -5, 1.2),
          repeat: again(count, gap, { fade: 0.95, uneven: 0.2 }),
        }),
        layer(air, 0.4, 0.03, {
          rise: 0.01,
          filter: band(r.hertz(700, 1000)),
          repeat: again(count, gap, { fade: 0.95, uneven: 0.2 }),
        }),
      ]
    },
  },
  {
    id: 'wool-rustle',
    game: 'Moth Supper',
    name: 'Wool rustle',
    about: 'A jumper brushed past',
    family: 'whoosh',
    idea: (r) => [
      layer(air, 0.8, 0.12, {
        rise: 0.06,
        filter: band(r.hertz(1300, 2100), r.between(-5, 5), 0.8),
        repeat: again(3, r.between(0.1, 0.14), { fade: 0.8, uneven: 0.7 }),
      }),
      layer(crackle(r.between(200, 400)), 0.25, 0.2, { rise: 0.05, hold: 0.15, filter: high(2500) }),
    ],
  },
  {
    id: 'squelch',
    game: 'Wring',
    name: 'Squelch',
    about: 'A wet mop steps',
    family: 'splash',
    idea: (r) => [
      layer(tone('soft', r.hertz(140, 210), r.between(10, 16), { bend: -0.4 }), 0.6, 0.11, {
        rise: 0.03,
        filter: low(1200, 0, 2),
        wobble: { perSecond: r.between(28, 40), pitch: 4, level: 0.6 },
      }),
      layer(air, 0.7, 0.13, {
        rise: 0.025,
        filter: band(r.hertz(550, 850), r.between(14, 22), 4),
        wobble: { perSecond: r.between(22, 34), pitch: 3, level: 0.6 },
      }),
    ],
  },
  {
    id: 'wring',
    game: 'Wring',
    name: 'Wring',
    about: 'Twisted tight, and the water runs out',
    family: 'splash',
    idea: (r) => [
      layer(air, 0.6, 0.25, {
        rise: 0.18,
        hold: 0.2,
        filter: band(r.hertz(600, 900), 16, 3),
        wobble: { perSecond: r.between(14, 22), pitch: 2.5, level: 0.5 },
      }),
      layer(tone('round', r.hertz(480, 700), 8, { bend: -0.3 }), 0.6, 0.05, {
        at: 0.3,
        repeat: again(r.whole(9, 13), 0.045, { fade: 0.94, uneven: 1, quicken: 1.05 }),
      }),
      layer(air, 0.3, 0.4, { at: 0.28, rise: 0.05, filter: high(2600) }),
    ],
  },
  {
    id: 'drip',
    game: 'Wring',
    name: 'Drip',
    about: 'One drop into water',
    family: 'splash',
    idea: (r) => [
      layer(tone('round', r.hertz(620, 980), r.between(9, 15), { bend: -0.6 }), 0.9, r.between(0.07, 0.1), {
        rise: 0.004,
      }),
      layer(tone('round', r.hertz(1100, 1600), 6), 0.25, 0.04, { at: r.between(0.07, 0.1) }),
    ],
  },
]

export const TAKES = 3

/** Makes the recipes from the ideas. The shipped ones are stored in game-sounds/recipes.json. */
export function gameRecipes(): { id: string; take: number; recipe: Recipe }[] {
  return GAME_SOUNDS.flatMap((sound, n) =>
    Array.from({ length: TAKES }, (_, i) => ({
      id: sound.id,
      take: i + 1,
      recipe: fromIdea(sound.family, (n + 1) * 1000 + i, sound.idea, sound.loop ?? null),
    })),
  )
}
