import { begin, said } from '../shell/bench.ts'
import { expect, test } from '../shell/test.ts'

test('a click selects, and Details shows where it is', async ({ page }) => {
  const { click, field, details } = await begin(page, 'Moth Supper')
  await click(96, 96)
  await expect(details.getByText('Jumper 1', { exact: true })).toBeVisible()
  await expect(field('X')).toHaveValue('96')
  await expect(field('Y')).toHaveValue('96')
  await click(20, 330)
  await expect(details.getByText('Wardrobe', { exact: true })).toBeVisible()
})

test('dragging moves it, snaps to the grid, and is one step in Undo', async ({ page }) => {
  const { drag, click, field, undoes } = await begin(page, 'Moth Supper')
  await drag([96, 96], [163, 131])
  // Its right side is at 31 from its middle, and meets the left side of the Jumper at 224. That is nearer than 160.
  await expect(field('X')).toHaveValue('162')
  await expect(field('Y')).toHaveValue('128')
  await undoes('move Jumper')
  await page.getByRole('button', { name: /^Undo:/ }).click()
  await click(96, 96)
  await expect(field('X')).toHaveValue('96')
  await expect(page.getByRole('button', { name: 'Nothing to undo' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Redo: move Jumper' })).toBeVisible()
})

test('Alt ignores the grid', async ({ page }) => {
  const { drag, field } = await begin(page, 'Moth Supper')
  await drag([96, 96], [163, 131], 'Alt')
  // Firefox's pointer stands on whole pixels of the window, which are not those of the scene.
  for (const [name, wanted] of [
    ['X', 163],
    ['Y', 131],
  ] as const)
    await expect.poll(async () => Math.abs(Number(await field(name).inputValue()) - wanted)).toBeLessThan(2)
})

test('a click that shakes a little moves nothing', async ({ page }) => {
  const { at, field } = await begin(page, 'Moth Supper')
  const p = await at(100, 100)
  await page.mouse.move(p.x, p.y)
  await page.mouse.down()
  await page.mouse.move(p.x + 1, p.y + 1)
  await page.mouse.up()
  await expect(field('X')).toHaveValue('96')
  await expect(page.getByRole('button', { name: 'Nothing to undo' })).toBeDisabled()
})

test('a box from empty floor, Shift-click, and changing several together', async ({ page }) => {
  const { drag, click, details, field, undoes } = await begin(page, 'Moth Supper')
  await drag([30, 20], [460, 150])
  await expect(details.getByText('2 Jumpers', { exact: true })).toBeVisible()
  await expect(field('Y')).toHaveValue('96')
  await expect(field('X')).toHaveAttribute('placeholder', 'Mixed')
  await page.keyboard.down('Shift')
  await click(544, 128)
  await page.keyboard.up('Shift')
  await field('Size').fill('50')
  await field('Size').press('Enter')
  await undoes('change the size of 3 Jumpers')
  await expect(field('Size')).toHaveValue('50')
  await details.getByRole('textbox', { name: 'by', exact: true }).fill('8')
  await details.getByRole('textbox', { name: 'by', exact: true }).press('Enter')
  await details.getByRole('button', { name: 'Change each' }).click()
  await undoes('change the place of 3 Jumpers')
  await expect(field('X')).toHaveAttribute('placeholder', 'Mixed')
})

test('handles resize and turn', async ({ page }) => {
  const { click, drag, field } = await begin(page, 'Moth Supper')
  await click(96, 96)
  await drag([128, 128], [160, 160])
  await expect(field('Size')).toHaveValue('200')
  await page.getByRole('button', { name: /^Undo:/ }).click()
  const [size] = [await page.getByRole('button', { name: /^Zoom \d/ }).textContent()]
  const up = 22 / (Number.parseInt(size ?? '100', 10) / 100)
  await drag([96, 64 - up], [190, 96])
  await expect(field('Turn')).toHaveValue('90')
})

test('a Thing in hand is placed by each click, until Esc', async ({ page }) => {
  const { click, details, undoes } = await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: 'Mothball', exact: true }).click()
  await click(300, 60)
  // Not half way between two lines of the grid: engines round the pointer's place in their own ways.
  await click(204, 330)
  await undoes('place Mothball')
  await expect(details.getByText('4 Mothballs in 1 scene.')).toBeVisible()
  await expect(said(page)).toHaveText(/Mothball 4 added, X 208, Y \d+/)
  await page.keyboard.press('Escape')
  await click(300, 60)
  await expect(details.getByText('Mothball 3', { exact: true })).toBeVisible()
})

test('a Thing is dragged from the strip', async ({ page }) => {
  const { at, details } = await begin(page, 'Moth Supper')
  const from = await page.getByRole('button', { name: 'Mothball', exact: true }).boundingBox()
  const to = await at(300, 60)
  await page.mouse.move((from?.x ?? 0) + 30, (from?.y ?? 0) + 30)
  await page.mouse.down()
  await page.mouse.move(to.x - 40, to.y, { steps: 4 })
  await expect(page.locator('.carried')).toBeVisible()
  await page.mouse.move(to.x, to.y)
  await page.mouse.up()
  await expect(page.locator('.carried')).toHaveCount(0)
  await page.getByRole('button', { name: 'Mothball', exact: true }).click()
  await expect(details.getByText('3 Mothballs in 1 scene.')).toBeVisible()
})

test('pick up, then click to drop: no dragging', async ({ page }) => {
  const { click, field, undoes } = await begin(page, 'Moth Supper')
  await click(96, 96, { button: 'right' })
  await page.getByRole('menuitem', { name: 'Pick up' }).click()
  await click(256, 160)
  await expect(field('X')).toHaveValue('256')
  await expect(field('Y')).toHaveValue('160')
  await undoes('move Jumper')
  await click(256, 160, { button: 'right' })
  await page.getByRole('menuitem', { name: 'Pick up' }).click()
  await page.keyboard.press('Escape')
  await expect(field('X')).toHaveValue('256')
})

test('the menu names what overlaps, and selects all of a kind', async ({ page }) => {
  const { click, details } = await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: 'Crumb', exact: true }).click()
  await click(96, 96)
  await page.keyboard.press('Escape')
  await click(96, 96, { button: 'right' })
  const menu = page.getByRole('menu', { name: 'On the Stage' })
  await expect(menu.getByText('Here, front to back')).toBeVisible()
  await menu.getByRole('menuitem', { name: 'Jumper 1' }).click()
  await expect(details.getByText('Jumper 1', { exact: true })).toBeVisible()
  await click(416, 96, { button: 'right' })
  await page.getByRole('menuitem', { name: /Select all Jumpers \(5\)/ }).click()
  await expect(details.getByText('5 Jumpers', { exact: true })).toBeVisible()
})

