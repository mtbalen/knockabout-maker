// Belongs to B2: packages/runtime/src/sim/traits. Every trait, the pairs that work together, and movers that change.
import type { SettingData, TraitType } from '../../../packages/model/src/index.ts'
import {
  askTrait,
  chance,
  driveTo,
  hop,
  launch,
  living,
  setHeight,
  setSetting,
  setTrait,
  stop,
  turnTo,
  type WorldFor,
} from '../../../packages/runtime/src/sim/core/index.ts'
import { type Phase, standardPhases } from '../../../packages/runtime/src/sim/core/step.ts'
import { type RoomPlan, room, type ThingPlan } from '../../../packages/runtime/src/sim/traits/testing.ts'
import { millfoot } from '../../../packages/runtime/src/sim/traits/testing-race.ts'
import type { Scenario } from '../scenario.ts'

const lift = (path: string, traits: ThingPlan['traits']): ThingPlan => ({
  traits: { ...traits, pathFollower: { path: `h_${path}`, speed: 70, ease: path === 'up' } },
  box: [-40, 0, 80, 10],
  tall: 16,
})
const SIDE_ON: RoomPlan = {
  width: 960,
  height: 384,
  paths: {
    up: [
      [0, 0],
      [0, -150],
    ],
    east: [
      [0, 0],
      [200, 0],
      [200, 40],
    ],
  },
  groups: { swabs: ['Swab', 'Guard'] },
  tiles: [
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '......-----...................',
    '..............................',
    '....................####......',
    '...-----......................',
    '..........##..................',
    '.#........##..............#...',
    '.#........##.....--.......#...',
    '##############...#############',
  ],
  things: {
    Swab: {
      traits: { platformWalker: { extraJumps: 1 }, cameraTarget: { lookAhead: 40 }, screenWrap: {} },
      box: [-8, -24, 16, 24],
    },
    Guard: { traits: { platformWalker: { controlledBy: 'patrol' } }, box: [-10, -20, 20, 20] },
    Lift: lift('up', { solid: {} }),
    Plank: lift('east', { oneWayLedge: {} }),
    Ball: { traits: { bouncer: { gravity: 500, energyKept: 85, slowDown: 5 } } },
    Shot: {
      traits: { projectile: { speed: 300, gravity: 90, onSolid: 'stop', lifetime: 0 } },
      box: [-3, -3, 6, 6],
    },
    Bat: { traits: { chaser: { target: 'g_swabs', turningLimit: 140, range: 0 }, fades: { fadeIn: 1 } } },
  },
  copies: [
    ['Swab', 100, 350],
    ['Guard', 230, 224],
    ['Guard', 700, 192],
    ['Lift', 500, 352],
    ['Plank', 560, 250],
    ['Ball', 200, 60],
    ['Ball', 700, 100],
    ['Shot', 400, 200, { angle: 30 }],
    ['Bat', 900, 40],
  ],
}
const SEEN_FROM_ABOVE: RoomPlan = {
  width: 512,
  height: 512,
  camera: { x: 160, y: 160 },
  paths: {
    square: [
      [0, 0],
      [120, 0],
      [120, 120],
      [0, 120],
    ],
  },
  groups: { crates: ['Crate', 'Cart'] },
  things: {
    Tansy: {
      traits: { topDownMover: { directions: 'any', hopControl: 'i_action2' }, cameraTarget: {} },
      facings: 8,
      tall: 24,
    },
    Rover: {
      traits: { topDownMover: { controlledBy: 'player1', directions: 'four' }, screenWrap: {} },
      facings: 4,
    },
    Cart: {
      traits: { solid: {}, pathFollower: { path: 'h_square', atEnd: 'loop' } },
      box: [-20, -20, 40, 40],
      tall: 16,
    },
    Crate: {
      traits: { solid: {}, draggable: { grid: 16, notOn: 't_cart' } },
      box: [-16, -16, 32, 32],
      tall: 20,
    },
    Ball: { traits: { bouncer: { startAngle: 'random' }, solid: {} }, off: ['solid'], tall: 12 },
    Fox: { traits: { chaser: { target: 't_tansy', stopWithin: 30 } }, facings: 16 },
    Hare: { traits: { chaser: { target: 't_fox', mode: 'away', range: 150 } } },
    Puff: { traits: { fades: { start: 'afterTime', after: 3, fadeOut: 1 }, draggable: {} } },
    Lamp: { box: [-6, -6, 12, 12], tall: 8 },
  },
  copies: [
    ['Tansy', 160, 160],
    ['Rover', 260, 120],
    ['Cart', 180, 260],
    ['Lamp', 180, 260, { height: 16 }],
    ['Crate', 80, 80],
    ['Crate', 240, 200],
    ['Ball', 300, 300],
    ['Ball', 100, 400],
    ['Fox', 420, 420],
    ['Hare', 380, 440],
    ['Puff', 120, 200],
  ],
}

