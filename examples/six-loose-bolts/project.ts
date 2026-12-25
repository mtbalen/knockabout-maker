// Six Loose Bolts, as docs/spec/games/iso-shooter.md designs it. Everything here is data that the
// editor could have made: Things, settings and rules. Nothing in the engine knows this game.
import { type CopyPlacement, type Look, newProject, type ProjectDoc } from '@knockabout/model'
import {
  act,
  any,
  comment,
  each,
  either,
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
import { copies, FIGHT_ZOOM, hall, layer, mark, on, press, type Room, SQUARE, VIEW, yard } from './rooms.ts'

export const pack = openPack(import.meta.dirname)
const { assets, look, music, picture, sound } = pack

const FIRE = sound('clunk-1')
const FALL = sound('scrape-1')
const SHUTTER = sound('shutter-1')
const CHARGE = sound('charge-1')
const POWER_DOWN = sound('hiss-1')
const HURT = sound('baler-grind-1')
const ALERT = sound('whistle-short-1')
const FLING = sound('squelch-1')

// ---- Things
/** Without a footprint as large as its picture, a mark counts as standing up, and is drawn over what it lies under. */
const onFloor = (mark: Look): Look => {
  const { y } = mark.anchor
  return { ...mark, shape: { kind: 'box', x: -y, y: -y, w: 2 * y, h: 2 * y } }
}
const still = { traits: [trait('solid')] }
const GRIT = 12
const tansy = thing(
  't_tansy',
  'Tansy',
  [
    ...[look('Idle', 'tansy-idle'), look('Roll', 'tansy-roll')],
    ...[look('Idle empty', 'tansy-idle-empty'), look('Roll empty', 'tansy-roll-empty')],
    ...[look('Fire', 'tansy-fire'), look('Fire empty', 'tansy-fire-empty'), look('Hurt', 'tansy-hurt')],
  ],
  {
    traits: [
      trait('topDownMover', { topSpeed: 150, hopControl: 'i_hop', hopHeight: 24 }),
      trait('cameraTarget'),
    ],
  },
)
const things = [
  tansy,
  thing('t_aim', 'Aim', [], {
    note: 'Unseen, 90 in front of Tansy: what a shot without a pointer looks for.',
  }),
  thing('t_home', 'Start place', [], {
    note: 'Unseen, where Tansy starts: a flat battery is charged up here.',
  }),
  thing('t_edge', 'Edge arrow', [look('To a machine', 'edge-machine'), look('To a bolt', 'edge-bolt')], {
    note: 'At the edge of the screen: points to a machine or a bolt that is out of view.',
  }),
  thing('t_bolt', 'Bolt', [look('Flying', 'bolt')], {
    values: [{ id: 'v_high', name: 'High', type: 'yesNo', start: false }],
    traits: [trait('projectile', { speed: 420, onSolid: 'remove', lifetime: 0 })],
    shadow: true,
  }),
  thing('t_loose', 'Loose Bolt', [look('Glinting', 'loose-bolt')], { shadow: true }),
  thing('t_sweeper', 'Sweeper', [look('Roll', 'sweeper-roll')], {
    traits: [
      trait('pathFollower', { path: 'h_sweeper', speed: 60 }),
      trait('chaser', { target: 't_tansy', speed: 75, range: 0 }, false),
    ],
    groupValues: { v_grit: 2 },
  }),
  thing('t_magpie', 'Magpie', [look('Fly', 'magpie-fly'), look('Carrying', 'magpie-carrying')], {
    traits: [
      trait('pathFollower', { path: 'h_magpie', speed: 80, atEnd: 'loop' }),
      trait('chaser', { target: 't_loose', speed: 100, range: 0 }, false),
    ],
    values: [{ id: 'v_carrying', name: 'Carrying', type: 'yesNo', start: false }],
    groupValues: { v_grit: 1 },
  }),
  thing('t_flinger', 'Flinger', [look('Ready', 'flinger-ready'), look('Fling', 'flinger-fling')], {
    groupValues: { v_grit: 3 },
    shadow: true,
  }),
  thing('t_washer', 'Washer', [look('Flying', 'washer')], {
    traits: [trait('projectile', { speed: 170, onSolid: 'remove', lifetime: 4, turnToFace: false })],
    shadow: true,
  }),
  thing('t_baler', 'Baler', [look('Shut', 'baler-shut'), look('Open', 'baler-open')], {
    note: 'Bolts only harm it while its door is open.',
    traits: [trait('pathFollower', { path: 'h_baler', speed: 40 }), trait('solid')],
    values: [
      { id: 'v_baler_grit', name: 'Grit', type: 'number', start: GRIT },
      { id: 'v_open', name: 'Open', type: 'yesNo', start: false },
      { id: 'v_hits', name: 'Good hits', type: 'number', start: 0 },
    ],
  }),
  thing('t_lookout', 'Lookout', [], {
    note: 'Unseen, behind the Baler: the camera follows it and Tansy, so that the display does not cover the Baler.',
    traits: [trait('cameraTarget', { smoothing: 0.06 })],
  }),
  thing('t_hatch', 'Roof light', [onFloor(look('Still', 'mark-light', { id: 'k_hatch' }))], {
    note: 'Where a crate is about to come down.',
  }),
  thing('t_falling', 'Falling crate', [look('Still', 'crate', { id: 'k_falling' })], { shadow: true }),
  thing('t_pallet', 'Pallet', [look('Still', 'pallet')], still),
  thing(
    't_shutter',
    'Shutter',
    [look('Closed', 'shutter-closed'), look('Opening', 'shutter-opening'), look('Open', 'shutter-open')],
    still,
  ),
  // Reaches out of the doorway, so that Tansy need not be steered into a gap little wider than Tansy.
  thing('t_exit', 'Exit', [look('Lit', 'exit', { shape: { kind: 'box', x: -20, y: -16, w: 40, h: 38 } })]),
  thing('t_arrow', 'Arrow', [look('Lit', 'exit', { id: 'k_arrow' })], {
    note: 'On the floor before the door. Hidden until the way is open.',
  }),
  thing('t_guide', 'Guide', [look('Lit', 'exit', { id: 'k_guide' })], {
    note: 'Keeps beside Tansy, on the side the door is. Hidden until the way is open.',
  }),
  thing('t_cell', 'Cell', [look('Spinning', 'cell')], { shadow: true }),
  thing('t_spark', 'Spark', [look('Flash', 'spark')], {
    traits: [trait('fades', { start: 'afterTime', after: 0.2, fadeOut: 0 })],
  }),
  thing('t_grate', 'Grate', [onFloor(look('Still', 'mark-drain', { id: 'k_grate' }))], {
    note: 'The second group comes up out of one of these.',
  }),
  ...['bay', 'chalk', 'light', 'swarf', 'tracks'].map((name) =>
    thing(`t_mark_${name}`, `Mark: ${name}`, [onFloor(look('Still', `mark-${name}`))]),
  ),
  thing('t_panel', 'Display panel', [look('Still', 'display-panel')]),
  thing('t_message_panel', 'Message panel', [
    look('Still', 'display-panel', { id: 'k_message_panel', anchor: { x: 53, y: 17.5 } }),
  ]),
  thing('t_shift_sign', 'Shift sign', [look('Still', 'shift-sign')]),
  thing('t_charge_icon', 'Charge icon', [look('Full', 'display-cell'), look('Missing', 'display-no-cell')], {
    values: [{ id: 'v_cell_number', name: 'Number', type: 'number', start: 1 }],
  }),
  thing('t_bolt_icon', 'Bolt icon', [look('Held', 'display-bolt'), look('Missing', 'display-no-bolt')], {
    values: [{ id: 'v_bolt_number', name: 'Number', type: 'number', start: 1 }],
  }),
  thing(
    't_grit_icon',
    'Grit icon',
    [
      look('Full', 'display-cell', { id: 'k_grit_full' }),
      look('Gone', 'display-no-cell', { id: 'k_grit_gone' }),
    ],
    { values: [{ id: 'v_grit_number', name: 'Number', type: 'number', start: 1 }] },
  ),
  words('t_baler_name', 'Baler name', 'The Baler', 100, 11),
  words('t_message', 'Message', '', 114, 12, { height: 32 }),
  words('t_hint', 'Small hint', '', 220, 11),
  words('t_left', 'Machines left', f('"Machines left: " & count([g_machines])'), 100, 12),
  thing('t_title_picture', 'Title picture', [look('Still', 'title-picture')]),
  thing('t_title_name', 'Title name', [look('Still', 'title-name')]),
  thing('t_end_picture', 'Morning picture', [look('Still', 'morning-picture')]),
  words('t_line', 'Line of words', '', 440, 11),
  ...(['continue', 'start', 'gentle', 'again'] as const).map((name) => {
    const middle = { anchor: { x: 48, y: 15 } }
    const looks = [
      look('Up', 'button-up', { id: `k_${name}_up`, ...middle }),
      look('Over', 'button-over', { id: `k_${name}_over`, ...middle }),
    ]
    const content = { continue: 'Continue', start: 'Start', gentle: 'Gentle', again: 'Again' }[name]
    const button = words(`t_${name}`, content, content, 96, 14, { height: 30, colour: '#1c1626' })
    return { ...button, kind: 'button' as const, looks }
  }),
]

// ---- The rooms
const PANEL = { x: 7, y: 7 }
/** Of the other panel. It leaves room for the menu button of an exported game, which would cover the Baler's Grit. */
const RIGHT = 480 - 33 - 106
const row = <T>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i))

