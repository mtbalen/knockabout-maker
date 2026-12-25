import type { Frame } from '@playwright/test'
import { readyForPress } from '../ending-panel.ts'
import { ink } from '../rulebook/ink.ts'
import { begin, benchOf, inARow } from './bench.ts'
import { expect, test } from './test.ts'

// What the Rulebook does by itself is in tests/rulebook. This is how the shell and it fit together.
test('the Rulebook in the bench: go there by key, add a rule, and undo it', async ({ page }) => {
  await begin(page, 'Moth Supper')
  const pane = page.getByRole('region', { name: 'Rulebook' })
  const rules = pane.locator('.rb-rule')
  await expect(rules.first()).toBeVisible()
  const before = await rules.count()
  await page.getByRole('application').focus()
  await inARow(page, 'g', 'r')
  await expect(pane.locator('[data-first-focus]').first()).toBeFocused()
  await page.keyboard.press('n')
  await page.keyboard.type('mothball touches jumper')
  await page.keyboard.press('Enter')
  await page.keyboard.type('remove jumper')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(rules).toHaveCount(before + 1)
  await expect(page.getByRole('button', { name: 'Undo: add a rule' })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+z')
  await expect(rules).toHaveCount(before)
})

test('an empty game: Play and the Rulebook both lead to the first Thing', async ({ page }) => {
  await begin(page, 'Empty')
  const panel = page.getByRole('dialog', { name: 'New Thing' })
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(page.getByText('Nothing is in Scene 1 yet. Add a Thing')).toBeVisible()
  await page.getByRole('button', { name: 'Stop, and add a Thing' }).click()
  await expect(page.getByRole('application', { name: /^Stage/ })).toBeVisible()
  await expect(panel).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await page.getByRole('button', { name: '+ Rule', exact: true }).click()
  await page
    .getByRole('region', { name: 'Rulebook' })
    .getByText(/Add a Thing first/)
    .click()
  await expect(panel).toBeVisible()
  await panel.getByRole('button', { name: 'Crab', exact: true }).click()
  await expect(
    page.getByRole('navigation', { name: 'Things' }).getByRole('button', { name: 'Crab' }),
  ).toBeVisible()
  // With somebody there, Play says nothing.
  const { click } = await benchOf(page)
  await click(320, 180)
  // The rule still asks which Thing, but the Crab was taken in hand after that.
  await expect(page.getByRole('button', { name: 'Undo: place Crab' })).toBeVisible()
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(page.locator('.play-pane').getByRole('heading', { name: 'Playing' })).toBeVisible()
  await expect(page.getByText(/Nothing is in Scene 1/)).toBeHidden()
})

test('written rules stay on the screen when the work goes on elsewhere', async ({ page }) => {
  const { click } = await begin(page, 'From above')
  const rows = page.locator('.rb-rule')
  const write = async (name: string, x: number) => {
    await page.getByRole('button', { name: 'New', exact: true }).click()
    const panel = page.getByRole('dialog', { name: 'New Thing' })
    await panel.getByRole('button', { name, exact: true }).click()
    await click(x, 150)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '+ Rule' }).click()
    await page.keyboard.type(`crab touches ${name}`)
    await page.keyboard.press('Enter')
    await page.keyboard.type(`remove ${name}`)
    await page.keyboard.press('Enter')
    await page.locator('.rb-foot').getByRole('button', { name: 'Done' }).click()
  }
  await write('Star', 400)
  await write('Key', 500)
  const seen = () =>
    Promise.all([0, 1].map((at) => ink(page, rows.nth(at).locator('.rb-body')))).then((all) =>
      all.map(Math.round),
    )
  await expect(rows).toHaveCount(2)
  const before = await seen()
  expect(Math.min(...before)).toBeGreaterThan(3000)
  await click(60, 300)
  // The scene is selected, and a browser that was going to drop them has had the time.
  await page.waitForTimeout(500)
  expect(await seen()).toEqual(before)
  await page.getByRole('button', { name: 'Filters and more' }).click()
  await page.getByRole('menuitem', { name: 'Compact' }).click()
  expect(Math.min(...(await seen()))).toBeGreaterThan(1000)
})

