// The Undercroft, the board of gears and Ansel's room.
import type { Path, Scene } from '@knockabout/model'
import {
  act,
  any,
  comment,
  each,
  either,
  f,
  is,
  not,
  of,
  once,
  rule,
  section,
  when,
} from '../shared/parts.ts'
import {
  go,
  JUNO,
  lag,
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
import { anselTalk, answered, called, chapter, number, say, set, yes } from './story.ts'
import { copies, display, displayLayers, flat, layer, on, pack, standing } from './things.ts'

const SQUARE = 32
const row = <T>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i))
const points = (...list: [number, number][]) => list.map(([x, y]) => ({ x, y }))
const juice = (preset: 'hit' | 'pickup' | 'jump' | 'explosion' | 'win', strength: 1 | 2 | 3 | 4 | 5) => ({
  ...{ preset, strength, parts: { sound: null } },
})
const place = (name: string) => ({ values: { v_place: name } })

// ---- The Undercroft: three rooms in a row, 8 squares each
const put = standing('l_cellar')
const mark = on('l_cellar_floor')
const light = on('l_cellar_light')
export const GATE = { x: 640, y: 64 }
const side = (x: number, from: number, to: number) =>
  row(to - from + 1, (i) => put('wall_side', x, (from + i + 1) * SQUARE))
const NORTH = [
  'wall_b',
  'wall',
  'wall_b',
  'wall',
  'wall_b',
  'wall_cracked',
  'wall',
  'wall_arched',
  'wall_b',
  '',
  'wall',
  'wall_b',
]
const cellarList = [
  mark('floor_undercroft', 0, 0),
  mark('gutter', 472, 64),
  ...NORTH.flatMap((id, i) => (id ? [put(id, 32 + i * 64, 64)] : [])),
  ...side(12, 2, 13),
  ...side(756, 2, 13),
  ...side(272, 2, 7),
  ...side(272, 12, 13),
  ...side(528, 2, 2),
  ...side(528, 7, 13),
  ...row(12, (i) => put('wall_low', 32 + i * 64, 480)),
  put('stairs', 128, 66),
  put('gate', GATE.x - 32, 64),
  put('torch', 200, 66),
  put('torch', 700, 66),
  put('panel', 670, 66, { look: 'k_panel' }),
  // Room 1: nothing to fear.
  put('barrel_large', 54, 110),
  put('barrel_large', 60, 142),
  put('crates', 224, 300),
  put('crates_b', 186, 314),
  put('rubble', 120, 250),
  put('crates', 64, 380),
  // Room 2: a block in the middle, to go round.
  put('crates', 400, 206),
  put('barrel_large', 400, 236),
  put('crates_b', 400, 266),
  put('barrel_large', 400, 296),
  put('bucket', 350, 78),
  mark('ledge_books', 420, 66),
  put('barrel_lying', 208, 440),
  mark('ledge', 226, 66),
  put('rubble', 470, 268),
  put('barrel_large', 488, 440),
  // Room 3: the way to the last gear is narrow.
  put('crates', 556, 262),
  put('crates_b', 594, 262),
  put('barrel_large', 628, 262),
  put('crates', 664, 262),
  put('stool', 716, 150),
  mark('socks', 556, 66),
  put('rubble', 560, 340),
  put('barrel_lying', 572, 452),
  mark('gear_loose', 70, 430, { z: 1, values: { v_gear: '1' } }),
  mark('gear_loose', 326, 120, { z: 1, values: { v_gear: '2' } }),
  mark('gear_loose', 622, 430, { z: 1, values: { v_gear: '3' } }),
  mark('bun', 330, 440, { z: 1 }),
  put('dog', 128, 104, { look: 'k_dog_sit' }),
  put('juno', 128, 116, { look: 'k_juno_stand', facing: 90 }),
  mark('way', 128, 66, { values: { v_way_where: 'village', v_way_arrive: 'steps' } }),
  mark('way', GATE.x - 32, 66, { values: { v_way_where: 'room', v_way_arrive: 'door' } }),
  mark('marker', 128, 116, place('stairs')),
  mark('marker', 304, 336, place('room 2')),
  mark('marker', 562, 150, place('room 3')),
  mark('marker', 670, 104, place('panel')),
  mark('marker', GATE.x - 32, 116, place('gate')),
  mark('river_sound', 700, 80, { look: 'k_murmur' }),
  on('l_cellar_dark')('dark', 128, 100),
  light('murk', 340, 176, { values: { v_murk_number: 1 }, look: 'k_murk_drift' }),
  light('murk', 440, 404, {
    values: { v_murk_number: 2 },
    look: 'k_murk_drift',
    traits: { pathFollower: { settings: { path: 'h_across' } } },
  }),
  light('murk', 720, 250, {
    values: { v_murk_number: 3 },
    look: 'k_murk_drift',
    traits: { pathFollower: { settings: { path: 'h_lane' } } },
  }),
  light('dog_eyes', 128, 87, { opacity: 0 }),
  light('bubble', 0, 0, { visible: false }),
  ...display(
    'cellar',
    row(3, (i) => on('l_cellar_display')('heart', 400 + i * 28, 21, { values: { v_heart: i + 1 } })),
  ),
]
const [MURK, GLOW, DOG] = [any('t_murk'), any('t_glow'), any('t_dog')]
const scared = { who: MURK, name: 'Scared' }
const windup = { who: MURK, name: 'Windup' }
const dart = { who: MURK, name: 'Dart' }
const rest = { who: MURK, name: 'Rest' }
const safe = { who: JUNO, name: 'Safe' }
const isAwake = { value: of('v_awake', 't_murk') }
const gears = 'length([v_gears])'

