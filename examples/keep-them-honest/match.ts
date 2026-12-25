// The match around the plays: four short quarters, two time-outs in each half, half-time, and the end.
import type { Rule, Scene, Thing } from '@knockabout/model'
import { keyRules, stripCopies } from './controls.ts'
import {
  act,
  becomes,
  becomesAny,
  either,
  f,
  is,
  look,
  not,
  rule,
  set,
  show,
  sound,
  thing,
  when,
  who,
  words,
} from './parts.ts'

const INK = '#1d1626'
const phase = (name: string) => is(`$phase = "${name}"`)
/** Any key or the pointer, as after a play. */
export const anyKey = () => [
  ...['one', 'two', 'left', 'right', 'up', 'down'].map((key) =>
    when('input.pressed', { control: `i_${key}` }),
  ),
  when('pointer.pressed'),
]
export const CLOCK =
  'if($quarter = 5, "Extra ", "Q" & $quarter & "  ") & floor(ceil($clock) / 60) & ":" & if(mod(ceil($clock), 60) < 10, "0", "") & mod(ceil($clock), 60)'

/** Its time is real time: who is quick to choose keeps more of it. */
export const clockRules = (): Rule[] => [
  rule(
    'The clock runs while they play. If it was not stopped, it also runs while you choose and at the line, as long as the play clock does; without one, for ten seconds at most.',
    [
      is('$running = yes'),
      is('if($counts, 0, $thinking) < 10'),
      either(...['back', 'air', 'run', 'return', 'loose', 'call', 'set'].map((name) => [phase(name)])),
    ],
    [set('$clock', 'max(0, $clock - $clock_pace / 60)')],
  ),
  rule(
    'A kick at goal takes its time too.',
    [phase('kick'), is('$kind = "goal"'), is('$kicked = yes')],
    [set('$clock', 'max(0, $clock - 1 / 60)')],
  ),
  rule(
    'How long you have been choosing.',
    [either([phase('call')], [phase('set')]), is('$running = yes')],
    [set('$thinking', '$thinking + 1 / 60')],
  ),
  rule(
    'The ball is snapped, or a punt is caught, and the clock is on. For the try after a touchdown it stands still.',
    [...becomesAny('back', 'return'), either([is('$kind = "play"')], [is('$kind = "punt"')])],
    [set('$running', 'yes'), set('$thinking', '0')],
  ),
  rule(
    'It stops for a ball that nobody caught, for a runner who goes out at the side, for points, and when the ball changes hands.',
    [
      ...becomes('over'),
      either(
        ...['incomplete', 'scored', 'run_back', 'safety', 'lost_it', 'taken'].map((name) => [
          is(`$${name} = yes`),
        ]),
        [is('$kind != "play"')],
        [is('$mark_x < 27.5')],
        [is('$mark_x > 613')],
        [is('$down = 4'), is('$gain < $to_go')],
      ),
    ],
    [set('$running', 'no')],
  ),
  rule(
    'Your time-out stops it too: the button, or B when they have the ball. Two in each half.',
    [
      phase('call'),
      is('$running = yes'),
      is('$outs_us > 0'),
      is('$hands = "person"'),
      either(
        [when('button.pressed', { who: who('time_out') }), not('input.held', { control: 'i_one' })],
        [is('$side = "defence"'), when('input.pressed', { control: 'i_two' })],
      ),
    ],
    [
      set('$running', 'no'),
      set('$outs_us', '$outs_us - 1'),
      set('$play_clock', '$play_length'),
      act('sound.play', { sound: sound('whistle'), volume: 60 }),
    ],
  ),
  rule(
    'The Quarrymen take theirs late in a half, when they are not in front.',
    [
      phase('call'),
      is('$running = yes'),
      is('$outs_them > 0'),
      is('$thinking > 0.6'),
      is('$clock < 40'),
      is('$them <= $us'),
      either([is('$quarter = 2')], [is('$quarter >= 4')]),
    ],
    [
      set('$running', 'no'),
      set('$outs_them', '$outs_them - 1'),
      set('$why', '"They stop the clock. They want one more."'),
      act('sound.play', { sound: sound('whistle'), volume: 60 }),
    ],
    { pace: { kind: 'once' } },
  ),
  rule(
    'The button is there while there is a clock to stop.',
    [phase('call')],
    [act('copy.hide', { who: who('time_out') })],
    {
      rules: [
        rule(
          'Now.',
          [is('$running = yes'), is('$outs_us > 0')],
          [act('copy.show', { who: who('time_out') })],
        ),
      ],
    },
  ),
]

