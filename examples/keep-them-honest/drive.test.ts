import { validate } from '@knockabout/model'
import { createRuntime, pictureMemory } from '@knockabout/runtime'
import { describe, expect, test } from 'vitest'
import { watchBodies } from './bodies.ts'
import { watchClear } from './clear.ts'
import { type Choices, makeProject } from './project.ts'

const EXPECTED = ['otherwise-whole-rule', 'look-of-one']
const load = async (choices: Choices) => {
  const runtime = createRuntime({ headless: true })
  await runtime.load(makeProject(choices), { get: async () => new Blob() })
  runtime.on('diagnostic', (diagnostic) => {
    throw new Error(JSON.stringify(diagnostic))
  })
  return runtime
}

test('the model has only the two warnings that are meant, and the pictures of each scene fit in memory', () => {
  const project = makeProject({ hands: 'person' })
  const { findings } = validate(JSON.parse(JSON.stringify(project)))
  expect(findings.filter(({ level, code }) => level !== 'warn' || !EXPECTED.includes(code))).toEqual([])
  for (const { id } of project.scenes) expect(pictureMemory(project, id)).toBeLessThan(128)
})

describe.each(['attack', 'defence'] as const)(
  'with nobody at the controls, %s',
  { timeout: 30000 },
  (side) => {
    test.each([
      ['Power', 'Cover three', 1, 1],
      ['Stretch', 'Cover two', 3, 3],
      ['Mesh', 'Cover three', 2, 1],
      ['Mesh', 'Stack the box', 2, 2],
    ])(
      '%s against %s: every play ends, and the ball is where it was stopped',
      async (_, _call, play, call) => {
        const runtime = await load({ hands: 'computer', side, play, call })
        for (let seed = 1; seed <= 4; seed++) {
          runtime.start({ seed, paused: true })
          const values = () => runtime.inspect({ things: [] }).projectValues
          let steps = 0
          while (values().v_phase !== 'over' && steps++ < 1200) runtime.step(1)
          expect(steps).toBeLessThan(1200)
          const { v_line, v_gain, v_incomplete, v_line_y, v_scored, v_lost_it } = values()
          // Then it is the others' ball, from their side of the field: the next tests.
          if (v_lost_it) continue
          runtime.step(30)
          if (!v_incomplete && !v_scored) {
            const [marker] = runtime.inspect({ things: ['t_marker'] }).copies
            const spot = Number(v_line_y) - Number(v_gain) * 11
            expect(Number(values().v_rest_y)).toBeCloseTo(spot, 3)
            // The yards stand on their own plate, clear of the players: under the banner, or over it.
            expect(marker!.visible).toBe(true)
            expect([98, 246]).toContain(marker!.y)
          }
          if (v_scored) {
            // The extra point is next, from wherever that is tried.
            expect(Number(values().v_us) + Number(values().v_them)).toBe(6)
            continue
          }
          const { v_stands, v_walk } = values()
          runtime.step(143)
          const yards = v_stands ? Number(v_walk) : v_incomplete ? 0 : Number(v_gain)
          expect(values().v_line).toBeCloseTo(Number(v_line) + yards, 6)
        }
      },
    )
  },
)

test('going straight on after the whistle gives the same ball, down and distance as watching', async () => {
  const runtime = await load({ hands: 'person', side: 'defence', play: 1 })
  const results = [false, true].map((skip) => {
    runtime.start({ seed: 3, paused: true })
    const values = () => runtime.inspect({ things: [] }).projectValues
    runtime.step(60)
    runtime.step(1, { held: 0, pressed: 0, pointers: [{ id: 1, state: 'down', x: 207 * 16, y: 172 * 16 }] })
    while (values().v_phase !== 'over') runtime.step(1)
    runtime.step(50)
    if (skip) runtime.step(1, { held: 16, pressed: 16, pointers: [] })
    let waited = 0
    while (values().v_phase === 'over') {
      runtime.step(1)
      waited++
    }
    const { v_line, v_down, v_to_go, v_phase } = values()
    return { waited, after: [v_line, v_down, v_to_go, v_phase] }
  })
  expect(results[1]!.after).toEqual(results[0]!.after)
  expect(results[1]!.waited).toBeLessThan(5)
  expect(results[0]!.waited).toBeGreaterThan(50)
})

test('an interception is run back until somebody is caught, and the other side begins from there', async () => {
  const runtime = await load({ hands: 'person', side: 'attack', play: 2, call: 1 })
  const values = () => runtime.inspect({ things: [] }).projectValues
  let taken = 0
  for (let seed = 1; seed <= 80 && taken < 3; seed++) {
    runtime.start({ seed, paused: true })
    runtime.step(60)
    runtime.step(1, { held: 0, pressed: 0, pointers: [{ id: 1, state: 'down', x: 443 * 16, y: 172 * 16 }] })
    runtime.step(60)
    const press = () => {
      runtime.step(1, { held: 16, pressed: 16, pointers: [] })
    }
    press()
    // Far too soon, so that many of these are taken.
    runtime.step(24)
    press()
    let steps = 0
    while (values().v_phase !== 'over' && steps++ < 1500) runtime.step(1)
    expect(steps).toBeLessThan(1500)
    if (!values().v_taken) continue
    taken++
    const { v_ball_y, v_run_back } = values()
    // First the big picture, for less than two seconds.
    let [shown, waited] = [0, 0]
    while ((values().v_phase !== 'call' || values().v_picture !== '') && waited++ < 600) {
      runtime.step(1)
      if (runtime.inspect({ things: [] }).scene.startsWith('s_b')) shown++
    }
    expect(shown).toBeGreaterThan(60)
    expect(shown).toBeLessThan(120)
    runtime.step(20)
    const back = 110 - (Number(v_ball_y) - 44) / 11
    // Six points for them, and their extra point is still to come.
    if (v_run_back) expect(values()).toMatchObject({ v_side: 'defence', v_them: 6, v_choosing: 'extra' })
    else {
      expect(values().v_side).toBe('defence')
      expect(Number(values().v_line)).toBeCloseTo(back > 99.5 ? 20 : Math.min(95, Math.max(1, 100 - back)), 3)
    }
  }
  expect(taken).toBeGreaterThan(0)
}, 300000)

