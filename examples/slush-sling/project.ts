// Slush Sling: two sellers of ice cream race for scoops, and sling slush at each other. For one player or two.
// The rules are here to be read by someone who makes a first game. Red and Blue are both Sellers, so nearly every rule
// is there once and works for both.
import { type CopyPlacement, newProject, type ProjectDoc, type Scene } from '@knockabout/model'
import {
  act,
  any,
  comment,
  each,
  f,
  is,
  made,
  not,
  of,
  once,
  openPack,
  rule,
  section,
  thing,
  trait,
  value,
  when,
  words,
} from '../shared/parts.ts'
import { juiceWith } from '../shared/ready-sounds.ts'

export const pack = openPack(import.meta.dirname)
const { look } = pack
const INK = '#2a1a22'
const CREAM = '#fff6e0'
const [RED, BLUE] = [1, 2]

const number = (id: string, name: string, start = 0) => ({ id, name, type: 'number' as const, start })

// ---- Things
const seller = (id: string, name: string, colour: string, side: number, player: string) =>
  thing(
    id,
    name,
    [look('Walk', `${colour}-walk`), look('Throw', `${colour}-throw`), look('Splat', `${colour}-splat`)],
    {
      groupValues: { v_side: side },
      traits: [
        trait('topDownMover', { controlledBy: player, topSpeed: 170 }),
        // The computer's legs. Off until there is only one player.
        ...(side === BLUE ? [trait('chaser', { target: 'g_scoops', speed: 70, range: 0 }, false)] : []),
      ],
    },
  )
const button = (id: string, label: string) => ({
  ...words(id, label, label, 140, 16, { height: 36, colour: INK }),
  ...{ kind: 'button' as const, looks: [look('Up', 'button-up', { id: `k_${id}` })] },
})
const inHand = { shape: { kind: 'none' as const } }

const things = [
  seller('t_red', 'Red', 'red', RED, 'player1'),
  seller('t_blue', 'Blue', 'blue', BLUE, 'player2'),
  thing('t_scoop', 'Scoop', [look('Pink', 'scoop')], { groupValues: { v_worth: 1 } }),
  thing('t_gold', 'Golden scoop', [look('Gold', 'scoop-gold')], { groupValues: { v_worth: 3 } }),
  thing(
    't_hand',
    'Scoop in the hand',
    [
      look('Pink', 'scoop', { id: 'k_hand_pink', ...inHand }),
      look('Gold', 'scoop-gold', { id: 'k_hand_gold', ...inHand }),
    ],
    {
      note: 'There is one for each seller. It is unseen while that seller carries nothing.',
      plural: 'Scoops in the hand',
      values: [number('v_hand_side', 'Side', RED)],
    },
  ),
  thing('t_spot', 'Spot', [look('Chalk', 'spot')], {
    note: 'Scoops come here. Move the Copies about, or add some.',
  }),
  thing('t_middle', 'Middle', [look('Chalk', 'middle')], { note: 'Golden scoops come here.' }),
  thing('t_red_stand', "Red's stand", [look('Still', 'stand-red')], { groupValues: { v_stand_side: RED } }),
  thing('t_blue_stand', "Blue's stand", [look('Still', 'stand-blue')], {
    groupValues: { v_stand_side: BLUE },
  }),
  thing('t_slush', 'Slush ball', [look('Still', 'pie')], {
    traits: [trait('projectile', { speed: 330, lifetime: 0.8 })],
    values: [number('v_slush_side', 'Side', RED)],
  }),
  thing('t_splat', 'Splat', [look('Still', 'splat')], {
    note: 'Fades away by itself.',
    traits: [trait('fades', { start: 'afterTime', after: 2, fadeOut: 1 })],
  }),
  thing('t_pigeon', 'Pigeon', [look('Fly', 'pigeon')], {
    traits: [trait('chaser', { target: 'g_sellers', speed: 45, range: 0 })],
  }),
  thing('t_planter', 'Flower pot', [look('Still', 'planter')], {
    note: 'Only slush bursts on it. Sellers walk past.',
    traits: [trait('solid', { affects: 't_slush' })],
  }),
  thing('t_hedge', 'Hedge', [look('Still', 'hedge')], { traits: [trait('solid')] }),
  thing('t_plaza', 'Plaza', [look('Still', 'plaza')]),
  thing('t_title', 'Title picture', [look('Still', 'title')]),
  thing('t_panel', 'Panel', [look('Still', 'panel')]),
  thing('t_board', 'Score board', [look('Still', 'score-board')]),
  words('t_how', 'How to play', 'Bring ice cream to your own stand. Most scoops wins!', 450, 17, {
    colour: INK,
  }),
  words('t_keys', 'Keys', 'Red: arrow keys, and Space to sling.   Blue: W A S D, and F to sling.', 450, 13, {
    colour: INK,
  }),
  button('t_one', 'One player'),
  button('t_two', 'Two players'),
  words('t_red_name', "Red's name", 'Red', 90, 17, { colour: CREAM }),
  words('t_blue_name', "Blue's name", f('if([v_computer], "Computer", "Blue")'), 90, 17, { colour: CREAM }),
  words('t_red_score', "Red's score", f('[t_red.v_score]'), 46, 20, { colour: INK }),
  words('t_blue_score', "Blue's score", f('[t_blue.v_score]'), 46, 20, { colour: INK }),
  words('t_clock', 'Clock', f('ceil(timeLeft("Match"))'), 56, 20, { colour: INK }),
  words('t_message', 'Message', 'Bring ice cream to your own stand!', 600, 15, { colour: CREAM }),
]

