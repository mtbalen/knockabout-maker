// Choosing or making a sound is done in the same moment, whatever else is slow. What answers later finds the rule
// closed, or lands between a letter and the field that it was typed in.
import type { Locator, Page } from '@playwright/test'
import { plainWav } from '../../packages/format/src/testing-labels.ts'
import { begin, opened } from '../shell/bench.ts'
import { expect, test } from '../shell/test.ts'
import { button, first, gap, option, sounds, undoes, WAYS } from './sounds-steps.ts'

declare global {
  interface Window {
    /** How long hashes, files and the store wait, in ms. */
    slow: number
    /** 'input': hashes wait for the next letter, and answer while the page is hearing of it. */
    until: 'input' | null
  }
}
const SLOW = 700
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.slow = 0
    window.until = null
    const wait = () => new Promise<void>((done) => (window.slow ? setTimeout(done, window.slow) : done()))
    let held: (() => void)[] = []
    addEventListener(
      'input',
      () => {
        for (const go of held) go()
        held = []
      },
      true,
    )
    const digest = SubtleCrypto.prototype.digest
    SubtleCrypto.prototype.digest = async function (...all) {
      const answer = await digest.apply(this, all)
      if (window.until) await new Promise<void>((go) => held.push(go))
      else await wait()
      return answer
    }
    const read = Blob.prototype.arrayBuffer
    Blob.prototype.arrayBuffer = async function () {
      await wait()
      return read.call(this)
    }
    // The store hears late that a sound is written.
    const listen = IDBRequest.prototype.addEventListener
    IDBRequest.prototype.addEventListener = function (
      this: IDBRequest,
      kind: string,
      run: unknown,
      how?: unknown,
    ) {
      const isFile = this.source instanceof IDBObjectStore && this.source.name === 'assets'
      const late = (event: Event) => void wait().then(() => (run as (event: Event) => void)(event))
      listen.call(this, kind, (isFile ? late : run) as EventListener, how as AddEventListenerOptions)
    } as typeof listen
  })
})
const slowly = (page: Page) =>
  page.evaluate((slow) => {
    window.slow = slow
  }, SLOW)

const pick = async (page: Page) => {
  await option(page, 'Zap').click()
  await option(page, 'Land').click()
}
const make = async (page: Page) => {
  await button(page, 'Make a new one').click()
  await page.getByRole('slider', { name: 'Echo' }).focus()
  await page.keyboard.press('End')
  await page.getByRole('textbox', { name: 'Its name' }).fill('Cave')
}
const only = (name: string) => [expect.stringMatching(new RegExp(`^${name}`))]

for (const [what, choose, name] of [
  ['a ready sound', pick, 'Land'],
  ['a sound with a slider and a name', make, 'Cave'],
] as const) {
  for (const [way, leave] of WAYS)
    test(`${what} is there at once with ${way}, and nothing comes after it`, async ({ page }) => {
      await begin(page, 'Moth Supper')
      const rules = page.locator('.rb-rule')
      const before = await rules.count()
      await gap(page)
      await slowly(page)
      await choose(page)
      await leave(page)
      // Far less than what is slow.
      await expect(first(page)).toContainText(new RegExp(`play sound ?${name}`), { timeout: SLOW / 2 })
      if (way === '+ Rule') await page.keyboard.press('Escape')
      await page.waitForTimeout(SLOW * 2)
      await expect(first(page)).toContainText(new RegExp(`play sound ?${name}`))
      await undoes(page, 'add a rule')
      expect(await sounds(page)).toEqual(only(name))
      await button(page, /^Undo/).click()
      await expect(rules).toHaveCount(before)
      await page.waitForTimeout(SLOW)
      expect(await sounds(page)).toEqual([])
    })
  test(`${what} is there at once with Play, and after the page closes`, async ({ page }) => {
    await begin(page, 'Moth Supper')
    await gap(page)
    await slowly(page)
    await choose(page)
    await button(page, /^Play( |$)/)
      .first()
      .click()
    await expect(page.locator('.play-pane').getByRole('heading', { name: 'Playing' })).toBeVisible()
    await expect(page.locator('.rulebook')).toContainText(name)
    await page.reload()
    await opened(page)
    await expect(first(page)).toContainText(new RegExp(`play sound ?${name}`))
    expect(await sounds(page)).toEqual(only(name))
    // Its file is there too.
    await first(page).getByText(name, { exact: true }).click()
    await button(page, 'Hear it').click()
    await page.waitForTimeout(300)
    await expect(page.getByText('cannot be played here')).toHaveCount(0)
  })
}

test('a letter is not lost to an answer that comes while it is typed', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await gap(page)
  await page.evaluate(() => {
    window.until = 'input'
  })
  await button(page, 'Make a new one').click()
  const name = page.getByRole('textbox', { name: 'Its name' })
  for (const [slider, letters] of [
    ['Echo', 'Cave'],
    ['Wobble', 'Cavern'],
  ] as const) {
    await page.getByRole('slider', { name: slider }).focus()
    await page.keyboard.press('End')
    await name.fill(letters)
    await expect(name).toHaveValue(letters)
  }
  await button(page, 'Done').click()
  await expect(first(page)).toContainText(/play sound ?Cavern/)
  await undoes(page, 'add a rule')
})

