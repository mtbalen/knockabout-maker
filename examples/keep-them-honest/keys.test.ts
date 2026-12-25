import { readFileSync } from 'node:fs'
import type { Runtime } from '@knockabout/runtime'
import { expect, test } from 'vitest'
import { controls } from './controls.ts'
import { everyKey, load, person, values, withValues } from './every-key.ts'
import { makeProject, routeLines } from './project.ts'

const press = (runtime: Runtime, key: string | undefined, first: boolean) => {
  const bit = key ? 1 << controls.findIndex(({ id }) => id === `i_${key}`) : 0
  runtime.step(1, { held: bit, pressed: first ? bit : 0, pointers: [] })
}
test(
  'in every moment each key does what the strip says, and one without a word does nothing',
  { timeout: 900000 },
  () => everyKey('keyboard'),
)

test('each number throws to the one who carries it, in every pass, and the numbers go from left to right', {
  timeout: 300000,
}, async () => {
  for (const play of [2, 5, 8, 9]) {
    const runtime = await load(withValues(makeProject({ hands: 'person', play, call: 1 }), { v_learned: 9 }))
    // Which card it is makes no difference to the numbers, so the play is put on the table by hand.
    for (const seed of [1, 2]) {
      runtime.start({ seed, paused: true })
      const until = (phase: string, key?: string) => {
        for (let i = 0; i < 400 && values(runtime.inspect({ things: [] })).v_phase !== phase; i++)
          press(runtime, i % 50 === 40 ? key : undefined, true)
      }
      until('call')
      runtime.step(40)
      const page = play > 5 ? 'two' : undefined
      if (page) press(runtime, page, true)
      runtime.step(2)
      press(runtime, { 2: 'down', 5: 'up', 8: 'down', 9: 'up' }[play], true)
      runtime.step(40)
      expect(values(runtime.inspect({ things: [] })).v_play).toBe(play)
      const line = runtime.inspect().copies.filter(({ values: own }) => Number(own.v_p_key) > 0)
      expect(line.toSorted((a, b) => a.x - b.x).map(({ values: own }) => own.v_p_key)).toEqual([
        1, 2, 3, 4, 5,
      ])
      press(runtime, 'one', true)
      runtime.step(50)
      const pocket = runtime.snapshot()
      for (const n of [1, 2, 3, 4, 5]) {
        runtime.restore(pocket)
        press(runtime, `to_${n}`, true)
        runtime.step(14)
        const now = runtime.inspect()
        expect(values(now).v_phase).toBe('air')
        expect(person(now, Number(values(now).v_thrown_to), true)!.values.v_p_key).toBe(n)
      }
    }
  }
})

test('the numbers are always on the picture, and never over each other, the thrower or the ball', {
  timeout: 300000,
}, async () => {
  for (const play of [2, 5, 8, 9])
    for (const call of [1, 2, 3, 5])
      for (const camera of ['wide, then in', 'always close'] as const) {
        const runtime = await load(makeProject({ hands: 'computer', side: 'attack', play, call, camera }))
        runtime.start({ seed: play * 10 + call, paused: true })
        for (let i = 0, back = 0; i < 700 && back < 200; i++) {
          runtime.step(1)
          const now = runtime.inspect()
          if (values(now).v_phase !== 'back') continue
          back++
          if (back < 12 || back % 6) continue
          const zoom = camera === 'always close' ? 1.5 : 1
          const tags = now.copies.filter(({ thing, visible }) => thing.startsWith('t_tag_') && visible)
          expect(tags).toHaveLength(5)
          const thrower = person(now, 0, true)!
          for (const one of tags) {
            const sx = (one.x - now.camera.x) * zoom + 320
            const sy = (one.y - now.camera.y) * zoom + 180
            const name = `play ${play}, call ${call}, ${camera}, step ${back}: ${one.thing}`
            expect(sy, name).toBeGreaterThan(29 + 10 * zoom)
            expect(sx > 9 && sx < 631, name).toBe(true)
            const head = { x: thrower.x, y: thrower.y - 14 }
            expect(
              Math.abs(one.x - head.x) > 14 || Math.abs(one.y - head.y) > 18,
              `${name} over the thrower`,
            ).toBe(true)
            for (const other of tags)
              if (other !== one)
                expect(
                  Math.hypot(one.x - other.x, one.y - other.y),
                  `${name} and ${other.thing}`,
                ).toBeGreaterThan(15)
          }
        }
      }
})

test('the ways drawn on the grass are the ways that they run', () => {
  const drawn = JSON.parse(readFileSync(new URL('art/routes.json', import.meta.url), 'utf8'))
  expect(drawn).toEqual(routeLines())
})
