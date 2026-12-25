import { type Bench, begin, said } from '../shell/bench.ts'
import { expect, type Page, test } from '../shell/test.ts'

const shot = (page: Page, name: string) =>
  process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined

type Kind = 'ground' | 'gapped' | 'diamonds'
/** Pictures as makers have them, drawn in the page: eight tiles of 16, three with lines between them, blocks. */
async function picture(page: Page, kind: Kind, name = `${kind}.png`) {
  const data = await page.evaluate((what) => {
    const canvas = document.createElement('canvas')
    const pen = canvas.getContext('2d') as CanvasRenderingContext2D
    const size = { ground: [64, 32], gapped: [56, 20], diamonds: [256, 80] }[what] as [number, number]
    ;[canvas.width, canvas.height] = size
    if (what === 'diamonds') {
      // Two flat ones and two blocks, all 12 pixels above the bottom of their cells.
      ;['#6fae5c', '#d9c07a', '#b9814c', '#8d97a1'].forEach((colour, i) => {
        const [x, tall] = [i * 64, i > 1 ? 32 : 0]
        pen.fillStyle = colour
        pen.beginPath()
        for (const [px, py] of [
          [0, 52],
          [32, 68],
          [64, 52],
          [64, 52 - tall],
          [32, 36 - tall],
          [0, 52 - tall],
        ] as const)
          pen.lineTo(x + px, py)
        pen.fill()
      })
    } else {
      const [cell, margin, gap, count] = what === 'ground' ? [16, 0, 0, 8] : [16, 2, 2, 3]
      const colours = ['#5a9e4b', '#8a5a34', '#7d8790', '#c9a15b', '#3f7fae', '#a34d4d', '#d8d2b0', '#4b3b5e']
      for (let i = 0; i < count; i++) {
        const [x, y] = [margin + (i % 4) * (cell + gap), margin + Math.floor(i / 4) * (cell + gap)]
        pen.fillStyle = colours[i] as string
        pen.fillRect(x, y, cell, cell)
        pen.fillStyle = '#0003'
        for (let k = 0; k < 4; k++) pen.fillRect(x + ((k * 5 + i) % 13), y + ((k * 7 + 3) % 13), 3, 2)
      }
      // The last one is a post, with nothing beside it.
      if (what === 'ground') pen.clearRect(48, 16, 5, 16)
    }
    return canvas.toDataURL('image/png').split(',')[1] as string
  }, kind)
  return { name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') }
}
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Your own tiles' })
const number = (page: Page, name: string) => sheet(page).getByRole('textbox', { name, exact: true })
/** Is this point of the scene clearly more red than blue on the screen? */
const redOver = async ({ page, at }: Bench, x: number, y: number) => isRed(page, await at(x, y))
async function isRed(page: Page, p: { x: number; y: number }) {
  const clip = { x: p.x - 1, y: p.y - 1, width: 2, height: 2 }
  const url = `data:image/png;base64,${(await page.screenshot({ clip })).toString('base64')}`
  return page.evaluate(async (src) => {
    const image = new Image()
    image.src = src
    await image.decode()
    const pen = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D
    pen.drawImage(image, 0, 0, 1, 1)
    const [red = 0, , blue = 0] = pen.getImageData(0, 0, 1, 1).data
    // Green grass is a little more red than blue as well.
    return red > blue + 50
  }, url)
}
async function paint({ page }: Bench) {
  await page.getByRole('button', { name: 'Paint' }).click()
}
const bring = async (page: Page, files: Parameters<ReturnType<Page['getByLabel']>['setInputFiles']>[0]) =>
  page.getByLabel('Pictures of tiles').setInputFiles(files)

test('my own picture as tiles: guessed, marked, painted, and there again after a reload', async ({
  page,
}) => {
  const bench = await begin(page, 'Moth Supper')
  await paint(bench)
  await bring(page, await picture(page, 'ground', 'my_ground.png'))
  await expect(number(page, 'Columns')).toHaveValue('4')
  await expect(number(page, 'Rows')).toHaveValue('2')
  await expect(number(page, 'Name')).toHaveValue('my ground')
  await expect(sheet(page)).toContainText('One tile is 16 × 16 pixels, and 32 × 32 in the game. Soft')
  // The picture is on the paper, and so is the example.
  const third = sheet(page).getByRole('button', { name: /^Tile 3\b/ })
  await third.click()
  await expect(third).toHaveAccessibleName('Tile 3, Solid')
  await sheet(page).getByRole('radio', { name: 'One-way Ledge' }).click()
  await sheet(page)
    .getByRole('button', { name: /^Tile 4\b/ })
    .click()
  await expect(sheet(page)).toContainText('Tile 4 side by side, as in the game')
  await shot(page, 'own-tiles')
  await sheet(page).getByRole('button', { name: 'Add 8 tiles' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await bench.undoes('add the tiles my ground')
  const tiles = page.getByRole('group', { name: 'my ground' })
  await expect(tiles.getByRole('button')).toHaveCount(8)
  await tiles.getByRole('button', { name: 'Tile 3, Solid' }).click()
  await bench.drag([16, 16], [112, 16])
  await bench.undoes('paint 4 tiles')
  await tiles.getByRole('button', { name: 'Tile 4, One-way Ledge' }).click()
  await bench.click(48, 80)
  await shot(page, 'own-tiles-painted')
  // It keeps itself after a second.
  await page.waitForTimeout(1200)
  await page.reload()
  await page.getByRole('button', { name: 'Paint' }).click()
  await page.getByRole('radio', { name: /Pick a tile/ }).click()
  await bench.click(48, 16)
  await expect(
    page.getByRole('group', { name: 'my ground' }).getByRole('button', { name: 'Tile 3, Solid' }),
  ).toHaveAttribute('aria-pressed', 'true')
})

test('lines between the tiles are found, and numbers put a wrong guess right', async ({ page }) => {
  await paint(await begin(page, 'Moth Supper'))
  await bring(page, await picture(page, 'gapped'))
  await expect(number(page, 'Columns')).toHaveValue('3')
  await expect(number(page, 'Margin')).toHaveValue('2')
  await expect(number(page, 'Spacing')).toHaveValue('2')
  const type = async (name: string, value: string) => {
    await number(page, name).click()
    await page.keyboard.type(value)
    await page.keyboard.press('Enter')
  }
  await type('Rows', '2')
  await expect(sheet(page)).toContainText('so these tiles will leave gaps')
  await type('Rows', '1')
  await sheet(page).getByRole('button', { name: 'Tile 2', exact: true }).click()
  await expect(sheet(page).getByRole('button', { name: 'Tile 2, Solid' })).toBeVisible()
  await type('Columns', '4')
  await expect(sheet(page).getByRole('button', { name: 'Tile 2', exact: true })).toBeVisible()
  await type('Columns', '7')
  await expect(sheet(page).getByRole('alert')).toContainText('too small or too large')
  await expect(sheet(page).getByRole('button', { name: /^Add/ })).toBeDisabled()
  await type('Columns', '3')
  await type('Margin', '40')
  await expect(sheet(page).getByRole('alert')).toHaveText('That leaves no room for the tiles.')
  await expect(sheet(page).getByRole('button', { name: /^Add/ })).toBeDisabled()
  await type('Margin', '2')
  await type('Rows', '1')
  await expect(sheet(page).getByRole('button', { name: 'Add 3 tiles' })).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Plain tiles' })).toBeVisible()
})

test('several pictures are a tile each, in the order of their names, and a bad file is said', async ({
  page,
}) => {
  const bench = await begin(page, 'Moth Supper')
  await paint(bench)
  const svg = (name: string, colour: string) => ({
    name,
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="${colour}"/><circle cx="16" cy="16" r="7" fill="#fff8"/></svg>`,
    ),
  })
  await bring(page, [
    svg('snow 10.svg', '#4466aa'),
    svg('snow 2.svg', '#dfe9f2'),
    svg('snow 1.svg', '#a0b4c6'),
  ])
  await expect(sheet(page)).toContainText('One tile is 128 × 128 pixels, and 32 × 32 in the game. Sharp')
  // "snow 10" comes after "snow 2": the third is the blue one.
  const third = await sheet(page)
    .locator('.cells canvas')
    .evaluate((canvas) => {
      const pen = (canvas as HTMLCanvasElement).getContext('2d')
      return [...(pen?.getImageData(2 * 128 + 8, 8, 1, 1).data ?? [])]
    })
  expect(third).toEqual([68, 102, 170, 255])
  await number(page, 'Name').fill('Snow')
  await shot(page, 'own-tiles-several')
  await sheet(page).getByRole('button', { name: 'Add 3 tiles' }).click()
  await expect(page.getByRole('group', { name: 'Snow', exact: true }).getByRole('button')).toHaveCount(3)
  // Another set beside it.
  await page.getByRole('button', { name: 'More tiles' }).click()
  await expect(page.getByRole('button', { name: 'Your own picture' })).toBeVisible()
  await page.keyboard.press('Escape')
  await bring(page, { name: 'words.png', mimeType: 'image/png', buffer: Buffer.from('no picture') })
  await expect(page.locator('.floating')).toContainText('words.png could not be read as a picture.')
  await expect(sheet(page)).toHaveCount(0)
})

test('on a layer that is painted already: nothing is lost, and there are two ways on', async ({ page }) => {
  // Without the library a game from the side begins on plain tiles.
  await page.route('**/shelf/**', (route) => route.abort())
  const bench = await begin(page, 'Side-on')
  await paint(bench)
  await bring(page, await picture(page, 'ground', 'cliffs.png'))
  // Things fall here, so what fills its square is ground to stand on. The post is not.
  await expect(sheet(page).getByRole('button', { name: 'Tile 1, Solid' })).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: 'Tile 8', exact: true })).toBeVisible()
  await sheet(page).getByRole('button', { name: 'Add 8 tiles' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await bench.click(200, 100)
  await bench.undoes('add the tiles cliffs')
  const words = page.locator('.floating')
  await expect(words).toContainText('is painted with Plain tiles. A layer holds one set.')
  // Not a tile was touched: the wall, the ground and a step.
  expect(await redOver(bench, 16, 100)).toBe(false)
  expect(await redOver(bench, 200, 345)).toBe(true)
  expect(await redOver(bench, 176, 261)).toBe(true)
  await shot(page, 'own-tiles-mixed')
  await words.getByRole('button', { name: 'Paint over them' }).click()
  await expect(words).toContainText('The old ones are on a locked layer of their own now, Plain tiles.')
  // The third tile is grey: over the brown step it is seen, and the rest of the step is there.
  const tile = (name: string) => page.getByRole('group', { name: 'cliffs' }).getByRole('button', { name })
  await tile('Tile 3, Solid').click()
  await bench.click(176, 270)
  await bench.undoes('paint 1 tile')
  await page.mouse.move(5, 5)
  await expect.poll(() => redOver(bench, 176, 261)).toBe(false)
  expect(await redOver(bench, 208, 261)).toBe(true)
  await shot(page, 'own-tiles-over')
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('ControlOrMeta+z')
  await bench.undoes('add the tiles cliffs')
  await expect.poll(() => redOver(bench, 176, 261)).toBe(true)
  await tile('Tile 2, Solid').click()
  await bench.click(200, 100)
  await words.getByRole('button', { name: 'Repaint with tile 2' }).click()
  await expect(page.getByRole('button', { name: /^Undo: repaint/ })).toBeVisible()
  // The new tile is seen, where the ground was: brown, and not sky.
  await expect.poll(() => redOver(bench, 200, 340)).toBe(true)
  await expect.poll(() => redOver(bench, 16, 100)).toBe(true)
  await shot(page, 'own-tiles-repainted')
  // One step in Undo, and the grey walls and the wooden steps are there again.
  await page.keyboard.press('ControlOrMeta+z')
  await bench.undoes('add the tiles cliffs')
  await expect.poll(() => redOver(bench, 16, 100)).toBe(false)
  await expect.poll(() => redOver(bench, 176, 261)).toBe(true)
})

test('blocks for an isometric scene stand on their diamonds, and stack', async ({ page }) => {
  const bench = await begin(page, 'Isometric')
  await paint(bench)
  await bring(page, await picture(page, 'diamonds'))
  await expect(number(page, 'Columns')).toHaveValue('4')
  await expect(number(page, 'Rows')).toHaveValue('1')
  await expect(sheet(page).getByRole('button', { name: 'Tile 2', exact: true })).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: 'Tile 3, Solid' })).toBeVisible()
  await expect(sheet(page)).not.toContainText('different slant')
  await shot(page, 'own-blocks')
  await sheet(page).getByRole('button', { name: 'Add 4 tiles' }).click()
  await expect(sheet(page)).toHaveCount(0)
  // The middle of the pane is a corner of the ground's squares. A sand tile on the square above it reaches down to it.
  const pane = await bench.floor.boundingBox()
  if (!pane) throw new Error('There is no Stage')
  const [x, y] = [pane.x + pane.width / 2, pane.y + pane.height / 2]
  const zoom =
    Number.parseInt(
      (await page
        .getByText(/^\d+%$/)
        .first()
        .textContent()) ?? '',
      10,
    ) / 100
  await page.getByRole('button', { name: 'Tile 2', exact: true }).click()
  await page.mouse.click(x, y - 16 * zoom)
  await page.locator('.floating').getByRole('button', { name: 'Paint over them' }).click()
  await page.mouse.click(x, y - 16 * zoom)
  await page.mouse.move(5, 5)
  await expect.poll(() => isRed(page, { x, y: y - 16 * zoom })).toBe(true)
  // Were it not on the ground, it would reach up beyond the square. The cursor's outline ends below this point.
  expect(await isRed(page, { x, y: y - 40 * zoom })).toBe(false)
  expect(await isRed(page, { x, y: y + 7 * zoom })).toBe(false)
  await page.getByRole('radio', { name: 'Stack blocks' }).click()
  await page.getByRole('button', { name: 'Tile 3, Solid' }).click()
  await bench.floor.focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(said(page)).toHaveText(/2 blocks, top at 64\./)
  await shot(page, 'own-blocks-stacked')
})

test('the keyboard alone brings them in and marks them', async ({ page }) => {
  await paint(await begin(page, 'Moth Supper'))
  await bring(page, await picture(page, 'ground'))
  await sheet(page)
    .getByRole('button', { name: /^Tile 1\b/ })
    .focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowDown')
  const sixth = sheet(page).getByRole('button', { name: /^Tile 6\b/ })
  await expect(sixth).toBeFocused()
  await page.keyboard.press('Space')
  await expect(sixth).toHaveAccessibleName('Tile 6, Solid')
  await sheet(page).getByRole('button', { name: 'Add 8 tiles' }).focus()
  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('group', { name: 'ground' }).getByRole('button', { name: 'Tile 6, Solid' }),
  ).toBeVisible()
})

test('dropped on the painting tools it is tiles; and what is left over at the right is no tile', async ({
  page,
}) => {
  const bench = await begin(page, 'Moth Supper')
  await paint(bench)
  // Ten columns of 8 in 89 pixels: whoever counts from the width would find eleven. Only the second row has anything.
  await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    ;[canvas.width, canvas.height] = [89, 16]
    const pen = canvas.getContext('2d') as CanvasRenderingContext2D
    pen.fillStyle = '#d22'
    pen.fillRect(0, 8, 8, 8)
    pen.fillStyle = '#22d'
    pen.fillRect(8, 8, 8, 8)
    const bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1] as string), (each) =>
      each.charCodeAt(0),
    )
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File([bytes], 'odd.png', { type: 'image/png' }))
    document
      .querySelector('.palette')
      ?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }))
  })
  await expect(sheet(page)).toBeVisible()
  for (const [name, value] of [
    ['Columns', '10'],
    ['Rows', '2'],
  ] as const) {
    await number(page, name).click()
    await page.keyboard.type(value)
    await page.keyboard.press('Enter')
  }
  await expect(sheet(page)).toContainText('One tile is 8 × 8 pixels')
  await sheet(page).getByRole('button', { name: 'Add 12 tiles' }).click()
  await expect(sheet(page)).toHaveCount(0)
  const tiles = page.getByRole('group', { name: 'odd' })
  await expect(tiles.getByRole('button')).toHaveCount(12)
  // In hand is the first with something on it, and no Thing was made.
  await expect(tiles.getByRole('button', { pressed: true })).toHaveAccessibleName('Tile 11')
  await expect(page.locator('[data-pane="things"]').getByRole('button', { name: 'odd' })).toHaveCount(0)
  await bench.click(48, 200)
  await page.mouse.move(5, 5)
  await expect.poll(() => redOver(bench, 48, 200)).toBe(true)
})
