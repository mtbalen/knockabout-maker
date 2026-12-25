// The play clock and what it is for: when to snap, a feint in the voice, letting the clock run, the last seconds of a
// half, and throws on time. Both teams go by the same rules; only who decides is different.
import type { Rule, Thing } from '@knockabout/model'
import { KEY } from './controls.ts'
import {
  act,
  add,
  becomes,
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
  when,
  who,
  words,
} from './parts.ts'
import { sayLive } from './says.ts'

const phase = (name: string) => is(`$phase = "${name}"`)
const ours = () => is('$attacker = "person"')
const theirs = () => is('$attacker = "computer"')
const play = (name: string, volume = '100') => act('sound.play', { sound: sound(name), volume: f(volume) })
/** For the first few cards of somebody's first match there is no hurry at all. */
const LEARNS = 6

/** The numbers at the start. Learned, Clock on and Rivals are remembered from match to match. */
export const CLOCK_VALUES = {
  ...{ 'Play length': 15, 'Play clock': 15, Counts: false, 'Clock pace': 1, Left: 15, Count: 0 },
  // Since the teams have lined up; and when the computer snaps: after so long, or with so much left on the clock.
  ...{ Waited: 0, 'Snap after': 1, 'Snap left': 3, 'Waits out': false },
  // How much later defenders read a play that finds them on their way, in seconds, if nobody is in place yet.
  'Not set': 0.18,
  'Out of place': 1,
  ...{ Shows: 1.8, Creep: 8 },
  // The feint: how often somebody jumps, how often one of the team's own does, and how often they have heard it.
  ...{ Jumps: 0.24, 'Own jumps': 0.04, 'Heard us': 0, 'Heard them': 0, 'Feints at': 99, Dead: false },
  // The throw, against the moment when the receiver turns: early is below nothing.
  ...{
    'Off the beat': 0,
    'On time': false,
    'Is late': false,
    'In a hurry': false,
    'No time': false,
    'Live good': true,
    'Most behind': 0,
    Turn: 0,
    'All look': true,
    'Phase looked': '',
    'Blockers look': true,
    'Was in air': false,
    'Up there': false,
    'At foot': false,
    'Taken why': '',
    Tapped: false,
  },
}
export const REMEMBERED = { Learned: 0, 'Clock on': true, Rivals: 2 }

export const clockThings: Thing[] = [
  thing('stopwatch', 'Stop-watch on the board', [flatLook('watch')]),
  words('board_play', 'Play clock', 26, 15, { align: 'left' }),
  thing('late_plate', 'Plate behind the clock, late in a half', [flatLook('late-plate')]),
  thing('count_disc', 'Disc behind the last five', [flatLook('count-disc')]),
  words('count', 'The last five seconds', 60, 34),
  words('voice', 'The voice at the line', 70, 17, { colour: '#ffd24a' }),
]

