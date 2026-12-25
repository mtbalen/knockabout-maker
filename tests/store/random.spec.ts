import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import * as fc from 'fast-check'

async function tab(context: BrowserContext): Promise<Page> {
  const page = await context.newPage()
  await page.goto('/')
  await page.waitForFunction(() => 't' in window)
  await page.evaluate(() => window.t.goLive())
  return page
}

const step = fc.record({
  tab: fc.nat(1),
  do: fc.constantFrom('edit', 'edit', 'edit', 'flush', 'take', 'close', 'reload', 'crash', 'full', 'room'),
})

/**
 * Two tabs do anything in any order. Whatever was once reported as in the browser is never lost: it is the document,
 * or it came before the document, or it is a version. And the newest is what opens.
 */
test('no order of edits, tabs, crashes and full disks loses work that was reported as stored', async ({
  browser,
}) => {
  test.setTimeout(900_000)
  await fc.assert(
    fc.asyncProperty(fc.array(step, { minLength: 4, maxLength: 14 }), async (steps) => {
      const context = await browser.newContext({
        baseURL: `http://127.0.0.1:${process.env.TEST_PORT ?? 4180}`,
      })
      try {
        const tabs = [await tab(context), await tab(context)]
        const id = await tabs[0]!.evaluate(() => window.t.create())
        let count = 0
        /** The last title each tab was told is in the browser, in the order it was told. */
        let newest = 'Tide'
        const mode = (on: Page) => on.evaluate(() => (window.t.opened?.ok ? window.t.state().mode : 'closed'))
        const take = async (on: Page) => {
          await on.evaluate(async () => {
            if (window.t.opened?.ok) await window.t.session().close({ loseWork: true })
          })
          const result = await on.evaluate((id) => window.t.open(id, true), id)
          expect(result.ok).toBe(true)
          // What opens is never older than what was reported.
          expect(Number(result.title?.replace('Tide', '0'))).toBeGreaterThanOrEqual(
            Number(newest.replace('Tide', '0')),
          )
          expect(result.state?.mode).toBe('editing')
          newest = result.title as string
        }
        for (const { tab: which, do: what } of steps) {
          const on = tabs[which]!
          if (what === 'take') await take(on)
          if (what === 'edit' && (await mode(on)) === 'editing')
            await on.evaluate((title) => window.t.title(title), `${++count}`)
          if (what === 'flush' && (await mode(on)) === 'editing') {
            const [kind, title] = await on.evaluate(async () => {
              const { kind } = await window.t.session().flush()
              return [kind, window.t.opened?.ok && window.t.opened.project.title] as const
            })
            if (kind === 'inBrowser') newest = title as string
          }
          if (what === 'close' && (await mode(on)) !== 'closed') {
            const [kind, title] = await on.evaluate(async () => {
              const editing = window.t.state().mode === 'editing'
              const { kind } = await window.t.session().close()
              return [editing && kind, window.t.opened?.ok && window.t.opened.project.title] as const
            })
            if (kind === 'inBrowser') newest = title as string
          }
          if (what === 'full' || what === 'room')
            await on.evaluate(
              (failing) => {
                window.t.kit.failing = failing
              },
              what === 'full' ? 'QuotaExceededError' : null,
            )
          if (what === 'reload' || what === 'crash') {
            if (what === 'crash')
              await on.evaluate(() => {
                window.t.kit.dying = true
              })
            await on.reload()
            await on.waitForFunction(() => 't' in window)
            await on.evaluate(() => window.t.goLive())
          }
        }
        for (const on of tabs)
          await on.evaluate(() => {
            window.t.kit.failing = null
          })
        await take(tabs[1]!)
      } finally {
        await context.close()
      }
    }),
    // Stops before Playwright does, because only fast-check names the seed.
    { numRuns: 25, plugins: [fc.interruptAfterTimeLimit(840_000, { failOnInterrupt: true })] },
  )
})
