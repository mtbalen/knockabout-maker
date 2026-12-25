// Sock Sort: Bramble the cat carries socks to the basket with the same pattern, before the laundry truck leaves.
// The rules are here to be read by someone who makes a first game. All the socks are in one Group, and so are the
// baskets, so one rule sorts every colour.
import { type CopyPlacement, newProject, type ProjectDoc, type Scene } from '@knockabout/model'
import {
  act,
  any,
  comment,
  f,
  is,
  not,
  of,
  once,
  openPack,
  rule,
  section,
  thing,
  trait,
  when,
  words,
} from '../shared/parts.ts'
import { juiceWith } from '../shared/ready-sounds.ts'

export const pack = openPack(import.meta.dirname)
const { look } = pack
const INK = '#2a1a22'
const CREAM = '#fff6e0'
const COLOURS = { red: 1, teal: 2, gold: 3 }
type Colour = keyof typeof COLOURS

// ---- Things
const sock = (colour: Colour, name: string) =>
  thing(`t_${colour}`, name, [look('Wiggle', `sock-${colour}`)], {
    groupValues: { v_colour: COLOURS[colour] },
  })
const basket = (colour: Colour, name: string) =>
  thing(
    `t_${colour}_basket`,
    name,
    [
      look('Empty', `basket-${colour}`),
      look('Some', `basket-${colour}-half`),
      look('Full', `basket-${colour}-full`),
    ],
    { groupValues: { v_wants: COLOURS[colour] } },
  )
const solid = (id: string, name: string, picture: string) =>
  thing(id, name, [look('Still', picture)], { traits: [trait('solid')] })

const things = [
  thing(
    't_cat',
    'Bramble',
    [look('Walk', 'cat-walk'), look('Sit', 'cat-sit'), look('Sleepy', 'cat-sleepy')],
    {
      plural: 'Brambles',
      traits: [trait('topDownMover', { topSpeed: 170 })],
      values: [{ id: 'v_full', name: 'Carrying', type: 'yesNo', start: false }],
    },
  ),
  sock('red', 'Striped sock'),
  sock('teal', 'Dotted sock'),
  sock('gold', 'Zigzag sock'),
  thing('t_shy', 'Shy sock', [look('Shiver', 'sock-shy')], {
    note: 'A striped one. It runs away from the cat, but not fast.',
    traits: [trait('chaser', { target: 't_cat', mode: 'away', speed: 60, range: 90 })],
    groupValues: { v_colour: COLOURS.red },
  }),
  basket('red', 'Striped basket'),
  basket('teal', 'Dotted basket'),
  basket('gold', 'Zigzag basket'),
  thing('t_yarn', 'Ball of wool', [look('Roll', 'yarn')], {
    plural: 'Balls of wool',
    traits: [trait('bouncer', { speed: 90, startAngle: 40 })],
  }),
  thing('t_vacuum', 'Vacuum cleaner', [look('Still', 'vacuum')], {
    note: 'Its path is on the Stage.',
    traits: [trait('pathFollower', { path: 'h_vacuum', speed: 50, turnToFace: true })],
  }),
  thing('t_sun', 'Sunny spot', [look('Still', 'sunny-spot')]),
  solid('t_washer', 'Washing machine', 'washer'),
  solid('t_hamper', 'Hamper', 'hamper'),
  solid('t_wall', 'Wall', 'wall'),
  solid('t_skirting', 'Skirting board', 'skirting'),
  solid('t_side', 'Side of the room', 'side'),
  thing('t_floor', 'Floor', [look('Still', 'floor')]),
  thing('t_title', 'Title picture', [look('Still', 'title')]),
  thing('t_panel', 'Panel', [look('Still', 'panel')]),
  thing('t_board', 'Score board', [look('Still', 'score-board')]),
  words('t_how', 'How to play', 'Carry each sock to the basket with the same pattern.', 450, 17, {
    colour: INK,
  }),
  words('t_keys', 'Keys', 'Walk with the arrow keys. You pick up a sock by touching it.', 450, 13, {
    colour: INK,
  }),
  {
    ...words('t_start', 'Start', 'Start', 140, 16, { height: 36, colour: INK }),
    ...{ kind: 'button' as const, looks: [look('Up', 'button')] },
  },
  words('t_left_label', 'Label of the socks', 'Socks to sort', 108, 15, { colour: INK }),
  words('t_left', 'Socks to sort', f('count([g_socks])'), 70, 20, { colour: INK }),
  words('t_clock_label', 'Label of the clock', 'Truck leaves in', 112, 14, { colour: INK }),
  words('t_clock', 'Clock', f('ceil(timeLeft("Truck"))'), 50, 20, { colour: INK }),
  words('t_message', 'Message', 'Take a sock to the basket with the same pattern!', 600, 15, {
    colour: CREAM,
  }),
]

