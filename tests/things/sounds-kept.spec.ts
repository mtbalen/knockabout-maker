// A sound that was chosen or made is never lost, however the maker leaves. Only Cancel drops it.
import type { Page } from '@playwright/test'
import { begin, opened } from '../shell/bench.ts'
import { expect, test } from '../shell/test.ts'
import { button, find, first, gap, option, sounds, undoes, WAYS } from './sounds-steps.ts'

const pick = async (page: Page) => {
  await option(page, 'Zap').click()
  await option(page, 'Land').click()
}
const make = async (page: Page) => {
  await button(page, 'Make a new one').click()
  await button(page, 'Explosion').click()
  await button(page, 'More like this').click()
}
for (const [what, choose, name] of [
  ['a ready sound', pick, 'Land'],
  ['a sound just made', make, 'Explosion'],
] as const) {
  for (const [way, leave] of WAYS)
    test(`${what} is kept with ${way}, in one step`, async ({ page }) => {
      await begin(page, 'Moth Supper')
      const rules = page.locator('.rb-rule')
      const before = await rules.count()
      await gap(page)
      await choose(page)
      await leave(page)
      await expect(first(page)).toContainText(new RegExp(`play sound ?${name}`))
      if (way === '+ Rule') await page.keyboard.press('Escape')
      await undoes(page, 'add a rule')
      // What was only tried on the way is not in the game.
      expect(await sounds(page)).toEqual([expect.stringMatching(new RegExp(`^${name}`))])
      await button(page, /^Undo/).click()
      await expect(rules).toHaveCount(before)
      expect(await sounds(page)).toEqual([])
    })
  test(`${what} is kept when Play is pressed`, async ({ page }) => {
    await begin(page, 'Moth Supper')
    await gap(page)
    await choose(page)
    await button(page, /^Play( |$)/)
      .first()
      .click()
    await expect(page.locator('.play-pane').getByRole('heading', { name: 'Playing' })).toBeVisible()
    await button(page, 'Done').click()
    await expect(first(page)).toContainText(new RegExp(`play sound ?${name}`))
  })
  test(`${what} is kept when the page closes`, async ({ page }) => {
    await begin(page, 'Moth Supper')
    await gap(page)
    await choose(page)
    // Only the file has to be stored: the rest is kept as the page goes.
    await expect(page.locator('.rulebook')).toContainText(
      what === 'a ready sound' ? 'Use Land' : 'Explosion,',
    )
    await page.waitForTimeout(100)
    await page.reload()
    await opened(page)
    await expect(first(page)).toContainText(new RegExp(`play sound ?${name}`))
  })
}

test('a sound is kept when the page closes the moment after it was chosen', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await gap(page)
  // Its file is still on its way into the database then.
  const land = option(page, 'Land')
  await land.evaluate((it) => {
    ;(it as HTMLElement).click()
    setTimeout(() => location.reload())
  })
  await expect(land).toHaveCount(0)
  await opened(page)
  await expect(first(page)).toContainText(/play sound ?Land/)
  await expect(page.getByText('missing. The browser may')).toHaveCount(0)
  await first(page).getByText('Land', { exact: true }).click()
  await button(page, 'Hear it').click()
  await page.waitForTimeout(300)
  await expect(page.getByText('cannot be played here')).toHaveCount(0)
})

test('a slider moved just before Done counts, and so does a name', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await gap(page)
  await button(page, 'Make a new one').click()
  await page.getByRole('slider', { name: 'Echo' }).focus()
  await page.keyboard.press('End')
  await page.getByRole('textbox', { name: 'Its name' }).fill('Cave')
  await button(page, 'Done').click()
  await expect(first(page)).toContainText(/play sound ?Cave/)
  await first(page).getByText('Cave').click()
  await option(page, 'Cave').click()
  await button(page, 'Change this sound').click()
  await expect(page.getByRole('slider', { name: 'Echo' })).toHaveAttribute('aria-valuetext', '100%')
})

