// The clear edges of pictures are measured when a game is exported, and not again by the player's browser.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { expect, type Page, test } from '@playwright/test'
import { begin } from '../shell/bench.ts'
import { look, watch } from './game.ts'

test.setTimeout(120_000)

/** Opens a game, and gives back how often it read a picture back before its panel could be used. */
async function reads(page: Page, path: string): Promise<number> {
  const faults = await watch(page)
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype
    const real = proto.getImageData
    Object.assign(window, { reads: 0 })
    proto.getImageData = function (...args: Parameters<typeof real>) {
      ;(window as unknown as { reads: number }).reads++
      return real.apply(this, args)
    }
  })
  await page.goto(pathToFileURL(path).href)
  const button = page.getByRole('button', { name: 'Play' })
  await button.waitFor()
  const count = await page.evaluate(() => (window as unknown as { reads: number }).reads)
  await button.click()
  await expect.poll(async () => (await look(page)).step).toBeGreaterThan(5)
  expect(faults).toEqual([])
  return count
}

test('a game with smooth pictures brings its clear edges along, and plays without them too', async ({
  page,
  context,
}, info) => {
  await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: /^Project: / }).click()
  const project = page.getByRole('dialog', { name: 'Project' })
  await project.getByRole('radio', { name: 'Smooth' }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  const wait = page.waitForEvent('download')
  await page.getByRole('dialog', { name: 'Share' }).getByRole('button', { name: 'Save the game' }).click()
  const path = info.outputPath('smooth.html')
  await (await wait).saveAs(path)

  const text = readFileSync(path, 'utf8')
  const record = /<script type="application\/json" id="edges">([^<]*)<\/script>/.exec(text)
  const { pictures } = JSON.parse(record?.[1] ?? '{}') as { pictures: Record<string, number[]> }
  expect(Object.keys(pictures).length).toBeGreaterThan(0)
  for (const sum of Object.keys(pictures)) expect(text).toContain(`data-file="assets/${sum}.`)
  expect(await reads(await context.newPage(), path)).toBe(0)

  const without = info.outputPath('without.html')
  writeFileSync(without, text.replace(record?.[0] ?? '', ''))
  expect(await reads(await context.newPage(), without)).toBeGreaterThan(0)
})
