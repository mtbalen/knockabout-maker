// The grey box of Keep Them Honest (docs/spec/games/gridiron.md): one drive, from Knockabout's own rules. Everything
// here is data that the editor could have made. Nothing in the engine knows this game.
// Two plays, Power and Mesh, against two calls, Cover three and Stack the box. The numbers and the sums are those of
// prototypes/gridiron/play.mjs, so that the two can be compared.
import {
  type CopyPlacement,
  type Layer,
  newProject,
  type ProjectDoc,
  type Rule,
  type Scene,
  type Thing,
  type ValueDef,
} from '@knockabout/model'
import { bigGroups, bigScenes, bigThings, toThePicture } from './big.ts'
import {
  atTheLine,
  CLOCK_VALUES,
  clockLooks,
  clockThings,
  gettingSet,
  PLAY_CLOCK,
  playClockRules,
  REMEMBERED,
  timingRules,
  timingWord,
} from './clock.ts'
import {
  bluffs,
  CONTROL_VALUES,
  CONTROLS_REMEMBERED,
  controlRules,
  controls,
  controlThings,
  helpCopies,
  helpGroup,
  NUMBERS,
  PAD,
  stripCopies,
  tipRules,
  waits,
} from './controls.ts'
import { FOUL_SAID, foulRules } from './fouls.ts'
import { CLOCK, clockRules, matchScene, matchThings, onwards, quarterRules, tallyRules } from './match.ts'
import {
  act,
  add,
  assets,
  becomes,
  becomesAny,
  each,
  either,
  f,
  fieldTiles,
  flatLook,
  is,
  look,
  not,
  poses,
  rule,
  section,
  set,
  show,
  sound,
  thing,
  valueId,
  when,
  who,
  words,
} from './parts.ts'
import { LIVE_AT, liveRules, liveThings, READ_IT, sayLive } from './says.ts'
import { titleScene, titleThings } from './title.ts'

export interface Choices {
  /** 'person' plays; 'computer' does everything, for comparing with the simulation and for the film. */
  hands: 'person' | 'computer'
  /** Always this play and this call: 1 Power, 2 Mesh, 3 Stretch; 1 Cover three, 2 Stack the box, 3 Cover two. */
  /** Which side the person has. */
  side?: 'attack' | 'defence'
  play?: number
  call?: number
  /** Where to begin: for tests, and for a film of a kick. */
  from?: { line: number; down: number; toGo: number; choosing: 'plays' | 'fourth' | 'extra' }
  /** Begin with the title. Tests and pretend people begin with the first play. */
  title?: boolean
  camera?: 'wide, then in' | 'always wide' | 'always close'
}
const YARD = 11
const MIDDLE = 320
/** The end lines. Nobody runs into the crowd: they turn or stop this side of them. */
const TOP_END = 44
const BOTTOM_END = 44 + 120 * YARD
/** As far as a route goes: a yard and a half inside the end line at the top. */
const ROUTE_END = TOP_END + 1.5 * YARD
/** Where the marks are drawn: with the ball on our 35. */
const HOME = 44 + YARD * (110 - 35)
const at = (x: number, y: number) => ({ x: MIDDLE + x * YARD, y: HOME - y * YARD })

// ---- Things
const [INK, CREAM, GOLD, TEAL, RED] = ['#1c1626', '#fff6e0', '#f6cd62', '#0f3a4c', '#a23a35']
/** The numbers on the shirts, by place in the line-up: with the ball, then against it. */
const ON_SHIRTS = {
  l: [
    [9, 52, 63, 66, 71, 74, 87, 28, 11, 14, 81],
    [90, 92, 95, 97, 54, 55, 21, 22, 24, 33, 35],
  ],
  q: [
    [12, 54, 61, 64, 72, 76, 83, 32, 15, 18, 85],
    [92, 95, 97, 98, 52, 58, 21, 24, 26, 33, 40],
  ],
}
/** Clearly better at one thing, and to be known on the field by what they wear. Slots 20 and up have not the ball. */
const STARS = [
  { number: 28, shirt: 7, better: { strong: 88, quick: 68 } },
  { number: 81, shirt: 10, better: { quick: 90, skill: 82 } },
  { number: 52, shirt: 24, better: { strong: 90, skill: 78 } },
  { number: 24, shirt: 27, better: { skill: 90, sense: 90 } },
]
const SHIRTS = { l: ON_SHIRTS.l.flat(), q: ON_SHIRTS.q.flat() }
const value = (whose: string, name: string, start: ValueDef['start']): ValueDef => ({
  ...{ id: valueId(whose, name), name, start },
  type: typeof start === 'number' ? 'number' : typeof start === 'string' ? 'text' : 'yesNo',
})
const values = (whose: string, all: Record<string, ValueDef['start']>) =>
  Object.entries(all).map(([name, start]) => value(whose, name, start))
const mover: Thing['traits'] = [
  {
    ...{ type: 'topDownMover', on: true },
    settings: {
      controlledBy: 'rules',
      speedUp: 0,
      slowDown: 0,
      topSpeed: 90,
      turnToFace: false,
      keepInside: false,
    },
  },
]
const person = (id: string, name: string, sheet: string) =>
  thing(id, name, poses(sheet, id), { traits: mover })
const flies = (lifetime: number, gravity: number): Thing['traits'] => [
  {
    ...{ type: 'projectile', on: true },
    settings: {
      speed: 0,
      gravity,
      lifetime,
      onSolid: 'passThrough',
      removeOutside: false,
      turnToFace: false,
    },
  },
]
/** From the tag down to the feet, so that a press on the player counts too. Where two overlap, the nearer number counts. */
/** Wide enough for a thumb. Where two overlap, the nearer one counts. */
const presses = { kind: 'box', x: -24, y: -18, w: 48, h: 66 } as const
/** Numbers, or the buttons of a gamepad; open or covered; the play's first choice; and beyond the edge of the picture. */
const TAGS = ['1', '2', '3', '4', '5', 'south', 'west', 'north', 'east', 'right'].flatMap((key) =>
  ['open', 'covered'].flatMap((how) =>
    ['', '-first'].flatMap((first) => ['', '-away'].map((away) => `${key}-${how}${first}${away}`)),
  ),
)
const TAG_NAMES = [...new Set(TAGS.map((cell) => cell.replace(/^\d-/, '')))]
/** All five have the same names for what they show, so the Look of the first stands for that of each. */
/** The plays that are thrown. */
const PASSES = [2, 5, 8, 9]
const showTag = (name: string) =>
  show('T', `k_tag_1_${(TAGS.includes(name) ? name : `1-${name}`).replaceAll('-', '_')}`)
const tagLooks = (n: number) =>
  TAGS.filter((cell) => /^\D/.test(cell) || cell.startsWith(`${n}-`)).map((cell) =>
    flatLook('tags', cell.replace(/^\d-/, ''), presses, `tag_${n}_${cell}`, cell),
  )
const hidden = 'Seen in the editor only. Drag it to change the play.'

const RUN = { 'Is a run': true, Trusts: 0 }
const PASS = {
  ...RUN,
  'Is a run': false,
  'To hole': 0,
  'Hands off at': 9,
  Puller: -1,
  'Push back': -0.9,
  Uneven: 1,
  Rushed: 1,
}
/** In the order of their arrows: left, up, down, right. */
const PLAYS = [
  {
    ...{ id: 'power', name: 'Power', says: 'Up the middle, behind a lead.' },
    about: {
      ...{ Number: 1, Family: 1, Page: 1, ...RUN, 'To hole': 3.4, 'Hands off at': 0.6, Puller: 2 },
      ...{ 'Push back': -0.1, Uneven: 1.5, Rushed: 1.5, 'Drops back': 3.5 },
    },
  },
  {
    ...{ id: 'go_long', name: 'Go long', says: 'Far, over their heads.' },
    about: { Number: 5, Family: 5, Page: 1, ...PASS, Trusts: 0.7, 'Drops back': 8 },
  },
  {
    ...{ id: 'mesh', name: 'Mesh', says: 'Short: two of them cross over.' },
    about: { Number: 2, Family: 2, Page: 1, ...PASS, Trusts: 0.9, 'Drops back': 7 },
  },
  {
    ...{ id: 'stretch', name: 'Stretch', says: 'Wide, round the right end.' },
    about: {
      ...{ Number: 3, Family: 3, Page: 1, ...RUN, 'To hole': 8, 'Hands off at': 0.3, Puller: -1 },
      ...{ 'Push back': -0.6, Uneven: 2, Rushed: 1, 'Drops back': 5 },
    },
  },
  {
    ...{ id: 'counter', name: 'Counter', says: 'Starts right, goes left.' },
    about: {
      ...{ Number: 6, Family: 1, Page: 2, ...RUN, 'To hole': -3.3, 'Hands off at': 0.7, Puller: 4 },
      ...{ 'Push back': -0.1, Uneven: 1.7, Rushed: 1.6, 'Drops back': 3.5 },
    },
  },
  {
    ...{ id: 'corners', name: 'Corners', says: 'Long, to the corners.' },
    about: { Number: 9, Family: 5, Page: 2, ...PASS, Trusts: 0.7, 'Drops back': 7 },
  },
  {
    ...{ id: 'slants', name: 'Slants', says: 'Quick, across the middle.' },
    about: { Number: 8, Family: 2, Page: 2, ...PASS, Trusts: 0.8, 'Drops back': 6 },
  },
  {
    ...{ id: 'toss', name: 'Toss', says: 'Wide and fast, round the left.' },
    about: {
      ...{ Number: 7, Family: 3, Page: 2, ...RUN, 'To hole': -8.6, 'Hands off at': 0.3, Puller: -1 },
      ...{ 'Push back': -0.6, Uneven: 2, Rushed: 1, 'Drops back': 5 },
    },
  },
]
/** Each stops one kind of play, and has the same arrow as that kind: 4 is the line-up for a kick. */
const CALL_CARDS = [
  {
    id: 'stack',
    name: 'Stack the box',
    number: 2,
    draws: 'stack_the_box',
    stops: 1,
    says: 'Stops runs up the middle.',
  },
  {
    id: 'cover_three',
    name: 'Cover three',
    number: 1,
    draws: 'cover_three',
    stops: 5,
    says: 'Stops the long pass, far back.',
  },
  {
    id: 'cover_two',
    name: 'Cover two',
    number: 3,
    draws: 'cover_two',
    stops: 2,
    says: 'Stops the short pass, near.',
  },
  {
    ...{ id: 'rush_the_edges', name: 'Edge rush', number: 5, draws: 'rush_the_edges', stops: 3 },
    says: 'Stops runs round the end.',
  },
]
const ARROWS = ['←', '↑', '↓', '→']
const WAYS = ['left', 'up', 'down', 'right'] as const
const things: Thing[] = [
  // Lamplighters with the ball, Quarrymen against it; then the other way about.
  person('our_heavy', 'Our heavy', 'l-attack-heavy'),
  person('our_runner', 'Our runner', 'l-attack-runner'),
  person('our_thrower', 'Our thrower', 'l-attack-thrower'),
  person('their_heavy', 'Their heavy', 'q-defence-heavy'),
  person('their_runner', 'Their runner', 'q-defence-runner'),
  person('their_back', 'Their back', 'q-defence-thrower'),
  person('q_heavy', 'Quarrymen heavy, attacking', 'q-attack-heavy'),
  person('q_runner', 'Quarrymen runner, attacking', 'q-attack-runner'),
  person('q_thrower', 'Quarrymen thrower', 'q-attack-thrower'),
  person('l_heavy', 'Lamplighters heavy, defending', 'l-defence-heavy'),
  person('l_runner', 'Lamplighters runner, defending', 'l-defence-runner'),
  person('l_back', 'Lamplighters back, defending', 'l-defence-thrower'),
  thing(
    'number_l',
    'Lamplighters number',
    SHIRTS.l.map((n) => look('numbers', `${n}`, {}, 'number_l', `number-lamplighters-${n}`)),
  ),
  thing(
    'number_q',
    'Quarrymen number',
    SHIRTS.q.map((n) => look('numbers', `${n}`, {}, 'number_q', `number-quarrymen-${n}`)),
  ),
  {
    ...thing(
      'star',
      'What marks a star',
      STARS.flatMap(({ number }) =>
        ['Run', 'Carry', 'Get up'].map((pose) => look('stars', `${number} ${pose}`)),
      ),
    ),
    values: values('ST', { Shirt: 0 }),
  },
  thing(
    'official',
    'Official',
    ['Stand', 'Run', 'Touchdown', 'First down', 'Stopped'].map((name) => look('official', name)),
  ),
  thing('ball', 'Ball', [
    look('ball', 'Still', { fps: 0.01 }),
    look('ball', 'Turning', { fps: 12 }, 'ball', 'Still'),
    look('ball', 'Tumble'),
  ]),
  thing('ball_shadow', 'Ball shadow', [look('shadow-ball', 'Still', {}, 'ball_shadow')]),
  thing('landing', 'Landing', [look('landing')]),
  thing('our_shadow', 'Our shadow', [look('shadow', 'Still', {}, 'our_shadow')], {
    values: values('SA', { Whose: 0 }),
  }),
  thing('their_shadow', 'Their shadow', [look('shadow', 'Still', {}, 'their_shadow')], {
    values: values('SD', { Whose: 0 }),
  }),
  thing('ring', 'Ring', [flatLook('ring-gold')]),
  thing('pointer', 'Arrow over your head', [flatLook('pointer')]),
  thing('ring_ball', 'Who has the ball', [flatLook('ring-plain')]),
  thing('gap', 'Gap', [look('glow')], { values: values('G', { Aside: 0, Room: 0 }) }),
  // What a hit throws up. Each piece looks after itself, and is gone in half a second.
  ...[1, 2, 3, 4].map((n) =>
    thing(`turf_${n}`, `Turf ${n}`, [look(`turf-${n}`)], { traits: flies(0.55, 260) }),
  ),
  thing('burst', 'Burst', [look('burst')], { traits: flies(0.2, 0) }),
  // The scale for a kick.
  thing(
    'tick',
    'Mark on the scale',
    [
      flatLook('tick', 'Plain', undefined, 'tick'),
      { ...flatLook('tick-good', 'Good', undefined, 'tick-good') },
    ],
    {
      values: values('TI', { Aside: 0 }),
    },
  ),
  thing('needle', 'What swings', [flatLook('needle')]),
  thing('scrape', 'Scrape', [{ ...flatLook('slide'), fillFrom: 'left' as const }]),
  thing('marker', 'Plate for the yards', [flatLook('yards-plate', 'Still', undefined, 'marker')]),
  thing('flag', 'Flag of a foul', [flatLook('flag')]),
  words('marker_words', 'Yards gained', 90, 15),
  thing('line_ball', 'Line of scrimmage', [look('line-of-scrimmage')]),
  thing('line_gain', 'Line to gain', [look('line-to-gain')]),
  thing(
    'ways',
    'Where the receivers will run',
    PASSES.map((n) => flatLook(`ways-${n}`, `Play ${n}`)),
  ),
  // One for each who can catch it, and what throws to them. Four Things would do, but five may be on the field.
  ...NUMBERS.map((n) => ({
    ...thing(`tag_${n}`, `Tag ${n}`, tagLooks(n)),
    groupValues: { [valueId('T', 'Key')]: n },
  })),
  // The ground beyond the grass itself, which is a map of tiles.
  ...['lamplighters', 'quarrymen'].flatMap((side) => [
    thing(`end_${side}`, `End of the ${side}`, [look(`end-zone-${side}`)]),
    thing(`end_name_${side}`, `Name in the end of the ${side}`, [look(`end-name-${side}`)]),
    thing(`bench_${side}`, `Bench of the ${side}`, [look(`bench-${side}`)]),
  ]),
  ...[10, 20, 30, 40, 50].map((n) => thing(`yards_${n}`, `The ${n}`, [look(`yards-${n}`)])),
  thing('crowd_far', 'Crowd, far end', [look('crowd-far')]),
  thing('crowd_near', 'Crowd, near end', [look('crowd-near')]),
  thing('posts', 'Posts', [look('posts')]),
  thing('focus', 'Focus', [], {
    note: 'What the camera follows.',
    traits: [
      { type: 'cameraTarget', on: true, settings: { deadZoneWidth: 0, deadZoneHeight: 0, smoothing: 0.1 } },
    ],
  }),
  // A play is laid out on the grass, not typed: these marks are dragged about in the editor.
  thing('spot_attack', 'Place in our line-up', [flatLook('dot', 'Still', undefined, 'spot-attack')], {
    note: hidden,
    values: values('LA', {
      'For play': 1,
      'For slot': 0,
      Does: 'block',
      Tag: 0,
      Key: 0,
      'Ready at': 0,
      'Waits for': 0,
      Stops: false,
    }),
  }),
  thing('spot_defence', 'Place in their line-up', [flatLook('dot', 'Still', undefined, 'spot-defence')], {
    note: hidden,
    values: values('LD', {
      'For call': 1,
      'For slot': 0,
      Does: 'rush',
      'Marks slot': -1,
      'Across from': -1,
      Reach: 0,
      Deep: false,
    }),
  }),
  thing('route', 'Point on a route', [flatLook('dot', 'Still', undefined, 'route')], {
    note: hidden,
    values: values('R', { 'For play': 2, 'For slot': 0, Point: 1 }),
  }),
  thing('zone', 'Middle of a zone', [flatLook('dot', 'Still', undefined, 'zone')], {
    note: hidden,
    values: values('Z', { 'For call': 1, 'For slot': 0 }),
  }),
  // The cards. What makes a play itself is here. A family is a kind of play: 1 up the middle, 3 round the end, 2 short,
  // 5 long. The first page has one of each, the second another.
  ...PLAYS.map(({ id, name, about }) => card(id, name, about)),
  ...CALL_CARDS.map(({ id, name, number }) => callCard(id, name, number)),
  // On fourth down, and after a touchdown: what to do, before which play.
  { ...card('choice', 'Choice', {}), values: values('CH', { Number: 1 }) },
  words('choice_head', 'Top of a choice', 104, 12, { colour: INK }),
  words('choice_name', 'Name of a choice', 100, 16, { align: 'left', colour: INK }),
  words('choice_big', 'The chance of a choice', 100, 23, { align: 'left', colour: TEAL }),
  words('choice_arrow', 'The arrow of a choice', 30, 24, { colour: RED }),
  words('choice_says', 'What a choice means', 97, 10.6, { align: 'left', colour: INK, height: 88 }),
  // The calling screen.
  thing('paper_attack', 'Paper, attack', [look('paper-attack')]),
  thing('paper_defend', 'Paper, defend', [look('paper-defend')]),
  // While the ball changes hands: already the paper of those who come next.
  thing('turn_paper', 'Paper while the ball changes hands', [
    look('paper-attack', 'Ours', {}, 'turn_paper', 'Still'),
    look('paper-defend', 'Theirs', {}, 'turn_paper', 'Still'),
  ]),
  words('turn_says', 'Whose ball it is now', 500, 44, { colour: GOLD }),
  thing(
    'coach',
    'Coach',
    ['sure', 'thinking', 'worried', 'pleased'].map((mood) =>
      look(`coach-lamplighters-${mood}`, mood, {}, 'coach', 'Still'),
    ),
  ),
  thing('note', 'Note', [look('note')]),
  words('note_head', 'What the coach calls', 122, 14, { align: 'left', colour: RED }),
  words('note_words', 'What the coach says', 120, 14, { align: 'left', colour: INK, height: 78 }),
  words('title', 'Attack or defend', 130, 22, { align: 'left' }),
  ...['power', 'stretch'].map((name) => thing(`draws_${name}`, `Drawing of ${name}`, [look(`play-${name}`)])),
  ...['mesh', 'go-long', 'slants', 'corners', 'counter', 'toss'].map((name) =>
    thing(`draws_${name.replaceAll('-', '_')}`, `Drawing of ${name}`, [flatLook(`play-${name}`)]),
  ),
  ...['cover-three', 'cover-two', 'stack-the-box'].map((name) =>
    thing(`draws_${name.replaceAll('-', '_')}`, `Drawing of ${name.replaceAll('-', ' ')}`, [
      look(`call-${name}`),
    ]),
  ),
  thing('draws_rush_the_edges', 'Drawing of rush the edges', [flatLook('call-rush-the-edges')]),
  words('card_arrow', 'The arrow of a card', 30, 24, { colour: RED }),
  words('card_head', 'Top of a card', 104, 12, { colour: INK }),
  words('card_name', 'Name of a card', 105, 13, { align: 'left', colour: INK }),
  words('card_says', 'What a card says', 103, 12, { align: 'left', colour: INK, height: 34 }),
  words('card_seen', 'Over the bar of a card', 106, 12, { align: 'left', colour: TEAL }),
  thing('track', 'Track of a bar', [look('bar-track')]),
  thing(
    'bar',
    'Bar',
    [
      look('bar-fill', 'Usual', { fillFrom: 'left' }, 'bar', 'Still'),
      look('bar-fill-most', 'Most', { fillFrom: 'left' }, 'bar', 'Still'),
    ],
    { values: values('BAR', { 'For play': 1 }) },
  ),
  thing('board', 'Board', [look('board')]),
  thing('hint_band', 'Plate behind the hint', [flatLook('hint-plate')]),
  words('board_us', 'Our points', 140, 15, { align: 'left', colour: GOLD }),
  words('board_them', 'Their points', 140, 15, { align: 'left', colour: '#f0a08c' }),
  words('board_clock', 'Quarter and clock', 90, 15, { align: 'left', colour: GOLD }),
  words('board_words', 'Words on the board', 210, 15, { align: 'left' }),
  thing('banner', 'Banner', [
    look('banner-lamplighters', 'Ours', {}, 'banner', 'Still'),
    look('banner-quarrymen', 'Theirs', {}, 'banner', 'Still'),
  ]),
  words('banner_words', 'Words on the banner', 330, 22),
  words('hint', 'Hint', 490, 13),
  button('more', 'More plays', f('if($page = 1, "More plays", "First four")')),
  button(
    'again',
    'Next drive',
    f(
      'if($clock <= 0 and $quarter = 2, "Half-time", if($clock <= 0 and $quarter >= 4, "Time!", if($side = "attack", "Now stop them", "Our ball")))',
    ),
  ),
  button('watch', 'Play or watch', f('if($hands = "person", "Watch instead", "Play yourself")')),
  button('time_out', 'Time-out', 'Time-out'),
  button('clock_button', 'Play clock, on or off', f('if($clock_on, "Play clock: on", "Play clock: off")')),
  ...clockThings,
  ...liveThings,
  ...controlThings,
  button(
    'choose_camera',
    'Choose a camera',
    f(
      'if($camera = "wide, then in", "Wide, then in", if($camera = "always wide", "Always wide", "Always close"))',
    ),
  ),
]
function callCard(id: string, name: string, number: number): Thing {
  return { ...card(id, name, {}), groupValues: { [valueId('K', 'Number')]: number } }
}
function button(id: string, name: string, content: NonNullable<Thing['text']>['content']): Thing {
  // The words of a button, and what can be pressed, lie evenly about its position; so must its picture.
  const shape = { kind: 'box', x: -56, y: -14, w: 112, h: 28 } as const
  const anchor = { x: 56, y: 14 }
  const looks = ['normal', 'over', 'pressed'].map((state) =>
    look(`button-${state}`, state, { shape, anchor }, id, 'Still'),
  )
  return {
    ...thing(id, name, looks),
    kind: 'button',
    text: { content, size: 12.5, colour: CREAM, align: 'centre', width: 112, height: 26 },
  }
}
function card(id: string, name: string, about: Record<string, ValueDef['start']>): Thing {
  const shape = { kind: 'box', x: -55, y: -132, w: 110, h: 264 } as const
  const anchor = { x: 55, y: 132 }
  return {
    ...thing(id, name, [
      look('card', 'Plain', { shape, anchor }, id, 'Still'),
      look('card-pick', 'Gold', { shape, anchor }, id, 'Still'),
    ]),
    kind: 'button',
    text: { content: '', size: 12, colour: INK, align: 'centre', width: 110, height: 264 },
    groupValues: Object.fromEntries(Object.entries(about).map(([k, v]) => [valueId('C', k), v])),
  }
}

// ---- Rules
/** Space is "what the coach says", and not the button that the engine has lit up. */
const tapped = () => not('input.held', { control: 'i_one' })
const phase = (name: string) => is(`$phase = "${name}"`)
const moving = () =>
  either(
    [phase('back')],
    [phase('air')],
    [phase('run')],
    [phase('return')],
    [phase('kick')],
    [phase('loose')],
  )
const playing = () =>
  either([phase('back')], [phase('air')], [phase('run')], [phase('return')], [phase('loose')])
/** The one of them who caught our throw, or yours who caught theirs. */
const thief = () => is('D.slot = $thief')
const carrier = () => is('A.slot = $carrier')
const free = (side: 'A' | 'D' | 'P') => [
  is(`${side}.with = -1`),
  is(`${side}.down <= 0`),
  is(`${side}.lunges <= 0`),
]
const ours = () => is('$attacker = "person"')
/** The person has the other side: one defender, with the ring. */
const defends = () => is('$defender = "person"')
const mine = () => [defends(), is('D.slot = $mine')]
/** Near a bell curve, from -3 to 3. */
const BELL = '((random(0, 1) + random(0, 1) + random(0, 1) - 1.5) * 2)'
/** Where to go. How fast, and whether to brake, stay as they are at the start of each step: flat out, and yes. */
const go = (side: 'A' | 'D', x: string, y: string, pace?: string, brakes = true) => [
  set(`${side}.want_x`, x),
  set(`${side}.want_y`, y),
  ...(pace ? [set(`${side}.pace`, pace)] : []),
  ...(brakes ? [] : [set(`${side}.brakes`, 'no'), set(`${side}.settles`, '40')]),
]
/** Those who block. */
const blocks = () => [
  either([phase('back')], [phase('run')]),
  // First pick somebody: a pick made in only one branch of "any of" is lost after it.
  ...free('A'),
  is('A.slot != $carrier'),
  is('A.slot > 0'),
  either([is('A.does = "block"')], [phase('run')]),
]
/** To choose again costs much, so not every step: what was chosen is kept, and gone on with until the next time. */
const KEPT = ['x', 'y', 'pace', 'brakes', 'settles'] as const
const wish = (name: (typeof KEPT)[number]) => (name === 'x' || name === 'y' ? `want_${name}` : name)
const keeps = (side: 'A' | 'D') => KEPT.map((name) => set(`${side}.kept_${name}`, `${side}.${wish(name)}`))
const goesOn = (side: 'A' | 'D') => KEPT.map((name) => set(`${side}.${wish(name)}`, `${side}.kept_${name}`))
/** The whistle. What was gained is settled here; the rest is only for the eye. */
const end = () => [
  set('$phase', '"over"'),
  set('$whistle', 'yes'),
  set('$mark_x', '$ball_x'),
  set('$since', '0'),
  act('timer.start', { name: 'After', seconds: f('if($scored or $run_back, 3, if($fell_on_it, 2.6, 1.9))') }),
]
const whistle = () => is('$whistle = yes')
/** One of them has caught it: the play goes on, the other way. */
const takes = () => [
  set('$taken', 'yes'),
  set('$lost_it', 'yes'),
  set('$incomplete', 'yes'),
  set('$knocked', 'no'),
  set('$phase', '"return"'),
  set('$mine', '$thief'),
  set('$same_way', '0'),
  set('P.with', '-1'),
  // Everybody goes by where the ball is, so it must be here at once, not from the next step.
  set('$ball_x', '$land_x'),
  set('$ball_y', '$land_y'),
  act('copy.hide', { who: who('ball') }),
  play('catch'),
]
/** A tenth of a second after the hit: first the two bodies are seen, then what they throw up. */
const justAfter = () => [whistle(), is('$since > 0.092')]
/** A touchdown, by the side with the ball or by the one who took it. */
const points = () => either([is('$scored = yes')], [is('$run_back = yes')], [is('$safety = yes')])
/** The two teams line up: for a play, or for a kick. */
const lined = () => becomesAny('set', 'kick')
const kicking = () => either([is('$kind = "goal"')], [is('$kind = "point"')], [is('$kind = "punt"')])
/** How near two stand, as they are drawn: below 1 they are more than a third inside each other. */
const near = (a: string, b: string) => `distance(0, 0, (${a}:x - ${b}:x) / 16.5, (${a}:y - ${b}:y) / 13.5)`
/** Tacklers must be able to reach the runner; everybody else keeps a little more room. */
const roomFor = (other: string) =>
  `if(P.side != ${other}.side and P.can_hit and ${other}.can_hit and (P.has_it or ${other}.has_it), 1, 1.15)`
/** How far one of two is pushed out of the other: the further in, the more. */
const pushed = (way: 'x' | 'y', other: string) => {
  const room = roomFor(other)
  const share = `if(P.has_it, if(${other}.side = P.side, 0.15, if(${other}.with > -1, 0.35, 0.15)), if(${other}.has_it, 0.9, if(P.with > -1, 0.5, 0.6)))`
  return `clamp((P:${way} - ${other}:${way}) * (${room} / max(0.2, ${near('P', other)}) - 1) * ${share}, -2.6, 2.6)`
}
/** Off their feet, and drawn so. */
const LIES = ['Tackle', 'Front', 'Flung', 'Back', 'Curled', 'Dive on it', 'Get up', 'Thrown off']
const stands = (one: string) => LIES.map((look) => is(`${one}:look != "${look}"`))
/** A tackler who did not hold on goes to the side they came from, off their feet, and the runner staggers. */
const thrownOff = (tackler: 'A' | 'D', runner: 'A' | 'D', seconds: string) => [
  set(
    '$thrown_way',
    `if(${tackler}:x > ${runner}:x or ${tackler}:x = ${runner}:x and random(0, 1) < 0.5, 1, -1)`,
  ),
  set(`${tackler}.down`, seconds),
  set(`${tackler}.thrown`, '$thrown_way'),
  set(`${tackler}:speedX`, '$thrown_way * (5 + random(0, 1)) * $yard'),
  set(`${tackler}:speedY`, `${runner}:speedY * 0.25`),
  act('timer.start', { name: 'Stagger', seconds: 0.35 }),
  set('$thrown_far', `$thrown_far + 1`),
  act('camera.shake', { strength: 2.5, seconds: 0.15 }),
  play('thump', '45'),
]
const inPlay = () => is('$whistle = no')
/** A part somebody has after the whistle, once their moment has come. */
const part = (side: 'A' | 'D' | 'P', name: string, from = 0) => [
  whistle(),
  is(`${side}.part = "${name}"`),
  is(`$since >= ${side}.goes_at${from ? ` + ${from}` : ''}`),
]
const play = (name: string, volume = '100') => act('sound.play', { sound: sound(name), volume: f(volume) })
/** Your thrower has the ball, both hands free, and it is a pass. */
const inThePocket = () => [
  phase('back'),
  ours(),
  is('$is_a_run = no'),
  is('$t > 0.2'),
  not('timer.isRunning', { name: 'Arm' }),
  not('timer.isRunning', { name: 'Fake' }),
]
const steer = () =>
  either(...['left', 'right', 'up', 'down'].map((way) => [when('input.held', { control: `i_${way}` })]))
const zoom = (to: string, seconds: number) => act('camera.zoom', { zoom: f(to), seconds })
const distance = (a: string, b: string) => `distance(${a}:x, ${a}:y, ${b}:x, ${b}:y)`
const toBall = (a: string) => `distance(${a}:x, ${a}:y, $ball_x, $ball_y)`