test('opening the maker and leaving again makes nothing', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await gap(page)
  await option(page, 'Jump').click()
  await button(page, 'Make a new one').click()
  await button(page, 'Zap').click()
  await button(page, 'Undo this sound').click()
  await page.keyboard.press('Escape')
  await button(page, 'Done').click()
  await expect(first(page)).toContainText(/play sound ?Jump/)
  expect(await sounds(page)).toHaveLength(1)
})

test('Cancel, and only Cancel, drops what was made', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await gap(page)
  await option(page, 'Jump').click()
  await make(page)
  await page.getByRole('slider', { name: 'Pitch' }).focus()
  await page.keyboard.press('ArrowRight')
  await button(page, 'Cancel').click()
  await expect(page.getByRole('option', { selected: true })).toHaveAccessibleName(/^Jump\./)
  await button(page, 'Done').click()
  await expect(first(page)).toContainText(/play sound ?Jump/)
  expect(await sounds(page)).toEqual([expect.stringMatching(/^Jump/)])
})

test('a made one stays in the game when another is chosen after it', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await gap(page)
  await make(page)
  await page.keyboard.press('Escape')
  await expect(option(page, 'Explosion')).toHaveAttribute('aria-selected', 'true')
  await option(page, 'Jump').click()
  await button(page, 'Done').click()
  await expect(first(page)).toContainText(/play sound ?Jump/)
  expect(await sounds(page)).toHaveLength(2)
})

test('a name typed just before Escape counts, and that sound stays in the game', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await gap(page)
  await make(page)
  await page.getByRole('textbox', { name: 'Its name' }).fill('Cave')
  await page.keyboard.press('Escape')
  await expect(option(page, 'Cave')).toHaveAttribute('aria-selected', 'true')
  await option(page, 'Jump').click()
  await button(page, 'Done').click()
  expect((await sounds(page)).sort()).toEqual([
    expect.stringMatching(/^Cave/),
    expect.stringMatching(/^Jump/),
  ])
})

test('what still waits for a slider or a name to rest is kept as the page goes', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await gap(page)
  await make(page)
  // The wait of the maker never ends, so only the closing itself can keep the name.
  await page.evaluate(() => {
    const real = window.setTimeout
    window.setTimeout = ((run: () => void, wait?: number) =>
      wait === 180 ? 0 : real(run, wait)) as typeof window.setTimeout
  })
  await page.getByRole('textbox', { name: 'Its name' }).fill('Cave')
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide')))
  await page.waitForTimeout(500)
  await page.reload()
  await opened(page)
  await expect(first(page)).toContainText(/play sound ?Cave/)
})

test('a sound that another rule uses is not changed under it without asking', async ({ page }) => {
  await begin(page, 'Moth Supper')
  for (let i = 0; i < 2; i++) {
    await gap(page)
    await option(page, 'Jump').click()
    await button(page, 'Done').click()
  }
  await first(page).getByText('Jump', { exact: true }).click()
  await button(page, 'Change this sound').click()
  await page.getByRole('slider', { name: 'Echo' }).focus()
  await page.keyboard.press('End')
  await button(page, 'Done').click()
  await expect(first(page)).toContainText('Jump 2')
  await expect(page.locator('.rb-rule').nth(1)).not.toContainText('Jump 2')
  await undoes(page, 'change the sound in rule 1')
  // Only one rule uses this one, so it simply changes.
  await first(page).getByText('Jump 2').click()
  await button(page, 'Change this sound').click()
  await page.getByRole('slider', { name: 'Wobble' }).focus()
  await page.keyboard.press('End')
  await button(page, 'Done').click()
  await expect(first(page)).toContainText('Jump 2')
  expect(await sounds(page)).toHaveLength(2)
})

test('changing a sound from Find leaves the rule that uses it alone', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await gap(page)
  await option(page, 'Jump').click()
  await button(page, 'Done').click()
  await find(page, 'Sounds')
  await option(page, 'Jump').first().click()
  await button(page, 'Change this sound').click()
  await page.getByRole('slider', { name: 'Echo' }).focus()
  await page.keyboard.press('End')
  await page.keyboard.press('Escape')
  await expect(option(page, 'Jump 2')).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(first(page)).toContainText(/play sound ?Jump/)
  await expect(first(page)).not.toContainText('Jump 2')
  expect(await sounds(page)).toHaveLength(2)
})

