// Scenes much longer than the screen: how they open, and going along them.
import type { Page } from '@playwright/test'
import { type Bench, begin, opened } from '../shell/bench.ts'
import { faults } from '../shell/faults.ts'
import { expect, test } from '../shell/test.ts'

const shot = (page: Page, name: string) =>
  process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined
const strip = (page: Page) => page.getByRole('slider', { name: 'Go along the scene' })
const whole = (page: Page) => page.getByRole('button', { name: 'Fit', exact: true })
const zoom = async (page: Page) =>
  Number.parseInt((await page.getByRole('button', { name: /^Zoom \d+%/ }).textContent()) ?? '', 10)
/** From and to, in pixels of the scene, as the strip says them. */
async function seen(page: Page): Promise<[number, number]> {
  const words = (await strip(page).getAttribute('aria-valuetext')) ?? ''
  const [, from, to] = /^(\d+) to (\d+) of \d+$/.exec(words) ?? []
  return [Number(from), Number(to)]
}
async function sized({ page, field }: Bench, wide: number, high: number) {
  await page.keyboard.press('Escape')
  for (const [name, size] of [
    ['Wide', wide],
    ['High', high],
  ] as const) {
    await field(name).fill(String(size))
    await field(name).press('Enter')
  }
}
async function homeAndBack(page: Page) {
  await page.getByRole('button', { name: 'Home' }).click()
  await page
    .getByRole('button', { name: /^Open (?!the sample|a file)/ })
    .first()
    .click()
  await opened(page)
}
async function pressAt(page: Page, part: number) {
  const box = await strip(page).boundingBox()
  if (!box) throw new Error('There is no strip')
  await page.mouse.click(box.x + box.width * part, box.y + box.height / 2)
}

test('a wide scene opens large, where its view starts, and one goes along it', async ({ page }) => {
  const bench = await begin(page, 'Side-on')
  await expect(strip(page)).toHaveCount(0)
  await sized(bench, 3120, 360)
  await expect(strip(page)).toBeVisible()
  // Making it longer moves nothing under one's hands: all of it is still shown.
  await expect(whole(page)).toHaveAttribute('aria-pressed', 'true')
  expect(await zoom(page)).toBeLessThan(30)
  await homeAndBack(page)
  await expect(whole(page)).toHaveAttribute('aria-pressed', 'false')
  const large = await zoom(page)
  expect(large).toBeGreaterThan(90)
  const [first, end] = await seen(page)
  expect(first).toBe(0)
  expect(end).toBeLessThan(900)
  await shot(page, 'along-open')
  expect(await faults(page)).toEqual([])

  await test.step('by pressing and dragging in the strip', async () => {
    await pressAt(page, 0.5)
    const [from, to] = await seen(page)
    expect(Math.abs((from + to) / 2 - 1560)).toBeLessThan(12)
    const box = await strip(page).boundingBox()
    if (!box) throw new Error('There is no strip')
    // Taken near its edge, it does not jump.
    const y = box.y + box.height / 2
    const taken = box.x + (box.width * (from + 40)) / 3120
    await page.mouse.move(taken, y)
    await page.mouse.down()
    expect(Math.abs((await seen(page))[0] - from)).toBeLessThan(3)
    await page.mouse.move(taken + box.width / 4, y, { steps: 5 })
    expect(Math.abs((await seen(page))[0] - from - 780)).toBeLessThan(12)
    await page.mouse.move(box.x + box.width - 1, y - 200, { steps: 5 })
    expect((await seen(page))[1]).toBe(3120)
    await page.mouse.up()
    await page.mouse.move(taken, y)
    expect((await seen(page))[1]).toBe(3120)
    // Let go is let go: Esc takes nothing back.
    await page.keyboard.press('Escape')
    expect((await seen(page))[1]).toBe(3120)
  })
  await test.step('Esc while it is held goes back', async () => {
    const [from] = await seen(page)
    await pressAt(page, 0.5)
    const [there] = await seen(page)
    expect(there).toBeLessThan(from)
    const box = await strip(page).boundingBox()
    if (!box) throw new Error('There is no strip')
    await page.mouse.move(box.x + box.width / 2, box.y + 10)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 5, box.y + 10, { steps: 4 })
    expect((await seen(page))[0]).toBeLessThan(there - 300)
    await page.keyboard.press('Escape')
    expect((await seen(page))[0]).toBe(there)
    await page.mouse.move(box.x + box.width / 3, box.y + 10)
    await page.mouse.up()
    expect((await seen(page))[0]).toBe(there)
  })
  await test.step('by an ordinary wheel', async () => {
    await bench.floor.hover()
    const [from] = await seen(page)
    await page.mouse.wheel(0, -500)
    await expect.poll(async () => (await seen(page))[0]).toBeLessThan(from - 300)
  })
  await test.step('by keys, which leave what is selected where it is', async () => {
    await strip(page).focus()
    await page.keyboard.press('Home')
    await expect.poll(async () => (await seen(page))[0]).toBe(0)
    await page.keyboard.press('ArrowRight')
    const [from, to] = await seen(page)
    expect(from).toBeGreaterThan(20)
    await page.keyboard.press('PageDown')
    expect((await seen(page))[0]).toBeGreaterThan(from + (to - from) / 2)
    await page.keyboard.press('End')
    await expect.poll(async () => (await seen(page))[1]).toBe(3120)
  })
  await test.step('Fit shows the whole, and stays when the pane changes', async () => {
    await whole(page).click()
    await expect(whole(page)).toHaveAttribute('aria-pressed', 'true')
    expect(await seen(page)).toEqual([0, 3120])
    const small = await zoom(page)
    await page.setViewportSize({ width: 1500, height: 900 })
    await expect.poll(() => zoom(page)).toBeGreaterThan(small)
    await expect(whole(page)).toHaveAttribute('aria-pressed', 'true')
    await page.setViewportSize({ width: 1280, height: 720 })
    await expect.poll(() => zoom(page)).toBe(small)
    await expect(whole(page)).toHaveAttribute('aria-pressed', 'true')
    // From there, a key or a press in the strip goes close.
    await strip(page).focus()
    await page.keyboard.press('Home')
    expect(await zoom(page)).toBe(large)
    expect((await seen(page))[0]).toBe(0)
    await whole(page).click()
    await pressAt(page, 0.5)
    expect(await zoom(page)).toBe(large)
    const [from, to] = await seen(page)
    expect(Math.abs((from + to) / 2 - 1560)).toBeLessThan(12)
  })
})

