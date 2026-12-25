import { expect, firefox, type Page, test } from '@playwright/test'

/** Fills storage for real, until the browser refuses, then makes room. */
async function fill(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => 't' in window)
  return page.evaluate(async () => {
    const { t } = window
    const id = await t.create()
    const { opened } = t
    if (!opened?.ok) return null
    const noise = () => {
      const bytes = new Uint8Array(4 * 1024 * 1024)
      for (let at = 0; at < bytes.length; at += 65_536)
        crypto.getRandomValues(bytes.subarray(at, at + 65_536))
      return bytes
    }
    const files: string[] = []
    let copy = await t.session().flush()
    let whole = 'Tide'
    for (let i = 0; i < 30 && copy.kind === 'inBrowser'; i++) {
      files.push(await opened.session.addAsset(noise()))
      opened.project = t.using(opened.project, ...files)
      t.title(`${i}`)
      copy = await t.session().flush()
      if (copy.kind === 'inBrowser') whole = `${i}`
    }
    // What is stored is still whole, and the newest work is still here.
    const [stored] = await t.stored(id)
    const held = (await opened.session.assets(opened.project)).missing.length
    return { id, copy, stored, whole, count: files.length, held }
  })
}
const expectFull = (seen: Awaited<ReturnType<typeof fill>>) => {
  expect(seen?.copy).toMatchObject({ kind: 'notStored', why: 'full' })
  expect(seen?.count).toBeGreaterThan(1)
  expect(seen?.stored).toBe(seen?.whole)
  expect(seen?.held).toBe(0)
}

test('Chromium: storage really runs out, and then has room again', async ({ page, browserName, context }) => {
  test.skip(browserName !== 'chromium', 'Uses a Chromium tool to set the limit')
  const devtools = await context.newCDPSession(page)
  const origin = `http://127.0.0.1:${process.env.TEST_PORT ?? 4180}`
  await devtools.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: 20 * 1024 * 1024 })
  const seen = await fill(page)
  expectFull(seen)
  await devtools.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: 200 * 1024 * 1024 })
  const after = await page.evaluate(async (id) => {
    const { t } = window
    const copy = await t.session().flush()
    await t.session().close()
    const again = await t.open(id)
    return { copy, again }
  }, seen?.id as string)
  expect(after).toMatchObject({
    copy: { kind: 'inBrowser' },
    again: { title: `${(seen?.count ?? 0) - 1}`, state: { missing: [] } },
  })
})

test('Firefox: storage really runs out', async ({ browserName, baseURL }) => {
  test.skip(browserName !== 'firefox', 'Uses a Firefox setting to set the limit')
  const browser = await firefox.launch({
    firefoxUserPrefs: { 'dom.quotaManager.temporaryStorage.fixedLimit': 20 * 1024 },
  })
  try {
    const page = await browser.newPage({ baseURL: baseURL as string })
    expectFull(await fill(page))
  } finally {
    await browser.close()
  }
})