/** By column and row, on open floor all round. Wherever Tansy is, one is in view and not close. */
const GRATES = [
  [7, 11],
  [12, 4],
  [3, 9],
  [6, 9],
  [7, 5],
  [2, 7],
  [9, 4],
  [11, 11],
  [6, 7],
] as const
const first = {
  pathFollower: { settings: { path: 'h_first', speed: 30 } },
  chaser: { settings: { speed: 55 } },
}
/** What every room has, in this order: the last is in front where two are level. */
const inRoom = ({ put }: Room, sweepers: Omit<CopyPlacement, 'id'>[]) => [
  ...put('t_exit', 'X', { facing: 270 }),
  ...put('t_arrow', 'a', { facing: 270, visible: false }),
  ...put('t_guide', 'T', { visible: false }),
  ...put('t_shutter', 'X', { facing: 90 }),
  ...put('t_pallet', 'p'),
  ...put('t_cell', '+'),
  ...sweepers,
  ...put('t_flinger', 'f', { facing: 180 }),
  ...put('t_magpie', 'm', { height: 34, facing: 90 }),
  ...put('t_tansy', 'T'),
  ...put('t_aim', 'T'),
  ...put('t_home', 'T'),
]
const sweepersOn = ({ put }: Room, paths: string[]) =>
  put('t_sweeper', 's').map((copy, i) => ({
    ...{ ...copy, traits: { pathFollower: { settings: { path: paths[i] as string } } } },
  }))
const displayWith = (right: Omit<CopyPlacement, 'id'>[]) => [
  on('l_display', 't_panel', PANEL.x, PANEL.y),
  ...row(8, (i) =>
    on('l_display', 't_charge_icon', PANEL.x + 6 + i * 12, PANEL.y + 3, { values: { v_cell_number: i + 1 } }),
  ),
  ...row(6, (i) =>
    on('l_display', 't_bolt_icon', PANEL.x + 5.5 + i * 16, PANEL.y + 21, {
      values: { v_bolt_number: i + 1 },
    }),
  ),
  // Nothing on the display may lie over Tansy, who is in the middle and comes up to 46 from the top in a hop.
  on('l_display', 't_message_panel', 240, 25, { size: 118, visible: false }),
  on('l_display', 't_message', 240, 25),
  on('l_display', 't_hint', 240, 256),
  on('l_display', 't_edge', 240, 135, { visible: false }),
  on('l_display', 't_panel', RIGHT, PANEL.y),
  ...right,
]
const display = displayWith([on('l_display', 't_left', RIGHT + 53, PANEL.y + 17.5)])
const yardCopies = copies(
  [
    ...[mark('bay', 6.5, 5.4), mark('light', 8.2, 10.2), mark('light', 12.6, 3.2), mark('chalk', 1.9, 8.6)],
    ...[mark('swarf', 15.2, 7.4), mark('tracks', 9.6, 11.6)],
    ...GRATES.map(([x, y]) =>
      on('l_yard', 't_grate', (x + 0.5) * SQUARE, (y + 0.5) * SQUARE, { opacity: 30 }),
    ),
    // The way right from Tansy's corner, along the screen, is what a new player tries first. The first Sweeper stands
    // on it in plain sight, and is slower than the rest.
    ...inRoom(yard, [
      ...yard.put('t_sweeper', 'S', { traits: first }),
      ...sweepersOn(yard, ['h_sweeper', 'h_south']),
    ]),
    ...display,
    on('l_display', 't_shift_sign', 145, 25, { size: 50, visible: false }),
  ],
  'yard',
)
const hallCopies = copies(
  [
    ...[mark('bay', 5.5, 12), mark('light', 4.5, 4.5), mark('light', 14.6, 5.4), mark('light', 20.5, 9.4)],
    ...[mark('swarf', 9, 5.6), mark('tracks', 13.6, 11.2), mark('chalk', 1.9, 10.6)],
    ...inRoom(hall, sweepersOn(hall, ['h_sweeper', 'h_sweeper', 'h_sweeper', 'h_south'])),
    ...display,
  ],
  'hall',
)
const pressCopies = copies(
  [
    ...[mark('tracks', 5, 2.2), mark('tracks', 11, 2.2), mark('light', 7.6, 6.4), mark('swarf', 11.6, 4.6)],
    ...[mark('swarf', 3.4, 3.8), mark('bay', 7.5, 13), mark('chalk', 1.9, 10.6)],
    on('l_yard', 't_baler', 96, 54, { facing: 90 }),
    on('l_yard', 't_lookout', 96, 54),
    ...inRoom(press, []),
    ...displayWith([
      on('l_display', 't_baler_name', RIGHT + 53, PANEL.y + 25),
      ...row(GRIT, (i) =>
        on('l_display', 't_grit_icon', RIGHT + 4 + i * 8.2, PANEL.y + 5, {
          ...{ size: 68, values: { v_grit_number: i + 1 } },
        }),
      ),
    ]),
  ],
  'press',
)

// ---- Rules
const TANSY = any('t_tansy')
const MACHINES = any('g_machines')
/** What a shot looks for: the machines, and the Baler. */
const TARGETS = any('g_targets')
const BALER = any('t_baler')
const LOOKOUT = any('t_lookout')
const play = (id: string, volume = 100) => act('sound.play', { sound: id, volume })
/** Juice without a sound of its own, because the rule plays one. */
const juice = (preset: 'hit' | 'pickup' | 'jump' | 'explosion' | 'win', strength: 1 | 2 | 3 | 4 | 5) => ({
  ...{ preset, strength, parts: { sound: null } },
})
const hasBolts = () => is(f('[v_bolts]'), '>', 0)
const hasCharge = () => is(f('[v_charge]'), '>', 0)
const safe = { who: TANSY, name: 'Safe' }
const firing = { who: TANSY, name: 'Firing' }
const hopped = { who: TANSY, name: 'Hopped' }
/** Just charged up again: nothing hurts Tansy yet. */
const fresh = { who: TANSY, name: 'Fresh' }
const goingHome = { who: any('t_sweeper'), name: 'Going home' }
const unharmed = () => [not('copy.timerIsRunning', safe), not('copy.timerIsRunning', fresh), hasCharge()]

/**
 * Tansy turns to the target, and the bolt leaves from the end of the arm, 14 up. The arm is 11 to the right, but the bolt
 * starts only 5 to the right: whoever rolls along a crate can still fire past it.
 */
const fire = (turn: ReturnType<typeof act> | null, launch: ReturnType<typeof act>) => [
  ...(turn ? [turn] : []),
  act('copy.create', {
    ...{ thing: 't_bolt', at: TANSY, ahead: 14 },
    ...{ dx: f('-5 * sin([t_tansy.facing])'), dy: f('5 * cos([t_tansy.facing])') },
  }),
  act('copy.setHeight', { who: made('t_bolt'), height: f('[t_tansy.height] + 14'), seconds: 0 }),
  launch,
  act('value.take', { amount: 1, value: value('v_bolts') }),
  act('copy.startTimer', { ...firing, seconds: 0.2 }),
  play(FIRE),
]
const towards = (target: ReturnType<typeof any>) =>
  act('copy.launchTowards', { who: made('t_bolt'), way: 'towards', target, speed: 420 })