test('copy, paste, duplicate and delete', async ({ page }) => {
  const { click, details, field } = await begin(page, 'Moth Supper')
  await click(96, 96)
  await page.keyboard.press('ControlOrMeta+c')
  await page.keyboard.press('ControlOrMeta+v')
  await expect(field('X')).toHaveValue('112')
  await expect(details.getByText('Jumper 6', { exact: true })).toBeVisible()
  await page.keyboard.press('Shift+D')
  await expect(field('X')).toHaveValue('128')
  await page.keyboard.press('Delete')
  await page.keyboard.press('ControlOrMeta+a')
  // The wardrobe's layer is locked, so it is not among them.
  await expect(said(page)).toHaveText('10 selected')
})

test('zoom keeps to its steps, Fit fits, and the wheel pans', async ({ page }) => {
  const { floor } = await begin(page, 'Moth Supper')
  const zoom = page.getByRole('button', { name: /^Zoom \d/ })
  await expect(zoom).toHaveText('103%')
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect(zoom).toHaveText('125%')
  await page.keyboard.press('Tab')
  await floor.focus()
  await page.keyboard.press('-')
  await expect(zoom).toHaveText('100%')
  await floor.hover()
  await page.mouse.wheel(0, 120)
  await page.keyboard.press('0')
  await expect(zoom).toHaveText('103%')
  await page.getByRole('button', { name: 'Paint' }).click()
  await expect(zoom).toHaveText(/^[89]\d%/)
})

