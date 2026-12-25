// Nobody walks out of sight: the view follows by itself where it must, and Play offers it where it does not.
import { begin } from '../shell/bench.ts'
import { expect, type Page, test } from '../shell/test.ts'

const LOST = 'Crab is out of sight.'
const shot = (page: Page, name: string) =>
  process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined
const follows = (page: Page, words: string) =>
  expect(page.getByRole('region', { name: 'Details' }).locator('.view')).toContainText(words)
/** Holds the arrow until the game's own clock is there. */
async function walk(page: Page, seconds: number) {
  await expect(page.locator('.play-figures')).toContainText(/0:0[1-9]|0:00\.[5-9]/, { timeout: 20_000 })
  await page.keyboard.down('ArrowRight')
  await expect
    .poll(
      async () => {
        const [, minutes, rest] =
          (await page.locator('.play-figures').textContent())?.match(/(\d+):(\d+\.\d+)/) ?? []
        return Number(minutes) * 60 + Number(rest)
      },
      { timeout: 60_000 },
    )
    .toBeGreaterThan(seconds)
}

test('the isometric start: its ground is larger than the view, and the view goes with the Crab', async ({
  page,
}) => {
  await begin(page, 'Isometric')
  await follows(page, 'Follows Crab')
  await page.getByRole('button', { name: /^Play/ }).click()
  await walk(page, 5)
  await expect(page.getByText(LOST)).toHaveCount(0)
  await shot(page, 'follow-isometric')
})

test('a scene that grows beyond the view: it follows the Crab, says so, and one Undo takes both back', async ({
  page,
}) => {
  const { field } = await begin(page, 'From above')
  await follows(page, 'Follows nothing')
  await field('Wide').fill('1600')
  await field('Wide').press('Enter')
  await follows(page, 'Follows Crab')
  const words = page.locator('.floating')
  await expect(words).toContainText('so the view follows Crab.')
  // It lies on the Stage: over no button of Details, nor of the Rulebook.
  const [strip, below, beside] = [
    await words.boundingBox(),
    await page.getByRole('region', { name: 'Details' }).boundingBox(),
    await page.getByRole('region', { name: 'Rulebook' }).boundingBox(),
  ]
  expect((strip?.y ?? 0) + (strip?.height ?? 999)).toBeLessThan(below?.y ?? 0)
  expect((strip?.x ?? 0) + (strip?.width ?? 9999)).toBeLessThan(beside?.x ?? 0)
  await shot(page, 'follow-grown')
  // Nor over the game.
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(words).toBeEmpty()
  await page.getByRole('button', { name: 'Stop' }).first().click()
  await page.getByRole('button', { name: /^Undo/ }).click()
  await expect(field('Wide')).toHaveValue('640')
  await follows(page, 'Follows nothing')
  await expect(page.getByRole('button', { name: 'Nothing to undo' })).toBeVisible()
})

test('who chose that it follows nobody keeps that; Play tells who is out of sight, and one button helps', async ({
  page,
}) => {
  const { field, details } = await begin(page, 'From above')
  await field('Wide').fill('1600')
  await field('Wide').press('Enter')
  await details.getByRole('button', { name: /Follows Crab/ }).click()
  await page.getByRole('menuitem', { name: /nothing/i }).click()
  await follows(page, 'Follows nothing')
  await field('Wide').fill('2400')
  await field('Wide').press('Enter')
  await follows(page, 'Follows nothing')
  await page.getByRole('button', { name: /^Play/ }).click()
  await walk(page, 3)
  await expect(page.getByText(LOST)).toBeVisible({ timeout: 30_000 })
  await shot(page, 'follow-lost')
  await page.getByRole('button', { name: 'Let the view follow Crab, and restart' }).click()
  await expect(page.getByText(LOST)).toHaveCount(0)
  await follows(page, 'Follows Crab')
  // The keys are the game's again, and nobody gets lost any more.
  await walk(page, 12)
  await expect(page.getByText(LOST)).toHaveCount(0)
  await shot(page, 'follow-helped')
})

test('whoever closes that message is left in peace', async ({ page }) => {
  const { field, details } = await begin(page, 'From above')
  await field('Wide').fill('1600')
  await field('Wide').press('Enter')
  await details.getByRole('button', { name: /Follows Crab/ }).click()
  await page.getByRole('menuitem', { name: /nothing/i }).click()
  await page.getByRole('button', { name: /^Play/ }).click()
  await walk(page, 3)
  const says = page.locator('.play-says .strip', { hasText: LOST })
  await says.getByRole('button', { name: /Close|Dismiss/ }).click({ timeout: 30_000 })
  await expect(says).toHaveCount(0)
  await page.waitForTimeout(500)
  await expect(says).toHaveCount(0)
})

