import type { FormulaType } from './types.ts'

/** Properties of a Copy that a formula can read: [t_crab.x]. */
export const COPY_READS: Readonly<Record<string, FormulaType>> = {
  x: 'number',
  y: 'number',
  angle: 'number',
  size: 'number',
  opacity: 'number',
  fill: 'number',
  z: 'number',
  speedX: 'number',
  speedY: 'number',
  flipX: 'yesNo',
  flipY: 'yesNo',
  visible: 'yesNo',
  speed: 'number',
  direction: 'number',
  facing: 'number',
  height: 'number',
  width: 'number',
  depth: 'number',
  solidHeight: 'number',
  homeX: 'number',
  homeY: 'number',
  age: 'number',
  text: 'text',
  look: 'text',
}
/** What copy.setProperty can write. copy.changeProperty takes the number ones. */
export const COPY_WRITES = [
  'x',
  'y',
  'angle',
  'size',
  'opacity',
  'fill',
  'z',
  'speedX',
  'speedY',
  'flipX',
  'flipY',
] as const
export type CopyWrite = (typeof COPY_WRITES)[number]

/** Names that belong to no Copy: [scene.time]. */
export const GAME_READS: Readonly<Record<string, Readonly<Record<string, FormulaType>>>> = {
  scene: { time: 'number', width: 'number', height: 'number' },
  pointer: { x: 'number', y: 'number' },
  camera: { x: 'number', y: 'number', zoom: 'number' },
  speech: { choice: 'number' },
  loop: { index: 'number' },
}

/** 'copies' is a bare [t_crab]; 'copyValue' is a number read from a Copy, [t_crab.v_points]. */
export type ArgKind = FormulaType | 'copies' | 'copyValue' | 'same'
export interface FunctionSpec {
  args: ArgKind[]
  /** How many of the last args may be left out. */
  optional?: number
  /** The last arg may be repeated. */
  more?: boolean
  result: FormulaType | 'same'
}
const n = 'number'
const t = 'text'
export const FUNCTIONS: Readonly<Record<string, FunctionSpec>> = {
  abs: { args: [n], result: n },
  min: { args: [n, n], more: true, result: n },
  max: { args: [n, n], more: true, result: n },
  clamp: { args: [n, n, n], result: n },
  round: { args: [n, n], optional: 1, result: n },
  floor: { args: [n], result: n },
  ceil: { args: [n], result: n },
  mod: { args: [n, n], result: n },
  sqrt: { args: [n], result: n },
  pow: { args: [n, n], result: n },
  sign: { args: [n], result: n },
  lerp: { args: [n, n, n], result: n },
  sin: { args: [n], result: n },
  cos: { args: [n], result: n },
  angle: { args: [n, n, n, n], result: n },
  distance: { args: [n, n, n, n], result: n },
  random: { args: [n, n], result: n },
  randomWhole: { args: [n, n], result: n },
  length: { args: [t], result: n },
  upper: { args: [t], result: t },
  lower: { args: [t], result: t },
  contains: { args: [t, t], result: 'yesNo' },
  slice: { args: [t, n, n], result: t },
  pad: { args: [n, n], result: t },
  number: { args: [t], result: n },
  timeLeft: { args: [t, 'copies'], optional: 1, result: n },
  if: { args: ['yesNo', 'same', 'same'], result: 'same' },
  count: { args: ['copies'], result: n },
  picked: { args: ['copies'], result: n },
  total: { args: ['copyValue'], result: n },
  highest: { args: ['copyValue'], result: n },
  lowest: { args: ['copyValue'], result: n },
  average: { args: ['copyValue'], result: n },
}
/** These never narrow anything and never make an action run more often. */
export const COPY_FUNCTIONS: ReadonlySet<string> = new Set([
  'count',
  'picked',
  'total',
  'highest',
  'lowest',
  'average',
])
