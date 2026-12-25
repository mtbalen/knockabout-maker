// "Make your first game", the whole of it: by mouse, by keys alone, by skipping, and what happens around it.

import { type Bench, begin, benchOf, colourAt, near, opened, said } from './bench.ts'
import { standStill } from './clock.ts'
import { expect, type Locator, type Page, test } from './test.ts'

const card = (page: Page) => page.getByRole('region', { name: 'First lesson' })
const step = (page: Page, words: string) =>
  expect(card(page).getByRole('heading', { name: words, exact: true })).toBeVisible()
const shot = (page: Page, name: string) =>
  process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined
const rules = (page: Page) => page.getByRole('region', { name: 'Rulebook' })
async function lesson(page: Page): Promise<Bench> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Make your first game', exact: true }).click()
  const bench = await benchOf(page)
  await step(page, '1 of 6')
  return bench
}
async function pick(page: Page, name: string) {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('dialog', { name: 'New Thing' }).getByRole('button', { name, exact: true }).click()
}
const undo = (page: Page) => page.keyboard.press('ControlOrMeta+z')
/** Of the last step nothing can be done for anybody, so there it is skipped. */
const skip = (page: Page) =>
  card(page)
    .getByRole('button', { name: /^(Do it for me|Skip this)$/ })
    .click()

test('naming your own drawing: one click on its name, then typing', async ({ page }) => {
  await lesson(page)
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('dialog', { name: 'New Thing' }).getByRole('button', { name: /^Draw/ }).first().click()
  const name = page.getByRole('region', { name: /^Drawing of/ }).getByRole('textbox', { name: 'Name' })
  await name.click()
  await page.keyboard.type('Pip')
  await expect(name).toHaveValue('Pip')
})

test('the whole lesson by mouse, with the words of the card', async ({ page }) => {
  const { click, details } = await lesson(page)
  await expect(card(page)).toContainText('Draw somebody, or take one of ours.')
  await pick(page, 'Crab')
  await click(200, 180)
  await step(page, '2 of 6')
  await details.getByRole('button', { name: 'Walks with the arrow keys' }).click()
  await step(page, '3 of 6')
  await expect(card(page)).toContainText('Give Crab something to catch.')
  await pick(page, 'Star')
  await click(300, 180)
  await step(page, '4 of 6')
  const typed = await card(page).locator('b').allTextContents()
  expect(typed).toEqual(['+ Rule', 'crab touches star', 'remove star'])
  await rules(page).getByRole('button', { name: '+ Rule', exact: true }).click()
  for (const words of typed.slice(1)) {
    await page.keyboard.type(words)
    await page.keyboard.press('Enter')
  }
  await expect(rules(page).locator('.rb-rule')).toContainText(/Crab.*touches.*Star.*remove.*Star/s)
  await step(page, '5 of 6')
  await page.keyboard.type('play sound')
  await page.keyboard.press('Enter')
  await page.locator('.so-option', { hasText: 'Pick up' }).first().dblclick()
  await step(page, '6 of 6')
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(page.locator('.play-pane')).toContainText(/0:0[1-9]|0:00\.[5-9]/, { timeout: 20_000 })
  await expect(card(page)).toContainText('Take Crab to Star with the arrow keys.')
  await page.keyboard.down('ArrowRight')
  await expect(card(page)).toContainText('That is a game, and it is yours.', { timeout: 15_000 })
  await page.keyboard.up('ArrowRight')
  await expect(card(page).getByRole('button')).toHaveText([
    ...['', '', 'Add a score', 'Make it possible to lose', 'Share it', 'Start your own game'],
  ])
  await card(page).getByRole('button', { name: 'Make it possible to lose' }).click()
  await expect(card(page)).toContainText('lose a life')
  await card(page).getByRole('button', { name: 'Share it' }).click()
  await expect(page.getByRole('dialog', { name: 'Share' })).toBeVisible()
})