// ---- Rules
const SELLERS = any('g_sellers')
const [RED_SELLER, BLUE_SELLER] = [any('t_red'), any('t_blue')]
const CARRYING = of('v_carrying', 'g_sellers')
const carries = (op: string, much: number) => is(f('[g_sellers.v_carrying]'), op, much)
const dizzy = { who: SELLERS, name: 'Dizzy' }
const computerPlays = () => when('value.isYes', { value: value('v_computer') })
const say = (text: string) => act('text.set', { who: any('t_message'), text })
const walk = () => [
  act('look.show', { look: 'k_red_walk', who: RED_SELLER }),
  act('look.show', { look: 'k_blue_walk', who: BLUE_SELLER }),
]
/** The arm goes back first. The slush leaves when "Sling" is over, and "Rest" keeps anyone from slinging all the time. */
const swing = (who: typeof SELLERS, look: string) => [
  act('copy.startTimer', { who, name: 'Sling', seconds: 0.2 }),
  act('copy.startTimer', { who, name: 'Rest', seconds: 1 }),
  act('look.show', { look, who }),
]
const isReady = (who: typeof SELLERS) => [
  not('copy.timerIsRunning', { who, name: 'Rest' }),
  not('copy.timerIsRunning', { who, name: 'Dizzy' }),
]
const timeUp = () => when('timer.finishes', { name: 'Match' })
const [RED_SCORE, BLUE_SCORE] = [f('[t_red.v_score]'), f('[t_blue.v_score]')]
const inAll = '[t_red.v_score] & " to " & [t_blue.v_score]'