test('in a side-on scene, "Moves by itself" walks to and fro, and has the name that the button said', async ({
  page,
}) => {
  const { click, details } = await begin(page, 'Side-on')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'New Thing' })
    .getByRole('button', { name: 'Slime', exact: true })
    .click()
  await click(400, 120)
  await shot(page, 'first-traits-side-on')
  await expect(
    details.getByRole('button', { name: 'Runs and jumps with the keys Platform Walker' }),
  ).toBeVisible()
  await details.getByRole('button', { name: 'Moves by itself, to and fro Platform Walker' }).click()
  const trait = details.getByRole('article', { name: 'Platform Walker' })
  await expect(trait).toContainText('Itself, to and fro')
  await shot(page, 'first-traits-chosen')
  await page.getByRole('button', { name: /^Play/ }).click()
  await expect(page.locator('.play-figures')).toContainText(/0:0[2-9]/, { timeout: 30_000 })
  await shot(page, 'first-traits-play')
})

test('a Chaser follows the one that the player steers; without one it says that it stands still, in Play too', async ({
  page,
}) => {
  const { click, details } = await begin(page, 'From above')
  const strip = page.locator('[data-pane="things"]')
  const trait = async (name: string) => {
    await details.getByRole('button', { name: 'Trait', exact: true }).click()
    await page
      .getByRole('dialog', { name: 'Add a trait' })
      .getByRole('button', { name: new RegExp(`^${name}`) })
      .click()
  }
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'New Thing' })
    .getByRole('button', { name: 'Slime', exact: true })
    .click()
  await click(500, 100)
  await trait('Chaser')
  const card = details.getByRole('article', { name: 'Chaser' })
  await expect(card).toContainText('Towards Crab')
  await page.getByRole('button', { name: /^Undo/ }).click()
  // Now nobody is steered.
  await strip.getByRole('button', { name: 'Crab' }).click()
  await details.getByText('Top-down Mover', { exact: true }).click()
  await strip.getByRole('button', { name: 'Slime' }).click()
  await trait('Chaser')
  await expect(card).toContainText('It stands still until it has somebody to follow.')
  await shot(page, 'chaser-aimless')
  await page.getByRole('button', { name: /^Play/ }).click()
  const says = page.locator('.play-says')
  await expect(says).toContainText('Slime is a Chaser with nobody to follow, so it stands still.', {
    timeout: 20_000,
  })
  await shot(page, 'chaser-aimless-play')
  await says.getByRole('button', { name: 'Choose whom' }).click()
  await card.locator('.whom button').click()
  await page.getByRole('option', { name: 'Crab' }).click()
  await expect(says).not.toContainText('nobody to follow')
  await expect(card).toContainText('Towards Crab')
})

