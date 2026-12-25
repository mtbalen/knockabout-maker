// The Share sheet itself.
import { deflateSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import { ihdr, join, PNG_END, PNG_START, pngChunk } from '../../packages/format/src/testing.ts'
import { begin } from '../shell/bench.ts'

const data = deflateSync(new Uint8Array(20 * 81).map((_, i) => (i % 81 === 0 ? 0 : 200)))
const picture = Buffer.from(join(PNG_START, ihdr(20, 20), pngChunk('IDAT', data), PNG_END))

test('an unknown file is asked about only if the game uses it, and is credited once answered', async ({
  page,
}) => {
  const { click } = await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page
    .getByLabel('Picture files')
    .setInputFiles([{ name: 'jar.png', mimeType: 'image/png', buffer: picture }])
  const jar = page.getByRole('button', { name: 'jar', exact: true })
  await expect(jar).toBeVisible()
  const share = page.getByRole('button', { name: 'Share', exact: true })
  const sheet = page.getByRole('dialog', { name: 'Share' })
  const save = sheet.getByRole('button', { name: 'Save the game' })
  const question = sheet.getByRole('group', { name: 'Who made jar?' })
  await share.click()
  await expect(save).toBeVisible()
  await expect(question).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()

  await jar.click()
  await click(300, 60)
  await page.keyboard.press('Escape')
  await share.click()
  await expect(question).toBeVisible()
  await expect(save).toBeEnabled()
  await expect(question.getByRole('button', { name: 'Add to the credits' })).toBeDisabled()
  await question.getByLabel('Made by').fill('Ada')
  await question.getByLabel('Why you may use it').fill('Ada said so')
  await question.getByRole('button', { name: 'Add to the credits' }).click()
  await expect(question).toBeHidden()
  await sheet.getByRole('button', { name: 'Credits, as the player sees them' }).click()
  await expect(sheet.getByText('jar: Ada said so')).toBeVisible()
  await sheet.getByText('Leave out pictures and sounds that need no credit').click()
  await expect(sheet.getByText('Moth, Jumper')).toBeHidden()
  await expect(save).toBeVisible()
  await expect(sheet.getByText('jar: Ada said so')).toBeVisible()
})

test('the buttons can be read at every moment, in light and in dark', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await page.goto('about:blank')
    await begin(page, 'Moth Supper')
    // Each frame, the difference between the words and their ground, from the moment the sheet opens.
    await page.evaluate(() => {
      const worst = { contrast: 21, words: '' }
      Object.assign(window, { worst })
      const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
      if (!pen) throw new Error('No canvas.')
      const light = (over: string[]) => {
        pen.clearRect(0, 0, 1, 1)
        for (const colour of over) {
          pen.fillStyle = colour
          pen.fillRect(0, 0, 1, 1)
        }
        const [r = 0, g = 0, b = 0] = [...pen.getImageData(0, 0, 1, 1).data].map((part) => {
          const c = part / 255
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05
      }
      const look = () => {
        const panel = document.querySelector('.sheet')
        for (const button of panel?.querySelectorAll('.share .row .button') ?? []) {
          const { color, backgroundColor } = getComputedStyle(button)
          const ground = [getComputedStyle(panel as Element).backgroundColor, backgroundColor]
          const [a, b] = [light(ground), light([...ground, color])]
          const contrast = Math.max(a, b) / Math.min(a, b)
          if (contrast < worst.contrast) Object.assign(worst, { contrast, words: button.textContent })
        }
        requestAnimationFrame(look)
      }
      look()
    })
    await page.getByRole('button', { name: 'Share', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Save the zip' })).toBeVisible()
    await page.mouse.move(5, 5)
    await page.waitForTimeout(400)
    const worst = await page.evaluate(
      () => (window as unknown as { worst: { contrast: number; words: string } }).worst,
    )
    expect(worst.contrast, `${colorScheme}: ${worst.words}`).toBeGreaterThan(4.5)
    expect(worst.contrast).toBeLessThan(21)
  }
})
