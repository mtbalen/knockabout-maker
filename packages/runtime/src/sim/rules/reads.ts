// What a formula can read from a Copy: spec 02 section 11.
import {
  COPY_READS,
  type FormulaType,
  isTraitType,
  type ProjectIndex,
  TRAITS,
  type ValueData,
  type ValueId,
} from '@knockabout/model'
import { bodyOf, lookOf, type ReadCopy, thingOf, traitOf } from '../core/index.ts'
import type { Run } from './run.ts'

export type Reader = (run: Run, copy: ReadCopy) => ValueData
export const BLANK: Readonly<Record<FormulaType, ValueData>> = { number: 0, text: '', yesNo: false }
const OF: Readonly<Record<FormulaType, string>> = { number: 'number', text: 'string', yesNo: 'boolean' }
const fit = (value: ValueData | null | undefined, type: FormulaType): ValueData =>
  typeof value === OF[type] ? (value as ValueData) : BLANK[type]

function sizeAlong(run: Run, copy: ReadCopy, axis: 'x' | 'y'): number {
  const body = bodyOf(run.world, copy)
  if (!body) return 0
  return axis === 'x' ? body.x1 - body.x0 : body.y1 - body.y0
}
function solidHeight(run: Run, copy: ReadCopy): number {
  if (thingOf(run.world, copy)?.text) return 0
  return ((lookOf(run.world, copy.hitLook)?.solidHeight ?? 0) * copy.hitSize) / 100
}
/** Plain words are read as they are now. A formula's are those of the end of the last step, so none can go in circles. */
function wordsOf(run: Run, copy: ReadCopy): string {
  const content = copy.text ?? thingOf(run.world, copy)?.text?.content
  return typeof content === 'string' ? content : copy.shownText
}

const PROPERTIES: Readonly<Record<string, Reader>> = {
  x: (_, copy) => copy.x,
  y: (_, copy) => copy.y,
  angle: (_, copy) => copy.angle,
  size: (_, copy) => copy.size,
  opacity: (_, copy) => copy.opacity,
  fill: (_, copy) => copy.fill,
  z: (_, copy) => copy.z,
  speedX: (_, copy) => copy.vx,
  speedY: (_, copy) => copy.vy,
  flipX: (_, copy) => copy.flipX,
  flipY: (_, copy) => copy.flipY,
  visible: (_, copy) => copy.visible,
  speed: (_, copy) => Math.sqrt(copy.vx * copy.vx + copy.vy * copy.vy),
  direction: (_, copy) => copy.direction,
  facing: (_, copy) => copy.facing,
  height: (_, copy) => copy.height,
  width: (run, copy) => sizeAlong(run, copy, 'x'),
  depth: (run, copy) => sizeAlong(run, copy, 'y'),
  solidHeight,
  homeX: (_, copy) => copy.home.x,
  homeY: (_, copy) => copy.home.y,
  age: (_, copy) => copy.age / 60,
  text: wordsOf,
  look: (run, copy) => lookOf(run.world, copy.look)?.name ?? '',
}

/** Reads the part of a name after the Copy: ['x'], ['v_health'], ['bouncer', 'speed']. Throws if there is no such thing. */
export function copyReader(
  index: ProjectIndex,
  path: readonly string[],
): { type: FormulaType; read: Reader } {
  const [first = '', second = ''] = path
  if (isTraitType(first)) {
    const spec = TRAITS[first]
    if (Object.hasOwn(spec.settings, second)) {
      const kind = spec.settings[second]?.type
      const type = kind === 'number' || kind === 'yesNo' ? kind : 'text'
      return { type, read: (_, copy) => fit(traitOf(copy, first)?.settings[second], type) }
    }
    const type = Object.hasOwn(spec.readings, second) ? spec.readings[second] : undefined
    if (!type) throw new Error(`${first} has no ${second}.`)
    return {
      type,
      read: (_, copy) => {
        const trait = traitOf(copy, first)
        return trait?.on ? fit(trait.readings[second], type) : BLANK[type]
      },
    }
  }
  const read = Object.hasOwn(PROPERTIES, first) ? PROPERTIES[first] : undefined
  if (read) return { type: COPY_READS[first] as FormulaType, read }
  const value = index.values.get(first)
  if (!value) throw new Error(`${first} is missing.`)
  const { type } = value.def
  return { type, read: (_, copy) => fit(copy.values[first], type) }
}

/** The holder of a Value: a Copy, the scene or the project. Null if that Copy has none of the name. */
export function valueNow(run: Run, id: ValueId, copy: ReadCopy | null): ValueData | null {
  const { projectValues, sceneValues } = run.world
  const home = copy ? copy.values : run.index.values.get(id)?.home === 'project' ? projectValues : sceneValues
  return Object.hasOwn(home, id) ? (home[id] as ValueData) : null
}