const say = (text: string, seconds: number) => [
  act('text.set', { who: any('t_message'), text }),
  act('copy.show', { who: any('t_message_panel') }),
  act('timer.start', { name: 'Message', seconds }),
]
const dropLoose = (at: string, more = {}) => [
  act('copy.create', { thing: 't_loose', at: any(at), ...more }),
  act('copy.setProperty', { who: made('t_loose'), property: 'size', to: 135 }),
  act('copy.startTimer', { who: made('t_loose'), name: 'Falling', seconds: 0.35 }),
  act('copy.drop', { who: made('t_loose') }),
]
/** A hint in the large message twice at most, and from then on in small words at the bottom. */
const HINTS = { low: 'Told: too low', blocked: 'Told: blocked', shut: 'Told: shut', dry: 'Told: no bolts' }
const hint = (id: string, about: keyof typeof HINTS, text: string) => [
  rule(
    `${id}_small`,
    'Said twice already: small words are enough.',
    [is(f(`[v_told_${about}]`), '>=', 2), not('timer.isRunning', { name: 'Hinting' })],
    [act('text.set', { who: any('t_hint'), text }), act('timer.start', { name: 'Small hint', seconds: 1.5 })],
  ),
  rule(
    `${id}_large`,
    'The first two times, in the large message.',
    [is(f(`[v_told_${about}]`), '<', 2), not('timer.isRunning', { name: 'Hinting' })],
    [
      act('value.add', { amount: 1, value: value(`v_told_${about}`) }),
      ...say(text, 2.5),
      act('timer.start', { name: 'Hinting', seconds: 2.5 }),
    ],
  ),
]
/** Back a little, the way it came, so that it lies clear of what it hit. */
const back = { dx: f('-6 * cos([t_bolt.direction])'), dy: f('-6 * sin([t_bolt.direction])') }
/** The clock goes on. */
const roomAgain = () => [
  act('value.set', { value: value('v_charge'), to: f('[v_most]') }),
  act('value.set', { value: value('v_bolts'), to: 6 }),
  act('value.set', { value: value('v_wave'), to: 0 }),
]
const freshStart = () => [
  ...roomAgain(),
  ...['v_time', ...Object.keys(HINTS).map((about) => `v_told_${about}`)].map((id) =>
    act('value.set', { value: value(id), to: 0 }),
  ),
]
/** For Continue on the title, which is still there after the page was closed. */
const remember = (room: number) => [
  act('value.set', { value: value('v_room'), to: room }),
  act('value.set', { value: value('v_kept_time'), to: f('[v_time]') }),
]
const show = (id: string, name: string) => act('look.show', { look: id, who: any(name) })
const overButton = (name: string) => [
  rule(
    `over_${name}`,
    'A button lights up under the pointer.',
    [when('pointer.isOver', { who: any(`t_${name}`) })],
    [show(`k_${name}_over`, `t_${name}`)],
  ),
  rule(
    `off_${name}`,
    'It goes dark again when the pointer leaves.',
    [when('pointer.isOverNone', { who: any(`t_${name}`) })],
    [show(`k_${name}_up`, `t_${name}`)],
  ),
]
const isOut = () => is(f('[g_machines.v_grit]'), '<=', 0)
/** One Charge less, and safe for a moment afterwards. */
const hurt = () => [
  act('value.take', { amount: 1, value: value('v_charge') }),
  act('copy.startTimer', { ...safe, seconds: 1.2 }),
  act('juice.play', { who: TANSY }, juice('hit', 5)),
  show('k_tansy_hurt', 't_tansy'),
  play(HURT),
]
/** Until the timer has run, and then it gives chase: see the rules `wake` and `risen`. */
const stand = (who: ReturnType<typeof any>, seconds: number) => [
  act('trait.off', { trait: 'chaser', who }),
  act('copy.startTimer', { who, name: 'Standing', seconds }),
]
const quiet = () => [not('copy.timerIsRunning', safe), not('copy.timerIsRunning', firing)]
const moving = (yes: boolean) => (yes ? when : not)('copy.isMoving', { who: TANSY })
const doorWay = 'angle([t_tansy.x], [t_tansy.y], [t_shutter.x], [t_shutter.y])'

const coming = () => [is(f('[v_wave]'), '=', 1), not('timer.isRunning', { name: 'On their way' })]
const GRATE = any('t_grate')
const newSweeper = (at: ReturnType<typeof any>, dx: number, dy: number, seconds: number) => [
  act('copy.create', { thing: 't_sweeper', at, dx, dy }),
  act('trait.set', { who: made('t_sweeper'), trait: 'pathFollower', setting: 'path', to: 'h_hover' }),
  act('trait.off', { trait: 'pathFollower', who: made('t_sweeper') }),
  act('trait.set', {
    ...{ who: made('t_sweeper'), trait: 'chaser', setting: 'speed' },
    to: f('if([v_most] > 5, 45, 75)'),
  }),
  act('copy.startTimer', { who: made('t_sweeper'), name: 'Standing', seconds }),
  act('juice.play', { who: made('t_sweeper') }, juice('jump', 5)),
]
const arrive = () => [
  act('copy.setProperty', { who: GRATE, property: 'opacity', to: 100 }),
  act('value.set', { value: value('v_wave'), to: 2 }),
  ...newSweeper(GRATE, 18, -18, 1.2),
  act('copy.create', { thing: 't_magpie', at: GRATE }),
  act('trait.set', { who: made('t_magpie'), trait: 'pathFollower', setting: 'path', to: 'h_hover' }),
  act('copy.setHeight', { who: made('t_magpie'), height: 34, seconds: 0.6 }),
  act('copy.create', { thing: 't_cell', at: GRATE }),
  play(SHUTTER, 60),
]
const alsoSecond = {
  rules: [
    rule(
      'second_sweeper',
      'The second Sweeper stands longer, so that they come one by one. The gentle game has only the first.',
      [is(f('[v_most]'), '<=', 5)],
      newSweeper(GRATE, -18, 18, 6),
    ),
  ],
}

/** On an oval just inside the screen, on the side of the first of these. Right on the screen is south-east on the ground. */
const atEdge = (who: string) => {
  const [dx, dy] = [`([${who}.x] - [t_tansy.x])`, `([${who}.y] - [t_tansy.y])`]
  const way = `angle(0, 0, ${dx} - ${dy}, (${dx} + ${dy}) / 2)`
  return [
    act('copy.show', { who: any('t_edge') }),
    act('copy.moveTo', {
      who: any('t_edge'),
      x: f(`240 + 215 * cos(${way})`),
      y: f(`148 + 92 * sin(${way})`),
    }),
    act('copy.setProperty', { who: any('t_edge'), property: 'angle', to: f(way) }),
  ]
}

