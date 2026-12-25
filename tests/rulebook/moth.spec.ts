import { readFileSync } from 'node:fs'
import type { ProjectDoc } from '@knockabout/model'
import { expect, type Page, test } from '@playwright/test'
import { choose, field, open, plain, project, row, rulesOf, type, undo } from './helpers.ts'

// Every rule of Moth Supper, from an empty Rulebook, compared with the project that belongs to spec 02.
const moth = JSON.parse(
  readFileSync(new URL('../../packages/model/fixtures/tiny-moth-supper.json', import.meta.url), 'utf8'),
) as ProjectDoc
const wanted = moth.scenes[0]?.rules.items

const done = (page: Page) => page.locator('.rb-box').getByRole('button', { name: 'Done' }).click()
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
/** The things on the page's own Stage, which stand for clicking a Copy. */
const onStage = (page: Page, name: string) => page.getByLabel('Stage').getByRole('button', { name }).click()

test('by clicking', async ({ page }) => {
  const problems = await open(page, 'project=bare')
  await button(page, 'Filters and more').click()
  await page.getByRole('menuitem', { name: 'Add a comment' }).click()
  await page.getByLabel('Comment').fill('Each Jumper has its own Points.')

  await button(page, '+ Rule').click()
  await expect(page.getByText('Click the Thing you mean')).toBeVisible()
  await onStage(page, 'Crumb')
  await choose(page, 'Crumb touches …')
  await onStage(page, 'Jumper')
  // The other side opens by itself, with these two first.
  await expect(page.getByRole('group', { name: 'Already in this rule' }).getByRole('option')).toHaveText([
    'Crumb',
    'those Jumpers',
  ])
  await choose(page, 'Score…')
  await choose(page, 'add 10 to Score')
  await choose(page, 'Jumper’s Points'.replace('’', "'"))
  await done(page)
  await button(page, '+ then').click()
  await choose(page, 'those Jumpers')
  await choose(page, 'remove those Jumpers')
  await button(page, '+ then').click()
  await choose(page, 'Crumb')
  await choose(page, "change Crumb's size by 10")
  await page.getByRole('group', { name: 'Number pad' }).getByRole('button', { name: '2' }).click()
  await page.getByRole('group', { name: 'Number pad' }).getByRole('button', { name: '0' }).click()
  await done(page)
  await page.locator('.rb-foot').getByRole('button', { name: 'Done' }).click()

  await button(page, 'Filters and more').click()
  await page.getByRole('menuitem', { name: 'Add a section' }).click()
  await page.getByLabel('Name of the section').fill('Endings')
  await page.keyboard.press('Enter')

  await button(page, '+ Rule').click()
  await choose(page, 'Mothball')
  await choose(page, 'Mothball touches …')
  await choose(page, 'Crumb')
  await button(page, '+ and').click()
  await choose(page, 'Supper is not over')
  await choose(page, 'Crumb')
  await choose(page, 'remove Crumb')
  await button(page, '+ then').click()
  await choose(page, 'Message')
  await choose(page, 'make Message read …')
  await field(page).fill('Mothballed!')
  await done(page)
  await button(page, '+ then').click()
  await choose(page, 'mark that Supper is over')
  await button(page, '+ then').click()
  await choose(page, 'start the timer … for 60 seconds')
  await field(page).fill('Again')
  await choose(page, 'Call it “Again”')
  await field(page).fill('2')
  await done(page)
  await page.locator('.rb-foot').getByRole('button', { name: 'Done' }).click()

  await button(page, '+ Rule').click()
  await choose(page, 'Jumper')
  await choose(page, 'there is no Jumper left')
  await page.getByRole('button', { name: '+ and', exact: true }).click()
  await choose(page, 'Supper is not over')
  await choose(page, 'Message')
  await choose(page, 'make Message read …')
  await field(page).fill('All eaten! Score ')
  await page.locator('.rb-box').getByRole('button', { name: 'Score' }).click()
  await expect(field(page)).toHaveValue('All eaten! Score [Score]')
  await done(page)
  await button(page, '+ then').click()
  await choose(page, 'mark that Supper is over')
  await button(page, '+ then').click()
  await choose(page, 'start the timer … for 60 seconds')
  await choose(page, 'Again')
  await field(page).fill('2')
  await done(page)
  await page.locator('.rb-foot').getByRole('button', { name: 'Done' }).click()

  await button(page, '+ Rule').click()
  await choose(page, 'the timer … finishes')
  await choose(page, 'Again')
  await choose(page, 'restart the game')
  await page.locator('.rb-foot').getByRole('button', { name: 'Done' }).click()

  expect(plain(await rulesOf(page))).toEqual(plain(wanted))
  expect(problems).toEqual([])
})

