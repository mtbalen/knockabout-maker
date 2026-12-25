// Playwright's test, which also says when a page stood still, and what drawing cost. On GitHub, Firefox sometimes stops
// for 10 to 28 seconds, and it is not yet known why (docs/decisions/shell.md). The game's own frame is watched too.
import { test as base } from '@playwright/test'

export { expect, type Locator, type Page } from '@playwright/test'

/** What the page writes to its console for us. */
const MARK = '[watch]'
const LONG = 3000
export const test = base.extend<{ watch: undefined }>({
  watch: [
    async ({ page, browserName }, use, about) => {
      const said: string[] = []
      page.on('console', (line) => {
        if (line.text().startsWith(MARK)) said.push(line.text().slice(MARK.length + 1))
      })
      await page.addInitScript(watch, { mark: MARK, long: LONG })
      const from = Date.now()
      await use(undefined)
      const still = said.filter((line) => line.includes('stood still'))
      const slow = browserName === 'firefox' && Date.now() - from > 10_000
      if (still.length === 0 && !slow) return
      const each = still.length > 0 ? said : ['no page stood still', ...said]
      console.log([`${browserName}, ${about.title}:`, ...each].join('\n    '))
    },
    { auto: true },
  ],
})

/** Runs in each page and frame before anything else, with the clock that a test may later replace. */
function watch({ mark, long }: { mark: string; long: number }) {
  const { setTimeout: wait, requestAnimationFrame: ask } = window
  const now = performance.now.bind(performance)
  const where = top === window ? 'page' : 'game'
  const say = (words: string) => console.debug(`${mark} ${where} at ${Math.round(now())} ms: ${words}`)
  let last = now()
  const beat = () => {
    const at = now()
    if (at - last > long) say(`stood still for ${Math.round(at - last)} ms`)
    last = at
    wait(beat, 100)
  }
  beat()

  // For each two seconds with drawing: the frames, their own time, and how long the last commands waited to be drawn.
  let sum = { frames: 0, longest: 0, calls: 0, behind: 0 }
  let drawing: WebGL2RenderingContext | null = null
  let fence: { sync: WebGLSync; at: number } | null = null
  const draw = WebGL2RenderingContext.prototype.drawElements
  WebGL2RenderingContext.prototype.drawElements = function (...given) {
    drawing = this
    sum.calls++
    draw.apply(this, given)
  }
  window.requestAnimationFrame = (run) =>
    ask((time) => {
      const from = now()
      const calls = sum.calls
      run(time)
      if (sum.calls === calls || !drawing) return
      sum.frames++
      sum.longest = Math.max(sum.longest, now() - from)
      const sync = fence ? null : drawing.fenceSync(drawing.SYNC_GPU_COMMANDS_COMPLETE, 0)
      if (sync) {
        fence = { sync, at: now() }
        drawing.flush()
      }
    })
  const look = () => {
    if (fence && drawing) {
      const gone = drawing.isContextLost()
      if (gone || drawing.getSyncParameter(fence.sync, drawing.SYNC_STATUS) === drawing.SIGNALED) {
        sum.behind = Math.max(sum.behind, now() - fence.at)
        drawing.deleteSync(fence.sync)
        fence = null
      }
    }
    wait(look, 10)
  }
  look()
  const tell = () => {
    const waits = fence ? now() - fence.at : 0
    if (sum.frames > 0 || waits > 1000)
      say(
        `${sum.frames} frames in 2 s, longest ${Math.round(sum.longest)} ms, ${sum.calls} draw calls, ` +
          `drawn ${Math.round(Math.max(sum.behind, waits))} ms later${waits > 1000 ? ' and still waiting' : ''}`,
      )
    sum = { frames: 0, longest: 0, calls: 0, behind: 0 }
    wait(tell, 2000)
  }
  wait(tell, 2000)
}
