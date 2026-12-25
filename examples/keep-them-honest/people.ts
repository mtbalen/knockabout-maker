// The pretend people themselves: what they see, a fifth of a second late, and which keys they then hold. runs.ts,
// stops.ts and match.ts play with them. They are no judge of fun; they only try hard.
import type { Snapshot } from '@knockabout/runtime'

export const YARD = 11
/** How late a person sees things, in steps. */
export const LATE = 12
type One = { x: number; y: number; vx: number; vy: number; slot: number; free: boolean }
interface Carrying {
  me: One
  them: One[]
  glow: number | undefined
  lineY: number
  since: number
}
export type Keys = string[]
type RunnerHands = (seen: Carrying, memory: Record<string, number>) => Keys
const DIAGONAL = Math.SQRT1_2
const WAYS: [Keys, number, number][] = [
  [['up'], 0, -1],
  [['up', 'left'], -DIAGONAL, -DIAGONAL],
  [['up', 'right'], DIAGONAL, -DIAGONAL],
  [['left'], -1, 0],
  [['right'], 1, 0],
]
/** Follows the glow to the line, then takes the way with the most room. */
const goodRunner =
  ({ cuts = true, arm = true, lean = true, dodge = true } = {}): RunnerHands =>
  ({ me, them, glow, lineY, since }, memory) => {
    const keys: Keys = []
    const near = them
      .filter((d) => d.free && d.y < me.y + 6)
      .map((d) => ({ ...d, far: Math.hypot(d.x - me.x, d.y - me.y) / YARD }))
      .sort((a, b) => a.far - b.far)[0]
    // They will have moved on by the time the finger does.
    const soon = (one: One, t: number) => [one.x + one.vx * t, one.y + one.vy * t] as const
    if (me.y > lineY - 0.4 * YARD) {
      if (glow !== undefined) memory.glow = glow
      const off = (memory.glow ?? me.x) - me.x
      memory.lean ??= 0
      if (
        lean &&
        since > 12 &&
        me.y > lineY + 1.5 * YARD &&
        Math.abs(off) > 8 &&
        Math.abs(memory.lean) < 18
      ) {
        memory.lean += Math.sign(off)
        keys.push(off > 0 ? 'right' : 'left')
      }
    } else if (dodge && near && near.far < 6) {
      let best = -1e9
      for (const [way, dx, dy] of WAYS) {
        let score = -dy * (me.y > lineY - 3 * YARD ? 2.6 : 1.5)
        for (const d of them) {
          if (!d.free) continue
          for (const t of [0.35, 0.7]) {
            const [x, y] = soon(d, t)
            const [mx, my] = [me.x + (dx * 80 + me.vx * 0.2) * t, me.y + (dy * 80 + me.vy * 0.2) * t]
            const far = Math.hypot(x - mx, y - my) / YARD
            if (far < 4) score -= (4 - far) * 0.45
          }
        }
        if ((me.x < 60 && dx < 0) || (me.x > 580 && dx > 0)) score -= 2
        if (memory.way === dx * 10 + dy) score += 0.15
        if (score > best) {
          best = score
          keys.splice(0, 9, ...way)
          memory.next = dx * 10 + dy
        }
      }
      memory.way = memory.next!
    }
    if (near) {
      const [x, y] = soon(near, 0.2)
      const far = Math.hypot(x - me.x - me.vx * 0.2, y - me.y - me.vy * 0.2) / YARD
      const closing = far < near.far
      if (
        cuts &&
        closing &&
        far > 1.4 &&
        far < 3 &&
        Math.abs(near.x - me.x) < 1.6 * YARD &&
        near.y < me.y &&
        (memory.cut ?? 0) <= 0
      ) {
        // Let go of the side key for a step first, so that it is a press.
        const side = near.x > me.x ? 'left' : 'right'
        if (!(side === 'left' ? me.vx < -20 : me.vx > 20)) {
          keys.splice(0, 9, 'up', ...(memory.ready ? [side] : []))
          if (memory.ready) memory.cut = 66
          memory.ready = 1
        }
      } else memory.ready = 0
      if (arm && closing && far < 1.5 && (memory.arm ?? 0) <= 0) {
        keys.push('one')
        memory.arm = 66
      }
    }
    memory.cut = (memory.cut ?? 0) - 1
    memory.arm = (memory.arm ?? 0) - 1
    return keys
  }
export const runners: Record<string, RunnerHands> = {
  none: () => [],
  'hold up': () => ['up'],
  'hold left': () => ['left'],
  'hold right': () => ['right'],
  'hold down': () => ['down'],
  'mash all': ({ since }) => (since % 8 < 4 ? ['up', 'one', since % 16 < 8 ? 'left' : 'right'] : ['up']),
  good: goodRunner(),
  'no cut': goodRunner({ cuts: false }),
  'no arm': goodRunner({ arm: false }),
  'only lean': goodRunner({ dodge: false, cuts: false, arm: false }),
  'only dodge': goodRunner({ lean: false, cuts: false, arm: false }),
  neither: goodRunner({ cuts: false, arm: false }),
}
export function seeRunner(now: Snapshot): Carrying {
  const v = now.projectValues
  const make = (side: string) =>
    now.copies
      .filter(({ values }) => side in values)
      .map(({ x, y, vx, vy, values }) => ({
        ...{ x, y, vx, vy, slot: Number(values.v_p_slot) },
        free: Number(values.v_p_with) < 0 && Number(values.v_p_down) <= 0,
      }))
  return {
    me: make('v_p_tag').find(({ slot }) => slot === Number(v.v_carrier))!,
    them: make('v_p_reads'),
    glow: now.copies.find(({ thing, visible }) => thing === 't_gap' && visible)?.x,
    lineY: Number(v.v_line_y),
    since: 0,
  }
}
/**
 * Throws to the first who is looking and has room, by the number over their head. PASSES=star always presses Space, and
 * PASSES=1 always 1: what is choosing worth?
 */
