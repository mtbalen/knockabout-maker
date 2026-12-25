// Low Sallow at dusk, and the same at night: the first and the third part of the story.
import type { Path, Scene } from '@knockabout/model'
import { act, any, comment, either, f, is, not, of, once, rule, section, when } from '../shared/parts.ts'
import {
  go,
  JUNO,
  lag,
  lastChoice,
  leaving,
  play,
  property,
  quiet,
  readySound,
  show,
  stepsIn,
  tell,
  trail,
  tune,
} from './shared.ts'
import { madeSound } from './sounds.ts'
import { answered, ask, called, chapter, giveLoaf, number, say, set, villageTalk } from './story.ts'
import { BANKS, copies, display, displayLayers, flat, layer, on, pack, standing } from './things.ts'

const [WIDTH, HEIGHT] = [864, 704]
const put = standing('l_village')
const under = on('l_village_river')
const mark = on('l_village_marks')
const light = on('l_village_light')
const row = <T>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i))

/** Where the steps go down, and where Orla stands. */
const REEDS = [
  [28, 529],
  [56, 534],
  [178, 533],
  [214, 534],
  [250, 536],
  [273, 545],
  [293, 568],
  [304, 598],
  [306, 645],
  [296, 683],
] as const
export const STEPS = { x: 704, y: 420 }
const ORLA = { x: 176, y: 222 }
const BELL = { x: 276, y: 204 }

const trees = [
  [22, 60, 'a'],
  [52, 110, 'b'],
  [20, 160, 'a'],
  [262, 74, 'c'],
  [300, 120, 'a'],
  [246, 128, 'a'],
  [330, 66, 'b'],
  [540, 80, 'a'],
  [572, 126, 'b'],
  [606, 70, 'a'],
  [530, 134, 'b'],
  [812, 90, 'a'],
  [858, 150, 'b'],
  [806, 190, 'c'],
  [18, 260, 'b'],
  [858, 250, 'a'],
  [858, 330, 'b'],
  [14, 340, 'a'],
  [858, 410, 'a'],
  [858, 500, 'b'],
  [760, 300, 'a'],
  [40, 612, 'd'],
  [86, 668, 'b'],
  [24, 696, 'a'],
  [232, 618, 'a'],
  [508, 640, 'c'],
  [566, 606, 'a'],
  [612, 662, 'a'],
  [664, 600, 'b'],
  [706, 646, 'a'],
  [748, 606, 'a'],
  [790, 664, 'b'],
  [858, 598, 'a'],
  [546, 690, 'b'],
  [668, 698, 'a'],
  [858, 690, 'a'],
  [752, 700, 'b'],
] as const
/** Light in the windows of the four houses, and when each goes on. Those that are late are still lit at night. */
const windows = [
  [126, 162, 0, true],
  [210, 162, 9, true],
  [168, 135, 20, false],
  [388, 164, 14, false],
  [460, 163, 24, false],
  [398, 122, 36, false],
  [682, 164, 4, false],
  [749, 166, 32, false],
  [544, 448, 0, true],
  [616, 446, 0, true],
] as const

/** Nine, of course: three where the game begins, and the others beside the ways that one takes anyway. */
const FLIES = [
  [600, 514],
  [682, 508],
  [648, 530],
  [734, 300],
  [660, 262],
  [470, 250],
  [330, 262],
  [226, 300],
  [232, 260],
] as const