test('with a Thing in hand, a ghost shows where a click puts it, and only then', async ({ page }) => {
  const { at, click, floor } = await begin(page, 'From above')
  const ghost = page.locator('.floor .ghost')
  const crab = page.locator('[data-pane="things"]').getByRole('button', { name: 'Crab' })
  const p = await at(400, 100)
  await page.mouse.move(p.x, p.y)
  await expect(ghost).toHaveCount(0)
  await crab.click()
  await page.mouse.move(p.x, p.y)
  await expect(ghost).toBeVisible()
  await shot(page, 'ghost')
  const box = await ghost.boundingBox()
  expect(Math.abs((box?.x ?? 0) + (box?.width ?? 0) / 2 - p.x)).toBeLessThan(30)
  await page.mouse.click(p.x, p.y)
  await expect(page.getByRole('button', { name: /^Undo: place/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.move(p.x + 3, p.y)
  await expect(ghost).toHaveCount(0)
  await click(400, 100)
  await expect(page.getByRole('region', { name: 'Details' })).toContainText('This Crab')
  await crab.click()
  await floor.hover()
  await expect(ghost).toBeVisible()
  await page.getByRole('button', { name: 'Share' }).hover()
  await expect(ghost).toHaveCount(0)
})

test('Esc ends placing wherever the focus is, and the next click places nothing', async ({ page }) => {
  const { details, click, floor } = await begin(page, 'Moth Supper')
  const strip = page.locator('[data-pane="things"]')
  const undo = page.getByRole('button', { name: /^(Undo:|Nothing to undo)/ })
  const placing = page.getByText('Click to place Crumb. Esc to stop.')
  const ends = async () => {
    await page.keyboard.press('Escape')
    await expect(placing).toHaveCount(0)
    const before = await undo.getAttribute('aria-label')
    await click(330, 250)
    expect(await undo.getAttribute('aria-label')).toBe(before)
    await page.keyboard.press('Escape')
  }
  const take = async () => {
    await strip.getByRole('button', { name: 'Crumb', exact: true }).click()
    await expect(placing).toBeVisible()
    await floor.hover()
  }
  await test.step('after a click on a rule', async () => {
    await take()
    await page
      .getByRole('region', { name: 'Rulebook' })
      .locator('.rb-rule')
      .first()
      .click({ position: { x: 12, y: 12 } })
    await expect(page.getByRole('region', { name: 'Rulebook' }).locator(':focus')).toHaveCount(1)
    await ends()
  })
  await test.step('in a field of Details', async () => {
    await take()
    await details.getByRole('textbox', { name: 'Name' }).click()
    await ends()
  })
  await test.step('on a button at the top', async () => {
    await take()
    await page.getByRole('button', { name: 'Share' }).focus()
    await ends()
  })
  await test.step('but in a dialog it closes the dialog, and in a word it takes back the word', async () => {
    await take()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(placing).toBeVisible()
    for (const open of ['the Finder', 'New Thing']) {
      if (open === 'the Finder') await page.keyboard.press('?')
      else await page.getByRole('button', { name: 'New', exact: true }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(placing).toBeVisible()
    }
    await details.getByRole('textbox', { name: 'Name' }).click()
    await page.keyboard.type('s')
    await page.keyboard.press('Escape')
    await expect(details.getByRole('textbox', { name: 'Name' })).toHaveValue('Crumb')
  })
  await test.step('and on the Stage one Esc puts down the brush, and only the next the Thing', async () => {
    await take()
    await page.getByRole('button', { name: 'Paint' }).click()
    await page.getByRole('radio', { name: 'Brush' }).click()
    await click(330, 250)
    await page.keyboard.press('Escape')
    await expect(placing).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(placing).toHaveCount(0)
  })
})

test('a click into a number takes all of it, the next places the cursor; and who leaves the scene is missed', async ({
  page,
}) => {
  const { click, field } = await begin(page, 'Moth Supper')
  await click(96, 96)
  await field('X').click()
  await page.keyboard.type('150')
  await page.keyboard.press('Enter')
  await expect(field('X')).toHaveValue('150')
  // Enter has finished it, so this is a first click again.
  await page.waitForTimeout(600)
  await field('X').click()
  await page.keyboard.type('200')
  await page.keyboard.press('Enter')
  await expect(field('X')).toHaveValue('200')
  await expect(page.locator('.floating')).toBeEmpty()
  await page.keyboard.press('Tab')
  const box = await field('X').boundingBox()
  if (!box) throw new Error('There is no field')
  // Pulled over the last digit alone, from its right: that part is taken and not the whole.
  const { from, digit } = await field('X').evaluate((input) => {
    const style = getComputedStyle(input)
    const pen = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D
    pen.font = style.font
    const left = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.borderLeftWidth)
    return { from: left, digit: pen.measureText('0').width }
  })
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + from + digit * 3.6, y)
  await page.mouse.down()
  await page.mouse.move(box.x + from + digit * 2.4, y)
  await page.mouse.move(box.x + from + digit * 2.1, y)
  await page.mouse.up()
  await page.keyboard.type('4')
  await page.keyboard.press('Enter')
  await expect(field('X')).toHaveValue('204')
  // The button, as the key in a field is the browser's own.
  await page.getByRole('button', { name: /^Undo:/ }).click()
  await expect(field('X')).toHaveValue('200')
  await page.keyboard.press('Tab')
  await field('X').click()
  await page.waitForTimeout(600)
  // To the right of the digits.
  // Twice, for a cursor that is there already stays one.
  for (let i = 0; i < 2; i++) {
    await field('X').click({ position: { x: box.width - 6, y: 12 } })
    await page.waitForTimeout(600)
  }
  await page.keyboard.type('00')
  await page.keyboard.press('Enter')
  await expect(field('X')).toHaveValue('20000')
  const words = page.locator('.floating')
  await expect(words).toContainText('Jumper is outside the scene now, where nobody sees it.')
  await shot(page, 'went-out')
  await words.getByRole('button', { name: 'Undo' }).click()
  await expect(field('X')).toHaveValue('200')
  await expect(words).toBeEmpty()
  // The list of all of them says the same.
  await page.getByRole('button', { name: /^Placement list/ }).click()
  const inList = page.getByRole('textbox', { name: /^X of Jumper/ }).first()
  await inList.click()
  await page.keyboard.type('9000')
  await page.keyboard.press('Enter')
  await expect(words).toContainText('Jumper is outside the scene now, where nobody sees it.')
})

test('a name is taken whole by the first click; growing out of the scene is said; a new ball starts gently upwards', async ({
  page,
}) => {
  const { details, field, click } = await begin(page, 'Moth Supper')
  await page.locator('[data-pane="things"]').getByRole('button', { name: 'Mothball', exact: true }).click()
  const name = details.getByRole('textbox', { name: 'Name' })
  await name.click()
  await page.keyboard.type('Ball')
  await page.keyboard.press('Enter')
  await expect(name).toHaveValue('Ball')
  await page.keyboard.press('Escape')
  // A Jumper at the upper left corner grows beyond it.
  await click(96, 96)
  for (const [what, value] of [
    ['X', '8'],
    ['Y', '8'],
  ] as const) {
    await field(what).click()
    await page.keyboard.type(value)
    await page.keyboard.press('Enter')
  }
  await expect(page.locator('.floating')).toContainText('Most of Jumper is outside the scene now')
  await page.locator('.floating').getByRole('button', { name: 'Undo' }).click()
  await expect(field('Y')).toHaveValue('96')
  await page.keyboard.press('Escape')
  // Bouncer from the list of traits.
  await page.locator('[data-pane="things"]').getByRole('button', { name: 'Crumb', exact: true }).click()
  await details.getByRole('button', { name: 'Trait', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Bouncer/ })
    .click()
  await expect(details).toContainText('130 px/s')
})
