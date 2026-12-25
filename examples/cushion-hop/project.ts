// Cushion Hop: Pip runs and jumps to the picnic with a tower of cushions. Each one makes the jump higher and the legs
// slower. For a first game seen from the side: gravity, planks, a camera that follows, and things to fall into.
// The cushions of the tower are the same Things that lay on the grass, so one rule makes the whole tower.
import { type CopyPlacement, newProject, type ProjectDoc, type Scene } from '@knockabout/model'
import {
  act,
  any,
  comment,
  f,
  is,
  made,
  not,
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
/** Where the grass is. */
const GRASS = 296
const TILE = 80
const WIDE = 3120

const number = (id: string, name: string, start = 0) => ({ id, name, type: 'number' as const, start })

// ---- Things
const still = (id: string, name: string, picture = id.slice(2)) => thing(id, name, [look('Still', picture)])
const things = [
  thing(
    't_pip',
    'Pip',
    [
      ...[look('Stand', 'pip-stand'), look('Walk', 'pip-walk')],
      ...[look('Jump', 'pip-jump'), look('Hurt', 'pip-hurt')],
    ],
    {
      traits: [
        trait('platformWalker', { controlledBy: 'player1', topSpeed: 170, jumpHeight: 72 }),
        trait('cameraTarget', { lookAhead: 60 }),
      ],
      values: [number('v_hearts', 'Hearts', 3), number('v_berries', 'Berries'), number('v_tower', 'Tower')],
    },
  ),
  thing('t_cushion', 'Cushion', [look('Still', 'cushion')], {
    note: 'Its Place is 0 on the grass, and 1, 2 or 3 in the tower on the head of Pip.',
    values: [number('v_place', 'Place')],
  }),
  thing('t_thrown', 'Thrown cushion', [look('Still', 'cushion', { id: 'k_thrown' })], {
    traits: [
      trait('projectile', { speed: 330, gravity: 700, lifetime: 0, removeOutside: false, turnToFace: false }),
    ],
  }),
  thing('t_puff', 'Puff', [look('Grumpy', 'puff'), look('Asleep', 'puff-asleep')], {
    note: 'It walks to and fro by itself, and turns at a fence or at the water.',
    traits: [trait('platformWalker', { controlledBy: 'patrol', topSpeed: 45 })],
  }),
  still('t_berry', 'Berry'),
  still('t_basket', 'Picnic basket'),
  still('t_flag', 'Flag'),
  thing('t_ground', 'Ground', [look('Still', 'ground')], { traits: [trait('solid')] }),
  thing('t_pond', 'Pond', [look('Waves', 'pond')]),
  thing('t_fence', 'Fence', [look('Still', 'fence')], { traits: [trait('solid')] }),
  thing('t_hay', 'Hay', [look('Still', 'hay')], { plural: 'Hay', traits: [trait('solid')] }),
  thing('t_plank', 'Plank', [look('Still', 'plank')], {
    note: 'Pip can jump through it from below.',
    traits: [trait('oneWayLedge')],
  }),
  thing('t_raft', 'Raft', [look('Still', 'raft')], {
    note: 'Its path is on the Stage.',
    traits: [trait('oneWayLedge'), trait('pathFollower', { path: 'h_raft', speed: 45, wait: 0.6 })],
  }),
  ...[still('t_tree', 'Tree'), still('t_bush', 'Bush'), still('t_cloud', 'Cloud')],
  ...[still('t_sky', 'Sky'), still('t_hills', 'Hills'), still('t_title', 'Title picture')],
  ...[still('t_panel', 'Panel'), still('t_board', 'Score board', 'score-board')],
  words('t_hint', 'Hint', 'Hint', 206, 13, { height: 34, colour: INK }),
  words('t_how', 'How to play', 'Bring Pip to the picnic basket!', 450, 17, { colour: INK }),
  words('t_keys', 'Keys', 'Arrow keys to walk and jump. X to throw a cushion.', 450, 13, { colour: INK }),
  {
    ...words('t_start', 'Start', 'Start', 140, 16, { height: 36, colour: INK }),
    ...{ kind: 'button' as const, looks: [look('Up', 'button')] },
  },
  words('t_hearts', 'Hearts', f('[t_pip.v_hearts]'), 54, 19, { colour: INK }),
  words('t_berries', 'Berries', f('[t_pip.v_berries] & " of 20"'), 118, 19, { colour: INK }),
  words('t_message', 'Message', 'To the picnic!', 600, 14, { colour: CREAM }),
]

// ---- Rules
const [PIP, CUSHION, THROWN, PUFF] = [any('t_pip'), any('t_cushion'), any('t_thrown'), any('t_puff')]
const HEARTS = { value: 'v_hearts', of: PIP }
const TOWER = { value: 'v_tower', of: PIP }
const PLACE = { value: 'v_place', of: CUSHION }
const safe = { who: PIP, name: 'Safe' }
const say = (text: string) => act('text.set', { who: any('t_message'), text })
const picture = (look: string) => act('look.show', { look, who: PIP })
const nearestFlag = (to: typeof PIP) => when('pick.nearest', { which: 'nearest', who: any('t_flag'), to })

const titleRules = [
  section('title', 'The title', [
    rule(
      'go',
      'Off to the picnic.',
      [when('button.pressed', { who: any('t_start') })],
      [act('scene.go', { scene: 's_meadow' })],
    ),
  ]),
]
const meadowRules = [
  section('tower', 'The tower of cushions', [
    rule(
      'take',
      'Touch a cushion on the grass, and it hops onto the tower. Three at most.',
      [
        when('copy.isTouching', { a: PIP, b: CUSHION }),
        is(f('[t_cushion.v_place]'), '=', 0),
        is(f('[t_pip.v_tower]'), '<', 3),
        when('pick.nearest', { which: 'nearest', who: CUSHION, to: PIP }),
      ],
      [
        act('value.add', { amount: 1, value: TOWER }, juiceWith(pack, 'pickup', 2, 'pop')),
        act('value.set', { value: PLACE, to: f('[t_pip.v_tower]') }),
        say('A cushion! The jump is higher now, and the legs are slower.'),
      ],
      once,
    ),
    rule(
      'ride',
      'Every cushion of the tower rides on the head of Pip.',
      [is(f('[t_cushion.v_place]'), '>', 0)],
      [
        act('copy.moveTo', {
          ...{ who: CUSHION, x: f('[t_pip.x]') },
          y: f('[t_pip.y] - 24 - 13 * [t_cushion.v_place]'),
        }),
      ],
    ),
    rule(
      'strong',
      'Each cushion: 24 higher, 20 slower.',
      [],
      [
        act('trait.set', {
          ...{ who: PIP, trait: 'platformWalker', setting: 'jumpHeight' },
          to: f('72 + 24 * [t_pip.v_tower]'),
        }),
        act('trait.set', {
          ...{ who: PIP, trait: 'platformWalker', setting: 'topSpeed' },
          to: f('170 - 20 * [t_pip.v_tower]'),
        }),
      ],
    ),
  ]),
  section('throw', 'Throwing one', [
    rule(
      'toss',
      'The top cushion flies the way Pip looks.',
      [
        when('input.pressed', { control: 'i_throw' }),
        is(f('[t_pip.v_tower]'), '>', 0),
        is(f('[t_cushion.v_place]'), '=', f('[t_pip.v_tower]')),
      ],
      [
        act('copy.remove', { who: CUSHION }),
        act('value.take', { amount: 1, value: TOWER }),
        act(
          'copy.create',
          { thing: 't_thrown', at: PIP, dy: -24, ahead: 14 },
          juiceWith(pack, 'jump', 1, 'whoosh'),
        ),
        act('copy.launch', { who: made('t_thrown'), direction: f('[t_pip.facing]'), speed: 330 }),
      ],
    ),
    rule(
      'sleep',
      'It hits a grumpy Puff: the Puff keeps it, and falls asleep.',
      [
        when('copy.touches', { a: THROWN, b: PUFF }),
        when('trait.isOn', { trait: 'platformWalker', who: PUFF }),
      ],
      [
        act('trait.off', { trait: 'platformWalker', who: PUFF }, juiceWith(pack, 'pickup', 3, 'pick-up')),
        act('look.show', { look: 'k_puff_asleep', who: PUFF }),
        act('copy.remove', { who: THROWN }),
        say('Sleep well, Puff!'),
      ],
    ),
    rule(
      'lands',
      'It lands: now it is a cushion on the grass again.',
      [when('projectile.hitsSolid', { who: THROWN })],
      [act('copy.createAt', { thing: 't_cushion', x: f('[t_thrown.x]'), y: GRASS, layer: 'l_meadow' })],
    ),
    rule(
      'wet',
      'It falls into the water: it comes back by the flag.',
      [is(f('[t_thrown.y]'), '>', 345), nearestFlag(THROWN)],
      [act('copy.remove', { who: THROWN }), act('copy.create', { thing: 't_cushion', at: any('t_flag') })],
      once,
    ),
  ]),
  section('trouble', 'Puffs and ponds', [
    rule(
      'ouch',
      'A grumpy Puff costs a heart. Then nothing hurts Pip for a moment.',
      [
        when('copy.isTouching', { a: PIP, b: PUFF }),
        when('trait.isOn', { trait: 'platformWalker', who: PUFF }),
        not('copy.timerIsRunning', safe),
      ],
      [
        act('value.take', { amount: 1, value: HEARTS }, juiceWith(pack, 'hit', 3, 'hit')),
        act('copy.startTimer', { ...safe, seconds: 1.5 }),
        act('platformWalker.jump', { who: PIP }),
        say('Ouch! Jump over a Puff, or throw a cushion at it with X.'),
      ],
      once,
    ),
    rule(
      'splash',
      'Into the water: a heart less, and back to the flag.',
      [is(f('[t_pip.y]'), '>', 350), nearestFlag(PIP)],
      [
        act('copy.moveToCopy', { who: PIP, target: any('t_flag') }),
        act('value.take', { amount: 1, value: HEARTS }, juiceWith(pack, 'hit', 2, 'splash')),
        act('copy.startTimer', { ...safe, seconds: 1.5 }),
        say('Splash! Back to the flag.'),
      ],
      once,
    ),
  ]),
  section('berries', 'Berries', [
    rule(
      'berry',
      'Pip takes a berry.',
      [when('copy.touches', { a: PIP, b: any('t_berry') })],
      [
        act(
          'value.add',
          { amount: 1, value: { value: 'v_berries', of: PIP } },
          juiceWith(pack, 'pickup', 1, 'pick-up', 40),
        ),
        act('copy.remove', { who: any('t_berry') }),
      ],
    ),
  ]),
  section('looks', 'How Pip looks', [
    comment('looks', 'Rules run from top to bottom, so the last one that fits wins.'),
    rule('stand', 'Pip stands.', [], [picture('k_pip_stand')]),
    rule('walk', 'Or walks.', [when('copy.isMoving', { who: PIP })], [picture('k_pip_walk')]),
    rule(
      'air',
      'Or is in the air.',
      [not('platformWalker.isOnGround', { who: PIP })],
      [picture('k_pip_jump')],
    ),
    rule('hurt', 'Or has just been hurt.', [when('copy.timerIsRunning', safe)], [picture('k_pip_hurt')]),
  ]),
  section('end', 'The end', [
    rule(
      'won',
      'At the basket: you win.',
      [when('copy.touches', { a: PIP, b: any('t_basket') })],
      [
        act('game.end', {
          ...{
            result: 'won',
            words: f('"Picnic time! You have " & [t_pip.v_berries] & " of the 20 berries."'),
          },
        }),
      ],
    ),
    rule(
      'lost',
      'No hearts left: you lose.',
      [is(f('[t_pip.v_hearts]'), '<=', 0)],
      [act('game.end', { result: 'lost', words: 'No hearts left. Poor Pip!' })],
      once,
    ),
  ]),
]

// ---- Scenes
let made_ = 0
const at = (thing: string, layer: string, x: number, y: number, more: Partial<CopyPlacement> = {}) => ({
  ...{ id: `c_${++made_}`, thing, layer, x, y, ...more },
})
const layer = (id: string, name: string, fixed = false, x = 1) => ({
  ...{ id, name, fixed, parallax: { x, y: 1 }, opacity: 100, visible: true },
})
const scene = (id: string, name: string, width: number) => ({
  ...{ id, name, view: { kind: 'flat' as const, tile: { width: 32, height: 32 } }, width, height: 360 },
  ...{ background: '#a9ddf5', cameraStart: { x: 320, y: 180 }, values: [], useSharedRules: false },
})
const control = (id: string, name: string, role: string, keys: string[], gamepad: string[]) =>
  ({ id: `i_${id}`, name, player: 1, role, keys, gamepad }) as ProjectDoc['controls'][number]

/** The tiles of the ground that are water: one pond to jump over, one with a raft. */
const WATER = [11, 22, 23, 24]
const on = (thing: string, places: [number, number][], layer = 'l_meadow') =>
  places.map(([x, y]) => at(thing, layer, x, y))
const onGrass = (thing: string, xs: number[], layer?: string) =>
  on(
    thing,
    xs.map((x) => [x, GRASS]),
    layer,
  )
const HINTS: [number, string][] = [
  [180, 'Walk with the arrow keys.\nJump with Up.'],
  [560, 'Cushions!\nEach one lifts your jump.'],
  [1090, 'A Puff! Jump over it,\nor throw a cushion with X.'],
  [1690, 'Wait for the raft.'],
  [2210, 'Hay! Take two cushions\nto jump over it.'],
]
/** Twenty. The high ones need a cushion or two. */
const BERRIES: [number, number][] = [
  [250, 270],
  [290, 270],
  [395, 215],
  [425, 215],
  [500, 270],
  [705, 180],
  [735, 180],
  [920, 210],
  [1010, 270],
  [1290, 215],
  [1320, 215],
  [1500, 270],
  [1560, 180],
  [1590, 180],
  [1880, 215],
  [2060, 270],
  [2285, 150],
  [2470, 150],
  [2640, 215],
  [2860, 270],
]

export function makeProject(): ProjectDoc {
  made_ = 0
  const tiles = Array.from({ length: WIDE / TILE }, (_, i) => i)
  return {
    ...newProject('p_cushion_hop', 'Cushion Hop'),
    ...{ author: 'Knockabout contributors', firstScene: 's_title', barColour: INK },
    scenes: [
      {
        ...scene('s_title', 'Title', 640),
        layers: [layer('l_title', 'Title')],
        copies: [
          at('t_title', 'l_title', 320, 180),
          at('t_panel', 'l_title', 320, 292),
          at('t_how', 'l_title', 320, 283),
          at('t_keys', 'l_title', 320, 305),
          at('t_start', 'l_title', 320, 340),
        ],
        rules: { items: titleRules },
      } satisfies Scene,
      {
        ...scene('s_meadow', 'Meadow', WIDE),
        layers: [
          layer('l_sky', 'Sky', true),
          layer('l_hills', 'Hills', false, 0.4),
          layer('l_back', 'Trees and clouds'),
          layer('l_meadow', 'Meadow'),
          layer('l_display', 'Display', true),
        ],
        copies: [
          at('t_sky', 'l_sky', 320, 180),
          ...[0, 640, 1280, 1920, 2560].map((x) => at('t_hills', 'l_hills', x, 330)),
          ...onGrass('t_tree', [60, 640, 1240, 1640, 2150, 2560, 2960], 'l_back'),
          ...onGrass('t_bush', [140, 470, 1000, 1540, 2070, 2760], 'l_back'),
          ...HINTS.map(([x]) => at('t_cloud', 'l_back', x, 92)),
          ...HINTS.map(([x, text]) => at('t_hint', 'l_back', x, text.includes('\n') ? 98 : 104, { text })),
          ...tiles.map((i) =>
            WATER.includes(i)
              ? at('t_pond', 'l_meadow', i * TILE, 307)
              : at('t_ground', 'l_meadow', i * TILE, GRASS),
          ),
          ...onGrass('t_flag', [840, 1720, 2300]),
          ...onGrass('t_fence', [350, 1150, 1420, 2570, 2900]),
          ...onGrass('t_hay', [2380]),
          ...on('t_plank', [
            ...([
              [410, 236],
              [720, 204],
              [1305, 236],
            ] as [number, number][]),
            ...([
              [1575, 204],
              [2285, 178],
              [2640, 236],
            ] as [number, number][]),
          ]),
          at('t_raft', 'l_meadow', 1806, GRASS),
          ...on('t_berry', BERRIES),
          ...onGrass('t_cushion', [590, 650, 1040, 1480, 2090, 2140, 2190]),
          ...onGrass('t_puff', [1290, 2700, 2820]),
          at('t_basket', 'l_meadow', 3040, GRASS),
          at('t_pip', 'l_meadow', 90, GRASS),
          at('t_board', 'l_display', 320, 180),
          at('t_hearts', 'l_display', 120, 21),
          at('t_berries', 'l_display', 292, 21),
          at('t_message', 'l_display', 320, 348),
        ],
        rules: { items: meadowRules },
      } satisfies Scene,
    ],
    things,
    controls: [
      control('left', 'Left', 'left', ['ArrowLeft', 'KeyA'], ['dpadLeft', 'leftStickLeft']),
      control('right', 'Right', 'right', ['ArrowRight', 'KeyD'], ['dpadRight', 'leftStickRight']),
      control('jump', 'Jump', 'action1', ['ArrowUp', 'KeyW', 'Space'], ['south']),
      control('throw', 'Throw', 'action2', ['KeyX', 'ShiftLeft'], ['west']),
    ],
    paths: [
      {
        ...{ id: 'h_raft', name: 'Over the pond' },
        points: [
          { x: 0, y: 0 },
          { x: 148, y: 0 },
        ],
      },
    ],
    assets: pack.assets,
  }
}
