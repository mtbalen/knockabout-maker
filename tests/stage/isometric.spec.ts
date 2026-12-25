import { begin, said } from '../shell/bench.ts'
import { expect, test } from '../shell/test.ts'

test('the keyboard alone: the cursor goes along the ground, stacks blocks and says so', async ({ page }) => {
  const { floor, undoes } = await begin(page, 'Isometric')
  await page.getByRole('button', { name: 'Paint' }).click()
  await page.getByRole('radio', { name: 'Stack blocks' }).click()
  await page.getByRole('button', { name: 'Tile 5, Solid' }).click()
  await floor.focus()
  await page.keyboard.press('ArrowRight')
  await expect(said(page)).toHaveText(/^Column \d+, row \d+\. Tile 1\.$/)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await undoes('stack a block')
  await expect(said(page)).toHaveText(/2 blocks, top at 64\./)
  const before = Number(/Column (\d+)/.exec((await said(page).textContent()) ?? '')?.[1])
  await page.keyboard.press('ArrowRight')
  await expect(said(page)).toHaveText(new RegExp(`Column ${before + 1},`))
  await page.keyboard.press('ArrowLeft')
  await page.getByRole('radio', { name: 'Take off a block' }).click()
  await floor.focus()
  await page.keyboard.press('Enter')
  await expect(said(page)).toHaveText(/1 block, top at 32\./)
})

test('raising, lowering and putting on top', async ({ page }) => {
  const { floor, details, field, undoes } = await begin(page, 'Isometric')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: 'Crate', exact: true }).click()
  await expect(details.getByText('Not placed yet. Click the Stage.')).toBeVisible()
  await floor.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(details.getByText('2 Crates in 1 scene.')).toBeVisible()
  await page.keyboard.press('Escape')
  // The Crab stands there already. The last one placed is a Crate.
  await page.keyboard.press(',')
  await expect(field('Height')).toHaveValue('0')
  await page.keyboard.press('PageUp')
  await expect(field('Height')).toHaveValue('8')
  await undoes('raise Crate')
  await page.keyboard.press('PageDown')
  await page.keyboard.press('PageDown')
  await expect(field('Height')).toHaveValue('0')
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Put on top' }).click()
  await expect(field('Height')).not.toHaveValue('0')
  await expect(said(page)).toHaveText(/height \d+$/)
  await page.keyboard.press('ArrowRight')
  await expect(said(page)).toHaveText(/, east$/)
})

test('the ready-made Crate is a block here, and a flat picture in a flat scene', async ({ page }) => {
  const portrait = async () => {
    await page.getByRole('button', { name: 'New', exact: true }).click()
    const crate = page.getByRole('dialog', { name: 'New Thing' }).getByRole('button', { name: 'Crate' })
    return { crate, picture: await crate.locator('img').getAttribute('src') }
  }
  await begin(page, 'Empty')
  const { picture: flat } = await portrait()
  await page.keyboard.press('Escape')
  const { details, field, floor, undoes } = await begin(page, 'Isometric')
  const { crate, picture } = await portrait()
  expect(picture).not.toBe(flat)
  await crate.click()
  await floor.focus()
  await page.keyboard.press('Enter')
  await undoes('place Crate')
  // One square of the ground, and as tall as the crates among the tiles.
  await details.getByRole('button', { name: /^More about the shape/ }).click()
  await expect(field('Solid height')).toHaveValue('32')
  await expect(field('Wide')).toHaveValue('32')
})

test('traits for side-on scenes explain themselves', async ({ page }) => {
  await begin(page, 'Isometric')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: 'Star', exact: true }).click()
  await page.getByRole('button', { name: 'Trait', exact: true }).click()
  await page.getByRole('button', { name: /Platform Walker.*Not in isometric scenes/ }).click()
  await expect(page.getByText(/needs a side-on scene, where down the screen means falling/)).toBeVisible()
  await page.getByRole('button', { name: 'Use Top-down Mover' }).click()
  await expect(page.getByRole('article', { name: 'Top-down Mover' })).toBeVisible()
})

test('a layer that lies on the ground: only where that means something, and undone in one step', async ({
  page,
}) => {
  await begin(page, 'Isometric')
  const more = async () => {
    await page.getByRole('button', { name: 'Layer: Main' }).click()
    await page.getByRole('button', { name: 'More about Main' }).click()
  }
  await more()
  const lies = page.getByRole('checkbox', { name: 'Lies on the ground' })
  await expect(lies).not.toBeChecked()
  await page.getByText('Lies on the ground').click()
  await expect(lies).toBeChecked()
  // A layer of the screen has no ground.
  await page.getByText('Fixed to the screen, for scores and buttons').click()
  await expect(lies).toBeHidden()
  await page.getByText('Fixed to the screen, for scores and buttons').click()
  await expect(lies).toBeChecked()
  await page.keyboard.press('Escape')
  for (let i = 0; i < 2; i++) await page.keyboard.press('ControlOrMeta+z')
  await expect(page.getByRole('button', { name: 'Undo: change the order of Main' })).toBeVisible()
  await page.keyboard.press('ControlOrMeta+z')
  await more()
  await expect(lies).not.toBeChecked()
})

test('changing the view keeps everything, and is one step', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: /^Scene:/ }).click()
  await page.getByRole('button', { name: 'Change view of Wardrobe' }).click()
  const question = page.getByRole('dialog', { name: 'Change the view of Wardrobe' })
  await expect(question.getByText('A 32 px square becomes a diamond of 64 × 32.')).toBeVisible()
  await question.getByRole('button', { name: 'Make it isometric' }).click()
  await expect(page.getByText(/^Isometric, 640 × 360, 10 Copies/)).toBeVisible()
  await expect(question).toBeHidden()
  // Focus goes back to where the question was asked.
  await expect(page.getByRole('button', { name: 'Change view of Wardrobe' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('img', { name: /^North is/ })).toBeVisible()
  await page.getByRole('button', { name: 'Undo: make Wardrobe isometric' }).click()
  await expect(page.getByRole('img', { name: /^North is/ })).toHaveCount(0)
})
