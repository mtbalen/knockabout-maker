// For the tests and replays of the Car: Millfoot, the first track of docs/spec/games/racing.md, with its real rules
// for the snow and for finding the way. No laps, places or pictures.
import type { Action, Condition, Param, ProjectDoc, Rule } from '@knockabout/model'
import { type RoomPlan, room, type ThingPlan } from './testing.ts'

const SQUARE = 32
const ACROSS = 40
const DOWN = 26
/** Column, row, width, height. */
const ROAD = [
  [2, 2, 36, 4],
  [34, 2, 4, 22],
  [24, 20, 14, 4],
  [24, 12, 4, 12],
  [12, 12, 16, 4],
  [12, 12, 4, 12],
  [2, 20, 14, 4],
  [2, 2, 4, 22],
] as const
/** Column, row; side x, side y: left of the way you travel. Number 1 is first, and each leads to the next. */
const POSTS: readonly number[] = [
  ...[36, 4, 1, -1, 36, 8, 1, 0, 36, 14, 1, 0, 36, 18, 1, 0, 36, 22, 1, 1, 32, 22, 0, 1, 26, 22, -1, 1],
  ...[26, 18, -1, 0, 26, 14, -1, 1, 22, 14, 0, 1, 18, 14, 0, 1, 14, 14, 1, 1, 14, 18, 1, 0, 14, 22, 1, 1],
  ...[10, 22, 0, 1, 4, 22, -1, 1, 4, 18, -1, 0, 4, 12, -1, 0, 4, 8, -1, 0, 4, 4, -1, -1, 8, 4, 0, -1],
  ...[14, 4, 0, -1, 20, 4, 0, -1, 26, 4, 0, -1, 31, 4, 0, -1],
]
export const POST_COUNT = POSTS.length / 4
/** Settings, bite, lane, and where it starts. */
const CARS = {
  Van: [{ slideControl: 'off' }, 15, 0, 112, 102],
  Lorry: [{ topSpeed: 158, speedUp: 170, weight: 220, turnRate: 180 }, 8, 16, 192, 102],
  Library: [{ topSpeed: 190, speedUp: 200, weight: 160, turnRate: 190 }, 13, 30, 172, 154],
  Learner: [{ topSpeed: 196 }, 15, 16, 152, 102],
  Wedding: [{ topSpeed: 206, speedUp: 250, weight: 80 }, 19, -24, 132, 154],
} as const
export const RIVALS = ['Lorry', 'Library', 'Learner', 'Wedding'] as const