/** Which seconds are counted, and how fast. Before the rules that choose and snap, so that a press in time counts. */
export const playClockRules = (): Rule[] => [
  rule('The cards are up: a full play clock.', becomes('call'), [
    set('$play_clock', '$play_length'),
    set('$count', '0'),
  ]),
  rule(
    'Is it counting? Not for the try after a touchdown, not while somebody is new here, and not if you switched it off. The Quarrymen at the line always count.',
    [],
    [
      set(
        '$counts',
        `not $no_time and ($phase = "set" and $side = "defence" or ($phase = "call" or $phase = "set") and $clock_on and $learned >= ${LEARNS} and $choosing != "extra" and $kind != "two" and $interval = "" and $picture = "")`,
      ),
      set('$clock_pace', '1'),
    ],
  ),
  rule(
    'One more card that somebody new has seen.',
    [...becomes('call'), is('$hands = "person"'), is('$choosing = "plays"')],
    [set('$learned', `min(${LEARNS + 1}, $learned + 1)`)],
  ),
  rule(
    'In front, whoever has the ball may let the clock run at the line: you hold Down. Both clocks go five times as fast, and twice as fast in the last five seconds.',
    [
      phase('set'),
      is('$running = yes'),
      is('$counts = yes'),
      either(
        [ours(), when('input.held', { control: 'i_down' })],
        [theirs(), is('$waits_out = yes'), is('$waited > 0.5')],
      ),
    ],
    [set('$clock_pace', 'if($play_clock > 5, 5, 2)')],
  ),
  rule('It counts.', [is('$counts = yes')], [set('$play_clock', 'max(0, $play_clock - $clock_pace / 60)')]),
  rule(
    'How long it is until something happens: your snap, or theirs. When they hurry, they hurry you.',
    [is('$counts = yes')],
    [
      set(
        '$left',
        'if($phase = "set" and $side = "defence", 99, if($side = "attack", $play_clock, $play_clock - if($late, $play_length - 6, 3)))',
      ),
      set('$count', 'if($left > 5, 0, ceil($left))'),
    ],
  ),
  rule('Not counting: nothing to show.', [is('$counts = no')], [set('$count', '0')]),
  ...[5, 4, 3, 2, 1].map((n) =>
    rule(`${n}.`, [is(`$count = ${n}`)], [play(`tick-${n}`, '70')], { pace: { kind: 'once' } }),
  ),
  rule(
    'No card in time: to the line as you are. The flag comes next.',
    [
      phase('call'),
      ours(),
      is('$counts = yes'),
      is('$play_clock <= 0'),
      is('$chosen = 0'),
      is('$choice = 0'),
    ],
    [set('$choosing', '"plays"'), set('$kind', '"play"'), set('$chosen', '$pick')],
  ),
  rule(
    'They do not wait for your call: then it is what the coach says.',
    [
      phase('call'),
      theirs(),
      is('$hands = "person"'),
      is('$counts = yes'),
      is('$left <= 0'),
      is('$choosing = "plays"'),
      is('$chosen = 0'),
    ],
    [set('$chosen', '$pick')],
  ),
  rule(
    'How far behind we have been.',
    [is('$them - $us > $most_behind')],
    [set('$most_behind', '$them - $us')],
  ),
  rule('Time at the line.', [phase('set')], [set('$waited', '$waited + 1 / 60')]),
  rule(
    'The match clock runs out before the snap: there is no more play in this quarter. That is what letting it run is for.',
    [phase('set'), is('$running = yes'), is('$clock <= 0'), is('$no_time = no')],
    [
      set('$no_time', 'yes'),
      act('timer.start', { name: 'No time', seconds: 1.3 }),
      act('timer.start', { name: 'Banner', seconds: 1.3 }),
      act('text.set', { who: who('banner_words'), text: 'The clock has run out!' }),
      show('banner', 'k_banner_ours'),
      play('whistle', '100'),
    ],
    { pace: { kind: 'once' } },
  ),
  rule(
    'In red, if you are behind in the last quarter.',
    [is('$no_time = yes'), is('$quarter >= 4'), is('$us < $them')],
    [show('banner', 'k_banner_theirs')],
  ),
  rule(
    'And the quarter is over.',
    [is('$no_time = yes'), when('timer.finishes', { name: 'No time' })],
    [set('$no_time', 'no'), set('$phase', '"call"')],
  ),
]

