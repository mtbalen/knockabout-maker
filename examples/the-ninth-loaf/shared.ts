// The rules that hold in every scene where somebody plays: coming and going, whom Juno talks to, how Juno walks.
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
  rule,
  section,
  value,
  when,
} from '../shared/parts.ts'
import { readySound } from '../shared/ready-sounds.ts'
import { madeSound } from './sounds.ts'
import { chapter, number, set, yes } from './story.ts'
import { pack } from './things.ts'

export const JUNO = any('t_juno')
export const TALKERS = any('g_talkers')
export const play = (sound: string, volume = 100) => act('sound.play', { sound, volume })
export const show = (look: string, thing: string) =>
  act('look.show', { look: `k_${look}`, who: any(`t_${thing}`) })
export const leaving = { name: 'Leaving' }
/** Down comes the curtain, and then the rule for that place takes over. */
export const go = (where: string, arrive: string | { f: string }) => [
  set('where', where),
  set('arrive', arrive),
  act('timer.start', { ...leaving, seconds: 0.35 }),
]
export const fromNewPress = () => not('value.isYes', { value: value('v_same_press') })
/** Juno may step through a way: by a press made here, and not one that is left over from the last place. */
export const stepsIn = () => when('value.isYes', { value: value('v_steps_in') })
export const quiet = () => not('speech.isOpen')
/** Nobody speaks, and nothing is happening that Juno has to wait for. */
const free = () => [quiet(), not('timer.isRunning', leaving), not('timer.isRunning', { name: 'Stay' })]
/** Something written across the top, for so many seconds. */
export const tell = (text: string | { f: string }, seconds: number) => [
  act('text.set', { who: any('t_message'), text }),
  act('copy.show', { who: any('t_message') }),
  act('timer.start', { name: 'Message', seconds }),
]
const [MURK, GLOW, FLY] = [any('t_murk'), any('t_glow'), any('t_firefly')]
const swing = () => [
  show('juno_swing', 'juno'),
  act('copy.startTimer', { who: JUNO, name: 'Busy', seconds: 0.3 }),
  act('copy.create', { thing: 't_glow', at: JUNO, ahead: 26, dy: -6 }),
  play(madeSound(pack, 'swing'), 80),
]
const canSwing = () => [
  ...free(),
  not('copy.timerIsRunning', { who: JUNO, name: 'Busy' }),
  is(f('[v_hearts]'), '>', 0),
]
export const property = (thing: string, name: string, to: number | string) =>
  act('copy.setProperty', { who: any(`t_${thing}`), property: name, to: typeof to === 'string' ? f(to) : to })