test('tiles: the first stroke, rectangle, eraser and dropper', async ({ page }) => {
  const { drag, click, undoes } = await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: 'Paint' }).click()
  await page.getByRole('button', { name: 'Plain tiles' }).click()
  const tiles = page.getByRole('group', { name: 'Plain tiles' })
  await tiles.getByRole('button', { name: 'Tile 5, Solid' }).click()
  await drag([16, 16], [112, 16])
  await undoes('paint 4 tiles')
  await page.getByRole('radio', { name: 'Rectangle' }).click()
  await drag([16, 300], [80, 340])
  await undoes('paint 6 tiles')
  await page.getByRole('radio', { name: 'Eraser' }).click()
  await click(16, 16)
  await undoes('rub out 1 tile')
  await page.getByRole('radio', { name: /Pick a tile/ }).click()
  await click(48, 16)
  await expect(page.getByRole('radio', { name: 'Brush' })).toBeChecked()
  await expect(tiles.getByRole('button', { name: 'Tile 5, Solid' })).toHaveAttribute('aria-pressed', 'true')
})

test('Fill with a Thing: one in each square, skipping those that have one', async ({ page }) => {
  const { drag, undoes } = await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: 'Mothball', exact: true }).click()
  await page.getByRole('button', { name: 'Paint' }).click()
  await page.getByRole('radio', { name: 'Rectangle' }).click()
  await drag([16, 16], [112, 48])
  await undoes('add 8 Mothballs')
  await drag([16, 16], [144, 48])
  await undoes('add 2 Mothballs')
})

test('above a thousand, it asks first', async ({ page }) => {
  const { drag, details, undoes } = await begin(page, 'Moth Supper')
  await details.getByRole('textbox', { name: 'Wide' }).fill('3200')
  await details.getByRole('textbox', { name: 'Wide' }).press('Enter')
  await details.getByRole('textbox', { name: 'High' }).fill('1600')
  await details.getByRole('textbox', { name: 'High' }).press('Enter')
  await page.getByRole('button', { name: 'Mothball', exact: true }).click()
  await page.getByRole('button', { name: 'Paint' }).click()
  await page.getByRole('radio', { name: 'Fill', exact: true }).click()
  await drag([320, 180], [320, 180])
  const question = page.getByRole('dialog', { name: /Add 4\d\d\d Mothballs\?/ })
  await question.getByRole('button', { name: 'Cancel' }).click()
  await undoes('change the size of Wardrobe')
  await drag([320, 180], [320, 180])
  await question.getByRole('button', { name: 'Add them' }).click()
  await undoes('add 4998 Mothballs')
})

test('layers: add, hide, lock, and a locked one refuses', async ({ page }) => {
  const { click, details } = await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: 'Layer: Main' }).click()
  await page.getByRole('button', { name: 'Lock Main' }).click()
  await page.keyboard.press('Escape')
  await click(96, 96)
  await expect(details.getByText('Wardrobe', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /^Layer:/ }).click()
  await page.getByRole('button', { name: 'Unlock Main' }).click()
  await page.getByRole('button', { name: 'Layer', exact: true }).click()
  await page.keyboard.press('Escape')
  await click(96, 96)
  await expect(details.getByText('Jumper 1', { exact: true })).toBeVisible()
})

test('the grid: corners and centres of tiles, or as chosen', async ({ page }) => {
  const { click, drag, field, details } = await begin(page, 'Empty')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: 'Key', exact: true }).click()
  await expect(details.getByText('Not placed yet. Click the Stage.')).toBeVisible()
  await click(204, 204)
  await page.keyboard.press('Escape')
  await click(208, 208)
  await expect(field('X')).toHaveValue('208')
  await drag([208, 208], [283, 131])
  await expect(field('X')).toHaveValue('288')
  await expect(field('Y')).toHaveValue('128')
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByText('Snap to the grid and to edges').click()
  await page.keyboard.press('Escape')
  await drag([288, 128], [299, 141])
  await expect(field('X')).toHaveValue('299')
})

test('words have a box, dragged by its handles', async ({ page }) => {
  const { click, drag, details, undoes } = await begin(page, 'Empty')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByRole('button', { name: 'Words' }).click()
  await click(320, 176)
  await page.keyboard.press('Escape')
  await click(320, 176)
  // It is 160 wide, so its right side is 80 from the middle.
  await drag([400, 176], [440, 176])
  await undoes('change the words of Message')
  await expect(details.getByRole('textbox', { name: 'Wide' })).toHaveValue(/^(239|240|241)$/)
})