/** After the last play of a quarter. A try after a touchdown is still played. */
export const quarterRules = (): Rule[] => [
  rule(
    'A touchdown with no time left: if the points after it cannot change who wins, that was the match.',
    [
      phase('call'),
      is('$choosing = "extra"'),
      is('$clock <= 0'),
      is('$quarter >= 4'),
      // The score as it is now: Behind is counted only when the cards come up.
      either(
        [is('0 > ($them - $us) * if($side = "attack", 1, -1)')],
        [is('2 < ($them - $us) * if($side = "attack", 1, -1)')],
      ),
    ],
    [set('$choosing', '"plays"')],
  ),
  rule(
    'No time left: the quarter is over.',
    [phase('call'), is('$clock <= 0'), is('$choosing != "extra"'), is('$interval = ""')],
    [
      act('sound.play', { sound: sound('whistle'), volume: 100 }),
      set(
        '$interval',
        'if($quarter = 2, "half", if($quarter < 4, "", if($quarter = 4 and $us = $them, "extra", "full")))',
      ),
      set('$running', 'no'),
      // At a break the clock stands at nothing until play goes on.
      set('$quarter', 'if($interval = "", $quarter + 1, $quarter)'),
      set('$clock', 'if($interval = "", $length, 0)'),
    ],
    {
      pace: { kind: 'once' },
      rules: [
        rule(
          'After half-time those begin who did not begin the match. An extra quarter begins like the first.',
          [either([is('$interval = "half"')], [is('$interval = "extra"')])],
          [
            set('$side', 'if($interval = "extra", $first, if($first = "attack", "defence", "attack"))'),
            set('$line', '$begins_at'),
            set('$down', '1'),
            set('$to_go', '10'),
            set('$choosing', '"plays"'),
            set('$kind', '"play"'),
            set('$seen', '0'),
            set('$outs_us', '2'),
            set('$outs_them', '2'),
          ],
        ),
      ],
    },
  ),
]

/** What half-time has to tell. */
export const tallyRules = (): Rule[] => [
  rule(
    'For half-time: yards, and the longest run or pass.',
    [...becomes('over'), is('$kind = "play"'), is('$incomplete = no'), is('$gain > 0'), is('$stands = no')],
    [
      set('$us_yards', '$us_yards + if($side = "attack", $gain, 0)'),
      set('$them_yards', '$them_yards + if($side = "defence", $gain, 0)'),
      set('$us_long', 'if($side = "attack", max($us_long, $gain), $us_long)'),
      set('$them_long', 'if($side = "defence", max($them_long, $gain), $them_long)'),
    ],
  ),
  rule(
    'And touchdowns.',
    [...becomes('over'), is('$kind != "two"'), either([is('$scored = yes')], [is('$run_back = yes')])],
    [
      set('$us_scored', '$us_scored + if(($side = "attack") = $scored, 1, 0)'),
      set('$them_scored', '$them_scored + if(($side = "attack") = $scored, 0, 1)'),
    ],
  ),
]