describe('kicks, by the computer', { timeout: 300000 }, () => {
  const kick = async (line: number, choosing: 'fourth' | 'extra', side: 'attack' | 'defence') => {
    const runtime = await load({ hands: 'computer', side, from: { line, down: 4, toGo: 8, choosing } })
    const values = () => runtime.inspect({ things: [] }).projectValues
    return Array.from({ length: 14 }, (_, seed) => {
      runtime.start({ seed: seed + 1, paused: true })
      let steps = 0
      while (values().v_phase !== 'over' && steps++ < 1500) runtime.step(1)
      const kicked = values()
      while (values().v_phase !== 'ended' && values().v_picture === '' && steps++ < 2000) runtime.step(1)
      while ((values().v_phase !== 'call' || values().v_picture !== '') && steps++ < 2400) runtime.step(1)
      expect(steps).toBeLessThan(2400)
      return { kicked, next: values() }
    })
  }
  test('a kick at goal is three points, or the ball for the others where it was kicked', async () => {
    const all = await kick(75, 'fourth', 'attack')
    for (const { kicked, next } of all) {
      expect(kicked.v_kind).toBe('goal')
      expect(next).toMatchObject(
        kicked.v_kick_good
          ? { v_us: 3, v_them: 0, v_side: 'defence', v_line: 35 }
          : { v_us: 0, v_them: 0, v_side: 'defence', v_line: 32 },
      )
    }
    expect(all.some(({ kicked }) => kicked.v_kick_good)).toBe(true)
  })
  test('a punt is caught and run back, or left to roll by their goal line', async () => {
    const seen = new Set<string>()
    for (const from of [25, 45])
      for (const { kicked, next } of await kick(from, 'fourth', 'defence')) {
        expect(kicked.v_kind).toBe('punt')
        // They have the ball now, whatever became of it.
        if (kicked.v_run_back) {
          expect(next).toMatchObject({ v_side: 'attack', v_choosing: 'extra', v_us: 6, v_them: 0 })
          continue
        }
        expect(next).toMatchObject({ v_side: 'attack', v_choosing: 'plays', v_us: 0, v_them: 0 })
        const to = Number(kicked.v_punt_to)
        const caught = 110 - (Number(kicked.v_ball_y) - 44) / 11
        seen.add(kicked.v_taken ? 'caught' : 'left')
        if (kicked.v_taken) expect(Number(next.v_line)).toBeCloseTo(Math.min(95, 100 - caught), 3)
        else expect(Number(next.v_line)).toBeCloseTo(to >= 100 ? 20 : 100 - to, 6)
      }
    expect([...seen].sort()).toEqual(['caught', 'left'])
  })
  test('after a touchdown the kick is one point', async () => {
    for (const { kicked, next } of await kick(98, 'extra', 'defence'))
      expect(next).toMatchObject({ v_us: 0, v_them: kicked.v_kick_good ? 1 : 0, v_line: 35 })
  })
})

test('you kick by pressing Space when the marker is in the gold', async () => {
  const runtime = await load({
    ...{ hands: 'person', side: 'attack' },
    from: { line: 80, down: 4, toGo: 8, choosing: 'fourth' },
  })
  const values = () => runtime.inspect({ things: [] }).projectValues
  // The marker is in the middle at 0.82 seconds, and at one end of the scale at 0.41.
  const good = [49, 24].map((wait) => {
    runtime.start({ seed: 1, paused: true })
    runtime.step(60)
    runtime.step(1, { held: 0, pressed: 0, pointers: [{ id: 1, state: 'down', x: 325 * 16, y: 172 * 16 }] })
    runtime.step(wait, { held: 0, pressed: 0, pointers: [] })
    runtime.step(1, { held: 16, pressed: 16, pointers: [] })
    let steps = 0
    while (values().v_phase !== 'over' && steps++ < 400) runtime.step(1)
    return values().v_kick_good
  })
  expect(good).toEqual([true, false])
})