const lantern = section('lantern', 'The lantern and the Murks', [
  comment(
    'lantern',
    'A Murk drifts along its path. It wakes when Juno comes near, and a swing of the lantern sends it off for a while.',
  ),
  rule(
    'cellar_zoom',
    'Close enough to be a little afraid.',
    [when('scene.starts')],
    [act('camera.zoom', { zoom: 120, seconds: 0 })],
  ),
  rule(
    'dark',
    'The dark goes where Juno goes, draws back when the lantern swings, and a little for every firefly.',
    [],
    [
      property('dark', 'x', '[t_juno.x]'),
      property('dark', 'y', '[t_juno.y] - 14'),
      property(
        'dark',
        'size',
        '100 + 4 * [v_flies] + 1.2 * sin([scene.time] * 500) + 0.9 * sin([scene.time] * 1330) + 110 * timeLeft("Busy", [t_juno])',
      ),
    ],
  ),
  rule(
    'lit_twice',
    'Light that touches one that is still small puts it out for good.',
    [
      when('copy.isTouching', { a: GLOW, b: MURK }),
      when('copy.timerIsRunning', scared),
      is(f('timeLeft("Scared", [t_murk])'), '<', 5.4),
    ],
    [
      set('out', f('[v_out] & [t_murk.v_murk_number]')),
      act('effect.burst', { preset: 'puff', at: MURK }),
      act('effect.burst', { preset: 'stars', at: MURK }),
      act('copy.remove', { who: MURK }),
      play(madeSound(pack, 'shriek'), 45),
      play(readySound(pack, 'pick-up'), 60),
      ...tell('Out like a candle. That one is gone for good.', 2.2),
    ],
    { ...each('t_murk'), ...once },
  ),
  rule(
    'out_already',
    'Those that have gone out stay out.',
    [
      when('scene.starts'),
      is(f('[t_murk.v_murk_number]'), '>', 0),
      is(f('contains([v_out], "" & [t_murk.v_murk_number])'), '=', true),
    ],
    [act('copy.remove', { who: MURK })],
  ),
  rule(
    'lit',
    'The light makes a Murk small and harmless, and off it goes. It grows back, and one can see how far it is.',
    [when('copy.isTouching', { a: GLOW, b: MURK }), not('copy.timerIsRunning', scared)],
    [
      act('copy.startTimer', { ...scared, seconds: 6 }),
      ...['Windup', 'Dart', 'Rest'].map((name) => act('copy.stopTimer', { who: MURK, name })),
      act('trait.on', { trait: 'chaser', who: MURK }),
      act('trait.set', { who: MURK, trait: 'chaser', setting: 'mode', to: 'away' }),
      act('trait.set', { who: MURK, trait: 'chaser', setting: 'speed', to: 150 }),
      show('murk_scared', 'murk'),
      act('juice.play', { who: MURK }, juice('hit', 2)),
      act('effect.burst', { preset: 'puff', at: MURK }),
      play(madeSound(pack, 'shriek'), 70),
      act('value.set', { ...isAwake, to: false }),
    ],
    {
      ...once,
      rules: [
        rule(
          'lit_first',
          'What to do about it, until one has gone out.',
          [number('out', '=', '')],
          tell('It shrinks! Once more, before it grows back.', 3),
        ),
      ],
    },
  ),
  rule(
    'lit_small',
    'Small at once, and larger every second: at its full size it is awake again.',
    [when('copy.timerIsRunning', scared)],
    [
      property(
        'murk',
        'size',
        '[t_murk.size] + 0.25 * (100 - 9 * timeLeft("Scared", [t_murk]) - [t_murk.size])',
      ),
    ],
  ),
  rule(
    'lit_home',
    'After a moment it drifts home, still small.',
    [when('copy.timerIsRunning', scared), is(f('timeLeft("Scared", [t_murk])'), '<', 5)],
    [act('trait.on', { trait: 'pathFollower', who: MURK })],
    once,
  ),
  rule(
    'lit_over',
    'And then it is itself again.',
    [when('copy.timerFinishes', scared)],
    [
      show('murk_drift', 'murk'),
      act('trait.set', { who: MURK, trait: 'chaser', setting: 'mode', to: 'towards' }),
      act('trait.set', { who: MURK, trait: 'chaser', setting: 'speed', to: 70 }),
    ],
  ),
  rule(
    'grow',
    'It grows back.',
    [not('copy.timerIsRunning', scared), is(f('[t_murk.size]'), '<', 100)],
    [property('murk', 'size', 'min(100, [t_murk.size] + 4)')],
  ),
  rule(
    'murk_wakes',
    'Juno comes near: it wakes, with a hop and a hiss, and follows. Once Juno knows, it is only a draught.',
    [
      when('copy.isNear', { a: MURK, distance: 118, b: JUNO }),
      ...[not('copy.timerIsRunning', scared), not('value.isYes', isAwake), chapter('<=', 4)],
      ...[is(f('[scene.time]'), '>', 1.2), is(f('[v_hearts]'), '>', 0)],
    ],
    [
      act('value.set', { ...isAwake, to: true }),
      act('trait.on', { trait: 'chaser', who: MURK }),
      act('copy.startTimer', { ...rest, seconds: 0.7 }),
      show('murk_awake', 'murk'),
      act('juice.play', { who: MURK }, juice('jump', 5)),
      play(madeSound(pack, 'notice'), 75),
    ],
    once,
  ),
  rule(
    'murk_windup',
    'Close to Juno it stops, shrinks and turns white. That is the moment to swing, or to step aside.',
    [
      ...[when('value.isYes', isAwake), when('copy.isNear', { a: MURK, distance: 56, b: JUNO })],
      ...[scared, windup, dart, rest].map((timer) => not('copy.timerIsRunning', timer)),
      ...[not('copy.timerIsRunning', safe), is(f('[v_hearts]'), '>', 0)],
    ],
    [
      act('copy.startTimer', { ...windup, seconds: 0.6 }),
      act('trait.off', { trait: 'chaser', who: MURK }),
      act('copy.stop', { who: MURK }),
      show('murk_windup', 'murk'),
      play(madeSound(pack, 'windup'), 80),
    ],
    once,
  ),
  rule(
    'murk_darts',
    'Then it darts at where Juno is.',
    [when('copy.timerFinishes', windup), not('copy.timerIsRunning', scared)],
    [
      act('copy.startTimer', { ...dart, seconds: 0.36 }),
      show('murk_dart', 'murk'),
      act('copy.launchTowards', { who: MURK, way: 'towards', target: JUNO, speed: 240 }),
      play(madeSound(pack, 'swing'), 60),
    ],
  ),
  rule(
    'murk_rests',
    'And has to catch its breath, hit or miss.',
    [when('copy.timerFinishes', dart), not('copy.timerIsRunning', scared)],
    [
      act('copy.startTimer', { ...rest, seconds: 1.3 }),
      show('murk_awake', 'murk'),
      act('copy.stop', { who: MURK }),
      act('trait.on', { trait: 'chaser', who: MURK }),
    ],
  ),
  rule(
    'lose_track',
    'Far enough away, it forgets.',
    [when('value.isYes', isAwake), not('copy.isNear', { a: MURK, distance: 190, b: JUNO })],
    [
      act('value.set', { ...isAwake, to: false }),
      act('trait.on', { trait: 'pathFollower', who: MURK }),
      show('murk_drift', 'murk'),
    ],
  ),
  rule('no_hurry', 'With no Murk awake, Juno walks.', [], [set('hurry', false)]),
  rule('hurry', 'With one awake, Juno runs.', [when('value.isYes', isAwake)], [set('hurry', true)]),
  rule(
    'how',
    'Until Juno has swung at a Murk, somebody has to say how.',
    [when('value.isYes', isAwake), number('gears', '=', '')],
    tell('Swing the lantern! X, or tap the Murk.', 3),
    once,
  ),
])