const list = [
  // Each piece is a hair larger than its place and lies over the next one, so that no seam shows between two pictures.
  under('river_4', 256, 544),
  under('river_3', 320, 440, { size: 100.6 }),
  under('river_2', 160, 440, { size: 100.6 }),
  under('river_1', 0, 440, { size: 100.6 }),
  mark('ground_east', 432, 0),
  mark('ground_west', 0, 0, { size: 100.2 }),
  mark('bridge', 112, 544),
  ...BANKS.map(([x, y], i) => mark('bank', x, y, { look: `k_bank_${i + 1}` })),
  ...REEDS.map(([x, y]) => put('reeds', x, y)),
  put('old_tree', 400, 306),
  put('vegetable_patch', 262, 326),
  put('washing_line', 520, 304),
  put('hen', 548, 330),
  put('hen', 566, 338),
  put('cart', 208, 404),
  put('signpost', 150, 414, { look: 'k_signpost' }),
  put('flower_bed', 368, 200),
  put('flower_bed', 660, 200),
  put('notice_board', 344, 372, { look: 'k_notice_board' }),
  put('sandbags', 236, 427),
  put('sandbags', 318, 427),
  put('house_orla', 168, 188),
  put('house_slate', 424, 188),
  put('house_straw', 712, 188),
  put('bakery', 576, 468),
  ...trees.map(([x, y, kind]) => put(`tree_${kind}`, x, y)),
  ...row(3, (i) => put('fence', 740 + i * 32, 372)),
  ...row(12, (i) => put('fence', 464 + i * 32, 540)),
  put('well', 132, 322),
  put('barrel', 496, 458),
  put('barrel', 492, 474),
  put('sack', 636, 482),
  put('sack', 654, 392),
  put('barrel', 660, 412),
  put('wheelbarrow', 790, 470),
  put('lamp', 782, 424),
  put('bell', BELL.x, BELL.y, { look: 'k_bell_still' }),
  put('bin', 660, 476, { look: 'k_flour_bin' }),
  put('hatch', STEPS.x, STEPS.y),
  mark('lantern_light', 640, 512),
  light('lantern_light', 640, 500, { size: 55, opacity: 18 }),
  mark('ground_light', ORLA.x, ORLA.y - 6, { size: 75, opacity: 80 }),
  mark('ground_light', 628, 220, { size: 75, opacity: 80 }),
  put('orla', ORLA.x, ORLA.y, { look: 'k_orla_stand', facing: 90 }),
  put('pip', 628, 226, { look: 'k_pip_stand', facing: 90 }),
  put('dot', 172, 330, { look: 'k_dot_stand', facing: 180 }),
  put('wilf', 126, 500, { look: 'k_wilf_stand', facing: 90 }),
  put('bram', 548, 496, { look: 'k_bram_stand', facing: 0 }),
  put('dog', STEPS.x - 8, STEPS.y + 26, { look: 'k_dog_sit', facing: 90 }),
  mark('dog_place', STEPS.x - 8, STEPS.y + 26),
  ...FLIES.map(([x, y], i) => light('firefly', x, y, { values: { v_phase: i * 160, v_index: i + 1 } })),
  put('juno', 640, 512, { look: 'k_juno_stand', facing: 180 }),
  ...row(6, (i) =>
    put(
      'neighbour',
      [392, 456, 680, 744, 420, 716][i] as number,
      [212, 206, 214, 206, 232, 236][i] as number,
      { look: `k_neighbour_${i + 1}_stand`, visible: false },
    ),
  ),
  mark('way', STEPS.x, STEPS.y - 1, { values: { v_way_where: 'cellar', v_way_arrive: 'stairs' } }),
  put('stool', 612, 500),
  put('ansel', 612, 502, { look: 'k_ansel_sit', facing: 90 }),
  mark('marker', 640, 512, { values: { v_place: 'bakery' } }),
  mark('marker', 660, 502, { values: { v_place: 'bin' } }),
  mark('marker', STEPS.x, STEPS.y + 44, { values: { v_place: 'steps' } }),
  mark('river_sound', 240, 496, { look: 'k_murmur' }),
  put('smoke', 212, 36, { z: 230 }),
  put('smoke', 614, 332, { z: 480 }),
  // Twice each: under the houses and people, and over them. So the ground is darker than whoever stands on it.
  ...['l_village_shade', 'l_village_air'].flatMap((layer) => [
    on(layer)('wash_dusk', 320, 180, { opacity: 58 }),
    on(layer)('wash_night', 320, 180, { opacity: 0 }),
  ]),
  ...windows.map(([x, y, from, late]) =>
    light('window_light', x, y, { opacity: 0, values: { v_from: from, v_late: late } }),
  ),
  light('lamp_light', 782, 380),
  ...['orla_hiding', 'orla_found', 'bram_worried', 'bram_pleased', 'pip_sleepy', 'pip_beaming'].map((id) =>
    mark(id, 0, 0, { visible: false }),
  ),
  light('shout_shade', 552, 533, { size: 62 }),
  light('shout', 552, 534),
  light('you', 640, 452, { visible: false }),
  light('bubble', 0, 0, { visible: false }),
  ...display('village'),
]