const titleRules = [
  section('choose', 'How many players?', [
    rule(
      'one',
      'The computer plays Blue.',
      [when('button.pressed', { who: any('t_one') })],
      [act('value.set', { value: value('v_computer'), to: true }), act('scene.go', { scene: 's_plaza' })],
    ),
    rule(
      'two',
      'A friend plays Blue.',
      [when('button.pressed', { who: any('t_two') })],
      [act('value.set', { value: value('v_computer'), to: false }), act('scene.go', { scene: 's_plaza' })],
    ),
  ]),
]
const plazaRules = [
  section('start', 'The start', [
    rule(
      'begin',
      'The clock starts. The pigeon comes later.',
      [when('scene.starts')],
      [
        act('timer.start', { name: 'Match', seconds: 90 }),
        act('timer.start', { name: 'Pigeon', seconds: 40 }),
      ],
    ),
    rule(
      'computer',
      'With one player, Blue walks by itself.',
      [when('scene.starts'), computerPlays()],
      [act('trait.on', { trait: 'chaser', who: BLUE_SELLER })],
    ),
  ]),
  section('ice', 'Ice cream', [
    comment('sellers', 'Red and Blue are both Sellers. A rule about Sellers works for each of them.'),
    rule('scoop', 'Every two seconds, look at each Spot.', [when('time.every', { seconds: 2 })], [], {
      ...each('t_spot'),
      rules: [
        rule(
          'scoop_here',
          'If it is empty, a scoop may come.',
          [
            not('copy.isTouching', { a: any('t_spot'), b: any('t_scoop') }),
            when('random.chance', { percent: 15 }),
          ],
          [act('copy.create', { thing: 't_scoop', at: any('t_spot') })],
        ),
      ],
    }),
    rule(
      'gold',
      'Now and then a golden one in the middle. It is worth 3.',
      [when('time.every', { seconds: 20 }), when('copy.noneLeft', { who: any('t_gold') })],
      [
        act('copy.create', { thing: 't_gold', at: any('t_middle') }),
        say('A golden scoop in the middle! It is worth 3.'),
      ],
    ),
    rule(
      'take',
      'A seller with empty hands takes the scoop.',
      [
        when('copy.isTouching', { a: SELLERS, b: any('g_scoops') }),
        carries('=', 0),
        not('copy.timerIsRunning', dizzy),
        when('pick.nearest', { which: 'nearest', who: any('g_scoops'), to: SELLERS }),
      ],
      [
        act(
          'value.set',
          { value: CARRYING, to: f('[g_scoops.v_worth]') },
          juiceWith(pack, 'pickup', 2, 'pick-up'),
        ),
        act('copy.remove', { who: any('g_scoops') }),
      ],
      once,
    ),
    rule(
      'sell',
      'At their own stand, it counts.',
      [
        when('copy.isTouching', { a: SELLERS, b: any('g_stands') }),
        is(f('[g_sellers.v_side]'), '=', f('[g_stands.v_stand_side]')),
        carries('>', 0),
      ],
      [
        act('value.add', { amount: f('[g_sellers.v_carrying]'), value: of('v_score', 'g_sellers') }),
        act('value.set', { value: CARRYING, to: 0 }),
        act('juice.play', { who: any('g_stands') }, juiceWith(pack, 'win', 2, 'pop', 80)),
      ],
      once,
    ),
  ]),
  section('hand', 'The scoop in the hand', [
    rule(
      'follow',
      'It goes where its seller goes.',
      [is(f('[t_hand.v_hand_side]'), '=', f('[g_sellers.v_side]'))],
      [
        act('copy.moveToCopy', { who: any('t_hand'), target: SELLERS, ahead: 15 }),
        act('copy.show', { who: any('t_hand') }),
        act('look.show', { look: 'k_hand_pink', who: any('t_hand') }),
      ],
      {
        rules: [
          rule(
            'empty',
            'Empty hands: it is not seen.',
            [carries('=', 0)],
            [act('copy.hide', { who: any('t_hand') })],
          ),
          rule(
            'golden',
            'A golden one looks golden.',
            [carries('=', 3)],
            [act('look.show', { look: 'k_hand_gold', who: any('t_hand') })],
          ),
        ],
      },
    ),
  ]),
  section('sling', 'Slinging slush', [
    rule(
      'red_sling',
      'Red swings an arm.',
      [when('input.pressed', { control: 'i_red_sling' }), ...isReady(RED_SELLER)],
      [...swing(RED_SELLER, 'k_red_throw')],
    ),
    rule(
      'blue_sling',
      'So does Blue, if a friend plays.',
      [
        when('input.pressed', { control: 'i_blue_sling' }),
        not('value.isYes', { value: value('v_computer') }),
        ...isReady(BLUE_SELLER),
      ],
      swing(BLUE_SELLER, 'k_blue_throw'),
    ),
    rule(
      'fly',
      'The slush flies the way the seller goes, and remembers whose it is.',
      [when('copy.timerFinishes', { who: SELLERS, name: 'Sling' }), not('copy.timerIsRunning', dizzy)],
      [
        act(
          'copy.create',
          { thing: 't_slush', at: SELLERS, ahead: 24 },
          juiceWith(pack, 'jump', 1, 'whoosh'),
        ),
        act('value.set', {
          value: { value: 'v_slush_side', of: made('t_slush') },
          to: f('[g_sellers.v_side]'),
        }),
        act('copy.launch', { who: made('t_slush'), direction: f('[g_sellers.facing]'), speed: 330 }),
        ...walk(),
      ],
    ),
    rule(
      'miss',
      'On a pot or a hedge it bursts.',
      [when('projectile.hitsSolid', { who: any('t_slush') })],
      [act('copy.create', { thing: 't_splat', at: any('t_slush') })],
    ),
    rule(
      'hit',
      'It hits the other seller: splat!',
      [
        when('copy.touches', { a: any('t_slush'), b: SELLERS }),
        is(f('[t_slush.v_slush_side]'), '!=', f('[g_sellers.v_side]')),
      ],
      [
        act('copy.remove', { who: any('t_slush') }),
        act('copy.startTimer', { ...dizzy, seconds: 1.5 }, juiceWith(pack, 'hit', 3, 'splash', 80)),
        act('look.show', { look: 'k_red_splat', who: RED_SELLER }),
        act('look.show', { look: 'k_blue_splat', who: BLUE_SELLER }),
        say('Splat! That scoop is gone.'),
      ],
    ),
  ]),
  section('dizzy', 'Dizzy sellers', [
    rule(
      'stop',
      'A dizzy seller cannot walk.',
      [when('copy.timerIsRunning', dizzy)],
      [
        act('trait.off', { trait: 'topDownMover', who: SELLERS }),
        act('trait.off', { trait: 'chaser', who: BLUE_SELLER }),
      ],
    ),
    rule(
      'drop',
      'And drops the ice cream.',
      [when('copy.timerIsRunning', dizzy), carries('>', 0)],
      [
        act('value.set', { value: CARRYING, to: 0 }),
        act('copy.create', { thing: 't_splat', at: SELLERS, dx: 14, dy: 14 }),
      ],
      once,
    ),
    rule(
      'better',
      'Better again.',
      [when('copy.timerFinishes', dizzy)],
      [act('trait.on', { trait: 'topDownMover', who: SELLERS }), ...walk()],
    ),
    rule(
      'computer_better',
      "The computer's legs work again too.",
      [when('copy.timerFinishes', { who: BLUE_SELLER, name: 'Dizzy' }), computerPlays()],
      [act('trait.on', { trait: 'chaser', who: BLUE_SELLER })],
    ),
  ]),
  section('legs', 'Legs', [
    rule(
      'legs_go',
      'Legs go while a seller goes.',
      [when('copy.isMoving', { who: SELLERS })],
      [act('look.speed', { who: SELLERS, speed: 100 })],
    ),
    rule(
      'legs_stop',
      'And stop when the seller stops.',
      [not('copy.isMoving', { who: SELLERS })],
      [act('look.speed', { who: SELLERS, speed: 0 })],
    ),
  ]),
  section('brain', 'What the computer thinks', [
    comment('brain', 'Blue has a Chaser. These rules only say what to chase. With two players it is off.'),
    rule(
      'want',
      'Empty hands: go for the nearest scoop.',
      [is(f('[t_blue.v_carrying]'), '=', 0)],
      [act('trait.set', { who: BLUE_SELLER, trait: 'chaser', setting: 'target', to: 'g_scoops' })],
    ),
    rule(
      'home',
      'Full hands: go home.',
      [is(f('[t_blue.v_carrying]'), '>', 0)],
      [act('trait.set', { who: BLUE_SELLER, trait: 'chaser', setting: 'target', to: 't_blue_stand' })],
    ),
    rule(
      'aim',
      'Every four seconds: if Red is near with a scoop, sling slush at Red.',
      [
        ...[when('time.every', { seconds: 4 }), computerPlays(), is(f('[t_red.v_carrying]'), '>', 0)],
        when('copy.isNear', { a: BLUE_SELLER, distance: 170, b: RED_SELLER }),
        ...isReady(BLUE_SELLER),
      ],
      swing(BLUE_SELLER, 'k_blue_throw'),
    ),
    rule(
      'turn',
      'While the arm goes back, turn to Red.',
      [...[computerPlays(), when('copy.timerIsRunning', { who: BLUE_SELLER, name: 'Sling' })]],
      [act('trait.set', { who: BLUE_SELLER, trait: 'chaser', setting: 'target', to: 't_red' })],
    ),
  ]),
  section('pigeon', 'The pigeon', [
    rule(
      'pigeon_comes',
      'It wants ice cream too.',
      [when('timer.finishes', { name: 'Pigeon' })],
      [
        act('copy.createAt', { thing: 't_pigeon', x: 320, y: 80, layer: 'l_front' }),
        say('A pigeon! It pecks whoever carries a scoop.'),
      ],
    ),
    rule(
      'peck',
      'A peck, and the scoop falls.',
      [...[when('copy.touches', { a: any('t_pigeon'), b: SELLERS }), carries('>', 0)]],
      [act('copy.startTimer', { ...dizzy, seconds: 0.5 }, juiceWith(pack, 'hit', 2, 'hit')), say('Peck!')],
    ),
  ]),
  section('end', 'The end', [
    rule(
      'red_wins',
      'Red has more.',
      [timeUp(), is(RED_SCORE, '>', BLUE_SCORE)],
      [act('game.end', { result: 'won', words: f(`"Red wins, " & ${inAll} & "!"`) })],
    ),
    rule(
      'computer_wins',
      'The computer has more.',
      [timeUp(), computerPlays(), is(BLUE_SCORE, '>', RED_SCORE)],
      [
        act('game.end', {
          result: 'lost',
          words: f('"The computer wins, " & [t_blue.v_score] & " to " & [t_red.v_score]'),
        }),
      ],
    ),
    rule(
      'blue_wins',
      'A friend has more.',
      [...[timeUp(), not('value.isYes', { value: value('v_computer') }), is(BLUE_SCORE, '>', RED_SCORE)]],
      [
        act('game.end', {
          result: 'won',
          words: f('"Blue wins, " & [t_blue.v_score] & " to " & [t_red.v_score] & "!"'),
        }),
      ],
    ),
    rule(
      'draw',
      'Nobody has more.',
      [timeUp(), is(RED_SCORE, '=', BLUE_SCORE)],
      [act('game.end', { result: 'neither', words: f(`"A draw, " & ${inAll} & "!"`) })],
    ),
  ]),
]

