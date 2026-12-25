// "Kept in this browser as you work. Save a file to be safe.": once for each game, when there is something to lose.
import { type Bench, begin, benchOf } from './bench.ts'
import { expect, type Page, test } from './test.ts'

const note = (page: Page) => page.getByRole('note').filter({ hasText: 'Save a file' })
const [here, other]: [[number, number], [number, number]] = [
  [320, 180],
  [160, 96],
]
/** Steps in Undo: the Crab goes there and back. */
async function steps({ drag }: Bench, count: number) {
  for (let i = 0; i < count; i++) {
    await (i % 2 ? drag(other, here) : drag(here, other))
  }
}
async function some(page: Page) {
  const bench = await begin(page, 'From above')
  await steps(bench, 8)
  await expect(note(page)).toHaveCount(0)
  await steps(bench, 2)
  return bench
}

/** What the browser answers when it is asked to keep things for good. Without a window most say no. */
const lasting = (page: Page, answer: boolean) =>
  page.addInitScript((yes) => {
    StorageManager.prototype.persist = async () => yes
    StorageManager.prototype.persisted = async () => yes
  }, answer)

test('after ten steps one line says where the work is, and closed it does not come again', async ({
  page,
}) => {
  await lasting(page, true)
  const bench = await some(page)
  await expect(note(page)).toContainText('Kept in this browser as you work.')
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/kept.png` })
  // It takes no focus and covers no button.
  await expect(page.getByRole('application', { name: /^Stage/ })).toBeFocused()
  await page.getByRole('button', { name: 'Close this note' }).click()
  await expect(note(page)).toHaveCount(0)
  await steps(bench, 2)
  await expect(note(page)).toHaveCount(0)
  await page.reload()
  await steps(await benchOf(page), 12)
  await expect(note(page)).toHaveCount(0)
})

test('a browser that promises nothing is not said to keep it', async ({ page }) => {
  await lasting(page, false)
  await some(page)
  await expect(note(page)).toContainText(
    'Kept here, but it may be deleted. In a private window it will be. Save a file',
  )
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/kept-refused.png` })
})
