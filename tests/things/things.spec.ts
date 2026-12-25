import { begin } from '../shell/bench.ts'
import { expect, test } from '../shell/test.ts'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC',
  'base64',
)

test('a trait: one plain line, its main settings, and the rest behind More', async ({ page }) => {
  const { undoes } = await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: 'Crumb', exact: true }).click()
  const mover = page.getByRole('article', { name: 'Top-down Mover' })
  await expect(mover.getByText('Player 1, 190 px/s')).toBeVisible()
  await mover.getByRole('button', { name: /^Settings/ }).click()
  const settings = page.getByRole('dialog', { name: 'Settings of Top-down Mover' })
  await expect(settings.getByRole('textbox', { name: /Hop height/ })).toBeHidden()
  await settings.getByRole('button', { name: /^More/ }).click()
  await expect(settings.getByRole('textbox', { name: /Hop height/ })).toBeVisible()
  await settings.getByRole('textbox', { name: /Top speed/ }).fill('250')
  await settings.getByRole('textbox', { name: /Top speed/ }).press('Enter')
  await undoes('change Top-down Mover of Crumb')
  await page.keyboard.press('Escape')
  await expect(mover.getByText('Player 1, 250 px/s')).toBeVisible()
})

test('a second movement trait starts off, and says why', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: 'Crumb', exact: true }).click()
  await page.getByRole('button', { name: 'Trait', exact: true }).click()
  await page.getByRole('button', { name: /^Bouncer/ }).click()
  await expect(
    page.getByText(/Bouncer is added, but off: Crumb already moves by Top-down Mover/),
  ).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Bouncer is on' })).not.toBeChecked()
  await page.getByRole('button', { name: 'Use Bouncer' }).click()
  await expect(page.getByRole('checkbox', { name: 'Bouncer is on' })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'Top-down Mover is on' })).not.toBeChecked()
})

test('one Copy may differ from its Thing, and be put back', async ({ page }) => {
  const { click } = await begin(page, 'Moth Supper')
  await click(96, 224)
  await page.getByRole('button', { name: 'Settings of Bouncer' }).click()
  const settings = page.getByRole('dialog', { name: 'Settings of Bouncer' })
  await settings.getByRole('radio', { name: 'This Mothball' }).click()
  await settings.getByRole('textbox', { name: /^Speed \(/ }).fill('30')
  await settings.getByRole('textbox', { name: /^Speed \(/ }).press('Enter')
  await expect(settings.getByRole('button', { name: 'Put Speed back' })).toBeVisible()
  await settings.getByRole('radio', { name: 'Every Mothball' }).click()
  await expect(settings.getByRole('textbox', { name: /^Speed \(/ })).toHaveValue('90')
  await settings.getByRole('radio', { name: 'This Mothball' }).click()
  await settings.getByRole('button', { name: 'Put Speed back' }).click()
  await expect(settings.getByRole('textbox', { name: /^Speed \(/ })).toHaveValue('90')
})

test('Values: added, renamed, and different for one Copy', async ({ page }) => {
  const { click, details } = await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: 'Jumper', exact: true }).click()
  await details.getByRole('button', { name: 'Value', exact: true }).click()
  await details.getByRole('button', { name: 'About Value' }).click()
  await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Points')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Jumper', exact: true }).focus()
  await page.keyboard.press('Escape')
  await click(96, 96)
  const [own] = await details.getByRole('textbox', { name: 'Points' }).all()
  await own?.fill('25')
  await own?.press('Enter')
  await expect(details.getByRole('button', { name: 'Put Points back' })).toBeVisible()
  await click(416, 96)
  await expect(details.getByRole('textbox', { name: 'Points' }).first()).toHaveValue('0')
})

test('deleting a Thing in use says what follows, and can be undone', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: 'Jumper', exact: true }).click()
  await page.keyboard.press('Delete')
  await expect(
    page.getByText('Jumper is deleted. It was in 1 scene and 2 rules. Those rules are now unfinished.'),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Jumper', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Jumper', exact: true })).toBeVisible()
})