// ---- Scenes
const SPOTS = [
  ...([
    [180, 110],
    [180, 270],
    [250, 190],
    [320, 100],
  ] as const),
  ...([
    [320, 285],
    [390, 190],
    [460, 110],
    [460, 270],
  ] as const),
] as const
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
const control = (id: string, name: string, player: 1 | 2, role: string, key: string, gamepad: string[]) =>
  ({ id, name, player, role, keys: [key], gamepad }) as ProjectDoc['controls'][number]
const controls = (id: string, name: string, player: 1 | 2, keys: string[]) =>
  (['Left', 'Right', 'Up', 'Down', 'Sling'] as const).map((what, i) =>
    control(
      `i_${id}_${what.toLowerCase()}`,
      `${name}: ${what.toLowerCase()}`,
      player,
      what === 'Sling' ? 'action1' : what.toLowerCase(),
      keys[i] as string,
      what === 'Sling' ? ['south'] : [`dpad${what}`, `leftStick${what}`],
    ),
  )

export function makeProject(): ProjectDoc {
  made_ = 0
  return {
    ...newProject('p_slush_sling', 'Slush Sling'),
    ...{ author: 'Knockabout contributors', firstScene: 's_title', barColour: INK },
    scenes: [
      scene(
        's_title',
        'Title',
        [layer('l_title', 'Title')],
        [
          at('t_title', 'l_title', 320, 180),
          at('t_panel', 'l_title', 320, 279),
          at('t_how', 'l_title', 320, 270),
          at('t_keys', 'l_title', 320, 292),
          at('t_one', 'l_title', 240, 335),
          at('t_two', 'l_title', 400, 335),
        ],
        titleRules,
      ),
      scene(
        's_plaza',
        'Plaza',
        [
          layer('l_floor', 'Floor'),
          layer('l_ground', 'Sellers and ice cream'),
          layer('l_front', 'In front'),
          layer('l_display', 'Display', true),
        ],
        [
          at('t_plaza', 'l_floor', 320, 180),
          at('t_red_stand', 'l_ground', 44, 190),
          at('t_blue_stand', 'l_ground', 596, 190),
          ...[215, 425].flatMap((x) => [130, 250].map((y) => at('t_planter', 'l_ground', x, y))),
          ...SPOTS.map(([x, y]) => at('t_spot', 'l_floor', x, y)),
          at('t_middle', 'l_floor', 320, 190),
          ...[SPOTS[1], SPOTS[3], SPOTS[6]].map(([x, y]) => at('t_scoop', 'l_ground', x, y)),
          at('t_red', 'l_ground', 96, 190, { size: 130 }),
          at('t_blue', 'l_ground', 544, 190, { facing: 180, size: 130 }),
          at('t_hand', 'l_front', 101, 186, { visible: false, size: 90 }),
          at('t_hand', 'l_front', 561, 186, { visible: false, size: 90, values: { v_hand_side: BLUE } }),
          at('t_hedge', 'l_floor', 320, 52),
          at('t_hedge', 'l_front', 320, 326),
          at('t_board', 'l_display', 290, 22),
          at('t_red_name', 'l_display', 110, 22),
          at('t_red_score', 'l_display', 179, 21),
          at('t_clock', 'l_display', 305, 21),
          at('t_blue_score', 'l_display', 401, 21),
          at('t_blue_name', 'l_display', 472, 22),
          at('t_message', 'l_display', 320, 348),
        ],
        plazaRules,
      ),
    ],
    things,
    groups: [
      {
        ...{ id: 'g_sellers', name: 'Sellers', things: ['t_red', 't_blue'] },
        values: [number('v_side', 'Side', RED), number('v_score', 'Score'), number('v_carrying', 'Carrying')],
      },
      {
        id: 'g_stands',
        name: 'Stands',
        things: ['t_red_stand', 't_blue_stand'],
        values: [number('v_stand_side', 'Side', RED)],
      },
      {
        id: 'g_scoops',
        name: 'Scoops',
        things: ['t_scoop', 't_gold'],
        values: [number('v_worth', 'Worth', 1)],
      },
    ],
    values: [{ id: 'v_computer', name: 'The computer plays', type: 'yesNo', start: true }],
    controls: [
      ...controls('red', 'Red', 1, ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']),
      ...controls('blue', 'Blue', 2, ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyF']),
    ],
    assets: pack.assets,
  }
}