export const curtain = (scene: string) => [
  rule(
    `${scene}_curtain_down`,
    'The curtain comes down while Juno leaves.',
    [when('timer.isRunning', leaving)],
    [property('curtain', 'opacity', '100 - 300 * timeLeft("Leaving")')],
  ),
  {
    ...rule(
      `${scene}_curtain_up`,
      'And it goes up when a scene starts.',
      [is(f('[t_curtain.opacity]'), '>', 0)],
      [property('curtain', 'opacity', '100 - 220 * [scene.time]')],
    ),
    otherwise: true,
  },
]
/** How far somebody is from the place where they want to be. */
export const lag = (who: string) => `distance([t_${who}.x], [t_${who}.y], [t_${who}.v_x4], [t_${who}.v_y4])`
const FOOTSTEPS = [1, 2, 3, 4] as const
/** Somebody goes exactly where Juno has gone, four steps behind, so nothing that Juno got round can hold them up. */
export const trail = (who: string, name: string, tests: () => Parameters<typeof rule>[2]) => [
  rule(
    `${who}_joins`,
    'From here to Juno is the first bit of the way.',
    [...tests(), not('value.isYes', { value: of('v_joined', `t_${who}`) })],
    [
      act('value.set', { value: of('v_joined', `t_${who}`), to: true }),
      ...FOOTSTEPS.flatMap((n) =>
        (['x', 'y'] as const).map((axis) =>
          act('value.set', {
            value: of(`v_${axis}${n}`, `t_${who}`),
            to: f(`[t_juno.${axis}] + ([t_${who}.${axis}] - [t_juno.${axis}]) * ${n} / ${FOOTSTEPS.length}`),
          }),
        ),
      ),
    ],
  ),
  rule(
    `${who}_remembers`,
    `${name} goes exactly where Juno has gone, so nothing that Juno got round is in the way.`,
    [...tests(), is(f(`distance([t_juno.x], [t_juno.y], [t_${who}.v_x1], [t_${who}.v_y1])`), '>=', 9)],
    [...FOOTSTEPS].reverse().flatMap((n) =>
      (['x', 'y'] as const).map((axis) =>
        act('value.set', {
          value: of(`v_${axis}${n}`, `t_${who}`),
          to: f(n === 1 ? `[t_juno.${axis}]` : `[t_${who}.v_${axis}${n - 1}]`),
        }),
      ),
    ),
  ),
  rule(
    `${who}_follows`,
    'Four steps behind.',
    [...tests(), quiet(), not('timer.isRunning', leaving)],
    [
      property(who, 'x', `[t_${who}.x] + 0.14 * ([t_${who}.v_x4] - [t_${who}.x])`),
      property(who, 'y', `[t_${who}.y] + 0.14 * ([t_${who}.v_y4] - [t_${who}.y])`),
      act('copy.pointAt', { who: any(`t_${who}`), target: JUNO }),
    ],
  ),
]
/** The night of the choice once more, with all that Juno said and did before it. */
export const lastChoice = () => [
  ...[set('chapter', 5), set('ending', 0), set('hearts', 3)],
  play(readySound(pack, 'click')),
  ...go('room', 'wheel'),
]
/** The music of a place. Once Juno has read the rota there is none until morning, only the river. */
export const tune = (scene: string, track: string) => [
  rule(
    `${scene}_tune`,
    'The music of this place.',
    [when('scene.starts'), chapter('<=', 4)],
    [act('music.play', { music: pack.music(track) })],
  ),
  rule(
    `${scene}_no_tune`,
    'Once Juno has read the rota there is only the river.',
    [when('scene.starts'), chapter('>=', 5), chapter('<=', 6)],
    [act('music.stop')],
  ),
]
/** Where the strip stands so that the words just fit: the rest of it is outside the view. */
const STRIP = '9.75 * length([v_goal]) - 216'
const goal = (id: string, tests: Parameters<typeof rule>[2], text: string | { f: string }) =>
  rule(`goal_${id}`, 'One line at the top says what Juno is after.', tests, [set('goal', text)], once)

const PLACES = [
  ['village', 's_village', 'Low Sallow'],
  ['cellar', 's_cellar', 'the Undercroft'],
  ['board', 's_board', 'the board of gears'],
  ['room', 's_room', 'Ansel’s room'],
  ['morning', 's_morning', 'the morning'],
] as const
/** One rule for each place, for whichever moment says that it is time. */
export const arriveAt = (id: string, tests: () => Parameters<typeof rule>[2]) =>
  PLACES.map(([where, scene, name]) =>
    rule(
      `${id}_${where}`,
      `To ${name}.`,
      [...tests(), number('where', '=', where)],
      [act('scene.go', { scene })],
    ),
  )

const REACH = any('t_reach')
/** Whose Reach is under the pointer. */
const theirs = () => is(f('[t_reach.v_reach]'), '=', f('[g_talkers.v_number]'))
/** Whom the pointer was pressed on, and is still held for. */
const aimedAt = () => is(f('[g_talkers.v_number]'), '=', f('[v_aim]'))
const near = (distance: number) => when('copy.isNear', { a: TALKERS, distance, b: JUNO })
const first = () => is(f('[g_talkers.v_yields]'), '=', 0)
const call = () => [
  act('value.set', { value: of('v_called', 'g_talkers'), to: true }),
  act('value.add', { value: of('v_talks', 'g_talkers'), amount: 1 }),
  set('spoke', f('[g_talkers.v_number]')),
  act('copy.pointAt', { who: JUNO, target: TALKERS }),
]
const voice = (who: 'bram' | 'orla' | 'pip' | 'dot' | 'wilf' | 'ansel' | 'dog') =>
  rule(
    `voice_${who}`,
    'Everybody has a voice of their own.',
    [when('value.isYes', { value: of('v_called', `t_${who}`) })],
    [play(madeSound(pack, who === 'dog' ? 'bark' : who), who === 'dog' ? 40 : 55)],
    once,
  )
