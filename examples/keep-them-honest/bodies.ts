// Are bodies solid? Looks at every step of a play. Two on their feet may touch, but not stand in each other, and nobody
// comes out on the other side of the runner. A pair who block each other are drawn as one, and so is a pile.
import type { Snapshot } from '@knockabout/runtime'

/** Seen from above two people are 24 wide and about 20 deep: this near, they share more than a third of that. */
const [WIDE, DEEP] = [16, 13]
const LYING = new Set(['Flung', 'Back', 'Front', 'Tackle', 'Get up', 'Dive on it', 'Curled', 'Thrown off'])
const PLAYING = new Set(['back', 'air', 'run', 'return', 'loose', 'over'])
type One = Snapshot['copies'][number]

export function watchBodies(looks: Map<string, string>) {
  const pairs = new Map<string, number>()
  const near = new Map<number, number>()
  const met = new Map<number, { x: number; y: number; least: number }>()
  const found = {
    plays: 0,
    inside: 0,
    longest: 0,
    through: 0,
    heels: 0,
    squeezed: 0,
    flown: 0,
    where: {} as Record<string, number>,
  }
  const flying = new Map<string, number>()
  const beside = new Map<number, number>()
  let since = 0
  const note = (what: string) => {
    found.where[what] = (found.where[what] ?? 0) + 1
  }
  const slot = (one: One) => Number(one.values.v_p_slot)
  const attacks = (one: One) => 'v_p_tag' in one.values
  const lies = (one: One) => LYING.has(looks.get(one.look!)!)
  const state = (one: One) =>
    Number(one.values.v_p_with) > -1 ? ' blocking' : Number(one.values.v_p_down) > 0 ? ' down' : ''
  return {
    found,
    begin() {
      found.plays++
      since = 0
      pairs.clear()
      met.clear()
      near.clear()
      beside.clear()
      flying.clear()
    },
    step({ copies, projectValues: v }: Snapshot) {
      const phase = String(v.v_phase)
      since = phase === 'over' ? since + 1 : 0
      if (!PLAYING.has(phase) || since > 24) return
      const people = copies.filter(({ values }) => 'v_p_slot' in values)
      const has = (one: One) =>
        phase === 'return'
          ? !attacks(one) && slot(one) === Number(v.v_thief)
          : !['loose', 'air'].includes(phase) && attacks(one) && slot(one) === Number(v.v_carrier)
      const now = new Set<string>()
      // The runner shoulder in shoulder with one of their own, both on their feet.
      const own = phase === 'run' && people.find(has)
      if (own)
        for (const one of people) {
          if (one === own || !attacks(one) || lies(one) || lies(own)) continue
          const close = Math.hypot((one.x - own.x) / WIDE, (one.y - own.y) / DEEP) < 1.2
          const steps = close ? (beside.get(one.serial) ?? 0) + 1 : 0
          beside.set(one.serial, steps)
          if (steps === 10) found.squeezed++
        }
      people.forEach((one, i) => {
        for (const two of people.slice(i + 1)) {
          if (Math.hypot((one.x - two.x) / WIDE, (one.y - two.y) / DEEP) >= 1) continue
          if (lies(one) !== lies(two)) {
            // Somebody thrown, or diving, over somebody on their feet.
            const [low, high] = lies(one) ? [one, two] : [two, one]
            const inside = Math.hypot((low.x - high.x) / WIDE, (low.y - high.y) / DEEP) < 0.55
            const key = `${low.serial} over ${high.serial}`
            const steps = inside && phase === 'over' ? (flying.get(key) ?? 0) + 1 : 0
            flying.set(key, steps)
            if (steps === 6) {
              found.flown++
              note(`${attacks(low) ? 'A' : 'D'} thrown through ${attacks(high) ? 'A' : 'D'}`)
            }
          }
          if (lies(one) || lies(two)) continue
          if (attacks(one) !== attacks(two) && Number(one.values.v_p_with) === slot(two)) continue
          // A hand-off.
          if (phase === 'back' && v.v_is_a_run && attacks(one) && attacks(two) && (has(one) || has(two)))
            continue
          const key = `${one.serial} ${two.serial}`
          now.add(key)
          const steps = (pairs.get(key) ?? 0) + 1
          pairs.set(key, steps)
          found.longest = Math.max(found.longest, steps / 60)
          if (steps !== 10) continue
          found.inside++
          const who = [one, two].map((p) => (has(p) ? 'runner' : `${attacks(p) ? 'A' : 'D'}${state(p)}`))
          note(`${phase}: ${who.sort().join(' in ')}`)
        }
      })
      for (const key of pairs.keys()) if (!now.has(key)) pairs.delete(key)
      const runner = people.find(has)
      if (!runner || phase === 'over') return met.clear()
      for (const one of people) {
        if (attacks(one) === attacks(runner)) continue
        const [x, y] = [one.x - runner.x, one.y - runner.y]
        const far = Math.hypot(x, y)
        // Free, and right beside the runner, without a try.
        const idle = phase === 'run' && far < 11 && !lies(one) && state(one) === ''
        near.set(one.serial, idle ? (near.get(one.serial) ?? 0) + 1 : 0)
        found.heels = Math.max(found.heels, near.get(one.serial)! / 60)
        const from = met.get(one.serial)
        if (far > 18 || lies(one)) {
          met.delete(one.serial)
          if (!from || lies(one) || from.least > 9) continue
          if ((from.x * x + from.y * y) / Math.hypot(from.x, from.y) / far > -0.3) continue
          found.through++
          note(`${phase}: through a defender${state(one)}`)
        } else if (from) from.least = Math.min(from.least, far)
        else met.set(one.serial, { x, y, least: far })
      }
    },
    say: () =>
      `bodies: ${(found.inside / found.plays).toFixed(2)} a play inside each other over 0.15 s, longest ${found.longest.toFixed(2)} s; through the runner ${(found.through / found.plays).toFixed(3)} a play; thrown through somebody ${(found.flown / found.plays).toFixed(3)} a play; runner against their own ${(found.squeezed / found.plays).toFixed(2)} a play ${JSON.stringify(found.where)}`,
  }
}
