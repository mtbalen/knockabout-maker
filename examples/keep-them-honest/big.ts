// The big pictures: a touchdown, a big stop, a ball picked off, the last kick. Each is a scene of its own, because a scene loads the
// pictures of its own Things and no others: beside a whole match they would not fit in memory. The match says who it was
// ($hero, $hero_body), comes here for less than two seconds, and goes on where it was.
import type { CopyPlacement, Group, Look, Rule, Scene, Thing } from '@knockabout/model'
import { anyKey, onwards } from './match.ts'
import { act, either, is, look, pictures, rule, set, show, sound, thing, valueId, when } from './parts.ts'

const MOMENTS = [
  { id: 'bt_l', sheet: 'big-touchdown-l', moment: 'touchdown', side: 'l', name: 'Touchdown, Lamplighters' },
  { id: 'bt_q', sheet: 'big-touchdown-q', moment: 'touchdown', side: 'q', name: 'Touchdown, Quarrymen' },
  { id: 'bs_l', sheet: 'big-stop-l', moment: 'stop', side: 'l', name: 'Big stop, Lamplighters' },
  { id: 'bs_q', sheet: 'big-stop-q', moment: 'stop', side: 'q', name: 'Big stop, Quarrymen' },
  { id: 'bp_l', sheet: 'big-picked-l', moment: 'picked', side: 'l', name: 'Picked off, Lamplighters' },
  { id: 'bp_q', sheet: 'big-picked-q', moment: 'picked', side: 'q', name: 'Picked off, Quarrymen' },
  { id: 'bk_lg', sheet: 'big-kick-l-good', moment: 'good', side: 'l', name: 'Last kick, Lamplighters: good' },
  {
    id: 'bk_lm',
    sheet: 'big-kick-l-missed',
    moment: 'missed',
    side: 'l',
    name: 'Last kick, Lamplighters: missed',
  },
  { id: 'bk_qg', sheet: 'big-kick-q-good', moment: 'good', side: 'q', name: 'Last kick, Quarrymen: good' },
  {
    id: 'bk_qm',
    sheet: 'big-kick-q-missed',
    moment: 'missed',
    side: 'q',
    name: 'Last kick, Quarrymen: missed',
  },
] as const
type Moment = (typeof MOMENTS)[number]
/** The numbers are drawn for the second picture of the player. For the first and the third they lie elsewhere. */
const SHIFTS: Partial<Record<string, readonly (readonly [number, number])[]>> = {
  bt_q: [
    [0.5, -6],
    [0, 0],
    [0.5, -3.5],
  ],
  touchdown: [
    [-1, 13],
    [0, 0],
    [-0.5, 6],
  ],
  stop: [
    [0, 9],
    [0, 0],
    [0, 4],
  ],
  picked: [
    [-23.5, 11],
    [0, 0],
    [9, 5],
  ],
}
const isKick = ({ moment }: Moment) => moment === 'good' || moment === 'missed'
const three = ['First', 'Second', 'Third']
const MIDDLE = { x: 320, y: 180 }

/** What is on one sheet, from the back to the front. */
function partsOf(one: Moment) {
  const { sheet } = one
  const names = Object.keys(pictures[sheet]!.looks)
  const some = (start: string) => names.filter((name) => name.startsWith(start))
  return {
    behind: ['back', 'crowd', ...(isKick(one) ? [] : ['people'])].filter((name) => names.includes(name)),
    player: [...(isKick(one) ? ['people'] : []), 'hero', ...some('skin-'), ...some('mark-')],
    numbers: some('number-').map((name) => name.slice(7)),
  }
}
/** A part of the player has three Looks of one picture each, so that all parts change in the same step. */
function threeLooks(sheet: string, name: string, id: string): Look[] {
  const whole = look(sheet, name, {}, id)
  const [facing] = whole.facings
  const frames = facing && 'frames' in facing ? facing.frames : []
  return three.map((word, i) => ({
    ...whole,
    ...{ id: `k_${id}_${word.toLowerCase()}`, name: word, facings: [{ frames: [frames[i]!] }] },
  }))
}
const BALL = [0, 1, 2, 3]
/** Where the ball is: held, struck, up, and there. */
function ballLook({ sheet, id }: Moment, i: number): Look {
  const whole = look(sheet, 'ball', {}, id)
  const [facing] = whole.facings
  const frames = facing && 'frames' in facing ? facing.frames : []
  return { ...whole, id: `k_${id}_ball_${i}`, name: `Ball ${i + 1}`, facings: [{ frames: [frames[i]!] }] }
}
const plain = (text: string) => text.replaceAll('-', '_')

