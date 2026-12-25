import type { SettingData, TraitType } from '../document.ts'
import { action, moment, num, ongoing, target, who } from './make.ts'
import type { ParamSpec, SettingSpec, TraitSpec } from './types.ts'

const number = (value: SettingData, min = 0, max = 100000, options?: string[]): SettingSpec => ({
  type: 'number',
  default: value,
  min,
  max,
  ...(options ? { options } : {}),
})
const yesNo = (value: boolean): SettingSpec => ({ type: 'yesNo', default: value })
const option = (...options: string[]): SettingSpec => ({
  type: 'option',
  default: options[0] as string,
  options,
})
/** Gravity may point either way. */
const gravity = (value: number) => number(value, -100000)
const angle = (value: number | string, word: string) => number(value, -360000, 360000, [word])
const both = ['flat', 'isometric'] as const

const is = (id: string, sentence: string, sentenceNot: string, words: string) =>
  ongoing(id, sentence, sentenceNot, { who }, words)
const when = (id: string, sentence: string, words: string, extra: Record<string, ParamSpec> = {}) =>
  moment(id, sentence, { who, ...extra }, words)

const TRAIT_LIST: readonly TraitSpec[] = [
  {
    type: 'platformWalker',
    name: 'Platform Walker',
    mover: true,
    views: ['flat'],
    settings: {
      controlledBy: option('player1', 'player2', 'patrol', 'rules'),
      topSpeed: number(180),
      speedUp: number(1200),
      slowDown: number(1600),
      airControl: number(0.8, 0, 10),
      jumpHeight: number(72),
      gravity: number(1200, 1),
      fallSpeed: number(600),
      shortHop: yesNo(true),
      extraJumps: number(0, 0, 100),
      coyoteTime: number(0.1, 0, 10),
      jumpBuffer: number(0.1, 0, 10),
      turnAtEdges: yesNo(true),
    },
    readings: {},
    conditions: [
      is(
        'platformWalker.isOnGround',
        '[who] is on the ground',
        '[who] is not on the ground',
        'standing, floor',
      ),
      is('platformWalker.isRising', '[who] is rising', '[who] is not rising', 'jumping, up'),
      is('platformWalker.isFalling', '[who] is falling', '[who] is not falling', 'dropping, down'),
      when('platformWalker.jumps', '[who] jumps', 'leap'),
      when('platformWalker.lands', '[who] lands on the ground', 'floor'),
    ],
    actions: [action('platformWalker.jump', 'make [who] jump', { who }, 'leap, bounce, spring')],
  },
  {
    type: 'topDownMover',
    name: 'Top-down Mover',
    mover: true,
    views: both,
    settings: {
      controlledBy: option('player1', 'player2', 'rules'),
      directions: option('eight', 'four', 'leftRight', 'upDown', 'any'),
      topSpeed: number(160),
      speedUp: number(1200),
      slowDown: number(1200),
      turnToFace: yesNo(false),
      keepInside: yesNo(true),
      arrowsFollow: option('screen', 'tiles'),
      hopControl: { type: 'control', default: 'off', options: ['off'] },
      hopHeight: number(24),
    },
    readings: {},
    conditions: [],
    actions: [],
  },
  {
    type: 'projectile',
    name: 'Projectile',
    mover: true,
    views: both,
    settings: {
      speed: number(400),
      direction: angle('angle', 'angle'),
      gravity: gravity(0),
      onSolid: option('remove', 'stop', 'passThrough'),
      lifetime: number(3),
      removeOutside: yesNo(true),
      turnToFace: yesNo(true),
    },
    readings: {},
    conditions: [when('projectile.hitsSolid', '[who] hits something Solid', 'wall, block, bullet')],
    actions: [],
  },
  {
    type: 'bouncer',
    name: 'Bouncer',
    mover: true,
    views: both,
    settings: {
      speed: number(200),
      startAngle: angle(45, 'random'),
      edgeEast: yesNo(true),
      edgeSouth: yesNo(true),
      edgeWest: yesNo(true),
      edgeNorth: yesNo(true),
      energyKept: number(100, 0, 1000),
      slowDown: number(0),
      gravity: gravity(0),
      avoidFlatAngles: yesNo(true),
    },
    readings: {},
    conditions: [
      when('bouncer.rebounds', '[who] rebounds', 'bounce, ball'),
      when('bouncer.hitsEdge', "[who] hits the scene's edge [side]", 'bounce, wall, border', {
        side: { kind: 'side', default: 'any' },
      }),
    ],
    actions: [],
  },
  {
    type: 'pathFollower',
    name: 'Path Follower',
    mover: true,
    views: both,
    settings: {
      path: { type: 'path', default: '' },
      speed: number(100),
      atEnd: option('backAndForth', 'loop', 'stop'),
      wait: number(0),
      startPosition: number(0, 0, 100),
      ease: yesNo(false),
      turnToFace: yesNo(false),
    },
    readings: { progress: 'number' },
    conditions: [
      when('pathFollower.reachesPoint', '[who] reaches a point on its path', 'waypoint, corner'),
      when('pathFollower.reachesEnd', '[who] reaches the end of its path', 'finish, arrive'),
    ],
    actions: [
      action('pathFollower.restart', 'send [who] back to the start of its path', { who }, 'reset, again'),
    ],
  },
  {
    type: 'chaser',
    name: 'Chaser',
    mover: true,
    views: both,
    settings: {
      target: { type: 'thing', default: '' },
      speed: number(90),
      range: number(300),
      stopWithin: number(0),
      mode: option('towards', 'away'),
      turningLimit: number(0),
    },
    readings: {},
    conditions: [
      is(
        'chaser.seesTarget',
        '[who] has something to follow',
        '[who] has nothing to follow',
        'sees, chase, target',
      ),
    ],
    actions: [],
  },
  {
    type: 'car',
    name: 'Car',
    mover: true,
    views: both,
    settings: {
      controlledBy: option('player1', 'player2', 'rules'),
      steering: option('automatic', 'wheel', 'point'),
      goesByItself: yesNo(false),
      topSpeed: number(200, 0, 1000),
      speedUp: number(220, 0, 5000),
      slowDown: number(110, 0, 5000),
      brake: number(420, 0, 5000),
      reverseSpeed: number(70, 0, 1000),
      turnRate: number(200, 0, 720),
      grip: number(700, 0, 5000),
      slideControl: { type: 'control', default: 'action1', options: ['action1', 'action2', 'off'] },
      slideGrip: number(70, 0, 100),
      weight: number(100, 1, 1000),
      bounce: number(25, 0, 100),
      bumpsCars: yesNo(true),
      speedHere: number(100, 0, 300),
      gripHere: number(100, 0, 300),
    },
    readings: { heading: 'number', forwardSpeed: 'number', sliding: 'number' },
    conditions: [
      is('car.isSliding', '[who] is sliding', '[who] is not sliding', 'drift, skid'),
      is('car.isReversing', '[who] is reversing', '[who] is not reversing', 'backwards'),
      when('car.hitsHard', '[who] hits something hard', 'crash, wall, bump'),
    ],
    actions: [
      action(
        'car.driveTowards',
        'drive [who] towards [target] at [power] % power',
        { who, target, power: num(100) },
        'steer, chase, rival',
      ),
      action(
        'car.driveTo',
        'drive [who] towards [x], [y] at [power] % power',
        { who, x: num(100), y: num(40), power: num(100) },
        'steer, race, rival',
      ),
    ],
  },
  {
    type: 'solid',
    name: 'Solid',
    mover: false,
    views: both,
    settings: { affects: { type: 'thing', default: 'everything', options: ['everything'] } },
    readings: {},
    conditions: [],
    actions: [],
  },
  {
    type: 'oneWayLedge',
    name: 'One-way Ledge',
    mover: false,
    views: ['flat'],
    settings: { dropThrough: yesNo(true) },
    readings: {},
    conditions: [],
    actions: [],
  },
  {
    type: 'draggable',
    name: 'Draggable',
    mover: false,
    views: both,
    settings: {
      direction: option('any', 'leftRight', 'upDown'),
      grid: number(0),
      blockedBySolids: yesNo(true),
      returnUnlessOn: { type: 'thing', default: 'off', options: ['off'] },
      notOn: { type: 'thing', default: 'off', options: ['off'] },
      bringToFront: yesNo(true),
    },
    readings: {},
    conditions: [
      when('draggable.isPickedUp', '[who] is picked up', 'grab, drag, lift'),
      is('draggable.isHeld', '[who] is held', '[who] is not held', 'grab, drag, carry'),
      when('draggable.isDropped', '[who] is dropped', 'release, let go, place'),
      is(
        'draggable.canDrop',
        '[who] can be put down here',
        '[who] cannot be put down here',
        'place, allowed, fits',
      ),
      when('draggable.goesBack', '[who] goes back to where it was picked up', 'refused, return, not allowed'),
    ],
    actions: [action('draggable.letGo', 'make the player let go of [who]', { who }, 'drop, release')],
  },
  {
    type: 'cameraTarget',
    name: 'Camera Target',
    mover: false,
    views: both,
    settings: {
      deadZoneWidth: number(64),
      deadZoneHeight: number(48),
      smoothing: number(0.15, 0, 1),
      lookAhead: number(0),
      keepInside: yesNo(true),
    },
    readings: {},
    conditions: [],
    actions: [],
  },
  {
    type: 'screenWrap',
    name: 'Screen Wrap',
    mover: false,
    views: both,
    settings: { direction: option('both', 'leftRight', 'upDown'), edge: option('scene', 'view') },
    readings: {},
    conditions: [when('screenWrap.wraps', '[who] goes round to the other side', 'edge, across, loop')],
    actions: [],
  },
  {
    type: 'fades',
    name: 'Fades',
    mover: false,
    views: both,
    settings: {
      fadeIn: number(0),
      fadeOut: number(0.3),
      start: option('whenRemoved', 'afterTime'),
      after: number(1),
    },
    readings: {},
    conditions: [when('fades.timeUp', "[who]'s time is up", 'expire, vanish, end')],
    actions: [action('fades.restart', "start [who]'s time again", { who }, 'reset, extend')],
  },
]

export const TRAITS = Object.freeze(
  Object.fromEntries(TRAIT_LIST.map((trait) => [trait.type, trait])),
) as Readonly<Record<TraitType, TraitSpec>>
export const TRAIT_TYPES: readonly TraitType[] = TRAIT_LIST.map((trait) => trait.type)
export function isTraitType(text: string): text is TraitType {
  return Object.hasOwn(TRAITS, text)
}
