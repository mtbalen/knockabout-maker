// Where the view starts, in games larger than one screen, and what it follows: spec 04 section 3.3.
import type { Page } from '@playwright/test'
import { type Bench, begin, said } from '../shell/bench.ts'
import { faults } from '../shell/faults.ts'
import { expect, test } from '../shell/test.ts'

const shot = (page: Page, name: string) =>
  process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined
const mover = (page: Page) => page.getByRole('button', { name: 'The view starts here' })
const label = (page: Page) => page.locator('.view-label')

async function letGo(page: Page, details: Bench['details']) {
  await details.getByRole('button', { name: /Follows Crab/ }).click()
  await page.getByRole('menuitem', { name: /nothing/i }).click()
}
/** Twice as wide and twice as high as the screen. The view would now follow the Crab, but here nobody wants that. */
async function widen({ page, field, details }: Bench) {
  await page.keyboard.press('Escape')
  for (const [name, size] of [
    ['Wide', '1280'],
    ['High', '720'],
  ] as const) {
    await field(name).fill(size)
    await field(name).press('Enter')
  }
  await letGo(page, details)
  await page.getByRole('button', { name: 'Fit', exact: true }).click()
}
async function pull(page: Page, dx: number, dy: number, hold?: string) {
  const box = await mover(page).boundingBox()
  if (!box) throw new Error('There is no label')
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  if (hold) await page.keyboard.down(hold)
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8)
  return async () => {
    await page.mouse.up()
    if (hold) await page.keyboard.up(hold)
  }
}