const busy = { who: JUNO, name: 'Busy' }

/** A breath: a little taller, a little flatter, and nothing else. */
export const speaking = {
  ...{ preset: 'pickup' as const, strength: 3 as const },
  parts: { squash: { percent: 9, seconds: 0.45, first: 'tall' as const }, burst: null, sound: null },
}

export const shared = [
  comment(
    'start',
    'Read "Whom Juno talks to" first. It gives one person a yes in Called, and all that is said in the game begins with that yes.',
  ),
  section('call', 'Whom Juno talks to', [
    rule(
      'call_none',
      'In every step, first nobody is called.',
      [],
      [act('value.set', { value: of('v_called', 'g_talkers'), to: false })],
    ),
    rule(
      'dog_first',
      'Crust can be called,',
      [],
      [act('value.set', { value: of('v_yields', 't_dog'), to: 0 })],
    ),
    ...(
      [
        ['g_turners', 46],
        ['t_ansel', 46],
        ['t_bin', 35],
      ] as const
    ).map(([who, distance]) =>
      rule(
        `dog_yields_${who.slice(2)}`,
        'but not while somebody else is as near: Crust is always there, and does not mind.',
        [
          when('copy.isNear', { a: any(who), distance, b: JUNO }),
          // While Crust runs up to say hello, that is what matters, and not the flour.
          ...(who === 't_bin' ? [not('timer.isRunning', { name: 'Come' })] : []),
        ],
        [act('value.set', { value: of('v_yields', 't_dog'), to: 1 })],
      ),
    ),
    rule(
      'dog_below',
      'Underground Crust has other things to think about.',
      [number('where', '!=', 'village')],
      [act('value.set', { value: of('v_yields', 't_dog'), to: 1 })],
    ),
    rule(
      'call_key',
      'Talk calls the nearest one.',
      [
        when('input.pressed', { control: 'i_talk' }),
        ...[...free(), near(46), first()],
        when('pick.nearest', { which: 'nearest', who: TALKERS, to: JUNO }),
      ],
      call(),
    ),
    rule(
      'reach_made',
      'Over everybody who can be talked to lies something unseen, as large as they are, to be clicked.',
      [when('scene.starts')],
      [
        act('copy.create', { thing: 't_reach', at: TALKERS }),
        act('value.set', { value: { value: 'v_reach', of: made('t_reach') }, to: f('[g_talkers.v_number]') }),
      ],
      each('g_talkers'),
    ),
    rule(
      'reach_juno',
      'And over Juno.',
      [when('scene.starts')],
      [
        act('copy.create', { thing: 't_reach', at: JUNO }),
        act('look.show', { look: 'k_reach_juno', who: made('t_reach') }),
      ],
    ),
    rule(
      'reach_follows',
      'It stays with them.',
      [theirs()],
      [
        property('reach', 'x', '[g_talkers.x]'),
        property('reach', 'y', '[g_talkers.y]'),
        property('reach', 'z', '[g_talkers.y] + 2'),
      ],
    ),
    rule(
      'reach_follows_juno',
      'And with Juno. It stands further back, so that a click on whoever is behind Juno is for them.',
      [is(f('[t_reach.v_reach]'), '=', 0)],
      [
        property('reach', 'x', '[t_juno.x]'),
        property('reach', 'y', '[t_juno.y]'),
        property('reach', 'z', '[t_juno.y] - 10'),
      ],
    ),
    rule(
      'call_click',
      'A click or a tap calls whoever is under it, if Juno is not far.',
      [when('pointer.presses', { who: REACH }), theirs(), ...free(), near(84)],
      call(),
    ),
    rule(
      'aim_none',
      'A press on the ground is a wish to walk there.',
      [when('pointer.pressed')],
      [set('aim', 0)],
    ),
    rule(
      'aim',
      'A press on somebody further away is a wish to go to them: Juno walks as long as it is held.',
      [when('pointer.presses', { who: REACH }), theirs(), ...free(), { ...near(84), not: true }],
      [set('aim', f('[g_talkers.v_number]'))],
    ),
    rule(
      'call_walk',
      'And talks on arriving.',
      [when('pointer.held'), aimedAt(), ...free(), near(42)],
      [...call(), set('aim', 0)],
      once,
    ),
    rule(
      'turn',
      'People turn to whoever talks to them.',
      [when('value.isYes', { value: of('v_called', 'g_turners') })],
      [act('copy.pointAt', { who: any('g_turners'), target: JUNO })],
    ),
    rule(
      'nod',
      'They talk with all of themselves, not only with the mouth.',
      [
        when('time.every', { seconds: 1.1 }),
        when('speech.isOpen'),
        is(f('[g_talkers.v_number]'), '=', f('[v_spoke]')),
        is(f('[g_talkers.v_person]'), '=', 1),
      ],
      [act('juice.play', { who: TALKERS }, speaking)],
    ),
    rule('no_bubble', 'No bubble,', [], [act('copy.hide', { who: any('t_bubble') })]),
    rule(
      'bubble',
      'except over whoever would hear Juno.',
      [...free(), near(46), first(), when('pick.nearest', { which: 'nearest', who: TALKERS, to: JUNO })],
      [
        act('copy.show', { who: any('t_bubble') }),
        act('copy.moveTo', {
          who: any('t_bubble'),
          x: f('[g_talkers.x]'),
          y: f('[g_talkers.y] - 52 + 2 * sin([scene.time] * 240)'),
        }),
      ],
    ),
    ...(['bram', 'orla', 'pip', 'dot', 'wilf', 'ansel', 'dog'] as const).map(voice),
  ]),
  section(
    'lantern_swing',
    'The lantern',
    [
      rule(
        'swing_asked',
        'A press while the lantern is still moving is kept, and answered right after.',
        [when('input.pressed', { control: 'i_swing' })],
        [set('swing', true)],
      ),
      rule(
        'swing_at',
        'Swing, with a Murk close by: Juno turns to it.',
        [
          ...[yes('swing'), ...canSwing()],
          when('copy.isNear', { a: MURK, distance: 78, b: JUNO }),
          when('pick.nearest', { which: 'nearest', who: MURK, to: JUNO }),
        ],
        [act('copy.pointAt', { who: JUNO, target: MURK }), ...swing(), set('swing', false)],
        once,
      ),
      rule(
        'swing',
        'Swing, with none near.',
        [yes('swing'), ...canSwing()],
        [...swing(), set('swing', false)],
        once,
      ),
      rule(
        'swing_forgotten',
        'Any other press comes to nothing.',
        [not('copy.timerIsRunning', { who: JUNO, name: 'Busy' })],
        [set('swing', false)],
      ),
      rule(
        'swing_click',
        'Or click a Murk.',
        [
          when('pointer.presses', { who: MURK }),
          ...canSwing(),
          when('copy.isNear', { a: MURK, distance: 110, b: JUNO }),
        ],
        [
          act('copy.pointAt', { who: JUNO, target: MURK }),
          ...swing(),
          act('copy.create', { thing: 't_glow', at: MURK, dy: -8 }),
        ],
      ),
      rule(
        'told',
        'The message goes when its time is up. Hidden, it is in nobody’s way: words catch a click as well.',
        [when('timer.finishes', { name: 'Message' })],
        [act('copy.hide', { who: any('t_message') })],
      ),
      rule(
        'message_shade',
        'A soft shade behind it, so that it can be read over anything.',
        [],
        [property('shade', 'opacity', 'min(100, 400 * timeLeft("Message"))')],
      ),
      rule(
        'swing_fly',
        'Or a sleeping firefly.',
        [
          when('pointer.presses', { who: FLY }),
          ...canSwing(),
          when('copy.isNear', { a: FLY, distance: 110, b: JUNO }),
          is(f('[t_firefly.v_lit]'), '=', 0),
        ],
        [
          act('copy.pointAt', { who: JUNO, target: FLY }),
          ...swing(),
          act('copy.create', { thing: 't_glow', at: FLY }),
        ],
      ),
      rule(
        'swing_self',
        'Or click Juno.',
        [when('pointer.presses', { who: REACH }), is(f('[t_reach.v_reach]'), '=', 0), ...canSwing()],
        swing(),
      ),
      rule(
        'fly_wakes',
        'A firefly that the light touches wakes up, and comes along.',
        [when('copy.isTouching', { a: GLOW, b: FLY }), is(f('[t_firefly.v_lit]'), '=', 0)],
        [
          act('value.set', { value: of('v_lit', 't_firefly'), to: 1 }),
          show('firefly_lit', 'firefly'),
          act('juice.play', { who: FLY }, { preset: 'pickup', strength: 2, parts: { sound: null } }),
          play(madeSound(pack, 'firefly'), 60),
        ],
        once,
      ),
      rule(
        'fly_count',
        'Juno keeps count of them, and Crust does too.',
        [is(f('total([t_firefly.v_lit])'), '>', f('[v_flies]'))],
        [set('flies', f('total([t_firefly.v_lit])'))],
        {
          rules: [
            rule(
              'fly_first',
              'The first one.',
              [is(f('[v_flies]'), '<', 4), is(f('[v_flies]'), '>', 0)],
              tell('Fireflies. They like the lantern.', 2.2),
              once,
            ),
            rule(
              'fly_nine',
              'All of them.',
              [is(f('[v_flies]'), '=', 9)],
              tell('Nine of them. It is that sort of week.', 3.2),
            ),
          ],
        },
      ),
      rule(
        'fly_sleeps',
        'Asleep in the grass, they glimmer.',
        [is(f('[t_firefly.v_lit]'), '=', 0)],
        [property('firefly', 'opacity', '55 + 45 * sin([scene.time] * 130 + [t_firefly.v_phase])')],
      ),
      rule(
        'fly_follows',
        'Awake, they go round Juno, each in a circle of its own.',
        [is(f('[t_firefly.v_lit]'), '=', 1)],
        [
          property('firefly', 'opacity', 100),
          property(
            'firefly',
            'x',
            '[t_firefly.x] + 0.055 * ([t_juno.x] + (20 + mod([t_firefly.v_phase], 19)) * cos([scene.time] * 80 + [t_firefly.v_phase]) - [t_firefly.x])',
          ),
          property(
            'firefly',
            'y',
            '[t_firefly.y] + 0.055 * ([t_juno.y] - 20 + (12 + mod([t_firefly.v_phase], 11)) * sin([scene.time] * 97 + [t_firefly.v_phase]) - [t_firefly.y])',
          ),
        ],
      ),
      rule(
        'fly_again',
        'Those that Juno has woken come along to the next place.',
        [when('scene.starts'), is(f('[v_flies]'), '>', 0)],
        [
          act('copy.create', { thing: 't_firefly', at: JUNO, dy: -20 }),
          act('value.set', { value: { value: 'v_lit', of: made('t_firefly') }, to: 1 }),
          act('value.set', { value: { value: 'v_phase', of: made('t_firefly') }, to: f('random(0, 360)') }),
          act('look.show', { look: 'k_firefly_lit', who: made('t_firefly') }),
        ],
        { loop: { kind: 'repeat', times: f('[v_flies]') } },
      ),
    ],
    true,
  ),
  section(
    'walk',
    'How Juno walks',
    [
      rule(
        'stand_still',
        'Nobody walks off while somebody is talking.',
        [
          either(
            [when('speech.isOpen')],
            [when('timer.isRunning', leaving)],
            [when('timer.isRunning', { name: 'Stay' })],
          ),
        ],
        [act('trait.off', { trait: 'topDownMover', who: JUNO })],
      ),
      {
        ...rule(
          'walk_on',
          'Then Juno may walk again.',
          [],
          [act('trait.on', { trait: 'topDownMover', who: JUNO })],
        ),
        otherwise: true,
      },
      rule(
        'walk_pointer',
        'Hold the pointer or a finger down, and Juno walks towards it.',
        [
          when('pointer.held'),
          ...free(),
          number('aim', '=', 0),
          is(f('distance([t_juno.x], [t_juno.y] - 12, [pointer.x], [pointer.y])'), '>', 8),
        ],
        [
          act('copy.launchTo', {
            who: JUNO,
            x: f('[pointer.x]'),
            y: f('[pointer.y] + 12'),
            speed: f('if([v_hurry], 132, 108)'),
          }),
        ],
      ),
      rule(
        'walk_aim',
        'Or towards whoever was pressed.',
        [when('pointer.held'), ...free(), aimedAt()],
        [
          act('copy.launchTo', {
            who: JUNO,
            x: f('[g_talkers.x]'),
            y: f('[g_talkers.y] + 20'),
            speed: f('if([v_hurry], 132, 108)'),
          }),
        ],
      ),
      rule(
        'pace_run',
        'In a hurry Juno is quicker.',
        [yes('hurry')],
        [act('trait.set', { who: JUNO, trait: 'topDownMover', setting: 'topSpeed', to: 125 })],
        once,
      ),
      rule(
        'pace_walk',
        'And otherwise not.',
        [not('value.isYes', { value: value('v_hurry') })],
        [act('trait.set', { who: JUNO, trait: 'topDownMover', setting: 'topSpeed', to: 100 })],
        once,
      ),
      rule(
        'look_walk',
        'Walking.',
        [
          when('copy.isMoving', { who: JUNO }),
          not('copy.timerIsRunning', busy),
          not('value.isYes', { value: value('v_hurry') }),
        ],
        [show('juno_walk', 'juno')],
      ),
      rule(
        'look_run',
        'Running, with a Murk close behind.',
        [when('copy.isMoving', { who: JUNO }), not('copy.timerIsRunning', busy), yes('hurry')],
        [show('juno_run', 'juno')],
      ),
      rule(
        'look_stand',
        'Standing.',
        [not('copy.isMoving', { who: JUNO }), not('copy.timerIsRunning', busy)],
        [show('juno_stand', 'juno')],
      ),
      rule(
        'front',
        'Whoever is further south is in front.',
        [],
        ['juno', 'orla', 'dog', 'pip'].map((who) => property(who, 'z', `[t_${who}.y]`)),
      ),
    ],
    true,
  ),
  section(
    'going',
    'Coming and going',
    [
      ...curtain('all'),
      rule(
        'same_press',
        'No way takes Juno anywhere just after coming in, whatever is still held.',
        [when('scene.starts')],
        [set('same_press', true), set('let_go', false)],
      ),
      rule(
        'let_go',
        'Everything has been let go.',
        [
          is(f('[scene.time]'), '>', 0.1),
          ...['i_left', 'i_right', 'i_up', 'i_down'].map((control) => not('input.held', { control })),
          ...[not('pointer.held'), not('copy.isMoving', { who: JUNO })],
        ],
        [set('let_go', true)],
      ),
      rule(
        'new_press',
        'A way opens again once that has happened beside it, or Juno has gone well away from it.',
        [
          is(f('[scene.time]'), '>', 0.1),
          not('copy.isTouching', { a: JUNO, b: any('t_way') }),
          either([yes('let_go')], [not('copy.isNear', { a: JUNO, distance: 72, b: any('t_way') })]),
        ],
        [set('same_press', false)],
      ),
      rule('steps_none', 'So Juno may step in', [], [set('steps_in', false)]),
      rule('steps_open', 'if it is open,', [fromNewPress()], [set('steps_in', true)]),
      ...(
        [
          ['up', '<'],
          ['down', '>'],
        ] as const
      ).map(([way, side]) =>
        rule(
          `steps_${way}`,
          `or, standing in it already, with a new press ${way}.`,
          [
            yes('let_go'),
            when('copy.isTouching', { a: JUNO, b: any('t_way') }),
            is(f('[t_way.y]'), side, f('[t_juno.y]')),
            when('input.held', { control: `i_${way}` }),
          ],
          [set('steps_in', true)],
        ),
      ),
      ...arriveAt('leave', () => [when('timer.finishes', leaving)]),
      rule(
        'come_in',
        'Juno comes in at the Marker that Arrive names.',
        [when('scene.starts'), is(f('[t_marker.v_place]'), '=', f('[v_arrive]'))],
        [act('copy.moveTo', { who: JUNO, x: f('[t_marker.x]'), y: f('[t_marker.y]') })],
      ),
    ],
    true,
  ),
  section(
    'goal',
    'What Juno is after, and carries',
    [
      rule(
        'goal_new',
        'New words come down from above, all at once.',
        [is(f('[v_goal]'), '!=', f('[v_goal_shown]'))],
        [property('goal_strip', 'y', -34), play(readySound(pack, 'click'), 25)],
        once,
      ),
      rule(
        'goal_words',
        'The strip shows as much of itself as the words need.',
        [],
        [
          set('goal_shown', f('[v_goal]')),
          act('text.set', { who: any('t_goal'), text: f('[v_goal]') }),
          property('goal_strip', 'x', `min(-4, ${STRIP})`),
          property('goal_strip', 'size', 'max(100, (9.75 * length([v_goal]) + 38) / 2.5)'),
          property('goal_strip', 'y', '[t_goal_strip.y] + 0.16 * (8 - [t_goal_strip.y])'),
          property('goal', 'y', '[t_goal_strip.y] + 0.13 * [t_goal_strip.size]'),
          ...['key', 'loaf', 'rota'].map((id) =>
            property(`icon_${id}`, 'x', `${STRIP} + ${id === 'key' ? 270 : 300}`),
          ),
        ],
      ),
      goal('bram', [chapter('=', 1), number('bram', '=', 0)], 'Bram wants a word.'),
      goal('orla', [chapter('=', 1), number('bram', '>', 0)], 'The mayor. Green roof.'),
      goal('steps', [chapter('=', 2)], 'The steps by the bakery.'),
      goal('down', [chapter('=', 3), number('where', '=', 'village')], 'Follow Crust down.'),
      goal('gate', [chapter('=', 4), number('where', '!=', 'room')], 'The gate is open.'),
      goal(
        'ansel',
        [chapter('=', 4), number('where', '=', 'room'), not('value.isYes', { value: value('v_told') })],
        'Somebody is down here.',
      ),
      goal('rota', [chapter('=', 4), number('where', '=', 'room'), yes('told')], 'Read the rota.'),
      goal('choose', [chapter('=', 5)], 'Wheel, Orla or bell?'),
      goal('walk', [chapter('=', 6)], 'Walk Orla to the steps.'),
      goal('day', [chapter('=', 7)], 'Your day off.'),
      rule(
        'icons',
        'What Juno carries follows from the chapter.',
        [is(f('[v_chapter]'), '>=', f('[g_icons.v_from_chapter]'))],
        [act('copy.setProperty', { who: any('g_icons'), property: 'opacity', to: 100 })],
      ),
      rule(
        'icon_loaf_gone',
        'Until the loaf is handed over.',
        [yes('coin')],
        [property('icon_loaf', 'opacity', 0)],
      ),
    ],
    true,
  ),
]
export { each, readySound }
