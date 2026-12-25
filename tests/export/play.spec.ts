// The page around a game: menu, saved Values, hidden tabs and fingers.
import type { ProjectDoc } from '@knockabout/model'
import { expect, type Page, test } from '@playwright/test'
import { fileOf, look, watch } from './game.ts'

/** Counts its starts in a saved Value. */
const counting = (project: ProjectDoc): ProjectDoc => ({
  ...project,
  values: [...project.values, { id: 'v_visits', name: 'Visits', type: 'number', start: 0, saved: true }],
  sharedRules: {
    items: [
      {
        ...{ kind: 'rule', id: 'r_count', pace: { kind: 'once' }, when: [] },
        do: [{ id: 'x_count', act: 'value.add', with: { amount: 1, value: { value: 'v_visits' } } }],
      },
    ],
  },
})
const visits = async (page: Page) => (await look(page)).projectValues.v_visits
const play = (page: Page) => page.getByRole('button', { name: 'Play' }).click()
const dialog = (page: Page) => page.getByRole('dialog')

test('saved Values are there the next time', async ({ page }, info) => {
  const url = await fileOf(info.outputPath('saves.html'), counting)
  await page.goto(url)
  await play(page)
  await expect.poll(() => visits(page)).toBe(1)
  await page.goto(url)
  await play(page)
  await expect.poll(() => visits(page)).toBe(2)
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Start again' }).click()
  await expect(dialog(page)).toBeHidden()
  await expect.poll(() => visits(page)).toBe(3)
})
test('a browser that keeps nothing still plays, without a word', async ({ page }, info) => {
  const url = await fileOf(info.outputPath('refused.html'), counting)
  const faults = await watch(page)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('no', 'SecurityError')
      },
    })
  })
  await page.goto(url)
  await play(page)
  await expect.poll(() => visits(page)).toBe(1)
  expect(faults).toEqual([])
})
test('a hidden tab waits, and comes back to Continue', async ({ page }, info) => {
  await page.goto(await fileOf(info.outputPath('hidden.html'), (project) => project))
  await play(page)
  await expect.poll(async () => (await look(page)).step).toBeGreaterThan(5)
  const hide = (hidden: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  await hide(true)
  await expect(dialog(page)).toHaveAccessibleName('Paused')
  const { step } = await look(page)
  await hide(false)
  await page.waitForTimeout(200)
  expect((await look(page)).step).toBe(step)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect.poll(async () => (await look(page)).step).toBeGreaterThan(step)
})
test('keys work the menu, and the game waits meanwhile', async ({ page }, info) => {
  await page.goto(await fileOf(info.outputPath('keys.html'), (project) => project))
  await expect(page.getByRole('button', { name: 'Play' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog(page)).toBeVisible()
  await page.keyboard.press('x')
  await expect(dialog(page)).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveAccessibleName('Paused')
  await page.getByRole('button', { name: 'Credits' }).click()
  await expect(dialog(page)).toHaveAccessibleName('Credits')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveAccessibleName('Paused')
  await page.getByRole('button', { name: 'Turn sound off' }).click()
  await expect(page.getByRole('button', { name: 'Turn sound on' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeHidden()
  await expect(page.locator('#game')).toBeFocused()
})
test('Escape is left to a game that uses it', async ({ page }, info) => {
  const url = await fileOf(info.outputPath('escape.html'), (project) => ({
    ...project,
    controls: project.controls.map((each, i) => (i === 0 ? { ...each, keys: ['Escape'] } : each)),
  }))
  await page.goto(url)
  await play(page)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  await expect(dialog(page)).toBeHidden()
})
test('the key that starts the game does nothing in it, and Pause opens the menu', async ({ page }, info) => {
  const url = await fileOf(info.outputPath('pause.html'), (project) => ({
    ...counting(project),
    controls: [
      ...[{ id: 'i_go', name: 'Go', player: 1 as const, keys: ['KeyG'], gamepad: [] }],
      ...[
        {
          id: 'i_wait',
          name: 'Wait',
          player: 1 as const,
          role: 'pause' as const,
          keys: ['KeyP'],
          gamepad: [],
        },
      ],
    ],
    sharedRules: {
      items: [
        {
          ...{
            kind: 'rule',
            id: 'r_go',
            when: [{ id: 'x_go', test: 'input.pressed', with: { control: 'i_go' } }],
          },
          do: [{ id: 'x_count', act: 'value.add', with: { amount: 1, value: { value: 'v_visits' } } }],
        },
      ],
    },
  }))
  await page.goto(url)
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  await page.keyboard.press('g')
  await expect.poll(async () => (await look(page)).step).toBeGreaterThan(10)
  expect(await visits(page)).toBe(0)
  await page.keyboard.press('g')
  await expect.poll(() => visits(page)).toBe(1)
  await expect(page.locator('#game')).toHaveJSProperty('inert', false)
  await page.keyboard.press('p')
  await expect(dialog(page)).toHaveAccessibleName('Paused')
  await expect(page.locator('#game')).toHaveJSProperty('inert', true)
})
test('a fault in the engine offers a new start', async ({ page }, info) => {
  await page.goto(await fileOf(info.outputPath('fault.html'), (project) => project))
  await play(page)
  await page.evaluate(() => {
    const { stringify } = JSON
    JSON.stringify = () => {
      JSON.stringify = stringify
      throw new Error('A fault, for this test.')
    }
  })
  await expect(dialog(page)).toHaveAccessibleName('Something went wrong in this game')
  await expect(page.getByRole('button', { name: 'Continue' })).toBeHidden()
  await page.getByRole('button', { name: 'Start again' }).click()
  await expect.poll(async () => (await look(page)).step).toBeGreaterThan(5)
})
test('a page that was damaged on its way says so', async ({ page }, info) => {
  const { readFileSync, writeFileSync } = await import('node:fs')
  const path = info.outputPath('damaged.html')
  const url = await fileOf(path, (project) => project)
  writeFileSync(path, readFileSync(path, 'utf8').replace('"scenes":[', '"scenes":5,"x":['))
  await page.goto(url)
  await expect(page.getByRole('heading')).toHaveText('This game is damaged and cannot be played.')
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 700 }, hasTouch: true })
  test('a tap starts it, and everything can be reached', async ({ page }, info) => {
    await page.goto(await fileOf(info.outputPath('phone.html'), (project) => project))
    await page.getByRole('button', { name: 'Play' }).waitFor()
    const wide = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(wide).toBeLessThanOrEqual(390)
    for (const button of await page.getByRole('button').all()) {
      const box = await button.boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(44)
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390)
    }
    await page.touchscreen.tap(195, 20)
    await expect(dialog(page)).toBeHidden()
    await page.locator('#game').tap({ position: { x: 100, y: 350 } })
    // The stick of the runtime.
    await expect(page.locator('[data-knockabout="touch"]')).toBeVisible()
    await page.getByRole('button', { name: 'Menu' }).tap()
    await expect(dialog(page)).toHaveAccessibleName('Paused')
  })
})