const hearts = section('hearts', 'Hearts', [
  rule(
    'ouch',
    'A Murk that darts into Juno costs a Heart.',
    [
      when('copy.isTouching', { a: JUNO, b: MURK }),
      ...[when('copy.timerIsRunning', dart), not('copy.timerIsRunning', scared)],
      ...[not('copy.timerIsRunning', safe), is(f('[v_hearts]'), '>', 0)],
    ],
    [
      act('value.take', { value: { value: 'v_hearts' }, amount: 1 }),
      act('copy.startTimer', { ...safe, seconds: 1.6 }),
      act('juice.play', { who: JUNO }, juice('hit', 4)),
      act('copy.launchTowards', { who: JUNO, way: 'away', target: MURK, speed: 330 }),
      play(readySound(pack, 'hit')),
    ],
    once,
  ),
  rule(
    'safe',
    'For a moment nothing can touch Juno.',
    [when('copy.timerIsRunning', safe)],
    [property('juno', 'opacity', '60 + 30 * sin([scene.time] * 900)')],
  ),
  rule(
    'not_safe',
    'Then all is as before.',
    [not('copy.timerIsRunning', safe)],
    [property('juno', 'opacity', 100)],
  ),
  rule(
    'hearts_shown',
    'Lost Hearts are pale and small.',
    [],
    [
      property('heart', 'opacity', 'if([t_heart.v_heart] <= [v_hearts], 100, 25)'),
      property('heart', 'size', 'if([t_heart.v_heart] <= [v_hearts], 100, 70)'),
    ],
  ),
  rule(
    'bun',
    'A bun mends one Heart.',
    [when('copy.isTouching', { a: JUNO, b: any('t_bun') }), is(f('[v_hearts]'), '<', 3)],
    [
      act('value.add', { value: { value: 'v_hearts' }, amount: 1 }),
      act('copy.remove', { who: any('t_bun') }, juice('pickup', 3)),
      play(pack.sound('bun-munch-1')),
      ...tell('A bun. Slightly dusty. One heart better.', 2.2),
    ],
    once,
  ),
  rule(
    'lost',
    'No Hearts left: back to the door of this room. What Juno has found stays found.',
    [is(f('[v_hearts]'), '<=', 0)],
    [
      ...tell('The dark is only dark. Up you get.', 5),
      act('timer.start', { name: 'Stay', seconds: 3 }),
      act('timer.start', { name: 'Again', seconds: 1.5 }),
      play(readySound(pack, 'lose'), 60),
    ],
    once,
  ),
  rule(
    'again',
    'Up again.',
    [when('timer.finishes', { name: 'Again' })],
    [act('value.set', { value: { value: 'v_hearts' }, to: 3 }), set('fell', true), act('scene.restart')],
  ),
  rule(
    'better',
    'And why the Hearts are back.',
    [when('scene.starts'), yes('fell')],
    [
      set('fell', false),
      ...tell('Crust licks your hand. Better already.', 3),
      act('juice.play', { who: any('t_heart') }, juice('pickup', 4)),
      play(madeSound(pack, 'bark'), 50),
    ],
  ),
])

