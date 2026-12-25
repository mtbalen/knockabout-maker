// Play in the whole editor, with the real Stage and Rulebook: the proof of the first usable maker.
import { expect, type Page, test } from '@playwright/test'
import { begin } from '../shell/bench.ts'

const phase = (page: Page, name: string) => page.locator('.play-pane').getByRole('heading', { name })
const score = (page: Page) => page.locator('[data-value] .mono').first()
/** The Rulebook's row for the rule with this number. */
const row = (page: Page, number: number) =>
  page.locator('.rb-rule').filter({ has: page.locator('.rb-number', { hasText: new RegExp(`^${number}$`) }) })
/** What the browser keeps of the project, as it lies in the store. */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const out: string[] = []
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((done, failed) => {
        const request = indexedDB.open(name as string)
        request.onsuccess = () => done(request.result)
        request.onerror = failed
      })
      if (db.objectStoreNames.contains('documents')) {
        const all = await new Promise<Record<string, unknown>[]>((done) => {
          const request = db.transaction('documents').objectStore('documents').getAll()
          request.onsuccess = () => done(request.result)
        })
        out.push(
          JSON.stringify(all, (_, value) =>
            ArrayBuffer.isView(value) ? [...new Uint8Array(value.buffer)] : value,
          ),
        )
      }
      db.close()
    }
    return out
  })