/** A flag before the snap: the play is not played, and the same try comes again. */
const deadBall = (foul: string) => [set('$foul', `"${foul}"`), set('$dead', 'yes'), set('$carrier', '0')]
/** At the line, after the rule for the snap. `end` blows the whistle. */
export const atTheLine = (end: () => Rule['do']): Rule[] => [
  rule(
    'Zero, and no snap: delay of game.',
    [phase('set'), ours(), is('$counts = yes'), is('$play_clock <= 0'), is('$no_time = no')],
    [...deadBall('delay'), ...end()],
  ),
  rule(
    'The feint: a voice as if for the snap. You: B. They: now and then, and more often when a few yards are all they need.',
    [
      phase('set'),
      is('$kind = "play"'),
      is('$waited > 0.5'),
      is('$no_time = no'),
      not('timer.isRunning', { name: 'Voice' }),
      either([ours(), when('input.pressed', { control: 'i_two' })], [theirs(), is('$waited >= $feints_at')]),
    ],
    [
      act('timer.start', { name: 'Voice', seconds: 0.9 }),
      act('timer.start', { name: 'Twitch', seconds: 0.2 }),
      set('$feints_at', '99'),
      play('hut'),
    ],
  ),
  rule(
    'Does somebody fall for it? Less often each time that they have heard it. And now and then it is one of your own.',
    [phase('set'), when('timer.finishes', { name: 'Twitch' })],
    [
      set('$draw', 'random(0, 1)'),
      set('$stick', '$jumps * pow(0.6, if($side = "attack", $heard_us, $heard_them))'),
      add('$heard_us', 'if($side = "attack", 1, 0)'),
      add('$heard_them', 'if($side = "attack", 0, 1)'),
    ],
    {
      rules: [
        rule(
          'One of them jumps over the line.',
          [is('$draw < $stick')],
          [...deadBall('jumped'), set('$jumper', 'randomWhole(0, 3)'), ...end()],
        ),
        rule(
          'One of the team’s own moves too soon.',
          [is('$draw >= $stick'), is('$draw < $stick + $own_jumps')],
          [...deadBall('moved'), set('$jumper', 'randomWhole(1, 5)'), ...end()],
        ),
      ],
    },
  ),
  rule(
    'Whoever jumped is seen where they should not be.',
    [phase('over'), is('$dead = yes'), is('$since < 0.3')],
    [],
    {
      rules: [
        rule('One of them.', [is('$foul = "jumped"'), is('D.slot = $jumper')], [set('D:speedY', '75')]),
        rule('One of ours.', [is('$foul = "moved"'), is('A.slot = $jumper')], [set('A:speedY', '-45')]),
      ],
    },
  ),
]

/** Everybody walks to their place. A quick snap finds some of them on the way. */
export const gettingSet = (): Rule[] => [
  rule(
    'Their places are clear, but they are not there yet: the line first, then those behind, the deep ones last. After no huddle all of it takes longer.',
    becomes('set'),
    [
      set('$waited', '0'),
      set('$dead', 'no'),
      set('$jumper', '-1'),
      set('D.stand_x', 'D:x'),
      set('D.stand_y', 'D:y'),
      set(
        'D.set_at',
        'if(D.slot < 4, 0.45, if(D.slot < 6, 0.75, 1)) + 0.4 * random(0, 1) + if($quick_again, 0.45, 0)',
      ),
      set('D:y', 'D:y - $out_of_place * if(D.slot < 4, 1.1, if(D.slot < 6, 2, 2.8)) * $yard'),
      set('D:x', 'D:x + (random(0, 1) - 0.5) * 2 * $out_of_place * if(D.slot < 4, 0.3, 1.2) * $yard'),
      // When the computer snaps. In a hurry it does so at once; two scores in front, or late and in front, not before it must.
      set('$waits_out', '$running and ($drains or $quarter >= 4 and $behind < 0 and $clock < 70)'),
      set('$snap_after', 'if($late, 0.55, 0.9 + 0.9 * random(0, 1))'),
      set('$snap_left', '1.5 + 2.5 * random(0, 1)'),
      set(
        '$feints_at',
        'if($hands = "person" and $side = "attack" or $late or $kind != "play" or random(0, 1) > if($down > 2 and $to_go <= 6, 0.35, 0.05), 99, 0.8)',
      ),
      set('$snap_after', 'if($feints_at < 9, max(1.5, $snap_after), $snap_after)'),
      // What they have heard is slowly forgotten.
      set('$heard_us', 'max(0, $heard_us - if($side = "attack", 0.12, 0))'),
      set('$heard_them', 'max(0, $heard_them - if($side = "attack", 0, 0.12))'),
    ],
  ),
  rule('Each to their place.', [phase('set')], [set('D:speedX', '0'), set('D:speedY', '0')], {
    rules: [
      rule(
        'On the way.',
        [is('D.set_at > $waited')],
        [
          set('D:speedX', '(D.stand_x - D:x) / max(1 / 60, D.set_at - $waited)'),
          set('D:speedY', '(D.stand_y - D:y) / max(1 / 60, D.set_at - $waited)'),
        ],
      ),
    ],
  }),
  rule(
    'Wait, and they show what they mean to do: whoever comes creeps up to the line, and the deep ones step back. Then they return to their places, so that waiting shows something and gives nothing away for good.',
    [phase('set'), is('$waited > $shows'), is('$waited < $shows + 1.4')],
    [],
    {
      rules: [
        rule(
          'They come.',
          [is('D.slot > 3'), is('D.does = "rush"')],
          [set('D:speedY', 'if($waited < $shows + 0.7, 1, -1) * $creep')],
        ),
        rule(
          'Back a little.',
          [is('$call = 1'), is('D.deep = yes')],
          [set('D:speedY', 'if($waited < $shows + 0.7, -1, 1) * $creep')],
        ),
      ],
    },
  ),
  rule(
    'The snap finds them on their way: whoever is not in place reads the play later. Not the deep ones: a quick snap is worth some yards, not a free touchdown.',
    [...becomes('back'), is('$kind = "play"')],
    [set('D.reads', 'D.reads + if(D.deep, 0, $not_set) * clamp((D.set_at - $waited) / 0.6, 0, 1)')],
  ),
]

