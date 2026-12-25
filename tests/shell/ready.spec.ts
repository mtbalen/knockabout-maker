// What comes with a ready-made picture besides the picture, and the finished games on Home.
import { begin, opened } from './bench.ts'
import { expect, type Page, test } from './test.ts'

/** Takes back the last step, which must be this one. */
const takeBack = async (page: Page, words: string) => {
  await expect(page.getByRole('button', { name: `Undo: ${words}` })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+z')
}
const add = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('dialog', { name: 'New Thing' }).getByRole('button', { name, exact: true }).click()
}

test('someone who walks brings the walking pictures and two rules, in one step', async ({ page }) => {
  const { click } = await begin(page, 'Empty')
  await add(page, 'Fisher')
  await expect(page.getByText('Two rules show when Fisher walks.')).toBeVisible()
  const rules = page.locator('.rb-rule')
  const section = page.locator('.rb-section').getByRole('button', { name: /^Fisher walks/ })
  const first = page.getByRole('button', { name: 'Write a rule of your own' })
  // Folded, and nobody has written a rule yet.
  await expect(section).toHaveAttribute('aria-expanded', 'false')
  await expect(rules).toHaveCount(0)
  await expect(first).toBeVisible()
  await expect(page.getByText('The rules above came with Fisher, and show the walking.')).toBeVisible()
  await click(200, 150)
  await expect(page.getByRole('button', { name: 'Undo: place Fisher' })).toBeVisible()
  await section.click()
  await expect(page.getByText(/These two rules came with the walk of Fisher/)).toBeVisible()
  await expect(first).toHaveCount(0)
  await expect(rules).toHaveCount(2)
  await expect(rules.nth(0)).toContainText('Fisher')
  await expect(rules.nth(0)).toContainText('Walk')
  await expect(page.locator('.rb-warning')).toHaveCount(0)
  await takeBack(page, 'place Fisher')
  await takeBack(page, 'add Fisher')
  await expect(rules).toHaveCount(0)
})

test('with three who walk the first rule still has room, goes to the end, and a Thing takes its walk along', async ({
  page,
}) => {
  await begin(page, 'Empty')
  for (const name of ['Knight', 'Slime', 'Dragon']) await add(page, name)
  const sections = page.locator('.rb-section')
  const first = page.getByRole('button', { name: 'Write a rule of your own' })
  await expect(sections).toHaveCount(3)
  await expect(page.locator('.rb-rule')).toHaveCount(0)
  await expect(first).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  // Somebody looks into the last one, and folds it again.
  const last = sections.getByRole('button', { name: /^Dragon walks/ })
  await last.click()
  await expect(first).toHaveCount(0)
  await last.click()
  await first.click()
  // Below the three, in none of them, and they stay folded.
  await expect(page.locator('.rb-rule')).toHaveCount(1)
  await expect(first).toHaveCount(0)
  await expect(page.locator('.rb-section h3 [aria-expanded="false"]')).toHaveCount(3)
  await page.keyboard.type('scene starts')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(page.locator('.rb-rule')).toHaveCount(1)
  await page
    .getByRole('navigation', { name: 'Things' })
    .getByRole('button', { name: 'Slime', exact: true })
    .first()
    .click()
  await page.keyboard.press('Delete')
  await expect(sections).toHaveCount(2)
  await expect(page.getByText('Slime is deleted.', { exact: true }).first()).toBeVisible()
})