test('Moth Supper: Play, fly, eat a jumper, see the rule light up, Stop, and nothing has changed', async ({
  page,
  browserName,
}) => {
  const errors: string[] = []
  page.on('pageerror', ({ message }) => errors.push(message))
  const { floor, at } = await begin(page, 'Moth Supper')
  // A selection and a zoom, to be put back.
  const jumper = await at(100, 130)
  await page.mouse.click(jumper.x, jumper.y)
  await page
    .getByRole('button', { name: /Zoom in/i })
    .first()
    .click()
  await page.waitForTimeout(1500)
  const details = await page.getByRole('region', { name: 'Details' }).innerText()
  const zoom = await page.getByText(/^\d+%$/).innerText()
  const before = await kept(page)
  expect(before.join().length).toBeGreaterThan(1000)

  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(phase(page, 'Playing')).toBeVisible()
  // Real keys, and nobody clicked in the game.
  await page.keyboard.down('ArrowRight')
  await page.keyboard.down('ArrowUp')
  // It is lit for half a second, so look at every picture of the page. A slow computer flies slowly.
  await row(page, 1).evaluate(
    (rule) =>
      new Promise<void>((done) => {
        const look = () => (rule.classList.contains('lit') ? done() : requestAnimationFrame(look))
        look()
      }),
  )
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${browserName}-rule-lit.png` })
  await page.keyboard.up('ArrowUp')
  await page.keyboard.up('ArrowRight')
  await expect(score(page)).toHaveText(/^[1-9]0$/)
  // It was an event, not a state: the light goes out.
  await expect(row(page, 1)).not.toHaveClass(/\blit\b/)

  await page.keyboard.press('Control+Enter')
  await expect(floor).toBeVisible()
  await expect(page.locator('iframe')).toHaveCount(0)
  expect(await page.getByText(/^\d+%$/).innerText()).toBe(zoom)
  expect(await page.getByRole('region', { name: 'Details' }).innerText()).toBe(details)
  await page.waitForTimeout(1500)
  expect(await kept(page)).toEqual(before)
  expect(errors).toEqual([])
})
test('a rule that did not fire says why', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', ({ message }) => errors.push(message))
  await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(phase(page, 'Playing')).toBeVisible()
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(phase(page, 'Paused')).toBeVisible()
  await row(page, 3).locator('.rb-number').focus()
  await expect(row(page, 3).locator('.rb-why-not')).toHaveText(/Did not run|Not yet/)
  expect(errors).toEqual([])
})
test('pictures stand still when Play starts', async ({ page }) => {
  const { at } = await begin(page, 'Moth Supper')
  const corner = await at(0, 0)
  const far = await at(640, 360)
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(phase(page, 'Playing')).toBeVisible()
  const box = await page.locator('iframe').boundingBox()
  if (!box) throw new Error('There is no game')
  expect(Math.abs(box.x - corner.x)).toBeLessThan(1)
  expect(Math.abs(box.y - corner.y)).toBeLessThan(1)
  expect(Math.abs(box.x + box.width - far.x)).toBeLessThan(1)
  expect(Math.abs(box.y + box.height - far.y)).toBeLessThan(1)
})

// How many Copies each begins with: the Crab, and from the side the four pictures of the meadow behind it.
for (const [start, background, copies] of [
  ['From above', null, 1],
  ['Isometric', '#f4f0e6', 1],
  ['Side-on', '#10131f', 5],
] as const)
  test(`${start}: from Play to the game's first picture there is never a black frame`, async ({
    page,
    browserName,
  }) => {
    const { details } = await begin(page, start)
    if (background) {
      await page.keyboard.press('Escape')
      await details.getByRole('textbox', { name: 'Background, as a code' }).fill(background)
      await details.getByRole('textbox', { name: 'Background, as a code' }).press('Enter')
    }
    // Slowed down, the game takes longer from its start to its first picture. Only Chromium can do that.
    if (browserName === 'chromium') {
      const tools = await page.context().newCDPSession(page)
      await tools.send('Emulation.setCPUThrottlingRate', { rate: 8 })
    }
    // Every picture that the browser shows from now on: is the still there, what is on it, and does the game run?
    await page.evaluate(() => {
      type Seen = {
        still: boolean
        over: boolean
        dark: number
        phase: string
        copies: string
        picture: number[]
      }
      const seen: Seen[] = []
      Object.assign(window, { seen })
      const look = () => {
        const pane = document.querySelector('.play-pane')
        const still = pane?.querySelector<HTMLElement>('.play-still')
        const canvas = still?.querySelector('canvas')
        let dark = -1
        let picture: number[] = []
        let over = false
        if (canvas) {
          const small = document.createElement('canvas')
          Object.assign(small, { width: 32, height: 18 })
          const pen = small.getContext('2d')
          pen?.drawImage(canvas, 0, 0, 32, 18)
          const { data } = pen?.getImageData(0, 0, 32, 18) ?? { data: [] }
          dark = 0
          picture = [...data]
          for (let i = 0; i < data.length; i += 4)
            if ((data[i] ?? 0) + (data[i + 1] ?? 0) + (data[i + 2] ?? 0) < 12 || data[i + 3] !== 255) dark++
        }
        if (still) {
          // It lets clicks through, so for a moment it does not.
          const { left, top, width, height } = still.getBoundingClientRect()
          still.style.pointerEvents = 'auto'
          over = still.contains(document.elementFromPoint(left + width / 2, top + height / 2))
          still.style.pointerEvents = ''
        }
        if (pane)
          seen.push({
            ...{
              still: Boolean(still),
              over,
              dark,
              picture,
              phase: pane.querySelector('h2')?.textContent ?? '',
            },
            copies: pane.querySelector('.play-figures')?.textContent ?? '',
          })
        requestAnimationFrame(look)
      }
      look()
    })
    await page.getByRole('button', { name: /^Play/ }).click()
    await expect(phase(page, 'Playing')).toBeVisible()
    await expect(page.locator('.play-still')).toHaveCount(0)
    // One or two pictures more, so that the first one without it is among them.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    const seen = await page.evaluate(
      () =>
        (
          window as unknown as {
            seen: {
              still: boolean
              over: boolean
              dark: number
              phase: string
              copies: string
              picture: number[]
            }[]
          }
        ).seen,
    )
    const [first] = seen
    expect(first).toMatchObject({ still: true, dark: 0, phase: 'Starting' })
    expect(seen.every(({ still, over }) => over === still)).toBe(true)
    // It is there until the game has something to show, and never comes back.
    const last = seen.findLastIndex(({ still }) => still)
    expect(seen.slice(0, last + 1).every(({ still, dark }) => still && dark === 0)).toBe(true)
    expect(seen.slice(0, last + 1).at(-1)?.phase).toBe('Playing')
    // By then the game has told of its first step.
    expect(seen[last + 1]?.copies).toMatch(new RegExp(`Copies ${copies}$`))
    // And it shows the same as the game does: these Crabs stand still.
    const game = await page.locator('.play-pane iframe').screenshot()
    const apart = await page.evaluate(
      async ([url, still]) => {
        const image = await createImageBitmap(await (await fetch(url as string)).blob())
        const small = document.createElement('canvas')
        Object.assign(small, { width: 32, height: 18 })
        const pen = small.getContext('2d')
        pen?.drawImage(image, 0, 0, 32, 18)
        const data = pen?.getImageData(0, 0, 32, 18).data ?? []
        return (
          Array.from(data).reduce((sum, n, i) => sum + Math.abs(n - ((still as number[])[i] ?? 0)), 0) /
          data.length
        )
      },
      [`data:image/png;base64,${game.toString('base64')}`, first?.picture ?? []] as const,
    )
    expect(apart).toBeLessThan(12)
  })
