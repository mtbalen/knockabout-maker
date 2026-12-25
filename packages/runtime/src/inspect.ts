import { type Layer, readTiles, type Serial, TRAITS } from '@knockabout/model'
import type { CopyInfo, EndInfo, InspectQuery, PickHit, Snapshot, SpeechContent } from './api.ts'
import { itemsUnder, viewOf } from './sim/core/geometry.ts'
import { asText } from './sim/core/text.ts'
import { living, lookSpeedOf, type ReadCopy, type ReadWorld, sceneOf, type Timer } from './sim/core/world.ts'
import { blockItems, type ScreenPoint, toGround } from './view/index.ts'

const inSeconds = (timers: readonly Readonly<Timer>[]) =>
  timers.map(({ name, left }) => ({ name, seconds: left / 60 }))

function infoOf(copy: ReadCopy, touching: Serial[]): CopyInfo {
  const {
    serial,
    placement,
    thing,
    layer,
    x,
    y,
    height,
    vx,
    vy,
    vh,
    direction,
    facing,
    look,
    lookStep,
    visible,
  } = copy
  const on = copy.traits.filter((trait) => trait.on).map((trait) => trait.type)
  return {
    ...{
      serial,
      placement,
      thing,
      layer,
      x,
      y,
      height,
      vx,
      vy,
      vh,
      direction,
      facing,
      look,
      lookStep,
      visible,
    },
    values: { ...copy.values },
    mover: on.find((type) => TRAITS[type].mover) ?? null,
    traitsOn: on,
    touching,
    timers: inSeconds(copy.timers),
    lastRule: copy.lastRule,
    lookSpeed: lookSpeedOf(copy),
  }
}
export function inspectWorld(world: ReadWorld, { copies, things }: InspectQuery = {}): Snapshot {
  const touching = new Map<Serial, Serial[]>()
  const note = (a: Serial, b: Serial) => touching.set(a, [...(touching.get(a) ?? []), b])
  for (const { a, b } of world.contacts.touching) {
    note(a, b)
    note(b, a)
  }
  const wanted = living<ReadCopy>(world).filter(
    (copy) => (copies?.includes(copy.serial) ?? true) && (things?.includes(copy.thing) ?? true),
  )
  return {
    step: world.step,
    scene: world.scene,
    sceneTime: Math.max(0, world.sceneStep) / 60,
    frozen: world.frozen,
    copies: wanted.map((copy) => infoOf(copy, touching.get(copy.serial) ?? [])),
    projectValues: { ...world.projectValues },
    sceneValues: { ...world.sceneValues },
    timers: inSeconds(world.timers),
    speech: speechOf(world),
    camera: toGround(sceneOf(world).view, world.camera, 0),
    ended: endOf(world),
  }
}
/** Copies and blocks, front to back. */
export function pickInWorld(world: ReadWorld, point: ScreenPoint): PickHit[] {
  const { index } = world.game
  const { layers } = sceneOf(world)
  const blocksOf = (layer: Layer) => {
    const tiles = readTiles(index, layer)
    return tiles ? blockItems(viewOf(world, layer), tiles, index.layers.get(layer.id)?.order ?? 0) : []
  }
  return itemsUnder(world, point, blocksOf).map((item): PickHit => {
    if ('copy' in item) {
      const { serial, placement } = item.copy
      return { kind: 'copy', serial, ...(placement === null ? {} : { placement }) }
    }
    const { column, row, at } = item
    return { kind: 'block', layer: layers[item.layer]?.id ?? '', column, row, at }
  })
}
/** The score is a Value of the whole project with that name, however it is written. */
export function endOf({ ended, game, projectValues }: ReadWorld): EndInfo | null {
  if (!ended) return null
  const score = game.project.values.find(({ name }) => name.trim().toLowerCase() === 'score')
  const shown = score && { name: score.name.trim(), text: asText(projectValues[score.id] ?? score.start) }
  return { ...ended, score: shown ?? null }
}
export function speechOf(world: ReadWorld): SpeechContent | null {
  const { open, highlight } = world.speech
  if (!open) return null
  const thing = world.game.index.things.get(open.thing)
  const { box, text, choices } = open
  return { box, thing: thing?.id ?? null, speaker: thing?.name ?? '', text, choices: [...choices], highlight }
}