test('in juice, in Details and from Find nothing is lost either', async ({ page }) => {
  const { details } = await begin(page, 'Moth Supper')
  // Details: Esc in the list closes the sheet.
  await page.getByRole('navigation', { name: 'Things' }).getByRole('button', { name: 'Crumb' }).click()
  await details.getByRole('button', { name: 'While it shows: No sound. Choose another' }).click()
  await pick(page)
  await page.keyboard.press('Escape')
  await expect(details.getByRole('button', { name: 'While it shows: Land. Choose another' })).toBeVisible()
  await undoes(page, 'change what Crumb sounds like')
  await button(page, /^Undo/).click()
  await expect(button(page, 'Nothing to undo')).toBeVisible()
  // Find: a click beside the sheet.
  await find(page, 'Sounds')
  await option(page, 'Zap').click()
  await make(page)
  await expect(page.getByRole('dialog')).toContainText(/Explosion, /)
  await page.mouse.click(5, 300)
  await expect(page.getByText('Explosion is in the game now. A rule can play it')).toBeVisible()
  await undoes(page, 'add the sound Explosion')
  // Listening to ours is not adding them.
  expect(await sounds(page)).toHaveLength(1)
  await find(page, 'Sounds')
  await make(page)
  await button(page, 'Cancel').click()
  await page.keyboard.press('Escape')
  await undoes(page, 'add the sound Explosion')
  expect(await sounds(page)).toHaveLength(1)
  // Juice.
  await page.locator('.rb-rule').filter({ hasText: 'Score' }).first().getByText('Score').first().click()
  await page.locator('.rulebook').getByRole('button', { name: '+ Effect' }).last().click()
  const juice = page.getByRole('group', { name: 'Effect' })
  await button(page, 'Adjust').click()
  await juice.getByRole('button', { name: /^Sound: .* Choose another$/ }).click()
  await pick(page)
  await page.mouse.click(5, 300)
  await expect(juice.getByRole('button', { name: 'Sound: Land. Choose another' })).toBeVisible()
})

test('the way to keep it is in sight, however small the window', async ({ page }) => {
  await begin(page, 'Moth Supper')
  const seen = async (...names: string[]) => {
    for (const size of [
      { width: 1280, height: 720 },
      { width: 1024, height: 600 },
    ]) {
      await page.setViewportSize(size)
      for (const name of names)
        await expect
          .poll(
            () =>
              button(page, name).evaluate((it) => {
                const { x, y, width, height } = it.getBoundingClientRect()
                // All of it, and not under anything.
                return [y + 2, y + height - 2].every((at) =>
                  it.contains(document.elementFromPoint(x + width / 2, at)),
                )
              }),
            { message: `${name} at ${size.width} x ${size.height}` },
          )
          .toBe(true)
    }
  }
  await gap(page)
  await option(page, 'Land').click()
  await seen('Use Land')
  await button(page, 'Make a new one').click()
  await seen('Keep it', 'Cancel')
  await button(page, 'Cancel').click()
  await button(page, 'Done').click()
  await page.setViewportSize({ width: 1280, height: 720 })
  await find(page, 'Sounds')
  await option(page, 'Win').click()
  await seen('Add Win to the game')
  await button(page, 'Make a new one').click()
  await seen('Keep it', 'Cancel')
})

test("the library's list comes while a button is held down: the button stays where it is, and is pressed", async ({
  page,
}) => {
  let come = () => {}
  const held = new Promise<void>((done) => {
    come = done
  })
  await page.route('**/shelf/now/library.json', async (route) => {
    await held
    await route.continue()
  })
  await begin(page, 'Moth Supper')
  await gap(page)
  const it = button(page, 'Make a new one')
  await it.scrollIntoViewIfNeeded()
  const before = await it.boundingBox()
  if (!before) throw new Error('There is no button')
  const some = await page.getByRole('option').count()
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
  await page.mouse.down()
  come()
  await expect.poll(() => page.getByRole('option').count()).toBeGreaterThan(some)
  expect(await it.boundingBox()).toEqual(before)
  await page.mouse.up()
  await expect(button(page, 'Explosion')).toBeVisible()
})
