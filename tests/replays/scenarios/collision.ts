// Belongs to B1: packages/runtime/src/sim/collision. A simple mover stands in for sim/traits, so that these hashes
// change only with sim/collision and sim/core.

import { sweep } from '../../../packages/runtime/src/sim/collision/index.ts'
import { roomProject, type TestRoom } from '../../../packages/runtime/src/sim/collision/testing.ts'
import {
  chance,
  hop,
  launch,
  moveTo,
  raise,
  setHeight,
  setProperty,
  showLook,
  spend,
  startRule,
  traitOf,
  type WorldFor,
} from '../../../packages/runtime/src/sim/core/index.ts'
import { type Phase, standardPhases } from '../../../packages/runtime/src/sim/core/step.ts'
import type { Scenario } from '../scenario.ts'

const EDGES = [0, 90, 180, 270] as const
/** Walkers slide, balls rebound, lifts go to and fro. Everything falls: along y if flat, through height if not. */
function moveCopies(world: WorldFor<'traits'>): void {
  for (const copy of world.copies) {
    if (traitOf(copy, 'pathFollower')?.on) {
      copy.x += world.sceneStep % 240 < 120 ? 0.75 : -0.75
      copy.y += world.sceneStep % 180 < 90 ? -0.5 : 0.5
      continue
    }
    if (traitOf(copy, 'solid')?.on || traitOf(copy, 'oneWayLedge')?.on) continue
    const flat = !copy.falling
    copy.vh = flat ? 0 : copy.vh - 20
    let move = { dx: copy.vx / 60, dy: copy.vy / 60, dh: copy.vh / 60 }
    const ball = traitOf(copy, 'bouncer')?.on
    for (let go = 0; go < (ball ? 4 : 1); go++) {
      const end = sweep(world, copy, move, { mode: ball ? 'path' : 'axes', edges: EDGES })
      copy.x = end.x
      copy.y = end.y
      copy.height = end.height
      const left = 1 - (end.hits[0]?.time ?? 1)
      for (const { side, what } of end.hits) {
        if (side === 0 || side === 180) copy.vx = ball ? -copy.vx : 0
        else if (side === 90 || side === 270) copy.vy = ball ? -copy.vy : 0
        else copy.vh = 0
        if (side !== 'lower') continue
        copy.falling = false
        copy.support = what
        raise(world, 'copy.lands', copy)
      }
      if (left === 0) break
      move = { dx: (copy.vx / 60) * left, dy: (copy.vy / 60) * left, dh: 0 }
    }
    if (chance(world, 'traits') < 0.01) copy.support = null
  }
}
/** Pushes things about, so that everything keeps meeting. Contacts themselves are in the hash. */
function runRules(world: WorldFor<'rules'>): void {
  startRule(world, 'r_push')
  for (const copy of world.copies) {
    if (!spend(world, 'loops')) break
    const luck = chance(world, 'rules')
    if (luck < 0.03) launch(world, copy, luck * 12000, 40 + 9000 * chance(world, 'rules'))
    else if (luck < 0.04) hop(world, copy, 30)
    else if (luck < 0.045) setProperty(world, copy, 'size', 60 + 80 * chance(world, 'rules'))
    else if (luck < 0.05) showLook(world, copy, copy.look === 'k_wide' ? 'k_hero' : 'k_wide')
    else if (luck < 0.052) moveTo(world, copy, 400 * chance(world, 'rules'), 250 * chance(world, 'rules'))
    else if (luck < 0.054) setHeight(world, copy, 60 * chance(world, 'rules'))
    if (world.contacts.began.some(({ a, b }) => a === copy.serial || b === copy.serial))
      copyTurns(world, copy)
  }
}
const copyTurns = (world: WorldFor<'rules'>, copy: WorldFor<'rules'>['copies'][number]) =>
  setProperty(world, copy, 'speedX', -copy.vx)

const nothing = () => {}
const MINE: Readonly<Record<string, Phase['run']>> = { moveCopies, runRules }
const REAL: readonly string[] = ['fitShapes', 'partCars', 'findContacts']
const OTHERS: readonly string[] = [
  'advanceTimers',
  'takeSpeechInput',
  'moveHighlight',
  'setIntentions',
  'settleCopies',
  'commitSpeech',
  'finishMoving',
  'refreshTexts',
]
const phases = (): Phase[] =>
  standardPhases().map((phase) =>
    REAL.includes(phase.name)
      ? phase
      : { ...phase, run: MINE[phase.name] ?? (OTHERS.includes(phase.name) ? nothing : phase.run) },
  )

const things: TestRoom['things'] = {
  // The trait only says that Solids stop it: moveCopies above moves it.
  hero: { box: [-6, -12, 12, 12], tall: 20, traits: { topDownMover: {} }, looks: { wide: [-14, -8, 28, 8] } },
  ball: { circle: [0, 0, 5], tall: 10, traits: { bouncer: {} } },
  car: { circle: [0, 0, 9], tall: 12, traits: { car: {} } },
  truck: { circle: [0, 0, 11], tall: 16, traits: { car: { weight: 220 } } },
  crate: { box: [-8, -8, 16, 16], tall: 16, traits: { solid: {} } },
  gate: { box: [-20, -3, 40, 6], tall: 24, traits: { solid: { affects: 't_ball' } } },
  lift: { box: [-24, -4, 48, 8], tall: 8, traits: { solid: {}, pathFollower: {} } },
  plank: { box: [-24, -2, 48, 4], traits: { oneWayLedge: {} } },
  raft: { box: [-24, -2, 48, 4], traits: { oneWayLedge: {}, pathFollower: {} } },
}
const kinds = ['hero', 'ball', 'car', 'truck', 'hero', 'ball', 'crate', 'gate', 'plank', 'lift', 'raft']
const map = [
  '#########################',
  '#.......................#',
  '#...##............--....#',
  '#...##..................#',
  '#...........#...........#',
  '#...........#......###..#',
  '#....----...#...........#',
  '#...........#...........#',
  '#.......................#',
  '#..###...........##.....#',
  '#..........----..##.....#',
  '#.......................#',
  '#...#.........#.........#',
  '#.......................#',
  '#########################',
]
const room = (view: 'flat' | 'isometric'): TestRoom => ({
  view,
  width: 400,
  height: 240,
  map,
  blocks:
    view === 'flat'
      ? []
      : [
          [8, 4, 24, 0],
          [9, 4, 24, 0],
          [15, 8, 0, 0],
          [15, 8, 40, 0],
        ],
  things,
  copies: Array.from({ length: 70 }, (_, i) => [
    kinds[i % kinds.length] as string,
    30 + ((i * 53) % 340),
    30 + ((i * 97) % 180),
    { height: view === 'flat' ? 0 : (i * 7) % 40, ...(i % 13 === 12 ? { layer: 'l_hud' } : {}) },
  ]),
  asks: [
    ['copy.touches', 'g_movers', 'g_movers'],
    ['copy.isTouching', 'g_movers', 'any_solid'],
  ],
  groups: { movers: ['hero', 'ball', 'car', 'truck'] },
})
export const collision: Scenario[] = (['flat', 'isometric'] as const).map((view, i) => ({
  name: `${view} crowd`,
  project: roomProject(room(view)),
  seed: 11 + i,
  steps: 900,
  phases,
}))
