// Sounds of Looks: spec 03 section 9. Worked out from the state after each step. No node is touched here.
import type { AssetId, Layer, LookSound, Serial } from '@knockabout/model'
import { layerOf, sceneOf, spaceOf, traitOf, viewOf } from '../../sim/core/index.ts'
import type { Game, ReadCopy, ReadWorld } from '../../sim/core/world.ts'
import { inView, type ScreenPoint, toScreen } from '../../view/index.ts'

const LOOPS = 8
const LOOPS_OF_ONE = 4
/** For Copies without Camera Target, so that the player's own engine stands out. */
const OTHERS = 0.7
/** One that is already heard keeps its place until another is clearly nearer. */
const KEEP = 0.9

const soundsOf = new WeakMap<Game, ReadonlyMap<string, LookSound>>()
/** By Look. Only those with a sound that exists. */
export function lookSounds(game: Game): ReadonlyMap<string, LookSound> {
  const known = soundsOf.get(game)
  if (known) return known
  const found = new Map<string, LookSound>()
  for (const [id, { look }] of game.index.looks) {
    if (look.sound && game.index.assets.has(look.sound.sound)) found.set(id, look.sound)
  }
  soundsOf.set(game, found)
  return found
}

/** Where a point on a layer is in the view. */
export function onView(
  world: ReadWorld,
  layer: Layer | null,
  at: { x: number; y: number; height: number },
): ScreenPoint {
  const { view } = sceneOf(world)
  const size = world.game.project.viewSize
  if (!layer) return inView(toScreen(view, at, at.height), world.camera, size)
  const parallax = spaceOf(layer) === 'fixed' ? { x: 0, y: 0 } : layer.parallax
  return inView(toScreen(viewOf(world, layer), at, at.height), world.camera, size, parallax)
}
/** 1 in the view, falling to nothing half a view's width outside it. */
export function nearness(world: ReadWorld, at: ScreenPoint): number {
  const { width, height } = world.game.project.viewSize
  const dx = Math.max(0, -at.x, at.x - width)
  const dy = Math.max(0, -at.y, at.y - height)
  return Math.max(0, 1 - Math.hypot(dx, dy) / (width / 2))
}

export interface WantedLoop {
  serial: Serial
  sound: AssetId
  volume: number
  speed: number
}
export interface Footstep {
  sound: AssetId
  volume: number
}
export interface LookListener {
  /** After each step: the loops that should be heard now, and the sounds to play once. */
  hear(world: ReadWorld): { loops: WantedLoop[]; steps: Footstep[] }
  /** After a jump in time. */
  forget(): void
}
const inAir = (copy: ReadCopy): boolean => {
  if (copy.falling) return true
  const walker = traitOf(copy, 'platformWalker')
  return walker?.on === true && walker.readings.isOnGround === false
}
export function makeLookListener(): LookListener {
  /** Units since the last footstep, by Copy. */
  let walked = new Map<Serial, { sound: AssetId; units: number }>()
  let heard = new Set<string>()
  const keyOf = (serial: Serial, sound: AssetId) => `${serial} ${sound}`
  return {
    hear(world) {
      const sounds = lookSounds(world.game)
      const steps: Footstep[] = []
      if (sounds.size === 0) return { loops: [], steps }
      const still = new Map<Serial, { sound: AssetId; units: number }>()
      const wanted: (WantedLoop & { first: boolean; away: number })[] = []
      const { width, height } = world.game.project.viewSize
      for (const copy of world.copies) {
        const sound = copy.look === null ? undefined : sounds.get(copy.look)
        if (!sound || copy.removed) continue
        const { plays } = sound
        const layer = layerOf(world, copy)
        const silent = world.frozen || !copy.visible || !layer?.visible
        const speed = Math.hypot(copy.vx, copy.vy)
        const at = onView(world, layer, copy)
        const first = traitOf(copy, 'cameraTarget')?.on === true
        const volume = silent ? 0 : ((sound.volume ?? 100) / 100) * nearness(world, at) * (first ? 1 : OTHERS)
        if (plays.kind === 'everyDistance') {
          const before = walked.get(copy.serial)
          // The first comes after half the distance.
          let units = before?.sound === sound.sound ? before.units : plays.distance / 2
          if (!world.frozen && !inAir(copy)) units += speed / 60
          if (units >= plays.distance) {
            units %= plays.distance
            if (volume > 0) steps.push({ sound: sound.sound, volume })
          }
          still.set(copy.serial, { sound: sound.sound, units })
          continue
        }
        if (volume <= 0) continue
        const s = plays.kind === 'bySpeed' ? Math.min(1.5, speed / plays.fullSpeed) : null
        const near = Math.hypot(at.x - width / 2, at.y - height / 2)
        wanted.push({
          serial: copy.serial,
          sound: sound.sound,
          speed: s === null ? 1 : 0.7 + 0.7 * s,
          volume: volume * (s === null ? 1 : 0.3 + 0.7 * Math.min(1, s)),
          first,
          away: heard.has(keyOf(copy.serial, sound.sound)) ? near * KEEP : near,
        })
      }
      walked = still
      wanted.sort((a, b) => Number(b.first) - Number(a.first) || a.away - b.away || a.serial - b.serial)
      const count = new Map<AssetId, number>()
      const loops: WantedLoop[] = []
      for (const { serial, sound, volume, speed } of wanted) {
        const same = count.get(sound) ?? 0
        if (loops.length >= LOOPS || same >= LOOPS_OF_ONE) continue
        count.set(sound, same + 1)
        loops.push({ serial, sound, volume, speed })
      }
      heard = new Set(loops.map(({ serial, sound }) => keyOf(serial, sound)))
      return { loops, steps }
    },
    forget() {
      walked = new Map()
      heard = new Set()
    },
  }
}
