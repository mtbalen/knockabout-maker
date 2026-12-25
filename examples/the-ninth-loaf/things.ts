// The Things of The Ninth Loaf, and short ways to put them in a scene.
import type { CopyPlacement, Layer, Look, Scene, Thing } from '@knockabout/model'
import { f, openPack, thing, trait, words } from '../shared/parts.ts'
import { madeSound } from './sounds.ts'

export const pack = openPack(import.meta.dirname)
const { look } = pack

export const VIEW = { width: 640, height: 360 }
const box = (w: number, h: number, up = 0): Partial<Look> => ({
  shape: { kind: 'box', x: -w / 2, y: -h - up, w, h },
})
const circle = (r: number): Partial<Look> => ({ shape: { kind: 'circle', x: 0, y: 0, r } })
const none: Partial<Look> = { shape: { kind: 'none' } }
/** It hangs on a wall, so many units above the foot of it. */
function hung(name: string, file: string, up: number, more: Partial<Look> = {}): Look {
  const drawn = look(name, file)
  return { ...drawn, anchor: { x: drawn.anchor.x, y: drawn.anchor.y + up }, ...more }
}
const number = (id: string, name: string, start = 0) => ({
  id: `v_${id}`,
  name,
  type: 'number' as const,
  start,
})
const text = (id: string, name: string) => ({ id: `v_${id}`, name, type: 'text' as const, start: '' })

const INK = '#2a1a22'
const CREAM = '#fff6e0'
/** Only Juno bumps into things. Crust, Orla and the Murks find their own way. */
const solid = { traits: [trait('solid', { affects: 't_juno' })] }
const steps = (distance: number, volume: number): Partial<Look> => ({
  sound: { sound: madeSound(pack, 'step'), volume, plays: { kind: 'everyDistance', distance } },
})
const river = (volume: number): Partial<Look> => ({
  sound: { sound: madeSound(pack, 'river'), volume, plays: { kind: 'steady' } },
})
const person = (id: string, name: string, more: Look[] = [], extra: Partial<Thing> = {}) =>
  thing(
    `t_${id}`,
    name,
    [look('Portrait', `${id}-portrait`, none), look('Stand', `${id}-stand`, circle(8)), ...more],
    {
      ...solid,
      ...extra,
    },
  )
const scenery = (id: string, name: string, file: string, shape: Partial<Look>, isSolid = true) =>
  thing(`t_${id}`, name, [look('Still', file, { id: `k_${id}`, ...shape })], isSolid ? solid : {})
const plain = (id: string, name: string, more: Partial<Look> = {}, extra: Partial<Thing> = {}, file = id) =>
  thing(
    `t_${id.replaceAll('-', '_')}`,
    name,
    [look('Still', file, { id: `k_${id.replaceAll('-', '_')}`, ...more })],
    extra,
  )
const button = (id: string, name: string, content: string): Thing => {
  const looks = [
    look('Up', 'button-up', { id: `k_${id}_up` }),
    look('Over', 'button-over', { id: `k_${id}_over` }),
  ]
  return { ...words(`t_${id}`, name, content, 200, 18, { height: 44, colour: INK }), kind: 'button', looks }
}

