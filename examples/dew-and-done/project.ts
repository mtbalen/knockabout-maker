// Dew & Done: Moss the frog carries dew from the barrel to every thirsty plant, before the sun is high.
// The rules are here to be read by someone who makes a first game seen from a corner. The garden is a floor of tiles
// with blocks on it. Walking and hopping are a trait of Moss's, and so no rule is about height but one.
import {
  type Block,
  type CopyPlacement,
  encodeCells,
  newProject,
  type ProjectDoc,
  type Scene,
  type Tileset,
} from '@knockabout/model'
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

// ---- Things
const plant = (id: string, name: string, picture: string, more = {}) =>
  thing(id, name, [look('Thirsty', `${picture}-thirsty`), look('Happy', `${picture}-happy`)], more)
const decoration = (id: string, name: string, plural?: string) =>
  thing(`t_${id}`, name, [look('Still', id)], plural === undefined ? {} : { plural })

const things = [
  thing('t_frog', 'Moss', [look('Sit', 'frog-sit'), look('Walk', 'frog-walk')], {
    plural: 'Mosses',
    traits: [
      trait('topDownMover', { topSpeed: 130, hopControl: 'i_hop', hopHeight: 44 }),
      trait('cameraTarget', { deadZoneWidth: 32, deadZoneHeight: 24, keepInside: false }),
    ],
    values: [{ id: 'v_dew', name: 'Has dew', type: 'yesNo', start: false }],
  }),
  thing('t_drop', 'Drop of dew', [look('Still', 'drop')], {
    plural: 'Drops of dew',
    note: 'It rides on the head of Moss.',
  }),
  thing('t_barrel', 'Barrel', [look('Still', 'barrel')], { traits: [trait('solid')] }),
  plant('t_flower', 'Pink flower', 'plant'),
  plant('t_mushroom', 'Mushroom', 'shroom'),
  thing(
    't_moon',
    'Moonflower',
    [look('Thirsty', 'moon-thirsty'), look('Half open', 'moon-half'), look('Happy', 'moon-done')],
    { note: 'It needs two drops.', groupValues: { v_needs: 2 } },
  ),
  thing('t_tortoise', 'Tortoise', [look('Walk', 'tortoise')], {
    note: 'Its path is on the Stage. It loves dew.',
    traits: [trait('pathFollower', { path: 'h_round', speed: 45, atEnd: 'loop' })],
  }),
  decoration('grass', 'Tuft of grass', 'Tufts of grass'),
  decoration('daisy', 'Daisy', 'Daisies'),
  thing('t_title', 'Title picture', [look('Still', 'title')]),
  thing('t_panel', 'Panel', [look('Still', 'panel')]),
  thing('t_board', 'Score board', [look('Still', 'score-board')]),
  words('t_how', 'How to play', 'Bring dew from the barrel to every thirsty plant.', 450, 17, {
    colour: INK,
  }),
  words('t_keys', 'Keys', 'Walk with the arrow keys. Hop with Space.', 450, 13, { colour: INK }),
  {
    ...words('t_start', 'Start', 'Start', 140, 16, { height: 36, colour: INK }),
    ...{ kind: 'button' as const, looks: [look('Up', 'button')] },
  },
  words('t_left_label', 'Label of the drops', 'Still needed', 104, 15, { colour: INK }),
  words('t_left', 'Drops still needed', f('total([g_plants.v_needs])'), 56, 20, { colour: INK }),
  words('t_clock_label', 'Label of the clock', 'Until noon', 100, 15, { colour: INK }),
  words('t_clock', 'Clock', f('ceil(timeLeft("Sun"))'), 56, 20, { colour: INK }),
  words('t_message', 'Message', 'Fetch a drop of dew from the barrel!', 600, 15),
]

