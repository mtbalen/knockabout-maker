// What hands are worth to a defender. The computer attacks; a pretend person calls, steers the ring and dives, seeing a
// fifth of a second late. node examples/keep-them-honest/stops.ts [times] [play] [call] [which hands]
// With "series" for the times, and a seed and a file name, it plays whole series as "good", calls what the coach would,
// and keeps a recording for film.ts: ... stops.ts series <seed> <file>
import { writeFileSync } from 'node:fs'
import { createRuntime } from '@knockabout/runtime'
import { watchBodies } from './bodies.ts'
import { calling, PLAY_NAMES, scrambler, startWith } from './hands.ts'
import { defenders as hands, homewards, LATE, seeDefender as look } from './people.ts'
import { makeProject } from './project.ts'

const [times = '80', play = '1', call = '1', only = ''] = process.argv.slice(2)
const series = times === 'series'
const project = makeProject({ hands: 'person', side: 'defence', ...(series ? {} : { play: Number(play) }) })
startWith(project)
const BIT = new Map(project.controls.map(({ id }, i) => [id, 1 << i]))
const runtime = createRuntime({ headless: true })
await runtime.load(project, { get: async () => new Blob() })
runtime.on('diagnostic', (each) => console.log(JSON.stringify(each).slice(0, 300)))
if (series) {
  runtime.startRecording()
  runtime.start({ seed: Number(play), paused: true })
  let [held, phase, waited, t, seen] = [0, '', 0, 0, [] as ReturnType<typeof look>[]]
  let memory: Record<string, number> = {}
  let scramble = scrambler()
  const story: string[] = []
  for (let i = 0; i < 60 * 120; i++) {
    const v = runtime.inspect({ things: [] }).projectValues
    if (v.v_phase !== phase) {
      ;[phase, waited] = [String(v.v_phase), 0]
      if (phase === 'set') [seen, memory, t] = [[], {}, 0]
      if (phase === 'loose') scramble = scrambler()
      if (phase === 'over')
        story.push(
          `${i}: play ${v.v_play} call ${v.v_call} ${Number(v.v_gain).toFixed(1)} ${v.v_said}${v.v_taken ? 'taken' : ''}${v.v_tackler === v.v_mine ? ' (mine)' : ''}`,
        )
    }
    if ((phase === 'ended' && waited > 150) || (v.v_side !== 'defence' && v.v_picture === '')) break
    if (v.v_picture !== '' && story.at(-1)?.includes('picture') === false)
      story.push(`${i}: picture ${v.v_picture} ${v.v_hero_side} ${v.v_hero} ${v.v_hero_body}`)
    waited++
    let next = 0
    if (phase === 'call') next = calling(v, waited).reduce((n, key) => n | BIT.get(`i_${key}`)!, 0)
    if (phase === 'back' || phase === 'run' || phase === 'air') {
      seen.push(look(runtime.inspect(), ++t))
      next = hands.good!(seen[Math.max(0, seen.length - LATE)]!, memory).reduce(
        (n, key) => n | BIT.get(`i_${key}`)!,
        0,
      )
    }
    if (phase === 'return') {
      next = homewards(runtime.inspect(), waited).reduce((n, key) => n | BIT.get(`i_${key}`)!, 0)
    }
    if (phase === 'loose') next = scramble(runtime.inspect()).reduce((n, key) => n | BIT.get(`i_${key}`)!, 0)
    runtime.step(1, {
      held: next,
      pressed: next & ~held,
      pointers: [],
    })
    held = next
  }
  writeFileSync(call, JSON.stringify(runtime.stopRecording()))
  console.log(story.join('\n'))
  process.exit()
}
for (const [name, each] of Object.entries(hands)) {
  if (only && !only.split(',').includes(name)) continue
  const gains: number[] = []
  const bodies = watchBodies(
    new Map(project.things.flatMap(({ looks }) => looks.map(({ id, name }) => [id, name]))),
  )
  let [ours, knocked, hit, never, mine, blocked, dives] = [0, 0, 0, 0, 0, 0, 0]
  for (let seed = 1; seed <= Number(times); seed++) {
    runtime.start({ seed, paused: true })
    let [held, phase, waited, t] = [0, '', 0, 0]
    const seen: ReturnType<typeof look>[] = []
    const memory: Record<string, number> = {}
    let i = 0
    for (; i < 2000; i++) {
      const v = runtime.inspect({ things: [] }).projectValues
      if (v.v_phase !== phase) [phase, waited] = [String(v.v_phase), 0]
      waited++
      if (i === 0) bodies.begin()
      if (phase !== 'call' && phase !== 'set') bodies.step(runtime.inspect())
      if (phase === 'over' && waited > 24) {
        gains.push(v.v_incomplete ? 0 : Number(v.v_gain))
        if (v.v_lost_it) ours++
        if (v.v_knocked) knocked++
        hit += Number(v.v_force)
        if (v.v_tackler === v.v_mine) mine++
        blocked += memory.blocked ?? 0
        dives += memory.dives ?? 0
        break
      }
      let next = 0
      if (phase === 'call')
        next = calling(v, waited, Number(call)).reduce((n, key) => n | BIT.get(`i_${key}`)!, 0)
      if (phase === 'back' || phase === 'run' || phase === 'air') {
        seen.push(look(runtime.inspect(), ++t))
        const then = seen[Math.max(0, seen.length - LATE)]!
        if (!then.me.free) memory.blocked = (memory.blocked ?? 0) + 1 / 60
        next = each(then, memory).reduce((n, key) => n | BIT.get(`i_${key}`)!, 0)
      }
      runtime.step(1, {
        held: next,
        pressed: next & ~held,
        pointers: [],
      })
      held = next
    }
    if (i === 2000) never++
  }
  const mean = gains.reduce((a, b) => a + b, 0) / gains.length
  const error = Math.sqrt(gains.reduce((a, b) => a + (b - mean) ** 2, 0)) / gains.length
  const share = (n: number) => `${Math.round((100 * n) / gains.length)}%`.padStart(4)
  console.log(
    `${PLAY_NAMES[Number(play) - 1]!.padEnd(7)} v ${call}  ${name.padEnd(10)} ${mean.toFixed(1).padStart(5)} ±${error.toFixed(1)}  middle ${[
      ...gains,
    ]
      .sort((a, b) => a - b)
      [gains.length >> 1]!.toFixed(1)
      .padStart(
        4,
      )}  10+${share(gains.filter((g) => g >= 10).length)}  taken${share(ours)}  knocked down${share(knocked)}  own tackles${share(mine)}  dives ${(dives / gains.length).toFixed(1)}  blocked ${(blocked / gains.length).toFixed(1)} s  hit ${(hit / gains.length).toFixed(1)}${never ? `  NEVER ENDED ${never}` : ''}`,
  )
  console.log(`    ${bodies.say()}`)
}
