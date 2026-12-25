// The title, and the three mornings.
import type { Path, Scene } from '@knockabout/model'
import { act, any, comment, either, f, is, not, rule, section, when } from '../shared/parts.ts'
import { curtain, go, lastChoice, leaving, play, property, readySound, show, speaking } from './shared.ts'
import { chapter, morningTalk, number, set } from './story.ts'
import { copies, displayLayers, flat, layer, NEIGHBOURS, on, pack, standing } from './things.ts'

const row = <T>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i))
const over = (scene: string, id: string) => [
  rule(
    `${scene}_over_${id}`,
    'A button lights up under the pointer.',
    [when('pointer.isOver', { who: any(`t_${id}`) })],
    [show(`${id}_over`, id)],
  ),
  rule(
    `${scene}_off_${id}`,
    'And goes dark again.',
    [when('pointer.isOverNone', { who: any(`t_${id}`) })],
    [show(`${id}_up`, id)],
  ),
]
const pressed = (id: string) => when('button.pressed', { who: any(`t_${id}`) })
const fresh = () => [set('hearts', 3), play(readySound(pack, 'click'))]
const from = (list: ReturnType<typeof curtain>, tests: ReturnType<typeof rule>[]) => [...list, ...tests]
const toScene = (scene: string) =>
  (
    [
      ['village', 's_village', 'Low Sallow'],
      ['cellar', 's_cellar', 'the Undercroft'],
      ['board', 's_board', 'the board of gears'],
      ['room', 's_room', 'Ansel’s room'],
      ['morning', 's_morning', 'the morning'],
    ] as const
  ).map(([where, id, name]) =>
    rule(
      `${scene}_to_${where}`,
      `On to ${name}.`,
      [when('timer.finishes', leaving), number('where', '=', where)],
      [act('scene.go', { scene: id })],
    ),
  )

