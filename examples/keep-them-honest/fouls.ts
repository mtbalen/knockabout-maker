// Light fouls. Two are luck, two are something somebody did, and none takes a touchdown away. Whoever was wronged gets
// what is better for them, without being asked.
import type { Rule } from '@knockabout/model'
import { act, becomes, becomesAny, either, f, is, rule, set, sound, when, who } from './parts.ts'
import { sayLive } from './says.ts'

// Fouls are judged in the one step in which the play ends, and never again. "When Phase becomes" is not enough for that:
// a rule that begins so runs when ALL its conditions start to be true, which could be a second later, when the banner has
// already said something else.
const over = () => [is('$judging = yes'), is('$kind = "play"'), is('$scored = no')]
const flagAt = (x: string, y: string) => [
  act('copy.moveTo', { who: who('flag'), x: f(x), y: f(y) }),
  act('copy.show', { who: who('flag') }),
]
/** Fouls is the chance of off-side, and of holding, in each play: 0.012, or 0.03 by the book. */
export const foulRules = (): Rule[] => [
  rule('A new play: no foul yet.', becomesAny('set', 'kick'), [
    set('$foul', '""'),
    set('$stands', 'no'),
    act('copy.hide', { who: who('flag') }),
  ]),
  rule(
    'The snap. Now and then somebody jumped too soon, or will hold on to a shirt.',
    [...becomes('back'), is('$kind = "play"')],
    [
      set('$draw', 'random(0, 1)'),
      set('$arm_hit', 'random(0, 1)'),
      set('$foul', 'if($draw < $fouls, "off-side", if($draw < 2 * $fouls, "holding", ""))'),
    ],
    {
      rules: [
        rule(
          'Off-side is seen at once: whatever happens now, those with the ball cannot lose by it.',
          [is('$foul = "off-side"')],
          [
            ...flagAt('320 + 5 * $yard', '$line_y - $yard'),
            ...sayLive(
              f('if($side = "attack", "Off-side: a free play", "Off-side by us!")'),
              '$side = "attack"',
            ),
            act('sound.play', { sound: sound('whistle'), volume: 25 }),
          ],
        ),
      ],
    },
  ),
  rule('The play is over: was there a foul?', becomes('over'), [set('$judging', 'yes')]),
  rule(
    'Out at the side: how near is each of them, and how fast do they come?',
    [...over(), is('$foul = ""'), either([is('$mark_x < 27.5')], [is('$mark_x > 613')])],
    [
      set('D.score', 'if(D.down > 0 or D.with > -1, 99, distance(D:x, D:y, $ball_x, $ball_y) / $yard)'),
      set(
        'D.comes',
        '((D:speedX - $ball_speed_x) * ($ball_x - D:x) + (D:speedY - $ball_speed_y) * ($ball_y - D:y)) / max(1, D.score) / $yard / $yard',
      ),
    ],
    {
      rules: [
        rule(
          'A dive already begun cannot be stopped; and now and then somebody on the run does not stop. That is too late.',
          [
            is('D.score = lowest(D.score)'),
            is('D.score < 2.4'),
            // From the field side, so that everybody sees the runner pushed further out.
            is('(D:x - $ball_x) * (320 - $ball_x) > 0'),
            either(
              [is('D.lunges > 0')],
              [is('D.slot = $mine'), when('timer.isRunning', { name: 'Dive' })],
              [is('D.slot != $mine'), is('D.comes > 2'), is('$arm_hit < 8 * $fouls')],
            ),
          ],
          [
            set('$foul', '"too late"'),
            // It is a hit like any other to look at, only it comes after the whistle. The play itself is not touched.
            set('$tackler', 'D.slot'),
            set('$hit_x', '($ball_x - D:x) / max(1, D.score * $yard)'),
            set('$hit_y', '($ball_y - D:y) / max(1, D.score * $yard)'),
            set('$force', 'clamp(D.comes + 6, 9, 14)'),
          ],
        ),
      ],
    },
  ),
  rule(
    'A ball knocked down, or dropped with somebody there: sometimes the arm was hit before the ball was there.',
    [
      ...over(),
      is('$foul = ""'),
      is('$incomplete = yes'),
      is('$lost_it = no'),
      either([is('$knocked = yes')], [is('$near_them < 1.1'), is('$near_us < 2.2')]),
      is('$arm_hit < 8 * $fouls'),
    ],
    [set('$foul', '"too early"')],
  ),
  rule(
    'Does it count? Off-side, only if the play was worth less than five yards. Holding, only if it gained something.',
    [...over(), is('$foul != ""')],
    [
      set(
        '$stands',
        'if($dead, yes, if($foul = "off-side", $lost_it or $incomplete or $safety or $gain < 5 and $gain < $to_go, if($foul = "holding", not $lost_it and not $incomplete and not $safety and $gain > 0 and ($down < 4 or $gain >= $to_go), not $lost_it)))',
      ),
      // How far the ball is carried from where the play began. Near a goal line it is half of what is left.
      set(
        '$walk',
        'if($foul = "delay" or $foul = "moved", -1 * min(5, $line / 2), if($foul = "off-side" or $foul = "jumped", min(5, (100 - $line) / 2), if($foul = "holding", -1 * min(10, $line / 2), if($foul = "too early", min(clamp(($line_y - $land_y) / $yard, 1, 15), max(99 - $line, (100 - $line) / 2)), max($gain, min($gain + 10, 99 - $line))))))',
      ),
    ],
  ),
  rule(
    'If so, nothing else that happened does.',
    [is('$judging = yes'), is('$stands = yes')],
    [
      ...['lost_it', 'run_back', 'safety', 'sacked', 'fumbled', 'fell_on_it', 'taken'].map((name) =>
        set(`$${name}`, 'no'),
      ),
      set('$running', 'no'),
      act('timer.start', { name: 'After', seconds: 2.4 }),
    ],
    {
      rules: [
        rule(
          'The flag lies where it was. For off-side it lies there since the snap.',
          [is('$foul = "too early"')],
          flagAt('$land_x - 16', '$land_y + 9'),
        ),
        rule(
          'Before the snap: beside the line, where the official stands.',
          [is('$dead = yes')],
          flagAt('320 + 6 * $yard', '$line_y + 5 * $yard'),
        ),
        rule(
          'The others are seen at the runner.',
          [is('$dead = no'), is('$foul != "too early"'), is('$foul != "off-side"')],
          flagAt('$ball_x - if($ball_x > 320, 1, -1) * 26', '$ball_y + 14'),
        ),
      ],
    },
  ),
  rule('Judged, once.', [is('$judging = yes')], [set('$judging', 'no')]),
]
/** What the banner says of it. */
export const FOUL_SAID =
  'if($foul = "delay", "Delay of game: " & round(0 - $walk) & " yards back", if($foul = "jumped", if($side = "attack", "They jumped! ", "We jumped! ")& round($walk) & " yards", if($foul = "moved", "Moved too soon: " & round(0 - $walk) & " yards back", if($foul = "off-side", "Off-side: " & round($walk) & " yards", if($foul = "holding", "Holding: " & round(0 - $walk) & " yards back", if($foul = "too early", "Hit too early! First down", "Hit too late! First down"))))))'