function rules({ play: always, call }: Choices) {
  return [
    section('Which keys do what', controlRules()),
    ...[
      section('Every step begins here', [
        rule(
          'Who has the controls: you have one side at a time, or neither if you only watch.',
          [],
          [
            set('$attacker', 'if($hands = "person" and $side = "attack", "person", "computer")'),
            set('$defender', 'if($hands = "person" and $side = "defence", "person", "computer")'),
          ],
        ),
        rule('How long the play has lasted.', [], [set('$t', '14 - timeLeft("Play")')]),
        rule(
          'Where the player with the ball is, for everybody else to read.',
          [carrier(), is('$taken = no'), is('$phase != "loose"'), is('$fell_on_it = no')],
          [
            set('$ball_x', 'A:x'),
            set('$ball_y', 'A:y'),
            set('$ball_speed_x', 'A:speedX'),
            set('$ball_speed_y', 'A:speedY'),
          ],
        ),
        rule(
          'After an interception, that is the one who caught it.',
          [is('$taken = yes'), is('$fell_on_it = no'), thief()],
          [
            set('$ball_x', 'D:x'),
            set('$ball_y', 'D:y'),
            set('$ball_speed_x', 'D:speedX'),
            set('$ball_speed_y', 'D:speedY'),
          ],
        ),
        rule(
          'Unless a rule says otherwise, stand still.',
          [moving()],
          [
            set('P.want_x', 'P:x'),
            set('P.want_y', 'P:y'),
            set('P.pace', '1'),
            set('P.settles', '5'),
            set('P.brakes', 'yes'),
            set('P.down', 'P.down - 1 / 60'),
            set('P.lunges', 'P.lunges - 1 / 60'),
            set('D.claimed', 'no'),
            set('P.nimble', '1'),
          ],
        ),
        rule(
          'Who looks round in this step. In the first moments of a play, and when somebody starts to run, everybody.',
          [],
          [
            set('$turn', 'mod($turn + 1, 4)'),
            set('$all_look', '$t < 0.07 or $phase != $phase_looked'),
            set('$phase_looked', '$phase'),
            set('$blockers_look', '$all_look or mod($turn, 2) = 0'),
            set('D.looks', '$all_look or mod(D.slot, 4) = $turn'),
          ],
        ),
      ]),
      section('The clock', [...playClockRules(), ...clockRules()]),
      section('Calling a play', [
        rule(
          'The ball is snapped: a button, or by itself when nobody plays. First, so that one press cannot do two things.',
          [
            phase('set'),
            is('$no_time = no'),
            either(
              [ours(), is('$waited > 0.2'), when('input.pressed', { control: 'i_one' })],
              // The computer: when it has waited long enough, or as late as it dares.
              [
                is('$attacker = "computer"'),
                is('if($waits_out and $running, $snap_left - $play_clock, $waited - $snap_after) >= 0'),
              ],
            ),
          ],
          [
            set('$phase', '"back"'),
            // Or the choice on fourth down would be made already, with the arrow of this play.
            set('$chosen', '0'),
            set('$asked', 'no'),
            set('$t', '0'),
            set('$looked_since', '0.55'),
            play('snap'),
            act('copy.hide', { who: who('hint_band') }),
            act('text.set', { who: who('hint'), text: '' }),
            act('timer.start', { name: 'Play', seconds: 14 }),
          ],
          {
            rules: [
              rule(
                'They called what stops it: they know at once, and so do you.',
                [is('$read_it = yes')],
                [...sayLive(READ_IT, '$side = "defence"'), play('cheer', 'if($side = "defence", 60, 0)')],
              ),
            ],
          },
        ),
        ...atTheLine(end),
        rule(
          'The first scene of all: who is good at what in this match. And after a picture, what has been seen so far.',
          [when('scene.starts')],
          [
            set('$luck', 'if($luck = 0, random(1, 1000), $luck)'),
            // One digit for each kind of play.
            set('C.shown', 'mod(floor($seen / pow(10, C.number)), 10)'),
          ],
        ),
        rule(
          'Twenty-two people, each a little different, and the same all match: out of their shirt and the luck of the match.',
          [when('scene.starts')],
          [
            ...['quick', 'strong', 'skill', 'sense'].map((name, i) => {
              const some = [1, 2, 3].map((k) => `mod($luck * (P.shirt * 7.31 + ${i * 3 + k} * 1.37 + 3), 1)`)
              return set(
                `P.${name}`,
                `clamp(60 + if((P.shirt >= 20) = ($side = "attack"), if($side = "attack", $level, $level_ball), 0) + 18 * (${some.join(' + ')} - 1.5), 5, 99)`,
              )
            }),
            set('P.top', '(P.best_speed + (P.quick - 50) * 0.022) * $yard'),
          ],
          {
            rules: STARS.map(({ number, shirt, better }) =>
              rule(
                `${number} is better than that.`,
                [is('$side = "attack"'), is(`P.shirt = ${shirt}`)],
                [
                  ...Object.entries(better).map(([name, level]) => set(`P.${name}`, `${level}`)),
                  set('P.top', '(P.best_speed + (P.quick - 50) * 0.022) * $yard'),
                ],
              ),
            ),
          },
        ),
        rule(
          'In the open the one with the ball finds another gear, and a higher one after beating somebody by their own doing.',
          [phase('run'), carrier()],
          [
            set('$away', '$away - 1 / 60'),
            set(
              'A.gear',
              'if($away > 0, $away_gear, if($ball_y < $line_y - 4 * $yard and $is_a_run, $open_gear, 1))',
            ),
          ],
        ),
        rule(
          'The last seconds of a half, near enough, and three points would do: kick now, whichever try it is.',
          [
            ...becomes('call'),
            is('$choosing = "plays"'),
            // Once is enough: whoever then chooses to go for it goes.
            is('$asked = no'),
            is('$down < 4'),
            is('$clock < 8'),
            is('$line >= 60'),
            either(
              [is('$quarter = 2')],
              [
                is('$quarter >= 4'),
                is('0 <= ($them - $us) * if($side = "attack", 1, -1)'),
                is('3 >= ($them - $us) * if($side = "attack", 1, -1)'),
              ],
            ),
          ],
          [set('$choosing', '"fourth"'), set('$asked', 'yes')],
        ),
        rule(
          'Fourth down, or a touchdown: what are the chances? Counted from 900 plays and from the kicker’s aim.',
          becomes('call'),
          [
            set('$kick_far', 'if($choosing = "extra", 32, 117 - $line)'),
            set(
              '$chance_go',
              'if($choosing = "extra", 55, if($to_go < 4.5, 80 - 7 * $to_go, max(4, 57 - 5 * $to_go)))',
            ),
            set('$chance_kick', 'if($kick_far > 62, 0, clamp(100 - $kick_far * $kick_far * 0.0105, 0, 99))'),
            // What the coach would do: 1 go for it, 2 kick, 3 punt.
            set('$best', 'if($to_go <= 3 and $line >= 55, 1, 3)'),
            set('$best', 'if($kick_far <= 57, 2, $best)'),
            set('$best', 'if($to_go <= 1.5 and $line >= 40, 1, $best)'),
            // So near their goal six points, more often than not, are worth more than three for certain.
            set('$best', 'if($to_go <= 2.5 and $line >= 90, 1, $best)'),
            set('$best', 'if($down < 4, 2, $best)'),
            // Behind by two, two make it level; by five, a kick at goal will then do. Otherwise the sure one.
            set('$behind', '($them - $us) * if($side = "attack", 1, -1)'),
            // Late and behind there is no next time: a kick only if it is enough, and never a punt.
            set('$late', '$quarter >= 4 and $clock < 75 and $behind > 0'),
            // Two scores apart after half-time: whoever leads plays for time, and whoever trails must not.
            set('$sits', '$quarter >= 3 and $behind >= 9 or $late'),
            set('$drains', '$quarter >= 4 and $behind <= -9'),
            set('$last', '($quarter = 2 or $quarter >= 4) and $clock < 8'),
            set('$best', 'if($quarter >= 4 and $behind >= 9 and $best = 3 and $line >= 30, 1, $best)'),
            set('$best', 'if($late, if($behind <= 3 and $kick_far <= 57, 2, 1), $best)'),
            // After half-time two points are worth it wherever they save a kick, or a whole score, later.
            set(
              '$best',
              'if($choosing = "extra", if($behind = 2 or $behind = 5 or $quarter >= 3 and ($behind = 8 or $behind = 10 or $behind = 16) or $quarter >= 4 and ($behind = -1 or $behind = -5), 1, 2), $best)',
            ),
          ],
        ),
        rule(
          'The end they are going to is at the top, and it is the end of the others.',
          becomes('call'),
          ['end', 'end_name'].flatMap((name) => {
            const [top, bottom] = name === 'end' ? [44, 1254] : [99, 1309]
            return [
              set(`${name}_quarrymen:y`, `if($side = "attack", ${top}, ${bottom})`),
              set(`${name}_lamplighters:y`, `if($side = "attack", ${bottom}, ${top})`),
            ]
          }),
        ),
        rule('The board: which try it is, how far to go, and where.', becomes('call'), [
          act('text.set', {
            who: who('board_words'),
            text: f(
              'if($choosing = "extra", "After the touchdown", slice("1st2nd3rd4th", $down * 3 - 2, 3) & " & " & if($line + $to_go > 99.5, "goal", if($to_go < 1, "inches", round($to_go) & "")) & "      " & if(round($line) = 50, "On the 50", if(($line < 50) = ($side = "attack"), "Own ", "Their ") & max(1, round(min($line, 100 - $line)))))',
            ),
          }),
        ]),
        rule(
          'The computer does what its coach says.',
          [...becomes('call'), is('$attacker = "computer"'), is('$choosing != "plays"')],
          [set('$choice', '$best')],
        ),
        rule(
          'You press a card.',
          [
            phase('call'),
            ours(),
            is('$choosing != "plays"'),
            when('button.pressed', { who: who('choice') }),
            tapped(),
          ],
          [set('$choice', 'CH.number')],
        ),
        rule(
          'Or its arrow, or Space.',
          [phase('call'), ours(), is('$choosing != "plays"'), is('$chosen > 0')],
          [set('$choice', 'if($choosing = "extra" and $chosen = 3, 0, $chosen)'), set('$chosen', '0')],
        ),
        rule(
          'So: a play,',
          [phase('call'), is('$choice = 1')],
          [
            set('$kind', 'if($choosing = "extra", "two", "play")'),
            set('$choosing', '"plays"'),
            set('$asked', 'yes'),
            set('$choice', '0'),
            set('$chosen', '0'),
            act('timer.start', { name: 'Choose', seconds: 1.4 }),
          ],
          {
            rules: [
              rule(
                'From the 2 the Quarrymen are no better than we are: being quicker counts for little there. Without this they made 97 in 100. For this play only, for it is our ball next.',
                [is('$kind = "two"'), is('$side = "defence"'), is('A.slot >= 0')],
                [
                  ...['quick', 'strong', 'skill'].map((name) =>
                    set(`A.${name}`, `clamp(A.${name} - $level_ball, 5, 99)`),
                  ),
                  set('A.top', '(A.best_speed + (A.quick - 50) * 0.022) * $yard'),
                ],
              ),
            ],
          },
        ),
        rule(
          'or a kick.',
          [phase('call'), is('$choice > 1')],
          [
            set('$kind', 'if($choosing = "extra", "point", if($choice = 2, "goal", "punt"))'),
            set('$line', 'if($choosing = "extra", 85, $line)'),
            set('$choice', '0'),
            set('$play', '4'),
            set('$phase', '"kick"'),
          ],
        ),
        rule('The cards come up. The coach has something to say.', becomes('call'), [
          set('$page', '1'),
          set('$chosen', '0'),
          // So that the key that ended the last play does not call the next one.
          act('timer.start', { name: 'Cards', seconds: 0.3 }),
          act('copy.show', { who: who('CALLING') }),
          ...[
            'T',
            'ring',
            'ring_ball',
            'gap',
            'marker',
            'marker_words',
            'landing',
            'ball',
            'ball_shadow',
          ].map((name) => act('copy.hide', { who: who(name) })),
          act('text.set', { who: who('hint'), text: '' }),
          act('copy.hide', { who: who('hint_band') }),
          set('ball:size', '140'),
          act('timer.start', { name: 'Choose', seconds: 1.4 }),
        ]),
        rule(
          'No huddle: straight to the line, with the same play. The clock has not run while anybody talked.',
          [
            ...becomes('call'),
            is('$no_huddle = yes'),
            is('$choosing = "plays"'),
            is('$picture = ""'),
            is('$clock > 0'),
          ],
          [set('$phase', '"set"')],
        ),
        rule(
          'Which cards are on the table.',
          [phase('call'), is('$choosing = "plays"')],
          [
            act('copy.show', { who: who('CARDS') }),
            act('copy.show', { who: who('more') }),
            act('copy.hide', { who: who('CHOICES') }),
          ],
        ),
        rule(
          'One page at a time.',
          [phase('call'), is('$choosing = "plays"'), is('PG.page != $page')],
          [act('copy.hide', { who: who('PG') })],
        ),
        rule(
          'On fourth down, first the choice.',
          [phase('call'), is('$choosing != "plays"')],
          [
            act('copy.hide', { who: who('CARDS') }),
            act('copy.hide', { who: who('more') }),
            act('copy.show', { who: who('CHOICES') }),
          ],
        ),
        rule(
          'After a touchdown there is no punt.',
          [phase('call'), is('$choosing = "extra"'), is('CH.number = 3')],
          [act('copy.hide', { who: who('CH') })],
        ),
        rule(
          'The coach’s choice is gold.',
          [phase('call'), is('$choosing != "plays"')],
          [show('CH', 'k_choice_plain')],
          { rules: [rule('That one.', [is('CH.number = $best')], [show('CH', 'k_choice_gold')])] },
        ),
        rule(
          'Nothing shown yet.',
          [phase('call')],
          [set('$most', '0'), set('$once', '0'), set('$how_sure', '0')],
        ),
        rule(
          'The bars: how often each kind of play has been shown in this drive. They only say what is so; the coach advises.',
          [phase('call'), is('C.number = BAR.for_play')],
          [set('BAR:fill', '100 * C.shown / max(1, highest(C.shown))'), show('BAR', 'k_bar_usual')],
          {
            rules: [
              rule('Shown, but not often.', [is('C.shown > 0')], [set('$once', 'C.number')]),
              rule(
                'The longest is red.',
                [is('C.shown > 1'), is('C.shown = highest(C.shown)')],
                [
                  show('BAR', 'k_bar_most'),
                  set('$most', 'C.number'),
                  // Twice, and they expect it every other time. Four times, and they are nearly always there.
                  set('$how_sure', 'min(0.85, 0.25 * C.shown)'),
                ],
              ),
            ],
          },
        ),
        rule(
          'What the coach would call with the ball: eight words at most.',
          [...becomes('call'), is('$side = "attack"')],
          [
            set(
              '$pick',
              'if($most = 1, 5, if($most = 3, 2, if($most = 2, 3, if($most = 0 and $once = 1, 3, 1))))',
            ),
            set(
              '$why',
              'if($most = 1, "They crowd the line. Go over them.", if($most = 3, "They chase you wide. Throw inside.", if($most = 2, "They watch the short pass. Run wide.", if($most = 5, "They hang back. Run up the middle.", if($once = 1, "They saw the middle. Go round them.", if($once > 0, "They look wide now. Go up the middle.", "They know nothing yet. Hit hard."))))))',
            ),
            show('coach', 'k_coach_sure'),
          ],
          {
            rules: [
              rule(
                'Now and then the other play of the same kind, from the second page: the long one to the corners, or wide to the left.',
                [is('random(0, 1) < 0.4'), either([is('$pick = 5')], [is('$pick = 3')])],
                [set('$pick', 'if($pick = 5, 9, 7)')],
              ),
              rule(
                'Near their goal there is no room for the long one: quick and short, or straight at them.',
                [is('$line >= 80')],
                [
                  set(
                    '$pick',
                    'if($line >= 93, if($most = 1, 2, 1), if($most = 2, 1, if($most = 1 or $most = 0 and $once = 1, 8, 2)))',
                  ),
                  set(
                    '$why',
                    'if($pick = 1, if($line >= 93, "A few steps. Power it in.", "They watch the short pass. Power it in."), if($pick = 8, "They crowd the line. Quick, across the middle.", "Close now. Two cross over: one is free."))',
                  ),
                ],
              ),
              rule(
                'Two scores behind, they keep everybody back. What that leaves open is short.',
                [is('$sits = yes')],
                [
                  // Not always the same one: what they have seen most they read.
                  set('$draw', 'random(0, 1)'),
                  set('$pick', 'if($draw < 0.35, 2, if($draw < 0.6, 8, if($draw < 0.85, 7, 1)))'),
                  set(
                    '$pick',
                    'if($pick = $most or $pick = 8 and $most = 2 or $pick = 7 and $most = 3, if($most = 1, 2, 1), $pick)',
                  ),
                  set(
                    '$why',
                    'if($pick = 7, "They sit deep. Wide, and out at the side.", "They sit deep. Take the short gains, quickly.")',
                  ),
                ],
              ),
              rule(
                'Late, and behind.',
                [is('$late = yes')],
                [
                  set('$pick', 'if($most = 2, 3, 2)'),
                  set(
                    '$why',
                    'if($most = 2, "The clock! Wide, and out at the side.", "The clock! Short, and out at the side.")',
                  ),
                  show('coach', 'k_coach_worried'),
                ],
              ),
              rule(
                'Short: straight at them.',
                [is('$to_go <= 2')],
                [set('$pick', '1'), set('$why', '"Nearly there. Straight at them."')],
              ),
              rule(
                'A long way, and late.',
                [is('$to_go > 7'), is('$down > 2'), is('$line < 80')],
                [
                  set('$pick', 'if($most = 5 or $sits, 2, 5)'),
                  set('$why', '"A long way. Throw it."'),
                  show('coach', 'k_coach_thinking'),
                ],
                { otherwise: true },
              ),
              rule(
                'In front, with little time left: a run, because the clock runs with it and nobody picks it off.',
                [is('$quarter >= 4'), is('$clock < 40'), is('$behind < 0')],
                [
                  set('$pick', 'if($most = 1, 3, 1)'),
                  set('$why', '"In front! Run, and the clock runs too."'),
                  show('coach', 'k_coach_pleased'),
                ],
              ),
              rule(
                'Time for one more: all of it, or from near the line the short one.',
                [is('$last = yes'), either([is('$quarter = 2')], [is('$behind >= 0')])],
                [
                  set('$pick', 'if($line < 60, 5, 2)'),
                  set('$why', '"Time for one more. Throw it!"'),
                  show('coach', 'k_coach_worried'),
                ],
              ),
              rule('His card lies open.', [is('$pick > 5')], [set('$page', '2')]),
            ],
          },
        ),
        rule(
          'And without it: what they have shown, and what stops that.',
          [...becomes('call'), is('$side = "defence"')],
          [
            set(
              '$pick',
              'if($most = 5, 1, if($most = 2, 3, if($most = 3, 5, if($most = 0 and $once = 3, 5, if($most = 0 and $once > 0 and $once != 1, 3, 2)))))',
            ),
            set(
              '$why',
              'if($most = 1, "They like the middle. Crowd it.", if($most = 3, "They like the outside. Rush the edges.", if($most = 2, "They like it short. Sit on it.", if($most = 5, "They like it long. Stay deep.", if($once = 1, "They ran inside once. Crowd the middle.", if($once = 3, "They went wide once. Rush the edges.", if($once > 0, "They threw once. Mind the short one.", "They show nothing yet. Stop the run.")))))))',
            ),
            show('coach', 'k_coach_thinking'),
          ],
          {
            rules: [
              rule(
                'Two scores in front, they run, so that the clock does too.',
                [is('$drains = yes')],
                [
                  set('$pick', 'if($most = 3, 5, 2)'),
                  set('$why', '"They run the clock down. Stop the run."'),
                  show('coach', 'k_coach_sure'),
                ],
              ),
              rule(
                'Little to go: they will run.',
                [is('$to_go <= 2')],
                [
                  set('$pick', '2'),
                  set('$why', '"They need very little. Crowd the line."'),
                  show('coach', 'k_coach_worried'),
                ],
              ),
              rule(
                'A lot to go: they will throw.',
                [
                  is('if($late, 99, $to_go) > 7'),
                  is('if($late, 4, $down) > 1'),
                  is('if($late, 0, $most) != 5'),
                ],
                [
                  set('$pick', 'if($to_go > 9 or $late, 1, 3)'),
                  set(
                    '$why',
                    'if($late, "They must throw it far. Stay deep.", if($to_go > 9, "They need a lot. Stay deep.", "They will throw. Sit on it."))',
                  ),
                  show('coach', 'k_coach_sure'),
                ],
                { otherwise: true },
              ),
              rule(
                'Time for one more: it will be a long one.',
                [is('$last = yes'), is('$behind >= 0'), is('$line < 90')],
                [
                  set('$pick', '1'),
                  set('$why', '"Time for one more. Stay deep."'),
                  show('coach', 'k_coach_worried'),
                ],
              ),
            ],
          },
        ),
        rule(
          'His reasons, on fourth down.',
          [phase('call'), is('$choosing != "plays"')],
          [
            set(
              '$why',
              'if($choosing = "extra", if($best = 1, if($behind = 2, "Two behind. Go for both, and we are level.", if($behind > 0, $behind & " behind. Two now can save us a score later.", "In front, and two more make it safer.")), if($behind = 0, "Level. This kick puts us in front.", if($behind = 1, "One behind. This kick makes us level.", "Take the sure one. Every point counts."))), if($down < 4 and $best = 2, "No time for another play. Kick it now!", if($late, if($best = 2, "It is late. This kick is enough!", "It is late. No kicking it away now."), if($best = 1, "It is only a step. Take it, and keep the ball.", if($best = 2, "We are near enough. Take the three points.", "Too far to kick, too far to run. Push them back.")))))',
            ),
            show('coach', 'k_coach_thinking'),
          ],
        ),
        rule(
          'More plays, and back.',
          [
            phase('call'),
            ours(),
            is('$choosing = "plays"'),
            is('timeLeft("Cards") <= 0'),
            either(
              [when('input.pressed', { control: 'i_two' })],
              [when('button.pressed', { who: who('more') })],
            ),
          ],
          [set('$page', '3 - $page')],
        ),
        ...WAYS.map((way, i) =>
          rule(
            `The card with the arrow ${way}.`,
            [
              phase('call'),
              is('$hands = "person"'),
              is('timeLeft("Cards") <= 0'),
              when('input.pressed', { control: `i_${way}` }),
            ],
            [
              set(
                '$chosen',
                `if($choosing != "plays", ${[1, 2, 0, 3][i]}, if($side = "defence", ${CALL_CARDS[i]!.number}, if($page = 1, ${PLAYS[i]!.about.Number}, ${PLAYS[i + 4]!.about.Number})))`,
              ),
            ],
          ),
        ),
        rule(
          'Space: what the coach says.',
          [
            phase('call'),
            is('$hands = "person"'),
            is('timeLeft("Cards") <= 0'),
            when('input.pressed', { control: 'i_one' }),
          ],
          [set('$chosen', 'if($choosing = "plays", $pick, $best)')],
        ),
        rule(
          'Or press the card itself.',
          [
            phase('call'),
            ours(),
            is('$choosing = "plays"'),
            when('button.pressed', { who: who('C') }),
            tapped(),
          ],
          [set('$chosen', 'C.number')],
        ),
        rule(
          'In defence too.',
          [phase('call'), defends(), when('button.pressed', { who: who('K') }), tapped()],
          [set('$chosen', 'K.number')],
        ),
        rule(
          'With nobody at the controls, by itself.',
          [
            phase('call'),
            is('$hands = "computer"'),
            is('$choosing = "plays"'),
            when('timer.finishes', { name: 'Choose' }),
          ],
          [set('$chosen', '99')],
        ),
        rule(
          'The computer picks a kind of play: a run when little is needed, a pass when much is. Then the plain one or the other.',
          [phase('call'), is('$attacker = "computer"'), is('$choosing = "plays"'), is('$chosen > 0')],
          [
            set('$draw', 'random(0, 1)'),
            set(
              '$play',
              'if($last and $behind >= 0, if($line < 60, 5, 2), if($late, if($draw < 0.4, 2, 5), if($drains and ($down < 3 or $to_go <= 7), if($draw < 0.5, 1, if($draw < 0.85, 3, 2)), if($to_go <= 2, if($draw < 0.5, 1, if($draw < 0.75, 3, 2)), if($to_go > 7 and $down > 1, if($draw < 0.15, 1, if($draw < 0.35, 3, if($draw < 0.7, 2, 5))), if($draw < 0.3, 1, if($draw < 0.55, 3, if($draw < 0.82, 2, 5))))))))',
            ),
            set('$play', 'if($play = 5 and $line > 85, 2, $play)'),
            set(
              '$play',
              'if(random(0, 1) < 0.25, if($play = 1, if(random(0, 1) < 0.4, 6, 1), if($play = 3, 7, if($play = 2, 8, 9))), $play)',
            ),
            ...(always ? [set('$play', `${always}`)] : []),
            set('$call', 'if($defender = "person", $chosen, $call)'),
          ],
        ),
        rule(
          'You pick yours.',
          [phase('call'), ours(), is('$choosing = "plays"'), is('$chosen > 0')],
          [set('$play', '$chosen')],
        ),
        rule(
          'So: line up.',
          [phase('call'), is('$choosing = "plays"'), is('$chosen > 0')],
          [set('$phase', '"set"')],
        ),
        rule(
          'Play, or watch.',
          [when('button.pressed', { who: who('watch') })],
          [
            set('$hands', 'if($hands = "person", "computer", "person")'),
            act('timer.start', { name: 'Choose', seconds: 1.4 }),
          ],
        ),
        rule(
          'Three cameras.',
          [when('button.pressed', { who: who('choose_camera') })],
          [
            set(
              '$camera',
              'if($camera = "wide, then in", "always wide", if($camera = "always wide", "always close", "wide, then in"))',
            ),
            zoom('if($camera = "always close", 150, 100)', 0.4),
          ],
        ),
        ...(
          [
            ['C', 'k_power_plain', 'k_power_gold'],
            ['K', 'k_cover_three_plain', 'k_cover_three_gold'],
          ] as const
        ).flatMap(([cards, plain, gold]) => [
          rule('A card is plain.', [when('pointer.isOverNone', { who: who(cards) })], [show(cards, plain)]),
          rule('The coach’s pick is gold.', [is(`${cards}.number = $pick`)], [show(cards, gold)]),
          rule(
            'And gold under the pointer.',
            [when('pointer.isOver', { who: who(cards) })],
            [show(cards, gold)],
          ),
        ]),
      ]),
      section('Lining up', [
        rule(
          'What the card says goes for the whole play.',
          [...becomes('set'), is('C.number = $play')],
          [
            ...[
              'is_a_run',
              'to_hole',
              'hands_off_at',
              'puller',
              'push_back',
              'trusts',
              'uneven',
              'rushed',
              'drops_back',
            ].map((name) => set(`$${name}`, `C.${name}`)),
            set('$family', 'C.family'),
          ],
        ),
        rule(
          'It has been seen: that kind of play.',
          [...becomes('set'), is('C.number = $family')],
          [
            set('C.shown', 'min(9, C.shown + 1)'),
            set('$seen', '$seen + if(C.shown < 9, pow(10, C.number), 0)'),
          ],
        ),
        rule('Their call, and where the ball lies.', lined(), [
          set(
            '$call',
            call
              ? `if($phase = "kick", 4, ${call})`
              : 'if($phase = "kick", 4, if($defender = "person" or $no_huddle and random(0, 1) < $same_call, $call, if($line >= 95, if(random(0, 1) < 0.5, 2, if(random(0, 1) < 0.7, 5, if(random(0, 1) < 0.5, 1, 3))), if($most > 0 and random(0, 1) < $how_sure, if($most = 1, 2, if($most = 2, 3, if($most = 3, 5, 1))), if($sits and random(0, 1) < $sit_deep, 1, if($to_go <= 2 and random(0, 1) < 0.4, 2, if($to_go > 7 and $down > 2 and random(0, 1) < 0.4, 1, if(randomWhole(1, 4) = 4, 5, randomWhole(1, 3)))))))))',
          ),
          set(
            '$read_it',
            '$phase = "set" and $call = if($family = 1, 2, if($family = 2, 3, if($family = 3, 5, 1)))',
          ),
          set('$quick_again', '$no_huddle'),
          set('$teaching', 'no'),
          set('$no_huddle', 'no'),
          set('$mine', '5'),
          set('$line_y', `${44 + 110 * YARD} - $line * $yard`),
          set('$moved', `$line_y - ${HOME}`),
          set('$hole_x', `${MIDDLE} + $to_hole * $yard`),
          ...[
            ...[
              'caught',
              'fumbled',
              'fell_on_it',
              'dived',
              'safety',
              'loose',
              'lost_it',
              'scored',
              'hurried',
              'too_soon',
              'knocked',
              'incomplete',
              'taken',
              'downed',
              'run_back',
              'thrown_away',
            ].map((name) => set(`$${name}`, 'no')),
          ],
          ...['tackler', 'thrown_to', 'thief'].map((name) => set(`$${name}`, '-1')),
          set('$whistle', 'no'),
          set('$carrier', '0'),
          set('$gain', '0'),
          set('$force', '0'),
          set('$looks_at', '1'),
          set('$lean', '0'),
          set('$away', '0'),
          set('$cuts', '0'),
          set('$same_way', '0'),
          set('$patience', '1'),
          set('A:size', '100'),
          ...['CALLING', 'marker', 'marker_words', 'scrape'].map((name) =>
            act('copy.hide', { who: who(name) }),
          ),
          ...['with', 'beat', 'helps'].map((name) => set(`P.${name}`, '-1')),
          set('P.helped', 'no'),
          set('P.down', '0'),
          set('P.point', '1'),
          set('P:speedX', '0'),
          set('P:speedY', '0'),
          set('D.last_x', '0'),
          set('D.last_y', '0'),
          set('line_ball:y', '$line_y'),
          set('line_gain:y', '$line_y - $to_go * $yard'),
          act('copy.moveTo', { who: who('official'), x: f('320 + 9 * $yard'), y: f('$line_y + 9 * $yard') }),
          show('official', 'k_official_stand'),
        ]),
        rule(
          'Teaching, and only that: until you have steered a run and thrown a pass, they call something else against it, and that pass is caught if you throw it when told to. After that nothing is bent.',
          [
            ...lined(),
            phase('set'),
            ours(),
            is('$lessons = yes'),
            is('$hands = "person"'),
            either(
              [is('$is_a_run = yes'), is('$knows_steer < 9')],
              [is('$is_a_run = no'), is('$knows_throw < 9')],
            ),
          ],
          [
            set('$teaching', 'yes'),
            set('$call', 'if($is_a_run or $family = 2, 1, 5)'),
            set('$read_it', 'no'),
          ],
        ),
        rule(
          'Everybody on our side goes to their mark for this play.',
          [...lined(), is('LA.for_play = $play'), is('A.slot = LA.for_slot')],
          [
            act('copy.moveTo', { who: who('A'), x: f('LA:x'), y: f('LA:y + $moved') }),
            set('A.does', 'LA.does'),
            set('A.tag', 'LA.tag'),
            set('A.key', 'LA.key'),
            set('A.ready_at', 'LA.ready_at'),
            set('A.waits_for', 'LA.waits_for'),
            set('A.stops', 'LA.stops'),
            act('copy.turn', { who: who('A'), direction: 270 }),
          ],
        ),
        rule(
          'And theirs, for this call.',
          [...lined(), is('LD.for_call = $call'), is('D.slot = LD.for_slot')],
          [
            act('copy.moveTo', { who: who('D'), x: f('LD:x'), y: f('LD:y + $moved') }),
            set('D.does', 'LD.does'),
            set('D.marks_slot', 'LD.marks_slot'),
            set('D.across_from', 'LD.across_from'),
            set('D.reach', 'LD.reach * $yard'),
            set('D.deep', 'LD.deep'),
            set(
              'D.reads',
              '0.73 - (D.sense - 50) * 0.004 + 0.12 * random(0, 1) - if($call = 2 and D.slot > 3, 0.4, if($call = 3 and D.slot > 6 or $call = 1 and D.slot > 3, 0.25, 0)) - if($read_it, 0.5, 0)',
            ),
            act('copy.turn', { who: who('D'), direction: 90 }),
          ],
        ),
        rule(
          'Some stand across from one of ours, wherever that is.',
          [...becomes('set'), is('D.across_from >= 0'), is('A.slot = D.across_from')],
          [set('D:x', 'A:x + if(D.slot = 6, $yard, 0)')],
        ),
        ...gettingSet(),
        rule(
          'A tag for each receiver who can be thrown to.',
          [...becomes('set'), is('$is_a_run = no'), is('$side = "attack"'), is('T.key = A.key')],
          [set('T.tag', 'A.tag'), set('T.shy', '0'), set('T.lift', '0'), act('copy.show', { who: who('T') })],
        ),
        rule(
          'The end of a route that stops is where to throw it.',
          [...becomes('set'), is('A.stops = yes'), is('R.for_play = $play'), is('R.for_slot = A.slot')],
          [set('A.end_x', 'R:x'), set('A.end_y', 'R:y + $moved')],
        ),
        rule('Ready.', becomes('set'), [
          set('P.gear', '1'),
          act('copy.show', { who: who('ring') }),
          set('ring_ball:opacity', 'if($side = "defence", 100, 0)'),
          act('copy.show', { who: who('ring_ball') }),
        ]),
      ]),
      section('The quarterback', [
        rule('The nearest free defender, and how near.', [phase('back')], [set('$rusher_far', '99')], {
          rules: [
            rule(
              'The nearest who is free: where, and how far.',
              [
                ...free('D'),
                carrier(),
                when('pick.nearest', { which: 'nearest', who: who('D'), to: who('A') }),
              ],
              [
                set('$rusher_x', 'D:x'),
                set('$rusher_y', 'D:y'),
                set('$rusher_far', `${distance('D', 'A')} / $yard`),
              ],
            ),
          ],
        }),
        rule(
          'On a run, meet the back and give them the ball.',
          [phase('back'), is('$is_a_run = yes'), carrier()],
          [...go('A', `${MIDDLE}`, '$line_y + $drops_back * $yard', '0.6')],
          {
            rules: [
              rule(
                'The runner has it.',
                [is('$t >= $hands_off_at')],
                [set('$phase', '"run"'), set('$carrier', '7')],
              ),
            ],
          },
        ),
        rule(
          'To throw, drop back, and step away from whoever is near.',
          [phase('back'), is('$is_a_run = no'), carrier()],
          [
            ...go(
              'A',
              `clamp(A:x + if($rusher_far < 4, sign(A:x - $rusher_x) * 1.6 * $yard, 0), ${MIDDLE} - 4 * $yard, ${MIDDLE} + 4 * $yard)`,
              'if(A:y < $line_y + ($drops_back - 0.4) * $yard and $t < 1.7, $line_y + $drops_back * $yard, A:y + if($rusher_far < 4 and $rusher_y < A:y + $yard, 0.3, -0.1) * $yard)',
              '0.62',
            ),
          ],
        ),
        rule(
          'The star is the play’s first choice: which number that is.',
          [...becomes('set'), is('A.tag = 1')],
          [set('$first_key', 'A.key'), set('$first_at', 'A.ready_at')],
        ),
        rule('Nobody has been bluffed yet.', becomes('set'), [
          ...[set('$fakes', '0'), set('$eyes', '1'), set('$two_held', '0')],
          set('D.bites', '0'),
        ]),
        ...NUMBERS.map((n) =>
          rule(
            `${n}: the one who carries this number. One press, and the arm goes.`,
            [...inThePocket(), when('input.pressed', { control: `i_to_${n}` }), is(`A.key = ${n}`)],
            [
              set('$looks_at', 'A.tag'),
              set('$eyes', 'A.tag'),
              act('timer.start', { name: 'Arm', seconds: 0.18 }),
            ],
          ),
        ),
        ...PAD.map((name, i) =>
          rule(
            `On a gamepad: the ${name} button, for number ${i + 1} of those who are not the star.`,
            [
              ...inThePocket(),
              when('input.pressed', { control: `i_pad_${name}` }),
              is(`A.key = ${i + 1} + if($first_key <= ${i + 1}, 1, 0)`),
            ],
            [
              set('$looks_at', 'A.tag'),
              set('$eyes', 'A.tag'),
              act('timer.start', { name: 'Arm', seconds: 0.18 }),
            ],
          ),
        ),
        rule(
          'Or press the number over the head, or the player under it.',
          [...inThePocket(), when('pointer.presses', { who: who('T') })],
          [set('$tapped', 'yes')],
        ),
        rule(
          'A finger covers more than one of them. The nearest counts.',
          [is('$tapped = yes'), is('$phase = "back"')],
          [set('T.far', 'distance(T:x, T:y, [pointer.x], [pointer.y])')],
          {
            rules: [
              rule(
                'This one.',
                [is('T.far = lowest(T.far)')],
                [
                  set('$looks_at', 'T.tag'),
                  set('$eyes', 'T.tag'),
                  set('$tapped', 'no'),
                  act('timer.start', { name: 'Arm', seconds: 0.18 }),
                ],
              ),
            ],
          },
        ),
        rule(
          'Space: to the star, so that one button is enough to play.',
          [...inThePocket(), when('input.pressed', { control: 'i_one' })],
          [set('$looks_at', '1'), set('$eyes', '1'), act('timer.start', { name: 'Arm', seconds: 0.18 })],
        ),
        rule(
          'The thrower looks where they go: to the one furthest that way. Otherwise at the star.',
          [phase('back'), ours(), is('$is_a_run = no'), is('A.tag > 0')],
          [set('A.eyed', 'A:x')],
          {
            rules: [
              rule(
                'Left.',
                [when('input.held', { control: 'i_left' }), is('A.key = 1')],
                [set('$eyes', 'A.tag')],
              ),
              rule(
                'Right.',
                [when('input.held', { control: 'i_right' }), is('A.key = 5')],
                [set('$eyes', 'A.tag')],
              ),
            ],
          },
        ),
        rule(
          'The computer looks at whoever comes next in its mind.',
          [phase('back'), is('$attacker = "computer"')],
          [set('$eyes', '$looks_at')],
        ),
        rule(
          'A bluff: the arm goes up and the ball stays. Once in a play somebody believes it: whoever is near the one looked at steps up, and the grass behind them is free.',
          [...inThePocket(), is('$t > 0.3'), bluffs('input.pressed')],
          [
            act('timer.start', { name: 'Fake', seconds: 0.35 }),
            add('$fakes', '1'),
            set('$two_held', '0'),
            play('hut', '45'),
          ],
          {
            rules: [
              rule(
                'They believe it.',
                [
                  is('$fakes = 1'),
                  is('A.tag = $eyes'),
                  is('D.with = -1'),
                  is('D.does != "rush"'),
                  is(`${distance('D', 'A')} < 7 * $yard`),
                ],
                [set('D.bites', '0.3 + (100 - D.sense) * 0.005')],
              ),
            ],
          },
        ),
        rule(
          'Held on for half a second: throw it away, over everybody’s head. The try is gone, and nothing worse.',
          [phase('back'), ours(), is('$is_a_run = no'), bluffs('input.held')],
          [set('$two_held', '$two_held + 1 / 60')],
          {
            rules: [
              rule(
                'Away.',
                [is('$two_held > 0.5'), is('A.slot = 0')],
                [
                  ...[set('$incomplete', 'yes'), set('$thrown_away', 'yes')],
                  ...[set('$land_x', 'A:x'), set('$land_y', 'A:y')],
                  ...end(),
                ],
              ),
            ],
          },
        ),
        rule('Let go.', [phase('back')], [set('$two_held', '0')], { otherwise: true }),
        rule(
          'Where that receiver will be when the ball gets there. Three guesses, each better than the last.',
          [phase('back'), is('$is_a_run = no'), is('A.tag = $looks_at')],
          [set('$lead_time', '0.5')],
          {
            rules: [
              rule(
                'Where they will be when the ball comes down. One who stops, stops there.',
                [],
                [
                  set(
                    '$lead_x',
                    `clamp(if(A.stops and $t > A.waits_for and distance(A:x, A:y, A.end_x, A.end_y) / (A.top * 0.75) < $lead_time + 0.3, A.end_x, A:x + if(A:speed > 0, A:speedX / A:speed, 0) * $lead_time * A.top * if(A:speed > A.top * 0.6, 0.93, 0.66)), 40, 600)`,
                  ),
                  set(
                    '$lead_y',
                    // Never beyond the end line: nobody can catch it there.
                    `max(${ROUTE_END}, if(A.stops and $t > A.waits_for and distance(A:x, A:y, A.end_x, A.end_y) / (A.top * 0.75) < $lead_time + 0.3, A.end_y, A:y + if(A:speed > 0, A:speedY / A:speed, 0) * $lead_time * A.top * if(A:speed > A.top * 0.6, 0.93, 0.66)))`,
                  ),
                  set('$throw_far', 'distance($lead_x, $lead_y, $ball_x, $ball_y) / $yard'),
                  set('$lead_time', '0.12 + $throw_far / max(16, 22.5 - 0.15 * $throw_far)'),
                ],
                { loop: { kind: 'repeat', times: 3 } },
              ),
            ],
          },
        ),
        rule(
          'How much room there will be: the nearest defender, less what they can cover in time.',
          [phase('back'), is('$is_a_run = no')],
          [
            set(
              'D.score',
              'if(D.with > -1 or D.down > 0, 99, distance(D:x, D:y, $lead_x, $lead_y) / $yard - max(0, $lead_time - 0.3) * D.top / $yard * 0.8)',
            ),
            set('$room', 'min(9, lowest(D.score))'),
          ],
        ),
        rule(
          'The computer throws when that is enough.',
          [
            phase('back'),
            is('$attacker = "computer"'),
            is('$is_a_run = no'),
            is('$t > 0.55'),
            not('timer.isRunning', { name: 'Arm' }),
            when('time.every', { seconds: 0.033 }),
            carrier(),
          ],
          [set('$pressed', '$rusher_far < 2.6')],
          {
            rules: [
              rule(
                'Looking, and with room enough: the arm goes back.',
                [
                  is('A~.tag = $looks_at'),
                  is('$t >= A~.ready_at - if($pressed, 0.55, 0)'),
                  is(
                    `$room + (0.2 + (100 - A.sense) * 0.012) * 0.6 * ${BELL} > if($pressed, -0.4, 1.8059 - clamp(($throw_far - 9) * 0.09, 0, 1)) + $trusts - max(0, $t - 2.6) * 0.55 + max(0, $throw_far - 28) * 0.08`,
                  ),
                ],
                [act('timer.start', { name: 'Arm', seconds: 0.178 })],
              ),
              rule(
                'Otherwise look at the next.',
                [
                  is('A~.tag = $looks_at'),
                  is('$t - $looked_since > if($pressed, 0.14, 0.42)'),
                  either([is('$pressed = yes')], [is('$t >= A~.ready_at')]),
                ],
                [set('$looks_at', 'mod($looks_at, 3) + 1'), set('$looked_since', '$t')],
                { otherwise: true },
              ),
              rule(
                'Nobody open and nowhere to stand: throw it away.',
                [
                  not('timer.isRunning', { name: 'Arm' }),
                  is(
                    'random(0, 1) < if($t > 4.6, 1, if($pressed and $rusher_far < 1.5 and $t > 1.9, 0.09 + (A.sense - 50) * 0.0008, 0))',
                  ),
                ],
                [set('$incomplete', 'yes'), set('$land_x', 'A:x'), set('$land_y', 'A:y'), ...end()],
              ),
              rule(
                'Or run.',
                [
                  not('timer.isRunning', { name: 'Arm' }),
                  is('$t > 2.9'),
                  is('$rusher_far > 3'),
                  is('0.012 + (A.quick - 50) * 0.0004 > random(0, 1)'),
                ],
                [set('$phase', '"run"'), set('D.reads', '$t + 0.25')],
              ),
            ],
          },
        ),
        rule(
          'The back has blocked long enough, and nobody is left to block: out to the side.',
          [
            phase('back'),
            is('$is_a_run = no'),
            is(`$t > ${LEAK.from}`),
            is('A.slot = 7'),
            is('A.does = "block"'),
            is('A.with = -1'),
            is('A.helps = -1'),
          ],
          [set('A.does', '"route"'), set('A.waits_for', '0')],
        ),
        rule(
          'You may run too: past the line it is a run.',
          [phase('back'), is('$is_a_run = no'), ours(), is('$ball_y < $line_y - 2')],
          [set('$phase', '"run"'), set('D.reads', '0')],
        ),
        rule(
          'The arm comes through. Further, and with somebody close, it is less exact.',
          [phase('back'), when('timer.finishes', { name: 'Arm' }), carrier()],
          [
            set('$hurried', '$rusher_far < 2.6'),
            set(
              '$misses_by',
              '(0.15 + $throw_far * (0.0549 + (62 - A.skill) * 0.0006)) * if($hurried, 1.45, 1) * if($teaching, 0.2, 1) * (1 + max(0, $throw_far - 14) * 0.008) * $yard',
            ),
            set('$land_x', `$lead_x + $misses_by * ${BELL}`),
            set('$land_y', `$lead_y + $misses_by * 1.1 * ${BELL}`),
            set('$from_x', 'A:x'),
            set('$from_y', 'A:y'),
            set('$flight', '$lead_time'),
            act('timer.start', { name: 'Flight', seconds: f('$flight') }),
            set('$phase', '"air"'),
            set('D.sees', '$t + 0.1 + (100 - D.sense) * 0.003'),
            ...['ball', 'ball_shadow', 'landing'].map((name) => act('copy.show', { who: who(name) })),
            act('copy.moveTo', { who: who('landing'), x: f('$land_x'), y: f('$land_y') }),
            play('throw'),
          ],
          {
            rules: [
              rule(
                'It goes to whoever was looked at.',
                [is('A~.tag = $looks_at')],
                [set('$thrown_to', 'A~.slot'), set('$too_soon', '$t < A~.ready_at - 0.55')],
              ),
            ],
          },
        ),
        ...timingRules(),
      ]),
      section('Our runners and receivers', [
        rule(
          'To the next point of the route.',
          [
            either([phase('back')], [phase('air')]),
            is('A.does = "route"'),
            is('$t >= A.waits_for'),
            is('R.for_play = $play'),
            is('R.for_slot = A.slot'),
            is('R.point = A.point'),
          ],
          [
            ...go('A', 'R:x', `max(R:y + $moved, ${ROUTE_END})`),
            set('A.brakes', 'A.stops'),
            set('A.settles', 'if(A.stops, 8, 40)'),
          ],
          {
            rules: [
              rule(
                'There: on to the next.',
                [
                  is(`distance(A:x, A:y, R:x, max(R:y + $moved, ${ROUTE_END})) < 1.18 * $yard`),
                  is('A.stops = no'),
                ],
                [add('A.point', '1')],
              ),
            ],
          },
        ),
        rule(
          'Past the last point, straight on.',
          [
            either([phase('back')], [phase('air')]),
            is('A.does = "route"'),
            is('A.stops = no'),
            is('A.point > 2'),
          ],
          [
            ...go('A', 'A:x + if(A:x < 60 or A:x > 580, 0, A:speedX)', 'A:y + min(A:speedY, -0.35 * A.top)'),
            set('A.brakes', 'no'),
            set('A.settles', '1'),
          ],
          {
            rules: [
              rule(
                'At the end line there is no further on: along it, back towards the middle, and look for the ball.',
                [is(`A:y < ${TOP_END} + 4.5 * $yard`)],
                [
                  ...go(
                    'A',
                    `A:x + clamp((${MIDDLE} - A:x) * 0.5, -6 * $yard, 6 * $yard)`,
                    `${ROUTE_END}`,
                    '0.7',
                  ),
                  set('A.settles', '4'),
                ],
              ),
            ],
          },
        ),
        rule(
          'Go and meet the ball.',
          [phase('air'), is('A.slot = $thrown_to'), is('timeLeft("Flight") < $flight - 0.1')],
          [
            ...go('A', '$land_x', '$land_y', undefined, false),
            set('A.settles', '1 / max(0.05, timeLeft("Flight"))'),
          ],
        ),
        rule(
          'The back waits for the hand-off, moving.',
          [phase('back'), is('$is_a_run = yes'), is('A.slot = 7')],
          [...go('A', `${MIDDLE} + $to_hole * 0.45 * $yard`, '$line_y + 3.6 * $yard', '0.72')],
        ),
      ]),
      section('Blocking', [
        rule(
          'Each blocker in turn looks for the defender who matters most to them. Every other step is often enough, and saves much work: the sums are for eleven times eleven.',
          [is('$blockers_look = yes'), ...blocks()],
          [
            // How near they are; the ones by the hole, already taken, or far from the runner count as further.
            set('D.score', `${distance('D', 'A')} / $yard`),
            set(
              'D.score',
              'D.score + if($is_a_run and $t < 0.8 and A.slot <= 6, abs(D:x - $hole_x) / $yard * 0.12 + if(D.slot > 3, 1.1, 0), 0)',
            ),
            set('D.score', 'D.score + if(D.claimed, 4, 0)'),
            set(
              'D.score',
              `D.score + if($phase = "run", ${toBall('D')} / $yard * 0.35 + if(D:y > $ball_y + $yard, 6, 0), 0)`,
            ),
            // Down, busy, just got past, or no danger to a pass: not at all.
            set(
              'D.score',
              'if(D.down > 0 or D.with > -1 or D.beat = A.slot or ($phase = "back" and not $is_a_run and D.does != "rush") or ($phase = "run" and $ball_y < $line_y - $yard and D:y > $ball_y + 0.5 * $yard), 999, D.score)',
            ),
            set(
              'D.loose_lineman',
              `if(D.slot < 4 and D.with = -1 and D.down <= 0, ${distance('D', 'A')} / $yard, 99)`,
            ),
          ],
          {
            ...each('A'),
            rules: [
              rule(
                'Two on one: lean on the same defender for a moment.',
                [is('A.helps > -1'), is('$t < 0.85'), is('D.slot = A.helps'), is('D.with > -1')],
                [...go('A', 'D:x', 'D:y + 0.6 * $yard')],
              ),
              rule(
                'Nobody else near: help a neighbour.',
                [
                  is('$is_a_run = yes'),
                  is('$t < 0.7'),
                  is('A.slot <= 6'),
                  is('lowest(D.loose_lineman) >= 3'),
                  is('D.slot < 4'),
                  is('D.with > -1'),
                  is('D.helped = no'),
                  is(`${distance('D', 'A')} < 1.7 * $yard`),
                ],
                [
                  set('A.helps', 'D.slot'),
                  set('D.helped', 'yes'),
                  set('D.sheds', 'D.sheds * 0.5'),
                  set('D.drive', 'D.drive - 0.8'),
                ],
                { otherwise: true },
              ),
              rule(
                'Get between that defender and the ball.',
                [is('D.score = lowest(D.score)'), is('D.score < if($is_a_run or $phase = "run", 900, 9)')],
                [
                  set('D.claimed', 'yes'),
                  ...go(
                    'A',
                    `if($is_a_run or $phase = "run", D:x + D:speedX * 0.15, D:x + ($ball_x - D:x) * clamp(1.4 * $yard / max(1.4 * $yard, ${toBall('D')}), 0, 0.5))`,
                    `if($is_a_run or $phase = "run", D:y + D:speedY * 0.15, max($line_y + 0.3 * $yard, D:y + ($ball_y - D:y) * clamp(1.4 * $yard / max(1.4 * $yard, ${toBall('D')}), 0, 0.5)))`,
                  ),
                ],
                {
                  otherwise: true,
                  rules: [
                    rule(
                      'The puller goes across first.',
                      [is('A.slot = $puller'), is('$t < 0.9')],
                      [...go('A', '$hole_x', '$line_y + 1.2 * $yard')],
                    ),
                    rule(
                      'Near enough: they meet, and how it goes is settled here.',
                      [is(`${distance('D', 'A')} < 1.5 * $yard`)],
                      [
                        set('A.with', 'D.slot'),
                        set('D.with', 'A.slot'),
                        set('D.hold', '1'),
                        set(
                          'D.edge',
                          'if($is_a_run or $phase = "run", D.strong * 0.5 + D.skill * 0.5 - A.strong * 0.65 - A.skill * 0.35, D.strong * 0.35 + D.quick * 0.35 + D.skill * 0.3 - A.strong * 0.5 - A.skill * 0.5) + if(A.slot > 5, if(D.slot < 4, 14, 6), if(D.slot > 3, -3, 0))',
                        ),
                        set(
                          'D.sheds',
                          `if(A.slot > 5 and D.slot > 3, 2.4, 1) * if($is_a_run or $phase = "run", $sheds, 0.42) * pow(2, 0.4843 * ${BELL} + D.edge / 26)`,
                        ),
                        set(
                          'D.drive',
                          `if($is_a_run or $phase = "run", $push_back * if($is_a_run, 1.298, 1) + 0.5986 * $uneven * ${BELL}, 0.75 + 0.35 * ${BELL}) + D.edge * 0.028`,
                        ),
                        set(
                          'D.hold',
                          'if($is_a_run and ($phase = "back" or $t < 1.1) and random(0, 1) < 0.19 * $rushed * if($call = 2, 3, 1) * if($read_it, 2, 1) * pow(2, D.edge / 20), 0.1, if(D.steered, 0.35, 1))',
                        ),
                      ],
                    ),
                  ],
                },
              ),
              rule(
                'Nobody left in front: run along, each in a lane of their own.',
                [phase('run'), is('$ball_y < $line_y - $yard')],
                go(
                  'A',
                  'clamp($ball_x + (A.slot - 5 + if(A.slot >= 5, 1, 0)) * 2.4 * $yard, 27 + $yard, 613 - $yard)',
                  '$ball_y - 2 * $yard',
                  '0.95',
                  false,
                ),
                { otherwise: true },
              ),
              rule(
                'Nobody to block: a pocket for the quarterback.',
                [is('$is_a_run = no'), phase('back')],
                [...go('A', 'A:x', '$line_y + 2.2 * $yard', '0.4')],
                { otherwise: true },
              ),
            ],
          },
        ),
        rule('What they chose is kept,', [is('$blockers_look = yes'), ...blocks()], keeps('A')),
        rule(
          'and in the step between they go on with it.',
          [is('$blockers_look = no'), ...blocks()],
          goesOn('A'),
        ),
        rule(
          'A pair who have met push each other about.',
          [playing(), is('D.with > -1'), is('A.slot = D.with')],
          [
            set(
              'D.hold',
              `D.hold - D.sheds / 60 * if($phase = "run" and ${toBall('D')} < 2 * $yard, 1.9, 1)`,
            ),
            set(
              'D:speedX',
              `if(($phase = "back" and not $is_a_run) or D.drive > 0, ($ball_x - D:x) / max(0.5 * $yard, ${toBall('D')}) * D.drive * $yard, if(D:x < $hole_x, -1, 1) * -0.7 * D.drive * $yard + ($ball_x - D:x) * 0.12)`,
            ),
            set(
              'D:speedY',
              `if(($phase = "back" and not $is_a_run) or D.drive > 0, ($ball_y - D:y) / max(0.5 * $yard, ${toBall('D')}) * D.drive * $yard, D.drive * 0.8 * $yard)`,
            ),
            set('A:speedX', '0'),
            set('A:speedY', '0'),
            act('copy.moveTo', {
              who: who('A'),
              x: f(
                `lerp(A:x, D:x + ($ball_x - D:x) * 1.05 * $yard / max(0.3 * $yard, ${toBall('D')}), 0.163)`,
              ),
              y: f(
                `lerp(A:y, D:y + ($ball_y - D:y) * 1.05 * $yard / max(0.3 * $yard, ${toBall('D')}), 0.163)`,
              ),
            }),
            act('copy.pointAt', { who: who('A'), target: who('D') }),
            act('copy.pointAt', { who: who('D'), target: who('A') }),
          ],
          {
            rules: [
              rule(
                'The defender gets away.',
                [is('D.hold <= 0')],
                [set('D.beat', 'A.slot'), set('A.with', '-1'), set('D.with', '-1'), set('A.down', '0.45')],
              ),
            ],
          },
        ),
      ]),
      section('Their side', [
        rule(
          'Rushers go for the ball.',
          [either([phase('back')], [phase('run')]), is('D.does = "rush"')],
          [...go('D', '$ball_x', '$ball_y', undefined, false)],
        ),
        rule(
          'One waits in the middle.',
          [either([phase('back')], [phase('air')]), is('$is_a_run = no'), is('D.does = "spy"')],
          [...go('D', `${MIDDLE} + ($ball_x - ${MIDDLE}) * 0.6`, '$line_y - 5 * $yard', '0.7')],
        ),
        rule(
          'Man to man: stay with where they were a moment ago, from closer and closer.',
          [
            either([phase('back')], [phase('air')]),
            is('$is_a_run = no'),
            is('D.does = "man"'),
            is('A.slot = D.marks_slot'),
          ],
          [
            set('D.last_x', 'D.last_x + (A:speedX - D.last_x) / 60 / (0.0921 + (100 - D.skill) * 0.0022)'),
            set('D.last_y', 'D.last_y + (A:speedY - D.last_y) / 60 / (0.0921 + (100 - D.skill) * 0.0022)'),
            set('D.gives', '(A:y - clamp(5 - $t * 2, 0.3, 5) * $yard) - D:y'),
            set(
              'D.want_x',
              `D:x + D.last_x * 0.97 + (A:x + sign(${MIDDLE} - A:x) * 0.5 * $yard - D:x) * 2.4`,
            ),
            set('D.want_y', 'D:y + D.last_y * 0.97 + D.gives * if(D.gives > 0 and $t < 1.2, 0.4, 2.4)'),
            set('D.brakes', 'no'),
            set('D.settles', '1'),
          ],
        ),
        rule(
          'A zone: from its middle, towards whoever is in reach and matters most, and quite up to them if the play was read. They look again fifteen times a second, not all in the same step.',
          [
            either([phase('back')], [phase('air')]),
            is('$is_a_run = no'),
            is('D.does = "zone"'),
            is('D.looks = yes'),
            is('Z.for_call = $call'),
            is('Z.for_slot = D.slot'),
          ],
          [
            set('$zone_x', 'Z:x'),
            set('$zone_y', 'Z:y + $moved'),
            // How near they are; short ones count as further, and deep or wide ones as nearer.
            set('A.score', '(abs(A:x - Z:x) + abs(A:y - $zone_y) * 1.1) / $yard'),
            set('A.score', 'A.score + if(A:y > $line_y - 4.5 * $yard, 4, 0)'),
            set(
              'A.score',
              `A.score - if(D.deep, ($line_y - A:y) / $yard * 0.5, if(D.reach > 9 * $yard and A:y < $line_y - 0.5 * $yard, abs(A:x - ${MIDDLE}) / $yard * 0.7, 0))`,
            ),
            // Blockers, and whoever is out of reach: not at all.
            set(
              'A.score',
              'if(A.slot < 6 or abs(A:x - Z:x) > D.reach or if(D.deep, A:y > $line_y - 1.5 * $yard, A:y < $zone_y - 9 * $yard or A:y > $line_y), 999, A.score)',
            ),
            set('A.furthest', 'if(A.score < 900, A:y, 9999)'),
          ],
          {
            ...each('D'),
            rules: [
              rule(
                'Lean towards the nearest one in reach.',
                [is('A.score = lowest(A.score)'), is('A.score < 900')],
                [
                  add(
                    '$zone_x',
                    'clamp(A:x + A:speedX * 0.15 - $zone_x, -1 * D.reach, D.reach) * if(D.deep, 0.88, if($read_it, 0.97, 0.72))',
                  ),
                  set(
                    '$zone_y',
                    'if(D.deep, max(77, min($zone_y, lowest(A.furthest) - $cushion * $yard)), $zone_y + (A:y - $zone_y) * if($read_it, 0.97, if(A:y > $zone_y, 0.35, 0.8)))',
                  ),
                ],
              ),
              rule(
                'They watch the quarterback’s eyes.',
                [phase('back'), is('$t > 1'), is('A.tag = $eyes'), is('abs(A:x - $zone_x) < 13 * $yard')],
                [
                  add('$zone_x', '(A:x - $zone_x) * if(D.deep, 0.12, 0.3)'),
                  add('$zone_y', 'if(D.deep, 0, clamp((A:y - $zone_y) * 0.25, -3 * $yard, 2 * $yard))'),
                ],
              ),
              rule(
                'Nobody in reach: the middle of the zone.',
                [],
                [...go('D', '$zone_x', '$zone_y', 'if($t < 0.35, 0.4, if(D.deep, 1, 0.9263))')],
              ),
            ],
          },
        ),
        rule(
          'Where they are going is kept,',
          [
            either([phase('back')], [phase('air')]),
            is('$is_a_run = no'),
            is('D.does = "zone"'),
            is('D.looks = yes'),
          ],
          keeps('D'),
        ),
        rule(
          'and until they look again they go on there.',
          [
            either([phase('back')], [phase('air')]),
            is('$is_a_run = no'),
            is('D.does = "zone"'),
            is('D.looks = no'),
          ],
          goesOn('D'),
        ),
        rule(
          'The ball is in the air: get to it, or behind it.',
          [
            phase('air'),
            is('$t > D.sees'),
            ...free('D'),
            is('D.does != "rush"'),
            either(
              [is('distance(D:x, D:y, $land_x, $land_y) < 20 * $yard')],
              [is('D.does = "man"'), is('D.marks_slot = $thrown_to')],
            ),
          ],
          [
            ...go(
              'D',
              '$land_x',
              'if(distance(D:x, D:y, $land_x, $land_y) < D.top * timeLeft("Flight") * 0.95 + $yard, $land_y + 0.2 * $yard, min($land_y - $yard, max(D:y, $land_y - if(D.deep, 5, 2.5) * $yard)))',
              '1',
            ),
            set('D.settles', '9'),
          ],
        ),
        rule(
          'A run they have not read yet: a step towards it.',
          [
            phase('run'),
            is('$is_a_run = yes'),
            is('D.does != "rush"'),
            is('$t < D.reads + if($call = 2 or $read_it, 0, $hands_off_at * 0.5)'),
          ],
          [
            ...go(
              'D',
              'D:x + ($ball_x - D:x) * 0.3',
              'D:y + if($call = 2, 1.6, 0.3) * $yard',
              'if($call = 2, 0.8, 0.5)',
            ),
          ],
        ),
        rule(
          'After the runner. The deep ones keep in front.',
          [
            phase('run'),
            is('D.does != ""'),
            either(
              [is('D.does = "rush"')],
              [is('$is_a_run = no')],
              [is('$t >= D.reads + if($call = 2 or $read_it, 0, $hands_off_at * 0.5)')],
            ),
          ],
          [
            set('D.ahead_by', `min(1.6, ${toBall('D')} / (D.top + 2 * $yard)) * (0.8 + D.sense * 0.003)`),
            ...go(
              'D',
              '$ball_x + $ball_speed_x * D.ahead_by',
              `if(D:y < $ball_y - 1.5 * $yard and D.slot > 5 and ${toBall('D')} > 2.5 * $yard, max(D:y - 0.5 * $yard, $ball_y - max(-0.8 * $ball_speed_y * D.ahead_by, ${toBall('D')} * if($is_a_run, 0.15, 0.3))), $ball_y + $ball_speed_y * D.ahead_by)`,
              undefined,
              false,
            ),
          ],
        ),
        rule(
          'With two deep, the corner on that side holds the outside until the ball is past the line. The runner must turn in, to where the others are.',
          [
            phase('run'),
            is('$is_a_run = yes'),
            is('$call = 3'),
            either([is('D.slot = 8')], [is('D.slot = 9')]),
            is('(D:x - 320) * $to_hole > 0'),
            is('$ball_y > $line_y - 1.5 * $yard'),
            is('$t >= D.reads + $hands_off_at * 0.5'),
            is(`${toBall('D')} > 2.5 * $yard`),
          ],
          go('D', '$ball_x + sign($to_hole) * 4 * $yard', '$line_y - 3.5 * $yard', undefined, false),
        ),
      ]),
      section('Taken in by a bluff', [
        rule(
          'A step or two towards the line, to where the throw would have gone.',
          [phase('back'), is('D.bites > 0')],
          [set('D.bites', 'D.bites - 1 / 60'), ...go('D', 'D:x', 'D:y + 3 * $yard', '0.8', false)],
        ),
      ]),
      section('A chase from behind', [
        rule(
          'Three lines: the nearest goes for the runner, the next cuts off the inside, the third the sideline.',
          [phase('run')],
          [
            // Whoever has a line keeps it unless somebody else is clearly nearer.
            set(
              'D.far_now',
              `if(D.with > -1 or D.down > 0, 9999, ${toBall('D')} - if(D.line = "runner", $yard, 0))`,
            ),
            set('D.line', '"wide"'),
          ],
        ),
        ...(['runner', 'inside', 'sideline'] as const).map((line) =>
          rule(
            `The nearest who is left: ${line}.`,
            [phase('run'), is('D.far_now = lowest(D.far_now)'), is('D.far_now < 9000')],
            [set('D.line', `"${line}"`), set('D.far_now', '9999')],
          ),
        ),
        rule(
          'Behind the runner, all but the first keep to their own line, and further back, to be there when the runner turns.',
          [
            phase('run'),
            ...free('D'),
            is('D.line != "runner"'),
            is('D:y > $ball_y + $yard'),
            is('$ball_y < $line_y'),
          ],
          [
            set(
              'D.want_x',
              `clamp($ball_x + if($ball_x > ${MIDDLE}, 1, -1) * if(D.line = "inside", -2.6, if(D.line = "sideline", 2.6, if($ball_x > ${MIDDLE}, 1, -1) * ((D.slot - 5.5) * 1.5 + if(D.slot > 5, 4, -4)))) * $yard, 27 + if(D.line = "wide", 2 + D.slot * 1.6, 1) * $yard, 613 - if(D.line = "wide", 2 + D.slot * 1.6, 1) * $yard)`,
            ),
            // Nobody runs at the heels only to look: the gap grows until the runner slows down or turns.
            set('D.pace', `if(${toBall('D')} < 5 * $yard, if(D.line = "wide", 0.8, 0.88), D.pace)`),
          ],
        ),
        ...(
          [
            [
              'D',
              'run',
              either([is('D.slot != $mine')], [is('$defender = "computer"')]),
              'D:y > $ball_y and $ball_y < $line_y - $yard',
            ],
            ['A', 'return', is('A.steered = no'), 'A:y < $ball_y'],
          ] as const
        ).flatMap(([side, during, alone, behind]) => [
          rule(
            `How long they have been at the runner’s heels (${during}).`,
            [phase(during)],
            [
              set(
                `${side}.chased`,
                `if(${side}.with = -1 and ${side}.down <= 0 and ${side}.lunges <= 0 and ${toBall(side)} < 2.5 * $yard and ${behind}, ${side}.chased + 1 / 60, 0)`,
              ),
            ],
          ),
          rule(
            `Now or never: a dive at the legs. Speed and angle decide whether they get there (${during}).`,
            [phase(during), is(`${side}.chased > 0.42 - ${side}.sense * 0.003`), alone],
            [
              set(`${side}.lunges`, '0.26'),
              set(`${side}.chased`, '0'),
              // At where the runner will be, five yards a second faster than their legs carry them.
              set(`${side}.want_x`, '$ball_x + $ball_speed_x * 0.2'),
              set(`${side}.want_y`, '$ball_y + $ball_speed_y * 0.2'),
              set(
                `${side}.goes`,
                `(${side}:speed + 5 * $yard) / max(1, distance(${side}:x, ${side}:y, ${side}.want_x, ${side}.want_y))`,
              ),
              set(`${side}:speedX`, `(${side}.want_x - ${side}:x) * ${side}.goes`),
              set(`${side}:speedY`, `(${side}.want_y - ${side}:y) * ${side}.goes`),
            ],
          ),
          rule(
            `Missed: on the grass, and the runner is away (${during}).`,
            [phase(during), is(`${side}.lunges <= 0`), is(`${side}.lunges > -0.017`)],
            [
              set(`${side}.down`, '1.2'),
              set(`${side}:speedX`, `${side}:speedX * 0.4`),
              set(`${side}:speedY`, `${side}:speedY * 0.4`),
            ],
          ),
        ]),
      ]),
      section('Running with the ball', [
        rule(
          'How open each gap is, by the hole that was called.',
          [phase('run'), is('$is_a_run = yes'), is('$ball_y > $line_y - 0.4 * $yard')],
          [
            act('copy.moveTo', {
              who: who('G'),
              x: f('$hole_x + G.aside * $yard'),
              y: f('$line_y - 1.2 * $yard'),
            }),
            set(
              'D.score',
              'if(D.down > 0, 99, (abs(D:x - G:x) + max(0, $line_y - 3 * $yard - D:y) * 0.5) / $yard + if(D.with > -1, 0.5, 0))',
            ),
            set('G.room', 'min(3, lowest(D.score)) - abs(G.aside) / 1.5 * 0.35'),
          ],
          each('G'),
        ),
        rule(
          'Through the widest.',
          [
            phase('run'),
            is('$is_a_run = yes'),
            is('$ball_y > $line_y - 0.4 * $yard'),
            carrier(),
            is('G.room = highest(G.room)'),
          ],
          [
            ...go(
              'A',
              'if($attacker = "computer", G:x, $hole_x + $lean * $yard)',
              '$line_y - 1.5 * $yard',
              'if($attacker = "computer", 0.95, 0.95 * $patience)',
              false,
            ),
          ],
        ),
        rule('Then up the field, away from the nearest.', [phase('run'), carrier()], [set('$swerve', '0')], {
          otherwise: true,
          rules: [
            rule(
              'Somebody free is in front: lean away. With nobody at the stick, less so.',
              [
                ...free('D'),
                is('D:y < $ball_y + 0.6 * $yard'),
                when('pick.nearest', { which: 'nearest', who: who('D'), to: who('A') }),
                is(`${distance('D', 'A')} < 9 * $yard`),
              ],
              [
                set(
                  '$swerve',
                  `if($ball_x < D:x, -1, 1) * (9 * $yard - ${distance('D', 'A')}) * if($attacker = "computer", 0.75, $instinct)`,
                ),
              ],
            ),
            rule(
              'Six yards up, and that far across.',
              [],
              [
                ...go(
                  'A',
                  'clamp($ball_x + $swerve, 27 + 2 * $yard, 613 - 2 * $yard)',
                  '$ball_y - 6 * $yard',
                  'if($is_a_run, 0.95, 0.91)',
                  false,
                ),
              ],
            ),
          ],
        }),
      ]),
      section('Your hands on the runner', [
        ...(['left', 'right'] as const).map((way) =>
          rule(
            `Before the line, ${way} bends the path that was called.`,
            [
              ours(),
              either([phase('back')], [phase('run')]),
              is('$is_a_run = yes'),
              is('$ball_y > $line_y - 0.4 * $yard'),
              when('input.held', { control: `i_${way}` }),
            ],
            [
              // Back across the play there is no block to run behind, so the path bends less that way.
              set(
                '$lean',
                `clamp($lean ${way === 'left' ? '-' : '+'} 9 / 60, if($to_hole > 0, -1.5, -3), if($to_hole < 0, 1.5, 3))`,
              ),
              set('A.nimble', 'if(A.slot = 7, 4, 1)'),
            ],
          ),
        ),
        rule('Down waits for the block. Up hits the hole.', [ours(), phase('run')], [set('$patience', '1')], {
          rules: [
            rule('Down waits.', [when('input.held', { control: 'i_down' })], [set('$patience', '0.6')]),
            rule('Up hurries.', [when('input.held', { control: 'i_up' })], [set('$patience', '1.05')], {
              otherwise: true,
            }),
          ],
        }),
        rule(
          'Past the line, after a catch, or as quarterback: all yours. You turn at once, but speed takes time.',
          [
            ours(),
            steer(),
            carrier(),
            ...free('A'),
            either(
              [phase('back'), is('$is_a_run = no')],
              [phase('run'), is('$is_a_run = no')],
              [phase('return')],
              [phase('loose')],
              [phase('run'), is('$ball_y <= $line_y - 0.4 * $yard')],
            ),
          ],
          [
            act('trait.set', {
              who: who('A'),
              trait: 'topDownMover',
              setting: 'controlledBy',
              to: 'player1',
            }),
            act('trait.set', {
              who: who('A'),
              trait: 'topDownMover',
              setting: 'speedUp',
              to: f('$agile * $yard'),
            }),
            act('trait.set', {
              who: who('A'),
              trait: 'topDownMover',
              setting: 'topSpeed',
              to: f(
                'min(A.top * A.gear * A.fresh * if($phase = "back", 0.62, if($same_way > 0.5 and $phase = "run", 0.95, 1)), max(1.5 * $yard, A:speed + (9 + (A.quick - 50) * 0.03) * $yard / 60))',
              ),
            }),
            set('A.steered', 'yes'),
          ],
        ),
        rule(
          'Let go, and they carry on by themselves.',
          [is('A.steered = yes')],
          [
            act('trait.set', { who: who('A'), trait: 'topDownMover', setting: 'controlledBy', to: 'rules' }),
            act('trait.set', { who: who('A'), trait: 'topDownMover', setting: 'speedUp', to: 0 }),
            set('A.steered', 'no'),
          ],
          { otherwise: true },
        ),
        rule(
          'Hold one way for half a second and tacklers can read you. Any new key starts again.',
          [ours(), phase('run'), steer()],
          [set('$same_way', '$same_way + 1 / 60')],
        ),
        rule('No key: nothing to read.', [], [set('$same_way', '0')], { otherwise: true }),
        ...(['left', 'right', 'up', 'down'] as const).map((way) =>
          rule(
            `A new way: ${way}.`,
            [
              either(
                [when('input.pressed', { control: `i_${way}` })],
                [when('input.released', { control: `i_${way}` })],
              ),
            ],
            [set('$same_way', '0')],
          ),
        ),
        rule(
          'A cut: press left or right, against the way you are going, as a tackler comes. One a second.',
          [
            ours(),
            phase('run'),
            carrier(),
            either(
              [when('input.pressed', { control: 'i_left' }), is('A:speedX > -2 * $yard')],
              [when('input.pressed', { control: 'i_right' }), is('A:speedX < 2 * $yard')],
            ),
          ],
          [],
          {
            rules: [
              rule(
                'In time: the nearest free tackler goes the wrong way.',
                [
                  not('timer.isRunning', { name: 'Cut tired' }),
                  ...free('D'),
                  when('pick.nearest', { which: 'nearest', who: who('D'), to: who('A') }),
                  is(`${distance('D', 'A')} > 1.2 * $yard`),
                  is(`${distance('D', 'A')} < 3.2 * $yard`),
                ],
                [set('D.down', '0.45'), add('$cuts', '1')],
              ),
              rule(
                'Every press tires the legs.',
                [],
                [act('timer.start', { name: 'Cut tired', seconds: 0.9 })],
              ),
            ],
          },
        ),
        rule(
          'Dive forward: a yard and a half, both arms round the ball, and the play is over.',
          [
            ours(),
            phase('run'),
            carrier(),
            is('$t > $hands_off_at + 0.4'),
            when('input.pressed', { control: 'i_two' }),
          ],
          [
            set('$dived', 'yes'),
            set('$gain', 'min(100 - $line, ($line_y - $ball_y) / $yard + 1.5)'),
            set('$scored', '$line + $gain >= 99.9'),
            set('$safety', '$line + $gain <= 0'),
            set('A:speedX', 'A:speedX * 0.5'),
            set('A:speedY', '-5 * $yard'),
            ...end(),
          ],
        ),
        rule(
          'Stiff-arm: right for a fifth of a second, wrong for the rest of one.',
          [
            either([ours(), phase('run'), is('$is_a_run or $caught = yes')], [defends(), phase('return')]),
            when('input.pressed', { control: 'i_one' }),
            not('timer.isRunning', { name: 'Arm tired' }),
          ],
          [
            act('timer.start', { name: 'Arm out', seconds: 0.2 }),
            act('timer.start', { name: 'Arm tired', seconds: 1 }),
          ],
          {
            rules: [
              rule(
                'The first time, a warning.',
                [is('$warned = no')],
                [set('$warned', 'yes'), act('timer.start', { name: 'Warn', seconds: 2.5 })],
              ),
            ],
          },
        ),
      ]),
      section('Your hands on a defender', [
        rule(
          'Change: the free one nearest to where the ball will be in half a second, or to where it comes down. Not one who has been passed already.',
          [defends(), playing(), is('$taken = no'), when('input.pressed', { control: 'i_two' })],
          [
            add('$changed', '1'),
            set(
              'D.score',
              'if(D.with > -1 or D.down > 0 or D.slot = $mine, 999, if($phase = "air", distance(D:x, D:y, $land_x, $land_y), distance(D:x, D:y, $ball_x + $ball_speed_x * 0.5, $ball_y + $ball_speed_y * 0.5)))',
            ),
          ],
          { rules: [rule('That one.', [is('D.score = lowest(D.score)')], [set('$mine', 'D.slot')])] },
        ),
        rule(
          'You steer the one with the ring. Leave the stick alone and they do the job that was called.',
          [...mine(), steer(), playing(), ...free('D'), not('timer.isRunning', { name: 'Dive' })],
          [
            act('trait.set', {
              who: who('D'),
              trait: 'topDownMover',
              setting: 'controlledBy',
              to: 'player1',
            }),
            act('trait.set', {
              who: who('D'),
              trait: 'topDownMover',
              setting: 'speedUp',
              to: f('$agile * $yard'),
            }),
            act('trait.set', {
              who: who('D'),
              trait: 'topDownMover',
              setting: 'topSpeed',
              to: f(
                'min(D.top * D.fresh, max(1.5 * $yard, D:speed + (14 + (D.quick - 50) * 0.03) * $yard / 60))',
              ),
            }),
            set('D.steered', 'yes'),
            set('$stick', '0.05'),
          ],
        ),
        rule(
          'Let go, blocked, or changed: back to the job.',
          [
            is('D.steered = yes'),
            not('timer.isRunning', { name: 'Dive' }),
            either([is('D.slot != $mine')], [is('D.with > -1')], [is('D.down > 0')], [is('$stick <= 0')]),
          ],
          [
            act('trait.set', { who: who('D'), trait: 'topDownMover', setting: 'controlledBy', to: 'rules' }),
            act('trait.set', { who: who('D'), trait: 'topDownMover', setting: 'speedUp', to: 0 }),
            set('D.steered', 'no'),
          ],
        ),
        rule('How lately the stick was held.', [defends()], [set('$stick', '$stick - 1 / 60')]),
        rule(
          'Dive: three yards towards the ball, all or nothing.',
          [
            ...mine(),
            either([phase('back')], [phase('run')]),
            ...free('D'),
            not('timer.isRunning', { name: 'Dive' }),
            when('input.pressed', { control: 'i_one' }),
          ],
          [
            act('timer.start', { name: 'Dive', seconds: 0.2 }),
            act('trait.set', { who: who('D'), trait: 'topDownMover', setting: 'controlledBy', to: 'rules' }),
            act('trait.set', { who: who('D'), trait: 'topDownMover', setting: 'speedUp', to: 0 }),
            act('trait.set', {
              who: who('D'),
              trait: 'topDownMover',
              setting: 'topSpeed',
              to: f('15 * $yard'),
            }),
            set('D.steered', 'yes'),
            set('D:speedX', `($ball_x - D:x) / max(1, ${toBall('D')}) * 14 * $yard`),
            set('D:speedY', `($ball_y - D:y) / max(1, ${toBall('D')}) * 14 * $yard`),
          ],
        ),
        rule(
          'Missed: flat on the grass, and out of the play for a second.',
          [...mine(), when('timer.finishes', { name: 'Dive' }), playing()],
          [
            set('$dive_early', 'yes'),
            set('D.down', '1.1'),
            set('D.steered', 'no'),
            set('D:speedX', 'D:speedX * 0.3'),
            set('D:speedY', 'D:speedY * 0.3'),
          ],
        ),
        rule(
          'Blocked? Each press fights a little freer.',
          [...mine(), playing(), is('D.with > -1'), when('input.pressed', { control: 'i_one' })],
          [set('D.hold', 'D.hold - 0.15')],
        ),
        rule(
          'The ball is in the air: up go your hands. A third of a second, once a second.',
          [
            ...mine(),
            phase('air'),
            ...free('D'),
            not('timer.isRunning', { name: 'Reach tired' }),
            when('input.pressed', { control: 'i_one' }),
          ],
          [
            act('timer.start', { name: 'Reach', seconds: 0.35 }),
            act('timer.start', { name: 'Reach tired', seconds: 1 }),
          ],
        ),
      ]),
      section('Tackles and hits', [
        rule(
          'Close enough to try. Once every 0.4 seconds each.',
          [
            either([phase('back')], [phase('run')]),
            is('D.down <= 0'),
            either(
              [is('D.lunges <= 0'), not('copy.timerIsRunning', { who: who('D'), name: 'Try' })],
              [is('D.lunges > 0')],
              [is('D.slot = $mine'), when('timer.isRunning', { name: 'Dive' })],
            ),
            is(
              `${toBall('D')} <= if(D.with > -1, 1, if(D.lunges > 0, 1.15, if(D.slot = $mine and timeLeft("Dive") > 0, 1.4, 1.2))) * $yard`,
            ),
            carrier(),
          ],
          [
            act('copy.startTimer', { who: who('D'), name: 'Try', seconds: 0.4 }),
            set('D.tried', '0.4'),
            // How likely: how good the two of them are, then what helps and what gets in the way.
            set(
              'D.odds',
              'if($phase = "back", 0.76, $grab) + (D.strong * 0.4 + D.skill * 0.6 - A.strong * 0.5 - A.quick * 0.5) * 0.006',
            ),
            set('D.odds', 'D.odds * if(D.with > -1, if($phase = "back", 0.12, 0.42), 1)'),
            set('D.odds', 'D.odds - if(D:y > $ball_y + 0.5 * $yard, 0.08, 0)'),
            set('D.odds', 'D.odds + if($same_way > 0.5, 0.15, 0)'),
            // Whoever read it was on the way already, and gets hold of them properly.
            set('D.odds', 'D.odds + if($read_it, 0.2, 0)'),
            // In the open there is room to get round somebody, and that is where the long runs come from. With two deep,
            // or one behind a rush, those who are left have seen it coming.
            set(
              'D.odds',
              'D.odds - if($is_a_run and $ball_y < $line_y - 5 * $yard, if($call = 3 or $call = 5, $open_deep, $open_field), 0)',
            ),
            // So is somebody who has caught it on the run, unless there is one waiting close.
            set(
              'D.odds',
              'D.odds - if($caught and $in_stride and not $is_a_run and $fumbled = no, $catch_open, 0)',
            ),
            set(
              'D.odds',
              'D.odds + if(timeLeft("Arm out") > 0, -0.4, if(timeLeft("Arm tired") > 0, 0.12, 0))',
            ),
            set('D.odds', 'if(D.slot = $mine and timeLeft("Dive") > 0, 0.95, D.odds)'),
            // A dive that gets there has the legs.
            set('D.odds', 'if(D.lunges > 0, 1, D.odds)'),
          ],
          {
            ...each('D'),
            rules: [
              rule(
                'Got them. How hard is how fast they meet.',
                [either([phase('back')], [phase('run')]), is('random(0, 1) < D.odds')],
                [
                  set('$hit_x', `($ball_x - D:x) / max(1, ${toBall('D')})`),
                  set('$hit_y', `($ball_y - D:y) / max(1, ${toBall('D')})`),
                  set(
                    '$force',
                    'max(0, (D:speedX - $ball_speed_x) * $hit_x + (D:speedY - $ball_speed_y) * $hit_y) / $yard * (0.8 + D.strong * 0.004) * if(D.slot < 4, 1.15, if(D.slot < 7, 1.05, 0.95)) * if(D.slot = $mine and timeLeft("Dive") > 0, 1.35, 1) * $hits',
                  ),
                  set('$tackler', 'D.slot'),
                  set(
                    '$gain',
                    '($line_y - $ball_y) / $yard + if($phase = "back" or D.slot = $mine and timeLeft("Dive") > 0, 0, clamp(if($ball_speed_y < -1 * $yard, 0.6, 0) + (A.strong - D.strong) * 0.02 + 0.9 * random(0, 1), 0, 3))',
                  ),
                  set('$sacked', '$phase = "back" and not $is_a_run'),
                  // Does the ball stay in the arm? How hard; from which side (it is carried in the right arm); and how
                  // well it is held: loosely with the other arm out, or by somebody about to throw. A dive takes the legs.
                  set(
                    '$jar',
                    '$force * (1 - 0.3 * ($hit_x * cos(A:direction + 90) + $hit_y * sin(A:direction + 90)))',
                  ),
                  set(
                    '$jar',
                    '$jar * if($phase = "back", 1.85, if(timeLeft("Arm tired") > 0, 1.05, 1)) * if(D.slot = $mine and timeLeft("Dive") > 0, 0.7, 1)',
                  ),
                  set('$jar', '$jar * (1 + (60 - A.skill) * 0.01)'),
                  // Falling forwards over the goal line counts, and in their arms behind our own is a safety.
                  set('$scored', '$line + $gain >= 99.9'),
                  set('$safety', '$line + $gain <= 0'),
                  set('$gain', 'min($gain, 100 - $line)'),
                ],
                {
                  rules: [
                    rule(
                      'The ball is out!',
                      [is('$jar > $holds_to'), is('$scored = no'), is('$safety = no')],
                      [
                        set('$phase', '"loose"'),
                        set('$fumbled', 'yes'),
                        set('$sacked', 'no'),
                        set('$fumbler', 'A.slot'),
                        set('$spilt_by', 'D.slot'),
                        set('$spilt_at', '$gain'),
                        set('$spilt_why', 'if(timeLeft("Arm tired") > 0, "one arm on the ball", "")'),
                      ],
                    ),
                    rule('Down.', [], end(), { otherwise: true }),
                  ],
                },
              ),
              rule(
                'Missed.',
                [either([phase('back')], [phase('run')])],
                [
                  // Beaten by an arm held out just now, or by a new way taken just now: that is worth a head start. The
                  // computer's runners do it now and then. Beaten by luck alone: half the speed is gone.
                  set(
                    '$away',
                    'if($phase = "run" and if($attacker = "person", timeLeft("Arm out") > 0 or $same_way > 0 and $same_way < 0.35, random(0, 1) < $theirs_away), $away_for, $away)',
                  ),
                  set('A:speedX', 'A:speedX * if($away > 0, 0.85, 0.5)'),
                  set('A:speedY', 'A:speedY * if($away > 0, 0.85, 0.5)'),
                ],
                {
                  otherwise: true,
                  rules: [
                    rule(
                      'Thrown to the side, for all to see.',
                      [is('D.with = -1')],
                      thrownOff('D', 'A', 'if(timeLeft("Arm out") > 0, 1.2, 1)'),
                    ),
                  ],
                },
              ),
            ],
          },
        ),
        rule(
          'Over the goal line.',
          [phase('run'), is('$ball_y <= 154')],
          [set('$scored', 'yes'), set('$gain', '100 - $line'), ...end()],
        ),
        rule(
          'Out at the side.',
          [phase('run'), either([is('$ball_x < 27')], [is('$ball_x > 613.3')])],
          [set('$gain', '($line_y - $ball_y) / $yard'), ...end()],
        ),
        rule(
          'Out over our own end line: a safety, as if they had been brought down there.',
          [either([phase('run')], [phase('back')]), is(`$ball_y > ${BOTTOM_END - 8}`)],
          [set('$safety', 'yes'), set('$gain', '-1 * $line'), ...end()],
        ),
      ]),
      section('The ball in the air', [
        rule(
          'Along the ground, and a curve above it.',
          [phase('air')],
          [
            set('$along', '1 - timeLeft("Flight") / $flight'),
            act('copy.moveTo', {
              who: who('ball_shadow'),
              x: f('lerp($from_x, $land_x, $along)'),
              y: f('lerp($from_y, $land_y, $along)'),
            }),
            act('copy.moveTo', {
              who: who('ball'),
              x: f('lerp($from_x, $land_x, $along)'),
              y: f('lerp($from_y, $land_y, $along) - 22 - sin(180 * $along) * (6 + $throw_far * 1.6)'),
            }),
            act('copy.pointAtPosition', { who: who('ball'), x: f('$land_x'), y: f('$land_y') }),
            show('ball', 'k_ball_turning'),
            // Nearer to us as it rises.
            set('ball:size', '150 + sin(180 * $along) * min(70, $throw_far * 3)'),
          ],
        ),
        rule(
          'It comes down. Who is nearer, and by how much?',
          [phase('air'), when('timer.finishes', { name: 'Flight' }), is('A.slot = $thrown_to')],
          [
            set('D.score', 'if(D.with > -1 or D.down > 0, 99, distance(D:x, D:y, $land_x, $land_y) / $yard)'),
            set('$near_us', 'distance(A:x, A:y, $land_x, $land_y) / $yard'),
            set('$near_them', 'lowest(D.score)'),
            set('$close', 'clamp((2.6362 - $near_them) / 2.6362, 0, 1)'),
            set('$cover', '0'),
          ],
          {
            rules: [
              rule(
                'How good the nearest of them is at it.',
                [is('D.score = $near_them')],
                [set('$cover', '(D.skill - 50) * 0.004'), set('$thief', 'D.slot')],
              ),
              rule(
                'Your hands are there. At the last moment they catch it; too early they only knock it down.',
                [
                  defends(),
                  when('timer.isRunning', { name: 'Reach' }),
                  is('D.slot = $mine'),
                  is('D.score < 1.7'),
                ],
                [
                  set('$knocked', 'yes'),
                  set(
                    '$loose',
                    'random(0, 1) < if(D.score > 0.9, 0.08, if(timeLeft("Reach") > 0.17, 0.75, 0.25))',
                  ),
                ],
                {
                  rules: [
                    rule('Kept!', [is('$loose = yes')], [set('$thief', '$mine'), ...takes()]),
                    rule('Knocked down.', [], [set('$incomplete', 'yes'), ...end()], { otherwise: true }),
                  ],
                },
              ),
              rule(
                'Theirs: mostly when they are nearer to it than our own man is. A throw in a hurry or too soon lands there more often.',
                [
                  is('$teaching = no'),
                  is('$land_x > 30'),
                  is('$land_x < 610'),
                  is(`$land_y > ${TOP_END + 4}`),
                  is(
                    'random(0, 1) < $close * clamp(0.08 + $cover * 0.3 + max(0, $near_us - $near_them) * $picks, 0.02, 2 * $picks)',
                  ),
                ],
                takes(),
                { otherwise: true },
              ),
              rule(
                'Caught! Now it is a run.',
                [
                  is('$land_x > 30'),
                  is('$land_x < 610'),
                  is(`$land_y > ${TOP_END + 4}`),
                  is('$near_us < 2.2'),
                  is(
                    'random(0, 1) - if($teaching and not $too_soon, 1, 0) < (0.82 + (A.skill - 50) * 0.0022 - max(0, $near_us - 0.6) * 0.42 - if($hurried, 0.02, 0)) * if($too_soon, 0.4, 1) * (1 - $close * clamp($covers + $cover + max(0, $throw_far - 12) * $covers_far + if($read_it, 0.25, 0), 0.1, 0.95))',
                  ),
                ],
                [
                  set('$caught', 'yes'),
                  set('$carrier', '$thrown_to'),
                  set('$phase', '"run"'),
                  // Straight into the hands: no step lost. Reached for: a quarter of the speed is gone.
                  set('$in_stride', '$near_us < 0.9'),
                  set('A:speedX', 'A:speedX * if($in_stride, $stride, 0.75)'),
                  set('A:speedY', 'A:speedY * if($in_stride, $stride, 0.75)'),
                  set('D.reads', '0'),
                  act('copy.hide', { who: who('ball') }),
                  play('catch'),
                ],
                { otherwise: true },
              ),
              rule('Nobody’s.', [], [set('$incomplete', 'yes'), ...end()], { otherwise: true }),
            ],
          },
        ),
        ...timingWord(),
        rule(
          'No throw to follow any more.',
          [is('$phase != "air"')],
          [act('copy.hide', { who: who('landing') }), act('copy.hide', { who: who('ball_shadow') })],
        ),
      ]),
      section('An interception, and the run back', [
        rule('Say so at once, and why.', becomes('return'), [
          set(
            '$taken_why',
            'if($too_soon, "your man was not looking yet.", if($hurried, "you threw it with somebody on you.", "too many of them were there."))',
          ),
          set(
            '$said',
            'if($kind = "punt", "Caught!", if($fumbled, "Picked up!", "Taken!")) & if($side = "defence", " Run!", " After them!")',
          ),
          ...sayLive(f('$said'), '$side = "defence"', 1.4),
        ]),
        rule(
          'The nearest of the other team gets the ring: the one with the ball is now the one to catch.',
          [
            ...becomes('return'),
            thief(),
            when('pick.nearest', { which: 'nearest', who: who('A'), to: who('D') }),
          ],
          [set('$carrier', 'A.slot')],
        ),
        rule(
          'Enter: the nearest to the ball instead.',
          [
            ours(),
            phase('return'),
            when('input.pressed', { control: 'i_two' }),
            thief(),
            when('pick.nearest', { which: 'nearest', who: who('A'), to: who('D') }),
          ],
          [set('$carrier', 'A.slot')],
        ),
        rule('Down the field, away from the nearest.', [phase('return'), thief()], [set('$swerve', '0')], {
          rules: [
            rule(
              'Somebody is in front: lean away.',
              [
                is('A.down <= 0'),
                is('A:y > $ball_y - 0.6 * $yard'),
                when('pick.nearest', { which: 'nearest', who: who('A'), to: who('D') }),
                is(`${toBall('A')} < 8 * $yard`),
              ],
              [set('$swerve', `if($ball_x < A:x, -1, 1) * (8 * $yard - ${toBall('A')}) * 0.7`)],
            ),
            rule(
              'Six yards on, and that far across.',
              [],
              go(
                'D',
                'clamp($ball_x + $swerve, 27 + 2 * $yard, 613 - 2 * $yard)',
                '$ball_y + 6 * $yard',
                '0.93',
                false,
              ),
            ),
          ],
        }),
        rule(
          'The rest of that team run along in front.',
          [phase('return'), is('D.slot != $thief')],
          go('D', 'lerp(D:x, $ball_x, 0.3)', 'max(D:y, $ball_y) + 3 * $yard', '0.85', false),
        ),
        rule(
          'The other team chase: not where the ball is, but where it will be.',
          [phase('return')],
          [
            set('A.gear', '1.12'),
            set('A.score', `min(1.5, ${toBall('A')} / (A.top + 4 * $yard))`),
            ...go(
              'A',
              // After a punt each comes down a lane of their own, which closes when they are near; once passed, they chase.
              `$ball_x + $ball_speed_x * A.score + if($kind = "punt" and A:y > $ball_y, (A.slot - 5) * $lanes * $yard * clamp((${toBall('A')} / $yard - 3) / 14, 0, 1), 0)`,
              '$ball_y + $ball_speed_y * A.score',
              undefined,
              false,
            ),
          ],
        ),
        rule(
          'Near enough to pull them down. The one you steer is better at it.',
          [
            phase('return'),
            thief(),
            is('A.down <= 0'),
            either([not('copy.timerIsRunning', { who: who('A'), name: 'Try' })], [is('A.lunges > 0')]),
            is(`${toBall('A')} <= if(A.lunges > 0, 0.95, 1.25) * $yard`),
          ],
          [
            act('copy.startTimer', { who: who('A'), name: 'Try', seconds: 0.4 }),
            set('A.tried', '0.4'),
            set(
              'A.score',
              '0.8 + (A.strong + A.skill - D.quick - D.strong) * 0.003 + if(A.steered, 0.25, 0) - if(timeLeft("Arm out") > 0, 0.4, 0)',
            ),
            set('A.score', 'if(A.lunges > 0, 1, A.score)'),
          ],
          {
            ...each('A'),
            rules: [
              rule(
                'Got them.',
                [phase('return'), is('random(0, 1) < A.score')],
                [
                  set('$hit_x', `($ball_x - A:x) / max(1, ${toBall('A')})`),
                  set('$hit_y', `($ball_y - A:y) / max(1, ${toBall('A')})`),
                  set('$downed', 'yes'),
                  ...end(),
                ],
              ),
              rule(
                'Missed.',
                [phase('return')],
                [
                  set('D:speedX', 'D:speedX * 0.5'),
                  set('D:speedY', 'D:speedY * 0.5'),
                  ...thrownOff('A', 'D', '1'),
                ],
                { otherwise: true },
              ),
            ],
          },
        ),
        rule(
          'All the way back: six points for them.',
          [phase('return'), is(`$ball_y >= ${44 + 110 * YARD}`)],
          [set('$run_back', 'yes'), ...end()],
        ),
        rule(
          'Out at the side.',
          [
            phase('return'),
            either([is('$ball_x < 27')], [is('$ball_x > 613.3')], [is(`$ball_y < ${TOP_END + 8}`)]),
          ],
          end(),
        ),
      ]),
      section('A loose ball', [
        rule('Knocked out of the arm: it goes on with the hit, and up.', becomes('loose'), [
          set('$loose_t', '0'),
          set('$tackler', '-1'),
          set(
            '$ball_speed_x',
            '$ball_speed_x * 0.4 + $hit_x * $force * 0.35 * $yard + random(-5, 5) * $yard',
          ),
          set(
            '$ball_speed_y',
            '$ball_speed_y * 0.4 + $hit_y * $force * 0.35 * $yard + random(-3, 3) * $yard',
          ),
          set('$ball_up', '0.9 * $yard'),
          set('$ball_climbs', '(5 + random(0, 2)) * $yard'),
          set('P.with', '-1'),
          set('P.lunges', '-1'),
          // A moment before each of them sees it.
          set('P.sees_it', '0.3 + (100 - P.sense) * 0.01'),
          ...['ball', 'ball_shadow'].map((name) => act('copy.show', { who: who(name) })),
          show('ball', 'k_ball_tumble'),
          ...sayLive('Loose ball!', '$side = "defence"', 1.1),
          act('camera.shake', { strength: f('min(9, $force * 0.7)'), seconds: 0.35 }),
          play('thump', 'min(100, 25 + $force * 6)'),
        ]),
        rule(
          'The two who met go down.',
          [...becomes('loose'), is('A.slot = $fumbler'), is('D.slot = $spilt_by')],
          [
            set('A.down', '1.5'),
            set('D.down', '1.1'),
            set('A:speedX', '$hit_x * (3 + $force * 0.8) * $yard'),
            set('A:speedY', '$hit_y * (3 + $force * 0.8) * $yard'),
            set('D:speedX', 'D:speedX * 0.5'),
            set('D:speedY', 'D:speedY * 0.5'),
          ],
        ),
        rule(
          'It falls, bounces and rolls.',
          [phase('loose')],
          [
            set('$loose_t', '$loose_t + 1 / 60'),
            set('$ball_x', '$ball_x + $ball_speed_x / 60'),
            set('$ball_y', '$ball_y + $ball_speed_y / 60'),
            set('$ball_climbs', '$ball_climbs - 11 * $yard / 60'),
            set('$ball_up', '$ball_up + $ball_climbs / 60'),
          ],
          {
            rules: [
              rule(
                'It is not round, so nobody knows where it bounces.',
                [is('$ball_up < 0'), is('$ball_climbs < -1.2 * $yard')],
                [
                  set('$ball_up', '0'),
                  set('$ball_climbs', '$ball_climbs * -1 * random(0.3, 0.75)'),
                  set('$ball_speed_x', '$ball_speed_x * 0.6 + random(-2.5, 2.5) * $yard'),
                  set('$ball_speed_y', '$ball_speed_y * 0.6 + random(-2.5, 2.5) * $yard'),
                ],
              ),
              rule(
                'On the grass it rolls to a stop.',
                [is('$ball_up <= 0')],
                [
                  set('$ball_up', '0'),
                  set('$ball_climbs', '0'),
                  set('$ball_speed_x', '$ball_speed_x * 0.975'),
                  set('$ball_speed_y', '$ball_speed_y * 0.975'),
                ],
                { otherwise: true },
              ),
            ],
          },
        ),
        rule(
          'Its picture and its shadow, in a ring so that nobody loses sight of it.',
          [phase('loose')],
          [
            act('copy.moveTo', { who: who('ball_shadow'), x: f('$ball_x'), y: f('$ball_y') }),
            act('copy.moveTo', { who: who('landing'), x: f('$ball_x'), y: f('$ball_y') }),
            act('copy.show', { who: who('landing') }),
            set('ring_ball:opacity', '0'),
            act('copy.moveTo', { who: who('ball'), x: f('$ball_x'), y: f('$ball_y - $ball_up') }),
            act('copy.show', { who: who('ball_shadow') }),
          ],
          {
            rules: [
              rule(
                'Nearly still.',
                [is('distance(0, 0, $ball_speed_x, $ball_speed_y) < 1.5 * $yard'), is('$ball_up <= 0')],
                [show('ball', 'k_ball_still')],
              ),
            ],
          },
        ),
        rule(
          'How near each side is.',
          [phase('loose')],
          [
            set('P.far_now', `if(P.down > 0, 9999, ${toBall('P')})`),
            set('$near_us', 'lowest(A.far_now) / $yard'),
            set('$near_them', 'lowest(D.far_now) / $yard'),
          ],
        ),
        rule(
          'Your ring goes to your nearest at once, and Enter gives it to the nearest again.',
          [phase('loose'), either([is('$loose_t < 0.02')], [when('input.pressed', { control: 'i_two' })])],
          [],
          {
            rules: [
              rule('Of the attack.', [is('A.far_now = lowest(A.far_now)')], [set('$carrier', 'A.slot')]),
              rule('Of the defence.', [is('D.far_now = lowest(D.far_now)')], [set('$mine', 'D.slot')]),
            ],
          },
        ),
        rule(
          'Nobody is told to go yet.',
          [phase('loose')],
          [set('P.goes_for_it', 'no'), set('P.rank_by', 'P.far_now')],
        ),
        ...(['A', 'D'] as const).flatMap((side) =>
          ['nearest', 'second', 'third'].map((which) =>
            rule(
              `The ${which} of ${side === 'A' ? 'the attack' : 'the defence'} goes for it.`,
              [phase('loose'), is(`${side}.rank_by = lowest(${side}.rank_by)`), is(`${side}.rank_by < 9000`)],
              [set(`${side}.goes_for_it`, 'yes'), set(`${side}.rank_by`, '9999')],
            ),
          ),
        ),
        rule(
          'Which one is yours.',
          [phase('loose')],
          [
            set('P.yours', 'no'),
            set('A.yours', 'A.slot = $carrier and $attacker = "person"'),
            set('D.yours', 'D.slot = $mine and $defender = "person"'),
          ],
        ),
        rule(
          'Everybody who sees it and is near goes to where it will be. The rest hold back, or there would be only a heap.',
          [phase('loose'), is('$loose_t > P.sees_it')],
          [
            set('P.ahead_of_it', 'min(0.6, P.far_now / max(1, P.top))'),
            set('P.want_x', '$ball_x + $ball_speed_x * P.ahead_of_it'),
            set('P.want_y', '$ball_y + $ball_speed_y * P.ahead_of_it'),
            set('P.brakes', 'no'),
            set('P.settles', '40'),
          ],
          {
            rules: [
              rule(
                'Three of a side are enough. The others step back to six yards, on the side where they are, so that the ball can be seen.',
                [is('P.goes_for_it = no')],
                [
                  set('P.pace', '0.9'),
                  set('P.want_x', '$ball_x + (P:x - $ball_x) * 6 * $yard / max(1, P.far_now)'),
                  set('P.want_y', '$ball_y + (P:y - $ball_y) * 6 * $yard / max(1, P.far_now)'),
                ],
              ),
            ],
          },
        ),
        rule(
          'A dive for it. You: the same button as for a tackle. The others: when somebody of the other side is near it too.',
          [
            phase('loose'),
            ...free('P'),
            is('$loose_t > P.sees_it'),
            is(`${toBall('P')} < 2.6 * $yard`),
            is('$ball_up < 1.2 * $yard'),
          ],
          [],
          {
            rules: [
              rule(
                'Now.',
                [
                  either(
                    [is('P.yours = yes'), when('input.pressed', { control: 'i_one' })],
                    [
                      is('P.yours = no'),
                      is('P.far_now < 1.6 * $yard'),
                      is('max($near_us, $near_them) < 3.5'),
                    ],
                  ),
                ],
                [
                  act('trait.set', {
                    who: who('P'),
                    trait: 'topDownMover',
                    setting: 'controlledBy',
                    to: 'rules',
                  }),
                  act('trait.set', { who: who('P'), trait: 'topDownMover', setting: 'speedUp', to: 0 }),
                  act('trait.set', {
                    who: who('P'),
                    trait: 'topDownMover',
                    setting: 'topSpeed',
                    to: f('20 * $yard'),
                  }),
                  set('P.steered', 'no'),
                  set('P.lunges', '0.3'),
                  set('P.want_x', '$ball_x + $ball_speed_x * 0.15'),
                  set('P.want_y', '$ball_y + $ball_speed_y * 0.15'),
                  set(
                    'P.goes',
                    'min(12 * $yard, P:speed + 4 * $yard) / max(1, distance(P:x, P:y, P.want_x, P.want_y))',
                  ),
                  set('P:speedX', '(P.want_x - P:x) * P.goes'),
                  set('P:speedY', '(P.want_y - P:y) * P.goes'),
                  act('copy.turn', { who: who('P'), direction: f('angle(0, 0, P:speedX, P:speedY) + 90') }),
                ],
              ),
            ],
          },
        ),
        rule(
          'Dived past it: down for a moment.',
          [phase('loose'), is('P.lunges <= 0'), is('P.lunges > -0.017')],
          [set('P.down', '0.7'), set('P:speedX', 'P:speedX * 0.3'), set('P:speedY', 'P:speedY * 0.3')],
        ),
        rule(
          'Who can reach it now? The nearest has the first hand on it.',
          [phase('loose'), is('$loose_t > 0.2')],
          [
            set(
              'P.far_now',
              `if(P.down > 0 or P.slips > $loose_t or $ball_up > 0.9 * $yard or ${toBall('P')} > if(P.lunges > 0, 1.3, 0.8) * $yard, 9999, ${toBall('P')})`,
            ),
          ],
          {
            rules: [
              rule(
                'A hand on it.',
                [is('P.far_now = lowest(P.far_now)'), is('P.far_now < 9000')],
                [set('P.slips', '$loose_t + 0.35')],
                {
                  ...each('P'),
                  rules: [
                    rule(
                      'It slips away again. Falling on it is surer than bending down for it, and a slow ball surer than a quick one.',
                      [
                        phase('loose'),
                        is(
                          'random(0, 1) > 0.1 + P.skill * 0.005 + if(P.lunges > 0, 0.25, 0) - distance(0, 0, $ball_speed_x, $ball_speed_y) / $yard * 0.05 + max(0, $loose_t - 2.5)',
                        ),
                      ],
                      [
                        set('$ball_speed_x', 'P:speedX * 0.4 + random(-3, 3) * $yard'),
                        set('$ball_speed_y', 'P:speedY * 0.4 + random(-3, 3) * $yard'),
                        set('$ball_climbs', 'random(1.5, 3) * $yard'),
                      ],
                    ),
                    rule(
                      'Held. In a dive that is the end of the play; on their feet they run on.',
                      [phase('loose')],
                      [
                        set('$fell_on_it', 'P.lunges > 0'),
                        set('$who_has_it', 'P.shirt'),
                        set('$land_x', '$ball_x'),
                        set('$land_y', '$ball_y'),
                        set('$ball_up', '0'),
                        set('P.lunges', '-1'),
                        act('copy.hide', { who: who('ball') }),
                        act('copy.hide', { who: who('ball_shadow') }),
                      ],
                      { otherwise: true },
                    ),
                  ],
                },
              ),
            ],
          },
        ),
        rule(
          'Theirs, on the grass: the drive is over. In our end, it is a touchdown.',
          [phase('loose'), is('$who_has_it >= 0'), is('D.shirt = $who_has_it')],
          [set('$thief', 'D.slot'), ...takes()],
          {
            pace: { kind: 'once' },
            rules: [
              rule(
                'Fell on it.',
                [is('$fell_on_it = yes')],
                [set('$run_back', `$ball_y >= ${44 + 110 * YARD}`), ...end()],
              ),
            ],
          },
        ),
        rule(
          'Kept: the same side has it.',
          [phase('loose'), is('$who_has_it >= 0'), is('A.shirt = $who_has_it')],
          [
            set('$carrier', 'A.slot'),
            set('$gain', '($line_y - $ball_y) / $yard'),
            // On the last try, or on a try for two, only the one who dropped it may take it further.
            set(
              '$gain',
              'if(($down = 4 or $kind = "two") and A.slot != $fumbler, min($gain, $spilt_at), $gain)',
            ),
          ],
          {
            rules: [
              rule(
                'Fell on it.',
                [is('$fell_on_it = yes')],
                [
                  set('$scored', '$line + $gain >= 99.9'),
                  set('$safety', '$line + $gain <= 0'),
                  set('$gain', 'min($gain, 100 - $line)'),
                  ...end(),
                ],
              ),
              rule(
                'Picked it up: a run like any other.',
                [],
                [set('$phase', '"run"'), set('$is_a_run', 'no'), set('$caught', 'yes'), set('D.reads', '0')],
                { otherwise: true },
              ),
            ],
          },
        ),
        rule(
          'Nobody’s: out at the side or at an end.',
          [
            phase('loose'),
            either(
              [is('$ball_x < 27')],
              [is('$ball_x > 613.3')],
              [is(`$ball_y < ${TOP_END}`)],
              [is(`$ball_y > ${BOTTOM_END}`)],
            ),
          ],
          [set('$fell_on_it', 'yes'), set('$out', 'yes')],
          {
            rules: [
              rule(
                'Out of their end: their ball, on the 20.',
                [is('$ball_y <= 154')],
                [set('$taken', 'yes'), set('$lost_it', 'yes'), set('$incomplete', 'yes'), ...end()],
              ),
              rule(
                'Out of our own end: a safety.',
                [is(`$ball_y >= ${44 + 110 * YARD}`)],
                [set('$safety', 'yes'), set('$gain', '-1 * $line'), ...end()],
                { otherwise: true },
              ),
              rule(
                'At the side: it stays with those who had it, no further on than where it was dropped.',
                [],
                [set('$gain', 'min($spilt_at, ($line_y - $ball_y) / $yard)'), ...end()],
                { otherwise: true },
              ),
            ],
          },
        ),
        rule('Nobody has fallen on it yet.', becomes('back'), [
          set('$who_has_it', '-1'),
          set('$out', 'no'),
          set('P.slips', '0'),
        ]),
        rule(
          'And while they run with it, it is nobody’s to pick up.',
          [either([phase('run')], [phase('return')])],
          [set('$who_has_it', '-1'), set('P.slips', '0')],
        ),
      ]),
      section('Kicks', [
        rule('Everybody is in place. The ball is held, and the crowd goes quiet.', becomes('kick'), [
          ...['kicked', 'kick_good'].map((name) => set(`$${name}`, 'no')),
          set('$kick_t', '0'),
          set('$aim', '0'),
          set('$kick_far', 'if($kind = "point", 32, 117 - $line)'),
          act('copy.show', { who: who('hint_band') }),
          act('text.set', {
            who: who('hint'),
            text: f(
              'if($attacker = "computer", if($kind = "punt", "They punt. You catch it: run it back!", "They try a kick from " & round($kick_far) & " yards."), if($kind = "punt", if($line >= 48, "Over the gold: down just short of their end. To the right is too far.", "Kick when the marker is over the gold: as far as you can."), "Kick when the marker is over the gold."))',
            ),
          }),
          act('timer.start', { name: 'Kick', seconds: 1.3 }),
          zoom('if($camera = "always wide", 100, if($kind = "punt", 150, 140))', 0),
          act('copy.show', { who: who('ball') }),
          show('ball', 'k_ball_still'),
        ]),
        rule(
          'The scale: gold is where it would be good. For a kick at goal, the further, the narrower.',
          [...becomes('kick'), ours()],
          [act('copy.show', { who: who('SWING') }), show('TI', 'k_tick')],
          {
            rules: [
              rule(
                'A punt has no posts: gold is the middle.',
                [is('$kind = "punt"'), is('abs(TI.aside) <= 2.2')],
                [show('TI', 'k_tick_good')],
              ),
              rule(
                'Within the posts.',
                [
                  is('$kind != "punt"'),
                  is('abs(TI.aside) <= angle(0, 0, $kick_far, 3.08) + 0.2'),
                  is('$kick_far <= 62'),
                ],
                [show('TI', 'k_tick_good')],
              ),
            ],
          },
        ),
        rule(
          'For a punt the kicker stands further back, and nobody kneels.',
          [...becomes('kick'), is('$kind = "punt"')],
          [set('$mine', '10')],
          {
            rules: [
              rule(
                'The one who catches it is a long way off.',
                [is('D.slot = 10')],
                [
                  act('copy.moveTo', {
                    who: who('D'),
                    x: MIDDLE,
                    y: f(`max(${44 + 14 * YARD}, $line_y - 36 * $yard)`),
                  }),
                ],
              ),
              rule(
                'The kicker.',
                [is('A.slot = 8')],
                [act('copy.moveTo', { who: who('A'), x: MIDDLE, y: f('$line_y + 13 * $yard') })],
              ),
              rule(
                'The one who would kneel helps in front.',
                [is('A.slot = 0')],
                [
                  act('copy.moveTo', {
                    who: who('A'),
                    x: f(`${MIDDLE} - 3.5 * $yard`),
                    y: f('$line_y + 6 * $yard'),
                  }),
                ],
              ),
            ],
          },
        ),
        rule(
          'The marker swings.',
          [phase('kick'), is('$kicked = no')],
          [
            set('$kick_t', '$kick_t + 1 / 60'),
            set('$aim', 'sin($kick_t * 220)'),
            set('needle:x', `${MIDDLE} + $aim * 120`),
            act('copy.moveTo', {
              who: who('ball'),
              x: MIDDLE,
              y: f('$line_y + if($kind = "punt", 4, 7 * $yard)'),
            }),
          ],
        ),
        rule(
          'You kick. Ten degrees from end to end, and nobody’s foot is perfect. But what counts is what was seen: over the gold at the press, or a twentieth of a second before it, is good.',
          [
            phase('kick'),
            is('$kicked = no'),
            is('$kick_t > 0.3'),
            ours(),
            when('input.pressed', { control: 'i_one' }),
          ],
          [
            set('$miss', `$aim * 10 + 0.6 * ${BELL}`),
            set('$kicked', 'yes'),
            // The posts, in degrees from the middle.
            set('$posts_at', 'angle(0, 0, $kick_far, 3.08)'),
            set(
              '$aim',
              'min(abs($aim), abs(sin(($kick_t - 1 / 60) * 220)), abs(sin(($kick_t - 2 / 60) * 220)), abs(sin(($kick_t - 3 / 60) * 220)))',
            ),
          ],
          {
            rules: [
              rule(
                'Seen over the gold.',
                [is('$kind != "punt"'), is('$kick_far <= 62'), is('$aim * 10 < $posts_at + 0.5')],
                [set('$miss', 'clamp($miss, -0.93 * $posts_at, 0.93 * $posts_at)')],
              ),
            ],
          },
        ),
        rule(
          'The computer kicks.',
          [
            phase('kick'),
            is('$kicked = no'),
            when('timer.finishes', { name: 'Kick' }),
            is('$attacker = "computer"'),
          ],
          [set('$miss', `if($kind = "punt", 5, 3.3) * ${BELL}`), set('$kicked', 'yes')],
        ),
        rule(
          'How far, how long, and whether it is good. All settled as the foot goes through.',
          [is('$kicked = yes'), phase('kick')],
          [
            set('$kick_t', '0'),
            set('$along', '0'),
            // When the foot meets the ball: a punt is snapped, caught, dropped and kicked; for the other, two steps.
            set('$foot_at', 'if($kind = "punt", 0.77, 0.5)'),
            set('$from_y', '$line_y'),
            act('copy.hide', { who: who('SWING') }),
            // A punt: 46 yards at best, or to die on their 6. Short of the gold is short, past it is too far. The rest is the bounce.
            set('$roll', '4 + random(-3, 4)'),
            set(
              '$punt_to',
              `min($line + 46, 90) - 0.8 * abs($miss) + if($miss > 2.2, 4, if($miss < -2.2, -2, 0)) * (abs($miss) - 2.2) + 0.8 * ${BELL} + $roll`,
            ),
            set('$punt_to', 'max($line + 12, min(108, $line + 58, $punt_to))'),
            set(
              '$kick_good',
              '$kind != "punt" and $kick_far <= 62 and abs(sin($miss) / cos($miss)) * $kick_far < 3.08',
            ),
            set(
              '$throw_far',
              'if($kind = "punt", $punt_to - $roll - $line + 12, if($kick_far > 62, 58, $kick_far))',
            ),
            set('$kick_air', '0.8 + $throw_far / 38'),
            act('text.set', { who: who('hint'), text: '' }),
            act('copy.hide', { who: who('hint_band') }),
          ],
          { pace: { kind: 'once' } },
        ),
        rule(
          'The run-up, and the leg through it.',
          [phase('kick'), is('$kicked = yes'), is('A.slot = 8')],
          [set('$kick_t', '$kick_t + 1 / 60'), act('copy.turn', { who: who('A'), direction: 270 })],
          {
            rules: [
              rule(
                'A punt. The ball comes back to the hands; from there to the foot it is in the pictures.',
                [is('$kind = "punt"')],
                [
                  act('copy.moveTo', {
                    who: who('ball'),
                    x: f(`lerp(${MIDDLE}, ${MIDDLE} + 9.8, clamp($kick_t / 0.35, 0, 1))`),
                    y: f('lerp($line_y + 4, $line_y + 13 * $yard - 14.5, clamp($kick_t / 0.35, 0, 1))'),
                  }),
                ],
              ),
              rule(
                'From the ground: two steps, the left foot beside the ball, and through it.',
                [is('$kind != "punt"')],
                [
                  act('copy.moveTo', {
                    who: who('A'),
                    x: f('lerp(A:x, 311, 0.2)'),
                    y: f('lerp(A:y, $line_y + 7 * $yard + 7, 0.2)'),
                  }),
                ],
              ),
              rule(
                'Thump: it leaves from the foot.',
                [is('$kick_t > $foot_at')],
                [
                  play('thump', '90'),
                  act('copy.show', { who: who('ball') }),
                  act('copy.show', { who: who('ball_shadow') }),
                  show('ball', 'k_ball_turning'),
                  act('camera.shake', { strength: 3, seconds: 0.18 }),
                  zoom('if($kind = "punt", 130, 100)', 0.6),
                ],
                { pace: { kind: 'once' } },
              ),
              rule(
                'And a puff of turf.',
                [is('$kick_t > $foot_at')],
                [
                  act('copy.create', {
                    thing: 'g_turf',
                    at: who('A'),
                    dx: 10,
                    dy: f('random(-3, 3)'),
                    ahead: 0,
                  }),
                  act('copy.launch', {
                    who: { ref: 'g_turf', as: 'new' },
                    direction: f('270 + random(-70, 70)'),
                    speed: f('random(3, 8) * $yard'),
                  }),
                ],
                { pace: { kind: 'once' }, loop: { kind: 'repeat', times: 9 } },
              ),
            ],
          },
        ),
        rule(
          'From the catch to the foot, the ball is in the pictures of the kicker.',
          [
            phase('kick'),
            is('$kind = "punt"'),
            is('$kicked = yes'),
            is('$kick_t > 0.35'),
            is('$kick_t <= $foot_at'),
          ],
          [act('copy.hide', { who: who('ball') })],
        ),
        rule(
          'The ball in the air, larger as it comes up to us, with its shadow on the grass.',
          [phase('kick'), is('$kicked = yes'), is('$kick_t > $foot_at')],
          [
            set('$along', 'min(1, ($kick_t - $foot_at) / $kick_air)'),
            set('$from_y', '$line_y + if($kind = "punt", 12, 7) * $yard'),
            // From the foot, which is to the right of the middle and off the ground.
            set('$from_x', `${MIDDLE} + if($kind = "punt", 12, 0)`),
            set('$land_x', `${MIDDLE} + sin($miss) / cos($miss) * $throw_far * $yard`),
            set('$land_y', '$from_y - $throw_far * $yard'),
            set(
              '$kick_up',
              'sin(180 * $along) * $throw_far * 1.5 + if($kind = "punt", 5 * (1 - $along), 34 * $along)',
            ),
            act('copy.moveTo', {
              who: who('ball_shadow'),
              x: f(`lerp($from_x, $land_x, $along)`),
              y: f('lerp($from_y, $land_y, $along)'),
            }),
            act('copy.moveTo', {
              who: who('ball'),
              x: f(`lerp($from_x, $land_x, $along)`),
              y: f('lerp($from_y, $land_y, $along) - $kick_up'),
            }),
            set('ball:size', '140 + $kick_up * if($kind = "punt", 2.3, 0.9)'),
            act('copy.show', { who: who('ball_shadow') }),
          ],
        ),
        rule(
          'A punt is caught, unless it comes down by their goal line: then they had better leave it. It is a play like any other now, the other way.',
          [
            phase('kick'),
            is('$kind = "punt"'),
            is('$kicked = yes'),
            is('$kick_t > $foot_at + $kick_air'),
            is('$punt_to - $roll < 92'),
            is('D.slot = 10'),
          ],
          [
            set('$thief', '10'),
            act('copy.hide', { who: who('ball_shadow') }),
            show('ball', 'k_ball_still'),
            set('ball:size', '140'),
            act('copy.moveTo', { who: who('D'), x: f('$land_x'), y: f('$land_y') }),
            ...takes(),
          ],
          { pace: { kind: 'once' } },
        ),
        rule(
          'Under it, in good time.',
          [
            phase('kick'),
            is('$kind = "punt"'),
            is('$kicked = yes'),
            is('$along > 0.75'),
            is('$along < 1'),
            is('$punt_to - $roll < 92'),
            is('D.slot = 10'),
          ],
          [set('D:x', 'lerp(D:x, $land_x, 0.15)'), set('D:y', 'lerp(D:y, $land_y, 0.15)')],
        ),
        rule(
          'A punt lands, hops twice, and rolls until somebody puts a hand on it.',
          [phase('kick'), is('$kind = "punt"'), is('$kicked = yes'), is('$kick_t > $foot_at + $kick_air')],
          [
            set('$rolls', 'clamp(($kick_t - $foot_at - $kick_air) / 0.9, 0, 1)'),
            set('$rolls_to', '$land_y - $roll * $yard * (1 - pow(1 - $rolls, 2))'),
            set('ball_shadow:y', '$rolls_to'),
            set('ball:y', '$rolls_to - abs(sin($rolls * 450)) * 13 * (1 - $rolls)'),
            set('ball:size', '140'),
            show('ball', 'k_ball_tumble'),
          ],
        ),
        rule('Nobody is jumping.', [], [set('$jumping', 'no')]),
        rule(
          'They jump to block it; ours hold them.',
          [
            phase('kick'),
            is('$kicked = yes'),
            is('$kick_t > $foot_at - 0.1'),
            is('$kick_t < $foot_at + 0.5'),
          ],
          [set('$jumping', 'yes')],
          {
            rules: [
              rule(
                'Arms up, off the ground.',
                [is('D.slot < 6')],
                [
                  show('D', 'k_their_heavy_block_kick'),
                  set('D:y', '$line_y - 1.4 * $yard - 9 * sin(180 * ($kick_t - $foot_at + 0.1) / 0.6)'),
                ],
              ),
              rule('And ours.', [is('A.slot > 0'), is('A.slot != 8')], [show('A', 'k_our_heavy_block')]),
            ],
          },
        ),
        rule(
          'Under a punt everybody runs after it.',
          [
            phase('kick'),
            is('$kind = "punt"'),
            is('$kicked = yes'),
            is('$kick_t > $foot_at + if(A.slot = 8, 0.3, -0.2)'),
          ],
          [
            ...go(
              'A',
              'clamp($land_x + (A.slot - 5) * 3.2 * $yard, 40, 600)',
              'max($land_y - ($roll - 1.5) * $yard + abs(A.slot - 5) * $yard, A:y - 8 * $yard)',
              undefined,
              false,
            ),
            ...go(
              'D',
              'if(D.slot = 10, $land_x + if($punt_to - $roll < 92, 0, 6 * $yard), clamp($land_x + (D.slot - 4.5) * 3.8 * $yard, 40, 600))',
              'if(D.slot = 10, $land_y, max($land_y + (4 + abs(D.slot - 5)) * $yard, D:y - 7 * $yard))',
              undefined,
              false,
            ),
          ],
        ),
        rule(
          'The board makes room for the posts.',
          [phase('kick'), is('$kicked = yes'), is('$kind != "punt"'), is('$along > 0.3')],
          [act('copy.hide', { who: who('BOARD') })],
        ),
        rule(
          'And comes back.',
          [either([phase('call')], [is('$since > 0.3')])],
          [act('copy.show', { who: who('BOARD') })],
          { pace: { kind: 'once' } },
        ),
        rule(
          'It comes down, or it is through.',
          [
            phase('kick'),
            is('$kicked = yes'),
            is('$kick_t >= $foot_at + $kick_air + if($kind = "punt", 0.9, 0)'),
          ],
          [
            ...end(),
            act('copy.hide', { who: who('SWING') }),
            act('copy.hide', { who: who('ball_shadow') }),
            show('ball', 'k_ball_still'),
            set('ball:size', '140'),
            act('timer.start', { name: 'After', seconds: f('if($kind = "punt", 2.2, 3.2)') }),
          ],
        ),
        rule(
          'Pinned deep: that is as good as a big gain.',
          [
            ...becomes('over'),
            is('$kind = "punt"'),
            is('$taken = no'),
            is('$punt_to >= 89.5'),
            is('$punt_to < 100'),
          ],
          [play('cheer', '60')],
        ),
        rule('The crowd has held its breath.', [...becomes('over'), is('$kind != "punt"'), kicking()], [], {
          rules: [
            rule('Good.', [is('$kick_good = ($side = "attack")')], [play('cheer', '80')]),
            rule('Oh.', [], [play('groan', '80')], { otherwise: true }),
          ],
        }),
      ]),
      section('Legs', [
        rule(
          'Nobody sprints for ever: flat out costs two parts in a hundred of your top speed each second, and three with the ball.',
          [playing(), is('P:speed > 0.8 * P.top')],
          [
            set(
              'P.fresh',
              'max(0.86, P.fresh - if(distance(P:x, P:y, $ball_x, $ball_y) < 1 and $phase = "run", 0.03, 0.02) / 60)',
            ),
          ],
        ),
        rule('Which side each is on.', lined(), [set('A.side', '1'), set('D.side', '2')]),
        rule('Rested, for each new play.', lined(), [
          set('P.fresh', '1'),
          set('P.lunges', '-1'),
          set('P.chased', '0'),
        ]),
        rule(
          'Nobody turns on the spot: speed changes only so fast.',
          [moving(), ...['P.with = -1', 'P.steered = no', 'P.lunges <= 0'].map(is)],
          [
            set('P.far', 'distance(P:x, P:y, P.want_x, P.want_y)'),
            set(
              'P.goes',
              'if(P.down > 0 or P.far < 0.01, 0, min(P.top * P.gear * P.fresh * P.pace, P.settles * P.far, if(P.brakes, sqrt(1.5 * (9 + (P.quick - 50) * 0.03) * $yard * P.far), 9999))) / max(0.01, P.far)',
            ),
            set('P.turn_x', '(P.want_x - P:x) * P.goes - P:speedX'),
            set('P.turn_y', '(P.want_y - P:y) * P.goes - P:speedY'),
            set(
              'P.share',
              'min(1, (9 + (P.quick - 50) * 0.03) * $yard / 60 / max(0.01, distance(0, 0, P.turn_x, P.turn_y)))',
            ),
            set('P:speedX', 'P:speedX + P.turn_x * min(1, P.share * P.nimble)'),
            set('P:speedY', 'P:speedY + P.turn_y * P.share'),
          ],
        ),
      ]),
      section('Bodies are solid', [
        rule(
          'While they play, and for a moment after the whistle.',
          [],
          [
            set(
              '$solid',
              '$phase = "over" and $since < 0.6 or $phase = "back" or $phase = "air" or $phase = "run" or $phase = "return" or $phase = "loose"',
            ),
          ],
        ),
        rule('How lately they tried.', [is('P.tried > 0')], [set('P.tried', 'P.tried - 1 / 60')]),
        rule(
          'Who has the ball, and who is free to hit or be hit.',
          [is('$solid = yes')],
          [set('P.has_it', `${toBall('P')} < 1`), set('P.can_hit', 'P.with = -1 and P.tried <= 0')],
        ),
        rule(
          'Nobody stands in anybody. Whoever does is pushed out, each by half; a pair who block give way less, and the runner gives way only to them.',
          [
            is('$solid = yes'),
            is('abs(P:x - P~:x) < 19'),
            is('abs(P:y - P~:y) < 15.5'),
            is(`${near('P', 'P~')} < ${roomFor('P~')}`),
            ...stands('P'),
            ...stands('P~'),
            // A hand-off is two people in one place, and so are a pair who block each other.
            either(
              [is('$phase != "back"')],
              [is('$is_a_run = no')],
              [is(`${toBall('P')} > 1`), is(`${toBall('P~')} > 1`)],
            ),
            either([is('P.with = -1')], [is('P.with != P~.slot')], [is('P~.with != P.slot')]),
          ],
          [
            // Each of these is worked out for every two of them before the next, so they share no Value.
            set(
              'P:x',
              `P:x + ${pushed('x', 'P~')} + if(P:x = P~:x and P:y = P~:y, sign(P.slot - P~.slot), 0)`,
            ),
            set('P:y', `P:y + ${pushed('y', 'P~')}`),
            // And they stop running into each other.
            set('P:speedX', `P:speedX + if(${toBall('P')} < 1, 0, ${pushed('x', 'P~')} * 4)`),
            set('P:speedY', `P:speedY + if(${toBall('P')} < 1, 0, ${pushed('y', 'P~')} * 4)`),
          ],
        ),
        rule(
          'A lane opens: a pair in front of the runner go to one side, both together, before the runner is there.',
          [
            phase('run'),
            is('D.with > -1'),
            is('A.slot = D.with'),
            is('abs(A:x - $ball_x) < 1.9 * $yard'),
            is('A:y < $ball_y + 0.6 * $yard'),
            is('A:y > $ball_y - 3.5 * $yard'),
          ],
          [
            set('D.aside', 'if(D:x + A:x < 2 * $ball_x, -1, 1) * $lane / 60 * $yard'),
            set('D:x', 'D:x + D.aside'),
            set('A:x', 'A:x + D.aside'),
          ],
        ),
        rule(
          'And so does anybody of theirs who has nobody to block.',
          [
            phase('run'),
            is('A.with = -1'),
            is('A.slot != $carrier'),
            is('abs(A:x - $ball_x) < 1.9 * $yard'),
            is('A:y < $ball_y + 0.6 * $yard'),
            is('A:y > $ball_y - 3 * $yard'),
          ],
          [set('A:x', 'A:x + if(A:x < $ball_x, -1, 1) * $lane / 60 * $yard')],
        ),
        rule(
          'No lane: against the back of one of their own, the runner is held up.',
          [
            phase('run'),
            is('A.slot != $carrier'),
            is('A:y < $ball_y + 2'),
            is('distance(0, 0, (A:x - $ball_x) / 16.5, (A:y - $ball_y) / 13.5) < 1.2'),
            is('A.down <= 0'),
          ],
          [set('$held_up', '2')],
        ),
        rule(
          'And goes no faster than they can lean.',
          [phase('run'), is('$held_up > 0'), carrier()],
          [set('$held_up', '$held_up - 1'), set('A:speedY', 'max(A:speedY, -1 * $lean_on * $yard)')],
        ),
        rule(
          'Who is thrown, or dives, goes through nobody: whoever stands there is knocked aside.',
          [
            phase('over'),
            is('$since < 1.5'),
            is('abs(P:x - P~:x) < 19'),
            is('abs(P:y - P~:y) < 15.5'),
            is(`${near('P', 'P~')} < 1.1`),
            either(...LIES.map((look) => [is(`P:look = "${look}"`)])),
            ...stands('P~'),
          ],
          [
            set(
              'P~:x',
              'P~:x + if(P~:x > P:x or P~:x = P:x and P~.slot > P.slot, 1, -1) * if(P:speed > 60, 3.2, 1.2)',
            ),
          ],
        ),
        rule(
          'Whoever lies in the runner’s way is pushed aside, not walked over.',
          [phase('run'), carrier(), is('D.down > 0'), is(`${near('D', 'A')} < 1`)],
          [set('D:x', 'D:x + if(D:x > A:x, 1.6, -1.6)')],
        ),
        rule(
          'And after an interception.',
          [phase('return'), thief(), is('A.down > 0'), is(`${near('A', 'D')} < 1`)],
          [set('A:x', 'A:x + if(A:x > D:x, 1.6, -1.6)')],
        ),
        rule(
          'Over the line, and somebody was still in the way: they bounce off.',
          [
            ...becomes('over'),
            is('$scored = yes'),
            is('$tackler < 0'),
            carrier(),
            ...free('D'),
            is(`${distance('D', 'A')} < 2 * $yard`),
          ],
          thrownOff('D', 'A', '1.1'),
        ),
      ]),
      section('Fouls', foulRules()),
      section('The show', [
        rule(
          'A tackle: the ball stays, and the man goes flying.',
          [...becomes('over'), is('$tackler >= 0'), carrier(), is('D.slot = $tackler')],
          [
            act('copy.launchTo', {
              who: who('A'),
              x: f('A:x + $hit_x * 100'),
              y: f('A:y + $hit_y * 100'),
              speed: f('(3 + $force * 1.05) * $yard'),
            }),
            act('copy.launchTo', {
              who: who('D'),
              x: f('D:x + $hit_x * 100'),
              y: f('D:y + $hit_y * 100'),
              speed: f('(1.5 + $force * 0.35) * $yard'),
            }),
            show('A', 'k_our_runner_flung'),
            show('D', 'k_their_back_tackle'),
            act('copy.turn', { who: who('A'), direction: f('A:direction + 90') }),
            act('camera.shake', { strength: f('min(9, $force * 0.7)'), seconds: 0.35 }),
            play('thump', 'min(100, 25 + $force * 6)'),
          ],
          {
            rules: [
              rule(
                'A big one: the picture jumps.',
                [is('$force > 15')],
                [
                  {
                    ...act('juice.play', { who: who('A') }),
                    juice: { preset: 'hit', strength: 4, parts: { flash: null, burst: null } },
                  },
                ],
              ),
            ],
          },
        ),
        rule(
          'The run back ends on the grass.',
          [...becomes('over'), is('$downed = yes'), thief()],
          [
            act('copy.launchTo', {
              who: who('D'),
              x: f('D:x + $hit_x * 100'),
              y: f('D:y + $hit_y * 100'),
              speed: f('6 * $yard'),
            }),
            show('D', 'k_their_back_tackle'),
            act('camera.shake', { strength: 4, seconds: 0.25 }),
            play('thump', '70'),
          ],
        ),
        rule(
          'Rays behind the two of them, for a big one.',
          [...justAfter(), is('$tackler >= 0'), is('$force > 15'), carrier()],
          [act('copy.create', { thing: 't_burst', at: who('A'), dx: 0, dy: -8, ahead: 0 })],
          { pace: { kind: 'once' } },
        ),
        rule(
          'Turf flies, more of it for a harder one. It starts beside them, and is drawn behind them.',
          [...justAfter(), is('$tackler >= 0'), is('$force > 6'), carrier()],
          [
            set('$turf_way', 'angle(0, 0, $hit_x, $hit_y) + random(-110, 110)'),
            act('copy.create', {
              thing: 'g_turf',
              at: who('A'),
              dx: f('cos($turf_way) * 18'),
              dy: f('sin($turf_way) * 14'),
              ahead: 0,
            }),
            act('copy.launch', {
              who: { ref: 'g_turf', as: 'new' },
              direction: f('$turf_way'),
              speed: f('(5 + random(0, 1) * $force * 0.7) * $yard'),
            }),
            act('copy.setProperty', {
              who: { ref: 'g_turf', as: 'new' },
              property: 'size',
              to: f('random(70, 130)'),
            }),
          ],
          { pace: { kind: 'once' }, loop: { kind: 'repeat', times: f('min(22, round($force * 1.3))') } },
        ),
        rule(
          'And a scrape is left where they slide.',
          [...becomes('over'), is('$tackler >= 0'), is('$force > 9'), carrier()],
          [
            act('copy.moveToCopy', { who: who('scrape'), target: who('A') }),
            act('copy.turn', { who: who('scrape'), direction: f('angle(0, 0, $hit_x, $hit_y)') }),
            act('copy.show', { who: who('scrape') }),
          ],
        ),
        rule(
          'It is as long as the slide.',
          [whistle()],
          [set('scrape:fill', '100 * distance($ball_x, $ball_y, SCR:x, SCR:y) / 61')],
        ),
        rule(
          'Up in the air: nearer to us, so larger; and a really big one turns right over.',
          [whistle(), carrier(), is('A:look = "Flung"')],
          [
            set('A:size', '100 + min(26, $force * 1.6) * sin(180 * clamp($since / 0.5, 0, 1))'),
            set('A:angle', 'A:angle + if($force > 15, 12, 0)'),
          ],
        ),
        rule('Down again.', [whistle(), carrier(), is('A:look != "Flung"')], [set('A:size', '100')]),
        rule(
          'Dropped: the ball lies on the grass.',
          [...becomes('over'), is('$incomplete = yes'), is('$lost_it = no')],
          [
            act('copy.moveTo', { who: who('ball'), x: f('$land_x + 12'), y: f('$land_y + 5') }),
            show('ball', 'k_ball_still'),
          ],
        ),
        rule(
          'Six points.',
          [...becomes('over'), points()],
          [
            set(
              '$us',
              '$us + if($safety and $side = "defence", 2, 0) + if($side = "attack" and $scored or $side = "defence" and $run_back, if($kind = "two", 2, 6), 0)',
            ),
            set(
              '$them',
              '$them + if($safety and $side = "attack", 2, 0) + if($side = "defence" and $scored or $side = "attack" and $run_back, if($kind = "two", 2, 6), 0)',
            ),
          ],
        ),
        rule(
          'Three for a kick, one for the short one after a touchdown.',
          [...becomes('over'), is('$kick_good = yes'), kicking()],
          [
            set('$us', '$us + if($side = "attack", if($kind = "goal", 3, 1), 0)'),
            set('$them', '$them + if($side = "defence", if($kind = "goal", 3, 1), 0)'),
          ],
        ),
        rule(
          'The mark, where it counts.',
          [
            phase('over'),
            is('$incomplete = no'),
            // After a run back the banner says how far.
            is('$taken = no'),
            is('$run_back = no'),
            is('$dead = no'),
            either([is('$kind = "play"')], [is('$kind = "two"')]),
            is('$scored = no'),
            is('$since > if($fumbled and $fell_on_it, 1.1, 0.4)'),
          ],
          [
            // On a plate of its own under the banner, or over it when the banner is at the foot: never among the players.
            ...['marker', 'marker_words'].map((name) => act('copy.show', { who: who(name) })),
            set('marker:y', 'if($at_foot, 246, 98)'),
            set('marker_words:y', 'if($at_foot, 245, 97)'),
            act('text.set', {
              who: who('marker_words'),
              text: f(
                'if($gain >= 0.5, "+", "") & round($gain) & if(abs(round($gain)) = 1, " yard", " yards")',
              ),
            }),
          ],
        ),
        rule(
          'Say what happened.',
          becomes('over'),
          [
            play('whistle', '45'),
            // Each line overrules the ones above it.
            set('$said', 'if($gain < 0.5, if($side = "defence", "Stopped!", "Nothing doing"), "")'),
            set('$said', 'if($force > 15, "What a hit!", $said)'),
            set('$said', 'if($gain >= $to_go, "First down", $said)'),
            set('$said', 'if($kind = "two" and $gain < $to_go, "Stopped short", $said)'),
            set('$said', 'if($sacked, "Sacked!", $said)'),
            set(
              '$said',
              'if($incomplete, if($thrown_to < 0, "Nobody open: thrown away", if($too_soon, "Too soon: not looking yet", "Not caught")), $said)',
            ),
            set('$said', 'if($knocked, "Knocked down!", $said)'),
            set('$said', 'if($lost_it, if($side = "attack", "They have it", "Ours!"), $said)'),
            set('$said', 'if($taken and not $fumbled, "", $said)'),
            set(
              '$said',
              'if($fumbled and $fell_on_it, if($out, if($lost_it, "Out of the end: their ball", "Out: still " & if($side = "attack", "ours", "theirs")), "Who has it?"), $said)',
            ),
            set('$said', 'if($safety, "Safety! Two points", $said)'),
            set(
              '$said',
              'if($scored or $run_back, if(($side = "attack") = $scored, "Touchdown, Lamplighters!", "Touchdown, Quarrymen"), $said)',
            ),
            set('$said', 'if($kind = "two" and $scored, "Two points!", $said)'),
            set(
              '$said',
              'if($kind = "goal" or $kind = "point", if($kick_good, if($kind = "goal", "It is good! Three points", "One more point"), if($kick_far > 62, "Too far", "Wide!")), if($kind = "punt", if($punt_to >= 100, "Into the end: they start on the 20", "Down on the " & max(1, round(min($punt_to, 100 - $punt_to))) & if($punt_to >= 89.5, ". Pinned deep!", "")), $said))',
            ),
            set(
              '$good',
              'if($gain < 0.5 or $incomplete or $lost_it or $sacked or $force > 15 and $gain < $to_go and not $scored, $side = "defence", $side = "attack")',
            ),
            set(
              '$good',
              'if(($kind = "goal" or $kind = "point"), $kick_good = ($side = "attack"), if($kind = "punt", $side = "attack", $good))',
            ),
            set('$back', 'max(0, round(($ball_y - $land_y) / $yard))'),
            set(
              '$said',
              'if($kind = "punt" and $taken and not $run_back, if($back < 1, "Caught, and no further", "Run back " & $back & " yards"), if($kind = "punt" and $run_back, if($side = "attack", "Touchdown, Quarrymen", "Touchdown, Lamplighters!"), $said))',
            ),
            set(
              '$said',
              'if($kind = "play" and $taken and not $fumbled and not $run_back, if($back < 1, if($side = "attack", "Taken away", "We took it!"), "Taken, and " & $back & if($back = 1, " yard", " yards") & " back"), $said)',
            ),
            set('$good', 'if($kind = "punt" and $taken, ($back < 8) = ($side = "attack"), $good)'),
            set('$said', `if($stands, ${FOUL_SAID}, $said)`),
            set(
              '$good',
              'if($stands, ($foul = "holding" or $foul = "delay" or $foul = "moved") = ($side = "defence"), $good)',
            ),
            act('text.set', { who: who('banner_words'), text: f('$said') }),
            show('banner', 'k_banner_ours'),
          ],
          {
            rules: [
              rule('Red when it is good for them.', [is('$good = no')], [show('banner', 'k_banner_theirs')]),
              rule(
                'Something to say.',
                [is('$said != ""')],
                [act('timer.start', { name: 'Banner', seconds: 1.7 })],
              ),
            ],
          },
        ),
      ]),
      section('After the whistle: nothing here changes a result', [
        rule('How long ago it was blown.', [whistle()], [set('$since', '$since + 1 / 60')]),
        rule(
          'A dive forward ends flat on the grass.',
          [whistle(), is('$dived = yes'), carrier(), is('$since < 0.9')],
          [show('A', 'k_our_heavy_dive_on_it')],
        ),
        ...tallyRules(),
        rule(
          'A play that was never played has not been seen either.',
          [...becomes('over'), is('$dead = yes'), is('C.number = $family')],
          [
            set('$seen', '$seen - if(C.shown > 0 and C.shown < 9, pow(10, C.number), 0)'),
            set('C.shown', 'max(0, C.shown - 1)'),
          ],
        ),
        rule('One more play since the last big picture.', [...becomes('over')], [add('$since_big', '1')]),
        rule(
          'A touchdown is worth a whole picture.',
          [...becomes('over'), either([is('$scored = yes')], [is('$run_back = yes')]), is('$kind != "two"')],
          [set('$picture', '"touchdown"'), set('$hero_slot', 'if($run_back, 20 + $thief, $carrier)')],
        ),
        rule(
          'So is a kick that decides the match with no time left. It has been seen on the field first.',
          [
            ...becomes('over'),
            either([is('$kind = "goal"')], [is('$kind = "point"')]),
            is('$quarter >= 4'),
            is('$clock <= 0'),
            is('$behind >= 0'),
            is('$behind <= if($kind = "goal", 3, 1)'),
            either([is('$us != $them')], [is('$quarter > 4')]),
          ],
          [set('$picture', 'if($kick_good, "good", "missed")'), set('$hero_slot', '8')],
        ),
        rule(
          'So is a pass that is picked off.',
          [...becomes('over'), is('$taken = yes'), is('$kind = "play"'), is('$picture = ""')],
          [set('$picture', '"picked"'), set('$hero_slot', '20 + $thief')],
        ),
        rule(
          'And a stop that matters: on the third or fourth try, or of the thrower. But not again and again.',
          [
            ...becomes('over'),
            is('$kind = "play"'),
            is('$picture = ""'),
            is('$scored = no'),
            is('$lost_it = no'),
            is('$safety = no'),
            is('$tackler >= 0'),
            is('$stands = no'),
            is('$since_big >= 3'),
            either([is('$sacked = yes')], [is('$down >= 3'), is('$gain < $to_go')]),
          ],
          [set('$picture', '"stop"'), set('$hero_slot', '20 + $tackler')],
        ),
        rule(
          'Whose picture it is: their side, their number, and how they are built.',
          [...becomes('over'), is('$picture != ""')],
          [
            set('$since_big', '0'),
            set('$hero_side', 'if(($side = "attack") = ($hero_slot < 20), "l", "q")'),
            act('timer.start', {
              name: 'After',
              seconds: f('if($picture = "touchdown" or $kind = "goal" or $kind = "point", 1.6, 1.3)'),
            }),
          ],
          {
            rules: [
              rule(
                'One of these.',
                [is('P.shirt = $hero_slot')],
                [
                  set(
                    '$hero_body',
                    `if(P.shirt >= 20, if(P.slot < 4, "heavy", if(P.slot < 6, "runner", "thrower")), if(P.slot > 5 and P.slot < 8, "runner", if(P.slot > 0 and P.slot < 6, "heavy", "thrower")))`,
                  ),
                ],
              ),
              rule('And the number on that shirt.', [is('N.shirt = $hero_slot')], [set('$hero', 'N.reads')]),
            ],
          },
        ),
        rule(
          'Seen enough: the next play, please.',
          [
            phase('over'),
            // What a kick came to is seen by everybody.
            is('$since > if($kind = "goal" or $kind = "point", 1.3, 0.35)'),
            either(...['i_one', 'i_two'].map((control) => [when('input.pressed', { control })]), [
              when('pointer.pressed'),
            ]),
          ],
          [act('timer.start', { name: 'After', seconds: 0.02 })],
        ),
        rule(
          'First, everybody has an ordinary part: a moment to slow down, then back to the huddle.',
          becomes('over'),
          [
            set('$flavour', 'randomWhole(1, 3)'),
            set('$rest_y', 'if($taken, $ball_y, $line_y - if($incomplete, 0, $gain) * $yard)'),
            set(
              '$stopped',
              'not $dead and not $scored and ($sacked or $lost_it or $knocked or $gain < 2 and not $incomplete)',
            ),
            set('P.part', '"huddle"'),
            set('P.goes_at', '0.35 + 0.9 * random(0, 1)'),
            set('A.want_x', 'lerp(320, $ball_x, 0.5) + cos(A.slot * 33) * 3 * $yard'),
            set('A.want_y', '$rest_y + (8 + sin(A.slot * 33) * 1.8) * $yard'),
            set('D.want_x', 'lerp(320, $ball_x, 0.5) + cos(D.slot * 33) * 3.4 * $yard'),
            set('D.want_y', '$rest_y - (7 + sin(D.slot * 33) * 1.8) * $yard'),
            set('$from_x', '$ball_x + if($ball_x > 320, -8, 8) * $yard'),
          ],
        ),
        rule(
          'The one who was hit lies there a while, longer after a hard one. The one who hit gets up first.',
          [...becomes('over'), is('$tackler >= 0'), carrier(), is('D.slot = $tackler')],
          [
            set('A.part', '"down"'),
            set('A.goes_at', 'clamp(0.4 + $force * 0.07, 0.7, 1.6)'),
            set('D.part', '"hitter"'),
            set('D.goes_at', '0.75'),
          ],
        ),
        rule(
          'A loose ball: whoever is down or near lies on the heap, and one is curled round the ball.',
          [
            ...becomes('over'),
            is('$fumbled = yes'),
            is('$fell_on_it = yes'),
            is('$out = no'),
            either([is('P.down > 0')], [is('P.shirt = $who_has_it')], [is(`${toBall('P')} < 1.8 * $yard`)]),
          ],
          [
            set('P.part', '"heap"'),
            set('P.goes_at', `if(P.shirt = $who_has_it, 1.5, 0.7 + ${toBall('P')} / $yard * 0.1)`),
            set('P:speedX', '0'),
            set('P:speedY', '0'),
            act('copy.turn', { who: who('P'), direction: f(`angle(P:x, P:y, $ball_x, $ball_y) + 90`) }),
          ],
        ),
        rule(
          'The others stand and wait for the official.',
          [...becomes('over'), is('$fumbled = yes'), is('$fell_on_it = yes'), is('P.part = "huddle"')],
          [set('P.goes_at', '1.3 + 0.6 * random(0, 1)')],
        ),
        rule(
          'The official looks into the heap, and points the way.',
          [whistle(), is('$fumbled = yes'), is('$fell_on_it = yes'), is('$out = no'), is('$since > 1.05')],
          [
            set(
              '$said',
              'if($taken, if($side = "attack", "They have it", "Ours!"), if($side = "attack", "We keep it!", "They keep it"))',
            ),
            set(
              '$said',
              'if($taken and $side = "attack" and $spilt_why != "", "They have it: " & $spilt_why, $said)',
            ),
            set(
              '$said',
              'if($scored or $run_back, if(($side = "attack") = $scored, "Touchdown, Lamplighters!", "Touchdown, Quarrymen"), if($safety, "Safety! Two points", $said))',
            ),
            act('text.set', { who: who('banner_words'), text: f('$said') }),
            show('banner', 'k_banner_ours'),
            act('timer.start', { name: 'Banner', seconds: 1.8 }),
          ],
          {
            pace: { kind: 'once' },
            rules: [
              rule(
                'Red when it is good for them.',
                [is('($taken or $safety) = ($side = "attack")')],
                [show('banner', 'k_banner_theirs')],
              ),
            ],
          },
        ),
        rule(
          'A team-mate who is near comes to lend a hand.',
          [...becomes('over'), is('$tackler >= 0'), is('$force > 7')],
          [set('A.score', `if(A.slot = $carrier, 999, ${toBall('A')})`)],
          {
            rules: [
              rule(
                'The nearest one goes.',
                [is('A.score = lowest(A.score)'), is('A.score < 9 * $yard')],
                [set('A.part', '"helper"'), set('A.goes_at', '0.15')],
              ),
            ],
          },
        ),
        rule(
          'A stop: those near the ball enjoy it.',
          [
            ...becomes('over'),
            is('$stopped = yes'),
            is('D.slot != $tackler'),
            is(`${toBall('D')} < 5 * $yard`),
          ],
          [set('D.part', '"joy"'), set('D.goes_at', '0.3 + 0.5 * random(0, 1)')],
        ),
        rule(
          'Knocked down, or taken away: whoever was nearest has earned it.',
          [
            ...becomes('over'),
            either([is('$knocked = yes')], [is('$lost_it = yes')]),
            is('$tackler = -1'),
            is('$taken = no'),
            is('D.score = lowest(D.score)'),
          ],
          [set('D.part', '"star"'), set('D.goes_at', '0.25')],
        ),
        rule(
          'An interception: it is their moment, on the grass or not.',
          [...becomes('over'), is('$taken = yes'), thief()],
          [set('D.part', 'if($downed, "hitter", "star")'), set('D.goes_at', 'if($downed, 0.9, 0.6)')],
        ),
        rule(
          'Run all the way back: that team come running, and the other cannot look.',
          [...becomes('over'), is('$run_back = yes')],
          [],
          {
            rules: [
              rule(
                'They run in.',
                [is('D.slot != $thief')],
                [
                  set('D.part', '"joy"'),
                  set('D.goes_at', '0.1 + 0.4 * random(0, 1)'),
                  set('D.want_x', 'clamp($ball_x, 60, 580) + cos(D.slot * 33) * 2.4 * $yard'),
                  set('D.want_y', '$ball_y + $yard + sin(D.slot * 33) * 1.6 * $yard'),
                ],
              ),
              rule(
                'Those who chased.',
                [is(`${toBall('A')} < 14 * $yard`)],
                [set('A.part', '"sad"'), set('A.goes_at', '0.4')],
              ),
            ],
          },
        ),
        rule(
          'Dropped: hands on the head.',
          [...becomes('over'), is('$incomplete = yes'), is('$lost_it = no'), is('A.slot = $thrown_to')],
          [set('A.part', '"sad"'), set('A.goes_at', '0.3')],
        ),
        rule(
          'A touchdown: they come running, and nobody else knows where to look.',
          [...becomes('over'), is('$scored = yes')],
          [
            set('A.part', '"joy"'),
            set('A.goes_at', '0.1 + 0.4 * random(0, 1)'),
            set('A.want_x', 'clamp($ball_x, 60, 580) + cos(A.slot * 33) * 2.4 * $yard'),
            set('A.want_y', '$ball_y - $yard + sin(A.slot * 33) * 1.6 * $yard'),
          ],
          {
            rules: [
              rule(
                'The one who scored.',
                [carrier()],
                [set('A.part', '"star"'), set('A.goes_at', 'if($tackler < 0, 0.6, 1.5)')],
              ),
              rule(
                'Those who were beaten.',
                [is(`${toBall('D')} < 9 * $yard`)],
                [set('D.part', '"sad"'), set('D.goes_at', '0.4')],
              ),
            ],
          },
        ),
        rule(
          'A kick: joy for one side, hands on the head for the other’s kicker.',
          [...becomes('over'), kicking(), is('$kind != "punt"')],
          [set('P.want_x', 'P:x'), set('P.want_y', 'P:y')],
          {
            rules: [
              rule(
                'It is good.',
                [is('$kick_good = yes')],
                [set('A.part', '"joy"'), set('A.goes_at', '0.1 + 0.5 * random(0, 1)'), set('A.far', '0')],
              ),
              rule('It is not.', [is('A.slot = 8')], [set('A.part', '"sad"'), set('A.goes_at', '0.2')], {
                otherwise: true,
              }),
            ],
          },
        ),
        rule(
          'Everybody slows down; the fallen slide.',
          [whistle()],
          [
            set('P:speedX', 'P:speedX * if(P.part = "down" or P.part = "hitter", 0.955, 0.94)'),
            set('P:speedY', 'P:speedY * if(P.part = "down" or P.part = "hitter", 0.955, 0.94)'),
          ],
        ),
        rule('The helper goes to one side of the one on the grass.', part('A', 'helper'), [
          set('A.want_x', '$ball_x + if(A:x < $ball_x, -1.5, 1.5) * $yard'),
          set('A.want_y', '$ball_y + 0.1 * $yard'),
        ]),
        rule(
          'Whoever has somewhere to go gets there: a run if it is far, a walk if not.',
          [
            whistle(),
            is('$since >= P.goes_at'),
            either(
              [is('P.part = "huddle"')],
              [is('P.part = "helper"')],
              [is('P.part = "joy"'), is('$scored = yes')],
              [is('P.part = "joy"'), is('$run_back = yes')],
            ),
          ],
          [
            set('P.far', 'distance(P:x, P:y, P.want_x, P.want_y)'),
            set(
              'P.goes',
              'min(P.far * 3, if(P.part != "huddle", 6.5, if(P.far > 8 * $yard, 4.5, 2)) * $yard) / max(0.01, P.far)',
            ),
            set('P:speedX', 'P:speedX + ((P.want_x - P:x) * P.goes - P:speedX) * 0.12'),
            set('P:speedY', 'P:speedY + ((P.want_y - P:y) * P.goes - P:speedY) * 0.12'),
          ],
        ),
        // How each part looks. Only the first few are told what to do; the others walk.
        rule(
          'Still: standing at ease.',
          [
            whistle(),
            is('P.part != "heap"'),
            is('P:speed < 7'),
            is('P.part != "down"'),
            is('P.part != "hitter"'),
          ],
          [show('P', 'k_our_heavy_stand')],
        ),
        rule(
          'A walk.',
          [
            whistle(),
            is('P.part != "heap"'),
            is('P:speed >= 7'),
            is('P:speed < 38'),
            is('P.part != "down"'),
            is('P.part != "hitter"'),
          ],
          [show('P', 'k_our_heavy_walk')],
        ),
        rule(
          'A run.',
          [
            whistle(),
            is('P.part != "heap"'),
            is('P:speed >= 38'),
            is('P.part != "down"'),
            is('P.part != "hitter"'),
          ],
          [show('P', 'k_our_heavy_run')],
        ),
        rule(
          'The heap: flat on the grass, and one curled round the ball.',
          [whistle(), is('P.part = "heap"'), is('$since < P.goes_at')],
          [show('P', 'k_our_heavy_dive_on_it')],
          {
            rules: [
              rule('This one has it.', [is('P.shirt = $who_has_it')], [show('P', 'k_our_heavy_curled')]),
            ],
          },
        ),
        rule('One after the other they get up.', part('P', 'heap'), [
          show('P', 'k_our_heavy_get_up'),
          act('copy.turn', { who: who('P'), direction: 90 }),
        ]),
        rule('And walk back.', part('P', 'heap', 0.5), [set('P.part', '"huddle"')]),
        rule(
          'Locked together until it dawns on them.',
          [whistle(), is('P.with > -1'), is('P.part = "huddle"'), is('$since < P.goes_at')],
          [show('P', 'k_our_heavy_block')],
        ),
        rule(
          'Over the line with the ball.',
          [whistle(), is('$tackler = -1'), is('$incomplete = no'), carrier(), is('$since < A.goes_at')],
          [show('A', 'k_our_runner_carry')],
        ),
        rule(
          'Flat on the back, once the flying is over.',
          [when('look.finishes', { who: who('A'), look: 'k_our_runner_flung' })],
          [show('A', 'k_our_runner_back')],
        ),
        rule(
          'The tackler lies too.',
          [whistle(), is('D.part = "hitter"'), is('$since > 0.25'), is('$since < D.goes_at')],
          [
            show('D', 'k_their_back_front'),
            act('copy.turn', { who: who('D'), direction: f('angle(0, 0, $hit_x, $hit_y) + 90') }),
          ],
        ),
        rule('Up again.', part('A', 'down'), [
          show('A', 'k_our_heavy_get_up'),
          act('copy.turn', { who: who('A'), direction: 270 }),
        ]),
        rule('Up again, both.', part('D', 'hitter'), [
          show('D', 'k_our_heavy_get_up'),
          act('copy.turn', { who: who('D'), direction: 90 }),
        ]),
        rule(
          'On their feet, and pleased if it was a first down.',
          part('A', 'down', 0.5),
          [act('copy.turn', { who: who('A'), direction: 270 })],
          {
            rules: [
              rule(
                'That way! Our own sign for four more tries.',
                [is('$gain >= $to_go'), is('$lost_it = no')],
                [show('A', 'k_our_runner_point')],
              ),
              rule('Not today.', [is('$lost_it = yes')], [show('A', 'k_our_heavy_hands_on_head')], {
                otherwise: true,
              }),
              rule('Otherwise it is only one play.', [], [set('A.part', '"huddle"')], { otherwise: true }),
            ],
          },
        ),
        rule(
          'The tackler has something to say about a stop, or about a big hit.',
          part('D', 'hitter', 0.5),
          [act('copy.turn', { who: who('D'), direction: 90 })],
          {
            rules: [
              rule(
                'It was too late, and they know it.',
                [is('$stands = yes')],
                [show('D', 'k_our_heavy_hands_on_head')],
              ),
              rule(
                'Not always the same thing.',
                [either([is('$stopped = yes')], [is('$force > 15')]), is('$flavour < 3')],
                [show('D', 'k_our_heavy_pump')],
                { otherwise: true },
              ),
              rule(
                'Or arms up.',
                [either([is('$stopped = yes')], [is('$force > 15')])],
                [show('D', 'k_our_heavy_cheer')],
                { otherwise: true },
              ),
              rule('Nothing special: back to the huddle.', [], [set('D.part', '"huddle"')], {
                otherwise: true,
              }),
            ],
          },
        ),
        rule(
          'A hand up.',
          [...part('A', 'helper'), is('A.far < 7'), is('$since < 2.2')],
          [
            show('A', 'k_our_heavy_lend_a_hand'),
            act('copy.turn', { who: who('A'), direction: f('if(A:x < $ball_x, 0, 180)') }),
          ],
        ),
        rule(
          'Joy: arms up, or a fist, by turns.',
          [...part('P', 'joy'), either([is('$scored = no'), is('$run_back = no')], [is('P.far < 14')])],
          [act('copy.turn', { who: who('P'), direction: f('if(P:x < $ball_x, 45, 135)') })],
          {
            rules: [
              rule(
                'Every other one, arms up.',
                [is('mod(P.slot + $flavour, 2) = 0')],
                [show('P', 'k_our_heavy_cheer')],
              ),
              rule('The rest, a fist.', [], [show('P', 'k_our_heavy_pump')], { otherwise: true }),
            ],
          },
        ),
        rule(
          'The one it is all about.',
          part('P', 'star'),
          [act('copy.turn', { who: who('P'), direction: 90 })],
          {
            rules: [
              rule('Arms up.', [is('$flavour = 1')], [show('P', 'k_our_heavy_cheer')]),
              rule('A fist.', [is('$flavour = 2')], [show('P', 'k_our_heavy_pump')], { otherwise: true }),
              rule('Pumps, then arms up.', [], [show('P', 'k_our_heavy_pump')], {
                otherwise: true,
                rules: [rule('Arms up at the end.', [is('$since > 1.7')], [show('P', 'k_our_heavy_cheer')])],
              }),
            ],
          },
        ),
        rule('Hands on the head.', part('P', 'sad'), [
          show('P', 'k_our_heavy_hands_on_head'),
          act('copy.turn', { who: who('P'), direction: 90 }),
        ]),
        rule(
          'The official runs in.',
          [whistle(), is('$since < 0.55')],
          [
            act('copy.moveTo', {
              who: who('official'),
              x: f('$from_x + if($from_x > $ball_x, 6, -6) * $yard * (1 - $since / 0.55)'),
              y: f('$rest_y + (1 - 2.5 * (1 - $since / 0.55)) * $yard'),
            }),
            show('official', 'k_official_run'),
          ],
        ),
        rule(
          'The official has the last word.',
          [whistle(), is('$since >= 0.55')],
          [show('official', 'k_official_stand')],
          {
            rules: [
              rule('A punt: nothing to say.', [is('$kind = "punt"')], [show('official', 'k_official_stand')]),
              rule(
                'Still looking into the heap.',
                [is('$fumbled = yes'), is('$fell_on_it = yes'), is('$since < 1.05')],
                [show('official', 'k_official_stand')],
                { otherwise: true },
              ),
              rule(
                'Touchdown, or a kick between the posts: both arms up.',
                [either([is('$scored = yes')], [is('$run_back = yes')], [is('$kick_good = yes')])],
                [show('official', 'k_official_touchdown')],
                { otherwise: true },
              ),
              rule('A kick that is not.', [kicking()], [show('official', 'k_official_stopped')], {
                otherwise: true,
              }),
              rule(
                'First down.',
                [either([is('$gain >= $to_go'), is('$incomplete = no')], [is('$taken = yes')])],
                [show('official', 'k_official_first_down')],
                { otherwise: true },
              ),
              rule(
                'No good.',
                [either([is('$incomplete = yes')], [is('$down = 4')])],
                [show('official', 'k_official_stopped')],
                { otherwise: true },
              ),
            ],
          },
        ),
      ]),
      section('What it came to', [
        rule(
          'The drive goes on, or it ends.',
          [phase('over'), when('timer.finishes', { name: 'After' })],
          [
            // A foul that counts: its yards instead, and the same try again. A hit too early or too late is a first down.
            set('$gain', 'if($stands, $walk, if($incomplete, 0, $gain))'),
            set('$line', '$line + $gain'),
            set('$to_go', 'if($stands and ($foul = "too early" or $foul = "too late"), 0, $to_go - $gain)'),
            set('$down', '$down + if($stands, 0, 1)'),
          ],
          {
            rules: [
              rule(
                'A touchdown: now one more point, or two.',
                [is('$scored = yes'), is('$kind = "play"')],
                [
                  set('$choosing', '"extra"'),
                  set('$line', '98'),
                  set('$to_go', '2'),
                  set('$down', '1'),
                  set('$phase', '"call"'),
                ],
              ),
              rule(
                'A kick, a try for two, or the other side’s ball: the drive is over.',
                [either([is('$kind != "play"')], [is('$lost_it = yes')], [is('$safety = yes')])],
                [set('$phase', '"ended"')],
                { otherwise: true },
              ),
              rule(
                'Far enough: four more tries.',
                [is('$to_go <= 0')],
                [
                  set('$down', '1'),
                  set('$to_go', 'min(10, 100 - $line)'),
                  set('$choosing', '"plays"'),
                  set('$phase', '"call"'),
                ],
                { otherwise: true },
              ),
              rule('Four tries, and not far enough.', [is('$down > 4')], [set('$phase', '"ended"')], {
                otherwise: true,
              }),
              rule(
                'The next try. Before the fourth, the choice.',
                [],
                [set('$choosing', 'if($down = 4, "fourth", "plays")'), set('$phase', '"call"')],
                { otherwise: true },
              ),
            ],
          },
        ),
        rule(
          'One drive is all there is here.',
          [...becomes('ended')],
          [
            set('C.shown', '0'),
            set('$seen', '0'),
            act('text.set', {
              who: who('banner_words'),
              text: f(
                'if($kind != "play" or $safety, $said, if($scored or $run_back, if(($side = "attack") = $scored, "Touchdown, Lamplighters!", "Touchdown, Quarrymen"), if($lost_it, if($side = "attack", "Quarrymen take over", "Lamplighters take over"), if($side = "attack", "Four tries, and short", "Four tries, and we held"))))',
              ),
            }),
            act('timer.start', { name: 'Banner', seconds: 600 }),
            act('copy.show', { who: who('again') }),
            act('timer.start', { name: 'Again', seconds: 3 }),
            // A drive that ends without a score is good for those who stopped it.
            set('$good', 'if($kind != "play" or $safety, $good, ($side = "attack") = $scored)'),
            show('banner', 'k_banner_ours'),
          ],
          {
            rules: [
              rule('Red when it is good for them.', [is('$good = no')], [show('banner', 'k_banner_theirs')]),
            ],
          },
        ),
        rule(
          'Once more.',
          [
            phase('ended'),
            either(
              [is('$picture != ""')],
              [when('button.pressed', { who: who('again') })],
              [when('timer.finishes', { name: 'Again' })],
              [is('timeLeft("Again") < 2.7'), when('input.pressed', { control: 'i_one' })],
            ),
          ],
          [
            // Where an interception ended. Caught and kept behind their own goal line: they begin on their 20.
            set('$rest_y', '110 - ($rest_y - 44) / $yard'),
            set('$line', 'clamp(100 - $line, 5, 95)'),
            set('$line', 'if($taken, if($rest_y > 99.5, 20, clamp(100 - $rest_y, 1, 95)), $line)'),
            set('$line', 'if($kind = "goal", max(20, $line - 100 + 107), $line)'),
            set('$line', 'if($kind = "punt" and not $taken, if($punt_to >= 100, 20, 100 - $punt_to), $line)'),
            // After points they begin on their 35, or by the book on their 30. An interception run all the way back is still to have its extra point.
            set(
              '$line',
              'if($kind = "two" or $kind = "point" or $kind = "goal" and $kick_good, $begins_at, $line)',
            ),
            // A safety is two points and the ball as well.
            set('$line', 'if($safety, 40, $line)'),
            set('$choosing', 'if($run_back and $kind != "two", "extra", "plays")'),
            set('$line', 'if($choosing = "extra", 98, $line)'),
            set('$kind', '"play"'),
            set('$down', '1'),
            set('$to_go', 'min(10, 100 - $line)'),
            set('$phase', '"call"'),
            set('$side', 'if($side = "attack", "defence", "attack")'),
          ],
        ),
        rule('Its button goes.', [phase('call')], [act('copy.hide', { who: who('again') })]),
        ...quarterRules(),
        rule(
          'Where next? First the big picture, if there is one.',
          [phase('call'), is('$picture != ""')],
          [],
          {
            rules: toThePicture(),
          },
        ),
        rule('Then half-time, or the end.', [phase('call'), is('$picture = ""'), is('$interval != ""')], [], {
          rules: onwards().slice(0, 1),
        }),
        rule(
          'The ball changes hands. The players of the other scene take a slow computer half a second to fetch, so paper with a word on it lies over the field meanwhile: it never stands still.',
          [phase('call'), is('$picture = ""'), is('$interval = ""'), is('$inside != $side')],
          [
            set('$phase', '"turn"'),
            act('timer.start', { name: 'Turn', seconds: 0.1 }),
            act('copy.show', { who: who('turn_paper') }),
            show('turn_paper', 'k_turn_paper_theirs'),
            ...['banner', 'banner_words', 'pointer'].map((name) => act('copy.hide', { who: who(name) })),
            act('copy.show', { who: who('turn_says') }),
            act('text.set', {
              who: who('turn_says'),
              text: f('if($side = "attack", "Our ball!", "Their ball!")'),
            }),
            act('text.set', { who: who('hint'), text: '' }),
            act('copy.hide', { who: who('hint_band') }),
          ],
          {
            rules: [
              rule('Ours is blue.', [is('$side = "attack"')], [show('turn_paper', 'k_turn_paper_ours')]),
            ],
          },
        ),
        rule(
          'Then to the other side’s ball.',
          [phase('turn'), is('timeLeft("Turn") <= 0')],
          [set('$phase', '"call"')],
          { rules: onwards().slice(1) },
        ),
      ]),
      section('How it looks', [
        rule('Nearer covers further.', [], [set('P:z', 'P:y')]),
        rule(
          'The one with the ball is always on top, with a ring: gold if yours, plain if theirs.',
          [carrier()],
          [
            set('A:z', '10000'),
            act('copy.moveToCopy', { who: who('ring'), target: who('A') }),
            act('copy.moveToCopy', { who: who('ring_ball'), target: who('A') }),
          ],
        ),
        rule(
          'Once in a match: what an arm held out costs.',
          // Not into the next play: before a throw the words are about throwing.
          [either([phase('run')], [phase('over')]), when('timer.isRunning', { name: 'Warn' })],
          [
            act('text.set', {
              who: who('hint'),
              text: 'One arm out, one arm on the ball: a hard hit knocks it loose.',
            }),
            act('copy.show', { who: who('hint_band') }),
          ],
        ),
        rule(
          'Behind after half-time, and the drive goes on: B, and there is no huddle.',
          [
            phase('over'),
            ours(),
            is('$quarter >= 3'),
            is('$them > $us'),
            is('$kind = "play"'),
            is('$scored = no'),
            is('$lost_it = no'),
            is('$safety = no'),
            is('$picture = ""'),
            is('$clock > 0'),
            either([is('$gain >= $to_go')], [is('$down < 3')]),
          ],
          [
            act('text.set', {
              who: who('hint'),
              text: f(
                'if($no_huddle, "No huddle! The same again.", "No huddle saves the clock: the same play again, at once.")',
              ),
            }),
            act('copy.show', { who: who('hint_band') }),
          ],
          {
            rules: [rule('Yes.', [when('input.pressed', { control: 'i_two' })], [set('$no_huddle', 'yes')])],
          },
        ),
        rule('And away with it.', becomes('over'), [
          act('text.set', { who: who('hint'), text: '' }),
          act('copy.hide', { who: who('hint_band') }),
        ]),
        rule('In defence the gold one is on the defender you steer.', mine(), [
          set('$blocked', 'D.with > -1'),
          set('D:z', '9999'),
          act('copy.moveToCopy', { who: who('ring'), target: who('D') }),
        ]),
        rule(
          'A gold arrow over the head of the one you are, to find them in a crowd.',
          [],
          [
            act('copy.moveTo', { who: who('pointer'), x: f('ring:x'), y: f('ring:y - 33') }),
            act('copy.show', { who: who('pointer') }),
            set(
              'pointer:opacity',
              'if($hands = "person" and ($phase = "run" and $side = "attack" or $phase = "return" or $phase = "loose" or $side = "defence" and ($phase = "back" or $phase = "air" or $phase = "run")), 100, 0)',
            ),
          ],
        ),
        rule(
          'A shadow for each of us.',
          [is('SA.whose = A.slot')],
          [act('copy.moveTo', { who: who('SA'), x: f('A:x'), y: f('A:y') }), set('SA:opacity', '55')],
        ),
        rule(
          'And of them: darker if nobody has them.',
          [is('SD.whose = D.slot')],
          [
            act('copy.moveTo', { who: who('SD'), x: f('D:x'), y: f('D:y') }),
            set('SD:opacity', 'if($phase = "run" and $is_a_run and D.with = -1, 100, 55)'),
          ],
        ),
        rule('The widest gap glows as the run begins.', [], [act('copy.hide', { who: who('G') })], {
          rules: [
            rule(
              'The widest one shows.',
              [
                phase('run'),
                is('$side = "attack"'),
                is('$is_a_run = yes'),
                is('$t < $hands_off_at + 0.8'),
                is('G.room = highest(G.room)'),
              ],
              [act('copy.show', { who: who('G') })],
            ),
          ],
        }),
        rule(
          'Tags ride above their receivers. One beyond the edge of the picture waits there, and points the way.',
          [either([phase('set')], [phase('back')]), is('T.key = A.key')],
          [
            // The edge of what is seen, near or far.
            set('T.far', '[camera.y] - 131 * 100 / [camera.zoom]'),
            set('T.away', 'A:y - 40 < T.far'),
            // Not over each other, nor over the thrower: beside.
            act('copy.moveTo', {
              who: who('T'),
              x: f(
                'clamp(A:x + T.shy, max(14, [camera.x] - 304 * 100 / [camera.zoom]), min(626, [camera.x] + 304 * 100 / [camera.zoom]))',
              ),
              y: f('max(T.far + T.lift, A:y - 40 - T.lift)'),
            }),
            set('T.is', '"open"'),
          ],
          {
            rules: [
              rule(
                'Somebody is on them, or they are not looking yet.',
                [
                  either(
                    [when('copy.isNear', { a: who('A'), distance: f('2.2 * $yard'), b: who('D') })],
                    [is('$t < A.ready_at - 0.55')],
                    [phase('set')],
                  ),
                ],
                [set('T.is', '"covered"')],
                each('T'),
              ),
              rule(
                'What is written on it, and the star. When that receiver turns, the number grows: now is the time.',
                [],
                [
                  set(
                    'T.is',
                    'if($device != "gamepad", "", if(T.key = $first_key, "south-", if(T.key - if(T.key > $first_key, 1, 0) = 1, "west-", if(T.key - if(T.key > $first_key, 1, 0) = 2, "north-", if(T.key - if(T.key > $first_key, 1, 0) = 3, "east-", "right-"))))) & T.is & if(T.tag = 1, "-first", "") & if(T.away, "-away", "")',
                  ),
                  set('T:size', '100 + if($phase = "back" and abs($t - A.ready_at) <= 0.35, 28, 0)'),
                ],
                each('T'),
              ),
            ],
          },
        ),
        rule(
          'Where they will run is drawn on the grass until the snap, and fades after it.',
          [either([phase('set')], [phase('back')]), ours(), is('$is_a_run = no'), is('$kind != "goal"')],
          [
            act('copy.show', { who: who('ways') }),
            act('copy.moveTo', { who: who('ways'), x: 320, y: f('$line_y - 5 * $yard') }),
            set('ways:opacity', 'if($phase = "set", 90, max(0, 90 - $t * 75))'),
          ],
          {
            rules: PASSES.map((n) => rule(`Play ${n}.`, [is(`$play = ${n}`)], [show('ways', `k_ways_${n}`)])),
          },
        ),
        rule(
          'Not in any other play.',
          [either([phase('call')], [phase('kick')], [phase('over')], [is('$is_a_run = yes')])],
          [act('copy.hide', { who: who('ways') })],
        ),
        rule(
          'Two too near each other move apart. If their ways cross, one number goes over the other.',
          [either([phase('set')], [phase('back')]), is('T.key > 0')],
          [set('T.shy', 'T.shy * 0.9'), set('T.lift', 'max(0, T.lift - 2)')],
          {
            rules: [
              rule(
                'A step to the side.',
                [is('T~.key != T.key'), is('abs(T:x - T~:x) < 23'), is('abs(T:y - T~:y) < 22')],
                [add('T.shy', 'if(T:x = T~:x, T.key - T~.key, sign(T:x - T~:x)) * 1.5')],
              ),
              rule(
                'The lower number goes up, or down from the edge of the picture.',
                [is('T.key < T~.key'), is('abs(T:x - T~:x) < 34'), is('abs(T:y - T~:y) < 26')],
                [set('T.lift', 'min(24, T.lift + 5)')],
              ),
            ],
          },
        ),
        rule(
          'And from the one who throws.',
          [phase('back'), is('A.slot = 0'), is('abs(T:x - A:x) < 21'), is('abs(T:y - A:y + 14) < 27')],
          [set('T.shy', 'clamp(T.shy + if(T:x < A:x, -2.5, 2.5), -40, 40)')],
        ),
        rule('Another drawing on a tag.', [is('T.is != T.was')], [set('T.was', 'T.is')], {
          ...each('T'),
          rules: TAG_NAMES.map((name) => rule(`${name}.`, [is(`T.is = "${name}"`)], [showTag(name)])),
        }),
        rule(
          'No tags once it is thrown.',
          [either([phase('air')], [phase('run')], [phase('over')])],
          [act('copy.hide', { who: who('T') })],
        ),
        rule(
          'Before the snap everybody faces the line.',
          [phase('set')],
          [
            act('copy.turn', { who: who('A'), direction: 270 }),
            act('copy.turn', { who: who('D'), direction: 90 }),
          ],
        ),
        rule(
          'Standing.',
          [inPlay(), is('P:speed < 9'), is('$jumping = no')],
          [show('P', 'k_our_heavy_stand')],
          {
            rules: [
              rule(
                'Before the snap: bent low, ready to go.',
                [phase('set')],
                [show('P', 'k_our_heavy_ready')],
              ),
            ],
          },
        ),
        rule(
          'Running.',
          [inPlay(), is('$phase != "set"'), is('P:speed >= 9')],
          [show('P', 'k_our_heavy_run')],
        ),
        rule(
          'To their places, at a walk.',
          [phase('set'), is('P:speed >= 9')],
          [show('P', 'k_our_heavy_walk')],
        ),
        rule('Locked with somebody.', [inPlay(), is('P.with > -1')], [show('P', 'k_our_heavy_block')]),
        rule(
          'Beaten, or missed: bent double, once they have stopped sliding.',
          [inPlay(), is('P.down > 0'), is('P:speed < 38')],
          [show('P', 'k_our_heavy_beaten')],
        ),
        rule(
          'Thrown off by the runner: flat on the grass, and then up.',
          [inPlay(), is('P.down > 0'), is('P.thrown != 0')],
          [
            act('copy.turn', { who: who('P'), direction: f('if(P.thrown > 0, 0, 180)') }),
            show('P', 'k_our_heavy_thrown_off'),
          ],
          {
            rules: [rule('Up.', [is('P.down < 0.45')], [show('P', 'k_our_heavy_get_up')])],
          },
        ),
        rule('On their feet again.', [is('P.down <= 0')], [set('P.thrown', '0')]),
        rule(
          'Dropping back with their eyes on the ball.',
          [
            phase('back'),
            inPlay(),
            is('D.with = -1'),
            is('D:speedY < -9'),
            is('D.down <= 0'),
            is('D.slot > 3'),
          ],
          [show('D', 'k_their_back_backpedal'), act('copy.turn', { who: who('D'), direction: 90 })],
        ),
        rule(
          'Diving.',
          [...mine(), when('timer.isRunning', { name: 'Dive' })],
          [show('D', 'k_their_back_tackle')],
        ),
        rule(
          'Reaching.',
          [...mine(), when('timer.isRunning', { name: 'Reach' })],
          [show('D', 'k_their_back_swat')],
          {
            rules: [
              rule(
                'The heavy ones have only one way to reach.',
                [is('D.slot < 4')],
                [show('D', 'k_their_heavy_block_kick')],
              ),
            ],
          },
        ),
        rule('The ball is loose: some dive for it, some are on the grass.', [inPlay(), phase('loose')], [], {
          rules: [
            rule('Diving on it.', [is('P.lunges > 0')], [show('P', 'k_our_heavy_dive_on_it')]),
            rule('Down.', [is('P.down > 0')], [show('P', 'k_their_back_front')], { otherwise: true }),
            rule(
              'The one who lost it.',
              [is('A.slot = $fumbler'), is('A.down > 0')],
              [show('A', 'k_our_runner_flung')],
              {
                rules: [rule('On the back.', [is('$loose_t > 0.5')], [show('A', 'k_our_runner_back')])],
              },
            ),
          ],
        }),
        rule(
          'Diving at the legs.',
          [inPlay(), is('P.lunges > 0'), is('$phase != "loose"')],
          [show('P', 'k_their_back_tackle')],
        ),
        rule('With the ball.', [inPlay(), carrier(), phase('run')], [show('A', 'k_our_runner_carry')], {
          rules: [
            rule(
              'Hit, but not held: half round, a hand to the grass, and on.',
              [when('timer.isRunning', { name: 'Stagger' })],
              [show('A', 'k_our_runner_stagger')],
            ),
          ],
        }),
        rule(
          'A cut: down on the planted foot, and off it.',
          [inPlay(), carrier(), phase('run'), is('timeLeft("Cut tired") > 0.7')],
          [show('A', 'k_our_runner_cut')],
        ),
        rule(
          'On one knee, with the ball held down, until it is kicked.',
          [phase('kick'), is('$kind != "punt"'), is('A.slot = 0')],
          [show('A', 'k_our_thrower_kneel'), act('copy.turn', { who: who('A'), direction: 180 })],
        ),
        rule(
          'The kicker waits.',
          [phase('kick'), is('$kicked = no'), is('A.slot = 8')],
          [show('A', 'k_our_thrower_kick_ready'), act('copy.turn', { who: who('A'), direction: 270 })],
        ),
        rule(
          'The kick. A punt: caught, two steps, let go, and the leg through it. From the ground: two steps, and the leg.',
          [phase('kick'), is('$kicked = yes'), is('A.slot = 8')],
          [show('A', 'k_our_heavy_run')],
          {
            rules: [
              rule(
                'Waiting for the snap.',
                [is('$kind = "punt"'), is('$kick_t <= 0.35')],
                [show('A', 'k_our_thrower_kick_ready')],
              ),
              rule(
                'A punt.',
                [is('$kind = "punt"'), is('$kick_t > 0.35'), is('$kick_t < 1.02')],
                [show('A', 'k_our_thrower_punt')],
              ),
              rule(
                'From the ground.',
                [is('$kind != "punt"'), is('$kick_t > $foot_at - 0.29'), is('$kick_t < $foot_at + 0.29')],
                [show('A', 'k_our_thrower_place_kick')],
              ),
              rule(
                'And watch it.',
                [is('$kind != "punt"'), is('$kick_t >= $foot_at + 0.29')],
                [show('A', 'k_our_heavy_ready')],
              ),
            ],
          },
        ),
        rule(
          'In line, ready.',
          [phase('kick'), is('$kicked = no'), is('P:speed < 9')],
          [
            act('copy.turn', { who: who('A'), direction: 270 }),
            act('copy.turn', { who: who('D'), direction: 90 }),
          ],
        ),
        rule(
          'With the ball, after an interception.',
          [phase('return'), thief()],
          [
            set('D:z', '10000'),
            set('ring_ball:opacity', '100'),
            act('copy.moveToCopy', { who: who('ring_ball'), target: who('D') }),
            show('D', 'k_our_runner_carry'),
          ],
          {
            rules: [
              rule(
                'Hit, but not held.',
                [when('timer.isRunning', { name: 'Stagger' })],
                [show('D', 'k_our_runner_stagger')],
              ),
            ],
          },
        ),
        rule(
          'The arm out.',
          [inPlay(), carrier(), phase('run'), when('timer.isRunning', { name: 'Arm out' })],
          [show('A', 'k_our_runner_stiff_arm')],
        ),
        rule(
          'The bluff: the arm up.',
          [is('A.slot = 0'), phase('back'), when('timer.isRunning', { name: 'Fake' })],
          [act('copy.turn', { who: who('A'), direction: 270 }), show('A', 'k_our_thrower_throw')],
        ),
        rule(
          'The quarterback faces them.',
          [
            is('A.slot = 0'),
            either([phase('set')], [phase('back'), not('timer.isRunning', { name: 'Fake' })]),
          ],
          [act('copy.turn', { who: who('A'), direction: 270 }), show('A', 'k_our_thrower_hold')],
        ),
        rule(
          'The arm.',
          [is('A.slot = 0'), phase('air')],
          [act('copy.turn', { who: who('A'), direction: 270 }), show('A', 'k_our_thrower_throw')],
        ),
        rule(
          'Hands up for it.',
          [phase('air'), is('A.slot = $thrown_to'), is('timeLeft("Flight") < 0.25')],
          [show('A', 'k_our_runner_catch')],
        ),
      ]),
      section('Feet that grip', [
        rule(
          'The faster they go, the quicker their legs: a foot on the grass stays where it is.',
          [either(...['Run', 'Carry', 'Walk', 'Backpedal'].map((look) => [is(`P:look = "${look}"`)]))],
          [
            // The speed at which each was drawn to grip: 7 yards a second for a run, 3 for a walk, 4 going backwards.
            act('look.speed', {
              who: who('P'),
              speed: f(
                'clamp(100 * P:speed / if(P:look = "Walk", 31, if(P:look = "Backpedal", 42, 77)), 30, 180)',
              ),
            }),
          ],
        ),
      ]),
      section('The end lines', [
        rule(
          'Behind the end line is the crowd. The nearer somebody comes to it, the slower they may go towards it.',
          [
            either([is(`P:y < ${TOP_END} + 4 * $yard`)], [is(`P:y > ${BOTTOM_END} - 4 * $yard`)]),
            is('$phase != "call"'),
          ],
          [
            set(
              'P:speedY',
              `clamp(P:speedY, -6 * max(0, P:y - ${TOP_END + 6}), 6 * max(0, ${BOTTOM_END - 4} - P:y))`,
            ),
            set('P:y', `clamp(P:y, ${TOP_END + 5}, ${BOTTOM_END - 3})`),
          ],
        ),
      ]),
      section('Numbers, words and the camera', [
        rule(
          'A new pose: where the number sits on it, and whether it has one. 1 is always, 2 only seen straight from behind.',
          [is('P:look != P.look_was')],
          [
            set('P.look_was', 'P:look'),
            set(
              'P.number_y',
              'if(P:look = "Ready", 2, if(P:look = "Block", 0.75, if(P:look = "Walk" or P:look = "Stand" or P:look = "Point", 1.5, if(P:look = "Get up", 3.25, if(P:look = "Cut", 2.25, if(P:look = "Carry", -1, 0))))))',
            ),
            set(
              'P.numbered',
              'if(P:look = "Beaten", 2, if(P:look = "Run" or P:look = "Carry" or P:look = "Cut" or P:look = "Ready" or P:look = "Block" or P:look = "Hold" or P:look = "Walk" or P:look = "Stiff-arm" or P:look = "Stand" or P:look = "Point" or P:look = "Get up", 1, 0))',
            ),
          ],
        ),
        rule(
          'A number on every back that is turned to us.',
          [is('N.shirt = P.shirt')],
          [
            set('N:x', 'P:x'),
            set('N:y', 'P:y + P.number_y'),
            set('N:z', 'P:z + 0.01'),
            act('copy.turn', { who: who('N'), direction: f('P:facing') }),
            set(
              'N:opacity',
              'if(P.numbered = 1 and P:facing > 200 and P:facing < 340 or P.numbered = 2 and P:facing = 270, P:opacity, 0)',
            ),
          ],
        ),
        rule(
          'Hair, a towel, a sleeve: over the player, and under the number. They are drawn for a run, and for getting up.',
          [is('ST.shirt = P.shirt')],
          [
            set('ST:x', 'P:x'),
            set('ST:y', 'P:y'),
            set('ST:z', 'P:z + 0.005'),
            act('copy.turn', { who: who('ST'), direction: f('P:facing') }),
            set('ST:opacity', 'if(P:look = "Run" or P:look = "Carry" or P:look = "Get up", P:opacity, 0)'),
          ],
          {
            rules: STARS.flatMap(({ number, shirt }) =>
              (['Run', 'Carry', 'Get up'] as const).map((pose) =>
                rule(
                  `${number}, ${pose.toLowerCase()}.`,
                  [is(`ST.shirt = ${shirt}`), is(`P:look = "${pose}"`)],
                  [show('ST', `k_stars_${number}_${pose.toLowerCase().replace(' ', '_')}`)],
                ),
              ),
            ),
          },
        ),
        rule(
          'The banner goes.',
          [either([not('timer.isRunning', { name: 'Banner' })], [phase('turn')])],
          [act('copy.hide', { who: who('banner') }), act('copy.hide', { who: who('banner_words') })],
        ),
        rule(
          'Or shows.',
          [],
          [act('copy.show', { who: who('banner') }), act('copy.show', { who: who('banner_words') })],
          {
            otherwise: true,
          },
        ),
        rule(
          'In, once somebody runs.',
          [either([phase('run')], [phase('return')]), is('$camera = "wide, then in"')],
          [zoom('150', 0.4)],
          { pace: { kind: 'once' } },
        ),
        rule(
          'Closer still, for a loose ball.',
          [...becomes('loose'), is('$camera != "always wide"')],
          [zoom('210', 0.25)],
        ),
        rule(
          'Closer, for a big hit.',
          [...becomes('over'), is('$force > 15'), is('$tackler >= 0'), is('$camera = "wide, then in"')],
          [zoom('200', 0.2)],
        ),
        rule(
          'And for a ball that nobody caught, to see who was there.',
          [
            ...becomes('over'),
            is('$incomplete = yes'),
            is('$fumbled = no'),
            is('$thrown_to >= 0'),
            is('$camera = "wide, then in"'),
          ],
          [zoom('160', 0.35)],
        ),
        rule('Wide again for the next one, unless you like it close.', becomes('call'), [
          zoom('if($camera = "always close", 150, 100)', 0),
          // Behind the cards the camera is there already.
          set('$line_y', `${44 + 110 * YARD} - $line * $yard`),
          // What was said of the last play is over too.
          act('timer.start', { name: 'Banner', seconds: 0.01 }),
        ]),
        rule(
          'The camera looks up the field from the ball, and goes with it through the air.',
          [],
          [
            act('copy.moveTo', {
              who: who('focus'),
              x: f(
                'if($phase = "air" or $was_in_air, $land_x, if($phase = "run" or $phase = "over" or $phase = "return" or $phase = "loose", $ball_x, 320))',
              ),
              y: f(
                'if($phase = "air" or $was_in_air, max($land_y, lerp($from_y, $land_y, $along) - if($side = "defence", 17, 12) * $yard), if($phase = "run" or $phase = "over" or $phase = "return" or $phase = "loose", $ball_y - if($taken and $phase != "over", -3, 2) * $yard, $line_y - if($camera = "always close", -0.6, 4.4) * $yard))',
              ),
            }),
            // In the step of the catch the ball is still said to be where it was thrown: the camera would jump back there.
            set('$was_in_air', '$phase = "air"'),
          ],
        ),
        rule(
          'After the whistle it stays with the pile, even if the one who had the ball walks away to be glad: so the words at the top cover neither.',
          [phase('over'), is('$scored = no'), is('$run_back = no'), is('$kind = "play"')],
          [
            act('copy.moveTo', {
              who: who('focus'),
              x: f('$mark_x + clamp($ball_x - $mark_x, -4 * $yard, 4 * $yard)'),
              y: f('$rest_y + clamp($ball_y - $rest_y, -2 * $yard, 1.5 * $yard) - 2 * $yard'),
            }),
          ],
        ),
        rule(
          'What is said waits until the picture has come to whoever lies there.',
          [],
          [
            ...['hint', 'hint_band'].map((name) =>
              set(
                `${name}:opacity`,
                'if($phase = "over" and ($ball_y - [camera.y]) * [camera.zoom] / 100 > 112, 0, 100)',
              ),
            ),
            // So do the yards, if they would lie over them.
            ...['marker', 'marker_words'].map((name) =>
              set(
                `${name}:opacity`,
                'if(abs($ball_x - [camera.x]) * [camera.zoom] / 100 < 92 and abs(($ball_y - [camera.y]) * [camera.zoom] / 100 + 166 - if($at_foot, 246, 98)) < 40, 0, 100)',
              ),
            ),
          ],
        ),
        rule(
          'Nobody caught it: it stays where the ball came down, with those who were there, until the words are gone.',
          [
            phase('over'),
            is('$incomplete = yes'),
            is('$taken = no'),
            is('$kind != "goal"'),
            is('$kind != "point"'),
            is('$fumbled = no'),
          ],
          [act('copy.moveTo', { who: who('focus'), x: f('$land_x'), y: f('$land_y + 2 * $yard') })],
        ),
        rule(
          'Hit too early: it stays where that was, and the flag lies there.',
          [phase('over'), is('$stands = yes'), is('$foul = "too early"')],
          [act('copy.moveTo', { who: who('focus'), x: f('$land_x'), y: f('$land_y') })],
        ),
        rule(
          'A kick: first the kicker, then the ball.',
          [either([phase('kick')], [phase('over')], [phase('ended')]), kicking(), is('$taken = no')],
          [
            act('copy.moveTo', {
              who: who('focus'),
              x: f(`if($kind = "punt" and $kicked, lerp(${MIDDLE}, $land_x, 0.7 * $along), ${MIDDLE})`),
              // Up with the ball, half-way between it and its shadow; then back to those who kicked it.
              y: f(
                'if($kicked and $along > 0 and ($phase = "kick" or $kind = "punt" or ($phase = "over" and $since <= 1)), lerp($from_y, $land_y, $along) + if($along >= 1, 0, if($kind = "punt", -5 * (1 - $along), 2)) * $yard - if($kind = "punt" and $along < 1, 0.7 * $kick_up, 0), $line_y + if($kind = "punt", 9, 5) * $yard)',
              ),
            }),
          ],
        ),
        ...clockLooks(),
        ...liveRules(),
        ...tipRules(),
      ]),
    ].map((part) => ({ ...part, items: part.items.map((one) => (one.kind === 'rule' ? waits(one) : one)) })),
  ]
}

