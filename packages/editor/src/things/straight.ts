// "Straight on": a car, a log, a cloud. In the project it is a Projectile or a Bouncer with the right settings, and a Screen
// Wrap; here it is one thing, with a direction, a speed and what happens at the edge. Pure.
import {
  type CopyPlacement,
  type ProjectDoc,
  type SettingData,
  type Thing,
  TRAITS,
  type TraitAttachment,
  type TraitType,
} from '@knockabout/model'
import type { Draft } from 'immer'
import { lookingTo } from './faces.ts'

/** At the edge: in again on the other side, back the way it came, or gone. */
export type Edge = 'again' | 'back' | 'gone'
export interface Straight {
  /** 0 is right, 90 is down. */
  direction: number
  speed: number
  edge: Edge
  on: boolean
}
export const FIRST: Straight = { direction: 0, speed: 100, edge: 'again', on: true }

type Settings = Record<string, SettingData>
const setting = ({ type, settings }: Pick<TraitAttachment, 'type' | 'settings'>, key: string) =>
  settings[key] ?? TRAITS[type].settings[key]?.default
/** Every setting that makes it go straight on must be as we set it. Else it is what somebody made of it by hand. */
const fits = (trait: TraitAttachment, wanted: Settings) =>
  Object.entries(wanted).every(([key, value]) => setting(trait, key) === value)
const FLIES: Settings = { gravity: 0, onSolid: 'passThrough', lifetime: 0 }
const REBOUNDS: Settings = {
  ...{ gravity: 0, slowDown: 0, energyKept: 100, avoidFlatAngles: false },
  ...{ edgeEast: true, edgeSouth: true, edgeWest: true, edgeNorth: true },
}
const WRAPS: Settings = { direction: 'both', edge: 'scene' }
/** The name of the direction in each. */
const WAY: Partial<Record<TraitType, string>> = { projectile: 'direction', bouncer: 'startAngle' }

/** The trait that carries it. Null: this Thing does not go straight on. */
export function carrierOf({ traits }: Pick<Thing, 'traits'>): TraitAttachment | null {
  const found = traits.filter(
    (trait) =>
      typeof setting(trait, WAY[trait.type] ?? '') === 'number' &&
      fits(trait, trait.type === 'bouncer' ? REBOUNDS : FLIES),
  )
  const other = traits.some((trait) => trait.on && TRAITS[trait.type].mover && !found.includes(trait))
  return other || found.length !== 1 ? null : (found[0] as TraitAttachment)
}
export function straightOf(thing: Pick<Thing, 'traits'>): Straight | null {
  const carrier = carrierOf(thing)
  if (!carrier) return null
  const wrap = thing.traits.find(({ type }) => type === 'screenWrap')
  if (wrap && (wrap.on !== carrier.on || !fits(wrap, WRAPS))) return null
  if (wrap && carrier.type === 'bouncer') return null
  return {
    direction: setting(carrier, WAY[carrier.type] as string) as number,
    speed: setting(carrier, 'speed') as number,
    edge: carrier.type === 'bouncer' ? 'back' : wrap ? 'again' : 'gone',
    on: carrier.on,
  }
}
/** The traits that it consists of, to be shown as one. */
export const partsOf = (thing: Pick<Thing, 'traits'>): ReadonlySet<TraitType> => {
  const now = straightOf(thing)
  const carrier = now && carrierOf(thing)
  return new Set(carrier ? [carrier.type, ...(now.edge === 'again' ? ['screenWrap' as const] : [])] : [])
}
/** What one Copy does, where it differs. */
export function ofCopy(thing: Thing, copy: CopyPlacement): Straight | null {
  const every = straightOf(thing)
  const carrier = carrierOf(thing)
  if (!every || !carrier) return null
  const own = copy.traits?.[carrier.type]?.settings
  return {
    ...every,
    direction: (own?.[WAY[carrier.type] as string] as number | undefined) ?? every.direction,
    speed: (own?.speed as number | undefined) ?? every.speed,
  }
}

function made({ direction, speed, edge, on }: Straight): TraitAttachment[] {
  if (edge === 'back') {
    const { avoidFlatAngles } = REBOUNDS as { avoidFlatAngles: boolean }
    return [{ type: 'bouncer', on, settings: { startAngle: direction, avoidFlatAngles, speed } }]
  }
  const traits: { type: TraitType; on: boolean; settings: Settings }[] = [
    // It does not turn its picture by itself: that would turn a Snail on its back.
    { type: 'projectile', on, settings: { direction, speed, ...FLIES, gravity: 0, turnToFace: false } },
    ...(edge === 'again' ? [{ type: 'screenWrap' as const, on, settings: {} }] : []),
  ]
  return traits.map(
    (trait) => ({ ...trait, settings: usualLeftOut(trait.type, trait.settings) }) as TraitAttachment,
  )
}
/** A setting at its usual value is not written. */
const usualLeftOut = (type: TraitType, settings: Settings): Settings =>
  Object.fromEntries(
    Object.entries(settings).filter(([key, value]) => TRAITS[type].settings[key]?.default !== value),
  )