const roomRules = [
  comment(
    'about',
    'These rules run in every room. Tansy has six bolts and no more: fire one, then fetch it. Switch off every machine, and the door opens.',
  ),
  section('clock', 'Clock, message and aim', [
    rule(
      'time',
      'The clock counts the whole run, and never stands still.',
      [when('time.every', { seconds: 1 })],
      [act('value.add', { amount: 1, value: value('v_time') })],
    ),
    rule(
      'goal_gone',
      'The message goes away when its time is up.',
      [when('timer.finishes', { name: 'Message' })],
      [
        act('text.set', { who: any('t_message'), text: '' }),
        act('copy.hide', { who: any('t_message_panel') }),
      ],
    ),
    rule(
      'hint_gone',
      'So do the small words.',
      [when('timer.finishes', { name: 'Small hint' })],
      [act('text.set', { who: any('t_hint'), text: '' })],
    ),
    rule(
      'gentler',
      'In the gentle game the Sweepers are slower too.',
      [when('scene.starts'), is(f('[v_most]'), '>', 5)],
      [act('trait.set', { who: any('t_sweeper'), trait: 'chaser', setting: 'speed', to: 45 })],
    ),
    rule(
      'aim',
      'Aim is unseen. It stays in front of Tansy, for whoever plays without a pointer.',
      [],
      [act('copy.moveToCopy', { who: any('t_aim'), target: TANSY, ahead: 90 })],
    ),
  ]),
  section('fire', 'Firing', [
    comment(
      'fire',
      'Four ways to fire: a click on a machine, a click on the floor, Fire near a machine, and Fire with none near. Only one of them can match at a time.',
    ),
    rule(
      'under_none',
      'What the pointer is over is asked apart from the press. On a phone, a thumb that lands on a machine on the left then still steers.',
      [],
      [act('value.set', { value: of('v_under', 'g_targets'), to: false })],
    ),
    rule(
      'under_pointer',
      'Under pointer says which machine it is.',
      [when('pointer.isOver', { who: TARGETS })],
      [act('value.set', { value: of('v_under', 'g_targets'), to: true })],
    ),
    rule(
      'no_bolts',
      'Nothing left to fire: only a dry scrape.',
      [
        either([when('input.pressed', { control: 'i_fire' })], [when('pointer.pressed')]),
        is(f('[v_bolts]'), '=', 0),
      ],
      [play(FALL, 35)],
      { rules: hint('dry', 'dry', 'No bolts left: roll over one') },
    ),
    rule(
      'click_machine',
      'A click on a machine fires at it.',
      [when('pointer.pressed'), when('value.isYes', { value: of('v_under', 'g_targets') }), hasBolts()],
      fire(act('copy.pointAt', { who: TANSY, target: TARGETS }), towards(TARGETS)),
    ),
    rule(
      'click_floor',
      'A click anywhere else fires that way. One press fires one bolt.',
      [when('pointer.pressed'), when('pointer.isOverNone', { who: TARGETS }), hasBolts()],
      fire(
        act('copy.pointAtPosition', { who: TANSY, x: f('[pointer.x]'), y: f('[pointer.y]') }),
        act('copy.launchTo', { who: made('t_bolt'), x: f('[pointer.x]'), y: f('[pointer.y]'), speed: 420 }),
      ),
    ),
    rule(
      'fire_machine',
      'Without a pointer, fire at the machine nearest to Aim.',
      [
        ...[when('input.pressed', { control: 'i_fire' }), hasBolts()],
        when('copy.isNear', { a: TARGETS, distance: 110, b: any('t_aim') }),
        when('pick.nearest', { which: 'nearest', who: TARGETS, to: any('t_aim') }),
      ],
      fire(act('copy.pointAt', { who: TANSY, target: TARGETS }), towards(TARGETS)),
    ),
    rule(
      'fire_ahead',
      'Without a pointer, and no machine near Aim: fire straight ahead.',
      [
        ...[when('input.pressed', { control: 'i_fire' }), hasBolts()],
        not('copy.isNear', { a: any('t_aim'), distance: 110, b: TARGETS }),
      ],
      fire(null, act('copy.launch', { who: made('t_bolt'), direction: f('[t_tansy.facing]'), speed: 420 })),
    ),
  ]),
  section('high', 'Hop shots at Magpies', [
    comment(
      'high',
      'Hop and fire, in either order or together, and the bolt goes up to a Magpie that is roughly that way. To ask for the top of the hop would be a window of a quarter of a second.',
    ),
    rule(
      'hopped',
      'The timer Hopped is longer than the hop itself.',
      [when('input.pressed', { control: 'i_hop' })],
      [act('copy.startTimer', { ...hopped, seconds: 0.65 })],
    ),
    rule(
      'high_shot',
      'A bolt just fired goes up, if a Magpie is that way or very near.',
      [
        not('value.isYes', { value: of('v_high', 't_bolt') }),
        when('copy.timerIsRunning', hopped),
        when('copy.timerIsRunning', firing),
        when('copy.isNear', { a: any('t_magpie'), distance: 260, b: TANSY }),
        either(
          [when('copy.isNear', { a: any('t_magpie'), distance: 60, b: TANSY })],
          [
            is(
              f('cos(angle([t_tansy.x], [t_tansy.y], [t_magpie.x], [t_magpie.y]) - [t_bolt.direction])'),
              '>',
              0.5,
            ),
          ],
        ),
      ],
      [
        act('value.set', { value: of('v_high', 't_bolt'), to: true }),
        act('copy.setHeight', { who: any('t_bolt'), height: 38, seconds: 0 }),
      ],
      each('t_bolt'),
    ),
    rule(
      'high_flight',
      'It follows the Magpie, which does not stand still.',
      [
        when('value.isYes', { value: of('v_high', 't_bolt') }),
        when('pick.nearest', { which: 'nearest', who: any('t_magpie'), to: any('t_bolt') }),
      ],
      [
        act('copy.launchTowards', {
          ...{ who: any('t_bolt'), way: 'towards', target: any('t_magpie'), speed: 420 },
        }),
      ],
      each('t_bolt'),
    ),
    rule(
      'under_bird',
      'A bolt from the floor passes under a Magpie. Say so.',
      [
        not('value.isYes', { value: of('v_high', 't_bolt') }),
        when('copy.isNear', { a: any('t_bolt'), distance: 18, b: any('t_magpie') }),
      ],
      [],
      { rules: hint('bird', 'low', 'Too low! Hop and fire') },
    ),
  ]),
  section('bolts', 'Bolts: hit, fall and fetch', [
    comment(
      'bolts',
      'The order matters here. Bolts that hit something are removed, so the rules for machines, the Baler and Pallets come before the one for anything solid.',
    ),
    rule(
      'hit',
      'Every bolt that hits a machine falls beside it.',
      [when('copy.touches', { a: any('t_bolt'), b: MACHINES })],
      [
        act('value.take', { amount: 1, value: of('v_grit', 'g_machines') }, juice('hit', 2)),
        act('copy.create', { thing: 't_spark', at: any('t_bolt') }),
        ...dropLoose('t_bolt', back),
        act('copy.remove', { who: any('t_bolt') }),
        play(FALL),
      ],
      each('t_bolt'),
    ),
    rule(
      'hit_baler',
      'A bolt that hits the Baler falls well in front of it. It only harms the Baler while its door is open.',
      [when('copy.touches', { a: any('t_bolt'), b: BALER })],
      [
        act('copy.create', { thing: 't_spark', at: any('t_bolt') }),
        ...dropLoose('t_bolt', { dy: 16 }),
        act('copy.remove', { who: any('t_bolt') }),
        play(FALL),
      ],
      {
        ...each('t_bolt'),
        rules: [
          rule(
            'baler_hurt',
            'Only through the open door does it count.',
            [
              when('value.isYes', { value: of('v_open', 't_baler') }),
              is(f('[t_baler.v_baler_grit]'), '>', 0),
            ],
            [
              act('value.take', { amount: 1, value: of('v_baler_grit', 't_baler') }, juice('hit', 4)),
              act('value.add', { amount: 1, value: of('v_hits', 't_baler') }),
            ],
          ),
          rule(
            'baler_shut',
            'Else say so.',
            [not('value.isYes', { value: of('v_open', 't_baler') }), is(f('[t_baler.v_baler_grit]'), '>', 0)],
            [],
            { rules: hint('shut', 'shut', 'Shut tight! Wait for the door') },
          ),
        ],
      },
    ),
    rule(
      'too_low',
      'A Pallet stops a shot from the floor. Say so, because it does not look that high.',
      [when('copy.touches', { a: any('t_bolt'), b: any('t_pallet') })],
      [act('juice.play', { who: any('t_pallet') }, juice('hit', 2))],
      { rules: hint('pallet', 'low', 'Too low! Hop and fire') },
    ),
    rule(
      'blocked',
      'A crate or a wall right in front of Tansy: the bolt is back at once, as if nothing had happened. So say what did.',
      [
        when('projectile.hitsSolid', { who: any('t_bolt') }),
        not('copy.isNear', { a: any('t_bolt'), distance: 28, b: any('t_pallet') }),
        when('copy.isNear', { a: any('t_bolt'), distance: 40, b: TANSY }),
      ],
      [],
      { rules: hint('crate', 'blocked', 'Blocked! Roll clear, then fire') },
    ),
    rule(
      'miss',
      'A bolt that hits a wall or a crate falls beside it.',
      [when('projectile.hitsSolid', { who: any('t_bolt') })],
      [
        act('copy.create', { thing: 't_spark', at: any('t_bolt') }),
        ...dropLoose('t_bolt', back),
        act('copy.remove', { who: any('t_bolt') }),
        play(FALL, 55),
      ],
      each('t_bolt'),
    ),
    rule(
      'fetch',
      'Roll near a bolt to pick it up, once it has fallen. The arm reaches one that has come down on top of a stack.',
      [
        not('copy.timerIsRunning', { who: any('t_loose'), name: 'Falling' }),
        either(
          [when('copy.isNear', { a: any('t_loose'), distance: 34, b: TANSY })],
          [
            is(f('[t_loose.height]'), '>', 24),
            when('copy.isNear', { a: any('t_loose'), distance: 48, b: TANSY }),
          ],
        ),
      ],
      [
        act('copy.remove', { who: any('t_loose') }, juice('pickup', 1)),
        act('value.add', { amount: 1, value: value('v_bolts') }),
        play(FIRE, 45),
      ],
      { ...each('t_loose'), ...once },
    ),
    rule(
      'glint',
      'A bolt on the floor sparkles, to be found again.',
      [when('copy.every', { seconds: 0.8, who: any('t_loose') })],
      [act('effect.burst', { preset: 'stars', at: any('t_loose') })],
    ),
  ]),
  section('off', 'Switching machines off', [
    comment('off', 'The order matters here too: a Magpie must drop its bolt before it is removed.'),
    rule(
      'let_go',
      'A Magpie that goes off lets go of its bolt.',
      [isOut(), when('value.isYes', { value: of('v_carrying', 't_magpie') })],
      dropLoose('t_magpie'),
      once,
    ),
    rule(
      'power_down',
      'A machine without Grit goes off.',
      [isOut()],
      [act('copy.remove', { who: MACHINES }, juice('explosion', 3)), play(POWER_DOWN)],
      once,
    ),
  ]),
  section('machines', 'What machines do', [
    rule(
      'wake',
      'A Sweeper that notices Tansy gives chase, for good.',
      [
        when('copy.isNear', { a: any('t_sweeper'), distance: 120, b: TANSY }),
        not('copy.timerIsRunning', { who: any('t_sweeper'), name: 'Standing' }),
        not('copy.timerIsRunning', goingHome),
      ],
      [
        act('trait.on', { trait: 'chaser', who: any('t_sweeper') }),
        act('juice.play', { who: any('t_sweeper') }, juice('jump', 5)),
        play(ALERT, 40),
      ],
      once,
    ),
    rule(
      'risen',
      'A Sweeper that stood still gives chase again.',
      [when('copy.timerFinishes', { who: any('t_sweeper'), name: 'Standing' })],
      [act('trait.on', { trait: 'chaser', who: any('t_sweeper') })],
    ),
    rule(
      'limps',
      'One more hit and a Sweeper is off: it is slow now.',
      [is(f('[t_sweeper.v_grit]'), '=', 1)],
      [
        act('trait.set', {
          ...{ who: any('t_sweeper'), trait: 'chaser', setting: 'speed' },
          to: f('if([v_most] > 5, 30, 55)'),
        }),
        act('trait.set', { who: any('t_sweeper'), trait: 'pathFollower', setting: 'speed', to: 30 }),
      ],
    ),
    rule(
      'smokes',
      'It smokes and hobbles too.',
      [when('copy.every', { seconds: 0.5, who: any('t_sweeper') }), is(f('[t_sweeper.v_grit]'), '=', 1)],
      [
        act('effect.burst', { preset: 'puff', at: any('t_sweeper') }),
        act('juice.play', { who: any('t_sweeper') }, juice('hit', 1)),
      ],
    ),
    rule(
      'flinger_smokes',
      'A Flinger smokes now and then after one hit.',
      [when('copy.every', { seconds: 1.2, who: any('t_flinger') }), is(f('[t_flinger.v_grit]'), '=', 2)],
      [act('effect.burst', { preset: 'puff', at: any('t_flinger') })],
    ),
    rule(
      'flinger_shakes',
      'After two it smokes all the time and shakes: one more is enough.',
      [when('copy.every', { seconds: 0.4, who: any('t_flinger') }), is(f('[t_flinger.v_grit]'), '=', 1)],
      [
        act('effect.burst', { preset: 'puff', at: any('t_flinger') }),
        act('juice.play', { who: any('t_flinger') }, juice('hit', 1)),
      ],
    ),
    rule(
      'covet',
      'A bolt left lying for 3 seconds tempts the Magpies.',
      [
        when('copy.every', { seconds: 3, who: any('t_loose') }),
        not('value.isYes', { value: of('v_carrying', 't_magpie') }),
      ],
      [act('trait.on', { trait: 'chaser', who: any('t_magpie') })],
    ),
    rule(
      'over_bolt',
      'A Magpie over a bolt takes it. The nearest one, and one bolt each.',
      [
        not('value.isYes', { value: of('v_carrying', 't_magpie') }),
        when('copy.isNear', { a: any('t_magpie'), distance: 12, b: any('t_loose') }),
      ],
      [],
      {
        ...each('t_loose'),
        rules: [
          rule(
            'take',
            'Asked again, because it may have taken another just now.',
            [
              not('value.isYes', { value: of('v_carrying', 't_magpie') }),
              when('pick.nearest', { which: 'nearest', who: any('t_magpie'), to: any('t_loose') }),
            ],
            [
              act('copy.remove', { who: any('t_loose') }),
              act('value.set', { value: of('v_carrying', 't_magpie'), to: true }),
              show('k_magpie_carrying', 't_magpie'),
              act('trait.on', { trait: 'pathFollower', who: any('t_magpie') }),
              play(ALERT, 25),
            ],
          ),
        ],
      },
    ),
    rule(
      'give_up',
      'No bolt left to take: a Magpie goes back to its round.',
      [
        not('value.isYes', { value: of('v_carrying', 't_magpie') }),
        when('copy.noneLeft', { who: any('t_loose') }),
      ],
      [act('trait.on', { trait: 'pathFollower', who: any('t_magpie') })],
    ),
    rule(
      'fling',
      'A Flinger throws a Washer along the floor. Hop over it.',
      [
        when('time.every', { seconds: 3 }),
        when('copy.isNear', { a: any('t_flinger'), distance: 240, b: TANSY }),
      ],
      [
        act('copy.pointAt', { who: any('t_flinger'), target: TANSY }),
        act('copy.create', { thing: 't_washer', at: any('t_flinger') }),
        act('copy.setHeight', { who: made('t_washer'), height: 4, seconds: 0 }),
        act('copy.launchTowards', { who: made('t_washer'), way: 'towards', target: TANSY, speed: 170 }),
        show('k_flinger_fling', 't_flinger'),
        play(FLING),
      ],
    ),
    rule(
      'flung',
      'A Flinger that has thrown reaches for its next Washer.',
      [when('look.finishes', { who: any('t_flinger'), look: 'k_flinger_fling' })],
      [show('k_flinger_ready', 't_flinger')],
    ),
  ]),
  section('tansy', 'Tansy', [
    comment(
      'tansy',
      'After a hit, the timer Safe runs, and nothing can hurt Tansy. The Look comes from what Tansy does and from how many bolts are left.',
    ),
    rule(
      'hurt',
      'A Sweeper hurts Tansy, and then stands still for a moment, as if surprised. Standing, it does no harm.',
      [
        when('copy.isTouching', { a: TANSY, b: any('t_sweeper') }),
        not('copy.timerIsRunning', { who: any('t_sweeper'), name: 'Standing' }),
        ...unharmed(),
      ],
      [...hurt(), ...stand(any('t_sweeper'), 2.5)],
      once,
    ),
    rule(
      'hurt_washer',
      'A Washer hurts Tansy.',
      [when('copy.isTouching', { a: TANSY, b: any('t_washer') }), ...unharmed()],
      hurt(),
      once,
    ),
    ...[true, false].map((some) =>
      rule(
        some ? 'look_fire' : 'look_fire_empty',
        some ? 'The spring goes back as a bolt leaves.' : 'The same, with the last bolt gone.',
        [
          ...[when('copy.timerIsRunning', firing), not('copy.timerIsRunning', safe)],
          is(f('[v_bolts]'), some ? '>' : '=', 0),
        ],
        [show(some ? 'k_tansy_fire' : 'k_tansy_fire_empty', 't_tansy')],
      ),
    ),
    ...[true, false].flatMap((some) =>
      [true, false].map((rolls) => {
        const name = `${rolls ? 'roll' : 'idle'}${some ? '' : '_empty'}`
        return rule(
          `look_${name}`,
          `${rolls ? 'Rolling' : 'Standing'}, ${some ? 'with bolts in the hopper' : 'with an empty hopper'}.`,
          [...quiet(), moving(rolls), is(f('[v_bolts]'), some ? '>' : '=', 0)],
          [show(`k_tansy_${name}`, 't_tansy')],
        )
      }),
    ),
    rule(
      'charge',
      'A Cell gives one Charge, if there is room for it.',
      [when('copy.isTouching', { a: TANSY, b: any('t_cell') }), is(f('[v_charge]'), '<', f('[v_most]'))],
      [
        act('value.add', { amount: 1, value: value('v_charge') }),
        act('copy.remove', { who: any('t_cell') }, juice('pickup', 3)),
        play(CHARGE),
      ],
      once,
    ),
    rule(
      'flat',
      'No Charge left: say what has happened.',
      [is(f('[v_charge]'), '<=', 0)],
      [
        ...say('Flat battery! Back to the start', 2),
        act('trait.off', { trait: 'topDownMover', who: TANSY }),
        act('timer.start', { name: 'Again', seconds: 2 }),
      ],
      once,
    ),
    rule(
      'charged_up',
      'Back at the start with full Charge and six bolts. What is off stays off, and the rest go home. In the Press Room only the gentle game does this.',
      [
        when('timer.finishes', { name: 'Again' }),
        either([is(f('[v_wave]'), '<', 3)], [is(f('[v_most]'), '>', 5)]),
      ],
      [
        act('value.set', { value: value('v_charge'), to: f('[v_most]') }),
        act('value.set', { value: value('v_bolts'), to: 6 }),
        ...['t_loose', 't_bolt', 't_washer', 't_falling', 't_hatch'].map((id) =>
          act('copy.remove', { who: any(id) }),
        ),
        act('copy.moveToCopy', { who: TANSY, target: any('t_home') }),
        act('trait.on', { trait: 'topDownMover', who: TANSY }),
        act('copy.stopTimer', safe),
        act('copy.startTimer', { ...fresh, seconds: 4 }),
        act('juice.play', { who: TANSY }, juice('pickup', 4)),
        ...say('Charged up! What is off stays off', 4),
        play(CHARGE),
      ],
      {
        rules: [
          rule(
            'home_sweepers',
            'Sweepers go back to where they came from, and notice nothing on the way.',
            [],
            [
              act('copy.stopTimer', { who: any('t_sweeper'), name: 'Standing' }),
              act('trait.on', { trait: 'pathFollower', who: any('t_sweeper') }),
              act('copy.startTimer', { ...goingHome, seconds: 5 }),
            ],
          ),
          rule(
            'home_magpies',
            'Magpies give back what they took.',
            [],
            [
              act('value.set', { value: of('v_carrying', 't_magpie'), to: false }),
              show('k_magpie_fly', 't_magpie'),
              act('trait.on', { trait: 'pathFollower', who: any('t_magpie') }),
            ],
          ),
        ],
      },
    ),
    rule(
      'again',
      'In the usual game the Press Room starts again, with a whole Baler.',
      [when('timer.finishes', { name: 'Again' }), is(f('[v_wave]'), '=', 3), is(f('[v_most]'), '<=', 5)],
      [...roomAgain(), act('scene.restart')],
    ),
  ]),
  section('way_out', 'The way out', [
    rule(
      'open',
      'All machines off: the Shutter goes up and the Arrows light.',
      [is(f('[v_wave]'), '=', 2), when('copy.noneLeft', { who: MACHINES })],
      [
        show('k_shutter_opening', 't_shutter'),
        act('copy.show', { who: any('t_arrow') }),
        act('copy.show', { who: any('t_guide') }),
        ...say('Way out open: follow the arrows', 5),
        play(SHUTTER),
      ],
      once,
    ),
    rule(
      'opened',
      'Only an open door lets Tansy through.',
      [when('look.finishes', { who: any('t_shutter'), look: 'k_shutter_opening' })],
      [show('k_shutter_open', 't_shutter'), act('trait.off', { trait: 'solid', who: any('t_shutter') })],
    ),
    rule(
      'guide',
      'The Guide keeps on the side the door is.',
      [is(f('[v_wave]'), '=', 2), when('copy.noneLeft', { who: MACHINES })],
      [
        act('copy.moveTo', {
          who: any('t_guide'),
          x: f(`[t_tansy.x] + 40 * cos(${doorWay})`),
          y: f(`[t_tansy.y] + 40 * sin(${doorWay})`),
        }),
        act('copy.pointAt', { who: any('t_guide'), target: any('t_shutter') }),
      ],
    ),
    rule(
      'leave',
      'Through the open door, to the next room.',
      [
        when('look.is', { who: any('t_shutter'), look: 'k_shutter_open' }),
        when('copy.isTouching', { a: TANSY, b: any('t_exit') }),
      ],
      [
        act('value.set', { value: value('v_bolts'), to: 6 }),
        act('value.set', { value: value('v_wave'), to: 0 }),
        act('value.set', { value: value('v_charge'), to: f('max([v_charge], 3)') }),
        act('scene.next'),
      ],
      once,
    ),
  ]),
  section('seek', 'What is out of view', [
    comment(
      'seek',
      'One arrow at the edge of the screen. An empty hopper matters more than the last machines, so the rule for bolts comes last.',
    ),
    rule(
      'edge_none',
      'No arrow, unless one of the next two rules asks for it.',
      [],
      [act('copy.hide', { who: any('t_edge') })],
    ),
    rule(
      'edge_machine',
      'Three machines left or fewer: the way to the nearest that cannot be seen.',
      [
        ...[is(f('count([g_machines])'), '<=', 3), not('copy.isOnScreen', { who: MACHINES })],
        when('pick.nearest', { which: 'nearest', who: MACHINES, to: TANSY }),
      ],
      [show('k_edge_machine', 't_edge'), ...atEdge('g_machines')],
    ),
    rule(
      'edge_baler',
      'In the Press Room: the way to the Baler, from a far corner.',
      [
        not('copy.isOnScreen', { who: BALER }),
        when('pick.nearest', { which: 'nearest', who: BALER, to: TANSY }),
      ],
      [show('k_edge_machine', 't_edge'), ...atEdge('t_baler')],
    ),
    rule(
      'edge_bolt',
      'Nothing to fire: the way to the nearest bolt, if it cannot be seen.',
      [
        ...[is(f('[v_bolts]'), '=', 0), not('copy.isOnScreen', { who: any('t_loose') })],
        when('pick.nearest', { which: 'nearest', who: any('t_loose'), to: TANSY }),
      ],
      [show('k_edge_bolt', 't_edge'), ...atEdge('t_loose')],
    ),
  ]),
  section(
    'display',
    'The display',
    [
      rule(
        'cells_from_before',
        'What was lost in the room before is gone from the start, without a jump.',
        [when('scene.starts'), is(f('[t_charge_icon.v_cell_number]'), '>', f('[v_charge]'))],
        [show('k_display_no_cell', 't_charge_icon')],
      ),
      rule(
        'cells_full',
        'Each Charge icon knows its number.',
        [is(f('[t_charge_icon.v_cell_number]'), '<=', f('[v_charge]'))],
        [show('k_display_cell', 't_charge_icon')],
      ),
      rule(
        'cell_lost',
        'The one that goes out jumps as it goes.',
        [
          is(f('[t_charge_icon.v_cell_number]'), '>', f('[v_charge]')),
          is(f('[t_charge_icon.v_cell_number]'), '<=', f('[v_most]')),
          when('look.is', { who: any('t_charge_icon'), look: 'k_display_cell' }),
        ],
        [act('juice.play', { who: any('t_charge_icon') }, juice('hit', 5))],
        once,
      ),
      rule(
        'cells_missing',
        'Those above Charge are empty.',
        [is(f('[t_charge_icon.v_cell_number]'), '>', f('[v_charge]'))],
        [show('k_display_no_cell', 't_charge_icon')],
      ),
      rule(
        'cells_most',
        'Only the gentle game has more than five.',
        [when('scene.starts'), is(f('[t_charge_icon.v_cell_number]'), '>', f('[v_most]'))],
        [act('copy.hide', { who: any('t_charge_icon') })],
      ),
      rule(
        'bolts_held',
        'The same for the bolts in the hopper.',
        [is(f('[t_bolt_icon.v_bolt_number]'), '<=', f('[v_bolts]'))],
        [show('k_display_bolt', 't_bolt_icon')],
      ),
      rule(
        'bolts_missing',
        'A gap for each one that is out in the room.',
        [is(f('[t_bolt_icon.v_bolt_number]'), '>', f('[v_bolts]'))],
        [show('k_display_no_bolt', 't_bolt_icon')],
      ),
    ],
    true,
  ),
]