// ---- Title: Juno, the dog and the bakery, painted in one picture
/** The flame of the lantern in Juno's hand. */
const FLAME = { x: 197, y: 192 }
/** Clear of the buttons and the words. */
const FLIES = [
  [232, 150],
  [262, 186],
  [352, 178],
  [440, 292],
  [560, 288],
] as const
const front = on('l_title_words')
/** Not for somebody who has spoken to nobody yet: that would be the beginning. */
const canContinue = () => [
  chapter('>=', 1),
  chapter('<=', 6),
  either([chapter('>', 1)], [number('bram', '>', 0)]),
]
export const title: Scene = {
  ...flat('s_title', 'Title', 640, 360),
  useSharedRules: false,
  layers: [
    layer('l_title_ground', 'Ground'),
    layer('l_title', 'Village'),
    layer('l_title_air', 'Dusk', { fixed: true }),
    layer('l_title_words', 'Words', { fixed: true }),
    ...displayLayers('title'),
  ],
  copies: copies('title', [
    on('l_title_ground')('ground_title', 0, 0),
    on('l_title')('smoke', 611, 14),
    on('l_title_air')('lamp_light', FLAME.x, FLAME.y),
    ...FLIES.map(([x, y], i) => on('l_title_air')('title_fly', x, y, { values: { v_beat: i * 137 } })),
    front('title_name', 320, 52),
    front('coin', 458, 68.4, { visible: false }),
    front('big', 320, 37, { text: 'The Ninth Loaf', size: 165 }),
    front('new', 320, 250),
    front('continue', 320, 250, { visible: false }),
    front('choice', 320, 250, { visible: false }),
    front('line', 418, 338, { text: 'Walk: arrows or hold the pointer.  Talk: Space.  Lantern: X.' }),
    front('message', 418, 312, { text: '' }),
    on('l_title_curtain')('curtain', 320, 180),
  ]),
  rules: {
    items: [
      section('title', 'The title', [
        ...from(curtain('title'), toScene('title')),
        rule(
          'title_tune',
          'The music of the title.',
          [when('scene.starts')],
          [act('music.play', { music: pack.music('title') })],
        ),
        rule(
          'title_flame',
          'The lantern flickers.',
          [],
          [
            property(
              'lamp_light',
              'opacity',
              '52 + 9 * sin([scene.time] * 410) + 7 * sin([scene.time] * 263)',
            ),
          ],
        ),
        rule(
          'title_flies',
          'Fireflies go round slowly, and glow and fade.',
          [],
          [
            property(
              'title_fly',
              'x',
              '[t_title_fly.x] + 0.16 * cos([scene.time] * 50 + [t_title_fly.v_beat])',
            ),
            property(
              'title_fly',
              'y',
              '[t_title_fly.y] + 0.11 * sin([scene.time] * 61 + [t_title_fly.v_beat])',
            ),
            property('title_fly', 'opacity', '58 + 42 * sin([scene.time] * 95 + [t_title_fly.v_beat])'),
          ],
        ),
        rule(
          'can_continue',
          'A story that has begun can be taken up again.',
          [when('scene.starts'), ...canContinue()],
          [
            act('copy.show', { who: any('t_continue') }),
            act('copy.moveTo', { who: any('t_continue'), x: 320, y: 220 }),
            act('copy.moveTo', { who: any('t_new'), x: 320, y: 274 }),
          ],
        ),
        rule(
          'can_choose',
          'After an ending, the last choice can be made again.',
          [when('scene.starts'), number('seen', '!=', ''), either([chapter('=', 7)], [chapter('=', 0)])],
          [
            act('copy.show', { who: any('t_choice') }),
            act('copy.moveTo', { who: any('t_choice'), x: 320, y: 220 }),
            act('copy.moveTo', { who: any('t_new'), x: 320, y: 274 }),
          ],
        ),
        rule(
          'seen_some',
          'How many mornings there have been. The gap on the shelf is filled: with a coin.',
          [when('scene.starts'), number('seen', '!=', '')],
          [
            act('copy.show', { who: any('t_coin') }),
            act('text.set', {
              who: any('t_message'),
              text: f(
                'if(length([v_seen]) = 3, "Three of three. The bread is on Bram.", "Mornings seen: " & length([v_seen]) & " of 3")',
              ),
            }),
          ],
        ),
        rule(
          'new',
          'From the beginning.',
          [pressed('new'), not('timer.isRunning', leaving)],
          [
            ...[
              set('chapter', 1),
              set('ending', 0),
              set('gears', ''),
              set('bram', 0),
              set('pip', 0),
              set('flies', 0),
              set('out', ''),
            ],
            ...(['asked', 'petted', 'told', 'coin', 'ninth', 'noise', 'fell'] as const).map((id) =>
              set(id, false),
            ),
            ...fresh(),
            ...go('village', 'bakery'),
          ],
        ),
        rule(
          'continue',
          'From where Juno was.',
          [pressed('continue'), not('timer.isRunning', leaving)],
          [...fresh(), act('timer.start', { ...leaving, seconds: 0.35 })],
          {
            rules: [
              rule(
                'undo_choice',
                'A choice counts once morning has come.',
                [number('where', '!=', 'morning')],
                [set('ending', 0)],
              ),
            ],
          },
        ),
        rule(
          'choice',
          'The last choice again.',
          [pressed('choice'), not('timer.isRunning', leaving)],
          lastChoice(),
        ),
        ...[...over('title', 'new'), ...over('title', 'continue'), ...over('title', 'choice')],
      ]),
    ],
  },
}