for (const follows of [false, true])
  test(`on a fixed layer the marks lie on the picture, wherever the view starts${follows ? ', also at what it follows' : ''}`, async ({
    page,
  }) => {
    const { details, field, floor, undoes } = await begin(page, 'Empty')
    for (const [name, value] of [
      ['Wide', '800'],
      ['High', '450'],
      ['X', '480'],
      ['Y', '270'],
    ] as const) {
      await details.getByRole('textbox', { name }).fill(value)
      await details.getByRole('textbox', { name }).press('Enter')
    }
    if (follows) {
      // Back to the corner by number, and at the same place as before by the Crab.
      await field('X').fill('320')
      await field('X').press('Enter')
      await page.getByRole('button', { name: 'New', exact: true }).click()
      await page.getByRole('button', { name: 'Crab', exact: true }).click()
      await expect(details.getByText('Not placed yet. Click the Stage.')).toBeVisible()
      await floor.focus()
      await page.keyboard.press('Enter')
      await undoes('place Crab')
      await page.keyboard.press('Escape')
      await page.keyboard.press('.')
      for (const [name, value] of [
        ['X', '480'],
        ['Y', '270'],
      ] as const) {
        await field(name).fill(value)
        await field(name).press('Enter')
      }
      await page.locator('.view-label').getByRole('button', { name: 'Follows nothing' }).click()
      await page.getByRole('menuitem', { name: 'Crab' }).click()
      await undoes('follow Crab with the view')
    }
    await page.getByRole('button', { name: /^Layer:/ }).click()
    await page.getByRole('button', { name: 'Scores', exact: true }).click()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'New', exact: true }).click()
    await page.getByRole('button', { name: 'Key', exact: true }).click()
    await expect(details.getByText('Not placed yet. Click the Stage.')).toBeVisible()
    await floor.focus()
    await page.keyboard.press('Enter')
    await undoes('place Key')
    await page.keyboard.press('Escape')
    await page.keyboard.press('.')
    await expect(field('X')).toHaveValue('336')
    const box = await floor.boundingBox()
    if (!box) throw new Error('There is no Stage')
    // Without the words in the corner, which have a blue line too, and without the label of the view, whose letters have
    // coloured edges on some computers.
    const label = await page.locator('.view-label').boundingBox()
    const top = (label?.y ?? box.y) + (label?.height ?? 0)
    const clip = { ...box, y: top, height: box.y + box.height - 40 - top }
    // The key is yellow. The blue frame round it must hold all of its yellow, and little else.
    const shot = `data:image/png;base64,${(await page.screenshot({ clip })).toString('base64')}`
    const { key, frame } = await page.evaluate(async (url) => {
      const image = await createImageBitmap(await (await fetch(url)).blob())
      const pen = new OffscreenCanvas(image.width, image.height).getContext('2d')
      if (!pen) throw new Error('No canvas')
      pen.drawImage(image, 0, 0)
      const { data } = pen.getImageData(0, 0, image.width, image.height)
      const boxOf = (is: (r: number, g: number, b: number) => boolean) => {
        const box = { x0: 1e9, y0: 1e9, x1: -1, y1: -1 }
        for (let i = 0; i < data.length; i += 4) {
          if (!is(data[i] as number, data[i + 1] as number, data[i + 2] as number)) continue
          const [x, y] = [(i / 4) % image.width, Math.floor(i / 4 / image.width)]
          box.x0 = Math.min(box.x0, x)
          box.y0 = Math.min(box.y0, y)
          box.x1 = Math.max(box.x1, x)
          box.y1 = Math.max(box.y1, y)
        }
        return box
      }
      return {
        key: boxOf((r, g, b) => r > 200 && g > 130 && g < 210 && b < 90),
        frame: boxOf((r, g, b) => r < 60 && g > 60 && g < 100 && b > 170),
      }
    }, shot)
    expect(key.x1).toBeGreaterThan(key.x0)
    expect(key.x0).toBeGreaterThanOrEqual(frame.x0)
    expect(key.x1).toBeLessThanOrEqual(frame.x1)
    expect(key.y1).toBeLessThanOrEqual(frame.y1)
    expect(frame.x1 - frame.x0).toBeLessThan(2.5 * (key.x1 - key.x0))
  })
