// Games made from hostile projects, and what the sealed page refuses.
import { expect, test } from '@playwright/test'
import { ALL_HOSTILE, HOSTILE, withWords } from '../../packages/exporter/src/testing.ts'
import { fileOf, look, watch } from './game.ts'

test('hostile words are shown, and never run', async ({ page }, info) => {
  const url = await fileOf(info.outputPath('hostile.html'), (project) => withWords(project, ALL_HOSTILE))
  const faults = await watch(page)
  await page.addInitScript(() =>
    Object.assign(window, { hacked: (by: string) => console.error(`ran: ${by}`) }),
  )
  await page.goto(url)
  await expect(page.getByRole('heading')).toContainText(HOSTILE[0])
  expect(await page.title()).toContain(HOSTILE[0])
  await page.getByRole('button', { name: 'Keys' }).click()
  await expect(page.getByRole('rowheader').first()).toContainText(HOSTILE[2])
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Credits' }).click()
  await expect(page.locator('.maker')).toContainText(HOSTILE[5])
  // The links that are there are ours, or whole web pages.
  const links = await page
    .locator('a')
    .evaluateAll((all) => all.map((each) => (each as HTMLAnchorElement).href))
  for (const link of links) expect(link).toMatch(/^https:\/\/creativecommons\.org\//)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Play' }).click()
  await expect.poll(async () => (await look(page)).step).toBeGreaterThan(5)
  expect(await page.locator('iframe, img, svg, object, embed').count()).toBe(0)
  // Credits, project, three pictures and the game.
  expect(await page.locator('script').count()).toBe(6)
  expect(faults).toEqual([])
})

test('the page refuses scripts, requests and pictures from outside', async ({ page }, info) => {
  const url = await fileOf(info.outputPath('sealed.html'), (project) => project)
  await page.goto(url)
  await page.getByRole('button', { name: 'Play' }).waitFor()
  const refused = await page.evaluate(async () => {
    const seen = new Set<string>()
    document.addEventListener('securitypolicyviolation', ({ effectiveDirective }) =>
      seen.add(effectiveDirective),
    )
    const add = (tag: string, more: object) =>
      document.body.append(Object.assign(document.createElement(tag), more))
    add('script', { textContent: 'window.ran = true' })
    add('script', { src: 'https://outside.test/a.js' })
    add('style', { textContent: 'p{}' })
    add('img', { src: 'https://outside.test/a.png' })
    add('iframe', { src: 'https://outside.test/' })
    document.body.insertAdjacentHTML('beforeend', '<b onclick="window.ran = true"></b>')
    document.body.lastElementChild?.dispatchEvent(new Event('click'))
    const fetched = await fetch('https://outside.test/').then(
      () => true,
      () => false,
    )
    // Each is told in its own time. What never comes ends the test, so what is missing is not hidden.
    const kinds = () => new Set([...seen].map((each) => each.replace(/-(elem|attr)$/, '')))
    while (kinds().size < 5) await new Promise((done) => setTimeout(done, 20))
    // As long again for a script that should not have run.
    await new Promise((done) => setTimeout(done, 300))
    return { ran: 'ran' in window, fetched, seen: [...kinds()] }
  })
  expect(refused).toMatchObject({ ran: false, fetched: false })
  for (const each of ['script-src', 'style-src', 'img-src', 'frame-src', 'connect-src'])
    expect(refused.seen).toContain(each)
})
