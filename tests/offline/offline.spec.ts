// Knockabout without the internet, and what happens when there is a new release: 06 section 10.
import type { Page } from '@playwright/test'
import { opened } from '../shell/bench.ts'
import { expect, test as plain } from '../shell/test.ts'
import { pages, type Site } from './pages.ts'

const test = plain.extend<{ site: Site; large: boolean }>({
  large: [false, { option: true }],
  site: async ({ large }, use) => {
    const site = await pages({ large })
    await use(site)
    await site.off()
    await site.remove()
  },
})
test.use({ serviceWorkers: 'allow' })
const shot = (page: Page, name: string) =>
  process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined

async function says(page: Page, words: RegExp) {
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('dialog', { name: 'Settings' })).toContainText(words, { timeout: 30_000 })
  await shot(page, 'offline-settings')
  await page.keyboard.press('Escape')
}
const released = (page: Page) =>
  page.evaluate(() => Number(document.querySelector('meta[name="release"]')?.getAttribute('content') ?? 1))
const keys = (page: Page) => page.evaluate(() => caches.keys())

test('after one visit everything works with the server gone: making, playing, sharing and a sample game', async ({
  page,
  site,
}) => {
  await page.goto(site.url)
  await says(page, /Ready\. Knockabout works without the internet\./)
  await expect(page.getByText('Update ready.')).toHaveCount(0)
  await site.off()
  await page.reload()
  await page.getByRole('button', { name: 'Seen from above' }).click()
  await opened(page)
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(page.getByText('Playing', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /^Stop \(/ }).click()
  await opened(page)
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  const made = page.waitForEvent('download')
  await page.getByRole('dialog', { name: 'Share' }).getByRole('button', { name: 'Save the game' }).click()
  expect((await made).suggestedFilename()).toMatch(/\.html$/)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Home' }).click()
  // The one sample of this build that is fetched.
  await page
    .getByRole('button', { name: /^Open the sample (?!Moth Supper)/ })
    .first()
    .click()
  await opened(page)
})

test('the first visit itself goes on when the server goes, without loading the page again', async ({
  page,
  site,
}) => {
  await page.goto(site.url)
  await says(page, /Ready\. Knockabout/)
  await site.off()
  await page.getByRole('button', { name: 'Run and jump' }).click()
  await opened(page)
  // Play and Share have parts that are fetched when they are first needed.
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(page.getByText('Playing', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /^Stop \(/ }).click()
  await opened(page)
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  const made = page.waitForEvent('download')
  await page.getByRole('dialog', { name: 'Share' }).getByRole('button', { name: 'Save the game' }).click()
  expect((await made).suggestedFilename()).toMatch(/\.html$/)
})

test('what does not come is fetched the next time, and until then it says that it is not ready', async ({
  page,
  site,
}) => {
  site.lose(/\.woff2$/)
  await page.goto(site.url)
  await says(page, /Not ready yet\./)
  site.lose(/^samples\//)
  await page.reload()
  await says(page, /Some sample games are missing/)
  // With the internet it opens all the same.
  site.lose(null)
  await page
    .getByRole('button', { name: /^Open the sample (?!Moth Supper)/ })
    .first()
    .click()
  await opened(page)
  await page.getByRole('button', { name: 'Home' }).click()
  await page.reload()
  await says(page, /Ready\. Knockabout/)
  await site.off()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Take one apart' })).toBeVisible()
})

test('a new release waits until one restarts, keeps the work, and comes back to the same game', async ({
  page,
  context,
  site,
}) => {
  await page.goto(site.url)
  await says(page, /Ready\./)
  await page.evaluate(() => caches.open('somebody-else'))
  const before = await keys(page)
  await site.publish()
  await page.getByRole('button', { name: 'Seen from above' }).click()
  await opened(page)
  await page.reload()
  await opened(page)
  await expect(page.getByText('Update ready.')).toBeVisible({ timeout: 30_000 })
  expect(await released(page)).toBe(1)
  await page.keyboard.press('Escape')
  await shot(page, 'offline-update')
  const wide = page.getByRole('region', { name: 'Details' }).getByRole('textbox', { name: 'Wide' })
  await wide.fill('704')
  await wide.press('Enter')

  await test.step('not while another tab is open', async () => {
    const other = await context.newPage()
    await other.goto(site.url)
    await expect(other.getByRole('heading', { name: 'Take one apart' })).toBeVisible()
    expect(await released(other)).toBe(1)
    await page.getByRole('button', { name: 'Restart' }).click()
    await expect(page.getByText('Knockabout is open in another tab too.')).toBeVisible()
    await expect(other.getByText('Update ready.')).toBeVisible()
    await shot(other, 'offline-home')
    await expect(wide).toHaveValue('704')
    await other.close()
  })
  // In the same moment, so that nothing has stored it yet.
  await wide.fill('736')
  await wide.press('Enter')
  await page.getByRole('button', { name: 'Restart' }).click()
  await expect.poll(() => released(page).catch(() => 0), { timeout: 20_000 }).toBe(2)
  await opened(page)
  await page.keyboard.press('Escape')
  await expect(wide).toHaveValue('736')
  await expect(page.getByText('Update ready.')).toHaveCount(0)
  await says(page, /Ready\./)
  const after = await keys(page)
  expect(after).toContain('somebody-else')
  expect(after).toHaveLength(before.length)
  await site.off()
  await page.reload()
  await opened(page)
  expect(await released(page)).toBe(2)
})

const sample = (page: Page) => page.getByRole('button', { name: /^Open the sample (?!Moth Supper)/ }).first()
const isStored = (page: Page) =>
  page.evaluate(async () => {
    const all = await Promise.all((await caches.keys()).map(async (key) => (await caches.open(key)).keys()))
    return all
      .flat()
      .map(({ url }) => new URL(url).pathname)
      .filter((path) => path.includes('/samples/'))
  })
/** As when one comes back to a tab after some minutes. */
const comeBack = async (page: Page) => {
  await page.clock.fastForward('02:00')
  await page.evaluate(() => dispatchEvent(new Event('focus')))
}

test('files that an older release left in the folder are never loaded or stored', async ({ page, site }) => {
  const asked: string[] = []
  page.context().on('request', (request) => asked.push(request.url()))
  await page.goto(site.url)
  await says(page, /Ready\./)
  const stored = await page.evaluate(async () => {
    const all = await Promise.all((await caches.keys()).map(async (key) => (await caches.open(key)).keys()))
    return all.flat().map(({ url }) => url)
  })
  expect(stored.length).toBeGreaterThan(10)
  for (const url of [...stored, ...asked]) expect(url).not.toMatch(/0ld0ld00|withdrawn/)
  await site.publish()
  await page.reload()
  await page.getByRole('button', { name: 'Restart' }).click()
  await expect.poll(() => released(page).catch(() => 0), { timeout: 20_000 }).toBe(2)
})

test('a tab in sight notices by itself that the server is back, and tries a half published release again', async ({
  page,
  site,
}) => {
  await page.clock.install()
  site.lose(/^samples\//)
  await page.goto(site.url)
  await says(page, /Some sample games are missing/)
  await site.off()
  await page.clock.fastForward('01:01:00')
  await expect(page.getByText('Needs the internet the first time').first()).toBeVisible()
  site.lose(null)
  await site.on()
  await page.clock.fastForward('00:31')
  await expect(page.getByText('Needs the internet the first time')).toHaveCount(0)
  await says(page, /Ready\. Knockabout/)

  site.lose(/^index\.html$/)
  await site.publish()
  await comeBack(page)
  await expect.poll(() => site.missed()).toBeGreaterThan(0)
  site.lose(null)
  await expect(page.getByText('Update ready.')).toHaveCount(0)
  // Nobody touches it.
  await expect(async () => {
    await page.clock.fastForward('02:00')
    await expect(page.getByText('Update ready.')).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 20_000 })
})

test.describe('a large game', () => {
  test.use({ large: true })
  // Another large one is never opened here, and goes on saying it.
  const card = (page: Page) => page.locator('.card.sample', { hasText: 'Small Supper' })
  const NEEDS = 'Needs the internet the first time'

  test('is not fetched before it is opened, says so without the internet, and is there from then on', async ({
    page,
    site,
  }) => {
    await page.goto(site.url)
    await says(page, /Ready\. .*A large sample game needs it once/)
    expect(await isStored(page)).toEqual([])
    await expect(page.getByText(NEEDS)).toHaveCount(0)
    await site.off()
    // Who tries learns it at once.
    await sample(page).click()
    await expect(card(page)).toContainText(NEEDS)
    await page.reload()
    await expect(card(page)).toContainText(NEEDS)
    await shot(page, 'offline-large')
    await sample(page).click()
    await expect(page.getByText(/could not be opened\. Are you offline\?/)).toBeVisible()
    await site.on()
    await page.reload()
    await expect(page.getByText(NEEDS)).toHaveCount(0)
    await sample(page).click()
    await opened(page)
    expect(await isStored(page)).toHaveLength(1)
    await site.off()
    await page.getByRole('button', { name: 'Home' }).click()
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Take one apart' })).toBeVisible()
    await sample(page).click()
    await opened(page)
    await page.getByRole('button', { name: 'Home' }).click()
    await expect(card(page)).toBeVisible()
    await expect(card(page)).not.toContainText(NEEDS)
  })

  test("a copy of one's own: from no worker to the first, then a later one, with its server off between", async ({
    page,
    site,
  }) => {
    await page.clock.install()
    await site.beforeOffline()
    await page.goto(site.url)
    await says(page, /does not keep Knockabout/)
    await page.getByRole('button', { name: 'Seen from above' }).click()
    await opened(page)
    await page.keyboard.press('Escape')
    const wide = page.getByRole('region', { name: 'Details' }).getByRole('textbox', { name: 'Wide' })
    await wide.fill('704')
    await wide.press('Enter')
    await page.getByRole('button', { name: 'Home' }).click()

    // The folder is updated in place, and one looks at it again.
    await site.publish()
    await page.goto(site.url)
    await expect.poll(() => released(page)).toBe(2)
    await says(page, /Ready\./)
    await sample(page).click()
    await opened(page)
    await page.getByRole('button', { name: 'Home' }).click()
    expect(await isStored(page)).toHaveLength(1)

    // Its server is off: the bookmark still opens. Meanwhile the folder is updated once more.
    await site.off()
    await page.goto(site.url)
    await expect(page.getByRole('heading', { name: 'Take one apart' })).toBeVisible()
    await site.publish()
    await expect(page.getByText('Update ready.')).toHaveCount(0)
    // The server is back, and nobody loads the page again.
    await site.on()
    await comeBack(page)
    await expect(page.getByText('Update ready.')).toBeVisible({ timeout: 30_000 })
    expect(await released(page)).toBe(2)
    await page.getByRole('button', { name: 'Restart' }).click()
    await expect.poll(() => released(page).catch(() => 0), { timeout: 20_000 }).toBe(3)
    await says(page, /Ready\./)
    expect(await isStored(page)).toHaveLength(1)

    // All is still here without its server: the large game, and the game made before there was a worker.
    await site.off()
    await page.goto(site.url)
    expect(await released(page)).toBe(3)
    await sample(page).click()
    await opened(page)
    await page.getByRole('button', { name: 'Home' }).click()
    await page.getByRole('button', { name: 'Open Game from above' }).click()
    await opened(page)
    await page.keyboard.press('Escape')
    await expect(wide).toHaveValue('704')
  })
})

test('it can be installed as an app', async ({ page, site }) => {
  await page.goto(site.url)
  const manifest = await page.evaluate(async () => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
    return link && { url: link.href, is: await (await fetch(link.href)).json() }
  })
  expect(manifest?.is).toMatchObject({
    name: 'Knockabout',
    start_url: './',
    scope: './',
    display: 'standalone',
  })
  for (const { src, sizes } of manifest?.is.icons ?? []) {
    const size = await page.evaluate(async (from) => {
      const image = new Image()
      image.src = from
      await image.decode()
      return `${image.naturalWidth}x${image.naturalHeight}`
    }, new URL(src, manifest?.url).href)
    expect(size).toBe(sizes)
  }
})

test('all music is kept for offline work when somebody asks, and removing it changes no game', async ({
  page,
  site,
}) => {
  await page.goto(site.url)
  await says(page, /Ready\. Knockabout works without the internet\./)
  await page.getByRole('button', { name: 'Run and jump' }).click()
  await opened(page)
  const sheet = page.getByRole('dialog', { name: /^Shelf/ })
  const music = page.getByRole('button', { name: /^Music:/ })
  const offline = async () => {
    await page.getByRole('button', { name: 'New', exact: true }).click()
    await page.getByRole('button', { name: 'All pictures on the Shelf' }).click()
    await sheet
      .getByRole('radio', { name: 'Offline' })
      .or(sheet.getByRole('button', { name: 'Offline', exact: true }))
      .click()
  }
  await offline()
  const all = sheet.getByRole('listitem', { name: 'All music' })
  await expect(all).toContainText('Needs the internet')
  await all.getByRole('button', { name: /^Keep All music, \d+\.\d MB$/ }).click()
  await expect(all).toContainText('Ready offline', { timeout: 60_000 })
  await site.off()
  await page.keyboard.press('Escape')
  await music.click()
  // One that nobody has used yet.
  const last = sheet.locator('.sh-track').last()
  const name = (await last.getAttribute('data-picture')) as string
  await last.click()
  await sheet.getByRole('button', { name: 'Use in Scene 1' }).click()
  await expect(sheet).toContainText(`Scene 1 plays ${name} now.`)
  await page.keyboard.press('Escape')
  await offline()
  await all.getByRole('button', { name: 'Remove All music' }).click()
  await expect(all).toContainText('Needs the internet')
  await page.reload()
  await opened(page)
  await expect(music).toHaveText(new RegExp(name))
  await music.click()
  // The game has its own copy: it can still be heard.
  await sheet.locator(`.sh-track[data-picture="${name}"]`).click()
  await expect(sheet).not.toContainText('could not be fetched')
  await expect(sheet.getByRole('button', { name: 'Stop' })).toBeVisible()
})