const THING: ThingPlan = {
  traits: {
    platformWalker: {},
    topDownMover: { hopControl: 'i_action1' },
    projectile: { onSolid: 'passThrough', removeOutside: false, lifetime: 0 },
    bouncer: { gravity: 200 },
    pathFollower: { path: 'h_square', speed: 90, wait: 0.2 },
    chaser: { target: 't_post', range: 0 },
    draggable: {},
  },
  off: ['topDownMover', 'projectile', 'bouncer', 'pathFollower', 'chaser', 'draggable'],
  facings: 8,
}
const CHANGING: RoomPlan = {
  ...SEEN_FROM_ABOVE,
  things: {
    Any: THING,
    Floor: { traits: { solid: {} }, box: [-256, 0, 512, 12] },
    Post: { traits: { solid: {} }, box: [-24, -24, 48, 48], tall: 30 },
  },
  copies: [
    ['Any', 100, 100],
    ['Any', 300, 200],
    ['Any', 200, 400],
    ['Floor', 256, 490],
    ['Post', 256, 256],
    ['Post', 90, 300, { height: 10 }],
  ],
}
const MOVERS: readonly TraitType[] = [
  'platformWalker',
  'topDownMover',
  'projectile',
  'bouncer',
  'pathFollower',
  'chaser',
]
/** What rules would do to them: other movers, launches, hops, lifts and restarts, at made-up times. */
function runRules(world: WorldFor<'rules'>): void {
  const roll = (faces: number) => Math.floor(chance(world, 'rules') * faces)
  for (const copy of living(world)) {
    if (roll(20) !== 0) continue
    const act = roll(6)
    if (copy.thing === 't_post') setHeight(world, copy, roll(40), 0.5)
    else if (act < 2) setTrait(world, copy, MOVERS[roll(MOVERS.length)] as TraitType, true)
    else if (act === 2) launch(world, copy, roll(360), roll(400))
    else if (act === 3) hop(world, copy, 10 + roll(40))
    else if (act === 4) askTrait(world, copy, 'pathFollower', 'restart')
    else setTrait(world, copy, 'draggable', roll(2) === 0)
  }
}
const phases = (): Phase[] =>
  standardPhases().map((phase) => (phase.name === 'runRules' ? { ...phase, run: runRules } : phase))

const car = (settings: Record<string, SettingData>, more: ThingPlan['traits'] = {}): ThingPlan => ({
  traits: { car: settings, ...more },
  off: ['topDownMover'],
  box: [-12, -12, 24, 24],
  tall: 18,
  facings: 16,
})
/** Cars with everything that can happen to them. */
const YARD: RoomPlan = {
  ...SEEN_FROM_ABOVE,
  tiles: Array.from({ length: 16 }, (_, y) => (y === 0 || y === 15 ? '#'.repeat(16) : `#....#....#.....`)),
  things: {
    Van: car({}, { cameraTarget: { lookAhead: 40 }, topDownMover: {} }),
    Boat: car(
      { controlledBy: 'player2', steering: 'point', grip: 200, goesByItself: true },
      { screenWrap: {} },
    ),
    Cab: car({ controlledBy: 'rules', slideControl: 'off' }, { topDownMover: {}, draggable: {} }),
    Cart: {
      traits: { solid: {}, pathFollower: { path: 'h_square', atEnd: 'loop' } },
      box: [-20, -20, 40, 40],
      tall: 16,
    },
  },
  groups: {},
  copies: [
    ['Van', 80, 80],
    ['Van', 120, 200, { angle: 100 }],
    ['Boat', 260, 100],
    ['Cab', 260, 300],
    ['Cab', 400, 260, { angle: 200 }],
    ['Cab', 440, 420],
    ['Cart', 200, 220],
  ],
}
function driveCars(world: WorldFor<'rules'>): void {
  const roll = (faces: number) => Math.floor(chance(world, 'rules') * faces)
  const [target] = world.copies
  for (const copy of living(world)) {
    if (!copy.car) continue
    if (copy.thing === 't_cab' && target) driveTo(world, copy, target.x, target.y, 40 + 10 * copy.serial)
    if (roll(40) !== 0) continue
    const act = roll(9)
    if (act === 0) launch(world, copy, roll(360), roll(500))
    else if (act === 1) turnTo(world, copy, roll(360))
    else if (act === 2) hop(world, copy, 5 + roll(30))
    else if (act === 3) stop(world, copy)
    else if (act === 4) setTrait(world, copy, 'topDownMover', true)
    else if (act < 7) setTrait(world, copy, 'car', true)
    else setSetting(world, copy, 'car', act === 7 ? 'speedHere' : 'gripHere', 20 + 20 * roll(8))
  }
}
const driving = (): Phase[] =>
  standardPhases().map((phase) => (phase.name === 'runRules' ? { ...phase, run: driveCars } : phase))

export const traits: Scenario[] = [
  { name: 'side-on', project: room(SIDE_ON), seed: 11, steps: 1200 },
  { name: 'from above, flat', project: room(SEEN_FROM_ABOVE), seed: 12, steps: 900 },
  {
    name: 'from above, isometric',
    project: room({ ...SEEN_FROM_ABOVE, view: 'isometric' }),
    seed: 13,
    steps: 900,
  },
  { name: 'changing movers, flat', project: room(CHANGING), seed: 14, steps: 1200, phases },
  {
    name: 'changing movers, isometric',
    project: room({ ...CHANGING, view: 'isometric' }),
    seed: 15,
    steps: 1200,
    phases,
  },
  { name: 'Cars, flat', project: room(YARD), seed: 16, steps: 1200, phases: driving },
  {
    name: 'Cars, isometric',
    project: room({ ...YARD, view: 'isometric' }),
    seed: 17,
    steps: 1200,
    phases: driving,
  },
  { name: 'a race in the snow', project: millfoot('isometric'), seed: 18, steps: 900 },
]