export function millfoot(view: 'flat' | 'isometric'): ProjectDoc {
  const isRoad = (column: number, row: number) =>
    ROAD.some(([x, y, w, h]) => column >= x && column < x + w && row >= y && row < y + h)
  const things: Record<string, ThingPlan> = {
    Snow: { box: [-16, -16, 32, 32], tall: 0 },
    Post: { shape: 'none' },
  }
  const copies: RoomPlan['copies'] = []
  const tiles: string[] = []
  for (let row = 0; row < DOWN; row++) {
    let line = ''
    for (let column = 0; column < ACROSS; column++) {
      line += isRoad(column, row) ? '.' : '#'
      if (isRoad(column, row)) copies.push(['Snow', (column + 0.5) * SQUARE, (row + 0.5) * SQUARE])
    }
    tiles.push(line)
  }
  for (let i = 0; i < POST_COUNT; i++) {
    const [x = 0, y = 0, sideX = 0, sideY = 0] = POSTS.slice(i * 4, i * 4 + 4)
    const values = { v_number: i + 1, v_then: ((i + 1) % POST_COUNT) + 1, v_side_x: sideX, v_side_y: sideY }
    copies.push(['Post', x * SQUARE, y * SQUARE, { values }])
  }
  for (const [name, [settings, bite, lane, x, y]] of Object.entries(CARS)) {
    const controlledBy = name === 'Van' ? 'player1' : 'rules'
    const camera = name === 'Van' ? { cameraTarget: { lookAhead: 48 } } : {}
    things[name] = {
      traits: { car: { ...settings, controlledBy }, ...camera },
      facings: 16,
      box: [-13, -13, 26, 26],
      tall: 20,
    }
    const values = name === 'Van' ? { v_bite: bite } : { v_bite: bite, v_lane: lane }
    copies.push([name, x, y, { values }])
  }
  const project = room({
    ...{ view, width: ACROSS * SQUARE, height: DOWN * SQUARE, tiles, things, copies },
    groups: { cars: Object.keys(CARS), rivals: [...RIVALS] },
  })
  const number = (name: string, start = 0) => ({ id: `v_${name}`, name, type: 'number' as const, start })
  for (const thing of project.things) {
    const [look] = thing.looks
    if (thing.name === 'Snow') thing.values = [number('depth', 3)]
    if (thing.name === 'Post')
      thing.values = ['number', 'then', 'side_x', 'side_y'].map((name) => number(name))
    if (look && Object.hasOwn(CARS, thing.name)) look.shape = { kind: 'circle', x: 0, y: 0, r: 13 }
  }
  for (const group of project.groups) {
    if (group.id === 'g_cars') group.values = [number('load'), number('bite')]
    if (group.id === 'g_rivals') group.values = [number('ahead', 1), number('lane')]
  }
  project.scenes[0]!.rules.items = rules()
  return project
}

function rules(): Rule[] {
  let ids = 0
  const f = (formula: string) => ({ f: formula })
  const of = (ref: string) => ({ ref }) as Param
  const value = (id: string, ref: string) => ({ value: id, of: { ref } }) as Param
  const when = (test: string, params: object): Condition => ({
    ...{ id: `x_${++ids}`, test },
    with: params as Condition['with'],
  })
  const act = (name: string, params: object): Action => ({
    ...{ id: `x_${++ids}`, act: name },
    with: params as Action['with'],
  })
  const rule = (conditions: Condition[], actions: Action[], more: Partial<Rule> = {}): Rule => ({
    ...{ kind: 'rule', id: `r_${++ids}`, when: conditions, do: actions },
    ...more,
  })
  const [cars, rivals, snow, post] = ['g_cars', 'g_rivals', 't_snow', 't_post'].map(of)
  return [
    // Rule 8. A vehicle feels the depth it found, and leaves one layer less.
    rule(
      [
        when('copy.isTouching', { a: cars, b: snow }),
        when('pick.nearest', { which: 'nearest', who: snow, to: cars }),
      ],
      [
        act('value.set', { value: value('v_load', 'g_cars'), to: f('[t_snow.v_depth]') }),
        act('value.set', { value: value('v_depth', 't_snow'), to: f('max(0, [t_snow.v_depth] - 1)') }),
        act('trait.set', {
          ...{ who: cars, trait: 'car', setting: 'speedHere' },
          to: f('max(15, 100 - [g_cars.v_bite] * [g_cars.v_load])'),
        }),
      ],
      { pace: { kind: 'once' }, loop: { kind: 'each', of: { ref: 'g_cars' } } },
    ),
    // Rules 15 and 24.
    rule(
      [when('pick.nearest', { which: 'nearest', who: post, to: rivals })],
      [act('value.set', { value: value('v_ahead', 'g_rivals'), to: f('[t_post.v_then]') })],
    ),
    rule(
      [when('value.compare', { left: f('[g_rivals.v_ahead]'), op: '=', right: f('[t_post.v_number]') })],
      [
        act('car.driveTo', {
          who: rivals,
          x: f('[t_post.x] + [g_rivals.v_lane] * [t_post.v_side_x]'),
          y: f('[t_post.y] + [g_rivals.v_lane] * [t_post.v_side_y]'),
          power: 100,
        }),
      ],
    ),
  ]
}
