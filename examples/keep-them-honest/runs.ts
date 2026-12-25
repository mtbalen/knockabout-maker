// What hands are worth to a runner. Pretend people carry the ball: they see what inspect() tells a fifth of a second
// late and answer with keys only. node examples/keep-them-honest/runs.ts [times] [play] [call] [which hands]
// HURRY=1 with a series: skips what comes after the whistle, and snaps at once; it then says how long everything took.
// Or a whole series, as the coach would call it, kept for film.ts: ... runs.ts series <seed> <file>
import { writeFileSync } from 'node:fs'
import { createRuntime } from '@knockabout/runtime'
import { watchBodies } from './bodies.ts'
import { calling, kicks, PLAY_NAMES, scrambler, startWith } from './hands.ts'
import { runners as hands, type Keys, LATE, seeRunner as look, passer, YARD } from './people.ts'
import { makeProject } from './project.ts'

const [times = '80', card = '1', call = '1', only = ''] = process.argv.slice(2)
const series = times === 'series'
// TWO=1: after a touchdown, for two points.
const TWO = !!process.env.TWO
const project = makeProject({
  hands: 'person',
  ...(series ? {} : { call: Number(call) }),
  ...(TWO ? { from: { line: 98, down: 1, toGo: 2, choosing: 'extra' as const } } : {}),
})
startWith(project)
const BIT = new Map(project.controls.map(({ id }, i) => [id, 1 << i]))
const runtime = createRuntime({ headless: true })
await runtime.load(project, { get: async () => new Blob() })
runtime.on('diagnostic', (each) => console.log(JSON.stringify(each).slice(0, 300)))
if (series) {
  runtime.startRecording()
  runtime.start({ seed: Number(card), paused: true })
  let [held, phase, waited, ran, seen] = [0, '', 0, 0, [] as ReturnType<typeof look>[]]
  let memory: Record<string, number> = {}
  let scramble = scrambler()
  const story: string[] = []
  let thrown = 0
  const hurry = !!process.env.HURRY
  const [between, lengths]: [number[], number[]] = [[], []]
  let [whistle, snap] = [0, 0]
  for (let i = 0; i < 60 * 150; i++) {
    const now = runtime.inspect()
    const v = now.projectValues
    if (v.v_phase !== phase) {
      if (v.v_phase === 'back') {
        if (whistle) between.push((i - whistle) / 60)
        snap = i
      }
      if (v.v_phase === 'over') {
        if (snap) lengths.push((i - snap) / 60)
        ;[whistle, snap] = [i, 0]
      }
      ;[phase, waited] = [String(v.v_phase), 0]
      if (phase === 'set') [seen, memory, ran] = [[], {}, 0]
      if (phase === 'loose' || phase === 'return') scramble = scrambler()
      if (phase === 'over')
        story.push(
          `${i}: play ${v.v_play} call ${v.v_call} ${Number(v.v_gain).toFixed(1)} force ${Number(v.v_force).toFixed(0)} ${v.v_said}`,
        )
    }
    if (Number(v.v_thrown_far) > thrown) {
      thrown = Number(v.v_thrown_far)
      story.push(`${i}: a tackler is thrown off`)
    }
    if ((phase === 'ended' && waited > 150) || (v.v_side !== 'attack' && v.v_picture === '')) break
    if (v.v_picture !== '' && story.at(-1)?.includes('picture') === false)
      story.push(`${i}: picture ${v.v_picture} ${v.v_hero_side} ${v.v_hero} ${v.v_hero_body}`)
    waited++
    let keys: Keys =
      (phase === 'set' && waited === (hurry ? 12 : 60)) || (hurry && phase === 'over' && waited === 24)
        ? ['one']
        : []
    if (phase === 'back' || phase === 'run') seen.push(look(now))
    if (phase === 'back' && !v.v_is_a_run) keys = passer(now, waited)
    if (phase === 'run')
      keys = hands.good!({ ...seen[Math.max(0, seen.length - LATE)]!, since: ++ran }, memory)
    if (phase === 'loose') keys = scramble(now)
    if (phase === 'return' && !process.env.IDLE) keys = scramble(now)
    if (phase === 'kick') keys = kicks(v)
    if (phase === 'call') keys = calling(v, waited)
    const next = keys.reduce((n, key) => n | BIT.get(`i_${key}`)!, 0)
    runtime.step(1, {
      held: next,
      pressed: next & ~held,
      pointers: [],
    })
    held = next
  }
  writeFileSync(call, JSON.stringify(runtime.stopRecording()))
  console.log(story.join('\n'))
  const say = (what: string, all: number[]) =>
    console.log(
      `${what}: ${(all.reduce((a, b) => a + b, 0) / all.length).toFixed(1)} s on average, ${Math.min(...all).toFixed(1)} to ${Math.max(...all).toFixed(1)}, ${all.length} times`,
    )
  if (between.length) say('whistle to snap', between)
  if (lengths.length) say('snap to whistle', lengths)
  process.exit()
}
for (const [name, each] of Object.entries(hands)) {
  if (only && !only.split(',').includes(name)) continue
  const gains: number[] = []
  const timed: Record<string, number[]> = { 'on time': [], late: [], between: [] }
  const bodies = watchBodies(
    new Map(project.things.flatMap(({ looks }) => looks.map(({ id, name }) => [id, name]))),
  )
  let [lost, scored, crowded, longest] = [0, 0, 0, 0]
  for (let seed = 1; seed <= Number(times); seed++) {
    runtime.start({ seed, paused: true })
    let [held, phase, waited, ran, heels, was] = [0, '', 0, 0, 0, 0]
    const seen: ReturnType<typeof look>[] = []
    const memory: Record<string, number> = {}
    for (let i = 0; i < 2000; i++) {
      const v = runtime.inspect({ things: [] }).projectValues
      if (v.v_phase !== phase) [phase, waited] = [String(v.v_phase), 0]
      waited++
      if (i === 0) bodies.begin()
      if (phase !== 'call' && phase !== 'set') bodies.step(runtime.inspect())
      if (phase === 'over' && waited > 24) {
        gains.push(v.v_incomplete ? 0 : Number(v.v_gain))
        if (v.v_scored) scored++
        if (Number(v.v_thrown_to) >= 0)
          timed[v.v_on_time ? 'on time' : v.v_is_late ? 'late' : 'between']!.push(gains.at(-1)!)
        if (v.v_lost_it) lost++
        if (was > 30) crowded++
        longest = Math.max(longest, was)
        break
      }
      let next = 0
      if (phase === 'call')
        next = (
          v.v_choosing === 'extra' ? (waited === 60 ? ['left'] : []) : calling(v, waited, Number(card))
        ).reduce((n, key) => n | BIT.get(`i_${key}`)!, 0)
      if (phase === 'set' && waited === Number(process.env.SNAP ?? 50)) next = BIT.get('i_one')!
      if (phase === 'run') ran++
      if (phase === 'back' || phase === 'run') {
        seen.push(look(runtime.inspect()))
        const then = seen[Math.max(0, seen.length - LATE)]!
        // How long more than two are at the runner's heels, on their feet and with nobody trying.
        const { me, them } = seen.at(-1)!
        const near = them.filter(
          (d) => d.free && d.y > me.y && Math.hypot(d.x - me.x, d.y - me.y) < 2.5 * YARD,
        )
        heels = phase === 'run' && near.length > 2 ? heels + 1 : 0
        was = Math.max(was, heels)
        if (phase === 'back' && !v.v_is_a_run)
          next = passer(runtime.inspect(), waited).reduce((n, key) => n | BIT.get(`i_${key}`)!, 0)
        if (phase === 'run')
          next = each({ ...then, since: ran }, memory).reduce((n, key) => n | BIT.get(`i_${key}`)!, 0)
      }
      runtime.step(1, {
        held: next,
        pressed: next & ~held,
        pointers: [],
      })
      held = next
    }
  }
  const mean = gains.reduce((a, b) => a + b, 0) / gains.length
  const error = Math.sqrt(gains.reduce((a, b) => a + (b - mean) ** 2, 0)) / gains.length
  const share = (n: number) => `${Math.round((100 * n) / gains.length)}%`.padStart(4)
  console.log(
    `${PLAY_NAMES[Number(card) - 1]} v ${call}  ${name.padEnd(14)} ${mean.toFixed(1).padStart(5)} ±${error.toFixed(1)}  middle ${[
      ...gains,
    ]
      .sort((a, b) => a - b)
      [gains.length >> 1]!.toFixed(1)
      .padStart(
        4,
      )}  10+${share(gains.filter((g) => g >= 10).length)}  lost${share(lost)}  scored${share(scored)}  20+${share(gains.filter((g) => g >= 20).length)}  25+${share(gains.filter((g) => g >= 25).length)}  three at the heels over 0.5 s${share(crowded)}, longest ${(longest / 60).toFixed(1)} s`,
  )
  for (const [when, all] of Object.entries(timed))
    if (all.length)
      console.log(
        `    thrown ${when}: ${all.length}, ${(all.reduce((a, b) => a + b, 0) / all.length).toFixed(1)}`,
      )
  console.log(`    ${bodies.say()}`)
}