const goal = (room: 'yard' | 'hall', text: string) =>
  rule(
    `goal_${room}`,
    'Say what to do, and remember this room for Continue.',
    [when('scene.starts')],
    [...say(text, 3), ...remember(room === 'yard' ? 1 : 2)],
  )
/** Only the Yard has a second group. */
const yardRules = [
  goal('yard', 'Switch off every machine'),
  section('second', 'The second shift', [
    comment(
      'second_sweeper',
      'Second group says how far this has come: 0 is not yet, 1 is called, 2 is here. The door only opens at 2.',
    ),
    rule(
      'call',
      'All off: a whistle, and time to look round and to fetch bolts.',
      [is(f('[v_wave]'), '=', 0), when('copy.noneLeft', { who: MACHINES })],
      [
        act('value.set', { value: value('v_wave'), to: 1 }),
        act('timer.start', { name: 'On their way', seconds: 4 }),
        act('timer.start', { name: 'Any grate', seconds: 7.5 }),
        act('copy.show', { who: any('t_shift_sign') }),
        ...say('First shift done! Now the second', 4),
        play(ALERT, 100),
      ],
      once,
    ),
    rule(
      'sign_gone',
      'The sign is taken away again.',
      [when('timer.finishes', { name: 'On their way' })],
      [act('copy.hide', { who: any('t_shift_sign') })],
    ),
    rule(
      'arrive',
      'They come up out of the nearest Grate that is in view, and not close to Tansy. If Tansy stays where there is none, then out of the nearest that is not close.',
      [
        ...coming(),
        not('copy.isNear', { a: GRATE, distance: 110, b: TANSY }),
        either([when('copy.isOnScreen', { who: GRATE })], [not('timer.isRunning', { name: 'Any grate' })]),
        when('pick.nearest', { which: 'nearest', who: GRATE, to: TANSY }),
      ],
      arrive(),
      { ...once, ...alsoSecond },
    ),
    rule(
      'second_left',
      'It has a count of its own.',
      [is(f('[v_wave]'), '=', 2)],
      [act('text.set', { who: any('t_left'), text: f('"Second shift: " & count([g_machines])') })],
    ),
  ]),
]
/** So here it counts as having come. */
const hallRules = [
  goal('hall', 'The Sorting Hall: switch them all off'),
  rule(
    'no_second',
    'Nothing more comes in this room.',
    [when('scene.starts')],
    [act('value.set', { value: value('v_wave'), to: 2 })],
  ),
]