export function passer(now: Snapshot, _i: number): Keys {
  const v = now.projectValues
  const them = now.copies.filter(({ values }) => 'v_p_reads' in values)
  const always = process.env.PASSES
  const open = [1, 2, 3, 4, 5].find((tag) => {
    const one = now.copies.find(({ values }) => values.v_p_tag === tag)
    if (always) return always === 'star' ? tag === 1 : one?.values.v_p_key === Number(always)
    if (!one || Number(v.v_t) < Math.max(0.9, Number(one.values.v_p_ready_at) - 0.4)) return false
    return Math.min(...them.map((d) => Math.hypot(d.x - one.x, d.y - one.y))) > 3 * YARD
  })
  const one = now.copies.find(({ values }) => values.v_p_tag === open)
  if (!one || (always && Number(v.v_t) < Math.max(0.9, Number(one.values.v_p_ready_at) - 0.3))) return []
  return [`to_${one.values.v_p_key}`]
}
interface Defending {
  phase: string
  me: One
  them: One[]
  ours: One[]
  ball: One
  land: { x: number; y: number }
  t: number
}
type DefenderHands = (seen: Defending, memory: Record<string, number>) => string[]
const ways = (x: number, y: number) => {
  const far = Math.hypot(x, y)
  if (far < 4) return []
  return [
    ...(Math.abs(x) / far > 0.38 ? [x > 0 ? 'right' : 'left'] : []),
    ...(Math.abs(y) / far > 0.38 ? [y > 0 ? 'down' : 'up'] : []),
  ]
}
/** Lets the called job run until the play shows itself, then goes to meet the ball, and dives late. */
export const goodDefender =
  ({ dive = true, change = true, reach = true } = {}): DefenderHands =>
  ({ phase, me, ours, ball, land, t }, memory) => {
    memory.tired = (memory.tired ?? 0) - 1
    memory.wait = (memory.wait ?? 0) - 1
    const target = phase === 'air' ? land : ball
    const far = (one: One) => Math.hypot(one.x - target.x, one.y - target.y) / YARD
    const nearest = ours.filter(({ free }) => free).sort((a, b) => far(a) - far(b))[0]
    if (
      change &&
      phase !== 'back' &&
      memory.wait <= 0 &&
      nearest &&
      nearest.slot !== me.slot &&
      far(nearest) < far(me) - 2
    ) {
      memory.wait = 24
      return ['two']
    }
    if (!me.free) return memory.tired <= 0 && t % 6 < 3 ? ['one'] : []
    if (phase === 'back') return []
    if (phase === 'air') {
      if (reach && far(me) < 2.2 && memory.tired <= 0) {
        memory.tired = 60
        return ['one']
      }
      return ways(land.x - me.x, land.y - me.y)
    }
    // Aim where they will be, not where they are.
    const ahead = Math.min(1.2, (far(me) * YARD) / 130) + 0.2
    const [x, y] = [ball.x + ball.vx * ahead, ball.y + ball.vy * ahead]
    const soon =
      Math.hypot(ball.x + ball.vx * 0.25 - me.x - me.vx * 0.2, ball.y + ball.vy * 0.25 - me.y - me.vy * 0.2) /
      YARD
    if (dive && soon < 2.8 && memory.tired <= 0) {
      memory.tired = 80
      memory.dives = (memory.dives ?? 0) + 1
      return ['one']
    }
    return ways(x - me.x, y - me.y)
  }
export const defenders: Record<string, DefenderHands> = {
  none: () => [],
  'hold up': () => ['up'],
  'hold down': () => ['down'],
  'mash dive': ({ t }) => (t % 10 < 5 ? ['one'] : []),
  good: goodDefender(),
  'no dive': goodDefender({ dive: false }),
  'no change': goodDefender({ change: false }),
}
export function seeDefender(now: Snapshot, t: number): Defending {
  const v = now.projectValues
  const people = now.copies
    .filter(({ values }) => 'v_p_slot' in values)
    .map(({ x, y, vx, vy, values }) => ({
      ...{ x, y, vx, vy, slot: Number(values.v_p_slot), theirs: 'v_p_tag' in values },
      free: Number(values.v_p_with) < 0 && Number(values.v_p_down) <= 0,
    }))
  const ours = people.filter(({ theirs }) => !theirs)
  const them = people.filter(({ theirs }) => theirs)
  return {
    ...{ phase: String(v.v_phase), t, ours, them },
    me: ours.find(({ slot }) => slot === Number(v.v_mine))!,
    ball: them.find(({ slot }) => slot === Number(v.v_carrier))!,
    land: { x: Number(v.v_land_x), y: Number(v.v_land_y) },
  }
}
/** With a ball that was taken: down the field, and off to one side of whoever is near and in front. */
export function homewards(now: Snapshot, waited: number): Keys {
  const { me, them } = seeDefender(now, 0)
  const front = them
    .filter((one) => one.free && one.y > me.y - 5 && Math.hypot(one.x - me.x, one.y - me.y) < 88)
    .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0]
  if (!front) return ['down']
  const near = Math.hypot(front.x - me.x, front.y - me.y) < 20 && waited % 2
  return ['down', front.x > me.x ? 'left' : 'right', ...(near ? ['one'] : [])]
}
