import { expect, it } from 'vitest'
import { type InputFrame, newInputState, nextInput, noInput, tidyFrame } from './input.ts'
import { addFrame, cutLog, framesOf, newLog, toReplay } from './replay.ts'
import { roadAfter, roadOfLog } from './road.ts'

it('a recording keeps when the highlight was not seen, and is the same way back', () => {
  const start = { runtime: '1', project: 'p', seed: 1, scene: 's', saved: {} } as const
  const dark: InputFrame = tidyFrame({ ...noInput(), unseen: true })
  const frames = [dark, dark, noInput(), noInput(), dark, noInput()]
  let road = 'a'
  const log = newLog(start, road)
  const roads = frames.map((frame) => {
    road = roadAfter(road, frame)
    addFrame(log, frame, road)
    return road
  })
  expect(log.changes.map(({ step }) => step)).toEqual([0, 2, 4, 5])
  expect(frames.map((_, step) => roadOfLog(log, step))).toEqual(roads)
  const read = framesOf(JSON.parse(JSON.stringify(toReplay(log, ''))))
  // Equal in every key, because the state that comes of it is hashed.
  expect(frames.map((_, step) => read.at(step))).toStrictEqual(frames)
  cutLog(log, 4)
  expect(log.last).toStrictEqual(noInput())
})
it('a frame without it leaves the state as it was before there was such a thing', () => {
  expect(nextInput(newInputState(), noInput())).not.toHaveProperty('unseen')
  expect(tidyFrame({ ...noInput(), unseen: false } as unknown as InputFrame)).not.toHaveProperty('unseen')
  const dark = nextInput(newInputState(), { ...noInput(), unseen: true })
  expect(dark.unseen).toBe(true)
  expect(nextInput(dark, noInput())).not.toHaveProperty('unseen')
})
it('a recording keeps what the player was using, and is the same way back', () => {
  const start = { runtime: '1', project: 'p', seed: 1, scene: 's', saved: {} } as const
  const by = (device?: InputFrame['device']) => tidyFrame({ ...noInput(), ...(device ? { device } : {}) })
  const frames = [by(), by('gamepad'), by('gamepad'), by('mouse'), by(), by('touch')]
  let road = 'a'
  const log = newLog(start, road)
  const roads = frames.map((frame) => {
    road = roadAfter(road, frame)
    addFrame(log, frame, road)
    return road
  })
  expect(log.changes.map(({ step }) => step)).toEqual([1, 3, 4, 5])
  expect(frames.map((_, step) => roadOfLog(log, step))).toEqual(roads)
  const read = framesOf(JSON.parse(JSON.stringify(toReplay(log, ''))))
  expect(frames.map((_, step) => read.at(step))).toStrictEqual(frames)
  expect(nextInput(nextInput(newInputState(), by('mouse')), by())).toStrictEqual(
    nextInput(newInputState(), by()),
  )
  expect(tidyFrame({ ...noInput(), device: 'keyboard' } as unknown as InputFrame)).not.toHaveProperty(
    'device',
  )
})
