// Sounds that we work out ourselves for the library, beside the ones of packages/soundmaker. Each is an ordinary recipe:
// it takes no room in a download, works without the internet, and the sound maker can open and change it.
import { fromIdea, make } from '../../../packages/soundmaker/src/families.ts'
import type { FamilyId, Layer, Recipe } from '../../../packages/soundmaker/src/recipe.ts'

const { tone, air, crackle, struck, voices, low, band, high, again, layer } = make

export interface OwnSound {
  id: string
  group: string
  name: string
  about: string
  words: string
  recipe: Recipe
}
let seed = 7000
const own = (
  ...[group, id, name, about, words, family, layers, loop = null]: [
    ...[group: string, id: string, name: string, about: string, words: string],
    ...[family: FamilyId, layers: Layer[], loop?: number | null],
  ]
): OwnSound => ({ id, group, name, about, words, recipe: fromIdea(family, seed++, () => layers, loop) })
const wobble = (perSecond: number, pitch: number, level: number) => ({ perSecond, pitch, level })

// Order matters: a seed follows from the place. Add new ones at the end.
export const OWN: readonly OwnSound[] = [
  // ---- Jumps
  own('Jumps', 'boing', 'Boing', 'A big spring, wobbling up', 'spring bounce trampoline silly', 'jump', [
    layer(tone('soft', 150, 12, { bend: 0.5 }), 0.8, 0.45, { hold: 0.05, wobble: wobble(19, 3.5, 0.2) }),
  ]),
  own('Jumps', 'big-jump', 'Big jump', 'Deep and strong, with a push of air', 'leap giant heavy', 'jump', [
    layer(tone('soft', 120, 17, { bend: 0.1 }), 0.8, 0.28, { hold: 0.05, filter: low(1800) }),
    layer(air, 0.35, 0.18, { rise: 0.02, filter: band(500, 18, 1.2) }),
  ]),
  own('Jumps', 'double-jump', 'Double jump', 'Two quick notes, the second higher', 'jump twice air', 'jump', [
    layer(tone('hollow', 300, 9, { bend: 0.2 }), 0.7, 0.09, {
      repeat: again(2, 0.085, { climb: 6 }),
      filter: low(3400),
    }),
  ]),
  own('Jumps', 'flutter', 'Flap', 'Wings that beat three times', 'fly bird wings flutter bat', 'whoosh', [
    layer(air, 0.8, 0.06, { rise: 0.025, filter: band(620, -8, 1.1), repeat: again(3, 0.11, { fade: 0.8 }) }),
  ]),
  own(
    'Jumps',
    'slide-whistle-up',
    'Slide up',
    'A whistle that slides up',
    'silly cartoon rise funny',
    'whistle',
    [
      layer(tone('round', 520, 19, { bend: -0.2 }), 0.8, 0.06, {
        rise: 0.02,
        hold: 0.5,
        wobble: wobble(6, 0.2, 0.05),
      }),
    ],
  ),
  own(
    'Jumps',
    'slide-whistle-down',
    'Slide down',
    'A whistle that slides down',
    'fall silly cartoon drop funny',
    'whistle',
    [
      layer(tone('round', 1500, -22, { bend: 0.2 }), 0.8, 0.08, {
        rise: 0.02,
        hold: 0.65,
        wobble: wobble(6, 0.2, 0.05),
      }),
    ],
  ),
  // ---- Hits
  own('Hits', 'clang', 'Clang', 'Metal struck hard', 'metal hit sword armour pan', 'hit', [
    layer(struck('metal', 420, 0.7), 0.9, 0.6),
    layer(air, 0.35, 0.03, { filter: high(1800) }),
  ]),
  own('Hits', 'bonk', 'Bonk', 'A hollow knock on the head', 'head funny silly wood hit', 'hit', [
    layer(struck('box', 330, 0.16), 0.9, 0.16),
    layer(tone('round', 420, -7, { bend: 0.4 }), 0.5, 0.12),
  ]),
  own('Hits', 'squish', 'Squish', 'Something soft, stepped on', 'squash bug slime wet', 'splash', [
    layer(crackle(900), 0.6, 0.11, { rise: 0.02, filter: band(950, -14, 1.2) }),
    layer(tone('round', 300, -16, { bend: 0.3 }), 0.6, 0.1, { rise: 0.01 }),
  ]),
  own(
    'Hits',
    'glass-smash',
    'Glass breaks',
    'A smash, and bits that fall',
    'window break shatter crash',
    'hit',
    [
      layer(air, 0.7, 0.07, { filter: high(3200) }),
      layer(struck('glass', 2300, 0.3), 0.7, 0.3, {
        repeat: again(9, 0.045, { uneven: 1, climb: 0.9, fade: 0.88 }),
      }),
      layer(crackle(420), 0.4, 0.4, { at: 0.03, filter: high(4200) }),
    ],
  ),
  own('Hits', 'crumble', 'Crumble', 'Stones that fall to pieces', 'rock break wall brick fall', 'explosion', [
    layer(crackle(130), 0.9, 0.6, { filter: band(700, -10, 0.8) }),
    layer(struck('box', 140, 0.1), 0.7, 0.1, {
      repeat: again(7, 0.07, { uneven: 1, fade: 0.85, climb: -1 }),
    }),
  ]),
  own('Hits', 'wood-crack', 'Crack', 'Dry wood that snaps', 'break stick branch crate', 'hit', [
    layer(struck('wood', 520, 0.06), 0.9, 0.06, { repeat: again(3, 0.022, { uneven: 0.6, climb: -3 }) }),
    layer(crackle(600), 0.5, 0.09, { filter: high(1800) }),
  ]),
  // ---- Shots and explosions
  own('Shots and bangs', 'pew', 'Pew', 'A small, friendly laser', 'shoot laser fire space', 'zap', [
    layer(tone('hollow', 1500, -26, { bend: 0.5 }), 0.8, 0.16, { filter: low(5200) }),
  ]),
  own(
    'Shots and bangs',
    'plasma',
    'Heavy laser',
    'Low and rough, then gone',
    'shoot laser cannon big boss',
    'zap',
    [
      layer(tone('buzzy', 520, -30, { bend: 0.1 }), 0.8, 0.34, {
        filter: low(2800, -16, 2),
        wobble: wobble(42, 2, 0.5),
      }),
      layer(air, 0.4, 0.08, { filter: low(2200, -12) }),
    ],
  ),
  own(
    'Shots and bangs',
    'bubble-shot',
    'Bubble shot',
    'A round blop from a tube',
    'shoot soft water blow',
    'blip',
    [
      layer(tone('round', 210, 20, { bend: -0.4 }), 0.9, 0.1, { rise: 0.012 }),
      layer(air, 0.25, 0.05, { filter: band(900, 6, 1) }),
    ],
  ),
  own(
    'Shots and bangs',
    'cannon',
    'Cannon',
    'A deep bang from far away',
    'shoot ship pirate boom',
    'explosion',
    [
      layer(tone('round', 78, -12, { bend: 0.4 }), 0.95, 0.65),
      layer(air, 0.8, 0.7, { hold: 0.02, filter: low(900, -26) }),
    ],
  ),
  own(
    'Shots and bangs',
    'firework',
    'Firework',
    'Up it goes, a bang, and sparks',
    'rocket party new year',
    'explosion',
    [
      layer(tone('round', 700, 18, { bend: -0.2 }), 0.3, 0.05, { rise: 0.05, hold: 0.45 }),
      layer(air, 0.9, 0.35, { at: 0.6, filter: low(2600, -26) }),
      layer(crackle(260), 0.5, 0.75, { at: 0.72, filter: high(2600) }),
    ],
  ),
  own('Shots and bangs', 'fuse', 'Fuse', 'A fuse that fizzes', 'bomb burn spark fizz', 'zap', [
    layer(crackle(900), 0.7, 0.2, { rise: 0.05, hold: 0.9, filter: high(3200) }),
    layer(air, 0.4, 0.2, { rise: 0.05, hold: 0.9, filter: high(4200) }),
  ]),
  // ---- Pick-ups
  own('Pick-ups', 'gem', 'Gem', 'Two glass notes', 'jewel diamond crystal collect', 'pickup', [
    layer(struck('glass', 1568, 0.5), 0.8, 0.4, { repeat: again(2, 0.08, { climb: 7 }) }),
  ]),
  own('Pick-ups', 'heart', 'Heart', 'Three warm notes', 'life health love collect', 'pickup', [
    layer(tone('soft', 523, 0, { steps: [0, 4, 7] }), 0.7, 0.22, { hold: 0.24, filter: low(2600) }),
  ]),
  own('Pick-ups', 'key', 'Key', 'A little jingle of metal', 'keys jingle unlock collect', 'pickup', [
    layer(struck('metal', 2400, 0.18), 0.7, 0.16, {
      repeat: again(5, 0.055, { uneven: 0.8, climb: 0.8, fade: 0.9 }),
    }),
  ]),
  own(
    'Pick-ups',
    'coins-many',
    'Many coins',
    'A handful of coins at once',
    'money treasure rich gold',
    'pickup',
    [
      layer(struck('metal', 1900, 0.25), 0.7, 0.2, {
        repeat: again(11, 0.05, { uneven: 0.9, climb: 0.5, fade: 0.95 }),
      }),
    ],
  ),
  own(
    'Pick-ups',
    'extra-life',
    'Extra life',
    'A cheerful run of six notes',
    'one more up bonus',
    'power-up',
    [
      layer(tone('hollow', 392, 0, { steps: [0, 4, 7, 12, 16, 19] }), 0.7, 0.22, {
        hold: 0.42,
        filter: low(4200),
      }),
    ],
  ),
  own('Pick-ups', 'gulp', 'Gulp', 'Swallowed in one go', 'eat drink food potion', 'blip', [
    layer(tone('round', 260, -9, { bend: 0.5 }), 0.8, 0.07, { rise: 0.01 }),
    layer(tone('round', 170, 14, { bend: -0.5 }), 0.8, 0.09, { at: 0.11, rise: 0.015 }),
  ]),
  // ---- Doors
  own('Doors', 'door-slides', 'Sliding door', 'It slides, then stops', 'open space ship lift', 'door', [
    layer(air, 0.5, 0.09, { rise: 0.07, hold: 0.32, filter: band(1300, 6, 1.3) }),
    layer(struck('box', 160, 0.12), 0.9, 0.12, { at: 0.46 }),
  ]),
  own(
    'Doors',
    'door-heavy',
    'Heavy door',
    'A slow creak and a deep boom',
    'castle dungeon stone gate open',
    'door',
    [
      layer(struck('wood', 210, 0.06), 0.5, 0.05, {
        filter: band(520, 5, 3),
        repeat: again(30, 0.032, { climb: 0.12, uneven: 0.4 }),
      }),
      layer(struck('drum', 62, 0.6), 0.95, 0.6, { at: 1.02 }),
    ],
  ),
  own(
    'Doors',
    'door-locked',
    'Locked',
    'The handle rattles, nothing opens',
    'closed shut no key door',
    'door',
    [
      layer(struck('metal', 640, 0.07), 0.7, 0.06, { repeat: again(4, 0.075, { uneven: 0.4 }) }),
      layer(struck('box', 190, 0.08), 0.6, 0.08, { repeat: again(2, 0.15) }),
    ],
  ),
  own('Doors', 'unlock', 'Unlock', 'Click, and the lock turns', 'key open lock door', 'door', [
    layer(struck('metal', 1300, 0.05), 0.7, 0.05),
    layer(struck('metal', 720, 0.12), 0.9, 0.1, { at: 0.13 }),
    layer(struck('box', 230, 0.07), 0.5, 0.07, { at: 0.13 }),
  ]),
  own('Doors', 'doorbell', 'Doorbell', 'Ding, dong', 'ring visitor home bell', 'pickup', [
    layer(struck('metal', 660, 1.1), 0.7, 0.9),
    layer(struck('metal', 523, 1.3), 0.7, 1, { at: 0.45 }),
  ]),
  own(
    'Doors',
    'knock-knock',
    'Knock, knock',
    'Three knocks on a wooden door',
    'visitor who is there wood',
    'hit',
    [layer(struck('wood', 240, 0.09), 0.95, 0.09, { repeat: again(3, 0.17, { uneven: 0.1 }) })],
  ),
  own(
    'Doors',
    'chest-opens',
    'Chest opens',
    'A lid creaks, and something shines',
    'treasure box open magic',
    'door',
    [
      layer(struck('wood', 420, 0.05), 0.5, 0.04, {
        filter: band(900, 9, 3),
        repeat: again(14, 0.028, { climb: 0.3, uneven: 0.3 }),
      }),
      layer(struck('glass', 1175, 0.7), 0.5, 0.6, { at: 0.42, repeat: again(3, 0.07, { climb: 4 }) }),
    ],
  ),
  // ---- Steps
  own('Steps', 'step-wood', 'Step on wood', 'A shoe on boards', 'walk floor foot house', 'footstep', [
    layer(struck('wood', 230, 0.12), 0.9, 0.1, { repeat: again(2, 0.075, { fade: 0.6, climb: 4 }) }),
    layer(air, 0.25, 0.03, { filter: band(1300, 0, 0.9) }),
  ]),
  own(
    'Steps',
    'step-stone',
    'Step on stone',
    'A hard, dry tap',
    'walk floor foot castle street',
    'footstep',
    [
      layer(struck('box', 480, 0.04), 0.8, 0.035, { repeat: again(2, 0.07, { fade: 0.6, climb: 5 }) }),
      layer(air, 0.5, 0.025, { filter: band(2600, 0, 0.9), repeat: again(2, 0.06, { fade: 0.6 }) }),
    ],
  ),
  own('Steps', 'step-grass', 'Step on grass', 'Soft, with a rustle', 'walk field garden foot', 'footstep', [
    layer(air, 0.7, 0.1, { rise: 0.025, filter: band(1500, -10, 0.7) }),
    layer(tone('round', 90, -8), 0.35, 0.07),
  ]),
  own('Steps', 'step-snow', 'Step in snow', 'A squeaky crunch', 'walk winter ice foot', 'footstep', [
    layer(crackle(1500), 0.8, 0.12, { rise: 0.03, hold: 0.04, filter: band(2100, 5, 1.1) }),
    layer(tone('round', 100, -6), 0.3, 0.08),
  ]),
  own(
    'Steps',
    'step-gravel',
    'Step on gravel',
    'Little stones that crunch',
    'walk path foot stones',
    'footstep',
    [
      layer(crackle(420), 0.9, 0.15, { rise: 0.015, filter: band(2600, -5, 0.7) }),
      layer(struck('box', 170, 0.05), 0.4, 0.05),
    ],
  ),
  own(
    'Steps',
    'step-metal',
    'Step on metal',
    'A plate that rings a little',
    'walk ship factory foot',
    'footstep',
    [layer(struck('metal', 230, 0.22), 0.7, 0.18), layer(struck('box', 170, 0.05), 0.7, 0.05)],
  ),
  own('Steps', 'step-puddle', 'Step in a puddle', 'A small wet splash', 'walk water rain foot', 'splash', [
    layer(air, 0.7, 0.13, { rise: 0.008, filter: band(1700, 8, 0.8) }),
    layer(tone('round', 420, 10, { bend: -0.4 }), 0.4, 0.05, {
      at: 0.06,
      repeat: again(3, 0.035, { uneven: 1, fade: 0.8 }),
    }),
  ]),
  own('Steps', 'step-giant', 'Giant step', 'The ground shakes', 'walk boss monster big heavy', 'footstep', [
    layer(struck('drum', 52, 0.45), 0.95, 0.42),
    layer(crackle(90), 0.35, 0.3, { at: 0.04, filter: band(600, -6, 0.8) }),
  ]),
  // ---- Weather and water
  own(
    'Weather and water',
    'wind-loop',
    'Wind',
    'Wind that goes on and on',
    'storm air blow cold loop',
    'rain',
    [
      layer(air, 0.8, 1, { filter: band(420, 0, 1.6), wobble: wobble(0.5, 0, 0.5) }),
      layer(air, 0.3, 1, { filter: band(1100, 0, 3), wobble: wobble(0.75, 0, 0.8) }),
    ],
    8,
  ),
  own(
    'Weather and water',
    'heavy-rain-loop',
    'Heavy rain',
    'A downpour, on and on',
    'storm wet weather loop',
    'rain',
    [
      layer(air, 0.8, 1, { filter: band(2400, 0, 0.5) }),
      layer(crackle(1200), 0.6, 1, { filter: band(3200, 0, 0.7) }),
    ],
    6,
  ),
  own(
    'Weather and water',
    'thunder',
    'Thunder',
    'A crack, then a long rumble',
    'storm lightning weather boom',
    'explosion',
    [
      layer(air, 0.7, 0.18, { filter: low(4200, -20) }),
      layer(air, 0.9, 1.9, {
        at: 0.1,
        rise: 0.12,
        hold: 0.3,
        filter: low(320, -14, 0.9),
        wobble: wobble(5, 0, 0.6),
      }),
      layer(tone('round', 48, -4), 0.5, 1.2, { at: 0.12, rise: 0.1, hold: 0.2, wobble: wobble(7, 1, 0.5) }),
    ],
  ),
  own(
    'Weather and water',
    'sea-loop',
    'Sea',
    'Waves that come and go',
    'ocean beach water loop',
    'rain',
    [
      layer(air, 0.8, 1, { filter: band(700, 0, 0.6), wobble: wobble(0.5, 0, 0.9) }),
      layer(air, 0.35, 1, { filter: high(2600), wobble: wobble(0.5, 0, 1) }),
    ],
    8,
  ),
  own(
    'Weather and water',
    'stream-loop',
    'Stream',
    'Water running over stones',
    'river brook water loop',
    'rain',
    [
      layer(air, 0.3, 1, { filter: band(1500, 0, 0.6) }),
      layer(tone('round', 620, 9, { bend: -0.4 }), 0.5, 0.05, { repeat: again(40, 0.1, { uneven: 1 }) }),
      layer(tone('round', 1050, 7, { bend: -0.4 }), 0.35, 0.035, {
        at: 0.03,
        repeat: again(40, 0.1, { uneven: 1 }),
      }),
    ],
    4,
  ),
  own(
    'Weather and water',
    'bubbles',
    'Bubbles',
    'Bubbles that rise and pop',
    'water under sea fish boil',
    'splash',
    [
      layer(tone('round', 380, 14, { bend: -0.4 }), 0.8, 0.05, {
        repeat: again(9, 0.085, { uneven: 1, climb: 0.9 }),
      }),
    ],
  ),
  own(
    'Weather and water',
    'fire-loop',
    'Fire',
    'A fire that crackles',
    'camp flame burn warm loop',
    'rain',
    [
      layer(crackle(26), 0.8, 1, { filter: band(1900, 0, 0.8) }),
      layer(air, 0.45, 1, { filter: low(420), wobble: wobble(3, 0, 0.5) }),
    ],
    6,
  ),
  own(
    'Weather and water',
    'ice-cracks',
    'Ice cracks',
    'Thin ice that gives way',
    'winter frozen break lake',
    'hit',
    [
      layer(struck('glass', 1700, 0.09), 0.7, 0.08, { repeat: again(8, 0.07, { uneven: 1, climb: -1.5 }) }),
      layer(crackle(200), 0.5, 0.5, { filter: high(2600) }),
    ],
  ),
  // ---- Machines
  own(
    'Machines',
    'machine-loop',
    'Factory',
    'A machine at work, over and over',
    'press works loop robot',
    'machine',
    [
      layer(struck('metal', 210, 0.14), 0.8, 0.12, { repeat: again(4, 0.5, {}) }),
      layer(air, 0.4, 0.1, { at: 0.25, rise: 0.03, filter: high(3000), repeat: again(4, 0.5, {}) }),
      layer(tone('buzzy', 55), 0.3, 1, { filter: low(420) }),
    ],
    2,
  ),
  own(
    'Machines',
    'clock-loop',
    'Clock',
    'Tick, tock',
    'time watch tick loop',
    'machine',
    [
      layer(struck('wood', 1500, 0.03), 0.8, 0.03, { repeat: again(2, 1, {}) }),
      layer(struck('wood', 1150, 0.03), 0.8, 0.03, { at: 0.5, repeat: again(2, 1, {}) }),
    ],
    2,
  ),
  own('Machines', 'gears', 'Gears', 'Teeth that turn and click', 'wheel ratchet wind mill', 'machine', [
    layer(struck('metal', 760, 0.05), 0.8, 0.04, { repeat: again(12, 0.062, { uneven: 0.12 }) }),
    layer(struck('box', 210, 0.05), 0.5, 0.05, { repeat: again(6, 0.124, {}) }),
  ]),
  own('Machines', 'robot-talk', 'Robot talks', 'A string of bleeps', 'beep computer speak droid', 'blip', [
    layer(tone('hollow', 740, 0, { steps: [0, 7, -5, 12, 3, -2, 9, 5] }), 0.7, 0.05, {
      hold: 0.62,
      filter: low(4200),
    }),
  ]),
  own('Machines', 'alarm', 'Alarm', 'Two notes, again and again', 'siren danger warning alert', 'blip', [
    layer(tone('reedy', 880), 0.7, 0.03, { hold: 0.14, repeat: again(3, 0.4, {}) }),
    layer(tone('reedy', 660), 0.7, 0.03, { at: 0.2, hold: 0.14, repeat: again(3, 0.4, {}) }),
  ]),
  own('Machines', 'steam', 'Steam', 'A burst of steam', 'hiss train pipe hot', 'machine', [
    layer(air, 0.8, 0.45, { rise: 0.02, hold: 0.25, filter: high(2800, -8) }),
  ]),
  own(
    'Machines',
    'power-up',
    'It starts up',
    'A hum that climbs and steadies',
    'machine on start electric',
    'power-up',
    [
      layer(tone('buzzy', 70, 24, { bend: -0.3 }), 0.6, 0.3, {
        rise: 0.2,
        hold: 0.9,
        filter: low(900, 14, 1.4),
      }),
      layer(tone('round', 140, 24, { bend: -0.3 }), 0.5, 0.3, { rise: 0.2, hold: 0.9 }),
    ],
  ),
  own(
    'Machines',
    'power-off',
    'It shuts down',
    'A hum that sinks and stops',
    'machine off stop electric dead',
    'power-down',
    [layer(tone('buzzy', 260, -30, { bend: 0.2 }), 0.7, 0.35, { hold: 0.8, filter: low(1800, -20) })],
  ),
  // ---- Engines: they go round, so they suit a Look that sounds faster with speed
  own(
    'Engines',
    'engine-car',
    'Car engine',
    'A car, going round and round',
    'motor drive race vroom loop',
    'machine',
    [
      layer(tone('buzzy', 82), 0.8, 1, { filter: low(760, 0, 1.4), wobble: wobble(21, 0.3, 0.45) }),
      layer(tone('reedy', 41), 0.6, 1, { filter: low(420), wobble: wobble(10.5, 0.2, 0.5) }),
      layer(air, 0.12, 1, { filter: band(1600, 0, 0.8), wobble: wobble(21, 0, 0.6) }),
    ],
    2,
  ),
  own(
    'Engines',
    'engine-tractor',
    'Tractor',
    'Slow and chugging',
    'motor farm old truck loop',
    'machine',
    [
      layer(struck('drum', 74, 0.09), 0.9, 0.09, { repeat: again(16, 0.125, { uneven: 0.06 }) }),
      layer(air, 0.4, 0.05, { filter: band(700, -8, 0.9), repeat: again(16, 0.125, { uneven: 0.06 }) }),
    ],
    2,
  ),
  own(
    'Engines',
    'engine-kart',
    'Kart',
    'Small and buzzing',
    'motor race fast bike loop',
    'machine',
    [
      layer(tone('buzzy', 147), 0.8, 1, { filter: low(1900, 0, 1.2), wobble: wobble(37, 0.4, 0.5) }),
      layer(tone('reedy', 73.5), 0.4, 1, { filter: low(900) }),
    ],
    2,
  ),
  own(
    'Engines',
    'engine-ship',
    'Space ship',
    'A steady rush',
    'rocket thrust fly space loop',
    'machine',
    [
      layer(air, 0.8, 1, { filter: low(520, 0, 1.1) }),
      layer(tone('buzzy', 58), 0.5, 1, { filter: low(340), wobble: wobble(7, 0.3, 0.3) }),
    ],
    3,
  ),
  own(
    'Engines',
    'engine-propeller',
    'Propeller',
    'Blades that beat the air',
    'helicopter plane fly loop',
    'machine',
    [
      layer(air, 0.9, 0.05, { rise: 0.02, filter: low(620, -6), repeat: again(24, 0.08333, {}) }),
      layer(tone('buzzy', 96), 0.35, 1, { filter: low(700) }),
    ],
    2,
  ),
  own(
    'Engines',
    'train-loop',
    'Train',
    'Chuff, chuff, on the rails',
    'steam railway loop',
    'machine',
    [
      layer(air, 0.9, 0.1, { rise: 0.02, filter: band(900, -6, 0.7), repeat: again(8, 0.25, {}) }),
      layer(struck('metal', 330, 0.05), 0.35, 0.05, { at: 0.06, repeat: again(8, 0.25, {}) }),
    ],
    2,
  ),
  own('Engines', 'horn', 'Horn', 'Beep, beep', 'car honk toot hoot', 'blip', [
    layer(tone('reedy', 392), 0.7, 0.04, {
      rise: 0.01,
      hold: 0.13,
      repeat: again(2, 0.24, {}),
      filter: low(3200),
    }),
    layer(tone('reedy', 494), 0.6, 0.04, {
      rise: 0.01,
      hold: 0.13,
      repeat: again(2, 0.24, {}),
      filter: low(3200),
    }),
  ]),
  own('Engines', 'tyres', 'Tyres squeal', 'A sharp turn', 'skid drift brake car race', 'zap', [
    layer(tone('reedy', 1150, -4), 0.5, 0.14, {
      rise: 0.05,
      hold: 0.42,
      filter: band(1900, 0, 2),
      wobble: wobble(33, 0.7, 0.3),
    }),
    layer(air, 0.4, 0.15, { rise: 0.05, hold: 0.4, filter: band(2400, 0, 2) }),
  ]),
  // ---- Animals
  own('Animals', 'bird-chirp', 'Bird', 'Three quick chirps', 'tweet sing chirp animal', 'whistle', [
    layer(tone('round', 2700, 8, { bend: -0.5 }), 0.8, 0.045, {
      rise: 0.012,
      repeat: again(3, 0.13, { uneven: 0.2, climb: 1 }),
    }),
  ]),
  own('Animals', 'frog', 'Frog', 'A croak', 'toad pond ribbit animal', 'machine', [
    layer(tone('buzzy', 150, 5), 0.8, 0.012, {
      hold: 0.006,
      filter: band(850, 6, 2.2),
      repeat: again(12, 0.026, {}),
    }),
  ]),
  own(
    'Animals',
    'cricket-loop',
    'Crickets',
    'A summer night',
    'insect grass dark loop animal',
    'rain',
    [
      layer(tone('round', 4300), 0.5, 0.02, { rise: 0.006, repeat: again(3, 0.045, {}) }),
      layer(tone('round', 4150), 0.35, 0.02, { at: 0.7, rise: 0.006, repeat: again(4, 0.045, {}) }),
    ],
    1.5,
  ),
  own('Animals', 'bee', 'Bee', 'A buzz that comes near', 'insect fly wasp animal', 'machine', [
    layer(tone('buzzy', 215, 2), 0.7, 0.3, {
      rise: 0.25,
      hold: 0.45,
      filter: band(900, 4, 1),
      wobble: wobble(8, 0.8, 0.25),
    }),
  ]),
  own('Animals', 'mouse', 'Mouse', 'Two tiny squeaks', 'squeak rat small animal', 'whistle', [
    layer(tone('round', 2900, 5, { bend: 0.4 }), 0.7, 0.05, {
      rise: 0.01,
      hold: 0.02,
      repeat: again(2, 0.13, { climb: 2 }),
    }),
  ]),
  own('Animals', 'owl', 'Owl', 'Hoo, hoo', 'night bird hoot spooky animal', 'whistle', [
    layer(tone('round', 390, -2, { bend: 0.3 }), 0.9, 0.12, { rise: 0.05, hold: 0.12 }),
    layer(tone('round', 380, -3, { bend: 0.3 }), 0.9, 0.22, {
      at: 0.48,
      rise: 0.06,
      hold: 0.28,
      wobble: wobble(7, 0.3, 0.2),
    }),
  ]),
  own('Animals', 'duck', 'Duck', 'Quack, quack', 'quack bird pond animal', 'blip', [
    layer(tone('buzzy', 330, -5, { bend: 0.3 }), 0.8, 0.07, {
      rise: 0.015,
      hold: 0.05,
      filter: band(1250, -5, 2.6),
      repeat: again(2, 0.26, {}),
    }),
  ]),
  own('Animals', 'snake', 'Snake', 'A hiss', 'hiss reptile animal danger', 'whoosh', [
    layer(air, 0.8, 0.25, { rise: 0.1, hold: 0.45, filter: high(4200, 0, 1.2) }),
  ]),
  own('Animals', 'horse', 'Hooves', 'A horse at a trot', 'horse gallop ride run animal', 'footstep', [
    layer(struck('wood', 520, 0.05), 0.9, 0.045, { repeat: again(4, 0.17, { uneven: 0.12 }) }),
    layer(struck('box', 310, 0.05), 0.6, 0.05, { at: 0.085, repeat: again(4, 0.17, { uneven: 0.12 }) }),
  ]),
  // ---- Magic
  own('Magic', 'sparkle', 'Sparkle', 'A shower of tiny bells', 'fairy shine glitter star', 'pickup', [
    layer(struck('glass', 2100, 0.4), 0.6, 0.3, {
      repeat: again(9, 0.055, { uneven: 0.6, climb: 1.2, fade: 0.95 }),
    }),
  ]),
  own('Magic', 'teleport', 'Teleport', 'Here, then gone', 'vanish warp appear portal', 'whoosh', [
    layer(tone('soft', 240, 34, { bend: -0.4 }), 0.6, 0.12, {
      rise: 0.1,
      hold: 0.4,
      wobble: wobble(18, 2.5, 0.6),
    }),
    layer(air, 0.4, 0.15, { rise: 0.35, filter: band(700, 26, 2) }),
  ]),
  own('Magic', 'spell-fire', 'Fire spell', 'A flame that roars out', 'burn flame wizard cast', 'whoosh', [
    layer(air, 0.9, 0.5, { rise: 0.1, hold: 0.12, filter: low(1500, -14, 1.3), wobble: wobble(17, 0, 0.4) }),
    layer(crackle(150), 0.35, 0.5, { at: 0.1, filter: high(1800) }),
  ]),
  own('Magic', 'spell-ice', 'Ice spell', 'Everything freezes', 'freeze cold wizard cast frost', 'pickup', [
    layer(struck('glass', 2600, 0.5), 0.6, 0.4, { repeat: again(8, 0.05, { climb: -1.4, uneven: 0.3 }) }),
    layer(air, 0.35, 0.4, { rise: 0.05, filter: high(5200) }),
  ]),
  own(
    'Magic',
    'spell-dark',
    'Dark spell',
    'Low voices, sinking',
    'curse evil wizard cast spooky',
    'power-down',
    [
      layer(voices('oo', 'ah', 110, -7, 4), 0.8, 0.5, { rise: 0.15, hold: 0.5, wobble: wobble(6, 0.8, 0.3) }),
      layer(tone('round', 60, -5), 0.5, 0.5, { rise: 0.1, hold: 0.4 }),
    ],
  ),
  own('Magic', 'heal', 'Heal', 'Warm notes that rise', 'cure health better potion', 'power-up', [
    layer(tone('round', 440, 0, { steps: [0, 5, 9, 12] }), 0.6, 0.4, {
      rise: 0.03,
      hold: 0.4,
      wobble: wobble(7, 0.2, 0.3),
    }),
    layer(struck('glass', 1760, 0.6), 0.25, 0.5, { at: 0.32, repeat: again(2, 0.12, { climb: 5 }) }),
  ]),
  own('Magic', 'ghost', 'Ghost', 'Ooooh', 'boo spooky haunt halloween', 'whistle', [
    layer(voices('oo', 'oh', 270, 5, 2), 0.8, 0.5, { rise: 0.25, hold: 0.55, wobble: wobble(5.5, 1.2, 0.2) }),
  ]),
  own('Magic', 'shield', 'Shield', 'A field hums up around you', 'protect force safe block', 'power-up', [
    layer(tone('hollow', 220, 7, { bend: -0.3 }), 0.6, 0.35, {
      rise: 0.08,
      hold: 0.25,
      filter: low(1500, 14, 2.4),
    }),
    layer(tone('hollow', 330, 7, { bend: -0.3 }), 0.4, 0.35, {
      rise: 0.1,
      hold: 0.25,
      filter: low(1500, 14, 2.4),
    }),
  ]),
  // ---- Buttons
  own('Buttons', 'tick', 'Tick', 'The smallest sound there is', 'menu move choose button', 'blip', [
    layer(struck('wood', 1900, 0.025), 0.8, 0.025),
  ]),
  own('Buttons', 'yes', 'Yes', 'Two notes up', 'ok right correct menu button', 'blip', [
    layer(tone('soft', 587, 0, { steps: [0, 5] }), 0.7, 0.09, { hold: 0.12, filter: low(3600) }),
  ]),
  own('Buttons', 'no', 'No', 'Two dull notes down', 'wrong error bad cancel menu button', 'blip', [
    layer(tone('reedy', 233, 0, { steps: [0, -5] }), 0.7, 0.08, { hold: 0.2, filter: low(1500) }),
  ]),
  own('Buttons', 'back', 'Back', 'One note, down', 'cancel close menu button', 'blip', [
    layer(tone('soft', 620, -7, { bend: 0.2 }), 0.7, 0.08, { hold: 0.02, filter: low(3000) }),
  ]),
  own('Buttons', 'switch', 'Switch', 'Click, clack', 'lever toggle on off button', 'blip', [
    layer(struck('box', 520, 0.04), 0.9, 0.04),
    layer(struck('box', 380, 0.05), 0.8, 0.05, { at: 0.07 }),
  ]),
  own('Buttons', 'type', 'Typing', 'Keys, one after another', 'keyboard write letters text', 'blip', [
    layer(struck('box', 900, 0.025), 0.8, 0.025, { repeat: again(6, 0.085, { uneven: 0.7 }) }),
  ]),
  own(
    'Buttons',
    'count-down',
    'Count down',
    'Three low notes, then a high one',
    'start race ready go',
    'blip',
    [
      layer(tone('hollow', 440), 0.7, 0.05, { hold: 0.1, repeat: again(3, 0.5, {}), filter: low(3000) }),
      layer(tone('hollow', 880), 0.7, 0.15, { at: 1.5, hold: 0.25, filter: low(4200) }),
    ],
  ),
  own('Buttons', 'photo', 'Camera', 'A shutter clicks', 'photo picture snap', 'blip', [
    layer(struck('metal', 1700, 0.03), 0.7, 0.03),
    layer(air, 0.4, 0.03, { at: 0.02, filter: high(2500) }),
    layer(struck('box', 700, 0.04), 0.7, 0.04, { at: 0.09 }),
  ]),
  // ---- Voices and crowd
  own(
    'Voices and crowd',
    'crowd-ooh',
    'Ooh!',
    'People who are amazed',
    'crowd wow surprise audience',
    'whistle',
    [
      layer(voices('oh', 'oo', 230, 6, 10), 0.8, 0.45, {
        rise: 0.12,
        hold: 0.35,
        wobble: wobble(4, 0.4, 0.1),
      }),
    ],
  ),
  own(
    'Voices and crowd',
    'crowd-aww',
    'Aww',
    'People who are sorry for you',
    'crowd sad pity audience miss',
    'power-down',
    [layer(voices('ah', 'aw', 250, -6, 10), 0.8, 0.5, { rise: 0.1, hold: 0.35 })],
  ),
  own('Voices and crowd', 'choir', 'Choir', 'One long, high chord', 'angel heaven church sing', 'power-up', [
    layer(voices('ah', 'ah', 262, 0, 4), 0.6, 0.6, { rise: 0.2, hold: 0.7, wobble: wobble(5, 0.2, 0.1) }),
    layer(voices('ah', 'ah', 330, 0, 4), 0.5, 0.6, { rise: 0.2, hold: 0.7, wobble: wobble(5.3, 0.2, 0.1) }),
    layer(voices('ah', 'ah', 392, 0, 2), 0.5, 0.6, { rise: 0.2, hold: 0.7, wobble: wobble(4.7, 0.2, 0.1) }),
  ]),
  own('Voices and crowd', 'snore', 'Snore', 'Somebody is fast asleep', 'sleep tired night zzz', 'machine', [
    layer(tone('buzzy', 62, 3), 0.7, 0.2, {
      rise: 0.25,
      hold: 0.3,
      filter: band(420, 8, 1.6),
      wobble: wobble(24, 0.5, 0.7),
    }),
    layer(air, 0.35, 0.35, { at: 1, rise: 0.15, filter: band(1300, -10, 1.5) }),
  ]),
  // ---- Winning and losing
  own(
    'Winning and losing',
    'level-up',
    'Level up',
    'A bright run, and a chord',
    'next better win bonus',
    'power-up',
    [
      layer(tone('soft', 523, 0, { steps: [0, 4, 7, 12] }), 0.6, 0.5, { hold: 0.36, filter: low(4500) }),
      layer(tone('soft', 659), 0.35, 0.5, { at: 0.3, hold: 0.1, filter: low(3500) }),
      layer(tone('soft', 784), 0.35, 0.5, { at: 0.3, hold: 0.1, filter: low(3500) }),
    ],
  ),
  own(
    'Winning and losing',
    'fail-trombone',
    'Wah wah',
    'A sad horn, going down',
    'lose silly funny fail sad',
    'power-down',
    [
      layer(tone('reedy', 233), 0.7, 0.05, {
        rise: 0.03,
        hold: 0.22,
        filter: band(700, 8, 1.6),
        repeat: again(3, 0.36, { climb: -1 }),
      }),
      layer(tone('reedy', 196, -2, { bend: 0.4 }), 0.75, 0.3, {
        at: 1.08,
        rise: 0.03,
        hold: 0.55,
        filter: band(700, 4, 1.6),
        wobble: wobble(6, 0.7, 0.2),
      }),
    ],
  ),
  own('Winning and losing', 'drum-roll', 'Drum roll', 'Wait for it', 'circus surprise ready drum', 'hit', [
    layer(struck('drum', 190, 0.06), 0.7, 0.05, { repeat: again(40, 0.034, { uneven: 0.2, fade: 1.01 }) }),
    layer(struck('metal', 520, 0.8), 0.7, 0.7, { at: 1.45 }),
  ]),
  own(
    'Winning and losing',
    'tada',
    'Ta-da',
    'Two chords, the second long',
    'win show magic trick',
    'power-up',
    [
      layer(tone('reedy', 392), 0.6, 0.05, { hold: 0.09, filter: low(2800) }),
      layer(tone('reedy', 523), 0.6, 0.35, { at: 0.17, hold: 0.35, filter: low(3400) }),
      layer(tone('reedy', 659), 0.5, 0.35, { at: 0.17, hold: 0.35, filter: low(3400) }),
      layer(tone('reedy', 784), 0.45, 0.35, { at: 0.17, hold: 0.35, filter: low(3400) }),
    ],
  ),
  // ---- Voices of people and animals, out of vowels. They stay out until somebody has heard them: shelf/heard.json, "waiting"
  own('Voices and crowd', 'laugh', 'Laugh', 'Ha, ha, ha', 'haha funny happy joke giggle voice', 'whistle', [
    layer(voices('ah', 'ah', 235, -3, 1), 0.9, 0.06, {
      rise: 0.015,
      hold: 0.05,
      repeat: again(6, 0.17, { climb: -0.7, fade: 0.93, uneven: 0.15 }),
    }),
    layer(air, 0.25, 0.04, {
      rise: 0.01,
      filter: band(1500, -4, 1),
      repeat: again(6, 0.17, { fade: 0.93, uneven: 0.15 }),
    }),
  ]),
  own(
    'Voices and crowd',
    'giggle',
    'Giggle',
    'A small, quick laugh',
    'laugh hihi child funny voice',
    'whistle',
    [
      layer(voices('ah', 'oh', 430, 3, 1), 0.8, 0.04, {
        rise: 0.01,
        hold: 0.025,
        repeat: again(7, 0.115, { climb: 0.5, fade: 0.95, uneven: 0.2 }),
      }),
    ],
  ),
  own(
    'Voices and crowd',
    'evil-laugh',
    'Wicked laugh',
    'Slow and deep: mwah, ha, ha',
    'laugh evil villain witch boss spooky haha voice',
    'whistle',
    [
      layer(voices('oo', 'ah', 105, 5, 1), 0.9, 0.12, { rise: 0.05, hold: 0.22 }),
      layer(voices('ah', 'ah', 125, -4, 1), 0.9, 0.12, {
        at: 0.5,
        rise: 0.02,
        hold: 0.1,
        repeat: again(4, 0.31, { climb: -1, fade: 0.95 }),
      }),
    ],
  ),
  own('Voices and crowd', 'scream', 'Scream', 'Aaah!', 'aah scared fear yell shout horror voice', 'whistle', [
    layer(voices('ah', 'ah', 520, 5, 1), 0.9, 0.3, {
      rise: 0.03,
      hold: 0.6,
      wobble: wobble(7, 0.5, 0.15),
    }),
    layer(air, 0.15, 0.25, { rise: 0.03, hold: 0.6, filter: band(2600, 3, 1.4) }),
  ]),
  own('Animals', 'dog', 'Dog', 'Woof, woof', 'bark puppy woof animal pet', 'blip', [
    layer(voices('oo', 'aw', 210, -7, 1), 0.9, 0.08, {
      rise: 0.012,
      hold: 0.06,
      repeat: again(2, 0.34, { climb: -1 }),
    }),
    layer(tone('buzzy', 160, -6, { bend: 0.4 }), 0.45, 0.07, {
      rise: 0.008,
      hold: 0.04,
      filter: band(800, -6, 1.6),
      repeat: again(2, 0.34, { climb: -1 }),
    }),
  ]),
  own('Animals', 'cat', 'Cat', 'Meow', 'miaow kitten animal pet', 'blip', [
    layer(tone('reedy', 520, 4, { bend: -0.6 }), 0.7, 0.25, {
      rise: 0.08,
      hold: 0.3,
      filter: band(900, 12, 2),
      wobble: wobble(6, 0.3, 0.1),
    }),
  ]),
  own('Animals', 'cow', 'Cow', 'A long moo', 'farm bull animal', 'blip', [
    layer(voices('oo', 'oh', 115, -3, 1), 0.9, 0.35, { rise: 0.12, hold: 0.8, wobble: wobble(5, 0.25, 0.1) }),
  ]),
]