// ---- Rules
const [CAT, SOCKS, BASKETS] = [any('t_cat'), any('g_socks'), any('g_baskets')]
const FULL = of('v_full', 't_cat')
const HELD = of('v_held', 'g_socks')
const FILLED = of('v_filled', 'g_baskets')
const oops = { who: CAT, name: 'Oops' }
const say = (text: string) => act('text.set', { who: any('t_message'), text })
const samePattern = (op: string) => is(f('[g_socks.v_colour]'), op, f('[g_baskets.v_wants]'))
const show = (which: string) =>
  Object.keys(COLOURS).map((colour) =>
    act('look.show', { look: `k_basket_${colour}_${which}`, who: any(`t_${colour}_basket`) }),
  )

const titleRules = [
  section('title', 'The title', [
    rule(
      'go',
      'Off to the laundry room.',
      [when('button.pressed', { who: any('t_start') })],
      [act('scene.go', { scene: 's_room' })],
    ),
  ]),
]
const roomRules = [
  section('begin', 'The start', [
    rule(
      'truck',
      'The truck leaves in 90 seconds.',
      [when('scene.starts')],
      [act('timer.start', { name: 'Truck', seconds: 90 })],
    ),
  ]),
  section('carry', 'Carrying a sock', [
    comment('socks', 'All the socks are in the Group Socks. A rule about Socks works for every colour.'),
    rule(
      'take',
      'Touch a sock with empty paws, and you have it.',
      [
        when('copy.isTouching', { a: CAT, b: SOCKS }),
        not('value.isYes', { value: FULL }),
        not('copy.timerIsRunning', oops),
        when('pick.nearest', { which: 'nearest', who: SOCKS, to: CAT }),
      ],
      [
        act('value.set', { value: HELD, to: true }, juiceWith(pack, 'pickup', 1, 'pick-up')),
        act('value.set', { value: FULL, to: true }),
        act('trait.off', { trait: 'chaser', who: any('t_shy') }),
      ],
      once,
    ),
    rule(
      'follow',
      'It goes where Bramble goes.',
      [when('value.isYes', { value: HELD })],
      [act('copy.moveToCopy', { who: SOCKS, target: CAT, ahead: 24 })],
      {
        rules: [
          rule(
            'low',
            'On the way up, hold it lower, or it hides those ears.',
            [is(f('[t_cat.facing]'), '=', 270)],
            [act('copy.moveToCopy', { who: SOCKS, target: CAT, ahead: -10 })],
          ),
        ],
      },
    ),
  ]),
  section('baskets', 'The baskets', [
    rule(
      'right',
      'The same pattern: in it goes!',
      [
        when('copy.isTouching', { a: CAT, b: BASKETS }),
        when('value.isYes', { value: HELD }),
        samePattern('='),
      ],
      [
        act('value.add', { amount: 1, value: FILLED }),
        act('copy.remove', { who: SOCKS }),
        act('value.set', { value: FULL, to: false }),
        act('juice.play', { who: BASKETS }, juiceWith(pack, 'win', 2, 'pop', 80)),
      ],
      once,
    ),
    rule(
      'wrong',
      'Another pattern: the basket shakes, and Bramble keeps the sock.',
      [when('copy.touches', { a: CAT, b: BASKETS }), when('value.isYes', { value: HELD }), samePattern('!=')],
      [
        act('juice.play', { who: BASKETS }, juiceWith(pack, 'hit', 1, 'hit')),
        say('Not that one. Look for the same pattern.'),
      ],
    ),
    rule(
      'some',
      'Two socks in a basket: you see them.',
      [is(f('[g_baskets.v_filled]'), '>=', 2)],
      show('half'),
    ),
    rule('many', 'Four: it is full.', [is(f('[g_baskets.v_filled]'), '>=', 4)], show('full')),
  ]),
  section('trouble', 'Things in the way', [
    rule(
      'bump',
      'The ball of wool knocks the sock out of your paws.',
      [when('copy.touches', { a: any('t_yarn'), b: CAT }), when('value.isYes', { value: HELD })],
      [
        act('value.set', { value: HELD, to: false }, juiceWith(pack, 'hit', 2, 'jump')),
        act('value.set', { value: FULL, to: false }),
        act('trait.on', { trait: 'chaser', who: any('t_shy') }),
        act('copy.startTimer', { ...oops, seconds: 0.7 }),
        say('Oops! Pick it up again.'),
      ],
    ),
    rule(
      'suck',
      'The vacuum cleaner swallows a sock. It comes out of the washing machine.',
      [when('copy.touches', { a: any('t_vacuum'), b: SOCKS }), not('value.isYes', { value: HELD })],
      [
        act(
          'copy.moveToCopy',
          { who: SOCKS, target: any('t_washer'), ahead: 45 },
          juiceWith(pack, 'jump', 1, 'whoosh'),
        ),
        say('Gulp! That sock is at the washing machine now.'),
      ],
    ),
    rule(
      'sun',
      'In the sun Bramble gets sleepy and slow.',
      [when('copy.touches', { a: CAT, b: any('t_sun') })],
      [
        act('trait.set', { who: CAT, trait: 'topDownMover', setting: 'topSpeed', to: 70 }),
        say('Mmm, warm. Walk on, Bramble!'),
      ],
    ),
    rule(
      'awake',
      'And out of it, quick again.',
      [when('copy.stopsTouching', { a: CAT, b: any('t_sun') })],
      [act('trait.set', { who: CAT, trait: 'topDownMover', setting: 'topSpeed', to: 170 })],
    ),
  ]),
  section('looks', 'How Bramble looks', [
    rule(
      'walk',
      'Legs go while Bramble goes.',
      [when('copy.isMoving', { who: CAT })],
      [act('look.show', { look: 'k_cat_walk', who: CAT })],
    ),
    rule(
      'sit',
      'Bramble sits when there is nothing to do.',
      [not('copy.isMoving', { who: CAT })],
      [act('look.show', { look: 'k_cat_sit', who: CAT })],
    ),
    rule(
      'nod',
      'And shuts both eyes in the sun.',
      [not('copy.isMoving', { who: CAT }), when('copy.isTouching', { a: CAT, b: any('t_sun') })],
      [act('look.show', { look: 'k_cat_sleepy', who: CAT })],
    ),
  ]),
  section('end', 'The end', [
    rule(
      'hurry',
      'Fifteen seconds left: say so.',
      [is(f('timeLeft("Truck")'), '<=', 15)],
      [say('Quick! The truck is about to leave.')],
      once,
    ),
    rule(
      'won',
      'No sock left: you win.',
      [when('copy.noneLeft', { who: SOCKS })],
      [
        act('game.end', {
          result: 'won',
          words: f('"All sorted, with " & ceil(timeLeft("Truck")) & " seconds to spare!"'),
        }),
      ],
      once,
    ),
    rule(
      'lost',
      'The truck leaves without the rest.',
      [when('timer.finishes', { name: 'Truck' })],
      [
        act('game.end', {
          result: 'lost',
          words: f('"The truck has gone. Socks left: " & count([g_socks])'),
        }),
      ],
    ),
  ]),
]

