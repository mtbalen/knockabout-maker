// A live edit: spec 03 section 11, "Hot replace". It takes effect between two steps.
import type { CopyPlacement, Scene, SettingData, ValueData, ValueDef } from '@knockabout/model'
import { valuesOf } from '@knockabout/model'
import { rulesReplaced } from '../rules/index.ts'
import { fullSettings } from './create.ts'
import { type CopyState, type Game, sceneOf, type World } from './world.ts'

/** Would the scene on screen have to start again to show this edit? Its running copy is left alone either way. */
export function needsSceneRestart(before: Game, after: Game, scene: string): boolean {
  const placed = (game: Game) => {
    const doc = game.index.scenes.get(scene)
    if (!doc) return null
    const { view, width, height, copies, layers } = doc
    return JSON.stringify([view, width, height, copies, layers.map(({ editor, ...layer }) => layer)])
  }
  return placed(before) !== placed(after)
}

/** Values keep what they hold, unless the definition's type changed. New ones start; deleted ones go. */
function refit(now: Record<string, ValueData>, defs: readonly ValueDef[]): Record<string, ValueData> {
  return Object.fromEntries(
    defs.map(({ id, start }) => [id, typeof now[id] === typeof start ? (now[id] as ValueData) : start]),
  )
}

/**
 * Swaps the document under a running game. The scene's size, layers, tiles and placed Copies stay as they were until
 * it is entered again, so the running scene keeps its old record. If its scene is gone, the first one starts.
 */
export function replaceGame(world: World, after: Game): void {
  const before = world.game
  const old = sceneOf(world)
  const now = after.index.scenes.get(world.scene)
  world.projectValues = refit(world.projectValues, after.project.values)
  if (!after.index.scenes.has(world.startScene)) world.startScene = after.project.firstScene
  // Without its scene, the old one stays to be looked at until the next step starts the first.
  // If the scene would look the same from the start, there is nothing old to keep.
  world.game = needsSceneRestart(before, after, world.scene)
    ? withRunningScene(after, now ?? old, old)
    : after
  remapControls(world, before, after)
  if (!now) {
    world.request = { kind: 'go', scene: after.project.firstScene }
    world.copies = []
    return
  }
  if (world.request?.kind === 'go' && !after.index.scenes.has(world.request.scene)) world.request = null
  world.sceneValues = refit(world.sceneValues, now.values)
  const placements = new Map(old.copies.map((placed) => [placed.id, placed]))
  world.copies = world.copies.filter((copy) => after.index.things.has(copy.thing))
  for (const copy of world.copies) {
    refitCopy(world, copy, copy.placement === null ? undefined : placements.get(copy.placement))
  }
  rulesReplaced(world, before)
}
/** A control's bit is its place in the list, so a held control may have moved. Deleted ones are let go. */
function remapControls(world: World, before: Game, after: Game): void {
  const moved = (mask: number) => {
    let out = 0
    for (const [id, bit] of before.controls) if ((mask & bit) !== 0) out |= after.controls.get(id) ?? 0
    return out
  }
  const { held, pressed, released } = world.input
  Object.assign(world.input, { held: moved(held), pressed: moved(pressed), released: moved(released) })
  world.taken.controls = moved(world.taken.controls)
}
/** The new document, with the present scene's shape as it was when it was entered. */
function withRunningScene(game: Game, now: Scene, old: Scene): Game {
  const { view, width, height, layers, copies, cameraStart } = old
  const scene: Scene = { ...now, view, width, height, layers, copies, cameraStart }
  const layerIndex = new Map(game.index.layers)
  layers.forEach((layer, order) => {
    layerIndex.set(layer.id, { layer, scene: scene.id, order })
  })
  const index = { ...game.index, scenes: new Map(game.index.scenes).set(scene.id, scene), layers: layerIndex }
  return { ...game, index, latest: game }
}
/** Values, settings and Looks follow the edit, except where a rule has already changed them. */
function refitCopy(world: World, copy: CopyState, placed: CopyPlacement | undefined): void {
  const { index } = world.game
  const thing = index.things.get(copy.thing)
  if (!thing) return
  const values: Record<string, ValueData> = {}
  for (const { id, start } of valuesOf(index, thing)) {
    const fresh =
      [placed?.values?.[id], thing.groupValues?.[id]].find((v) => typeof v === typeof start) ?? start
    const kept = copy.values[id]
    values[id] = copy.touched.includes(id) && typeof kept === typeof start ? (kept as ValueData) : fresh
  }
  copy.values = values
  if (!thing.looks.some((look) => look.id === copy.look)) {
    copy.look = thing.looks[0]?.id ?? null
    copy.lookStep = 0
    copy.lookDone = false
    copy.lookSpeed = null
  }
  copy.traits = copy.traits.filter((trait) => thing.traits.some(({ type }) => type === trait.type))
  for (const attached of thing.traits) {
    const state = copy.traits.find((trait) => trait.type === attached.type)
    if (!state) continue // A trait added while playing starts with the next Copy made.
    const fresh: Record<string, SettingData> = fullSettings(
      attached,
      placed?.traits?.[attached.type]?.settings,
    )
    for (const [name, value] of Object.entries(fresh)) {
      if (!copy.touched.includes(`${attached.type}.${name}`)) state.settings[name] = value
    }
  }
}