// ---- Rules
const [FROG, DROP, PLANTS] = [any('t_frog'), any('t_drop'), any('g_plants')]
const DEW = of('v_dew', 't_frog')
const NEEDS = f('[g_plants.v_needs]')
const say = (text: string) => act('text.set', { who: any('t_message'), text })
const show = (thing: string, look: string) => act('look.show', { look: `k_${look}`, who: any(thing) })

const titleRules = [
  section('title', 'The title', [
    rule(
      'go',
      'Off to the garden.',
      [when('button.pressed', { who: any('t_start') })],
      [act('scene.go', { scene: 's_garden' })],
    ),
  ]),
]
const gardenRules = [
  section('begin', 'The start', [
    rule(
      'morning',
      'The sun is high in 90 seconds. No dew on that head yet.',
      [when('scene.starts')],
      [act('timer.start', { name: 'Sun', seconds: 90 }), act('copy.hide', { who: DROP })],
    ),
  ]),
  section('dew', 'Carrying dew', [
    rule(
      'take',
      'Touch the barrel, and you have a drop. One at a time.',
      [when('copy.isTouching', { a: FROG, b: any('t_barrel') }), not('value.isYes', { value: DEW })],
      [
        act('value.set', { value: DEW, to: true }, juiceWith(pack, 'pickup', 1, 'pick-up')),
        act('copy.show', { who: DROP }),
        say('Now to a thirsty plant. Hop onto stones with Space!'),
      ],
      once,
    ),
    rule(
      'ride',
      'The drop goes where Moss goes, and hops when Moss hops.',
      [when('value.isYes', { value: DEW })],
      [
        act('copy.moveToCopy', { who: DROP, target: FROG }),
        act('copy.setHeight', { who: DROP, height: f('[t_frog.height]'), seconds: 0 }),
      ],
    ),
    rule(
      'sip',
      'The tortoise drinks the dew. Walk round it, or hop over it!',
      [when('copy.touches', { a: any('t_tortoise'), b: FROG }), when('value.isYes', { value: DEW })],
      [
        act('value.set', { value: DEW, to: false }, juiceWith(pack, 'hit', 1, 'jump')),
        act('copy.hide', { who: DROP }),
        say('Slurp! The tortoise drank it. Hop over it next time.'),
      ],
    ),
  ]),
  section('plants', 'The plants', [
    comment(
      'needs',
      'Flowers, mushrooms and the Moonflower are in the Group Plants. Each one knows how many drops it needs.',
    ),
    rule(
      'water',
      'Touch a thirsty plant with dew, and it needs one drop less.',
      [
        when('copy.isTouching', { a: FROG, b: PLANTS }),
        when('value.isYes', { value: DEW }),
        is(NEEDS, '>', 0),
      ],
      [
        act('value.take', { amount: 1, value: of('v_needs', 'g_plants') }),
        act('value.set', { value: DEW, to: false }),
        act('copy.hide', { who: DROP }),
        act('juice.play', { who: PLANTS }, juiceWith(pack, 'win', 2, 'pop', 80)),
        say('Ahh! Back to the barrel for the next one.'),
      ],
      once,
    ),
    rule(
      'happy',
      'It needs nothing more: it is happy.',
      [is(NEEDS, '=', 0)],
      [show('t_flower', 'plant_happy'), show('t_mushroom', 'shroom_happy'), show('t_moon', 'moon_done')],
    ),
    rule(
      'half',
      'The Moonflower opens in two steps.',
      [is(f('[t_moon.v_needs]'), '=', 1)],
      [show('t_moon', 'moon_half')],
    ),
  ]),
  section('looks', 'How Moss looks', [
    rule(
      'walk',
      'Legs go while Moss goes.',
      [when('copy.isMoving', { who: FROG })],
      [show('t_frog', 'frog_walk')],
    ),
    rule(
      'sit',
      'And rest when Moss does.',
      [not('copy.isMoving', { who: FROG })],
      [show('t_frog', 'frog_sit')],
    ),
  ]),
  section('end', 'The end', [
    rule(
      'hurry',
      'Fifteen seconds left: say so.',
      [is(f('timeLeft("Sun")'), '<=', 15)],
      [say('Quick! It is getting hot.')],
      once,
    ),
    rule(
      'won',
      'Nobody is thirsty: you win.',
      [is(f('total([g_plants.v_needs])'), '=', 0)],
      [
        act('game.end', {
          result: 'won',
          words: f('"The garden is awake, with " & ceil(timeLeft("Sun")) & " seconds to spare!"'),
        }),
      ],
      once,
    ),
    rule(
      'lost',
      'Noon: the dew has dried up.',
      [when('timer.finishes', { name: 'Sun' })],
      [
        act('game.end', {
          result: 'lost',
          words: f('"The sun is high. Drops still needed: " & total([g_plants.v_needs])'),
        }),
      ],
    ),
  ]),
]