const gearRules = section('gears', 'Gears and the gate', [
  rule(
    'gears_found',
    'Gears that Juno has found are not found twice.',
    [when('scene.starts'), is(f('contains([v_gears], [t_gear_loose.v_gear])'), '=', true)],
    [
      act('trait.off', { trait: 'fades', who: any('t_gear_loose') }),
      act('copy.remove', { who: any('t_gear_loose') }),
    ],
  ),
  rule(
    'gear',
    'Walk over a gear to pick it up.',
    [when('copy.touches', { a: JUNO, b: any('t_gear_loose') })],
    [
      set('gears', f('[v_gears] & [t_gear_loose.v_gear]')),
      act('copy.remove', { who: any('t_gear_loose') }, juice('pickup', 4)),
      play(readySound(pack, 'pick-up')),
      play(pack.sound('clunk-1'), 40),
    ],
    {
      ...each('t_gear_loose'),
      rules: [
        rule(
          'third_gear',
          'Whoever has all three has the attention of the dark.',
          [is(f(gears), '=', 3)],
          [
            act('copy.createAt', { thing: 't_murk', x: 560, y: 300, layer: 'l_cellar_light' }),
            act('copy.createAt', { thing: 't_murk', x: 640, y: 210, layer: 'l_cellar_light' }),
            play(madeSound(pack, 'notice')),
            act('camera.shake', { strength: 2, seconds: 0.5 }),
            ...tell('The dark noticed that.', 2.5),
          ],
        ),
      ],
    },
  ),
  rule(
    'goal_follow',
    'What Juno is after: first Crust.',
    [chapter('=', 3), number('gears', '=', '')],
    [set('goal', 'Follow Crust.')],
    once,
  ),
  rule(
    'goal_gears',
    'And then gears.',
    [chapter('=', 3), number('gears', '!=', '')],
    [set('goal', f(`"Gate gears: " & ${gears} & " of 3"`))],
  ),
  rule(
    'panel_few',
    'Not enough gears.',
    [called('panel'), chapter('=', 3), is(f(gears), '<', 3)],
    [
      act('speech.say', {
        who: any('t_panel'),
        text: 'Three pegs, and nothing on them. Somebody has let this go.',
        freeze: 'sceneWaits',
      }),
      set('goal', f(`"Gate gears: " & ${gears} & " of 3"`)),
    ],
  ),
  rule(
    'panel_all',
    'Three gears: a closer look.',
    [called('panel'), chapter('=', 3), is(f(gears), '>=', 3)],
    go('board', 'panel'),
  ),
  rule(
    'panel_done',
    'It works again.',
    [called('panel'), chapter('>=', 4)],
    [
      act('speech.say', {
        who: any('t_panel'),
        text: 'It turns as if it had been waiting for somebody.',
        freeze: 'sceneWaits',
      }),
    ],
  ),
  rule(
    'gate_open',
    'The gate is up. If it has just been mended, it is seen to rise.',
    [when('scene.starts'), chapter('>=', 4)],
    [show('gate_open', 'gate')],
    {
      rules: [
        rule(
          'gate_rises',
          'Seen to rise.',
          [number('arrive', '=', 'panel')],
          [
            show('gate_opening', 'gate'),
            play(pack.sound('gate-grind-1')),
            act('camera.shake', { strength: 2, seconds: 0.6 }),
          ],
        ),
      ],
    },
  ),
  rule(
    'gate_up',
    'And then it is open.',
    [when('look.finishes', { who: any('t_gate'), look: 'k_gate_opening' })],
    [show('gate_open', 'gate')],
  ),
])

const cellarDog = section('cellar_dog', 'Crust knows the way', [
  rule(
    'dog_leads',
    'The first time, Crust runs ahead to the gate.',
    [when('scene.starts'), chapter('=', 3), number('arrive', '=', 'stairs'), number('gears', '=', '')],
    [
      act('trait.set', { who: DOG, trait: 'pathFollower', setting: 'path', to: 'h_lead' }),
      act('trait.on', { trait: 'pathFollower', who: DOG }),
      play(madeSound(pack, 'bark'), 50),
    ],
  ),
  {
    ...rule(
      'dog_beside',
      'Later on, Crust is with Juno.',
      [when('scene.starts'), chapter('=', 3)],
      [act('copy.moveToCopy', { who: DOG, target: JUNO, ahead: 22 })],
    ),
    otherwise: true,
  },
  rule(
    'dog_along',
    'Once Juno has come to the gate, Crust comes along.',
    [
      chapter('=', 3),
      not('trait.isOn', { trait: 'pathFollower', who: DOG }),
      when('copy.isNear', { a: DOG, distance: 60, b: JUNO }),
      is(f('[scene.time]'), '>', 0.2),
    ],
    [act('value.set', { value: of('v_along', 't_dog'), to: true })],
    once,
  ),
  ...trail('dog', 'Crust', () => [chapter('=', 3), when('value.isYes', { value: of('v_along', 't_dog') })]),
  rule(
    'dog_trots',
    'Crust runs to keep up,',
    [chapter('=', 3), when('value.isYes', { value: of('v_along', 't_dog') }), is(f(lag('dog')), '>', 3)],
    [show('dog_run', 'dog')],
  ),
  rule(
    'dog_rests',
    'and sits down whenever Juno stops.',
    [chapter('=', 3), when('value.isYes', { value: of('v_along', 't_dog') }), is(f(lag('dog')), '<=', 3)],
    [show('dog_sit', 'dog')],
  ),
  rule(
    'dog_warns',
    'Crust does not care for Murks.',
    [when('value.isYes', isAwake), when('copy.isNear', { a: DOG, distance: 160, b: JUNO })],
    [play(madeSound(pack, 'bark'), 35)],
    once,
  ),
  rule(
    'dog_in',
    'With the gate open, Crust is through it at once.',
    [when('scene.starts'), chapter('=', 4), number('arrive', '=', 'panel')],
    [
      act('copy.moveTo', { who: DOG, x: GATE.x - 66, y: 92 }),
      act('trait.set', { who: DOG, trait: 'pathFollower', setting: 'path', to: 'h_in' }),
      act('timer.start', { name: 'Crust', seconds: 1.1 }),
    ],
  ),
  rule(
    'dog_in_go',
    'As soon as it is high enough.',
    [when('timer.finishes', { name: 'Crust' })],
    [act('trait.on', { trait: 'pathFollower', who: DOG }), play(madeSound(pack, 'bark'), 50)],
  ),
  rule(
    'dog_inside',
    'Later on, Crust is with Ansel.',
    [when('scene.starts'), chapter('>=', 4), number('arrive', '!=', 'panel')],
    [act('copy.remove', { who: DOG })],
  ),
  rule(
    'dog_running',
    'Running.',
    [when('trait.isOn', { trait: 'pathFollower', who: DOG })],
    [show('dog_run', 'dog')],
  ),
  rule(
    'dog_too_far',
    'Crust does not run out of the light, but sits down at its edge',
    [
      chapter('=', 3),
      when('trait.isOn', { trait: 'pathFollower', who: DOG }),
      not('copy.isNear', { a: DOG, distance: 118, b: JUNO }),
    ],
    [act('trait.set', { who: DOG, trait: 'pathFollower', setting: 'speed', to: 0 }), show('dog_sit', 'dog')],
  ),
  rule(
    'dog_goes_on',
    'until Juno comes.',
    [chapter('=', 3), when('copy.isNear', { a: DOG, distance: 74, b: JUNO })],
    [act('trait.set', { who: DOG, trait: 'pathFollower', setting: 'speed', to: 150 })],
    once,
  ),
  rule('dog_unseen', 'Beside Juno one sees all of Crust.', [], [property('dog_eyes', 'opacity', 0)]),
  rule(
    'dog_eyes',
    'Out in the dark one sees two eyes, which blink.',
    [not('copy.isNear', { a: DOG, distance: 122, b: JUNO }), is(f('mod([scene.time], 3.1)'), '>', 0.14)],
    [
      property('dog_eyes', 'opacity', 100),
      property('dog_eyes', 'x', '[t_dog.x]'),
      property('dog_eyes', 'y', '[t_dog.y] - 17'),
    ],
  ),
  rule(
    'dog_at_gate',
    'There. Sit, and look at the gate.',
    [when('pathFollower.reachesEnd', { who: DOG })],
    [act('trait.off', { trait: 'pathFollower', who: DOG }), show('dog_sit', 'dog')],
    {
      rules: [
        rule(
          'dog_through',
          'Or gone, if it is open.',
          [chapter('>=', 4)],
          [act('copy.remove', { who: DOG })],
        ),
      ],
    },
  ),
])

