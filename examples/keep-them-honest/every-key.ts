// The strip at the foot says what each key does. This plays, stops in every moment, presses every key there is, and
// compares what follows with what follows without it. A word on the strip must come true, and a key without a word must
// do nothing. So the words can never drift away from the rules.

import type { ProjectDoc } from '@knockabout/model'
import { createRuntime, type Runtime, type Snapshot } from '@knockabout/runtime'
import { expect } from 'vitest'
import { controls, MOMENTS } from './controls.ts'
import { makeProject } from './project.ts'

export type Device = 'keyboard' | 'gamepad' | 'touch'
/** What is drawn on the strip, and what somebody then presses: the names of the browser and of the engine. */
const REAL: Record<string, string | string[]> = {
  ...{ space: 'Space', period: 'Period', enter: 'Enter', slash: 'Slash' },
  arrows: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'],
  letters: ['KeyA', 'KeyD', 'KeyW', 'KeyS'],
  down: ['', '', '', 'ArrowDown'],
  ...{ south: 'south', west: 'west', north: 'north', east: 'east', right: 'rightShoulder' },
  'left-shoulder': 'leftShoulder',
  // A finger pushes the stick; the round buttons are the two actions.
  ...{ 'touch-a': 'action1', 'touch-b': 'action2' },
}
const STICK = {
  gamepad: ['leftStickLeft', 'leftStickRight', 'leftStickUp', 'leftStickDown'],
  touch: ['left', 'right', 'up', 'down'],
  keyboard: [],
}
/** Where nothing is drawn: what would be there. */
const PLAIN: Record<Device, Record<string, string>> = {
  keyboard: { one: 'space', two: 'enter', ways: 'arrows' },
  gamepad: { one: 'south', two: 'west', ways: 'stick' },
  touch: { one: 'touch-a', two: 'touch-b', ways: 'stick' },
}
/** Everything that listens to a key, a button of a pad, or a round button. */
const bits = (name: string) =>
  controls.reduce((all, { keys, gamepad, role, touch }, i) => {
    const mine = keys.includes(name) || gamepad.includes(name as never) || (role === name && touch !== false)
    return mine ? all | (1 << i) : all
  }, 0)
const NUMBERS = ['to_1', 'to_2', 'to_3', 'to_4', 'to_5']
const WAYS = ['left', 'right', 'up', 'down']
/** Presses what the picture says is to be pressed for this. */
function press(runtime: Runtime, key: string | undefined, first: boolean, device: Device = 'keyboard') {
  let [held, pointers] = [0, [] as { id: number; state: 'down' | 'up'; x: number; y: number }[]]
  if (key) {
    const { copies, camera, projectValues: v } = runtime.inspect()
    const shown = (slot: number) =>
      copies.find(({ thing, visible, values }) => thing === 't_cap' && visible && values.v_cap_slot === slot)
        ?.values.v_cap_is as string | undefined
    const way = WAYS.indexOf(key)
    if (key.startsWith('to_')) {
      const tag = copies.find(({ values, visible }) => visible && values.v_t_key === Number(key.at(-1)))
      if (device === 'keyboard') held = bits(`Digit${key.at(-1)}`)
      else if (device === 'gamepad')
        held = tag ? bits(REAL[String(tag.values.v_t_is).split('-')[0]!] as string) : 0
      // Pressed where the tag is drawn, near or far.
      else if (tag && v.v_phase === 'back')
        pointers = [
          {
            ...{ id: 1, state: first ? 'down' : 'up' },
            x: Math.round((tag.x - camera.x + 320) * 16),
            y: Math.round((tag.y - camera.y + 180) * 16),
          },
        ]
    } else {
      const cell = shown(way >= 0 ? 1 : key === 'one' ? 3 : 4) || PLAIN[device][way >= 0 ? 'ways' : key]!
      const real = cell === 'stick' ? STICK[device] : REAL[cell]!
      held = bits(Array.isArray(real) ? real[way]! || 'nothing' : real)
    }
  }
  const other = device === 'keyboard' ? {} : { device }
  runtime.step(1, { held, pressed: first ? held : 0, pointers, ...other })
}
export const values = (now: Snapshot) => now.projectValues
export const person = (now: Snapshot, slot: number, attacks: boolean) =>
  now.copies.find((one) => one.values.v_p_slot === slot && 'v_p_tag' in one.values === attacks)
/** The one the player is: whoever has the gold ring. */
const me = (now: Snapshot) => {
  const v = values(now)
  return v.v_side === 'attack' ? person(now, Number(v.v_carrier), true) : person(now, Number(v.v_mine), false)
}
interface Seen {
  before: Snapshot
  /** Step after step, with the key and without it. */
  after: Snapshot[]
  without: Snapshot[]
  key: string
}
const ever = ({ after, without }: Seen, what: (now: Snapshot) => boolean) =>
  after.some(what) && !without.slice(0, 3).some(what)