// ---- The garden, as a map
/**
 * # hedge, o stone, 2 two stones. A capital letter is the same thing on top of a stone: F flower, M Moonflower on two.
 * f flower, m mushroom, B barrel, P Moss, T tortoise, g grass, d daisy.
 */
const MAP = `
################
#f...g..m...g..#
#......d....M..#
#..F........o..#
#.....T........#
#g.............#
#.......B....f.#
#m...P....d....#
#....g.........#
#.g..........F.#
#.....F..f..g..#
#..f........m..#
#..d.........d.#
################`
  .trim()
  .split('\n')
const SQUARE = 32
const COLUMNS = MAP[0]?.length ?? 0
const squares = MAP.flatMap((line, row) => [...line].map((mark, column) => ({ mark, column, row })))
/** How many stones lie under it. */
const stones = (mark: string) => ({ o: 1, F: 1, M: 2 })[mark] ?? 0
const HEDGE = 1
const tileset = (id: string, name: string, picture: string, tileHeight: number, tiles: Tileset['tiles']) => ({
  ...{ id, name, image: pack.picture(picture), view: 'isometric' as const, tileWidth: 256, tileHeight },
  ...{ margin: 0, spacing: 0, density: 4, tiles },
})
const layer = (id: string, name: string, more: Partial<Scene['layers'][number]> = {}) => ({
  ...{ id, name, fixed: false, parallax: { x: 1, y: 1 }, opacity: 100, visible: true, ...more },
})
const tiles = (set: string, cells: number[], blocks: Block[] = []) => ({
  tiles: { tileset: set, columns: COLUMNS, rows: MAP.length, cells: encodeCells(cells), blocks },
})
let made_ = 0
const at = (thing: string, on: string, x: number, y: number, height = 0): CopyPlacement => ({
  ...{ id: `c_${++made_}`, thing, layer: on, x, y, ...(height ? { height } : {}) },
})
const MARKS: Record<string, string> = {
  ...{ f: 't_flower', F: 't_flower', m: 't_mushroom', M: 't_moon', B: 't_barrel' },
  ...{ P: 't_frog', T: 't_tortoise', g: 't_grass', d: 't_daisy' },
}
const inGarden = () =>
  squares.flatMap(({ mark, column, row }) => {
    const id = MARKS[mark]
    const [x, y] = [(column + 0.5) * SQUARE, (row + 0.5) * SQUARE]
    return id ? [at(id, 'l_garden', x, y, stones(mark) * SQUARE)] : []
  })
const control = (
  role: 'left' | 'right' | 'up' | 'down',
  name: string,
  keys: string[],
): ProjectDoc['controls'][number] =>
  ({
    ...{ id: `i_${role}`, name, player: 1, role, keys },
    gamepad: [`dpad${name}`, `leftStick${name}`],
  }) as ProjectDoc['controls'][number]