const wayOut = section('cellar_ways', 'Rooms and ways', [
  rule(
    'checkpoint',
    'Where Juno gets up again: at the door of the room.',
    [chapter('=', 3), not('timer.isRunning', leaving), is(f('[scene.time]'), '>', 0.1)],
    [set('arrive', f('if([t_juno.x] > 540, "room 3", if([t_juno.x] > 284, "room 2", "stairs"))'))],
  ),
  rule(
    'cellar_leave',
    'Up the stairs, or through the gate.',
    [
      when('copy.isTouching', { a: JUNO, b: any('t_way') }),
      ...[
        stepsIn(),
        quiet(),
        not('timer.isRunning', leaving),
        is(f('[scene.time]'), '>', 0.3),
        is(f('[v_hearts]'), '>', 0),
      ],
      either([number('chapter', '>=', 4)], [is(f('[t_way.v_way_where]'), '=', 'village')]),
    ],
    [
      set('where', f('[t_way.v_way_where]')),
      set('arrive', f('[t_way.v_way_arrive]')),
      act('timer.start', { ...leaving, seconds: 0.35 }),
      play(madeSound(pack, 'step'), 60),
    ],
    once,
  ),
  ...tune('cellar', 'cellar'),
  rule(
    'eighth',
    'Bram did say.',
    [when('scene.starts'), chapter('=', 3), number('gears', '=', ''), number('arrive', '=', 'stairs')],
    [act('timer.start', { name: 'Stair', seconds: 0.45 })],
  ),
  rule(
    'eighth_stair',
    'It was the eighth.',
    [when('timer.finishes', { name: 'Stair' })],
    [
      act('juice.play', { who: JUNO }, juice('hit', 3)),
      play(readySound(pack, 'land')),
      ...tell('That was the eighth stair.', 1.6),
    ],
  ),
  rule(
    'cellar_murmur',
    'The river, through one wall.',
    [is(f('[t_juno.x]'), '<', 284)],
    [show('murmur', 'river_sound')],
  ),
  rule('cellar_rush', 'And closer.', [is(f('[t_juno.x]'), '>=', 284)], [show('rush', 'river_sound')]),
])

export const cellar: Scene = {
  ...flat('s_cellar', 'The Undercroft', 768, 480),
  cameraStart: { x: 320, y: 180 },
  useSharedRules: true,
  layers: [
    layer('l_cellar_floor', 'Floor'),
    layer('l_cellar', 'Cellar'),
    layer('l_cellar_dark', 'Dark'),
    layer('l_cellar_light', 'Light'),
    ...displayLayers('cellar'),
  ],
  copies: copies('cellar', cellarList),
  rules: { items: [lantern, hearts, gearRules, cellarDog, wayOut] },
}

// ---- The board of gears
const at = on('l_board')
/** How far down the gears lie. */
const TRAY = 298
const PEGS = { y: 138, driver: 182, small: 242, large: 314, middle: 398, lifter: 458 }
/** A gear is over the peg that is nearest to it, from a generous distance. */
const overPeg = () => [
  when('copy.isNear', { a: any('g_gears'), distance: 76, b: any('t_peg') }),
  is(f('abs([g_gears.x] - [t_peg.x])'), '<=', 38),
]
const hint = (id: string, text: string, tests: Parameters<typeof rule>[2]) =>
  rule(`board_says_${id}`, `The line above the board: ${id}.`, tests, [
    act('text.set', { who: any('t_line'), text }),
  ])