// ---- Morning: the same square, one of three ways. All of it stands above the speech box.
const stand = standing('l_morning')
const light = on('l_morning_light')
const card = on('l_morning_display')
const only = (...endings: number[]) => ({ values: { v_shows: endings.join('') } })
const still = { traits: { topDownMover: { on: false }, cameraTarget: { on: false } } }
/** Longer than the picture is wide: the front goes down, and comes round again far behind. */
const QUEUE = { to: 330, step: 20, y: 227, length: 19 }
const places = row(QUEUE.length, (i) => {
  const who = { 2: 'dot', 3: 'wilf', 5: 'orla' }[i] ?? 'neighbour'
  const look = who === 'neighbour' ? `k_neighbour_${(i % NEIGHBOURS) + 1}_stand` : `k_${who}_stand`
  return stand(who, QUEUE.to - i * QUEUE.step, QUEUE.y, { look, facing: 0, ...only(3) })
})
const inQueue = () => [
  number('ending', '=', 3),
  when('timer.isRunning', { name: 'Step' }),
  is(f('[g_morning.y]'), '=', QUEUE.y),
]
export const morning: Scene = {
  ...flat('s_morning', 'Morning', 640, 360),
  useSharedRules: false,
  layers: [
    layer('l_morning_ground', 'Ground'),
    layer('l_morning', 'Village'),
    layer('l_morning_air', 'Morning air', { fixed: true }),
    layer('l_morning_light', 'Light'),
    ...displayLayers('morning'),
  ],
  copies: copies('morning', [
    on('l_morning_ground')('ground_morning', 0, 0),
    on('l_morning')('smoke', 571, 40),
    stand('house_orla', 96, 172, only(1, 3)),
    stand('house_open', 96, 172, only(2)),
    stand('bell', 206, 190, { look: 'k_bell_still' }),
    stand('tree_c', 262, 158),
    stand('tree_b', 300, 140),
    stand('tree_a', 640, 168),
    stand('hatch', 372, 206, { look: 'k_hatch_open' }),
    stand('lamp', 424, 208),
    stand('bakery', 534, 176),
    stand('table', 566, 226),
    ...row(9, (i) => on('l_morning')('coin', 542 + (i % 9) * 6.2, 199 + (i % 2) * 4, { z: 240, size: 90 })),
    stand('bram', 496, 218, { look: 'k_bram_stand', facing: 90 }),
    ...places,
    ...['bram_worried', 'bram_pleased'].map((id) => on('l_morning')(id, 0, 0, { visible: false })),
    // 1: Ansel in the sun.
    stand('stool', 452, 226, only(1)),
    stand('ansel', 452, 228, { look: 'k_ansel_sit', ...only(1, 3) }),
    stand('dog', 472, 236, { look: 'k_dog_sleep', ...only(1, 3) }),
    stand('pip', 300, 226, { look: 'k_pip_walk', ...only(1) }),
    stand('orla', 150, 208, { look: 'k_orla_stand', facing: 270, ...only(1) }),
    // 2: Juno waits by the lamp.
    stand('juno', 404, 226, { look: 'k_juno_stand', facing: 180, ...still, ...only(2) }),
    stand('dog', 432, 232, { look: 'k_dog_sit', ...only(2) }),
    light('lamp_light', 424, 164, only(2)),
    light('window_light', 502, 156, only(2)),
    // 3: a cart, packed.
    stand('wheelbarrow', 40, 240, only(3)),
    stand('morning_board', 447, 186, only(2, 3)),
    on('l_morning')('notice_1', 435, 164, { z: 187, ...only(2, 3) }),
    on('l_morning')('notice_2', 458, 169, { z: 187, ...only(3) }),
    on('l_morning_air')('wash_gold', 320, 180, only(1)),
    on('l_morning_air')('wash_cold', 320, 180, only(2)),
    on('l_morning_air')('wash_clear', 320, 180, only(3)),
    card('end_card', 320, 180, { size: 118, visible: false }),
    card('big', 320, 104, { visible: false }),
    card('message', 320, 140, { visible: false, size: 85 }),
    card('round', 320, 174, { visible: false }),
    card('choice', 320, 217, { visible: false, text: 'Choose again' }),
    card('home', 320, 260, { visible: false }),
    on('l_morning_curtain')('curtain', 320, 180),
  ]),
  rules: {
    items: [
      comment(
        'morning_about',
        'Everything for all three mornings stands here at once. The first rule hides what belongs to the other two.',
      ),
      section('morning_set', 'Which morning it is', [
        rule(
          'morning_hide',
          'Shows in says which mornings a Thing belongs to.',
          [when('scene.starts'), is(f('contains([g_morning.v_shows], "" & [v_ending])'), '=', false)],
          [act('copy.remove', { who: any('g_morning') })],
        ),
        rule(
          'morning_start',
          'The story is over, and this ending has been seen.',
          [when('scene.starts')],
          [set('chapter', 7), act('timer.start', { name: 'Speak', seconds: 1.6 })],
          {
            rules: [
              rule(
                'morning_seen',
                'Each is counted once.',
                [is(f('contains([v_seen], "" & [v_ending])'), '=', false)],
                [set('seen', f('[v_seen] & [v_ending]'))],
              ),
            ],
          },
        ),
        ...([1, 2, 3] as const).map((ending) =>
          rule(
            `morning_tune_${ending}`,
            'Each morning has music of its own.',
            [when('scene.starts'), number('ending', '=', ending)],
            [act('music.play', { music: pack.music(`morning-${ending}`) })],
          ),
        ),
        ...curtain('morning'),
        ...toScene('morning'),
      ]),
      morningTalk,
      section('morning_life', 'What goes on', [
        rule(
          'bram_nods',
          'Bram talks with all of Bram.',
          [when('time.every', { seconds: 1.1 }), when('speech.isOpen')],
          [act('juice.play', { who: any('t_bram') }, speaking)],
        ),
        rule(
          'pip_goes',
          'Pip takes breakfast down.',
          [when('scene.starts'), number('ending', '=', 1)],
          [act('trait.on', { trait: 'pathFollower', who: any('t_pip') })],
        ),
        rule(
          'pip_down',
          'And down.',
          [when('pathFollower.reachesEnd', { who: any('t_pip') })],
          [act('copy.hide', { who: any('t_pip') })],
        ),
        rule(
          'queue',
          'The queue moves up by one.',
          [when('time.every', { seconds: 2.6 }), number('ending', '=', 3)],
          [act('timer.start', { name: 'Step', seconds: 0.7 })],
        ),
        rule('queue_step', 'Everybody in it takes a step.', inQueue(), [
          act('copy.changeProperty', { who: any('g_morning'), property: 'x', by: QUEUE.step / 42 }),
        ]),
        rule(
          'queue_down',
          'Whoever is at the front goes down, and joins it again at the back.',
          [
            number('ending', '=', 3),
            is(f('[g_morning.y]'), '=', QUEUE.y),
            is(f('[g_morning.x]'), '>', QUEUE.to + 14),
          ],
          [
            act('copy.changeProperty', {
              who: any('g_morning'),
              property: 'x',
              by: -QUEUE.length * QUEUE.step,
            }),
          ],
        ),
      ]),
      section('morning_end', 'The end', [
        rule(
          'end',
          'When Bram has finished, the name of this morning.',
          [when('speech.finishes')],
          [
            ...['end_card', 'big', 'message', 'round', 'choice', 'home'].map((id) =>
              act('copy.show', { who: any(`t_${id}`) }),
            ),
            act('text.set', {
              who: any('t_big'),
              text: f(
                'if([v_ending] = 1, "Juno’s shift", if([v_ending] = 2, "The second name", "The whole rota"))',
              ),
            }),
            act('text.set', {
              who: any('t_message'),
              text: f(
                'if(length([v_seen]) = 3, "That was all three. None was wrong.", if(length([v_seen]) = 2, "Two mornings of three.", "One morning of three."))',
              ),
            }),
            play(readySound(pack, 'win'), 45),
          ],
        ),
        rule(
          'end_choice',
          'The last choice again.',
          [pressed('choice'), not('timer.isRunning', leaving)],
          lastChoice(),
        ),
        rule(
          'end_round',
          'Or a walk round the village, which is a different one by day.',
          [pressed('round'), not('timer.isRunning', leaving)],
          [play(readySound(pack, 'click')), ...go('village', 'bakery')],
        ),
        rule(
          'end_home',
          'Or to the title.',
          [pressed('home')],
          [act('scene.go', { scene: 's_title' }), play(readySound(pack, 'click'))],
        ),
        ...[...over('morning', 'round'), ...over('morning', 'choice'), ...over('morning', 'home')],
      ]),
    ],
  },
}

export const morningPaths: Path[] = [
  {
    ...{ id: 'h_pip', name: 'Pip takes breakfast down' },
    points: [
      { x: 0, y: 0 },
      { x: 72, y: 0 },
      { x: 72, y: -20 },
    ],
  },
]