const moved = ({ after, without }: Seen) => {
  const [a, b] = [me(after.at(-1)!), me(without.at(-1)!)]
  return !!a && !!b && Math.hypot(a.x - b.x, a.y - b.y) > 0.5
}
/** Each word there is on the strip, and what must then be so. */
const TRUE: Record<string, (seen: Seen) => boolean> = {
  Choose: ({ after, without }) =>
    JSON.stringify(values(after.at(-1)!)) !== JSON.stringify(values(without.at(-1)!)),
  Start: (seen) => ever(seen, ({ scene }) => scene === 's_field'),
  'Go on': (seen) =>
    ever(
      seen,
      (now) => now.scene !== seen.before.scene || values(now).v_phase !== values(seen.before).v_phase,
    ),
  'Pick a card': (seen) => ever(seen, (now) => values(now).v_phase === 'set'),
  'Coach’s pick': (seen) => {
    const v = values(seen.after.at(-1)!)
    const pick = values(seen.before).v_pick
    if (values(seen.before).v_choosing !== 'plays')
      return seen.after.some((now) => values(now).v_choosing === 'plays' || values(now).v_phase === 'kick')
    return v.v_phase === 'set' && pick === (v.v_side === 'attack' ? v.v_play : v.v_call)
  },
  'More plays': (seen) => ever(seen, (now) => values(now).v_page === 2),
  'First four': (seen) => ever(seen, (now) => values(now).v_page === 1),
  'Time-out': (seen) =>
    values(seen.after.at(-1)!).v_running === false &&
    Number(values(seen.after.at(-1)!).v_outs_us) === Number(values(seen.before).v_outs_us) - 1,
  'Hold: run clock': (seen) => ever(seen, (now) => Number(values(now).v_clock_pace) > 1),
  'Start play': (seen) => ever(seen, (now) => values(now).v_phase === 'back'),
  Bluff: (seen) => ever(seen, (now) => now.timers.some(({ name }) => name === 'Voice')),
  Move: moved,
  Steer: moved,
  Run: moved,
  'Bend the run': (seen) =>
    values(seen.after.at(-1)!).v_lean !== values(seen.without.at(-1)!).v_lean || moved(seen),
  Throw: (seen) => {
    const flying = seen.after.find((now) => values(now).v_phase === 'air')
    if (!flying) return false
    const to = person(flying, Number(values(flying).v_thrown_to), true)
    return to?.values.v_p_key === Number(seen.key.at(-1)) && values(seen.without.at(-1)!).v_phase === 'back'
  },
  'To the star': (seen) => {
    const flying = seen.after.find((now) => values(now).v_phase === 'air')
    if (!flying) return false
    const to = person(flying, Number(values(flying).v_thrown_to), true)
    return to?.values.v_p_key === values(flying).v_first_key
  },
  'Bluff throw': (seen) =>
    ever(seen, (now) => Number(values(now).v_fakes) === Number(values(seen.before).v_fakes) + 1),
  'Arm out': (seen) => ever(seen, (now) => now.timers.some(({ name }) => name === 'Arm out')),
  Dive: (seen) =>
    ever(seen, (now) => values(now).v_dived === true || now.timers.some(({ name }) => name === 'Dive')),
  'Break free': (seen) =>
    Number(me(seen.after[1]!)?.values.v_p_hold) < Number(me(seen.without[1]!)?.values.v_p_hold),
  // Whoever is the nearest already stays it.
  'Change player': ({ after, before }) => {
    const v = values(after[0]!)
    if (v.v_phase === 'return' || v.v_phase === 'loose') return true
    return v.v_mine !== values(before).v_mine
  },
  'Reach up': (seen) => ever(seen, (now) => now.timers.some(({ name }) => name === 'Reach')),
  Kick: (seen) => ever(seen, (now) => values(now).v_kicked === true),
  'No huddle': (seen) => ever(seen, (now) => values(now).v_no_huddle === true),
  // From further away it is only a word of what to do there. So it is while the ball is still flying up.
  'Fall on it': (seen) => {
    const [one, v] = [me(seen.before), values(seen.before)]
    const far = one ? Math.hypot(one.x - Number(v.v_ball_x), one.y - Number(v.v_ball_y)) : 99
    return (
      far > 2 * 11 ||
      Number(v.v_ball_up) >= 1.2 * 11 ||
      Number(v.v_loose_t) < 0.5 ||
      seen.after.some(
        (now) =>
          Number(me(now)?.values.v_p_down) > 0 ||
          Number(me(now)?.values.v_p_lunges) > 0 ||
          values(now).v_phase !== 'loose',
      )
    )
  },
}
TRUE['Play again'] = TRUE['Go on']!
TRUE['No huddle!'] = () => true
/** Any key goes on here, and the strip names one. */
const ANY = new Set(['break', 'over', 'ended', 'title', 'watching'])
/** What there is of the game, without what only remembers which key was used. */
const same = (now: Snapshot) =>
  JSON.stringify([
    now.scene,
    now.copies
      .filter(({ values: own }) => 'v_p_slot' in own)
      .map(({ x, y, look, values: own }) => [x.toFixed(4), y.toFixed(4), look, own.v_p_with, own.v_p_down]),
    [
      'phase',
      'mine',
      'carrier',
      'chosen',
      'page',
      'choice',
      'kicked',
      'hands',
      'running',
      'fakes',
      'dived',
      'clock',
    ].map((name) => values(now)[`v_${name}`]),
  ])