/** Follows the rule that decides who has the ball. */
export const timingWord = (): Rule[] => [
  rule(
    'Afterwards, a word about it, always in the same place under the board, where nobody runs through it. On time and not caught all the same: no word, for it was well defended.',
    [
      is('$kind = "play"'),
      is('$side = "attack"'),
      when('timer.finishes', { name: 'Flight' }),
      either([is('$on_time and $caught = yes')], [is('$is_late = yes')], [is('$too_soon = yes')]),
    ],
    [...sayLive(f('if($on_time, "On time!", if($is_late, "Late", "Too soon"))'), '$on_time', 1.1)],
  ),
]

/** What a throw at the right moment is worth. After the throw itself. */
export const timingRules = (): Rule[] => [
  rule('A new play: nothing thrown yet.', becomes('set'), [set('$on_time', 'no'), set('$is_late', 'no')]),
  rule(
    'Against the moment when that receiver turns: a third of a second either way is on time.',
    [...becomes('air'), is('A.slot = $thrown_to')],
    [
      set('$off_the_beat', '$t - A.ready_at'),
      set('$on_time', '$off_the_beat >= -0.35 and $off_the_beat <= 0.35'),
      set('$is_late', '$off_the_beat > 0.9'),
      // On time it comes as near as it can to where it was meant. Too soon or too late, less near; late, they have closed in as well.
      set('$misses_by', '$misses_by * if($on_time, 1, if($is_late, 1.5, 1.2))'),
    ],
  ),
]

const hintIs = (text: string) => [
  act('text.set', { who: who('hint'), text }),
  act('copy.show', { who: who('hint_band') }),
]
const SHORT_ATTACK =
  'if($behind < 0, "Slow. Let it run.", if($pick = 1 or $pick = 3 or $pick = 6 or $pick = 7, "Now! Out at the side!", "Now! Throw it!"))'
