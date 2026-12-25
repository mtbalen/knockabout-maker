// What the pretend people of runs.ts and stops.ts do besides running and tackling: choices, kicks and loose balls.
import type { ProjectDoc } from '@knockabout/model'
import type { Snapshot } from '@knockabout/runtime'

const LATE = 12
type Values = Snapshot['projectValues']
/** `VALUES='{"v_holds_to":3}'` starts a project with other Values, to see something rare often. */
export function startWith(project: ProjectDoc) {
  // They have played before: the play clock counts from the first card.
  const given = { v_learned: 9, v_lessons: false, ...JSON.parse(process.env.VALUES ?? '{}') } as Record<
    string,
    number | boolean
  >
  for (const [id, start] of Object.entries(given))
    project.values.find((value) => value.id === id)!.start = start
}
/** The arrow of each card, and its page; then of each call. */
const PLAY_KEYS: Record<number, [string, number]> = {
  ...{ 1: ['left', 1], 5: ['up', 1], 2: ['down', 1], 3: ['right', 1] },
  ...{ 6: ['left', 2], 9: ['up', 2], 8: ['down', 2], 7: ['right', 2] },
}
const CALL_KEYS: Record<number, string> = { 2: 'left', 1: 'up', 3: 'down', 5: 'right' }
/** The keys that call a play, or without one, what the coach says: a press now and then. */
export function calling(v: Values, waited: number, want?: number): string[] {
  if (v.v_picture !== '' || waited < 24 || waited % 12) return []
  if (!want || v.v_choosing !== 'plays') return ['one']
  if (v.v_side === 'defence') return [CALL_KEYS[want]!]
  const [arrow, page] = PLAY_KEYS[want]!
  return v.v_page === page ? [arrow] : ['two']
}
const SNAP = Number(process.env.SNAP ?? 40)
/**
 * At the line. In front and late they hold Down until two seconds are left; when a few yards would do they try a feint
 * first; otherwise they snap after SNAP steps. PLAIN=1 does neither.
 */
export function atTheLine(v: Values, waited: number): string[] {
  const plain = !!process.env.PLAIN
  if (!plain && v.v_waits_out && v.v_running && v.v_counts)
    return Number(v.v_play_clock) > 2 ? (waited > 30 ? ['down'] : []) : ['one']
  const feints = !plain && v.v_kind === 'play' && Number(v.v_down) > 2 && Number(v.v_to_go) <= 6 && !v.v_late
  if (feints && waited === 40) return ['two']
  return waited === (feints ? 100 : SNAP) ? ['one'] : []
}
export const PLAY_NAMES = ['Power', 'Mesh', 'Stretch', '', 'Go long', 'Counter', 'Toss', 'Slants', 'Corners']
/** A foot that is a twentieth of a second out. */
/** A kick, three steps too early, as people are. AIM=-20 misses. */
export const kicks = (v: Values) =>
  !v.v_kicked && Math.abs(Number(v.v_kick_t) - 0.818 - Number(process.env.AIM ?? -3) / 60) < 0.009
    ? ['one']
    : []
/** After a loose ball, as it was a fifth of a second ago; and a dive when it is near. */
export function scrambler() {
  const seen: { x: number; y: number }[] = []
  return (now: Snapshot): string[] => {
    const v = now.projectValues
    const slot = v.v_side === 'attack' ? v.v_carrier : v.v_mine
    const mark = v.v_side === 'attack' ? 'v_p_tag' : 'v_p_reads'
    const me = now.copies.find(({ values }) => mark in values && values.v_p_slot === slot)
    seen.push({
      x: Number(v.v_ball_x) + Number(v.v_ball_speed_x) * 0.35,
      y: Number(v.v_ball_y) + Number(v.v_ball_speed_y) * 0.35,
    })
    if (seen.length < LATE || !me) return []
    const [dx, dy] = [seen.at(-LATE)!.x - me.x, seen.at(-LATE)!.y - me.y]
    return [
      ...(Math.abs(dx) > 5 ? [dx > 0 ? 'right' : 'left'] : []),
      ...(Math.abs(dy) > 5 ? [dy > 0 ? 'down' : 'up'] : []),
      ...(Math.hypot(dx, dy) < 24 ? ['one'] : []),
    ]
  }
}