const ring = { name: 'Ringing' }
const waysRules = section('ways', 'The cellar steps', [
  rule(
    'locked',
    'Without the key.',
    [when('copy.touches', { a: JUNO, b: any('t_way') }), chapter('=', 1), quiet()],
    [say('bram', 'Locked. My cellar, and the mayor keeps the key. Always has.')],
  ),
  giveLoaf('forgot_loaf', 'With the key, but without the loaf: Bram calls.', [
    when('copy.touches', { a: JUNO, b: any('t_way') }),
    quiet(),
  ]),
  rule(
    'opened',
    'Later in the story the flaps are open, and Crust has been gone for a while.',
    [when('scene.starts'), chapter('>=', 3)],
    [show('hatch_open', 'hatch')],
    {
      rules: [
        rule('dog_below_already', 'Gone.', [chapter('<=', 6)], [act('copy.remove', { who: any('t_dog') })]),
      ],
    },
  ),
  rule(
    'bin_out',
    'Up the ladder, one comes out of the flour.',
    [when('scene.starts'), number('arrive', '=', 'bin'), chapter('=', 5)],
    [
      show('flour_bin_open', 'bin'),
      act('timer.start', { name: 'Lid', seconds: 3 }),
      act('timer.start', { name: 'Stay', seconds: 0.7 }),
      act('effect.burst', { preset: 'puff', at: JUNO }),
      act('juice.play', { who: JUNO }, { preset: 'jump', strength: 4, parts: { sound: null } }),
      play(readySound(pack, 'land')),
      ...tell('Flour. Up your nose, mostly.', 2.4),
    ],
  ),
  rule(
    'bin_shut',
    'And the lid goes back on.',
    [when('timer.finishes', { name: 'Lid' })],
    [show('flour_bin', 'bin'), play(readySound(pack, 'land'), 40)],
  ),
  rule(
    'down',
    'Down the steps, once they are open.',
    [
      when('copy.isTouching', { a: JUNO, b: any('t_way') }),
      ...[
        stepsIn(),
        chapter('>=', 3),
        chapter('<=', 5),
        quiet(),
        not('timer.isRunning', leaving),
        not('timer.isRunning', ring),
        not('timer.isRunning', { name: 'Flaps' }),
        when('look.is', { who: any('t_hatch'), look: 'k_hatch_open' }),
      ],
    ],
    [
      ...go('cellar', f('if([v_chapter] = 5, "gate", [t_way.v_way_arrive])')),
      play(readySound(pack, 'door'), 50),
    ],
    once,
  ),
  rule(
    'opens',
    'Key and loaf, and Bram has finished: the flaps open, and Crust is off.',
    [chapter('>=', 3), quiet(), when('look.is', { who: any('t_hatch'), look: 'k_hatch_shut' })],
    [
      show('hatch_open', 'hatch'),
      act('juice.play', { who: any('t_hatch') }, { preset: 'jump', strength: 2, parts: { sound: null } }),
      act('timer.start', { name: 'Flaps', seconds: 1.6 }),
      play(readySound(pack, 'door')),
      play(madeSound(pack, 'bark'), 50),
    ],
    once,
  ),
])