// ---- The scene
const O_SPEED = [7.6, 5.6, 5.7, 5.6, 5.7, 5.6, 7.9, 8.7, 9.1, 9.1, 8.9]
const D_SPEED = [7.0, 5.9, 5.9, 7.0, 8.0, 7.9, 8.6, 9.0, 9.0, 8.7, 8.8]
/** Wide enough apart that somebody can run between two of them. */
const O_LINE = { 1: [-4.4, -1.15], 2: [-2.2, -0.95], 3: [0, -0.65], 4: [2.2, -0.95], 5: [4.4, -1.15] }
type Spots = Record<number, number[]>
type Routes = Record<number, [number, number, number, boolean, number[][]]>
const CLOSE: Spots = {
  ...O_LINE,
  0: [0, -1.3],
  7: [0, -6],
  6: [6.6, -1.15],
  8: [-16, -0.5],
  9: [16, -1.3],
  10: [-6.6, -1.15],
}
const SPREAD: Spots = {
  ...O_LINE,
  0: [0, -5],
  7: [-1.8, -5],
  6: [6.6, -1.15],
  8: [-19, -0.5],
  9: [19, -1.3],
  10: [-10, -1.3],
}
/** Slot: tag, ready at, waits for, stops, and the points of the route. */
const MESH: Routes = {
  10: [
    1,
    1.75,
    0,
    false,
    [
      [-8, 2.7],
      [18, 4.2],
    ],
  ],
  6: [
    2,
    1.75,
    0,
    false,
    [
      [3.4, 2.85],
      [-22.6, 4.35],
    ],
  ],
  7: [3, 2, 0.35, true, [[3.7, 3.2]]],
  9: [
    4,
    2.5,
    0,
    false,
    [
      [19, 9.7],
      [11, 31.7],
    ],
  ],
  8: [
    5,
    2.25,
    0,
    false,
    [
      [-19, 20],
      [-19.5, 44.5],
    ],
  ],
}
/** The two on the ends and the one inside go up the field and turn in; the fourth stops short, in case. */
const LONG: Routes = {
  9: [
    1,
    2.3,
    0,
    false,
    [
      [19, 12],
      [15, 45],
    ],
  ],
  8: [
    2,
    2.3,
    0,
    false,
    [
      [-19, 12],
      [-15, 45],
    ],
  ],
  10: [
    3,
    1.9,
    0,
    false,
    [
      [-9, 11],
      [-1, 38],
    ],
  ],
  6: [4, 1.1, 0, true, [[6, 6]]],
}
const SLANTS: Routes = {
  8: [
    1,
    0.95,
    0,
    false,
    [
      [-18, 3],
      [-6, 11],
    ],
  ],
  9: [
    2,
    0.95,
    0,
    false,
    [
      [18, 3],
      [6, 11],
    ],
  ],
  10: [
    3,
    0.9,
    0,
    false,
    [
      [-9.5, 2.5],
      [-18, 5],
    ],
  ],
  6: [
    4,
    1.8,
    0,
    false,
    [
      [5.4, 10],
      [5, 36],
    ],
  ],
}
const CORNERS: Routes = {
  8: [
    1,
    2.2,
    0,
    false,
    [
      [-17.5, 11],
      [-24, 24],
    ],
  ],
  9: [
    2,
    2.2,
    0,
    false,
    [
      [17.5, 11],
      [24, 24],
    ],
  ],
  10: [3, 1.7, 0, true, [[-8, 8.5]]],
  6: [4, 1.1, 0, true, [[4, 5]]],
}
/** Who has 1, who has 2 and so on: from the left to the right of the line-up. */
const KEYS = [8, 10, 7, 6, 9]
/** The back in a play for the others: with nobody left to block, out to the side, to be thrown to at the last. */
const LEAK = { ready: 2, from: 1.6, to: [-6.5, 0.5] }
const ROUTES: Record<number, Routes> = { 2: MESH, 5: LONG, 8: SLANTS, 9: CORNERS }
/** The ways of the receivers for draw-flat.py, which draws them on the grass: from where each stands, and the first choice. */
export const routeLines = () =>
  Object.entries(ROUTES).map(([play, routes]) => ({
    play: +play,
    lines: KEYS.map((slot) => ({
      first: routes[slot]?.[0] === 1,
      points: [LINE_UPS()[+play]![slot]!, ...(routes[slot]?.[4] ?? [LEAK.to])],
    })),
  }))
