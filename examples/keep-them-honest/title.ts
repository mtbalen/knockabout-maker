// The first scene: how the match is to be played. One Value for each number that differs, and no other rule changes.
import type { Rule, Scene, Thing } from '@knockabout/model'
import { helpCopies, keyRules, stripCopies, waits } from './controls.ts'
import {
  act,
  either,
  f,
  flatLook,
  is,
  look,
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
/** Under the lights is what the Values begin with. */
const STYLES = [
  {
    ...{ id: 'lights', name: 'Under the lights', key: 'left', arrow: '←', x: 318 },
    says: 'Long runs, hard hits, few fouls. The way we like it.',
    values: {
      ...{
        fouls: 0.012,
        open_field: 0.6,
        open_deep: 0.2,
        open_gear: 1.14,
        away_gear: 1.42,
        theirs_away: 0.9,
      },
      ...{ catch_open: 0.5, stride: 0.95, covers: 0.08, picks: 0.055, cushion: 8, grab: 0.88 },
      ...{ level: 6.5, level_ball: 38, hits: 1, begins_at: 35, play_length: 15 },
    },
  },
  {
    ...{ id: 'book', name: 'By the book', key: 'right', arrow: '→', x: 530 },
    says: 'Short gains, more punts. Patience wins.',
    values: {
      ...{ fouls: 0.03, open_field: 0.2, open_deep: 0, open_gear: 1, away_gear: 1.05, theirs_away: 0.3 },
      ...{ catch_open: 0, stride: 0.75, covers: 0.36, picks: 0.12, cushion: 9, grab: 0.94 },
      ...{ level: 12, level_ball: 31, hits: 0.6, begins_at: 30, play_length: 20 },
    },
  },
] as const
/** How good the Quarrymen are, whichever way it is played: what is added to Level and to Level ball. */
const RIVALS = [
  { says: 'gentle, for a first match', level: -6, ball: -12 },
  { says: 'fair', level: 0, ball: 0 },
  { says: 'fierce', level: 6, ball: 6 },
]
const ofRivals = (what: (one: (typeof RIVALS)[number]) => string) =>
  `if($rivals = 1, ${what(RIVALS[0]!)}, if($rivals = 2, ${what(RIVALS[1]!)}, ${what(RIVALS[2]!)}))`
const BOX = { kind: 'box', x: -102, y: -31, w: 204, h: 62 } as const
const PALE = { colour: '#fff6e0' }
export const titleThings: Thing[] = [
  thing('title_picture', 'Picture of the title', [look('title')]),
  thing('title_name', 'Name of the game', [look('title-name', 'Still', {}, 'title_name')]),
  words('title_line', 'Small words of the title', 400, 14, PALE),
  thing('level_card', 'How good they are', [
    flatLook('level-card', 'Plain', { kind: 'box', x: -150, y: -13, w: 300, h: 26 }),
  ]),
  words('level_says', 'How good they are, in words', 256, 14, { colour: INK }),
  words('level_arrow', 'Key for how good they are', 20, 16, { colour: '#a83a2c' }),
  ...STYLES.map(({ id, name }) =>
    thing(`style_${id}`, name, [
      flatLook('style-card', 'Plain', BOX, `style_${id}`),
      flatLook('style-card-gold', 'Gold', BOX, `style_${id}_gold`),
    ]),
  ),
  words('style_name', 'Name of a style', 176, 16, { align: 'left', colour: '#a83a2c' }),
  words('style_says', 'What a style is like', 180, 12, { align: 'left', colour: INK, height: 32 }),
  words('style_arrow', 'Key of a style', 30, 20, { colour: '#a83a2c' }),
]
const LAYER = 'l_title'
export function titleScene(): Scene {
  const put = (name: string, x: number, y: number, text?: string) => ({
    ...{ thing: `t_${name}`, layer: LAYER, x, y },
    ...(text ? { text } : {}),
  })
  const at = (name: string, x: number, y: number, more: object = {}) => ({ ...put(name, x, y), ...more })
  const copies = [
    put('title_picture', 320, 180),
    put('title_name', 385, 36),
    put('title_line', 385, 70, 'Lamplighters against Quarrymen, about twelve minutes.'),
    put('level_card', 385, 98),
    { ...put('level_says', 385, 98), text: f(`"Quarrymen: " & ${ofRivals(({ says }) => `"${says}"`)}`) },
    put('level_arrow', 248, 98, '↓'),
    put('level_arrow', 522, 98, '↑'),
    ...STYLES.flatMap(({ id, name, says, arrow, x }) => [
      put(`style_${id}`, x, 296),
      put('style_name', x - 4, 279, name),
      put('style_says', x - 4, 305, says),
      put('style_arrow', x + 82, 280, arrow),
    ]),
  ]
  const rules: Rule[] = [
    rule('How long it has been shown.', [], [set('$shown', '$shown + 1 / 60')]),
    ...STYLES.map(({ id, name, key }, i) =>
      rule(
        `${name}: its arrow, or the pointer over it.`,
        [
          either(
            [when('input.pressed', { control: `i_${key}` })],
            [when('pointer.isOver', { who: who(`style_${id}`) })],
          ),
        ],
        [set('$style_now', `${i + 1}`)],
      ),
    ),
    rule(
      'The one that would be played is gold.',
      [],
      [show('style_lights', 'k_style_lights'), show('style_book', 'k_style_book')],
      {
        rules: STYLES.map(({ id, name }, i) =>
          rule(`${name}.`, [is(`$style_now = ${i + 1}`)], [show(`style_${id}`, `k_style_${id}_gold`)]),
        ),
      },
    ),
    rule(
      'How good they are: Up and Down, or a click for the next. It is remembered.',
      [when('input.pressed', { control: 'i_up' })],
      [set('$rivals', 'min(3, $rivals + 1)')],
    ),
    rule('Easier.', [when('input.pressed', { control: 'i_down' })], [set('$rivals', 'max(1, $rivals - 1)')]),
    rule(
      'The next, and after the last the first.',
      [when('pointer.isOver', { who: who('level_card') }), when('pointer.pressed')],
      [set('$rivals', 'mod($rivals, 3) + 1')],
    ),
    ...STYLES.map(({ id, name, values }, i) =>
      rule(
        `${name}.`,
        [
          is('$shown > 0.3'),
          either(
            [when('input.pressed', { control: 'i_one' }), is(`$style_now = ${i + 1}`)],
            [when('pointer.isOver', { who: who(`style_${id}`) }), when('pointer.pressed')],
          ),
        ],
        [
          set('$style', `"${name}"`),
          ...Object.entries(values).map(([value, number]) => set(`$${value}`, `${number}`)),
          set('$level', `$level + ${ofRivals(({ level }) => `${level}`)}`),
          set('$level_ball', `$level_ball + ${ofRivals(({ ball }) => `${ball}`)}`),
          set('$line', '$begins_at'),
          set('$play_clock', '$play_length'),
          set('$shown', '0'),
          act('sound.play', { sound: sound('whistle'), volume: 70 }),
          act('scene.go', { scene: 's_field' }),
        ],
      ),
    ),
  ]
  return {
    ...{ id: 's_title', name: 'Title', width: 640, height: 360, background: '#0f3a4c' },
    view: { kind: 'flat', tile: { width: 64, height: 22 } },
    layers: [
      { id: LAYER, name: 'Title', fixed: true, parallax: { x: 1, y: 1 }, opacity: 100, visible: true },
    ],
    copies: [...copies, ...stripCopies(at), ...helpCopies(at)].map((copy, i) => ({
      id: `c_title_${i + 1}`,
      ...copy,
    })),
    ...{
      values: [],
      useSharedRules: false,
      rules: { items: [...keyRules('title'), ...rules.map(waits)] },
      cameraStart: { x: 320, y: 180 },
    },
  }
}
