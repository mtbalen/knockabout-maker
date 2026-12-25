// Which landings of juice are heard: spec 07 section 1, "When twenty things happen at once".
import type { AssetId, JuicePreset } from '@knockabout/model'
import { findCopy } from '../../sim/core/index.ts'
import type { JuiceCue, ReadCopy, ReadWorld } from '../../sim/core/world.ts'
import { nearness, onView } from './looks.ts'

/** 0.1 s. */
const TOGETHER = 6
const HEARD = 3

export interface JuiceListener {
  hear(world: ReadWorld): { sound: AssetId; volume: number }[]
  forget(): void
}
export function makeJuiceListener(): JuiceListener {
  /** When each action last landed on each Copy. */
  let landed = new Map<string, number>()
  const groups = new Map<JuicePreset, { since: number; count: number }>()
  /** Copies as they were listed after the step before. One that has just been removed is only here. */
  let before: readonly ReadCopy[] = []
  const isSeen = (world: ReadWorld, cue: JuiceCue): boolean => {
    if (cue.copy === null) return true
    const copy = findCopy(world, cue.copy) ?? findCopy({ copies: before }, cue.copy)
    if (copy) return copy.onScreen
    const layer = cue.layer === null ? null : (world.game.index.layers.get(cue.layer)?.layer ?? null)
    return nearness(world, onView(world, layer, cue)) === 1
  }
  return {
    hear(world) {
      const { step } = world
      const sounds: { sound: AssetId; volume: number }[] = []
      const now = new Map<string, number>()
      for (const cue of world.juiceCues) {
        const key = `${cue.rule} ${cue.action} ${cue.copy ?? ''}`
        const already = now.has(key)
        now.set(key, step)
        // Every step is too often: it plays once, until it misses a step.
        if (already || landed.get(key) === step - 1 || !isSeen(world, cue)) continue
        const { preset, parts } = cue.juice
        const group = groups.get(preset)
        const count = group && step - group.since < TOGETHER && step >= group.since ? group.count + 1 : 1
        groups.set(preset, { since: count === 1 ? step : (group?.since ?? step), count })
        const sound = parts?.sound
        if (sound && count <= HEARD) sounds.push({ sound: sound.sound, volume: sound.volume / 100 })
      }
      landed = now
      before = world.copies
      return sounds
    },
    forget() {
      landed = new Map()
      groups.clear()
      before = []
    },
  }
}
