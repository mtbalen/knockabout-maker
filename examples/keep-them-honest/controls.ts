// Which keys do something now, and what. One table, MOMENTS, says it for every moment of the game: the strip at the foot
// of the picture shows it, the page of all keys is made of the same words, and controls.test.ts presses every key in
// every moment and compares what happens with what the strip says.
import type { CopyPlacement, ProjectDoc, Rule, Thing, ValueDef } from '@knockabout/model'
import {
  act,
  becomes,
  each,
  either,
  f,
  flatLook,
  is,
  not,
  rule,
  set,
  show,
  sound,
  thing,
  valueId,
  when,
  who,
  words,
} from './parts.ts'

const [INK, GOLD] = ['#1c1626', '#ffd24a']
const phase = (name: string) => is(`$phase = "${name}"`)
const ours = () => is('$attacker = "person"')
const theirs = () => is('$defender = "person"')
const pressed = (control: string) => when('input.pressed', { control })
const held = (control: string) => when('input.held', { control })
const WAYS = ['left', 'right', 'up', 'down']
export const NUMBERS = [1, 2, 3, 4, 5]

// ---- The keys
type Control = ProjectDoc['controls'][number]
const control = (id: string, name: string, role: string, keys: string[], gamepad: string[]) =>
  ({ id, name, player: 1, role, keys, gamepad }) as Control
/** No round button on a phone: there one presses the player. */
const extra = (id: string, name: string, keys: string[], gamepad: string[] = []) =>
  ({ id, name, player: 1, keys, gamepad, touch: false }) as unknown as Control
/** Keys alone: they are the second player's because a player has sixteen at most. */
const which = (id: string, name: string, keys: string[]) =>
  ({ id, name, player: 2, keys, gamepad: [], touch: false }) as unknown as Control
