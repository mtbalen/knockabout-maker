import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, type Page, test } from '@playwright/test'
import { look } from '../../shared/browser.ts'

const FILE = `${pathToFileURL(join(import.meta.dirname, '../dist/The Ninth Loaf.html')).href}?muted&seed=5`
const juno = async (page: Page) => (await look(page)).copies.find(({ thing }) => thing === 't_juno')!
const keep = (page: Page, name: string) =>
  process.env.PICTURES ? page.screenshot({ path: join(process.env.PICTURES, `${name}.png`) }) : null

for (const [held, viewport] of [
  ['sideways', { width: 844, height: 390 }],
  ['upright', { width: 390, height: 844 }],
] as const)
  test.describe(held, () => {
    test.use({ viewport, hasTouch: true, deviceScaleFactor: 2 })
    test(`a phone held ${held}: start, walk, talk and choose`, async ({ page, browserName }) => {
      test.skip(browserName === 'firefox', 'Playwright has no phone made of Firefox.')
      const { width, height } = viewport
      await page.goto(FILE)
      await page.waitForFunction(() => 'runtime' in window)
      await page.getByRole('button', { name: 'Play', exact: true }).tap()
      const box = (await page.locator('#game').boundingBox())!
      const k = Math.min(box.width / 640, box.height / 360)
      const tap = (x: number, y: number) =>
        page.touchscreen.tap(box.x + box.width / 2 + (x - 320) * k, box.y + box.height / 2 + (y - 180) * k)
      if (process.env.PICTURES) await page.waitForTimeout(1500) // the curtain
      await keep(page, `${browserName}-${held}-1-title`)
      await tap(320, 250)
      await expect.poll(async () => (await look(page)).scene).toBe('s_village')
      await page.waitForTimeout(2500)
      await keep(page, `${browserName}-${held}-2-village`)
      const thumb = (name: string, x: number, y: number) =>
        page.evaluate(
          ([name, x, y]) => {
            const about = { pointerId: 77, pointerType: 'touch', isPrimary: true, bubbles: true, button: 0 }
            document
              .getElementById('game')!
              .dispatchEvent(new PointerEvent(name, { ...about, clientX: x, clientY: y, buttons: 1 }))
          },
          [name, x, y] as const,
        )
      const buttons = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[data-knockabout="touch"] div')].flatMap((element) => {
          const { x, y, width, height } = element.getBoundingClientRect()
          return element.textContent && !element.children.length
            ? [[element.textContent, x + width / 2, y + height / 2] as const]
            : []
        }),
      )
      expect(buttons.map(([label]) => label)).toEqual(['Talk', 'Swing'])
      const talk = () => page.touchscreen.tap(buttons[0]![1], buttons[0]![2])
      const from = (await juno(page)).x
      await thumb('pointerdown', width * 0.2, height * 0.72)
      await thumb('pointermove', width * 0.2 - 45, height * 0.72)
      await expect.poll(async () => (await juno(page)).x).toBeLessThan(from - 45)
      await thumb('pointerup', width * 0.2 - 45, height * 0.72)
      // The second answer, by a finger on it. Rows are 44 high on a phone, and lie at the foot of the box.
      const speech = async () => (await look(page)).speech
      await expect
        .poll(async () => {
          if (!(await speech())?.choices.some(Boolean)) await talk()
          return (await speech())?.choices.filter(Boolean)
        })
        .toEqual(['Somebody hungry?', 'Somebody with no taste.'])
      await page.waitForTimeout(400)
      await keep(page, `${browserName}-${held}-4-choice`)
      await page.touchscreen.tap(width * 0.4, height / 2 + 180 * k - 34)
      await expect.poll(async () => (await look(page)).projectValues.v_bram).toBe(2)
      await expect
        .poll(async () => (await speech())?.text)
        .toBe('That’s what keeps me up. That, and the flour rattling.')
      await page.waitForTimeout(400)
      await keep(page, `${browserName}-${held}-5-after`)
    })
  })
