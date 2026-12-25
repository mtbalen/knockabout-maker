// The sounds that every game can use at once. They are ordinary recipes: the sound maker can open and change them.
// Each recipe is written out, not drawn by chance, and ready/record.json holds what it must still render to.
import { fromIdea, make } from './families.ts'
import type { FamilyId, Layer, Recipe } from './recipe.ts'

const { tone, air, crackle, struck, low, band, again, layer } = make

export interface ReadySound {
  id: string
  name: string
  /** What it is like, for someone who has not heard it yet. */
  about: string
  /** Other words that find it. */
  words: string
  recipe: Recipe
}
const ready = (
  ...[id, name, about, words, family, seed, layers]: [
    ...[id: string, name: string, about: string, words: string],
    ...[family: FamilyId, seed: number, layers: Layer[]],
  ]
): ReadySound => ({ id, name, about, words, recipe: fromIdea(family, seed, () => layers) })

export const READY_SOUNDS: readonly ReadySound[] = [
  ready('pick-up', 'Pick up', 'Two bright notes, going up', 'coin collect get treasure chime', 'pickup', 1, [
    layer(tone('soft', 880, 0, { steps: [0, 7] }), 0.7, 0.2, { hold: 0.07, filter: low(6000) }),
  ]),
  ready('jump', 'Jump', 'A springy note, sliding up', 'hop leap bounce spring', 'jump', 2, [
    layer(tone('soft', 260, 14, { bend: 0.2 }), 0.8, 0.18, { hold: 0.04, filter: low(3200) }),
  ]),
  ready('land', 'Land', 'A soft thump on the ground', 'thud ground fall step', 'footstep', 3, [
    layer(tone('round', 130, -10), 0.9, 0.11),
    layer(air, 0.5, 0.07, { filter: low(1100, -10) }),
  ]),
  ready('hit', 'Hit', 'A quick, dull knock', 'hurt punch bump ouch knock', 'hit', 4, [
    layer(tone('round', 190, -18, { bend: 0.6 }), 0.9, 0.15),
    layer(air, 0.6, 0.06, { filter: low(2600, -14) }),
  ]),
  ready('zap', 'Zap', 'A sharp note, falling fast', 'laser shoot shot fire ray', 'zap', 5, [
    layer(tone('buzzy', 1900, -32, { bend: 0.3 }), 0.8, 0.2, { filter: low(6500, -8, 1.2) }),
  ]),
  // Door and Splash are the first takes of the game sounds with those names, which the owner has heard and approved.
  ready('door', 'Door', 'A creak, then it shuts', 'open close shut creak', 'door', 10000, [
    layer(struck('wood', 471, 0.05), 0.4, 0.04, {
      filter: band(1050, 0.6883, 3),
      repeat: again(34, 0.0157, { climb: 0.1383, uneven: 0.25 }),
    }),
    layer(struck('box', 99.36, 0.35), 0.95, 0.3, { at: 0.6016 }),
    layer(air, 0.45, 0.06, { at: 0.6016, filter: low(1063, -12) }),
    layer(struck('metal', 1024, 0.08), 0.28, 0.07, {
      at: 0.6516,
      repeat: again(2, 0.079, { fade: 0.7, climb: -3 }),
    }),
  ]),
  ready('win', 'Win', 'Four notes, climbing to the top', 'fanfare victory won hooray finish', 'power-up', 6, [
    layer(tone('soft', 392, 0, { steps: [0, 4, 7, 12] }), 0.7, 0.35, { hold: 0.42, filter: low(4500) }),
    layer(struck('glass', 1568, 0.4), 0.22, 0.35, { at: 0.58 }),
  ]),
  ready('lose', 'Lose', 'Four notes, sinking down', 'game over fail lost sad dead', 'power-down', 7, [
    layer(tone('hollow', 440, 0, { steps: [0, -3, -7, -12] }), 0.7, 0.35, { hold: 0.45, filter: low(2600) }),
  ]),
  ready('click', 'Click', 'One tiny tap', 'button press menu tick choose', 'blip', 8, [
    layer(struck('wood', 1100, 0.07), 0.8, 0.06),
  ]),
  ready('splash', 'Splash', 'Into the water, then a few drops', 'water wet swim drop', 'splash', 5000, [
    layer(tone('round', 185, -8.84), 0.5, 0.09),
    layer(air, 0.8, 0.3084, { rise: 0.012, filter: band(1088, 7.32, 0.7) }),
    layer(tone('round', 893, 8.74, { bend: -0.3 }), 0.4, 0.04, {
      at: 0.1634,
      repeat: again(8, 0.042, { quicken: 1.09, fade: 0.9, uneven: 1 }),
    }),
    layer(crackle(201), 0.25, 0.25, { at: 0.1144, rise: 0.05, filter: band(3492) }),
  ]),
  ready('whoosh', 'Whoosh', 'Air rushing past', 'wind swing throw fly swipe', 'whoosh', 9, [
    layer(air, 0.8, 0.2, { rise: 0.12, hold: 0.03, filter: band(700, 18, 1.6) }),
  ]),
  ready('pop', 'Pop', 'A bubble bursting', 'bubble burst balloon vanish', 'blip', 10, [
    layer(tone('round', 420, 16, { bend: 0.4 }), 0.9, 0.07, { rise: 0.003 }),
    layer(air, 0.25, 0.02, { filter: band(2400) }),
  ]),
  ready('boom', 'Boom', 'A bang that rumbles away', 'explosion bang explode bomb', 'explosion', 11, [
    layer(air, 0.9, 0.8, { hold: 0.05, filter: low(3400, -38) }),
    layer(tone('round', 105, -14, { bend: 0.4 }), 0.6, 0.5),
    layer(crackle(55), 0.2, 0.5, { at: 0.12, filter: band(1200, 0, 1) }),
  ]),
]