const GEARS = any('g_gears')
const held = () => when('draggable.isHeld', { who: GEARS })
const taken = () => is(f('[g_gears.v_taken]'), '=', 1)
const putDown = () => when('value.isYes', { value: of('v_put', 'g_gears') })
const away = () => is(f(`distance([g_gears.x], [g_gears.y], [g_gears.v_home], ${TRAY})`), '>=', 9)
const atHome = () => is(f(`distance([g_gears.x], [g_gears.y], [g_gears.v_home], ${TRAY})`), '<', 9)
const SPOT = `if([g_gears.v_spot] = 1, ${PEGS.small}, if([g_gears.v_spot] = 2, ${PEGS.large}, ${PEGS.middle}))`
const boardRules = section('board', 'Three gears on three pegs', [
  comment(
    'board',
    'The gear on the left always turns. Whatever is joined to it turns too, and that is all the help there is.',
  ),
  ...tune('board', 'cellar'),
  rule(
    'board_turn',
    'The iron gear goes round for ever.',
    [],
    [property('driver', 'angle', '15 + 60 * [scene.time]')],
  ),
  hint('idle', 'Press a gear, then a peg. Or arrows and Space.', []),
  hint('wrong', 'It does not turn there. Try another peg.', [when('timer.isRunning', { name: 'Wrong' })]),
  hint('taken', 'Now press a peg.', [taken()]),
  hint('hand', 'Let go over a peg.', [held(), when('pointer.held')]),
  hint('keys', 'Arrows choose a peg. Space puts it there.', [held(), not('pointer.held')]),
  hint('done', '', [is(f('total([g_gears.v_fits])'), '=', 6)]),
  comment('board_hands', 'With keys, a gear that is taken goes from peg to peg.'),
  rule(
    'key_takes',
    'It starts at the first peg that is free.',
    [when('draggable.isPickedUp', { who: GEARS }), not('pointer.held')],
    [
      act('value.set', {
        value: of('v_spot', 'g_gears'),
        to: f('if([t_gear_small.v_fits] = 0, 1, if([t_gear_large.v_fits] = 0, 2, 3))'),
      }),
    ],
  ),
  ...(
    [
      ['right', 1],
      ['left', -1],
    ] as const
  ).map(([way, by]) =>
    rule(
      `key_${way}`,
      'An arrow, and it goes to the next peg.',
      [held(), not('pointer.held'), when('input.pressed', { control: `i_${way}` })],
      [
        act('value.set', {
          value: of('v_spot', 'g_gears'),
          to: f(`clamp([g_gears.v_spot] + ${by}, 1, 3)`),
        }),
      ],
    ),
  ),
  rule(
    'key_moves',
    'There it hovers, a little above.',
    [held(), not('pointer.held')],
    [
      act('copy.setProperty', {
        who: GEARS,
        property: 'x',
        to: f(`[g_gears.x] + 0.35 * (${SPOT} - [g_gears.x])`),
      }),
      act('copy.setProperty', {
        who: GEARS,
        property: 'y',
        to: f(`[g_gears.y] + 0.35 * (${PEGS.y - 22} - [g_gears.y])`),
      }),
    ],
  ),
  rule(
    'by_hand',
    'By hand,',
    [held(), when('pointer.held')],
    [act('value.set', { value: of('v_hand', 'g_gears'), to: true })],
  ),
  rule(
    'by_keys',
    'or by keys.',
    [held(), not('pointer.held')],
    [act('value.set', { value: of('v_hand', 'g_gears'), to: false })],
  ),
  comment('board_puts', 'Put says that a gear is being put down in this very step, by whatever hand.'),
  rule(
    'key_puts',
    'Space puts it down.',
    [when('draggable.isDropped', { who: GEARS }), not('value.isYes', { value: of('v_hand', 'g_gears') })],
    [
      act('copy.setProperty', { who: GEARS, property: 'x', to: f(SPOT) }),
      act('value.set', { value: of('v_put', 'g_gears'), to: true }),
    ],
  ),
  rule(
    'hand_puts',
    'So does letting go of it.',
    [
      when('draggable.isDropped', { who: GEARS }),
      when('value.isYes', { value: of('v_hand', 'g_gears') }),
      away(),
    ],
    [act('value.set', { value: of('v_put', 'g_gears'), to: true })],
  ),
  rule(
    'press_puts',
    'And so does a press somewhere else, once it has been taken with a press.',
    [when('pointer.pressed'), taken(), when('pointer.isOverNone', { who: GEARS })],
    [
      act('copy.moveTo', { who: GEARS, x: f('[pointer.x]'), y: f('[pointer.y]') }),
      act('value.set', { value: of('v_taken', 'g_gears'), to: 0 }),
      act('value.set', { value: of('v_put', 'g_gears'), to: true }),
    ],
  ),
  rule(
    'press_other',
    'Another gear can be taken instead.',
    [when('pointer.pressed'), when('pointer.isOver', { who: GEARS })],
    ['small', 'middle', 'large'].map((id) =>
      act('value.set', { value: of('v_taken', `t_gear_${id}`), to: 0 }),
    ),
  ),
  rule(
    'press_takes',
    'A press that does not move it takes it, and it is lifted a little.',
    [
      when('draggable.isDropped', { who: GEARS }),
      when('value.isYes', { value: of('v_hand', 'g_gears') }),
      atHome(),
    ],
    [act('value.set', { value: of('v_taken', 'g_gears'), to: 1 }), play(readySound(pack, 'click'))],
  ),
  rule(
    'gear_flat',
    'A gear lies flat,',
    [],
    [act('copy.setProperty', { who: GEARS, property: 'size', to: 100 })],
  ),
  rule(
    'gear_lifted',
    'unless it has been taken.',
    [taken()],
    [act('copy.setProperty', { who: GEARS, property: 'size', to: f('112 + 4 * sin([scene.time] * 400)') })],
  ),
  rule('peg_calm', 'A peg is small,', [], [property('peg', 'size', 100)]),
  rule(
    'peg_waits',
    'larger while a gear has been taken,',
    [is(f('total([g_gears.v_taken])'), '>', 0)],
    [property('peg', 'size', '150 + 20 * sin([scene.time] * 400)')],
  ),
  rule(
    'peg_ready',
    'and largest while the gear in hand would go on it.',
    [held(), ...overPeg()],
    [property('peg', 'size', '190 + 25 * sin([scene.time] * 500)')],
  ),
  rule(
    'fit',
    'A gear put down near the peg it belongs to goes on it, and stays.',
    [putDown(), ...overPeg(), is(f('[g_gears.v_size]'), '=', f('[t_peg.v_peg_size]'))],
    [
      act('copy.moveToCopy', { who: any('g_gears'), target: any('t_peg') }),
      act('value.set', { value: of('v_fits', 'g_gears'), to: f('[t_peg.v_peg_place]') }),
      act('trait.off', { trait: 'draggable', who: any('g_gears') }),
      act('juice.play', { who: any('g_gears') }, juice('pickup', 2)),
      play(pack.sound('clunk-1')),
    ],
    once,
  ),
  rule(
    'unfit',
    'On the wrong peg it does not mesh, and slides back.',
    [putDown(), is(f('[g_gears.v_fits]'), '=', 0), ...overPeg()],
    [
      act('timer.start', { name: 'Wrong', seconds: 2.4 }),
      act('juice.play', { who: any('g_gears') }, juice('hit', 2)),
      play(pack.sound('scrape-1')),
    ],
    once,
  ),
  rule(
    'elsewhere',
    'Dropped anywhere else, it goes back to the tray.',
    [putDown(), is(f('[g_gears.v_fits]'), '=', 0)],
    [act('copy.sendHome', { who: any('g_gears') }), play(readySound(pack, 'click'), 60)],
    once,
  ),
  rule(
    'put_over',
    'And that was that.',
    [putDown()],
    [act('value.set', { value: of('v_put', 'g_gears'), to: false })],
  ),
  rule(
    'mesh_small',
    'The first gear turns as soon as it is there.',
    [is(f('[t_gear_small.v_fits]'), '=', 1)],
    [property('gear_small', 'angle', '-90 * [scene.time]')],
  ),
  rule(
    'mesh_large',
    'The second, once the first turns.',
    [is(f('[t_gear_small.v_fits]'), '=', 1), is(f('[t_gear_large.v_fits]'), '=', 2)],
    [property('gear_large', 'angle', '45 * [scene.time]')],
  ),
  rule(
    'mesh_middle',
    'The third, once all do.',
    [is(f('total([g_gears.v_fits])'), '=', 6)],
    [
      property('gear_middle', 'angle', '-60 * [scene.time]'),
      property('lifter', 'angle', '22.5 + 90 * [scene.time]'),
      property('puzzle_gate', 'y', 'max(74, [t_puzzle_gate.y] - 0.7)'),
    ],
  ),
  rule(
    'board_done',
    'All three turn, and the gate goes up.',
    [is(f('total([g_gears.v_fits])'), '=', 6)],
    [play(pack.sound('gate-grind-1')), act('timer.start', { name: 'Open', seconds: 2.2 })],
    once,
  ),
  rule(
    'board_leave',
    'Back to the gate itself.',
    [when('timer.finishes', { name: 'Open' })],
    [set('chapter', 4), ...go('cellar', 'panel')],
  ),
])
const gear = (id: string, x: number) => at(`gear_${id}`, x, TRAY, { values: { v_home: x } })
export const sluiceBoard: Scene = {
  ...flat('s_board', 'Board of gears', 640, 360),
  useSharedRules: true,
  layers: [layer('l_board', 'Board'), ...displayLayers('board')],
  copies: copies('board', [
    at('puzzle_board', 0, 0),
    at('puzzle_gate', 552, 170),
    at('peg', PEGS.small, PEGS.y, { values: { v_peg_size: 1, v_peg_place: 1 } }),
    at('peg', PEGS.large, PEGS.y, { values: { v_peg_size: 3, v_peg_place: 2 } }),
    at('peg', PEGS.middle, PEGS.y, { values: { v_peg_size: 2, v_peg_place: 3 } }),
    at('driver', PEGS.driver, PEGS.y, { angle: 15 }),
    at('lifter', PEGS.lifter, PEGS.y, { angle: 22.5 }),
    gear('middle', 180),
    gear('large', 320),
    gear('small', 456),
    at('line', 296, 17, { size: 120 }),
    on('l_board_curtain')('curtain', 320, 180),
  ]),
  rules: { items: [boardRules] },
}