test('the view is moved by its label, kept inside the scene, and by numbers', async ({ page }) => {
  const bench = await begin(page, 'From above')
  const { details, field, undoes, floor } = bench
  await page.keyboard.press('Escape')
  // One screen: there is nothing to move.
  await expect(details.getByText('The whole scene is seen at once, so the view rests.')).toBeVisible()
  await expect(label(page)).toHaveCount(0)
  await expect(field('X')).toHaveCount(0)
  await widen(bench)
  await expect(label(page)).toBeVisible()
  await expect(field('X')).toHaveValue('320')
  await shot(page, 'view-0')
  await (await pull(page, 80, 40))()
  await undoes('move the start of the view in Scene 1')
  const x = Number(await field('X').inputValue())
  // 80 pixels of the pane, where a pixel of the scene is a little more than half of one.
  expect(x).toBeGreaterThan(440)
  expect(x).toBeLessThan(490)
  // Its edges are on the lines of the tiles, unless Alt is held.
  expect((x - 320) % 32).toBe(0)
  await expect(said(page)).toHaveText(new RegExp(`^The view starts at X ${x}, Y \\d+$`))
  await shot(page, 'view-1')
  // Far beyond the corner, it stops where all it shows is scene.
  await (await pull(page, 500, 330))()
  await expect(field('X')).toHaveValue('960')
  await expect(field('Y')).toHaveValue('540')
  // With Alt it goes anywhere, by single pixels.
  await (await pull(page, -53, -31, 'Alt'))()
  const free = Number(await field('X').inputValue())
  expect((free - 320) % 32).not.toBe(0)
  await page.keyboard.press('ControlOrMeta+z')
  await (await pull(page, 500, 330, 'Alt'))()
  await expect(field('X')).toHaveValue('960')
  await expect(field('Y')).toHaveValue('540')
  // Esc in the middle leaves it.
  const letGo = await pull(page, -100, -60)
  await expect(field('X')).not.toHaveValue('960')
  await page.keyboard.press('Escape')
  await expect(field('X')).toHaveValue('960')
  await letGo()
  await expect(field('X')).toHaveValue('960')
  await page.keyboard.press('ControlOrMeta+z')
  await expect(field('X')).toHaveValue(String(x))
  await field('X').fill('333')
  await field('X').press('Enter')
  await undoes('move the start of the view in Scene 1')
  // It is not in the way of other work.
  await page.getByRole('button', { name: 'Paint' }).click()
  await expect(label(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Paint' }).click()
  await expect(label(page)).toBeVisible()
  // A click on it moves nothing, nor does a hand that shakes.
  await floor.click({ position: { x: 5, y: 200 } })
  await mover(page).click()
  await expect(field('X')).toHaveValue('333')
  // It has the focus then, in every browser, so the arrow keys move it.
  await expect(mover(page)).toBeFocused()
  // Let go is let go: Esc now goes back to the Stage.
  await page.keyboard.press('Escape')
  await expect(floor).toBeFocused()
  await (await pull(page, 2, 1))()
  await expect(field('X')).toHaveValue('333')
})

test('keys alone: moving the view, and choosing what it follows', async ({ page }) => {
  const bench = await begin(page, 'From above')
  const { details, field, undoes, floor } = bench
  await widen(bench)
  await mover(page).focus()
  await page.keyboard.press('ArrowRight')
  await expect(said(page)).toHaveText('The view starts at X 321, Y 180')
  await page.keyboard.press('Shift+ArrowDown')
  await expect(field('Y')).toHaveValue('212')
  // At the edge it stays.
  await page.keyboard.press('Shift+ArrowLeft')
  await expect(field('X')).toHaveValue('320')
  // Presses in a row are one step back.
  await page.keyboard.press('ControlOrMeta+z')
  await expect(field('Y')).toHaveValue('180')
  await page.keyboard.press('Escape')
  await expect(floor).toBeFocused()

  await label(page).getByRole('button', { name: 'Follows nothing' }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('menuitem', { name: 'Crab' }).focus()
  await page.keyboard.press('Enter')
  await undoes('follow Crab with the view')
  await expect(said(page)).toHaveText('The view follows Crab')
  await expect(mover(page)).toHaveCount(0)
  await expect(label(page).getByRole('button', { name: 'Follows Crab' })).toBeVisible()
  await expect(details.getByText('It starts where Crab is. Crab is followed in every scene.')).toBeVisible()
  await shot(page, 'view-2')
  expect(await faults(page)).toEqual([])
})

test('the frame goes with what is followed, and the game shows the same', async ({ page }) => {
  const bench = await begin(page, 'From above')
  const { floor, field, undoes } = bench
  await widen(bench)
  await label(page).getByRole('button', { name: 'Follows nothing' }).click()
  await page.getByRole('menuitem', { name: 'Crab' }).click()
  await undoes('follow Crab with the view')
  const before = await label(page).boundingBox()
  await expect(page.getByRole('application').locator('.mover')).toHaveCount(0)
  await floor.focus()
  await page.keyboard.press('.')
  await field('X').fill('800')
  await field('X').press('Enter')
  const after = await label(page).boundingBox()
  expect((after?.x ?? 0) - (before?.x ?? 0)).toBeGreaterThan(100)
  // The small picture of the scene shows the Crab too, which stands far from where the scene's own number points.
  await page.getByRole('button', { name: /^Scene:/ }).click()
  const picture = page.locator('.scenes .picture img')
  await expect(picture).toHaveCount(1)
  await expect
    .poll(() =>
      picture.evaluate(async (image: HTMLImageElement) => {
        await image.decode()
        const canvas = document.createElement('canvas')
        Object.assign(canvas, { width: image.naturalWidth, height: image.naturalHeight })
        const pen = canvas.getContext('2d')
        pen?.drawImage(image, 0, 0)
        const data = pen?.getImageData(0, 0, canvas.width, canvas.height).data ?? []
        let red = 0
        for (let i = 0; i < data.length; i += 4)
          if ((data[i] ?? 0) > 200 && (data[i + 1] ?? 0) < 120 && (data[i + 2] ?? 0) < 100) red++
        return red
      }),
    )
    .toBeGreaterThan(100)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^Play/ }).click()
  await page.waitForTimeout(800)
  await shot(page, 'view-3')
  await page.getByRole('button', { name: /^Stop/ }).first().click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await label(page).getByRole('button', { name: 'Follows Crab' }).click()
  await page.getByRole('menuitem', { name: 'Nothing' }).click()
  await undoes('let the view rest')
  await expect(mover(page)).toBeVisible()
})

test('while a path is drawn the label is not in its way', async ({ page }) => {
  const bench = await begin(page, 'From above')
  await widen(bench)
  await bench.floor.focus()
  await page.keyboard.press('.')
  await bench.details.getByRole('button', { name: 'Draw a path' }).click()
  await expect(label(page)).toHaveCount(0)
  await bench.details.getByRole('button', { name: 'Done' }).click()
  await expect(label(page)).toBeVisible()
})

test('isometric: the label moves the view along the picture', async ({ page }) => {
  const { field, undoes, details } = await begin(page, 'Isometric')
  await page.keyboard.press('Escape')
  await letGo(page, details)
  const [x, y] = [Number(await field('X').inputValue()), Number(await field('Y').inputValue())]
  await (await pull(page, 60, 0))()
  await undoes('move the start of the view in Scene 1')
  // To the right on the picture is east and north on the ground, by the same amount.
  const [east, south] = [Number(await field('X').inputValue()) - x, Number(await field('Y').inputValue()) - y]
  expect(east).toBeGreaterThan(20)
  expect(Math.abs(east + south)).toBeLessThanOrEqual(2)
  await shot(page, 'view-iso')
})