export const bigThings: Thing[] = MOMENTS.flatMap((one) => {
  const { behind, player, numbers } = partsOf(one)
  const named = (part: string) => `${one.name}: ${part.replace('-', ' ')}`
  return [
    ...behind.map((part) => thing(`${one.id}_${part}`, named(part), [look(one.sheet, part, {}, one.id)])),
    ...player.map((part) =>
      thing(`${one.id}_${plain(part)}`, named(part), threeLooks(one.sheet, part, `${one.id}_${plain(part)}`)),
    ),
    ...(numbers.length
      ? [
          thing(
            `${one.id}_number`,
            named('number'),
            numbers.map((n) => look(one.sheet, n, {}, `${one.id}_n`, `number-${n}`)),
          ),
        ]
      : []),
    ...(isKick(one)
      ? [
          thing(
            `${one.id}_ball`,
            named('ball'),
            BALL.map((i) => ballLook(one, i)),
          ),
        ]
      : []),
    thing(`${one.id}_word`, named('word'), [look(one.sheet, 'word', {}, one.id)]),
  ]
})
const value = (name: string, start: number | string) => ({
  ...{ id: valueId('BP', name), name, start },
  type: typeof start === 'number' ? ('number' as const) : ('text' as const),
})
export const bigGroups: Group[] = [
  {
    ...{ id: 'g_big_behind', name: 'Behind the player' },
    things: MOMENTS.flatMap((one) => partsOf(one).behind.map((part) => `t_${one.id}_${part}`)),
    values: [],
  },
  {
    ...{ id: 'g_big_player', name: 'Parts of the player' },
    things: MOMENTS.flatMap((one) => [
      ...partsOf(one).player.map((part) => `t_${one.id}_${plain(part)}`),
      ...(partsOf(one).numbers.length ? [`t_${one.id}_number`] : []),
    ]),
    // Which shirt and which body a part is for. -1 and nothing: for everybody.
    values: [value('Only number', -1), value('Only body', ''), value('Is number', 0)],
  },
  {
    ...{ id: 'g_big_words', name: 'Big words' },
    things: MOMENTS.map(({ id }) => `t_${id}_word`),
    values: [],
  },
]

