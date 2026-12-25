// Which Things need contacts. All other pairs are skipped: spec 03 section 5, "Broad phase".
import { type Condition, isAnyOf, type Param, type ProjectIndex, rulesIn, thingsIn } from '@knockabout/model'
import type { Game, ReadWorld } from '../core/index.ts'
import { sceneOf } from '../core/index.ts'

/** The conditions that read world.contacts. */
const READERS: readonly string[] = ['copy.touches', 'copy.isTouching', 'copy.stopsTouching']

export interface PairTable {
  /** A number for each Thing that needs contacts with some other. */
  numbers: ReadonlyMap<string, number>
  size: number
  /** 1 where a pair matters, both ways round. */
  matters: Uint8Array
}
const CACHE = new WeakMap<Game, Map<string, PairTable | null>>()
/** Null if no rule of this scene asks about touching. */
export function pairsOf(world: ReadWorld): PairTable | null {
  let scenes = CACHE.get(world.game)
  if (!scenes) {
    scenes = new Map()
    CACHE.set(world.game, scenes)
  }
  let table = scenes.get(world.scene)
  if (table === undefined) {
    table = compile(world)
    scenes.set(world.scene, table)
  }
  return table
}

function compile(world: ReadWorld): PairTable | null {
  const { project, index } = world.game
  const scene = sceneOf(world)
  const places = [
    ...(scene.useSharedRules ? rulesIn(project.sharedRules, 'shared', []) : []),
    ...rulesIn(scene.rules, scene.id, []),
  ]
  const asked: [string[], string[]][] = []
  const ask = ({ test, with: { a, b } }: Condition) => {
    if (test !== null && READERS.includes(test)) asked.push([thingsOf(index, a), thingsOf(index, b)])
  }
  for (const { rule } of places) {
    for (const step of rule.when) {
      if (isAnyOf(step)) for (const branch of step.any) branch.forEach(ask)
      else ask(step)
    }
  }
  const numbers = new Map<string, number>()
  for (const [some, others] of asked) {
    if (some.length === 0 || others.length === 0) continue
    for (const thing of [...some, ...others]) if (!numbers.has(thing)) numbers.set(thing, numbers.size)
  }
  if (numbers.size === 0) return null
  const size = numbers.size
  const matters = new Uint8Array(size * size)
  for (const [some, others] of asked) {
    for (const one of some) {
      for (const other of others) {
        const [i, j] = [numbers.get(one), numbers.get(other)]
        if (i === undefined || j === undefined) continue
        matters[i * size + j] = 1
        matters[j * size + i] = 1
      }
    }
  }
  return { numbers, size, matters }
}
const thingsOf = (index: ProjectIndex, param: Param | undefined): string[] =>
  typeof param === 'object' && param !== null && 'ref' in param
    ? thingsIn(index, param.ref).map((thing) => thing.id)
    : []