/** Where the river is, and nobody walks: left, top, width and height. The bridge is between the first two. */
export const BANKS = [
  [0, 428, 88, 112],
  [136, 428, 236, 108],
  [372, 432, 28, 108],
  [400, 444, 20, 96],
  [420, 462, 16, 78],
  [436, 484, 5, 92],
  [262, 536, 179, 20],
  [284, 556, 157, 28],
  [294, 584, 151, 120],
] as const
export const NEIGHBOURS = 8
export const things: Thing[] = [
  thing(
    't_juno',
    'Juno',
    [
      look('Portrait', 'juno-portrait', none),
      look('Stand', 'juno-stand', circle(8)),
      look('Walk', 'juno-walk', { ...circle(8), ...steps(30, 45) }),
      look('Run', 'juno-run', { ...circle(8), ...steps(38, 60) }),
      look('Swing', 'juno-swing', circle(8)),
      look('Lean', 'juno-lean', circle(8)),
    ],
    {
      traits: [
        trait('topDownMover', { topSpeed: 100, speedUp: 1500, slowDown: 1500 }),
        trait('cameraTarget', { deadZoneWidth: 40, deadZoneHeight: 30, smoothing: 0.12 }),
      ],
    },
  ),
  person('bram', 'Bram'),
  person('orla', 'Mayor Orla', [look('Walk', 'orla-walk', { ...circle(8), ...steps(26, 30) })], {
    traits: [trait('solid', { affects: 't_juno' })],
  }),
  person('pip', 'Pip', [look('Loaf', 'pip-loaf', circle(8)), look('Walk', 'pip-walk', circle(8))], {
    traits: [...solid.traits, trait('pathFollower', { path: 'h_pip', speed: 30, atEnd: 'stop' }, false)],
  }),
  person('ansel', 'Ansel', [look('Lean', 'ansel-lean', circle(8)), look('Sit', 'ansel-sit', circle(8))]),
  person('dot', 'Dot'),
  person('wilf', 'Wilf'),
  ...(
    [
      ['Orla, politely', 'orla', 'hiding', 'when Orla would rather not answer'],
      ['Orla', 'orla', 'found', 'once Orla tells the truth'],
      ['Bram, worried', 'bram', 'worried', 'when Bram is worried'],
      ['Bram, pleased', 'bram', 'pleased', 'when Bram is pleased'],
      ['Ansel, hopeful', 'ansel', 'hopeful', 'when something good happens to Ansel'],
      ['Ansel, gently', 'ansel', 'gentle', 'when Ansel is kind'],
      ['Pip, half asleep', 'pip', 'sleepy', 'when Pip says so'],
      ['Pip, wide awake', 'pip', 'beaming', 'when Pip is happy'],
    ] as const
  ).map(([name, who, mood, when]) =>
    thing(`t_${who}_${mood}`, name, [look('Portrait', `${who}-portrait-${mood}`, none)], {
      note: `Unseen. It lends its face and its name to the speech box ${when}.`,
    }),
  ),
  thing(
    't_neighbour',
    'Neighbour',
    Array.from({ length: NEIGHBOURS }, (_, i) =>
      look(`Kind ${i + 1}`, `neighbour-${i + 1}-stand`, circle(8)),
    ),
    { note: 'The Forty, as far as they fit on the screen.' },
  ),
  thing(
    't_dog',
    'Crust',
    [
      look('Portrait', 'dog-portrait', none),
      look('Sit', 'dog-sit', circle(7)),
      look('Run', 'dog-run', { ...circle(7), ...steps(22, 22) }),
      look('Sleep', 'dog-sleep', circle(7)),
      look('Happy', 'dog-happy', circle(7)),
    ],
    {
      plural: 'Crusts',
      traits: [
        trait('pathFollower', { path: 'h_lead', speed: 150, atEnd: 'stop' }, false),
        trait('chaser', { target: 't_dog_place', speed: 150, range: 0, stopWithin: 4 }, false),
      ],
    },
  ),
  thing(
    't_murk',
    'Murk',
    (['drift', 'awake', 'windup', 'dart', 'scared'] as const).map((mood) =>
      look(mood[0]!.toUpperCase() + mood.slice(1), `murk-${mood}`, {
        shape: { kind: 'circle', x: 0, y: -8, r: 13 },
      }),
    ),
    {
      note: 'It drifts along its path until somebody comes near. It cannot bear the light.',
      traits: [
        trait('pathFollower', { path: 'h_round', speed: 40, atEnd: 'loop' }),
        trait('chaser', { target: 't_juno', speed: 70, range: 0, stopWithin: 34 }, false),
      ],
      values: [
        { id: 'v_awake', name: 'Awake', type: 'yesNo', start: false },
        { ...number('murk_number', 'Number'), note: 'So that one that has gone out stays out.' },
      ],
    },
  ),
  thing(
    't_firefly',
    'Firefly',
    [look('Asleep', 'firefly-asleep', { id: 'k_firefly', ...circle(14) }), look('Lit', 'firefly-lit', none)],
    {
      plural: 'Fireflies',
      note: 'It sleeps in the grass until the lantern swings over it.',
      values: [number('lit', 'Lit'), number('phase', 'Phase'), number('index', 'Number')],
    },
  ),
  // The village.
  scenery('house_orla', 'House with a green roof', 'house-orla', box(124, 84)),
  scenery('house_open', 'The same, with its door open', 'house-orla-open', box(124, 84)),
  scenery('house_slate', 'House with a slate roof', 'house-slate', box(124, 84)),
  scenery('house_straw', 'House with a straw roof', 'house-straw', box(124, 84)),
  scenery('bakery', 'Bakery', 'bakery', box(132, 120)),
  scenery('well', 'Well', 'well', box(32, 20)),
  scenery('tree_a', 'Tree', 'tree-a', box(18, 12)),
  scenery('tree_b', 'Round tree', 'tree-b', box(18, 12)),
  scenery('fence', 'Fence', 'fence', box(32, 8)),
  scenery('barrel', 'Barrel', 'barrel', box(20, 14)),
  scenery('sack', 'Sack', 'sack', box(18, 12)),
  scenery('wheelbarrow', 'Wheelbarrow', 'wheelbarrow', box(28, 14)),
  scenery('lamp', 'Lamp post', 'lamp-post', box(10, 8)),
  scenery('table', 'Table', 'table', box(56, 24)),
  plain('ground-title', 'Ground of the title', none),
  plain('morning-board', 'Board for the rota', none),
  plain('ground-morning', 'Ground of the morning', none),
  scenery('tree_c', 'Pear tree', 'tree-c', box(20, 14)),
  scenery('tree_d', 'Bent apple tree', 'tree-d', box(20, 14)),
  plain('gutter', 'Gutter', none),
  plain('ground-west', 'Ground, west', none),
  plain('ground-east', 'Ground, east', none),
  ...[1, 2, 3, 4].map((part) => plain(`river-${part}`, `River, part ${part}`, none)),
  plain('bridge', 'Bridge', none),
  plain('reeds', 'Reeds', none),
  thing(
    't_bank',
    'Water’s edge',
    BANKS.map(([, , w, h], i) =>
      look(`Part ${i + 1}`, 'nothing', { id: `k_bank_${i + 1}`, shape: { kind: 'box', x: 0, y: 0, w, h } }),
    ),
    { ...solid, note: 'Unseen. It keeps Juno out of the river.' },
  ),
  ...(
    [
      ['old-tree', 'Old tree'],
      ['vegetable-patch', 'Vegetable patch'],
      ['washing-line', 'Washing line'],
      ['cart', 'Cart'],
      ['flower-bed', 'Flower bed'],
      ['sandbags', 'Sandbags'],
    ] as const
  ).map(([file, name]) => plain(file, name, {}, solid)),
  ...(
    [
      ['signpost', 'Signpost'],
      ['notice-board', 'Notice board'],
    ] as const
  ).map(([file, name]) =>
    thing(
      `t_${file.replace('-', '_')}`,
      name,
      [
        look('Portrait', `${file}-portrait`, none),
        look('Still', file, { id: `k_${file.replace('-', '_')}` }),
      ],
      solid,
    ),
  ),
  plain('hen', 'Hen', circle(8)),
  thing(
    't_river_sound',
    'Sound of the river',
    [
      look('Murmur', 'nothing', { id: 'k_murmur', ...none, ...river(16) }),
      look('Rush', 'nothing', { id: 'k_rush', ...none, ...river(42) }),
      look('Roar', 'nothing', { id: 'k_roar', ...none, ...river(95) }),
    ],
    { note: 'Unseen. The nearer Juno comes to the truth, the louder it is.' },
  ),
  thing(
    't_hatch',
    'Cellar steps',
    [look('Shut', 'hatch-shut', box(62, 26)), look('Open', 'hatch-open', box(62, 26))],
    solid,
  ),
  thing(
    't_bell',
    'Bell',
    [
      look('Portrait', 'bell-portrait', none),
      look('Still', 'bell-still', box(40, 10)),
      look('Ring', 'bell-ring', box(40, 10)),
    ],
    solid,
  ),
  thing(
    't_bin',
    'Flour bin',
    [
      look('Portrait', 'flour-bin-portrait', none),
      look('Still', 'flour-bin', box(24, 16)),
      look('Open', 'flour-bin-open', box(24, 16)),
    ],
    solid,
  ),
  // The cellar.
  plain('floor-undercroft', 'Floor of the Undercroft', none),
  plain('floor-room', 'Floor of the room', none),
  plain('ledge', 'Ledge', none),
  plain('ledge-books', 'Ledge with books', none),
  plain('socks', 'Socks', none),
  scenery('wall_b', 'Wall, older', 'wall-b', box(64, 64)),
  scenery('crates_b', 'Crates of bottles', 'crates-b', box(36, 22)),
  scenery('barrel_lying', 'Barrel on its side', 'barrel-lying', box(32, 18)),
  scenery('bucket', 'Bucket', 'bucket', box(12, 8)),
  scenery('wall', 'Wall', 'wall', box(64, 64)),
  scenery('wall_arched', 'Wall with an arch', 'wall-arched', box(64, 64)),
  scenery('wall_cracked', 'Cracked wall', 'wall-cracked', box(64, 64)),
  scenery('wall_side', 'Side wall', 'wall-side', box(20, 32)),
  scenery('wall_low', 'Near wall, cut away', 'wall-low', box(64, 16)),
  scenery('stairs', 'Stairs', 'stairs', box(40, 60)),
  thing(
    't_gate',
    'Iron gate',
    [
      look('Shut', 'gate-shut', box(64, 64)),
      look('Opening', 'gate-opening', box(64, 64)),
      look('Open', 'gate-open', box(64, 64)),
    ],
    solid,
  ),
  scenery('barrel_large', 'Large barrel', 'barrel-large', box(32, 24)),
  scenery('crates', 'Crates', 'crates', box(36, 24)),
  scenery('rubble', 'Rubble', 'rubble', box(32, 14)),
  plain('ladder', 'Ladder', none),
  scenery('shelf', 'Shelf', 'shelf', box(48, 10)),
  scenery('bed', 'Bed', 'bed', box(36, 56)),
  scenery('table_small', 'Small table', 'table-small', box(30, 18)),
  scenery('stool', 'Stool', 'stool', box(14, 10)),
  plain('candle', 'Candle', none),
  thing('t_torch', 'Torch', [hung('Still', 'torch', 26, { id: 'k_torch', ...none })]),
  scenery('sluice', 'Sluice gate', 'sluice', box(96, 14)),
  scenery('wheel', 'Wheel', 'wheel', box(44, 12)),
  thing('t_panel', 'Panel', [look('Portrait', 'panel-portrait', none), hung('Still', 'panel', 20, none)]),
  thing('t_rota', 'Rota', [look('Portrait', 'rota-portrait', none), hung('Still', 'rota', 12, none)]),
  plain('gear-loose', 'Loose gear', circle(28), {
    values: [text('gear', 'Number')],
    traits: [trait('fades', { fadeOut: 0.15 })],
  }),
  plain('bun', 'Bun', circle(13)),
  // Where one comes in and goes out.
  thing(
    't_reach',
    'Reach',
    [
      look('Person', 'nothing', { id: 'k_reach', shape: { kind: 'box', x: -17, y: -66, w: 34, h: 76 } }),
      look('Juno', 'nothing', { id: 'k_reach_juno', shape: { kind: 'box', x: -12, y: -36, w: 24, h: 40 } }),
    ],
    {
      note: 'Unseen, over everybody who can be talked to: a click on a face counts, not only one on the feet.',
      values: [number('reach', 'Number')],
    },
  ),
  thing('t_way', 'Way', [look('Still', 'nothing', { id: 'k_way', ...box(48, 16, -8) })], {
    note: 'Unseen, at every door. Whoever steps on it goes to its Where, and comes in at its Arrive.',
    values: [text('way_where', 'Where'), text('way_arrive', 'Arrive')],
  }),
  thing('t_marker', 'Marker', [look('Still', 'nothing', { id: 'k_marker', ...none })], {
    note: 'Unseen. Juno comes in at the one that Arrive names.',
    values: [text('place', 'Place')],
  }),
  // The puzzle.
  plain('puzzle-board', 'Board', none),
  plain('puzzle-gate', 'Gate on the board', none),
  ...[
    { id: 'small', name: 'Small gear', size: 1, r: 34 },
    { id: 'middle', name: 'Middle gear', size: 2, r: 40 },
    { id: 'large', name: 'Large gear', size: 3, r: 50 },
  ].map(({ id, name, size, r }) =>
    plain(`gear-${id}`, name, circle(r), {
      traits: [trait('draggable', { blockedBySolids: false })],
      groupValues: { v_size: size },
    }),
  ),
  thing('t_driver', 'Gear that drives', [look('Still', 'gear-iron-middle', { id: 'k_driver', ...none })]),
  thing('t_lifter', 'Gear that lifts', [look('Still', 'gear-iron-small', { id: 'k_lifter', ...none })]),
  plain('peg', 'Peg', circle(6), {
    values: [number('peg_size', 'Size', 1), number('peg_place', 'Place', 1)],
  }),
  // Light.
  plain('dark', 'Dark', none, { note: 'The dark all round the lantern. It goes where Juno goes.' }),
  thing('t_glow', 'Glow', [look('Still', 'glow', circle(32))], {
    note: 'What a swing of the lantern leaves behind for a moment.',
    traits: [trait('fades', { start: 'afterTime', after: 0.12, fadeOut: 0.28 })],
  }),
  plain('window-light', 'Light in a window', none, {
    values: [
      number('from', 'Lit after'),
      { id: 'v_late', name: 'Lit at night', type: 'yesNo', start: false },
    ],
  }),
  plain('lamp-light', 'Light of a lamp', none),
  plain('lantern-light', 'Light of the lantern', none, {
    note: 'On the ground round Juno in the village, and a little over them, so that nobody is lost in the dusk.',
  }),
  plain('ground-light', 'Light on the ground', none, {}, 'lantern-light'),
  plain('dog-eyes', 'Eyes of Crust', none),
  ...(['dusk', 'night', 'cold', 'gold', 'clear'] as const).map((id) =>
    plain(`wash-${id}`, `Air: ${id}`, none),
  ),
  plain('curtain', 'Curtain', none, {
    note: 'Black, over everything. It goes up when a scene starts and down when Juno leaves.',
  }),
  thing('t_dog_place', 'Crust’s place', [look('Still', 'nothing', { id: 'k_dog_place', ...none })], {
    note: 'Unseen. Where Crust waits.',
  }),
  plain('smoke', 'Smoke', none),
  thing('t_chimney', 'Chimney', [look('Still', 'nothing', { id: 'k_chimney', ...none })], {
    note: 'Unseen. Smoke comes out of it.',
  }),
  // On the screen.
  plain('goal-strip', 'Strip behind the goal', none),
  words('t_goal', 'Goal', '', 300, 20, { height: 28, colour: CREAM, align: 'left' }),
  plain('shade', 'Shade behind the message', none),
  plain('shout-shade', 'Shade behind the shout', none, {}, 'shade'),
  words('t_message', 'Message', '', 490, 20, { height: 28, colour: CREAM }),
  words('t_shout', 'Shout', 'Juno! Over here!', 160, 16, { height: 24, colour: CREAM }),
  words('t_you', 'Who is who', 'You: Juno', 120, 16, { height: 24, colour: CREAM }),
  plain('bubble', 'Bubble', none, { note: 'Hangs over whoever would hear Juno.' }),
  plain('heart', 'Heart', none, { values: [number('heart', 'Number', 1)] }),
  ...(['key', 'loaf', 'rota'] as const).map((id) =>
    plain(`icon-${id}`, `Icon: ${id}`, none, {
      groupValues: { v_from_chapter: id === 'loaf' ? 3 : id === 'rota' ? 5 : 2 },
    }),
  ),
  // Title and morning.
  plain('title-name', 'Name of the game', none),
  plain('title-fly', 'Firefly of the title', none, { values: [number('beat', 'Beat')] }, 'firefly-lit'),
  button('new', 'New game', 'New game'),
  button('continue', 'From the last door', 'From the last door'),
  button('choice', 'The last choice', 'The last choice'),
  button('round', 'Look round', 'Look round'),
  button('home', 'To the title', 'Enough for today'),
  words('t_line', 'Line of words', '', 600, 16, { height: 24, colour: CREAM }),
  words('t_big', 'Large words', '', 380, 26, { height: 40, colour: CREAM }),
  plain('end-card', 'Card at the end', none),
  ...(['coin', 'loaf'] as const).map((id) => plain(id, id === 'coin' ? 'Coin' : 'Loaf', none)),
  plain('notice-1', 'Notice', none),
  plain('notice-2', 'Second notice', none),
]