// ---- Ansel's room: ten squares by eight, in the middle of the dark
const stand = standing('l_room')
const floor = on('l_room_floor')
const WHEEL = { x: 352, y: 158 }
const LEANS = { x: 312, y: 162 }
/** The way up into Bram’s flour, for whoever has read the rota. */
const LADDER = 319
const roomList = [
  floor('floor_room', 160, 96),
  ...row(5, (i) => stand(i === 1 ? 'wall_arched' : i === 4 ? 'wall_cracked' : 'wall', 192 + i * 64, 116)),
  ...row(6, (i) => [stand('wall_side', 164, 148 + i * 32), stand('wall_side', 476, 148 + i * 32)]).flat(),
  ...[192, 256, 384, 448].map((x) => stand('wall_low', x, 324)),
  stand('sluice', 392, 124),
  stand('wheel', WHEEL.x, WHEEL.y),
  stand('bed', 196, 200),
  stand('shelf', 270, 118),
  stand('table_small', 442, 240),
  stand('candle', 434, 222, { z: 241 }),
  stand('stool', 414, 250),
  stand('rota', 226, 118, { look: 'k_rota', z: 119 }),
  stand('ansel', LEANS.x, LEANS.y, { look: 'k_ansel_lean' }),
  stand('dog', 266, 206, { look: 'k_dog_sit', facing: 90 }),
  stand('loaf', 448, 226, { z: 242, visible: false }),
  stand('juno', 320, 296, { look: 'k_juno_stand', facing: 270 }),
  floor('way', 320, 334, { values: { v_way_where: 'cellar', v_way_arrive: 'gate' } }),
  stand('ladder', LADDER, 117),
  floor('way', LADDER, 116, { values: { v_way_where: 'village', v_way_arrive: 'bin' } }),
  floor('marker', 320, 292, place('door')),
  floor('marker', 320, 210, place('wheel')),
  floor('river_sound', 392, 110, { look: 'k_roar' }),
  floor('chimney', 392, 112),
  on('l_room_dark')('dark', 340, 176, { size: 128 }),
  on('l_room_light')('lamp_light', 436, 224, { size: 60 }),
  on('l_room_light')('lamp_light', 340, 140, { size: 110, opacity: 70 }),
  ...['ansel_hopeful', 'ansel_gentle'].map((id) => floor(id, 0, 0, { visible: false })),
  on('l_room_light')('bubble', 0, 0, { visible: false }),
  ...display('room'),
]
const roomRules = section('room', 'The room behind the wheel', [
  rule(
    'closer',
    'The camera comes closer.',
    [when('scene.starts')],
    [act('camera.zoom', { zoom: 135, seconds: 0 })],
  ),
  rule(
    'drip',
    'Water comes through the joints.',
    [when('time.every', { seconds: 0.7 })],
    [act('effect.burst', { preset: 'drip', at: any('t_chimney') })],
  ),
  rule(
    'slip',
    'Now and then the wheel slips, and Ansel pushes it back.',
    [when('time.every', { seconds: 7 }), number('ending', '!=', 1)],
    [
      act('camera.shake', { strength: 2, seconds: 0.4 }),
      act('juice.play', { who: any('t_ansel') }, juice('hit', 1)),
      play(madeSound(pack, 'groan'), 60),
    ],
  ),
  rule(
    'loaf_there',
    'The loaf lies on the table once Ansel has it.',
    [yes('coin')],
    [act('copy.show', { who: any('t_loaf') })],
  ),
  ...tune('room', 'cellar'),
  rule(
    'room_leave',
    'Back to the gate, or, once Ansel has spoken of it, up the ladder.',
    [
      when('copy.isTouching', { a: JUNO, b: any('t_way') }),
      either([chapter('=', 5)], [is(f('[t_way.v_way_where]'), '=', 'cellar')]),
      ...[stepsIn(), quiet(), not('timer.isRunning', leaving), number('ending', '!=', 1)],
    ],
    [
      set('where', f('[t_way.v_way_where]')),
      set('arrive', f('[t_way.v_way_arrive]')),
      act('timer.start', { ...leaving, seconds: 0.35 }),
      play(madeSound(pack, 'step'), 60),
    ],
    once,
  ),
  comment('take', 'The first ending: Juno takes the wheel.'),
  rule(
    'taken',
    'And the night goes by.',
    [when('speech.finishes'), number('ending', '=', 1)],
    go('morning', ''),
  ),
  rule(
    'take',
    'Hand over hand.',
    [answered('Sure', 1)],
    [
      set('ending', 1),
      act('timer.start', { name: 'Stay', seconds: 60 }),
      act('copy.moveTo', { who: JUNO, x: LEANS.x, y: LEANS.y }),
      act('copy.moveTo', { who: any('t_ansel'), x: LEANS.x - 36, y: LEANS.y + 14 }),
      show('ansel_stand', 'ansel'),
      act('copy.turn', { who: any('t_ansel'), direction: 0 }),
      act('camera.shake', { strength: 4, seconds: 0.5 }),
      play(madeSound(pack, 'groan')),
      say('ansel', '…Oh. There they are. My hands.'),
      say('ansel', "It sings a bit, around four. Don't sing back."),
    ],
  ),
  rule(
    'leans',
    'Juno leans on it.',
    [number('ending', '=', 1), chapter('=', 5)],
    [show('juno_lean', 'juno')],
  ),
])
export const room: Scene = {
  ...flat('s_room', 'Ansel’s room', 640, 360),
  useSharedRules: true,
  layers: [
    layer('l_room_floor', 'Floor'),
    layer('l_room', 'Room'),
    layer('l_room_dark', 'Dark'),
    layer('l_room_light', 'Light'),
    ...displayLayers('room'),
  ],
  copies: copies('room', roomList),
  rules: { items: [anselTalk, roomRules] },
}

export const cellarPaths: Path[] = [
  { id: 'h_round', name: 'Round the barrels', points: points([0, 0], [118, 0], [118, 150], [0, 150]) },
  { id: 'h_across', name: 'Across', points: points([0, 0], [40, 0], [-60, 0]) },
  { id: 'h_lane', name: 'Up and down the lane', points: points([0, 0], [0, 110]) },
  {
    id: 'h_lead',
    name: 'Crust leads the way',
    points: points([0, 0], [6, 226], [200, 238], [232, 200], [338, 210], [342, 44], [420, 44], [446, -12]),
  },
  { id: 'h_in', name: 'In at the gate', points: points([0, 0], [34, 6], [34, -40]) },
]
