// Whoever leaves in the middle of a game can go on from that moment: docs/decisions/go-on.md.
import { readFileSync, rmSync } from 'node:fs'
import type { ProjectDoc } from '@knockabout/model'
import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import { begin } from '../shell/bench.ts'
import { fileOf, look, watch } from './game.ts'

test.setTimeout(150_000)

/** G adds one to Coins, B stores ten in Best, S opens a speech box, W goes to the hall, E ends it. */
const game =
  (more: (project: ProjectDoc) => void = () => {}) =>
  (project: ProjectDoc): ProjectDoc => {
    const keys = ['g', 'b', 's', 'w', 'e']
    const rule = (key: string, act: string, params: object) => ({
      ...{
        kind: 'rule',
        id: `r_${key}`,
        when: [{ id: `x_${key}`, test: 'input.pressed', with: { control: `i_${key}` } }],
      },
      do: [{ id: `x_${key}_do`, act, with: params }],
    })
    const [first] = project.scenes
    if (!first) throw new Error('No scene.')
    const who = { ref: first.copies[0]?.thing }
    const made = {
      ...project,
      controls: keys.map((key) => ({
        id: `i_${key}`,
        name: key,
        player: 1,
        keys: [`Key${key.toUpperCase()}`],
        gamepad: [],
      })),
      values: [
        { id: 'v_coins', name: 'Coins', type: 'number', start: 0, saved: false },
        { id: 'v_best', name: 'Best', type: 'number', start: 0, saved: true },
      ],
      sharedRules: {
        items: [
          rule('g', 'value.add', { value: { value: 'v_coins' }, amount: 1 }),
          rule('b', 'value.add', { value: { value: 'v_best' }, amount: 10 }),
          rule('s', 'speech.say', { who, text: 'Stay a while.', freeze: 'sceneWaits' }),
          rule('w', 'scene.go', { scene: 's_hall' }),
          rule('e', 'game.end', { result: 'won', words: null }),
        ],
      },
      scenes: [
        { ...first, rules: { items: [] } },
        { ...first, id: 's_hall', name: 'Hall', background: '#335577', rules: { items: [] } },
      ],
    } as unknown as ProjectDoc
    more(made)
    return made
  }
const goOn = (page: Page) => page.getByRole('button', { name: 'Go on' })
const ready = (page: Page) => page.getByRole('button', { name: 'Tap or press a key when you are ready' })
const step = async (page: Page) => (await look(page)).step
const press = (page: Page, key: string) => page.keyboard.press(key, { delay: 60 })
const open = async (context: BrowserContext, url: string) => {
  const page = await context.newPage()
  await page.goto(url)
  await expect(page.getByRole('dialog')).toContainText('Tap or press a key')
  return page
}
/** Plays long enough to be worth going on with. */
const play = async (page: Page, ...keys: string[]) => {
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.locator('#game')).toBeFocused()
  await expect.poll(() => step(page), { timeout: 60_000 }).toBeGreaterThan(300)
  for (const key of keys) await press(page, key)
}
/** As somebody closes a tab: the page may do its last things, and nobody is asked. */
const close = async (page: Page) => {
  // The tests' WebKit never closes a page that was played with if it is asked that way, but its plain way tells the page.
  // In Firefox it is the other way round.
  if (page.context().browser()?.browserType().name() === 'webkit') return page.close()
  const gone = page.waitForEvent('close')
  await page.close({ runBeforeUnload: true })
  await gone
}