const DOG = any('t_dog')
const follow = (target: string, stopWithin: number) => [
  act('trait.set', { who: DOG, trait: 'chaser', setting: 'target', to: target }),
  act('trait.set', { who: DOG, trait: 'chaser', setting: 'stopWithin', to: stopWithin }),
  act('trait.on', { trait: 'chaser', who: DOG }),
]
const come = { name: 'Come' }
const petted = { who: DOG, name: 'Petted' }
const dogRules = section('dog', 'Crust', [
  rule(
    'hello',
    'Crust comes to say hello.',
    [when('scene.starts'), chapter('=', 1)],
    [act('timer.start', { name: 'Hello', seconds: 0.7 })],
  ),
  rule(
    'hello_go',
    'Off Crust goes.',
    [when('timer.finishes', { name: 'Hello' })],
    [act('timer.start', { ...come, seconds: 5 }), play(madeSound(pack, 'bark'), 45)],
  ),
  rule(
    'dog_called',
    'A swing of the lantern calls Crust.',
    [
      when('input.pressed', { control: 'i_swing' }),
      chapter('<=', 2),
      when('copy.isNear', { a: DOG, distance: 230, b: JUNO }),
    ],
    [act('timer.start', { ...come, seconds: 5 }), play(madeSound(pack, 'bark'), 45)],
  ),
  rule('dog_comes', 'Crust runs to Juno.', [when('timer.isRunning', come)], follow('t_juno', 26), once),
  rule(
    'dog_goes',
    'And back to the cellar, which is what matters.',
    [not('timer.isRunning', come), chapter('<=', 2), quiet()],
    follow('t_dog_place', 4),
    once,
  ),
  rule(
    'dog_down',
    'Down the steps, as soon as the flaps are open.',
    [chapter('>=', 3), chapter('<=', 6), when('look.is', { who: any('t_hatch'), look: 'k_hatch_open' })],
    follow('t_hatch', 4),
    once,
  ),
  rule(
    'dog_gone',
    'Gone.',
    [chapter('>=', 3), chapter('<=', 6), when('copy.isNear', { a: DOG, distance: 14, b: any('t_hatch') })],
    [act('copy.remove', { who: DOG })],
  ),
  rule(
    'dog_petted',
    'Crust likes to be talked to.',
    [called('dog')],
    [
      act('copy.startTimer', { ...petted, seconds: 2.4 }),
      act('effect.burst', { preset: 'stars', at: DOG }),
      act('juice.play', { who: DOG }, { preset: 'jump', strength: 2, parts: { sound: null } }),
    ],
    once,
  ),
  rule('dog_runs', 'Running.', [when('copy.isMoving', { who: DOG })], [show('dog_run', 'dog')]),
  rule(
    'dog_sits',
    'Sitting.',
    [not('copy.isMoving', { who: DOG }), not('copy.timerIsRunning', petted), chapter('<=', 6)],
    [show('dog_sit', 'dog')],
  ),
  rule(
    'dog_happy',
    'Being told that Crust is good.',
    [not('copy.isMoving', { who: DOG }), when('copy.timerIsRunning', petted)],
    [show('dog_happy', 'dog')],
  ),
])

const farFromJuno = (who: string) => not('copy.isNear', { a: any(who), distance: 100, b: JUNO })
const look = (who: string, seconds: number, direction: string, note: string) =>
  rule(
    `habit_${who}`,
    note,
    [when('copy.every', { seconds, who: any(`t_${who}`) }), farFromJuno(`t_${who}`), chapter('!=', 6)],
    [act('copy.turn', { who: any(`t_${who}`), direction: f(direction) })],
  )