export async function load(project: ProjectDoc) {
  const runtime = createRuntime({ headless: true })
  await runtime.load(project, { get: async () => new Blob() })
  runtime.on('diagnostic', (diagnostic) => {
    throw new Error(JSON.stringify(diagnostic))
  })
  return runtime
}
export const withValues = (project: ProjectDoc, given: Record<string, number | string | boolean>) => {
  for (const [id, start] of Object.entries(given)) project.values.find((one) => one.id === id)!.start = start
  return project
}
const CHASES = new Set(['defender', 'chase', 'loose', 'their-throw'])
/** Somebody who plays a little: enough to come to every moment. */
function hand(now: Snapshot, waited: number): string | undefined {
  const v = values(now)
  const moment = MOMENTS[Number(v.v_moment) - 1]?.id
  if (['cards', 'calls', 'choice', 'line', 'title', 'over', 'ended', 'break'].includes(moment ?? ''))
    return waited === 110 ? 'one' : undefined
  if (moment === 'pocket')
    return Number(v.v_t) > Number(v.v_first_at) + 0.3 ? `to_${v.v_first_key}` : undefined
  if (moment === 'runner' || moment === 'run-back') return moment === 'runner' ? 'up' : 'down'
  if (moment === 'kick') return waited > 60 && Math.abs(Number(v.v_aim)) < 0.1 ? 'one' : undefined
  if (CHASES.has(moment ?? '')) {
    const one = me(now)
    if (!one) return undefined
    const [dx, dy] = [Number(v.v_ball_x) - one.x, Number(v.v_ball_y) - one.y]
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'
  }
  return undefined
}