test('close the tab, open it again, and go on where it was', async ({ context }, info) => {
  const url = await fileOf(info.outputPath('go.html'), game())
  let page = await open(context, url)
  await expect(goOn(page)).toBeHidden()
  await play(page, 'g', 'g', 'w', 'g')
  await expect.poll(async () => (await look(page)).projectValues.v_coins).toBe(3)
  const left = await step(page)
  await close(page)

  page = await open(context, url)
  const faults = await watch(page)
  await expect(page.getByRole('img', { name: 'Hall' })).toBeVisible()
  await expect(page.getByText(/^You stopped here on \d+ \w+/)).toBeVisible()
  await expect(goOn(page)).toBeFocused()
  // Behind the card, and until somebody is ready, nothing moves.
  await press(page, 'Enter')
  await expect(ready(page)).toBeFocused()
  const back = await look(page)
  expect(back).toMatchObject({ scene: 's_hall', projectValues: { v_coins: 3 } })
  expect(back.step).toBeGreaterThanOrEqual(left)
  await page.waitForTimeout(600)
  expect(await step(page)).toBe(back.step)
  // The press that starts it does nothing in the game.
  await press(page, 'g')
  await expect(page.locator('#game')).toBeFocused()
  await expect.poll(() => step(page)).toBeGreaterThan(back.step + 5)
  expect((await look(page)).projectValues.v_coins).toBe(3)
  await press(page, 'g')
  await expect.poll(async () => (await look(page)).projectValues.v_coins).toBe(4)
  expect(faults).toEqual([])
})
test('the small picture shows what was on the screen', async ({ context }, info) => {
  const url = await fileOf(info.outputPath('picture.html'), game())
  let page = await open(context, url)
  await play(page, 'w')
  await expect.poll(async () => (await look(page)).scene).toBe('s_hall')
  await close(page)
  page = await open(context, url)
  const found = await page.evaluate(() => {
    const small = document.querySelector<HTMLCanvasElement>('canvas.small')
    const { data } = small?.getContext('2d')?.getImageData(0, 0, small.width, small.height) ?? { data: [] }
    let hall = 0
    for (let i = 0; i < data.length; i += 4)
      if (data[i] === 0x33 && data[i + 1] === 0x55 && data[i + 2] === 0x77) hall++
    return hall / (data.length / 4)
  })
  expect(found).toBeGreaterThan(0.3)
})
test('by finger: Go on, a look, a tap', async ({ context }, info) => {
  const url = await fileOf(info.outputPath('tap.html'), game())
  let page = await open(context, url)
  await play(page, 'g')
  await close(page)
  page = await open(context, url)
  const box = await goOn(page).boundingBox()
  expect(box?.height).toBeGreaterThanOrEqual(44)
  // Twice in a hurry: the second tap belongs to the first.
  await goOn(page).dblclick()
  await expect(ready(page)).toBeVisible()
  const at = await step(page)
  await page.waitForTimeout(400)
  expect(await step(page)).toBe(at)
  await page.mouse.click(300, 300)
  await expect.poll(() => step(page)).toBeGreaterThan(at)
  await expect(ready(page)).toBeHidden()
})
test('Start again starts again, and forgets only once there is something new to keep', async ({
  context,
}, info) => {
  const url = await fileOf(info.outputPath('again.html'), game())
  let page = await open(context, url)
  await play(page, 'g', 'b')
  await close(page)
  page = await open(context, url)
  await page.getByRole('button', { name: 'Start again' }).click()
  await expect.poll(() => step(page)).toBeGreaterThan(3)
  // What was saved on purpose stays, as when a rule restarts the game.
  expect(await look(page)).toMatchObject({ projectValues: { v_coins: 0, v_best: 10 } })
  await close(page)
  // A slip of the finger costs nothing.
  page = await open(context, url)
  await expect(goOn(page)).toBeVisible()
  await page.getByRole('button', { name: 'Start again' }).click()
  await expect.poll(() => step(page), { timeout: 60_000 }).toBeGreaterThan(300)
  await press(page, 'g')
  await press(page, 'g')
  await close(page)
  page = await open(context, url)
  expect((await look(page)).projectValues.v_coins).toBe(2)
})
test('after an end there is nothing to go on with', async ({ context }, info) => {
  const url = await fileOf(info.outputPath('end.html'), game())
  let page = await open(context, url)
  await play(page, 'g')
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await press(page, 'e')
  await expect(page.locator('.ending')).toBeVisible()
  await close(page)
  page = await open(context, url)
  await expect(goOn(page)).toBeHidden()
  await expect(page.getByText('has changed')).toBeHidden()
})
test('in the middle of a speech box, and of a fade', async ({ context }, info) => {
  const url = await fileOf(
    info.outputPath('speech.html'),
    game((project) => {
      const fades = { type: 'fades', on: true, settings: { start: 'afterTime', after: 1, fadeOut: 600 } }
      // Not the first, who speaks: whoever is leaving says nothing more.
      for (const thing of project.things.slice(1)) thing.traits.push(fades as never)
    }),
  )
  let page = await open(context, url)
  await play(page)
  const { length } = (await look(page)).copies
  await press(page, 's')
  await expect.poll(async () => (await look(page)).speech?.text).toBe('Stay a while.')
  await close(page)
  page = await open(context, url)
  expect((await look(page)).speech?.text).toBe('Stay a while.')
  await goOn(page).click()
  await page.waitForTimeout(400)
  await ready(page).click()
  await expect(page.locator('.speech .words')).toHaveText(/Stay a while\.$/)
  // A box takes no answer in its first moments, which may still be running where it was left.
  await expect(async () => {
    await page.locator('.speech button').evaluateAll(([one]: HTMLElement[]) => one?.click())
    expect((await look(page)).speech).toBeNull()
  }).toPass({ timeout: 20_000 })
  await expect(page.locator('.speech .words')).toHaveText('')
  expect((await look(page)).copies).toHaveLength(length)
})
test('a game that has changed begins afresh, and says so only to somebody who had got far', async ({
  context,
}, info) => {
  const path = info.outputPath('changed.html')
  const url = await fileOf(path, game())
  const changed = 'This game has changed since you last played, so it starts from the beginning.'
  let page = await open(context, url)
  await play(page, 'g', 'b')
  await close(page)
  rmSync(path)
  await fileOf(
    path,
    game((project) => void project.sharedRules.items.pop()),
  )
  page = await open(context, url)
  await expect(goOn(page)).toBeHidden()
  await expect(page.getByText(changed)).toBeHidden()
  // The same, for one who had played for longer.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((each) => each.endsWith(':moment')) ?? ''
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? ''), steps: 3600 }))
  })
  await page.reload()
  await expect(page.getByText(changed)).toBeVisible()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(() => step(page)).toBeGreaterThan(3)
  expect(await look(page)).toMatchObject({ projectValues: { v_coins: 0, v_best: 10 } })
})
test('two games side by side do not meet', async ({ context }, info) => {
  const first = await fileOf(info.outputPath('one.html'), game())
  const second = await fileOf(
    info.outputPath('two.html'),
    game((project) => Object.assign(project, { id: 'p_other', title: 'Other' })),
  )
  let page = await open(context, first)
  await play(page, 'g')
  await close(page)
  page = await open(context, second)
  await expect(goOn(page)).toBeHidden()
  await play(page, 'g', 'g')
  await close(page)
  for (const [url, coins] of [
    [first, 1],
    [second, 2],
  ] as const) {
    page = await open(context, url)
    await expect(goOn(page)).toBeVisible()
    expect((await look(page)).projectValues.v_coins).toBe(coins)
    await page.close()
  }
})
for (const [name, script] of [
  ['full', "Storage.prototype.setItem = () => { throw new DOMException('no', 'QuotaExceededError') }"],
  [
    'refused',
    "Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('no', 'SecurityError') } })",
  ],
] as const)
  test(`with storage ${name} it plays on, and says nothing`, async ({ context }, info) => {
    const url = await fileOf(info.outputPath('full.html'), game())
    const page = await context.newPage()
    const faults = await watch(page)
    await page.addInitScript(script)
    await page.goto(url)
    await play(page, 'g')
    await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('button', { name: 'Continue' }).click()
    const at = await step(page)
    await expect.poll(() => step(page)).toBeGreaterThan(at)
    expect(faults).toEqual([])
    await close(page)
    await expect(goOn(await open(context, url))).toBeHidden()
  })