// ---- Scenes
const layer = (id: string, name: string, fixed = false) => ({
  ...{ id, name, fixed, parallax: { x: 1, y: 1 }, opacity: 100, visible: true },
})
let made_ = 0
const at = (thing: string, layer: string, x: number, y: number, more: Partial<CopyPlacement> = {}) => ({
  ...{ id: `c_${++made_}`, thing, layer, x, y, ...more },
})
const scene = (
  id: string,
  name: string,
  layers: Scene['layers'],
  copies: CopyPlacement[],
  items: Scene['rules']['items'],
) => ({
  ...{ id, name, view: { kind: 'flat' as const, tile: { width: 32, height: 32 } }, width: 640, height: 360 },
  ...{ background: INK, cameraStart: { x: 320, y: 180 }, layers, copies, values: [] },
  ...{ useSharedRules: false, rules: { items } },
})
const control = (role: string, name: string, keys: string[]) =>
  ({
    ...{ id: `i_${role}`, name, player: 1, role, keys },
    gamepad: [`dpad${name}`, `leftStick${name}`],
  }) as ProjectDoc['controls'][number]
/** Twelve socks, four for each basket. None lies where the sun or the first steps are. */
const SOCKS_AT: Record<string, [number, number][]> = {
  t_red: [
    [380, 205],
    [70, 235],
  ],
  t_shy: [
    [530, 180],
    [250, 285],
  ],
  t_teal: [
    [270, 175],
    [470, 250],
    [120, 300],
    [590, 235],
  ],
  t_gold: [
    [200, 250],
    [430, 175],
    [330, 290],
    [540, 290],
  ],
}

