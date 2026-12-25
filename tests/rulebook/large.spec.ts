import { expect, type Page, test } from '@playwright/test'
import { open, type PageTools, row } from './helpers.ts'
import { ink } from './ink.ts'

// A game with shared rules, several scenes and many Things.
const search = (page: Page) => page.getByRole('searchbox', { name: 'Find a rule' })
const shared = (page: Page) => page.locator('.rb-shared')
const tools = (page: Page, run: (tools: PageTools['page']) => void) => page.evaluate(`(${run})(window.page)`)

test('a search finds shared rules, under their heading, and the chips count them', async ({ page }) => {
  await open(page, 'project=large')
  const gull = page.getByRole('button', { name: /^Dizzy Gull, in|^Gull, in/ })
  await expect(gull).toHaveAccessibleName(/in 2 rules/)
  await search(page).fill('gull')
  await expect(page.locator('.rb-filtering')).toContainText('3 rules of 6')
  await expect(shared(page).getByRole('button', { name: /^Shared rules/ })).toBeVisible()
  // One speaks of the gull, and the other is in the part called The gull.
  await expect(shared(page).locator('.rb-rule')).toHaveCount(2)
  await expect(shared(page).getByRole('heading', { name: 'The gull' })).toBeVisible()
  await expect(shared(page).getByRole('heading', { name: 'The rest' })).toHaveCount(0)
  await search(page).fill('nothing says this')
  await expect(shared(page)).toHaveCount(0)
})
test('shared rules keep their headings and comments, and are compact with the rest', async ({ page }) => {
  await open(page, 'project=large')
  await shared(page)
    .getByRole('button', { name: /^Shared rules/ })
    .click()
  await expect(shared(page).getByRole('heading', { level: 4 })).toHaveText(['The gull', 'The rest'])
  await expect(shared(page)).toContainText('Every scene has these')
  await expect(shared(page).locator('.rb-rule')).toHaveCount(3)
  await expect(shared(page).locator('.rb-rule.compact')).toHaveCount(0)
  await page.getByRole('button', { name: 'Filters and more' }).click()
  await page.getByRole('menuitem', { name: 'Compact' }).click()
  await expect(shared(page).locator('.rb-rule.compact')).toHaveCount(3)
})
test('nothing is hidden any more once a search is cleared', async ({ page }) => {
  await open(page, 'project=many')
  await search(page).fill('at least 60')
  await expect(page.locator('.rb-hidden').first()).toBeVisible()
  await search(page).fill('')
  await expect(page.locator('.rb-hidden')).toHaveCount(0)
  await expect(page.locator('.rb-rule')).toHaveCount(200)
})
test('one row of the Things with the most rules, all of them on request, and a pressed one in sight', async ({
  page,
}) => {
  await open(page, 'project=large')
  const bar = page.getByRole('toolbar', { name: 'Rules about' })
  const height = async () => (await bar.boundingBox())?.height ?? 0
  expect(await height()).toBeLessThan(50)
  const first = bar.getByRole('button').first()
  await expect(first).toHaveAccessibleName(/^Bubble, in \d+ rules$/)
  // Names only, so that more of them fit. The number is there on hover.
  await expect(first).toHaveText('Bubble')
  await expect(first).toHaveAttribute('title', /^Bubble, in \d+ rules$/)
  await expect(bar.getByRole('button', { name: /^Bolt 30,/ })).toHaveCount(0)
  expect(await ink(page, bar.locator('div').first())).toBeGreaterThan(500)
  await bar.getByRole('button', { name: /^\d+ more$/ }).click()
  expect(await height()).toBeGreaterThan(80)
  await expect(first).toHaveText(/^Bubble\d+ rules$/)
  await bar.getByRole('button', { name: /^Bolt 30,/ }).click()
  await bar.getByRole('button', { name: 'Fewer' }).click()
  await expect(bar.getByRole('button', { name: /^Bolt 30,/ })).toHaveAttribute('aria-pressed', 'true')
  expect(await height()).toBeLessThan(50)
})
test('the Rulebook goes where the game goes, and comes back at Stop', async ({ page }) => {
  await open(page, 'project=large')
  await row(page, 2).focus()
  const names = page.locator('.rb-rules > .rb-rule')
  await expect(names).toHaveCount(3)
  await tools(page, (it) => {
    it.phase('playing')
    it.play(1, 's_beach')
  })
  await expect(page.locator('.rb-follow')).toHaveCount(0)
  // What the shared rules do is in sight, though they are folded.
  await expect(shared(page).locator('.rb-rule')).toHaveCount(2)
  await tools(page, (it) => it.play(2, 's_cave'))
  await expect(page.locator('.rb-follow')).toHaveText('The game is in Cave. These are its rules.')
  await expect(names).toHaveCount(1)
  await tools(page, (it) => it.phase(null))
  await expect(names).toHaveCount(3)
  await expect(page.locator('.rb-follow')).toHaveCount(0)
  await expect(row(page, 2)).toHaveAttribute('tabindex', '0')
})
test('not when the maker has gone somewhere by hand, nor while a rule is open', async ({ page }) => {
  await open(page, 'project=large')
  const names = page.locator('.rb-rules > .rb-rule')
  await row(page, 1).click()
  await tools(page, (it) => {
    it.phase('playing')
    it.play(1, 's_cave')
  })
  await expect(page.locator('.rb-rule.open')).toHaveCount(1)
  await expect(names).toHaveCount(3)
  await page.locator('.rb-foot').getByRole('button', { name: 'Done' }).click()
  await expect(names).toHaveCount(1)
  await tools(page, (it) => it.bench.view.set({ scene: 's_cave' }))
  await tools(page, (it) => it.play(2, 's_beach'))
  await expect(names).toHaveCount(1)
  await expect(page.locator('.rb-follow')).toHaveCount(0)
})
test('a scene without rules of its own says that shared rules work there, and shows them', async ({
  page,
}) => {
  await open(page, 'project=shared')
  const pane = page.locator('.rulebook')
  await expect(pane).toContainText('This scene has no rules of its own. 3 shared rules work here.')
  await expect(page.getByRole('button', { name: 'Write the first rule' })).toHaveCount(0)
  await expect(shared(page).locator('.rb-rule')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show the shared rules' }).focus()
  await page.keyboard.press('Enter')
  await expect(shared(page).locator('.rb-rule')).toHaveCount(3)
  const heading = shared(page).getByRole('button', { name: /^Shared rules/ })
  await expect(heading).toBeFocused()
  await expect(page.getByRole('button', { name: 'Show the shared rules' })).toHaveCount(0)
  // Folded by its heading, it is offered again.
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Show the shared rules' })).toBeVisible()
  // As before: + Rule writes one of this scene.
  await page.getByRole('button', { name: '+ Rule' }).click()
  await expect(pane).not.toContainText('no rules of its own')
})
test('a scene that leaves the shared rules out still has its first rule to write', async ({ page }) => {
  await open(page, 'project=shared')
  await tools(page, ({ bench }) => bench.view.set({ scene: 's_cave' }))
  await expect(page.getByRole('button', { name: 'Write the first rule' })).toBeVisible()
  await expect(page.locator('.rulebook')).not.toContainText('no rules of its own')
})