test('a maker who switched it off is obeyed, also for a moment from before', async ({ context }, info) => {
  const path = info.outputPath('off.html')
  const url = await fileOf(path, game())
  let page = await open(context, url)
  await play(page, 'g')
  await close(page)
  await fileOf(
    path,
    game((project) => Object.assign(project, { remembers: false })),
  )
  page = await open(context, url)
  await expect(goOn(page)).toBeHidden()
  expect(
    await page.evaluate(() => Object.keys(localStorage).filter((key) => key.endsWith(':moment'))),
  ).toEqual([])
  await play(page, 'g')
  await close(page)
  await expect(goOn(await open(context, url))).toBeHidden()
})
test('the maker switches it off in the project, can undo that, and the game knows', async ({
  page,
}, info) => {
  await begin(page, 'Moth Supper')
  const box = page.getByRole('checkbox', { name: 'This game remembers where one stopped' })
  const project = page.getByRole('button', { name: /^Project: / })
  const save = async (name: string) => {
    await page.getByRole('button', { name: 'Share', exact: true }).click()
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Save the game' }).click(),
    ])
    await file.saveAs(info.outputPath(name))
    await page.keyboard.press('Escape')
    return readFileSync(info.outputPath(name), 'utf8')
  }
  await project.click()
  await expect(box).toBeChecked()
  await page.locator('label.check', { hasText: 'This game remembers where one stopped' }).click()
  await expect(box).not.toBeChecked()
  await page.keyboard.press('Escape')
  expect(await save('off.html')).toContain('"remembers":false')
  await page.getByRole('button', { name: /^Undo/ }).first().click()
  expect(await save('on.html')).not.toContain('"remembers":false')
})