/** `$shown` counts the seconds, and `$picture_no` the pictures, 24 to a second. */
const rulesOf = (one: Moment): Rule[] => {
  const { id, moment, side } = one
  const kick = isKick(one)
  // A kick is seen first: its word comes later.
  const word = kick ? 12 : 6
  const lands = word + 3
  // Whoever touches the edge of the picture, or stands in it, is there at full size at once.
  const grows = !kick && id !== 'bt_q'
  const shift = SHIFTS[id] ?? SHIFTS[moment] ?? three.map(() => [0, 0] as const)
  const glad = (side === 'l') === (moment !== 'missed')
  return [
    rule(
      'The player as they were: their body, their mark and their number.',
      [when('scene.starts')],
      [
        set('$shown', '0'),
        set(
          'BP:opacity',
          'if((BP.only_number = -1 or BP.only_number = $hero) and (BP.only_body = "" or BP.only_body = $hero_body), 100, 0)',
        ),
        set('BW:opacity', '0'),
      ],
    ),
    rule(
      'Twenty-four pictures a second.',
      [],
      [set('$shown', '$shown + 1 / 60'), set('$picture_no', 'floor($shown * 24)')],
    ),
    rule(
      'The player comes at us, and is there after a quarter of a second. When the word lands, all of it jumps nearer.',
      [],
      [
        set(
          '$grown',
          `${grows ? '(86 + 14 * min(1, $shown * 4))' : '100'} * if($picture_no >= ${lands}, 1.05, 1)`,
        ),
        set('BB:size', `if($picture_no >= ${lands}, 105, 100)`),
        set('BP:size', '$grown'),
        set('BP:x', `320 + if(BP.is_number = 1, $aside, 0) * $grown / 100`),
        set('BP:y', `180 + if(BP.is_number = 1, $below, 0) * $grown / 100`),
      ],
    ),
    ...three.map((_, i) =>
      rule(
        ['First, how it began.', 'Then two pictures by turns: one …', '… and the other.'][i]!,
        [
          is(
            `${i} = ${kick ? 'min(2, floor($picture_no / 4))' : 'if($picture_no < 3, 0, 1 + mod(floor($picture_no / 3), 2))'}`,
          ),
        ],
        [
          show('BP', `k_${id}_hero_${three[i]!.toLowerCase()}`),
          set('$aside', `${shift[i]![0]}`),
          set('$below', `${shift[i]![1]}`),
        ],
      ),
    ),
    ...(kick
      ? BALL.map((i) =>
          rule(
            ['The ball is held,', 'struck,', 'on its way,', 'and there.'][i]!,
            [is(`${i} = if($picture_no < 8, floor($picture_no / 4), if($picture_no < 11, 2, 3))`)],
            [show(`${id}_ball`, `k_${id}_ball_${i}`)],
          ),
        )
      : []),
    rule(
      'The word falls on to the picture from in front of it, a little too far, and settles.',
      [is(`$picture_no >= ${word}`)],
      [
        set('BW:opacity', '100'),
        set(
          'BW:size',
          [240, 175, 125, 93, 104].reduceRight(
            (rest, size, i) => `if($picture_no = ${word + i}, ${size}, ${rest})`,
            '100',
          ),
        ),
      ],
    ),
    {
      ...rule(
        'It lands.',
        [is(`$picture_no >= ${lands}`)],
        [
          act('camera.shake', { strength: 7, seconds: 0.25 }),
          act('sound.play', { sound: sound('thump'), volume: 100 }),
          act('sound.play', { sound: sound(glad ? 'cheer' : 'groan'), volume: 80 }),
        ],
      ),
      pace: { kind: 'once' },
    },
    rule(
      'Long enough, or any key: on with the match.',
      [either([is('$shown > 1.85')], ...anyKey().map((key) => [is('$shown > 0.2'), key]))],
      [set('$picture', '""')],
      {
        rules: onwards(),
      },
    ),
  ]
}

export const bigScenes = (): Scene[] =>
  MOMENTS.map((one) => {
    const { behind, player, numbers } = partsOf(one)
    const layer = `l_${one.id}`
    const parts: Omit<CopyPlacement, 'id' | 'layer'>[] = [
      ...behind.map((part) => ({ thing: `t_${one.id}_${part}`, ...MIDDLE })),
      ...player.map((part) => ({
        ...{ thing: `t_${one.id}_${plain(part)}`, ...MIDDLE },
        values: {
          [valueId('BP', 'Only number')]: part.startsWith('mark-') ? +part.slice(5) : -1,
          [valueId('BP', 'Only body')]: part.startsWith('skin-') ? part.slice(5) : '',
        },
      })),
      ...numbers.map((n) => ({
        ...{ thing: `t_${one.id}_number`, ...MIDDLE, look: `k_${one.id}_n_${n}` },
        values: { [valueId('BP', 'Only number')]: +n, [valueId('BP', 'Is number')]: 1 },
      })),
      ...(isKick(one) ? [{ thing: `t_${one.id}_ball`, ...MIDDLE }] : []),
      { thing: `t_${one.id}_word`, x: 320, y: 292 },
    ]
    return {
      ...{ id: `s_${one.id}`, name: one.name, width: 640, height: 360, background: '#1d1626' },
      view: { kind: 'flat', tile: { width: 64, height: 22 } },
      layers: [
        { id: layer, name: 'Picture', fixed: true, parallax: { x: 1, y: 1 }, opacity: 100, visible: true },
      ],
      copies: parts.map((part, i) => ({ id: `c_${one.id}_${i + 1}`, layer, ...part })),
      ...{ values: [], useSharedRules: false, rules: { items: rulesOf(one) }, cameraStart: MIDDLE },
    }
  })

/** In the match: off to the one that is due. */
export const toThePicture = (): Rule[] =>
  MOMENTS.map((one) =>
    rule(
      `${one.name}.`,
      [is(`$picture = "${one.moment}"`), is(`$hero_side = "${one.side}"`)],
      [act('scene.go', { scene: `s_${one.id}` })],
    ),
  )