// A running player whose picture stands still slides over the grass like a chess piece. Two rules that show a Look on the
// same player in one step do that: each starts the other's again.
describe('legs move', { timeout: 300000 }, () => {
  test.each([
    ['attack', 1],
    ['attack', 2],
    ['attack', 3],
    ['defence', 1],
    ['defence', 2],
    ['defence', 3],
  ] as const)(
    '%s, play %i: whoever goes faster than a walk goes through the pictures of a run',
    async (side, play) => {
      const runtime = await load({ hands: 'computer', side, play })
      const { things } = makeProject({ hands: 'computer' })
      const looks = new Map(things.flatMap((thing) => thing.looks.map((look) => [look.id, look] as const)))
      const frozen: Record<string, number> = {}
      for (let seed = 1; seed <= 3; seed++) {
        runtime.start({ seed, paused: true })
        const seen = new Map<number, { fast: number; frames: Set<string> }>()
        for (let step = 0; step < 900; step++) {
          runtime.step(1)
          const { copies, projectValues } = runtime.inspect()
          for (const { serial, values, vx, vy, look, lookStep } of copies) {
            if (!('v_p_slot' in values)) continue
            const { name, fps } = looks.get(look!)!
            // On the ground or in the air is another matter.
            const upright = !['Flung', 'Back', 'Front', 'Tackle', 'Get up'].includes(name)
            const one = seen.get(serial) ?? { fast: 0, frames: new Set() }
            seen.set(serial, one)
            if (Math.hypot(vx, vy) < 38 || !upright) {
              one.fast = 0
              one.frames.clear()
              continue
            }
            one.fast++
            one.frames.add(`${name} ${Math.floor((lookStep * fps) / 60 + 1e-9) % 6}`)
            if (one.fast < 18) continue
            if (one.frames.size < 2) {
              const what = `${values.v_p_slot} ${name} ${projectValues.v_phase}`
              frozen[what] = (frozen[what] ?? 0) + 1
            }
            one.fast = 0
            one.frames.clear()
          }
        }
      }
      expect(frozen).toEqual({})
    },
  )
})

// Bodies are solid. Do not raise these limits to make a run longer: open a lane instead.
describe('bodies', { timeout: 120000 }, () => {
  const looks = new Map(
    makeProject({ hands: 'computer' }).things.flatMap((thing) =>
      thing.looks.map(({ id, name }) => [id, name]),
    ),
  )
  test.each([1, 2, 3, 5, 6, 7, 8, 9])(
    'play %i against every call: nobody stands in anybody, and nobody gets through the runner',
    async (play) => {
      const bodies = watchBodies(looks)
      for (const call of [1, 2, 3, 5]) {
        const runtime = await load({ hands: 'computer', play, call })
        for (let seed = 1; seed <= 6; seed++) {
          runtime.start({ seed, paused: true })
          bodies.begin()
          for (let step = 0, over = 0; step < 1500 && over < 30; step++) {
            runtime.step(1)
            const now = runtime.inspect()
            if (now.projectValues.v_phase === 'over') over++
            if (!['call', 'set'].includes(String(now.projectValues.v_phase))) bodies.step(now)
          }
        }
      }
      expect(bodies.found.through, bodies.say()).toBe(0)
      expect(bodies.found.inside / bodies.found.plays, bodies.say()).toBeLessThan(0.4)
      expect(bodies.found.flown / bodies.found.plays, bodies.say()).toBeLessThan(0.1)
      expect(bodies.found.longest, bodies.say()).toBeLessThan(1)
      expect(bodies.found.heels, 'the longest within a yard of the runner without a try').toBeLessThan(0.5)
    },
  )
})

// Every tackle knocks the ball loose here, so that all of it is seen in a few plays.
const spilling = async (line: number, more: Record<string, number> = {}, choices = {}) => {
  const project = makeProject({
    hands: 'computer',
    ...choices,
    from: { line, down: 1, toGo: 10, choosing: 'plays' },
  })
  for (const [id, start] of Object.entries({ v_holds_to: 3, ...more }))
    project.values.find((value) => value.id === id)!.start = start
  const runtime = createRuntime({ headless: true })
  await runtime.load(project, { get: async () => new Blob() })
  return runtime
}
describe('a loose ball', { timeout: 120000 }, () => {
  test('somebody gets it soon, and the next play is where it ended', async () => {
    const runtime = await spilling(40, {}, { play: 3 })
    const v = () => runtime.inspect({ things: [] }).projectValues
    const lost = { yes: 0, no: 0 }
    for (let seed = 1; seed <= 16; seed++) {
      runtime.start({ seed, paused: true })
      let [loose, steps] = [0, 0]
      while (v().v_phase !== 'over' && steps++ < 1500) {
        runtime.step(1)
        if (v().v_phase === 'loose') loose++
      }
      expect(steps).toBeLessThan(1500)
      expect(loose / 60).toBeLessThan(4)
      if (!loose) continue
      const over = v()
      lost[over.v_lost_it ? 'yes' : 'no']++
      while (['over', 'ended'].includes(String(v().v_phase)) && steps++ < 2500) runtime.step(1)
      const next = v()
      if (over.v_run_back || over.v_scored || over.v_safety) continue
      // Holding: the ball goes back from where the play began, whoever has it.
      if (over.v_stands) {
        expect(Number(next.v_line)).toBeCloseTo(Number(over.v_line) + Number(over.v_walk), 3)
        continue
      }
      const at = 110 - (Number(over.v_rest_y) - 44) / 11
      if (over.v_lost_it) expect(next.v_side).toBe('defence')
      expect(Number(next.v_line)).toBeCloseTo(over.v_lost_it ? (at > 99.5 ? 20 : 100 - at) : at, 3)
    }
    expect(lost.yes).toBeGreaterThan(0)
    expect(lost.no).toBeGreaterThan(0)
  })
  test('in our own end it is a safety or a touchdown for them; in theirs a touchdown, or their ball', async () => {
    const seen = new Set<string>()
    for (const [line, play] of [
      [1, 1],
      [97, 3],
      [97, 1],
    ] as const) {
      const runtime = await spilling(line, {}, { play })
      const v = () => runtime.inspect({ things: [] }).projectValues
      // Falling on one's own ball behind their line is rare: that one is played until it has been seen.
      for (let seed = 1; seed <= (line === 97 && play === 1 ? 240 : 40) && seen.size < 4; seed++) {
        runtime.start({ seed, paused: true })
        let steps = 0
        while (v().v_phase !== 'over' && steps++ < 1500) runtime.step(1)
        runtime.step(2)
        const { v_us, v_them, v_scored, v_run_back, v_safety, v_fumbled } = v()
        expect([v_us, v_them]).toEqual([v_scored ? 6 : 0, v_run_back ? 6 : v_safety ? 2 : 0])
        if (v_fumbled)
          seen.add(v_scored ? 'touchdown' : v_run_back ? 'theirs' : v_safety ? 'safety' : 'play on')
      }
    }
    expect([...seen].sort()).toEqual(['play on', 'safety', 'theirs', 'touchdown'])
  }, 300000)
})