test('a game of your own afterwards: the same Crab, no Star, no rules, and the lesson is kept', async ({
  page,
}) => {
  await lesson(page)
  for (const n of [1, 2, 3, 4, 5, 6]) {
    await step(page, `${n} of 6`)
    await skip(page)
  }
  await expect(card(page)).toContainText('What next?')
  await shot(page, 'lesson-end')
  await card(page).getByRole('button', { name: 'Start your own game' }).click()
  await opened(page)
  await expect(page.locator('.floating')).toContainText(
    'only Crab is here, and no rules. Choose its ground in Details.',
  )
  await expect(card(page)).toHaveCount(0)
  await expect(page.locator('[data-thing]')).toHaveText(['Crab'])
  await expect(rules(page).locator('.rb-rule')).toHaveCount(0)
  await shot(page, 'own-game')
  await page.locator('[data-thing]').click()
  await expect(page.getByRole('region', { name: 'Details' })).toContainText('1 Crab in 1 scene.')
  await expect(page.getByRole('region', { name: 'Details' })).toContainText('Top-down Mover')
  // The game of the lesson was closed properly: it opens again, and can be edited.
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await expect(page.getByText('My own game')).toBeVisible()
  await page.getByRole('button', { name: 'Open My first game' }).click()
  await opened(page)
  await expect(page.locator('[data-thing]')).toHaveText(['Crab', 'Star'])
  await expect(page.getByRole('button', { name: 'New', exact: true })).toBeEnabled()
  await expect(page.getByText(/another tab|Edit here/)).toHaveCount(0)
})

/** For each game in the browser: the files that its newest document uses, and which of them are not there or are not whole. */
const filesInStore = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((done) => {
      const asked = indexedDB.open('knockabout')
      asked.onsuccess = () => done(asked.result)
    })
    const all = <T>(store: string) =>
      new Promise<T[]>((done) => {
        const asked = db.transaction(store).objectStore(store).getAll()
        asked.onsuccess = () => done(asked.result as T[])
      })
    const documents = (await all<{ slot: unknown; text: string }>('documents')).filter(
      ({ slot }) => slot !== 'leaving',
    )
    const assets = await all<{ sha256: string; bytes: Uint8Array<ArrayBuffer> }>('assets')
    db.close()
    const whole = new Set<string>()
    for (const { sha256, bytes } of assets) {
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
      if ([...hash].map((each) => each.toString(16).padStart(2, '0')).join('') === sha256) whole.add(sha256)
    }
    return documents.map(({ text }) => {
      const { title, assets: used } = JSON.parse(text) as { title: string; assets: { file: string }[] }
      const files = used.map(({ file }) => file.replace(/^assets\/|\.\w+$/g, ''))
      return { title, files: files.length, lost: files.filter((file) => !whole.has(file)) }
    })
  })