test('where one was is remembered, in each scene and after closing', async ({ page }) => {
  await sized(await begin(page, 'Side-on'), 3120, 360)
  await homeAndBack(page)
  await expect(whole(page)).toHaveAttribute('aria-pressed', 'false')
  await pressAt(page, 0.6)
  const there = await seen(page)
  expect(there[0]).toBeGreaterThan(1000)
  await page.getByRole('button', { name: /^Play/ }).click()
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect.poll(() => seen(page)).toEqual(there)
  // At once, before the wait of the store is over.
  await homeAndBack(page)
  await expect.poll(() => seen(page)).toEqual(there)
  // Fit is a choice too.
  await whole(page).click()
  await homeAndBack(page)
  await expect(whole(page)).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => seen(page)).toEqual([0, 3120])
})
test('a long scene opens large when one comes from another scene, and keys in the strip move no Copy', async ({
  page,
}) => {
  const bench = await begin(page, 'Side-on')
  await sized(bench, 3120, 360)
  const sheet = page.getByRole('dialog', { name: 'Scenes' })
  await page.getByRole('button', { name: /^Scene:/ }).click()
  await sheet.getByRole('button', { name: 'From above' }).click()
  await expect(strip(page)).toHaveCount(0)
  await page.getByRole('button', { name: /^Scene:/ }).click()
  await sheet.getByRole('button', { name: 'Open Scene 1' }).click()
  await expect(strip(page)).toBeVisible()
  await expect(whole(page)).toHaveAttribute('aria-pressed', 'false')
  expect(await zoom(page)).toBeGreaterThan(90)
  // The next one, by its key: the Crab.
  await bench.floor.focus()
  await page.keyboard.press('.')
  await expect(bench.field('Size')).toHaveValue('100')
  const x = await bench.field('X').inputValue()
  await strip(page).focus()
  const [from] = await seen(page)
  await page.keyboard.press('ArrowRight')
  expect((await seen(page))[0]).toBeGreaterThan(from)
  await expect(bench.field('X')).toHaveValue(x)
})

test('a tall scene and an isometric one open large too', async ({ page }) => {
  const bench = await begin(page, 'From above')
  await sized(bench, 640, 3600)
  await homeAndBack(page)
  await expect.poll(() => zoom(page)).toBeGreaterThan(80)
  await expect(strip(page)).toHaveAttribute('aria-orientation', 'vertical')
  const [box, floor] = [await strip(page).boundingBox(), await bench.floor.boundingBox()]
  if (!box || !floor) throw new Error('There is no strip')
  expect(box.x).toBeGreaterThanOrEqual(floor.x + floor.width - 1)
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.75)
  const [from, to] = await seen(page)
  expect(Math.abs((from + to) / 2 - 2700)).toBeLessThan(15)
  await shot(page, 'along-tall')
  expect(await faults(page)).toEqual([])
})
for (const [wide, high] of [
  [3200, 320],
  [320, 3200],
] as const)
  test(`an isometric scene of ${wide} by ${high}: the strip goes the way that the ground does`, async ({
    page,
  }) => {
    const bench = await begin(page, 'Isometric')
    await sized(bench, wide, high)
    const small = await zoom(page)
    await homeAndBack(page)
    await expect.poll(() => zoom(page)).toBeGreaterThan(small * 2)
    await pressAt(page, 0.25)
    const [from, to] = await seen(page)
    expect(Math.abs((from + to) / 2 - 800)).toBeLessThan(15)
    await shot(page, `along-isometric-${wide}`)
  })

test('a floor of one tile grows with its scene, in the same step', async ({ page }) => {
  const bench = await begin(page, 'From above')
  await page.keyboard.press('Escape')
  await bench.field('Wide').fill('960')
  await bench.field('Wide').press('Enter')
  await whole(page).click()
  /** The colour of the Stage near the right end of the scene. */
  const green = async () => {
    const box = await bench.floor.boundingBox()
    if (!box) throw new Error('There is no Stage')
    const at = { x: box.x + box.width - 40, y: box.y + box.height / 2, width: 8, height: 8 }
    const png = (await page.screenshot({ clip: at })).toString('base64')
    const [r, g, b] = await page.evaluate(async (data) => {
      const image = new Image()
      image.src = `data:image/png;base64,${data}`
      await image.decode()
      const pen = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d')
      pen?.drawImage(image, 0, 0)
      return [...(pen?.getImageData(4, 4, 1, 1).data ?? [])]
    }, png)
    return (g ?? 0) > (r ?? 0) + 20 && (g ?? 0) > (b ?? 0) + 40
  }
  await expect.poll(green).toBe(true)
  await page.keyboard.press('ControlOrMeta+z')
  await expect(bench.field('Wide')).toHaveValue('640')
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect(bench.field('Wide')).toHaveValue('960')
  await expect.poll(green).toBe(true)
})