describe('a try for two', { timeout: 300000 }, () => {
  test.each([
    ['attack', 'a run', 1],
    ['attack', 'a pass', 2],
    ['defence', 'a run', 1],
    ['defence', 'a pass', 2],
  ] as const)('%s, %s: made, stopped, or taken away', async (side, _, play) => {
    const seen = new Set<string>()
    // Behind by two, the computer goes for it. In half of these every tackle knocks the ball loose.
    for (const holds of [19.5, 3]) {
      const project = makeProject({
        ...{ hands: 'computer', side, play },
        from: { line: 98, down: 1, toGo: 2, choosing: 'extra' },
      })
      const start = { v_holds_to: holds, [side === 'attack' ? 'v_them' : 'v_us']: 2 }
      for (const [id, value] of Object.entries(start))
        project.values.find((one) => one.id === id)!.start = value
      const runtime = createRuntime({ headless: true })
      await runtime.load(project, { get: async () => new Blob() })
      const v = () => runtime.inspect({ things: [] }).projectValues
      const score = () => [Number(v().v_us), Number(v().v_them)] as const
      for (let seed = 1; seed <= 20; seed++) {
        runtime.start({ seed, paused: true })
        let steps = 0
        while (v().v_phase !== 'over' && steps++ < 2000) runtime.step(1)
        expect(v().v_kind).toBe('two')
        const over = v()
        while (v().v_phase !== 'call' && steps++ < 3000) runtime.step(1)
        const [mine, theirs] = side === 'attack' ? score() : [score()[1], score()[0]]
        // Two for those who made it, two for those who took it all the way back, and otherwise nothing.
        expect([mine, theirs]).toEqual([over.v_scored ? 2 : 0, over.v_run_back ? 4 : 2])
        expect(v()).toMatchObject({
          v_side: side === 'attack' ? 'defence' : 'attack',
          v_line: 35,
          v_choosing: 'plays',
        })
        seen.add(over.v_scored ? 'made' : over.v_lost_it ? 'taken away' : 'stopped')
      }
    }
    // A pass is mostly caught over the line, so it is seldom knocked loose on the way there.
    expect([...seen]).toEqual(
      expect.arrayContaining(['made', 'stopped', ...(play === 1 ? ['taken away'] : [])]),
    )
  })
})

test('a match has four quarters, a half-time that turns the ball over, and an end that says who won', async () => {
  const project = makeProject({ hands: 'computer' })
  project.values.find(({ id }) => id === 'v_length')!.start = 12
  project.values.find(({ id }) => id === 'v_clock')!.start = 12
  const runtime = createRuntime({ headless: true })
  await runtime.load(project, { get: async () => new Blob() })
  for (const seed of [1, 2, 3]) {
    const ends: string[] = []
    const off = runtime.on('ended', (how) => {
      if (how) ends.push(`${how.result}: ${how.words}`)
    })
    runtime.start({ seed, paused: true })
    const v = () => runtime.inspect({ things: [] }).projectValues
    const quarters = new Set<number>()
    let [clock, half] = [99, '']
    for (let step = 0; step < 60 * 400 && !ends.length; step++) {
      runtime.step(1)
      const now = v()
      if (quarters.has(Number(now.v_quarter)) && now.v_clock !== 12)
        expect(Number(now.v_clock)).toBeLessThanOrEqual(clock)
      quarters.add(Number(now.v_quarter))
      clock = Number(now.v_clock)
      if (now.v_interval === 'half') half = String(now.v_side)
    }
    const { v_us, v_them } = v()
    const result = Number(v_us) > Number(v_them) ? 'won' : v_us === v_them ? 'neither' : 'lost'
    expect(ends).toEqual([`${result}: Lamplighters ${v_us}, Quarrymen ${v_them}`])
    expect([...quarters].slice(0, 4)).toEqual([1, 2, 3, 4])
    expect(half).toBe('defence')
    off()
  }
}, 180000)