const proved = new Map<string, number>()
const wrong: string[] = []
/** Every key, here and now. Says whether anything could be shown: not if the moment was over too soon. */
function prove(runtime: Runtime, moment: string, device: Device) {
  const start = runtime.snapshot()
  const before = runtime.inspect()
  const v = values(before)
  const steps = 16
  const go = (key?: string) => {
    runtime.restore(start)
    const holds = key && WAYS.includes(key) ? steps : 4
    return Array.from({ length: steps }, (_, i) => {
      press(runtime, i < holds ? key : undefined, i === 0, device)
      return runtime.inspect()
    })
  }
  const without = go()
  // Until something else begins by itself. The strip is one step behind: where the whistle went in this very step, there is nothing to show.
  const ends = without.findIndex((now) => values(now).v_moment !== v.v_moment)
  const until = ends < 0 ? steps : ends
  if (until === 0) return false
  const tired = (name: string) => before.timers.some((one) => one.name === name)
  const words: [string, string[]][] = [
    [String(v.v_says_ways), WAYS],
    [String(v.v_says_numbers), NUMBERS],
    [String(v.v_says_one), ['one']],
    [String(v.v_says_two), ['two']],
  ]
  let shown = false
  for (const [word, keys] of words) {
    const seen = keys.map((key): Seen => ({ before, after: go(key), without, key }))
    const how = [
      'phase',
      't',
      'play',
      'hands',
      'mine',
      'carrier',
      'gain',
      'caught',
      'hands_off_at',
      'blocked',
    ]
    const at = `${moment}: ${word || 'nothing'} (${keys.join(' ')}) step ${before.step} ${how.map((name) => `${name}=${v[`v_${name}`]}`).join(' ')}`
    if (word === '') {
      if (ANY.has(moment)) continue
      const does = seen.filter(({ after }) =>
        after.some((now, i) => i < until && same(now) !== same(without[i]!)),
      )
      if (does.length) wrong.push(`${at} does something: ${does.map(({ key }) => key).join(' ')}`)
    } else {
      // Arms and hands get tired for a second. The strip does not flicker for that.
      if (word === 'Arm out' && tired('Arm tired')) continue
      if (word === 'Reach up' && tired('Reach tired')) continue
      if (word === 'Bluff' && tired('Voice')) continue
      if (without.at(-1)!.scene !== before.scene || values(without.at(-1)!).v_phase !== v.v_phase) continue
      const test = TRUE[word]
      if (!test) throw new Error(`Nobody knows what "${word}" means.`)
      // All five numbers; of the four ways, whichever is not the way they go anyhow.
      const held = word === 'Throw' ? seen.every(test) : seen.some(test)
      if (!held) wrong.push(at)
      const name = `${moment}: ${word}`
      proved.set(name, (proved.get(name) ?? 0) + 1)
      shown = true
    }
  }
  runtime.restore(start)
  return shown
}
async function play(device: Device, project: ProjectDoc, seed: number, steps: number, sceneId?: string) {
  const runtime = await load(project)
  runtime.start({ seed, paused: true, ...(sceneId ? { sceneId } : {}) })
  let [moment, waited, last] = ['', 0, undefined as string | undefined]
  for (let i = 0; i < steps; i++) {
    // Everybody is only looked at when that is needed: a match has forty thousand steps.
    const now = CHASES.has(moment) && i % 4 === 0 ? runtime.inspect() : runtime.inspect({ things: [] })
    const id = MOMENTS[Number(values(now).v_moment) - 1]?.id ?? ''
    waited = id === moment ? waited + 1 : 0
    moment = id
    // A fifth of a second for the hand to arrive, as the rules have it too.
    const words = `${id}/${values(now).v_says_one}/${values(now).v_says_two}`
    if (
      id &&
      (waited === 20 || waited === 75 || (id === 'hand-off' && waited === 12)) &&
      (tried.get(words) ?? 0) < (device === 'keyboard' ? 4 : 2)
    ) {
      if (prove(runtime, id, device)) tried.set(words, (tried.get(words) ?? 0) + 1)
    }
    const key = CHASES.has(id) && i % 4 !== 0 ? last : hand(now, waited)
    press(runtime, key, key !== last, device)
    last = key
  }
}
const tried = new Map<string, number>()

/** Plays through every moment with this in the hand. */
export async function everyKey(device: Device) {
  const known = { v_learned: 9 }
  const from = (side: 'attack' | 'defence', more: Record<string, number | string | boolean> = {}) =>
    withValues(makeProject({ hands: 'person', side }), { ...known, ...more })
  await play(
    device,
    withValues(makeProject({ hands: 'person', title: true }), { ...known, v_lessons: false }),
    1,
    400,
  )
  await play(device, from('attack'), 2, 3000)
  await play(device, from('attack', { v_page: 2 }), 5, 2000)
  await play(device, from('defence'), 3, 3000)
  // Late, with the clock running and points missing: time-outs, no huddle, and letting it run.
  await play(device, from('attack', { v_quarter: 4, v_clock: 60, v_them: 7, v_running: true }), 4, 2500)
  await play(device, from('attack', { v_quarter: 4, v_clock: 60, v_us: 9, v_running: true }), 6, 2000)
  await play(
    device,
    from('defence', { v_quarter: 4, v_clock: 50, v_us: 0, v_them: 3, v_running: true }),
    7,
    2500,
  )
  // Kicks, and the choice before them.
  await play(device, from('attack', { v_down: 4, v_choosing: 'fourth', v_line: 80 }), 8, 1500)
  await play(device, from('attack', { v_down: 4, v_choosing: 'fourth', v_line: 30 }), 9, 1500)
  await play(device, from('defence', { v_down: 4, v_choosing: 'fourth', v_line: 30 }), 10, 1500)
  // Balls that are dropped and picked off much more often than they should be.
  await play(device, from('attack', { v_holds_to: 0 }), 11, 2000)
  await play(device, from('defence', { v_holds_to: 0 }), 12, 2000)
  await play(device, from('defence', { v_picks: 0.9 }), 13, 2500)
  await play(device, from('attack', { v_picks: 0.9 }), 14, 2500)
  await play(device, from('attack', { v_interval: 'half' }), 15, 120, 's_break')
  console.log([...proved].map(([name, times]) => `${name} ×${times}`).join('\n'))
  expect(wrong).toEqual([])
  const met = new Set([...proved.keys()].map((name) => name.split(':')[0]))
  // The others have no key to press: they only say so.
  const silent = MOMENTS.filter(({ ways, numbers, one, two }) => ways || numbers || one || two)
  expect(silent.map(({ id }) => id).filter((id) => !met.has(id))).toEqual([])
}
