// The panel at the end of an exported game: spec 04 section 5.
import type { Action, ProjectDoc } from '@knockabout/model'
import { expect, type Page, test } from '@playwright/test'
import { looks, readyForPress } from '../ending-panel.ts'
import { fileOf, look, watch } from './game.ts'

/** G adds one to the Score, E ends the game. Space is held by a player of most games. */
const ending =
  (words: Action['with'][string] = null, result = 'lost', named = 'Score') =>
  (project: ProjectDoc): ProjectDoc => {
    const control = (id: string, key: string) => ({
      ...{ id, name: key, player: 1 as const, keys: [key], gamepad: [] },
    })
    const rule = (id: string, key: string, act: string, params: Action['with']) => ({
      ...{ kind: 'rule' as const, id },
      when: [{ id: `x_${id}`, test: 'input.pressed', with: { control: key } }],
      do: [{ id: `x_${id}_do`, act, with: params }],
    })
    return {
      ...project,
      controls: [control('i_go', 'KeyG'), control('i_end', 'KeyE'), control('i_hop', 'Space')],
      values: [{ id: 'v_coins', name: named, type: 'number', start: 0, saved: false }],
      sharedRules: {
        items: [
          rule('r_go', 'i_go', 'value.add', { value: { value: 'v_coins' }, amount: 1 }),
          rule('r_end', 'i_end', 'game.end', { result, words }),
          rule('r_hop', 'i_hop', 'timer.start', { name: 'hop', seconds: 9 }),
        ],
      },
      scenes: project.scenes.map((scene) => ({ ...scene, rules: { items: [] } })),
    }
  }
const panel = (page: Page) => page.locator('.ending')
const again = (page: Page) => page.getByRole('button', { name: 'Play again' })
const open = async (page: Page, url: string) => {
  await page.goto(url)
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.locator('#game')).toBeFocused()
  await expect.poll(async () => (await look(page)).step).toBeGreaterThan(3)
}
const end = async (page: Page) => {
  await page.keyboard.press('e', { delay: 60 })
  await expect(panel(page)).toBeVisible()
}
const runs = async (page: Page) => {
  await expect(panel(page)).toBeHidden()
  await expect.poll(async () => (await look(page)).ended).toBeNull()
  await expect(page.locator('#game')).toBeFocused()
}

