import { begin, benchOf, opened } from './bench.ts'
import { expect, test } from './test.ts'

test('work is there after a reload, and Home tells the truth about it', async ({ page }) => {
  const { drag, field: before } = await begin(page, 'Moth Supper')
  await drag([96, 96], [256, 160])
  // An edge nearby may attract it, so where exactly it lies is for tests/stage.
  const x = await before('X').inputValue()
  expect(Math.abs(Number(x) - 256)).toBeLessThan(4)
  await page.waitForTimeout(1200)
  await page.reload()
  const { click, field } = await benchOf(page)
  await click(256, 160)
  await expect(field('X')).toHaveValue(x)
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await expect(page.getByText('No file yet')).toBeVisible()
  await expect(page.getByText('These are in this browser, which may delete them.')).toBeVisible()
  await expect(page.getByText(/\b(saved|safe)\b/i)).toHaveCount(0)
})

test('Back goes to the scene before, then Home; Forward returns', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: /^Scene:/ }).click()
  await page.getByRole('dialog', { name: 'Scenes' }).getByRole('button', { name: 'From above' }).click()
  await expect(page.getByRole('button', { name: /^Scene: Scene 2/ })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('button', { name: /^Scene: Wardrobe/ })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Start your own' })).toBeVisible()
  await page.goForward()
  await expect(page.getByRole('application', { name: /^Stage/ })).toBeVisible()
})

test('undo goes to where the change was, and names it', async ({ page }) => {
  const { drag, details } = await begin(page, 'Moth Supper')
  await drag([96, 96], [256, 160])
  await page.getByRole('button', { name: /^Scene:/ }).click()
  await page.getByRole('dialog', { name: 'Scenes' }).getByRole('button', { name: 'Isometric' }).click()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(page.getByRole('button', { name: /^Scene: Wardrobe/ })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(details.getByText('Jumper 1', { exact: true })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(page.getByRole('button', { name: 'Undo: move Jumper' })).toBeVisible()
})

test('a file: saved, opened as the same game, and as a copy when they differ', async ({ page }) => {
  // The browser's own picker cannot be worked by a test, so this is the way of the browsers without one.
  await page.addInitScript(() => {
    for (const name of ['showSaveFilePicker', 'showOpenFilePicker']) Reflect.deleteProperty(window, name)
  })
  const { drag } = await begin(page, 'Moth Supper')
  const coming = page.waitForEvent('download')
  await page.keyboard.press('ControlOrMeta+s')
  const file = await coming
  expect(file.suggestedFilename()).toBe('Moth Supper.knock')
  await expect(page.getByText('Sent to your downloads as Moth Supper.knock.')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Downloaded \d\d:\d\d\. Download again$/ })).toBeVisible()
  await drag([96, 96], [256, 160])
  await expect(page.getByRole('button', { name: 'Changed since the download. Download again' })).toBeVisible()
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await page.getByLabel('Knockabout file').setInputFiles(await file.path())
  const question = page.getByRole('dialog', { name: 'You already have Moth Supper here' })
  await question.getByRole('button', { name: 'Open as a copy' }).click()
  const { click, field } = await benchOf(page)
  await click(96, 96)
  await expect(field('X')).toHaveValue('96')
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Open Moth Supper/ })).toHaveCount(2)
})