test('on fourth down you are asked, whichever play came before', async () => {
  for (const play of [1, 2, 3, 5]) {
    const project = makeProject({ hands: 'person', from: { line: 40, down: 3, toGo: 40, choosing: 'plays' } })
    const runtime = createRuntime({ headless: true })
    await runtime.load(project, { get: async () => new Blob() })
    runtime.start({ seed: 1, paused: true })
    const v = () => runtime.inspect({ things: [] }).projectValues
    runtime.step(60)
    const x = { 1: 207, 5: 325, 2: 443, 3: 561 }[play]!
    runtime.step(1, { held: 0, pressed: 0, pointers: [{ id: 1, state: 'down', x: x * 16, y: 172 * 16 }] })
    runtime.step(60, { held: 0, pressed: 0, pointers: [] })
    expect(v()).toMatchObject({ v_phase: 'set', v_play: play })
    runtime.step(1, { held: 16, pressed: 16, pointers: [] })
    runtime.step(30, { held: 0, pressed: 0, pointers: [] })
    // Nobody throws: the ball is held until somebody gets there.
    let steps = 0
    while ((v().v_choosing !== 'fourth' || v().v_picture !== '') && v().v_side === 'attack' && steps++ < 2400)
      runtime.step(1)
    if (v().v_side !== 'attack') continue
    runtime.step(120)
    expect(v()).toMatchObject({ v_phase: 'call', v_choosing: 'fourth' })
  }
}, 300000)

test('in the last seconds you may still go for it, or for two', async () => {
  for (const [choosing, line, kind] of [
    ['plays', 80, 'play'],
    ['extra', 98, 'two'],
  ] as const) {
    const project = makeProject({ hands: 'person', from: { line, down: 1, toGo: 2, choosing } })
    const start = (id: string, value: number) => (project.values.find((one) => one.id === id)!.start = value)
    start('v_quarter', 4)
    start('v_clock', 5)
    start('v_them', 2)
    const runtime = createRuntime({ headless: true })
    await runtime.load(project, { get: async () => new Blob() })
    runtime.start({ seed: 1, paused: true })
    const v = () => runtime.inspect({ things: [] }).projectValues
    const left = 1 << project.controls.findIndex(({ id }) => id === 'i_left')
    const press = () => {
      runtime.step(1, { held: left, pressed: left, pointers: [] })
      runtime.step(40, { held: 0, pressed: 0, pointers: [] })
    }
    runtime.step(60)
    expect(v().v_choosing).toBe(choosing === 'plays' ? 'fourth' : 'extra')
    // Left: go for it. Left again: Power.
    press()
    expect(v()).toMatchObject({ v_phase: 'call', v_choosing: 'plays', v_kind: kind })
    press()
    expect(v()).toMatchObject({ v_phase: 'set', v_play: 1, v_kind: kind })
  }
})

test('a touchdown that decides the match with no time left is the end of it', async () => {
  for (const [them, more] of [
    [3, false],
    [6, true],
    [14, false],
  ] as const) {
    const project = makeProject({
      hands: 'computer',
      from: { line: 98, down: 1, toGo: 2, choosing: 'plays' },
    })
    const start = (id: string, value: number | boolean) =>
      (project.values.find((one) => one.id === id)!.start = value)
    start('v_quarter', 4)
    start('v_clock', 0.2)
    start('v_them', them)
    // Or they would kick.
    start('v_asked', true)
    const runtime = createRuntime({ headless: true })
    await runtime.load(project, { get: async () => new Blob() })
    const v = () => runtime.inspect({ things: [] }).projectValues
    let seen = 0
    for (let seed = 1; seed <= 30 && !seen; seed++) {
      runtime.start({ seed, paused: true })
      const kinds = new Set<unknown>()
      for (let i = 0; i < 1800 && v().v_interval === ''; i++) {
        runtime.step(1)
        kinds.add(v().v_kind)
      }
      if (v().v_us_scored !== 1) continue
      seen++
      expect(kinds.has('point') || kinds.has('two')).toBe(more)
    }
    expect(seen).toBe(1)
  }
}, 180000)

test('nobody runs into the crowd behind an end line, and a ball that rolls over it is dead', async () => {
  const [top, bottom] = [44, 44 + 120 * 11]
  let [loose, near] = [0, 0]
  for (const [line, play, holds] of [
    [93, 5, 20],
    [90, 9, 20],
    [97, 3, 3],
    [2, 1, 3],
    [1, 3, 3],
  ] as const) {
    const project = makeProject({
      hands: 'computer',
      play,
      call: 1,
      from: { line, down: 1, toGo: 10, choosing: 'plays' },
    })
    project.values.find(({ id }) => id === 'v_holds_to')!.start = holds
    const runtime = createRuntime({ headless: true })
    await runtime.load(project, { get: async () => new Blob() })
    for (let seed = 1; seed <= 5; seed++) {
      runtime.start({ seed, paused: true })
      let beyond = 0
      for (let step = 0; step < 900; step++) {
        runtime.step(1)
        const { copies, projectValues: v } = runtime.inspect()
        if (v.v_phase === 'call') {
          if (step > 200) break
          continue
        }
        for (const one of copies)
          if ('v_p_slot' in one.values) {
            if (one.y < top || one.y > bottom) throw new Error(`Somebody is in the crowd at ${one.y}.`)
            if (one.y < top + 12 || one.y > bottom - 12) near++
          }
        if (v.v_phase === 'loose') loose++
        const out = Number(v.v_ball_y) < top || Number(v.v_ball_y) > bottom
        beyond = v.v_phase === 'loose' && out ? beyond + 1 : 0
        expect(beyond).toBeLessThan(2)
      }
    }
  }
  // Otherwise it proves nothing.
  expect(loose).toBeGreaterThan(0)
  expect(near).toBeGreaterThan(0)
}, 300000)