const habits = section('habits', 'What people do when nobody talks to them', [
  look(
    'orla',
    3.4,
    'if(random(0, 1) < 0.6, 90, 0)',
    'Orla looks towards the river. And at the bell. And at the river.',
  ),
  look('pip', 1.9, '90 * randomWhole(0, 2)', 'Pip cannot sit still.'),
  look('dot', 5, 'if(random(0, 1) < 0.7, 180, 90)', 'Dot looks into the well, and then thinks about it.'),
  look('wilf', 4.2, 'if(random(0, 1) < 0.7, 90, 0)', 'Wilf keeps an eye on the river that is not there.'),
  look(
    'bram',
    2.8,
    '90 * randomWhole(0, 2)',
    'Bram looks out for thieves in every direction but the right one.',
  ),
  rule(
    'hens',
    'The hens would rather be asked first.',
    [when('copy.isNear', { a: any('t_hen'), distance: 34, b: JUNO })],
    [
      act('juice.play', { who: any('t_hen') }, { preset: 'jump', strength: 4, parts: { sound: null } }),
      act('copy.changeProperty', {
        who: any('t_hen'),
        property: 'x',
        by: f('if([t_hen.x] > [t_juno.x], 7, -7)'),
      }),
      play(madeSound(pack, 'hen'), 45),
    ],
    once,
  ),
  rule(
    'greet',
    'Whoever Juno comes near looks up.',
    [when('copy.isNear', { a: any('g_turners'), distance: 78, b: JUNO })],
    [act('copy.pointAt', { who: any('g_turners'), target: JUNO })],
    once,
  ),
  rule(
    'lantern_shines',
    'The light of the lantern goes with Juno.',
    [],
    [property('lantern_light', 'x', '[t_juno.x]'), property('lantern_light', 'y', '[t_juno.y] - 8')],
  ),
  rule(
    'village_zoom',
    'Close enough to see faces.',
    [when('scene.starts')],
    [act('camera.zoom', { zoom: 120, seconds: 0 })],
  ),
  rule(
    'who_is_who',
    'One look at the start: the one with the lantern is Juno, and Juno is you.',
    [when('scene.starts'), chapter('=', 1), number('bram', '=', 0), number('arrive', '=', 'bakery')],
    [
      act('copy.show', { who: any('t_you') }),
      act('timer.start', { name: 'You', seconds: 4 }),
      act('timer.start', { name: 'Hold up', seconds: 0.5 }),
    ],
  ),
  rule(
    'hold_up',
    'Juno holds up the lantern,',
    [when('timer.finishes', { name: 'Hold up' }), quiet(), not('copy.isMoving', { who: JUNO })],
    [
      show('juno_swing', 'juno'),
      act('copy.startTimer', { who: JUNO, name: 'Busy', seconds: 0.3 }),
      act('copy.create', { thing: 't_glow', at: JUNO, ahead: 20, dy: -6 }),
      act('juice.play', { who: JUNO }, { preset: 'jump', strength: 3, parts: { sound: null } }),
    ],
  ),
  rule(
    'you_follows',
    'with a name overhead,',
    [when('timer.isRunning', { name: 'You' })],
    [property('you', 'x', '[t_juno.x]'), property('you', 'y', '[t_juno.y] - 54')],
  ),
  rule(
    'you_gone',
    'until it is plain.',
    [either([when('timer.finishes', { name: 'You' })], [when('speech.isOpen')])],
    [act('copy.hide', { who: any('t_you') })],
    once,
  ),
  rule(
    'shout_gone',
    'Bram stops shouting once Juno is there.',
    [either([number('bram', '>', 0)], [chapter('>', 1)], [when('speech.isOpen')])],
    [act('copy.hide', { who: any('t_shout') }), act('copy.hide', { who: any('t_shout_shade') })],
    once,
  ),
])

const light_ = (id: string, note: string, tests: Parameters<typeof rule>[2], to: string) =>
  rule(id, note, tests, [
    act('copy.setProperty', { who: any('t_window_light'), property: 'opacity', to: f(to) }),
  ])
const lights = section(
  'lights',
  'Dusk, night and windows',
  [
    ...tune('village', 'village'),
    rule(
      'night',
      'By the time Juno knows, it is night.',
      [when('scene.starts'), chapter('>=', 5), chapter('<=', 6)],
      [property('wash_dusk', 'opacity', 0), property('wash_night', 'opacity', 56)],
    ),
    light_(
      'windows',
      'At dusk the windows light up one after another.',
      [chapter('<=', 4)],
      'clamp(100 * ([scene.time] - [t_window_light.v_from]), 0, 100)',
    ),
    light_(
      'windows_night',
      'At night only a baker and a mayor are awake.',
      [chapter('>=', 5), chapter('<=', 6), not('timer.isRunning', ring)],
      'if([t_window_light.v_late], 100, 0)',
    ),
    light_(
      'windows_bell',
      'Until the bell rings.',
      [when('timer.isRunning', ring)],
      'if([t_window_light.v_late], 100, clamp(150 * (5.4 - timeLeft("Ringing") - [t_window_light.v_from] / 9), 0, 100))',
    ),
    rule(
      'fly_gone',
      'Those that have come along no longer sleep in the grass.',
      [
        when('scene.starts'),
        is(f('[t_firefly.v_index]'), '>', 0),
        is(f('[t_firefly.v_index]'), '<=', f('[v_flies]')),
      ],
      [act('copy.remove', { who: any('t_firefly') })],
    ),
    rule(
      'window_woken',
      'Swing the lantern under a dark window, and somebody puts a light on.',
      [
        when('copy.isNear', { a: any('t_window_light'), distance: 74, b: any('t_glow') }),
        is(f('[t_window_light.opacity]'), '<', 5),
        chapter('<=', 4),
      ],
      [
        act('value.set', { value: of('v_from', 't_window_light'), to: f('[scene.time] + 0.35') }),
        ...tell(
          f(
            'if([t_window_light.x] > 600, "Straw roof: “Is it morning?”", if([t_window_light.x] > 300, "Slate roof: “Some of us are asleep, Juno.”", "Green roof: “We are quite all right, thank you.”"))',
          ),
          2.8,
        ),
      ],
      once,
    ),
    rule(
      'river_near',
      'The river, from close by.',
      [
        when('copy.isNear', { a: JUNO, distance: 230, b: any('t_river_sound') }),
        either([chapter('<=', 4)], [chapter('=', 7)]),
      ],
      [show('rush', 'river_sound')],
    ),
    rule(
      'river_far',
      'From further away.',
      [
        not('copy.isNear', { a: JUNO, distance: 230, b: any('t_river_sound') }),
        either([chapter('<=', 4)], [chapter('=', 7)]),
      ],
      [show('murmur', 'river_sound')],
    ),
    rule(
      'river_loud',
      'And once one has heard it, it does not stop.',
      [chapter('>=', 5), chapter('<=', 6)],
      [show('roar', 'river_sound')],
    ),
  ],
  true,
)