/** By the number of the play; 4 is a kick. */
const LINE_UPS = (): Record<number, Spots> => ({
  ...{ 1: CLOSE, 2: SPREAD, 3: SPREAD, 4: KICK, 5: SPREAD, 6: CLOSE, 7: CLOSE, 8: SPREAD, 9: SPREAD },
})
/** For a kick: seven in line and two on the ends, 0 on one knee with the ball, 8 to kick it. */
const KICK: Spots = {
  ...{
    1: [-3, -0.95],
    2: [-1.5, -0.95],
    3: [0, -0.65],
    4: [1.5, -0.95],
    5: [3, -0.95],
    6: [4.5, -1.15],
    10: [-4.5, -1.15],
  },
  ...{ 7: [6, -2], 9: [-6, -2], 0: [1.5, -7.2], 8: [-2.4, -10] },
}
type Job = {
  does: string
  at?: number[]
  across?: number
  man?: number
  zone?: number[]
  reach?: number
  deep?: boolean
}
const RUSH = [-5.8, -1.6, 1.4, 6].map((x): Job => ({ does: 'rush', at: [x, 1.75] }))
const CALLS: Job[][] = [
  [
    ...RUSH,
    { does: 'zone', at: [-2.6, 4.8], zone: [-4.5, 8], reach: 7 },
    { does: 'zone', at: [2.4, 4.8], zone: [4.5, 8], reach: 7 },
    { does: 'zone', at: [0, 5], across: 10, zone: [-13.5, 6], reach: 9.5 },
    { does: 'zone', at: [0, 7], across: 8, zone: [-17, 17], reach: 10, deep: true },
    { does: 'zone', at: [0, 7], across: 9, zone: [17, 17], reach: 10, deep: true },
    { does: 'zone', at: [8, 7], zone: [13.5, 6], reach: 9.5 },
    { does: 'zone', at: [0, 14], zone: [0, 19], reach: 10, deep: true },
  ],
  [
    ...RUSH,
    { does: 'man', at: [-2.08, 2.9], man: 7 },
    { does: 'spy', at: [1.92, 2.9] },
    { does: 'man', at: [0, 3], across: 10, man: 10 },
    { does: 'man', at: [0, 5], across: 8, man: 8 },
    { does: 'man', at: [0, 5], across: 9, man: 9 },
    { does: 'man', at: [5.5, 3.2], man: 6 },
    { does: 'zone', at: [0, 14], zone: [0, 13], reach: 10, deep: true },
  ],
  [
    ...RUSH,
    { does: 'zone', at: [-2.6, 4.8], zone: [-8, 9], reach: 7 },
    { does: 'zone', at: [2.4, 4.8], zone: [1, 11], reach: 7 },
    { does: 'zone', at: [0, 5], across: 10, zone: [9, 9], reach: 9.5 },
    { does: 'zone', at: [0, 7], across: 8, zone: [-18, 5], reach: 9.5 },
    { does: 'zone', at: [0, 7], across: 9, zone: [18, 5], reach: 9.5 },
    { does: 'zone', at: [11, 13], zone: [12, 18], reach: 10, deep: true },
    { does: 'zone', at: [-11, 13], zone: [-12, 18], reach: 10, deep: true },
  ],
]
/** Six come, two of them from the outside. Behind them everybody has one receiver, with one deep. */
const EDGES: Job[] = [
  ...RUSH,
  { does: 'rush', at: [-7.8, 1.9] },
  { does: 'rush', at: [7.8, 1.9] },
  { does: 'man', at: [0, 3], across: 10, man: 10 },
  { does: 'man', at: [0, 5], across: 8, man: 8 },
  { does: 'man', at: [0, 5], across: 9, man: 9 },
  { does: 'man', at: [4, 4.5], man: 6 },
  { does: 'zone', at: [0, 12], zone: [0, 13], reach: 10, deep: true },
]
const KICK_CALL: Job[] = [
  ...[-5, -3, -1, 1, 3, 5].map((x): Job => ({ does: 'kick', at: [x, 1.4] })),
  ...[-7.5, 7.5].map((x): Job => ({ does: 'kick', at: [x, 1.8] })),
  ...[-9, 9].map((x): Job => ({ does: 'kick', at: [x, 9] })),
  { does: 'kick', at: [0, 20] },
]
const LAYER = { attack: 'l_', defence: 'l_stop_' }
const layer = (side: 'attack' | 'defence', id: string, name: string, more: Partial<Layer> = {}): Layer => ({
  ...{
    id: `${LAYER[side]}${id}`,
    name,
    fixed: false,
    parallax: { x: 1, y: 1 },
    opacity: 100,
    visible: true,
    ...more,
  },
})
type Put = Omit<CopyPlacement, 'id'>
const put = (name: string, on: string, x: number, y: number, more: Partial<Put> = {}): Put => ({
  ...{ thing: `t_${name}`, layer: `l_${on}`, x, y, ...more },
})
const v = (whose: string, all: Record<string, ValueDef['start']>) => ({
  values: Object.fromEntries(Object.entries(all).map(([name, start]) => [valueId(whose, name), start])),
})
/** Text is put by its middle; here by its top left corner, as it was laid out. */
function words_at(
  name: string,
  on: string,
  x: number,
  y: number,
  text?: CopyPlacement['text'],
  more: Partial<Put> = {},
) {
  const { width, height } = things.find(({ id }) => id === `t_${name}`)!.text!
  return put(name, on, x + width / 2, y + height / 2, { ...(text === undefined ? {} : { text }), ...more })
}
/** Words lie evenly about the middle of their box, so a short text would hang lower than a long one. */
const lines = (words: string) => {
  let [count, room] = [1, 0]
  for (const word of words.split(' ')) {
    if (room + word.length > 17) [count, room] = [count + 1, 0]
    room += word.length + 1
  }
  return count
}
/** Go for it, a kick, or a punt; after a touchdown, two points or one. */
const CHOICE = {
  name: [
    'if($choosing = "extra", "Two points", "Go for it")',
    'if($choosing = "extra", "One point", "Kick")',
    '"Punt"',
  ],
  big: [
    'round($chance_go) & "%"',
    'if($chance_kick = 0, "Too far", round($chance_kick) & "%")',
    'if($line + 42 >= 100, "Their 20", if($line + 42 > 50, "Their " & round(58 - $line), "Own " & round($line + 42)))',
  ],
  says: [
    'if($choosing = "extra", "One play from the 2. All or nothing.", "One play for the " & if($to_go < 1.5, "yard", round($to_go) & " yards") & " you need. Short, and they start right here.")',
    'if($choosing = "extra", "A short kick through the posts.", "Three points from " & round($kick_far) & " yards. Miss, and they start where you kicked.")',
    '"Kick it far away. No points, but they start about there."',
  ],
}
/** The calling screen: the coach on the left, three cards, and the chart. */
function calling(ours: boolean): Put[] {
  const on = 'calling'
  const PICKED = PLAYS.reduceRight(
    (rest, { name, about }) => `if($pick = ${about.Number}, "${name}", ${rest})`,
    '""',
  )
  const CALLED = CALL_CARDS.reduceRight(
    (rest, { name, number }) => `if($pick = ${number}, "${name}", ${rest})`,
    '""',
  )
  return [
    put(ours ? 'paper_attack' : 'paper_defend', on, 0, 0),
    words_at('title', on, 12, 34, ours ? 'Attack' : 'Defend'),
    put('coach', on, 14, 76),
    put('note', on, 10, 204),
    words_at(
      'note_head',
      on,
      19,
      210,
      f(
        `if($choosing != "plays", if($best = 1, "Go!", if($best = 2, "Kick it.", "Punt.")), if($side = "attack", ${PICKED}, ${CALLED}))`,
      ),
    ),
    words_at('note_words', on, 19, 229, f('$why')),
    ...(ours
      ? PLAYS.map(({ id, name, says, about }) => ({
          ...{ id, name, says, number: about.Number, draws: id, page: about.Page, bar: about.Family },
          seen: 'They have seen it',
        }))
      : CALL_CARDS.map((call) => ({ ...call, page: 1, bar: call.stops, seen: 'They have run it' }))
    ).flatMap(({ id, name, says, number, draws, page, bar, seen }, i) => {
      const x = 152 + (i % 4) * 118
      const on_page = v('PG', { page })
      return [
        put(id, on, x + 55, 172, on_page),
        words_at('card_head', on, x + 3, 43, f(`if($pick = ${number}, "Coach’s pick", "")`), on_page),
        put(`draws_${draws}`, on, x + 5, 61, on_page),
        words_at('card_name', on, x + 6, 145, name, on_page),
        words_at('card_says', on, x + 6, 166 + (lines(says) - 2) * 7, says, on_page),
        words_at('card_arrow', on, x + 40, 205, ARROWS[i % 4]!, on_page),
        words_at('card_seen', on, x + 6, 247, seen, on_page),
        put('track', on, x + 5, 266, { ...on_page, size: 100 }),
        put('bar', on, x + 6, 267, {
          fill: 0,
          values: { ...on_page.values, ...v('BAR', { for_play: bar }).values },
        }),
      ]
    }),
    ...[1, 2, 3].flatMap((number, i) => {
      const x = 152 + i * 118
      // There is no punt after a touchdown: that card goes, and its words with it.
      const unlessExtra = (words: string) => (number === 3 ? `if($choosing = "extra", "", ${words})` : words)
      return [
        put('choice', on, x + 55, 172, v('CH', { number })),
        words_at('choice_head', on, x + 3, 43, f(unlessExtra(`if($best = ${number}, "Coach’s pick", "Or")`))),
        words_at('choice_name', on, x + 9, 66, f(unlessExtra(CHOICE.name[i]!))),
        words_at('choice_big', on, x + 9, 96, f(unlessExtra(CHOICE.big[i]!))),
        words_at('choice_says', on, x + 6, 146, f(unlessExtra(CHOICE.says[i]!))),
        words_at('choice_arrow', on, x + 40, 252, f(unlessExtra(`"${['←', '↑', '→'][i]}"`))),
      ]
    }),
    // The other side's cards are here too, far away: their Values say what the play is.
    ...(ours ? [] : PLAYS).map(({ id }) => put(id, on, 0, -900, v('PG', { page: 1 }))),
    put('time_out', on, 71, 318),
    put('watch', on, 208, 318),
    put('choose_camera', on, 326, 318),
    put('clock_button', on, 444, 318),
    ...(ours ? [put('more', on, 562, 318)] : []),
  ]
}
/** The stars play when the Lamplighters have the ball. */
const star = (ours: boolean, shirt: number): Record<string, number> =>
  (ours && STARS.find((one) => one.shirt === shirt)?.better) || {}