test('a foul is called when the play ends or not at all, and only now and then', async () => {
  const runtime = await load({ hands: 'computer', side: 'attack', play: 5, call: 1 })
  let near = 0
  let early = 0
  for (let seed = 1; seed <= 80; seed++) {
    runtime.start({ seed, paused: true })
    const values = () => runtime.inspect({ things: [] }).projectValues
    while (values().v_phase !== 'over') runtime.step(1)
    runtime.step(2)
    const called = values()
    if (called.v_scored || called.v_lost_it) continue
    // Later in the same moment it is still what it was.
    for (const wait of [20, 40]) {
      runtime.step(wait)
      expect(values()).toMatchObject({ v_foul: called.v_foul, v_stands: called.v_stands })
    }
    if (!called.v_incomplete) continue
    if (called.v_knocked || (Number(called.v_near_them) < 1.1 && Number(called.v_near_us) < 2.2)) near++
    if (called.v_foul === 'too early') early++
  }
  // About one in ten of the balls that are dropped with a defender there.
  expect(near).toBeGreaterThan(12)
  expect(early / near).toBeLessThan(0.25)
}, 300000)

test('a foul gives its yards and the same try again, or a first down, and never takes a touchdown', async () => {
  const project = makeProject({ hands: 'computer' })
  project.values.find((one) => one.id === 'v_fouls')!.start = 0.12
  const runtime = createRuntime({ headless: true })
  await runtime.load(project, { get: async () => new Blob() })
  const v = () => runtime.inspect({ things: [] }).projectValues
  const seen = new Set<unknown>()
  let before: ReturnType<typeof v> = {}
  const WANTED = ['holding', 'off-side', 'too early']
  // As many matches as it takes to have seen the three of them: which come in the first is chance.
  for (let i = 0, seed = 0; i < 60 * 60 * 48 && !WANTED.every((one) => seen.has(one)); i++) {
    if (i % (60 * 60 * 12) === 0) {
      runtime.start({ seed: ++seed, paused: true })
      before = v()
    }
    runtime.step(1)
    const now = v()
    if (before.v_phase === 'over' && now.v_phase === 'call' && before.v_stands) {
      const [foul, line, toGo, down] = [before.v_foul, before.v_line, before.v_to_go, before.v_down].map(
        (each, at) => (at ? Number(each) : each),
      ) as [string, number, number, number]
      seen.add(foul)
      expect(before.v_scored).toBe(false)
      expect(now.v_side).toBe(before.v_side)
      expect([now.v_us, now.v_them]).toEqual([before.v_us, before.v_them])
      const walk = Number(now.v_line) - line
      expect(now.v_line).toBeLessThan(100)
      if (foul === 'holding') expect(walk).toBeCloseTo(-Math.min(10, line / 2))
      if (foul === 'off-side') expect(walk).toBeCloseTo(Math.min(5, (100 - line) / 2))
      const first = foul.startsWith('too') || walk >= toGo
      expect(now.v_down).toBe(first ? 1 : down)
      if (!first) expect(Number(now.v_to_go)).toBeCloseTo(toGo - walk)
    }
    before = now
  }
  expect([...seen]).toEqual(expect.arrayContaining(['holding', 'off-side', 'too early']))
}, 600000)

test('the title leads to the first play, in the style that was chosen', async () => {
  const project = makeProject({ hands: 'person', title: true })
  for (const [key, style, fouls, line] of [
    ['i_one', 'Under the lights', 0.012, 35],
    ['i_right', 'By the book', 0.03, 30],
  ] as const) {
    const runtime = createRuntime({ headless: true })
    await runtime.load(project, { get: async () => new Blob() })
    runtime.start({ seed: 1, paused: true })
    runtime.step(60)
    expect(runtime.inspect({ things: [] }).scene).toBe('s_title')
    // An arrow chooses, and Space begins.
    for (const each of new Set([key, 'i_one'])) {
      const bit = 1 << project.controls.findIndex(({ id }) => id === each)
      runtime.step(1, { held: bit, pressed: bit, pointers: [] })
      runtime.step(5, { held: 0, pressed: 0, pointers: [] })
    }
    runtime.step(60, { held: 0, pressed: 0, pointers: [] })
    const now = runtime.inspect({ things: [] })
    expect(now.scene).toBe('s_field')
    expect(now.projectValues).toMatchObject({
      v_phase: 'call',
      v_chosen: 0,
      v_style: style,
      v_fouls: fouls,
      v_line: line,
    })
  }
})

