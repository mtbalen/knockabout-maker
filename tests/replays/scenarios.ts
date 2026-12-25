// Every scenario, and how to play one. Replayed in Node by golden.test.ts and in three browsers by tests/browser, and
// compared with the stored hashes in golden/. No Node imports here.
import type { ProjectDoc } from '../../packages/model/src/index.ts'
import type { Runtime } from '../../packages/runtime/src/index.ts'
import { makeRuntime } from '../../packages/runtime/src/runtime.ts'
import { hashData } from '../../packages/runtime/src/sim/core/hash.ts'
import type { InputFrame } from '../../packages/runtime/src/sim/core/input.ts'
import { nextFraction, nextWord, seedStreams } from '../../packages/runtime/src/sim/core/random.ts'
import type { Replay } from '../../packages/runtime/src/sim/core/replay.ts'
import type { Phase } from '../../packages/runtime/src/sim/core/step.ts'
import type { Scenario } from './scenario.ts'
import { collision } from './scenarios/collision.ts'
import { core } from './scenarios/core.ts'
import { games } from './scenarios/games.ts'
import { history } from './scenarios/history.ts'
import { input } from './scenarios/input.ts'
import { render } from './scenarios/render.ts'
import { rules } from './scenarios/rules.ts'
import { traits } from './scenarios/traits.ts'
import { view } from './scenarios/view.ts'

/** Each has its own file in scenarios/ and its own stored hashes in golden/. */
export const GROUPS: Readonly<Record<string, readonly Scenario[]>> = {
  core,
  games,
  rules,
  collision,
  traits,
  view,
  render,
  input,
  history,
}
export const SCENARIOS: readonly Scenario[] = Object.values(GROUPS).flat()

export const noAssets = { get: async () => new Blob() }
export async function open(project: ProjectDoc, phases?: () => Phase[]): Promise<Runtime> {
  const runtime = makeRuntime({ headless: true }, phases?.())
  const report = await runtime.load(project, noAssets)
  if (!report.ok) throw new Error(report.findings[0]?.message)
  return runtime
}
/** Made-up play: the same for the same seed. */
export function madeUpInput(seed: number, steps: number): InputFrame[] {
  const { rules: random } = seedStreams(seed + 1000)
  let held = 0
  return Array.from({ length: steps }, () => {
    const pressed = nextFraction(random) < 0.05 ? nextWord(random) & 0xff : 0
    held = nextFraction(random) < 0.1 ? nextWord(random) & 0xff : held
    const at = () => Math.floor(nextFraction(random) * 5000)
    const down = nextFraction(random) < 0.3
    return {
      held,
      pressed,
      axes: [Math.floor(nextFraction(random) * 255) - 127, 0, 0, 0],
      pointers: [{ id: 1, state: down ? 'down' : 'hover', x: at(), y: at() }],
      reply: null,
    }
  })
}
export interface Played {
  /** One hash of the hashes of all steps. */
  all: string
  /** After every 60th step, to see where a difference begins. */
  hashes: string[]
  finalHash: string
}
/** Plays, records, then replays the recording and checks that it agrees with itself. */
export async function play({
  name,
  project,
  seed,
  steps,
  phases,
}: Scenario): Promise<Played & { replay: Replay }> {
  const runtime = await open(project, phases)
  runtime.startRecording()
  runtime.start({ seed })
  const every: string[] = []
  for (const frame of madeUpInput(seed, steps)) {
    runtime.step(1, frame)
    every.push(runtime.hash())
  }
  const replay = runtime.stopRecording()
  const problems: string[] = []
  runtime.on('diagnostic', ({ code }) => problems.push(code))
  runtime.start({ replay: JSON.parse(JSON.stringify(replay)) as Replay })
  runtime.step(steps)
  if (runtime.hash() !== replay.finalHash || problems.includes('replayDiffers')) {
    throw new Error(`${name}: the replay differs from the play it recorded.`)
  }
  return { all: hashData(every), hashes: replay.hashes, finalHash: replay.finalHash, replay }
}
export async function playGroup(group: string): Promise<Record<string, Played>> {
  const played: Record<string, Played> = {}
  for (const scenario of GROUPS[group] ?? []) {
    const { all, hashes, finalHash } = await play(scenario)
    played[scenario.name] = { all, hashes, finalHash }
  }
  return played
}
/** What golden/ stores: group, then scenario. */
export async function playAll(): Promise<Record<string, Record<string, Played>>> {
  const out: Record<string, Record<string, Played>> = {}
  for (const group of Object.keys(GROUPS)) out[group] = await playGroup(group)
  return out
}