const SHORT_DEFENCE = 'if($behind < 0, "Get the ball back!", if($pick = 1, "Stay deep!", "Stop them now!"))'
/** What is seen and heard of all this. */
export const clockLooks = (): Rule[] => [
  rule(
    'The last twenty seconds of a half.',
    [],
    [set('$in_a_hurry', '($quarter = 2 or $quarter >= 4) and $clock <= 20 and $clock > 0')],
  ),
  rule(
    'A red plate behind the clock, and the people behind the goals on their feet.',
    [],
    [
      set('late_plate:opacity', 'if($in_a_hurry, 100, 0)'),
      set('late_plate:size', 'if(mod($clock, 1) > 0.75, 106, 100)'),
      set('crowd_far:y', '24 - if($in_a_hurry, 5 * abs(sin($clock * 420)), 0)'),
      set('crowd_near:y', '1392 - if($in_a_hurry, 5 * abs(sin($clock * 420)), 0)'),
    ],
  ),
  rule(
    'And they get louder.',
    [is('$in_a_hurry = yes'), is('$picture = ""'), when('time.every', { seconds: 1.7 })],
    [play('roar', '30 + (20 - $clock) * 2.5')],
  ),
  rule(
    'The coach has no time for long words.',
    [phase('call'), is('$in_a_hurry = yes'), is('$choosing = "plays"')],
    [set('$why', `if($side = "attack", ${SHORT_ATTACK}, ${SHORT_DEFENCE})`)],
  ),
  rule(
    'The first card with the clock on: he says so.',
    [
      phase('call'),
      is('$counts = yes'),
      is(`$learned = ${LEARNS}`),
      is('$side = "attack"'),
      is('$choosing = "plays"'),
    ],
    [set('$why', '"Now the small clock counts. Start before zero."')],
  ),
  rule(
    'The last five, large: beside the word Attack while the cards are up, and over the field at the line.',
    [],
    [
      set('count:opacity', 'if($count > 0, 100, 0)'),
      set('count_disc:opacity', 'if($count > 0, 100, 0)'),
      act('text.set', { who: who('count'), text: f('$count & ""') }),
      set('count:x', 'if($phase = "call", 122, 320)'),
      set('count:y', 'if($phase = "call", 53, 58)'),
      set('count_disc:x', 'if($phase = "call", 122, 320)'),
      set('count_disc:y', 'if($phase = "call", 53, 58)'),
      // Each second lands large, and settles.
      set('count_disc:size', '100 + 28 * max(0, 1 - 5 * (ceil($left) - $left))'),
      set('count:size', '100 + 28 * max(0, 1 - 5 * (ceil($left) - $left))'),
    ],
  ),
  rule(
    'The voice.',
    [],
    [
      act('text.set', { who: who('voice'), text: 'HUT!' }),
      act('copy.moveTo', { who: who('voice'), x: f('362'), y: f('$line_y + 2.2 * $yard') }),
      act('copy.hide', { who: who('voice') }),
    ],
    {
      rules: [rule('Heard.', [is('timeLeft("Voice") > 0.35')], [act('copy.show', { who: who('voice') })])],
    },
  ),
  rule(
    'At the line, at the foot of the picture: what they show, once you have waited for it.',
    [phase('set'), ours(), is('$no_time = no'), is('$waited > $shows'), is('$waited < $shows + 5')],
    hintIs('').slice(1),
    {
      rules: [
        [1, 'They show: three stay deep.'],
        [2, 'They show: a crowded line, and one for each receiver.'],
        [3, 'They show: two deep, five on the short ones.'],
        [5, 'They show: six are coming, and one for each receiver!'],
      ].map(([call, text]) =>
        rule(
          `Call ${call}.`,
          [is(`$call = ${call}`)],
          [act('text.set', { who: who('hint'), text: `${text}` })],
        ),
      ),
    },
  ),
  rule(
    'Late and in front: how to let the clock run.',
    [phase('set'), ours(), is('$waits_out = yes'), is('$counts = yes')],
    [
      ...hintIs('').slice(1),
      act('text.set', {
        who: who('hint'),
        text: f(
          `if($count > 0, "Start the play before zero!", if($clock_pace > 1, "The clock runs. Let go, and start the play before zero!", "In front: hold " & ${KEY.down} & " and the clock runs."))`,
        ),
      }),
    ],
  ),
  rule(
    'And when they do it.',
    [phase('set'), is('$side = "defence"'), is('$clock_pace > 1')],
    [
      ...hintIs('').slice(1),
      act('text.set', { who: who('hint'), text: 'They are in front, and let the clock run.' }),
    ],
  ),
  rule('Off it goes with the snap.', becomes('back'), [
    act('copy.hide', { who: who('hint_band') }),
    act('text.set', { who: who('hint'), text: '' }),
  ]),
  rule(
    'The play clock, on or off: your choice, and it is remembered.',
    [when('button.pressed', { who: who('clock_button') }), not('input.held', { control: 'i_one' })],
    [
      set('$clock_on', 'not $clock_on'),
      set('$learned', `if($clock_on, ${LEARNS + 1}, $learned)`),
      set('$play_clock', '$play_length'),
    ],
  ),
]
/** On the board: the seconds, or a line while nothing is counted. */
export const PLAY_CLOCK = 'if($counts, ceil($play_clock) & "", if($clock_on, "–", "off"))'
