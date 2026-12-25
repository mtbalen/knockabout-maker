import { describe, expect, it } from 'vitest'
import { exercisePhases } from '../../../tests/replays/exerciser.ts'
import { madeUpInput, open, SCENARIOS } from '../../../tests/replays/scenarios.ts'
import { goToMoment, type Moment, readMoment, writeMoment } from './moment.ts'

const again = (moment: Moment, more: Partial<Moment> = {}): Moment => ({
  ...(JSON.parse(JSON.stringify(moment)) as Moment),
  ...more,
})
describe('a moment', () => {
  it('goes on in another runtime as if nobody had left, in every scenario', async () => {
    for (const { name, project } of SCENARIOS) {
      const real = await open(structuredClone(project), exercisePhases)
      real.start({ seed: 4, paused: true })
      const input = madeUpInput(4, 400)
      for (const frame of input.slice(0, 200)) real.step(1, frame)
      const text = writeMoment(real, 1234)
      const moment = readMoment(text)
      expect(moment, name).toMatchObject({ at: 1234, steps: 200, scene: real.inspect().scene })
      const other = await open(structuredClone(project), exercisePhases)
      other.start({ seed: 9, paused: true })
      expect(goToMoment(other, moment as Moment, {}), name).toBe(true)
      for (const frame of input.slice(200)) {
        real.step(1, frame)
        other.step(1, frame)
        expect(other.hash(), name).toBe(real.hash())
      }
    }
    // Every scenario twice, with a hash a step: seconds on a busy computer.
  }, 60_000)
  it('is refused from another version, another document, or when it is damaged', async () => {
    const { project } = SCENARIOS[0]!
    const real = await open(structuredClone(project), exercisePhases)
    real.start({ seed: 4, paused: true })
    real.step(30)
    const good = readMoment(writeMoment(real, 1)) as Moment
    const other = await open(structuredClone(project), exercisePhases)
    const tries = async (moment: Moment, runtime = other) => {
      runtime.start({ seed: 4, paused: true })
      return goToMoment(runtime, moment, {})
    }
    expect(await tries(again(good))).toBe(true)
    expect(await tries(again(good, { runtime: '0.0.1' }))).toBe(false)
    expect(await tries(again(good, { hash: '0' }))).toBe(false)
    const bent = again(good)
    ;(bent.snapshot.state as { step: number }).step = 7
    expect(await tries(bent)).toBe(false)
    const empty = again(good)
    Object.assign(empty.snapshot, { state: {} })
    expect(await tries(empty)).toBe(false)
    const changed = await open({ ...structuredClone(project), title: 'Changed' }, exercisePhases)
    expect(await tries(again(good), changed)).toBe(false)
  })
  it('is only read from text that is one', () => {
    for (const text of [
      null,
      '',
      '{',
      'null',
      '5',
      '[]',
      '{}',
      '{"snapshot":{}}',
      '{"snapshot":{"state":{}}}',
      '{"at":null,"steps":3,"scene":"s_a","runtime":"1","hash":"h","snapshot":{"state":{}}}',
    ])
      expect(readMoment(text)).toBeNull()
  })
  it('never undoes what the game saved since', async () => {
    const project = structuredClone(SCENARIOS[0]!.project)
    project.values.push(
      { id: 'v_most', name: 'Best', type: 'number', start: 0, saved: true },
      { id: 'v_mine', name: 'Now', type: 'number', start: 3, saved: false },
    )
    const real = await open(project)
    real.start({ seed: 4, saved: { v_most: 50 }, paused: true })
    real.step(30)
    const moment = readMoment(writeMoment(real, 1)) as Moment
    real.start({ seed: 4, saved: { v_most: 90 }, paused: true })
    expect(goToMoment(real, moment, { v_most: 90 })).toBe(true)
    expect(real.inspect()).toMatchObject({ step: 29, projectValues: { v_most: 90, v_mine: 3 } })
    real.step(1)
    expect(real.inspect().projectValues.v_most).toBe(90)
  })
})