// What the browser's window for saving can do to us: closed without a file, there without an end, or refused.
for (const [how, words] of [
  ['closed', 'Not saved: no file was written.'],
  ['unseen', 'Not saved yet: your browser should be asking where to put the file.'],
  ['refused', 'Moth Supper.knock could not be written.'],
] as const)
  test(`saving with the browser's window ${how} is said, and downloads are offered instead`, async ({
    page,
    browser,
  }) => {
    await page.addInitScript((kind) => {
      Object.assign(window, {
        showSaveFilePicker: () =>
          kind === 'unseen'
            ? new Promise(() => {})
            : Promise.reject(new DOMException('', kind === 'closed' ? 'AbortError' : 'NotAllowedError')),
      })
    }, how)
    await begin(page, 'Moth Supper')
    await page.getByRole('button', { name: /Save a file$/ }).click()
    await expect(page.getByText(words)).toBeVisible()
    const coming = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Save to downloads instead' }).click()
    const file = await coming
    expect(file.suggestedFilename()).toBe('Moth Supper.knock')
    await expect(page.getByText('Sent to your downloads as Moth Supper.knock.')).toBeVisible()
    await expect(page.getByText(words)).toHaveCount(0)
    // The top bar knows of it, and the next one is a download too. The menu still offers a file.
    const second = page.waitForEvent('download')
    await page.getByRole('button', { name: /^Downloaded .* Download again$/ }).click()
    await second
    await page.getByRole('button', { name: 'Where this game is' }).click()
    const where = page.getByRole('dialog', { name: 'Where this game is' })
    await expect(where).toContainText('Look there whether it has arrived.')
    await where.getByRole('button', { name: 'Save a file' }).click()
    await expect(page.getByText(words)).toBeVisible()
    // It is the whole game, for somebody who has never had it.
    const other = await browser.newContext()
    const there = await other.newPage()
    await there.goto('/')
    await there.getByLabel('Knockabout file').setInputFiles(await file.path())
    await opened(there)
    await there.waitForTimeout(500)
    await expect(there.locator('body')).not.toContainText(/missing|not in this file/)
    await other.close()
  })

test('one click on a name takes all of it, so that typing replaces it', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: /^Project: / }).click()
  const project = page.getByRole('dialog', { name: 'Project' })
  for (const [name, words] of [
    ['Title', 'Pip'],
    ['Made by', 'Someone'],
    ['Made by', 'Another'],
  ] as const) {
    await project.getByRole('textbox', { name, exact: true }).click()
    await page.keyboard.type(words)
    await expect(project.getByRole('textbox', { name, exact: true })).toHaveValue(words)
    await page.keyboard.press('Tab')
  }
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^Scene: / }).click()
  const name = page.getByRole('dialog', { name: 'Scenes' }).getByRole('textbox', { name: 'Name of scene 1' })
  await name.click()
  await page.keyboard.type('Pond')
  await expect(name).toHaveValue('Pond')
})