/** To half-time or the end, or to the scene of the side that has the ball. */
export const onwards = (): Rule[] => [
  rule('To the break.', [is('$interval != ""')], [act('scene.go', { scene: 's_break' })]),
  rule(
    'To their ball.',
    [is('$interval = ""'), is('$side = "defence"')],
    [set('$inside', '"defence"'), act('scene.go', { scene: 's_stop' })],
  ),
  rule(
    'To ours.',
    [is('$interval = ""'), is('$side = "attack"')],
    [set('$inside', '"attack"'), act('scene.go', { scene: 's_field' })],
  ),
]

// ---- The scene of the break and of the end
const ROWS = [
  ['Points', '$us', '$them'],
  ['Touchdowns', '$us_scored', '$them_scored'],
  ['Yards', 'round($us_yards)', 'round($them_yards)'],
  ['Longest', 'round($us_long)', 'round($them_long)'],
] as const
export const matchThings: Thing[] = [
  thing('break_paper', 'Paper behind the break', [look('paper-attack', 'Still', {}, 'break_paper')]),
  thing(
    'break_end',
    'Picture of the end',
    ['won', 'lost', 'comeback'].map((how) => look(`end-${how}`, how, {}, 'break_end', 'Still')),
  ),
  thing('break_note', 'Note of the coach', [look('note', 'Still', {}, 'break_note')]),
  thing(
    'break_coach',
    'Coach at the break',
    ['sure', 'pleased', 'worried'].map((mood) =>
      look(`coach-lamplighters-${mood}`, mood, {}, 'break_coach', 'Still'),
    ),
  ),
  words('break_title', 'What this is', 460, 34, { colour: '#f2b632' }),
  words('break_us', 'Our name', 150, 17, { colour: '#f2b632' }),
  words('break_them', 'Their name', 150, 17, { colour: '#f0a08c' }),
  words('break_row', 'What is counted', 130, 15, { colour: '#c9d8c4' }),
  words('break_number', 'How many', 90, 22),
  words('break_says', 'What the coach says at the break', 114, 14, {
    align: 'left',
    colour: INK,
    height: 78,
  }),
  words('break_helps', 'What helps from here', 400, 13, { colour: '#fff6e0', height: 38 }),
  words('break_on', 'How to go on', 460, 14, { colour: '#f2b632' }),
]
const says = `if($interval = "full", if($us > $them, "That is how it is done. Well played, all of you.", if($us = $them, "Nobody lost. I can live with that.", "They were better today. Next time we are.")), if($interval = "extra", "Level! One more quarter. Leave nothing here.", if($us > $them + 8, "Good. Now do not let them breathe.", if($us > $them, "We are in front. Keep them honest.", if($us = $them, "Level. The next score is ours.", if($them > $us + 8, "Two scores. Hurry, and take what is open.", "One score. That is nothing. Go!"))))))`
const LAYER = 'l_break'
export function matchScene(): Scene {
  const put = (name: string, x: number, y: number, more: object = {}) => ({
    ...{ thing: `t_${name}`, layer: LAYER, x, y },
    ...more,
  })
  const X = [300, 425, 550]
  const copies = [
    put('break_paper', 0, 0),
    put('break_end', 320, 180, { visible: false }),
    put('break_coach', 14, 76),
    put('break_note', 10, 204),
    put('break_says', 80, 249, { text: f(says) }),
    put('break_title', 425, 40, {
      text: f(
        'if($interval = "full", if($us > $them, if($most_behind > 8, "Comeback!", "We win!"), if($us = $them, "A draw", "Full time")), if($interval = "extra", "All level", "Half-time"))',
      ),
    }),
    put('break_us', X[0]!, 104, { text: 'Lamplighters' }),
    put('break_them', X[2]!, 104, { text: 'Quarrymen' }),
    ...ROWS.flatMap(([name, us, them], i) => [
      put('break_row', X[1]!, 138 + i * 36, { text: name }),
      put('break_number', X[0]!, 138 + i * 36, { text: f(`${us} & ""`) }),
      put('break_number', X[2]!, 138 + i * 36, { text: f(`${them} & ""`) }),
    ]),
    put('break_helps', 425, 288, {
      text: f(
        `if($interval = "full", ${says}, if($interval != "half", "", if($them > $us, "Behind? After a play, no huddle: it saves the clock. Out at the side stops it. " & if($them > $us + 8, "They will sit deep: the short gains are open.", ""), if($us > $them + 8, "They will hurry and throw. Stay deep, and run when you have the ball.", ""))))`,
      ),
    }),
    put('break_on', 425, 316, {
      text: f('if($interval = "full", "", if($side = "attack", "Next: our ball.", "Next: their ball."))'),
    }),
    ...stripCopies(put),
  ]
  return {
    ...{ id: 's_break', name: 'Half-time, and the end', width: 640, height: 360, background: '#0f3a4c' },
    view: { kind: 'flat', tile: { width: 64, height: 22 } },
    layers: [
      { id: LAYER, name: 'Break', fixed: true, parallax: { x: 1, y: 1 }, opacity: 100, visible: true },
    ],
    copies: copies.map((copy, i) => ({ id: `c_break_${i + 1}`, ...copy })),
    ...{ values: [], useSharedRules: false, cameraStart: { x: 320, y: 180 } },
    rules: {
      items: [
        rule(
          'How the coach takes it.',
          [when('scene.starts')],
          [
            set('$shown', '0'),
            show('break_coach', 'k_break_coach_sure'),
            act('sound.play', { sound: sound('whistle'), volume: 80 }),
          ],
          {
            rules: [
              rule(
                'In front.',
                [is('$us > $them')],
                [
                  show('break_coach', 'k_break_coach_pleased'),
                  act('sound.play', { sound: sound('cheer'), volume: 100 }),
                ],
              ),
              rule('Behind.', [is('$us < $them')], [show('break_coach', 'k_break_coach_worried')]),
            ],
          },
        ),
        rule(
          'The end has a picture: won, lost, or won after being two scores behind. A draw keeps the paper and the coach.',
          [when('scene.starts'), is('$interval = "full"'), is('$us != $them')],
          [
            act('copy.show', { who: who('break_end') }),
            show('break_end', 'k_break_end_lost'),
            ...['break_coach', 'break_note', 'break_says'].map((name) =>
              act('copy.hide', { who: who(name) }),
            ),
          ],
          {
            rules: [
              rule('Won.', [is('$us > $them')], [show('break_end', 'k_break_end_won')]),
              rule(
                'After all that.',
                [is('$us > $them'), is('$most_behind > 8')],
                [show('break_end', 'k_break_end_comeback')],
              ),
            ],
          },
        ),
        rule('How long it has been shown.', [], [set('$shown', '$shown + 1 / 60')]),
        ...keyRules('break'),
        rule(
          'On with it: any key; or by itself, if nobody is there.',
          [
            is('$interval != "full"'),
            either(...anyKey().map((one) => [is('$shown > 0.7'), one]), [is('$shown > 20')]),
          ],
          [set('$interval', '""'), set('$quarter', '$quarter + 1'), set('$clock', '$length')],
          { rules: onwards().slice(1) },
        ),
        rule(
          'Another match: any key. The board stays until then.',
          [is('$interval = "full"'), is('$shown > 1.5'), either(...anyKey().map((one) => [one]))],
          [act('game.restart')],
        ),
        rule('Nobody there: the end of the match.', [is('$interval = "full"'), is('$shown > 30')], [], {
          rules: (
            [
              ['Ours.', '>', 'won'],
              ['Theirs.', '<', 'lost'],
              ['Nobody’s.', '=', 'neither'],
            ] as const
          ).map(([note, than, result]) =>
            rule(
              note,
              [is(`$us ${than} $them`)],
              [
                act('game.end', {
                  result,
                  words: f('"Lamplighters " & $us & ", Quarrymen " & $them'),
                }),
              ],
            ),
          ),
        }),
      ],
    },
  }
}
