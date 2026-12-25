// Whole matches with pretend people at the controls: node examples/keep-them-honest/play-match.ts <seed> [file for film.ts]
// THINK is how many steps they take to choose (150), VALUES what to begin with. One line of JSON says what it came to.
import { writeFileSync } from 'node:fs'
import { createRuntime } from '@knockabout/runtime'
import { atTheLine, calling, kicks, scrambler, startWith } from './hands.ts'
import {
  defenders,
  goodDefender,
  homewards,
  type Keys,
  LATE,
  passer,
  runners,
  seeDefender,
  seeRunner,
} from './people.ts'
import { makeProject } from './project.ts'

const [seed = '1', file = ''] = process.argv.slice(2)
const THINK = Number(process.env.THINK ?? 150)
// HANDS=new plays like somebody new: sees everything twice as late, runs through the gap and no more, never holds out an
// arm, never changes to another defender and never dives.
const isNew = process.env.HANDS === 'new'
const SEES = isNew ? 2 * LATE : LATE
const run = runners[isNew ? 'neither' : 'good']!
const defend = isNew ? goodDefender({ dive: false, change: false }) : defenders.good!
// PLAY=5 calls the same play every time, PASSES=5 throws to the same number every time.
// TITLE=1 begins with the title. WAIT=3 lets the play clock run down to its last two seconds before the third play.
const project = makeProject({ hands: 'person', title: !!process.env.TITLE })
startWith(project)
const BIT = new Map(project.controls.map(({ id }, i) => [id, 1 << i]))
const runtime = createRuntime({ headless: true })
await runtime.load(project, { get: async () => new Blob() })
runtime.on('diagnostic', (each) => console.log(JSON.stringify(each).slice(0, 300)))
let ended = false
runtime.on('ended', (how) => {
  if (how) ended = true
})
if (file) runtime.startRecording()
runtime.start({ seed: Number(seed), paused: true })
const drives: string[] = []
const gains: number[] = []
/** Every play: side, try, to go, line, play, call, yards, and what became of it. */
const log: (string | number)[][] = []
const pauses: number[] = []
const pictures: string[] = []
let warned = false
const story: string[] = []
/** Flags before the snap, and how throws of ours were timed, with what they gained. */
const flags: string[] = []
const timed: Record<string, number[]> = { on: [], late: [], between: [] }
let [held, phase, waited, ran, t, whistle, quarter, half, picture] = [0, '', 0, 0, 0, 0, 1, '', '']
let carrying: ReturnType<typeof seeRunner>[] = []
let defending: ReturnType<typeof seeDefender>[] = []
let memory: Record<string, number> = {}
let scramble = scrambler()
let i = 0
for (; i < 60 * 60 * 30 && !ended; i++) {
  const { projectValues: v, scene } = runtime.inspect({ things: [] })
  if (v.v_quarter !== quarter) {
    quarter = Number(v.v_quarter)
    if (quarter === 3) half = `${v.v_us}-${v.v_them}`
  }
  if (v.v_picture !== picture) {
    picture = String(v.v_picture)
    if (picture) pictures.push(`${picture} ${v.v_hero_side}`)
  }
  if (v.v_warned && !warned) story.push(`${i} Warned about the arm`)
  warned = Boolean(v.v_warned)
  if (v.v_phase !== phase) {
    ;[phase, waited] = [String(v.v_phase), 0]
    if (phase === 'set') [carrying, defending, memory, ran, t] = [[], [], {}, 0, 0]
    if (phase === 'back' && whistle) pauses.push((i - whistle) / 60)
    if (phase === 'loose' || phase === 'return') scramble = scrambler()
    if (phase === 'loose') story.push(`${i} A loose ball`)
    if (phase === 'over') {
      whistle = i
      if (v.v_kind === 'play' && !v.v_dead) gains.push(v.v_incomplete ? 0 : Number(v.v_gain))
      const scored = v.v_scored || v.v_run_back
      if (v.v_stands) flags.push(`${v.v_foul} ${v.v_side === 'attack' ? 'us' : 'them'}`)
      if (v.v_kind === 'play' && v.v_side === 'attack' && Number(v.v_thrown_to) >= 0)
        timed[v.v_on_time ? 'on' : v.v_is_late ? 'late' : 'between']!.push(
          v.v_incomplete ? 0 : Number(v.v_gain),
        )
      if (v.v_kind === 'play' && !v.v_dead)
        log.push([
          ...[v.v_side === 'attack' ? 'us' : 'them', Number(v.v_down), Math.round(Number(v.v_to_go))],
          ...[Math.round(Number(v.v_line)), Number(v.v_play), Number(v.v_call), +Number(v.v_gain).toFixed(1)],
          v.v_scored
            ? 'score'
            : v.v_lost_it
              ? 'lost'
              : v.v_incomplete
                ? 'dropped'
                : v.v_sacked
                  ? 'sacked'
                  : '',
        ])
      story.push(
        `${i} Q${v.v_quarter} ${Number(v.v_clock).toFixed(0)} ${v.v_side} ${v.v_down}&${Number(v.v_to_go).toFixed(0)} at ${Number(v.v_line).toFixed(0)} ${v.v_kind} play ${v.v_play} call ${v.v_call}: ${Number(v.v_gain).toFixed(1)} ${v.v_said} ${v.v_us}-${v.v_them}`,
      )
      if (v.v_kind === 'play' && (scored || v.v_lost_it || v.v_safety))
        drives.push(
          `${v.v_side} ${scored ? (v.v_run_back ? 'given' : 'touchdown') : v.v_safety ? 'safety' : 'lost'}`,
        )
      else if (v.v_kind === 'goal') drives.push(`${v.v_side} ${v.v_kick_good ? 'goal' : 'missed'}`)
      else if (v.v_kind === 'punt') drives.push(`${v.v_side} punt${v.v_run_back ? ' given' : ''}`)
      else if (v.v_kind === 'play' && !v.v_stands && v.v_down === 4 && Number(v.v_gain) < Number(v.v_to_go))
        drives.push(`${v.v_side} short`)
    }
  }
  waited++
  let keys: Keys = []
  // Far behind after half-time, or behind when it is late.
  const less = Number(v.v_them) - Number(v.v_us)
  const chasing = Number(v.v_quarter) >= 3 && (less >= 9 || (less > 0 && Boolean(v.v_late)))
  // The board stays for whoever plays: here that is the end.
  if (v.v_interval === 'full' && !picture) {
    if (file) runtime.step(200)
    break
  }
  if (scene === 's_title') keys = waited === 130 ? ['one'] : []
  else if (v.v_interval !== '' && phase === 'call' && !picture) keys = i % 90 === 0 ? ['one'] : []
  else if (phase === 'call') {
    // Whoever is behind late hurries, as people do: a second to choose, and a time-out while the others have the ball.
    const stop = v.v_side === 'defence' && v.v_running && Number(v.v_outs_us) > 0 && Number(v.v_clock) < 60
    if (chasing && Number(v.v_quarter) === 4 && stop) keys = waited === 20 ? ['two'] : []
    else
      keys =
        waited > (chasing ? Math.min(60, THINK) : THINK)
          ? calling(v, waited, v.v_side === 'attack' ? Number(process.env.PLAY) : 0)
          : []
  } else if (phase === 'over') {
    // A play that worked is worth another go at once.
    const again = v.v_side === 'attack' && chasing && Number(v.v_gain) >= 4
    keys =
      waited === (chasing ? 50 : 80) ? [again && !v.v_incomplete && !process.env.HUDDLE ? 'two' : 'one'] : []
  } else if (phase === 'ended') keys = waited === 40 ? ['one'] : []
  else if (phase === 'kick') keys = kicks(v)
  else if (phase === 'loose') keys = scramble(runtime.inspect())
  else if (v.v_side === 'attack') {
    const now = runtime.inspect()
    const waits = Number(process.env.WAIT ?? 0) === gains.length + 1
    if (phase === 'set') keys = !waits ? atTheLine(v, waited) : Number(v.v_play_clock) < 1.7 ? ['one'] : []
    if (phase === 'back' || phase === 'run') carrying.push(seeRunner(now))
    if (phase === 'back' && !v.v_is_a_run) keys = passer(now, waited)
    if (phase === 'run')
      keys = run({ ...carrying[Math.max(0, carrying.length - SEES)]!, since: ++ran }, memory)
    if (phase === 'return') keys = scramble(now)
  } else {
    const now = runtime.inspect()
    if (phase === 'back' || phase === 'run' || phase === 'air') {
      defending.push(seeDefender(now, ++t))
      keys = defend(defending[Math.max(0, defending.length - SEES)]!, memory)
    }
    if (phase === 'return') keys = homewards(now, waited)
  }
  const next = keys.reduce((n, key) => n | BIT.get(`i_${key}`)!, 0)
  runtime.step(1, { held: next, pressed: next & ~held, pointers: [] })
  held = next
}
if (file) writeFileSync(file, JSON.stringify(runtime.stopRecording()))
if (process.env.STORY) console.log(story.join('\n'))
const v = runtime.inspect({ things: [] }).projectValues
ended ||= v.v_interval === 'full'
console.log(
  JSON.stringify({
    ...{ seed: Number(seed), ended, minutes: +(i / 3600).toFixed(1), us: v.v_us, them: v.v_them, half },
    ...{ touchdowns: [v.v_us_scored, v.v_them_scored], quarter, plays: gains.length },
    ...{
      gains: gains.map((g) => +g.toFixed(1)),
      pauses: pauses.map((p) => +p.toFixed(1)),
      pictures,
      drives,
      log,
      flags,
      timed: Object.fromEntries(
        Object.entries(timed).map(([when, all]) => [when, all.map((g) => +g.toFixed(1))]),
      ),
    },
  }),
)
