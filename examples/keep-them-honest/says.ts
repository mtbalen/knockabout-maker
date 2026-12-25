// What is said while the ball is live. Nothing may lie over the field where players are, so it is one small line in one
// place, right under the score board. Large words wait for the whistle, and then keep clear of the one with the ball.
import type { Rule, Thing } from '@knockabout/model'
import { act, becomes, either, f, flatLook, is, rule, set, show, thing, when, who, words } from './parts.ts'

const phase = (name: string) => is(`$phase = "${name}"`)
/** In the middle, under the board. */
export const LIVE_AT = { x: 320, y: 42 }
export const liveThings: Thing[] = [
  thing('live_plate', 'Plate of the small line', [
    flatLook('live-good', 'Good'),
    flatLook('live-bad', 'Bad'),
  ]),
  words('live', 'Said during a play', 140, 13),
]
/** Say it, for a second or so. `good` is a comparison: is it good news for us? */
export const sayLive = (words: string | { f: string }, good: string, seconds = 1.2): Rule['do'] => [
  act('text.set', { who: who('live'), text: words }),
  set('$live_good', good),
  act('timer.start', { name: 'Live', seconds }),
]
const PLAYS =
  'if($family = 1, "up the middle", if($family = 3, "round the end", if($family = 2, "a short pass", "a long pass")))'
/** Only this much while the ball is live. Which kind of play it was is said after the whistle. */
export const READ_IT = f('if($side = "defence", "You read it!", "They read it!")')

export const liveRules = (): Rule[] => [
  rule(
    'The small line under the board: there for as long as it was said for, and until the whistle.',
    [],
    [act('copy.hide', { who: who('live') }), act('copy.hide', { who: who('live_plate') })],
    {
      rules: [
        rule(
          'Now. The plate is teal for good news and red for bad, and the words say which too.',
          [
            when('timer.isRunning', { name: 'Live' }),
            either(...['back', 'air', 'run', 'return', 'loose'].map((name) => [phase(name)])),
          ],
          [
            act('copy.show', { who: who('live') }),
            act('copy.show', { who: who('live_plate') }),
            show('live_plate', 'k_live_bad'),
          ],
          {
            rules: [rule('Good.', [is('$live_good = yes')], [show('live_plate', 'k_live_good')])],
          },
        ),
      ],
    },
  ),
  rule(
    'Your throw is on its way: there is nothing to press, so nothing lies at the foot of the picture, where the passer is.',
    [...becomes('air'), is('$side = "attack"')],
    [act('text.set', { who: who('hint'), text: '' }), act('copy.hide', { who: who('hint_band') })],
  ),
  rule(
    'And why a throw was taken, for whoever threw it.',
    [
      phase('over'),
      is('$taken = yes'),
      is('$kind = "play"'),
      is('$fumbled = no'),
      is('$side = "attack"'),
      is('$picture = ""'),
      // Not in the first moment: the camera may still be on its way to the one with the ball.
      is('$since > 0.4'),
    ],
    [
      act('text.set', { who: who('hint'), text: f('"Taken: " & $taken_why') }),
      act('copy.show', { who: who('hint_band') }),
    ],
  ),
  rule(
    'After the whistle, in full, at the foot of the picture: they had called what stops it. That is what the game is about.',
    [
      phase('over'),
      is('$read_it = yes'),
      is('$kind = "play"'),
      is('$dead = no'),
      is('$picture = ""'),
      // Not in the first moment: the camera may still be on its way to the one with the ball.
      is('$since > 0.4'),
      // Late and behind, the words about no huddle have to have their turn too.
      is('$since < if($quarter >= 3 and $them > $us and $side = "attack", 1.5, 99)'),
    ],
    [
      act('text.set', {
        who: who('hint'),
        text: f(
          `if($side = "defence", "You read it: ", "They read it: ") & ${PLAYS} & if($side = "defence", ", just what you called.", ", just what they called. Show something else.")`,
        ),
      }),
      act('copy.show', { who: who('hint_band') }),
    ],
  ),
  rule(
    'The banner after the whistle: at the top, or at the foot if the ball lies in the upper half of the picture. For kicks at the foot, for they are to be seen. Settled at the whistle.',
    becomes('over'),
    [
      // From far away the picture still moves on, and whoever lies there comes down in it.
      set('$up_there', '($ball_y - [camera.y]) * [camera.zoom] / 100 < if($camera = "always wide", -40, 12)'),
      set('$at_foot', '$kind = "goal" or $kind = "point" or $ball_y < 160 or $up_there'),
      set('banner:y', 'if($at_foot, 262, 34)'),
      set('banner_words:y', 'if($at_foot, 284.5, 56.5)'),
    ],
  ),
]