export function makeProject(): ProjectDoc {
  made_ = 0
  const blank = squares.map(() => 0)
  const pip = squares.find(({ mark }) => mark === 'P')
  return {
    ...newProject('p_dew_and_done', 'Dew & Done'),
    ...{ author: 'Knockabout contributors', firstScene: 's_title', barColour: INK },
    scenes: [
      {
        ...{ id: 's_title', name: 'Title', view: { kind: 'flat', tile: { width: 32, height: 32 } } },
        ...{ width: 640, height: 360, background: INK, cameraStart: { x: 320, y: 180 } },
        ...{ values: [], useSharedRules: false, rules: { items: titleRules } },
        layers: [layer('l_title', 'Title')],
        copies: [
          at('t_title', 'l_title', 320, 180),
          at('t_panel', 'l_title', 320, 285),
          at('t_how', 'l_title', 320, 276),
          at('t_keys', 'l_title', 320, 298),
          at('t_start', 'l_title', 320, 337),
        ],
      },
      {
        ...{ id: 's_garden', name: 'Garden', view: { kind: 'isometric', tile: { width: 32, height: 32 } } },
        ...{ width: COLUMNS * SQUARE, height: MAP.length * SQUARE, background: '#7dbb60' },
        cameraStart: { x: ((pip?.column ?? 0) + 0.5) * SQUARE, y: ((pip?.row ?? 0) + 0.5) * SQUARE },
        ...{ values: [], useSharedRules: false, fadeFor: ['t_frog'], rules: { items: gardenRules } },
        layers: [
          layer(
            'l_floor',
            'Floor',
            tiles(
              'u_floor',
              squares.map(({ column, row }) => 1 + ((column + row) % 2)),
            ),
          ),
          layer(
            'l_hedge',
            'Hedge',
            tiles(
              'u_hedge',
              blank,
              squares.flatMap(({ mark, column, row }) => (mark === '#' ? [[column, row, 0, HEDGE]] : [])),
            ),
          ),
          layer(
            'l_garden',
            'Stones and plants',
            tiles(
              'u_stone',
              blank,
              squares.flatMap(({ mark, column, row }) =>
                Array.from({ length: stones(mark) }, (_, i): Block => [column, row, i * SQUARE, 1]),
              ),
            ),
          ),
          layer('l_display', 'Display', { fixed: true }),
        ],
        copies: [
          ...inGarden(),
          at('t_drop', 'l_garden', 208, 240),
          at('t_board', 'l_display', 320, 180),
          at('t_left_label', 'l_display', 126, 22),
          at('t_left', 'l_display', 213, 21),
          at('t_clock_label', 'l_display', 362, 22),
          at('t_clock', 'l_display', 447, 21),
          at('t_message', 'l_display', 320, 348),
        ],
      },
    ],
    things,
    groups: [
      {
        ...{ id: 'g_plants', name: 'Plants', things: ['t_flower', 't_mushroom', 't_moon'] },
        values: [{ id: 'v_needs', name: 'Needs', type: 'number', start: 1 }],
      },
    ],
    controls: [
      control('left', 'Left', ['ArrowLeft', 'KeyA']),
      control('right', 'Right', ['ArrowRight', 'KeyD']),
      control('up', 'Up', ['ArrowUp', 'KeyW']),
      control('down', 'Down', ['ArrowDown', 'KeyS']),
      { id: 'i_hop', name: 'Hop', player: 1, role: 'action1', keys: ['Space', 'KeyX'], gamepad: ['south'] },
    ],
    paths: [
      {
        ...{ id: 'h_round', name: 'Round the barrel' },
        points: [
          { x: 0, y: 0 },
          { x: 192, y: 0 },
          { x: 192, y: 160 },
          { x: 0, y: 160 },
        ],
      },
    ],
    tilesets: [
      tileset('u_floor', 'Floor', 'tiles-floor', 128, [
        { shape: 'open', height: 0 },
        { shape: 'open', height: 0 },
      ]),
      // Too tall to hop onto.
      tileset('u_hedge', 'Hedge', 'hedge', 256, [{ shape: 'full', height: 64 }]),
      tileset('u_stone', 'Stone', 'stone', 256, [{ shape: 'full', height: SQUARE }]),
    ],
    assets: pack.assets,
  }
}