const people = (...who: string[]) => who.map((id) => act('copy.remove', { who: any(`t_${id}`) }))
const day = section('day', 'The village by day, after the end', [
  comment('day', 'Whoever has seen a morning may walk round in it. Everybody has something new to say.'),
  rule(
    'day_not',
    'Until then Ansel is below.',
    [when('scene.starts'), chapter('<=', 6)],
    people('ansel', 'stool'),
  ),
  rule(
    'day_light',
    'No dusk, no lamps, and Crust asleep in the sun.',
    [when('scene.starts'), chapter('=', 7)],
    [
      property('wash_dusk', 'opacity', 0),
      ...['lantern_light', 'ground_light', 'lamp_light'].map((id) => property(id, 'opacity', 0)),
      ...people('window_light'),
      act('trait.off', { trait: 'chaser', who: DOG }),
      act('copy.moveTo', { who: DOG, x: 676, y: 508 }),
      show('dog_sleep', 'dog'),
    ],
    {
      rules: [
        rule(
          'day_orla',
          'In the second morning Orla is at the wheel.',
          [number('ending', '=', 2)],
          people('orla'),
        ),
        rule(
          'day_all',
          'In the third everybody is about.',
          [number('ending', '=', 3)],
          [act('copy.show', { who: any('t_neighbour') })],
        ),
        rule(
          'day_flies',
          'Fireflies sleep by day.',
          [is(f('[t_firefly.v_lit]'), '=', 0)],
          [act('copy.remove', { who: any('t_firefly') })],
        ),
      ],
    },
  ),
  ...([1, 2, 3] as const).map((ending) =>
    rule(
      `day_tune_${ending}`,
      'The music of that morning goes on.',
      [when('scene.starts'), chapter('=', 7), number('ending', '=', ending)],
      [
        act('music.play', { music: pack.music(`morning-${ending}`) }),
        ...tell(
          {
            1: 'Noon. Your arms would like a word.',
            2: 'Nobody has slept. Nobody says so.',
            3: 'There is still a queue. It has brought chairs.',
          }[ending],
          3.4,
        ),
      ],
    ),
  ),
  rule(
    'day_steps',
    'The steps lead back to the last choice.',
    [when('copy.touches', { a: JUNO, b: any('t_way') }), chapter('=', 7), quiet()],
    [
      ask(
        'bram',
        'Day',
        'One at a time down there. There’s a rota.',
        'The last choice again.',
        'Fair enough.',
      ),
    ],
  ),
  rule('day_again', 'Once more.', [answered('Day', 1)], lastChoice()),
  rule('day_enough', 'Or enough.', [answered('Day', 3)], [act('scene.go', { scene: 's_title' })]),
])