const look = (project: ProjectDoc, thing: Thing, copy: Draft<CopyPlacement>, direction: number) => {
  const set = lookingTo(project, thing, direction)
  if (!set) return
  if (set.angle !== undefined) {
    if (set.angle === 0) delete copy.angle
    else copy.angle = set.angle
  }
  if (set.flipX) copy.flipX = true
  else delete copy.flipX
}
/** For every Copy of the Thing. Those that go their own way keep it, also when the edge swaps the traits under it. */
export function goStraight(
  project: ProjectDoc,
  draft: Draft<ProjectDoc>,
  id: string,
  set: Partial<Straight>,
) {
  const before = project.things.find((each) => each.id === id)
  const thing = draft.things.find((each) => each.id === id)
  if (!before || !thing) return
  const was = straightOf(before)
  const old = was ? carrierOf(before) : null
  const parts = partsOf(before)
  const next = { ...FIRST, ...was, ...set }
  const news = made(next)
  const [carrier] = news as [TraitAttachment, ...TraitAttachment[]]
  const types = new Set(news.map(({ type }) => type))
  const at = old ? before.traits.findIndex(({ type }) => type === old.type) : before.traits.length
  const kept = thing.traits.filter(({ type }) => !parts.has(type) && !types.has(type))
  if (next.on) for (const other of kept) if (TRAITS[other.type].mover) other.on = false
  kept.splice(Math.min(at, kept.length), 0, ...news)
  thing.traits = kept
  for (const copy of draft.scenes.flatMap(({ copies }) => copies)) {
    if (copy.thing !== id) continue
    const own = old && copy.traits?.[old.type]
    if (own && old.type !== carrier.type && copy.traits) {
      const { [WAY[old.type] as string]: way, speed } = own.settings ?? {}
      const settings: Settings = {
        ...(way === undefined ? {} : { [WAY[carrier.type] as string]: way }),
        ...(speed === undefined ? {} : { speed }),
      }
      delete copy.traits[old.type]
      if (own.on !== undefined || Object.keys(settings).length > 0)
        copy.traits[carrier.type] = { ...(own.on === undefined ? {} : { on: own.on }), settings }
    }
    if (next.edge !== 'again') delete copy.traits?.screenWrap
    if (copy.traits && Object.keys(copy.traits).length === 0) delete copy.traits
    const ownWay = copy.traits?.[carrier.type]?.settings?.[WAY[carrier.type] as string]
    if (set.direction !== undefined && ownWay === undefined) look(project, before, copy, set.direction)
  }
}
/** For some Copies only: which way, and how fast. The edge is the same for all. */
export function goOwnWay(
  project: ProjectDoc,
  copies: readonly Draft<CopyPlacement>[],
  id: string,
  set: Partial<Pick<Straight, 'direction' | 'speed'>>,
) {
  const thing = project.things.find((each) => each.id === id)
  const every = thing && straightOf(thing)
  const carrier = thing && carrierOf(thing)
  if (!thing || !every || !carrier) return
  const way = WAY[carrier.type] as string
  for (const copy of copies) {
    copy.traits ??= {}
    copy.traits[carrier.type] ??= {}
    const own = copy.traits[carrier.type] as NonNullable<(typeof copy.traits)[TraitType]>
    own.settings ??= {}
    for (const [key, value, usual] of [
      [way, set.direction, every.direction],
      ['speed', set.speed, every.speed],
    ] as const) {
      if (value === undefined) continue
      if (value === usual) delete own.settings[key]
      else own.settings[key] = value
    }
    if (Object.keys(own.settings).length === 0) delete own.settings
    if (Object.keys(own).length === 0) delete copy.traits[carrier.type]
    if (Object.keys(copy.traits).length === 0) delete copy.traits
    if (set.direction !== undefined) look(project, thing, copy, set.direction)
  }
}

const WAYS: Record<number, string> = { 0: 'to the right', 90: 'down', 180: 'to the left', 270: 'up' }
export const wayText = (direction: number): string => WAYS[direction] ?? `at ${direction} degrees`