test('with the keyboard only', async ({ page }) => {
  const problems = await open(page, 'project=bare')
  const press = (keys: string) => page.keyboard.press(keys)
  // Tab from the top until the button is reached, as anyone would.
  for (let i = 0; i < 12; i++) {
    await press('Tab')
    if (await button(page, 'Filters and more').evaluate((each) => each === document.activeElement)) break
  }
  await press('Enter')
  await page.keyboard.type('Add a comment')
  await press('Enter')
  await page.keyboard.type('Each Jumper has its own Points.')
  await press('Escape')

  await press('n')
  await type(page, 'crumb tou jum')
  await type(page, 'add points score')
  await type(page, 'remove jumper')
  await type(page, 'change crumb size 20')
  await press('Escape')
  await expect(row(page, 1)).toBeFocused()

  // A section is reached with the menu, and then the rules go in it.
  await button(page, 'Filters and more').focus()
  await press('Enter')
  await page.keyboard.type('Add a section')
  await press('Enter')
  await page.keyboard.type('Endings')
  await press('Enter')
  await expect(page.getByRole('button', { name: /^Endings/ })).toBeFocused()

  await press('n')
  await type(page, 'mothball touches crumb')
  // "+ and" is before the gap, so that it never pushes it away.
  await press('Shift+Tab')
  await expect(button(page, '+ and')).toBeFocused()
  await press('Enter')
  await type(page, 'not over')
  await type(page, 'remove crumb')
  await type(page, 'message read "Mothballed!"')
  await type(page, 'is over')
  await type(page, 'start timer "Again" 2')
  await press('Escape')

  await press('n')
  await type(page, 'no jumper left')
  await press('Shift+Tab')
  await press('Enter')
  await type(page, 'not over')
  await type(page, 'make message read')
  await type(page, 'All eaten! Score [Score]')
  await type(page, 'is over')
  await type(page, 'start timer again 2')
  await press('Escape')

  await press('n')
  await type(page, 'again finishes')
  await type(page, 'restart game')
  await press('Escape')
  await expect(row(page, 4)).toBeFocused()

  expect(plain(await rulesOf(page))).toEqual(plain(wanted))
  // Each rule is one step to undo.
  await expect(undo(page)).toHaveText('Undo: add a rule')
  await undo(page).click()
  expect((await rulesOf(page)).at(-1)).toMatchObject({
    kind: 'section',
    items: [{ kind: 'rule' }, { kind: 'rule' }],
  })
  expect(problems).toEqual([])
})

test('the shared rule, in the shared rules', async ({ page }) => {
  await open(page, 'project=bare')
  await button(page, 'Filters and more').click()
  await page.getByRole('menuitem', { name: 'Change the shared rules' }).click()
  await button(page, '+ Rule').click()
  await type(page, 'score above best')
  await type(page, 'set best to score')
  await page.keyboard.press('Escape')
  expect(plain((await project(page)).sharedRules)).toEqual(plain(moth.sharedRules))
  await button(page, 'Filters and more').click()
  await page.getByRole('menuitem', { name: 'Back to this scene' }).click()
  await page.getByRole('button', { name: /^Shared rules/ }).click()
  await expect(page.locator('.rb-shared')).toContainText('Score')
})
