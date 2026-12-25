// What a piece of the library can do, before anybody takes it: its pictures in turn, and one line in words.
import type { Look, Thing, TraitType } from '@knockabout/model'
import type { Placed } from './make.ts'

const WALKS = ['Walk', 'Drives', 'Rolls', 'Fly']
export interface Turn {
  frames: readonly { x: number; y: number; w: number; h: number }[]
  mirrored: boolean
  /** Seconds that each frame stays. */
  each: number
  /** Where it stands, in pixels of the picture. */
  anchor: { x: number; y: number }
}
function turnOf({ facings, fps, anchor, density = 1 }: Look): Turn | null {
  // South, if it turns: so one sees its face. The still picture is the same.
  const at = facings.length === 1 ? 0 : facings.length / 4
  const facing = facings[at] ?? facings[0]
  if (!facing) return null
  const own = 'mirrorOf' in facing ? facings[facing.mirrorOf] : facing
  if (!own || !('frames' in own) || own.frames.length === 0) return null
  return {
    frames: own.frames.flatMap(({ hold = 1, ...frame }) => Array.from({ length: hold }, () => frame)),
    ...{ mirrored: 'mirrorOf' in facing, each: 1 / Math.max(fps, 1) },
    anchor: { x: anchor.x * density, y: anchor.y * density },
  }
}
/** What it shows, one after the other: how it stands comes first, and tells how large all are drawn. */
export function turnsOf({ looks }: Thing): Turn[] {
  const [usual, ...rest] = looks
  if (!usual) return []
  const walks = rest.filter(({ name }) => WALKS.includes(name))
  const others = rest.filter(({ name }) => !WALKS.includes(name))
  return [usual, ...walks, ...others].flatMap((look) => turnOf(look) ?? [])
}
/** Which frame is seen after so many seconds. Each turn is seen whole, and for a second at least. */
export function frameAt(
  turns: readonly Turn[],
  seconds: number,
): { turn: Turn; frame: Turn['frames'][number] } | null {
  const lasts = (turn: Turn) => {
    const once = turn.frames.length * turn.each
    return once * Math.max(1, Math.ceil(1 / once))
  }
  const all = turns.reduce((sum, turn) => sum + lasts(turn), 0)
  if (all === 0) return null
  let left = seconds % all
  for (const turn of turns) {
    if (left < lasts(turn)) {
      const frame = turn.frames[Math.floor(left / turn.each) % turn.frames.length]
      return frame ? { turn, frame } : null
    }
    left -= lasts(turn)
  }
  return null
}

const DOES: Partial<Record<TraitType, string>> = {
  topDownMover: 'you steer it with the arrow keys',
  car: 'you drive it with the arrow keys',
  chaser: 'it runs after the player',
  projectile: 'it flies until it hits something',
  bouncer: 'it flies about and bounces off walls',
  pathFollower: 'it goes along a path that you draw',
  solid: 'nothing walks through it',
  oneWayLedge: 'you can jump up through it and stand on it',
  draggable: 'the player can drag it',
  fades: 'it fades away',
}
const listed = (words: readonly string[]) =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`

/** "Knight: you steer it with the arrow keys, and it jumps. Pictures: walk, attack, jump, hurt and down." */
export function canDo(item: Pick<Placed, 'name' | 'kind' | 'thing'>): string {
  if (item.kind === 'tiles') return `${item.name}: tiles to paint the ground with.`
  if (item.kind === 'backdrop') return `${item.name}: stands behind the whole scene.`
  const { traits = [], looks = [] } = item.thing ?? {}
  const does = traits.flatMap(({ type, on, settings }) => {
    if (!on) return []
    if (type === 'platformWalker')
      return settings.controlledBy === 'patrol'
        ? 'it walks to and fro by itself'
        : 'you steer it with the arrow keys, and it jumps'
    return DOES[type] ?? []
  })
  // "2", "3": the faces of a die, and no words for a picture.
  const pictures = looks.slice(1).flatMap(({ name }) => (/^\d+$/.test(name) ? [] : name.toLowerCase()))
  const more = looks.length - 1 - pictures.length
  const named = [...pictures, ...(more > 0 ? [`${more} more`] : [])]
  return `${item.name}: ${does.length > 0 ? listed(does) : 'it stands still until a rule tells it what to do'}.${
    named.length > 0 ? ` Pictures: ${listed(named)}.` : ''
  }`
}