test('a game of your own keeps its pictures, also when the lesson is deleted and the browser starts again', async ({
  page,
}) => {
  await lesson(page)
  for (const n of [1, 2, 3, 4, 5, 6]) {
    await step(page, `${n} of 6`)
    await skip(page)
  }
  await card(page).getByRole('button', { name: 'Start your own game' }).click()
  await opened(page)
  await expect(page.locator('.floating')).toContainText('only Crab is here')
  await expect(page.getByText(/missing/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await page.getByRole('button', { name: 'Menu of My first game' }).click()
  await page.getByRole('menuitem', { name: 'Delete…' }).click()
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: /^Delete/ })
    .click()
  await expect(page.getByRole('button', { name: 'Open My first game' })).toHaveCount(0)
  // Twice, because files that nobody uses are cleared away when no game is open.
  for (let n = 0; n < 2; n++) {
    await page.reload()
    await page.getByRole('button', { name: 'Open My own game' }).click()
    const { at } = await benchOf(page)
    await expect(page.getByText(/missing/)).toHaveCount(0)
    const [crab, grass] = [await at(328, 180), await at(104, 105)]
    await expect.poll(async () => (await colourAt(page, crab))[0]).toBeGreaterThan(200)
    await near(page, grass, [121, 179, 90])
    await page.getByRole('button', { name: 'Home', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Open My own game' })).toBeVisible()
  }
  const kept = await filesInStore(page)
  expect(kept.length).toBeGreaterThan(0)
  // The Crab and the ground.
  for (const each of kept) expect(each).toEqual({ title: 'My own game', files: 2, lost: [] })
})

test('skipping does each step as one Undo step, and Undo goes back', async ({ page }) => {
  await lesson(page)
  const done = ['place Crab', 'let Crab walk', 'place Star', 'add a rule', 'play the sound Pick up']
  for (const [i, words] of done.entries()) {
    await step(page, `${i + 1} of 6`)
    await skip(page)
    await expect(page.getByRole('button', { name: `Undo: ${words}` })).toBeVisible()
  }
  await step(page, '6 of 6')
  await expect(rules(page).locator('.rb-rule')).toContainText(/Crab.*touches.*Star.*remove.*Star.*Pick up/s)
  await undo(page)
  await step(page, '5 of 6')
  await undo(page)
  await step(page, '4 of 6')
  await undo(page)
  await step(page, '3 of 6')
  // What was skipped can be played.
  for (const n of [3, 4, 5]) {
    await step(page, `${n} of 6`)
    await skip(page)
  }
  await step(page, '6 of 6')
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(page.locator('.play-pane')).toContainText(/0:0[1-9]|0:00\.[5-9]/, { timeout: 20_000 })
  await page.keyboard.down('ArrowRight')
  await expect(card(page)).toContainText('That is a game', { timeout: 15_000 })
  await page.keyboard.up('ArrowRight')
})

test('the keys alone, and "Show me" leads to each control', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Make your first game', exact: true }).focus()
  await page.keyboard.press('Enter')
  await opened(page)
  await expect(said(page)).toContainText('Lesson, 1 of 6.')
  const showMe = async () => {
    await card(page).getByRole('button', { name: 'Show me' }).focus()
    await page.keyboard.press('Enter')
  }
  await showMe()
  const crab = page
    .getByRole('dialog', { name: 'New Thing' })
    .getByRole('button', { name: 'Crab', exact: true })
  await crab.focus()
  await page.keyboard.press('Enter')
  await expect(card(page)).toContainText('Click the Stage where Crab should be.')
  await showMe()
  await expect(page.getByRole('application', { name: /^Stage/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await step(page, '2 of 6')
  await expect(said(page)).toContainText('Lesson, 2 of 6. Click Crab.')
  await showMe()
  await expect(page.getByRole('button', { name: 'Walks with the arrow keys' })).toBeFocused()
  await page.keyboard.press('Enter')
  await step(page, '3 of 6')
  await showMe()
  await page
    .getByRole('dialog', { name: 'New Thing' })
    .getByRole('button', { name: 'Star', exact: true })
    .focus()
  await page.keyboard.press('Enter')
  await page.getByRole('application', { name: /^Stage/ }).focus()
  for (const _ of 'four') await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await step(page, '4 of 6')
  await showMe()
  await expect(rules(page).getByRole('button', { name: '+ Rule', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.type('crab touches star')
  await page.keyboard.press('Enter')
  await page.keyboard.type('remove star')
  await page.keyboard.press('Enter')
  await step(page, '5 of 6')
  // Closed again, so the way leads over the rule itself.
  const open = rules(page).getByRole('button', { name: '+ then' })
  await expect(async () => {
    await page.keyboard.press('Escape')
    await expect(page.locator('.rb-field')).toBeHidden({ timeout: 300 })
    await expect(open).toBeHidden({ timeout: 300 })
  }).toPass()
  await showMe()
  await expect(rules(page).locator('[data-focus^="row:"]')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(open).toBeVisible()
  await showMe()
  await expect(open).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.type('play sound')
  await page.keyboard.press('Enter')
  await page.keyboard.type('pick up')
  await page.keyboard.press('Enter')
  await step(page, '6 of 6')
  await page.keyboard.press('Escape')
  await showMe()
  await expect(page.getByRole('button', { name: /^Play/ })).toBeFocused()
})

test('it never takes the focus, and whoever leaves can come back to the same step', async ({ page }) => {
  await lesson(page)
  await skip(page)
  await page.getByRole('searchbox', { name: 'Find a rule' }).focus()
  await step(page, '2 of 6')
  await expect(page.getByRole('searchbox', { name: 'Find a rule' })).toBeFocused()
  await card(page).getByRole('button', { name: 'Leave the lesson' }).click()
  await expect(card(page)).toBeHidden()
  await expect(page.locator('[data-lesson]')).toHaveCount(0)
  await page.getByRole('button', { name: /^Find/ }).click()
  await page.keyboard.type('first lesson')
  await page.getByRole('menuitem', { name: /go on with it/ }).click()
  await step(page, '2 of 6')
})

test('from another game, Find begins it in a new one; Home then has a small line for it', async ({
  page,
}) => {
  await begin(page, 'Side-on')
  const before = page.url()
  await page.getByRole('button', { name: /^Find/ }).click()
  await page.keyboard.type('first lesson')
  await page.getByRole('menuitem', { name: /make your first game/ }).click()
  await step(page, '1 of 6')
  expect(page.url()).not.toBe(before)
  await page.getByRole('button', { name: 'Home' }).click()
  await expect(page.getByRole('button', { name: 'Open My first game' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open Side-on game' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Make your first game', exact: true })).toBeHidden()
  // It is not finished, so the same game goes on.
  await page.getByRole('button', { name: 'Go on with it' }).click()
  await step(page, '1 of 6')
  await page.getByRole('button', { name: 'Home' }).click()
  await expect(page.getByRole('button', { name: /^Open My first game/ })).toHaveCount(1)
})

test('it survives a reload and closing, folded or not, and is left only on purpose', async ({
  page,
  context,
}) => {
  await lesson(page)
  await skip(page)
  await step(page, '2 of 6')
  await page.reload()
  await step(page, '2 of 6')
  await card(page).getByRole('button', { name: 'Fold the lesson' }).click()
  await expect(card(page).getByRole('button', { name: 'Do it for me' })).toBeHidden()
  await page.reload()
  await step(page, '2 of 6')
  await expect(card(page).getByRole('button', { name: 'Do it for me' })).toBeHidden()
  // Another tab, as on another day.
  await page.getByRole('button', { name: 'Home' }).click()
  await expect(page.getByRole('heading', { name: 'Carry on' })).toBeVisible()
  const later = await context.newPage()
  await page.close()
  await later.goto('/')
  await later.getByRole('button', { name: 'Go on with it' }).click()
  await opened(later)
  await step(later, '2 of 6')
  await expect(card(later).getByRole('button', { name: 'Do it for me' })).toBeVisible()
  await card(later).getByRole('button', { name: 'Leave the lesson' }).click()
  await later.reload()
  await opened(later)
  await expect(card(later)).toBeHidden()
})

test('it points at what is meant, faintly, and once more strongly if nothing happens', async ({ page }) => {
  await page.clock.install()
  const now = () => page.evaluate(() => Date.now())
  const before = await now()
  await lesson(page)
  const meant = page.locator('[data-lesson]')
  await expect(meant).toHaveText(/New/)
  await expect(meant).toHaveAttribute('data-lesson', 'faint')
  // From here the time stands still, except where the test moves it. What a slow computer has used up counts.
  await standStill(page)
  const used = (await now()) - before
  await page.clock.runFor(24_000 - used)
  await expect(meant).toHaveAttribute('data-lesson', 'faint')
  await page.clock.runFor(used + 2000)
  await expect(meant).toHaveAttribute('data-lesson', 'strong')
})

test('the card covers no control of any pane, in the usual window', async ({ page }) => {
  await lesson(page)
  const covered = () =>
    page.evaluate(() => {
      const own = document.querySelector('.lesson')
      const box = own?.getBoundingClientRect()
      if (!own || !box) return ['no card']
      return [...document.querySelectorAll('button, input')].flatMap((each) => {
        const at = each.getBoundingClientRect()
        const meets =
          at.width > 1 &&
          at.left < box.right &&
          at.right > box.left &&
          at.top < box.bottom &&
          at.bottom > box.top
        return meets && !own.contains(each) ? [each.textContent || each.getAttribute('aria-label')] : []
      })
    })
  for (let n = 1; n < 6; n++) {
    await step(page, `${n} of 6`)
    expect(await covered()).toEqual([])
    await skip(page)
  }
  await step(page, '6 of 6')
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(page.locator('.play-pane')).toContainText(/0:0[1-9]|0:00\.[5-9]/, { timeout: 20_000 })
  expect(await covered()).toEqual([])
  const box = async (what: Locator) =>
    (await what.boundingBox()) as NonNullable<Awaited<ReturnType<Locator['boundingBox']>>>
  const game = page.locator('.play-home')
  const whole = await box(game)
  for (const how of ['open', 'folded', 'with Details folded', 'unfolded beside it']) {
    if (how === 'folded') await card(page).getByRole('button', { name: 'Fold the lesson' }).click()
    if (how === 'with Details folded') await page.getByRole('button', { name: 'Fold', exact: true }).click()
    if (how === 'unfolded beside it')
      await card(page).getByRole('button', { name: 'Unfold the lesson' }).click()
    const [a, b] = [await box(card(page)), await box(game)]
    expect(b.y + b.height, how).toBeLessThanOrEqual(a.y)
    expect(b.height, how).toBeGreaterThanOrEqual(whole.height - 1)
    expect(await covered(), how).toEqual([])
    await shot(page, `lesson-play-${how.replaceAll(' ', '-')}`)
  }
})