const ringing = section('ring', 'The bell, if Juno rings it', [
  rule(
    'rings',
    'Juno rings.',
    [answered('Pull', 1)],
    [
      set('ending', 3),
      act('music.stop'),
      act('timer.start', { ...ring, seconds: 5.4 }),
      act('timer.start', { name: 'Stay', seconds: 7 }),
      show('bell_ring', 'bell'),
    ],
  ),
  rule(
    'toll',
    'Over and over.',
    [when('timer.isRunning', ring)],
    [play(madeSound(pack, 'toll')), act('camera.shake', { strength: 1, seconds: 0.2 })],
    {
      pace: { kind: 'atMostEvery', seconds: 1.05 },
    },
  ),
  rule(
    'wake',
    'People come out, one after another.',
    [
      when('timer.isRunning', ring),
      is(f('5 - timeLeft("Ringing")'), '>', f('mod([t_neighbour.x], 7) * 0.55')),
    ],
    [
      act('copy.show', { who: any('t_neighbour') }),
      act('copy.pointAt', { who: any('g_turners'), target: any('t_bell') }),
    ],
    once,
  ),
  rule(
    'rung',
    'It is morning before anybody goes back to bed.',
    [when('timer.finishes', ring)],
    go('morning', ''),
  ),
])

const walking = section('escort', 'Orla walks with Juno', [
  rule(
    'orla_comes',
    'If the game is taken up here, Orla is beside Juno.',
    [when('scene.starts'), chapter('=', 6)],
    [act('copy.moveToCopy', { who: any('t_orla'), target: JUNO, ahead: 30 })],
  ),
  rule(
    'orla_light',
    'Juno can walk through Orla now: nobody is held up by somebody who comes along.',
    [chapter('=', 6), when('trait.isOn', { trait: 'solid', who: any('t_orla') })],
    [act('trait.off', { trait: 'solid', who: any('t_orla') })],
  ),
  ...trail('orla', 'Orla', () => [chapter('=', 6)]),
  rule(
    'orla_walks',
    'Orla walks.',
    [chapter('=', 6), quiet(), is(f(lag('orla')), '>', 3)],
    [show('orla_walk', 'orla')],
  ),
  rule(
    'orla_stands',
    'Orla stands.',
    [chapter('=', 6), is(f(lag('orla')), '<=', 3)],
    [show('orla_stand', 'orla')],
  ),
  rule('orla_stops', 'And to talk.', [chapter('=', 6), when('speech.isOpen')], [show('orla_stand', 'orla')]),
  rule(
    'top_stair',
    'At the top stair.',
    [
      when('copy.isNear', { a: JUNO, distance: 30, b: any('t_way') }),
      ...[chapter('=', 6), quiet(), number('ending', '!=', 2)],
      when('copy.isNear', { a: any('t_orla'), distance: 90, b: JUNO }),
    ],
    [
      set('ending', 2),
      act('timer.start', { name: 'Stay', seconds: 60 }),
      say('orla_found', 'This one. This is as far as I got.'),
      say('orla_found', '…It really is a very ordinary stair.'),
    ],
  ),
  rule(
    'next_stair',
    'And the next one.',
    [when('speech.finishes'), chapter('=', 6), number('ending', '=', 2)],
    [play(readySound(pack, 'door'), 50), ...go('morning', '')],
  ),
])

export const village: Scene = {
  ...flat('s_village', 'Low Sallow', WIDTH, HEIGHT),
  cameraStart: { x: 544, y: 364 },
  useSharedRules: true,
  layers: [
    layer('l_village_river', 'River'),
    layer('l_village_marks', 'On the ground'),
    layer('l_village_shade', 'Dusk on the ground', { fixed: true }),
    layer('l_village', 'Village'),
    layer('l_village_air', 'Dusk', { fixed: true }),
    layer('l_village_light', 'Light'),
    ...displayLayers('village'),
  ],
  copies: copies('village', list),
  rules: {
    items: [
      comment(
        'village',
        'The people first, then the steps, the dog and the light. The bell and the walk with Orla are two of the three endings.',
      ),
      comment(
        'ways_first',
        'These come before the talk: a rule that waits for silence must not run between two lines.',
      ),
      waysRules,
      ...villageTalk,
      dogRules,
      habits,
      lights,
      ringing,
      walking,
      day,
    ],
  },
}
const points = (...list: [number, number][]) => list.map(([x, y]) => ({ x, y }))
export const villagePaths: Path[] = [
  { id: 'h_down', name: 'Down the steps', points: points([0, 0], [8, -8], [8, -40]) },
]
