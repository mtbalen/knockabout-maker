// What the very first run and the very first pass of a newcomer come to, who presses what the lesson says.
import { createRuntime } from '@knockabout/runtime'
import { controls } from './controls.ts'
import { makeProject } from './project.ts'

const bit = (key: string) => 1 << controls.findIndex(({ id }) => id === `i_${key}`)
const CARD: Record<number, string> = {
  1: 'left',
  5: 'up',
  2: 'down',
  3: 'right',
  6: 'left',
  9: 'up',
  8: 'down',
  7: 'right',
}
for (const play of [1, 3, 2, 5]) {
  const results: string[] = []
  for (let seed = 1; seed <= Number(process.argv[2] ?? 12); seed++) {
    const project = makeProject({ hands: 'person', side: 'attack' })
    const start = {
      v_lessons: true,
      v_knows_start: 9,
      v_page: play > 5 ? 2 : 1,
      ...JSON.parse(process.argv[3] ?? '{}'),
    }
    for (const [id, value] of Object.entries(start))
      project.values.find((one) => one.id === id)!.start = value as never
    const runtime = createRuntime({ headless: true })
    await runtime.load(project, { get: async () => new Blob() })
    runtime.start({ seed, paused: true })
    let last = ''
    let wait = 0
    let read = ''
    for (let i = 0; i < 4000; i++) {
      const now = runtime.inspect({ things: [] })
      const v = now.projectValues
      let key = ''
      wait++
      if (v.v_phase === 'call' && wait === 90) key = CARD[play]!
      else if (v.v_phase === 'set' && wait > 260) key = i % 30 === 0 ? 'one' : ''
      else if (v.v_phase === 'back' && !v.v_is_a_run) {
        // Reads for a second and a half, then does it.
        if (v.v_held && i % 90 === 0) key = `to_${v.v_first_key}`
      } else if (v.v_phase === 'run') {
        const off = Number(v.v_hole_x) - Number(v.v_ball_x)
        key =
          Math.abs(off) > 14 && Number(v.v_ball_y) > Number(v.v_line_y) ? (off > 0 ? 'right' : 'left') : 'up'
        if (v.v_held && i % 60 === 0) key = 'one'
      } else if (v.v_phase === 'over') {
        read = `${v.v_call}${v.v_read_it ? 'r' : ''}${v.v_on_time ? 'T' : ''}${v.v_is_late ? 'L' : ''}`
        results.push(
          `${Math.round(Number(v.v_gain))}${v.v_incomplete ? 'inc' : ''}${v.v_taken ? 'TAKEN' : ''}/${read}`,
        )
        break
      }
      runtime.step(1, { held: key ? bit(key) : 0, pressed: key && key !== last ? bit(key) : 0, pointers: [] })
      last = key
    }
  }
  const gains = results.map(Number.parseFloat)
  console.log(
    play,
    'over 3 yards:',
    gains.filter((one) => one >= 3).length,
    'of',
    results.length,
    results.join(' '),
  )
}
