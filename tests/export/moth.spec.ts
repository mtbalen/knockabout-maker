// From the real editor to a file on the disk, and from there to a game that plays: with the network off.
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, type Page, test } from '@playwright/test'
import { unzipSync } from 'fflate'
import { begin } from '../shell/bench.ts'
import { look, watch } from './game.ts'

test.setTimeout(120_000)

async function share(page: Page) {
  await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  return page.getByRole('dialog', { name: 'Share' })
}
async function saved(page: Page, words: string, to: string) {
  const wait = page.waitForEvent('download')
  await page.getByRole('dialog', { name: 'Share' }).getByRole('button', { name: words }).click()
  const download = await wait
  mkdirSync(to, { recursive: true })
  const path = join(to, download.suggestedFilename())
  await download.saveAs(path)
  return path
}
async function eatsAndSteers(page: Page) {
  await expect(page.getByRole('heading', { name: 'Moth Supper' })).toBeVisible()
  await expect(page).toHaveTitle('Moth Supper')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('dialog')).toBeHidden()
  const crumb = async () => (await look(page)).copies.find(({ mover }) => mover === 'topDownMover')
  await expect.poll(async () => (await crumb())?.x).toBeGreaterThan(0)
  const from = (await crumb())?.x ?? 0
  await page.keyboard.down('ArrowLeft')
  await expect.poll(async () => (await crumb())?.x ?? 0, { timeout: 20_000 }).toBeLessThan(from - 20)
  await page.keyboard.up('ArrowLeft')
}

test('Moth Supper, made in the editor, plays from the disk', async ({ page, context }, info) => {
  const sheet = await share(page)
  await expect(sheet.getByText(/^\d+ (KB|MB)$|^\d\.\d MB$/)).toHaveCount(2)
  const path = await saved(page, 'Save the game', info.outputPath())
  expect(path).toMatch(/Moth Supper\.html$/)
  await expect(sheet.getByText('Moth Supper.html was sent to your downloads.')).toBeVisible()

  await context.setOffline(true)
  const game = await context.newPage()
  const faults = await watch(game)
  await game.goto(pathToFileURL(path).href)
  await eatsAndSteers(game)
  const folder = process.env.PICTURES
  if (folder) await game.screenshot({ path: join(folder, `${info.project.name}-moth-from-disk.png`) })
  await game.getByRole('button', { name: 'Menu' }).click()
  await game.getByRole('button', { name: 'Credits' }).click()
  await expect(game.getByRole('heading', { name: 'Knockabout (made with AI)' })).toBeVisible()
  const pixi = game.getByText('pixi.js (MIT)')
  await expect(pixi).toBeHidden()
  await game.getByText('Programs inside this game').click()
  await expect(pixi).toBeVisible()
  expect(faults).toEqual([])
})

test('its zip plays from a web host', async ({ page, context }, info) => {
  await share(page)
  const files = unzipSync(readFileSync(await saved(page, 'Save the zip', info.outputPath())))
  expect(Object.keys(files).filter((name) => !name.startsWith('assets/'))).toEqual([
    ...['index.html', 'game.js', 'project.json', 'credits.txt'],
  ])
  const types: Record<string, string> = { html: 'text/html', js: 'text/javascript', json: 'application/json' }
  const game = await context.newPage()
  const faults = await watch(game, 'https://host.test/')
  await game.route('https://host.test/**', (route) => {
    const name = new URL(route.request().url()).pathname.replace('/some/folder/', '') || 'index.html'
    const file = files[name]
    const contentType = types[name.split('.').at(-1) ?? ''] ?? 'application/octet-stream'
    return file ? route.fulfill({ body: Buffer.from(file), contentType }) : route.fulfill({ status: 404 })
  })
  await game.goto('https://host.test/some/folder/')
  await eatsAndSteers(game)
  expect(faults).toEqual([])
})