test('the full list: search, counts, Groups, and Keep open is remembered', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: 'All 5' }).click()
  const list = page.getByRole('navigation', { name: 'All Things' })
  await expect(list.getByRole('button', { name: /^Jumper 5/ })).toBeVisible()
  await list.getByRole('searchbox').fill('moth')
  await expect(list.getByRole('button', { name: /^Jumper/ })).toHaveCount(0)
  await list.getByRole('searchbox').fill('')
  await list.getByRole('button', { name: 'Group', exact: true }).click()
  await page.getByRole('region', { name: 'Details' }).getByText('Mothball').click()
  await expect(list.getByRole('button', { name: /^Group 1/ })).toBeVisible()
  await list.getByText('Keep open').click()
  // The stored copy is written within a second.
  await page.waitForTimeout(1200)
  await page.reload()
  await expect(page.getByRole('navigation', { name: 'All Things' })).toBeVisible()
})

test('a picture from the computer becomes a Thing, and a bad file is refused in words', async ({ page }) => {
  await begin(page, 'Empty')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  const input = page.getByLabel('Picture files')
  await input.setInputFiles([
    { name: 'red_square.png', mimeType: 'image/png', buffer: PNG },
    { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') },
  ])
  await expect(page.getByRole('button', { name: 'red square', exact: true })).toBeVisible()
  await expect(page.getByText(/broken\.png could not be read as a picture/)).toBeVisible()
  await expect(page.locator('[data-thing] img')).toHaveCount(1)
})

test('a name: each letter is kept, all are one step, and Esc takes them back', async ({ page }) => {
  const { details } = await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: 'Crumb', exact: true }).click()
  const name = details.getByRole('textbox', { name: 'Name' })
  await name.fill('')
  await name.pressSequentially('Max')
  await expect(page.locator('[data-thing]').getByText('Max', { exact: true })).toBeVisible()
  await name.press('Escape')
  await expect(name).toHaveValue('Crumb')
  await expect(page.getByRole('button', { name: 'Nothing to undo' })).toBeDisabled()
  await name.fill('')
  await name.pressSequentially('Max')
  await name.press('Enter')
  await page.getByRole('button', { name: /^Undo:/ }).click()
  await expect(name).toHaveValue('Crumb')
  // Deleted letter by letter and left empty: not "C".
  await name.focus()
  for (let n = 0; n < 5; n++) await name.press('End').then(() => name.press('Backspace'))
  await name.press('Tab')
  await expect(name).toHaveValue('Crumb')
})

test('a new Thing is offered its first traits in plain words, and the list ends with what does not suit', async ({
  page,
}) => {
  const { details } = await begin(page, 'From above')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: 'Star', exact: true }).click()
  await expect(details.getByText(/It stays where you put it/)).toBeVisible()
  await details.getByRole('button', { name: 'Trait', exact: true }).click()
  const list = page.getByRole('dialog', { name: 'Add a trait' })
  await expect(list.getByRole('heading').last()).toHaveText('For side-on scenes')
  await expect(list.getByRole('button').last()).toHaveText(/^One-way Ledge/)
  await expect(list.getByRole('button').first()).toHaveText(/^Top-down Mover/)
  await expect(list.getByRole('button', { name: /^Straight on/ })).toBeVisible()
  // It may still be chosen, and then says what will happen.
  await list.getByRole('button', { name: /^Platform Walker/ }).click()
  await expect(details.getByText(/It will fall: nothing in this scene is Solid/)).toBeVisible()
  await page.getByRole('button', { name: /^Undo:/ }).click()
  await details.getByRole('button', { name: 'Walks with the arrow keys' }).click()
  await expect(page.getByRole('checkbox', { name: 'Top-down Mover is on' })).toBeChecked()
  await expect(details.getByText(/It stays where you put it/)).toBeHidden()
})