/** On a gamepad: the star is the lower button, and these are the others from left to right. */
export const PAD = ['west', 'north', 'east', 'right']
export const controls: Control[] = [
  control('i_left', 'Left', 'left', ['ArrowLeft', 'KeyA'], ['dpadLeft', 'leftStickLeft']),
  control('i_right', 'Right', 'right', ['ArrowRight', 'KeyD'], ['dpadRight', 'leftStickRight']),
  control('i_up', 'Up', 'up', ['ArrowUp', 'KeyW'], ['dpadUp', 'leftStickUp']),
  control('i_down', 'Down', 'down', ['ArrowDown', 'KeyS'], ['dpadDown', 'leftStickDown']),
  control('i_one', 'A', 'action1', ['Space', 'Period'], ['south']),
  control('i_two', 'B', 'action2', ['Enter', 'Slash'], ['west']),
  ...NUMBERS.map((n) => which(`i_to_${n}`, `Throw to ${n}`, [`Digit${n}`, `Numpad${n}`])),
  extra('i_help', 'All keys', ['KeyH'], ['select']),
  extra('i_pad_west', 'Pad: first of the others', [], ['west']),
  extra('i_pad_north', 'Pad: second of the others', [], ['north']),
  extra('i_pad_east', 'Pad: third of the others', [], ['east']),
  extra('i_pad_right', 'Pad: fourth of the others', [], ['rightShoulder']),
  extra('i_pad_left', 'Pad: bluff', [], ['leftShoulder']),
  which('i_key_space', 'Space itself', ['Space']),
  which('i_key_period', 'Period itself', ['Period']),
  which('i_key_enter', 'Enter itself', ['Enter']),
  which('i_key_slash', 'Slash itself', ['Slash']),
  which('i_key_arrows', 'The arrows', ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']),
  which('i_key_letters', 'W A S D', ['KeyW', 'KeyA', 'KeyS', 'KeyD']),
]

/** Everything that throws, but for the star. */
export const THROWS = [...NUMBERS.map((n) => `i_to_${n}`), ...PAD.map((name) => `i_pad_${name}`)]
/** On a gamepad the button for the other things throws too, so in the pocket the bluff is on the left shoulder. */
export const bluffs = (what: 'input.pressed' | 'input.held') =>
  either(
    [is('$device != "gamepad"'), when(what, { control: 'i_two' })],
    [when(what, { control: 'i_pad_left' })],
  )

// ---- The table
interface Moment {
  id: string
  /** All of these, as a formula. The first moment that is so counts. */
  when: string
  /** What each does, as a formula; nothing if it does nothing. */
  ways?: string
  numbers?: string
  one?: string
  two?: string
  /** What is said instead when there is nothing to press. */
  note?: string
}
const PASS = '$phase = "back" and $side = "attack" and not $is_a_run'
export const CAN_HURRY =
  '$side = "attack" and $quarter >= 3 and $them > $us and $kind = "play" and not $scored and not $lost_it and not $safety and $picture = "" and $clock > 0 and ($gain >= $to_go or $down < 3)'
const CHANGE = '"Change player"'
export const MOMENTS: Moment[] = [
  { id: 'title', when: '$place = "title"', ways: '"Choose"', one: '"Start"' },
  {
    id: 'break',
    when: '$place = "break"',
    one: 'if($shown > if($interval = "full", 1.5, 0.7), if($interval = "full", "Play again", "Go on"), "")',
  },
  {
    id: 'watching',
    when: '$hands != "person"',
    note: '"You are watching. Press “Play yourself” at the next cards."',
  },
  {
    id: 'cards',
    when: '$phase = "call" and $choosing = "plays" and $side = "attack"',
    ways: '"Pick a card"',
    one: '"Coach’s pick"',
    two: 'if($page = 1, "More plays", "First four")',
  },
  {
    id: 'calls',
    when: '$phase = "call" and $choosing = "plays"',
    ways: '"Pick a card"',
    one: '"Coach’s pick"',
    two: 'if($running and $outs_us > 0, "Time-out", "")',
  },
  {
    id: 'choice',
    when: '$phase = "call" and $side = "attack"',
    ways: '"Choose"',
    one: '"Coach’s pick"',
  },
  {
    id: 'line',
    when: '$phase = "set" and $side = "attack"',
    ways: 'if($running and $counts, "Hold: run clock", "")',
    one: 'if($no_time, "", "Start play")',
    two: 'if($no_time or $kind != "play" or $waited <= 0.5, "", "Bluff")',
  },
  { id: 'their-line', when: '$phase = "set"', note: '"They have the ball. Get ready to run."' },
  {
    id: 'pocket',
    when: PASS,
    ways: '"Move"',
    numbers: '"Throw"',
    one: '"To the star"',
    two: '"Bluff throw"',
  },
  { id: 'hand-off', when: '$phase = "back" and $side = "attack"', ways: '"Bend the run"' },
  {
    id: 'runner',
    when: '$phase = "run" and $side = "attack"',
    ways: '"Steer"',
    one: 'if($is_a_run or $caught, "Arm out", "")',
    two: 'if($t > $hands_off_at + 0.4, "Dive", "")',
  },
  { id: 'our-throw', when: '$phase = "air" and $side = "attack"', note: '"The ball is on its way …"' },
  {
    id: 'blocked',
    when: '($phase = "back" or $phase = "run" or $phase = "air") and $blocked',
    one: '"Break free"',
    two: CHANGE,
  },
  {
    id: 'defender',
    when: '$phase = "back" or $phase = "run"',
    ways: '"Run"',
    one: '"Dive"',
    two: CHANGE,
  },
  { id: 'their-throw', when: '$phase = "air"', ways: '"Run"', one: '"Reach up"', two: CHANGE },
  {
    id: 'run-back',
    when: '$phase = "return" and $side = "defence"',
    ways: '"Steer"',
    one: '"Arm out"',
  },
  { id: 'chase', when: '$phase = "return"', ways: '"Run"', two: CHANGE },
  { id: 'loose', when: '$phase = "loose"', ways: '"Run"', one: '"Fall on it"', two: CHANGE },
  {
    id: 'kick',
    when: '$phase = "kick" and $side = "attack" and not $kicked',
    one: 'if($kick_t > 0.3, "Kick", "")',
  },
  { id: 'kicked', when: '$phase = "kick"', note: '""' },
  {
    id: 'over',
    when: '$phase = "over"',
    one: 'if($since > if($kind = "goal" or $kind = "point", 1.3, 0.35), "Go on", "")',
    two: `if($since > 0.35 and ${CAN_HURRY}, if($no_huddle, "No huddle!", "No huddle"), "")`,
  },
  { id: 'ended', when: '$phase = "ended"', one: 'if(timeLeft("Again") < 2.7, "Go on", "")' },
]
const TEXTS = ['ways', 'numbers', 'one', 'two', 'note'] as const
const so = (formula: string) => when('value.compare', { left: f(formula), op: '=', right: f('yes') })

// ---- What the keys are called, for whatever the player holds in the hand
const on = (touch: string, pad: string, keyboard: string) =>
  `if($device = "touch", ${touch}, if($device = "gamepad", ${pad}, ${keyboard}))`
/** In a sentence. */
export const KEY = {
  one: on('"A"', '"the lower button"', 'if($used_period, "the full stop", "Space")'),
  two: on('"B"', '"the left button"', 'if($used_slash, "/", "Enter")'),
  bluff: on('"B"', '"L1"', 'if($used_slash, "/", "Enter")'),
  ways: on('"the stick"', '"the stick"', 'if($used_letters, "W A S D", "the arrows")'),
  down: on('"the stick down"', '"the stick down"', 'if($used_letters, "S", "↓")'),
}
/** As drawings: names of cells of keys.webp. */
const DRAWN = {
  ways: on('"stick"', '"stick"', 'if($used_letters, "letters", "arrows")'),
  down: on('"stick"', '"stick"', '"down"'),
  numbers: on('"finger"', '"any-face"', '"numbers"'),
  one: on('"touch-a"', '"south"', 'if($used_period, "period", "space")'),
  two: on('"touch-b"', '"west"', 'if($used_slash, "slash", "enter")'),
  bluff: on('"touch-b"', '"left-shoulder"', 'if($used_slash, "slash", "enter")'),
  help: on('"nothing"', '"select"', '"help"'),
}

export const CONTROL_VALUES = {
  Device: 'keyboard',
  Moment: 0,
  Place: '',
  Held: false,
  Helping: false,
  Closing: 0,
  'Can help': false,
  // The sentence beside a player: which, since when, and what it says.
  Lesson: 0,
  'Lesson for': 0,
  'Lesson says': '',
  'Kept t': 0,
  ...{ 'Says ways': '', 'Says numbers': '', 'Says one': '', 'Says two': '', 'Says note': '' },
  // The throw: the first choice, where the thrower looks, and the bluff.
  ...{
    'First key': 1,
    'First at': 1,
    Eyes: 1,
    'Eyes x': 0,
    'Eyes y': 0,
    Fakes: 0,
    'Two held': 0,
  },
  // After a mistake.
  ...{ Tip: '', Tips: 0, 'Dive early': false, Changed: 0 },
  Runs: 0,
}
/** What somebody has been shown and has done once is remembered from match to match, and so is the strip, on or off. */
export const CONTROLS_REMEMBERED = {
  Keys: true,
  'Used period': false,
  'Used slash': false,
  'Used letters': false,
  ...Object.fromEntries(
    ['start', 'throw', 'steer', 'arm', 'defend', 'dive', 'change', 'nobody', 'cut', 'loose', 'bluff'].map(
      (name) => [`Knows ${name}`, 0],
    ),
  ),
} as Record<string, boolean | number>

// ---- Things
const CELLS = [
  ...[
    'nothing',
    'arrows',
    'letters',
    'stick',
    'space',
    'period',
    'enter',
    'slash',
    'numbers',
    'help',
    'down',
  ],
  ...['touch-a', 'touch-b', 'finger', 'any-face', 'south', 'west', 'north', 'east', 'left-shoulder'],
  ...['right-shoulder', 'select'],
]
const capLook = (cell: string) => flatLook('keys', cell, undefined, `cap-${cell}`, cell)
const number = (name: string, start: ValueDef['start']): ValueDef => ({
  ...{ id: valueId('CAP', name), name, start },
  type: typeof start === 'number' ? 'number' : 'text',
})
export const controlThings: Thing[] = [
  thing('foot', 'Strip at the foot, for the keys', [flatLook('strip')]),
  thing('cap', 'A key', CELLS.map(capLook), {
    values: [number('Is', ''), number('Was', ''), number('Slot', 0)],
  }),
  words('cap_ways', 'What steering does now', 92, 13, { align: 'left' }),
  words('cap_numbers', 'What the numbers do now', 48, 13, { align: 'left' }),
  words('cap_one', 'What Space does now', 92, 13, { align: 'left' }),
  words('cap_two', 'What Enter does now', 104, 13, { align: 'left' }),
  words('cap_note', 'When there is nothing to press', 420, 13, { colour: '#c9d8c4' }),
  words('cap_help', 'All keys', 60, 12, { align: 'left', colour: '#c9d8c4' }),
  thing('question', 'All keys, for a pointer', [
    flatLook('question', 'Still', { kind: 'circle', x: 0, y: 0, r: 18 }),
  ]),
  thing('lesson_plate', 'Paper beside a player', [flatLook('lesson-plate')]),
  words('lesson', 'Said beside a player', 270, 14, { colour: INK, height: 38 }),
  thing('help_paper', 'Page of all keys', [flatLook('help-paper')]),
  words('help_title', 'Title of all keys', 300, 19, { colour: GOLD }),
  words('help_head', 'Part of all keys', 280, 14, { align: 'left', colour: GOLD }),
  words('help_says', 'What a key does', 246, 12.5, { align: 'left' }),
  words('help_foot', 'How to leave all keys', 600, 12.5, { colour: '#c9d8c4' }),
]
type Put = Omit<CopyPlacement, 'id'>
type Placer = (name: string, x: number, y: number, more?: Partial<Put>) => Put
const cap = (put: Placer, x: number, y: number, slot: number, more: Partial<Put> = {}) =>
  put('cap', x, y, { values: { [valueId('CAP', 'Slot')]: slot, [valueId('CAP', 'Is')]: '' }, ...more })
/** The strip: the keys always lie in the same places, clear of the stick and the two buttons on a phone. */
export const STRIP = { ways: 62, numbers: 190, one: 286, two: 426, y: 346.5 }
export const stripCopies = (put: Placer): Put[] => [
  put('foot', 320, STRIP.y),
  cap(put, STRIP.ways, STRIP.y, 1),
  cap(put, STRIP.numbers, STRIP.y, 2),
  cap(put, STRIP.one, STRIP.y, 3),
  cap(put, STRIP.two, STRIP.y, 4),
  cap(put, 550, STRIP.y, 5),
  put('cap_ways', STRIP.ways + 41 + 46, STRIP.y, { text: f('$says_ways') }),
  put('cap_numbers', STRIP.numbers + 49 + 24, STRIP.y, { text: f('$says_numbers') }),
  put('cap_one', STRIP.one + 50 + 46, STRIP.y, { text: f('$says_one') }),
  put('cap_two', STRIP.two + 50 + 52, STRIP.y, { text: f('$says_two') }),
  put('cap_note', 300, STRIP.y, { text: f('$says_note') }),
  put('cap_help', 587 + 30, STRIP.y, { text: 'All keys' }),
  put('question', 597, 14),
]

// ---- All keys on one page
type Row = [cell: string, words: string]
const WITH: [string, Row[]][] = [
  ['You have the ball', []],
  [
    '',
    [
      ['ways', 'Cards: pick a play. After it: steer'],
      ['one', 'Start the play. Take the coach’s pick'],
      ['numbers', 'Throw to that player'],
      ['one', 'Throw to the star, the first choice'],
      ['bluff', 'Bluff a throw. Hold: throw it away'],
      ['one', 'Running: arm out, just before a hit'],
      ['ways', 'Running: tap the other way for a cut'],
      ['two', 'Running: dive forward, and it is over'],
      ['two', 'At the line: a bluff, they may jump'],
      ['down', 'At the line: hold, and the clock runs'],
    ],
  ],
]
const WITHOUT: [string, Row[]][] = [
  ['They have the ball', []],
  [
    '',
    [
      ['ways', 'Cards: pick a call. After it: run'],
      ['one', 'Dive at the one with the ball'],
      ['one', 'Held by a blocker: press fast'],
      ['two', 'Change to the one nearest the ball'],
      ['one', 'The ball is in the air: reach up'],
      ['one', 'The ball lies loose: fall on it'],
      ['two', 'At the cards: time-out'],
    ],
  ],
  [
    'Any time',
    [
      ['one', 'Kick, with the marker over the gold'],
      ['two', 'Behind late, after a play: no huddle'],
    ],
  ],
]
export const helpCopies = (put: Placer): Put[] => {
  const off = { visible: false }
  const column = (x: number, parts: [string, Row[]][]): Put[] => {
    let y = 66
    return parts.flatMap(([head, rows]) => {
      const all: Put[] = []
      if (head) {
        all.push(put('help_head', x + 150, y, { text: head, ...off }))
        y += 21
      }
      for (const [cell, text] of rows) {
        all.push(
          cap(put, x + 4, y, 10 + Object.keys(DRAWN).indexOf(cell), { ...off, size: 92 }),
          put('help_says', x + 52 + 123, y, { text, ...off }),
        )
        y += 21.5
      }
      return all
    })
  }
  return [
    put('help_paper', 320, 180, off),
    put('help_title', 320, 47, { text: 'All keys', ...off }),
    ...column(18, WITH),
    ...column(322, WITHOUT),
    put('help_foot', 320, 313, {
      ...off,
      text: f(
        `${on('"A"', '"The lower button"', '"Space"')} & ": back to the game.     " & ${on('"B"', '"The left button"', 'if($used_slash, "/", "Enter")')} & ": keys at the foot of the picture " & if($keys, "off", "on")`,
      ),
    }),
  ]
}
export const helpGroup = {
  ...{ id: 'g_help', name: 'Page of all keys', values: [] },
  things: ['help_paper', 'help_title', 'help_head', 'help_says', 'help_foot'].map((name) => `t_${name}`),
}

// ---- Lessons: the first time a thing comes up, everything stands still until the right key has been pressed once
interface Lesson {
  name: string
  when: Parameters<typeof rule>[1]
  says: string
  /** The right key: then it is never said again. Any other key goes on too, and it comes once or twice more. */
  right: ReturnType<typeof when>[]
  /** The stick may be held already, so it counts only after a moment. */
  stays?: boolean
}
const RING = 'You are the one with the gold ring. '
const nearBall = (yards: number) => is(`distance(D:x, D:y, $ball_x, $ball_y) < ${yards} * $yard`)
const mine = () => [theirs(), is('D.slot = $mine'), is('D.with = -1'), is('D.down <= 0')]
const LESSONS: Lesson[] = [
  {
    name: 'start',
    when: [phase('set'), ours(), is('$waited > 1'), is('$no_time = no')],
    says: `"Everybody is ready. Press " & ${KEY.one} & " to start the play."`,
    right: [pressed('i_one')],
  },
  {
    name: 'throw',
    when: [
      phase('back'),
      ours(),
      is('$is_a_run = no'),
      is('$t >= $first_at - 0.25'),
      not('timer.isRunning', { name: 'Arm' }),
    ],
    says: on(
      '"The one with the star turns now. Tap the number over the head, and the ball flies."',
      '"The one with the star turns now. Press the button over the head."',
      '"Number " & $first_key & " turns now. Press " & $first_key & ", and the ball flies there."',
    ),
    right: [...THROWS.map(pressed), pressed('i_one'), when('pointer.presses', { who: who('T') })],
  },
  {
    name: 'nobody',
    when: [
      phase('back'),
      ours(),
      is('$is_a_run = no'),
      is('$t > 3.1'),
      not('timer.isRunning', { name: 'Arm' }),
    ],
    says: `"Nobody open? Run over the blue line yourself, or hold " & ${KEY.bluff} & " to throw it away."`,
    right: [pressed('i_two'), pressed('i_pad_left'), ...THROWS.map(pressed), pressed('i_one'), held('i_up')],
    stays: true,
  },
  {
    name: 'steer',
    when: [phase('run'), ours(), is('$is_a_run = yes'), is('$t > $hands_off_at + 0.05')],
    says: `"You have the gold ring. Steer with " & ${KEY.ways} & ", to where the grass glows."`,
    right: WAYS.map((way) => held(`i_${way}`)),
    stays: true,
  },
  {
    name: 'arm',
    when: [
      phase('run'),
      ours(),
      either([is('$is_a_run = yes')], [is('$caught = yes')]),
      is('$knows_steer > 0'),
      is('D.with = -1'),
      is('D.down <= 0'),
      is('D:y < $ball_y + 0.5 * $yard'),
      nearBall(2),
    ],
    says: `"Somebody is coming. Press " & ${KEY.one} & " now: an arm out keeps them off."`,
    right: [pressed('i_one')],
  },
  {
    name: 'cut',
    when: [
      phase('run'),
      ours(),
      is('$runs > 3'),
      is('$knows_arm > 8'),
      is('$ball_y < $line_y - 1.5 * $yard'),
      is('D.with = -1'),
      is('D.down <= 0'),
      nearBall(2.8),
      not('timer.isRunning', { name: 'Cut tired' }),
    ],
    says: '"Tap " & if($ball_speed_x > 0, "left", "right") & ", against the way you run: a cut, and they grab at nothing."',
    right: [pressed('i_left'), pressed('i_right')],
  },
  {
    name: 'defend',
    when: [
      theirs(),
      either([phase('back')], [phase('run')], [phase('air')]),
      is('$t > 0.35'),
      is('$blocked = no'),
    ],
    says: `"${RING}Run to the ball with " & ${KEY.ways} & "."`,
    right: WAYS.map((way) => held(`i_${way}`)),
    stays: true,
  },
  {
    name: 'dive',
    when: [...mine(), either([phase('back')], [phase('run')]), is('$knows_defend > 0'), nearBall(2.4)],
    says: `"Close enough! Press " & ${KEY.one} & " and you dive at the ball."`,
    right: [pressed('i_one')],
  },
  {
    name: 'change',
    when: [theirs(), phase('air'), is('$knows_defend > 0'), is('$t > $first_at')],
    says: `"The ball is in the air. Press " & ${KEY.two} & " to be the one nearest to it."`,
    right: [pressed('i_two')],
  },
  {
    name: 'loose',
    when: [phase('loose'), is('$hands = "person"'), is('$loose_t > 0.25')],
    says: `"The ball lies loose! Run there, and press " & ${KEY.one} & " to fall on it."`,
    right: [pressed('i_one'), ...WAYS.map((way) => held(`i_${way}`))],
    stays: true,
  },
  {
    name: 'bluff',
    when: [
      phase('set'),
      ours(),
      is('$kind = "play"'),
      is('$waited > 1'),
      is('$no_time = no'),
      is('$down > 2'),
      is('$to_go <= 4'),
      is('$knows_throw > 8'),
      is('$knows_steer > 8'),
    ],
    says: `"They are nervous. Press " & ${KEY.two} & ": a bluff, and one of them may jump too soon."`,
    right: [pressed('i_two')],
  },
]
const knows = (name: string) => `$knows_${name}`
const buttons = () => [pressed('i_one'), pressed('i_two'), pressed('i_pad_left'), ...THROWS.map(pressed)]
const going = () => [
  set('$held', 'no'),
  set('P:speedX', 'P.held_x'),
  set('P:speedY', 'P.held_y'),
  act('look.speed', { who: who('P'), speed: 100 }),
  act('timer.start', { name: 'Play', seconds: f('14 - $kept_t') }),
]
const lessonRules = (): Rule[] => [
  rule(
    'Everything stands still: the players, their legs, and the clock of the play.',
    [is('$held = yes'), is('$lesson > 0')],
    [
      set('$lesson_for', '$lesson_for + 1 / 60'),
      act('timer.start', { name: 'Play', seconds: f('14 - $kept_t') }),
      act('trait.set', { who: who('P'), trait: 'topDownMover', setting: 'controlledBy', to: 'rules' }),
      act('trait.set', { who: who('P'), trait: 'topDownMover', setting: 'speedUp', to: 0 }),
      set('P:speedX', '0'),
      set('P:speedY', '0'),
    ],
    {
      rules: LESSONS.map(({ name, right, stays }, i) =>
        rule(
          `${name}: the right key. It does what it does, and this is never said again.`,
          [
            is(`$lesson = ${i + 1}`),
            is(`$lesson_for > ${stays ? 0.45 : 0.25}`),
            either(...right.map((one) => [one])),
          ],
          [set(knows(name), '9'), set('$lesson', '0'), ...going()],
        ),
      ),
    },
  ),
  rule(
    'Another key goes on as well. Then it is said once or twice more, another time.',
    [
      is('$held = yes'),
      is('$lesson > 0'),
      is('$lesson_for > 0.6'),
      either(...buttons().map((one) => [one]), [when('pointer.pressed')]),
    ],
    [set('$lesson', '0'), ...going()],
  ),
  ...LESSONS.map(({ name, when: tests, says }, i) =>
    rule(
      `The first time: ${name}.`,
      [is('$held = no'), is('$lessons = yes'), is('$hands = "person"'), is(`${knows(name)} < 3`), ...tests],
      [set('$lesson', `${i + 1}`), set('$lesson_says', says)],
      { pace: { kind: 'once' } },
    ),
  ),
  rule(
    'So it begins: what everybody was doing is kept.',
    [is('$held = no'), is('$lesson > 0')],
    [
      set('$held', 'yes'),
      set('$lesson_for', '0'),
      set('$kept_t', '14 - timeLeft("Play")'),
      set('P.held_x', 'P:speedX'),
      set('P.held_y', 'P:speedY'),
      set('P:speedX', '0'),
      set('P:speedY', '0'),
      act('look.speed', { who: who('P'), speed: 0 }),
      act('sound.play', { sound: sound('tick-5'), volume: 50 }),
    ],
    {
      rules: LESSONS.map(({ name }, i) =>
        rule(`Counted: ${name}.`, [is(`$lesson = ${i + 1}`)], [set(knows(name), `${knows(name)} + 1`)]),
      ),
      pace: { kind: 'once' },
    },
  ),
  rule(
    'The sentence is beside the one it is about: behind a runner or a thrower, before a defender.',
    [],
    [
      act('copy.moveTo', {
        who: who('lesson_plate'),
        x: f('clamp((ring:x - [camera.x]) * [camera.zoom] / 100 + 320, 150, 490)'),
        y: f(
          '(ring:y - [camera.y]) * [camera.zoom] / 100 + 180 + if($side = "attack", 34, -[camera.zoom] * 0.36 - 30)',
        ),
      }),
      // A thrower stands low in the picture: then to the right of them, not over them. For fingers higher, clear of the round buttons.
      set('lesson_plate:x', '[t_lesson_plate.x] + if([t_lesson_plate.y] > 305 and $side = "attack", 170, 0)'),
      set(
        'lesson_plate:y',
        'max(74, if([t_lesson_plate.y] > 305, if($device = "touch" and $side = "attack", 256, 300), min(300, [t_lesson_plate.y])))',
      ),
      act('text.set', { who: who('lesson'), text: f('$lesson_says') }),
      act('copy.moveToCopy', { who: who('lesson'), target: who('lesson_plate') }),
      act('copy.hide', { who: who('lesson') }),
      act('copy.hide', { who: who('lesson_plate') }),
    ],
    {
      rules: [
        rule(
          'Shown.',
          [is('$lesson > 0')],
          [
            act('copy.show', { who: who('lesson') }),
            act('copy.show', { who: who('lesson_plate') }),
            // The arrow over the head as well, for in a crowd a ring is hard to see.
            act('copy.moveTo', { who: who('pointer'), x: f('ring:x'), y: f('ring:y - 33') }),
            act('copy.show', { who: who('pointer') }),
            set('pointer:opacity', '100'),
          ],
        ),
      ],
    },
  ),
]

// ---- Rules
/** Which key somebody uses, and what the strip says. In every scene, first of all. */
export const keyRules = (place = ''): Rule[] => [
  rule('Where we are.', [], [set('$place', `"${place}"`)]),
  ...['keyboard', 'gamepad', 'touch'].map((device) =>
    rule(
      `What the player holds in the hand: ${device}. A mouse has no buttons of its own here, so the keys stay.`,
      [is(`$device != "${device}"`), when('input.device', { device })],
      [set('$device', `"${device}"`)],
    ),
  ),
  ...(
    [
      ['period', 'space'],
      ['slash', 'enter'],
      ['letters', 'arrows'],
    ] as const
  ).flatMap(([second, first]) => [
    rule(
      `Two keys do the same. The one that was pressed last is shown: ${second}.`,
      [pressed(`i_key_${second}`)],
      [set(`$used_${second}`, 'yes')],
    ),
    rule(`Or ${first}.`, [pressed(`i_key_${first}`)], [set(`$used_${second}`, 'no')]),
  ]),
  rule(
    'All keys on one page: H, or the question mark at the top. Everything waits meanwhile.',
    [
      is('$held = no'),
      ...(place === 'title' ? [is('$shown > 0.3')] : [phase('call'), is('$picture = ""')]),
      either([pressed('i_help')], [when('pointer.presses', { who: who('question') })]),
    ],
    [
      ...[set('$held', 'yes'), set('$helping', 'yes'), set('$lesson_for', '0')],
      act('copy.show', { who: who('HELP') }),
    ],
  ),
  rule(
    'The keys at the foot of the picture, off or on again. It is remembered.',
    [is('$helping = yes'), pressed('i_two')],
    [set('$keys', 'not $keys')],
  ),
  rule(
    'And back.',
    [
      is('$helping = yes'),
      is('$lesson_for > 0.1'),
      either([pressed('i_one')], [pressed('i_help')], [when('pointer.pressed')]),
    ],
    [set('$helping', 'no'), set('$closing', '2'), act('copy.hide', { who: who('HELP') })],
  ),
  rule('How long it has been open.', [is('$helping = yes')], [set('$lesson_for', '$lesson_for + 1 / 60')]),
  rule('The key that closed it does nothing else.', [is('$closing > 0')], [set('$closing', '$closing - 1')], {
    rules: [rule('Now the game goes on.', [is('$closing = 0')], [set('$held', 'no')])],
  }),
  rule(
    'What the keys do in this moment. The first of these that is so counts.',
    [],
    [
      set('$moment', '0'),
      ...TEXTS.map((what) => set(`$says_${what}`, '""')),
      set('$can_help', '$place = "title" or $place = "" and $phase = "call" and $picture = ""'),
      set('cap_help:opacity', 'if($can_help and $device != "touch", 100, 0)'),
      set('question:opacity', 'if($can_help, 100, 0)'),
    ],
    {
      rules: MOMENTS.map((one, i) =>
        rule(
          `${one.id}.`,
          [is('$moment = 0'), so(one.when)],
          [
            set('$moment', `${i + 1}`),
            ...TEXTS.flatMap((what) => (one[what] ? [set(`$says_${what}`, one[what])] : [])),
          ],
        ),
      ),
    },
  ),
  rule(
    'Each key is drawn as it is; where there is nothing to press, there is none.',
    [is('CAP.slot < 9')],
    [set('CAP.is', '"nothing"'), act('copy.show', { who: who('CAP') })],
    {
      rules: (
        [
          [1, '$says_ways != "" and $place = "" and $phase = "set"', DRAWN.down],
          [1, '$says_ways != "" and not ($place = "" and $phase = "set")', DRAWN.ways],
          [2, '$says_numbers != ""', DRAWN.numbers],
          [3, '$says_one != ""', DRAWN.one],
          [4, '$says_two != "" and $says_numbers = ""', DRAWN.two],
          [4, '$says_two != "" and $says_numbers != ""', DRAWN.bluff],
          [5, '$can_help', DRAWN.help],
        ] as const
      ).map(([slot, test, drawn]) =>
        rule(`Place ${slot}.`, [is(`CAP.slot = ${slot}`), so(test)], [set('CAP.is', drawn)]),
      ),
    },
  ),
  rule(
    'Those on the page of all keys, while it is open.',
    [is('$helping = yes'), is('CAP.slot > 9')],
    [act('copy.show', { who: who('CAP') })],
    {
      rules: Object.entries(DRAWN).map(([name, drawn], i) =>
        rule(`${name}.`, [is(`CAP.slot = ${10 + i}`)], [set('CAP.is', drawn)]),
      ),
    },
  ),
  rule('Closed.', [is('$helping = no'), is('CAP.slot > 9')], [act('copy.hide', { who: who('CAP') })]),
  rule('Another drawing.', [is('CAP.is != CAP.was')], [set('CAP.was', 'CAP.is')], {
    ...each('CAP'),
    rules: CELLS.map((cell) =>
      rule(`${cell}.`, [is(`CAP.is = "${cell}"`)], [show('CAP', `k_cap_${cell.replaceAll('-', '_')}`)]),
    ),
  }),
  rule(
    'No strip, if somebody has switched it off.',
    [],
    [
      ...['foot', 'cap_ways', 'cap_numbers', 'cap_one', 'cap_two', 'cap_note', 'cap_help'].map((name) =>
        act('copy.show', { who: who(name) }),
      ),
    ],
    {
      rules: [
        rule(
          'Off.',
          [is('$keys = no')],
          [
            ...['foot', 'cap_ways', 'cap_numbers', 'cap_one', 'cap_two', 'cap_note', 'cap_help'].map((name) =>
              act('copy.hide', { who: who(name) }),
            ),
          ],
        ),
        rule(
          'And its keys.',
          [is('$keys = no'), is('CAP.slot < 9')],
          [act('copy.hide', { who: who('CAP') })],
        ),
      ],
    },
  ),
]
/** Before all other rules of the match. */
export const controlRules = (): Rule[] => [...lessonRules(), ...keyRules()]
/** While a sentence or the page of keys is up, nothing else happens. "When … becomes" waits by itself. */
export const waits = (one: Rule): Rule =>
  one.pace?.kind === 'once' ? one : { ...one, when: [...one.when, is('$held = no')] }

// ---- After a mistake: what would have helped
export const tipRules = (): Rule[] => [
  rule('A new play, no mistake yet.', becomes('set'), [
    set('$tip', '""'),
    set('$dive_early', 'no'),
    set('$runs', '$runs + if($is_a_run and $side = "attack", 1, 0)'),
  ]),
  rule(
    'After the whistle, in a few words, a dozen times in a match at most.',
    [...becomes('over'), is('$hands = "person"'), is('$kind = "play"'), is('$dead = no'), is('$scored = no')],
    [set('$tip', '""')],
    {
      rules: (
        [
          [
            '$side = "attack" and $sacked',
            `"Caught with the ball. Throw sooner, or hold " & ${KEY.bluff} & " to throw it away."`,
          ],
          ['$side = "attack" and $too_soon and not $caught', '"Too soon: throw when the number grows."'],
          ['$side = "attack" and $is_late and not $caught', '"Too late: throw when the number grows."'],
          [
            '$side = "attack" and not $incomplete and timeLeft("Arm tired") > 0 and timeLeft("Arm out") <= 0',
            `"The arm came too early: press " & ${KEY.one} & " just before they reach you."`,
          ],
          [
            '$side = "attack" and not $incomplete and ($is_a_run or $caught) and timeLeft("Arm tired") <= 0 and $knows_arm < 9',
            `"Press " & ${KEY.one} & " just before they reach you: an arm out."`,
          ],
          [
            '$side = "defence" and $dive_early',
            `"The dive came too early: press " & ${KEY.one} & " when you could touch them."`,
          ],
          [
            '$side = "defence" and $gain > 8 and $changed < 1',
            `${KEY.two} & " makes you the one nearest the ball."`,
          ],
        ] as const
      ).map(([test, words]) =>
        rule(
          'This one.',
          [is('$tip = ""'), is('$tips < 12'), so(test)],
          [set('$tip', words), set('$tips', '$tips + 1')],
        ),
      ),
    },
  ),
  rule(
    'At the foot, once the words about the play have been read.',
    [phase('over'), is('$tip != ""'), is('$picture = ""'), is('$since > 0.5')],
    [act('text.set', { who: who('hint'), text: f('$tip') }), act('copy.show', { who: who('hint_band') })],
  ),
]