test('while a game runs, Details says that its Values are those of the start, and moves nothing', async ({
  page,
}) => {
  const { details } = await begin(page, 'Moth Supper')
  const score = details.getByRole('textbox', { name: 'Score', exact: true })
  const before = await score.boundingBox()
  await expect(details.getByRole('heading', { name: 'Values of the game' })).toBeVisible()
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(details.getByRole('heading', { name: 'The game starts with' })).toBeVisible()
  expect(await score.boundingBox()).toEqual(before)
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/starts.png` })
  await page.locator('.play-pane').getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(details.getByRole('heading', { name: 'Values of the game' })).toBeVisible()
})

test('a damaged file changes nothing, and says so', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Knockabout file').setInputFiles({
    ...{ name: 'broken.knock', mimeType: 'application/octet-stream', buffer: Buffer.from('nonsense') },
  })
  await expect(page.getByRole('status').getByText(/not a Knockabout game|damaged/)).toBeVisible()
})

test('open in two tabs: the second only looks, until it asks', async ({ page, context }) => {
  await begin(page, 'Moth Supper')
  await page.waitForTimeout(1200)
  const other = await context.newPage()
  await other.goto(page.url())
  await expect(
    other.getByText('This game is open in another tab, so you can only look at it here.'),
  ).toBeVisible()
  await other.getByRole('button', { name: 'Edit here instead' }).click()
  await expect(other.getByText('open in another tab')).toHaveCount(0)
  await expect(page.getByText('open in another tab')).toBeVisible()
})

test('scenes: added, renamed, moved and deleted, and the last one stays', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: /^Scene:/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Scenes' })
  await expect(sheet.getByRole('button', { name: 'Delete Wardrobe' })).toBeDisabled()
  await sheet.getByRole('button', { name: 'Side-on' }).click()
  await page.getByRole('button', { name: /^Scene:/ }).click()
  await sheet.getByRole('textbox', { name: 'Name of scene 2' }).fill('Attic')
  await sheet.getByRole('textbox', { name: 'Name of scene 2' }).press('Enter')
  await sheet.getByRole('button', { name: 'Start with Attic' }).click()
  await sheet.getByRole('button', { name: 'Move Attic earlier' }).click()
  await expect(sheet.getByRole('textbox', { name: 'Name of scene 1' })).toHaveValue('Attic')
  await sheet.getByRole('button', { name: 'Delete Attic' }).click()
  await expect(sheet.getByRole('listitem')).toHaveCount(1)
  await expect(sheet.getByText('The game starts here')).toBeVisible()
})

test('the layout keeps to its sizes, and to one pane in a narrow window', async ({ page }) => {
  const { floor } = await begin(page, 'Moth Supper')
  expect(await floor.boundingBox()).toMatchObject({ width: 720, height: 394, x: 72, y: 96 })
  await page.getByRole('radio', { name: 'Stage only' }).click()
  await page.getByRole('button', { name: 'Fold', exact: true }).click()
  expect((await floor.boundingBox())?.width).toBe(1208)
  expect((await floor.boundingBox())?.height).toBe(584)
  await page.getByRole('radio', { name: 'Stage and Rulebook' }).click()
  await page.setViewportSize({ width: 900, height: 700 })
  await expect(page.getByRole('region', { name: 'Rulebook' })).toBeHidden()
  await page.getByRole('radio', { name: 'Rulebook only' }).click()
  await expect(page.getByRole('region', { name: 'Rulebook' })).toBeVisible()
  await page.getByRole('radio', { name: 'Stage only' }).click()
  // As at 400% on a screen of 1280.
  await page.setViewportSize({ width: 320, height: 256 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test('the theme follows the system, unless one is chosen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme)
  expect(await theme()).toBe('dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect.poll(theme).toBe('light')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('radio', { name: 'Dark' }).click()
  await page.reload()
  expect(await theme()).toBe('dark')
})

test('in a frame it only offers a tab of its own', async ({ page }) => {
  await page.goto('/')
  const origin = new URL(page.url()).origin
  await page.route('**/framing', (route) =>
    route.fulfill({ contentType: 'text/html', body: `<iframe src="${origin}/"></iframe>` }),
  )
  await page.goto('/framing')
  await expect(
    page.frameLocator('iframe').getByRole('link', { name: 'Open Knockabout in its own tab' }),
  ).toBeVisible()
})

test('every way to start opens a good game, and the console stays clean', async ({ page }) => {
  const console: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') console.push(message.text())
  })
  page.on('pageerror', (error) => console.push(error.message))
  for (const start of ['Empty', 'Side-on', 'From above', 'Isometric'] as const) {
    await begin(page, start)
    await page.waitForTimeout(300)
    await expect(page.getByText(/repaired|damaged|could not/)).toHaveCount(0)
  }
  expect(console).toEqual([])
})

test('undo goes back to another scene, when the change was there', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: /^Scene:/ }).click()
  await page.getByRole('dialog', { name: 'Scenes' }).getByRole('button', { name: 'From above' }).click()
  await expect(page.getByRole('button', { name: /^Scene: Scene 2/ })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('button', { name: /^Scene: Wardrobe/ })).toBeVisible()
  const { drag, undoes } = await benchOf(page)
  await drag([96, 96], [256, 160])
  await undoes('move Jumper')
  await page.goForward()
  await expect(page.getByRole('button', { name: /^Scene: Scene 2/ })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(page.getByRole('button', { name: /^Scene: Wardrobe/ })).toBeVisible()
})
