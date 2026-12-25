// A runtime with simulated devices, for tests here and in the editor. Its clock ticks only when told.

import type { Runtime } from '@knockabout/runtime'
import { makeRuntime } from '../../runtime/src/runtime.ts'
import { type InputFrame, noInput } from '../../runtime/src/sim/core/input.ts'

export interface Bed {
  runtime: Runtime
  /** Some frames of one step each, a sixtieth of a second apart. */
  tick(steps?: number): void
  /** What the player holds down from now on. */
  hold(input: Partial<InputFrame>): void
  now(): number
  pass(ms: number): void
  /** As when the tab is hidden. */
  hide(): void
  blockSound(blocked: boolean): void
  /** The next step throws. */
  break(): void
}
export function testBed(): Bed {
  let time = 0
  let input: InputFrame = noInput()
  let going = false
  let broken = false
  let handlers: { step(): void; draw(alpha: number): void; hidden(): void } | null = null
  let blocked: (blocked: boolean) => void = () => {}
  const runtime = makeRuntime({ canvas: {} as HTMLCanvasElement }, undefined, {
    createGamePicture: () => ({
      load: async (project, assets) => {
        const got = await Promise.all(
          project.assets.map(({ id }) =>
            assets.get(id).then(
              () => null,
              () => id,
            ),
          ),
        )
        return got.filter((id) => id !== null)
      },
      ...{
        draw() {},
        play() {},
        rest() {},
        setPreferences() {},
        toView: (point) => point,
        speechAt: () => null,
        destroy() {},
      },
    }),
    createInput: () => ({
      read() {
        if (broken) throw new Error('Broken for a test')
        return input
      },
      ...{ setProject() {}, setScene() {}, setPreferences() {}, release() {}, destroy() {} },
    }),
    createAudio: () => ({
      load: async () => [],
      onBlocked(handler) {
        blocked = handler
      },
      ...{
        play() {},
        rest() {},
        resumeAt() {},
        setPreferences() {},
        pause() {},
        resume() {},
        stop() {},
        destroy() {},
      },
    }),
    createClock(given) {
      handlers = given
      return {
        start() {
          going = true
        },
        stop() {
          going = false
        },
      } as ReturnType<typeof import('../../runtime/src/presenter/input/index.ts')['createClock']>
    },
  })
  return {
    runtime,
    tick(steps = 1) {
      for (let i = 0; i < steps && going; i++) {
        time += 1000 / 60
        handlers?.step()
        handlers?.draw(1)
      }
    },
    hold(change) {
      input = { ...noInput(), ...change }
    },
    now: () => time,
    pass(ms) {
      time += ms
    },
    hide: () => handlers?.hidden(),
    blockSound: (is) => blocked(is),
    break() {
      broken = true
    },
  }
}