test('the title: how good the Quarrymen are goes up and down, and stops at either end', async () => {
  const project = makeProject({ hands: 'person', title: true })
  const usual = Object.fromEntries(project.values.map(({ id, start }) => [id, Number(start)]))
  for (const [key, times, rivals] of [
    ['i_up', 0, 2],
    ['i_up', 3, 3],
    ['i_down', 3, 1],
  ] as const) {
    const runtime = createRuntime({ headless: true })
    await runtime.load(project, { get: async () => new Blob() })
    runtime.start({ seed: 1, paused: true })
    runtime.step(60)
    const press = (id: string) => {
      const bit = 1 << project.controls.findIndex((one) => one.id === id)
      runtime.step(1, { held: bit, pressed: bit, pointers: [] })
      runtime.step(5, { held: 0, pressed: 0, pointers: [] })
    }
    for (let i = 0; i < times; i++) press(key)
    expect(runtime.inspect({ things: [] }).projectValues.v_rivals).toBe(rivals)
    press('i_one')
    const v = runtime.inspect({ things: [] }).projectValues
    // Harder is better at both, easier worse at both.
    for (const id of ['v_level', 'v_level_ball'])
      expect(Math.sign(Number(v[id]) - usual[id]!), id).toBe(rivals - 2)
  }
})

// The play clock, with a person at the controls: keys by name, and Values to begin with.
const person = async (start: Record<string, number | boolean>, choices: Partial<Choices> = {}) => {
  const project = makeProject({ hands: 'person', ...choices })
  for (const [id, value] of Object.entries({ v_learned: 9, ...start }))
    project.values.find((one) => one.id === id)!.start = value
  const runtime = createRuntime({ headless: true })
  await runtime.load(project, { get: async () => new Blob() })
  const v = () => runtime.inspect({ things: [] }).projectValues
  let held = 0
  const hold = (steps: number, ...keys: string[]) => {
    for (let i = 0; i < steps; i++) {
      const now = keys.reduce(
        (n, key) => n | (1 << project.controls.findIndex(({ id }) => id === `i_${key}`)),
        0,
      )
      runtime.step(1, { held: now, pressed: now & ~held, pointers: [] })
      held = now
    }
  }
  const until = (phase: string, most = 2400) => {
    let steps = 0
    while (v().v_phase !== phase && steps++ < most) hold(1)
    expect(v().v_phase).toBe(phase)
  }
  return { runtime, v, hold, until }
}

test('the play clock: at zero five yards back and the same try, from the cards or from the line', async () => {
  for (const at of ['cards', 'line']) {
    const { runtime, v, hold, until } = await person({ v_running: true })
    runtime.start({ seed: 2, paused: true })
    if (at === 'line') {
      hold(60)
      hold(1, 'left')
    }
    until('over')
    expect(runtime.inspect({ things: [] }).step / 60).toBeCloseTo(15, 0)
    until('call')
    hold(1)
    expect(v()).toMatchObject({
      v_foul: 'delay',
      v_line: 30,
      v_down: 1,
      v_to_go: 15,
      v_side: 'attack',
      v_running: false,
    })
    // A play that nobody saw is not one that they have seen.
    expect(v().v_seen).toBe(0)
    expect(v().v_play_clock).toBeGreaterThan(14.9)
  }
}, 60000)

test('nobody new is hurried, nobody who switched it off, and not after a touchdown', async () => {
  for (const [start, choices] of [
    [{ v_learned: 0 }, {}],
    [{ v_clock_on: false }, {}],
    [{}, { from: { line: 98, down: 1, toGo: 2, choosing: 'extra' } }],
  ] as const) {
    const { runtime, v, hold } = await person(start, choices)
    runtime.start({ seed: 2, paused: true })
    hold(60 * 40)
    expect(v()).toMatchObject({ v_phase: 'call', v_counts: false, v_foul: '' })
  }
  // The Quarrymen wait for a newcomer too; for others they snap, with what the coach says.
  for (const [learned, phase] of [
    [0, 'call'],
    [9, 'set'],
  ] as const) {
    const { runtime, v, hold } = await person({ v_learned: learned }, { side: 'defence' })
    runtime.start({ seed: 2, paused: true })
    hold(60 * 12 + 10)
    expect(v().v_phase).toBe(phase)
  }
}, 300000)

test('in front, holding Down lets both clocks run, for the Quarrymen as for you', async () => {
  const late = { v_quarter: 4, v_clock: 60, v_running: true, v_outs_them: 0, v_outs_us: 0 }
  const ours = await person({ ...late, v_us: 7 })
  ours.runtime.start({ seed: 2, paused: true })
  ours.hold(60)
  ours.hold(1, 'left')
  ours.hold(20)
  const [clock, left] = [Number(ours.v().v_clock), Number(ours.v().v_play_clock)]
  ours.hold(60, 'down')
  expect(clock - Number(ours.v().v_clock)).toBeCloseTo(5, 1)
  expect(left - Number(ours.v().v_play_clock)).toBeCloseTo(5, 1)
  const theirs = await person({ ...late, v_them: 7 }, { side: 'defence' })
  theirs.runtime.start({ seed: 2, paused: true })
  theirs.hold(60)
  theirs.hold(1, 'left')
  theirs.until('back')
  // They snap with a little left, and it has not taken long.
  expect(theirs.v().v_play_clock).toBeGreaterThan(1)
  expect(theirs.v().v_play_clock).toBeLessThan(4.5)
  expect(theirs.runtime.inspect({ things: [] }).step).toBeLessThan(60 * 6)
  expect(60 - Number(theirs.v().v_clock)).toBeCloseTo(15 - Number(theirs.v().v_play_clock), 0)
}, 60000)