const of = (...names: string[]) => names.map((name) => `t_${name}`)
export const groups = [
  {
    ...{
      id: 'g_talkers',
      name: 'Talkers',
      things: of(
        'bram',
        'orla',
        'pip',
        'dot',
        'wilf',
        'dog',
        'bell',
        'bin',
        'panel',
        'rota',
        'ansel',
        'notice_board',
        'signpost',
      ),
    },
    values: [
      {
        ...number('yields', 'Yields'),
        note: 'Yes for Crust while a person stands as near: people come first.',
      },
      {
        id: 'v_called',
        name: 'Called',
        type: 'yesNo' as const,
        start: false,
        note: 'Yes in the step in which Juno talks to them.',
      },
      { ...number('number', 'Number'), note: 'Joins them to the Reach of the same number.' },
      { ...number('person', 'Person'), note: '1 for people. They nod while they talk; a bell does not.' },
      { ...number('talks', 'Talks'), note: 'How often Juno has talked to them since coming here.' },
    ],
  },
  {
    id: 'g_followers',
    name: 'Followers',
    things: of('orla', 'dog'),
    values: [
      {
        id: 'v_along',
        name: 'Along',
        type: 'yesNo' as const,
        start: false,
        note: 'Yes while Crust goes along with Juno.',
      },
      {
        id: 'v_joined',
        name: 'Joined',
        type: 'yesNo' as const,
        start: false,
        note: 'Yes once the steps below are filled in.',
      },
      ...[1, 2, 3, 4].flatMap((n) => [
        { ...number(`x${n}`, `Step ${n} across`), note: 'Where Juno has just been. Followers go there.' },
        number(`y${n}`, `Step ${n} down`),
      ]),
    ],
  },
  { id: 'g_turners', name: 'Turners', things: of('bram', 'orla', 'pip', 'dot', 'wilf'), values: [] },
  {
    id: 'g_gears',
    name: 'Gears',
    things: of('gear_small', 'gear_middle', 'gear_large'),
    values: [
      { ...number('home', 'Home'), note: 'Where it lies in the tray, across.' },
      { ...number('spot', 'Spot', 1), note: 'The peg it hovers over when it is moved with keys.' },
      { ...number('taken', 'Taken'), note: '1 after a press on it: the next press says where it goes.' },
      {
        id: 'v_hand',
        name: 'By hand',
        type: 'yesNo' as const,
        start: false,
        note: 'Yes if a pointer or a finger holds it, no if keys do.',
      },
      {
        id: 'v_put',
        name: 'Put',
        type: 'yesNo' as const,
        start: false,
        note: 'Yes in the step in which it is put down.',
      },
      { ...number('size', 'Size', 1) },
      number('fits', 'Fits'),
    ],
  },
  {
    id: 'g_icons',
    name: 'Icons',
    things: of('icon_key', 'icon_loaf', 'icon_rota'),
    values: [number('from_chapter', 'From chapter', 2)],
  },
  {
    ...{ id: 'g_morning', name: 'Morning things' },
    things: of(
      ...[
        'juno',
        'orla',
        'pip',
        'ansel',
        'dot',
        'wilf',
        'neighbour',
        'dog',
        'house_orla',
        'house_open',
        'lamp_light',
        'window_light',
      ],
      ...[
        'stool',
        'morning_board',
        'notice_1',
        'notice_2',
        'wash_cold',
        'wash_gold',
        'wash_clear',
        'loaf',
        'wheelbarrow',
      ],
    ),
    values: [
      { ...text('shows', 'Shows in'), start: '123', note: 'The endings in which it is there, such as 13.' },
    ],
  },
]