test('a picture is found by another word for it, and a door can be opened by a rule', async ({ page }) => {
  await begin(page, 'Empty')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  const panel = page.getByRole('dialog', { name: 'New Thing' })
  const find = panel.getByRole('searchbox', { name: 'Find a picture' })
  await find.fill('gate')
  await expect(panel.getByText('1 found.')).toBeAttached()
  await find.press('Enter')
  await expect(page.getByRole('button', { name: 'Undo: add Door' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '+ Rule' }).click()
  await page.keyboard.type('scene starts')
  await page.keyboard.press('Enter')
  await page.keyboard.type('open the door')
  await expect(page.getByRole('option').first()).toContainText('show Open on Door')
})

test('by keys alone: from the search down into the pictures, about in them, and Enter takes one', async ({
  page,
}) => {
  await begin(page, 'Empty')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  const panel = page.getByRole('dialog', { name: 'New Thing' })
  const find = panel.getByRole('searchbox', { name: 'Find a picture' })
  const at = (name: string) => expect(panel.getByRole('button', { name, exact: true })).toBeFocused()
  await find.focus()
  await page.keyboard.press('ArrowDown')
  await at('Moth')
  await page.keyboard.press('ArrowRight')
  await at('Crab')
  // Two full rows, and one of a single picture, which is the nearest there is. Then the next group.
  for (const name of ['Fish', 'Bee', 'Mothball']) {
    await page.keyboard.press('ArrowDown')
    await at(name)
  }
  await expect(panel.getByRole('button', { name: 'Mothball' })).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('ArrowLeft')
  await at('Bee')
  await page.keyboard.press('ArrowUp')
  await at('Gull')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await expect(find).toBeFocused()
  // In the words that are typed, the arrows belong to the words.
  await page.keyboard.type('pace')
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft')
  await page.keyboard.type('s')
  await expect(find).toHaveValue('space')
  await expect(panel.locator('[data-picture]')).toHaveText([
    ...['Robot', 'Rocket', 'Saucer', 'Meteor', 'Pebble', 'Planet', 'Laser'],
  ])
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await at('Rocket')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Undo: add Rocket' })).toBeVisible()
})

test('everyday words find what they mean', async ({ page }) => {
  await begin(page, 'Empty')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  const panel = page.getByRole('dialog', { name: 'New Thing' })
  for (const [words, names] of [
    ['monster', ['Mothball', 'Dragon', 'Slime', 'Bat', 'Spider']],
    ['treasure', ['Coin', 'Gem', 'Scroll', 'Chest']],
    ['platform', ['Stone', 'Grass', 'Bridge']],
    ['ufo', ['Saucer']],
  ] as const) {
    await panel.getByRole('searchbox', { name: 'Find a picture' }).fill(words)
    await expect(panel.locator('[data-picture]')).toHaveText([...names])
  }
})

test('a block stops those who walk as soon as it is placed', async ({ page }) => {
  const { click, details } = await begin(page, 'Empty')
  await add(page, 'Stone')
  await click(200, 150)
  await expect(page.getByRole('button', { name: 'Undo: place Stone' })).toBeVisible()
  await expect(details.getByText('Solid', { exact: true }).first()).toBeVisible()
  await takeBack(page, 'place Stone')
  await takeBack(page, 'add Stone')
})

test('a coin has four frames, and touches with one of them, not with all four in a row', async ({ page }) => {
  const { click, details } = await begin(page, 'Empty')
  await add(page, 'Coin')
  await click(200, 150)
  await expect(page.getByRole('button', { name: 'Undo: place Coin' })).toBeVisible()
  await details.getByRole('button', { name: 'Change the picture' }).click()
  await expect(page.getByRole('button', { name: 'Frame 1 of 4' })).toBeVisible()
  await page.getByRole('radio', { name: 'Shape' }).click()
  const shape = await page.getByRole('button', { name: 'The shape it touches with' }).boundingBox()
  expect(shape?.width).toBeGreaterThan(20)
  expect((shape?.width ?? 0) / (shape?.height ?? 1)).toBeCloseTo(1, 0)
  expect(shape?.width).toBeLessThan((shape?.height ?? 0) * 1.2)
})

test('no line of a ready-made picture is cut off at its edge', async ({ page }) => {
  await begin(page, 'Empty')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  const pictures = page.getByRole('dialog', { name: 'New Thing' }).locator('[data-picture]')
  await expect(pictures).toHaveCount(74)
  const cut = await pictures.evaluateAll(async (all) => {
    const found: (string | null)[] = []
    for (const each of all) {
      const image = each.querySelector('img') as HTMLImageElement
      await image.decode()
      const [w, h] = [image.naturalWidth, image.naturalHeight]
      const canvas = new OffscreenCanvas(w, h)
      const pen = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D
      pen.drawImage(image, 0, 0)
      const edges = [pen.getImageData(0, 0, w, 1), pen.getImageData(0, h - 1, w, 1)]
      edges.push(pen.getImageData(0, 0, 1, h), pen.getImageData(w - 1, 0, 1, h))
      const isCut = edges.some(({ data }) => data.some((part, i) => i % 4 === 3 && part > 40))
      if (isCut) found.push(each.getAttribute('data-picture'))
    }
    return found
  })
  // The wing tips of our first Moth just touch it. Moth Supper is made with that drawing, so it stays.
  // The last four fill their square, or go on into the next one.
  expect(cut).toEqual(['Moth', 'Stone', 'Grass', 'Bridge', 'Spikes'])
})

const card = (page: Page) => page.locator('.sample').filter({ hasText: 'Small Supper' })
test('a finished game says how large it is and whose, and is fetched only when it is chosen', async ({
  page,
}) => {
  const asked: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('.knock')) asked.push(request.url())
  })
  await page.goto('/')
  await expect(card(page)).toContainText(/\d+ rules?, 1\sMB/)
  await expect(card(page)).toContainText('With work by Ada Painter')
  expect(asked).toEqual([])
  await page.getByRole('button', { name: 'Open the sample Small Supper' }).click()
  await opened(page)
  expect(asked).toHaveLength(1)
  await expect(page.getByRole('application', { name: /^Stage/ })).toBeVisible()
  // A copy, so a second one has a name of its own.
  await page.getByRole('button', { name: 'Home' }).click()
  await page.getByRole('button', { name: 'Open the sample Small Supper' }).click()
  await opened(page)
  await page.getByRole('button', { name: 'Home' }).click()
  await expect(page.getByRole('button', { name: 'Open Small Supper 2' })).toBeVisible()
})

test('while it is on its way nothing moves, it can be stopped, and what fails is said', async ({ page }) => {
  let answer = () => {}
  await page.route('**/*.knock', async (route) => {
    await new Promise<void>((done) => {
      answer = done
    })
    await route.abort().catch(() => {})
  })
  await page.goto('/')
  const open = page.getByRole('button', { name: 'Open the sample Small Supper' })
  // Far down on Home: the focus brings it into view, and from then on it stays where it is.
  await open.focus()
  await expect(card(page)).toBeInViewport()
  const before = await card(page).boundingBox()
  await page.keyboard.press('Enter')
  const stop = page.getByRole('button', { name: 'Stop fetching Small Supper' })
  await expect(stop).toBeFocused()
  await expect(card(page).getByRole('status')).toHaveText('On its way: 1 MB…')
  expect(await card(page).boundingBox()).toEqual(before)
  await page.keyboard.press('Enter')
  await expect(open).toBeFocused()
  await expect(page.getByText('could not be opened')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(stop).toBeVisible()
  answer()
  await expect(page.getByText('Small Supper could not be opened. Are you offline? Try again.')).toBeVisible()
  await expect(open).toBeVisible()
})