/** The door opens and shuts by timers: *Door* until it opens, *Warning* while it shakes, *Shut* while it is open. */
const grit = '[t_baler.v_baler_grit]'
const isAngry = `${grit} <= ${GRIT / 2}`
const runs = () => is(f(grit), '>', 0)
const lookedRound = () => not('timer.isRunning', { name: 'Look round' })
const isGentle = '[v_most] > 5'
const towardsTansy = 'angle([t_baler.x], [t_baler.y] + 30, [t_tansy.x], [t_tansy.y])'
/** From the Lookout's place behind the Baler to Tansy, down and across the screen, within limits. */
const lookDown = 'clamp([t_tansy.x] + [t_tansy.y] - [t_baler.x] - [t_baler.y] + 140, 0, 245)'
const lookAcross = 'clamp([t_tansy.x] - [t_tansy.y] - [t_baler.x] + [t_baler.y], -285, 230)'
const washers = `if(${isAngry}, 5, 3)`
const FIGHT = section('baler', 'The Baler', [
  comment(
    'baler',
    'The door goes round by three timers: Door runs until it is about to open, Warning while it shakes, and Shut while it is open. This room sets Second group to 3, because no second group comes here and the door must stay shut.',
  ),
  rule(
    'press_starts',
    'First the Baler from afar, and then closer, to Tansy.',
    [when('scene.starts')],
    [
      act('value.set', { value: value('v_wave'), to: 3 }),
      act('camera.zoom', { zoom: 60, seconds: 0 }),
      act('trait.off', { trait: 'cameraTarget', who: TANSY }),
      act('timer.start', { name: 'Look round', seconds: 1.8 }),
      act('timer.start', { name: 'Door', seconds: 4 }),
      ...say('The Press Room: stop the Baler', 3),
      ...remember(3),
    ],
  ),
  rule(
    'press_closer',
    'The look round is over, and the fight begins.',
    [when('timer.finishes', { name: 'Look round' })],
    [
      act('camera.zoom', { zoom: FIGHT_ZOOM, seconds: 1 }),
      act('trait.on', { trait: 'cameraTarget', who: TANSY }),
    ],
  ),
  rule(
    'lookout_away',
    'While the camera looks round, the Lookout is behind the Baler.',
    [when('timer.isRunning', { name: 'Look round' })],
    [act('copy.moveTo', { who: LOOKOUT, x: f('[t_baler.x] - 70'), y: f('[t_baler.y] - 70') })],
  ),
  rule(
    'lookout_end',
    'At the end it is just on the Baler.',
    [is(f(grit), '<=', 0)],
    [act('copy.moveToCopy', { who: LOOKOUT, target: BALER })],
  ),
  rule(
    'lookout',
    'In the fight the Lookout is behind the Baler, but never so far from Tansy that Tansy would come near the edge of the screen, or under a thumb on a phone.',
    [runs(), lookedRound()],
    [
      act('copy.moveTo', {
        who: LOOKOUT,
        x: f(`[t_tansy.x] - (${lookDown} + ${lookAcross}) / 2`),
        y: f(`[t_tansy.y] - (${lookDown} - ${lookAcross}) / 2`),
      }),
    ],
  ),
  rule(
    'door_soon',
    'It hisses and shakes: the door is about to open.',
    [when('timer.finishes', { name: 'Door' }), runs()],
    [
      act('juice.play', { who: BALER }, juice('jump', 3)),
      act('timer.start', { name: 'Warning', seconds: 0.8 }),
      play(POWER_DOWN),
    ],
  ),
  rule(
    'door_opens',
    'The door opens, and Washers fly out of it.',
    [when('timer.finishes', { name: 'Warning' }), runs()],
    [
      act('value.set', { value: of('v_open', 't_baler'), to: true }),
      act('value.set', { value: of('v_hits', 't_baler'), to: 0 }),
      show('k_baler_open', 't_baler'),
      act('timer.start', { name: 'Shut', seconds: 3 }),
      play(FLING),
    ],
    {
      rules: [
        rule(
          'fan',
          'Three side by side; five when it is angry. There is room between them, or hop.',
          [],
          [
            act('copy.create', { thing: 't_washer', at: BALER, dy: 30 }),
            act('copy.setHeight', { who: made('t_washer'), height: 4, seconds: 0 }),
            act('copy.launch', {
              who: made('t_washer'),
              direction: f(`${towardsTansy} + 20 * ([loop.index] - (${washers} + 1) / 2)`),
              speed: 170,
            }),
          ],
          { loop: { kind: 'repeat', times: f(washers) } },
        ),
        rule('open_first', 'Say it once.', [is(f(grit), '=', GRIT)], say('It is open: fire!', 2.5)),
      ],
    },
  ),
  rule(
    'door_shuts',
    'It shuts after a while, or at the third good shot. Not for so long when it is angry.',
    [
      when('value.isYes', { value: of('v_open', 't_baler') }),
      either([when('timer.finishes', { name: 'Shut' })], [is(f('[t_baler.v_hits]'), '>=', 3)]),
      runs(),
    ],
    [
      act('timer.stop', { name: 'Shut' }),
      act('value.set', { value: of('v_open', 't_baler'), to: false }),
      show('k_baler_shut', 't_baler'),
      act('timer.start', { name: 'Door', seconds: f(`if(${isAngry}, 3, 4.5)`) }),
      play(FIRE),
    ],
    {
      rules: [
        rule(
          'send',
          'Behind it stands a Sweeper. Never more than one, but two while it is angry and no Magpie has come.',
          [
            is(
              f('count([t_sweeper])'),
              '<',
              f(`if(${isGentle} or ${grit} > ${GRIT / 2} or ${grit} <= ${GRIT / 3}, 1, 2)`),
            ),
          ],
          newSweeper(BALER, 0, 46, 1.5),
        ),
      ],
    },
  ),
  rule(
    'angry',
    'Half its Grit gone: it goes faster, and shakes the crates loose under the roof. A Cell falls out of it.',
    [is(f(grit), '<=', GRIT / 2), runs()],
    [
      act('trait.set', { who: BALER, trait: 'pathFollower', setting: 'speed', to: 70 }),
      act('camera.shake', { strength: 8, seconds: 0.7 }),
      act('juice.play', { who: BALER }, juice('explosion', 3)),
      act('copy.create', { thing: 't_cell', at: BALER, dy: 60 }),
      act('timer.start', { name: 'Crates', seconds: 2 }),
      ...say('The roof! Mind the light', 3),
      play(HURT),
    ],
    once,
  ),
  rule(
    'last_call',
    'Nearly done: a Magpie comes for the bolts on the floor. And one more Cell.',
    [is(f(grit), '<=', GRIT / 3), runs()],
    [
      act('copy.create', { thing: 't_magpie', at: BALER, dy: 60 }),
      act('trait.set', { who: made('t_magpie'), trait: 'pathFollower', setting: 'path', to: 'h_hover' }),
      act('copy.setHeight', { who: made('t_magpie'), height: 34, seconds: 0.6 }),
      act('copy.create', { thing: 't_cell', at: BALER, dy: 60 }),
      ...say('A Magpie! Mind your bolts', 3),
      play(ALERT),
    ],
    once,
  ),
  rule(
    'light',
    'Light falls on the floor where a crate is about to come down.',
    [when('timer.finishes', { name: 'Crates' }), runs()],
    [
      act('copy.create', { thing: 't_hatch', at: TANSY }),
      act('copy.setProperty', { who: made('t_hatch'), property: 'size', to: 60 }),
      act('copy.startTimer', { who: made('t_hatch'), name: 'Falls', seconds: 0.5 }),
      act('timer.start', { name: 'Crates', seconds: f(`if(${isGentle}, 7, 5)`) }),
      play(ALERT, 40),
    ],
  ),
  rule(
    'crate_falls',
    'The crate comes down out of the light.',
    [when('copy.timerFinishes', { who: any('t_hatch'), name: 'Falls' })],
    [
      act('copy.create', { thing: 't_falling', at: any('t_hatch') }),
      act('copy.setHeight', { who: made('t_falling'), height: 240, seconds: 0 }),
      act('copy.drop', { who: made('t_falling') }),
    ],
    each('t_hatch'),
  ),
  rule(
    'hurt_crate',
    'The crate hurts Tansy, if Tansy is still in the light.',
    [
      when('copy.lands', { who: any('t_falling') }),
      when('copy.isNear', { a: TANSY, distance: 26, b: any('t_falling') }),
      ...unharmed(),
    ],
    hurt(),
  ),
  rule(
    'crate_lands',
    'The crate breaks on the floor.',
    [when('copy.lands', { who: any('t_falling') })],
    [
      act('copy.remove', { who: any('t_falling') }, juice('explosion', 4)),
      act('copy.remove', { who: any('t_hatch') }),
      play(FALL),
    ],
  ),
  rule(
    'win',
    'No Grit left. Everything stops, and all look at the Baler. Nobody loses now.',
    [is(f(grit), '<=', 0)],
    [
      act('value.set', { value: value('v_charge'), to: f('max([v_charge], 1)') }),
      act('timer.stop', { name: 'Again' }),
      act('value.set', { value: of('v_open', 't_baler'), to: false }),
      act('trait.off', { trait: 'pathFollower', who: BALER }),
      act('trait.off', { trait: 'cameraTarget', who: TANSY }),
      act('trait.on', { trait: 'cameraTarget', who: LOOKOUT }),
      act('trait.on', { trait: 'topDownMover', who: TANSY }),
      act('camera.zoom', { zoom: 150, seconds: 1.2 }),
      act('camera.shake', { strength: 12, seconds: 1 }),
      act('juice.play', { who: BALER }, juice('explosion', 5)),
      act('copy.remove', { who: any('g_hazards') }, juice('explosion', 3)),
      act('copy.remove', { who: any('t_falling') }),
      act('copy.remove', { who: any('t_hatch') }),
      act('music.stop'),
      act('timer.start', { name: 'Done', seconds: 4 }),
      ...say('The Baler has stopped!', 4),
      play(SHUTTER),
    ],
    once,
  ),
  rule(
    'last_steam',
    'The Baler lets off the last of its steam.',
    [when('timer.isRunning', { name: 'Done' })],
    [
      act('effect.burst', { preset: 'puff', at: BALER }),
      act('juice.play', { who: BALER }, juice('hit', 2)),
      play(POWER_DOWN, 60),
    ],
    { pace: { kind: 'atMostEvery', seconds: 0.7 } },
  ),
  rule(
    'door_drops',
    'Its door comes down for the last time.',
    [when('timer.isRunning', { name: 'Done' })],
    [show('k_baler_shut', 't_baler')],
  ),
  rule('done', 'On to the morning.', [when('timer.finishes', { name: 'Done' })], [act('scene.next')]),
])
const GRIT_LEFT = section(
  'grit',
  'Its Grit on the display',
  [
    rule(
      'grit_left',
      'One cell for each Grit that is left.',
      [is(f('[t_grit_icon.v_grit_number]'), '<=', f(grit))],
      [show('k_grit_full', 't_grit_icon')],
    ),
    rule(
      'grit_gone',
      'An empty one for each good shot.',
      [is(f('[t_grit_icon.v_grit_number]'), '>', f(grit))],
      [show('k_grit_gone', 't_grit_icon')],
    ),
  ],
  true,
)

