import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Runtime } from '@knockabout/runtime'
import { expect, test } from '@playwright/test'

// A phone held sideways. Playwright can tap with one finger only, so the thumb on the stick is made by script.
test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, deviceScaleFactor: 2 })

test('thumbs move, fire and hop', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'Playwright has no phone made of Firefox.')
  await page.goto(
    `${pathToFileURL(join(import.meta.dirname, '../dist/Six Loose Bolts.html')).href}?muted&seed=5`,
  )
  await page.waitForFunction(() => 'runtime' in window)
  await page.getByRole('button', { name: 'Play', exact: true }).tap()
  const look = () => page.evaluate(() => (window as unknown as { runtime: Runtime }).runtime.inspect())
  const tansy = async () => (await look()).copies.find(({ thing }) => thing === 't_tansy')!
  const box = (await page.locator('#game').boundingBox())!
  const k = Math.min(box.width / 480, box.height / 270)
  await page.touchscreen.tap(box.x + box.width / 2 + (64 - 240) * k, box.y + box.height / 2 + (145 - 135) * k)
  await expect.poll(async () => (await look()).scene).toBe('s_yard')
  const thumb = (name: string, x: number, y: number) =>
    page.evaluate(
      ([name, x, y]) => {
        const canvas = document.getElementById('game')!
        const about = { pointerId: 77, pointerType: 'touch', isPrimary: true, bubbles: true, button: 0 }
        canvas.dispatchEvent(new PointerEvent(name, { ...about, clientX: x, clientY: y, buttons: 1 }))
      },
      [name, x, y] as const,
    )
  // A machine stands under the left thumb. It steers all the same, and does not fire.
  await page.evaluate(
    ([x, y]) => {
      const { runtime } = window as unknown as { runtime: Runtime }
      const { copies, camera } = runtime.inspect()
      const sweeper = copies.find(({ thing }) => thing === 't_sweeper')!
      const [across, down] = [x as number, (y as number) * 2]
      const at = { x: camera.x + (across + down) / 2, y: camera.y + (down - across) / 2 }
      runtime.placeCopy(sweeper.serial, at)
    },
    [(120 - box.x - box.width / 2) / k, (280 - box.y - box.height / 2) / k + 8],
  )
  await thumb('pointerdown', 120, 280)
  await thumb('pointermove', 180, 280)
  await expect.poll(async () => (await tansy()).x).toBeGreaterThan(75)
  expect((await look()).projectValues.v_bolts).toBe(6)
  const buttons = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-knockabout="touch"] div')].flatMap((element) => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return element.textContent && !element.children.length
        ? [[element.textContent, x + width / 2, y + height / 2]]
        : []
    }),
  )
  expect(buttons.map(([label]) => label)).toEqual(['Fire', 'Hop'])
  for (const name of ['Fire', 'Hop'])
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(1)
  const folder = process.env.PICTURES
  if (folder) await page.screenshot({ path: join(folder, `${browserName}-phone.png`) })
  await thumb('pointerup', 180, 280)
  const press = (i: number) => page.touchscreen.tap(buttons[i]![1] as number, buttons[i]![2] as number)
  // A bolt may be fetched again before we look, so what was seen is kept.
  await page.evaluate(() => {
    const { runtime } = window as unknown as { runtime: Runtime }
    runtime.on('stepped', () => {
      if (runtime.inspect().projectValues.v_bolts === 5) Object.assign(window, { fired: true })
    })
  })
  await press(0)
  await page.waitForFunction(() => 'fired' in window)
  await press(1)
  await expect.poll(async () => (await tansy()).height).toBeGreaterThan(5)
})
