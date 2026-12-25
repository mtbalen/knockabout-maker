// Each small game of "Take one apart", as somebody new meets it: open it, look at its rules, Play, Stop, change one
// thing, Play again, and share it.
import { benchOf } from '../shell/bench.ts'
import { expect, type Page, test } from '../shell/test.ts'

const GAMES = [
  {
    name: 'Slush Sling',
    scene: 'Plaza',
    sections: ['The start', 'Ice cream'],
    who: { name: 'Red', at: [96, 190] },
  },
  {
    name: 'Sock Sort',
    scene: 'Laundry room',
    sections: ['The start', 'Carrying a sock'],
    who: { name: 'Bramble', at: [320, 235] },
  },
  {
    name: 'Cushion Hop',
    scene: 'Meadow',
    sections: ['The tower of cushions'],
    who: { name: 'Pip', trait: 'Platform Walker' },
  },
  {
    name: 'Dew & Done',
    scene: 'Garden',
    sections: ['The start', 'Carrying dew'],
    who: { name: 'Moss' },
  },
] as const

async function play(page: Page) {
  await page.getByRole('button', { name: /^Play \(/ }).click()
  const pane = page.locator('.play-pane')
  await expect(pane.getByRole('heading', { name: 'Playing' })).toBeVisible()
  await expect(pane).toContainText(/0:0[1-9]|0:00\.[5-9]/, { timeout: 20_000 })
}

for (const { name, scene, sections, who } of GAMES)
  test(`${name}: opened, read, played, changed, and shared`, async ({ page }, about) => {
    const wrong: string[] = []
    page.on('pageerror', (fault) => wrong.push(fault.message))
    await page.addInitScript(() => {
      for (const name of ['showSaveFilePicker', 'showOpenFilePicker']) Reflect.deleteProperty(window, name)
    })
    await page.goto('/')
    await page.getByRole('button', { name: `Open the sample ${name}` }).click()
    const { click, details } = await benchOf(page)
    await page.screenshot({ path: about.outputPath('title.png') })
    await page.getByRole('button', { name: /^Scene:/ }).click()
    await page.getByRole('dialog', { name: 'Scenes' }).getByRole('button', { name: scene }).first().click()
    await expect(page.getByRole('button', { name: new RegExp(`^Scene: ${scene}`) })).toBeVisible()
    for (const section of sections) await expect(page.getByText(section).first()).toBeVisible()
    await expect(page.locator('.rb-problem, .rb-problems')).toHaveCount(0)
    await page.screenshot({ path: about.outputPath('maker.png') })

    await play(page)
    await page.screenshot({ path: about.outputPath('playing.png') })
    await page.locator('.play-pane').getByRole('button', { name: 'Stop', exact: true }).click()

    const trait = 'trait' in who ? who.trait : 'Top-down Mover'
    // A wide scene is too small to click in, so choose from the Things.
    if ('at' in who) {
      const [x, y] = who.at
      await click(x, y)
    } else
      await page
        .getByRole('navigation', { name: 'Things' })
        .getByRole('button', { name: who.name, exact: true })
        .first()
        .click()
    await expect(details.getByText(new RegExp(`^${who.name}`)).first()).toBeVisible()
    await page.screenshot({ path: about.outputPath('chosen.png') })
    await details.getByRole('button', { name: `Settings of ${trait}` }).click()
    const speed = page.getByRole('textbox', { name: 'Top speed' })
    await speed.fill('300')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: /^Undo: / })).toBeVisible()
    await play(page)
    await page.locator('.play-pane').getByRole('button', { name: 'Stop', exact: true }).click()

    await page.getByRole('button', { name: 'Share', exact: true }).click()
    const sheet = page.getByRole('dialog', { name: 'Share' })
    await expect(sheet.getByText('The game can be played, but:')).toHaveCount(0)
    const coming = page.waitForEvent('download')
    await sheet.getByRole('button', { name: 'Save the game' }).click()
    expect((await coming).suggestedFilename()).toMatch(/\.html$/)
    expect(wrong).toEqual([])
  })