const begin = (name: string, most: number) =>
  rule(
    name,
    most > 5
      ? 'The gentle game: more Charge. Other rules look at Most charge to make the machines gentler too.'
      : 'The usual game.',
    [when('button.pressed', { who: any(`t_${name}`) })],
    [
      act('value.set', { value: value('v_most'), to: most }),
      ...freshStart(),
      act('scene.go', { scene: 's_yard' }),
    ],
  )

const CONTINUE = section('go_on', 'Continue', [
  comment(
    'continue',
    'Room is kept when the page is closed: 1 is the Yard, 2 the Sorting Hall, 3 the Press Room, and 0 is none.',
  ),
  rule(
    'can_continue',
    'Someone was in a room: offer it, above the other two.',
    [when('scene.starts'), is(f('[v_room]'), '>', 0)],
    [
      act('copy.show', { who: any('t_continue') }),
      ...['t_start', 't_gentle'].flatMap((id, i) => [
        act('copy.setProperty', { who: any(id), property: 'size', to: 88 }),
        act('copy.moveTo', { who: any(id), x: 64, y: 159 + i * 29 }),
      ]),
    ],
  ),
  rule(
    'continue',
    'Back to the start of that room, with full Charge, in the same game, usual or gentle.',
    [when('button.pressed', { who: any('t_continue') })],
    [...freshStart(), act('value.set', { value: value('v_time'), to: f('[v_kept_time]') })],
    {
      rules: ['s_yard', 's_hall', 's_press'].map((scene, i) =>
        rule(
          `continue_${scene.slice(2)}`,
          `Room ${i + 1}.`,
          [is(f('[v_room]'), '=', i + 1)],
          [act('scene.go', { scene })],
        ),
      ),
    },
  ),
])
const flat = (id: string, name: string) => ({
  ...{ id, name, view: { kind: 'flat' as const, tile: { width: SQUARE, height: SQUARE } }, ...VIEW },
  ...{ background: '#1c1626', layers: [layer(`l_${id}`, 'Picture')], values: [], useSharedRules: false },
  cameraStart: { x: VIEW.width / 2, y: VIEW.height / 2 },
})
const number = (id: string, name: string, start: number) => ({ id, name, type: 'number' as const, start })
const control = (id: string, name: string, role: string, keys: string[], gamepad: string[]) =>
  ({ id, name, player: 1, role, keys, gamepad }) as ProjectDoc['controls'][number]