test('says the words and the Score, stands still, and plays again', async ({ page }, info) => {
  const faults = await watch(page)
  await open(page, await fileOf(info.outputPath('end.html'), ending()))
  await page.keyboard.press('g', { delay: 60 })
  await end(page)
  const dialog = page.getByRole('dialog', { name: 'Game over' })
  await expect(dialog).toContainText('Score 1')
  await expect(again(page)).toBeFocused()
  await expect(page.locator('#game')).toHaveJSProperty('inert', true)
  const before = await look(page)
  await page.waitForTimeout(600)
  await readyForPress(page)
  expect(await look(page)).toEqual(before)
  await again(page).click()
  await runs(page)
  expect((await look(page)).projectValues.v_coins).toBe(0)
  for (const key of ['Space', 'Enter']) {
    await end(page)
    await readyForPress(page)
    await page.keyboard.press(key)
    await runs(page)
    // The press was not the game's.
    expect((await look(page)).timers).toEqual([])
  }
  expect(faults).toEqual([])
  // Last, because in WebKit a screenshot adds a style, which the page refuses.
  await end(page)
  await page.screenshot({ path: info.outputPath('end.png') })
})
test('a key still held, or pressed too soon, does not start it again', async ({ page }, info) => {
  await open(page, await fileOf(info.outputPath('held.html'), ending()))
  await page.keyboard.down('Space')
  await end(page)
  // As the browser repeats it.
  for (let i = 0; i < 8; i++) {
    await page.keyboard.down('Space')
    await page.waitForTimeout(60)
  }
  await readyForPress(page)
  await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  await looks(page)
  await expect(panel(page)).toBeVisible()
  await page.keyboard.press('Space')
  await runs(page)
  // In the very moment that it opens, from inside the page. Without a wait, which on a slow computer would be long
  // enough for the press to count.
  await page.evaluate(() => {
    const off = window.runtime.on('ended', () => {
      off()
      queueMicrotask(() => {
        const button = document.querySelector<HTMLElement>('.ending button')
        document.body.dataset.pressed = String(button !== null)
        for (const type of ['keydown', 'keyup'])
          button?.dispatchEvent(new KeyboardEvent(type, { key: ' ', code: 'Space', bubbles: true }))
        button?.click()
      })
    })
  })
  await end(page)
  await expect(page.locator('body')).toHaveAttribute('data-pressed', 'true')
  await page.waitForTimeout(500)
  await expect(panel(page)).toBeVisible()
})
test('a press is judged by when it was made, also when the page was busy', async ({ page }, info) => {
  await open(page, await fileOf(info.outputPath('busy.html'), ending()))
  // The clocks: a real press, and the moment it is heard.
  const apart = await page.evaluateHandle(() => {
    const all: number[] = []
    addEventListener('keydown', (event) => all.push(performance.now() - event.timeStamp), { capture: true })
    return all
  })
  await page.keyboard.press('g', { delay: 60 })
  const [between = Number.NaN] = await apart.jsonValue()
  expect(between).toBeGreaterThan(-5)
  expect(between).toBeLessThan(2000)
  // An event has the time at which it was made, so these are what a busy page would be given late.
  const presses = await page.evaluateHandle(() => {
    const seen = { early: 0, unseen: 0 }
    const busy = (ms: number) => {
      for (const end = performance.now() + ms; performance.now() < end; );
    }
    const make = () => [
      new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }),
      new MouseEvent('click', { bubbles: true, cancelable: true }),
    ]
    const send = (all: Event[]) => {
      for (const each of all) document.querySelector('.ending button')?.dispatchEvent(each)
    }
    const element = document.querySelector('.ending') as HTMLElement
    const watch = new MutationObserver(() => {
      if (element.hidden) return
      watch.disconnect()
      // It is open, but busy before anybody can see it.
      busy(500)
      send(make())
      seen.unseen++
      const onFrame = () => {
        // Drawn, but not surely on the screen before the fourth. Each press is heard only when the page is free again.
        const early = make()
        busy(400)
        send(early)
        if (++seen.early < 4) requestAnimationFrame(onFrame)
      }
      requestAnimationFrame(onFrame)
    })
    watch.observe(element, { attributes: true, attributeFilter: ['hidden'] })
    return seen
  })
  await end(page)
  await expect.poll(() => presses.jsonValue()).toEqual({ early: 4, unseen: 1 })
  await readyForPress(page)
  await expect(panel(page)).toBeVisible()
  // And one that is made in good time counts.
  await page.keyboard.press('Space')
  await runs(page)
})
test('a gamepad that was pressed while the page was busy does not start it again', async ({ page }, info) => {
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false }))
    const pad = { id: 'A pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons }
    navigator.getGamepads = () => [pad] as unknown as Gamepad[]
    Object.assign(window, { press: (pressed: boolean) => Object.assign(buttons[0] as object, { pressed }) })
  })
  await open(page, await fileOf(info.outputPath('busy-pad.html'), ending()))
  const done = await page.evaluateHandle(() => {
    const seen = { pressed: false }
    const element = document.querySelector('.ending') as HTMLElement
    const watch = new MutationObserver(() => {
      if (element.hidden) return
      watch.disconnect()
      let frames = 0
      const onFrame = () => {
        if (++frames < 4) return void requestAnimationFrame(onFrame)
        ;(window as unknown as { press(on: boolean): void }).press(true)
        for (const end = performance.now() + 500; performance.now() < end; );
        seen.pressed = true
      }
      requestAnimationFrame(onFrame)
    })
    watch.observe(element, { attributes: true, attributeFilter: ['hidden'] })
    return seen
  })
  await end(page)
  await expect.poll(() => done.jsonValue()).toEqual({ pressed: true })
  await readyForPress(page)
  await expect(panel(page)).toBeVisible()
})
test('a gamepad plays again, once its button was let go', async ({ page }, info) => {
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false }))
    const pad = { id: 'A pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons }
    navigator.getGamepads = () => [pad] as unknown as Gamepad[]
    Object.assign(window, {
      hold: (pressed: boolean) => Object.assign(buttons[0] as object, { pressed, value: pressed ? 1 : 0 }),
    })
  })
  const hold = (pressed: boolean) =>
    page.evaluate((pressed) => (window as unknown as { hold(on: boolean): void }).hold(pressed), pressed)
  await open(page, await fileOf(info.outputPath('pad.html'), ending()))
  await hold(true)
  await end(page)
  await readyForPress(page)
  await expect(panel(page)).toBeVisible()
  await hold(false)
  await looks(page)
  await hold(true)
  await runs(page)
})
test('the menu lies over it, and leads back to it', async ({ page }, info) => {
  await open(page, await fileOf(info.outputPath('menu.html'), ending()))
  await end(page)
  await readyForPress(page)
  await page.keyboard.press('Escape')
  const menu = page.locator('.panel')
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('button', { name: 'Back' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(menu).toBeHidden()
  await expect(again(page)).toBeFocused()
  await expect(page.locator('#game')).toHaveJSProperty('inert', true)
  expect((await look(page)).ended).not.toBeNull()
  await page.getByRole('button', { name: 'Menu' }).click()
  await menu.getByRole('button', { name: 'Start again' }).click()
  await runs(page)
})
test('words from the game are only text, and long ones can be read', async ({ page }, info) => {
  const words = `<img src=x onerror="document.title='1'"> ${'A long story. '.repeat(120)}The last word.`
  await open(page, await fileOf(info.outputPath('long.html'), ending(words, 'neither', 'Coins')))
  await end(page)
  await expect(page.locator('.ending img, .ending .ending-score')).toHaveCount(0)
  await expect(page.locator('.ending h1')).toContainText('<img src=x')
  await again(page).scrollIntoViewIfNeeded()
  await expect(again(page)).toBeInViewport({ ratio: 1 })
})
for (const [name, viewport] of [
  ['tall', { width: 360, height: 640 }],
  ['wide', { width: 640, height: 320 }],
] as const)
  test.describe(`on a phone, ${name}`, () => {
    test.use({ viewport, hasTouch: true })
    test('it fits, and a tap plays again', async ({ page }, info) => {
      await open(page, await fileOf(info.outputPath('phone.html'), ending('You found them all!', 'won')))
      await end(page)
      await readyForPress(page)
      await expect(page.locator('.ending-card')).toBeInViewport({ ratio: 1 })
      const box = await again(page).boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(44)
      const size = await page.locator('.ending h1').evaluate((each) => getComputedStyle(each).fontSize)
      expect(Number.parseFloat(size)).toBeGreaterThanOrEqual(28)
      await page.screenshot({ path: info.outputPath(`${name}.png`) })
      await again(page).tap()
      await runs(page)
    })
  })
for (const reducedMotion of ['reduce', 'no-preference'] as const)
  test(`moves only a little, with ${reducedMotion}`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion })
    await open(page, await fileOf(info.outputPath('motion.html'), ending()))
    await end(page)
    const motion = await page.locator('.ending-card').evaluate((each) => getComputedStyle(each).animationName)
    expect(motion).toBe(reducedMotion === 'reduce' ? 'none' : 'ending-comes')
  })