export function makeProject(): ProjectDoc {
  made_ = 0
  return {
    ...newProject('p_sock_sort', 'Sock Sort'),
    ...{ author: 'Knockabout contributors', firstScene: 's_title', barColour: INK },
    scenes: [
      scene(
        's_title',
        'Title',
        [layer('l_title', 'Title')],
        [
          at('t_title', 'l_title', 320, 180),
          at('t_panel', 'l_title', 320, 285),
          at('t_how', 'l_title', 320, 276),
          at('t_keys', 'l_title', 320, 298),
          at('t_start', 'l_title', 320, 337),
        ],
        titleRules,
      ),
      scene(
        's_room',
        'Laundry room',
        [
          ...[layer('l_floor', 'Floor'), layer('l_room', 'Room'), layer('l_socks', 'Socks')],
          layer('l_display', 'Display', true),
        ],
        [
          at('t_floor', 'l_floor', 320, 180),
          at('t_sun', 'l_floor', 160, 195),
          at('t_wall', 'l_floor', 320, 58),
          at('t_skirting', 'l_floor', 320, 331),
          at('t_side', 'l_floor', 4, 190),
          at('t_side', 'l_floor', 636, 190),
          at('t_washer', 'l_floor', 50, 96),
          at('t_hamper', 'l_floor', 594, 96),
          at('t_red_basket', 'l_floor', 190, 100),
          at('t_teal_basket', 'l_floor', 320, 100),
          at('t_gold_basket', 'l_floor', 450, 100),
          at('t_vacuum', 'l_room', 90, 268),
          at('t_cat', 'l_room', 320, 225),
          at('t_yarn', 'l_room', 500, 140),
          ...Object.entries(SOCKS_AT).flatMap(([id, places]) =>
            places.map(([x, y]) => at(id, 'l_socks', x, y)),
          ),
          at('t_board', 'l_display', 290, 22),
          at('t_left_label', 'l_display', 128, 22),
          at('t_left', 'l_display', 230, 21),
          at('t_clock_label', 'l_display', 410, 22),
          at('t_clock', 'l_display', 499, 21),
          at('t_message', 'l_display', 320, 348),
        ],
        roomRules,
      ),
    ],
    things,
    groups: [
      {
        ...{ id: 'g_socks', name: 'Socks', things: ['t_red', 't_teal', 't_gold', 't_shy'] },
        values: [
          { id: 'v_colour', name: 'Pattern', type: 'number', start: 1 },
          { id: 'v_held', name: 'Held', type: 'yesNo', start: false },
        ],
      },
      {
        ...{ id: 'g_baskets', name: 'Baskets', things: ['t_red_basket', 't_teal_basket', 't_gold_basket'] },
        values: [
          { id: 'v_wants', name: 'Wants pattern', type: 'number', start: 1 },
          { id: 'v_filled', name: 'Socks in it', type: 'number', start: 0 },
        ],
      },
    ],
    controls: [
      control('left', 'Left', ['ArrowLeft', 'KeyA']),
      control('right', 'Right', ['ArrowRight', 'KeyD']),
      control('up', 'Up', ['ArrowUp', 'KeyW']),
      control('down', 'Down', ['ArrowDown', 'KeyS']),
    ],
    paths: [
      {
        ...{ id: 'h_vacuum', name: 'Up and down the room' },
        points: [
          { x: 0, y: 0 },
          { x: 460, y: 0 },
        ],
      },
    ],
    assets: pack.assets,
  }
}
