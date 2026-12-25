// Steps that the tests of sounds share.

import type { Page } from '@playwright/test'
import { inARow } from '../shell/bench.ts'
import { expect } from '../shell/test.ts'

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
export const option = (page: Page, name: string) =>
  page.getByRole('option', { name: new RegExp(`^${name}\\.`) })
export const first = (page: Page) => page.locator('.rb-rule').first()
export async function gap(page: Page) {
  await page.getByRole('application', { name: /^Stage/ }).focus()
  await inARow(page, 'g', 'r')
  await expect(page.locator('[data-pane="rulebook"] [data-first-focus]:focus')).toHaveCount(1)
  await page.keyboard.press('n')
  await page.keyboard.type('mothball touches jumper')
  await page.keyboard.press('Enter')
  await page.keyboard.type('play sound')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('combobox', { name: 'which sound?' })).toBeFocused()
}
export const find = async (page: Page, words: string) => {
  await button(page, /^Find/).click()
  await page.keyboard.type(words)
  await page
    .getByRole('menuitem', { name: new RegExp(`^${words}`, 'i') })
    .first()
    .click()
}
/** The sounds of the game, as its credits list them. */
export async function sounds(page: Page): Promise<string[]> {
  await find(page, 'Project')
  const list = page.getByRole('dialog').getByRole('listitem')
  // Moth Supper has four pictures, and no sound.
  const pictures = /^(Moth|Jumper|Mothball|Wardrobe)\b/
  await expect(page.getByRole('dialog')).toBeVisible()
  const all = (await list.allTextContents()).filter(
    (words) => /CC0-1\.0|Made for this game/.test(words) && !pictures.test(words),
  )
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  return all.map((words) => words.split(/ (?=Knockabout|by |Made|,)/)[0]?.trim() ?? '')
}
export const undoes = (page: Page, words: string) => expect(button(page, `Undo: ${words}`)).toBeVisible()

export const WAYS: [string, (page: Page) => Promise<void>][] = [
  ['Done', async (page) => button(page, 'Done').click()],
  [
    'Escape',
    async (page) => {
      const isMaker = (await button(page, 'Keep it').count()) > 0
      await page.keyboard.press('Escape')
      // From the maker, first back to the list.
      if (!isMaker) return
      await expect(page.getByRole('combobox', { name: 'which sound?' })).toBeFocused()
      await page.keyboard.press('Escape')
    },
  ],
  ['a click on another rule', async (page) => page.locator('.rb-rule').nth(1).getByText('When').click()],
  ['+ Rule', async (page) => button(page, '+ Rule').click()],
]