function copies(side: 'attack' | 'defence'): Put[] {
  const ours = side === 'attack'
  const spot = (name: string, [x, y]: number[], all: Record<string, ValueDef['start']>) => {
    const { x: px, y: py } = at(x!, y!)
    const whose = { spot_attack: 'LA', spot_defence: 'LD', route: 'R', zone: 'Z' }[name]!
    return put(name, 'marks', px, py, v(whose, all))
  }
  const ourThing = (slot: number) =>
    `${ours ? 'our' : 'q'}_${slot === 6 || slot === 7 ? 'runner' : slot > 0 && slot < 6 ? 'heavy' : 'thrower'}`
  const theirThing = (slot: number) =>
    `${ours ? 'their' : 'l'}_${slot < 4 ? 'heavy' : slot < 6 ? 'runner' : 'back'}`
  const slots = Array.from({ length: 11 }, (_, i) => i)
  return [
    // The end we are going to is at the top.
    ...[ours ? 'quarrymen' : 'lamplighters', ours ? 'lamplighters' : 'quarrymen'].flatMap((name, i) => [
      ...[0, 1, 2, 3].map((n) => put(`end_${name}`, 'field', 27 + n * 146.5, i ? 1254 : 44)),
      put(`end_name_${name}`, 'field', MIDDLE, (i ? 1254 : 44) + 55),
    ]),
    ...[10, 20, 30, 40, 50, 60, 70, 80, 90].flatMap((yard) =>
      [6, 47.3].map((across) =>
        put(
          `yards_${Math.min(yard, 100 - yard)}`,
          'field',
          27 + across * YARD,
          44 + YARD * (110 - yard) + 21,
        ),
      ),
    ),
    ...[0, 1, 2, 3].flatMap((n) => [
      put('crowd_far', 'field', 80 + n * 160, 24),
      put('crowd_near', 'field', 80 + n * 160, 1392),
    ]),
    ...[40, 62].flatMap((yard) => [
      put('bench_lamplighters', 'field', 4, 44 + YARD * (110 - yard)),
      put('bench_quarrymen', 'field', 636, 44 + YARD * (110 - yard)),
    ]),
    put('posts', 'field', MIDDLE, 54),
    ...[27, 319.8].flatMap((x) => [
      put('line_ball', 'ground', x, HOME),
      put('line_gain', 'ground', x, HOME - 110),
    ]),
    put('ways', 'ground', MIDDLE, HOME, { visible: false }),
    ...slots.map((i) => put('our_shadow', 'ground', 0, 0, v('SA', { whose: i }))),
    ...slots.map((i) => put('their_shadow', 'ground', 0, 0, v('SD', { whose: i }))),
    ...[-3, -1.5, 0, 1.5, 3].map((aside) => put('gap', 'ground', 0, 0, v('G', { aside }))),
    ...['scrape', 'ring_ball', 'ring', 'landing', 'ball_shadow'].map((name) =>
      put(name, 'ground', 0, 0, { visible: false }),
    ),
    ...slots.map((slot) => {
      const [x, y] = CLOSE[slot]!
      return put(ourThing(slot), 'players', at(x!, y!).x, at(x!, y!).y, {
        facing: 270,
        ...v('P', { slot, best_speed: O_SPEED[slot]!, shirt: slot, ...star(ours, slot) }),
      })
    }),
    ...slots.map((slot) => {
      const [x, y] = CALLS[0]![slot]!.at!
      return put(theirThing(slot), 'players', at(x!, y!).x, at(x!, y!).y, {
        facing: 90,
        ...v('P', { slot, best_speed: D_SPEED[slot]!, shirt: 20 + slot, ...star(ours, 20 + slot) }),
      })
    }),
    ...(['l', 'q'] as const).flatMap((team) =>
      slots.map((slot) => {
        const against = (team === 'l') !== ours
        return put(`number_${team}`, 'players', 0, 0, {
          ...{ look: `k_number_${team}_${ON_SHIRTS[team][against ? 1 : 0]![slot]}`, opacity: 0 },
          ...v('N', { shirt: slot + (against ? 20 : 0), reads: ON_SHIRTS[team][against ? 1 : 0]![slot]! }),
        })
      }),
    ),
    ...(ours
      ? STARS.map(({ number, shirt }) =>
          put('star', 'players', 0, 0, { look: `k_stars_${number}_run`, opacity: 0, ...v('ST', { shirt }) }),
        )
      : []),
    put('official', 'players', MIDDLE + 9 * YARD, HOME + 9 * YARD),
    ...['flag', 'ball'].map((name) => put(name, 'above', 0, 0, { visible: false })),
    put('marker', 'screen', 320, 98, { visible: false }),
    put('marker_words', 'screen', 330, 97, { visible: false }),
    ...NUMBERS.map((n) => put(`tag_${n}`, 'above', 0, 0, { visible: false })),
    put('focus', 'above', MIDDLE, HOME - 60),
    put('pointer', 'above', 0, 0, { visible: false }),
    put('voice', 'above', 0, 0, { visible: false }),
    put('live_plate', 'screen', LIVE_AT.x, LIVE_AT.y, { visible: false }),
    put('live', 'screen', LIVE_AT.x, LIVE_AT.y, { visible: false }),
    // The plays and the calls, as marks on the grass.
    ...Object.entries(LINE_UPS()).flatMap(([number, places]) =>
      slots.map((slot) => {
        const routes = ROUTES[+number]
        const route = routes?.[slot]
        const [tag, ready_at, waits_for, stops] = route ?? [0, 0, 0, false]
        // The back blocks first in most plays, and can be thrown to all the same.
        const leaks = routes && !route && slot === 7
        const does =
          number === '4' ? 'kick' : route ? 'route' : slot === 0 || (!routes && slot === 7) ? 'ball' : 'block'
        return spot('spot_attack', places[slot]!, {
          for_play: +number,
          for_slot: slot,
          does,
          tag: leaks ? 5 : tag,
          // From left to right as they line up, and the same person has the same number in every play.
          key: routes ? KEYS.indexOf(slot) + 1 : 0,
          ready_at: leaks ? LEAK.ready : ready_at,
          waits_for,
          stops: leaks || stops,
        })
      }),
    ),
    ...Object.entries(ROUTES).flatMap(([number, routes]) =>
      Object.entries(routes).flatMap(([slot, [, , , , points]]) =>
        points.map((point, i) => spot('route', point, { for_play: +number, for_slot: +slot, point: i + 1 })),
      ),
    ),
    ...Object.entries(ROUTES).flatMap(([number, routes]) =>
      routes[7] ? [] : [spot('route', LEAK.to, { for_play: +number, for_slot: 7, point: 1 })],
    ),
    ...[...CALLS, KICK_CALL, EDGES].flatMap((jobs, i) =>
      jobs.flatMap((job, slot) => [
        spot('spot_defence', job.at!, {
          ...{
            for_call: i + 1,
            for_slot: slot,
            does: job.does,
            marks_slot: job.man ?? -1,
            across_from: job.across ?? -1,
          },
          ...{ reach: job.reach ?? 0, deep: job.deep ?? false },
        }),
        ...(job.zone ? [spot('zone', job.zone, { for_call: i + 1, for_slot: slot })] : []),
      ]),
    ),
    ...calling(ours),
    // One more on each side and a row above, or a shake would show the edge.
    ...[-1, 0, 1, 2, 3, 4].flatMap((n) => [
      put('board', 'screen', n * 159.5, -29),
      put('board', 'screen', n * 159.5, 0),
    ]),
    words_at('board_us', 'screen', 12, 5, f('"Lamplighters " & $us')),
    words_at('board_them', 'screen', 143, 5, f('"Quarrymen " & $them')),
    put('late_plate', 'screen', 311, 15.5, { opacity: 0 }),
    words_at('board_clock', 'screen', 278, 5, f(CLOCK)),
    put('stopwatch', 'screen', 367, 15),
    words_at('board_play', 'screen', 378, 5, f(PLAY_CLOCK)),
    words_at('board_words', 'screen', 408, 5),
    put('hint_band', 'screen', 320, 320.5, { visible: false }),
    put('hint', 'screen', 320, 320.5),
    put('banner', 'screen', 140, 262, { visible: false }),
    put('turn_paper', 'calling', 0, 0, { visible: false }),
    put('turn_says', 'calling', 320, 180, { visible: false }),
    words_at('banner_words', 'screen', 155, 269, undefined, { visible: false }),
    ...Array.from({ length: 21 }, (_, i) => i - 10).map((aside) =>
      put('tick', 'screen', MIDDLE + aside * 12, 299, { visible: false, ...v('TI', { aside }) }),
    ),
    put('needle', 'screen', MIDDLE, 284, { visible: false }),
    put('again', 'screen', MIDDLE, 316, { visible: false }),
    put('count_disc', 'screen', MIDDLE, 58, { opacity: 0 }),
    put('count', 'screen', MIDDLE, 58, { opacity: 0 }),
    put('lesson_plate', 'screen', MIDDLE, 200, { visible: false }),
    put('lesson', 'screen', MIDDLE, 200, { visible: false }),
    ...stripCopies((name, x, y, more) => put(name, 'screen', x, y, more)),
    ...helpCopies((name, x, y, more) => put(name, 'screen', x, y, more)),
  ]
}
const CARD_THINGS = new Set([
  ...[...PLAYS, ...CALL_CARDS].map(({ id }) => `t_${id}`),
  ...things.map(({ id }) => id).filter((id) => /^t_(draws_|card_|track$|bar$)/.test(id)),
])
const ATTACK = ['our_heavy', 'our_runner', 'our_thrower', 'q_heavy', 'q_runner', 'q_thrower'].map(
  (id) => `t_${id}`,
)
const DEFENCE = ['their_heavy', 'their_runner', 'their_back', 'l_heavy', 'l_runner', 'l_back'].map(
  (id) => `t_${id}`,
)
const field = fieldTiles()
export function makeProject(choices: Choices): ProjectDoc {
  const items: ProjectDoc['sharedRules']['items'] = rules(choices)
  return {
    ...newProject('p_keep_them_honest_drive', 'Keep Them Honest'),
    ...{ author: 'Knockabout contributors', viewSize: { width: 640, height: 360 }, barColour: '#1c1626' },
    firstScene: choices.title ? 's_title' : choices.side === 'defence' ? 's_stop' : 's_field',
    // Both scenes run the same rules. They differ in who wears what, and in which cards are on the table.
    sharedRules: { items },
    scenes: [
      ...(['attack', 'defence'] as const).map(
        (side): Scene => ({
          ...{
            id: side === 'attack' ? 's_field' : 's_stop',
            name: side === 'attack' ? 'Our ball' : 'Their ball',
          },
          ...{ width: 640, height: 1408, background: '#4b7b4b' },
          view: { kind: 'flat', tile: { width: 64, height: 22 } },
          layers: [
            layer(side, 'field', 'Field', { tiles: field.map }),
            layer(side, 'marks', 'Plays and calls', { visible: false }),
            layer(side, 'ground', 'On the grass'),
            layer(side, 'players', 'Players'),
            layer(side, 'above', 'Above them'),
            layer(side, 'calling', 'Calling screen', { fixed: true }),
            layer(side, 'screen', 'Screen', { fixed: true }),
          ],
          copies: copies(side).map(
            (copy, i): CopyPlacement => ({
              ...{ id: `c_${side}_${i + 1}`, ...copy },
              layer: copy.layer.replace('l_', LAYER[side]),
            }),
          ),
          ...{
            values: [],
            useSharedRules: true,
            rules: { items: [] },
            cameraStart: { x: MIDDLE, y: HOME - 60 },
          },
        }),
      ),
      ...bigScenes(),
      matchScene(),
      titleScene(),
    ],
    things: [...things, ...bigThings, ...matchThings, ...titleThings],
    tilesets: [field.tileset],
    groups: [
      ...bigGroups,
      {
        ...{ id: 'g_calling', name: 'Calling screen', values: [] },
        things: [...new Set([...calling(true), ...calling(false)].map((one) => one.thing))],
      },
      {
        ...{ id: 'g_cards', name: 'Play and call cards', values: values('PG', { Page: 1 }) },
        things: [...new Set([...calling(true), ...calling(false)].map((one) => one.thing))].filter((id) =>
          CARD_THINGS.has(id),
        ),
      },
      {
        ...{ id: 'g_choices', name: 'Choices', values: [] },
        things: [
          't_choice',
          't_choice_head',
          't_choice_name',
          't_choice_big',
          't_choice_says',
          't_choice_arrow',
        ],
      },
      {
        ...{ id: 'g_board', name: 'Score board', values: [] },
        things: [
          't_board',
          't_board_us',
          't_board_them',
          't_board_clock',
          't_board_words',
          't_late_plate',
          't_stopwatch',
          't_board_play',
        ],
      },
      helpGroup,
      { ...{ id: 'g_swing', name: 'Scale for a kick', values: [] }, things: ['t_tick', 't_needle'] },
      {
        ...{ id: 'g_tags', name: 'Tags' },
        things: NUMBERS.map((n) => `t_tag_${n}`),
        values: values('T', { Key: 1, Tag: 0, Far: 0, Is: '', Was: '', Away: false, Shy: 0, Lift: 0 }),
      },
      {
        ...{ id: 'g_turf', name: 'Turf' },
        things: [1, 2, 3, 4].map((n) => `t_turf_${n}`),
        values: [],
      },
      {
        ...{ id: 'g_numbers', name: 'Numbers' },
        things: ['t_number_l', 't_number_q'],
        values: values('N', { Shirt: 0, Reads: 0 }),
      },
      {
        ...{ id: 'g_players', name: 'Players' },
        things: [...ATTACK, ...DEFENCE],
        values: values('P', {
          ...{ Slot: 0, Shirt: 0, 'Best speed': 7, Top: 0, Quick: 60, Strong: 60, Skill: 60, Sense: 60 },
          ...{
            Does: '',
            'Want x': 0,
            'Look was': '',
            'Number y': 0,
            Numbered: 0,
            'Held x': 0,
            'Held y': 0,
            'Kept x': 0,
            'Kept y': 0,
            'Kept pace': 1,
            'Kept brakes': true,
            'Kept settles': 5,
            'Want y': 0,
            Pace: 1,
            Settles: 5,
            Brakes: true,
            Down: 0,
            Thrown: 0,
            Tried: 0,
            'Has it': false,
            'Can hit': true,
            Side: 0,
            With: -1,
            Beat: -1,
          },
          ...{
            Nimble: 1,
            Gear: 1,
            Fresh: 1,
            Chased: 0,
            Lunges: 0,
            'Sees it': 0,
            Slips: 0,
            'Goes for it': false,
            'Rank by': 0,
            Yours: false,
            'Ahead of it': 0,
            Goes: 0,
            Line: '',
            'Far now': 0,
            Helps: -1,
            Helped: false,
            Part: '',
            'Goes at': 0,
            Steered: false,
            Score: 0,
            Point: 1,
          },
          ...{ Far: 0, Goes: 0, 'Turn x': 0, 'Turn y': 0, Share: 0 },
        }),
      },
      {
        ...{ id: 'g_attack', name: 'Attack', things: ATTACK },
        values: values('P', {
          Tag: 0,
          Key: 0,
          Eyed: 0,
          'Ready at': 0,
          'Waits for': 0,
          Stops: false,
          'End x': 0,
          'End y': 0,
          Furthest: 0,
        }),
      },
      {
        ...{ id: 'g_defence', name: 'Defence', things: DEFENCE },
        values: values('P', {
          ...{ 'Marks slot': -1, 'Across from': -1, Reach: 0, Deep: false, Reads: 0, Sees: 0, 'Ahead by': 0 },
          ...{
            Hold: 0,
            Sheds: 0,
            Drive: 0,
            Edge: 0,
            Claimed: false,
            Looks: true,
            'Loose lineman': 0,
            Bites: 0,
            'Stand x': 0,
            'Stand y': 0,
            'Set at': 0,
            Odds: 0,
            Comes: 0,
            Aside: 0,
          },
          ...{ 'Last x': 0, 'Last y': 0, Gives: 0 },
        }),
      },
      {
        ...{ id: 'g_calls', name: 'Calls', things: CALL_CARDS.map(({ id }) => `t_${id}`) },
        values: values('K', { Number: 0 }),
      },
      {
        ...{ id: 'g_plays', name: 'Plays', things: PLAYS.map(({ id }) => `t_${id}`) },
        values: values('C', {
          ...{
            Number: 0,
            Family: 1,
            Page: 1,
            'Is a run': false,
            'To hole': 0,
            'Hands off at': 0,
            Puller: -1,
            'Push back': 0,
          },
          ...{ Trusts: 0, Uneven: 1, Rushed: 1, 'Drops back': 0, Shown: 0 },
        }),
      },
    ],
    values: [
      ...values('$', {
        ...{
          Hands: choices.hands,
          Attacker: 'person',
          Defender: 'computer',
          Side: choices.side ?? 'attack',
          Us: 0,
          Them: 0,
          Camera: choices.camera ?? 'wide, then in',
          Yard: YARD,
          Phase: 'call',
          'Phase before': '',
          'Phase is new': false,
          T: 0,
        },
        ...{
          Line: choices.from?.line ?? 35,
          Down: choices.from?.down ?? 1,
          'To go': choices.from?.toGo ?? 10,
          Play: 1,
          Call: 1,
          Pick: 1,
          Chosen: 0,
          Page: 1,
          Draw: 0,
          Family: 1,
          'Read it': false,
          Teaching: false,
          'Thrown way': 0,
          Solid: false,
          Sheds: 1,
          Grab: 0.88,
          // How far bodies fly: 1, or less by the book.
          Hits: 1,
          'Begins at': 35,
          Dived: false,
          'Thrown far': 0,
          ...{
            'Held up': 0,
            Lane: 8,
            'Lean on': 6,
            'Open field': 0.6,
            'Open deep': 0.2,
            // After a catch on the run: the speed that is kept, and how much harder the first ones find it to tackle.
            Stride: 0.95,
            'Catch open': 0.5,
            'In stride': false,
            // Of a side two scores in front: how often it calls Cover three for that alone. And after no huddle: the call before.
            'Sit deep': 0.2,
            'Same call': 0,
            'Open gear': 1.14,
            Away: 0,
            // How much better the Quarrymen are at everything: without the ball, and with it.
            Level: 6.5,
            'Level ball': 38,
            Lanes: 2.4,
            Covers: 0.08,
            // And more for each yard of a throw beyond twelve: a long ball hangs, and whoever stands there gets a hand to it.
            'Covers far': 0.025,
            // How often they take a throw that is nearer to them, for each yard that it is nearer.
            Picks: 0.055,
            // How far the deep ones stay behind the receiver who is furthest up the field, in yards.
            Cushion: 8,
            'Away gear': 1.42,
            'Away for': 2.4,
            'Theirs away': 0.9,
            Back: 0,
          },
          Blocked: false,
          Why: '',
          Most: 0,
          'How sure': 0,
          Once: 0,
          // The match. A quarter is short, because the clock also runs while you choose; Length is in seconds.
          ...{
            Quarter: 1,
            Clock: 104,
            Length: 104,
            Running: false,
            Thinking: 0,
            'Outs us': 2,
            'Outs them': 2,
          },
          ...{ First: choices.side ?? 'attack', Inside: choices.side ?? 'attack', Interval: '', Late: false },
          ...{ Sits: false, Drains: false, Last: false, 'No huddle': false, Asked: false },
          ...{
            Style: 'Under the lights',
            Fouls: 0.012,
            Foul: '',
            Stands: false,
            Judging: false,
            'Arm hit': 1,
            Walk: 0,
            Warned: false,
          },
          ...{
            'Us scored': 0,
            'Them scored': 0,
            'Us yards': 0,
            'Them yards': 0,
            'Us long': 0,
            'Them long': 0,
          },
          ...CLOCK_VALUES,
          ...{ 'Quick again': false, Jumper: -1 },
          ...{ Luck: 0, Seen: 0, 'Since big': 9, Picture: '', Hero: 0, 'Hero slot': 0, 'Hero side': 'l' },
          ...{ 'Hero body': '', Shown: 0, 'Picture no': 0, Grown: 100, Aside: 0, Below: 0 },
          Said: '',
          Good: false,
          Whistle: false,
          'Mark x': 0,
          'Turf way': 0,
          Since: 0,
          Flavour: 1,
          Stopped: false,
        },
        ...{ 'Line y': HOME, Moved: 0, 'Hole x': MIDDLE, Carrier: 0, 'Looks at': 1, 'Looked since': 0 },
        ...{
          'Is a run': true,
          'To hole': 0,
          'Hands off at': 0,
          Puller: -1,
          'Push back': 0,
          Trusts: 0,
          Uneven: 1,
        },
        ...{ Rushed: 1, 'Drops back': 0, 'Ball x': 0, 'Ball y': 0, 'Ball speed x': 0, 'Ball speed y': 0 },
        ...{
          'Rusher x': 0,
          'Rusher y': 0,
          'Rusher far': 99,
          Pressed: false,
          'Lead x': 0,
          'Lead y': 0,
          'Lead time': 0,
        },
        ...{
          'Throw far': 0,
          Room: 0,
          'Thrown to': -1,
          'Misses by': 0,
          'Land x': 0,
          'Land y': 0,
          'From x': 0,
          'From y': 0,
        },
        ...{
          Flight: 1,
          Along: 0,
          'Foot at': 0.5,
          'Posts at': 0,
          'From x': 320,
          'Near us': 0,
          'Near them': 0,
          Close: 0,
          Cover: 0,
          Swerve: 0,
          Lean: 0,
          Mine: 5,
          Stick: 0,
          Patience: 1,
          Instinct: 0.4,
          Agile: 30,
          Cuts: 0,
          'Same way': 0,
          'Zone x': 0,
          'Zone y': 0,
        },
        ...{
          Tackler: -1,
          Force: 0,
          'Hit x': 0,
          'Hit y': 0,
          Gain: 0,
          Caught: false,
          Loose: false,
          // A loose ball. "Holds to" is the hardest knock an arm can take.
          Fumbled: false,
          'Holds to': 20,
          Jar: 0,
          Fumbler: -1,
          'Spilt by': -1,
          'Spilt at': 0,
          'Spilt why': '',
          'Loose t': 0,
          'Ball up': 0,
          'Ball climbs': 0,
          'Who has it': -1,
          'Fell on it': false,
          Out: false,
          Safety: false,
          'Lost it': false,
          // Kicks and choices. Kind: play, two, goal, point or punt. Choosing: plays, fourth or extra.
          Kind: 'play',
          Choosing: choices.from?.choosing ?? 'plays',
          Choice: 0,
          Best: 1,
          'Chance go': 0,
          Behind: 0,
          'Chance kick': 0,
          'Kick far': 0,
          'Kick good': false,
          Kicked: false,
          Jumping: false,
          'Kick t': 0,
          'Kick air': 1,
          Roll: 0,
          Rolls: 0,
          'Rolls to': 0,
          'Kick up': 0,
          Aim: 0,
          Miss: 0,
          'Punt to': 0,
          Taken: false,
          Downed: false,
          'Run back': false,
          Thief: -1,
          'Rest y': 0,
        },
        ...{
          Scored: false,
          Hurried: false,
          'Too soon': false,
          'Thrown away': false,
          Knocked: false,
          Incomplete: false,
          Sacked: false,
        },
      }),
      ...values('$', { 'Style now': 1, ...CONTROL_VALUES, Lessons: Boolean(choices.title) }),
      ...values('$', { ...REMEMBERED, ...CONTROLS_REMEMBERED }).map((one) => ({ ...one, saved: true })),
    ],
    controls,
    assets,
  }
}
/** Every rule, nested ones too. */
export const countRules = (project: ProjectDoc) => {
  const inside = (rule: Rule): number => 1 + (rule.rules ?? []).reduce((sum, each) => sum + inside(each), 0)
  let [top, all] = [0, 0]
  for (const item of project.sharedRules.items)
    for (const one of item.kind === 'section' ? item.items : [item])
      if (one.kind === 'rule') {
        top++
        all += inside(one)
      }
  return { top, all }
}