const soundName = ({ kind, name }: { kind: string; name: string }) =>
  kind === 'sound' ? name.replace(' (the Baler)', '').replace(', short', '').replace(/ 1$/, '') : name

export function makeProject(): ProjectDoc {
  const set = { margin: 0, spacing: 0, density: 4, view: 'isometric' as const }
  return {
    ...newProject('p_six_loose_bolts', 'Six Loose Bolts'),
    ...{ author: 'Knockabout contributors', viewSize: VIEW, barColour: '#1c1626', firstScene: 's_title' },
    scenes: [
      {
        ...flat('s_title', 'Title'),
        copies: copies(
          [
            on('l_s_title', 't_title_picture', 0, 0),
            on('l_s_title', 't_title_name', 16, 14),
            on('l_s_title', 't_continue', 64, 130, { size: 88, visible: false }),
            on('l_s_title', 't_start', 64, 145),
            on('l_s_title', 't_gentle', 64, 185),
            on('l_s_title', 't_message_panel', 103, 235, { size: 180 }),
            ...[
              'Move: arrows or WASD',
              'Fire: click or Space',
              'Hop: X or Shift',
              'By touch: use your thumbs',
            ].map((text, i) => on('l_s_title', 't_line', 103, 215 + i * 13.5, { text })),
          ],
          'title',
        ),
        rules: {
          items: [
            begin('start', 5),
            begin('gentle', 8),
            CONTINUE,
            ...(['continue', 'start', 'gentle'] as const).flatMap(overButton),
          ],
        },
      },
      yard.scene('The Yard', { copies: yardCopies, rules: { items: yardRules }, music: music() }),
      hall.scene('Sorting Hall', { copies: hallCopies, rules: { items: hallRules }, music: music() }),
      press.scene('The Press Room', {
        ...{ copies: pressCopies, rules: { items: [FIGHT, GRIT_LEFT] }, music: music('press') },
      }),
      {
        ...flat('s_end', 'Morning'),
        music: music('morning'),
        copies: copies(
          [
            on('l_s_end', 't_end_picture', 0, 0),
            on('l_s_end', 't_message_panel', 240, 44, { size: 190 }),
            on('l_s_end', 't_message', 240, 33, { text: 'Good morning!' }),
            on('l_s_end', 't_line', 240, 54, {
              text: f('"Your time: " & [v_time] & " s.   Best: " & [v_best] & " s."'),
            }),
            on('l_s_end', 't_again', 240, 238),
          ],
          'end',
        ),
        rules: {
          items: [
            rule(
              'best',
              'A new best time is kept.',
              [
                when('scene.starts'),
                either([is(f('[v_best]'), '=', 0)], [is(f('[v_time]'), '<', f('[v_best]'))]),
              ],
              [act('value.set', { value: value('v_best'), to: f('[v_time]') })],
            ),
            rule(
              'finished',
              'Nothing left to continue.',
              [when('scene.starts')],
              [act('value.set', { value: value('v_room'), to: 0 })],
            ),
            rule(
              'restart',
              'Play once more, from the Yard.',
              [when('button.pressed', { who: any('t_again') })],
              [...freshStart(), act('scene.go', { scene: 's_yard' })],
            ),
            ...overButton('again'),
          ],
        },
      },
    ],
    things,
    groups: [
      {
        ...{ id: 'g_machines', name: 'Small machines', things: ['t_sweeper', 't_magpie', 't_flinger'] },
        values: [number('v_grit', 'Grit', 1)],
      },
      {
        ...{ id: 'g_targets', name: 'Targets' },
        things: ['t_sweeper', 't_magpie', 't_flinger', 't_baler'],
        values: [{ id: 'v_under', name: 'Under pointer', type: 'yesNo', start: false }],
      },
      { id: 'g_hazards', name: 'Hazards', things: ['t_sweeper', 't_washer'], values: [] },
    ],
    values: [
      ...[
        number('v_charge', 'Charge', 5),
        { ...number('v_most', 'Most charge', 5), saved: true },
        number('v_bolts', 'Bolts', 6),
      ],
      ...[
        number('v_wave', 'Second group', 0),
        number('v_time', 'Run time', 0),
        { ...number('v_best', 'Best time', 0), saved: true },
        { ...number('v_room', 'Room', 0), saved: true },
        { ...number('v_kept_time', 'Time before this room', 0), saved: true },
        ...Object.entries(HINTS).map(([about, name]) => number(`v_told_${about}`, name, 0)),
      ],
    ],
    controls: [
      control('i_left', 'Left', 'left', ['ArrowLeft', 'KeyA'], ['dpadLeft', 'leftStickLeft']),
      control('i_right', 'Right', 'right', ['ArrowRight', 'KeyD'], ['dpadRight', 'leftStickRight']),
      control('i_up', 'Up', 'up', ['ArrowUp', 'KeyW'], ['dpadUp', 'leftStickUp']),
      control('i_down', 'Down', 'down', ['ArrowDown', 'KeyS'], ['dpadDown', 'leftStickDown']),
      control('i_fire', 'Fire', 'action1', ['Space', 'KeyZ'], ['south']),
      control('i_hop', 'Hop', 'action2', ['KeyX', 'ShiftLeft', 'ShiftRight'], ['west']),
    ],
    paths: [
      {
        id: 'h_baler',
        name: 'Along the north wall',
        points: [
          { x: 0, y: 0 },
          { x: 320, y: 0 },
        ],
      },
      {
        id: 'h_sweeper',
        name: 'North beat',
        points: [
          { x: 0, y: 0 },
          { x: 96, y: 0 },
        ],
      },
      {
        id: 'h_first',
        name: 'First beat',
        points: [
          { x: 0, y: 0 },
          { x: -32, y: -32 },
        ],
      },
      {
        id: 'h_south',
        name: 'South beat',
        points: [
          { x: 0, y: 0 },
          { x: 80, y: 0 },
        ],
      },
      {
        ...{ id: 'h_hover', name: 'A small round' },
        points: [
          { x: 0, y: 0 },
          { x: 24, y: 0 },
          { x: 24, y: 24 },
          { x: 0, y: 24 },
        ],
      },
      {
        ...{ id: 'h_magpie', name: "The Magpie's round" },
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 96 },
          { x: -96, y: 96 },
          { x: -96, y: 0 },
        ],
      },
    ],
    tilesets: [
      {
        ...{
          id: 'u_floor',
          name: 'Floor',
          image: picture('tiles-floor'),
          ...set,
          tileWidth: 256,
          tileHeight: 128,
        },
        tiles: Array.from({ length: 5 }, () => ({ shape: 'open' as const, height: 0 })),
      },
      {
        ...{
          id: 'u_wall',
          name: 'Wall',
          image: picture('tiles-wall'),
          ...set,
          tileWidth: 264,
          tileHeight: 452,
        },
        tiles: [{ shape: 'full', height: 80 }],
      },
      {
        ...{ id: 'u_crate', name: 'Crate', image: picture('crate'), ...set, tileWidth: 256, tileHeight: 256 },
        tiles: [{ shape: 'full', height: 32 }],
      },
      {
        ...{ id: 'u_wall_near', name: 'Near wall, cut away', image: picture('tiles-wall-near'), ...set },
        ...{ tileWidth: 264, tileHeight: 164, tiles: [{ shape: 'full', height: 80 }] },
      },
    ],
    sharedRules: { items: roomRules },
    // The makers of the sounds number their takes. In a rule, `play sound Clunk` reads better than `Clunk 1`.
    assets: assets.map((asset) => ({ ...asset, name: soundName(asset) })),
  }
}