test('not even a moment passes between a choice, or a letter, and the rule', async ({ page }) => {
  await begin(page, 'Moth Supper')
  // Both in one task of the page, so nothing that waits at all can come between them.
  const andDone = (on: Locator, letters?: string) =>
    on.evaluate((it, letters) => {
      const done = [...document.querySelectorAll('button')].find((each) => each.textContent === 'Done')
      if (letters === undefined) (it as HTMLElement).click()
      else {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(it, letters)
        it.dispatchEvent(new InputEvent('input', { bubbles: true }))
      }
      done?.click()
    }, letters)
  await gap(page)
  await andDone(option(page, 'Land'))
  await expect(first(page)).toContainText(/play sound ?Land/)
  await undoes(page, 'add a rule')
  await button(page, /^Undo/).click()
  await gap(page)
  await button(page, 'Make a new one').click()
  await andDone(page.getByRole('textbox', { name: 'Its name' }), 'Cave')
  await expect(first(page)).toContainText(/play sound ?Cave/)
  await undoes(page, 'add a rule')
})

test('the sound of juice comes with it, and goes with it', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await page.locator('.rb-rule').filter({ hasText: 'Score' }).first().getByText('Score').first().click()
  await slowly(page)
  await page.locator('.rulebook').getByRole('button', { name: '+ Effect' }).last().click()
  const juice = page.getByRole('group', { name: 'Effect' })
  await juice.getByRole('radio', { name: 'Explosion' }).click()
  await juice.getByRole('radio', { name: 'Win' }).click()
  await juice.getByRole('button', { name: 'Done' }).click()
  await page.waitForTimeout(SLOW * 2)
  await undoes(page, 'change the effect of rule 1')
  expect(await sounds(page)).toEqual(only('Win'))
  for (let i = 0; i < 3; i++) await button(page, /^Undo/).click()
  await expect(button(page, 'Nothing to undo')).toBeVisible()
  await page.waitForTimeout(SLOW)
  expect(await sounds(page)).toEqual([])
})
test('juice without sound stays without, until it is wanted again', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await page.locator('.rb-rule').filter({ hasText: 'Score' }).first().getByText('Score').first().click()
  await page.locator('.rulebook').getByRole('button', { name: '+ Effect' }).last().click()
  const juice = page.getByRole('group', { name: 'Effect' })
  const sound = juice.getByRole('checkbox', { name: 'Sound' })
  await juice.locator('label.check', { hasText: 'Sound' }).click()
  await expect(sound).not.toBeChecked()
  await juice.getByRole('radio', { name: 'Win' }).click()
  await expect(sound).not.toBeChecked()
  expect(await sounds(page)).toEqual([])
  await juice.locator('label.check', { hasText: 'Sound' }).click()
  await expect(sound).toBeChecked()
  expect(await sounds(page)).toEqual(only('Win'))
})

const dog = { name: 'dog.wav', mimeType: 'audio/wav', buffer: Buffer.from(plainWav) }
test('a file that is read late does not take the place of a later choice', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await gap(page)
  await slowly(page)
  await page.getByLabel('Sound file').setInputFiles(dog)
  await option(page, 'Land').click()
  await expect(option(page, 'dog')).toBeVisible()
  await expect(option(page, 'Land')).toHaveAttribute('aria-selected', 'true')
  await button(page, 'Done').click()
  await expect(first(page)).toContainText(/play sound ?Land/)
  expect(await sounds(page)).toEqual(only('Land'))
})
test('a file that is read late does not take the place of a sound made meanwhile', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await gap(page)
  await slowly(page)
  await page.getByLabel('Sound file').setInputFiles(dog)
  await button(page, 'Make a new one').click()
  await page.getByRole('textbox', { name: 'Its name' }).fill('Cave')
  // Reading, its hash and storing it are slow, one after another.
  await page.waitForTimeout(SLOW * 5)
  await button(page, 'Done').click()
  await expect(first(page)).toContainText(/play sound ?Cave/)
  expect(await sounds(page)).toEqual(only('Cave'))
})
test('a file that turns out to be bad after Done says so', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await gap(page)
  await option(page, 'Land').click()
  await slowly(page)
  await page.getByLabel('Sound file').setInputFiles({ ...dog, buffer: Buffer.from(plainWav.slice(0, 100)) })
  await button(page, 'Done').click()
  await expect(page.getByText(/dog\.wav is damaged/)).toBeVisible()
  await undoes(page, 'add a rule')
})
test('a file that is read after Done is in the game, and the rule keeps what it had', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await gap(page)
  await option(page, 'Land').click()
  await slowly(page)
  await page.getByLabel('Sound file').setInputFiles(dog)
  await button(page, 'Done').click()
  await expect(page.getByText('dog is in the game now. A rule can play it')).toBeVisible()
  await expect(first(page)).toContainText(/play sound ?Land/)
  await undoes(page, 'add the sound dog')
})
