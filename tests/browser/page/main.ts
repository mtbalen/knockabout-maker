import type { ProjectDoc } from '../../../packages/model/src/index.ts'
import * as runtime from '../../../packages/runtime/src/index.ts'
import * as kmath from '../../../packages/runtime/src/sim/core/kmath.ts'
import { mathBits } from '../../replays/math-bits.ts'
import { noAssets, play, playAll, SCENARIOS } from '../../replays/scenarios.ts'

const tools = {
  playAll,
  mathBits: () => mathBits(kmath),
  /** Draws and runs the clock for a moment. */
  live: async () => {
    const canvas = document.querySelector('canvas') as HTMLCanvasElement
    const [scenario] = SCENARIOS
    const project = scenario?.project as ProjectDoc
    /** Drawn with WebGL, so call this in the same task as the drawing: afterwards the canvas reads as empty. */
    const colours = (from: HTMLCanvasElement) => {
      const copy = document.createElement('canvas')
      Object.assign(copy, { width: from.width, height: from.height })
      const pen = copy.getContext('2d') as CanvasRenderingContext2D
      pen.drawImage(from, 0, 0)
      const { data } = pen.getImageData(0, 0, from.width, from.height)
      return new Set(Array.from({ length: data.length / 4 }, (_, i) => data.slice(i * 4, i * 4 + 3).join()))
        .size
    }
    const game = runtime.createRuntime({ canvas })
    await game.load(project, noAssets)
    let stats: runtime.RuntimeEvents['stats'] | null = null
    const told = new Promise<void>((done) => {
      game.on('stats', (e) => {
        stats = e
        // Slow machines make few steps in the first second. If the clock stands still, the test times out.
        if (game.inspect().step > 5) done()
      })
    })
    game.start({ seed: 1 })
    await told
    game.pause()
    const { step } = game.inspect()
    game.step()
    const playColours = colours(canvas)
    const stage = document.createElement('canvas')
    const view = runtime.createSceneView(stage, noAssets)
    const drawn = new Promise<number>((done) => view.on('assetsReady', () => done(colours(stage))))
    view.resize(640, 360, 1)
    view.update(project, project.firstScene)
    const stageColours = await drawn
    view.destroy()
    const file = await runtime.encodeReplay((await play({ ...scenario!, steps: 5 })).replay)
    const { steps } = await runtime.decodeReplay(file as Uint8Array<ArrayBuffer>)
    return {
      step,
      play: playColours,
      stage: stageColours,
      steps,
      stats: stats as runtime.RuntimeEvents['stats'] | null,
    }
  },
}
declare global {
  interface Window {
    tools: typeof tools
  }
}
window.tools = tools
