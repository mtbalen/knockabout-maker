// Words name the control as the player has it: docs/decisions/key-names.md.
import type { ProjectDoc } from '@knockabout/model'
import { expect, type Page, test } from '@playwright/test'
import { begin } from '../shell/bench.ts'
import { fileOf, look, watch } from './game.ts'

/** A press anywhere says what to press, E ends it, and Touched counts the steps that a finger was the last. */
const game = (project: ProjectDoc): ProjectDoc => {
  const [first] = project.scenes
  if (!first) throw new Error('No scene.')
  const rule = (id: string, test: string, params: object, act: string, given: object) => ({
    ...{ kind: 'rule', id: `r_${id}`, when: [{ id: `x_${id}`, test, with: params }] },
    do: [{ id: `x_${id}_do`, act, with: given }],
  })
  const who = { ref: first.copies[0]?.thing }
  const say = { who, text: 'Press {key:i_leap} to leap.', freeze: 'sceneCarriesOn' }
  const control = (id: string, name: string, key: string, more: object = {}) => ({
    ...{ id, name, player: 1, keys: [key], gamepad: [], ...more },
  })
  return {
    ...project,
    controls: [
      control('i_leap', 'Leap', 'KeyL', { role: 'action1', gamepad: ['south'] }),
      control('i_end', 'End', 'KeyE', { touch: false }),
    ],
    values: [{ id: 'v_touched', name: 'Touched', type: 'number', start: 0, saved: false }],
    sharedRules: {
      items: [
        rule('say', 'pointer.pressed', {}, 'speech.say', say),
        rule('leap', 'input.pressed', { control: 'i_leap' }, 'value.add', {
          ...{ value: { value: 'v_touched' }, amount: 0 },
        }),
        rule('end', 'input.pressed', { control: 'i_end' }, 'game.end', {
          ...{ result: 'won', words: 'Never {i_leap} there' },
        }),
        rule('touched', 'input.device', { device: 'touch' }, 'value.add', {
          ...{ value: { value: 'v_touched' }, amount: 1 },
        }),
      ],
    },
    scenes: [{ ...first, rules: { items: [] } }],
  } as unknown as ProjectDoc
}
const words = (page: Page) => page.locator('.speech .words')
const press = (page: Page, pointerType: 'mouse' | 'touch') =>
  page.locator('#game').evaluate(async (canvas, kind) => {
    const { left, top, width, height } = canvas.getBoundingClientRect()
    const at = { clientX: left + width / 2, clientY: top + height / 3, pointerId: 7, isPrimary: true }
    const send = (name: string, buttons: number) =>
      canvas.dispatchEvent(
        new PointerEvent(name, { ...at, pointerType: kind, buttons, bubbles: true, cancelable: true }),
      )
    send('pointerdown', 1)
    await new Promise((done) => setTimeout(done, 100))
    send('pointerup', 0)
  }, pointerType)

test('words say the key to somebody with a keyboard, and the button to somebody with a finger', async ({
  page,
}, info) => {
  const faults = await watch(page)
  await page.goto(await fileOf(info.outputPath('keys.html'), game))
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(async () => (await look(page)).step).toBeGreaterThan(30)
  await press(page, 'mouse')
  await expect(words(page)).toHaveText(/Press L to leap\.$/)
  expect((await look(page)).projectValues.v_touched).toBe(0)
  // A box that has just opened takes no answer yet, and on a slow computer that is a while: press again.
  await expect(async () => {
    await page.locator('.speech button').evaluateAll((all: HTMLElement[]) => all[0]?.click())
    await expect(words(page)).toHaveText('', { timeout: 300 })
  }).toPass({ timeout: 10_000 })

  await press(page, 'touch')
  await expect(words(page)).toHaveText(/Press Leap to leap\.$/)
  await expect.poll(async () => (await look(page)).projectValues.v_touched).toBeGreaterThan(0)

  await page.keyboard.press('e', { delay: 80 })
  await expect(page.getByRole('heading', { name: 'Never L there' })).toBeVisible()
  expect(faults).toEqual([])
})

test('the maker takes away the round buttons, and is told when none is left', async ({ page }) => {
  await begin(page, 'Moth Supper')
  await page.getByRole('button', { name: /^Project: / }).click()
  const usual = page.getByRole('button', { name: 'Add the usual controls' })
  if (await usual.isVisible()) await usual.click()
  const ticks = page.getByRole('checkbox', { name: /^Button for .* on touch screens$/ })
  const warning = page.getByText('No control has a button on touch screens.')
  const labels = page.locator('label.check', { hasText: 'Button on touch screens' })
  await expect(ticks.first()).toBeChecked()
  await expect(warning).toBeHidden()
  const count = await labels.count()
  for (let i = 0; i < count; i++) {
    await labels.nth(i).click()
    await expect(ticks.nth(i)).not.toBeChecked()
  }
  await expect(warning).toBeVisible()
  await labels.first().click()
  await expect(warning).toBeHidden()
})