test('a feint makes them jump now and then, and less often when they have heard it', async () => {
  const count = { fresh: 0, stale: 0, own: 0 }
  for (const [name, heard] of [
    ['fresh', 0],
    ['stale', 5],
  ] as const) {
    const { runtime, v, hold, until } = await person({ v_heard_us: heard })
    for (let seed = 1; seed <= 100; seed++) {
      runtime.start({ seed, paused: true })
      hold(60)
      hold(1, 'left')
      hold(50)
      hold(1, 'two')
      hold(30)
      if (v().v_phase === 'set') continue
      const foul = String(v().v_foul)
      if (foul === 'jumped') count[name]++
      else count.own++
      until('call')
      expect(v()).toMatchObject({
        v_line: foul === 'jumped' ? 40 : 30,
        v_down: 1,
        v_to_go: foul === 'jumped' ? 5 : 15,
      })
    }
  }
  expect(count.fresh).toBeGreaterThan(12)
  expect(count.fresh).toBeLessThan(38)
  expect(count.stale).toBeLessThan(8)
  expect(count.own).toBeLessThan(18)
}, 300000)

test('a throw is on time when it leaves as the receiver turns', async () => {
  const { runtime, v, hold, until } = await person({}, { play: 2, call: 1 })
  // Tag 1 turns after 1.75 seconds; the arm needs 0.18.
  for (const [wait, on, late] of [
    [95, true, false],
    [165, false, true],
  ] as const) {
    let seen = 0
    for (let seed = 1; seed <= 12; seed++) {
      runtime.start({ seed, paused: true })
      hold(60)
      hold(1, 'down')
      hold(90)
      hold(1, 'one')
      hold(wait)
      hold(1, 'one')
      hold(14)
      if (v().v_phase !== 'air') continue
      seen++
      expect(v()).toMatchObject({ v_on_time: on, v_is_late: late })
      until('over')
    }
    expect(seen).toBeGreaterThan(2)
  }
}, 300000)

test('a tap on a number throws to that receiver, and between two it is the nearer one', async () => {
  const { runtime, v, hold } = await person({}, { play: 2, call: 1 })
  runtime.start({ seed: 1, paused: true })
  hold(60)
  hold(1, 'down')
  hold(90)
  hold(1, 'one')
  hold(60)
  const { copies, camera } = runtime.inspect()
  const tags = copies
    .filter(({ thing }) => thing.startsWith('t_tag_'))
    .map(({ thing, x, y }) => ({ key: Number(thing.slice(-1)), x, y }))
  expect(tags).toHaveLength(5)
  const at = { x: tags[2]!.x + 17, y: tags[2]!.y }
  const far = (one: { x: number; y: number }) => Math.hypot(one.x - at.x, one.y - at.y)
  const nearest = tags.toSorted((a, b) => far(a) - far(b))[0]!
  // On the picture, in sixteenths of a pixel.
  const seen = { x: Math.round((at.x - camera.x + 320) * 16), y: Math.round((at.y - camera.y + 180) * 16) }
  runtime.step(1, { held: 0, pressed: 0, pointers: [{ id: 1, state: 'down', ...seen }] })
  const one = copies.find(({ values }) => values.v_p_key === nearest.key)!
  expect(v().v_looks_at).toBe(one.values.v_p_tag)
})

test('the match clock runs out before the snap: no more play in that quarter', async () => {
  const late = { v_clock: 4, v_running: true, v_us: 7, v_outs_them: 0 }
  for (const [quarter, after] of [
    [4, { v_interval: 'full', v_quarter: 4, v_us: 7 }],
    [1, { v_interval: '', v_quarter: 2, v_down: 1, v_side: 'attack' }],
  ] as const) {
    const { runtime, v, hold } = await person({ ...late, v_quarter: quarter })
    runtime.start({ seed: 2, paused: true })
    hold(60)
    hold(1, 'left')
    hold(60 * 2)
    hold(75)
    expect(v()).toMatchObject({ v_no_time: true, v_phase: 'set' })
    // Too late for a snap.
    hold(1, 'one')
    hold(20)
    expect(v().v_phase).not.toBe('back')
    hold(80)
    expect(v()).toMatchObject(after)
  }
}, 60000)

test('nothing said or shown lies over the one with the ball, near or far, nor do the thumbs on a phone', async () => {
  // Those that covered something once: deep drops, passes down the middle, runs to both sides, a play that was read.
  for (const camera of ['wide, then in', 'always wide', 'always close'])
    for (const [side, play, call, line] of [
      ['attack', 9, 2, 35],
      ['attack', 8, 5, 35],
      ['attack', 1, 2, 90],
      ['attack', 7, 3, 8],
      ['defence', 9, 5, 35],
      ['defence', 2, 3, 90],
      ['defence', 3, 5, 35],
    ] as const) {
      const project = makeProject({
        ...{ hands: 'computer', side, play, call },
        from: { line, down: 1, toGo: 10, choosing: 'plays' },
      })
      project.values.find(({ id }) => id === 'v_camera')!.start = camera
      const runtime = createRuntime({ headless: true })
      await runtime.load(project, { get: async () => new Blob() })
      const clear = watchClear(project)
      for (const seed of [1, 2]) {
        runtime.start({ seed, paused: true })
        for (let steps = 0, over = 0; steps < 1500 && over < 90; steps++) {
          runtime.step(1)
          if (runtime.inspect({ things: [] }).projectValues.v_phase === 'over') over++
          if (steps % 4 === 0) clear.step(runtime)
        }
      }
      expect(clear.found, `${camera}, ${side}, play ${play}, call ${call}, from ${line}`).toEqual({})
    }
}, 300000)
