// How large a snapshot is and how long it takes, with 1,000 moving Copies. Run: node scripts/measure-snapshot.ts
// Spec 07 allows 64 MB for 40 snapshots, and 5% of a step's time with one every 15 steps.
import type { ProjectDoc } from '../packages/model/src/index.ts'
import { makeRuntime } from '../packages/runtime/src/runtime.ts'
import { SCENARIOS } from '../tests/replays/scenarios.ts'

const { project } = SCENARIOS.find(({ name }) => name === 'isometric yard') ?? { project: null }
if (!project) throw new Error('The scenario is missing.')
const full: ProjectDoc = structuredClone(project)
const [scene] = full.scenes
if (!scene) throw new Error('The fixture has no scene.')
const { copies } = scene
scene.copies = Array.from({ length: 1000 }, (_, i) => ({
  ...(copies[i % copies.length] as (typeof copies)[number]),
  id: `c_${i}`,
  x: (i * 7) % scene.width,
  y: (i * 13) % scene.height,
}))
const runtime = makeRuntime({ headless: true })
const report = await runtime.load(full, { get: async () => new Blob() })
if (!report.ok) throw new Error(report.findings[0]?.message)
runtime.start({ seed: 1 })
runtime.step(20)

const median = (run: () => void, times = 300) => {
  for (let i = 0; i < 100; i++) run()
  const taken = Array.from({ length: times }, () => {
    const from = performance.now()
    run()
    return performance.now() - from
  }).sort((a, b) => a - b)
  return `median ${(taken[times >> 1] ?? 0).toFixed(2)} ms, 99th percentile ${(taken[Math.floor(times * 0.99)] ?? 0).toFixed(2)} ms`
}
const snapshot = runtime.snapshot()
const traits = runtime.inspect().copies.reduce((sum, copy) => sum + copy.traitsOn.length, 0)
console.log(`Copies: ${runtime.inspect().copies.length}, traits switched on: ${traits}`)
console.log(
  `Size: ${(snapshot.bytes / 1e6).toFixed(2)} MB by our count, ${(JSON.stringify(snapshot).length / 1e6).toFixed(2)} MB as JSON`,
)
const kept: unknown[] = []
const heap = () => {
  globalThis.gc?.()
  return process.memoryUsage().heapUsed
}
const before = heap()
for (let i = 0; i < 40; i++) kept.push(runtime.snapshot())
console.log(
  `40 snapshots: ${((heap() - before) / 1e6).toFixed(1)} MB of heap (exact only with --expose-gc)`,
  kept.length,
)
console.log(`snapshot(): ${median(() => runtime.snapshot())}`)
console.log(`restore():  ${median(() => runtime.restore(snapshot))}`)
console.log(`hash():     ${median(() => runtime.hash())}`)
console.log(`step():     ${median(() => runtime.step())}, with the stand-ins, which do almost nothing`)