// ---- Placing
type Place = Omit<CopyPlacement, 'id'>
export const on =
  (layer: string) =>
  (thing: string, x: number, y: number, more: Partial<Place> = {}): Place => ({
    thing: `t_${thing}`,
    layer,
    x,
    y,
    ...more,
  })
/** Stands on the ground, so whoever is further south is in front. */
export const standing =
  (layer: string) =>
  (thing: string, x: number, y: number, more: Partial<Place> = {}): Place => ({
    thing: `t_${thing}`,
    layer,
    x,
    y,
    z: y,
    ...more,
  })
export const copies = (scene: string, list: Place[]): CopyPlacement[] =>
  list.map((copy, i) => ({ id: `c_${scene}_${i + 1}`, ...copy }))
export const layer = (id: string, name: string, more: Partial<Layer> = {}): Layer => ({
  ...{ id, name, fixed: false, parallax: { x: 1, y: 1 }, opacity: 100, visible: true, ...more },
})
export const flat = (
  id: string,
  name: string,
  width: number,
  height: number,
): Pick<Scene, 'id' | 'name' | 'view' | 'width' | 'height' | 'background' | 'cameraStart' | 'values'> => ({
  ...{
    id,
    name,
    view: { kind: 'flat', tile: { width: 32, height: 32 } },
    width,
    height,
    background: '#0b0a14',
  },
  ...{ cameraStart: { x: width / 2, y: height / 2 }, values: [] },
})
/** What every scene shows on the screen itself: the goal, what Juno carries, and the curtain. */
export function display(scene: string, more: Place[] = []): Place[] {
  const put = on(`l_${scene}_display`)
  return [
    put('goal_strip', -250, -34),
    put('goal', 164, -21),
    ...(['key', 'loaf', 'rota'] as const).map((id, i) =>
      put(`icon_${id}`, 278 + Math.min(i, 1) * 30, 21, { opacity: 0 }),
    ),
    put('shade', 320, 51, { opacity: 0 }),
    put('message', 320, 52, { visible: false }),
    ...more,
    on(`l_${scene}_curtain`)('curtain', 320, 180),
  ]
}
export const displayLayers = (scene: string) => [
  layer(`l_${scene}_display`, 'Display', { fixed: true }),
  layer(`l_${scene}_curtain`, 'Curtain', { fixed: true }),
]
export const formula = f

const PEOPLE = new Set(of('bram', 'orla', 'pip', 'dot', 'wilf', 'ansel'))
const talkers = groups.find(({ id }) => id === 'g_talkers')?.things ?? []
for (const thing of things) {
  const at = talkers.indexOf(thing.id)
  if (at >= 0)
    thing.groupValues = { ...thing.groupValues, v_number: at + 1, v_person: PEOPLE.has(thing.id) ? 1 : 0 }
}