test('two keys in a row count when they were pressed, however long the page is busy between them', async ({
  page,
}) => {
  const { floor } = await begin(page, 'Moth Supper')
  await floor.focus()
  const press = (apart: number, busy: number) =>
    page.evaluate(
      async ([wait = 0, work = 0]) => {
        const key = (name: string) =>
          new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
        const first = key('g')
        if (wait > 0) await new Promise((done) => setTimeout(done, wait))
        const second = key('r')
        document.activeElement?.dispatchEvent(first)
        for (const end = performance.now() + work; performance.now() < end; );
        document.activeElement?.dispatchEvent(second)
      },
      [apart, busy],
    )
  await press(1500, 0)
  await expect(floor).toBeFocused()
  await press(0, 1500)
  await expect(page.locator('[data-pane="rulebook"] [data-first-focus]').first()).toBeFocused()
})

test('a whole game from typed phrases, the first suggestion each time: it starts, can be lost and won, and plays again', async ({
  page,
}) => {
  test.slow()
  const { click } = await begin(page, 'From above')
  // The Crab is in the middle and walks with the arrow keys.
  for (const [name, x, y] of [
    ['Mothball', 220, 180],
    ['Star', 320, 300],
  ] as const) {
    await page.getByRole('button', { name: 'New', exact: true }).click()
    await page.getByRole('dialog', { name: 'New Thing' }).getByRole('button', { name, exact: true }).click()
    await click(x, y)
    await expect(page.getByRole('button', { name: `Undo: place ${name}` })).toBeVisible()
    await page.keyboard.press('Escape')
  }
  const rules = page.getByRole('region', { name: 'Rulebook' })
  const write = async (...phrases: string[]) => {
    await rules.getByRole('button', { name: '+ Rule', exact: true }).click()
    for (const phrase of phrases) {
      await page.keyboard.type(phrase)
      await page.keyboard.press('Enter')
      const lives = page.getByLabel('How many lives at the start?')
      if (phrase === 'lose a life') {
        await expect(lives).toHaveValue('3')
        await page.keyboard.press('Enter')
      }
    }
    await page.keyboard.press('Escape')
  }
  await write('crab touches mothball', 'lose a life')
  await write('lives are 0', 'game over')
  await write('crab touches star', 'add 5 to score')
  await write('score is 5', 'you win')
  await expect(rules.locator('.rb-rule')).toHaveCount(4)
  await expect(rules.locator('.rb-warning')).toHaveCount(0)

  await page.getByRole('button', { name: /^Play/ }).click()
  const pane = page.locator('.play-pane')
  await expect(pane.getByRole('heading', { name: 'Playing' })).toBeVisible()
  const game = pane.frameLocator('iframe')
  const [lost, won] = ['Game over', 'You win!'].map((name) => game.getByRole('dialog', { name }))
  if (!lost || !won) throw new Error('No panels')
  const isPlaying = async () => {
    await expect(game.getByRole('dialog')).toBeHidden()
    await expect(pane).toContainText(/Lives\s*3/)
  }
  await page.waitForTimeout(1000)
  await isPlaying()
  /** The game's own time in seconds. On a slow computer it runs behind the real one. */
  const time = async () => {
    const [, minutes, seconds] = /(\d+):(\d\d\.\d\d)/.exec((await pane.textContent()) ?? '') ?? []
    return Number(minutes) * 60 + Number(seconds)
  }
  // Across the Mothball and back, three times in all.
  for (const [left, key] of [
    [2, 'ArrowLeft'],
    [1, 'ArrowRight'],
    [0, 'ArrowLeft'],
  ] as const) {
    await page.keyboard.down(key)
    await expect(pane).toContainText(new RegExp(`Lives\\s*${left}`))
    // Far enough to have left it, or turning round would not be a new touch.
    if (left > 0) {
      const since = await time()
      await expect.poll(time).toBeGreaterThan(since + 0.7)
    }
    await page.keyboard.up(key)
  }
  await expect(lost).toBeVisible()
  await readyForPress(page.frames()[1] as Frame)
  await lost.getByRole('button', { name: 'Play again' }).click()
  await isPlaying()
  await page.keyboard.down('ArrowDown')
  await expect(won).toBeVisible()
  await page.keyboard.up('ArrowDown')
  await readyForPress(page.frames()[1] as Frame)
  await page.keyboard.press('Enter')
  await isPlaying()
})
