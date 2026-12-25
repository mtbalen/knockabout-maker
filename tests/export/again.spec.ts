// A game that was shared to be played, opened in the maker again.
import { readFileSync, writeFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { begin, benchOf } from '../shell/bench.ts'

const bring = (page: Page, path: string) => page.getByLabel('Knockabout file').setInputFiles(path)
const home = (page: Page) => page.getByRole('button', { name: 'Home', exact: true }).click()

for (const [words, name] of [
  ['Save the game', 'Moth Supper.html'],
  ['Save the zip', 'Moth Supper.zip'],
] as const)
  test(`${name} opens as a copy, and the game in it plays`, async ({ page }, info) => {
    const errors: string[] = []
    page.on('pageerror', ({ message }) => errors.push(message))
    await begin(page, 'Moth Supper')
    const rules = await page.locator('.rb-rule').count()
    await page.getByRole('button', { name: 'Share', exact: true }).click()
    await expect(page.getByText('To go on working on it, keep a file to edit too')).toBeVisible()
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: words }).click(),
    ])
    const path = info.outputPath(name)
    await file.saveAs(path)
    await page.keyboard.press('Escape')
    await home(page)
    await bring(page, path)
    const { click, field } = await benchOf(page)
    await expect(page.getByText('This is a copy of a game that was shared to be played.')).toBeVisible()
    await expect(page.locator('.rb-rule')).toHaveCount(rules)
    await click(96, 96)
    await expect(field('X')).toHaveValue('96')
    await page.getByRole('button', { name: /^Play/ }).click()
    await expect(page.locator('.play-pane')).toContainText(/Copies\s*[1-9]/)
    await page.keyboard.press('Control+Enter')
    // Beside the first one, never in its place.
    await home(page)
    await expect(page.getByRole('button', { name: 'Open Moth Supper', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Open Moth Supper 2', exact: true })).toBeVisible()
    expect(errors).toEqual([])
  })

test('a page that is no game, and one that was tampered with, are refused in words and never run', async ({
  page,
}, info) => {
  await begin(page, 'Empty')
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save the game' }).click(),
  ])
  const path = info.outputPath('game.html')
  await file.saveAs(path)
  await page.keyboard.press('Escape')
  await home(page)
  const evil = '<img src=x onerror="parent.ran=true"><script>window.ran = true; parent.ran = true</script>'
  const plain = info.outputPath('letter.html')
  writeFileSync(plain, `<!doctype html><title>Hello</title>${evil}`)
  await bring(page, plain)
  await expect(
    page.getByText('There is no Knockabout game in letter.html. Look for a file that ends in .knock'),
  ).toBeVisible()
  const broken = info.outputPath('broken.html')
  writeFileSync(broken, evil + readFileSync(path, 'utf8').replace('"scenes":[', '"scenes":5,"x":['))
  await bring(page, broken)
  await expect(page.getByText('This file is damaged and cannot be opened.')).toBeVisible()
  expect(await page.evaluate(() => 'ran' in window)).toBe(false)
})
